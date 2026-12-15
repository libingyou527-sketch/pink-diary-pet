import assert from "node:assert/strict";
import test from "node:test";
import {
    NATIVE_MEMORY_ID,
    createMemoryProviderRegistry,
    createSpeechProviderRegistry,
    createVoiceProviderRegistry
} from "../packages/core/lib/pet-providers.js";

test("memory registry starts with native and resolves unknown ids back to native", () => {
    const registry = createMemoryProviderRegistry();
    assert.deepEqual(registry.list(), { providers: [{ id: NATIVE_MEMORY_ID, name: "内置记忆" }] });
    const prepared = { system: "s", history: [], userText: "u" };
    const native = registry.resolve("");
    assert.equal(native.id, NATIVE_MEMORY_ID);
    assert.deepEqual(native.recall({ prepared }), prepared);
    assert.equal(registry.resolve("missing-provider").id, NATIVE_MEMORY_ID);
});

test("memory registry accepts an external provider, keeps order, and disposes safely", () => {
    const registry = createMemoryProviderRegistry();
    const first = {
        id: "external-memory",
        name: "外部记忆",
        recall: () => undefined,
        capture: () => undefined,
        generate: async () => ({ ok: true, text: "x" })
    };
    const dispose = registry.register(first);
    assert.deepEqual(registry.list().providers.map((item) => item.id), [NATIVE_MEMORY_ID, "external-memory"]);
    assert.equal(registry.resolve("external-memory"), first);

    assert.throws(() => registry.register({ id: "native", name: "duplicate" }), /已被注册/);
    assert.throws(() => registry.register({ id: "Bad Id", name: "x" }), TypeError);
    assert.throws(() => registry.register({ id: "no-recall", name: "x", recall: "not-fn" }), TypeError);
    assert.throws(() => registry.register({ id: "bad-timeout", name: "x", timeoutMs: 0 }), TypeError);

    dispose();
    assert.equal(registry.resolve("external-memory").id, NATIVE_MEMORY_ID);
    const replacement = { id: "external-memory", name: "新外部记忆" };
    const dispose2 = registry.register(replacement);
    dispose();
    assert.equal(registry.resolve("external-memory"), replacement);
    dispose2();
});

test("voice registry validates definitions and exposes the upstream catalog shape", () => {
    const registry = createVoiceProviderRegistry();
    assert.deepEqual(registry.list(), { providers: [] });
    assert.equal(registry.resolve("gptsovits/gsv"), undefined);

    const provider = {
        id: "gptsovits",
        name: "GPT-SoVITS",
        format: "wav",
        timeoutMs: 120000,
        voices: [
            { id: "gsv", name: "絮", tag: "本地自训" },
            { id: "plain", name: "Plain" }
        ],
        synthesize: async () => new Uint8Array([1, 2, 3])
    };
    const dispose = registry.register(provider);
    assert.deepEqual(registry.list(), {
        providers: [{
            id: "gptsovits",
            name: "GPT-SoVITS",
            voices: [
                { id: "gptsovits/gsv", name: "絮", tag: "本地自训" },
                { id: "gptsovits/plain", name: "Plain" }
            ]
        }]
    });
    assert.equal(registry.resolve("gptsovits/gsv")?.provider, provider);
    assert.equal(registry.resolve("gptsovits/missing"), undefined);
    assert.equal(registry.resolve("missing/gsv"), undefined);

    assert.throws(() => registry.register({ ...provider }), /已被注册/);
    assert.throws(() => registry.register({ ...provider, id: "Upper" }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "no-synth", synthesize: undefined }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "bad-format", format: "ogg" }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "bad-timeout", timeoutMs: -1 }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "empty-voices", voices: [] }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "slash-voice", voices: [{ id: "a/b", name: "x" }] }), TypeError);
    assert.throws(() => registry.register({
        ...provider,
        id: "dup-voice",
        voices: [{ id: "a", name: "x" }, { id: "a", name: "y" }]
    }), TypeError);

    dispose();
    assert.deepEqual(registry.list(), { providers: [] });
});

test("speech registry is empty by default and supports third-party registration", () => {
    const registry = createSpeechProviderRegistry();
    assert.deepEqual(registry.list(), { providers: [] });
    assert.equal(registry.resolve("anything"), undefined);

    const provider = {
        id: "local-asr",
        name: "本地识别",
        timeoutMs: 5000,
        transcribe: async () => "你好"
    };
    const dispose = registry.register(provider);
    assert.deepEqual(registry.list(), { providers: [{ id: "local-asr", name: "本地识别" }] });
    assert.equal(registry.resolve("local-asr"), provider);
    assert.throws(() => registry.register({ ...provider }), /已被注册/);
    assert.throws(() => registry.register({ ...provider, id: "Missing", transcribe: undefined }), TypeError);
    assert.throws(() => registry.register({ ...provider, id: "Wrong Id", name: "x" }), TypeError);
    dispose();
    assert.deepEqual(registry.list(), { providers: [] });
});
