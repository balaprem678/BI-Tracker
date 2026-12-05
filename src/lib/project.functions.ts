import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Project = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  status: "Not Started" | "In Progress" | "Completed" | "Delayed" | string;
  priority: "Low" | "Medium" | "High" | "Urgent" | string;
  deadline: string | null;
  estimated_hours: number;
  progress_percent: number;
  start_date: string | null;
  completion_date: string | null;
  assigned_sub_admin_id: string | null;
  created_at: string;
  updated_at: string;
  sub_admin_name?: string | null;
  assigned_members_count?: number;
  assigned_employees?: {
    id: string;
    full_name: string;
    email: string;
    staff_section?: string | null;
    work_status?: string;
  }[];
  logged_hours?: number;
  checklist_items?: ProjectChecklistItem[];
};

export type ProjectChecklistItem = {
  id: string;
  project_id: string;
  title: string;
  position: number;
  is_completed: boolean;
  created_at: string;
  updated_at: string;
};

export type ProjectSession = {
  id: string;
  user_id: string;
  project_id: string;
  project_name: string;
  session_date: string;
  start_time: string;
  end_time: string | null;
  duration_seconds: number;
  status: string;
  task_summary: string | null;
  daily_ended: boolean;
  created_at: string;
  updated_at: string;
  user_name?: string;
  user_email?: string;
  staff_section?: string;
};

function getProjectChecklistErrorMessage(message: string) {
  const checklistTableIsMissing =
    /could not find the table ['"]public\.project_checklist_items['"] in the schema cache/i.test(
      message,
    ) ||
    /relation ["']?public\.project_checklist_items["']? does not exist/i.test(message);

  if (!checklistTableIsMissing) return message;
  return "The project checklist table is missing in Supabase. Apply the migration 20261203090000_add_project_checklist_items.sql, then reload the schema cache.";
}

export async function checkCanManageProjects(supabase: any, userId: string): Promise<boolean> {
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  const isAdmin = (roles ?? []).some((r: any) => r.role === "admin");
  const isSubAdmin = (roles ?? []).some((r: any) => r.role === "sub_admin");
  if (isAdmin || isSubAdmin) return true;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (authUser?.user?.user_metadata?.can_manage_projects) return true;
  } catch {
    // Ignore error
  }

  return false;
}

