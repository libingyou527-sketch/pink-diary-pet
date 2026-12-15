# dsh-pet 0.4.14 增量功能升级执行记录

> 分支：`feat/0414-upgrade`
> 基线提交：`867d0c8`（保留）
> 基线 tag：`upgrade-baseline-0414-20261214` → `867d0c8`
> 方案：[FEATURE-UPGRADE-PLAN.md](FEATURE-UPGRADE-PLAN.md)

---

## 2026-12-15 · 记忆 UI 合并 / 删除能力清理

- 代码提交：`d99708d`。
- 右侧栏「桌宠对话」并入原记忆插件时间线：读取 `GET /dsh-pet-memory`，按当前宠物过滤；初始显示最近 10 条消息，每次「加载更早」增加 20 条；保留日期/时间分隔、来源标签、图片、表情、语音展示与 5 秒刷新；上传图片/截屏按钮位于输入框上方。
- 删除/清空：移除右侧栏按轮勾选、删除所选、清空历史与确认条；host 的 `DELETE /chat`、`POST /chat/reset`、`GET/DELETE /chat/memory` 及对应数据层删除、孤儿清理、删除代数/块失效逻辑一并删除；QQ 路径不依赖这些接口。
- `chatMemoryRounds`：设置页控件、客户端状态/保存字段/文案与相关测试移除；默认配置及 host/standalone 的读取移除，旧配置残留键被忽略、不生效；standalone 旧聊天链路使用固定 5 轮模型历史常量。
- 独立插件：删除 `src/plugins/memory-viewer`，移除安装脚本拷贝，并从 `~/.dsh/profiles/desktop` 卸载 `dsh-pet-memory-viewer`（bundle、dependency 与 node_modules junction）。
- 测试：`node --test "tests/*.test.mjs"` 72/72。DSH 重启后的真实 UI 冒烟尚未执行。

---

## 前置门禁

### 门禁 1 · 备份与 git 基线（已完成 2026-12-14 22:17）

备份根目录：

```text
~/.dsh/xilian/backups/upgrade-0414-20261214-221752
```

已备份：

- `xilian-pet/` ← `~/.dsh/xilian/pet`
- `xilian-tts/` ← `~/.dsh/xilian/tts`
- `diary/` ← `pink-diary-pet.json` 中 `diaryDir` 指向的日记目录
- `pictures/` ← `pink-diary-pet.json` 中 `pictureDir` 指向的图片目录（图片被记忆引用，额外备份）
- `qqbot/pet-qq-memory.json`、其历史备份文件

关键文件哈希校验（`memory.json`、`context-blocks.json`、`main-config.jsonc`、
`pink-diary-pet.json`、`daily-diary.json`、QQ 记忆文件）7 项全部一致。
备份清单见 `manifest.json`、校验结果见 `backup-checks.json`。

git：

- 分支 `feat/0414-upgrade` 已创建，基于 `867d0c8`。
- tag `upgrade-baseline-0414-20261214` 已打在 `867d0c8`。
- 工作区干净。

推送：暂未完成（GitHub 连接被重置）；网络恢复后补推分支与 tag。

### 门禁 2–4 · 运行验证（已完成）

2026-12-14 22:18（第一次重启后）：

- `~/.dsh/xilian-boot.log` 出现新进程 `pid 13776` 的 `apply ok (sync)`，无新增 0.3.0 API 报错；
- `desktop helper startup.log` 出现 `first-frame +44ms`，桌宠窗口进程已启动；
- `GET /dsh-pet-7340/config` 等探测返回 **401**，不是 404。原因是 DSH 0.3.0 的 WebServer
  路由默认 `auth: "required"`，而本插件的 QQ 宿主、桌面 Helper、本机管理/冒烟脚本原本按
  loopback 匿名调用设计；这也会让 QQ 的宿主 TTS 路由因 401 退回直连。

兼容修复（2026-12-14 22:2x）：

- `packages/core/lib/index.js` 新增 loopback-only `localHttpAuth` 选择器，并挂到本插件 8 条
  WebServer 路由上；loopback Host（且无跨站 Origin）保持升级前匿名行为，远程访问仍要求认证。
- commit `afc5be9`，tag `compat-030-route-auth-20261214`（需再次重启加载）。

待办：

- [x] 用户第一次重启 DSH Desktop
- [x] boot log 出现 `apply ok`，无新增 0.3.0 API 报错
- [x] 重启加载路由 auth 兼容修复后，`/dsh-pet-7340/config` 返回 200
- [x] 冒烟：桌宠出现、右键菜单、本地对话、QQ 主人私聊、语音/表情（用户 2026-12-14 22:28 确认正常）

2026-12-14 22:24（第二次重启后）：`~/.dsh/xilian-boot.log` 新进程 `pid 17428` 显示
`apply ok (sync)`；本机探测 `/dsh-pet-7340/config`、`/dsh-pet-7340/state`、
`/dsh-pet-memory`、`/xu-diary/entries`、`/dsh-tts-api/gsv-status` 均返回 200。

