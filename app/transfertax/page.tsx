import { PageShell } from "@/components/page-shell"

import { auth } from "@/auth"
import { redirect } from "next/navigation"
import TransferTaxView from '@/components/transfertax/TransferTaxView'

export default async function TransferTaxPage() {
    const session = await auth();

    if (!session?.user) {
        redirect("/login");
    }

    const user = {
        name: session.user.name || "User",
        email: session.user.email || "",
        avatar: "",
        role: (session.user as any).role || "USER",
        designation: (session.user as any).designation || "DESIGNATION",
    };

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <div className="mb-6">
                        <h1 className="text-2xl font-semibold tracking-tight">Transfer Tax</h1>
                        <p className="mt-1 text-sm text-muted-foreground">Compute the transfer tax for a real property.</p>
                    </div>
                    <TransferTaxView />
                </div>
            </PageShell>
    )
}