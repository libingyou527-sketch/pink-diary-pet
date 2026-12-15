import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const host = await read("../packages/core/lib/index.js");
const standalone = await read("../packages/core/lib/standalone.js");
const client = await read("../packages/core/lib/client.js");
const configJsonc = await read("../packages/core/assets/config.jsonc");
const memoryStore = await read("../packages/core/lib/memory-chat-store.js");
const installScript = await read("../scripts/install.mjs");

test("host removed the delete/clear/reset/orphan endpoints and their data-layer calls", () => {
    assert.doesNotMatch(host, /if \(rest === "chat\/memory"\)/);
    assert.doesNotMatch(host, /if \(rest === "chat\/reset"\)/);
    assert.doesNotMatch(host, /memoryData\.(deleteRounds|clearHistory|resetMemory|orphanHistory|deleteOrphans)/);
    assert.doesNotMatch(host, /parseTimestampList|memoryData\.captureEpoch|epochAtStart/);
    assert.doesNotMatch(host, /method !== "GET" && method !== "POST" && method !== "DELETE"/);
    assert.doesNotMatch(host, /blockStore: memoryBlockStore/);
    assert.match(host, /const messages = roundsOverride === null \? list : sliceMemoryRounds\(list, roundsOverride\);/);
    assert.match(host, /path: "\/dsh-pet-memory"/);
});

test("host no longer reads chatMemoryRounds or slices the default history window", () => {
    assert.doesNotMatch(host, /chatMemoryRounds|memoryRounds\(who\.conf\)|const memoryRounds =/);
    assert.doesNotMatch(host, /chatMemoryRounds\./);
    assert.match(host, /const roundsRaw = method === "GET" \? url\.searchParams\.get\("rounds"\) : null;/);
});

test("standalone keeps a fixed five-round model window and no longer reads chatMemoryRounds", () => {
    assert.doesNotMatch(standalone, /chatMemoryRounds/);
    assert.doesNotMatch(standalone, /const memoryRounds =|memoryRounds\(who\.conf\)/);
    assert.match(standalone, /const STANDALONE_CHAT_HISTORY_ROUNDS = 5;/);
    assert.match(standalone, /sliceMemoryRounds\(entry\.messages, STANDALONE_CHAT_HISTORY_ROUNDS\)/);
    assert.match(standalone, /const messages = roundsOverride === null \? list : sliceMemoryRounds\(list, roundsOverride\);/);
});

test("chat memory store is append-only and exposes no delete/reset/orphan API", () => {
    assert.doesNotMatch(memoryStore, /deleteRounds|clearHistory|resetMemory|orphanHistory|deleteOrphans|removeRoundsByTs|parseTimestampList|captureEpoch|bumpEpoch/);
    assert.match(memoryStore, /return \{ commitTurn \};/);
});

test("settings copy, config template and client state dropped the history-view setting", () => {
    assert.doesNotMatch(client, /chatMemoryRounds|chatMemory: "|chatMemoryHint:|invalidChatMemory:|sidebarChatHistoryNote|sidebarChatDeleteSelected|sidebarChatClearHistory/);
    assert.doesNotMatch(configJsonc, /chatMemoryRounds|历史查看条数/);
});

test("the standalone memory-viewer plugin package and installer copy are gone", async () => {
    await assert.rejects(access(new URL("../src/plugins/memory-viewer", import.meta.url)));
    assert.doesNotMatch(installScript, /memory-viewer|dsh-pet-memory-viewer/);
});
