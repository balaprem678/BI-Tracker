-- Migration: Create location_alerts table for 500m+ movement notifications
CREATE TABLE IF NOT EXISTS public.location_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  distance_meters INTEGER NOT NULL,
  checkin_lat NUMERIC,
  checkin_lng NUMERIC,
  checkin_location_name TEXT,
  current_lat NUMERIC NOT NULL,
  current_lng NUMERIC NOT NULL,
  current_location_name TEXT,
  accuracy INTEGER,
  is_read BOOLEAN NOT NULL DEFAULT false,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_location_alerts_shift_created
  ON public.location_alerts (shift_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_location_alerts_unread
  ON public.location_alerts (is_read, created_at DESC);

ALTER TABLE public.location_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can insert own location alerts" ON public.location_alerts;
CREATE POLICY "Users can insert own location alerts"
  ON public.location_alerts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view all location alerts" ON public.location_alerts;
CREATE POLICY "Admins can view all location alerts"
  ON public.location_alerts FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update location alerts" ON public.location_alerts;
CREATE POLICY "Admins can update location alerts"
  ON public.location_alerts FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.location_alerts;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
