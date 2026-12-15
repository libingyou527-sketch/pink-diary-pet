import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createChatMemoryStore } from "../packages/core/lib/memory-chat-store.js";

async function makeHarness(initial = {}) {
    const dir = await mkdtemp(join(tmpdir(), "pink-chat-memory-"));
    const memoryFile = join(dir, "memory.json");
    await writeFile(memoryFile, JSON.stringify(initial, null, 2), "utf8");
    let queue = Promise.resolve();
    const withLock = (fn) => {
        const run = queue.then(fn, fn);
        queue = run.then(() => undefined, () => undefined);
        return run;
    };
    const readMemory = async () => JSON.parse(await readFile(memoryFile, "utf8"));
    const writeMemory = async (memory) => {
        await writeFile(memoryFile, JSON.stringify(memory, null, 2), "utf8");
    };
    const store = createChatMemoryStore({ readMemory, writeMemory, withLock });
    return {
        dir, memoryFile, store, readMemory,
        cleanup: () => rm(dir, { recursive: true, force: true })
    };
}

function round(ts, source, userText, assistantText, extra = {}) {
    return [
        { role: "user", content: userText, ts, source, ...(extra.user ?? {}) },
        { role: "assistant", content: assistantText, ts, source, ...(extra.assistant ?? {}) }
    ];
}

test("commitTurn appends local and QQ rounds and exposes no deletion API", async () => {
    const h = await makeHarness({
        main: { main: { messages: [{ role: "user", content: "旧消息", ts: 1 }] } }
    });
    try {
        const first = await h.store.commitTurn({
            entry: "main",
            petId: "main",
            messages: round(2, "local", "本地问", "本地答", {
                user: { images: [{ file: "pictures/a.webp", name: "a" }] },
                assistant: { meme: "星星眼", action: "wink_3s" }
            })
        });
        const second = await h.store.commitTurn({
            entry: "main",
            petId: "main",
            messages: round(3, "qq", "QQ问", "QQ答")
        });
        assert.equal(first, undefined);
        assert.equal(second, undefined);
        const messages = (await h.readMemory()).main.main.messages;
        assert.deepEqual(messages[0], { role: "user", content: "旧消息", ts: 1 });
        assert.deepEqual(messages[1], {
            role: "user",
            content: "本地问",
            ts: 2,
            source: "local",
            images: [{ file: "pictures/a.webp", name: "a" }]
        });
        assert.equal(messages[2].meme, "星星眼");
        assert.equal(messages[2].action, "wink_3s");
        assert.equal(messages[3].source, "qq");
        assert.equal(messages[4].source, "qq");
        assert.deepEqual(Object.keys(h.store), ["commitTurn"]);
        for (const removed of ["deleteRounds", "clearHistory", "resetMemory", "orphanHistory", "deleteOrphans", "captureEpoch"]) {
            assert.equal(removed in h.store, false, removed + " must be gone");
        }
    } finally {
        await h.cleanup();
    }
});

test("concurrent local and QQ commits are serialized by the shared lock", async () => {
    const h = await makeHarness({});
    try {
        await Promise.all([
            h.store.commitTurn({
                entry: "main",
                petId: "main",
                messages: round(10, "local", "本地问", "本地答")
            }),
            h.store.commitTurn({
                entry: "main",
                petId: "main",
                messages: round(20, "qq", "QQ问", "QQ答")
            })
        ]);
        const messages = (await h.readMemory()).main.main.messages;
        assert.equal(messages.length, 4);
        assert.deepEqual(messages.map((message) => message.source), ["local", "local", "qq", "qq"]);
    } finally {
        await h.cleanup();
    }
});

test("commitTurn requires readMemory, writeMemory and withLock", () => {
    assert.throws(() => createChatMemoryStore({ readMemory() {}, writeMemory() {} }), /needs readMemory, writeMemory and withLock/);
});
