import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import TransferTaxList from "@/components/transfertax/TransferTaxList"
import TransferTxFrm from "@/components/transfer-tax/TransferTax-Form"

export default async function TransferTaxTXN() {
    const session = await auth();
    if (!session?.user) {
        redirect("/login");
    }

    const user = {
        id: session.user.id,
        name: session.user.name || "User",
        email: session.user.email || "",
        avatar: "",
        role: (session.user as any).role || "USER",
    };

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6">
                        <h1 className="text-2xl font-semibold tracking-tight">Create New Transfer Tax</h1>
                        <p className="mt-1 text-sm text-muted-foreground">Fill in the required information to create a new transfer tax.</p>
                    </div>
                    <div className="flex-1 space-y-4 border rounded-lg p-4 bg-card">
                        <TransferTxFrm />
                    </div>
                </div>
            </PageShell>
    )
}