---

## 迭代记录

| 迭代 | 状态 | commit | tag | 备注 |
|---|---|---|---|---|
| 迭代一 · 记忆数据层 | 完成 | `c9c7ef9` | `iter1-memory-20261214` | 单测 16/16 + 重启冒烟通过；见下方“迭代一” |
| 迭代二 · 接口骨架 | 完成 | `e9f23c4` | `iter2-providers-20261214` | 单测 20/20 + 重启冒烟通过；见下方“迭代二” |
| 迭代三 · 语音增强 + 侧栏面板 + 动作/图片 | 进行中 · 3.1–3.3 完成；3.4 决定不验证；3.5 已实现待复验 | `ddd57af` | `iter3c-sidebar-20261215`（3.4 未打；3.5 待补） | 3.5 图片四种传法与历史回看；单测 72/72；待重启做真实 UI 冒烟 |
| 迭代四 · 待办/笔记/睡眠/天气/物理/通知 | 功能项取消（用户 2026-12-15 决定） | — | — | 待办/笔记/睡眠梦话/天气位置/时间上下文、物理增强、通知文案不做 |
| 迭代五 · 文案/必要 bugfix/回归/文档 | 功能项取消（用户 2026-12-15 决定） | — | — | 中英文案扩展、上游 bugfix 筛选、完整 i18n/独立打包不做 |

---

### 2026-12-15 后续范围收缩（用户决定）

- 迭代四/五功能项取消，不做：
  - 待办 / 笔记 / 睡眠梦话 / 天气位置 / 时间上下文；
  - 物理增强（碰撞动画、抛拽倾斜、弹簧跟手、动作频率调节等）；
  - 通知文案；
  - 中英文案扩展、上游 bugfix 筛选、完整 i18n/独立打包。
- 3.4 动作联动已实现并提交；用户表示暂不验证，未单独打 tag，不作为后续门禁。
- 当前仅继续 3.5 图片项；本轮不再扩展上述功能。

---

## 迭代一 · 记忆数据层（完成）

### 改动文件

- `packages/core/lib/memory-blocks.js`：block 增加 `invalidated` / `invalidatedAt` /
  `invalidatedReason`；新增 `invalidateByTimestamps`、`invalidateScope`、`deleteScope`；
  `list` / `get` / `search` / `decompress` / `indexText` 默认只读取有效 block。
- `packages/core/lib/memory-chat-store.js`（新增）：删除代数、按轮删除、清空、重置、
  orphan 查询/清理；所有方法通过 `withLock` 串行，`commitTurn` 写回前校验删除代数。
- `packages/core/lib/index.js`：
  - 本地对话与 QQ 主人私聊共用 `memoryData`（同一删除代数）；模型生成移到记忆锁外，
    读取快照与写回各占一次短锁。
  - 助手消息写回新增 `meme`（`generated.image`）、`action`（`generated.action`）；
    用户消息继续沿用现有 `images` 引用字段；旧消息缺字段不迁移、不报错。
  - 新增 HTTP 接口（复用现有前缀）：
    - `DELETE /dsh-pet-7340/chat?pet=<id>[&ts=<ms>&ts=...]`：按轮删除；不带 `ts` 为整体清空。
    - `POST /dsh-pet-7340/chat/reset?pet=<id>`：显式重置记忆（清消息 + 删除 owner scope blocks）。
    - `GET /dsh-pet-7340/chat/memory`：列出已删宠物的残留历史（只给条数/最后时间）。
    - `DELETE /dsh-pet-7340/chat/memory`：清理残留历史。
- `tests/memory-chat-store.test.mjs`（新增）：记忆数据层测试。

### 语义

- 删除一轮：只删除 memory.json 中共享同一个 `ts` 的两条消息；blocks 中含该 `ts`
  的块整体标记 `invalidated`，检索/解压立即不可见（即使 memory.json 中原始消息已不存在）。
- 整体清空：删除该宠物的原始消息；owner scope 的 blocks 留在磁盘上但标记来源失效。
- 显式重置：在清空的基础上物理删除 owner scope 的 blocks；其他 scope 不受影响。
- 删除代数：本地对话与 QQ 主人私聊共用同一 owner/pet 键；生成期间删除/清空/重置后，
  生成结果正常返回，但本轮不写入 memory.json。
- 删除不改 token 统计，不删除 `pictures/` 文件；旧图片仍按原引用可读。

### 测试结果

- 新增测试：8 项全部通过（时间戳校验/成对删除、压缩块中轮次删除后检索不到旧原文、
  仅存在于 block 的轮次失效、清空保留失效 blocks 与重置删除 blocks、其他 scope 不动、
  本地与 QQ 生成期间删除不写回、清空/重置取消在途写回、orphan 清理、旧消息兼容与新字段持久化）。
