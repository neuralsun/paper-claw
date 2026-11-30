<div align="center">

<img src="icon.svg" width="104" height="104" alt="paper-claw">

# paper-claw

**装在 DeepSeek Harness 里的科研编队。**<br>
强模型定方向，便宜模型干活，审稿人挑错，画图角色出图。<br>
一句 `@paper-claw` 之后就交给它自己跑完一轮又一轮。

<p>
  <a href="https://github.com/neuralsun/paper-claw/releases"><img alt="release" src="https://img.shields.io/github/v/release/neuralsun/paper-claw?color=6C5CE7&label=release"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-3D7BE0"></a>
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A522-1FBFA6">
  <img alt="host" src="https://img.shields.io/badge/host-DeepSeek%20Harness-6C5CE7">
</p>

<p>
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/README-English-6C5CE7?style=for-the-badge"></a>
</p>

</div>

---

```
@paper-claw 自动研究：把 KV cache 压缩这条线推到能投 workshop 的程度
```

四个角色，各自绑一个模型，在后台一轮一轮接力——导师、研究生、审稿人、画图。不用切窗口，不用把 prompt 复制四遍，也不会有"无视自己审稿意见"的初稿。

## 它做的事

| 你想要的 | 它怎么给 |
| --- | --- |
| 一个懂行的人帮你定方向 | **导师**（绑你最强的模型）先给结论再给理由，最后给下一步；不写空话 |
| 有人真的把活干完 | **研究生**（可绑便宜模型）产出可核对的实验方案、正文段落、图表清单 |
| 有人往死里挑错 | **审稿人**按新颖性 / 实验充分性 / 写作三条打分，每条批评对得上具体位置 |
| 图能进论文 | **画图**按顶会方法主图的语义合同出方案，可导出可编辑 PPTX / SVG / 同源 PNG |
| 不落伍 | **论文动态**把 arXiv / HuggingFace / GitHub / Semantic Scholar 的新东西抓进本地，聚簇后直接给选题种子 |
| 不想一步步点 | **自动研究**：一轮跑完自动接下一轮，第 2 轮起必须先答上一轮最致命的 3 个问题 |

## 架构

<img src="docs/architecture.svg" width="100%" alt="paper-claw 架构图（动态）：你和论文动态把任务交给自动研究引擎，引擎驱动四个模型角色按轮次接力，每个角色把产物写回项目">

每一步 = 一个角色 + 一个模型 + 一份产物。模型返回 429 / 500 / 超时，降级链自动换下一层并记下原因。

## 界面

<div align="center">
<table>
<tr>
<td align="center"><img src="docs/preview-panel.png" width="470" alt="概览"><br><sub>概览——编队就绪度、用量、动态</sub></td>
<td align="center"><img src="docs/preview-pipeline.png" width="470" alt="流水线与自动研究"><br><sub>流水线——自动研究泳道、轮次、实时日志</sub></td>
</tr>
</table>
</div>

## 角色编队

| 角色 | 职责 | 建议绑 |
| --- | --- | --- |
| `advisor` 导师 | 定方向、拆任务、审初稿、指硬伤 | 你手上最强的那个 |
| `worker` 研究生 | 实验方案、正文段落、图表清单、代码 | 便宜、能长输出的 |
| `reviewer` 审稿人 | 顶会标准挑错、写 rebuttal | 强模型，越苛刻越好 |
| `image` 画图 | 方法主图、示意图、设计稿提示词 | GPT image / Gemini image 任一 |

每个角色都能配**降级链**：第一层失败自动往下试，`step.attempts` 记录每层原因——是 key 错、base URL 少了 `/v1`，还是那家网关当天不稳。

## 自动研究

**用户 @ 一下就开跑，每个角色都是后台子智能体。**

- 一句话触发：`@paper-claw 自动研究：<目标>`，立刻返回 run id，然后继续在后台跑，不阻塞对话。
- 轮次接力：默认 2 轮，可到 6 轮。第 2 轮起自动把上一轮产出喂回去，并强制先回答「上一轮最致命的 3 个问题」。
- 角色泳道：面板四列实时显示谁在做什么、用哪个模型、这一步花了多久。
- 可控：暂停 / 恢复 / 取消都立即生效；DSH 重启后不会假装还在跑，状态标成 `interrupted` 并保留历史。
- 可查：每次运行写进 `~/.dsh/paper-claw/autoresearch.json`，每轮每步的产出写进 `<项目>/paper-claw-pipeline/run-<时间戳>/`，重跑不会覆盖上一跑。
- 空产出算失败：模型返回 200 但没有正文时（推理模型把预算烧在思考里、或中转吞了 content），这一步记为失败并自动重试一次，而不是记成「完成」。预算会按模型能力分档，`finish_reason=length` 时自动翻倍。
- 单次调用有上限：一次模型调用最多 240 s（`stepTimeoutMs`），不占用整条流水线的墙钟；失败自动沿 fallback 链换模型。

