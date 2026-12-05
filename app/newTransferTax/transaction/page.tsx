import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { TransferTaxTransaction } from "@/components/newTransfertax/TransferTaxTransaction"

export default async function TransactionPage() {
    const session = await auth();

    if (!session?.user) {
        redirect("/login");
    }

    const user = {
        name: session.user.name || "User",
        email: session.user.email || "",
        avatar: "",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        role: (session.user as any).role || "USER",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        designation: (session.user as any).designation || "DESIGNATION",
    };

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6">
                        <h1 className="text-2xl font-semibold tracking-tight">Transfer Transaction</h1>
                        <p className="text-muted-foreground mt-2 text-base">Enter the transaction details to proceed to the computation.</p>
                    </div>
                    <TransferTaxTransaction />
                </div>
            </PageShell>
    )
}