- 既有测试：`memory-blocks.test.mjs` 4 项、`diary-tools.test.mjs` 4 项全部通过（合计 16/16）。
- 命令：`node --test tests/memory-blocks.test.mjs tests/memory-chat-store.test.mjs tests/diary-tools.test.mjs`
- JS 语法检查通过（`node --check`）；仓库 `verify` 仍有历史隐私告警（不在本次范围）。

### 运行验证（2026-12-14 22:44–22:47）

- `~/.dsh/xilian-boot.log` 新进程 `pid 20184`：`apply ok (sync)`，无新增报错。
- 重启后本机探测：`/dsh-pet-7340/config`、`/dsh-pet-7340/state`、
  `/dsh-pet-7340/chat/memory` 均返回 200；非法 `DELETE /chat?pet=main&ts=abc`
  返回 `bad-request` 且未改数据。
- 用户确认：桌宠正常出现、本地对话正常回复、QQ 主人私聊正常回复。
- 回滚点：commit `c9c7ef9`，tag `iter1-memory-20261214`。

---

## 迭代二 · 接口骨架（完成）

### 改动文件

- `packages/core/lib/pet-providers.js`（新增）：记忆 / 语音合成 / 语音识别三个 provider 注册表。
  - 记忆注册表内置 `native`（“内置记忆”），`resolve` 对空 id / 未注册 id 回落 `native`；支持外部
    provider 注册、注销、列出（形状对齐 dsh-pet 0.4.14 的 `memory.register/list/resolve`）。
  - 语音注册表校验 `id/name/voices/synthesize/format/timeoutMs`，目录返回 `providerId/voiceId`
    限定 id；没有内置云 TTS。
  - 识别注册表默认空，只提供注册/列出接口；没有内置云 STT。
- `packages/core/lib/index.js`：
  - host `petApi7340` 服务从 `balance` 扩展为
    `{ balance, voice, speech, memory }`，成员与上游一致：
    `voice.register/list`、`speech.register/list`、`memory.register/list/resolve`。
  - 内置 GPT-SoVITS 注册为语音 provider：id `gptsovits`、音色 `gsv`（名称“絮”，标签“本地自训”），
    `synthesize` 复用现有 GPT-SoVITS 管线（仍保留原 `/dsh-tts-api/speak` 不变）。
  - 新增只读目录接口：`GET /dsh-pet-7340/memory/providers`、
    `GET /dsh-pet-7340/voice/voices`、`GET /dsh-pet-7340/voice/hear-providers`。
  - 现有结构记忆 + 日记仍由原聊天链路执行；PowerContext 不注册、不启用，provider 槽位保留，
    默认始终是 `native`。
- `tests/provider-registry.test.mjs`（新增）：注册表校验、目录形状、注销与回落测试。

### 验证

- `node --test "tests/*.test.mjs"`：20 项全部通过（既有 16 + 新增 4）。
- JS 语法检查通过。
- 重启后 `~/.dsh/xilian-boot.log`（最新 `pid 10268`）：`apply ok (sync)`，无新增报错。
- `GET /dsh-pet-7340/memory/providers` → `{"ok":true,"providers":[{"id":"native","name":"内置记忆"}]}`
- `GET /dsh-pet-7340/voice/voices` → GPT-SoVITS，音色 `gptsovits/gsv`。
- `GET /dsh-pet-7340/voice/hear-providers` → 空列表（无默认云 STT）。
- `POST /dsh-pet-7340/voice/voices` 返回 405。
- 用户确认：桌宠出现、本地对话、QQ 主人私聊均正常。
- 回滚点：commit `e9f23c4`，tag `iter2-providers-20261214`。

---

## 迭代三 · 语音增强 + 侧栏面板（进行中）

### 3.1 语音生命周期与多宠物错峰（完成）

#### 改动文件

- `packages/core/lib/whisper-stagger.js`（新增）：自动碎碎念的 FIFO 错峰调度器；同一时刻只发一只，
  上一只发布完成后再隔 `staggerMs`（默认 10 秒）发下一只；重复 petId 会被忽略，失败不会堵住后续。
- `packages/core/lib/index.js`：whisper poll 改用上述错峰调度器；卸载时清理排队与计时器。
- `packages/core/lib/client.js`：
  - 新增页内语音队列：回复语音与通知播报串行播放，音频需等到 `ended` / `error` / `pause` 才释放下一句；
    保留 GPT-SoVITS 合成和自动播报被浏览器拦截时的点击兜底。
  - 新增「通知播报」设置项（默认关闭，localStorage），只在系统通知真正弹出时朗读标题与正文；
    仍受总开关「语音朗读」控制。
  - `say` 状态新增读取 `voice`；说话气泡的基础计时结束后，若同文本的回复语音仍在排队/播放，
    则等语音结束再收气泡（`whenIdle`），新气泡/清空/卸载会让旧等待作废。
  - 中英文设置文案同步增加。
