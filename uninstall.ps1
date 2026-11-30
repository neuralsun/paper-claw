# paper-claw 卸载脚本：从 DSH profile 摘掉插件，保留插件目录本体。
# 用法：powershell -ExecutionPolicy Bypass -File uninstall.ps1
[CmdletBinding()]
param(
  [string]$ProfileDir = (Join-Path $env:USERPROFILE ".dsh\profiles\desktop"),
  [string]$PluginDir = (Join-Path $env:USERPROFILE "plugins\paper-claw"),
  [switch]$RestoreBackup
)

$ErrorActionPreference = "Stop"
function Info($m) { Write-Host "[uninstall] $m" }

if (-not (Test-Path $ProfileDir)) { Write-Host "[uninstall] profile 不存在：$ProfileDir"; exit 0 }

$pkgPath = Join-Path $ProfileDir "package.json"
$patchPath = Join-Path $ProfileDir "cordis.patch.yml"

if ($RestoreBackup) {
  $pkgBak = Get-ChildItem "$pkgPath.bak-dshpaperclaw-*" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($pkgBak) { Copy-Item $pkgBak.FullName $pkgPath -Force; Info "package.json 已从 $($pkgBak.Name) 还原" }
  $patchBak = Get-ChildItem "$patchPath.bak-dshpaperclaw-*" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($patchBak) { Copy-Item $patchBak.FullName $patchPath -Force; Info "cordis.patch.yml 已从 $($patchBak.Name) 还原" }
}

$pkg = Get-Content $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($pkg.dependencies -and $pkg.dependencies.PSObject.Properties.Name -contains "paper-claw") {
  $pkg.dependencies.PSObject.Properties.Remove("paper-claw")
  Info "package.json：已移除 paper-claw 依赖"
}
$bundles = @($pkg.dsh.profile.bundles) | Where-Object { $_ -ne "paper-claw" }
$pkg.dsh.profile.bundles = $bundles
[IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 12), [Text.UTF8Encoding]::new($false))
Info "package.json：bundles 已移除 paper-claw"

if (Test-Path $patchPath) {
  $text = Get-Content $patchPath -Raw -Encoding UTF8
  $pattern = "(?ms)^# ── paper-claw（本地插件.*?(?=^- id: |\z)"
  if ($text -match $pattern) {
    $text = [regex]::Replace($text, $pattern, "")
    [IO.File]::WriteAllText($patchPath, $text, [Text.UTF8Encoding]::new($false))
    Info "cordis.patch.yml：已移除 paper-claw 配置块"
  } elseif ($text -match "(?ms)^- id: paper-claw\r?\n(?:  .*\r?\n)*") {
    $text = [regex]::Replace($text, "(?ms)^- id: paper-claw\r?\n(?:  .*\r?\n)*", "")
    [IO.File]::WriteAllText($patchPath, $text, [Text.UTF8Encoding]::new($false))
    Info "cordis.patch.yml：已移除 paper-claw 配置行"
  } else {
    Info "cordis.patch.yml：没有 paper-claw 配置行，跳过"
  }
}

$linkPath = Join-Path $ProfileDir "node_modules\paper-claw"
if (Test-Path $linkPath) {
  $item = Get-Item $linkPath -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    cmd /c rmdir "$linkPath" | Out-Null
  } else {
    Remove-Item $linkPath -Recurse -Force
  }
  Info "已移除 node_modules 链接"
}

Write-Host ""
# ── 技能链接：删掉本插件在 DSH 技能目录里建的那些 junction ──────────────
$linksDir = Join-Path $env:USERPROFILE ".dsh\skills"
$manifest = Join-Path $linksDir ".paper-claw-skills.json"
if (Test-Path $manifest) {
  try {
    $entries = (Get-Content $manifest -Raw -Encoding UTF8 | ConvertFrom-Json).entries
    $removed = 0
    foreach ($name in $entries.PSObject.Properties.Name) {
      $link = Join-Path $linksDir $name
      if (-not (Test-Path $link)) { continue }
      $item = Get-Item $link -Force
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        cmd /c rmdir "$link" | Out-Null
        $removed++
      }
    }
    Remove-Item $manifest -Force -ErrorAction SilentlyContinue
    Info "已移除 $removed 个技能链接（$linksDir）"
  } catch {
    Warn "技能链接清理失败：$($_.Exception.Message)"
  }
}
Write-Host "完成。重启 DeepSeek Harness 后插件不再加载（插件目录 $PluginDir 可自行删除）。" -ForegroundColor Green