export const getMyProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Project[]> => {
    const { supabase, userId } = context;

    // Determine user role & permissions
    const canManageProjects = await checkCanManageProjects(supabase, userId);

    // Get all projects & metadata
    const [
      { data: allProjects, error: pErr },
      { data: profiles },
      { data: assignments },
      { data: sessions },
      { data: checklistRows, error: checklistError },
    ] =
      await Promise.all([
        supabase
          .from("projects")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, email, staff_section"),
        supabase.from("project_assignments").select("project_id, user_id"),
        supabase
          .from("project_sessions")
          .select("project_id, user_id, duration_seconds, status, end_time, daily_ended, updated_at")
          .order("updated_at", { ascending: false }),
        supabase
          .from("project_checklist_items")
          .select("id, project_id, title, position, is_completed, created_at, updated_at")
          .order("position", { ascending: true }),
      ]);

    if (pErr) throw new Error(pErr.message);
    if (checklistError) {
      throw new Error(getProjectChecklistErrorMessage(checklistError.message));
    }

    const checklistByProject = new Map<string, ProjectChecklistItem[]>();
    for (const item of (checklistRows ?? []) as ProjectChecklistItem[]) {
      const items = checklistByProject.get(item.project_id) ?? [];
      items.push(item);
      checklistByProject.set(item.project_id, items);
    }

    const profileMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));
    const assignedProjectIds = new Set(
      (assignments ?? []).filter((a: any) => a.user_id === userId).map((a: any) => a.project_id),
    );

    // Filter by Visibility Rules:
    // Admin, Sub-Admin & privileged Project Managers oversee ALL projects; standard Employees view projects assigned to them
    const filteredProjects = canManageProjects
      ? (allProjects ?? [])
      : (allProjects ?? []).filter((p: any) => assignedProjectIds.has(p.id));

    // Calculate logged hours per project and latest work status per (project, user)
    const projectHoursMap = new Map<string, number>();
    const memberStatusMap = new Map<string, string>();
    for (const s of sessions ?? []) {
      const current = projectHoursMap.get(s.project_id) ?? 0;
      projectHoursMap.set(s.project_id, current + (s.duration_seconds || 0));

      const key = `${s.project_id}:${s.user_id}`;
      const isRunning = !s.end_time && s.status === "In Progress" && !s.daily_ended;
      if (isRunning) {
        memberStatusMap.set(key, "Working");
      } else if (!memberStatusMap.has(key)) {
        memberStatusMap.set(key, s.status || "Paused");
      }
    }

    // Group assigned employees per project
    const projectAssignedEmployeesMap = new Map<
      string,
      {
        id: string;
        full_name: string;
        email: string;
        staff_section?: string | null;
        work_status?: string;
      }[]
    >();
    for (const a of assignments ?? []) {
      const prof = profileMap.get(a.user_id);
      if (prof) {
        const list = projectAssignedEmployeesMap.get(a.project_id) ?? [];
        const workStatus = memberStatusMap.get(`${a.project_id}:${prof.id}`) ?? "Not Started";
        list.push({
          id: prof.id,
          full_name: prof.full_name,
          email: prof.email,
          staff_section: prof.staff_section || "IT Team",
          work_status: workStatus,
        });
        projectAssignedEmployeesMap.set(a.project_id, list);
      }
    }

    return filteredProjects.map((proj: any) => {
      const subAdmin = proj.assigned_sub_admin_id ? profileMap.get(proj.assigned_sub_admin_id) : null;
      const assignedEmpList = projectAssignedEmployeesMap.get(proj.id) ?? [];
      const loggedSeconds = projectHoursMap.get(proj.id) ?? 0;
      const { cleanDescription, meta } = extractProjectMetadata(proj.description);

      const progressPercent = proj.progress_percent != null ? Number(proj.progress_percent) : (meta.progress_percent ?? 0);
      const priority = proj.priority || meta.priority || "Medium";
      const deadline = proj.deadline || meta.deadline || null;
      const estimatedHours = proj.estimated_hours != null ? Number(proj.estimated_hours) : (meta.estimated_hours ?? 0);

      return {
        id: proj.id,
        name: proj.name,
        code: proj.code || null,
        description: cleanDescription,
        status: normalizeProjectStatus(proj.status),
        priority: normalizeProjectPriority(priority),
        deadline,
        estimated_hours: estimatedHours,
        progress_percent: progressPercent,
        start_date: proj.start_date || null,
        completion_date: proj.completion_date || null,
        assigned_sub_admin_id: proj.assigned_sub_admin_id || null,
        created_at: proj.created_at,
        updated_at: proj.updated_at,
        sub_admin_name: subAdmin?.full_name ?? "Unassigned",
        assigned_members_count: assignedEmpList.length,
        assigned_employees: assignedEmpList,
        logged_hours: Number((loggedSeconds / 3600).toFixed(2)),
        checklist_items: checklistByProject.get(proj.id) ?? [],
      } as Project;
    });
  });

export const getMyProjectSessions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { date: string }) =>
    z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: sessions, error } = await supabase
      .from("project_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("session_date", data.date)
      .order("created_at", { ascending: true });

    if (error) throw new Error(error.message);
    return (sessions ?? []) as ProjectSession[];
  });

