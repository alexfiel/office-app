// lib/transfer-tax-service.ts
//
// Server-only: recompute a NewTransferTax from its stored detail rows with the
// shared calculator, then write the per-row allocations and the header totals.
// Every path that changes amounts (save, edit, recompute, payment) ends here,
// so the header always equals the sum of its groups.

import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeTransaction, validityForStorage, type TransactionResult } from "@/lib/transfer-tax-compute";
import type { HolidayRule } from "@/lib/working-days";

type Db = PrismaClient | Prisma.TransactionClient;

export async function loadHolidayRules(db: Db = prisma): Promise<HolidayRule[]> {
    const rows = await db.holiday.findMany({ select: { date: true, recurring: true } });
    return rows.map((h) => ({ date: h.date.toISOString().slice(0, 10), recurring: h.recurring }));
}

export async function rebuildTransferTaxTotals(
    db: Db,
    taxId: string,
    asOf: Date,
    holidays?: HolidayRule[]
) {
    const tax = await db.newTransferTax.findUnique({
        where: { id: taxId },
        include: { notarialDocument: true, t_transfertaxdetails: true },
    });
    if (!tax || !tax.notarialDocument) throw new Error(`Transfer tax ${taxId} not found`);

    const result = computeTransaction(tax.t_transfertaxdetails, {
        notarialDate: tax.notarialDocument.notarialDate,
        asOf,
        holidays: holidays ?? (await loadHolidayRules(db)),
        voided: (tax.t_status || "").toLowerCase() === "voided",
    });

    for (const group of result.groups) {
        for (let i = 0; i < group.details.length; i++) {
            const row = group.result.rows[i];
            await db.newTransferTaxDetails.update({
                where: { id: group.details[i].id },
                data: {
                    nt_taxbase: row.taxBase,
                    nt_transfertaxDue: row.basicTaxDue,
                    nt_surcharge: row.surcharge,
                    nt_interest: row.interest,
                    nt_totalTransferTaxDue: row.totalDue,
                },
            });
        }
    }

    await db.newTransferTax.update({
        where: { id: taxId },
        data: {
            t_TotalMarketValue: result.totalMarketValue,
            t_TotalConsiderationValue: result.totalConsideration,
            t_TaxBase: result.taxBase,
            t_TotalSurcharge: result.surcharge,
            t_TotalInterest: result.interest,
            t_TotalAmountDue: result.totalAmountDue,
            t_DateCompute: asOf,
            t_daysElapsed: result.daysElapsed,
            t_validity: validityForStorage(result.validityDateValue),
        },
    });

    return result as TransactionResult<(typeof tax.t_transfertaxdetails)[number]>;
}
