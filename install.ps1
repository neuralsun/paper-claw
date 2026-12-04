# paper-claw 安装脚本：把本地插件挂进 DSH profile（可反复执行，幂等）。
# 用法：
#   powershell -ExecutionPolicy Bypass -File install.ps1
#   powershell -ExecutionPolicy Bypass -File install.ps1 -InstallDir "B:\path\paper-claw"
#   powershell -ExecutionPolicy Bypass -File install.ps1 -ProfileDir "$env:USERPROFILE\.dsh\profiles\desktop" -SkipPnpm
[CmdletBinding()]
param(
  [string]$InstallDir = "",
  [string]$ProfileDir = (Join-Path $env:USERPROFILE ".dsh\profiles\desktop"),
  [string]$PluginDir = (Join-Path $env:USERPROFILE "plugins\paper-claw"),
  [switch]$SkipPnpm
)

$ErrorActionPreference = "Stop"
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
function Info($m) { Write-Host "[install] $m" }
function Fail($m) { Write-Host "[install] 失败：$m" -ForegroundColor Red; exit 1 }

# ── 1. 定位 paper-claw ────────────────────────────────────────────────
function Test-PaperClawRoot([string]$dir) {
  if (-not $dir) { return $false }
  # A stale candidate on a missing drive must not abort the search.
  if (-not (Test-Path -LiteralPath $dir)) { return $false }
  return (Test-Path (Join-Path $dir "app\paper-claw\server")) -or
    (Test-Path (Join-Path $dir "app\paper-claw\package.json")) -or
    (Test-Path (Join-Path $dir "skills-repo\skills.json"))
}
if (-not $InstallDir) {
  $candidates = @()
  if ($env:PAPER_CLAW_HOME) { $candidates += $env:PAPER_CLAW_HOME }
  $candidates += @(
      (Join-Path $env:USERPROFILE "paper-claw"),
    (Join-Path $env:USERPROFILE "Downloads\paper-claw"),
    (Join-Path $env:USERPROFILE "Desktop\paper-claw"),
    "D:\tools\paper-claw", "D:\paper-claw"
  )
  # 再扫一层常见盘符的深层目录（限定深度，避免全盘遍历）
  foreach ($drive in @("B:", "C:", "D:", "E:")) {
    if (-not (Test-Path $drive)) { continue }   # 不存在的盘符会抛 DriveNotFoundException
    foreach ($sub in @("桌面", "Desktop", "下载", "Downloads", "tools", "软件")) {
      try {
        $base = Join-Path $drive $sub
        if (Test-Path $base) {
          Get-ChildItem $base -Directory -Depth 2 -Filter "*paper-claw*" -ErrorAction SilentlyContinue |
            ForEach-Object { $candidates += $_.FullName }
        }
      } catch { }
    }
  }
  $InstallDir = ($candidates | Where-Object { Test-PaperClawRoot $_ } | Select-Object -First 1)
}
$rootOk = Test-PaperClawRoot $InstallDir
if ($rootOk) {
  $InstallDir = (Resolve-Path $InstallDir).Path
  Info "paper-claw 目录：$InstallDir"
} else {
  $InstallDir = ""
    Write-Host "[install] 技能库随插件自带，无需 paper-claw 即可使用知识库与流水线。" -ForegroundColor Green
    Write-Host "[install] 只有 paper_claw_ask（交 paper-claw agent 执行）需要本机引擎；有的话重跑一次：-InstallDir ""<解压路径>\paper-claw""" -ForegroundColor DarkGray
}

if (-not (Test-Path $ProfileDir)) { Fail "DSH profile 不存在：$ProfileDir" }
Info "DSH profile：$ProfileDir"

# ── 2. 复制插件本体 ────────────────────────────────────────────────
$sourcePath = (Resolve-Path $source).Path
$pluginPath = ""
if (Test-Path -LiteralPath $PluginDir) { $pluginPath = (Resolve-Path -LiteralPath $PluginDir).Path }
if ($sourcePath -ne $pluginPath) {
  New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null
  foreach ($item in @("package.json", "index.js", "client.js", "cordis.patch.yml", "README.md", "LICENSE", "install.ps1", "uninstall.ps1", "icon.svg", ".gitignore")) {
    if (Test-Path (Join-Path $source $item)) { Copy-Item (Join-Path $source $item) $PluginDir -Force }
  }
  foreach ($dir in @("lib", "test", "docs")) {
    if (Test-Path (Join-Path $source $dir)) {
      $target = Join-Path $PluginDir $dir
      if (Test-Path $target) { Remove-Item $target -Recurse -Force }
      Copy-Item (Join-Path $source $dir) $PluginDir -Recurse -Force
    }
  }
  Info "插件已复制到：$PluginDir"
} else {
  Info "插件就地使用：$PluginDir"
}

# ── 3. 备份并登记到 profile ────────────────────────────────────────
$pkgPath = Join-Path $ProfileDir "package.json"
$patchPath = Join-Path $ProfileDir "cordis.patch.yml"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item $pkgPath "$pkgPath.bak-dshpaperclaw-$stamp" -Force
if (Test-Path $patchPath) { Copy-Item $patchPath "$patchPath.bak-dshpaperclaw-$stamp" -Force }
Info "已备份：package.json / cordis.patch.yml（后缀 .bak-dshpaperclaw-$stamp）"