const startSessionInput = z.object({
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const startProjectSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof startSessionInput>) => startSessionInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    // Verify employee has an active open shift before tracking project work
    const { data: openShift } = await supabase
      .from("shifts")
      .select("id")
      .eq("user_id", userId)
      .is("clock_out", null)
      .maybeSingle();

    if (!openShift) {
      const { data: userRoles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      const isAdmin = (userRoles ?? []).some((r: any) => r.role === "admin");
      if (!isAdmin) {
        return {
          ok: false as const,
          message: "You must Clock In your shift before starting project work.",
        };
      }
    }

    const { data: activeSessions } = await supabase
      .from("project_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("session_date", data.date);

    if (activeSessions && activeSessions.length > 0) {
      for (const sess of activeSessions) {
        if (sess.project_id !== data.projectId && (!sess.end_time || sess.status === "In Progress")) {
          const startMs = new Date(sess.start_time).getTime();
          const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowMs - startMs) / 1000));
          const updatedDuration = (sess.duration_seconds || 0) + elapsed;

          await supabase
            .from("project_sessions")
            .update({
              end_time: nowIso,
              duration_seconds: updatedDuration,
              status: "Paused",
              updated_at: nowIso,
            })
            .eq("id", sess.id);
        }
      }
    }

    const existingTarget = (activeSessions ?? []).find(
      (s: any) => s.project_id === data.projectId,
    );

    if (existingTarget) {
      if (existingTarget.daily_ended) {
        return { ok: false as const, message: "Work for this project has already been completed for today." };
      }

      const { error } = await supabase
        .from("project_sessions")
        .update({
          start_time: nowIso,
          end_time: null,
          status: "In Progress",
          updated_at: nowIso,
        })
        .eq("id", existingTarget.id);

      if (error) throw new Error(error.message);
      return { ok: true as const, message: `Resumed work on ${data.projectName}` };
    }

    const { error } = await supabase.from("project_sessions").insert({
      user_id: userId,
      project_id: data.projectId,
      project_name: data.projectName,
      session_date: data.date,
      start_time: nowIso,
      end_time: null,
      duration_seconds: 0,
      status: "In Progress",
      daily_ended: false,
    });

    if (error) throw new Error(error.message);
    return { ok: true as const, message: `Started tracking time for ${data.projectName}` };
  });

const pauseSessionInput = z.object({
  sessionId: z.string().min(1),
  durationSeconds: z.number().optional().default(0),
});

export const pauseProjectSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof pauseSessionInput>) => pauseSessionInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const nowIso = new Date().toISOString();

    const { error } = await supabase
      .from("project_sessions")
      .update({
        end_time: nowIso,
        duration_seconds: Math.floor(data.durationSeconds ?? 0),
        status: "Paused",
        updated_at: nowIso,
      })
      .eq("id", data.sessionId)
      .eq("user_id", userId);

    if (error) throw new Error(error.message);
    return { ok: true as const, message: "Project session paused." };
  });

const endDailySessionInput = z.object({
  sessionId: z.string().min(1),
  durationSeconds: z.number().optional().default(0),
  taskSummary: z.string().trim().optional().or(z.literal("")),
  status: z.string().optional(),
});

export const endDailyProjectSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof endDailySessionInput>) => endDailySessionInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const nowIso = new Date().toISOString();

    const { data: currentSession } = await supabase
      .from("project_sessions")
      .select("project_id, duration_seconds, start_time")
      .eq("id", data.sessionId)
      .eq("user_id", userId)
      .maybeSingle();

    let finalDuration = Math.floor(data.durationSeconds || 0);
    if (!finalDuration && currentSession) {
      const nowMs = Date.now();
      const startMs = currentSession.start_time ? new Date(currentSession.start_time).getTime() : nowMs;
      const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowMs - startMs) / 1000));
      finalDuration = (currentSession.duration_seconds || 0) + elapsed;
    }

    const { error } = await supabase
      .from("project_sessions")
      .update({
        end_time: nowIso,
        duration_seconds: finalDuration,
        status: "Completed Today",
        task_summary: data.taskSummary || "Completed today",
        daily_ended: true,
        updated_at: nowIso,
      })
      .eq("id", data.sessionId)
      .eq("user_id", userId);

    if (error) throw new Error(error.message);

    if (currentSession?.project_id && data.status) {
      await supabase
        .from("projects")
        .update({
          status: data.status,
          updated_at: nowIso,
        })
        .eq("id", currentSession.project_id);
    }

    return { ok: true as const, message: "Daily project session completed." };
  });

