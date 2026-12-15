/**
 * Validation and dispatch for the pet `/voice/hear` route.
 *
 * Providers are resolved by id from the shared speech registry. Failures are
 * classified as bad-request / unsupported / generate-error so the route and
 * the client can distinguish invalid audio, missing capability and real errors.
 */
import { SpeechUnavailableError } from "./pet-providers.js";

/** Mirrors upstream dsh-pet's request cap for base64 audio. */
export const MAX_HEAR_AUDIO_BYTES = 7 * 1024 * 1024;
export const DEFAULT_HEAR_TIMEOUT_MS = 60000;

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

export function parseHearInput(raw, maxAudioBytes = MAX_HEAR_AUDIO_BYTES) {
    const body = raw && typeof raw === "object" ? raw : {};
    const encoded = typeof body.audio === "string" ? body.audio.trim() : "";
    if (encoded === "") return { ok: false, message: "audio is required" };
    if (!BASE64_PATTERN.test(encoded) || encoded.replace(/=+$/, "").length % 4 === 1) {
        return { ok: false, message: "audio must be base64" };
    }
    const audio = new Uint8Array(Buffer.from(encoded, "base64"));
    if (audio.byteLength === 0) return { ok: false, message: "audio is empty" };
    if (audio.byteLength > maxAudioBytes) return { ok: false, message: `audio too large (max ${maxAudioBytes} bytes)` };
    const provider = body.provider;
    if (provider !== undefined && (typeof provider !== "string" || provider.trim() === "")) {
        return { ok: false, message: "provider must be a non-empty string" };
    }
    return {
        ok: true,
        value: { audio, ...provider === undefined ? {} : { provider: provider.trim() } }
    };
}

async function withDeadline(signal, timeoutMs, task) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    let onDeadline;
    const deadline = new Promise((_, reject) => {
        onDeadline = () => reject(new Error("speech transcription aborted"));
        controller.signal.addEventListener("abort", onDeadline, { once: true });
    });
    try {
        return { ok: true, value: await Promise.race([task(controller.signal), deadline]) };
    } catch (error) {
        return {
            ok: false,
            unavailable: error instanceof SpeechUnavailableError,
            message: error instanceof Error ? error.message : String(error)
        };
    } finally {
        clearTimeout(timer);
        if (onDeadline) controller.signal.removeEventListener("abort", onDeadline);
        signal?.removeEventListener("abort", onAbort);
    }
}

/**
 * @param options.resolveProvider - Registry lookup by provider id.
 * @param options.list - Registry catalogue.
 * @param options.defaultProviderId - Provider used when the request omits `provider`.
 * @param options.timeoutMs - Fallback timeout when the provider does not declare one.
 */
export function createHearService(options) {
    const resolveProvider = options?.resolveProvider;
    const list = options?.list;
    const defaultProviderId = options?.defaultProviderId;
    const fallbackTimeoutMs = Number.isFinite(options?.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_HEAR_TIMEOUT_MS;
    return {
        list,
        async hear(raw, signal) {
            const parsed = parseHearInput(raw);
            if (!parsed.ok) return { ok: false, reason: "bad-request", message: parsed.message };
            const configured = typeof defaultProviderId === "function" ? defaultProviderId() : defaultProviderId;
            const providerId = parsed.value.provider ?? (typeof configured === "string" ? configured.trim() : "");
            if (!providerId) return { ok: false, reason: "bad-request", message: "provider is required" };
            const provider = resolveProvider(providerId);
            if (!provider) return { ok: false, reason: "bad-request", message: `provider not found: ${providerId}` };
            const timeoutMs = provider.timeoutMs ?? fallbackTimeoutMs;
            const result = await withDeadline(signal, timeoutMs, (innerSignal) =>
                provider.transcribe({ audio: parsed.value.audio, signal: innerSignal }));
            if (!result.ok) {
                return { ok: false, reason: result.unavailable ? "unsupported" : "generate-error", message: result.message };
            }
            if (typeof result.value !== "string") {
                return { ok: false, reason: "generate-error", message: "invalid transcript from provider" };
            }
            return { ok: true, text: result.value };
        }
    };
}
