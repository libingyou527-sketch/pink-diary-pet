# shared

预留的共享配置/路径工具目录。

当前实际的路径读取在：

- `packages/core/lib/config.js`（host 运行时配置）
- `packages/core/lib/index.js`（host 数据目录与路由）

两者都遵循：

1. 环境变量；
2. `~/.dsh/dsh-pet/pink-diary-pet.json`；
3. 默认 `~/.dsh/pink-diary` / `~/.dsh/dsh-pet/pictures`。