export const endProjectForToday = endDailyProjectSession;
export const autoStopMidnightSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { closeAllActiveAtMidnight } = await import("@/lib/auto-checkout.server");
    const { stoppedCount } = await closeAllActiveAtMidnight(supabase, userId);
    return { ok: true as const, stoppedCount, message: "Midnight check completed." };
  });

export const normalizeProjectStatus = (val: unknown): "Not Started" | "In Progress" | "Completed" | "Delayed" => {
  if (typeof val !== "string") return "Not Started";
  const s = val.trim().toLowerCase();
  if (s === "active" || s === "in progress" || s === "in_progress" || s === "inprogress") return "In Progress";
  if (s === "completed" || s === "complete") return "Completed";
  if (s === "delayed" || s === "on hold" || s === "on_hold" || s === "paused") return "Delayed";
  return "Not Started";
};

export const normalizeProjectPriority = (val: unknown): "Low" | "Medium" | "High" | "Urgent" => {
  if (typeof val !== "string") return "Medium";
  const p = val.trim().toLowerCase();
  if (p === "low") return "Low";
  if (p === "high") return "High";
  if (p === "urgent") return "Urgent";
  return "Medium";
};

export const projectStatusSchema = z.preprocess(
  normalizeProjectStatus,
  z.enum(["Not Started", "In Progress", "Completed", "Delayed"])
);

export const projectPrioritySchema = z.preprocess(
  normalizeProjectPriority,
  z.enum(["Low", "Medium", "High", "Urgent"])
);

export function extractProjectMetadata(rawDescription: string | null | undefined): {
  cleanDescription: string | null;
  meta: {
    progress_percent?: number;
    priority?: "Low" | "Medium" | "High" | "Urgent";
    deadline?: string | null;
    estimated_hours?: number;
  };
} {
  if (!rawDescription) return { cleanDescription: null, meta: {} };
  const match = rawDescription.match(/<!--META:(.*?)-->/);
  if (!match || !match[1]) {
    return { cleanDescription: rawDescription, meta: {} };
  }
  try {
    const meta = JSON.parse(match[1]);
    const clean = rawDescription.replace(/<!--META:.*?-->/g, "").trim();
    return { cleanDescription: clean || null, meta: meta || {} };
  } catch {
    return { cleanDescription: rawDescription, meta: {} };
  }
}

export function encodeProjectMetadata(
  cleanDescription: string | null | undefined,
  meta: Record<string, any>
): string {
  const base = (cleanDescription || "").replace(/<!--META:.*?-->/g, "").trim();
  const metaFiltered: Record<string, any> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) metaFiltered[k] = v;
  }
  if (Object.keys(metaFiltered).length === 0) return base;
  return base ? `${base}\n\n<!--META:${JSON.stringify(metaFiltered)}-->` : `<!--META:${JSON.stringify(metaFiltered)}-->`;
}

