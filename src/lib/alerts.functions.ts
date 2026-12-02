import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateDistanceMeters, isWithinOfficeHoursIst } from "@/lib/location";

const GEOFENCE_RADIUS_METERS = 500;
const ALERT_REPEAT_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ACCEPTED_ACCURACY_METERS = 150;

export type LocationAlertItem = {
  id: string;
  shift_id: string;
  user_id: string;
  employee_name: string;
  department: string | null;
  job_title: string | null;
  distance_meters: number;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_location_name: string | null;
  current_lat: number;
  current_lng: number;
  current_location_name: string | null;
  accuracy: number | null;
  is_read: boolean;
  acknowledged_at: string | null;
  created_at: string;
};

async function isCallerAdmin(supabase: any, userId: string): Promise<boolean> {
  const { data: roles } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  return (roles ?? []).some((r: any) => r.role === "admin");
}

const reportLocationInput = z.object({
  latitude: z.number(),
  longitude: z.number(),
  accuracy: z.number().optional(),
  locationName: z.string().optional().default(""),
});

export const reportEmployeeLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof reportLocationInput>) => reportLocationInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!isWithinOfficeHoursIst()) {
      return {
        ok: true as const,
        breached: false,
        alertCreated: false,
        reason: "outside_office_hours",
      };
    }

    const { supabase, userId } = context;
    const accuracy = typeof data.accuracy === "number" ? Math.round(data.accuracy) : 0;

    // Filter out noisy desktop/cell-tower readings to prevent false 500m alerts
    if (accuracy > MAX_ACCEPTED_ACCURACY_METERS) {
      return {
        ok: true as const,
        breached: false,
        alertCreated: false,
        reason: "low_accuracy",
      };
    }

    // Fetch active open shift for this employee
    const { data: openShift } = await supabase
      .from("shifts")
      .select("id, clock_in_lat, clock_in_lng, clock_in_location_name")
      .eq("user_id", userId)
      .is("clock_out", null)
      .order("clock_in", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!openShift || openShift.clock_in_lat == null || openShift.clock_in_lng == null) {
      return { ok: true as const, breached: false, alertCreated: false, reason: "no_open_shift" };
    }

    const distanceMeters = calculateDistanceMeters(
      Number(openShift.clock_in_lat),
      Number(openShift.clock_in_lng),
      data.latitude,
      data.longitude,
    );

    // Ensure employee is genuinely > 500m away even accounting for GPS margin
    if (distanceMeters - accuracy <= GEOFENCE_RADIUS_METERS) {
      return {
        ok: true as const,
        breached: false,
        alertCreated: false,
        distanceMeters,
      };
    }

    // Check 15-minute repeat cooldown for this active shift
    const { data: lastAlert, error: fetchErr } = await supabase
      .from("location_alerts")
      .select("id, created_at")
      .eq("shift_id", openShift.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchErr) {
      // Table might not exist yet before migration is run
      return { ok: false as const, breached: true, alertCreated: false, distanceMeters };
    }

    if (lastAlert?.created_at) {
      const elapsedMs = Date.now() - new Date(lastAlert.created_at).getTime();
      if (elapsedMs < ALERT_REPEAT_INTERVAL_MS) {
        return {
          ok: true as const,
          breached: true,
          alertCreated: false,
          cooldownActive: true,
          distanceMeters,
        };
      }
    }

    const currentLocName =
      data.locationName || `${data.latitude.toFixed(4)}°, ${data.longitude.toFixed(4)}°`;

    const { error: insertErr } = await supabase.from("location_alerts").insert({
      shift_id: openShift.id,
      user_id: userId,
      distance_meters: distanceMeters,
      checkin_lat: openShift.clock_in_lat,
      checkin_lng: openShift.clock_in_lng,
      checkin_location_name: openShift.clock_in_location_name ?? null,
      current_lat: data.latitude,
      current_lng: data.longitude,
      current_location_name: currentLocName,
      accuracy,
      is_read: false,
    });

    if (insertErr) {
      return { ok: false as const, breached: true, alertCreated: false, distanceMeters };
    }

    return {
      ok: true as const,
      breached: true,
      alertCreated: true,
      distanceMeters,
    };
  });

export const getAdminLocationAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // Strictly Admins only (Sub-Admins and Employees get empty list)
    const admin = await isCallerAdmin(supabase, userId);
    if (!admin || !isWithinOfficeHoursIst()) {
      return { unreadCount: 0, alerts: [] as LocationAlertItem[] };
    }

    const { data: alerts, error } = await supabase
      .from("location_alerts")
      .select("*")
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error || !alerts) {
      return { unreadCount: 0, alerts: [] as LocationAlertItem[] };
    }

    const userIds = Array.from(new Set(alerts.map((a: any) => a.user_id).filter(Boolean)));
    const profileMap = new Map<string, { full_name: string; department: string | null; job_title: string | null }>();

    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, department, job_title")
        .in("id", userIds);
      for (const p of profiles ?? []) {
        profileMap.set(p.id, {
          full_name: p.full_name || "Employee",
          department: p.department ?? null,
          job_title: p.job_title ?? null,
        });
      }
    }

    const items: LocationAlertItem[] = alerts.map((a: any) => {
      const prof = profileMap.get(a.user_id);
      return {
        id: a.id,
        shift_id: a.shift_id,
        user_id: a.user_id,
        employee_name: prof?.full_name || "Employee",
        department: prof?.department ?? null,
        job_title: prof?.job_title ?? null,
        distance_meters: Number(a.distance_meters || 0),
        checkin_lat: a.checkin_lat != null ? Number(a.checkin_lat) : null,
        checkin_lng: a.checkin_lng != null ? Number(a.checkin_lng) : null,
        checkin_location_name: a.checkin_location_name ?? null,
        current_lat: Number(a.current_lat),
        current_lng: Number(a.current_lng),
        current_location_name: a.current_location_name ?? null,
        accuracy: a.accuracy != null ? Number(a.accuracy) : null,
        is_read: Boolean(a.is_read),
        acknowledged_at: a.acknowledged_at ?? null,
        created_at: a.created_at,
      };
    });

    return {
      unreadCount: items.length,
      alerts: items,
    };
  });

export const acknowledgeLocationAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await isCallerAdmin(context.supabase, context.userId);
    if (!admin) return { ok: false as const };

    await context.supabase
      .from("location_alerts")
      .update({ is_read: true, acknowledged_at: new Date().toISOString() })
      .eq("id", data.id);

    return { ok: true as const };
  });

export const acknowledgeAllLocationAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await isCallerAdmin(context.supabase, context.userId);
    if (!admin) return { ok: false as const };

    await context.supabase
      .from("location_alerts")
      .update({ is_read: true, acknowledged_at: new Date().toISOString() })
      .eq("is_read", false);

    return { ok: true as const };
  });
