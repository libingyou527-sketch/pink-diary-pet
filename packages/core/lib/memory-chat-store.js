/**
 * Chat-memory write layer. Local chat and owner-private QQ chat share this
 * serialized append path. There are intentionally no delete/clear/orphan
 * operations: local history is an append-only view of memory.json.
 */

function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createChatMemoryStore({ readMemory, writeMemory, withLock }) {
    if (typeof readMemory !== "function" || typeof writeMemory !== "function" || typeof withLock !== "function") {
        throw new TypeError("chat memory store needs readMemory, writeMemory and withLock");
    }

    /** Append one completed round while holding the host's memory lock. */
    const commitTurn = async ({ entry, petId, messages }) => withLock(async () => {
        const loaded = await readMemory();
        const memory = isRecord(loaded) ? loaded : {};
        if (!isRecord(memory[entry])) memory[entry] = {};
        if (!isRecord(memory[entry][petId])) memory[entry][petId] = { messages: [] };
        const leaf = memory[entry][petId];
        if (!Array.isArray(leaf.messages)) leaf.messages = [];
        for (const message of Array.isArray(messages) ? messages : []) leaf.messages.push(message);
        await writeMemory(memory);
    });

    return { commitTurn };
}
