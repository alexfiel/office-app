import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Banknote, FileBarChart, History, FileText } from "lucide-react"

import ExternalSettlementWorkspace from "@/components/foodvoucher/externalSettlementWorkspace"
import ExternalSettlementForLiquidation from "@/components/foodvoucher/externalSettlementForLiquidation"
import ExternalLiquidationHistory from "@/components/foodvoucher/externalLiquidationHistory"
import ReportOfDisbursementWorkspace from "@/components/foodvoucher/reportOfDisbursementWorkspace"
import ReportOfDisbursementHistory from "@/components/foodvoucher/reportOfDisbursementHistory"
import { getExternalSettlements } from "@/lib/actions/external-fv-settlement"
import { getUnreportedLiquidations, getActiveCashAdvances } from "@/lib/actions/external-fv-report"

export default async function FoodVoucherExternalSettlementPage() {
    const session = await auth();
    if (!session?.user) {
        redirect("/login");
    }

    const user = {
        name: session.user.name || "User",
        email: session.user.email || "",
        avatar: "",
        role: (session.user as any).role || "USER",
        id: session.user.id as string
    };

    // Fetch data
    const [externalSettlements, unreportedLiquidations, activeCashAdvances] = await Promise.all([
        getExternalSettlements(),
        getUnreportedLiquidations(),
        getActiveCashAdvances()
    ]);
    
    const settlements = externalSettlements.map(s => ({
        id: s.id,
        arNo: s.arNo,
        batchNo: s.batchNo,
        vendorName: s.vendorName,
        totalTransactions: s.totalTransactions,
        totalAmount: Number(s.totalAmount),
        datePaid: s.datePaid.toISOString(),
        market: s.market,
        stallNo: s.stallNo,
        arNumber: s.arNo,
        amount: Number(s.totalAmount),
        details: s.transactions.map(t => ({
            id: t.id,
            voucherCode: t.voucherCode,
            beneficiary: t.beneficiary,
            amount: Number(t.amount),
            createdAt: t.createdAt.toISOString(),
            arNumber: t.voucherCode,
            vendorName: t.beneficiary,
            market: s.market,
            stallNo: s.stallNo
        }))
    }));

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6 flex justify-between items-end">
                        <div>
                            <h1 className="text-2xl font-semibold tracking-tight">Food Voucher External Settlement</h1>
                            <p className="mt-1 text-sm text-muted-foreground">Process external vendor payments and generate liquidation reports.</p>
                        </div>
                    </div>

                    <Tabs defaultValue="workspace" className="w-full">
                        <TabsList className="bg-muted/50 p-1 mb-8 no-print">
                            <TabsTrigger value="workspace" className="flex items-center gap-2 px-6">
                                <Banknote className="w-4 h-4" />
                                <span>Liquidation Workspace</span>
                            </TabsTrigger>
                            <TabsTrigger value="report" className="flex items-center gap-2">
                                <FileBarChart className="w-4 h-4" />
                                For Liquidation
                            </TabsTrigger>
                            <TabsTrigger value="history" className="flex items-center gap-2">
                                <History className="w-4 h-4" />
                                Liquidated
                            </TabsTrigger>
                            <TabsTrigger value="report-disbursement" className="flex items-center gap-2 px-6">
                                <FileText className="w-4 h-4" />
                                Disbursement Report
                            </TabsTrigger>
                            <TabsTrigger value="rod-history" className="flex items-center gap-2 px-6">
                                <History className="w-4 h-4" />
                                ROD History
                            </TabsTrigger>
                        </TabsList>

                        <div className="bg-card rounded-xl border border-border overflow-hidden min-h-[500px]">
                            <TabsContent value="workspace" className="m-0 p-6">
                                <ExternalSettlementWorkspace
                                    userId={user.id}
                                />
                            </TabsContent>

                            <TabsContent value="report" className="m-0 p-6">
                                <ExternalSettlementForLiquidation
                                    settlements={settlements as any}
                                    userId={user.id}
                                    userName={user.name}
                                />
                            </TabsContent>

                            <TabsContent value="history" className="m-0 p-6">
                                <ExternalLiquidationHistory
                                    userName={user.name}
                                />
                            </TabsContent>

                            <TabsContent value="report-disbursement" className="m-0 p-6">
                                <ReportOfDisbursementWorkspace 
                                    liquidations={unreportedLiquidations}
                                    cashAdvances={activeCashAdvances}
                                    userId={user.id}
                                />
                            </TabsContent>

                            <TabsContent value="rod-history" className="m-0 p-6">
                                <ReportOfDisbursementHistory />
                            </TabsContent>
                        </div>
                    </Tabs>
                </div>
            </PageShell>
    )
}
