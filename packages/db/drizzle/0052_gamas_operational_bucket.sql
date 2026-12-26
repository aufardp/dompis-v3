SET LOCAL lock_timeout = '3s';--> statement-breakpoint
ALTER TABLE "tickets"
	DROP CONSTRAINT "tickets_bucket_check",
	ADD CONSTRAINT "tickets_bucket_check" CHECK ("operational_bucket" IN ('kpi_customer','kpi_proactive','non_kpi_unspec','non_technical','sqm_update','obsolete','unknown','gamas'));--> statement-breakpoint
ALTER TABLE "ticket_workzone_rollups"
	DROP CONSTRAINT "ticket_workzone_rollups_bucket_check",
	ADD CONSTRAINT "ticket_workzone_rollups_bucket_check" CHECK ("operational_bucket" IN ('kpi_customer','kpi_proactive','non_kpi_unspec','non_technical','sqm_update','obsolete','unknown','gamas'));
