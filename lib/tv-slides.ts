/** Slide index after moving `step` (±1), wrapping around. */
export function wrapIndex(i: number, step: number, count: number): number {
  if (count <= 0) return 0
  return (((i + step) % count) + count) % count
}

/** "updated just now" / "updated 3 min ago" / "updated 2 h ago" from milliseconds elapsed. */
export function updatedLabel(elapsedMs: number): string {
  const min = Math.floor(Math.max(0, elapsedMs) / 60000)
  if (min < 1) return "updated just now"
  if (min < 60) return `updated ${min} min ago`
  return `updated ${Math.floor(min / 60)} h ago`
}

/** Scale that fits a fixed stage inside the screen without cropping. */
export function fitScale(screenW: number, screenH: number, stageW = 1280, stageH = 720): number {
  if (screenW <= 0 || screenH <= 0) return 1
  return Math.min(screenW / stageW, screenH / stageH)
}

/** The first `n` items, with the rest folded into one "+k more" count. */
export function topWithRest<T>(items: T[], n: number): { shown: T[]; rest: number } {
  return items.length <= n ? { shown: items, rest: 0 } : { shown: items.slice(0, n - 1), rest: items.length - (n - 1) }
}
