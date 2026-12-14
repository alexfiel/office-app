// Read-only: list NewTransferTax records whose stored totals differ from the corrected
// computation (as of each record's own computation date). Changes nothing.
//   npx tsx scripts/audit-transfer-tax.ts
import { PrismaClient } from "@prisma/client";
import { computeTransaction } from "../lib/transfer-tax-compute";

const prisma = new PrismaClient();

async function holidays() {
    try {
        const rows = await prisma.holiday.findMany({ select: { date: true, recurring: true } });
        return rows.map((h) => ({ date: h.date.toISOString().slice(0, 10), recurring: h.recurring }));
    } catch {
        console.warn("Holiday table not found (migration not applied yet): weekends only.\n");
        return [];
    }
}

async function main() {
    const rules = await holidays();
    const taxes = await prisma.newTransferTax.findMany({
        include: { notarialDocument: true, t_transfertaxdetails: true },
        orderBy: { t_controlNumber: "asc" },
    });

    let mismatches = 0;
    for (const tax of taxes) {
        // Voided records keep their original figures for the audit trail.
        if ((tax.t_status || "").toLowerCase() === "voided") continue;
        const r = computeTransaction(tax.t_transfertaxdetails, {
            notarialDate: tax.notarialDocument.notarialDate,
            asOf: tax.t_DateCompute,
            holidays: rules,
            voided: (tax.t_status || "").toLowerCase() === "voided",
        });
        const stored = { base: Number(tax.t_TaxBase), total: Number(tax.t_TotalAmountDue) };
        const diff = Math.round((r.totalAmountDue - stored.total) * 100) / 100;
        // A one-centavo difference is only rounding of the old unrounded amounts.
        if (Math.abs(diff) > 0.011 || Math.abs(r.taxBase - stored.base) > 0.011) {
            mismatches++;
            console.log(
                `${tax.t_controlNumber} [${tax.t_status}] props=${tax.t_transfertaxdetails.length} groups=${r.groups.length}` +
                `\n   tax base  stored ${stored.base.toFixed(2)}  correct ${r.taxBase.toFixed(2)}` +
                `\n   total due stored ${stored.total.toFixed(2)}  correct ${r.totalAmountDue.toFixed(2)}  (diff ${diff.toFixed(2)})`
            );
        }
    }
    console.log(`\n${mismatches} of ${taxes.length} records differ.`);
}

main().finally(() => prisma.$disconnect());
