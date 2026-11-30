# 把 paper-claw 交给同事

这份文件是分享给别人时的检查表。**压缩包本身就能用**：插件代码、七页面板、10 个工具、技能库（`skills-repo/`，约 10 MB）都在里面，不需要再装别的引擎。

## 对方需要什么

| 东西 | 必需 | 说明 |
| --- | --- | --- |
| DeepSeek Harness（DSH） | 是 | 插件宿主 |
| Node ≥ 22 | 是 | 插件运行环境 |
| 一个 OpenAI 兼容的模型网关 | 是 | 面板「接口」页填 base URL + key；官方、中转、本地 vLLM / LM Studio 都行 |
| paper-claw 引擎 | 否 | 只有 `paper_claw_ask`（把完整技能流水线交给 agent 执行）能用到；其余功能不受影响 |

## 三步装完

```powershell
# 1) 解压到插件目录
Expand-Archive .\paper-claw-1.4.0.zip -DestinationPath "$HOME\plugins\paper-claw" -Force

# 2) 注册 + 链接技能 + 自检
powershell -ExecutionPolicy Bypass -File "$HOME\plugins\paper-claw\install.ps1" -SkipPnpm

# 3) 重启 DSH，然后在「接口」「编队」页配模型
```

自检里 `skills` 应当是一个大于 50 的数——技能来自压缩包里的 `skills-repo/`。如果是 0，说明 `skills-repo/` 没被解压出来，检查解压层级（应当是 `plugins\paper-claw\skills-repo\skills.json`）。

## 别把这些一起发出去

压缩包是干净的；下面这些**只在你本机有**，分享前确认没有手工塞进去：

| 路径 | 里面是什么 |
| --- | --- |
| `~/.dsh/paper-claw/state.json` | 你的 provider、Key 遮罩、历史任务 |
| `app\paper-claw\.env` | `SCOSINE_API_KEY` 等真实 Key 与本机绝对路径 |
| `app\paper-claw\.codex-home\config.toml` | 你的 base URL 与模型名 |
| 任何 `*.bak-dshpaperclaw`、`*.log` | 备份和运行日志 |

`.gitignore` 已经覆盖 `.env`、`state.json`、`*.zip`、`*.log`、`*.bak-dshpaperclaw`。

## 常见卡点

- **面板显示"未就绪"**：那一格缺 kind / 模型名 / key。点「测试连接」看状态码——401 是 key、404 是 base URL 少了 `/v1`、超时是网关。
- **`/技能名` 调不出来**：看「知识库」页顶部那行 `DSH 技能目录：N 个已链接 → ~/.dsh/skills`，没全绿就点「重建链接」。
- **想接自己的 paper-claw 引擎**：重跑 `install.ps1 -InstallDir "D:\tools\paper-claw"`，或设 `$env:PAPER_CLAW_HOME` 后不带参数重跑。
- **中文路径**：`powershell -File` 传中文参数在某些代码页下会乱码，最稳的是设环境变量再跑，路径里的空格记得引号。
