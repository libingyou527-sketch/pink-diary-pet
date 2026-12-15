import assert from "node:assert/strict";
import test from "node:test";
import { createDshSpeechProvider } from "../packages/core/lib/dsh-speech-provider.js";
import { SpeechUnavailableError } from "../packages/core/lib/pet-providers.js";

function makeSpeech(options = {}) {
    const selection = { mode: "auto", providerId: "deepseek-asr", language: "auto", ...options.selection };
    const providers = (options.providers ?? [
        { id: "sensevoice-local", name: "SenseVoiceSmall (INT8)", location: "host-local", preparation: { phase: "ready" } },
        { id: "deepseek-asr", name: "DeepSeek", location: "cloud", preparation: { phase: "ready" } }
    ]).map((item) => ({ ...item, preparation: { ...item.preparation } }));
    const calls = { configure: [], prepare: [], resolve: [], transcribe: [], signals: [] };
    const service = {
        listProviders: () => providers.map((item) => ({ id: item.id, name: item.name })),
        snapshot: () => ({ providers: providers.map((item) => ({ ...item, preparation: { ...item.preparation } })), selection: { ...selection } }),
        configure: async (patch) => {
            calls.configure.push(patch);
            if (options.configureFails) throw new Error("configure failed");
            if (patch.providerId) {
                selection.mode = patch.providerId === "auto" ? "auto" : "explicit";
                selection.providerId = patch.providerId;
            }
        },
        prepare: (id) => {
            calls.prepare.push(id);
            const target = providers.find((item) => item.id === id);
            if (target) target.preparation = { phase: "downloading", completedBytes: 0, totalBytes: 100 };
        },
        resolve: (request) => {
            calls.resolve.push(request);
            return { ...request, provider: { id: request.providerId ?? selection.providerId } };
        },
        transcribe: async (spec, signal) => {
            calls.transcribe.push(spec);
            calls.signals.push(signal);
            return { text: options.text ?? "识别结果" };
        }
    };
    return { service, calls, selection, providers };
}

const audio = new Uint8Array([1, 2, 3]);

test("DSH speech provider defaults automatic selection to local SenseVoice", async () => {
    const fake = makeSpeech();
    const provider = createDshSpeechProvider({ getSpeechToText: () => fake.service });
    assert.equal(provider.id, "dsh");
    assert.equal(await provider.transcribe({ audio }), "识别结果");
    assert.deepEqual(fake.calls.configure, [{ providerId: "sensevoice-local" }]);
    assert.equal(fake.selection.providerId, "sensevoice-local");
    assert.equal(fake.calls.resolve.length, 1);
    assert.equal(fake.calls.resolve[0].providerId, undefined);
    assert.equal(fake.calls.prepare.length, 0);
});

test("DSH speech provider honors an explicit cloud selection", async () => {
    const fake = makeSpeech({
        selection: { mode: "explicit", providerId: "deepseek-asr" },
        providers: [
            { id: "sensevoice-local", name: "SenseVoiceSmall (INT8)", location: "host-local", preparation: { phase: "ready" } },
            { id: "deepseek-asr", name: "DeepSeek", location: "cloud", preparation: { phase: "ready" } }
        ]
    });
    const provider = createDshSpeechProvider({ getSpeechToText: () => fake.service });
    assert.equal(await provider.transcribe({ audio }), "识别结果");
    assert.equal(fake.calls.configure.length, 0);
    assert.equal(fake.calls.resolve[0].providerId, undefined);
});

test("DSH speech provider reports unavailable capability, ungated model and preparation progress", async () => {
    const noService = createDshSpeechProvider({ getSpeechToText: () => undefined });
    await assert.rejects(() => noService.transcribe({ audio }), (error) => error instanceof SpeechUnavailableError);

    const noProviders = makeSpeech({ providers: [] });
    await assert.rejects(() => createDshSpeechProvider({ getSpeechToText: () => noProviders.service }).transcribe({ audio }), /未启用任何语音识别/);

    const unprepared = makeSpeech({
        selection: { mode: "explicit", providerId: "sensevoice-local" },
        providers: [{ id: "sensevoice-local", name: "SenseVoiceSmall (INT8)", location: "host-local", preparation: { phase: "unprepared" } }]
    });
    await assert.rejects(
        () => createDshSpeechProvider({ getSpeechToText: () => unprepared.service }).transcribe({ audio }),
        (error) => error instanceof SpeechUnavailableError && /未准备/.test(error.message)
    );
    assert.deepEqual(unprepared.calls.prepare, ["sensevoice-local"]);

    const downloading = makeSpeech({
        selection: { mode: "explicit", providerId: "sensevoice-local" },
        providers: [{
            id: "sensevoice-local",
            name: "SenseVoiceSmall (INT8)",
            location: "host-local",
            preparation: { phase: "downloading", completedBytes: 20, totalBytes: 100 }
        }]
    });
    await assert.rejects(
        () => createDshSpeechProvider({ getSpeechToText: () => downloading.service }).transcribe({ audio }),
        /下载中/
    );

    const failed = makeSpeech({
        selection: { mode: "explicit", providerId: "sensevoice-local" },
        providers: [{
            id: "sensevoice-local",
            name: "SenseVoiceSmall (INT8)",
            location: "host-local",
            preparation: { phase: "failed", message: "network down" }
        }]
    });
    await assert.rejects(
        () => createDshSpeechProvider({ getSpeechToText: () => failed.service }).transcribe({ audio }),
        /network down/
    );
});

test("DSH speech provider rejects unknown or invalid transcript results", async () => {
    const missingProvider = makeSpeech({
        selection: { mode: "explicit", providerId: "missing" },
        providers: [{ id: "sensevoice-local", name: "SenseVoiceSmall (INT8)", location: "host-local", preparation: { phase: "ready" } }]
    });
    await assert.rejects(
        () => createDshSpeechProvider({ getSpeechToText: () => missingProvider.service }).transcribe({ audio }),
        /未注册/
    );

    const fake = makeSpeech({ text: 123 });
    await assert.rejects(
        () => createDshSpeechProvider({ getSpeechToText: () => fake.service }).transcribe({ audio }),
        /invalid transcript/
    );
});
