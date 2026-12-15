import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

/**
 * The pet client is a hand-bundled browser module, so this test loads the
 * real `createVoiceQueue` region straight out of client.js. That keeps the
 * timing behavior under test identical to the code the page executes.
 */
const clientSource = await readFile(
    new URL("../packages/core/lib/client.js", import.meta.url),
    "utf8"
);
const start = clientSource.indexOf("//#region voice-queue");
const end = clientSource.indexOf("//#endregion", start);
assert.notEqual(start, -1, "client.js must keep the voice-queue region");
assert.notEqual(end, -1, "client.js must close the voice-queue region");
const createVoiceQueue = new Function(
    clientSource.slice(start, end) + "\nreturn createVoiceQueue;"
)();

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const makeQueue = () => createVoiceQueue({ gapMs: 0, wait: () => Promise.resolve() });

test("reply and notification playback are serialized in order", async () => {
    const queue = makeQueue();
    const order = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const first = queue.enqueue({
        text: "你好",
        kind: "reply",
        run: async () => {
            order.push("reply:start");
            await gate;
            order.push("reply:end");
        }
    });
    const second = queue.enqueue({
        text: "任务完成了",
        kind: "notify",
        run: async () => {
            order.push("notify:start");
            order.push("notify:end");
        }
    });
    await tick();
    assert.deepEqual(order, ["reply:start"]);
    assert.equal(queue.isBusyForText("你好", "reply"), true);
    release();
    const results = await Promise.all([first, second]);
    assert.deepEqual(order, ["reply:start", "reply:end", "notify:start", "notify:end"]);
    assert.equal(results[0].ok, true);
    assert.equal(results[1].ok, true);
    assert.equal(queue.isBusyForText("你好", "reply"), false);
});

test("a bubble's hold wait resolves only after its queued reply voice finishes", async () => {
    const queue = makeQueue();
    const order = [];
    let releaseBlocker;
    let releaseReply;
    const blockerGate = new Promise((resolve) => { releaseBlocker = resolve; });
    const replyGate = new Promise((resolve) => { releaseReply = resolve; });
    const blocker = queue.enqueue({
        text: "另一只宠物的通知",
        kind: "notify",
        run: async () => {
            order.push("blocker:start");
            await blockerGate;
            order.push("blocker:end");
        }
    });
    const reply = queue.enqueue({
        text: "我在呢",
        kind: "reply",
        run: async () => {
            order.push("reply:start");
            await replyGate;
            order.push("reply:end");
        }
    });
    let bubbleHidden = false;
    const hold = queue.whenIdle("我在呢", "reply").then(() => {
        bubbleHidden = true;
    });
    await tick();
    releaseBlocker();
    await tick();
    await tick();
    assert.deepEqual(order, ["blocker:start", "blocker:end", "reply:start"]);
    assert.equal(bubbleHidden, false);
    releaseReply();
    await Promise.all([blocker, reply, hold]);
    assert.equal(bubbleHidden, true);
    assert.deepEqual(order, ["blocker:start", "blocker:end", "reply:start", "reply:end"]);
});

test("whenIdle filters by kind and errors let the queue continue", async () => {
    const queue = makeQueue();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const notification = queue.enqueue({
        text: "同一个文本",
        kind: "notify",
        run: () => gate
    });
    await tick();
    assert.equal(queue.isBusyForText("同一个文本", "reply"), false);
    assert.equal(queue.isBusyForText("同一个文本", "notify"), true);
    await queue.whenIdle("同一个文本", "reply"); // matching kind is idle
    release();
    await notification;

    const failed = queue.enqueue({
        text: "会失败",
        kind: "reply",
        run: async () => {
            throw new Error("synthesis failed");
        }
    });
    const after = queue.enqueue({
        text: "还会继续",
        kind: "reply",
        run: async () => {}
    });
    const hold = queue.whenIdle("会失败", "reply");
    const [failedResult, afterResult] = await Promise.all([failed, after, hold]);
    assert.equal(failedResult.ok, false);
    assert.match(String(failedResult.error), /synthesis failed/);
    assert.equal(afterResult.ok, true);
});
