CREATE TABLE "ticket_workzone_rollup_state" (
	"singleton" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"rebuilt_at" timestamp with time zone,
	CONSTRAINT "ticket_workzone_rollup_state_singleton_check" CHECK ("ticket_workzone_rollup_state"."singleton"=1)
);
--> statement-breakpoint
CREATE TABLE "ticket_workzone_rollups" (
	"workzone_id" uuid NOT NULL,
	"lifecycle" text NOT NULL,
	"operational_bucket" text NOT NULL,
	"kpi_seg" text NOT NULL,
	"flagging_manja" boolean NOT NULL,
	"flagging_datin" boolean NOT NULL,
	"ticket_count" bigint NOT NULL,
	CONSTRAINT "ticket_workzone_rollups_pk" PRIMARY KEY("workzone_id","lifecycle","operational_bucket","kpi_seg","flagging_manja","flagging_datin"),
	CONSTRAINT "ticket_workzone_rollups_count_check" CHECK ("ticket_workzone_rollups"."ticket_count">0),
	CONSTRAINT "ticket_workzone_rollups_lifecycle_check" CHECK ("ticket_workzone_rollups"."lifecycle" IN ('open','closed','unknown')),
	CONSTRAINT "ticket_workzone_rollups_bucket_check" CHECK ("ticket_workzone_rollups"."operational_bucket" IN ('kpi_customer','kpi_proactive','non_kpi_unspec','non_technical','sqm_update','obsolete','unknown')),
	CONSTRAINT "ticket_workzone_rollups_kpi_seg_check" CHECK ("ticket_workzone_rollups"."kpi_seg" IN ('b2c','b2b','netral','unknown'))
);
--> statement-breakpoint
ALTER TABLE "ticket_workzone_rollups" ADD CONSTRAINT "ticket_workzone_rollups_workzone_id_workzones_id_fk" FOREIGN KEY ("workzone_id") REFERENCES "public"."workzones"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
INSERT INTO public.ticket_workzone_rollup_state (singleton, ready) VALUES (1, false);
--> statement-breakpoint
CREATE FUNCTION public.adjust_ticket_workzone_rollup(
	p_workzone_id uuid,
	p_lifecycle text,
	p_operational_bucket text,
	p_kpi_seg text,
	p_flagging_manja boolean,
	p_flagging_datin boolean,
	p_delta integer
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
	IF p_workzone_id IS NULL THEN
		RETURN;
	END IF;
	IF p_delta = 1 THEN
		INSERT INTO public.ticket_workzone_rollups (
			workzone_id, lifecycle, operational_bucket, kpi_seg, flagging_manja, flagging_datin, ticket_count
		) VALUES (
			p_workzone_id, p_lifecycle, p_operational_bucket, p_kpi_seg, p_flagging_manja, p_flagging_datin, 1
		)
		ON CONFLICT (workzone_id, lifecycle, operational_bucket, kpi_seg, flagging_manja, flagging_datin)
		DO UPDATE SET ticket_count = public.ticket_workzone_rollups.ticket_count + 1;
	ELSIF p_delta = -1 THEN
		DELETE FROM public.ticket_workzone_rollups
		WHERE workzone_id = p_workzone_id
			AND lifecycle = p_lifecycle
			AND operational_bucket = p_operational_bucket
			AND kpi_seg = p_kpi_seg
			AND flagging_manja = p_flagging_manja
			AND flagging_datin = p_flagging_datin
			AND ticket_count = 1;
		IF FOUND THEN
			RETURN;
		END IF;
		UPDATE public.ticket_workzone_rollups
		SET ticket_count = ticket_count - 1
		WHERE workzone_id = p_workzone_id
			AND lifecycle = p_lifecycle
			AND operational_bucket = p_operational_bucket
			AND kpi_seg = p_kpi_seg
			AND flagging_manja = p_flagging_manja
			AND flagging_datin = p_flagging_datin
			AND ticket_count > 1;
		IF NOT FOUND THEN
			RAISE EXCEPTION 'ticket_workzone_rollup_drift';
		END IF;
	ELSE
		RAISE EXCEPTION 'ticket_workzone_rollup_delta_invalid';
	END IF;
END
$$;
--> statement-breakpoint
CREATE FUNCTION public.maintain_ticket_workzone_rollup() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
	IF TG_OP = 'INSERT' THEN
		PERFORM public.adjust_ticket_workzone_rollup(
			NEW.workzone_id, NEW.lifecycle, NEW.operational_bucket, NEW.kpi_seg,
			NEW.flagging_manja IS NOT NULL, NEW.flagging_datin IS NOT NULL, 1
		);
		RETURN NEW;
	ELSIF TG_OP = 'DELETE' THEN
		PERFORM public.adjust_ticket_workzone_rollup(
			OLD.workzone_id, OLD.lifecycle, OLD.operational_bucket, OLD.kpi_seg,
			OLD.flagging_manja IS NOT NULL, OLD.flagging_datin IS NOT NULL, -1
		);
		RETURN OLD;
	ELSIF ROW(OLD.workzone_id, OLD.lifecycle, OLD.operational_bucket, OLD.kpi_seg,
		OLD.flagging_manja IS NOT NULL, OLD.flagging_datin IS NOT NULL)
		IS DISTINCT FROM
		ROW(NEW.workzone_id, NEW.lifecycle, NEW.operational_bucket, NEW.kpi_seg,
		NEW.flagging_manja IS NOT NULL, NEW.flagging_datin IS NOT NULL) THEN
		PERFORM public.adjust_ticket_workzone_rollup(
			OLD.workzone_id, OLD.lifecycle, OLD.operational_bucket, OLD.kpi_seg,
			OLD.flagging_manja IS NOT NULL, OLD.flagging_datin IS NOT NULL, -1
		);
		PERFORM public.adjust_ticket_workzone_rollup(
			NEW.workzone_id, NEW.lifecycle, NEW.operational_bucket, NEW.kpi_seg,
			NEW.flagging_manja IS NOT NULL, NEW.flagging_datin IS NOT NULL, 1
		);
	END IF;
	RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER ticket_workzone_rollups_after_insert
AFTER INSERT ON public.tickets
FOR EACH ROW EXECUTE FUNCTION public.maintain_ticket_workzone_rollup();
--> statement-breakpoint
CREATE TRIGGER ticket_workzone_rollups_after_delete
AFTER DELETE ON public.tickets
FOR EACH ROW EXECUTE FUNCTION public.maintain_ticket_workzone_rollup();
--> statement-breakpoint
CREATE TRIGGER ticket_workzone_rollups_after_dimension_update
AFTER UPDATE OF workzone_id, lifecycle, operational_bucket, kpi_seg, flagging_manja, flagging_datin
ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.maintain_ticket_workzone_rollup();
--> statement-breakpoint
CREATE FUNCTION public.rebuild_ticket_workzone_rollups() RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
	grouped_rows bigint;
BEGIN
	PERFORM pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer', 0));
	DELETE FROM public.ticket_workzone_rollups;
	INSERT INTO public.ticket_workzone_rollups (
		workzone_id, lifecycle, operational_bucket, kpi_seg, flagging_manja, flagging_datin, ticket_count
	)
	SELECT workzone_id, lifecycle, operational_bucket, kpi_seg,
		flagging_manja IS NOT NULL, flagging_datin IS NOT NULL, count(*)
	FROM public.tickets
	WHERE workzone_id IS NOT NULL
	GROUP BY workzone_id, lifecycle, operational_bucket, kpi_seg,
		flagging_manja IS NOT NULL, flagging_datin IS NOT NULL;
	GET DIAGNOSTICS grouped_rows = ROW_COUNT;
	UPDATE public.ticket_workzone_rollup_state
	SET ready = true, rebuilt_at = transaction_timestamp()
	WHERE singleton = 1;
	IF NOT FOUND THEN
		RAISE EXCEPTION 'ticket_workzone_rollup_state_missing';
	END IF;
	RETURN grouped_rows;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.adjust_ticket_workzone_rollup(uuid, text, text, text, boolean, boolean, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.maintain_ticket_workzone_rollup() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.rebuild_ticket_workzone_rollups() FROM PUBLIC;
