#!/usr/bin/env node
// 装好以后做的事：install.sh / install.ps1 最后运行它。图标坏了、程序挪了地方，也可以单独运行：node setup.mjs
//   1. 确认 Claude Code 在、登录了
//   2. 做「Vibe Learning」图标：Mac 在「应用程序」里做 .app（mac/make-app.mjs）；Windows 在开始菜单放快捷方式；
//      Linux 在 ~/.local/share/applications 放 .desktop
//   3. 桌面上放一个快捷方式
//   4. 打开它：服务在后台开起来，浏览器打开首页
//   5. 打印几句用法
// 测试用的环境变量：VIBE_LEARNING_APP_DIR（图标放哪）、VIBE_LEARNING_DESKTOP（快捷方式放哪）、VIBE_LEARNING_NO_OPEN（不打开）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MAC, WIN, findClaude } from './platform.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAME = 'Vibe Learning';
const DATA = process.env.VIBE_LEARNING_HOME || process.env.VISUAL_LEARNING_HOME || path.join(os.homedir(), '.vibe-learning');
const PORT = Number(process.env.VIBE_LEARNING_PORT || process.env.VISUAL_LEARNING_PORT) || 4178;
const SERVE = path.join(HERE, 'serve.mjs');
const notes = [];

// 1. Claude Code
const claude = findClaude();
if (!claude) {
  console.error('找不到 Claude Code（claude 命令）。先装好它并登录，再运行一次。');
  process.exit(1);
}
try {
  const st = JSON.parse(execFileSync(claude, ['auth', 'status'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, windowsHide: true }));
  if (st && st.loggedIn === false) notes.push('Claude Code 还没登录：在终端运行 claude，照提示登录一次，再回来用。');
} catch { /* 老版本没有这条命令，不管它 */ }
fs.mkdirSync(DATA, { recursive: true });

// 2、3. 图标和桌面快捷方式
const where = MAC ? setupMac() : WIN ? setupWindows() : setupLinux();

// 4. 打开：服务开起来（代码更新过就重启），再打开浏览器
let up = false;
if (!process.env.VIBE_LEARNING_NO_OPEN) {
  try {
    if (MAC) execFileSync('/usr/bin/open', [where.app]);
    else execFileSync(process.execPath, [SERVE], { stdio: 'ignore', windowsHide: true });
    for (let i = 0; i < 60 && !up; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try { up = (await (await fetch(`http://127.0.0.1:${PORT}/__vl`, { signal: AbortSignal.timeout(500) })).json()).app === 'vibe-learning'; } catch { /* 还没起来 */ }
    }
  } catch { /* 下面说 */ }
  if (!up) notes.push(`首页没能自动打开。点一下「${NAME}」图标试试；还不行，看日志 ${path.join(DATA, 'server.log')}。`);
}

// 5. 用法
console.log(`
✓ Vibe Learning 装好了。${up ? '浏览器里已经打开了首页。' : ''}

以后怎么打开
  · 点桌面上的「${NAME}」（${where.also}）
  · 或者在 Claude Code 里打 /vibe-learning

怎么用
  1. 在首页写一句想学的东西，按回车。AI 一边讲一边画图；有先后的事，图会分几页，点「下一步」往下翻。
  2. 哪一段没看懂，用鼠标选中它，点「问 Claude」，问答会挂在旁边。
  3. 想看看自己懂没懂：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍，AI 会把你讲的画出来，帮你改对。

要知道的
  · 用的是你自己 Claude Code 的额度。每个回答都用 Opus 认真想，比平时聊天花得多。
  · 学习记录只存在这台电脑上（${DATA.replace(os.homedir(), '~')}）。
  · AI 只读得到每个学习项目自己的文件夹。想让它讲你电脑上的代码、软件，在 Claude Code 里说「让 Vibe Learning 能读我电脑上的文件」。
  · 更新：在 Claude Code 里说「更新 Vibe Learning」。
${notes.length ? '\n还要注意\n' + notes.map((n) => '  · ' + n).join('\n') + '\n' : ''}`);