- `tests/voice-queue.test.mjs`（新增）：直接读取 `client.js` 的 voice-queue 代码区，测试回复→通知串行、
  排队语音期间气泡保持、按 kind 过滤与失败后继续。
- `tests/whisper-stagger.test.mjs`（新增）：多宠物单发、10 秒间隔、失败继续与 dispose。

#### 验证

- `node --test "tests/*.test.mjs"`：25 项全部通过（既有 20 + 新增 5）。
- JS 语法检查通过。
- 2026-12-14 23:14 重启后 `~/.dsh/xilian-boot.log` 新进程 `pid 14196`：`apply ok (sync)`，
  无新增报错；`/dsh-pet-7340/config`、`/dsh-pet-7340/state` 均 200。
- 用户确认：桌宠正常出现、本地对话与 QQ 主人私聊正常、设置页可见「通知播报」。
- 本地语音调用链确认存在：host `/chat` 返回 `voice`，`client.js` 在 `state.voice === true` 时调用
  `playReplyVoice`；本机 UTF-8 实际请求 `/dsh-tts-api/speak` 返回 200 与 WAV URL，音频 GET 200，
  GPT-SoVITS 9880 正常。首次测试的 502 是测试脚本把中文以非 UTF-8 编码发送所致，不是插件错误。
- 气泡等待音频结束、通知播报串行由 5 项新增单测覆盖；用户尚未逐项做交互式验证。
- 回滚点：commit `0e7b853`，tag `iter3a-voice-20261214`。

#### 备注 / 下一步

- ASR/按住说话：用户已选择 **本地 SenseVoice 默认，云识别仅可选且默认关闭**；下一子模块接入
  DSH 语音输入/`speechToText` 适配与按住说话 UI，并避免默认启用云识别。
- 侧栏对话面板、回复动作联动尚未开始（后续：3.3 面板与 3.4 动作联动已实现，见下）。

---

## 迭代三 · 3.2 ASR：本地 SenseVoice + 按住说话（实现、接口/按钮与本地识别验证通过）

### 依赖与配置

- 用户选择：本地 **SenseVoice 默认**；DeepSeek 云识别只作为可选 provider，默认关闭。
- 已通过 `plugin_manager` 启用 DSH 官方 `@deepseek-ai/dsh-experimental-voice-input-bundle`
  （profile `bundles` 列表末位）；它提供 `speechToText` 服务、本地 SenseVoice、DeepSeek 云识别、
  语音 Remote 与官方语音输入 UI。该变更在 profile，不在本仓库提交。
- 本插件用可选 `ctx.get("speechToText")` / `ctx.inject(["speechToText"])` 接入，不把语音服务写成
  硬依赖；关闭语音 Bundle 时本插件仍能启动，按住说话会返回不可用原因。

### 改动文件

- `packages/core/lib/pet-providers.js`：新增 `SpeechUnavailableError`。
- `packages/core/lib/dsh-speech-provider.js`（新增）：把 DSH `speechToText` 适配成内置 `dsh` 语音
  识别 provider。自动选择时优先本地 SenseVoice；用户显式选择云端时尊重云端。模型未准备时触发
  `prepare` 并返回准备中说明；provider 缺失/未就绪/识别失败映射为可读错误。
- `packages/core/lib/speech-hear.js`（新增）：`/voice/hear` 的输入校验（base64、大小、provider）、
  默认 provider、超时/中止和错误分类。
- `packages/core/lib/index.js`：
  - 注册内置 `dsh` 语音识别 provider；`petApi7340.speech.list()` 不再为空。
  - `ctx.inject(["speechToText"])`：在语音输入服务出现且本地 provider 注册后，如果 DSH 选择仍是
    `auto`，调用 `configure({ providerId: "sensevoice-local" })` 把默认设为本地；显式选择不改。
  - 新增 `POST /dsh-pet-7340/voice/hear` 与 `GET /dsh-pet-7340/voice/asr-status`。
  - `/voice/hear` 默认使用 `dsh`；`/voice/hear` 请求可显式指定其它已注册 provider。
- `packages/core/lib/client.js`：
  - 本地对话窗口新增「按住说话」按钮：按住录音（上限 120 秒），松开后用 MediaRecorder 采集、
    Web Audio 解码并重采样到 16 kHz 单声道 PCM16 WAV，base64 POST 到 `/voice/hear`，识别文本追加
    到输入框。
  - 处理麦克风权限/设备错误、录音为空、HTTP/业务失败与取消；识别进行中不允许发送消息。
- `packages/core/lib/index.js`（补 desktop Helper 支持）：新增 `POST /dsh-pet-7340/voice/speak`
  返回 WAV 文件（helper 通过 bridge 取音频）；`synthesizeGsv` 结果带回文件路径。
