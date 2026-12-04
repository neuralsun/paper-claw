# 架构说明

这份文档解释 `paper-claw` 为什么这样分层，以及改代码时哪些边界不能破。

## 1. 插件在 DSH 里的位置

DSH 的插件是 Cordis 插件：导出 `name`、`inject`、`apply(ctx, config)`。本插件只强制依赖 `tools`，另外两个能力按需注入：

```
apply(ctx, rawConfig)
├─ markLoaded(VERSION)                    写入加载时间戳/pid，供面板判断是否运行旧版本
├─ ctx.tools.register(tool) × 12          模型侧工具
├─ skillLinks.syncSkillLinks(config)      每一条技能各建一条链接到 ~/.dsh/skills
├─ ctx.inject(['skills'], …)              同一份技能再注册成原生 provider（注得到就注）
└─ ctx.inject(['connection'], …)          面板 HTTP 端点，走 DSH 自己的鉴权通道
```

技能暴露走两条路，哪条在目标宿主里可靠就以哪条为准：

1. **harness 技能目录（主路径）**。`lib/skill-links.js` 在 `~/.dsh/skills` 下给每个技能建一条 junction 指向 `skills-repo/.../<name>`，并写一份 `.paper-claw-skills.json` 记录「这些链接是本插件建的」。DSH 自带的 `skill-filesystem` provider 本来就在监听这个目录，所以插件一加载技能就进目录，连重启都不需要；技能里的 `references/`、`scripts/`、`assets/` 相对路径仍然指向原目录，不复制、不改写。重复同步是幂等的，只替换/删除清单里属于本插件的链接，用户自己放进去的技能目录既不会被覆盖也不会被删；`uninstall.ps1` 按清单逐条删。
2. **原生 provider（可选路径）**。`lib/skills-provider.js` 仍然实现 DSH 的 provider 契约（`list`/`get`，rank 600），能在 profile 级插件里拿到 `skills` 服务时就直接注册。实测某些 composition 下 profile 插件 `ctx.inject(['skills'], …)` 的 fiber 等不到服务就绪（服务挂在更里层的 scope 上），所以这条路只当锦上添花，不作为唯一依赖。

前端是另一个产物：`client.js` 通过 `window.__ModuleLoader__.load({ id, factory })` 加载，`factory(require)` 里只允许 `require('react')`。注册的插槽：

- `settings.section`（id `paper-claw`）
- `sidebar.right.pane.tab` + `sidebar.right.pane.tab.title` + `sidebarRightTabs`（右侧栏标签：内容 + 标签 chip）
- `conversation.session.header.actions`（会话头部快捷按钮）
- `tool.call.toolview` × 12（每个工具一个卡片视图）

面板外的三处标识都用同一枚矢量图标（`Mark`，与 `icon.svg` 同源）：右侧栏 chip、右栏 doorway 引导卡片（`guide[].icon` 收一个组件，由 `EntryBox` 以 `{size,className}` 渲染）、会话头部按钮。DSH 的设置页导航不提供图标字段，所以那里只有文字。

样式全部写在 `client.js` 的 `CSS` 字符串里（约 33 KB），只用 `currentColor`、半透明边框和 `color-mix()` 推导颜色，因此深色/浅色共用一套 token；`prefers-reduced-motion` 下关掉动效。`test/render-panel.mjs` 从同一份 CSS 与假数据生成静态预览图（`--tab news` 换页、`--dark` 出深色），用来在没有重启 DSH 的情况下检查视觉。

## 2. 五条数据流

**(a) 角色调用链**

```
面板/工具 → models.resolveRole(document, role)
          → chain: [{providerId, kind, baseUrl, apiKey, model}, …]
          → callers.chat({kind, …}) 依次尝试
          → 失败换下一层，全失败返回 {ok:false, error, attempts}
```

链路顺序（每个角色都有两条独立通路）：

1. **角色自带 endpoint**：`role.api = {kind, baseUrl, apiKey, model}`，非空即第一优先，`providerId` 记成 `self:<role>`。这是面板「独立配置」那一栏，四个角色各填各的 Key，互不干扰。
2. **共享 provider**：`role.providerId` 指向 provider 池里的一条，再往下是 `role.fallback[]` 降级链。

