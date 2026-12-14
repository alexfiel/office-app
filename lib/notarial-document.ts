// lib/notarial-document.ts
//
// Notarial document fields as staff edit them, shared by the correction dialog and the server.

export const DOCUMENT_TYPES = ["Notarial", "Court", "Embassy", "Other"] as const;

export interface NotarialFields {
    documentName: string;
    documentType: string;
    /** "Doc No. 52; Page No. 2; Book No. XXI", or "Case No. 123" for court documents. */
    documentNumber: string;
    /** Calendar date, YYYY-MM-DD. */
    notarialDate: string;
    notarizedBy: string;
}

export type NotarialField = keyof NotarialFields;

export const FIELD_LABELS: Record<NotarialField, string> = {
    documentName: "Document title",
    documentType: "Document type",
    documentNumber: "Document number",
    notarialDate: "Notarial date",
    notarizedBy: "Notarized by",
};

export interface DocumentNumberParts {
    docNo: string;
    pageNo: string;
    bookNo: string;
    caseNo: string;
}

/** Split a stored document number into its parts. Unknown formats come back whole in docNo. */
export function parseDocumentNumber(documentNumber: string | null | undefined): DocumentNumberParts {
    const s = (documentNumber || "").trim();
    const parts: DocumentNumberParts = { docNo: "", pageNo: "", bookNo: "", caseNo: "" };
    const court = /^Case No\.\s*(.*)$/i.exec(s);
    if (court) return { ...parts, caseNo: court[1].trim() };
    const notarial = /^Doc No\.\s*(.*?);\s*Page No\.\s*(.*?);\s*Book No\.\s*(.*)$/i.exec(s);
    if (notarial) return { ...parts, docNo: notarial[1].trim(), pageNo: notarial[2].trim(), bookNo: notarial[3].trim() };
    return { ...parts, docNo: s };
}

/** Build the stored document number, in the same format as the new-computation form. */
export function formatDocumentNumber(documentType: string, p: DocumentNumberParts): string {
    return documentType === "Court"
        ? `Case No. ${p.caseNo.trim()}`
        : `Doc No. ${p.docNo.trim()}; Page No. ${p.pageNo.trim()}; Book No. ${p.bookNo.trim()}`;
}

/** Trim, collapse repeated spaces; titles and names are stored in upper case as typed elsewhere. */
export function normalizeFields(f: NotarialFields): NotarialFields {
    const clean = (s: string) => (s || "").replace(/\s+/g, " ").trim();
    return {
        documentName: clean(f.documentName),
        documentType: clean(f.documentType),
        documentNumber: clean(f.documentNumber),
        notarialDate: clean(f.notarialDate),
        notarizedBy: clean(f.notarizedBy),
    };
}

export interface FieldChange {
    field: NotarialField;
    label: string;
    oldValue: string;
    newValue: string;
}

export function diffNotarialFields(before: NotarialFields, after: NotarialFields): FieldChange[] {
    const a = normalizeFields(before);
    const b = normalizeFields(after);
    return (Object.keys(FIELD_LABELS) as NotarialField[])
        .filter((k) => a[k] !== b[k])
        .map((k) => ({ field: k, label: FIELD_LABELS[k], oldValue: a[k], newValue: b[k] }));
}

const isDateKey = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(`${s}T00:00:00`).getTime());

/** Error message for a proposed correction, or null when it can be saved. `todayKey` is YYYY-MM-DD. */
export function correctionError(before: NotarialFields, after: NotarialFields, reason: string, todayKey: string): string | null {
    const f = normalizeFields(after);
    if (!f.documentName) return "Enter the document title.";
    if (!(DOCUMENT_TYPES as readonly string[]).includes(f.documentType)) return "Choose the document type.";
    const parts = parseDocumentNumber(f.documentNumber);
    if (f.documentType === "Court" ? !parts.caseNo : !(parts.docNo && parts.pageNo && parts.bookNo)) {
        return f.documentType === "Court" ? "Enter the case number." : "Enter the Doc, Page and Book numbers.";
    }
    if (!isDateKey(f.notarialDate)) return "Enter a valid notarial date.";
    if (f.notarialDate > todayKey) return "The notarial date cannot be in the future.";
    if (!f.notarizedBy) return "Enter who notarized the document.";
    if (diffNotarialFields(before, f).length === 0) return "Nothing was changed.";
    if ((reason || "").trim().length < 10) return "Explain the correction (at least 10 characters), e.g. what the document actually shows.";
    return null;
}

export interface CorrectionPermissionInput {
    role?: string | null;
    userId: string;
    /** Who encoded the notarial document. */
    documentCreatorId?: string | null;
    /** Who created each computation (NewTransferTax) on the document. */
    computationCreatorIds: (string | null | undefined)[];
}

/**
 * Who may correct a notarial document: the person who created its computation (or the document
 * itself), and administrators, who can override for anyone's document.
 */
export function canCorrectNotarialDocument(p: CorrectionPermissionInput): boolean {
    if (p.role === "ADMIN") return true;
    if (!p.userId) return false;
    return p.documentCreatorId === p.userId || p.computationCreatorIds.includes(p.userId);
}

/**
 * Once a transaction is paid its amount is fixed by the receipt. Only an administrator may still
 * correct the notarial date then, and paid transactions keep their amounts.
 */
export function canCorrectNotarialDate(role: string | null | undefined, anyPaid: boolean): boolean {
    return !anyPaid || role === "ADMIN";
}
