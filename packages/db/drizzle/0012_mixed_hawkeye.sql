CREATE TABLE "sync_request_gate" (
	"gate_key" text PRIMARY KEY NOT NULL,
	"next_allowed_at" timestamp with time zone NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"auth_paused" boolean DEFAULT false NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"circuit_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_request_gate_key_check" CHECK ("sync_request_gate"."gate_key"='nossa'),
	CONSTRAINT "sync_request_gate_failure_count_check" CHECK ("sync_request_gate"."consecutive_failures" BETWEEN 0 AND 3),
	CONSTRAINT "sync_request_gate_lease_pair_check" CHECK (("sync_request_gate"."lease_token" IS NULL)=("sync_request_gate"."lease_until" IS NULL)),
	CONSTRAINT "sync_request_gate_circuit_state_check" CHECK (("sync_request_gate"."consecutive_failures"<3 AND "sync_request_gate"."circuit_until" IS NULL) OR ("sync_request_gate"."consecutive_failures"=3 AND "sync_request_gate"."circuit_until" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO public.sync_request_gate (gate_key, next_allowed_at)
VALUES ('nossa', '-infinity'::timestamptz);
