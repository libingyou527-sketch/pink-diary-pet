# dsh-pet 0.4.14 增量功能升级执行记录

> 分支：`feat/0414-upgrade`
> 基线提交：`867d0c8`（保留）
> 基线 tag：`upgrade-baseline-0414-20261214` → `867d0c8`
> 方案：[FEATURE-UPGRADE-PLAN.md](FEATURE-UPGRADE-PLAN.md)

---

## 前置门禁

### 门禁 1 · 备份与 git 基线（已完成 2026-12-14 22:17）

备份根目录：

```text
C:\Users\lby16\.dsh\xilian\backups\upgrade-0414-20261214-221752
```

已备份：

- `xilian-pet/` ← `~/.dsh/xilian/pet`
- `xilian-tts/` ← `~/.dsh/xilian/tts`
- `diary/` ← `E:\xu‘s  pink diary`
- `pictures/` ← `E:\xu‘s picture`（图片被记忆引用，额外备份）
- `qqbot/pet-qq-memory.json`、其历史备份文件

关键文件哈希校验（`memory.json`、`context-blocks.json`、`main-config.jsonc`、
`pink-diary-pet.json`、`daily-diary.json`、QQ 记忆文件）7 项全部一致。
备份清单见 `manifest.json`、校验结果见 `backup-checks.json`。

git：

- 分支 `feat/0414-upgrade` 已创建，基于 `867d0c8`。
- tag `upgrade-baseline-0414-20261214` 已打在 `867d0c8`。
- 工作区干净。

推送：暂未完成（GitHub 连接被重置）；网络恢复后补推分支与 tag。

### 门禁 2–4 · 运行验证（进行中）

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
- [ ] 重启加载路由 auth 兼容修复后，`/dsh-pet-7340/config` 返回 200
- [ ] 冒烟：桌宠出现、右键菜单、本地对话、QQ 主人私聊、语音/表情
- [ ] 门禁通过后开始迭代一

---

## 迭代记录

| 迭代 | 状态 | commit | tag | 备注 |
|---|---|---|---|---|
| 迭代一 · 记忆数据层 | 未开始（门禁中） | — | — | |
| 迭代二 · 接口骨架 | 未开始 | — | — | |
| 迭代三 · 语音增强 + 侧栏面板 | 未开始 | — | — | |
| 迭代四 · 待办/笔记/睡眠/天气/物理/通知 | 未开始 | — | — | |
| 迭代五 · 文案/必要 bugfix/回归/文档 | 未开始 | — | — | |