- `packages/core/runtime/electron-helper/shared-core.js`（补 desktop Helper）：
  - `sendChat` 返回 `text` / `voice`；本地对话响应带语音时通过 helper 的语音队列播放。
  - 新增 `/voice/speak` 字节播放队列和语音忙碌/idle 查询；`readSay` 读取 `voice`。
  - 本地对话窗口增加「按住说话」及录音/重采样/WAV 编码；识别文字填回输入框。
- `packages/core/runtime/electron-helper/events.js`、`sprite.js`（补 desktop Helper）：
  - 气泡在基础计时结束后，如果同文本回复语音仍在排队/播放，则等语音结束再收；新气泡/刷新/卸载作废旧等待。
- `packages/core/runtime/electron-helper/main.js`（补 desktop Helper）：
  - 只对 helper 自己的 file 页面放行麦克风采集；voice 路由的 bridge 超时提高到 300s。
- `tests/dsh-speech-provider.test.mjs`、`tests/speech-hear.test.mjs`、
  `tests/speech-audio.test.mjs`、`tests/helper-runtime.test.mjs`（新增）：provider 默认/云端、
  准备状态、错误分类、超时、WAV 编码、helper 语音标记与聊天返回。

### 验证

- `node --test "tests/*.test.mjs"`：**37 项全部通过**（既有 25 + 新增 12）。
- JS 语法检查通过。
- 2026-12-14 23:45 重启后 host（`pid 4720`）已确认：`/voice/hear-providers` 返回内置 `dsh`；
  `/voice/asr-status` 显示 `selection` 为 explicit + `sensevoice-local`，本地 SenseVoice 为
  unprepared，DeepSeek 为 ready。host 侧默认本地、云可选的逻辑生效。
- 用户截图发现：desktop helper 的本地对话没有「按住说话」——原因是桌面宠物窗口使用独立的
  `runtime/electron-helper/shared-core.js`，不是 Web bundle。已补上 helper 的按住说话、语音播放、
  气泡等待和麦克风权限。
- 2026-12-14 23:59 重启后 `~/.dsh/xilian-boot.log` 新进程 `pid 15408`：`apply ok (sync)`，无新增报错；
  helper `startup.log` 出现 `renderer loaded` / `first-frame +43ms`。用户确认本地对话中已出现
  「按住说话」。
- 2026-12-15 00:03 查询：`/voice/hear-providers` → `dsh`；`/voice/asr-status` 仍为
  explicit + `sensevoice-local`，本地模型 `unprepared`（还没有触发下载），DeepSeek 为 ready。
- 2026-12-15 00:35 左右本地 SenseVoice 模型已准备完成：`/voice/asr-status` 显示本地
  `sensevoice-local` phase=`ready`。用 GPT-SoVITS 合成「你好，这是一次语音识别测试。」，
  经 ffmpeg 转 16 kHz 单声道 PCM16、规范为 44 字节头 WAV 后 POST `/dsh-pet-7340/voice/hear`，
  返回 `{"ok":true,"text":"你好，这是一次语音识别测试。"}`。
- helper 本地对话「按住说话」的实际转写，以及 helper 的本地回复语音播放，仍待交互验证。
- 回滚点：commit `8bce2da`（含 `106065f` 的 ASR 实现与 helper 补正），tag `iter3b-asr-20261215`。

### 备注

- 本地 SenseVoice 模型下载是运行期资源准备，不在仓库中；首次使用时由 DSH provider 的 `prepare`
  或 DSH 语音输入详情页完成。
- 云识别不默认启用；用户显式在 DSH 语音输入设置里选择 DeepSeek 后，本插件才使用云端。
- 侧栏对话面板已进入 3.3（见下）；回复动作联动尚未开始（后续：3.4 已实现，见下）。
- 2026-12-15 用户决定：不改模型上下文逻辑，只把设置页文案与配置说明改成「历史查看条数」，
  明确只影响历史查看/侧栏显示（见下方小改动记录）。

---

## 2026-12-15 小改动 · 历史查看文案

- 改动：
  - `packages/core/lib/client.js`：中英文 `chatMemory` 文案改为「历史查看条数 / History view rounds」，
    hint 说明只影响历史查看/侧栏显示（GET /chat），不影响模型上下文、压缩或结构化记忆；
    `invalidChatMemory` 同步改词。
  - `packages/core/src/client/settings.ts`：同步设置页源码文案与注释。
  - `packages/core/README.md`、`packages/core/assets/config.jsonc`：同步配置说明，纠正原来说
    `chatMemoryRounds` 会截取模型上下文的描述。
  - `tests/history-view-copy.test.mjs`：文案回归、配置键与模型/历史路径守卫（共 3 项）。