`models.js` 是唯一知道「谁绑定到谁」的地方。任何新功能都不该自己读 state 里的 provider，一律走 `readModels` + `resolveRole`。`writeModels` 对角色做**稀疏合并**：只带 providers 的请求不会清掉某个角色的 endpoint 与 Key；前端回传空 Key 或 `sk-a…z123` 形式的掩码一律视为「不修改」。

**(b) 知识库**

`knowledge.indexSkills(root)` 按 `skills-repo/skills.json` 的 mtime 缓存索引；`searchSkills` 先用元数据打分（名字 8、显示名 5、阶段/领域 3、描述 2），再用缓存正文补齐剩余名额（每次 1 分）。中文没有空格，所以 tokenize 会保留整段、展开 2/3 字 n-gram，再过一张领域同义词表（`示意图 → figure/diagram/schematic`），否则中文意图永远打不中英文技能正文。

**(c) 派活**

`worker.startWorkerRun` 立即返回，后台推进并把状态写进 `state.runs`：

- `mode: 'paper-claw'` → `http.callAgent` 发 `/api/agent`（paper-claw 有 CLI、能改文件）
- `mode: 'direct'` → 直连 `worker` 角色，把技能正文与项目上下文（`main.tex`/`outline.md`/`plan.md`…）拼进消息
- `mode: 'auto'` → 先探 3001，通就用第一种，否则第二种

并发上限 2，避免面板把 DSH 自己的任务饿死。

**(d) 科研流水线**

`pipeline.createPipelineEngine` 是插件自己的编排器，**不进程间调用 paper-claw**：每一步都是一次 `resolveRole` + `callers.chat`，技能正文从知识库读，产出写项目目录。

```
start({template, projectPath, goal})
  → job（steps 全部 pending）+ recordPipeline(state)
  → void loop(job)                    // 立即返回 summary，后台推进
      for step of steps:
        gate(job)                     // status==='paused' 时每 250ms 轮询
        runStep → callRole(role) → chat 链
        writeArtifact(projectPath/paper-claw-pipeline/run-<stamp>/NN-id.md)
        persist(job)                  // 每步落盘，断电也有中间态
```

几条硬约束，改代码时不要放松：

- **一步一角色**：模板里每步声明 `role`，链路解析复用 (a)，所以换 provider 不影响流水线定义。
- **角色可缺**：该步链路为空或全部失败 → 该步 `skipped`，链条继续；只有「一步都没产出」才整体 `error`。
- **只写项目内**：产物路径固定 <projectPath>/paper-claw-pipeline/run-<时间戳>/，不接受外部路径；每次运行一个目录，重跑不覆盖历史。
- **单条并发**：`MAX_ACTIVE=1`（外部最多排队到 2），面板与工具共享同一个引擎实例。
- **重启诚实**：`reconcile()` 在 `apply()` 里把残留的 running/queued/paused 改成 `interrupted`，不假装还在跑。
- **取消的粒度**：`cancel` 只 abort 当前 HTTP 调用并停止后续步骤；已完成的步骤产出保留。

测试用 `chatImpl` 注入桩函数（`test/pipeline.mjs`），因此引擎逻辑完全离线可测。

**(e) 论文动态**

`news.js` 只做四件事：抓、归一化、落盘、聚簇。四个源各一个 `fetch`（arXiv Atom、HuggingFace daily papers、GitHub 搜索、Semantic Scholar graph），带 20s 超时与真实 UA。

- **不经模型**：解析是纯字符串/JSON，落到 `<state>/news/news-results-<源>.json`。
- **失败不覆盖**：抓失败时保留上一次成功的 `items`，只把 `ok:false` 与 `error` 写进去，面板据此标 ⚠。这条最容易在重构里被写坏（先清空再写）。
- **聚簇确定性**：标题/摘要/标签的 token 集合做贪心合并（共享 ≥2 个 token 且 Jaccard ≥ 0.16），同输入必得同输出，方便测试与复现。
- **种子带依据**：每条种子都挂 `citations`（标题 + URL + 源），没有依据就不生成。

**(f) 自动研究**

`autoresearch.js` 是 `pipeline` 之上的一层**轮次编排**，不直接调模型：每一轮都是真实流水线任务，所以暂停/取消/降级链/产物落盘全部复用同一套语义。

