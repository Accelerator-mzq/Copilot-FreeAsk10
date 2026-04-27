#!/usr/bin/env node
// Copilot-FreeAsk10 — Copilot 会话计数 + prompt 历史 hook
// 跨平台 (Windows / macOS / Linux), 仅依赖 node 内置模块
//
// 用法 (在 hook 配置中):
//   node <path>/copilot-counter.mjs reset       # UserPromptSubmit
//   node <path>/copilot-counter.mjs increment   # PostToolUse
//
// 计数文件位置（按优先级）:
//   1. 环境变量 COPILOT_COUNTER_DIR （绝对路径，全局安装用）
//   2. <cwd>/.github/copilot-counter/             （项目安装默认）
// 单个文件: <counterDir>/<session_id>.json   按 chat session 隔离
//
// 阈值:
//   LIMIT=10  达到后输出 ASK_LIMIT_REACHED systemMessage
//   WARN_AT=8 达到后输出 ASK_LIMIT_WARNING systemMessage
// 可由环境变量 COPILOT_ASK_LIMIT / COPILOT_ASK_WARN 覆盖

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { homedir } from 'node:os';

const LIMIT = Number(process.env.COPILOT_ASK_LIMIT) || 10;
const WARN_AT = Number(process.env.COPILOT_ASK_WARN) || 8;

const mode = process.argv[2];
if (!mode || !['reset', 'increment'].includes(mode)) {
  process.stderr.write(`usage: copilot-counter.mjs reset|increment\n`);
  process.exit(0); // 不阻断 agent
}

// 读 stdin (VS Code hooks 输入)
let raw = '';
try {
  raw = readFileSync(0, 'utf-8');
} catch {
  raw = '';
}
let input = {};
try {
  input = raw ? JSON.parse(raw) : {};
} catch {
  input = {};
}

const cwd = input.cwd || process.cwd();
// VS Code Copilot 传 snake_case: session_id; 兼容 camelCase
const sessionId = input.session_id || input.sessionId || 'unknown-session';
const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

// 决定 counterDir
let counterDir;
if (process.env.COPILOT_COUNTER_DIR) {
  let d = process.env.COPILOT_COUNTER_DIR;
  if (d.startsWith('~')) d = join(homedir(), d.slice(1));
  counterDir = isAbsolute(d) ? d : join(cwd, d);
} else {
  counterDir = join(cwd, '.github', 'copilot-counter');
}
const counterFile = join(counterDir, `${safeId}.json`);

mkdirSync(counterDir, { recursive: true });

// 读现有
let state = {
  session_id: sessionId,
  started_at: new Date().toISOString(),
  ask_count: 0,
  turns: [],
};
if (existsSync(counterFile)) {
  try {
    state = JSON.parse(readFileSync(counterFile, 'utf-8'));
  } catch {
    /* 损坏则重建 */
  }
}

const now = new Date().toISOString();

if (mode === 'reset') {
  // 用户提交新 prompt -> 计数清零, 追加这一轮 turn
  const prompt = typeof input.prompt === 'string' ? input.prompt : '';
  state.turns = state.turns || [];
  state.turns.push({
    turn: state.turns.length + 1,
    at: now,
    prompt: prompt.slice(0, 4000),
    ask_count_at_start: 0,
  });
  state.ask_count = 0;
  state.last_event = 'UserPromptSubmit';
  state.last_event_at = now;
  writeFileSync(counterFile, JSON.stringify(state, null, 2));
  process.exit(0);
}

if (mode === 'increment') {
  const toolName = input.tool_name || input.toolName || '';
  if (toolName !== 'vscode_askQuestions') {
    process.exit(0);
  }
  state.ask_count = (state.ask_count || 0) + 1;
  state.last_event = 'PostToolUse:vscode_askQuestions';
  state.last_event_at = now;
  writeFileSync(counterFile, JSON.stringify(state, null, 2));

  if (state.ask_count >= LIMIT) {
    process.stdout.write(
      JSON.stringify({
        systemMessage: `ASK_LIMIT_REACHED: 本会话本轮已询问 ${state.ask_count}/${LIMIT} 次。请按 endless.instructions.md §7 立即收尾（写 session memory + 输出 EXIT）后停止本轮，不要再调用 vscode_askQuestions 或其他 tool。`,
        continue: true,
      }),
    );
  } else if (state.ask_count >= WARN_AT) {
    process.stdout.write(
      JSON.stringify({
        systemMessage: `ASK_LIMIT_WARNING: 本会话本轮已询问 ${state.ask_count}/${LIMIT} 次，剩余 ${LIMIT - state.ask_count} 次。建议尽快收尾。`,
      }),
    );
  }
  process.exit(0);
}
