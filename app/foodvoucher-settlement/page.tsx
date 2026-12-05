import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Banknote, FileBarChart } from "lucide-react"

import SettlementWorkspace from "@/components/foodvoucher/settlementWorkspace"
import SettlementReport from "@/components/foodvoucher/settlementReport"
import { getUnsettledAcknowledgements, getSettlements } from "@/lib/actions/foodvoucher-settlement"

export default async function FoodVoucherSettlementPage() {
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
    const unsettledAcks = await getUnsettledAcknowledgements();
    const settlements = await getSettlements();

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6 flex justify-between items-end">
                        <div>
                            <h1 className="text-2xl font-semibold tracking-tight">Food Voucher Settlement</h1>
                            <p className="mt-1 text-sm text-muted-foreground">Process vendor payments and generate liquidation reports.</p>
                        </div>
                    </div>

                    <Tabs defaultValue="workspace" className="w-full">
                        <TabsList className="bg-muted/50 p-1 mb-8 no-print">
                            <TabsTrigger value="workspace" className="flex items-center gap-2 px-6">
                                <Banknote className="w-4 h-4" />
                                <span>Liquidation Workspace</span>
                            </TabsTrigger>
                            <TabsTrigger value="report" className="flex items-center gap-2 px-6">
                                <FileBarChart className="w-4 h-4" />
                                <span>Liquidation Report</span>
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="workspace" className="mt-0">
                            <SettlementWorkspace 
                                unsettledAcks={unsettledAcks} 
                                userId={user.id} 
                            />
                        </TabsContent>

                        <TabsContent value="report" className="mt-0">
                            <SettlementReport 
                                settlements={settlements} 
                                userRole={user.role}
                                userName={user.name}
                            />
                        </TabsContent>
                    </Tabs>
                </div>
            </PageShell>
    )
}
