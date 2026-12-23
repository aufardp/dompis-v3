ALTER TABLE "pengawalan_topics" ADD COLUMN "internal_path" varchar(500);--> statement-breakpoint
ALTER TABLE "pengawalan_topics" ADD CONSTRAINT "pengawalan_topic_internal_path_kind" CHECK ("pengawalan_topics"."internal_path" IS NULL OR "pengawalan_topics"."destination" = 'cnop');
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT UPDATE (internal_path) ON public.pengawalan_topics TO dompis_api;
	END IF;
END $$;
