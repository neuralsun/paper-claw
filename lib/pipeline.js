/**
 * 科研流水线引擎 — 把 paper-claw 的技能库按科研生命周期串成一条可后台运行、
 * 可暂停 / 恢复 / 取消的流水线，全部在本进程内跑，不依赖 paper-claw 的 Electron 界面。
 *
 * 与「单个技能问答」的区别：流水线是有状态的。每一步的产出留在项目目录里，
 * 下一步读上一步的产出，整条链路可以随时叫停、接着跑，面板和模型侧工具看的是
 * 同一份 job 记录。
 *
 * 角色仍然是可换的：检索/规划走 advisor 角色，执行/写作走 worker，质检走 reviewer，
 * 出图走 image。某个角色没配模型不会让整条流水线报废——该步骤记为 skipped，
 * 后面的步骤照常推进（缺出来的那块在产出里明确写「未执行」）。
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { chat, tokenBudgetFor } from './callers.js'
import { readSkill } from './knowledge.js'
import { resolveRole } from './models.js'
import { findPipeline, listPipelines, recordPipeline, rememberProjectRoot } from './state.js'

/** Only one pipeline drives paid model calls at a time; more would just queue. */
const MAX_ACTIVE = 1

/** Jobs kept in memory as live controllers (history itself lives in state.json). */
const LOG_LIMIT = 120

/** Artifacts land here, relative to the project root. Never outside it. */
const ARTIFACT_DIR = 'paper-claw-pipeline'

/**
 * Folder name for one run.
 *
 * Local time, second resolution: a run is a human-facing thing, and two runs in
 * the same second would collide anyway (only one pipeline may run at a time).
 */
export function runDirName(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = [
    now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate()),
    '-',
    pad(now.getHours()), pad(now.getMinutes()), pad(now.getSeconds()),
  ].join('')
  return `run-${stamp}`
}

/** How much of a previous step's output the next step sees. */
const PREVIOUS_OUTPUT_LIMIT = 3_500

/**
 * Completion budget for one step, before the per-model adjustment in
 * `tokenBudgetFor` (reasoning models get a multiple of this).
 */
const STEP_MAX_TOKENS = 6_000

/** Ceiling for the adaptive retry: doubling stops here. */
const STEP_MAX_TOKENS_CEILING = 24_000

/**
 * A step that returns less than this has produced no deliverable. One character
 * rather than a page: the point is to catch the provider returning 200 with an
 * empty body, which used to be recorded as a completed step.
 */
const MIN_OUTPUT_CHARS = 1

/** Below this a finished step is real but thin — worth a warning, not a failure. */
const SHORT_OUTPUT_CHARS = 200

/**
 * One model call inside a step may not exceed this, whatever `config.timeoutMs`
 * says. A slow reasoning model used to be able to hold a step for ten minutes;
 * that budget belongs to the whole run, not to a single attempt.
 */
const STEP_CALL_TIMEOUT_MS = 240_000

/** Automatic retries per step after an empty or failed call. */
const STEP_RETRIES = 1

/** Skill body cap, so three skills cannot blow through a small context window. */
const SKILL_BODY_LIMIT = 6_000

/** Project files worth showing every step, in priority order. */
const CONTEXT_FILES = ['main.tex', 'outline.md', 'plan.md', 'research_brief.json', 'notes.md', 'README.md']

const CONTEXT_BUDGET = 8_000

/**
 * Pipeline templates. `skills` are real paper-claw slugs; missing ones are simply
 * skipped at run time so a trimmed skill library still works.
 */
