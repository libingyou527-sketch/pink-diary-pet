/**
 * Provider registries exposed through the host petApi7340 service.
 *
 * Shapes follow dsh-pet 0.4.14 so third-party plugins can use the same
 * voice / speech / memory contracts. Built-in implementations stay in the
 * host; registration here is only the extension slot.
 */

const PROVIDER_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const VOICE_ID_SEPARATOR = "/";

export const NATIVE_MEMORY_ID = "native";

/** A speech provider is missing a required capability (plugin, credential or model). */
export class SpeechUnavailableError extends Error {
    constructor(message) {
        super(message);
        this.name = "SpeechUnavailableError";
    }
}

function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFilledString(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function assertProviderId(id, label) {
    if (typeof id !== "string" || !PROVIDER_ID_RE.test(id)) {
        throw new TypeError(`${label} provider id 必须是小写 kebab-case，收到 ${JSON.stringify(id)}`);
    }
}

function assertTimeout(timeoutMs, id) {
    if (timeoutMs !== undefined && (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs) || timeoutMs <= 0)) {
        throw new TypeError(`provider ${id} 的 timeoutMs 必须是正有限数，收到 ${JSON.stringify(timeoutMs)}`);
    }
}

function validateMemoryProvider(def) {
    if (!isRecord(def)) throw new TypeError("记忆 provider 定义必须是对象");
    assertProviderId(def.id, "记忆");
    if (!isFilledString(def.name)) throw new TypeError(`provider ${def.id} 的 name 必须是非空字符串`);
    assertTimeout(def.timeoutMs, def.id);
    for (const key of ["recall", "capture", "generate"]) {
        if (def[key] !== undefined && typeof def[key] !== "function") {
            throw new TypeError(`provider ${def.id} 的 ${key} 必须是函数`);
        }
    }
}

/**
 * Memory provider registry. Built-in `native` is always the first entry and
 * the fallback when an id is empty or unknown, matching upstream behavior.
 */
export function createMemoryProviderRegistry() {
    const providers = new Map();
    const nativeProvider = {
        id: NATIVE_MEMORY_ID,
        name: "内置记忆",
        recall: (req) => req?.prepared
    };
    providers.set(NATIVE_MEMORY_ID, nativeProvider);

    const register = (def) => {
        validateMemoryProvider(def);
        if (providers.has(def.id)) throw new TypeError(`记忆 provider id 已被注册: ${def.id}`);
        providers.set(def.id, def);
        return () => {
            if (providers.get(def.id) === def) providers.delete(def.id);
        };
    };

    const list = () => ({
        providers: [...providers.values()].map((provider) => ({ id: provider.id, name: provider.name }))
    });

    const resolve = (id) => providers.get(typeof id === "string" ? id : "") ?? providers.get(NATIVE_MEMORY_ID);

    return { register, list, resolve };
}

function limitedVoiceId(providerId, voiceId) {
    return providerId + VOICE_ID_SEPARATOR + voiceId;
}

function validateVoiceProvider(def) {
    if (!isRecord(def)) throw new TypeError("语音 provider 定义必须是对象");
    assertProviderId(def.id, "语音");
    if (!isFilledString(def.name)) throw new TypeError(`provider ${def.id} 的 name 必须是非空字符串`);
    if (typeof def.synthesize !== "function") throw new TypeError(`provider ${def.id} 的 synthesize 必须是函数`);
    if (def.format !== undefined && def.format !== "mp3" && def.format !== "wav") {
        throw new TypeError(`provider ${def.id} 的 format 必须是 mp3 或 wav，收到 ${JSON.stringify(def.format)}`);
    }
    assertTimeout(def.timeoutMs, def.id);
    if (!Array.isArray(def.voices) || def.voices.length === 0) {
        throw new TypeError(`provider ${def.id} 的 voices 必须是非空数组`);
    }
    const seen = new Set();
    for (const voice of def.voices) {
        if (!isRecord(voice)) throw new TypeError(`provider ${def.id} 的 voices 项必须是对象`);
        if (!isFilledString(voice.id) || voice.id.includes(VOICE_ID_SEPARATOR)) {
            throw new TypeError(
                `provider ${def.id} 的音色 id 必须是非空且不含 '/' 的字符串，收到 ${JSON.stringify(voice.id)}`);
        }
        if (!isFilledString(voice.name)) throw new TypeError(`provider ${def.id} 的音色 ${voice.id} 缺少 name`);
        if (seen.has(voice.id)) throw new TypeError(`provider ${def.id} 的音色 id 重复: ${voice.id}`);
        seen.add(voice.id);
    }
}

/** Voice synthesis registry; `list` is the catalog shape exposed by upstream. */
export function createVoiceProviderRegistry() {
    const providers = new Map();

    const register = (def) => {
        validateVoiceProvider(def);
        if (providers.has(def.id)) throw new TypeError(`语音 provider id 已被注册: ${def.id}`);
        providers.set(def.id, def);
        return () => {
            if (providers.get(def.id) === def) providers.delete(def.id);
        };
    };

    const list = () => ({
        providers: [...providers.values()].map((provider) => ({
            id: provider.id,
            name: provider.name,
            voices: provider.voices.map((voice) => ({
                id: limitedVoiceId(provider.id, voice.id),
                name: voice.name,
                ...(voice.tag === undefined ? {} : { tag: voice.tag })
            }))
        }))
    });

    const resolve = (limitedId) => {
        if (typeof limitedId !== "string") return undefined;
        const at = limitedId.indexOf(VOICE_ID_SEPARATOR);
        if (at <= 0) return undefined;
        const providerId = limitedId.slice(0, at);
        const voiceId = limitedId.slice(at + 1);
        if (!voiceId || voiceId.includes(VOICE_ID_SEPARATOR)) return undefined;
        const provider = providers.get(providerId);
        const voice = provider?.voices.find((item) => item.id === voiceId);
        return provider && voice ? { provider, voice, limitedId } : undefined;
    };

    return { register, list, resolve };
}

function validateSpeechProvider(def) {
    if (!isRecord(def)) throw new TypeError("语音识别 provider 定义必须是对象");
    assertProviderId(def.id, "识别");
    if (!isFilledString(def.name)) throw new TypeError(`provider ${def.id} 的 name 必须是非空字符串`);
    if (typeof def.transcribe !== "function") throw new TypeError(`provider ${def.id} 的 transcribe 必须是函数`);
    assertTimeout(def.timeoutMs, def.id);
}

/** Speech recognition registry. Empty until a provider is registered. */
export function createSpeechProviderRegistry() {
    const providers = new Map();

    const register = (def) => {
        validateSpeechProvider(def);
        if (providers.has(def.id)) throw new TypeError(`识别 provider id 已被注册: ${def.id}`);
        providers.set(def.id, def);
        return () => {
            if (providers.get(def.id) === def) providers.delete(def.id);
        };
    };

    const list = () => ({
        providers: [...providers.values()].map((provider) => ({ id: provider.id, name: provider.name }))
    });

    const resolve = (id) => providers.get(typeof id === "string" ? id : "");

    return { register, list, resolve };
}
