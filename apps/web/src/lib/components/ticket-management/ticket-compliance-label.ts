export type TicketComplianceStatus = "comply" | "not_comply" | null;

export function ticketComplianceLabel(value: TicketComplianceStatus): string {
  if (value === "comply") return "Comply";
  if (value === "not_comply") return "Not Comply";
  return "Belum dinilai";
}
