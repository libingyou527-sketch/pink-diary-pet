import assert from "node:assert/strict";
import test from "node:test";
import { parseHearInput, createHearService, MAX_HEAR_AUDIO_BYTES } from "../packages/core/lib/speech-hear.js";
import { SpeechUnavailableError } from "../packages/core/lib/pet-providers.js";

const audioBase64 = Buffer.from("RIFFfake-wave").toString("base64");

test("parseHearInput validates base64 audio, size and provider", () => {
    assert.deepEqual(parseHearInput({}).ok, false);
    assert.equal(parseHearInput({ audio: "!!!!" }).ok, false);
    assert.equal(parseHearInput({ audio: "" }).ok, false);
    assert.equal(parseHearInput({ audio: audioBase64, provider: "" }).ok, false);
    assert.equal(parseHearInput({ audio: audioBase64 }, 4).ok, false);
    assert.equal(MAX_HEAR_AUDIO_BYTES, 7 * 1024 * 1024);
    const parsed = parseHearInput({ audio: audioBase64, provider: "dsh" });
    assert.equal(parsed.ok, true);
    assert.equal(parsed.value.provider, "dsh");
    assert.equal(parsed.value.audio.byteLength, 13);
});

test("hear service uses the default provider, resolves a requested one, and lists the registry", async () => {
    const calls = [];
    const providers = new Map([
        ["dsh", { id: "dsh", name: "DSH", transcribe: async ({ audio }) => {
            calls.push({ provider: "dsh", audio });
            return "你好";
        } }],
        ["cloud", { id: "cloud", name: "Cloud", transcribe: async () => "云端" }]
    ]);
    const service = createHearService({
        resolveProvider: (id) => providers.get(id),
        list: () => ({ providers: [{ id: "dsh", name: "DSH" }, { id: "cloud", name: "Cloud" }] }),
        defaultProviderId: "dsh"
    });
    assert.deepEqual(service.list().providers.map((item) => item.id), ["dsh", "cloud"]);
    assert.deepEqual(await service.hear({ audio: audioBase64 }), { ok: true, text: "你好" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].provider, "dsh");
    assert.deepEqual(await service.hear({ audio: audioBase64, provider: "cloud" }), { ok: true, text: "云端" });
});

test("hear service classifies malformed input and provider failures", async () => {
    const unavailable = {
        id: "missing",
        name: "Missing",
        transcribe: async () => { throw new SpeechUnavailableError("not installed"); }
    };
    const failing = {
        id: "failing",
        name: "Failing",
        transcribe: async () => { throw new Error("upstream failed"); }
    };
    const wrongType = {
        id: "wrong",
        name: "Wrong",
        transcribe: async () => 42
    };
    const providers = new Map([[unavailable.id, unavailable], [failing.id, failing], [wrongType.id, wrongType]]);
    const service = createHearService({
        resolveProvider: (id) => providers.get(id),
        list: () => ({ providers: [] }),
        defaultProviderId: "missing"
    });
    assert.deepEqual(await service.hear({}), { ok: false, reason: "bad-request", message: "audio is required" });
    assert.equal((await service.hear({ audio: "!!!!" })).reason, "bad-request");
    assert.equal((await service.hear({ audio: audioBase64, provider: "nope" })).reason, "bad-request");
    assert.deepEqual(await service.hear({ audio: audioBase64 }), {
        ok: false,
        reason: "unsupported",
        message: "not installed"
    });
    assert.deepEqual(await service.hear({ audio: audioBase64, provider: "failing" }), {
        ok: false,
        reason: "generate-error",
        message: "upstream failed"
    });
    assert.deepEqual(await service.hear({ audio: audioBase64, provider: "wrong" }), {
        ok: false,
        reason: "generate-error",
        message: "invalid transcript from provider"
    });
});

test("hear service turns a provider timeout into a generate-error", async () => {
    const service = createHearService({
        resolveProvider: (id) => id === "slow" ? {
            id: "slow",
            name: "Slow",
            timeoutMs: 20,
            transcribe: () => new Promise(() => {})
        } : undefined,
        list: () => ({ providers: [] }),
        defaultProviderId: "slow"
    });
    const result = await service.hear({ audio: audioBase64 });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "generate-error");
    assert.match(result.message, /aborted/);
});
