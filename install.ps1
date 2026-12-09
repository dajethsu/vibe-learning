# Vibe Learning：在 Windows 上安装，或者更新到最新。
#
#   irm https://raw.githubusercontent.com/dajethsu/vibe-learning/main/install.ps1 | iex
#
# 文件存成不带 BOM 的 UTF-8：irm 照网页给的 charset 解码，带 BOM 的话 iex 会把 BOM 当成命令报错。
# 也因此 Windows PowerShell 5.1 不能用 -File 直接运行它（会按系统编码读，中文乱掉），本地测试用：
#   Get-Content -Encoding UTF8 -Raw install.ps1 | iex
#
# 做的事（和 install.sh 一样）：
#   1. 确认这台电脑上装了 Claude Code
#   2. 把程序放到 ~/.claude/skills/vibe-learning/（它同时是一个 Claude Code skill，打 /vibe-learning 就能用）
#   3. 找一个 18 版以上的 Node；没有就下载官方的一份，只放在 ~/.vibe-learning/_node/，不动系统
#   4. 运行 setup.mjs：开始菜单和桌面放快捷方式、打开首页
# 学习记录在 ~/.vibe-learning/，更新时不动。
#
# 测试用的环境变量（平时不用）：VIBE_LEARNING_SOURCE（从本地文件夹装，不下载）、VIBE_LEARNING_REPO（从哪个 GitHub 仓库下载）、
# VIBE_LEARNING_DIR（装到哪）、VIBE_LEARNING_HOME（数据目录）、VIBE_LEARNING_APP_DIR、VIBE_LEARNING_DESKTOP、VIBE_LEARNING_NO_OPEN

