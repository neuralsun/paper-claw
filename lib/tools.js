/**
 * Model-facing dr-claw tools.
 *
 * Read-only tools (`status`, `skills`, `skill`, `progress`) are concurrency
 * safe; `ask` forwards one instruction to a running dr-claw agent; `launch`
 * starts the packaged app and stays off unless `allowLaunch` is true.
 *
 * The tool set is built against a config getter, not a frozen config, so the
 * panel's saved settings take effect without restarting DSH.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { hasSkillManifest, readCodexConfig, readDrClawEnv, resolveRoot } from './config.js'
import { callAgent, probeServer, waitForServer } from './http.js'
import { generateImage, probeProvider as _probeProvider } from './callers.js'
import { catalogDigest, catalogStages, readSkill, searchSkills } from './knowledge.js'
import { readModels, resolveAll, roleHealth } from './models.js'
import { planProject, reviewProject } from './advisor.js'
import { saveGeneratedImage } from './worker.js'
import { defaultRoots, scanProject, scanRoots } from './progress.js'
import { findSkill, loadSkills, renderSkillContent } from './skills.js'
import { loadState, recordToolUse, rememberProjectRoot } from './state.js'

const PROVIDERS = ['codex', 'claude', 'cursor', 'gemini', 'openrouter', 'local', 'nano']

function text(value) {
  return [{ type: 'text', text: value }]
}

/** Resolve everything a tool needs, lazily, once per call. */
function facts(config) {
  const root = resolveRoot(config)
  const env = readDrClawEnv(root)
  const port = Number(config.port) || Number(env.get('PORT')) || 3001
  const codex = readCodexConfig(root)
  const envKeyName = codex.envKey || 'SCOSINE_API_KEY'
  const modelKey = env.get(envKeyName) ?? env.get('SCOSINE_API_KEY') ?? ''
  return { root, env, port, codex, envKeyName, modelKey }
}

/** App-level key: environment first, then the panel's saved value. */
export function resolveApiKey(config) {
  const fromEnv = (process.env[config.apiKeyEnv] ?? '').trim()
  if (fromEnv.length > 0) return fromEnv
  return (loadState().apiKey ?? '').trim()
}

/**
 * 顶会方法主图的硬约束，取自内置 topconf-figure 技能的核心条目。
 * 出图时拼进 prompt：技能负责画法与验收，image 角色只负责设计稿。
 */
export const FIGURE_CONSTRAINTS = [
  '【顶会方法主图约束】',
  '1. 科学内容只能来自论文、代码或用户明确说明：不虚构层、分支、损失、维度、指标数字。',
  '2. 一张图讲一条主线：输入 → 核心模块 → 分支 → 融合 → 输出，箭头方向必须成立。',
  '3. 每个容器都有明确含义，不要一排空的彩色方框；机制需要放大就放大。',
  '4. 配色与线型承载语义（可训练/冻结、数据流/梯度流、主路径/旁路），并在图例中说明。',
  '5. 字重在论文打印尺寸下可读；标签沿用论文语言，缩写首次出现要有全称。',
  '6. 默认不加总标题与图注；模块标签与图例保留。',
  '7. 这一版是设计稿：终稿要用原生矢量对象重建（可编辑 PPTX / SVG / 同源 PNG），不把位图包装成矢量。',
].join('\n')

