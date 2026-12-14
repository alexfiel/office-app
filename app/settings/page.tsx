import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { PageHeader, PageShell } from "@/components/page-shell"
import { UserSettingsForm } from "@/components/user-settings-form"
import { AdminSignatoriesManager } from "@/components/admin-signatories-manager"
import { AdminHolidaysManager } from "@/components/admin-holidays-manager"
import { AdminEtracsSettings } from "@/components/admin-etracs-settings"
import { canManageSignatories } from "@/lib/signatories"
import ApiKeyManagement from "@/components/foodvoucher/apiKeyManagement"
import { getApiKeys } from "@/lib/actions/foodvoucher"

function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-20 border-t pt-8 first:border-t-0 first:pt-0">
      <div className="mb-5">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}

export default async function SettingsPage() {
  const session = await auth()
  if (!session?.user?.id) {
    redirect("/login")
  }

  const apiKeys = await getApiKeys(session.user.id)

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "",
    avatar: "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    role: (session.user as any).role || "USER",
  }
  // Admins and Approvers manage the universal signatory.
  const canManageSignatory = canManageSignatories(user.role)

  return (
    <PageShell user={user}>
      <PageHeader title="Settings" description="Your account, integrations and, for admins and approvers, the universal signatory." />
      <div className="space-y-10">
        <Section title="Account" description="Your name, designation and password.">
          <UserSettingsForm />
        </Section>

        {/* Admins and Approvers only: rendered on the server by role, and every change is also checked on the server. */}
        {canManageSignatory && (
          <Section
            id="signatory"
            title="Universal signatory"
            description="The approver printed as “Approved by” on every report: collections, transfer tax, food voucher, Libreng Sakay and invoices. Only admins and approvers can change this."
          >
            <AdminSignatoriesManager />
          </Section>
        )}

        {/* Admins and Approvers only; the holiday actions also check the role on the server. */}
        {canManageSignatory && (
          <Section
            id="holidays"
            title="Holidays"
            description="Regular, special and local non-working days. Transfer tax due dates that fall on a weekend or on one of these move to the next working day."
          >
            <AdminHolidaysManager />
          </Section>
        )}

        {/* Administrators only; the ETRACS actions also check the role on the server. */}
        {user.role === "ADMIN" && (
          <Section
            id="etracs"
            title="ETRACS payments"
            description="Orders of payment through the ETRACS Gateway: connection, item accounts and recent payment events."
          >
            <AdminEtracsSettings />
          </Section>
        )}

        <Section title="Security & integrations" description="API access for external systems.">
          <ApiKeyManagement userId={session.user.id} initialKeys={apiKeys} role={user.role} />
        </Section>
      </div>
    </PageShell>
  )
}
