CREATE INDEX "tickets_open_priority_reported" ON "tickets" USING btree ((CASE WHEN "booking_at" IS NOT NULL
		OR upper(btrim("customer_type")) IN
			('HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM')
		THEN 0 ELSE 1 END),"reported_at" DESC NULLS LAST,"id" DESC) WHERE "tickets"."lifecycle"='open';--> statement-breakpoint
CREATE INDEX "tickets_open_scope_priority_reported" ON "tickets" USING btree ("workzone_id",(CASE WHEN "booking_at" IS NOT NULL
		OR upper(btrim("customer_type")) IN
			('HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM')
		THEN 0 ELSE 1 END),"reported_at" DESC NULLS LAST,"id" DESC) WHERE "tickets"."lifecycle"='open';
