/**
 * Chat-memory data layer: deletion epochs, round delete / clear / reset, and
 * orphan-history cleanup. Kept independent from the Cordis host so the
 * concurrency and block-invalidation semantics are unit-testable.
 *
 * Data shape (unchanged): { [entry]: { [petId]: { messages: [...] } } }.
 * The "owner" block scope is shared by local chat and owner-private QQ chat.
 */

function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function leafMessagesOf(memory, entry, petId) {
    const bucket = isRecord(memory) ? memory[entry] : undefined;
    const leaf = isRecord(bucket) ? bucket[petId] : undefined;
    return Array.isArray(leaf?.messages) ? leaf.messages : [];
}

function epochKey(entry, petId) {
    return String(entry) + "\u0000" + String(petId);
}

/**
 * Parse repeated `?ts=` query values.
 * @param {readonly string[]} rawValues
 * @returns {number[] | null} deduplicated non-negative integer timestamps, or null when any value is invalid.
 */
export function parseTimestampList(rawValues) {
    const out = new Set();
    for (const raw of Array.isArray(rawValues) ? rawValues : []) {
        if (typeof raw !== "string" || raw.trim() === "") return null;
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 0) return null;
        out.add(value);
    }
    return [...out];
}

/** Remove every message whose ts falls in the requested set (both members of a round share ts). */
export function removeRoundsByTs(messages, tsList) {
    const doomed = new Set((Array.isArray(tsList) ? tsList : []).map(Number));
    const source = Array.isArray(messages) ? messages : [];
    const kept = source.filter((message) => !doomed.has(Number(message?.ts)));
    return { messages: kept, removed: source.length - kept.length };
}

/** Buckets whose pet id is no longer present in configuration. Never includes message bodies. */
export function listOrphanBuckets(memory, isKnownPet) {
    const out = [];
    if (!isRecord(memory)) return out;
    for (const [entry, byPet] of Object.entries(memory)) {
        if (!isRecord(byPet)) continue;
        for (const [petId, leaf] of Object.entries(byPet)) {
            if (typeof isKnownPet === "function" && isKnownPet(petId)) continue;
            const list = Array.isArray(leaf?.messages) ? leaf.messages : [];
            out.push({
                entry,
                petId,
                messages: list.length,
                lastTs: Number(list[list.length - 1]?.ts ?? 0)
            });
        }
    }
    return out;
}

function removeOrphanBuckets(memory, isKnownPet) {
    let pets = 0;
    let messages = 0;
    if (!isRecord(memory)) return { pets, messages };
    for (const [entry, byPet] of Object.entries(memory)) {
        if (!isRecord(byPet)) continue;
        for (const [petId, leaf] of Object.entries(byPet)) {
            if (typeof isKnownPet === "function" && isKnownPet(petId)) continue;
            messages += Array.isArray(leaf?.messages) ? leaf.messages.length : 0;
            pets += 1;
            delete byPet[petId];
        }
        if (Object.keys(byPet).length === 0) delete memory[entry];
    }
    return { pets, messages };
}

