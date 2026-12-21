export const SUPPORT_STATUSES = ["NEW","IN_PROGRESS","WAITING_CUSTOMER","RESOLVED","CLOSED"] as const;
export function isOpenTicket(status: string) { return status !== "RESOLVED" && status !== "CLOSED"; }
export function visibleMessages<T extends { internal: boolean }>(messages: T[], staff: boolean) {
  return staff ? messages : messages.filter((m) => !m.internal);
}