export const TEMPLATES = [
  {
    key: 'full',
    label: '全流程',
    desc: '文献 → 选题 → 新颖性 → 实验方案 → 写作 → 图表 → 评审，一条链跑到底',
    steps: [
      { id: 'survey', title: '文献调研', role: 'advisor', skills: ['aris-research-lit', 'academic-researcher'], goal: '梳理该方向的关键工作、评测口径和仍未解决的问题，给出可引用的条目清单与检索式。' },
      { id: 'idea', title: '选题成形', role: 'advisor', skills: ['aris-idea-creator', 'aris-idea-discovery'], goal: '基于调研给出 3 个候选选题，每个写清假设、最小可验证实验和预期贡献。' },
      { id: 'novelty', title: '新颖性检查', role: 'reviewer', skills: ['aris-novelty-check'], goal: '逐条挑候选选题的新颖性漏洞：是否已被做过、差异点是否站得住、审稿人会怎么打。' },
      { id: 'experiment', title: '实验方案', role: 'worker', skills: ['aris-experiment-plan', 'aris-ablation-planner'], goal: '把选定的选题拆成可执行的实验：数据集、基线、主实验、消融、指标、算力预算与失败判据。' },
      { id: 'write', title: '初稿写作', role: 'worker', skills: ['aris-paper-write', 'writing-style'], goal: '按 IMRA 结构写出方法、实验与分析段落，标注待补数字与图表位置。' },
      { id: 'figure', title: '图表方案', role: 'worker', skills: ['topconf-figure', 'aris-paper-figure', 'aris-mermaid-diagram'], goal: '列出正文所需图表：每张图画什么、用什么类型、坐标轴与图注怎么写；方法主图按 topconf-figure 的语义合同写清输入—模块—分支—融合—输出。' },
      { id: 'review', title: '审稿与反驳', role: 'reviewer', skills: ['aris-rebuttal'], goal: '按顶会标准给出评分理由、主要缺陷和可直接使用的 rebuttal 草稿。' },
    ],
  },
  {
    key: 'idea',
    label: '选题冲刺',
    desc: '文献 + 选题 + 新颖性，最快拿到一个能立项的题目',
    steps: [
      { id: 'survey', title: '文献调研', role: 'advisor', skills: ['aris-research-lit'], goal: '压缩成 10 条以内的关键工作与差距清单。' },
      { id: 'idea', title: '选题成形', role: 'advisor', skills: ['aris-idea-creator'], goal: '给 3 个候选选题，各写假设、最小实验、风险。' },
      { id: 'novelty', title: '新颖性检查', role: 'reviewer', skills: ['aris-novelty-check'], goal: '排掉站不住的选题，留下 1 个并说明为什么。' },
    ],
  },
  {
    key: 'experiment',
    label: '实验落地',
    desc: '实验方案 + 消融 + 监控口径，直接能排进集群',
    steps: [
      { id: 'plan', title: '实验方案', role: 'worker', skills: ['aris-experiment-plan'], goal: '数据集、基线、主实验、消融、指标、预算、失败判据。' },
      { id: 'ablation', title: '消融设计', role: 'worker', skills: ['aris-ablation-planner'], goal: '每个设计点对应一个消融，写清预期方向与判读方式。' },
      { id: 'monitor', title: '监控与告警', role: 'worker', skills: ['aris-monitor-experiment'], goal: '训练/推理要盯哪些曲线、异常阈值、日志与权重留存策略。' },
    ],
  },
  {
    key: 'paper',
    label: '成稿冲刺',
    desc: '写作 + 图表 + 编译检查，从提纲到可提交 PDF',
    steps: [
      { id: 'write', title: '正文写作', role: 'worker', skills: ['aris-paper-write', 'writing-style'], goal: '按 IMRA 结构补齐正文，保留待填数字的占位标记。' },
      { id: 'figure', title: '图表方案', role: 'worker', skills: ['topconf-figure', 'aris-paper-figure'], goal: '每张图的内容、类型、坐标轴、图注；方法主图给出可编辑的拓扑与标签清单。' },
      { id: 'compile', title: '编译检查', role: 'worker', skills: ['aris-paper-compile'], goal: 'LaTeX 结构、引用、图表引用、常见编译错误逐项核对。' },
    ],
  },
  {
    key: 'review',
    label: '审稿模拟',
    desc: '顶会标准挑错 + rebuttal 草稿 + 证明检查',
    steps: [
      { id: 'review', title: '审稿意见', role: 'reviewer', skills: ['aris-rebuttal'], goal: '给出评分、主要缺陷、可反驳点与不可反驳点。' },
      { id: 'rebuttal', title: '反驳草稿', role: 'reviewer', skills: ['aris-rebuttal', 'writing-style'], goal: '按审稿意见逐条写 rebuttal，先结论后证据。' },
      { id: 'proof', title: '证明检查', role: 'reviewer', skills: ['aris-proof-writer'], goal: '形式化推导是否闭合，假设是否被用到，边界条件是否成立。' },
    ],
  },
  {
    key: 'figure',
    label: '出图专线',
    desc: '方法主图走顶会架构图工作室：语义合同 → 参考风格 → 设计稿 → 原生矢量重建',
    steps: [
      { id: 'figure', title: '图表方案', role: 'worker', skills: ['topconf-figure', 'aris-paper-figure'], goal: '每张图的内容、类型、坐标轴、图注；方法主图给出可编辑的拓扑与标签清单。' },
      { id: 'contract', title: '语义合同', role: 'worker', skills: ['topconf-figure'], goal: '从论文或代码抽出方法主图必须表达的科学内容：输入、核心模块、分支、融合、输出、可训练部分、线型含义与必须出现的标签，写成 figure-contract.md 的要点。' },
      { id: 'style', title: '风格与设计稿', role: 'image', skills: ['topconf-figure'], goal: '提炼视觉语法（拓扑、分组、配色、留白、字号），给出生图设计稿提示词，并列出逐对象重建清单：模块框、张量平面、token、箭头。' },
      { id: 'rebuild', title: '原生矢量重建', role: 'worker', skills: ['topconf-figure'], goal: '按场景 JSON 导出可编辑 PPTX / SVG / 同源 PNG，跑质量门：文字、箭头方向、无依据内容、与参考图的差异。' },
      { id: 'diagram', title: '示意图脚本', role: 'worker', skills: ['aris-mermaid-diagram'], goal: '给出可直接渲染的 mermaid / TikZ 源码。' },
    ],
  },
]

