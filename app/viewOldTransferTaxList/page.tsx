import { PageHeader, PageShell } from "@/components/page-shell"
import { TransferTaxListTabs } from "@/components/transfer-tax-list-tabs"
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import TransferTaxList from "@/components/transfertax/TransferTaxList";

export default async function ViewOldTransferTaxListPage() {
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
        id: session.user.id
    };

    return (
        <PageShell user={user}>
                <div className="flex flex-1 flex-col">
                    <PageHeader title="Transfer tax transactions" description="Records from the previous system, read only." />
                    <TransferTaxListTabs />
                    <TransferTaxList currentUser={user} />
                </div>
            </PageShell>
    );
}
