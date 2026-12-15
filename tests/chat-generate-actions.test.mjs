import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
	actionInstruction,
	extractChatAction
} from "../packages/core/lib/chat-action.js";

const host = await readFile(new URL("../packages/core/lib/index.js", import.meta.url), "utf8");
const chatRegionStart = host.indexOf("//#region src/host/chat.ts");
const functionStart = host.indexOf("async function generateWith(", chatRegionStart);
const chatRegionEnd = host.indexOf("//#endregion", chatRegionStart);
assert.notEqual(chatRegionStart, -1, "host must keep the chat.ts region");
assert.notEqual(functionStart, -1, "host must keep generateWith()");
assert.notEqual(chatRegionEnd, -1, "host must close the chat.ts region");

/** Evaluate the real generateWith() body with lightweight stand-ins for DSH LLM types. */
const buildGenerateWith = new Function(
	"createUserMessage",
	"createAssistantMessage",
	"supportsReasoningOff",
	"actionInstruction",
	"extractChatAction",
	"imageInstruction",
	"extractChatImage",
	"BlockAssembler",
	"logTokenUsage",
	"ReasoningEffortId",
	"noTextReason",
	"TIMEOUT_MS",
	host.slice(functionStart, chatRegionEnd) + "\nreturn generateWith;"
);

function makeMessageFactory(role) {
	return (input) => ({ role, ...input });
}

function makeGenerateWith(reply, captured) {
	class FakeAssembler {
		constructor() {
			this.text = "";
			this.usage = undefined;
			this.finish = "stop";
		}
		push(chunk) {
			this.text += String(chunk?.text ?? "");
		}
		blocks() {
			return [{ type: "text", text: this.text }];
		}
	}
	const generateWith = buildGenerateWith(
		makeMessageFactory("user"),
		makeMessageFactory("assistant"),
		async () => false,
		actionInstruction,
		extractChatAction,
		() => "\n\n[配图] test-image-instruction",
		() => {
			throw new Error("image extraction should not be used in this test");
		},
		FakeAssembler,
		() => {},
		(value) => value,
		() => "empty",
		60000
	);
	const llm = {
		async *stream(options) {
			captured.push(options);
			yield { text: reply };
		}
	};
	return { generateWith, llm };
}

test("generateWith injects the action instruction and extracts a picked action", async () => {
	const captured = [];
	const { generateWith, llm } = makeGenerateWith("好呀～看我转一圈！\n[动作:轻快摇摆舞]", captured);
	const result = await generateWith(
		{},
		llm,
		{ provider: "test", model: "test" },
		"system",
		[],
		"跳个舞吧",
		[],
		[],
		"test-session",
		["轻快摇摆舞", "原地小憩沉眠"]
	);
	assert.deepEqual(result, {
		ok: true,
		text: "好呀～看我转一圈！",
		action: "轻快摇摆舞"
	});
	const requestText = captured[0].messages.at(-1).content[0].text;
	assert.ok(requestText.includes("跳个舞吧"));
	assert.ok(requestText.includes("- 轻快摇摆舞"));
	assert.ok(requestText.includes("- 原地小憩沉眠"));
	assert.ok(requestText.includes("[动作:名称]"));
});

test("generateWith leaves the marker untouched when actions are disabled", async () => {
	const captured = [];
	const { generateWith, llm } = makeGenerateWith("好的\n[动作:轻快摇摆舞]", captured);
	const result = await generateWith(
		{},
		llm,
		{ provider: "test", model: "test" },
		"system",
		[],
		"跳个舞吧",
		[],
		[],
		"test-session",
		[]
	);
	assert.deepEqual(result, { ok: true, text: "好的\n[动作:轻快摇摆舞]" });
	const requestText = captured[0].messages.at(-1).content[0].text;
	assert.equal(requestText.includes("[动作:名称]"), false);
});