export function createChatMemoryStore({ readMemory, writeMemory, withLock, blockStore = null }) {
    if (typeof readMemory !== "function" || typeof writeMemory !== "function" || typeof withLock !== "function") {
        throw new TypeError("chat memory store needs readMemory, writeMemory and withLock");
    }

    /** Monotonic per-leaf deletion epochs. A delete/clear/reset cancels any in-flight commit. */
    const epochs = new Map();
    const captureEpoch = (entry, petId) => epochs.get(epochKey(entry, petId)) ?? 0;
    const bumpEpoch = (entry, petId) => {
        const key = epochKey(entry, petId);
        const next = (epochs.get(key) ?? 0) + 1;
        epochs.set(key, next);
        return next;
    };

    /**
     * Append one completed round to the live memory file. The epoch must have
     * been captured under the same lock as the history snapshot; a change means
     * the user deleted/cleared/reset this history while the reply was in flight.
     */
    const commitTurn = async ({ entry, petId, epochAtStart, messages }) => withLock(async () => {
        if (captureEpoch(entry, petId) !== Number(epochAtStart)) {
            return { persisted: false, reason: "deleted" };
        }
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        if (!isRecord(memory[entry])) memory[entry] = {};
        if (!isRecord(memory[entry][petId])) memory[entry][petId] = { messages: [] };
        const leaf = memory[entry][petId];
        if (!Array.isArray(leaf.messages)) leaf.messages = [];
        for (const message of Array.isArray(messages) ? messages : []) leaf.messages.push(message);
        await writeMemory(memory);
        return { persisted: true };
    });

    /**
     * Delete selected rounds. Block invalidation runs even if the rounds are
     * already absent from memory.json, because the old text may only survive
     * inside a compressed block.
     */
    const deleteRounds = async ({ entry, petId, tsList, scopes = ["owner"] }) => withLock(async () => {
        bumpEpoch(entry, petId);
        const wanted = Array.isArray(tsList) ? tsList : [];
        let blockResult = { invalidated: 0, blockIds: [] };
        if (typeof blockStore?.invalidateByTimestamps === "function" && wanted.length > 0) {
            blockResult = await blockStore.invalidateByTimestamps({
                scopes,
                ts: wanted,
                reason: "history-delete"
            });
        }
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        let removed = 0;
        const bucket = isRecord(memory[entry]) ? memory[entry] : undefined;
        const leaf = isRecord(bucket?.[petId]) ? bucket[petId] : undefined;
        if (leaf) {
            const before = Array.isArray(leaf.messages) ? leaf.messages : [];
            const result = removeRoundsByTs(before, wanted);
            removed = result.removed;
            if (removed > 0) {
                if (result.messages.length > 0) {
                    leaf.messages = result.messages;
                } else {
                    delete bucket[petId];
                    if (Object.keys(bucket).length === 0) delete memory[entry];
                }
                await writeMemory(memory);
            }
        }
        return {
            removed,
            invalidatedBlocks: blockResult.invalidated,
            invalidatedBlockIds: blockResult.blockIds
        };
    });

    /** Clear raw messages for a leaf but keep blocks on disk as invalidated history. */
    const clearHistory = async ({ entry, petId, scopes = ["owner"] }) => withLock(async () => {
        bumpEpoch(entry, petId);
        let blockResult = { invalidated: 0, blockIds: [] };
        if (typeof blockStore?.invalidateScope === "function") {
            blockResult = await blockStore.invalidateScope({ scopes, reason: "history-clear" });
        }
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        const bucket = isRecord(memory[entry]) ? memory[entry] : undefined;
        const leaf = isRecord(bucket?.[petId]) ? bucket[petId] : undefined;
        let removed = 0;
        let cleared = false;
        if (leaf) {
            removed = Array.isArray(leaf.messages) ? leaf.messages.length : 0;
            delete bucket[petId];
            if (Object.keys(bucket).length === 0) delete memory[entry];
            cleared = true;
            await writeMemory(memory);
        }
        return {
            removed,
            cleared,
            invalidatedBlocks: blockResult.invalidated,
            invalidatedBlockIds: blockResult.blockIds
        };
    });

    /** Explicit "reset memory": remove raw messages and physically delete the scope's blocks. */
    const resetMemory = async ({ entry, petId, scopes = ["owner"] }) => withLock(async () => {
        bumpEpoch(entry, petId);
        let blockResult = { removed: 0, blockIds: [] };
        if (typeof blockStore?.deleteScope === "function") {
            blockResult = await blockStore.deleteScope({ scopes });
        }
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        const bucket = isRecord(memory[entry]) ? memory[entry] : undefined;
        const leaf = isRecord(bucket?.[petId]) ? bucket[petId] : undefined;
        let removed = 0;
        let cleared = false;
        if (leaf) {
            removed = Array.isArray(leaf.messages) ? leaf.messages.length : 0;
            delete bucket[petId];
            if (Object.keys(bucket).length === 0) delete memory[entry];
            cleared = true;
            await writeMemory(memory);
        }
        return {
            removed,
            cleared,
            removedBlocks: blockResult.removed,
            removedBlockIds: blockResult.blockIds
        };
    });

    /** Read-only orphan list; no message bodies. */
    const orphanHistory = async (isKnownPet) => withLock(async () => {
        const memory = await readMemory();
        return listOrphanBuckets(memory, isKnownPet);
    });

    /** Delete buckets whose pet is no longer configured; empty entries are pruned. */
    const deleteOrphans = async (isKnownPet) => withLock(async () => {
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        const result = removeOrphanBuckets(memory, isKnownPet);
        if (result.pets > 0) await writeMemory(memory);
        return result;
    });

    return {
        captureEpoch,
        bumpEpoch,
        commitTurn,
        deleteRounds,
        clearHistory,
        resetMemory,
        orphanHistory,
        deleteOrphans
    };
}
