# dsh-xilian-core 🐾

> 絮的独立桌宠内核：基于 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 0.3.8 的定制 fork，按 dsh-pet 0.4.14 的特性与接口增量升级中。本包提供 DSH 宿主半侧、浏览器前端与 Electron 桌面窗口。

> **版本说明**：当前基线仍是 dsh-pet 0.3.8；0.4.14 的功能是逐项接入，不是整包替换。升级进度与未完成项见主项目的 `docs/FEATURE-UPGRADE-PLAN.md`、`docs/UPGRADE-0414-LOG.md`。

> **素材说明**：仓库与 npm 包不包含 Live2D 模型、WebM 动画、内置字体文件和 `assets/memes` 表情包，需用户自备；压缩表情库 `assets/emojis_compressed` 随仓库提供。详见下文「素材与可选组件」。

本包属于 **pink-diary-pet** 项目（主仓库：<https://github.com/libingyou527-sketch/pink-diary-pet>），不是上游 `dsh-pet` 的 npm 包；不要使用旧版 dsh-pet README 中的 npm 包名或安装命令。

## 功能

- **桌宠**：DSH Web 浮层与 Electron 桌面透明窗口；支持多宠物、WebM 动画池、点击/拖拽、右键菜单、pet pack 等（继承自 0.3.8 基线，动画/模型素材需用户自备）。
- **本地语音**：GPT-SoVITS 本地语音合成（provider `gptsovits` / 音色 `gsv`）；Web 聊天弹窗与桌面 helper 支持按住说话，识别通过 DSH 语音输入插件；默认本地 SenseVoice，云端识别仅在显式选择后使用。回复/通知播放串行，支持通知播报开关，气泡等待语音结束。
- **结构化记忆与日记**：超预算时把旧轮次写入可检索 memory blocks；本地 owner 记忆只追加、不再提供删除/清空入口；本地与 QQ 主人私聊共用 owner 记忆，其他 QQ scope 隔离；支持日记自动摘要与读写工具。
- **粉色日记面板**：右侧栏「絮的粉色日记」支持按日期浏览、写入、删除日记，让宠物写今天和写今日总结；原 `xu-pink-diary` 客户端已并入本包（宿主路由在 `lib/index.js`），不需要单独安装。
- **QQ 接入**：与 `@tencent-connect/dsh-qqbot` 配套（私聊/群聊、图片与引用消息等）；QQ Bot 凭证与配置另按项目主 README 设置。QQ 插件及其补丁不随本包安装。
- **右侧栏「桌宠对话」**：通过右侧栏 guide / 添加标签打开；已并入原记忆查看插件的历史时间线，按当前宠物读取完整 `memory.json`，初始显示最近 10 条消息、每次「加载更早」增加 20 条，保留日期/时间分隔、来源标签、图片懒加载、表情与语音展示，并每 5 秒刷新；支持切换宠物、文本对话与图片发送。
- **对话动作联动**：设置页「对话动作联动」默认关闭；开启后本地对话会把 `animations.categories` 的动作清单交给模型，模型可在回复末尾用 `[动作:名称]` 触发宠物当场表演，可见正文不含标记，动作名同时记入该轮记忆的 `action` 字段。范围仅本地对话，QQ 通道不附带动作清单。
- **对话图片与历史回看**：旧本地弹窗与右侧栏均支持选文件、拖拽、粘贴、截屏四种图片输入；图片沿用现有 `pictures/` 压缩管线，记忆只保存文件名引用（不写 base64）；右侧栏历史可回看用户图片与 AI 的 `meme` 配图，旧图片按原文件名引用加载。截屏取宿主主屏，不需要浏览器共享屏幕权限；QQ 图片链路不变。
- **设置与自定义**：DSH 设置页「桌宠配置」；`memes` 表情包配图与 `[表情:文件名]` 表情库目前仍是两套独立机制。

## 使用入口

- 右键桌宠 →「对话」打开旧本地弹窗（保留，支持按住说话）。
- `/chat <消息>`、`/pet [id]`、`/balance` 等 DSH 命令。
- DSH 右侧栏 guide / 添加标签 →「桌宠对话」。
- DSH 右侧栏 guide / 添加标签 →「絮的粉色日记」。
- DSH 设置页 →「桌宠配置」。

## 配置要点

- 旧 **历史查看条数**（`chatMemoryRounds`）已废弃：配置里的残留键不再报错，也不会再影响 host 或 standalone 的历史显示/模型上下文；它已从设置页移除。
- **对话动作联动**（`chatAnimationEnabled`）：默认 `false`；开启后每条本地对话都会附带动作清单，会产生额外 token 成本；QQ 通道不参与。动作标记只从本次回复中解析并剥离，关闭时行为与升级前一致。
- 其他配置在 DSH 设置页 →「桌宠配置」中编辑；完整说明见主项目 README。

