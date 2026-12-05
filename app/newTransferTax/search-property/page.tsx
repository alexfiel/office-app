import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { SearchProperty } from "@/components/newTransfertax/SearchProperty"

export default async function SearchPropertyPage() {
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
                        <h1 className="text-2xl font-semibold tracking-tight">Search Property</h1>
                        <p className="text-muted-foreground mt-2 text-base">Locate the specific property subject to the transfer tax assessment.</p>
                    </div>
                    <SearchProperty />
                </div>
            </PageShell>
    )
}