```
start({projectPath, goal, rounds, template})
  → run（round=0, status=running）+ persist(autoresearch.json)
  → void drive(run)
      for round in 1..rounds:
        job = pipeline.start({goal: round===1 ? goal : goal + 上一轮修正要求})
        while not terminal: sync(run, pipeline.get(job))   // 泳道/时间线/日志镜像
        error → 整轮失败并停；done → 进下一轮
```

几条硬约束：

- **角色即泳道**：`ROLE_LANES` 固定四列，`lanes()` 从当前 job 的 steps 反推出 `idle / running / done / error` 与正在做的那一步，不另存一份状态。
- **日志双源**：流水线日志照搬，编排器自己写的行带 `own:true`，同步时保留并按时间重排——否则「第 2/2 轮启动」会被下一次同步冲掉。
- **即时反馈**：`cancel` 当场把 `status` 改成 `cancelled` 再 abort，不然按钮点完界面还显示 running。
- **重启诚实**：`reconcile()` 把 running/paused 的历史记录标成 `interrupted`，与流水线同一套做法。
- **单实例**：同一时间只允许一次自动研究在跑（`status` 为 running/paused 即视为占用）。

**(g) 进度**

`progress.scanRoots` 先判断 root 自己是项目还是容器，再只看直接子目录（必要时一层深的孙目录）。**不要**改回递归判断：任何项目目录的父亲都会被误判成项目（这个 bug 曾经真的存在，见 `test/smoke.mjs` 里的 `demo-paper` 用例）。

## 3. 状态与密钥

- 主状态文件是 `~/.dsh/paper-claw/state.json`（含 `runs` 与 `pipelines` 两段历史；`pipelines` 保留最近 12 条）（`PAPER_CLAW_STATE_DIR` 可重定向，测试靠它隔离）。
- 两份旁挂数据各自成文件，互不影响：`autoresearch.json`（最近 20 次自动研究，含每轮日志）与 `news/news-results-<源>.json` / `news/news-config.json`（`PAPER_CLAW_NEWS_DATA_DIR` 可重定向）。
- 写入是 `tmp + rename` 原子替换；读取容忍 BOM（PowerShell 的 `Set-Content -Encoding UTF8` 会加 BOM）。
- provider 的 Key 只存在这个文件里：`maskModels` 把 `apiKey` 置空、只给 `sk-a…z123` 提示；保存时**空字符串表示不修改**，避免前端回写把 Key 擦掉。
- 若本机还装了独立运行时（`PAPER_CLAW_HOME`），它的模型 Key 在运行时自己的 `.env` 里，写入前留一份 `.bak` 备份，与本插件状态互不覆盖。
- `wire_api` 固定 `responses`：codex 只认这个值，写错会让运行时起不来。

## 4. 错误语义

面板端点的约定：

| 情况 | 返回 |
| --- | --- |
| 正常 | `200` + 结果 |
| 外部服务不可用 / 模型没绑定 / 调用失败 | `200` + `{ok:false, error}`（面板要展示原因，不该当异常） |
| 参数缺失或非法 | `4xx` |
| 能力被配置关闭（`allowLaunch`） | `403` |
| 未预期异常 | `500` + `{error}` |

模型侧工具相反：失败就抛错，让调用它的模型看到原因。

## 5. 不变式

1. 面板不新增第二条执行路径：要跑东西，要么转给本地运行时的 `/api/agent`，要么统一 `callers.chat`；论文动态只读网络、不产生模型调用。
2. 角色名固定四个（`advisor` / `worker` / `reviewer` / `image`），自动研究的泳道也常量于此；新增的应该是 provider，不是角色。
3. 技能正文来自 `skills-repo/`：插件自带一份（`skills.json` + 每个技能一份 `SKILL.md`），解析顺序是先插件目录、再 `installDir` / `PAPER_CLAW_HOME` / `~` 下的 paper-claw 目录，所以装了引擎就能指向更新的一份。暴露给 DSH 的方式是链接，不是拷贝。
4. 对 `~/.dsh/skills` 的写入只增删 `.paper-claw-skills.json` 清单里属于本插件的条目，用户目录永不覆盖。
5. 任何「缺模型」的路径都必须给出人能读懂的原因（`missing` / `keyless` / `attempts`），不允许静默返回空。
6. 前端不引入构建依赖，所有样式进 `client.js` 的 `CSS` 字符串，靠 `currentColor` 与半透明边框适配明暗主题。