const ROLE_PREAMBLE = {
  advisor: '你是论文的导师（research advisor）：定方向、拆任务、指出硬伤。先给结论，再给理由，最后给可执行的下一步。不写空话，不重复用户已知的信息。',
  worker: '你是执行者（研究生）：按给定方案动手，产出可核对的文本、代码或实验计划。写清楚你假设了什么、缺什么数据、下一步要跑什么。',
  reviewer: '你是顶会审稿人：按 novelty / 实验充分性 / 写作 三条打分并说明理由，直接指出致命缺陷。可以苛刻，但每条批评都要能对上论文里的具体位置。',
  image: '你是论文插图作者：把要表达的结构画成可实现的图形方案，给出尺寸、配色、标注与可渲染源码。',
}

export function templateByKey(key) {
  return TEMPLATES.find((template) => template.key === key) ?? null
}

/** Templates without the internal prompt text, for the panel and tools. */
export function pipelineTemplates() {
  return TEMPLATES.map((template) => ({
    key: template.key,
    label: template.label,
    desc: template.desc,
    steps: template.steps.map((step) => ({ id: step.id, title: step.title, role: step.role, skills: step.skills })),
  }))
}

function readIfExists(path, limit) {
  try {
    if (!existsSync(path)) return ''
    const text = readFileSync(path, 'utf8')
    return text.length > limit ? `${text.slice(0, limit)}\n…（截断）` : text
  } catch {
    return ''
  }
}

function projectContext(projectPath) {
  const blocks = []
  let used = 0
  for (const name of CONTEXT_FILES) {
    const remaining = CONTEXT_BUDGET - used
    if (remaining <= 400) break
    const text = readIfExists(join(projectPath, name), Math.min(remaining, 4_000))
    if (text.length === 0) continue
    blocks.push(`### ${name}\n\`\`\`\n${text}\n\`\`\``)
    used += text.length
  }
  return blocks.join('\n\n')
}

