-- Keep automatic family access effective with older deployed or cached app bundles.
CREATE OR REPLACE FUNCTION app_private.enforce_family_auto_permissions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  NEW.can_view_schedule := true;
  NEW.can_view_attendance := true;
  NEW.can_view_care_records := true;
  NEW.can_view_vital_signs := true;
  NEW.can_view_incidents := true;
  IF TG_OP = 'INSERT' THEN
    NEW.can_view_documents := false;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS patient_family_links_auto_permissions ON public.patient_family_links;
CREATE TRIGGER patient_family_links_auto_permissions
BEFORE INSERT OR UPDATE ON public.patient_family_links
FOR EACH ROW EXECUTE FUNCTION app_private.enforce_family_auto_permissions();

CREATE OR REPLACE FUNCTION app_private.enforce_finalized_family_release()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.is_finalized IS TRUE THEN
    NEW.released_to_family := true;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS care_records_auto_family_release ON public.care_records;
CREATE TRIGGER care_records_auto_family_release
BEFORE INSERT OR UPDATE ON public.care_records
FOR EACH ROW EXECUTE FUNCTION app_private.enforce_finalized_family_release();

DROP TRIGGER IF EXISTS vital_signs_auto_family_release ON public.vital_signs;
CREATE TRIGGER vital_signs_auto_family_release
BEFORE INSERT OR UPDATE ON public.vital_signs
FOR EACH ROW EXECUTE FUNCTION app_private.enforce_finalized_family_release();

DROP TRIGGER IF EXISTS incidents_auto_family_release ON public.incidents;
CREATE TRIGGER incidents_auto_family_release
BEFORE INSERT OR UPDATE ON public.incidents
FOR EACH ROW EXECUTE FUNCTION app_private.enforce_finalized_family_release();
