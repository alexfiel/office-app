export type TaxStatus = "pending" | "approved" | "paid" | "voided"

/** Normalise the free-text t_status into one of four buckets. Unknown/empty counts as pending. */
export function statusOf(raw: string | null | undefined): TaxStatus {
  const s = (raw ?? "").trim().toLowerCase()
  if (s === "paid") return "paid"
  if (s === "approved") return "approved"
  if (s === "voided") return "voided"
  return "pending"
}

export const STATUS_LABEL: Record<TaxStatus, string> = {
  pending: "Pending approval",
  approved: "Approved",
  paid: "Paid",
  voided: "Voided",
}

/** Filter chips: value is what the server filter expects. */
export const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "pending approval", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "paid", label: "Paid" },
  { value: "voided", label: "Voided" },
] as const

/** "Juan Dela Cruz", "Juan Dela Cruz +2", or "—" when there are no details. */
export function transfereeSummary(details: { nt_transferee?: string | null }[] | null | undefined): string {
  const names = (details ?? []).map((d) => d.nt_transferee?.trim()).filter((n): n is string => !!n)
  const unique = [...new Set(names)]
  if (unique.length === 0) return "—"
  return unique.length === 1 ? unique[0] : `${unique[0]} +${unique.length - 1}`
}

/** Validity dates in 2099+ mean interest is capped. */
export function isMaxInterest(validity: string | Date | null | undefined): boolean {
  if (!validity) return false
  return new Date(validity).getFullYear() >= 2099
}

/** Validity has passed (and isn't the capped sentinel). */
export function isExpired(validity: string | Date | null | undefined, now = new Date()): boolean {
  if (!validity || isMaxInterest(validity)) return false
  return new Date(validity).getTime() < now.getTime()
}

export type RowPermissions = {
  recompute: boolean
  edit: boolean
  void: boolean
  delete: boolean
  pay: boolean
}

/** Which row actions are available for a status (role/override checks happen on click). */
export function rowPermissions(status: TaxStatus): RowPermissions {
  const closed = status === "paid" || status === "voided"
  return {
    recompute: !closed,
    edit: !closed,
    void: status !== "voided",
    delete: !closed,
    pay: status === "approved",
  }
}

/** The one action worth a button for this row; everything else lives in the overflow menu. */
export function primaryAction(status: TaxStatus): "review" | "pay" | "open" {
  if (status === "pending") return "review"
  if (status === "approved") return "pay"
  return "open"
}
