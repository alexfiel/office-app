"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { computeTransaction } from "@/lib/transfer-tax-compute";
import { loadHolidayRules, rebuildTransferTaxTotals } from "@/lib/transfer-tax-service";
import { toDateKey } from "@/lib/working-days";
import { withdrawOrMessage } from "@/lib/payments/transfer-tax-bills";
import {
    canCorrectNotarialDate,
    canCorrectNotarialDocument,
    correctionError,
    diffNotarialFields,
    normalizeFields,
    type NotarialFields,
} from "@/lib/notarial-document";

const isPaid = (status: string | null | undefined) => (status || "").toLowerCase() === "paid";
const isVoided = (status: string | null | undefined) => (status || "").toLowerCase() === "voided";

export interface LinkedTransaction {
    id: string;
    controlNumber: string;
    status: string;
    totalAmountDue: number;
    validity: string;
}

export interface CorrectionHistoryItem {
    id: string;
    field: string;
    oldValue: string;
    newValue: string;
    reason: string;
    correctedByName: string;
    createdAt: string;
}

export interface CorrectionContext {
    fields: NotarialFields;
    transactions: LinkedTransaction[];
    history: CorrectionHistoryItem[];
    /** Only the computation's creator, or an administrator, may correct. */
    canCorrect: boolean;
    /** A paid transaction fixes the amount: only an administrator may still correct the date. */
    dateLocked: boolean;
    /** An administrator correcting the date of a document with a paid transaction. */
    paidKeepsAmount: boolean;
}

/** The signed-in user, with the role as stored (never trusted from the browser). */
async function currentUser() {
    const session = await auth();
    if (!session?.user?.id) return null;
    return prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, name: true, email: true, role: true } });
}

type LoadedDocument = NonNullable<Awaited<ReturnType<typeof loadDocument>>>;

function permissions(user: { id: string; role: string | null }, doc: LoadedDocument) {
    const anyPaid = doc.newTransferTaxes.some((t) => isPaid(t.t_status));
    return {
        canCorrect: canCorrectNotarialDocument({
            role: user.role,
            userId: user.id,
            documentCreatorId: doc.userId,
            computationCreatorIds: doc.newTransferTaxes.map((t) => t.t_userId),
        }),
        canChangeDate: canCorrectNotarialDate(user.role, anyPaid),
        anyPaid,
    };
}

const NOT_ALLOWED = "Only the person who created this computation, or an administrator, can correct its notarial document.";

async function loadDocument(notarialId: string) {
    return prisma.notarialDocument.findUnique({
        where: { id: notarialId },
        include: {
            newTransferTaxes: { include: { t_transfertaxdetails: true }, orderBy: { t_controlNumber: "asc" } },
            corrections: { orderBy: { createdAt: "desc" } },
        },
    });
}

const fieldsOf = (doc: LoadedDocument): NotarialFields => ({
    documentName: doc.documentName,
    documentType: doc.documentType,
    documentNumber: doc.documentNumber,
    notarialDate: toDateKey(doc.notarialDate),
    notarizedBy: doc.notarizedBy,
});

const validityText = (d: Date) =>
    d.getFullYear() >= 2099 ? "MAXIMUM INTEREST REACHED" : d.toLocaleDateString("en-US").toUpperCase();

export async function getNotarialCorrectionContext(notarialId: string): Promise<{ error?: string; context?: CorrectionContext }> {
    const user = await currentUser();
    if (!user) return { error: "Unauthorized. Please log in." };
    const doc = await loadDocument(notarialId);
    if (!doc) return { error: "Notarial document not found." };
    const can = permissions(user, doc);

    return {
        context: {
            fields: fieldsOf(doc),
            transactions: doc.newTransferTaxes.map((t) => ({
                id: t.id,
                controlNumber: t.t_controlNumber,
                status: t.t_status,
                totalAmountDue: Number(t.t_TotalAmountDue),
                validity: validityText(t.t_validity),
            })),
            history: doc.corrections.map((c) => ({
                id: c.id,
                field: c.field,
                oldValue: c.oldValue,
                newValue: c.newValue,
                reason: c.reason,
                correctedByName: c.correctedByName,
                createdAt: c.createdAt.toISOString(),
            })),
            canCorrect: can.canCorrect,
            dateLocked: !can.canChangeDate,
            paidKeepsAmount: can.anyPaid && can.canChangeDate,
        },
    };
}

export interface DateImpact {
    controlNumber: string;
    status: string;
    oldTotal: number;
    newTotal: number;
    oldValidity: string;
    newValidity: string;
    /** "recompute" | "unchanged (paid)" | "unchanged (voided)" */
    effect: string;
}

