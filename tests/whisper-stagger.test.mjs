import assert from "node:assert/strict";
import test from "node:test";
import { createWhisperStagger } from "../packages/core/lib/whisper-stagger.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeClock() {
    const timers = new Map();
    let nextId = 1;
    return {
        setTimeout(fn, ms) {
            const id = nextId++;
            timers.set(id, { fn, ms });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        runAll() {
            const entries = [...timers.entries()];
            timers.clear();
            for (const [, timer] of entries) timer.fn();
        },
        get count() {
            return timers.size;
        }
    };
}

test("whisper stagger publishes one pet at a time and waits for the gap", async () => {
    const clock = fakeClock();
    const started = [];
    const releases = [];
    const publish = (petId) => new Promise((resolve) => {
        started.push(petId);
        releases.push(resolve);
    });
    const scheduler = createWhisperStagger({ publish, staggerMs: 10000, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout });

    assert.equal(scheduler.enqueue("main"), true);
    assert.equal(scheduler.enqueue("second"), true);
    assert.equal(scheduler.enqueue("main"), false);
    await tick();
    assert.deepEqual(started, ["main"]);

    releases.shift()();
    await tick();
    assert.deepEqual(started, ["main"]);
    assert.equal(clock.count, 1);
    clock.runAll();
    await tick();
    assert.deepEqual(started, ["main", "second"]);

    releases.shift()();
    await tick();
    assert.equal(clock.count, 0);

    scheduler.dispose();
    assert.equal(scheduler.size(), 0);
});

test("whisper stagger continues after a failed publish and dispose cancels the drain", async () => {
    const clock = fakeClock();
    const started = [];
    let failFirst = true;
    const scheduler = createWhisperStagger({
        publish: (petId) => {
            started.push(petId);
            if (failFirst) {
                failFirst = false;
                return Promise.reject(new Error("boom"));
            }
            return Promise.resolve();
        },
        staggerMs: 5,
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout
    });
    scheduler.enqueue("main");
    scheduler.enqueue("second");
    await tick();
    assert.deepEqual(started, ["main"]);
    assert.equal(clock.count, 1);

    scheduler.dispose();
    clock.runAll();
    assert.deepEqual(started, ["main"]);
});