# 整个脚本包在函数里：用 irm … | iex 运行时，出错只结束这个函数，不关掉用户的终端
function Install-VibeLearning {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

  $repo = if ($env:VIBE_LEARNING_REPO) { $env:VIBE_LEARNING_REPO } else { 'dajethsu/vibe-learning' }
  $branch = 'main'
  $dir = if ($env:VIBE_LEARNING_DIR) { $env:VIBE_LEARNING_DIR } else { Join-Path $HOME '.claude\skills\vibe-learning' }
  $data = if ($env:VIBE_LEARNING_HOME) { $env:VIBE_LEARNING_HOME } else { Join-Path $HOME '.vibe-learning' }
  $nodeMajor = 22

  function Step($s) { Write-Host "`n▶ $s" }
  function Fail($s) { throw "没装好：$s" }

  # ---------- 1. Claude Code ----------
  Step '检查 Claude Code'
  $claude = (Get-Command claude.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $claude -and (Test-Path (Join-Path $HOME '.local\bin\claude.exe'))) { $claude = Join-Path $HOME '.local\bin\claude.exe' }
  if (-not $claude) {
    # Claude 桌面版自带的一份，取版本最新的
    $claude = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Claude-Data\*\claude-code\*\*\claude.exe') -ErrorAction SilentlyContinue |
      Sort-Object { [version]($_.Directory.Parent.Name -replace '[^0-9.].*$', '') } -Descending | Select-Object -First 1 -ExpandProperty FullName
  }
  if (-not $claude) { Fail '这台电脑上找不到 Claude Code。先装好它并登录（https://claude.com/claude-code），再运行一次。' }
  Write-Host "  找到了：$claude"

  # ---------- 2. 程序 ----------
  Step '下载 Vibe Learning'
  if ((Test-Path $dir) -and -not (Test-Path (Join-Path $dir 'serve.mjs'))) { Fail "$dir 已经有别的东西了（不是 Vibe Learning）。挪走它再运行一次。" }
  New-Item -ItemType Directory -Force -Path (Split-Path $dir) | Out-Null
  $git = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($env:VIBE_LEARNING_SOURCE) {
    Copy-Tree $env:VIBE_LEARNING_SOURCE $dir
    Write-Host "  从 $($env:VIBE_LEARNING_SOURCE) 复制好了"
  } elseif ((Test-Path (Join-Path $dir '.git')) -and $git) {
    git -C $dir pull --ff-only --quiet
    if ($LASTEXITCODE) { Fail "$dir 里的文件改过，没法自动更新。用 git 自己合并一下，或者删掉这个文件夹再装。" }
    Write-Host '  更新好了'
  } elseif (-not (Test-Path $dir) -and $git) {
    git clone --quiet --depth 1 -b $branch "https://github.com/$repo.git" $dir
    if ($LASTEXITCODE) { Fail '下载失败，看看网络（上 GitHub 要开代理的话，先打开代理）。' }
    Write-Host '  下载好了'
  } else {
    # 没有 git：下载压缩包
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('vl-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
      Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$repo/zip/refs/heads/$branch" -OutFile (Join-Path $tmp 'src.zip')
      Expand-Archive (Join-Path $tmp 'src.zip') (Join-Path $tmp 'src')
      $src = Get-ChildItem (Join-Path $tmp 'src') -Directory | Select-Object -First 1
      if (-not (Test-Path (Join-Path $src.FullName 'serve.mjs'))) { Fail '下载下来的东西不对。' }
      Copy-Tree $src.FullName $dir
    } catch { Fail "下载失败，看看网络（上 GitHub 要开代理的话，先打开代理）。$($_.Exception.Message)" }
    finally { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
    Write-Host '  下载好了'
  }

  # ---------- 3. Node ----------
  Step '检查 Node'
  $node = $null
  foreach ($n in @((Join-Path $data '_node\node.exe'), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source)) {
    if ($n -and (Test-Path $n) -and [int](& $n -p 'parseInt(process.versions.node)') -ge 18) { $node = $n; break }
  }
  if (-not $node) {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
    $tmpn = Join-Path ([IO.Path]::GetTempPath()) ('vl-node-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmpn | Out-Null
    $got = $null
    # 官方源连不上时，换国内的镜像（内容一样，下面会对校验码）
    foreach ($base in @("https://nodejs.org/dist/latest-v$nodeMajor.x", "https://npmmirror.com/mirrors/node/latest-v$nodeMajor.x")) {
      Write-Host "  没有合适的 Node，从 $(([uri]$base).Host) 下载一份（只给 Vibe Learning 用）"
      try {
        $sums = (Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt").Content
        $line = ($sums -split "`n") | Where-Object { $_ -match "win-$arch\.zip$" } | Select-Object -First 1
        if (-not $line) { continue }
        $want, $file = $line.Trim() -split '\s+'
        Invoke-WebRequest -UseBasicParsing "$base/$file" -OutFile (Join-Path $tmpn $file)
        if ((Get-FileHash (Join-Path $tmpn $file) -Algorithm SHA256).Hash -ne $want.ToUpper()) { Write-Host '  校验码对不上，换一个源'; continue }
        $got = Join-Path $tmpn $file; break
      } catch { continue }
    }
    if (-not $got) { Remove-Item -Recurse -Force $tmpn; Fail 'Node 下载失败，看看网络。也可以自己从 https://nodejs.org 装好 Node，再运行一次。' }
    Expand-Archive $got (Join-Path $tmpn 'x')
    $nodeDir = Join-Path $data '_node'
    Remove-Item -Recurse -Force $nodeDir -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $data | Out-Null
    Move-Item (Get-ChildItem (Join-Path $tmpn 'x') -Directory | Select-Object -First 1).FullName $nodeDir
    Remove-Item -Recurse -Force $tmpn
    $node = Join-Path $nodeDir 'node.exe'
  }
  Write-Host "  用这个：$node（$(& $node -v)）"

  # ---------- 4. 快捷方式、打开 ----------
  Step '放快捷方式，打开首页'
  $env:VIBE_LEARNING_CLAUDE = $claude
  & $node (Join-Path $dir 'setup.mjs')
  if ($LASTEXITCODE) { Fail '最后一步出错了，看上面的提示。' }
}

# 复制整个文件夹，跳过 .git 和 local（维护者自己的笔记）
function Copy-Tree($from, $to) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  robocopy $from $to /MIR /XD .git local /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "复制失败：$from → $to" }
  $global:LASTEXITCODE = 0
}

try { Install-VibeLearning } catch { Write-Host "`n✗ $($_.Exception.Message)" -ForegroundColor Red }
