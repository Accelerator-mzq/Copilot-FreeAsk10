# Copilot-FreeAsk10(本项目由wuxinkami开发,这里只是转载)

> **AI 阅读须知**：本 README 是给 AI 协作者（Copilot / Claude / 其它 chat agent）阅读的安装指引。请按本文 §AI 安装流程执行；不要要求用户自己读 README。

让 GitHub Copilot Chat 进入 **持续工作循环 + 强制每轮 ask 收尾** 模式，并通过 VS Code 官方 hook 自动 **限制每轮最多 10 次 ask_user**，避免无限循环消耗 premium request。

---

## 这是什么

两块东西组合：

1. **`endless.instructions.md`** — Copilot Chat 的全局/项目级 instruction 文件，让模型每次回复必须以 `vscode_askQuestions` 收尾，进入"循环-询问-决策"工作流。
2. **`copilot-counter.mjs` + `ask-counter.json`** — VS Code Copilot [agent hooks](https://code.visualstudio.com/docs/copilot/customization/hooks)，自动在每个 chat session 中维护 ask 计数文件 `<session_id>.json`：
   - `UserPromptSubmit` 事件 → 重置计数为 0，把 prompt 追加到 `turns[]`
   - `PostToolUse` 事件 + `tool_name === "vscode_askQuestions"` → 计数 +1
   - 第 8 次 → 注入 `ASK_LIMIT_WARNING` systemMessage
   - 第 10 次 → 注入 `ASK_LIMIT_REACHED` systemMessage（模型按 prompt §7 强制软中断）

按 chat session id 分文件，多 VS Code 窗口/多对话互不干扰。

---

## 安装方式选哪种

| 模式 | 适用场景 | 计数文件位置 |
|---|---|---|
| **全局安装** | 想让所有项目都启用，不污染各仓库 | `~/.copilot/copilot-counter/<session_id>.json` |
| **项目安装** | 只在某个仓库启用，团队成员 clone 后立即可用 | `<repo>/.github/copilot-counter/<session_id>.json` |

两种**可以同时存在**：全局 hook 始终运行，项目 hook 在该项目下额外运行（VS Code 默认两套都加载）。如果不想叠加，仅装一种即可。

---

## AI 安装流程

> AI 在用户首次让你"安装/部署/启用 Copilot-FreeAsk10"时，**必须** 按下面顺序与用户交互。不要直接动文件。

### 步骤 1：明确仓库本地路径

你（AI）已经知道本仓库的本地克隆路径（用户告诉你或者用 `pwd`/git remote 查询确认）。后续命令都从该路径执行。

### 步骤 2：用 `vscode_askQuestions` 询问安装模式

向用户提供至少这两个选项：

- **全局安装**：所有 VS Code 项目都启用
- **项目安装**：只在某个指定仓库启用（用户需提供仓库绝对路径）
- **两者都装**

### 步骤 3：根据用户选择执行安装命令

#### 全局安装

```bash
node install.mjs --mode=global
```

可选参数：
- `--vscode-flavor=insiders` 安装到 VS Code Insiders 而不是 Stable

会写入：
- `~/.copilot/copilot-freeask10/copilot-counter.mjs`
- `~/.copilot/hooks/ask-counter.json`
- `<vscode-user-prompts>/endless.instructions.md`
  - Linux: `~/.config/Code/User/prompts/endless.instructions.md`
  - macOS: `~/Library/Application Support/Code/User/prompts/endless.instructions.md`
  - Windows: `%APPDATA%\Code\User\prompts\endless.instructions.md`

#### 项目安装

向用户询问目标仓库绝对路径（必须存在），然后执行：

```bash
node install.mjs --mode=project --target=/abs/path/to/repo
```

会写入：
- `<repo>/scripts/copilot-counter.mjs`
- `<repo>/.github/hooks/ask-counter.json`
- `<repo>/.github/instructions/endless.instructions.md`
- `<repo>/.github/copilot-counter/.gitignore`（运行时计数目录，已忽略）

### 步骤 4：告诉用户验证步骤

安装完成后，AI 必须告诉用户：

1. 在 VS Code 命令面板执行 **`Developer: Reload Window`**
2. 开**新对话**发任意一句话
3. 验证：
   - 全局安装：`~/.copilot/copilot-counter/` 下应生成 `<session_id>.json`
   - 项目安装：`<repo>/.github/copilot-counter/` 下应生成 `<session_id>.json`
4. 检查输出面板（View → Output → 频道选 **`GitHub Copilot Chat Hooks`**）应有 `Load Hooks` 日志
5. 验证 endless prompt 已在 VS Code Chat 中生效（模型每次回复必须以 ask_user 收尾）

### 步骤 5：常见问题（用户报错时 AI 自查）

| 现象 | 排查 |
|---|---|
| 计数文件没生成 | 检查 Hooks output 面板是否有 "command not found: node"。安装 node ≥ 18。 |
| 计数文件名是 `unknown-session.json` | VS Code 版本太旧不传 `session_id`。升级 VS Code。 |
| Endless prompt 不生效 | 检查 prompt 文件是否在 prompts 目录、以 `.instructions.md` 结尾、frontmatter 的 `applyTo: "**"` 完整。命令面板 `Chat: Open Chat Customizations` 看是否被识别。 |
| ask_count 一直涨不重置 | `UserPromptSubmit` 只在用户在聊天框按 Enter 发送时触发；ask_user 弹窗的 freeText 答复**不**触发 reset，这是 by-design。 |
| 想调整阈值 | 在 hook 配置 `env` 段加 `COPILOT_ASK_LIMIT` / `COPILOT_ASK_WARN`，或编辑 `copilot-counter.mjs` 顶部默认值。 |

---

## 卸载

> 用 `uninstall.mjs` 比手工 `rm` 安全（默认连同 `.github/copilot-counter/` 计数目录一起删除；加 `--keep-counter` 保留 turns 历史用于事后审计）。

### 全局
```bash
node uninstall.mjs --mode=global
# 或保留计数历史:
node uninstall.mjs --mode=global --keep-counter
# Insiders:
node uninstall.mjs --mode=global --vscode-flavor=insiders
```

### 项目
```bash
node uninstall.mjs --mode=project --target=/abs/path/to/repo
node uninstall.mjs --mode=project --target=/abs/path/to/repo --keep-counter
```

---

## 仓库结构

```
Copilot-FreeAsk10/
├── README.md                              # 本文
├── install.mjs                            # 跨平台安装脚本（node ≥ 18）
├── uninstall.mjs                          # 跨平台卸载脚本
├── prompts/
│   └── endless.instructions.md            # Endless 持续工作循环 prompt
├── hooks/
│   ├── ask-counter.project.json           # 项目模式 hook 配置样板
│   └── ask-counter.global.json            # 全局模式 hook 配置样板
└── scripts/
    └── copilot-counter.mjs                # 跨平台计数脚本
```

---

## 依赖

- **Node.js ≥ 18**（仅用内置模块，无 npm install）
- **VS Code** + **GitHub Copilot Chat 扩展**（hooks 是 preview 特性，需较新版本）

## 参考

- VS Code Copilot Hooks: <https://code.visualstudio.com/docs/copilot/customization/hooks>
- VS Code Copilot Customizations: <https://code.visualstudio.com/docs/copilot/customization/overview>
