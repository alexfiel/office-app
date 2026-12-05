import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FileCheck, Database } from "lucide-react"
import ExternalClaimReceipt from "@/components/foodvoucher/externalClaimReceipt"
import VendorClaimsList from "@/components/foodvoucher/vendorClaimsList"

export default async function FoodVoucherClaimsPage() {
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

    // Fetch external claims data
    const vendorClaims = await prisma.foodVoucherVendorClaim.findMany({
        include: {
            user: { select: { name: true } },
            acknowledgement: true
        },
        orderBy: { createdAt: 'desc' },
        take: 100
    });

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6 flex justify-between items-end">
                        <div>
                            <h1 className="text-2xl font-semibold tracking-tight">Food Voucher Claims Management</h1>
                            <p className="mt-1 text-sm text-muted-foreground">Process and acknowledge claims submitted by vendors.</p>
                        </div>
                    </div>

                    <Tabs defaultValue="list" className="w-full">
                        <TabsList className="bg-muted/50 p-1 mb-8 no-print">
                            <TabsTrigger value="list" className="flex items-center gap-2 px-6">
                                <Database className="w-4 h-4" />
                                <span>All Claims</span>
                            </TabsTrigger>
                            <TabsTrigger value="issue" className="flex items-center gap-2 px-6">
                                <FileCheck className="w-4 h-4" />
                                <span>Issue Acknowledgement</span>
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="list" className="mt-0">
                            <VendorClaimsList vendorClaims={vendorClaims} />
                        </TabsContent>

                        <TabsContent value="issue" className="mt-0">
                            <ExternalClaimReceipt
                                userId={user.id}
                                userName={user.name}
                            />
                        </TabsContent>
                    </Tabs>
                </div>
            </PageShell>
    )
}