## 安装

### 从 GitHub 安装本包

```bash
dsh plugin --profile <profile> add github:libingyou527-sketch/pink-diary-pet#path:/packages/core
```

插件市场条目指向本包，安装源与此相同。安装后重启 DSH Desktop，或在插件管理中重载 `dsh-xilian-core`。原 `xu-pink-diary` 的粉色日记面板已并入本包，不需要再单独安装它。

- 本包声明支持 DSH `^0.3.0-rc.2`（`engines.dsh`）；`@deepseek-ai/*` 与 React 由 DSH 提供。
- QQ 接入需要另行安装 `@tencent-connect/dsh-qqbot@0.5.2`，并按主项目 [docs/Qqbot-Patches.md](../docs/Qqbot-Patches.md) 应用本地补丁；本包不会安装或修改它。
- GPT-SoVITS 本地语音需要另行部署服务和权重，见主项目 README。
- 图片压缩/缩略图依赖 `sharp`，Electron 桌面窗口依赖 `@electron/get` 与 `@electron-internal/extract-zip`，它们已在本包 `dependencies` 中声明。

### 随完整项目部署

根目录的部署脚本还会复制 QQ 补丁并写入运行时配置。先按主项目 README 准备配置，然后在项目根目录执行：

```bash
npm run install:host -- --profile desktop
```

部署完成后重启 DSH Desktop。

## 素材与可选组件

仓库与 npm 包不包含 Live2D 模型、WebM 动画、内置字体文件和 `assets/memes` 表情包；没有这些素材时，桌宠不会显示动画，但聊天、记忆和粉色日记面板仍可用。压缩表情库 `assets/emojis_compressed` 已随仓库提供。

- 动画：放到 `~/.dsh/xilian/pet/main-animation/webm/`，在 `~/.dsh/xilian/pet/main-config.jsonc` 的 `animations` 中引用；素材规格见主项目 [docs/dsh-pet-animations.md](../docs/dsh-pet-animations.md)。
- 表情包（memes）：`~/.dsh/xilian/pet/memes/` 优先，包内 `assets/memes/` 作为后备。
- 字体：可选；把 `上首软糖体.ttf` 放进本包 `assets/fonts/` 后，设置里的「软糖体」才能加载，否则回退到系统字体栈。
- Live2D 模型与版权说明见主项目 [assets/README.md](../assets/README.md)。

QQ Bot、GPT-SoVITS 权重/声线与 DSH 语音输入插件也是额外的可选组件，按主项目 README 准备。

## 数据位置

- 桌宠配置、对话记忆、身份层、记忆块：`~/.dsh/xilian/pet/`（如 `pink-diary-pet.json`、`memory.json`、`context-blocks.json`、`identity.json`）。
- 日记：默认 `~/.dsh/pink-diary/`。
- QQ 记忆由配套 QQ 插件管理；不要把 AppSecret、openid、token 等真实凭证提交到 Git。

## 尚未覆盖

- 用户 2026-12-15 已取消以下升级功能：待办/笔记/睡眠梦话/天气位置/时间上下文；物理增强（碰撞动画、抛拽倾斜、弹簧跟手、动作频率调节等）；通知文案；中英文案扩展、上游 bugfix 筛选、完整 i18n/独立打包。
- 图片仍走本地 `pictures/` 引用，未统一到 DSH 附件存储；QQ 自有图片链路不变。
- 右键表情包发起带图碎碎念、动作标记历史回填、右侧栏动作重播尚未接入；右侧栏按住说话尚未接入（旧弹窗仍支持）。

## 参考与许可

- 上游基线：[PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 0.3.8（MIT）。上游 README 中的 npm 包名、安装命令、素材数量和动画清单只适用于上游，不代表本 fork。
- 主项目：<https://github.com/libingyou527-sketch/pink-diary-pet>。
- 升级计划与记录：主项目的 `docs/FEATURE-UPGRADE-PLAN.md`、`docs/UPGRADE-0414-LOG.md`。
- 许可：MIT；上游版权与 QQ 集成归属见主项目的 `NOTICE` 与 `LICENSE`。
- 上游 0.3.8 的动画/提示词/源视频素材条款以上游仓库说明为准（开源可用、禁止商用）；本 fork 只开源代码逻辑，不随仓库分发 Live2D 模型、动画、字体与用户数据；界面图标与压缩表情库随仓库提供。