const createProjectInput = z.object({
  name: z.string().trim().min(1, "Name is required"),
  code: z.string().trim().optional().or(z.literal("")),
  description: z.string().trim().optional().or(z.literal("")),
  priority: projectPrioritySchema.default("Medium"),
  deadline: z.string().optional().or(z.literal("")),
  estimatedHours: z.number().min(0).default(0),
  employeeIds: z.array(z.string()).optional(),
  checklistItems: z.array(z.string().trim().min(1).max(250)).max(100).default([]),
  assignedSubAdminId: z.string().optional().or(z.literal("")),
});

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof createProjectInput>) => createProjectInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      throw new Error("Unauthorized: Only Admin or Project Managers can create new projects.");
    }

    let payload: Record<string, any> = {
      name: data.name,
      code: data.code || null,
      description: data.description || null,
      priority: data.priority,
      deadline: data.deadline || null,
      estimated_hours: data.estimatedHours,
      status: "Not Started",
      progress_percent: 0,
      assigned_sub_admin_id: null,
    };

    let created: any = null;
    let createError: any = null;

    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await supabase
        .from("projects")
        .insert(payload)
        .select()
        .maybeSingle();

      if (!res.error) {
        created = res.data;
        createError = null;
        break;
      }

      createError = res.error;
      const match = res.error.message?.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
      if (match && match[1] && match[1] in payload) {
        delete payload[match[1]];
      } else {
        break;
      }
    }

    if (createError) throw new Error(createError.message);
    if (!created?.id) {
      throw new Error("Project creation did not return a project ID.");
    }

    try {
      if (data.employeeIds && data.employeeIds.length > 0) {
        const rows = data.employeeIds.map((empId) => ({
          project_id: created.id,
          user_id: empId,
        }));
        const { error } = await supabase.from("project_assignments").insert(rows);
        if (error) throw new Error(error.message);
      }

      if (data.checklistItems.length > 0) {
        const now = new Date().toISOString();
        const rows = data.checklistItems.map((title, position) => ({
          project_id: created.id,
          title,
          position,
          created_at: now,
          updated_at: now,
        }));
        const { error } = await supabase.from("project_checklist_items").insert(rows);
        if (error) throw new Error(getProjectChecklistErrorMessage(error.message));
      }
    } catch (error) {
      const { error: cleanupError } = await supabase
        .from("projects")
        .delete()
        .eq("id", created.id);
      if (cleanupError) {
        const setupMessage =
          error instanceof Error ? error.message : "Project setup failed.";
        throw new Error(
          `${setupMessage} The project could not be removed after the failure: ${cleanupError.message}`,
        );
      }
      throw error;
    }

    return { ok: true as const, project: created, message: `Project ${data.name} created successfully.` };
  });

const updateProjectChecklistItemInput = z.object({
  itemId: z.string().min(1),
  isCompleted: z.boolean(),
});

export const updateProjectChecklistItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof updateProjectChecklistItemInput>) =>
    updateProjectChecklistItemInput.parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: item, error: itemError } = await supabase
      .from("project_checklist_items")
      .select("project_id")
      .eq("id", data.itemId)
      .maybeSingle();

    if (itemError) {
      throw new Error(getProjectChecklistErrorMessage(itemError.message));
    }
    if (!item) throw new Error("Checklist item not found.");

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      const { data: assignment, error: assignmentError } = await supabase
        .from("project_assignments")
        .select("project_id")
        .eq("project_id", item.project_id)
        .eq("user_id", userId)
        .maybeSingle();

      if (assignmentError) throw new Error(assignmentError.message);
      if (!assignment) {
        throw new Error("You are not assigned to this project's checklist.");
      }
    }

    const { error } = await supabase
      .from("project_checklist_items")
      .update({
        is_completed: data.isCompleted,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.itemId);

    if (error) throw new Error(getProjectChecklistErrorMessage(error.message));
    return { ok: true as const };
  });

const updateChecklistItemInput = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(250),
  isCompleted: z.boolean().optional().default(false),
});

