import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createMemoryBlockStore } from "../packages/core/lib/memory-blocks.js";
import { createChatMemoryStore, parseTimestampList, removeRoundsByTs } from "../packages/core/lib/memory-chat-store.js";
import { executeMemoryTool } from "../packages/core/lib/memory-tools.js";

async function makeHarness(initial = {}) {
    const dir = await mkdtemp(join(tmpdir(), "pink-chat-memory-"));
    const memoryFile = join(dir, "memory.json");
    const blockFile = join(dir, "context-blocks.json");
    await writeFile(memoryFile, JSON.stringify(initial, null, 2), "utf8");
    const blockStore = createMemoryBlockStore({ filePath: blockFile });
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
    const store = createChatMemoryStore({ readMemory, writeMemory, withLock, blockStore });
    return {
        dir, memoryFile, blockFile, blockStore, store, readMemory, writeMemory, withLock,
        cleanup: () => rm(dir, { recursive: true, force: true })
    };
}

function round(ts, source, userText, assistantText) {
    return [
        { role: "user", content: userText, ts, source },
        { role: "assistant", content: assistantText, ts, source }
    ];
}

test("timestamp validation is strict and round removal drops both messages sharing ts", () => {
    assert.equal(parseTimestampList([]).length, 0);
    assert.deepEqual(parseTimestampList(["10", "10", "20"]), [10, 20]);
    assert.equal(parseTimestampList([""]), null);
    assert.equal(parseTimestampList(["abc"]), null);
    assert.equal(parseTimestampList(["-1"]), null);
    assert.equal(parseTimestampList(["1.5"]), null);

    const messages = [...round(100, "local", "u1", "a1"), ...round(200, "qq", "u2", "a2")];
    const result = removeRoundsByTs(messages, [100]);
    assert.equal(result.removed, 2);
    assert.deepEqual(result.messages.map((m) => m.ts), [200, 200]);
});

test("deleting a round inside a compressed block invalidates the block and hides its old text", async () => {
    const h = await makeHarness({
        main: { main: { messages: [...round(100, "local", "主", "答"), ...round(200, "local", "u2", "a2")] } }
    });
    try {
        const block = await h.blockStore.create({
            scope: "owner",
            messages: [
                { role: "user", content: "旧秘密花园", ts: 100 },
                { role: "assistant", content: "旧回复", ts: 100 }
            ]
        });
        assert.equal((await h.store.deleteRounds({ entry: "main", petId: "main", tsList: [100] })).removed, 2);
        assert.equal(h.store.captureEpoch("main", "main") >= 1, true);

        const memory = await h.readMemory();
        assert.deepEqual(memory.main.main.messages.map((m) => m.ts), [200, 200]);
        const ledger = JSON.parse(await readFile(h.blockFile, "utf8"));
        assert.equal(ledger.blocks.length, 1);
        assert.equal(ledger.blocks[0].invalidated, true);
        assert.equal(ledger.blocks[0].invalidatedReason, "history-delete");

        assert.deepEqual(await h.blockStore.search({ scopes: ["owner"], query: "秘密花园" }), []);
        const search = await executeMemoryTool("search_old_memory", { keyword: "秘密花园" }, {
            store: h.blockStore, scopes: ["owner"]
        });
        assert.equal(search, "search_old_memory: no matches");
        const decompress = await executeMemoryTool("decompress_old_memory", { blockId: block.id }, {
            store: h.blockStore, scopes: ["owner"]
        });
        assert.match(decompress, /block not found or not in scope/);
    } finally {
        await h.cleanup();
    }
});

test("block-only source rounds are still invalidated even when memory.json no longer has them", async () => {
    const h = await makeHarness({});
    try {
        await h.blockStore.create({
            scope: "owner",
            messages: [{ role: "user", content: "只在块里的旧原文", ts: 300 }]
        });
        const result = await h.store.deleteRounds({ entry: "main", petId: "main", tsList: [300] });
        assert.equal(result.removed, 0);
        assert.equal(result.invalidatedBlocks, 1);
        assert.deepEqual(await h.blockStore.search({ scopes: ["owner"], query: "只在块里" }), []);
    } finally {
        await h.cleanup();
    }
});

test("clear keeps invalidated blocks; reset removes them; other scopes stay untouched", async () => {
    const h = await makeHarness({
        main: { main: { messages: [...round(1, "local", "主人", "回答"), ...round(2, "qq", "QQ主人", "回答")] } }
    });
    try {
        const ownerBlock = await h.blockStore.create({
            scope: "owner",
            messages: [{ role: "user", content: "主人旧秘密", ts: 1 }]
        });
        const groupBlock = await h.blockStore.create({
            scope: "group:g1",
            messages: [{ role: "user", content: "群里旧秘密", ts: 2 }]
        });

        const cleared = await h.store.clearHistory({ entry: "main", petId: "main" });
        assert.equal(cleared.removed, 4);
        assert.equal(cleared.invalidatedBlocks, 1);
        assert.deepEqual(await h.readMemory(), {});
        let ledger = JSON.parse(await readFile(h.blockFile, "utf8"));
        assert.deepEqual(ledger.blocks.map((block) => block.id).sort(), [ownerBlock.id, groupBlock.id].sort());
        assert.equal(ledger.blocks.find((block) => block.id === ownerBlock.id).invalidated, true);
        assert.notEqual(ledger.blocks.find((block) => block.id === groupBlock.id).invalidated, true);
        assert.ok((await h.blockStore.search({ scopes: ["group:g1"], query: "群里旧秘密" })).length > 0);
        assert.deepEqual(await h.blockStore.search({ scopes: ["owner"], query: "主人旧秘密" }), []);

        const reset = await h.store.resetMemory({ entry: "main", petId: "main" });
        assert.equal(reset.removedBlocks, 1);
        ledger = JSON.parse(await readFile(h.blockFile, "utf8"));
        assert.deepEqual(ledger.blocks.map((block) => block.id), [groupBlock.id]);
        assert.equal((await h.blockStore.list(["group:g1"])).length, 1);
        assert.equal((await h.blockStore.list(["owner"], { includeInvalid: true })).length, 0);
    } finally {
        await h.cleanup();
    }
});

