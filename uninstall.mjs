#!/usr/bin/env node
// Copilot-FreeAsk10 卸载脚本（跨平台）
// 用法:
//   node uninstall.mjs --mode=project --target=/path/to/repo [--keep-counter]
//   node uninstall.mjs --mode=global  [--vscode-flavor=stable|insiders] [--keep-counter]
//
// 默认会一并删除运行时计数目录；--keep-counter 保留以便事后审计 turns 历史。

import { rmSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir, platform } from 'node:os';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? true] : [a, true];
  }),
);

const mode = args.mode;
if (!mode || !['project', 'global'].includes(mode)) {
  console.error('Usage: node uninstall.mjs --mode=project --target=<path> | --mode=global [--vscode-flavor=stable|insiders] [--keep-counter]');
  process.exit(1);
}

function expandTilde(p) {
  return p.startsWith('~') ? join(homedir(), p.slice(1)) : p;
}

function rm(p, recursive = false) {
  if (!existsSync(p)) {
    console.log(`  - ${p} (不存在，跳过)`);
    return;
  }
  rmSync(p, { recursive, force: true });
  console.log(`  x ${p}`);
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

const keepCounter = !!args['keep-counter'];

if (mode === 'project') {
  const target = args.target ? resolve(expandTilde(args.target)) : null;
  if (!target || !existsSync(target) || !statSync(target).isDirectory()) {
    console.error(`--target 必须是已存在的目录：${target}`);
    process.exit(1);
  }
  console.log(`[project] 从 ${target} 卸载`);
  rm(join(target, 'scripts', 'copilot-counter.mjs'));
  rm(join(target, '.github', 'hooks', 'ask-counter.json'));
  rm(join(target, '.github', 'instructions', 'endless.instructions.md'));
  if (!keepCounter) {
    rm(join(target, '.github', 'copilot-counter'), true);
  } else {
    console.log(`  = ${join(target, '.github', 'copilot-counter')} (--keep-counter 保留)`);
  }
  console.log('\n[project] 完成。请在 VS Code 中执行 Developer: Reload Window 让 hook 失效。');
} else {
  const flavor = args['vscode-flavor'] || 'stable';
  const promptsDir = vscodeUserPromptsDir(flavor);
  const copilotHome = join(homedir(), '.copilot');

  console.log(`[global] VS Code flavor: ${flavor}`);
  rm(join(copilotHome, 'copilot-freeask10'), true);
  rm(join(copilotHome, 'hooks', 'ask-counter.json'));
  rm(join(promptsDir, 'endless.instructions.md'));
  if (!keepCounter) {
    rm(join(copilotHome, 'copilot-counter'), true);
  } else {
    console.log(`  = ${join(copilotHome, 'copilot-counter')} (--keep-counter 保留)`);
  }
  console.log('\n[global] 完成。请在 VS Code 中执行 Developer: Reload Window 让 hook 失效。');
}