export function createTools(getConfig, options = {}) {
  /** Optional pipeline engine; tools still work without it (older host build). */
  const pipeline = options.pipeline ?? null

  const statusTool = {
    name: 'paper_claw_status',
    description:
      'Report dr-claw readiness for this machine: install root, local service reachability, configured model mapping, whether the model API key is filled, packaged skill counts and stages, and whether the app-level API key is available. Read-only.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    isConcurrencySafe: () => true,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(_args = {}, exec) {
      recordToolUse('paper_claw_status')
      const config = getConfig()
      const { root, port, codex, envKeyName, modelKey } = facts(config)
      const probe = await probeServer(port, exec, 4_000)
      const { total, stages } = loadSkills(root)
      const apiKey = resolveApiKey(config)
      const lines = [
        `dr-claw 根目录：${root ?? '未找到'}`,
        `技能清单：${hasSkillManifest(root) ? `${total} 个` : '缺失 skills-repo/skills.json'}`,
        `服务端口 ${port}：${probe.up ? `在线（${probe.latencyMs} ms）` : `离线${probe.error ? `（${probe.error}）` : ''}`}`,
        `模型映射：${codex.model || '未配置'} ← ${codex.provider || '未配置'}${codex.baseUrl ? ` @ ${codex.baseUrl}` : ''}`,
        `模型 Key（${envKeyName}）：${modelKey.length > 0 ? `已填写 ${modelKey.slice(0, 4)}…${modelKey.slice(-4)}` : '未填写'}`,
        `应用 API Key：${apiKey.length > 0 ? '已配置' : `未配置（面板可填，或用环境变量 ${config.apiKeyEnv}）`}`,
        `技能注册：${config.exposeSkills ? '开启' : '关闭'}；启动工具：${config.allowLaunch ? '开启' : '关闭'}`,
        `主要阶段：${stages.slice(0, 12).join(' / ') || '无'}`,
      ]
      return {
        root: root ?? null,
        port,
        server: probe,
        model: { model: codex.model, provider: codex.provider, baseUrl: codex.baseUrl, keyName: envKeyName, keyFilled: modelKey.length > 0 },
        apiKeyConfigured: apiKey.length > 0,
        skills: { total, stages },
        rendered: lines.join('\n'),
      }
    },
  }

  const skillsTool = {
    name: 'paper_claw_skills',
    description:
      'List or search the skills bundled with dr-claw (调研Idea实验写作评审全流程 + 训练推理评估框架). Read-only; returns slug, dr-claw name, stage and one-line description. Use paper_claw_skill to load one skill body.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Case-insensitive substring over name, display name and description; omit to list everything.' },
        stage: { type: 'string', description: 'Exact stage filter, e.g. 论文撰写 / 实验开发 / 调研.' },
        limit: { type: 'integer', description: 'Maximum rows to return (default 40, max 200).' },
      },
    },
    isConcurrencySafe: () => true,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}) {
      recordToolUse('paper_claw_skills')
      const config = getConfig()
      const { root } = facts(config)
      const { skills, total } = loadSkills(root)
      const limit = Math.min(Math.max(Number(args.limit) || 40, 1), 200)
      const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
      const stage = typeof args.stage === 'string' ? args.stage.trim() : ''
      const matched = skills.filter((skill) => {
        if (stage.length > 0 && skill.stage !== stage && skill.stageLabel !== stage) return false
        if (query.length === 0) return true
        return (
          skill.name.includes(query) ||
          skill.drClawName.toLowerCase().includes(query) ||
          skill.displayName.toLowerCase().includes(query) ||
          skill.description.toLowerCase().includes(query)
        )
      })
      const shown = matched.slice(0, limit)
      const header = `dr-claw 技能 ${matched.length}/${total} 匹配${query ? `（关键词 "${query}"）` : ''}${stage ? `（阶段 ${stage}）` : ''}`
      const lines = shown.map((skill) => `- ${skill.name}${skill.stage ? ` [${skill.stage}]` : ''} — ${skill.description}`)
      const footer = matched.length > shown.length ? `\n…还有 ${matched.length - shown.length} 条，用 query/stage 缩小范围或调大 limit。` : ''
      return {
        total,
        matched: matched.length,
        returned: shown.length,
        skills: shown.map(({ name, drClawName, displayName, stage: skillStage, description, path }) => ({
          name,
          drClawName,
          displayName,
          stage: skillStage,
          description,
          path,
        })),
        rendered: [header, ...lines].join('\n') + footer,
      }
    },
  }

  const skillTool = {
    name: 'paper_claw_skill',
    description:
      'Load the full instruction body of one dr-claw skill (its SKILL.md) so you can follow that workflow yourself. Read-only; accepts the DSH slug, the dr-claw name or the display name.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', required: true, description: 'Skill identifier, e.g. aris-paper-write or 学术研究助手.' },
      },
    },
    isConcurrencySafe: () => true,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.content) },
    async execute(args = {}) {
      recordToolUse('paper_claw_skill')
      const config = getConfig()
      const { root } = facts(config)
      const { skills, total } = loadSkills(root)
      const skill = findSkill(skills, args.name)
      if (!skill) {
        const names = skills.slice(0, 12).map((item) => item.name).join(', ')
        throw new Error(`dr-claw skill "${args.name}" not found among ${total} skills. Examples: ${names}`)
      }
      const content = renderSkillContent(skill, root)
      return { name: skill.name, drClawName: skill.drClawName, stage: skill.stage, path: skill.path, content }
    },
  }

  const progressTool = {
    name: 'paper_claw_progress',
    description:
      'Report paper-writing progress for dr-claw projects: scans the watched project roots for LaTeX/PDF/bibliography/review artifacts and returns a milestone checklist with per-project percentages. Read-only; use `root` to scan one specific directory instead.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        root: { type: 'string', description: 'Optional single directory to scan instead of the watched roots.' },
      },
    },
    isConcurrencySafe: () => true,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}) {
      recordToolUse('paper_claw_progress')
      const config = getConfig()
      const { root: drRoot } = facts(config)
      const state = loadState()
      const roots = args.root ? [String(args.root)] : state.projectRoots.length > 0 ? state.projectRoots : defaultRoots(config, drRoot)
      const scanned = scanRoots(roots)
      const projects = scanned.flatMap((entry) => entry.projects)
      const lines = []
      if (roots.length === 0) lines.push('还没有监控任何项目目录：在插件面板里添加，或调用本工具时传 root。')
      for (const entry of scanned) {
        if (!entry.exists) {
          lines.push(`✗ ${entry.root}（目录不存在）`)
          continue
        }
        if (entry.projects.length === 0) lines.push(`· ${entry.root}（未发现 .tex/.bib 项目）`)
        for (const project of entry.projects) {
          const done = project.milestones.filter((item) => item.done).map((item) => item.label)
          lines.push(`${project.name} — ${project.progress}%｜章节 ${project.detail.sections}·图 ${project.detail.figures}·引用 ${project.detail.bibEntries}｜已完成：${done.join('、') || '无'}`)
        }
      }
      return {
        roots,
        projects: projects.map((project) => ({
          name: project.name,
          path: project.path,
          progress: project.progress,
          milestones: project.milestones,
          detail: project.detail,
          pdf: project.pdf,
          updatedAt: project.updatedAt,
        })),
        rendered: lines.join('\n'),
      }
    },
  }

  const askTool = {
    name: 'paper_claw_ask',
    description:
      'Send one instruction to a running dr-claw agent on this machine (POST /api/agent) and return its answer. Requires the app-level API key from dr-claw\'s own "API Keys" page, configured in the plugin panel or the configured environment variable. Use for dr-claw-only workflows: running its skill pipelines end to end, or work inside its own workspace.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        message: { type: 'string', required: true, description: 'Instruction for the dr-claw agent.' },
        projectPath: { type: 'string', description: 'Workspace directory dr-claw may read/modify. Defaults to the session working directory.' },
        provider: { type: 'string', description: `Model channel: ${PROVIDERS.join(' | ')}. Defaults to config.defaultProvider.` },
        model: { type: 'string', description: 'Optional model name override for that channel.' },
        timeoutMs: { type: 'integer', description: 'Wall-clock limit for this call (default uses config.timeoutMs).' },
      },
    },
    isConcurrencySafe: () => false,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}, exec) {
      recordToolUse('paper_claw_ask')
      const config = getConfig()
      const { root, port } = facts(config)
      const apiKey = resolveApiKey(config)
      if (apiKey.length === 0) {
        throw new Error(
          `paper_claw_ask 需要应用级 API Key：在 DSH 设置 → dr-claw 面板里填写并保存，或设置环境变量 ${config.apiKeyEnv} 后重启 DSH。Key 在 dr-claw 界面「API Keys」页创建。`,
        )
      }
      const provider = typeof args.provider === 'string' && args.provider.length > 0 ? args.provider : config.defaultProvider
      if (!PROVIDERS.includes(provider)) throw new Error(`provider must be one of ${PROVIDERS.join(', ')}`)
      const message = typeof args.message === 'string' ? args.message.trim() : ''
      if (message.length === 0) throw new Error('message must be a non-empty string')
      const probe = await probeServer(port, exec, 3_000)
      if (!probe.up) {
        throw new Error(
          `dr-claw 服务未在 127.0.0.1:${port} 响应。先启动它（启动.bat 或面板上的启动按钮），确认 app\\dr-claw\\.env 的 PORT。${root ? '' : ' 当前未找到 dr-claw 目录，请在面板里填写安装目录。'}`,
        )
      }
      const timeoutMs = Number(args.timeoutMs) > 0 ? Number(args.timeoutMs) : config.timeoutMs
      const result = await callAgent(
        {
          port,
          apiKey,
          message,
          projectPath: typeof args.projectPath === 'string' ? args.projectPath.trim() : '',
          provider,
          model: typeof args.model === 'string' ? args.model : undefined,
          timeoutMs,
        },
        exec,
      )
      if (!result.ok) {
        const hint = result.status === 401 || result.status === 403 ? ' API Key 被拒绝：确认它是 dr-claw 界面里创建的应用级 Key。' : ''
        throw new Error(`dr-claw /api/agent 调用失败（HTTP ${result.status}）：${result.error}。${hint}`)
      }
      if (typeof args.projectPath === 'string' && args.projectPath.trim().length > 0) rememberProjectRoot(args.projectPath.trim())
      const body = result.text.trim()
      return {
        provider,
        status: result.status,
        chars: body.length,
        answer: body,
        rendered: body.length > 0 ? body : '（dr-claw 返回空内容，检查其模型 Key 与额度）',
      }
    },
  }

  const launchTool = {
    name: 'paper_claw_launch',
    description:
      'Start the packaged dr-claw app (启动.bat) and wait until its local service answers, then return the port and latency. Off unless allowLaunch is true. Only use when the user asks to open or start dr-claw.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { waitMs: { type: 'integer', description: 'How long to wait for the service to come up (default 60000).' } },
    },
    isConcurrencySafe: () => false,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}, exec) {
      recordToolUse('paper_claw_launch')
      const config = getConfig()
      if (!config.allowLaunch) throw new Error('paper_claw_launch 被配置关闭：在面板设置里打开「允许启动」并保存')
      const { root, port } = facts(config)
      if (!root) throw new Error('未找到 dr-claw 目录：在面板设置里填写安装目录')
      const already = await probeServer(port, exec, 3_000)
      if (already.up) return { launched: false, port, up: true, rendered: `dr-claw 已在 127.0.0.1:${port} 运行（${already.latencyMs} ms），无需启动。` }
      const launcher = join(root, '启动.bat')
      if (!existsSync(launcher)) throw new Error(`未找到启动脚本：${launcher}`)
      const child = spawn('cmd.exe', ['/c', 'start', '', launcher], { cwd: root, detached: true, stdio: 'ignore', windowsHide: true })
      child.unref()
      const waitMs = Number(args.waitMs) > 0 ? Number(args.waitMs) : 60_000
      const probe = await waitForServer(port, waitMs, exec)
      return {
        launched: true,
        pid: child.pid ?? null,
        port,
        up: probe.up,
        latencyMs: probe.latencyMs ?? null,
        rendered: probe.up
          ? `已启动 dr-claw（端口 ${port}，${probe.latencyMs} ms 内响应）。`
          : `已执行启动脚本，但端口 ${port} 在 ${Math.round(waitMs / 1000)}s 内未响应；看 logs 目录并确认 .env 里的 PORT。`,
      }
    },
  }

  const knowledgeTool = {
    name: 'paper_claw_knowledge',
    description:
      'Search or read this plugin\'s own skill knowledge base (all bundled dr-claw skills, indexed locally). Any model can use it: `action=search` ranks skills for an intent, `action=read` returns one SKILL.md body, `action=stages` lists the catalog by lifecycle stage. Read-only and works even when the dr-claw app is offline.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', description: 'search (default) | read | stages' },
        query: { type: 'string', description: 'Intent or keyword for search, e.g. 画论文示意图 / rebuttal.' },
        name: { type: 'string', description: 'Skill slug for action=read, e.g. aris-paper-write.' },
        limit: { type: 'integer', description: 'Max rows for search (default 10).' },
      },
    },
    isConcurrencySafe: () => true,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}) {
      recordToolUse('paper_claw_knowledge')
      const { root } = facts(getConfig())
      const action = typeof args.action === 'string' ? args.action.trim() : 'search'
      if (action === 'read') {
        const skill = readSkill(root, String(args.name ?? '').trim())
        return { ...skill, rendered: skill.content }
      }
      if (action === 'stages') {
        const stages = catalogStages(root)
        const lines = stages.map((stage) => `## ${stage.stage}${stage.hint ? `（${stage.hint}）` : ''}\n${stage.skills.map((skill) => `- ${skill.name}`).join('\n')}`)
        return { stages, rendered: lines.join('\n\n') }
      }
      const result = searchSkills(root, String(args.query ?? ''), { limit: args.limit })
      const lines = result.skills.map((skill) => `- ${skill.name} [${skill.stage || '—'}] score=${skill.score} — ${skill.description}`)
      return {
        ...result,
        rendered: `知识库 ${result.total} 个技能，匹配 ${result.matched}（query="${result.query}"）\n${lines.join('\n') || '（无匹配，换关键词或 action=stages 浏览全量）'}`,
      }
    },
  }

  const advisorTool = {
    name: 'paper_claw_advisor',
    description:
      'Ask the configured advisor model to judge a paper project (`action=review`) or break a goal into dispatchable steps (`action=plan`). Returns verdict, corrections, risks and next actions with the skill each step should use. Read-only; it does not execute the plan.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', description: 'review (default) | plan' },
        projectPath: { type: 'string', description: 'Paper project directory to judge.' },
        goal: { type: 'string', description: 'For action=plan: what should be achieved.' },
        extra: { type: 'string', description: 'Extra instruction for the advisor.' },
      },
    },
    isConcurrencySafe: () => false,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}, exec) {
      recordToolUse('paper_claw_advisor')
      const config = getConfig()
      const { root, codex } = facts(config)
      const document = readModels({ baseUrl: codex.baseUrl ?? '', apiKey: '', model: codex.model ?? '' })
      const health = roleHealth(document)
      if (!health.rows.find((row) => row.key === 'advisor')?.ready) {
        throw new Error(`导师角色还没有可用模型（${health.rows.find((row) => row.key === 'advisor')?.missing ?? '未绑定'}）：在 DSH 的 dr-claw 面板「模型编队」里绑定。`)
      }
      const projectPath = typeof args.projectPath === 'string' ? args.projectPath.trim() : ''
      const project = projectPath.length > 0 ? scanProject(projectPath) : null
      const action = typeof args.action === 'string' ? args.action.trim() : 'review'
      if (action === 'plan') {
        const plan = await planProject({ document, project, goal: String(args.goal ?? '').trim(), digest: catalogDigest(root, { limit: 60 }).text, signal: exec?.signal })
        const lines = [`方案：${plan.summary || '（无摘要）'}`, ...plan.steps.map((step, index) => `${index + 1}. ${step.title}${step.skill ? ` [${step.skill}]` : ''} — ${step.doneWhen || step.prompt.slice(0, 80)}`)]
        return { plan, rendered: plan.ok ? lines.join('\n') : `导师未能给出方案：${plan.error}` }
      }
      const review = await reviewProject({
        document, project,
        runs: loadState().runs.filter((run) => !projectPath || run.projectPath === projectPath),
        digest: catalogDigest(root, { limit: 60 }).text,
        extra: String(args.extra ?? '').trim(),
        signal: exec?.signal,
      })
      const lines = [
        `结论：${review.verdict}${review.score !== null ? `（${review.score}/100）` : ''}`,
        review.corrections.length > 0 ? `硬伤：${review.corrections.map((item) => `${item.problem} → ${item.fix}`).join('；')}` : '硬伤：无',
        review.nextActions.length > 0 ? `下一步：${review.nextActions.map((item) => `${item.title}${item.skill ? ` [${item.skill}]` : ''}`).join(' / ')}` : '下一步：无',
      ]
      if (!review.ok) lines.push(`调用失败：${review.error}`)
      return { review, rendered: lines.join('\n') }
    },
  }

  const imageTool = {
    name: 'paper_claw_image',
    description:
      'Generate a paper figure/schematic with the configured image role (GPT image family or Gemini image), optionally saving it into the project\'s figures/ directory and returning the file path. Prompt should follow the advisor/worker intent.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        prompt: { type: 'string', description: 'Image prompt, e.g. 论文架构示意图，四个模块，矢量风格，白色背景.' },
        size: { type: 'string', description: 'Requested size, default 1024x1024.' },
        projectPath: { type: 'string', description: 'Project directory; when set with save=true the PNG lands in figures/.' },
        save: { type: 'boolean', description: 'Write the image into the project (default false = only preview data URL).' },
        name: { type: 'string', description: 'Optional file stem for the saved image.' },
      },
    },
    isConcurrencySafe: () => false,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}) {
      recordToolUse('paper_claw_image')
      const config = getConfig()
      const { root, codex } = facts(config)
      const document = readModels({ baseUrl: codex.baseUrl ?? '', apiKey: '', model: codex.model ?? '' })
      const link = resolveAll(document).image.chain.find((item) => item.baseUrl && item.apiKey)
      if (!link) throw new Error('画图角色没有可用模型：在 dr-claw 面板「模型编队」把 image 角色指到一个出图模型。')
      const rawPrompt = String(args.prompt ?? '').trim()
            if (rawPrompt.length === 0) throw new Error('prompt 不能为空')
            // 方法主图按内置 topconf-figure 技能：技能定画法与验收，image 角色只负责设计稿。
            const figureSkill = loadSkills(root).skills.find((skill) => skill.name === 'topconf-figure')
            const prompt = figureSkill ? `${rawPrompt}\n\n${FIGURE_CONSTRAINTS}` : rawPrompt
      const result = await generateImage({
        kind: link.kind, baseUrl: link.baseUrl, apiKey: link.apiKey, model: link.model,
        prompt, size: String(args.size ?? '1024x1024'), timeoutMs: 420_000,
      })
      if (!result.ok) throw new Error(`出图失败：${result.error}`)
      let saved = []
      if (args.save === true && typeof args.projectPath === 'string' && args.projectPath.trim().length > 0) {
        saved = result.images.map((image, index) => saveGeneratedImage(args.projectPath.trim(), image, String(args.name ?? `panel-fig-${Date.now()}-${index + 1}`)))
      }
      return {
        model: link.model,
        providerId: link.providerId,
        images: result.images,
        saved,
        skill: figureSkill ? 'topconf-figure' : '',
        skillPath: figureSkill?.path ?? '',
        nextSteps: figureSkill
          ? [
              '这只是生图设计稿：按 topconf-figure 继续原生矢量重建（场景 JSON → 可编辑 PPTX / SVG / 同源 PNG）。',
              '核对科学内容：模块、分支、融合、标签必须来自论文或代码，不补造层、损失或数字。',
              '过质量门：文字正确、箭头方向成立、没有无依据的模块。',
              '完整画法用 paper_claw_skill({ name: "topconf-figure" }) 取技能正文。',
            ]
          : ['技能库未找到 topconf-figure，本次只完成生图。'],
        rendered: `已用 ${link.model} 出图 ${result.images.length} 张${saved.length > 0 ? `，保存到：\n${saved.join('\n')}` : '（未保存）'}${root ? '' : ''}`,
      }
    },
  }

  const pipelineTool = {
    name: 'paper_claw_pipeline',
    description:
      'Run, monitor and control the built-in research pipeline (文献 → 选题 → 新颖性 → 实验 → 写作 → 图表 → 审稿/反驳). The pipeline runs in the background inside DSH: start returns an id immediately, then poll action=status, or pause/resume/cancel it. Use this whenever the user asks to 跑流水线 / 全流程 / 让我盯着这个项目 in one shot (e.g. "@paper-claw 帮我把这个项目走一遍全流程"). Each step calls the bound role model, reads the packaged skill body, and writes its output into <projectPath>/paper-claw-pipeline/.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['start', 'status', 'list', 'pause', 'resume', 'cancel', 'templates'], description: 'start 启动；status 看某条流水线；list 列出；pause/resume/cancel 控制；templates 看模板。' },
        template: { type: 'string', description: 'full | idea | experiment | paper | review | figure，默认 full。' },
        projectPath: { type: 'string', description: 'start 必填：论文项目目录（每步产出写进它的 paper-claw-pipeline/）。' },
        goal: { type: 'string', description: '可选：这次要达成的具体目标，例如「围绕 KV cache 压缩写一篇 workshop 论文」。' },
        id: { type: 'string', description: 'status/pause/resume/cancel 的目标流水线 id。' },
      },
    },
    isConcurrencySafe: () => false,
    output: { schema: { type: 'object' }, render: (_args, value) => text(value.rendered) },
    async execute(args = {}) {
      if (!pipeline) throw new Error('流水线引擎未初始化（插件版本过旧？重装 paper-claw）')
      recordToolUse('paper_claw_pipeline')
      const action = String(args.action ?? 'status')
      const mark = { done: '✓', running: '▶', paused: '‖', pending: '·', error: '✗', skipped: '－', cancelled: '×' }
      const timeline = (job) => job.steps
        .map((step, index) => `${mark[step.status] ?? '·'} ${index + 1}. ${step.title}（${step.role}）${step.status === 'done' ? ` · ${step.model ?? ''}` : step.error ? ` · ${step.error}` : ''}`)
        .join('\n')
      const head = (job) => `流水线 ${job.label}（${job.id.slice(0, 8)}）· ${job.status} · ${job.done}/${job.total} 步 · ${job.project}\n目标：${job.goal || '（模板默认）'}`

      if (action === 'templates') {
        const rows = pipeline.templates().map((template) => `- ${template.key}：${template.label} — ${template.desc}（${template.steps.length} 步）`)
        return { templates: pipeline.templates(), rendered: `可用流水线：\n${rows.join('\n')}` }
      }
      if (action === 'start') {
        const job = pipeline.start({ template: args.template, projectPath: args.projectPath, goal: args.goal })
        return {
          job,
          rendered: `${head(job)}\n\n${timeline(job)}\n\n已在后台运行，用 action=status id=${job.id} 查看进度，或 action=pause/cancel 控制。`,
        }
      }
      if (action === 'list') {
        const jobs = pipeline.list()
        if (jobs.length === 0) return { jobs: [], rendered: '还没有跑过流水线。用 action=start + projectPath 启动一条。' }
        const rows = jobs.map((job) => `- ${job.id.slice(0, 8)} · ${job.label} · ${job.status} · ${job.done}/${job.total} · ${job.project} · ${new Date(job.createdAt).toLocaleString('zh-CN')}`)
        return { jobs, rendered: `流水线历史：\n${rows.join('\n')}` }
      }
      if (['pause', 'resume', 'cancel'].includes(action)) {
        const id = String(args.id ?? '').trim()
        if (!id) throw new Error('需要 id')
        const job = pipeline.act(id, action)
        return { job, rendered: `${head(job)}\n\n${timeline(job)}` }
      }
      const id = String(args.id ?? '').trim()
      if (id) {
        const job = pipeline.get(id)
        if (!job) throw new Error(`没有这条流水线：${id}`)
        const artifacts = job.steps.filter((step) => step.artifact).map((step) => `${step.title} → ${step.artifact}`)
        const tail = job.log.slice(-6).map((line) => `  ${new Date(line.at).toLocaleTimeString('zh-CN')} ${line.text}`)
        return {
          job,
          rendered: `${head(job)}\n\n${timeline(job)}${artifacts.length > 0 ? `\n\n产出：\n${artifacts.map((line) => `- ${line}`).join('\n')}` : ''}${tail.length > 0 ? `\n\n最近日志：\n${tail.join('\n')}` : ''}${job.error ? `\n\n失败原因：${job.error}` : ''}`,
        }
      }
      const jobs = pipeline.list()
      const running = jobs.find((job) => job.status === 'running' || job.status === 'queued' || job.status === 'paused')
      if (!running) return { jobs, rendered: jobs.length > 0 ? `当前没有在跑的流水线。最近一条：${jobs[0].label} · ${jobs[0].status}` : '还没有跑过流水线。' }
      return { jobs, rendered: `${head(running)}\n\n${timeline(running)}` }
    },
  }

  return [statusTool, skillsTool, skillTool, progressTool, knowledgeTool, advisorTool, imageTool, pipelineTool, askTool, launchTool]
}
