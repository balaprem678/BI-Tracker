CREATE TABLE IF NOT EXISTS public.project_checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 250),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_checklist_items_project_position
  ON public.project_checklist_items (project_id, position);

ALTER TABLE public.project_checklist_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.project_checklist_items TO authenticated;
REVOKE UPDATE ON public.project_checklist_items FROM PUBLIC, anon, authenticated;
GRANT UPDATE (is_completed, updated_at)
  ON public.project_checklist_items TO authenticated;

DROP POLICY IF EXISTS "Project members and managers can read checklist items"
  ON public.project_checklist_items;
CREATE POLICY "Project members and managers can read checklist items"
  ON public.project_checklist_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments
      WHERE project_id = project_checklist_items.project_id
        AND user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role IN ('admin', 'sub_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND can_manage_projects = true
    )
  );

DROP POLICY IF EXISTS "Project managers can create checklist items"
  ON public.project_checklist_items;
CREATE POLICY "Project managers can create checklist items"
  ON public.project_checklist_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role IN ('admin', 'sub_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND can_manage_projects = true
    )
  );

DROP POLICY IF EXISTS "Project members and managers can update checklist items"
  ON public.project_checklist_items;
CREATE POLICY "Project members and managers can update checklist items"
  ON public.project_checklist_items
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments
      WHERE project_id = project_checklist_items.project_id
        AND user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role IN ('admin', 'sub_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND can_manage_projects = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.project_assignments
      WHERE project_id = project_checklist_items.project_id
        AND user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role IN ('admin', 'sub_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND can_manage_projects = true
    )
  );

NOTIFY pgrst, 'reload schema';