- 未改：`packages/core/lib/index.js`（模型上下文、memory.json 读写、压缩/block 逻辑）、
  配置键 `chatMemoryRounds` 及其值、GET /chat 的 rounds 行为。
- 验证：`node --test "tests/*.test.mjs"` 共 40 项通过；live GET `/config` 仍为
  `chatMemoryRounds=5`；live GET `/chat` 在 `rounds=0/1/默认` 下返回 0/2 条、rounds 0/1/5。
  设置页新文案需刷新/重开 DSH 页面后确认。
- 配图统一到 emoji 库：核对两套逻辑后发现注入/渲染/开关语义冲突，按用户要求暂停；后续用户
  明确取消该项，未实施，相关 emoji/memes 逻辑均保持原样。

---

## 迭代三 · 3.3 右侧栏对话面板（完成 · UI 已截图确认）

### 改动文件

- `packages/core/lib/client.js`：
  - 通过可选 `sidebarRightTabs` 注册「桌宠对话」右侧栏标签，并向 `sidebar.right.pane.tab`
    注册正文插槽；服务缺失时只告警，不影响桌宠 overlay、设置页与旧对话弹窗。
  - 面板支持切换宠物、展示历史、按轮勾选删除、清空本地历史、发送文本，以及加载/错误/二次确认状态。
    历史读取使用 `GET /chat` 默认窗口（不传 `rounds` 覆盖），因此显示轮数仍由设置页
    「历史查看条数」控制；发送走现有 `chatWithPet`（`POST /chat?surface=any`）；
    删除/清空走现有 owner-local `DELETE /chat`（带 `ts` 删轮，不带 `ts` 清空）。
  - 面板在 Web `/state` 观察到当前宠物 `say` 更新时静默刷新历史；旧弹窗与桌面 helper 对话保持不变。
  - 新增中英文 `sidebarChat*` 文案与面板专用样式。
- `tests/sidebar-chat.test.mjs`（新增，7 项）：可选标签注册/注销、无服务降级、路由编码、
  `say` 刷新事件、按轮分组、文案双语定义与关键语义，以及用假 `jsx(type, props, maybeKey)`
  验证 children 传递、并只通过运行时提供 `t` 的渲染回归。

### 范围/语义

- 本轮只做文本历史管理 + 文本对话；不接入图片/视频、按住说话、动作重播、孤儿清理 UI。
- 不改 `index.js` 的宿主路由、记忆上下文/压缩/block、QQ scope、旧弹窗、图片与表情库；
  删除与清空只调用现有 owner-local 路由，QQ 记忆不受影响。
- 历史展示窗口跟随设置页「历史查看条数」，与 d47fced 的文案一致，不改变模型上下文逻辑。

### 验证

- `node --test "tests/*.test.mjs"`：**47 项全部通过**（既有 40 + 新增 7）。
- JS 语法检查通过。
- 2026-12-15 00:53（`~/.dsh/xilian-boot.log` pid 7952）重启后 `apply ok (sync)`、无报错；
  live `sidebar.right.pane.tab` 中出现 `pet → dsh-xilian-core/pet-chat`（active）。用户确认右侧栏
  guide 出现「桌宠对话」，点击后标签栏出现，但正文空白。
- 根因：本机 `h` 取自 `react/jsx-runtime` 的 `jsx(type, props, maybeKey)`，第三参数是 key
  而不是 children；面板里按 `createElement(type, props, children)` 的方式传 children，导致整棵
  渲染树没有子节点（guide 图标同理为空）。已用本地包装把 children 合并进 props，并补渲染回归测试
  （commit `bcb4926`）。
- 2026-12-15 01:05 重启（pid 404）后用户反馈仍空白。第二个根因：`makeSidebarChatPanel`
  没有从 `rt` 解构 `t`，组件内引用的是自由变量 `t`（只有 `apply` 里有），首屏渲染抛
  `ReferenceError`。已在 commit `109f3b1` 从 `rt` 解构 `t`；回归测试改为只通过 `rt` 提供翻译函数
  （不再从外部注入 `t`），并确认仓库内 ReactDOMServer 能渲染出非空树。
- 2026-12-15 06:44:56Z 重启（`~/.dsh/xilian-boot.log` pid 18460）后 `apply ok (sync)`、
  helper `first-frame +2340ms`；用户截图确认右侧栏「桌宠对话」正常显示宠物「絮」、
  「显示最近 5 轮」、完整历史、删除所选/清空历史按钮、输入框与发送按钮。
- 发送/删除/清空按钮未逐项点击复验；它们调用的是迭代一已实现的既有 owner-local 路由，
  面板单测覆盖 URL、按轮分组与开关逻辑。 
- 回滚点：commit `5754ccc`（面板）+ `bcb4926`（JSX children 修复）+ `109f3b1`（t 作用域修复）；
  tag `iter3c-sidebar-20261215`。

---

