# 上游同步记录（dsh-pet → dsh-xilian-core）

> 目的：fork 之后**仍然能跟官方走**，而不是半年后无法合并。
> 基线：官方 `dsh-pet@0.3.8`（npm tarball）

---

## 1. 基线是怎么建的（已完成，2026-11-18）

```text
vendor 提交   8b3b075  官方 0.3.8 原样代码，放在 packages/core/ 下（只含代码，不含二进制媒体）
tag           upstream-0.3.8  ->  8b3b075
合并记录      568bcb0  git merge -s ours upstream-0.3.8
              （ours 策略：只记录共同祖先，不改动任何工作区文件）
```

效果：`git diff upstream-0.3.8 -- packages/core` 现在精确等于"我们相对官方改了什么"。

---

## 2. 当前差异快照（0.3.8 → 我们的版本）

```text
改过的文件（8）
  lib/index.js                         +2226 / -32    宿主大脑：prompt、表情、记忆、TTS、菜单
  lib/client.js                         +216 /  -8    语音播放改走 core 路由
  runtime/electron-helper/sprite.js     +160 /  -6    朝向持久化、镜像翻转、HUD 位移
  runtime/electron-helper/renderer.js   +101 /   0    壳侧渲染补充
  runtime/electron-helper/shared-core.js +94 /  -7    共享逻辑补充
  runtime/electron-helper/main.js        +25 /  -1    托盘菜单/自检补充
  package.json                           +10 / -47    改名、缩依赖、加 launcher 配置说明
  cordis.patch.yml                        +3 /  -3    插件 id 改名

我们新增的代码文件（10）
  lib/boot.js            启动探针（日志写 ~/.dsh/xilian-boot.log）
  lib/config.js          配置读写
  lib/memory-blocks.js   记忆块
  lib/memory-context.js  结构化上下文
  lib/memory-search.js   记忆检索
  lib/memory-summary.js  摘要 worker
  lib/memory-tools.js    记忆工具调用
  lib/video-storyboard.js 视频分镜
  pnpm-lock.yaml / .npmrc 依赖锁定与 peer 策略
```

媒体（`assets/`）不参与合并：我们有自己的 101 张表情；官方那 106 个 webm 是同一个占位文件复制，已删除。

---

## 3. 官方发新版时的操作流程

### 步骤 1：先看差异（只读，安全）

```bash
node scripts/upstream-diff.mjs <新版本号>
```

输出会列出：我们改过的文件（带 +/- 行数）、我们新增的代码文件、官方有而我们没有的文件。
**先看这个再决定要不要跟进**——有时候新版只是改文档。

### 步骤 2：把新版代码做成 vendor 提交

```bash
# 1) 下载并解包到临时目录（脚本会缓存 tarball 到系统临时目录）
node scripts/upstream-diff.mjs <版本> --keep
#    解包位置会打印出来，形如 %TEMP%\dsh-pet-upstream-<版本>\package

# 2) 用解包结果覆盖"只有代码"的 vendor 树
#    只复制 lib/ runtime/ src/ scripts/ package.json cordis.patch.yml LICENSE README.md
#    不要复制 assets/（二进制，不合并）
```

### 步骤 3：打 tag 并合并

```bash
git tag upstream-<版本> <vendor 提交>          # 建议在临时仓库里提交后 fetch 过来
git merge upstream-<版本>                       # 普通三方合并，此时会出冲突
```

### 步骤 4：解冲突 + 验证

```bash
node scripts/verify.mjs          # 仓库自带校验
# 重启 DSH，确认：插件加载（~/.dsh/xilian-boot.log 里 apply ok）、
# 桌宠出现、聊天正常、语音正常（GET /dsh-tts-api/gsv-status）
```

---

## 4. 冲突热点与处理策略

