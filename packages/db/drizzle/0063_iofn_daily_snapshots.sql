CREATE TABLE "iofn_daily_snapshots" (
	"report_month" date NOT NULL,
	"level" text NOT NULL,
	"slot" smallint NOT NULL,
	"unit_id" uuid NOT NULL,
	"day" date NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"rule_revision" integer NOT NULL,
	"values" jsonb NOT NULL,
	CONSTRAINT "iofn_daily_snapshots_report_month_level_slot_unit_id_pk" PRIMARY KEY("report_month","level","slot","unit_id"),
	CONSTRAINT "iofn_snapshot_slot" CHECK ("iofn_daily_snapshots"."slot" IN (0, 1)),
	CONSTRAINT "iofn_snapshot_level" CHECK ("iofn_daily_snapshots"."level" IN ('area', 'region', 'branch', 'service_area', 'workzone')),
	CONSTRAINT "iofn_snapshot_values" CHECK (jsonb_typeof("iofn_daily_snapshots"."values") = 'object')
);
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT ON public.iofn_daily_snapshots TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT, INSERT ON public.iofn_daily_snapshots TO dompis_worker;
		GRANT UPDATE (day, captured_at, rule_revision, "values") ON public.iofn_daily_snapshots TO dompis_worker;
		GRANT SELECT ON public.iofn_target_revisions, public.iofn_targets,
			public.cnop_exclusion_rule_revisions, public.nossa_cnop_ticket_facts TO dompis_worker;
		GRANT SELECT (name) ON public.areas TO dompis_worker;
	END IF;
END $$;
