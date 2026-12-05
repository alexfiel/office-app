export const DEFAULT_HEAD_OF_OFFICE = {
  id: "default-head-of-office",
  name: "HUBERT M. INAS, CPA, BCLTE",
  designation: "City Treasurer",
  office: "Office of the City Treasurer",
  signatureUrl: "",
  isHeadOfOffice: true,
  isActive: true,
};

export type SignatoryData = {
  id?: string;
  name: string;
  designation: string;
  office?: string | null;
  signatureUrl?: string | null;
  isHeadOfOffice?: boolean;
  isActive?: boolean;
};

/** What a report needs to print the "Approved by" block. */
export type Approver = Pick<SignatoryData, "name" | "designation">;

/** Roles that can add, edit, delete and set the active signatory (and view the list). */
export const SIGNATORY_MANAGER_ROLES = ["ADMIN", "APPROVER"] as const

export function canManageSignatories(role?: string | null): boolean {
  return (SIGNATORY_MANAGER_ROLES as readonly string[]).includes(role ?? "")
}
