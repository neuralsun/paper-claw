<div align="center">

<img src="docs/mark.png" width="124" alt="paper-claw" />

# paper-claw

### 装在 DeepSeek Harness 里的科研编队

一个人做研究，最难的不是写，是没人跟你较劲：方向对不对、数字站不站得住、稿子像不像顶会。
paper-claw 把这支队伍做进插件里——**导师定方向，研究生跑实验，审稿人挑硬伤，画图角色出图**。
四个角色各挂各的模型，随时可换；每一步的产物落在你的项目目录里，而不是散在聊天记录里。

[安装](#安装)　·　[界面](#界面)　·　[角色编队](#角色编队)　·　[科研流水线](#科研流水线)　·　[模型与配置](#模型与配置)　·　[架构说明](docs/ARCHITECTURE.md)　·　[问题反馈](https://github.com/neuralsun/paper-claw/issues)

</div>

---

<div align="center">

<img src="docs/architecture.svg" width="100%" alt="paper-claw 架构：入口、内核、上游模型与落地" />

<p><sub>入口（面板 / 工具 / 流水线 / 技能）→ 内核五步（状态、角色解析、技能注入、调用重试、产物落盘）→ 上游模型；动线表示一次科研任务的流向。</sub></p>

</div>

## 它做的事

**把"研究"拆成可以交给不同模型的活儿。** 你在面板里给四个角色分别绑定模型：导师用推理强、上下文长的旗舰；研究生用便宜、吞吐高的；审稿人故意换一家，避免同源盲区；画图角色接图像模型。同一家的网关可以四个角色共用一个 key，也可以各走各的。

**把流程固定下来，而不是每次重新讲一遍。** 六套流水线模板覆盖从"只有一个模糊方向"到"投稿前自虐一遍"的全程：调研 → 选题 → 新颖性 → 实验 → 写作 → 出图 → 评审。每步一份 markdown，做完就落盘，可以只重跑某一步。

**让任何模型都能用上专业写法。** 插件自带一整套科研技能库（SKILL.md 编译进本地索引），面板里能用中文意图检索，模型侧也能按需读取；技能同时链接进 DSH 技能目录，`/技能名` 直接点名调用。

其中方法主图有专门的技能 `topconf-figure`（顶会架构图工作室）：语义合同 → 参考风格 → 内置生图设计稿 → 原生矢量重建 → 质量门，交付可编辑的 PPTX / SVG 与同源 PNG。说「画方法主图」时知识库直接命中它，`paper_claw_image` 出图也会自动带上它的硬约束（不虚构层与数字、图必须讲清输入—模块—分支—融合—输出、终稿要原生矢量对象）。技能里还带 `scripts/export_scene.py`、`scripts/quality_gate.py` 等可直接跑的脚本。

写医学/生物医学稿件走另一套内置技能：`nature-writing`（写作）、`nature-polishing`（润色）、`nature-statistics`（样本量与统计口径）、`nature-citation`（引文核验）、`nature-response`（审稿回复）、`nature-figure`（科研插图）、`nature-paper2word` / `nature-paper2ppt`（成稿转换）。说「写医学文章」「临床研究论文怎么写」「样本量怎么算」时，检索直接落到对应技能，`/nature-writing` 也能点名调用。

**留证据，不留神话。** 每次调用记下 provider、模型、耗时、状态码、错误摘要。降级链往下试了几层、为什么失败，都能在步骤详情里查到；稿件里的每个数字都该对得回一个结果文件。

## 界面

七页面板，深浅色跟随 DSH 主题：所有颜色从 `currentColor` 与半透明边框推导，不需要额外配置。

概览页把运行数据直接画出来：四个 KPI、编队就绪环、近 12 小时活动折线、技能调用与降级层数条形；卡片带错峰进场，动效在系统「减弱动态效果」下自动关闭。图表全部是内联 SVG，不引入图表库。

<div align="center">

<img src="docs/preview-panel.png" width="49%" alt="paper-claw 面板（浅色）" />
<img src="docs/preview-panel-dark.png" width="49%" alt="paper-claw 面板（深色）" />

</div>

| 页面 | 用途 |
| --- | --- |
| 概览 | 四个 KPI、编队就绪环、12 小时活动折线、技能调用榜、运行状态与时间线 |
| 编队 | 四个角色的 kind / 模型 / base URL / key，一键测连接 |
| 知识库 | 中文意图搜索技能、按科研阶段浏览、读 SKILL.md 全文、重建技能链接 |
| 流水线 | 选模板、填项目、看每步用了哪个模型、暂停 / 继续 / 取消 |
| 导师工作台 | 单独问导师：定方向、审初稿、拆任务、纠错 |
| 论文进度 | 扫描项目根目录的 LaTeX / PDF / 参考文献 / 审稿意见，给里程碑 |
| 设置 | 项目根目录、并发、日志级别、对外暴露哪些工具 |

<div align="center">

<img src="docs/preview-team.png" width="49%" alt="模型编队" />
<img src="docs/preview-pipeline.png" width="49%" alt="科研流水线" />

</div>

## 角色编队

| 角色 | 职责 | 建议挂什么 | 可留空 |
| --- | --- | --- | --- |
| 导师 `advisor` | 定方向、拆任务、审初稿、纠错 | 长上下文、推理强的旗舰模型 | 否 |
| 研究生 `worker` | 照方案跑实验、整理结果、写初稿 | 便宜、上下文够、吞吐高 | 否（可复用导师） |
| 审稿人 `reviewer` | 模拟顶会审稿、挑硬伤、打回重写 | 与导师不同的一家 | 是，留空则复用导师 |
| 画图 `image` | 示意图、架构图、方法图 | GPT image 系列 / Gemini 画图 | 是，留空则跳过出图 |

每个角色都带一条降级链：首选超时或报错会自动往下试，日志写明哪一层、为什么失败。所以缺一两个模型也能跑通整条流程，只是那一步会慢一点、弱一点——这比"少一个 key 就整条流水线挂掉"实用得多。

## 科研流水线

| 模板 | 步骤 | 什么时候用 |
| --- | --- | --- |
| 全流程 `full` | 调研 → 选题 → 新颖性 → 实验 → 写作 → 出图 → 评审 | 从零到一份可读草稿 |
| 选题冲刺 `idea` | 调研 → 选题 → 新颖性 | 手上只有模糊方向 |
| 实验落地 `experiment` | 方案 → 指标 → 消融 → 结果整理 | 方向已定，差实验设计 |
| 成稿冲刺 `paper` | 结构 → 逐节写 → 一致性 → 摘要 | 数据和图都齐了 |
| 审稿模拟 `review` | 多轮审稿 → 硬伤清单 → 修改建议 | 投出去之前 |
| 出图专线 `figure` | 语义合同 → 风格与设计稿 → 原生矢量重建 | 方法主图待补 |

产物结构：

```
<你的项目>/
├─ research_brief.json          方向、已有数字、局限；流水线会读它
├─ paper-claw-pipeline/
│  ├─ 01-survey.md
│  ├─ 02-idea.md
│  ├─ …
│  └─ 07-review.md              每步一份，可单独重跑
├─ paper/                       自己组装 LaTeX，编译成 PDF
└─ figures/
```

流水线给素材，不给终稿。数字要么你自己跑出来，要么让它去跑——但别让它编。

## 安装

需要 Node ≥ 22 与 DeepSeek Harness。Windows 为主力平台（PowerShell 5.1+）：

```powershell
git clone https://github.com/neuralsun/paper-claw.git "$HOME\plugins\paper-claw"
powershell -ExecutionPolicy Bypass -File "$HOME\plugins\paper-claw\install.ps1" -SkipPnpm
```

脚本做三件事：注册本地插件、把技能链接进 `~/.dsh/skills`、跑一次自检。技能库随包自带（`skills-repo/`），不依赖任何外部目录。装完**重启 DSH**，右侧栏出现 paper-claw 图标。

已有 pnpm 环境可去掉 `-SkipPnpm`。挂进 workspace 的 `dependencies`：`"paper-claw": "link:C:/Users/<you>/plugins/paper-claw"`。卸载：`uninstall.ps1 -RestoreBackup`。macOS / Linux 目录同为 `~/plugins/paper-claw`，`install.ps1` 在 `pwsh` 下执行。

### 六十秒上手

1. 「接口」页填一个 provider：`base URL`、`API Key`、模型列表。任何 OpenAI 兼容网关都行——官方、中转、本地 vLLM / LM Studio 均可。
2. 「编队」页给四个角色选 kind、填模型名；点「测试连接」看状态码（401 是 key，404 是 base URL 少了 `/v1`，超时是网关）。
3. 对话里 `@paper-claw` 直接问；要跑全流程就「流水线」页选模板、填项目路径、点开始。

## 模型与配置

`~/.dsh/paper-claw/state.json` 里只有两件事：provider 表、角色绑定。面板改或手改都行，保存即生效；写入是 sparse merge，只覆盖你动过的字段。

```jsonc
{
  "providers": [
    {
      "id": "my-gateway",
      "label": "我的中转",
      "kind": "openai",                       // openai | anthropic | gemini
      "baseUrl": "https://api.example.com/v1",
      "apiKey": "sk-…",                       // 只存在本机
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

Key 只写在本机状态文件，请求直接发给你配的 base URL；插件不含内置中转、不上报、不共享。

## 工具

模型侧可直接调用的工具，与面板共用同一套端点：

| 工具 | 用途 |
| --- | --- |
| `paper_claw_status` | 版本、编队就绪度、技能链接、活跃任务 |
| `paper_claw_skills` / `paper_claw_skill` | 列技能、按阶段筛 / 读一个技能的 SKILL.md |
| `paper_claw_knowledge` | 中文意图检索技能库（搜索 / 读取 / 阶段目录） |
| `paper_claw_pipeline` | 启动 / 查看 / 暂停 / 继续 / 取消流水线 |
| `paper_claw_advisor` | 单独问导师：定方向、审初稿、拆任务 |
| `paper_claw_image` | 走画图角色出图，自动带上 `topconf-figure` 的方法主图约束，并提示做矢量重建 |
| `paper_claw_progress` | 扫描项目目录，回报写作里程碑 |
| `paper_claw_models` | 读写 provider 与角色绑定 |
| `paper_claw_ask` | 有 dr-claw 运行时则转给它跑完整技能流水线 |

端点全表、模块划分、状态机见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 目录

```
paper-claw/
├─ index.js              插件入口：注册工具、路由、面板 slot、技能 provider
├─ client.js             面板（七页，纯 DOM，无构建步骤）
├─ lib/
│  ├─ tools.js           10 个工具
│  ├─ routes.js          31 个 HTTP 端点
│  ├─ models.js          provider / 角色解析 / 降级链
│  ├─ callers.js         四类角色的调用与重试
│  ├─ pipeline.js        流水线引擎（模板、状态机、产物落盘）
│  ├─ knowledge.js       技能索引与中文意图检索
│  ├─ skills*.js         技能加载与 DSH 技能目录链接
│  ├─ progress.js        论文进度扫描
│  └─ state.js           状态读写（原子写、BOM 兼容、迁移）
├─ docs/                 架构、安装说明、界面截图、架构动图
├─ install.ps1           注册插件、链接技能、自检
└─ test/                 冒烟、面板渲染、流水线、样式预览
```

## 开发

```powershell
node test/smoke.mjs                  # 工具、端点、技能库、降级链、状态文件
node test/pipeline.mjs               # 模板、暂停 / 恢复 / 取消 / 重启对账
node test/client.mjs                 # 面板渲染、slot 注册、样式表
node test/render-panel.mjs           # 用假数据把真面板渲染成 HTML（--dark 出深色）
```

`test/render-panel.mjs` 按 DSH 的方式加载 `client.js`（`__ModuleLoader__.load` → `apply(ctx)`），用迷你 React 跑真实状态与副作用，输出 `test/out/panel.html`；浏览器打开或截图即可看样式，不必起 DSH。

## 第三方技能

包内有两套第三方技能，版权归各自作者，随包分发保持原许可：

- [`Yuan1z0825/nature-skills`](https://github.com/Yuan1z0825/nature-skills) —— Apache-2.0，医学/生物医学写作全流程。许可与来源见 `skills-repo/bundled/NATURE-SKILLS-LICENSE.txt` 与 `NATURE-SKILLS-NOTICE.md`。
- [`neuralsun/topconf-figure-skill`](https://github.com/neuralsun/topconf-figure-skill) —— MIT，顶会方法主图的画法与质量门。

为控制包体，只内置技能正文与 `references/`、`scripts/`，示例图片、PDF、PPT 与上游测试夹具未打包。

## 常见问题

**技能没出现在 DSH 技能目录、`/名字` 调不出来？**
看「知识库」页顶部那行 `DSH 技能目录：N 个已链接 → ~/.dsh/skills`；没全绿就点「重建链接」（端点 `skills/link`）。插件加载时会自动做一次；链接只维护自己那一份，不会动你已有的技能目录。

**角色显示"未就绪"？**
那一格缺 kind、模型名或 key。点「测试连接」会直接给出状态码。

**某个模型一直失败，不想改绑定？**
加一条 fallback 即可，降级链会往下试，`step.attempts` 记录每层原因。

**流水线跑到一半关了 DSH？**
重启后状态为 `interrupted`，点「继续」从断点接着跑，已完成步骤不会重跑。

**换机器要不要重新配？**
要。key 不写进仓库也不随仓库走，只在本机状态文件里。

---

技能库**随插件分发**：`skills-repo/` 一起打包（约 10 MB），装好就能检索、就能 `/技能名` 调用，不需要另装引擎。

本机若已有 **dr-claw** 引擎，`paper_claw_ask` 可以把完整技能流水线交给它的 agent 执行（能跑 CLI、能改文件）；没有也不影响其余功能。引擎的目录、环境变量、端口沿用 dr-claw 的命名，只有面板与工具前缀是 `paper-claw` / `paper_claw_*`，旧状态会自动从 `~/.dsh/dr-claw/state.json` 迁移。

MIT © 2026 YG · [LICENSE](LICENSE) · 问题与建议走 [Issues](https://github.com/neuralsun/paper-claw/issues)
