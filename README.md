<div align="center">

<img src="docs/icon.png" width="96" alt="paper-claw" />

# paper-claw

**把一支科研编队装进 DeepSeek Harness。**
导师定方向、研究生动手、审稿人挑错、画图角色出图 —— 每一步都能换模型，每一步都留证据。

[![License: MIT](https://img.shields.io/badge/license-MIT-2ea043.svg)](LICENSE)
[![version](https://img.shields.io/badge/version-1.4.0-1f6feb.svg)](package.json)
[![tools](https://img.shields.io/badge/tools-10-8957e5.svg)](docs/ARCHITECTURE.md)
[![routes](https://img.shields.io/badge/routes-31-bf4b8a.svg)](docs/ARCHITECTURE.md)
[![panels](https://img.shields.io/badge/panel-7%20tabs-d29922.svg)](docs/ARCHITECTURE.md)
[![node](https://img.shields.io/badge/node-%E2%89%A522-3fb950.svg)](package.json)

[安装](#安装) · [快速上手](#六十秒上手) · [界面](#界面) · [角色编队](#四个角色) · [流水线](#科研流水线) · [换模型](#换模型不重启) · [架构](docs/ARCHITECTURE.md) · [问题](#常见问题)

</div>

---

<div align="center">

<img src="docs/architecture.svg" width="100%" alt="paper-claw 架构：入口、插件内核、上游模型三层" />

*动图版架构：入口 → 内核（状态 · 角色解析 · 技能注入 · 调用重试 · 产物落盘）→ 上游模型。*

</div>

## 为什么是它

| 常见做法 | paper-claw 的做法 |
| --- | --- |
| 一个模型从头干到尾，出错没人发现 | **四角色分工**：导师盯方向、研究生干活、审稿人挑硬伤、画图角色出图，互相打回 |
| 教程散落在博客里，模型"不会"就瞎编 | **技能库全内置**：SKILL.md 编译进插件自己的知识库，中文意图直接检索，任何模型都能读 |
| 换个模型要改代码、重启服务 | **provider 热插拔**：base URL / key / 模型名在面板里改，四个角色各配各的 |
| 任务跑一半中断，成果散在聊天记录里 | **流水线 + 落盘**：每个步骤一份 markdown，暂停、继续、重启对账 |
| 面板给人看，工具给模型用，两边状态对不上 | **一份真相**：面板点一下和模型调一次工具，走同一套端点、同一份 `state.json` |

## 安装

Windows（当前主力平台，PowerShell 5.1+）：

```powershell
git clone https://github.com/neuralsun/paper-claw.git "$HOME\plugins\paper-claw"
powershell -ExecutionPolicy Bypass -File "$HOME\plugins\paper-claw\install.ps1" -SkipPnpm
```

装完 **重启 DSH**，右侧栏出现 paper-claw 图标。脚本会做三件事：注册本地插件、把技能链接进 `~/.dsh/skills`、跑一次自检。

- 已经有 pnpm 环境可以去掉 `-SkipPnpm`，让它跑标准安装流程。
- 想把插件挂进某个 workspace 的 `dependencies`：`"paper-claw": "link:C:/Users/<you>/plugins/paper-claw"`。
- 卸载：`uninstall.ps1 -RestoreBackup`（会把面板改动前的备份还原回去）。
- macOS / Linux：目录同上（`~/plugins/paper-claw`），`install.ps1` 需在 `pwsh` 下执行，链接逻辑与 Windows 一致。

## 六十秒上手

1. **配一个 provider** —— 面板「接口」页：`base URL`、`API Key`、模型列表。任何 OpenAI 兼容网关都行（官方、中转、本地 vLLM / LM Studio 均可）。
2. **绑定四个角色** —— 「编队」页：每个角色选 kind（OpenAI 兼容 / Anthropic / Gemini）、模型名、要不要复用同一个 provider。留空的角色会复用导师，四个全留空则整个插件不可用。
3. **说人话** —— 对话里 `@paper-claw` 或者直接问；想跑全流程就「流水线」页选模板、填项目路径、点开始。

<div align="center">

| 编队 | 流水线 |
| :---: | :---: |
| ![模型编队](docs/preview-team.png) | ![流水线](docs/preview-pipeline.png) |

</div>

## 界面

七页，深浅色都跟着 DSH 主题走（所有颜色从 `currentColor` 和半透明边框推导，不需要额外配置）：

<div align="center">

| 浅色 | 深色 |
| :---: | :---: |
| ![面板浅色](docs/preview-panel.png) | ![面板深色](docs/preview-panel-dark.png) |

</div>

| 页 | 你在这一页能干什么 |
| --- | --- |
| **概览** | 版本、运行状态、技能链接数、快捷入口 |
| **编队** | 四个角色的 kind / 模型 / base URL / key，一键测连接 |
| **知识库** | 中文意图搜技能、按科研阶段浏览、直接读 SKILL.md 全文、重建技能链接 |
| **流水线** | 选模板、填项目、看每一步的模型与耗时、暂停 / 继续 / 取消 |
| **导师工作台** | 单独问导师：定方向、审初稿、拆任务、纠错 |
| **论文进度** | 扫项目根目录下的 LaTeX / PDF / 参考文献 / 审稿意见，给出里程碑 |
| **设置** | 项目根目录、并发、日志级别、暴露哪些工具 |

> 截图是静态渲染的样式示意，可以自己重新生成：`node test/preview-panel.mjs --dark`。

## 四个角色

| 角色 | 干什么 | 建议挂什么 | 可以空吗 |
| --- | --- | --- | --- |
| `advisor` 导师 | 定方向、拆任务、审初稿、纠错 | 长上下文、推理强的旗舰模型 | 不可以 |
| `worker` 研究生 | 照方案跑实验、整理结果、写初稿 | 便宜、上下文够、吞吐高 | 不可以（可复用导师） |
| `reviewer` 审稿人 | 模拟顶会审稿、挑硬伤、打回 | 风格不同的一家，避免同源盲区 | 可以，空则复用导师 |
| `image` 画图 | 示意图、架构图、方法图 | GPT image 系列 / Gemini 画图 | 可以，空则跳过出图 |

每个角色都带一条**降级链**：首选挂了自动往下试，日志里写明哪一层、为什么失败（`step.attempts` 记 provider、model、状态码、耗时、错误摘要）。所以**缺一两个模型也能跑**，只是那一步会慢一点、弱一点。

## 科研流水线

六个模板，产物逐条落到项目目录，不覆盖已完成步骤：

| 模板 | 步骤 | 适合什么时候 |
| --- | --- | --- |
| `full` 全流程 | 调研 → 选题 → 新颖性 → 实验 → 写作 → 出图 → 评审 | 从零到一份可读草稿 |
| `idea` 选题冲刺 | 调研 → 选题 → 新颖性 | 手上只有模糊方向 |
| `experiment` 实验落地 | 方案 → 指标 → 消融 → 结果整理 | 方向已定，差实验设计 |
| `paper` 成稿冲刺 | 结构 → 逐节写 → 一致性 → 摘要 | 数据和图都齐了 |
| `review` 审稿模拟 | 多轮审稿 → 硬伤清单 → 修改建议 | 投出去之前自虐一遍 |
| `figure` 出图专线 | 图注 → 版式 → 生成 → 复查 | 只差图 |

```
<你的项目>/
├─ research_brief.json          ← 方向、已有数字、局限（流水线会读它）
├─ paper-claw-pipeline/
│  ├─ 01-survey.md
│  ├─ 02-idea.md
│  ├─ …
│  └─ 07-review.md              ← 每步一份，可单独重跑
├─ paper/                       ← 你自己组装 LaTeX，编译成 PDF
└─ figures/
```

**流水线给素材，不给终稿。** 数字要么你自己跑出来，要么让它去跑，但别让它编 —— 稿子里的每个百分数都该能对回一个结果文件。

## 换模型不重启

`~/.dsh/paper-claw/state.json` 里就两件事：provider 表和角色绑定。

```jsonc
{
  "providers": [
    {
      "id": "my-gateway",
      "label": "我的中转",
      "kind": "openai",                       // openai | anthropic | gemini
      "baseUrl": "https://api.example.com/v1",
      "apiKey": "sk-…",                       // 只存在本机，不进仓库
      "default": "some-strong-model",
      "models": ["some-strong-model", "some-cheap-model"]
    }
  ],
  "roles": {
    "advisor":  { "providerId": "my-gateway", "model": "some-strong-model",
                  "fallback": [{ "providerId": "my-gateway", "model": "some-cheap-model" }] },
    "worker":   { "providerId": "my-gateway", "model": "some-cheap-model" },
    "reviewer": { "providerId": "my-gateway", "model": "some-strong-model" },
    "image":    { "providerId": "", "model": "" }
  }
}
```

面板改也行、手改也行，保存后立即生效；`sparse merge` 只覆盖你动过的字段，不会把别的配置冲掉。

## 工具与端点

模型直接可调的 10 个工具（面板与它们共用同一套端点）：

| 工具 | 用途 |
| --- | --- |
| `paper_claw_status` | 版本、编队就绪度、技能链接、活跃任务 |
| `paper_claw_skill` / `paper_claw_skills` | 读一个技能的 SKILL.md / 列技能、按阶段筛 |
| `paper_claw_knowledge` | 中文意图检索技能库（搜索 / 读取 / 阶段目录） |
| `paper_claw_pipeline` | 启动 / 查看 / 暂停 / 继续 / 取消流水线 |
| `paper_claw_advisor` | 单独问导师（定方向、审初稿、拆任务） |
| `paper_claw_image` | 走画图角色生成图 |
| `paper_claw_progress` | 扫项目目录，回报写作里程碑 |
| `paper_claw_models` | 读写 provider 与角色绑定 |
| `paper_claw_ask` | 有 dr-claw 运行时则转给它执行完整技能流水线 |

端点全表、模块划分、状态机在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 目录

```
paper-claw/
├─ index.js              插件入口：注册工具、路由、面板 slot、技能 provider
├─ client.js             面板（七页 UI，无构建步骤，纯 DOM）
├─ lib/
│  ├─ tools.js           10 个工具
│  ├─ routes.js          31 个 HTTP 端点
│  ├─ models.js          provider / 角色解析 / 降级链
│  ├─ callers.js         四类角色的调用与重试
│  ├─ pipeline.js        流水线引擎（模板、状态机、产物落盘）
│  ├─ knowledge.js       技能库索引与中文意图检索
│  ├─ skills*.js         技能加载与 DSH 技能目录链接
│  ├─ progress.js        论文进度扫描
│  └─ state.js           状态读写（原子写、BOM 兼容、迁移）
├─ docs/                 架构、安装说明、界面截图、动画架构图
├─ install.ps1           注册插件、链接技能、自检
└─ test/                 冒烟、面板渲染、流水线、样式预览
```

## 开发

```powershell
node test/smoke.mjs       # 工具、端点、技能库、降级链、状态文件
node test/pipeline.mjs    # 模板、暂停 / 恢复 / 取消 / 重启对账
node test/client.mjs      # 面板渲染、slot 注册、样式表
node test/preview-panel.mjs --dark   # 生成面板静态预览 HTML
```

改完面板想直接看效果：`node test/preview-*.mjs` 会输出 HTML，浏览器打开即可，不需要起 DSH。

## 常见问题

**技能没出现在 DSH 技能目录 / `/名字` 调不出来？**
看「知识库」页顶部那行 `DSH 技能目录：N 个已链接 → ~/.dsh/skills`；不是全绿就点「重建链接」（端点 `skills/link`）。插件加载时会自动做一次，正常情况下不用手点；链接只维护自己那一份，不会动你已有的技能目录。

**角色显示"未就绪"？**
那一格缺 kind / 模型名 / key 之一。点「测试连接」会直接打出状态码——401 是 key、404 是 base URL 少了 `/v1`、超时是网关。

**某个模型一直失败，但我不想改绑定？**
加一条 fallback 就行；降级链会往下试，`step.attempts` 里能看到每层的原因。

**流水线跑到一半关了 DSH？**
重启后状态是 `interrupted`，点「继续」从断点接着跑，已完成的步骤不会重跑。

**会不会把我的 key 传出去？**
key 只写在本机 `~/.dsh/paper-claw/state.json`，请求直接发给你配的 base URL；插件不含任何内置中转、不上报、不共享。

## 致谢与许可

底层引擎沿用本机 **dr-claw** 的技能库与执行能力，插件把它的技能和多模型角色搬进 DSH；引擎目录、环境变量、端口都沿用 dr-claw 的叫法，只有面板与工具前缀是 `paper-claw` / `paper_claw_*`。

MIT © 2026 YG · 见 [LICENSE](LICENSE)。问题与建议走 [Issues](https://github.com/neuralsun/paper-claw/issues)。