/** What a new notarial date would do to each linked transaction. Read-only. */
export async function previewNotarialDateChange(notarialId: string, newDateKey: string): Promise<{ error?: string; impacts?: DateImpact[] }> {
    const user = await currentUser();
    if (!user) return { error: "Unauthorized. Please log in." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDateKey)) return { error: "Enter a valid date." };
    const doc = await loadDocument(notarialId);
    if (!doc) return { error: "Notarial document not found." };
    if (!permissions(user, doc).canCorrect) return { error: NOT_ALLOWED };
    const holidays = await loadHolidayRules();

    return {
        impacts: doc.newTransferTaxes.map((t) => {
            const base = {
                controlNumber: t.t_controlNumber,
                status: t.t_status,
                oldTotal: Number(t.t_TotalAmountDue),
                oldValidity: validityText(t.t_validity),
            };
            if (isPaid(t.t_status) || isVoided(t.t_status)) {
                return { ...base, newTotal: base.oldTotal, newValidity: base.oldValidity, effect: isPaid(t.t_status) ? "unchanged (paid)" : "unchanged (voided)" };
            }
            const r = computeTransaction(t.t_transfertaxdetails, { notarialDate: new Date(newDateKey), asOf: t.t_DateCompute, holidays });
            return { ...base, newTotal: r.totalAmountDue, newValidity: r.validityDate, effect: "recompute" };
        }),
    };
}

export async function correctNotarialDocument(notarialId: string, proposed: NotarialFields, reason: string) {
    try {
        const user = await currentUser();
        if (!user) return { error: "Unauthorized. Please log in." };

        const doc = await loadDocument(notarialId);
        if (!doc) return { error: "Notarial document not found." };
        const can = permissions(user, doc);
        if (!can.canCorrect) return { error: NOT_ALLOWED };

        const before = fieldsOf(doc);
        const after = normalizeFields(proposed);
        const invalid = correctionError(before, after, reason, toDateKey(new Date()));
        if (invalid) return { error: invalid };

        const changes = diffNotarialFields(before, after);
        const dateChanged = changes.some((c) => c.field === "notarialDate");
        if (dateChanged && !can.canChangeDate) {
            return { error: "A transaction on this document is already paid, so only an administrator can correct the notarial date." };
        }

        // The amounts change: cancel the ETRACS orders of payment of the affected transactions first.
        if (dateChanged) {
            for (const t of doc.newTransferTaxes) {
                if (isPaid(t.t_status) || isVoided(t.t_status)) continue;
                const withdrawError = await withdrawOrMessage(t.id, user.id, { note: "Notarial date corrected" });
                if (withdrawError) return { error: `${t.t_controlNumber}: ${withdrawError}` };
            }
        }

        const holidays = dateChanged ? await loadHolidayRules() : [];
        const recomputed: string[] = [];
        const reapproval: string[] = [];

        await prisma.$transaction(async (db) => {
            await db.notarialDocument.update({
                where: { id: notarialId },
                data: {
                    documentName: after.documentName,
                    documentType: after.documentType,
                    documentNumber: after.documentNumber,
                    // Same storage as a new document: the calendar date at UTC midnight.
                    notarialDate: new Date(after.notarialDate),
                    notarizedBy: after.notarizedBy,
                },
            });

            await db.notarialDocumentCorrection.createMany({
                data: changes.map((c) => ({
                    notarialDocumentId: notarialId,
                    field: c.label,
                    oldValue: c.oldValue,
                    newValue: c.newValue,
                    reason: reason.trim(),
                    correctedById: user.id,
                    correctedByName: user.name || user.email || user.id,
                })),
            });

            if (dateChanged) {
                for (const t of doc.newTransferTaxes) {
                    if (isPaid(t.t_status) || isVoided(t.t_status)) continue;
                    // Penalties stay as of the original computation date; only the start date changes.
                    await rebuildTransferTaxTotals(db, t.id, t.t_DateCompute, holidays);
                    recomputed.push(t.t_controlNumber);
                    if ((t.t_status || "").toLowerCase() === "approved") {
                        await db.newTransferTax.update({
                            where: { id: t.id },
                            data: {
                                t_status: "pending approval",
                                t_approvedDate: null,
                                t_approvedBy: null,
                                t_approvalRemarks: "Notarial date corrected - requires re-approval",
                            },
                        });
                        reapproval.push(t.t_controlNumber);
                    }
                }
            }
        }, { timeout: 60000, maxWait: 10000 });

        revalidatePath("/viewTransferTaxList");
        revalidatePath(`/newTransferTax/summary/${notarialId}`);
        return { success: true, changed: changes.map((c) => c.label), recomputed, reapproval };
    } catch (error) {
        console.error("Error correcting notarial document:", error);
        return { error: "Failed to save the correction." };
    }
}
