#!/usr/bin/env node
// Copilot-FreeAsk10 安装脚本（跨平台）
// 用法:
//   node install.mjs --mode=project --target=/path/to/repo
//   node install.mjs --mode=global  [--vscode-flavor=stable|insiders]
//
// 项目模式:
//   <target>/.github/hooks/ask-counter.json
//   <target>/scripts/copilot-counter.mjs
//   <target>/.github/instructions/endless.instructions.md
//   <target>/.github/copilot-counter/.gitignore  （计数运行时目录）
//
// 全局模式:
//   ~/.copilot/copilot-freeask10/copilot-counter.mjs
//   ~/.copilot/hooks/ask-counter.json
//   <vscode-user-prompts>/endless.instructions.md
//   ~/.copilot/copilot-counter/                  （计数运行时目录）

import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir, platform } from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = __dirname; // 仓库根

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? true] : [a, true];
  }),
);

const mode = args.mode;
if (!mode || !['project', 'global'].includes(mode)) {
  console.error('Usage: node install.mjs --mode=project --target=<path> | --mode=global [--vscode-flavor=stable|insiders]');
  process.exit(1);
}

function expandTilde(p) {
  return p.startsWith('~') ? join(homedir(), p.slice(1)) : p;
}

function ensureDir(p) {
  mkdirSync(p, { recursive: true });
}

function copy(src, dst) {
  ensureDir(dirname(dst));
  copyFileSync(src, dst);
  console.log(`  + ${dst}`);
}

function writeIfMissing(dst, content) {
  if (existsSync(dst)) {
    console.log(`  = ${dst} (已存在，跳过)`);
    return;
  }
  ensureDir(dirname(dst));
  writeFileSync(dst, content);
  console.log(`  + ${dst}`);
}

function vscodeUserPromptsDir(flavor = 'stable') {
  const folder = flavor === 'insiders' ? 'Code - Insiders' : 'Code';
  if (platform() === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', folder, 'User', 'prompts');
  }
  if (platform() === 'win32') {
    const appdata = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
    return join(appdata, folder, 'User', 'prompts');
  }
  return join(homedir(), '.config', folder, 'User', 'prompts');
}

if (mode === 'project') {
  const target = args.target ? resolve(expandTilde(args.target)) : null;
  if (!target || !existsSync(target) || !statSync(target).isDirectory()) {
    console.error(`--target 必须是已存在的目录：${target}`);
    process.exit(1);
  }
  console.log(`[project] 安装到 ${target}`);

  copy(join(SRC, 'scripts', 'copilot-counter.mjs'), join(target, 'scripts', 'copilot-counter.mjs'));

  // 写 hook config (剥掉 _comment 字段)
  const hookCfg = JSON.parse(readFileSync(join(SRC, 'hooks', 'ask-counter.project.json'), 'utf-8'));
  delete hookCfg._comment;
  writeIfMissing(join(target, '.github', 'hooks', 'ask-counter.json'), JSON.stringify(hookCfg, null, 2) + '\n');

  // 写 endless prompt 到项目级 instructions
  copy(
    join(SRC, 'prompts', 'endless.instructions.md'),
    join(target, '.github', 'instructions', 'endless.instructions.md'),
  );

  // 计数目录 + .gitignore
  const counterDir = join(target, '.github', 'copilot-counter');
  ensureDir(counterDir);
  writeIfMissing(join(counterDir, '.gitignore'), '*\n!.gitignore\n');
  writeIfMissing(
    join(counterDir, 'README.txt'),
    '此目录由 Copilot-FreeAsk10 hook 在运行时自动创建 <session_id>.json。\n请勿提交到版本库（已 .gitignore）。\n',
  );

  console.log('\n[project] 完成。请在 VS Code 中执行 Developer: Reload Window，然后开新对话验证 .github/copilot-counter/ 是否生成 <session_id>.json。');
} else {
  // global
  const flavor = args['vscode-flavor'] || 'stable';
  const promptsDir = vscodeUserPromptsDir(flavor);
  const copilotHome = join(homedir(), '.copilot');
  const scriptDst = join(copilotHome, 'copilot-freeask10', 'copilot-counter.mjs');
  const hookDst = join(copilotHome, 'hooks', 'ask-counter.json');
  const counterDir = join(copilotHome, 'copilot-counter');
  const promptDst = join(promptsDir, 'endless.instructions.md');

  console.log(`[global] VS Code flavor: ${flavor}`);
  console.log(`[global] prompts dir: ${promptsDir}`);

  copy(join(SRC, 'scripts', 'copilot-counter.mjs'), scriptDst);

  const hookCfg = JSON.parse(readFileSync(join(SRC, 'hooks', 'ask-counter.global.json'), 'utf-8'));
  delete hookCfg._comment;
  writeIfMissing(hookDst, JSON.stringify(hookCfg, null, 2) + '\n');

  ensureDir(counterDir);
  writeIfMissing(
    join(counterDir, 'README.txt'),
    '此目录由 Copilot-FreeAsk10 hook (全局模式) 在运行时自动创建 <session_id>.json。\n',
  );

  copy(join(SRC, 'prompts', 'endless.instructions.md'), promptDst);

  console.log('\n[global] 完成。后续动作：');
  console.log('  1. VS Code Developer: Reload Window');
  console.log('  2. 开新对话发任意一句话');
  console.log(`  3. 验证 ${counterDir}/<session_id>.json 是否生成`);
  console.log(`  4. 验证 endless prompt 是否在 VS Code Chat 中可见: ${promptDst}`);
}
