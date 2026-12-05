"use client"

import * as React from "react"

import { getActiveHeadOfOfficeSignatory } from "@/lib/actions/signatory-actions"
import { DEFAULT_HEAD_OF_OFFICE, type Approver } from "@/lib/signatories"

const FALLBACK: Approver = { name: DEFAULT_HEAD_OF_OFFICE.name, designation: DEFAULT_HEAD_OF_OFFICE.designation }

let cached: Promise<Approver> | null = null
const listeners = new Set<(a: Approver) => void>()

function load(): Promise<Approver> {
  return getActiveHeadOfOfficeSignatory()
    .then((res) => {
      const d = res?.data ?? DEFAULT_HEAD_OF_OFFICE
      return { name: d.name, designation: d.designation }
    })
    .catch(() => {
      cached = null // try again next time
      return FALLBACK
    })
}

/**
 * The universal approver set in Settings → Universal signatory (name + designation),
 * loaded once per page load. Use this in PDF handlers: `const approver = await fetchActiveApprover()`.
 */
export function fetchActiveApprover(): Promise<Approver> {
  if (!cached) cached = load()
  return cached
}

/** Re-read the approver after an admin changes it, and update every component showing it. */
export async function refreshActiveApprover(): Promise<Approver> {
  cached = load()
  const a = await cached
  listeners.forEach((fn) => fn(a))
  return a
}

/** Same, for rendering. `null` until loaded, so a wrong name is never shown. */
export function useActiveApprover(): Approver | null {
  const [approver, setApprover] = React.useState<Approver | null>(null)
  React.useEffect(() => {
    let alive = true
    const onChange = (a: Approver) => alive && setApprover(a)
    listeners.add(onChange)
    fetchActiveApprover().then(onChange)
    return () => {
      alive = false
      listeners.delete(onChange)
    }
  }, [])
  return approver
}
