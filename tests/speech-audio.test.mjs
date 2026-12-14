import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const clientSource = await readFile(new URL("../packages/core/lib/client.js", import.meta.url), "utf8");
const start = clientSource.indexOf("//#region speech-audio");
const end = clientSource.indexOf("//#endregion", start);
assert.notEqual(start, -1, "client.js must keep the speech-audio region");
assert.notEqual(end, -1, "client.js must close the speech-audio region");
const { encodePcm16Wav, bytesToBase64 } = new Function(
    clientSource.slice(start, end) + "\nreturn { encodePcm16Wav, bytesToBase64 };"
)();

test("encodePcm16Wav writes the canonical 16 kHz mono PCM16 header", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]);
    const wav = encodePcm16Wav(samples);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const text = (from) => String.fromCharCode(...wav.subarray(from, from + 4));
    assert.equal(wav.byteLength, 44 + samples.length * 2);
    assert.equal(text(0), "RIFF");
    assert.equal(view.getUint32(4, true), wav.byteLength - 8);
    assert.equal(text(8), "WAVE");
    assert.equal(text(12), "fmt ");
    assert.equal(view.getUint16(20, true), 1);
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getUint32(28, true), 32000);
    assert.equal(view.getUint16(32, true), 2);
    assert.equal(view.getUint16(34, true), 16);
    assert.equal(text(36), "data");
    assert.equal(view.getUint32(40, true), samples.length * 2);
    assert.equal(view.getInt16(44, true), 0);
    assert.equal(view.getInt16(46, true), 16384);
    assert.equal(view.getInt16(48, true), -16384);
    assert.equal(view.getInt16(50, true), 32767);
    assert.equal(view.getInt16(52, true), -32768);
    assert.equal(view.getInt16(54, true), 32767);
    assert.equal(view.getInt16(56, true), -32768);
});

test("bytesToBase64 matches Buffer base64 for a binary WAV", () => {
    const bytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]);
    assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString("base64"));
    const wav = encodePcm16Wav(new Float32Array([0.25, -0.25]));
    const roundTrip = Buffer.from(bytesToBase64(wav), "base64");
    assert.deepEqual(new Uint8Array(roundTrip), wav);
});
