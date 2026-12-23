CREATE TABLE "pengawalan_topics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" varchar(100) NOT NULL,
	"title" varchar(120) NOT NULL,
	"summary" varchar(500) NOT NULL,
	"area_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"destination" text NOT NULL,
	"external_url" varchar(500),
	"publication" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengawalan_topics_slug_unique" UNIQUE("slug"),
	CONSTRAINT "pengawalan_topic_title" CHECK (length(btrim("pengawalan_topics"."title")) > 0),
	CONSTRAINT "pengawalan_topic_dates" CHECK ("pengawalan_topics"."start_date" <= "pengawalan_topics"."end_date"),
	CONSTRAINT "pengawalan_topic_publication" CHECK ("pengawalan_topics"."publication" IN ('draft','published','archived')),
	CONSTRAINT "pengawalan_topic_destination" CHECK (("pengawalan_topics"."destination" = 'cnop' AND "pengawalan_topics"."external_url" IS NULL) OR ("pengawalan_topics"."destination" = 'external' AND "pengawalan_topics"."external_url" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "pengawalan_topics" ADD CONSTRAINT "pengawalan_topics_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengawalan_topics" ADD CONSTRAINT "pengawalan_topics_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengawalan_topics" ADD CONSTRAINT "pengawalan_topics_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO public.permissions (code, description) VALUES
	('pengawalan.read', 'Lihat kegiatan pengawalan'),
	('pengawalan.manage', 'Kelola kegiatan pengawalan')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code = 'superadmin' AND p.code IN ('pengawalan.read','pengawalan.manage')
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT, INSERT ON public.pengawalan_topics TO dompis_api;
		GRANT UPDATE (title, summary, area_id, start_date, end_date, destination, external_url, publication, version, updated_by, updated_at)
			ON public.pengawalan_topics TO dompis_api;
	END IF;
END $$;
