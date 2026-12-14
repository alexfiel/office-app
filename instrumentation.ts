export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs") return;
    const { startEtracsSync } = await import("./lib/payments/sync-schedule");
    startEtracsSync(process.env);
}