```
@paper-claw 自动研究：把 KV cache 压缩这条线推到能投 workshop 的程度，第 2 轮专门补消融
@paper-claw 自动研究到第 3 轮，用 idea 模板
@paper-claw 现在跑到哪了            → 报当前轮次、泳道、最近日志
@paper-claw 先暂停 / 继续 / 取消
```

## 论文动态

四个源，全部公共接口，不需要任何凭据：

| 源 | 拿什么 | 用来干什么 |
| --- | --- | --- |
| arXiv | 按提交时间倒序的预印本（学科可配） | 看这个方向最近谁在动 |
| HuggingFace | 每日精选榜 + 社区点赞 | 找已经被社区验证过的热点 |
| GitHub | 按 star 排的科研仓库 | 找能直接跑的基线与数据 |
| Semantic Scholar | 正式发表 + 引用数 | 给选题找基线与对比口径 |

抓取结果落在 `~/.dsh/paper-claw/news/news-results-<源>.json`。**抓失败不会覆盖上次成功的数据**：卡片上标 ⚠ 并写明原因（限流、超时、DNS），你照样能读昨天的。

聚簇是本地算法（标题 + 摘要 + 标签的 token 重叠，确定性、不调模型），把同一处未解决的问题归到一起，然后给**可立项的种子**：

```
cache / compression：CacheFlow
  为什么：3 条相关动态指向同一处未解决的问题
  怎么做：把《CacheFlow》的做法搬到检索密集任务上，先做最小可行对比
  依据：arXiv / GitHub
```

## 科研流水线

六套模板，也可以自己按步骤组合：

| 模板 | 链路 | 什么时候用 |
| --- | --- | --- |
| `full` 全流程 | 文献 → 选题 → 新颖性 → 实验 → 写作 → 图表 → 评审 | 一条链跑到底 |
| `idea` 选题冲刺 | 文献 → 选题 → 新颖性 | 最快拿到一个能立项的题目 |
| `experiment` 实验落地 | 方案 → 消融 → 监控口径 | 直接能排进集群 |
| `paper` 成稿冲刺 | 写作 → 图表 → 编译检查 | 从提纲到可提交 PDF |
| `review` 审稿模拟 | 审稿 → 反驳 → 证明检查 | 投稿前先被打一遍 |
| `figure` 出图专线 | 图表方案 → 语义合同 → 风格设计稿 → 原生矢量重建 | 方法主图要能进论文 |

```
<你的论文项目>/
├─ paper-claw-pipeline/     run-<时间戳>/01-survey.md … 07-review.md，每跑一个目录
├─ paper/                   自己组装 LaTeX，编译成 PDF
└─ figures/
```

流水线给素材，不给终稿。数字要么你自己跑出来，要么让它去跑——但不许编。

## 安装

需要 Node ≥ 22 与 DeepSeek Harness。Windows 为主力平台（PowerShell 5.1+）：

```powershell
git clone https://github.com/neuralsun/paper-claw.git "$HOME\plugins\paper-claw"
powershell -ExecutionPolicy Bypass -File "$HOME\plugins\paper-claw\install.ps1" -SkipPnpm
```

脚本做三件事：注册本地插件、把技能链接进 `~/.dsh/skills`、跑一次自检。技能库随包自带（`skills-repo/`），不依赖任何外部目录。装完**重启 DSH**，右侧栏出现 paper-claw 图标。

已有 pnpm 环境可去掉 `-SkipPnpm`。挂进 workspace 的 `dependencies`：`"paper-claw": "link:C:/Users/<you>/plugins/paper-claw"`。卸载：`uninstall.ps1 -RestoreBackup`。macOS / Linux 目录同为 `~/plugins/paper-claw`，`install.ps1` 在 `pwsh` 下执行。

### 六十秒上手

1. 「模型编队」页填一个 provider：`base URL`、`API Key`、模型列表。任何 OpenAI 兼容网关都行——官方、中转、本地 vLLM / LM Studio 均可。
2. 给四个角色选 kind、填模型名；点「测试连接」看状态码（401 是 key，404 是 base URL 少了 `/v1`，超时是网关）。
3. 对话里 `@paper-claw` 直接问；要跑全流程就「流水线」页选模板；要它自己跑就「自动研究」区块填目标，或者直接在对话里 `@paper-claw 自动研究：<目标>`。

## 模型与配置

`~/.dsh/paper-claw/state.json` 里只有两件事：provider 表、角色绑定。面板改或手改都行，保存即生效；写入是 sparse merge，只覆盖你动过的字段。

