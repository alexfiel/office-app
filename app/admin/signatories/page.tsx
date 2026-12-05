import { redirect } from "next/navigation"

// Signatories now live in Settings → Universal signatory (admin only).
export default function AdminSignatoriesPage() {
  redirect("/settings#signatory")
}
