import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const helperSource = await readFile(
    new URL("../packages/core/runtime/electron-helper/shared-core.js", import.meta.url),
    "utf8"
);
const PetShared = new Function(helperSource + "\nreturn PetShared;")();

test("desktop helper shares the say model, voice flag and chat voice result", async () => {
    assert.deepEqual(PetShared.readSay({ data: { text: "你好", voice: true } }), {
        kind: "say",
        text: "你好",
        image: undefined,
        url: undefined,
        duration: undefined,
        anim: undefined,
        voice: true
    });
    assert.equal(PetShared.readSay({ data: { text: "旧消息" } }).voice, false);
    assert.equal(typeof PetShared.isVoiceBusyForText, "function");
    assert.equal(typeof PetShared.whenVoiceIdle, "function");

    const previousFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ ok: true, text: "回复正文", voice: true }), {
            status: 200,
            headers: { "content-type": "application/json" }
        });
    };
    try {
        const result = await PetShared.sendChat("/dsh-pet-7340/chat?pet=main&surface=desktop", "消息");
        assert.deepEqual(result, { ok: true, text: "回复正文", voice: true });
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, "/dsh-pet-7340/chat?pet=main&surface=desktop");
        assert.equal(calls[0].init.method, "POST");
        assert.deepEqual(JSON.parse(calls[0].init.body), { text: "消息" });
    } finally {
        globalThis.fetch = previousFetch;
    }
});

test("desktop helper includes the hold-to-talk row and the same PCM16 WAV encoder", () => {
    assert.match(helperSource, /按住说话/);
    assert.match(helperSource, /playReplyVoiceWithBase\(state\.text, baseUrl\)/);
    const start = helperSource.indexOf("//#region speech-audio");
    const end = helperSource.indexOf("//#endregion", start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const { encodePcm16Wav, bytesToBase64 } = new Function(
        helperSource.slice(start, end) + "\nreturn { encodePcm16Wav, bytesToBase64 };"
    )();
    const wav = encodePcm16Wav(new Float32Array([0.5, -0.5]));
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(40, true), 4);
    assert.equal(view.getInt16(44, true), 16384);
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString("base64"));
});
