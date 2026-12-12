DROP INDEX "semesta_export_jobs_expiry";--> statement-breakpoint
ALTER TABLE "semesta_export_jobs" ADD COLUMN "lease_worker_id" uuid;--> statement-breakpoint
ALTER TABLE "semesta_export_jobs" ADD COLUMN "lease_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "semesta_export_jobs_expired_lease" ON "semesta_export_jobs" USING btree ("lease_until") WHERE "semesta_export_jobs"."status"='running';--> statement-breakpoint
CREATE INDEX "semesta_export_jobs_expiry" ON "semesta_export_jobs" USING btree ("expires_at") WHERE "semesta_export_jobs"."status" IN ('queued','running','succeeded','failed');--> statement-breakpoint
ALTER TABLE "semesta_export_jobs" ADD CONSTRAINT "semesta_export_jobs_lease_check" CHECK (("semesta_export_jobs"."status"='running' AND "semesta_export_jobs"."lease_worker_id" IS NOT NULL AND "semesta_export_jobs"."lease_until" IS NOT NULL) OR ("semesta_export_jobs"."status"<>'running' AND "semesta_export_jobs"."lease_worker_id" IS NULL AND "semesta_export_jobs"."lease_until" IS NULL));