test("one delete epoch cancels both local and QQ owner-private in-flight commits", async () => {
    const h = await makeHarness({
        main: { main: { messages: [...round(10, "local", "本地旧轮", "本地答"), ...round(20, "qq", "QQ旧轮", "QQ答")] } }
    });
    try {
        const epochLocal = await h.withLock(() => h.store.captureEpoch("main", "main"));
        const epochQq = await h.withLock(() => h.store.captureEpoch("main", "main"));
        assert.equal(epochLocal, epochQq);

        let releaseLocal;
        let releaseQq;
        const localGate = new Promise((resolve) => { releaseLocal = resolve; });
        const qqGate = new Promise((resolve) => { releaseQq = resolve; });
        const localCommit = (async () => {
            await localGate;
            return h.store.commitTurn({
                entry: "main", petId: "main", epochAtStart: epochLocal,
                messages: round(30, "local", "生成中的本地轮", "本地新答")
            });
        })();
        const qqCommit = (async () => {
            await qqGate;
            return h.store.commitTurn({
                entry: "main", petId: "main", epochAtStart: epochQq,
                messages: round(40, "qq", "生成中的QQ轮", "QQ新答")
            });
        })();

        const deleted = await h.store.deleteRounds({ entry: "main", petId: "main", tsList: [10, 20] });
        assert.equal(deleted.removed, 4);
        releaseLocal();
        releaseQq();
        assert.equal((await localCommit).persisted, false);
        assert.equal((await qqCommit).persisted, false);
        assert.deepEqual(await h.readMemory(), {});
    } finally {
        await h.cleanup();
    }
});

test("clear and reset also cancel in-flight commits", async () => {
    for (const operation of ["clearHistory", "resetMemory"]) {
        const h = await makeHarness({
            main: { main: { messages: [...round(1, "local", "u", "a")] } }
        });
        try {
            const epoch = await h.withLock(() => h.store.captureEpoch("main", "main"));
            await h.store[operation]({ entry: "main", petId: "main" });
            const result = await h.store.commitTurn({
                entry: "main", petId: "main", epochAtStart: epoch,
                messages: round(2, "qq", "生成中的 QQ 轮", "回答")
            });
            assert.equal(result.persisted, false);
            assert.deepEqual(await h.readMemory(), {});
        } finally {
            await h.cleanup();
        }
    }
});

test("orphan history lists only stale pets and cleanup removes empty entries", async () => {
    const h = await makeHarness({
        main: { main: { messages: round(1, "local", "留", "留答") }, ghost: { messages: round(2, "local", "删", "删答") } },
        extra: { ghost2: { messages: [{ role: "user", content: "旧格式", ts: 3 }] } }
    });
    try {
        const isKnownPet = (petId) => petId === "main";
        const orphans = await h.store.orphanHistory(isKnownPet);
        assert.deepEqual(orphans.map((item) => item.petId).sort(), ["ghost", "ghost2"]);
        assert.equal(orphans.reduce((sum, item) => sum + item.messages, 0), 3);
        assert.equal(JSON.stringify(orphans).includes("旧格式"), false);

        const removed = await h.store.deleteOrphans(isKnownPet);
        assert.equal(removed.pets, 2);
        assert.equal(removed.messages, 3);
        const memory = await h.readMemory();
        assert.deepEqual(Object.keys(memory), ["main"]);
        assert.deepEqual(Object.keys(memory.main), ["main"]);
        assert.equal(memory.main.main.messages.length, 2);
    } finally {
        await h.cleanup();
    }
});

test("new metadata fields persist and legacy messages without them keep reading", async () => {
    const h = await makeHarness({
        main: { main: { messages: [{ role: "user", content: "旧消息", ts: 1 }] } }
    });
    try {
        const epoch = await h.withLock(() => h.store.captureEpoch("main", "main"));
        const result = await h.store.commitTurn({
            entry: "main", petId: "main", epochAtStart: epoch,
            messages: [
                { role: "user", content: "带图", ts: 2, source: "local", images: [{ file: "pictures/a.webp", name: "a" }] },
                { role: "assistant", content: "回答", ts: 2, source: "local", meme: "星星眼", action: "wink_3s" }
            ]
        });
        assert.equal(result.persisted, true);
        const messages = (await h.readMemory()).main.main.messages;
        assert.deepEqual(messages[0], { role: "user", content: "旧消息", ts: 1 });
        assert.deepEqual(messages[1].images, [{ file: "pictures/a.webp", name: "a" }]);
        assert.equal(messages[2].meme, "星星眼");
        assert.equal(messages[2].action, "wink_3s");
    } finally {
        await h.cleanup();
    }
});