const updateProjectInput = z.object({
  id: z.string().min(1, "Project ID is required"),
  name: z.string().trim().min(1, "Name is required"),
  code: z.string().trim().optional().or(z.literal("")),
  description: z.string().trim().optional().or(z.literal("")),
  priority: projectPrioritySchema.default("Medium"),
  status: projectStatusSchema.default("Not Started"),
  progressPercent: z.number().min(0).max(100).default(0),
  deadline: z.string().optional().or(z.literal("")),
  estimatedHours: z.number().min(0).default(0),
  employeeIds: z.array(z.string()).optional(),
  checklistItems: z.array(updateChecklistItemInput).max(100).optional(),
  assignedSubAdminId: z.string().optional().or(z.literal("")),
});

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof updateProjectInput>) => updateProjectInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      throw new Error("Unauthorized: Only Admin or Project Managers can edit projects.");
    }

    const nowIso = new Date().toISOString();
    const isCompleted = data.status === "Completed" || data.progressPercent === 100;

    const encodedDescription = encodeProjectMetadata(data.description, {
      progress_percent: data.progressPercent,
      priority: data.priority,
      deadline: data.deadline || null,
      estimated_hours: data.estimatedHours,
    });

    let payload: Record<string, any> = {
      name: data.name,
      code: data.code || null,
      description: encodedDescription || null,
      priority: data.priority,
      status: data.status,
      progress_percent: data.progressPercent,
      deadline: data.deadline || null,
      estimated_hours: data.estimatedHours,
      completion_date: isCompleted ? nowIso.split("T")[0] : null,
      updated_at: nowIso,
    };

    let updated: any = null;
    let updateError: any = null;

    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await supabase
        .from("projects")
        .update(payload)
        .eq("id", data.id)
        .select()
        .maybeSingle();

      if (!res.error) {
        updated = res.data;
        updateError = null;
        break;
      }

      updateError = res.error;
      const match = res.error.message?.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
      if (match && match[1] && match[1] in payload) {
        delete payload[match[1]];
      } else {
        break;
      }
    }

    if (updateError) throw new Error(updateError.message);

    // Update assigned employees if passed
    if (data.employeeIds !== undefined) {
      await supabase.from("project_assignments").delete().eq("project_id", data.id);
      if (data.employeeIds.length > 0) {
        const rows = data.employeeIds.map((empId) => ({
          project_id: data.id,
          user_id: empId,
        }));
        await supabase.from("project_assignments").insert(rows);
      }
    }

    // Sync checklist items if passed
    if (data.checklistItems !== undefined) {
      const { data: existingRows, error: existingErr } = await supabase
        .from("project_checklist_items")
        .select("id")
        .eq("project_id", data.id);

      if (existingErr) {
        throw new Error(getProjectChecklistErrorMessage(existingErr.message));
      }

      const incomingIds = new Set(
        data.checklistItems.map((item) => item.id).filter((id): id is string => Boolean(id)),
      );
      const idsToDelete = (existingRows ?? [])
        .map((r: any) => r.id)
        .filter((id: string) => !incomingIds.has(id));

      if (idsToDelete.length > 0) {
        const { error: delErr } = await supabase
          .from("project_checklist_items")
          .delete()
          .in("id", idsToDelete);
        if (delErr) throw new Error(getProjectChecklistErrorMessage(delErr.message));
      }

      const newRows: any[] = [];
      for (let pos = 0; pos < data.checklistItems.length; pos++) {
        const item = data.checklistItems[pos];
        if (item.id) {
          const { error: updErr } = await supabase
            .from("project_checklist_items")
            .update({
              title: item.title,
              position: pos,
              is_completed: Boolean(item.isCompleted),
              updated_at: nowIso,
            })
            .eq("id", item.id)
            .eq("project_id", data.id);
          if (updErr) throw new Error(getProjectChecklistErrorMessage(updErr.message));
        } else {
          newRows.push({
            project_id: data.id,
            title: item.title,
            position: pos,
            is_completed: Boolean(item.isCompleted),
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
      }

      if (newRows.length > 0) {
        const { error: insErr } = await supabase.from("project_checklist_items").insert(newRows);
        if (insErr) throw new Error(getProjectChecklistErrorMessage(insErr.message));
      }
    }

    return { ok: true as const, project: updated || { id: data.id, name: data.name }, message: `Project ${data.name} updated successfully.` };
  });

const deleteProjectInput = z.object({
  id: z.string().min(1, "Project ID is required"),
});

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof deleteProjectInput>) => deleteProjectInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      throw new Error("Unauthorized: Only Admin or Project Managers can delete projects.");
    }

    // Clean up project relations first
    await supabase.from("project_assignments").delete().eq("project_id", data.id);
    await supabase.from("project_sessions").delete().eq("project_id", data.id);

    const { error } = await supabase
      .from("projects")
      .delete()
      .eq("id", data.id);

    if (error) throw new Error(error.message);
    return { ok: true as const, message: "Project deleted successfully." };
  });

const assignEmployeesInput = z.object({
  projectId: z.string().min(1),
  employeeIds: z.array(z.string()),
});

export const assignEmployeesToProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof assignEmployeesInput>) => assignEmployeesInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      throw new Error("Unauthorized: Only Admin or Project Managers can assign employees to projects.");
    }

    // Delete existing assignments for this project
    await supabase.from("project_assignments").delete().eq("project_id", data.projectId);

    // Insert new assignments
    if (data.employeeIds.length > 0) {
      const rows = data.employeeIds.map((empId) => ({
        project_id: data.projectId,
        user_id: empId,
      }));
      const { error } = await supabase.from("project_assignments").insert(rows);
      if (error) throw new Error(error.message);
    }

    return { ok: true as const, message: "Team assignments updated successfully." };
  });

