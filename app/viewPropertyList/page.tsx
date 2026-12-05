import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import TaxdecList from "@/components/realproperty/taxdecList"

export default async function ViewPropertyListPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "",
    avatar: "",
    role: (session.user as any).role || "USER",
  };

  return (
    <PageShell user={user}>
        <div className="flex flex-1 flex-col">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">View Property List</h1>
            <p className="mt-1 text-sm text-muted-foreground">View the list of real properties.</p>
          </div>
          <div className="flex-1 space-y-4 border rounded-lg p-4 bg-card">
            <TaxdecList />
          </div>
        </div>
      </PageShell>
  )
}
