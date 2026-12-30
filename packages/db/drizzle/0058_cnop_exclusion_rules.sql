CREATE TABLE "cnop_exclusion_rule_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"revision" integer NOT NULL,
	"rules" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cnop_exclusion_rule_revisions_revision_unique" UNIQUE("revision"),
	CONSTRAINT "cnop_exclusion_revision_positive" CHECK ("cnop_exclusion_rule_revisions"."revision" > 0),
	CONSTRAINT "cnop_exclusion_rules_bounded" CHECK (CASE WHEN jsonb_typeof("cnop_exclusion_rule_revisions"."rules") = 'array'
		THEN jsonb_array_length("cnop_exclusion_rule_revisions"."rules") <= 32 ELSE false END)
);
--> statement-breakpoint
ALTER TABLE "cnop_exclusion_rule_revisions" ADD CONSTRAINT "cnop_exclusion_rule_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO public.cnop_exclusion_rule_revisions(revision, rules) VALUES (1,
	'[{"term":"TELKOMSEL","enabled":true},{"term":"DOUBLE TICKET","enabled":true},{"term":"POWER","enabled":true},{"term":"CANCEL TIKET","enabled":true},{"term":"CRA ACTIVITY","enabled":true}]'::jsonb);
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT, INSERT (revision, rules, created_by) ON public.cnop_exclusion_rule_revisions TO dompis_api;
	END IF;
END $$;