## 2026-12-15 小改动 · 插件详情页描述与 README 修正

- 插件管理器 p2 截图中的页面确实沿用了上游 `dsh-pet` 的 README：标题/徽章、npm 包名、
  `dsh plugin ... add dsh-pet` 安装命令、97 个动画与素材数量都不属于本 fork。
- `packages/core/package.json`：描述改为「基于 dsh-pet 0.3.8 定制、按 0.4.14 特性增量升级…」；
  homepage / repository / bugs 从上游 `PC2005-cloud/dsh-pet` 指向本 fork
  `libingyou527-sketch/pink-diary-pet`（repository.directory = `packages/core`）。基线仍按事实
  保留 0.3.8，没有把尚未完成的 0.4.14 写成已完成。
- `packages/core/README.md`：替换为 dsh-xilian-core 自己的 README（功能、入口、部署、数据位置、
  未完成项、上游归属与许可），保留上游基线链接并说明上游命令不适用于本 fork。
- `tests/history-view-copy.test.mjs`：改为校验新 README 中「历史查看条数只影响历史查看/侧栏显示、
  不影响模型上下文」的表述。
- 验证：`node --test "tests/*.test.mjs"` 47/47 通过；`packages/core/package.json` JSON 解析通过。
  插件详情页的实际刷新显示待用户重新打开页面/重启 DSH 后确认。
- 回滚点：commit `a7629da`。

---

## 迭代三 · 3.4 本地对话回复动作联动（实现与单测完成；用户决定暂不验证）

### 改动文件

- `packages/core/lib/chat-action.js`（新增，纯逻辑）：
  - `chatActionNames(animations)`：只取 `animations.categories` 下全部动作（去重、保持配置顺序）；
    待机 / 转向 / 拖拽 / 点击 / 移动 / 事件动画不进入对话动作池。
  - `actionInstruction(names)`：与配图同句式的可选动作指令，要求模型在末尾另起一行写
    `[动作:名称]`，没有合适的就不写。
  - `extractChatAction(text, names)`：剥掉所有动作标记（含无效名称），只在命中白名单时采纳第一个；
    兼容全角冒号与名称前后空白。
- `packages/core/lib/index.js`：
  - 配置：`chatAnimationEnabled` 默认 `false`，加入 `GLOBAL_DEFAULT_KEYS`（pet pack 可覆盖）、
    `topFieldValid`、`saveUserConfig` 白名单与保存/校验错误提示。
  - 生成：`generateChat` / `generateWith` 新增可选 `actions`；动作指令接在配图指令之后，
    回复先剥动作再剥配图；`generateChatWithMemory` 把 `actions` 传入每一轮生成。
  - 本地 `chatWithPet` 按 `chatAnimationEnabled === true ? chatActionNames(animations) : []` 求动作池，
    传给三个生成分支；回复的 `action` 继续写入该轮 assistant 记忆。
  - 播放：有动作时先 `playback.create` 并写 `anim` 叶子（含 `playbackId`），再写 `say` 气泡并带
    `anim: false`，避免气泡触发的碎碎念动画顶掉动作；QQ 主人私聊与群聊/他人私聊路径没有传
    `actions`，行为不变。
- `packages/core/assets/config.jsonc`：新增全局默认 `"chatAnimationEnabled": false` 与作用域注释；
  顶部全局默认字段清单同步更新。
- `packages/core/lib/client.js`：设置页状态、加载、保存字段与「对话动作联动」开关；中英文文案与提示。
- `packages/core/README.md`：功能列表、配置要点与未覆盖项同步。
- 测试（新增 17 项，总计 64 项）：
  - `tests/chat-action.test.mjs`（11 项）：动作范围、指令格式、标记剥离/白名单采纳/空名单。
  - `tests/chat-action-wiring.test.mjs`（4 项）：默认配置关闭、宿主配置白名单、本地动作传递与
    播放写回、设置页切换/保存/双语文案。
  - `tests/chat-generate-actions.test.mjs`（2 项）：从真实 `generateWith` 源码抽出的动态测试，
    用假 LLM 验证动作指令注入、标记解析；关闭时不注入也不解析。

### 语义 / 范围

- **默认关闭**；开启与关闭均在每次本地对话时按配置读取。
- 仅覆盖本地桌宠对话（旧弹窗、右侧栏「桌宠对话」、`/chat` 命令共用 `chatWithPet`）；QQ 通道不变。
- 只注入 `animations.categories`；没有分类动作时不注入也不解析。
- 本轮不做：动作标记的历史上下文回填、右侧栏动作重播按钮、右键表情包发起带图碎碎念。
  可见正文中的标记一定剥离；`memory.json` 的 assistant 轮保留 `action` 字段。
- `chatAnimationEnabled` 是全局默认、pet pack 可在自己顶层覆盖，与 `chatImageEnabled` 同一口径。

### 验证

