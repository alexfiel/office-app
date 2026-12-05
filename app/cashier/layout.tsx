import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { PageShell } from "@/components/page-shell"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "",
    avatar: "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    role: (session.user as any).role || "USER",
  }

  return <PageShell user={user}>{children}</PageShell>
}
