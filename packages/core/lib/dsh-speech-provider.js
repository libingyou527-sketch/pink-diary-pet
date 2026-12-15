/**
 * Built-in speech provider bridging the DSH `speechToText` service into the
 * petApi7340 speech registry. The DSH voice-input bundle supplies the actual
 * recognizers (local SenseVoice and optional DeepSeek cloud).
 */
import { SpeechUnavailableError } from "./pet-providers.js";

export const DSH_SPEECH_PROVIDER_ID = "dsh";
export const LOCAL_SPEECH_PROVIDER_ID = "sensevoice-local";

const USABLE_PHASES = new Set(["ready", "standby"]);
const NEVER_ABORT = new AbortController().signal;

/**
 * @param deps.getSpeechToText - Lazy access to the optional DSH `speechToText` service.
 */
export function createDshSpeechProvider(deps) {
    const getService = typeof deps?.getSpeechToText === "function" ? deps.getSpeechToText : () => undefined;
    return {
        id: DSH_SPEECH_PROVIDER_ID,
        name: "DSH 语音插件",
        timeoutMs: 180000,
        async transcribe({ audio, signal }) {
            const speech = getService();
            if (!speech || typeof speech.transcribe !== "function") {
                throw new SpeechUnavailableError("DSH 语音输入服务不可用（请启用语音输入插件）");
            }
            let snapshot = typeof speech.snapshot === "function" ? speech.snapshot() : undefined;

            // Automatic selection follows DSH's provider order, where DeepSeek cloud
            // wins when signed in. The pet defaults to local SenseVoice, but an
            // explicit user selection (local or cloud) stays authoritative.
            if (snapshot?.selection?.mode === "auto") {
                try {
                    await speech.configure({ providerId: LOCAL_SPEECH_PROVIDER_ID });
                    snapshot = typeof speech.snapshot === "function" ? speech.snapshot() : snapshot;
                } catch {
                    // Keep the per-request local override below as a fallback.
                }
            }

            if (typeof speech.listProviders === "function" && speech.listProviders().length === 0) {
                throw new SpeechUnavailableError("DSH 未启用任何语音识别 provider");
            }
            const providers = Array.isArray(snapshot?.providers) ? snapshot.providers : [];
            const explicit = snapshot?.selection?.mode === "explicit";
            const targetId = explicit ? String(snapshot?.selection?.providerId ?? "") : LOCAL_SPEECH_PROVIDER_ID;
            if (!targetId) throw new SpeechUnavailableError("未选择语音识别 provider");
            const view = providers.find((item) => String(item?.id) === targetId);
            if (!view) throw new SpeechUnavailableError("语音识别 provider 未注册：" + targetId);

            const phase = String(view.preparation?.phase ?? "");
            if (!USABLE_PHASES.has(phase)) {
                if (phase === "unprepared" && typeof speech.prepare === "function") {
                    try { speech.prepare(targetId); } catch {}
                    throw new SpeechUnavailableError("本地语音模型未准备，已开始准备；准备好后再试一次");
                }
                if (phase === "unavailable") {
                    const reason = String(view.preparation?.reason ?? "");
                    throw new SpeechUnavailableError(reason === "sign-in-required"
                        ? "DeepSeek 语音识别需要登录或配置 API key"
                        : "语音识别 provider 当前不可用");
                }
                if (phase === "failed") {
                    throw new SpeechUnavailableError("语音识别模型准备失败：" + String(view.preparation?.message ?? "未知错误"));
                }
                if (phase === "downloading") {
                    const preparation = view.preparation ?? {};
                    const completed = Number(preparation.completedBytes) || 0;
                    const total = Number.isFinite(preparation.totalBytes) ? "（" + completed + "/" + preparation.totalBytes + " 字节）" : "";
                    throw new SpeechUnavailableError("本地语音模型下载中" + total + "，请稍后重试");
                }
                throw new SpeechUnavailableError("语音识别正在准备中（" + (phase || "unknown") + "），请稍后重试");
            }

            const request = {
                audio,
                ...explicit ? {} : { providerId: targetId }
            };
            const spec = speech.resolve(request);
            const result = await speech.transcribe(spec, signal ?? NEVER_ABORT);
            if (typeof result?.text !== "string") throw new Error("invalid transcript from host speech service");
            return result.text;
        }
    };
}
