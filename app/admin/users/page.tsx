import { PageShell } from "@/components/page-shell"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { AdminUsersManager } from "@/components/admin-users-manager";

export default async function AdminUsersPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const role = (session.user as any).role;
  if (role !== "ADMIN") {
    redirect("/"); // Non-admins are redirected back to homepage
  }

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "",
    avatar: "",
    role: role,
  };

  return (
    <PageShell user={user}>
        <div className="flex flex-1 flex-col">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
            <p className="mt-1 text-sm text-muted-foreground">Add staff, edit their details and roles, reset passwords, and disable accounts of people who leave.</p>
          </div>
          <AdminUsersManager />
        </div>
      </PageShell>
  )
}