function skillBodies(root, names) {
  const blocks = []
  const missing = []
  for (const name of names ?? []) {
    try {
      const definition = readSkill(root, name)
      const body = definition.content.length > SKILL_BODY_LIMIT
        ? `${definition.content.slice(0, SKILL_BODY_LIMIT)}\n…（技能正文已截断）`
        : definition.content
      blocks.push(`## 技能 ${definition.name}：${definition.displayName}\n${body}`)
    } catch {
      missing.push(name)
    }
  }
  return { text: blocks.join('\n\n'), missing }
}

/**
 * Call one role through its resolution chain.
 *
 * @returns `{ ok, text, link, error, attempts }`
 */
async function callRole(document, roleKey, messages, options) {
  const resolved = resolveRole(document, roleKey)
  const attempts = []
  for (const link of resolved.chain) {
    if (!link.baseUrl || !link.apiKey) {
      attempts.push({ providerId: link.providerId, model: link.model, error: !link.baseUrl ? '缺少 base URL' : '缺少 API Key' })
      continue
    }
    // Budget and deadline are per link, not per step: the fallback model may be a
    // plain one, and a slow model must not spend the whole step's wall clock.
    const maxTokens = tokenBudgetFor(
      link.model,
      options.maxTokens ?? STEP_MAX_TOKENS,
      options.maxTokensCeiling ?? STEP_MAX_TOKENS_CEILING,
    )
    const configured = Number(options.timeoutMs)
    const timeoutMs = Math.min(
      Number.isFinite(configured) && configured > 0 ? configured : STEP_CALL_TIMEOUT_MS,
      options.callTimeoutCap ?? STEP_CALL_TIMEOUT_MS,
    )
    const startedAt = Date.now()
    const result = await options.chatImpl({
      kind: link.kind,
      baseUrl: link.baseUrl,
      apiKey: link.apiKey,
      model: link.model,
      messages,
      temperature: options.temperature ?? 0.35,
      maxTokens,
      timeoutMs,
      signal: options.signal,
    })
    const text = String(result.text ?? '')
    const chars = text.trim().length
    // A 200 with an empty body is a failure, not an answer. Reasoners burn the
    // whole budget in the reasoning channel and then send `finish_reason: length`
    // with nothing in `content`; recording that as "done" is how a pipeline ends
    // up with seven artifacts and 85 bytes in the first one.
    const empty = Boolean(result.ok) && chars < MIN_OUTPUT_CHARS
    attempts.push({
      providerId: link.providerId,
      model: link.model,
      ok: Boolean(result.ok) && !empty,
      status: result.status ?? null,
      error: empty
        ? `空产出${result.finishReason ? `（finish_reason=${result.finishReason}）` : ''}`
        : String(result.error ?? '').slice(0, 200),
      latencyMs: result.latencyMs ?? Date.now() - startedAt,
      chars,
      maxTokens,
      timeoutMs,
      finishReason: String(result.finishReason ?? ''),
      reasoningChars: Number(result.reasoningChars ?? 0),
    })
    if (result.ok && !empty) {
      return {
        ok: true,
        text,
        link,
        error: '',
        attempts,
        finishReason: String(result.finishReason ?? ''),
        reasoningChars: Number(result.reasoningChars ?? 0),
      }
    }
  }
  return {
    ok: false,
    text: '',
    link: resolved.primary,
    attempts,
    error: attempts.length > 0
      ? `模型链全部失败：${attempts.map((item) => `${item.model || item.providerId}:${item.error || (item.status ? `HTTP ${item.status}` : '失败')}`).join(' → ')}`
      : `角色 ${roleKey} 未绑定可用模型`,
  }
}

/**
 * Create the engine. `getConfig` / `getDocument` are read per step so a panel
 * edit (new key, new model) takes effect on the step that has not started yet.
 */
