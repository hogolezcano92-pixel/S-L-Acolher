-- Family portal: completed operational records are visible automatically to linked family members.
-- Documents and photos remain explicitly controlled by the management team.

CREATE OR REPLACE FUNCTION app_private.family_can(pid uuid, permission_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.family_members fm
    JOIN public.patient_family_links pfl ON pfl.family_member_id = fm.id
    WHERE fm.profile_id = auth.uid()
      AND fm.status = 'ativo'
      AND pfl.patient_id = pid
      AND CASE
        WHEN permission_name = 'documents' THEN pfl.can_view_documents
        WHEN permission_name IN ('schedule', 'attendance', 'care_records', 'vital_signs', 'incidents') THEN true
        ELSE false
      END
  );
$function$;

DROP POLICY IF EXISTS care_family_read ON public.care_records;
CREATE POLICY care_family_read ON public.care_records
  FOR SELECT TO authenticated
  USING (is_finalized IS TRUE AND app_private.family_can(patient_id, 'care_records'));

DROP POLICY IF EXISTS vitals_family_read ON public.vital_signs;
CREATE POLICY vitals_family_read ON public.vital_signs
  FOR SELECT TO authenticated
  USING (is_finalized IS TRUE AND app_private.family_can(patient_id, 'vital_signs'));

DROP POLICY IF EXISTS incidents_family_read ON public.incidents;
CREATE POLICY incidents_family_read ON public.incidents
  FOR SELECT TO authenticated
  USING (is_finalized IS TRUE AND app_private.family_can(patient_id, 'incidents'));

DROP POLICY IF EXISTS shifts_family_read ON public.shifts;
CREATE POLICY shifts_family_read ON public.shifts
  FOR SELECT TO authenticated
  USING (app_private.family_can(patient_id, 'schedule'));

DROP POLICY IF EXISTS attendance_family_read ON public.shift_attendance;
CREATE POLICY attendance_family_read ON public.shift_attendance
  FOR SELECT TO authenticated
  USING (app_private.family_can(patient_id, 'attendance'));