const updateProgressInput = z.object({
  projectId: z.string().min(1),
  status: projectStatusSchema,
  progressPercent: z.number().min(0).max(100),
});

export const updateProjectProgress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof updateProgressInput>) => updateProgressInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const nowIso = new Date().toISOString();
    const isCompleted = data.status === "Completed" || data.progressPercent === 100;

    const { data: currentProj } = await supabase
      .from("projects")
      .select("description")
      .eq("id", data.projectId)
      .maybeSingle();

    const { cleanDescription, meta } = extractProjectMetadata(currentProj?.description);
    const updatedMeta = {
      ...meta,
      progress_percent: data.progressPercent,
    };
    const newDescription = encodeProjectMetadata(cleanDescription, updatedMeta);

    let payload: Record<string, any> = {
      status: data.status,
      description: newDescription,
      progress_percent: data.progressPercent,
      completion_date: isCompleted ? nowIso.split("T")[0] : null,
      updated_at: nowIso,
    };

    let updateError: any = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await supabase
        .from("projects")
        .update(payload)
        .eq("id", data.projectId);

      if (!res.error) {
        updateError = null;
        break;
      }

      updateError = res.error;
      const match = res.error.message?.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
      if (match && match[1] && match[1] in payload) {
        delete payload[match[1]];
      } else {
        break;
      }
    }

    if (updateError) throw new Error(updateError.message);
    return { ok: true as const, message: "Project progress updated." };
  });

export const getProjectsManagementList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const canManage = await checkCanManageProjects(supabase, userId);
    if (!canManage) {
      throw new Error("Unauthorized to access project management.");
    }

    const [{ data: projects }, { data: profiles }, { data: assignments }] = await Promise.all([
      supabase.from("projects").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, full_name, email"),
      supabase.from("project_assignments").select("project_id, user_id"),
    ]);

    const profileMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

    return (projects ?? []).map((proj: any) => {
      const memberCount = (assignments ?? []).filter((a: any) => a.project_id === proj.id).length;
      const { cleanDescription, meta } = extractProjectMetadata(proj.description);

      const progressPercent = proj.progress_percent != null ? Number(proj.progress_percent) : (meta.progress_percent ?? 0);
      const priority = proj.priority || meta.priority || "Medium";
      const deadline = proj.deadline || meta.deadline || null;
      const estimatedHours = proj.estimated_hours != null ? Number(proj.estimated_hours) : (meta.estimated_hours ?? 0);

      return {
        ...proj,
        description: cleanDescription,
        status: normalizeProjectStatus(proj.status),
        priority: normalizeProjectPriority(priority),
        deadline,
        estimated_hours: estimatedHours,
        progress_percent: progressPercent,
        sub_admin_name: "Admin Managed",
        assigned_members_count: memberCount,
      } as Project;
    });
  });

