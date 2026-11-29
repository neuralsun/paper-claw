# paper-claw

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![version](https://img.shields.io/badge/version-1.4.0-green.svg)](package.json) [![tools](https://img.shields.io/badge/tools-10%20%C2%B7%20routes-31-informational.svg)](docs/ARCHITECTURE.md) [![skills](https://img.shields.io/badge/skills-121-purple.svg)](docs/ARCHITECTURE.md) [![node](https://img.shields.io/badge/node-%E2%89%A522-brightgreen.svg)](package.json)

<img src="./icon.svg" width="76" align="right" alt="paper-claw" />

**DSH 里的多模型科研编队控制台。** 一个 GPT 当导师定方向，DeepSeek 当研究生干活，审稿人把关，画图模型出图；121 个科研技能全部内置成插件自己的知识库，任何模型都能按意图检索；每个模型的 API Key、Base URL、模型名都能随时换，额度不够就换一家顶上。

*A multi-model research team console for [DeepSeek Harness](https://github.com/deepseek-ai): GPT plans and corrects, DeepSeek executes, a reviewer audits, an image model draws. 121 research skills live inside the plugin as a local knowledge base, and every provider is hot-swappable.*

### 名字

产品叫 **paper-claw**（论文爪），底层引擎仍是本机的 **dr-claw**：插件把 dr-claw 的 121 个技能与四种模型角色搬进 DSH，引擎目录、环境变量、服务端口都沿用 dr-claw 的叫法，只有面板与工具前缀换成 `paper-claw` / `paper_claw_*`。旧版面板写下的状态会自动从 `~/.dsh/dr-claw/state.json` 迁移到 `~/.dsh/paper-claw/state.json`，Key 与编队不会丢。

---

## 界面

![paper-claw 面板（深色）](docs/preview-panel-dark.png)

![paper-claw 面板（浅色）](docs/preview-panel.png)

*七页：概览 / 模型编队 / 知识库 / 流水线 / 导师工作台 / 论文进度 / 设置。上面是静态渲染的样式示意（`node test/preview-panel.mjs --dark` 可自己重新生成），真实面板随 DSH 主题走：所有颜色都从 currentColor 和半透明边框推导，深浅色都不需要额外配置。*


![应用图标](docs/icon.png)

*96 / 32 / 24 / 16 与深色底：icon.svg 是唯一的图标源文件，插件里所有地方（含面板外）都从它派生。*


图标是一套的：icon.svg 是应用图标，面板里的 Mark 组件是它的矢量副本，**面板外面**也用同一枚图标 —— 右侧栏标签的 chip、右栏「doorway」引导卡片、会话头部的 论文编队 按钮，都是这张图，所以你一眼能认出它。

![科研流水线](docs/preview-pipeline.png)

*「流水线」页：选模板 + 项目目录 + 目标，点一下就在后台跑完整条科研链。步骤状态、实时日志、每步产出、暂停/恢复/取消都在同一页；每步的 Markdown 落在 `<项目>/paper-claw-pipeline/`。*

![每个角色独立配置](docs/preview-team.png)

*「模型编队」里四个角色各有一套 kind / Base URL / Key / 模型名，也可以一键切到「复用 provider」。*
## 为什么需要它

单模型写论文的通病是「既当运动员又当裁判」：写的人不知道自己要交什么，也没人在中途叫停。这个插件把「定方向」和「干活」拆成两个角色，用不同的模型、不同的提示词、不同的技能视角各司其职：

| 角色 | 默认担当 | 干什么 | 产出 |
| --- | --- | --- | --- |
| 导师 `advisor` | GPT 系 | 巡视项目、指出硬伤、把目标拆成可派发的步骤、给研究生的产出批注 | verdict / corrections / next_actions |
| 研究生 `worker` | DeepSeek 系 | 按导师方案做实验、整理结果、写初稿 | 文件、LaTeX、实验记录 |
| 审稿人 `reviewer` | 任意强模型 | 独立质检，模拟审稿意见 | 评审理由与风险 |
| 画图 `image` | gpt-image / Gemini image | 按导师和研究生的措辞出论文插图 | PNG（可写入 `figures/`） |

角色是稳定的，模型是易变的：某个模型额度用完了，把该角色指向另一家 provider，或者加一层降级链即可，**代码和技能都不用动**。

## 能力一览

- **每个角色自己一套 API**：导师、研究生、审稿人、画图在「模型编队」里各填各的 `kind`（OpenAI 兼容 / Anthropic / Gemini）、Base URL、Key、模型名，互不影响；`/v1` 自动补齐，Key 只落在本机 `state.json` 且永远不回传给前端。角色也可以切到「复用 provider」，指向共享池里的某一条中转/本地 vLLM。
- **降级链**：角色可以挂多层 fallback，主模型失败自动试下一层；面板实时显示「几层就绪」。
- **缺模型也能跑**：dr-claw 在线就走它的 agent（有 CLI、能改文件），离线或没配 Key 就走直连模型；两者都不可用时给出明确的缺失原因，而不是静默失败。
- **121 个技能内置，DSH 里也能 /点名 调**：`skills-repo` 编译成插件自己的知识库（中文意图可直接搜，`画论文示意图` → `aris-paper-figure`）；插件加载时再把每个技能软链到 `~/.dsh/skills`，于是 DSH 自己的技能目录、`技能` 面板和 `/名字` 调用都能看到这 121 个，且技能内 `references/`、`scripts/` 的相对路径照样有效。
- **9 个模型可调用工具** + **27 个面板 HTTP 端点**：模型侧 `paper_claw_*`，面板侧 `/api/paper-claw/*`。
- **论文进度**：自动发现项目、按里程碑打分（大纲/草稿/图表/引用/编译/评审/Rebuttal），显示最新活动的文件。
- **好看且无依赖**：前端只用 `require('react')`，样式随 DSH 主题走，不引入构建链。20 KB 手写 CSS：渐变品牌头、分段式页签、卡片悬浮、角色头像、进度渐变条，深色/浅色共用一套 token，prefers-reduced-motion 下自动关动效。

## 科研流水线（内置）

不用打开 dr-claw 的界面，也不用它的 agent：流水线引擎在插件进程里跑，按科研生命周期把技能串成一条链，每步的产出写进项目的 `paper-claw-pipeline/` 目录。

| 模板 | 步骤 |
| --- | --- |
| `full` 全流程 | 文献调研 → 选题成形 → 新颖性检查 → 实验方案 → 初稿写作 → 图表方案 → 审稿与反驳 |
| `idea` 选题冲刺 | 文献 → 选题 → 新颖性 |
| `experiment` 实验落地 | 实验方案 → 消融设计 → 监控与告警 |
| `paper` 成稿冲刺 | 正文写作 → 图表方案 → 编译检查 |
| `review` 审稿模拟 | 审稿意见 → 反驳草稿 → 证明检查 |
| `figure` 出图专线 | 图表方案 → 示意图脚本 |

三种用法：

1. **面板**：右侧栏 paper-claw → 「流水线」页，选模板 + 项目目录 + 目标，点「让编队跑起来」。步骤状态、日志、每步产出、暂停/恢复/取消都在同一页。
2. **对话**：`@paper-claw 把这个项目走一遍全流程`，模型调 `paper_claw_pipeline` 在后台启动并立刻返回 id，之后问进度或叫停都用同一个工具。
3. **模型侧**：`paper_claw_pipeline` 的 `action` 为 `start` / `status` / `list` / `pause` / `resume` / `cancel` / `templates`。

设计上的几个硬决定：

- **角色可缺**：某一步的角色没绑模型，这一步记 `skipped` 并写清原因，后面的步骤照常推进；全部没绑才算失败，报「没有任何步骤产出」。
- **状态可恢复**：job 落在 `state.json`，DSH 重启后原本 running 的会被标成 `interrupted`，不会假装还在跑。
- **只写项目内**：产物路径固定在 `<projectPath>/paper-claw-pipeline/NN-step.md`，不接受项目外的写入。
- **一个在跑**：同时只驱动一条流水线（避免多个任务抢同一批模型配额），多余的请求直接 429。

## 架构

```
┌────────────────────── DSH（DeepSeek Harness） ──────────────────────┐
│  Cordis 插件 paper-claw                                            │
│                                                                     │
│  index.js ─┬─ lib/tools.js        9 个 paper_claw_* 工具（模型侧）      │
│            ├─ lib/skills-provider 121 个技能 → DSH 技能目录          │
│            ├─ lib/skill-links.js  ~/.dsh/skills 里每个技能一条链接     │
│            └─ lib/routes.js       27 个 POST 端点（面板侧）          │
│                     │                                               │
│  前端 client.js ────┘  概览 / 模型编队 / 知识库 / 导师工作台 /       │
│                       论文进度 / 设置                                │
│                                                                     │
│  lib/models.js  角色 → provider → 模型 + 降级链                      │
│  lib/advisor.js 导师：巡视 / 拆任务 / 批注                           │
│  lib/worker.js  研究生：dr-claw agent 或直连模型                     │
│  lib/callers.js 三种 wire 形状：openai / anthropic / gemini          │
│  lib/knowledge.js 技能索引 + 中文意图检索                            │
└──────────┬───────────────────────────────────┬─────────────────────┘
           │ 直连（HTTPS）                      │ 本地进程
           ▼                                   ▼
   OpenAI 兼容 / Anthropic / Gemini       dr-claw（可选，127.0.0.1:3001）
```

两条执行路径，一个执行口子：面板从不绕开协议自己乱跑，`run` 要么发给 dr-claw 的 `/api/agent`，要么按同一套 wire 形状直连模型。

## 安装

前提：DSH 已装好（`dsh` 版本 0.2.x），Node ≥ 22。

```powershell
# 1) 把插件挂进 DSH profile（开发态用 link，发布态用 npm 包）
cd "$env:USERPROFILE\.dsh\profiles\desktop"
#   在 package.json 的 dependencies 里加：
#   "paper-claw": "link:C:/Users/<you>/plugins/paper-claw"

# 2) 安装脚本会建 junction、同步 cordis.patch.yml 并做一次自检
powershell -ExecutionPolicy Bypass -File "C:\Users\<you>\plugins\paper-claw\install.ps1" -SkipPnpm

# 3) 重启一次 DSH（插件是宿主侧代码，必须重载才生效）
```

> 要发给同事？先看 [docs/INSTALL-COLLEAGUE.md](docs/INSTALL-COLLEAGUE.md)：zip 只含插件本体，技能库来自 dr-claw-离线版，.env 里有 Key 必须先清。

卸载并恢复备份：

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\<you>\plugins\paper-claw\uninstall.ps1" -RestoreBackup
```

## 首次配置（三步）

1. **模型编队 → 填 provider**：至少一家 OpenAI 兼容中转（Base URL + Key），点「测试」把模型列表拉下来。
2. **角色 → 指向模型**：导师指 GPT，研究生指 DeepSeek，画图指出图模型；想稳一点就给导师挂一层降级。
3. **设置 → dr-claw 安装目录**：填 dr-claw 离线版根目录（读技能清单和 `.env`）；要用 `dr-claw agent` 执行方式时，再填一个在 dr-claw 界面里创建的应用 API Key。

> 只想要「多模型 + 技能知识库」，不装 dr-claw 也能用：所有角色走直连，技能由插件自己注入。

## 面板导览

| 页 | 做什么 |
| --- | --- |
| **概览** | 插件/服务/编队/使用证据四张卡 + 动态时间线（谁巡视了、谁派活了、导师批注了什么） |
| **模型编队** | 四个角色卡片（provider + 模型 + 降级层）、provider 池（拉模型、测连通、启停） |
| **知识库** | 中文意图搜索 121 个技能、按阶段浏览、直接读 SKILL.md 全文 |
| **流水线** | 选模板 + 项目目录 → 后台跑整条科研链；步骤状态、实时日志、每步产出、暂停/恢复/取消 |
| **导师工作台** | 让导师巡视项目 / 把目标拆成任务 / 给研究生产出批注；派活（技能 + 项目 + 执行方式）；出图并保存 |
| **论文进度** | 自动发现项目、里程碑打分、章节/图表/引用统计、最新活动文件 |
| **设置** | dr-claw 目录与端口、应用 Key、模型中转（`.env` / codex config）、测试连接、启动 dr-claw |

面板里改的设置**即时生效**（写 `~/.dsh/dr-claw/state.json` 并回读），不用重启 DSH；只有插件代码本身更新需要重载一次。

## 模型侧工具

| 工具 | 作用 |
| --- | --- |
| `paper_claw_status` | 一次性报告：目录、服务、映射、Key 是否填、技能数、路由数 |
| `paper_claw_skills` / `paper_claw_skill` | 列技能 / 读某个技能全文 |
| `paper_claw_progress` | 扫目录算论文进度与里程碑 |
| `paper_claw_knowledge` | 按**意图**搜知识库（search / read / stages），中文可直接搜 |
| `paper_claw_advisor` | 调导师：`review` 巡视、`plan` 拆任务 |
| `paper_claw_image` | 调画图角色出图，可选写入项目 `figures/` |
| `paper_claw_pipeline` | 后台跑科研流水线：`start` / `status` / `list` / `pause` / `resume` / `cancel` / `templates` |
| `paper_claw_ask` | 把一句话转交给运行中的 dr-claw agent |
| `paper_claw_launch` | 启动 dr-claw（受 `allowLaunch` 门控，默认关闭） |

## 面板端点

全部是 `POST /api/paper-claw/<name>`，JSON 进出，走 DSH 自己的会话鉴权：

```
status  settings  settings/save  settings/test  launch
progress  discover  roots/add  roots/remove
skills/search  skills/link  run  run/list  run/clear
models/state  models/save  models/probe
knowledge/search  knowledge/read  knowledge/stages  knowledge/digest
advisor/review  advisor/plan  advisor/critique  advisor/history
image/generate  timeline
pipeline/list  pipeline/start  pipeline/act  pipeline/get
```

约定：能重试的外部调用返回 `200 + {ok:false, error}`，参数错误返回 `4xx`，未开启的能力返回 `403`。

## 配置存放

| 内容 | 位置 | 说明 |
| --- | --- | --- |
| 面板设置、provider/Key、运行记录、导师历史、流水线 job | `~/.dsh/paper-claw/state.json` | 原子写入；Key 只在本机，接口只返回 `sk-a…z123` 形式的提示 |
| 基础默认值 | profile 的 `cordis.patch.yml` | 面板覆盖优先 |
| dr-claw 自己的 `.env` | `<dr-claw>/app/dr-claw/.env` | 「设置」页可写 `WORKSPACES_ROOT`、`PORT`、模型 Key |
| dr-claw 的 codex 配置 | `<dr-claw>/.../config.toml` | 只改 `model` / `base_url` / `env_key`，`wire_api` 固定 `responses` |

Key 不会写进日志、不会回传给前端、不会进打包产物。

## 测试

```bash
npm test          # 后端 smoke + 前端渲染 harness
npm run test:server
npm run test:client
```

- `test/smoke.mjs`：假 Cordis 宿主里跑真实插件 —— 10 个工具、31 个端点、121 个技能、角色解析与降级、进度数学、运行历史、导师失败降级、状态文件 BOM 兼容。全程离线，`DR_CLAW_STATE_DIR` 重定向到临时目录。
- `test/client.mjs`：桩掉 `window.__ModuleLoader__` 与 React，断言 13 个插槽注册、样式表注入、每个组件都能渲染出真实节点树。
- `test/preview-panel.mjs`：只做视觉用 —— 从 `client.js` 抽出真 CSS，套上代表性标记生成 `test/preview.html`，`--dark` 出深色版，再用 Edge/Chrome 无头截图存到 `docs/`。

## 开发

```
index.js               插件入口（apply：工具 / 技能 provider / 面板路由）
client.js              面板 UI（六页，零依赖）
lib/config.js          配置解析与 dr-claw 目录发现
lib/settings.js        effectiveConfig、写 .env / codex config
lib/state.js           状态文件（原子写、BOM 容忍、用量与运行记录）
lib/models.js          角色、provider、降级链、脱敏
lib/callers.js         三种 wire 形状的 chat 与出图
lib/advisor.js         导师提示词与结果解析
lib/worker.js          派活：dr-claw agent / 直连模型
lib/knowledge.js       技能索引、中文意图检索
lib/progress.js        项目发现与里程碑打分
lib/routes.js          面板 HTTP 表面
lib/skill-links.js      ~/.dsh/skills 的技能链接农场
lib/tools.js           模型侧工具
test/                  smoke + client harness
```

改完代码：`node --check` 全部文件 → `npm test` → `robocopy` 到 profile 的插件目录 → **重启 DSH**。

## 常见问题

**Q：导师说「未绑定模型」？**
去「模型编队」把 `advisor` 指到一家有 Base URL 的 provider；Key 留空也可以（本机 vLLM / Ollama / 走环境变量的中转），但面板会标 `keyless`。

**Q：某个模型额度用完了怎么办？**
把该角色切到另一家 provider，或在角色卡片里加一层降级（`＋降级层`）。历史记录、技能、提示词都不受影响。

**Q：我的中转站（one-api / new-api 这类）怎么接入？**
「模型编队」新建一个 provider：kind 选 `openai`，Base URL 填 `https://<你的中转>/v1`，Key 填中转发给你的 `sk-…`，点「拉模型」把它的模型列表抓下来（也可以手填）。然后把 advisor / worker / reviewer 指到它，给每个角色挑一个模型名、按需要加降级层。四个角色可以共用一个 provider，也可以各填各的 Key（角色卡片里的「独立配置」优先于共享 provider）。

**Q：中转站有 `gpt-image-2`，但出图报 503 / "没有可用提供商"？**
那是中转那一侧没有这个模型的通道：`/v1/models` 里列出来不等于能跑。判断方法——发一次 `POST /v1/images/generations`，若整条路由都返回 `503 没有匹配到可用的执行路径`，说明这家中转只开了 chat。这时画图角色如实留空即可，`full` 流水线的「图表方案」走的是 worker 的文本方案（图注、坐标轴、可渲染源码），不依赖出图模型。

**Q：没有 dr-claw 能用吗？**
能。所有角色走直连，技能从插件知识库注入；只是少了「agent 能自己跑命令改文件」这条路径。

**Q：为什么面板里看不到新版本？**
插件是宿主侧代码，改完必须重载一次 DSH；`status` 里的 `loaded.stale` 会告诉你运行的是不是旧版本。

**Q：技能没出现在 DSH 的技能目录 / `/名字` 调不出来？**
看「知识库」页顶部那行 `DSH 技能目录：N/121 已链接 → ~/.dsh/skills`；不是 121 就点旁边的「重建链接」（对应端点 `skills/link`）。插件加载时会自动做一次，所以正常情况下不需要手动点。链接只新增/维护自己那份，你自己放的技能目录不会被覆盖或删除。

## License

MIT © 2026 YG
