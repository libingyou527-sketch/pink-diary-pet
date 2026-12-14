/**
 * Serialize automatic whispers across pets.
 *
 * A single pump publishes one pet's whisper at a time, waits for that publish
 * to finish, then waits `staggerMs` before starting the next pet. This keeps
 * multiple pets from writing bubbles (and any future voice playback) at once.
 */

export function createWhisperStagger(options = {}) {
    const publish = options.publish;
    if (typeof publish !== "function") throw new TypeError("whisper stagger requires publish(petId)");
    const staggerMs = Number.isFinite(options.staggerMs) && options.staggerMs >= 0 ? options.staggerMs : 10000;
    const setTimer = typeof options.setTimeout === "function" ? options.setTimeout : setTimeout;
    const clearTimer = typeof options.clearTimeout === "function" ? options.clearTimeout : clearTimeout;

    const pending = [];
    const scheduled = new Set();
    let pumping = false;
    let drainTimer = null;
    let disposed = false;

    const pump = () => {
        if (disposed || pumping || drainTimer !== null) return;
        const petId = pending.shift();
        if (petId === undefined) return;
        pumping = true;
        Promise.resolve()
            .then(() => publish(petId))
            .catch(() => {})
            .finally(() => {
                scheduled.delete(petId);
                pumping = false;
                if (disposed || pending.length === 0) return;
                drainTimer = setTimer(() => {
                    drainTimer = null;
                    pump();
                }, staggerMs);
            });
    };

    /** Queue a pet; duplicate queued/active ids are ignored. */
    const enqueue = (petId) => {
        if (disposed || typeof petId !== "string" || petId === "" || scheduled.has(petId)) return false;
        scheduled.add(petId);
        pending.push(petId);
        pump();
        return true;
    };

    const dispose = () => {
        disposed = true;
        pending.length = 0;
        scheduled.clear();
        if (drainTimer !== null) clearTimer(drainTimer);
        drainTimer = null;
    };

    const size = () => pending.length + (pumping ? 1 : 0);

    return { enqueue, dispose, size };
}