export const getAdminMonitoringOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const isAdmin = (roles ?? []).some((r: any) => r.role === "admin");

    if (!isAdmin) {
      throw new Error("Unauthorized: Only Admin can access system monitoring.");
    }

    const [
      { data: allProfiles },
      { data: allRoles },
      { data: allProjects },
      { data: allAssignments },
      { data: allSessions },
    ] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email, department, staff_section, job_title, is_active"),
      supabase.from("user_roles").select("user_id, role"),
      supabase.from("projects").select("*").order("created_at", { ascending: false }),
      supabase.from("project_assignments").select("project_id, user_id"),
      supabase.from("project_sessions").select("*").order("created_at", { ascending: false }),
    ]);

    const profileMap = new Map<string, any>((allProfiles ?? []).map((p: any) => [p.id, p]));
    const roleMap = new Map<string, string>();
    for (const r of allRoles ?? []) {
      roleMap.set(r.user_id, r.role);
    }

    // Employees list
    const employees = (allProfiles ?? []).filter((p: any) => roleMap.get(p.id) !== "admin");

    // Calculate total hours per project & user
    const projectHoursMap = new Map<string, number>();
    for (const s of allSessions ?? []) {
      const current = projectHoursMap.get(s.project_id) ?? 0;
      projectHoursMap.set(s.project_id, current + (s.duration_seconds || 0));
    }

    // Direct project allocation mapping: Admin -> Projects & Assigned Employees
    const projectHierarchy = (allProjects ?? []).map((p: any) => {
      const assignedEmpIds = (allAssignments ?? [])
        .filter((a: any) => a.project_id === p.id)
        .map((a: any) => a.user_id);
      const assignedEmpList = assignedEmpIds.map((empId: string) => profileMap.get(empId)).filter(Boolean);
      const { cleanDescription, meta } = extractProjectMetadata(p.description);

      return {
        project: {
          ...p,
          description: cleanDescription,
          status: normalizeProjectStatus(p.status),
          priority: normalizeProjectPriority(p.priority || meta.priority),
          progress_percent: p.progress_percent != null ? Number(p.progress_percent) : (meta.progress_percent ?? 0),
          deadline: p.deadline || meta.deadline || null,
          estimated_hours: p.estimated_hours != null ? Number(p.estimated_hours) : (meta.estimated_hours ?? 0),
          logged_hours: Number(((projectHoursMap.get(p.id) ?? 0) / 3600).toFixed(2)),
        },
        assignedEmployees: assignedEmpList,
      };
    });

    // Enriched projects list for drill-down
    const enrichedProjects = (allProjects ?? []).map((proj: any) => {
      const assignedUserIds = (allAssignments ?? [])
        .filter((a: any) => a.project_id === proj.id)
        .map((a: any) => a.user_id);
      const assignedEmpList = assignedUserIds.map((uid: string) => profileMap.get(uid)).filter(Boolean);
      const projectSessionsList = (allSessions ?? []).filter((s: any) => s.project_id === proj.id);
      const loggedSeconds = projectHoursMap.get(proj.id) ?? 0;
      const { cleanDescription, meta } = extractProjectMetadata(proj.description);

      return {
        ...proj,
        description: cleanDescription,
        status: normalizeProjectStatus(proj.status),
        priority: normalizeProjectPriority(proj.priority || meta.priority),
        progress_percent: proj.progress_percent != null ? Number(proj.progress_percent) : (meta.progress_percent ?? 0),
        deadline: proj.deadline || meta.deadline || null,
        estimated_hours: proj.estimated_hours != null ? Number(proj.estimated_hours) : (meta.estimated_hours ?? 0),
        sub_admin_name: "Admin Managed",
        assigned_employees: assignedEmpList,
        sessions_history: projectSessionsList,
        logged_hours: Number((loggedSeconds / 3600).toFixed(2)),
      };
    });

    return {
      projectHierarchy,
      subAdminHierarchy: [], // Kept for backwards compatibility
      allProjects: enrichedProjects,
      allEmployees: employees,
      allSubAdmins: [],
      totalProjectsCount: (allProjects ?? []).length,
      totalSubAdminsCount: 0,
      totalEmployeesCount: employees.length,
    };
  });

const projectReportInput = z.object({
  startDate: z.string().optional().or(z.literal("")),
  endDate: z.string().optional().or(z.literal("")),
  projectId: z.string().optional().or(z.literal("all")),
  staffSection: z.string().optional().or(z.literal("all")),
});

export const getProjectHourlyReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof projectReportInput>) => projectReportInput.parse(input))
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [{ data: projects }, { data: sessions }] = await Promise.all([
      supabase.from("projects").select("id, name"),
      supabase.from("project_sessions").select("*"),
    ]);

    const totalSecs = (sessions ?? []).reduce((acc: number, s: any) => acc + (s.duration_seconds || 0), 0);
    const totalHours = Number((totalSecs / 3600).toFixed(2));

    return { projects: projects ?? [], sessions: sessions ?? [], totalHours };
  });