// Mac：「应用程序」里的 .app，桌面上放一个指向它的链接；那里已经有别的同名东西就不动
function setupMac() {
  const appDir = process.env.VIBE_LEARNING_APP_DIR || (writable('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications'));
  const app = path.join(appDir, NAME + '.app');
  fs.mkdirSync(appDir, { recursive: true });
  execFileSync(process.execPath, [path.join(HERE, 'mac', 'make-app.mjs'), appDir], { stdio: 'inherit' });
  const link = path.join(process.env.VIBE_LEARNING_DESKTOP || path.join(os.homedir(), 'Desktop'), NAME);
  try {
    let st = null;
    try { st = fs.lstatSync(link); } catch { /* 没有 */ }
    if (st && st.isSymbolicLink()) fs.unlinkSync(link);
    if (!st || st.isSymbolicLink()) {
      fs.symlinkSync(app, link);
      console.log(`桌面上放了快捷方式：${link}`);
    } else console.log(`桌面上已经有一个「${NAME}」，没有动它。`);
  } catch {
    notes.push(`桌面上的快捷方式没放上（没有权限）。可以在「应用程序」里找到 ${NAME}，把它拖到桌面或程序坞。`);
  }
  return { app, also: '「应用程序」里也有，可以拖到程序坞' };
}

// Windows：开始菜单和桌面各放一个 .lnk，点它等于运行 node serve.mjs（窗口最小化，开完服务就自己关）
function setupWindows() {
  const startMenu = process.env.VIBE_LEARNING_APP_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const desktop = process.env.VIBE_LEARNING_DESKTOP || '';
  const ps = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const script = `
$ErrorActionPreference = 'Stop'
$desktop = ${desktop ? ps(desktop) : "[Environment]::GetFolderPath('Desktop')"}
$sh = New-Object -ComObject WScript.Shell
foreach ($dir in @(${ps(startMenu)}, $desktop)) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $f = Join-Path $dir ${ps(NAME + '.lnk')}
  $lnk = $sh.CreateShortcut($f)
  $lnk.TargetPath = ${ps(process.execPath)}
  $lnk.Arguments = ${ps('"' + SERVE + '"')}
  $lnk.WorkingDirectory = ${ps(HERE)}
  $lnk.WindowStyle = 7
  $lnk.Description = ${ps(NAME)}
  $lnk.Save()
  Write-Output $f
}`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true });
    for (const line of out.split(/\r?\n/).filter(Boolean)) console.log(`放了快捷方式：${line}`);
  } catch (e) {
    notes.push(`快捷方式没放上（${String(e.message).split('\n')[0]}）。可以在终端运行 node "${SERVE}" 打开。`);
  }
  return { also: '开始菜单里也有，可以固定到任务栏' };
}

// Linux：~/.local/share/applications 和桌面（有的话）各放一个 .desktop
function setupLinux() {
  const apps = process.env.VIBE_LEARNING_APP_DIR || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications');
  const desktop = process.env.VIBE_LEARNING_DESKTOP || path.join(os.homedir(), 'Desktop');
  const q = (s) => `"${String(s).replace(/(["`$\\])/g, '\\$1')}"`;
  const entry = `[Desktop Entry]
Type=Application
Name=${NAME}
Comment=问一句，AI 边讲边画一张图讲给你听
Exec=${q(process.execPath)} ${q(SERVE)}
Path=${HERE}
Icon=${path.join(HERE, 'mac', 'icon.svg')}
Terminal=false
Categories=Education;
`;
  for (const dir of [apps, desktop]) {
    if (dir === desktop && !fs.existsSync(dir)) continue;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, 'vibe-learning.desktop');
      fs.writeFileSync(f, entry, { mode: 0o755 });
      console.log(`放了快捷方式：${f}`);
    } catch {
      notes.push(`${dir} 里没放上快捷方式（没有权限）。`);
    }
  }
  return { also: '应用程序菜单里也有' };
}

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}