- `node --test "tests/*.test.mjs"`：**64/64 通过**（既有 47 + 新增 17）。
- `index.js` / `client.js` / `chat-action.js` 均通过 `node --check`。
- 动态测试未调用真实模型、未写用户记忆；真实重启与交互冒烟待做。
- 2026-12-15 用户明确表示该功能不重要、暂不验证；本条不再作为门禁，未单独打 tag。
- 原拟冒烟步骤（未执行）：
  1. `/config` 出现 `chatAnimationEnabled: false`，设置页出现「对话动作联动」开关；
  2. 开启开关并保存后，发送一条容易触发动作的本地消息（例如让它戴墨镜 / 表演一个动作）；
  3. 观察宠物是否当场表演；回复正文不应出现 `[动作:...]`；该轮 assistant 记忆应带 `action`；
  4. 再关闭开关保存，确认动作池不再注入且正文行为恢复。
- 回滚点：commit `c730c8f`；未单独打 tag（拟用名 `iter3d-actions-20261215` 保留）。

---

## 迭代三 · 3.5 图片四种传法与历史回看（实现与单测完成；待重启复验）

### 改动文件

- `packages/core/lib/client.js`：
  - 在旧本地对话弹窗和右侧栏「桌宠对话」中都补齐四路图片输入：
    文件选择、拖拽、粘贴（先 files 后 items 兜底）、截屏按钮。
  - 图片统一支持 PNG / JPEG / WebP / GIF，单张 ≤ 12MB，单条消息最多 4 张；
    选择与粘贴时显示待发送缩略图，可逐张移除；只发图片不写字也可发送。
  - 右侧栏历史渲染用户消息的 `images[]` 文件名引用（经 `/chat-image` 取回），
    同时渲染 assistant 的 `meme` 配图（经 `/pic/memes` 取回）；旧消息不迁移。
  - 截屏按钮请求宿主 `POST /screen-shot`，响应 base64 只作为待发送图片，不写入记忆。
  - 截屏接口失败、图片读取失败、格式不支持、过大、超过 4 张都有明确状态/错误文案。
- `packages/core/lib/index.js`：
  - 新增 `GET /dsh-pet-7340/chat-image?file=<file>`：按 `PICTURE_DIR` 提供聊天图片文件；
    用现有 `MEDIA_ID_RE` 与路径分隔符检查防穿越；只服务已有图片。
  - 新增 `POST /dsh-pet-7340/screen-shot`：截取宿主主屏（复用原有 PowerShell 截图）；
    拆出 `captureScreenBytes()`，自动识屏仍走 `captureScreenImage()` 保存为 DSH 附件。
  - 图片存储继续使用既有 `pictures/` 管线：用户消息只写文件名/描述等元数据，
    不存 base64；assistant 仍存 `meme` 名称。QQ 的图片/语音路径未改。
- `packages/core/README.md`：补充图片输入与历史回看；更新未覆盖/已取消项。
- 测试（新增 8 项，总计 72 项）：
  - `tests/sidebar-chat.test.mjs`（11 项）：新增旧图片/meme 分组、图片类型/剪贴板/大小校验、
    右侧栏历史图片渲染与四路输入控件测试。
  - `tests/chat-images-wiring.test.mjs`（新增 4 项）：宿主两个新路由、图片引用不进 base64、
    旧弹窗四路接线、截屏 helper 的请求/响应。

### 语义 / 范围

- 图片存储仍为本地 `pictures/` 引用；不把 base64 写进 `memory.json`，未迁移到 DSH 附件统一存储。
- 截屏为**宿主主屏**截取（Windows PowerShell），不是浏览器 getDisplayMedia 屏幕选择器；
  不新增全局快捷键或悬停宠物截图。
- 右侧栏历史仍由「历史查看条数」控制；要看更早的旧图片需调大该值。
- 旧弹窗/右侧栏共用新图片 helper；QQ 图片、已有 `/media` 与自动识屏路径不受影响。
- 本轮未接入：按住说话（右侧栏）、动作标记历史回填、右侧栏动作重播、右键表情包带图碎碎念。

### 验证

- `node --test "tests/*.test.mjs"`：**72/72 通过**（3.4 后 64 项 + 图片新增 8 项）。
- `index.js` / `client.js` 均通过 `node --check`。
- 只读核对用户数据（不输出聊天内容）：`memory.json` 中有 10 条带 `images` 的用户消息，
  `pictureDir` 中 10 个被引用文件全部存在，旧图引用形状为 `{file, description, width, height, mime, source, ts}`。
- 尚未重启宿主/刷新 UI 做真实交互冒烟；新的 `/chat-image` 与 `/screen-shot` 路由、弹窗/侧栏图片发送
  仍需重启后验证。
- 回滚点：commit `ddd57af`；tag 待真实 UI 冒烟后补（拟 `iter3e-images-20261215`）。
