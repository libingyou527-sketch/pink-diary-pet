import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const client = await read("../packages/core/lib/client.js");
const settingsSource = await read("../packages/core/src/client/settings.ts");
const host = await read("../packages/core/lib/index.js");
const readme = await read("../packages/core/README.md");
const configJsonc = await read("../packages/core/assets/config.jsonc");

test("settings copy names the history-view setting and says it does not affect model context", () => {
    assert.match(client, /chatMemory: "历史查看条数"/);
    assert.match(client, /chatMemoryHint: "[^"]*历史查看\/侧栏显示接口（GET \/chat）[^"]*不影响模型上下文/);
    assert.match(client, /chatMemory: "History view rounds"/);
    assert.match(client, /chatMemoryHint: "[^"]*history viewing\/sidebar display \(GET \/chat\)[^"]*does not affect the model context/);
    assert.doesNotMatch(client, /chatMemory: "对话历史条数"/);
    assert.doesNotMatch(client, /chatMemoryHint: "[^"]*每次对话请求/);

    assert.match(settingsSource, /chatMemory: '历史查看条数'/);
    assert.match(settingsSource, /chatMemoryHint:\s*'[^']*不影响模型上下文/);
    assert.match(settingsSource, /chatMemory: 'History view rounds'/);
    assert.match(settingsSource, /chatMemoryHint:\s*'[^']*does not affect the model context/);
    assert.doesNotMatch(settingsSource, /chatMemory: '对话历史条数'/);
});

test("active config docs describe history viewing, not model context", () => {
    assert.match(readme, /历史查看接口按 `chatMemoryRounds` 返回最近轮数，模型上下文由上下文窗口与结构化记忆决定/);
    assert.match(readme, /不影响模型上下文/);
    assert.doesNotMatch(readme, /每次请求只带最近 `chatMemoryRounds` 轮/);
    assert.doesNotMatch(readme, /每次请求只取最近 `chatMemoryRounds` 轮/);
    assert.doesNotMatch(readme, /此值只决定截取多少进上下文/);
    assert.match(configJsonc, /不影响模型上下文/);
    assert.doesNotMatch(configJsonc, /每次请求截取多少进上下文/);
});

test("config key and host history behavior remain unchanged", () => {
    // Settings still read and write the same key.
    assert.match(client, /chatMemoryRounds: chatMemory/);
    assert.match(settingsSource, /chatMemoryRounds: chatMemory/);
    assert.match(host, /"chatMemoryRounds"/);
    assert.match(configJsonc, /"chatMemoryRounds":\s*5/);
    assert.match(host, /const rounds = roundsOverride \?\? memoryRounds\(who\.conf\);/);

    // Only slicing for GET /chat uses the configured rounds. The model-context
    // path still passes the complete stored history (no memoryRounds call there).
    assert.equal((host.match(/\bsliceMemoryRounds\(/g) ?? []).length, 2);
    assert.equal(
        (host.match(/const history = entry && Array\.isArray\(entry\.messages\) \? entry\.messages : \[\];/g) ?? []).length,
        2
    );
    assert.match(host, /const chatContext = await buildChatContext\(\{/);
});
