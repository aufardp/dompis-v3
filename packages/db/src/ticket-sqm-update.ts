import { and, eq, sql } from "drizzle-orm";
import type { BunSQLDatabase } from "drizzle-orm/bun-sql";
import { classifyOperationalBucket } from "../../contracts/src/operational-bucket";
import { resolveNossaClassificationCategory } from "../../contracts/src/nossa-symptom-classification";
import { appendAuditEvent } from "./audit";
import {
  loadAuthorizationContext,
  ticketAccessPredicate,
  type AuthorizationContext,
} from "./authorization";
import * as schema from "./schema";

type TicketSqmUpdateDatabase = Pick<
  BunSQLDatabase<typeof schema>,
  "transaction"
>;

export type TicketSqmUpdateResult =
  | { readonly kind: "updated"; readonly bucket: string }
  | { readonly kind: "unchanged"; readonly bucket: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "not_open" }
  | { readonly kind: "not_eligible" }
  | { readonly kind: "authorization_changed" };

/** Set or clear the local SQM Update marker without allowing a NOSSA writer race. */
export async function setTicketSqmUpdateReason(
  database: TicketSqmUpdateDatabase,
  context: AuthorizationContext,
  incident: string,
  reason: string | null,
  requestId: string,
  sessionTokenHash: Uint8Array,
): Promise<TicketSqmUpdateResult> {
  return database.transaction(async (transaction) => {
    await transaction.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0))`,
    );
    const currentContext = await loadAuthorizationContext(
      transaction,
      sessionTokenHash,
    );
    if (
      !currentContext ||
      currentContext.userId !== context.userId ||
      !currentContext.permissions.has("tickets.read") ||
      !currentContext.permissions.has("tickets.sqm_update")
    ) {
      return { kind: "authorization_changed" };
    }
    const [ticket] = await transaction
      .select({
        id: schema.tickets.id,
        lifecycle: schema.tickets.lifecycle,
        operationalBucket: schema.tickets.operationalBucket,
        sourceTicket: schema.tickets.sourceTicket,
        channel: schema.tickets.channel,
        classificationFlag: schema.tickets.classificationFlag,
        classificationPath: schema.tickets.classificationPath,
        symptom: schema.tickets.symptom,
        jenisTiket1: schema.tickets.jenisTiket1,
        jenisTiket2: schema.tickets.jenisTiket2,
        sqmUpdateReason: schema.tickets.sqmUpdateReason,
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.incident, incident),
          ticketAccessPredicate(currentContext, "tickets.sqm_update"),
        ),
      )
      .for("update")
      .limit(1);

    if (!ticket) return { kind: "not_found" };
    if (ticket.lifecycle !== "open") return { kind: "not_open" };
    if (reason === null && !ticket.sqmUpdateReason?.trim())
      return { kind: "unchanged", bucket: ticket.operationalBucket };
    if (
      ticket.operationalBucket !== "kpi_proactive" &&
      ticket.operationalBucket !== "sqm_update"
    ) {
      return { kind: "not_eligible" };
    }

    const bucket = classifyOperationalBucket({
      sourceTicket: ticket.sourceTicket,
      channel: ticket.channel,
      classificationFlag: resolveNossaClassificationCategory(
        ticket.classificationFlag,
        ticket.symptom,
      ),
      classificationPath: ticket.classificationPath,
      ticketTypeOne: ticket.jenisTiket1,
      ticketTypeTwo: ticket.jenisTiket2,
      sqmUpdateReason: reason,
    });
    if (reason !== null && bucket !== "sqm_update")
      return { kind: "not_eligible" };
    if (
      reason !== null &&
      ticket.sqmUpdateReason === reason &&
      ticket.operationalBucket === bucket
    ) {
      return { kind: "unchanged", bucket };
    }

    const [updatedTicket] = await transaction
      .update(schema.tickets)
      .set({
        sqmUpdateReason: reason,
        operationalBucket: bucket,
        version: sql`${schema.tickets.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.tickets.id, ticket.id))
      .returning({
        operationalBucket: schema.tickets.operationalBucket,
      });
    if (!updatedTicket) throw new Error("ticket_sqm_update_write_failed");

    const [revision] = await transaction
      .update(schema.syncRevision)
      .set({
        revision: sql`${schema.syncRevision.revision} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.syncRevision.singleton, true))
      .returning({ revision: schema.syncRevision.revision });
    if (!revision) throw new Error("ticket_revision_update_failed");
    await transaction.execute(
      sql`SELECT pg_notify('tickets_changed', ${String(revision.revision)})`,
    );

    await appendAuditEvent(transaction, {
      actorId: currentContext.userId,
      action:
        reason === null
          ? "ticket.sqm_update_cleared"
          : "ticket.sqm_update_marked",
      targetId: ticket.id,
      requestId,
      metadata: {
        fromBucket: ticket.operationalBucket,
        toBucket: updatedTicket.operationalBucket,
      },
    });

    return { kind: "updated", bucket: updatedTicket.operationalBucket };
  });
}
