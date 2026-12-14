// Calls the ETRACS catch-up sync route on a timer (see etracsSyncSchedule). Started from instrumentation.ts.
import { etracsSyncSchedule } from "@/lib/transfer-tax-billing";

/** One run at a time; a failed run is logged and the next one retries. */
export function startEtracsSync(env: Record<string, string | undefined>) {
    const s = etracsSyncSchedule(env);
    if (!s) return;
    // next dev can call register() again on reload: keep a single timer per process.
    const g = globalThis as { __etracsSyncTimer?: ReturnType<typeof setInterval> };
    if (g.__etracsSyncTimer) clearInterval(g.__etracsSyncTimer);

    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            const res = await fetch(s.url, { method: "POST", headers: { authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(s.everyMs) });
            const body = (await res.json().catch(() => ({}))) as { counts?: Record<string, number>; reissued?: { reissued: number; failed: unknown[] }; error?: string };
            if (!res.ok) console.error(`ETRACS sync failed (HTTP ${res.status}): ${body.error ?? "no detail"}`);
            else {
                if (Object.keys(body.counts ?? {}).length) console.log("ETRACS sync applied gateway events", body.counts);
                if (body.reissued?.reissued || body.reissued?.failed.length) console.log("ETRACS sync reissued outdated orders", body.reissued);
            }
        } catch (e) {
            console.error("ETRACS sync could not run:", e instanceof Error ? e.message : e);
        } finally {
            running = false;
        }
    };
    g.__etracsSyncTimer = setInterval(run, s.everyMs);
    g.__etracsSyncTimer.unref?.();
}