$pkg = Get-Content $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$linkSpec = "link:" + ($PluginDir -replace '\\', '/')
if (-not $pkg.dependencies) { $pkg | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{}) }
if (-not $pkg.dsh) { $pkg | Add-Member -NotePropertyName dsh -NotePropertyValue ([pscustomobject]@{}) }
if (-not $pkg.dsh.profile) { $pkg.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{}) }
$pkg.dependencies | Add-Member -NotePropertyName "paper-claw" -NotePropertyValue $linkSpec -Force
$bundles = @($pkg.dsh.profile.bundles)
if ($bundles -notcontains "paper-claw") { $bundles += "paper-claw" }
$pkg.dsh.profile.bundles = $bundles
$json = $pkg | ConvertTo-Json -Depth 12
[IO.File]::WriteAllText($pkgPath, $json, [Text.UTF8Encoding]::new($false))
Info "package.json：dependencies 加 $linkSpec，bundles 加 paper-claw"

# cordis.patch.yml：写入 paper-claw 的配置行（覆盖插件自带默认 config）
if (Test-Path $patchPath) {
  $patchText = Get-Content $patchPath -Raw -Encoding UTF8
  if (-not $patchText) { $patchText = "" }
  if ($patchText -match "(?m)^-\s*id:\s*paper-claw\s*$") {
    Info "cordis.patch.yml 已有 paper-claw 配置行，保留不动"
  } else {
    $block = @"

# ── paper-claw（本地插件：技能库 + 10 个工具 + 七页面板 + 科研流水线）──
# tools: status / skills / skill / progress / knowledge / advisor / image / pipeline / ask / launch
# 面板：/api/paper-claw/*（27 个端点），模型 Key 在面板「模型编队」里填。
- id: paper-claw
  name: paper-claw
  config:
    installDir: '$InstallDir'
    port: 3001
    apiKeyEnv: PAPER_CLAW_API_KEY
    defaultProvider: codex
    exposeSkills: true
    skillRank: 600
    allowLaunch: false
    timeoutMs: 600000
"@
    $patchText = $patchText.TrimEnd() + "`r`n" + $block + "`r`n"
    [IO.File]::WriteAllText($patchPath, $patchText, [Text.UTF8Encoding]::new($false))
    Info "cordis.patch.yml：已追加 paper-claw 配置行（installDir=$InstallDir）"
  }
} else {
  $block = @"
- id: paper-claw
  name: paper-claw
  config:
    installDir: '$InstallDir'
    apiKeyEnv: PAPER_CLAW_API_KEY
    exposeSkills: true
    allowLaunch: false
"@
  [IO.File]::WriteAllText($patchPath, $block + "`r`n", [Text.UTF8Encoding]::new($false))
  Info "cordis.patch.yml：新建并写入 paper-claw 配置"
}

# ── 3.5 找到 node（PATH 里没有就用 DSH 自带的 runtime）──────────────
$nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $nodeExe) {
  foreach ($base in @($env:DSH_HOME, $env:DSH_ROOT, "B:\DSH\DSH", "C:\DSH\DSH", "D:\DSH\DSH",
      (Join-Path $env:LOCALAPPDATA "Programs\DeepSeek Harness"), (Join-Path $env:ProgramFiles "DeepSeek Harness"))) {
    if (-not $base -or -not (Test-Path -LiteralPath $base)) { continue }
    $candidate = Join-Path $base "resources\app\runtime\primary-runtime\dependencies\node\bin\node.exe"
    if (Test-Path -LiteralPath $candidate) { $nodeExe = $candidate; break }
  }
}
if (-not $nodeExe) { Fail "找不到 node：请装 Node.js 20+，或把 DSH 装在默认位置后重跑" }
Info "node：$nodeExe"

# ── 4. 让 profile 的 node_modules 能解析到插件 ────────────────────
$nm = Join-Path $ProfileDir "node_modules"
New-Item -ItemType Directory -Force -Path $nm | Out-Null
$pnpm = ""
foreach ($base in @($env:DSH_HOME, $env:DSH_ROOT, "B:\DSH\DSH", "C:\DSH\DSH", "D:\DSH\DSH",
    (Join-Path $env:LOCALAPPDATA "Programs\DeepSeek Harness"), (Join-Path $env:ProgramFiles "DeepSeek Harness"))) {
  if (-not $base -or -not (Test-Path -LiteralPath $base)) { continue }
  $candidate = Join-Path $base "resources\app\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.cjs"
  if (Test-Path -LiteralPath $candidate) { $pnpm = $candidate; break }
}
if (-not $pnpm) { Info "没找到 DSH 自带 pnpm，跳过 pnpm install（junction 已够用）" }
if (-not $SkipPnpm -and (Test-Path $pnpm)) {
  Info "运行 pnpm install（自带 pnpm）…"
  Push-Location $ProfileDir
  try {
    & $nodeExe $pnpm install --config.confirmModulesPurge=false 2>&1 | ForEach-Object { Write-Host "  $_" }
  } catch {
    Write-Host "  pnpm install 报错：$($_.Exception.Message)" -ForegroundColor Yellow
  } finally { Pop-Location }
}
$linkPath = Join-Path $nm "paper-claw"
if (-not (Test-Path $linkPath)) {
  try {
    New-Item -ItemType Junction -Path $linkPath -Target $PluginDir | Out-Null
    Info "已创建 junction：$linkPath → $PluginDir"
  } catch {
    Fail "无法创建 junction（$($_.Exception.Message)），请手动把 $PluginDir 链接到 $linkPath"
  }
} else {
  Info "node_modules 链接已存在：$linkPath"
}

