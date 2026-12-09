import { parseSourceTimestamp } from "../../contracts/src/source-timestamp";

/** Fields eligible for the operational ticket. Preserve the complete source separately in the archive. */
export function projectLegacyTicketAttributes(
  sourceRow: Readonly<Record<string, unknown>>,
) {
  function readSourceText(field: string): string | null {
    const value = sourceRow[field];
    if (value === null || typeof value === "string") return value;
    throw new Error("legacy_ticket_attribute_type_invalid");
  }
  const qualityFlags: string[] = [];
  function readSourceTime(
    field: string,
    acceptsLocalTime: boolean,
  ): string | null {
    const text = readSourceText(field);
    if (!text?.trim()) return null;
    const timestamp = parseSourceTimestamp(text);
    if (!timestamp.ok) {
      qualityFlags.push("invalid_" + field);
      return null;
    }
    if (!acceptsLocalTime && timestamp.timezoneMode !== "explicit") {
      qualityFlags.push(field + "_timezone_unverified");
      return null;
    }
    return timestamp.utcTimestamp;
  }
  if (sourceRow.needs_validation !== 0 && sourceRow.needs_validation !== 1) {
    throw new Error("legacy_ticket_validation_flag_invalid");
  }
  return {
    source_witel: readSourceText("witel"),
    summary: readSourceText("summary"),
    owner_group: readSourceText("owner_group"),
    customer_segment: readSourceText("customer_segment"),
    customer_type: readSourceText("customer_type"),
    service_type: readSourceText("service_type"),
    service_no: readSourceText("service_no"),
    actual_solution: readSourceText("description_actual_solution"),
    gamas_incident: readSourceText("ticket_id_gamas"),
    source_ticket: readSourceText("source_ticket"),
    channel: readSourceText("channel"),
    symptom: readSourceText("symptom"),
    classification_flag: readSourceText("classification_flag"),
    classification_path: readSourceText("classification_path"),
    realm: readSourceText("realm"),
    guarantee_status: readSourceText("guarantee_status"),
    flagging_manja: readSourceText("flagging_manja"),
    flagging_datin: readSourceText("flagging_datin"),
    pending_reason: readSourceText("pending_reason"),
    sqm_update_reason: readSourceText("sqm_update_reason"),
    needs_validation: sourceRow.needs_validation === 1,
    validation_reason: readSourceText("validation_reason"),
    status_at: readSourceTime("status_date", true),
    booking_at: readSourceTime("booking_date", true),
    quality_flags: qualityFlags,
  };
}
