# 发给同事：怎么装、要注意什么

这是一份「把 paper-claw 交给另一个人」的检查表。zip 里**只有插件本体**，它不是一个自包含的应用：技能库和 agent 执行来自另一份 `dr-claw-离线版`。

## 一、同事机器需要什么

| 东西 | 必需 | 说明 |
| --- | --- | --- |
| Windows 10/11 | 是 | 安装脚本用 PowerShell + junction，macOS/Linux 走不了 |
| DeepSeek Harness（0.2.x，已初始化 `desktop` profile） | 是 | 插件挂在 `%USERPROFILE%\.dsh\profiles\desktop`。判断标准：这个目录存在，且有 `package.json` |
| `paper-claw-1.4.0.zip` | 是 | 解压到任意目录，例如 `%USERPROFILE%\plugins\paper-claw` |
| Node.js 20+ | 否 | PATH 里没有 node 时，脚本会用 DSH 自带的 `resources\app\runtime\...\node.exe` |
| `dr-claw-离线版`（1.7 GB） | 否 | 有它才有 121 个技能 + `paper_claw_ask` 的 agent 执行 |
| 只含 `skills-repo\skills.json` 的目录（10 MB） | 否 | 轻量分发：技能检索/知识库可用，agent 执行不可用 |

**没有 dr-claw 也能装**：9 个工具、六页面板、模型编队照常工作，只是技能库为空、`paper_claw_ask` 直接走模型不出图 agent 流程。装完再补 dr-claw 就重跑一次脚本。

## 二、装（三条命令）

```powershell
# 1) 解压后进目录
cd "$env:USERPROFILE\plugins\paper-claw"

# 2) 装（把 -InstallDir 指到 dr-claw 解压出来的那一层；没有就省略这个参数）
powershell -ExecutionPolicy Bypass -File .\install.ps1 -InstallDir "D:\tools\dr-claw-离线版"

# 3) 重启 DSH，右侧栏出现 paper-claw 标签，面板「模型编队」里填自己的 Key
```

脚本做的事：复制插件到 `%USERPROFILE%\plugins\paper-claw` → 备份并改写 profile 的 `package.json` / `cordis.patch.yml` → 建 `node_modules\paper-claw` junction → 跑一次离线自检（`OK name=paper-claw tools=9 routes=27 skills=N`）。

自检里 `skills=0` 不是失败，是还没接 dr-claw。

## 三、发之前必须清掉的东西

`dr-claw-离线版` 里的这些**带着作者机器的痕迹**，直接拷会把 Key 和本机路径一起发出去：

| 路径 | 里面有什么 | 处理 |
| --- | --- | --- |
| `app\dr-claw\.env` | `SCOSINE_API_KEY`、`WORKSPACES_ROOT`、`CODEX_HOME`、`CLAUDE_CONFIG_DIR` 等真实 Key 和本机绝对路径 | 清空 Key、路径改成本机，或干脆替换成 `app\dr-claw\.env.example` |
| `logs\` | 运行日志，可能有 prompt 内容和路径 | 删 |
| `%USERPROFILE%\.dsh\paper-claw\state.json` | 四个角色的 API Key、模型名、用量记录 | **绝不要发**（它本来也不在插件目录里） |
| `%USERPROFILE%\.dsh\profiles\desktop\*.bak-dshdrclaw-*` | 配置备份 | 不用发 |

清空 `.env` 里的 Key（保留键名，值留空，让同事自己填）：

```powershell
$envFile = "D:\tools\dr-claw-离线版\app\dr-claw\.env"
(Get-Content $envFile -Raw) -replace "(?m)^(SCOSINE_API_KEY|DR_CLAW_API_KEY)\s*=.*$", '$1 = ' |
  Set-Content $envFile -Encoding UTF8
```

只要技能、不要 1.7 GB 的话，打包 `skills-repo` 就够了：

```powershell
Compress-Archive -Path "D:\tools\dr-claw-离线版\skills-repo" -DestinationPath .\dr-claw-skills-10MB.zip
```

同事解压出 `skills-repo\` 后，`-InstallDir` 指到它的父目录即可（脚本认 `skills-repo\skills.json`）。

## 四、常见问题

- **`没找到 dr-claw-离线版`**：不是错误，是提示。加上 `-InstallDir` 重跑；或者把目录放到 `%USERPROFILE%\dr-claw-离线版` 让脚本自动探测。
- **`DSH profile 不存在`**：先启动一次 DSH 桌面版，让它把 `%USERPROFILE%\.dsh\profiles\desktop` 建出来。
- **中文路径**：`powershell -File` 传中文参数在某些代码页下会乱码，最稳的写法是设环境变量再跑：`$env:DR_CLAW_HOME = "D:\工具\dr-claw-离线版"`，然后不带 `-InstallDir` 执行。
- **插件装了但面板没变**：插件是宿主侧代码，必须重启 DSH；gui 里刷新页面不够。
- **技能在 DSH 技能面板里看不到**：面板「知识库」页点一次「重建链接」，它会把 `skills-repo` 里 121 个技能软链到 `%USERPROFILE%\.dsh\skills`。
- **要撤回**：`powershell -ExecutionPolicy Bypass -File .\uninstall.ps1 -RestoreBackup`。