# ── 4.5 清掉旧版（dsh-paper-claw）的挂载，避免同一功能被加载两次 ──────
$legacyKey = "dsh-" + "paper-claw"
$legacyLink = Join-Path $nm $legacyKey
if ($pkg.dependencies -and $pkg.dependencies.PSObject.Properties.Name -contains $legacyKey) {
  $pkg.dependencies.PSObject.Properties.Remove($legacyKey)
  [IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
  Info "package.json：已移除旧依赖 $legacyKey"
}
if ($pkg.dsh.profile.bundles -contains $legacyKey) {
  $pkg.dsh.profile.bundles = @($pkg.dsh.profile.bundles | Where-Object { $_ -ne $legacyKey })
  [IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
  Info "package.json：bundles 已移除 $legacyKey"
}
if (Test-Path -LiteralPath $legacyLink) {
  $item = Get-Item -LiteralPath $legacyLink -Force
  if ($item.LinkType) { cmd /c rmdir "$legacyLink" | Out-Null } else { Remove-Item $legacyLink -Recurse -Force }
  Info "已移除旧链接：$legacyLink"
}

# ── 5. 自检 ────────────────────────────────────────────────────────
$probe = @"
// 自检隔离：探针绝不能把 pid 写进真实 state.json
process.env.PAPER_CLAW_STATE_DIR = process.env.TEMP + '\\paper-claw-probe-' + Date.now();
// 探针也不碰真实的 ~/.dsh/skills：技能链接农场改到同一个临时目录
process.env.DSH_HOME = process.env.PAPER_CLAW_STATE_DIR;
const tools = [], routes = [];
const services = {
  skills: { registerProvider: (provider) => services.provider = provider },
  connection: { fetch: { register: ({ path }) => { routes.push(path); return { dispose() {} } } } },
};
const ctx = {
  logger: { info() {}, warn() {} },
  effect: (fn) => fn(),
  tools: { register: (tool) => tools.push(tool.name) },
  get: (name) => services[name] ?? null,
  inject: (_deps, factory) => factory({ ...ctx, ...services }),
};
import('file:///$($linkPath -replace '\\','/')/index.js').then(async (m) => {
  m.apply(ctx, { installDir: '$($InstallDir -replace '\\','\\')' });
  const catalog = services.provider ? await services.provider({}).list({}) : null;
  const skills = catalog ? catalog.candidates.length : 0;
  console.log('OK name=' + m.name + ' tools=' + tools.length + ' routes=' + routes.length + ' skills=' + skills);
  if (tools.length !== 10 || routes.length !== 31) process.exit(2);
  if (services.provider && catalog && catalog.candidates.length === 0) process.exit(3);
}).catch((e) => { console.error('LOAD FAILED: ' + (e && e.message)); process.exit(1) });
"@

$probeFile = Join-Path $env:TEMP "paper-claw-probe.mjs"
[IO.File]::WriteAllText($probeFile, $probe, [Text.UTF8Encoding]::new($false))
$probeOut = & $nodeExe $probeFile 2>&1
Remove-Item $probeFile -Force -EA SilentlyContinue
Info "自检：$probeOut"
if ($probeOut -notmatch "OK name=paper-claw") { Fail "插件无法从 profile 解析加载：$probeOut" }

Write-Host ""
Write-Host "完成。重启 DeepSeek Harness 后生效：" -ForegroundColor Green
Write-Host "  · 10 个工具：status / skills / skill / progress / knowledge / advisor / image / pipeline / ask / launch"
if ($rootOk) {
    Write-Host "  · 技能库随插件分发，已链接进 DSH 技能目录，面板「知识库」可按中文意图检索"
} else {
    Write-Host "  · 未接 paper-claw 引擎：paper_claw_ask 不可用，其余功能不受影响" -ForegroundColor DarkGray
}
Write-Host "  · 面板「模型编队」把四个角色指到 provider 后，「流水线」页可一键跑 文献→选题→实验→写作→审稿"
Write-Host "  · 在对话里 @paper-claw 说「把这个项目走一遍全流程」，模型会调 paper_claw_pipeline 在后台跑"
Write-Host "  · 想用 paper_claw_launch：把 cordis.patch.yml 里 paper-claw 的 allowLaunch 改成 true"
Write-Host "  · 撤销：powershell -ExecutionPolicy Bypass -File `"$(Join-Path $PluginDir 'uninstall.ps1')`""