| 文件 | 冲突可能性 | 处理方式 |
|---|---|---|
| `lib/index.js` | **高**（我们改了 2200 行） | 官方改动通常是新功能或修 bug，按 hunk 逐段接受官方逻辑，再检查我们的改动是否仍成立。**不要整文件覆盖** |
| `lib/client.js` | 中 | 我们主要改了语音播放（走 `/dsh-tts-api/speak`）。通常可直接接受官方版本，再补回我们那几处 |
| `sprite.js` / `renderer.js` / `shared-core.js` / `main.js` | 中低 | 壳的增量很小（合计 +380）。冲突时通常"官方新版 + 重新贴我们的增量" |
| `package.json` | 中 | 官方会加依赖/改脚本。**保留我们的：name、main=lib/boot.js、dependencies 精简版、.npmrc 的 peer 策略** |
| `cordis.patch.yml` | 低 | 保留 `id/name = dsh-xilian-core` |

**红线**：壳的骨架（物理 / DPI / 指针命中 / 置顶看门狗）只增量、不改实现，否则每次同步必撞。

---

## 5. 同步登记表

| 日期 | 官方版本 | 结果 | 备注 |
|---|---|---|---|
| 2026-11-18 | 0.3.8 | 基线建立 | 含我们 +2226/-32（index.js）等 8 个文件改动 |
| — | — | — | 等官方下一次发版 |

---

## 6. 如果决定不跟进某个版本

也记一笔，写清原因（如"新版只改了余额功能的 UI，我们不需要"）。
这样半年后不会重复评估。

---

## 7. 0.4.14 评估（2026-12-14）

DSH 升级到 0.3.0-rc.2 后，用户安装了新插件 `dsh-pet@0.4.14`。
核查结果：**0.4.14 不是 0.3.8 的增量补丁，而是一次架构级重写**。

```text
0.3.8（我们的 fork 基线）  单文件 lib/index.js（约 8k 行）+ lib/client.js
0.4.14（新上游）           470 个 TS 源文件（src/）→ 打包成 lib 大包
                           新增 Cordis API：petApi7340
                             voice.register / speech.register / memory.register / balance.register
```

### 0.4.0 → 0.4.14 新增功能（要点）

```text
语音      可插拔 TTS/ASR 接口；内置 Edge TTS 与 DeepSeek 官方语音；回复语音播报；
          按住说话；音色/音量设置；通知播报；气泡等语音播完再收
对话      右侧栏对话面板；图片四种传法；图片进记忆；回复联动动作；按图说话
设置      设置页重做（桌宠配置 / AI 服务 / 对话）；每只宠物编辑；头像上传；
          模型列表拉取；余额服务商；每卡片恢复默认；右键菜单排序；开机自启
记忆      长期记忆实现可替换：内置 PowerContext，第三方插件可通过 Cordis 注册
交互      多只宠物；物理：碰撞动画 / 抛拽倾斜 / 弹簧跟手；睡眠与梦话；
          天气与位置；通知与工作状态；8 种语言；独立模式（Windows/Linux/macOS）
0.4.14    笔记面板（与待办双向关联）、余额查询列表、独立模式配置存程序目录
```

### 与 dsh-xilian-core 的关系

我们的 fork 中有 2226 行 lib/index.js 定制（提示词、表情、记忆块、TTS、菜单）
+ 10 个新增模块（boot/config/memory-*/video-storyboard/diary-tools）。
上游 0.4.14 的新 API 无法直接替换这些定制；真正的同步需要把定制重新实现到新架构上，
工作量远大于一次合并。当前先做的是**兼容性修复**，让 fork 能在 DSH 0.3.0 上继续运行：

```text
· package.json：加 engines.dsh = "^0.3.0-rc.2"（DSH 0.3.0 不再接受 ^0.2.0-rc.1 的 peer 范围）
· lib/index.js：移除对已删除的 ctx.connection.authenticatedUrl 的硬依赖，
                 改用 webserver/entry-url Token Provider 入口（旧宿主仍回退）
· lib/client.js：ui-primitives 先尝试 `<包>/client`（DSH 0.3.0 动态插件包约定）
· plugin_manager 重新启用 dsh-xilian-core（profile bundles 中已恢复）
```

后续是否要按 0.4.14 架构重写核心（或把定制拆成 companion plugin）尚未决定。
