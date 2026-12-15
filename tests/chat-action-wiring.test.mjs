import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const host = await readFile(new URL("../packages/core/lib/index.js", import.meta.url), "utf8");
const client = await readFile(new URL("../packages/core/lib/client.js", import.meta.url), "utf8");
const configText = await readFile(new URL("../packages/core/assets/config.jsonc", import.meta.url), "utf8");

test("default config ships chatAnimationEnabled off and documents the local-chat scope", () => {
	const json = configText
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/(^|[^\\:])\/\/.*$/gm, "$1")
		.trim();
	const config = JSON.parse(json);
	assert.equal(config.chatAnimationEnabled, false);
	assert.match(configText, /只联本地对话/);
	assert.match(configText, /QQ 通道不发动作清单/);
});

test("host config whitelist accepts the chatAnimationEnabled boolean", () => {
	assert.match(host, /const GLOBAL_DEFAULT_KEYS = \[[\s\S]*?"chatAnimationEnabled"[\s\S]*?\];/);
	assert.match(host, /case "chatAnimationEnabled": return typeof value === "boolean";/);
	assert.match(host, /const cae = o\.chatAnimationEnabled;/);
	assert.match(host, /outConfig\.chatAnimationEnabled = cae;/);
	assert.match(host, /bodyOwned\.add\("chatAnimationEnabled"\);/);
});

test("local chat passes the configured action list through the generator and plays a picked action", () => {
	assert.match(host, /import \{ actionInstruction, chatActionNames, extractChatAction \} from "\.\/chat-action\.js";/);
	assert.match(host, /const chatActionList = found\.conf\.chatAnimationEnabled === true \? chatActionNames\(found\.conf\.animations\) : \[\];/);
	assert.ok(host.includes("actions: chatActionList"));
	assert.match(host, /const generateChatWithMemory = async \(\{[\s\S]*?actions = \[\]/);
	assert.match(host, /const record = playback\.create\(petId, action\);/);
	assert.match(host, /state\.writePet\(petId, "anim", \{\s*name: action,/);
	assert.match(host, /\.\.\.\(action \? \{ anim: false \} : \{\}\)/);
});

test("settings page loads, saves and exposes the chat animation toggle", () => {
	assert.match(client, /const \[chatAnimation, setChatAnimation\] = useState\(false\);/);
	assert.match(client, /if \(typeof m\.chatAnimationEnabled === "boolean"\) setChatAnimation\(m\.chatAnimationEnabled\);/);
	assert.match(client, /chatAnimationEnabled: chatAnimation,/);
	assert.match(client, /toggleCell\("chatAnimationToggle", chatAnimation, busy, setChatAnimation\)/);
	assert.match(client, /chatAnimationToggle: "对话动作联动"/);
	assert.match(client, /chatAnimationToggle: "Chat actions"/);
	assert.match(client, /chatAnimationToggleHint: "开启后，本地对话会把可表演的动作清单[\s\S]*?QQ 通道不参与。/);
	assert.match(client, /chatAnimationToggleHint: "When on, local chat sends the playable action list[\s\S]*?QQ channels are not included\./);
});
