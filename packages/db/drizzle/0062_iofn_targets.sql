CREATE TABLE "iofn_target_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"revision" integer NOT NULL,
	"effective_month" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "iofn_target_revisions_revision_unique" UNIQUE("revision"),
	CONSTRAINT "iofn_revision_month_valid" CHECK (("iofn_target_revisions"."revision" = 1 AND "iofn_target_revisions"."effective_month" IS NULL) OR
		("iofn_target_revisions"."revision" > 1 AND "iofn_target_revisions"."effective_month" IS NOT NULL AND isfinite("iofn_target_revisions"."effective_month")
		AND extract(day FROM "iofn_target_revisions"."effective_month") = 1))
);
--> statement-breakpoint
CREATE TABLE "iofn_targets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"revision_id" uuid NOT NULL,
	"pi" smallint NOT NULL,
	"lower_bp" smallint NOT NULL,
	"upper_bp" smallint,
	CONSTRAINT "iofn_target_revision_pi_unique" UNIQUE("revision_id","pi"),
	CONSTRAINT "iofn_target_values_valid" CHECK ("iofn_targets"."pi" BETWEEN 1 AND 24 AND "iofn_targets"."lower_bp" BETWEEN 0 AND 10000
		AND (("iofn_targets"."pi" IN (3, 17, 22, 23, 24) AND "iofn_targets"."upper_bp" IS NOT NULL AND "iofn_targets"."upper_bp" BETWEEN "iofn_targets"."lower_bp" AND 10000)
		OR ("iofn_targets"."pi" NOT IN (3, 17, 22, 23, 24) AND "iofn_targets"."upper_bp" IS NULL)))
);
--> statement-breakpoint
ALTER TABLE "iofn_target_revisions" ADD CONSTRAINT "iofn_target_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iofn_targets" ADD CONSTRAINT "iofn_targets_revision_id_iofn_target_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."iofn_target_revisions"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
WITH baseline AS (
	INSERT INTO public.iofn_target_revisions (revision) VALUES (1) RETURNING id
)
INSERT INTO public.iofn_targets (revision_id, pi, lower_bp, upper_bp)
SELECT baseline.id, seed.pi, seed.lower_bp, seed.upper_bp
FROM baseline CROSS JOIN (VALUES
	(1, 9171, NULL), (2, 9852, NULL), (3, 9850, 9960), (4, 9525, NULL), (5, 9500, NULL),
	(6, 9100, NULL), (7, 9500, NULL), (8, 9000, NULL), (9, 9600, NULL), (10, 9200, NULL), (11, 9500, NULL),
	(12, 7300, NULL), (13, 9100, NULL), (14, 8200, NULL), (15, 9100, NULL), (16, 9100, NULL), (17, 9970, 9996),
	(18, 9200, NULL), (19, 7900, NULL), (20, 9000, NULL), (21, 9000, NULL),
	(22, 8830, 9130), (23, 8830, 9130), (24, 9350, 9490)
) AS seed(pi, lower_bp, upper_bp);
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT, INSERT (revision, effective_month, created_by) ON public.iofn_target_revisions TO dompis_api;
		GRANT SELECT, INSERT (revision_id, pi, lower_bp, upper_bp) ON public.iofn_targets TO dompis_api;
	END IF;
END $$;
