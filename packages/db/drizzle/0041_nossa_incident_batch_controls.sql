ALTER TABLE "sync_ingestion_batch_items" DROP CONSTRAINT "sync_ingestion_batch_items_status_check";--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" DROP CONSTRAINT "sync_ingestion_batches_status_check";--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" DROP CONSTRAINT "sync_ingestion_batches_counters_check";--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" DROP CONSTRAINT "sync_ingestion_batches_terminal_check";--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD COLUMN "cancelled_items" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD COLUMN "cancel_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_ingestion_batch_items" ADD CONSTRAINT "sync_ingestion_batch_items_status_check" CHECK ("sync_ingestion_batch_items"."status" IN ('queued','processing','succeeded','not_found','failed','expired','cancelled'));--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD CONSTRAINT "sync_ingestion_batches_status_check" CHECK ("sync_ingestion_batches"."status" IN ('queued','processing','cancelling','succeeded','partial','failed','expired','cancelled'));--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD CONSTRAINT "sync_ingestion_batches_counters_check" CHECK ("sync_ingestion_batches"."completed_items" BETWEEN 0 AND "sync_ingestion_batches"."total_items" AND "sync_ingestion_batches"."succeeded_items" >= 0 AND "sync_ingestion_batches"."not_found_items" >= 0 AND "sync_ingestion_batches"."failed_items" >= 0 AND "sync_ingestion_batches"."expired_items" >= 0 AND "sync_ingestion_batches"."cancelled_items" >= 0 AND "sync_ingestion_batches"."completed_items"="sync_ingestion_batches"."succeeded_items"+"sync_ingestion_batches"."not_found_items"+"sync_ingestion_batches"."failed_items"+"sync_ingestion_batches"."expired_items"+"sync_ingestion_batches"."cancelled_items");--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD CONSTRAINT "sync_ingestion_batches_terminal_check" CHECK (("sync_ingestion_batches"."status" IN ('queued','processing','cancelling') AND "sync_ingestion_batches"."finished_at" IS NULL) OR ("sync_ingestion_batches"."status" IN ('succeeded','partial','failed','expired','cancelled') AND "sync_ingestion_batches"."finished_at" IS NOT NULL));
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT UPDATE (status, cancel_requested_at, finished_at) ON public.sync_ingestion_batches TO dompis_api;
	END IF;
END $$;