export function createPipelineEngine({ getConfig, getDocument, logger, chatImpl = chat }) {
  /** id -> { job, controller, gate } */
  const live = new Map()

  const log = (job, level, text) => {
    job.log.push({ at: Date.now(), level, text: String(text).slice(0, 500) })
    if (job.log.length > LOG_LIMIT) job.log.splice(0, job.log.length - LOG_LIMIT)
  }

  const persist = (job) => {
    const { controller, ...rest } = job
    try {
      recordPipeline(rest)
    } catch (error) {
      logger?.warn?.(`paper-claw: 流水线状态写入失败：${error?.message ?? error}`)
    }
  }

  const activeCount = () => [...live.values()].filter((entry) => entry.job.status === 'running' || entry.job.status === 'queued').length

  const summaryOf = (job) => {
    const steps = job.steps ?? []
    const done = steps.filter((step) => step.status === 'done').length
    return {
      id: job.id, template: job.template, label: job.label, project: job.project, projectPath: job.projectPath,
      goal: job.goal, status: job.status, createdAt: job.createdAt, startedAt: job.startedAt, finishedAt: job.finishedAt,
      durationMs: job.durationMs, stepIndex: job.stepIndex, steps, log: job.log,
      done, total: steps.length, error: job.error ?? '', output: job.output ?? '',
      runDir: job.runDir ?? '', artifactDir: job.runDir ? `${ARTIFACT_DIR}/${job.runDir}` : ARTIFACT_DIR,
    }
  }

  /** Wait while the job is paused; aborts immediately on cancel. */
  async function gate(job) {
    while (job.status === 'paused') {
      if (job.controller.signal.aborted) return
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }

  function buildMessages(job, step, index) {
    const config = getConfig()
    const { text: skills, missing } = skillBodies(config.root, step.skills)
    const context = projectContext(job.projectPath)
    const previous = job.steps
      .slice(0, index)
      .filter((item) => item.output)
      .map((item) => `### ${item.title}（${item.status}）\n${item.output.slice(0, PREVIOUS_OUTPUT_LIMIT)}`)
      .join('\n\n')

    const system = [
      ROLE_PREAMBLE[step.role] ?? ROLE_PREAMBLE.worker,
      skills,
      missing.length > 0 ? `## 缺失技能\n以下技能不在当前知识库（${missing.join(', ')}），按你自己的判断完成这一步。` : '',
    ].filter(Boolean).join('\n\n')

    const user = [
      `# 任务目标\n${job.goal || '（未指定，按模板默认目标推进）'}`,
      `# 当前步骤\n第 ${index + 1}/${job.steps.length} 步：${step.title}`,
      `## 这一步要交付什么\n${step.goal}`,
      context ? `# 项目现有内容\n${context}` : '',
      previous ? `# 前面步骤的产出\n${previous}` : '',
      '# 输出要求\n直接给可用的内容（结构化 Markdown），不要复述任务，不要写「好的，我来帮你」。结尾用「下一步建议」列 1-3 条。',
    ].filter(Boolean).join('\n\n')

    return [{ role: 'system', content: system }, { role: 'user', content: user }]
  }

  function writeArtifact(job, step, index, text) {
    if (!job.projectPath || !existsSync(job.projectPath)) return ''
    try {
      // One directory per run: `paper-claw-pipeline/NN-step.md` used to be a fixed
      // name, so a second run silently overwrote the first run's evidence. Runs are
      // chronological, so a timestamped folder keeps every run without a registry.
      const runDir = job.runDir && job.runDir.length > 0 ? job.runDir : 'run'
      const dir = join(job.projectPath, ARTIFACT_DIR, runDir)
      mkdirSync(dir, { recursive: true })
      const name = `${String(index + 1).padStart(2, '0')}-${step.id}.md`
      writeFileSync(join(dir, name), `# ${step.title}\n\n> 流水线：${job.label} · 运行：${runDir} · 角色：${step.role} · 模型：${step.model || '未记录'} · ${new Date().toLocaleString('zh-CN')}\n\n${text}\n`, 'utf8')
      return `${ARTIFACT_DIR}/${runDir}/${name}`
    } catch {
      return ''
    }
  }

  /**
   * Re-ask after an unusable answer.
   *
   * The nudge is deliberately blunt: the failures this covers are providers that
   * answer 200 with an empty body, so the retry has to forbid the behaviour that
   * caused it rather than politely repeat the request.
   */
  function retryMessages(messages, reason, budget) {
    return [
      ...messages,
      { role: 'assistant', content: '（上一次调用没有返回正文）' },
      {
        role: 'user',
        content: `上一次调用没有可用的正文产出：${reason}。现在直接输出这一步要交付的 Markdown 正文；不要写思考过程、不要复述任务、不要只给一句总结。预算已提高到 ${budget} token。`,
      },
    ]
  }

  async function runStep(job, step, index) {
    const config = getConfig()
    const document = getDocument()
    step.status = 'running'
    step.startedAt = Date.now()
    step.startedAtWall = new Date().toISOString()
    job.stepIndex = index
    job.status = 'running'
    log(job, 'info', `第 ${index + 1}/${job.steps.length} 步开始：${step.title}（${step.role}）`)
    persist(job)

    const configuredRetries = Number(config.stepRetries)
    const attemptsAllowed = 1 + (Number.isFinite(configuredRetries) && configuredRetries >= 0 ? Math.min(configuredRetries, 3) : STEP_RETRIES)
    let budget = Number(config.stepMaxTokens) > 0 ? Number(config.stepMaxTokens) : STEP_MAX_TOKENS
    let messages = buildMessages(job, step, index)
    const allAttempts = []
    let result = null

    for (let round = 1; round <= attemptsAllowed; round += 1) {
      if (job.controller.signal.aborted) break
      result = await callRole(document, step.role, messages, {
        signal: job.controller.signal,
        timeoutMs: config.stepTimeoutMs ?? config.timeoutMs,
        callTimeoutCap: STEP_CALL_TIMEOUT_MS,
        chatImpl,
        maxTokens: budget,
        maxTokensCeiling: Math.max(budget, STEP_MAX_TOKENS_CEILING),
      })
      for (const item of result.attempts) allAttempts.push({ ...item, round })
      if (result.ok) break
      const unbound = /未绑定可用模型|缺少 base URL|缺少 API Key/.test(result.error ?? '')
      if (unbound || round >= attemptsAllowed || job.controller.signal.aborted) break
      // Empty body with `finish_reason: length` means the budget went somewhere
      // else (usually the reasoning channel); doubling is the only fix that does
      // not require the user to know the model's name.
      const starved = result.attempts.some((item) => item.ok === false && item.chars === 0 && /length/i.test(item.finishReason ?? ''))
      if (starved) budget = Math.min(budget * 2, Math.max(STEP_MAX_TOKENS_CEILING, budget))
      const reason = result.attempts.filter((item) => !item.ok).map((item) => `${item.model}:${item.error}`).join('，') || '未知原因'
      messages = retryMessages(messages, reason, budget)
      log(job, 'warn', `${step.title} 第 ${round} 次尝试不可用（${reason}）${starved ? `· 预算提到 ${budget} token（推理模型按模型能力再折算）` : ''}，重试`)
      persist(job)
    }

    step.durationMs = Date.now() - step.startedAt
    step.retries = Math.max(allAttempts.length - 1, 0)
    // Keep the chain evidence on the step: when a relay rejects one model it is
    // the difference between "配置错了" and "这个模型那家中转跑不动".
    step.attempts = allAttempts.map((item) => ({
      providerId: item.providerId, model: item.model, ok: Boolean(item.ok),
      status: item.status ?? null, latencyMs: item.latencyMs ?? 0,
      error: item.error ? String(item.error).slice(0, 200) : '',
      chars: Number(item.chars ?? 0), maxTokens: item.maxTokens ?? null, timeoutMs: item.timeoutMs ?? null,
      finishReason: item.finishReason ?? '', reasoningChars: Number(item.reasoningChars ?? 0), round: item.round ?? 1,
    }))
    if (result?.ok) {
      step.status = 'done'
      step.output = result.text.slice(0, 12_000)
      step.model = result.link?.model ?? ''
      step.provider = result.link?.providerId ?? ''
      step.artifactId = ''
      step.artifact = writeArtifact(job, step, index, result.text)
      const fell = allAttempts.filter((item) => !item.ok)
      if (fell.length > 0) log(job, 'warn', `降级到 ${step.model}（前 ${fell.length} 次调用失败：${fell.map((item) => `${item.model}:${item.error ?? item.status}`).join('，')}）`)
      if (result.text.trim().length < SHORT_OUTPUT_CHARS) log(job, 'warn', `${step.title} 只有 ${result.text.trim().length} 字符，内容可能不完整`)
      log(job, 'ok', `${step.title} 完成 · ${result.link?.model ?? ''} · ${Math.round(step.durationMs / 1000)}s${step.artifact ? ` · ${step.artifact}` : ''}`)
    } else {
      const unbound = /未绑定可用模型|缺少 base URL|缺少 API Key/.test(result?.error ?? '')
      const emptyOnly = allAttempts.length > 0 && allAttempts.every((item) => /空产出/.test(item.error ?? ''))
      step.status = unbound ? 'skipped' : 'error'
      step.error = emptyOnly
        ? `模型返回空内容（${allAttempts.map((item) => `${item.model}:${item.finishReason || 'no finish_reason'}/${item.maxTokens ?? '?'} token/${item.reasoningChars} reasoning 字符`).join('，')}）：正文被中转吞掉或推理吃光了预算`
        : (result?.error ?? '未知错误')
      log(job, unbound ? 'warn' : 'error', `${step.title} 未完成：${step.error}`)
    }
    persist(job)
    return Boolean(result?.ok)
  }

  async function loop(job) {
    job.startedAt = Date.now()
    job.status = 'running'
    persist(job)
    try {
      for (let index = 0; index < job.steps.length; index += 1) {
        const step = job.steps[index]
        if (job.controller.signal.aborted) break
        await gate(job)
        if (job.controller.signal.aborted || job.cancelRequested) break
        const ok = await runStep(job, step, index)
        if (!ok && step.status === 'error') {
          job.status = 'error'
          job.error = `${step.title}：${step.error}`
          break
        }
      }
      if (job.controller.signal.aborted || job.cancelRequested) {
        job.status = 'cancelled'
        for (const step of job.steps) if (step.status === 'running' || step.status === 'pending') step.status = 'cancelled'
        log(job, 'warn', '流水线已取消')
      } else if (job.status !== 'error') {
        const done = job.steps.filter((step) => step.status === 'done').length
        if (done === 0) {
          job.status = 'error'
          job.error = '没有任何步骤产出：先在面板「模型编队」给 advisor / worker 绑一个可用模型'
          log(job, 'error', job.error)
        } else {
          job.status = 'done'
          log(job, 'ok', `流水线完成：${done}/${job.steps.length} 步产出`)
        }
      }
    } catch (error) {
      if (job.controller.signal.aborted) {
        job.status = 'cancelled'
      } else {
        job.status = 'error'
        job.error = error?.message ?? String(error)
        log(job, 'error', `流水线中断：${job.error}`)
      }
    } finally {
      job.finishedAt = Date.now()
      job.durationMs = job.finishedAt - job.startedAt
      job.output = job.steps.filter((step) => step.output).map((step) => `## ${step.title}\n${step.output}`).join('\n\n').slice(-20_000)
      persist(job)
      live.delete(job.id)
      logger?.info?.(`paper-claw: 流水线 ${job.label} ${job.status}（${job.steps.filter((s) => s.status === 'done').length}/${job.steps.length}）`)
    }
  }

  function start({ template, projectPath, goal }) {
    const definition = templateByKey(template ?? 'full')
    if (!definition) throw Object.assign(new Error(`没有这条流水线：${template}`), { status: 400 })
    const path = typeof projectPath === 'string' ? projectPath.trim() : ''
    if (path.length === 0) throw Object.assign(new Error('需要 projectPath：流水线把每步产出写进这个项目目录'), { status: 400 })
    if (!existsSync(path)) throw Object.assign(new Error(`项目目录不存在：${path}`), { status: 400 })
    if (activeCount() >= MAX_ACTIVE + 1) throw Object.assign(new Error('已有流水线在跑，先等它结束或取消'), { status: 429 })

    const job = {
      id: randomUUID(),
      template: definition.key,
      label: definition.label,
      project: path.split(/[\\/]/).filter(Boolean).pop() ?? path,
      projectPath: path,
      goal: typeof goal === 'string' ? goal.trim() : '',
      status: 'queued',
      createdAt: Date.now(),
      startedAt: 0,
      finishedAt: 0,
      durationMs: 0,
      stepIndex: 0,
      error: '',
      output: '',
      runDir: runDirName(),
      log: [],
      steps: definition.steps.map((step) => ({
        id: step.id, title: step.title, role: step.role, skills: step.skills, goal: step.goal,
        status: 'pending', startedAt: 0, durationMs: 0, output: '', error: '', artifact: '', model: '', provider: '', retries: 0, attempts: [],
      })),
      controller: new AbortController(),
      cancelRequested: false,
    }
    rememberProjectRoot(path)
    log(job, 'info', `流水线「${definition.label}」已创建 · ${definition.steps.length} 步 · 项目 ${job.project}`)
    log(job, 'info', `产出目录：${ARTIFACT_DIR}/${job.runDir}/（每次运行一个目录，不覆盖上一跑）`)
    live.set(job.id, { job })
    persist(job)
    void loop(job)
    return summaryOf(job)
  }

  function get(id) {
    const entry = live.get(id)
    if (entry) return summaryOf(entry.job)
    const stored = findPipeline(id)
    return stored ? summaryOf(stored) : null
  }

  function list() {
    const stored = listPipelines().map((job) => summaryOf(job))
    const liveIds = new Set(stored.map((job) => job.id))
    const fresh = [...live.values()].map((entry) => summaryOf(entry.job)).filter((job) => !liveIds.has(job.id))
    return [...fresh, ...stored]
  }

  function act(id, action) {
    const entry = live.get(id)
    if (!entry) {
      const stored = findPipeline(id)
      if (!stored) throw Object.assign(new Error(`没有这条流水线：${id}`), { status: 404 })
      if (action === 'cancel' && ['queued', 'running', 'paused'].includes(stored.status)) {
        const cancelled = { ...stored, status: 'cancelled', finishedAt: Date.now() }
        recordPipeline(cancelled)
        return summaryOf(cancelled)
      }
      throw Object.assign(new Error(`流水线已结束（${stored.status}），只能查看历史，不能再 ${action}`), { status: 409 })
    }
    const { job } = entry
    if (action === 'pause') {
      if (job.status !== 'running') throw Object.assign(new Error('只有在跑的流水线能暂停'), { status: 409 })
      job.status = 'paused'
      log(job, 'info', '已暂停，当前步骤跑完后停下')
      persist(job)
    } else if (action === 'resume') {
      if (job.status !== 'paused') throw Object.assign(new Error('这条流水线没有暂停'), { status: 409 })
      job.status = 'running'
      log(job, 'info', '已恢复')
      persist(job)
    } else if (action === 'cancel') {
      job.cancelRequested = true
      job.controller.abort()
      log(job, 'warn', '已请求取消')
      persist(job)
    } else {
      throw Object.assign(new Error(`不认识的动作：${action}`), { status: 400 })
    }
    return summaryOf(job)
  }

  /** A process restart leaves no controller: mark those jobs honestly. */
  function reconcile() {
    let changed = 0
    for (const job of listPipelines()) {
      if (job.status === 'running' || job.status === 'queued' || job.status === 'paused') {
        recordPipeline({ ...job, status: 'interrupted', error: 'DSH 重启，流水线中断' })
        changed += 1
      }
    }
    return changed
  }

  return { templates: pipelineTemplates, start, get, list, act, reconcile, activeCount }
}
