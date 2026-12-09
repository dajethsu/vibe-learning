// 各个系统不一样的地方都在这里：找 claude 命令、用浏览器打开网址。serve.mjs 和 setup.mjs 共用。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const WIN = process.platform === 'win32';
export const MAC = process.platform === 'darwin';

// claude 命令的完整路径，找不到返回 ''。先看环境变量 VIBE_LEARNING_CLAUDE，再看 PATH，再看常见的安装位置；
// Windows 上最后再找 Claude 桌面版自带的那份（取最新的版本）
export function findClaude() {
  const exe = WIN ? 'claude.exe' : 'claude';
  const home = os.homedir();
  const candidates = [
    process.env.VIBE_LEARNING_CLAUDE,
    ...String(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe)),
    path.join(home, '.local', 'bin', exe),
    path.join(home, '.claude', 'local', exe),
    ...(WIN ? [] : ['/opt/homebrew/bin/claude', '/usr/local/bin/claude']),
  ];
  for (const c of candidates) if (c && isFile(c)) return c;
  return WIN ? desktopClaude() : '';
}

// %LOCALAPPDATA%\Claude-Data\<账号>\claude-code\<版本>\<编号>\claude.exe
function desktopClaude() {
  const root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Claude-Data');
  const found = [];
  for (const acct of list(root)) {
    const base = path.join(root, acct, 'claude-code');
    for (const ver of list(base)) for (const id of list(path.join(base, ver))) {
      const f = path.join(base, ver, id, 'claude.exe');
      if (isFile(f)) found.push({ f, ver });
    }
  }
  const num = (v) => v.split('.').map((n) => Number(n) || 0);
  found.sort((a, b) => { const x = num(a.ver), y = num(b.ver); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return (y[i] ?? 0) - (x[i] ?? 0); return 0; });
  return found[0]?.f ?? '';
}

// 用默认浏览器打开网址。Windows 上不经过 cmd，网址里的 & 不会被拆开
export function openUrl(url) {
  if (MAC) execFile('open', [url], () => {});
  else if (WIN) execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], () => {});
  else execFile('xdg-open', [url], () => {});
}

function isFile(f) {
  try { return fs.statSync(f).isFile(); } catch { return false; }
}
function list(d) {
  try { return fs.readdirSync(d); } catch { return []; }
}
