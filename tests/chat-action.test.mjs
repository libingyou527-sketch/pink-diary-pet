import assert from "node:assert/strict";
import test from "node:test";

import {
	actionInstruction,
	chatActionNames,
	extractChatAction
} from "../packages/core/lib/chat-action.js";

const ANIMATIONS = {
	idle: ["待机呼吸休闲"],
	turn: ["东张西望"],
	drag: ["被鼠标拖拽悬空反馈"],
	clicks: ["点击回应-开心跃动", "点击回应-害羞惊讶"],
	moves: {
		default: { minDist: 60, maxDist: 240 },
		actions: [{ name: "原地漂浮踏步" }, { name: "螃蟹走路" }]
	},
	categories: [
		{ id: "玩魔方", actions: ["原地专心玩魔方"] },
		{ id: "文字类", noMirror: true, actions: ["举牌文字"] }
	],
	events: {
		balance: ["看钱包"],
		whisper: ["深度思考碎碎念"],
		workStatus: [["档位0-A", "档位0-B"], "档位1"]
	}
};

test("chatActionNames takes every categories action once in config order", () => {
	const names = chatActionNames({
		idle: ["待机"],
		categories: [
			{ id: "A", actions: ["甲", "乙"] },
			{ id: "B", actions: ["乙", "丙"] }
		],
		events: { whisper: ["碎碎念"] }
	});
	assert.deepEqual(names, ["甲", "乙", "丙"]);
});

test("chatActionNames excludes idle, turn, drag, click, move and event pools", () => {
	const names = chatActionNames(ANIMATIONS);
	for (const excluded of [
		"待机呼吸休闲",
		"东张西望",
		"被鼠标拖拽悬空反馈",
		"点击回应-开心跃动",
		"原地漂浮踏步",
		"看钱包",
		"深度思考碎碎念"
	]) {
		assert.equal(names.includes(excluded), false, excluded + " must not enter chat actions");
	}
	assert.deepEqual(names, ["原地专心玩魔方", "举牌文字"]);
});

test("chatActionNames returns an empty list for malformed input", () => {
	for (const bad of [
		undefined,
		null,
		"x",
		42,
		{},
		{ categories: "oops" },
		{ categories: [null, 1, { actions: "x" }] }
	]) {
		assert.deepEqual(chatActionNames(bad), []);
	}
});

test("actionInstruction lists every name and keeps the marker optional", () => {
	const names = ["优雅女仆舞", "原地小憩沉眠"];
	const text = actionInstruction(names);
	assert.ok(text.includes("[动作]"));
	assert.ok(text.includes("挑最贴合当前语境的"));
	assert.ok(text.includes("没有合适的就完全不要写这个标记"));
	assert.ok(text.includes("[动作:名称]"));
	assert.ok(text.includes("名称原样照抄"));
	for (const name of names) assert.ok(text.includes("- " + name), "missing " + name);
	assert.equal(text.split("\n").filter((line) => line.startsWith("- ")).length, names.length);
});

test("extractChatAction strips a matching marker and returns its name", () => {
	const names = ["优雅女仆舞", "原地小憩沉眠", "轻快摇摆舞"];
	const result = extractChatAction("好呀～看我转一圈！\n[动作:轻快摇摆舞]", names);
	assert.equal(result.text, "好呀～看我转一圈！");
	assert.equal(result.action, "轻快摇摆舞");
});

test("extractChatAction accepts full-width colons and trimmed names", () => {
	const names = ["优雅女仆舞", "原地小憩沉眠"];
	assert.equal(extractChatAction("好的\n[动作：优雅女仆舞]", names).action, "优雅女仆舞");
	assert.equal(extractChatAction("好的\n[动作:  原地小憩沉眠  ]", names).action, "原地小憩沉眠");
});

test("extractChatAction strips invalid markers but does not adopt them", () => {
	const result = extractChatAction("好的\n[动作:自创动作]", ["优雅女仆舞"]);
	assert.equal(result.action, undefined);
	assert.equal(result.text, "好的");
});

test("extractChatAction adopts only the first allowed marker and strips all markers", () => {
	const result = extractChatAction(
		"嗯\n[动作:不存在]\n[动作:优雅女仆舞]\n[动作:轻快摇摆舞]",
		["优雅女仆舞", "轻快摇摆舞"]
	);
	assert.equal(result.action, "优雅女仆舞");
	assert.equal(result.text.includes("[动作"), false);
});

test("extractChatAction leaves text without a marker untouched", () => {
	const result = extractChatAction("嗯嗯，我明白了", ["优雅女仆舞"]);
	assert.equal(result.text, "嗯嗯，我明白了");
	assert.equal(result.action, undefined);
});

test("extractChatAction can return an empty body when only the marker was written", () => {
	const result = extractChatAction("[动作:优雅女仆舞]", ["优雅女仆舞"]);
	assert.equal(result.text, "");
	assert.equal(result.action, "优雅女仆舞");
});

test("extractChatAction still strips markers when the allow-list is empty", () => {
	const result = extractChatAction("好的\n[动作:优雅女仆舞]", []);
	assert.equal(result.action, undefined);
	assert.equal(result.text, "好的");
});