```jsonc
{
  "providers": [
    {
      "id": "my-gateway",
      "label": "我的网关",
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

数据都落在 `~/.dsh/paper-claw/`：

| 文件 | 内容 |
| --- | --- |
| `state.json` | provider 表、角色绑定、用量计数 |
| `autoresearch.json` | 自动研究历史（最近 20 次，含每轮日志） |
| `news/news-results-<源>.json` | 各源最近一次抓取结果 |
| `news/news-config.json` | 各源检索词与条数 |

可用环境变量：`PAPER_CLAW_STATE_DIR`、`PAPER_CLAW_NEWS_DATA_DIR`、`PAPER_CLAW_USER_SKILLS_DIR`、`PAPER_CLAW_API_KEY`。

## 工具

模型侧可直接调用，与面板共用同一套端点：

| 工具 | 用途 |
| --- | --- |
| `paper_claw_status` | 版本、编队就绪度、技能链接、活跃任务 |
| `paper_claw_skills` / `paper_claw_skill` | 列技能、按阶段筛 / 读一个技能的 SKILL.md |
| `paper_claw_knowledge` | 中文意图检索技能库（搜索 / 读取 / 阶段目录） |
| `paper_claw_pipeline` | 启动 / 查看 / 暂停 / 继续 / 取消流水线 |
| `paper_claw_autoresearch` | 自动研究：start / status / list / pause / resume / cancel / roles |
| `paper_claw_news` | 论文动态：sources / search / results / digest / config |
| `paper_claw_advisor` | 单独问导师：定方向、审初稿、拆任务 |
| `paper_claw_image` | 走画图角色出图，自动带上 `topconf-figure` 的方法主图约束 |
| `paper_claw_progress` | 扫描项目目录，回报写作里程碑 |
| `paper_claw_ask` | 有本地运行时则转给它跑完整技能流水线 |
| `paper_claw_launch` | 启动打包的运行时（默认关闭，需显式打开） |

端点全表、模块划分、状态机见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 目录

```
paper-claw/
├─ index.js              插件入口：注册工具、路由、面板 slot、技能 provider
├─ client.js             面板（七页，纯 DOM，无构建步骤）
├─ lib/
│  ├─ tools.js           12 个工具
│  ├─ routes.js          39 个 HTTP 端点
│  ├─ models.js          provider / 角色解析 / 降级链
│  ├─ callers.js         四类角色的调用与重试
│  ├─ pipeline.js        流水线引擎（模板、状态机、产物落盘）
│  ├─ autoresearch.js    自动研究（轮次接力、角色泳道、历史）
│  ├─ news.js            论文动态（抓取、归一化、聚簇、选题种子）
│  ├─ knowledge.js       技能索引与中文意图检索
│  ├─ skills*.js         技能加载与 DSH 技能目录链接
│  ├─ progress.js        论文进度扫描
│  └─ state.js           状态读写（原子写、BOM 兼容、迁移）
├─ docs/                 架构、安装说明、界面截图
├─ install.ps1           注册插件、链接技能、自检
└─ test/                 冒烟、面板渲染、流水线、自动研究、样式预览
```

## 开发

```powershell
node test/smoke.mjs                  # 工具、端点、技能库、降级链、状态文件
node test/pipeline.mjs               # 模板、暂停 / 恢复 / 取消 / 重启对账
node test/agents.mjs                 # 论文动态四源、聚簇、失败不覆盖；自动研究多轮 / 暂停 / 取消
node test/client.mjs                 # 面板渲染、slot 注册、样式表
node test/render-panel.mjs           # 用假数据把真面板渲染成 HTML（--dark 深色，--tab news 换页）
```

`test/render-panel.mjs` 按 DSH 的方式加载 `client.js`（`__ModuleLoader__.load` → `apply(ctx)`），用迷你 React 跑真实状态与副作用，输出 `test/out/panel.html`；浏览器打开或截图即可看样式，不必起 DSH。`test/agents.mjs` 全程离线：论文动态用假 fetch，自动研究用假流水线，不联网、不调模型。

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

**自动研究开了但一直不动？**
看泳道里谁是 `·`：`idle` 说明那一步还没轮到它；全是 `idle` 而状态是 `running`，多半是导师那一格没绑可用模型——面板顶部「编队就绪度」会直接告诉你缺什么。

**论文动态某个源一直 ⚠？**
`GitHub` 未登录时每小时只有 60 次配额，`Semantic Scholar` 会偶发限流。卡片上写的是真实原因，不会伪造数据；过一会儿点「刷新全部」即可。

**流水线 / 自动研究跑到一半关了 DSH？**
重启后状态为 `interrupted`，已完成步骤不会重跑，历史都在。

**换机器要不要重新配？**
要。key 不写进仓库也不随仓库走，只在本机状态文件里。

---

技能库**随插件分发**：`skills-repo/` 一起打包，装好就能检索、就能 `/技能名` 调用，不需要另装引擎。

MIT © 2026 YG · [LICENSE](LICENSE) · 问题与建议走 [Issues](https://github.com/neuralsun/paper-claw/issues) · [English README](README.md)
