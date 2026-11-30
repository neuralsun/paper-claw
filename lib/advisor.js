/**
 * The advisor: a GPT-class model that reads a compact project dossier, then
 * returns a verdict, corrections and a concrete next-step plan.
 *
 * Two shapes are produced here:
 *  - `reviewProject` — "现在这活干得怎么样，下一步干什么" (verdict + actions)
 *  - `planProject`   — "把这个目标拆成可派给研究生的任务" (steps with skills)
 *
 * Both degrade honestly: if JSON parsing fails the raw answer is kept as prose
 * instead of being thrown away, and if the primary binding fails the role's
 * fallback chain is used and recorded.
 */
import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { chat, parseJsonAnswer, tokenBudgetFor } from './callers.js'
import { catalogDigest } from './knowledge.js'
import { resolveRole } from './models.js'
import { patchState, loadState } from './state.js'

const REVIEW_LIMIT = 30
const PLAN_LIMIT = 12

const ADVISOR_SYSTEM = `你是一名资深科研导师（PI），负责监督一名研究生（另一个 AI 模型）推进论文。
你的判断必须服务于"能投中顶会"这一目标：宁可指出硬伤，也不要空泛鼓励。

只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。字段：
{
  "verdict": "一句话结论（20 字以内）",
  "score": 0-100 的整数（论文当前成熟度）,
  "stage": "当前所处阶段（调研/实验/写作/投稿/返修）",
  "strengths": ["最多 3 条真实优势"],
  "corrections": [{"problem": "具体问题", "fix": "怎么改", "severity": "high|medium|low"}],
  "next_actions": [{"title": "任务名（动词开头）", "skill": "要用的技能 slug（从技能清单里选，可空）", "prompt": "给研究生下达的具体指令", "why": "为什么现在做这个"}],
  "risks": ["最多 3 条风险"]
}
next_actions 最多 3 条，必须是可以立刻执行的具体动作。`

/** Turn one project scan + recent runs into a compact prompt dossier. */
export function buildDossier({ project, runs, root, digest, extra }) {
  const lines = []
  lines.push(`# 项目档案：${project?.name ?? '未知'}`)
  lines.push(`路径：${project?.path ?? '未提供'}`)
  if (project) {
    lines.push(`进度：${project.progress}% | 章节 ${project.detail.sections} | 图 ${project.detail.figures} | 引用 ${project.detail.bibEntries} | 正文约 ${project.detail.words} 词 | tex ${project.detail.texFiles} 个`)
    const done = project.milestones.filter((m) => m.done).map((m) => m.label)
    const todo = project.milestones.filter((m) => !m.done).map((m) => m.label)
    lines.push(`已完成里程碑：${done.join('、') || '无'}`)
    lines.push(`未完成里程碑：${todo.join('、') || '无'}`)
    if (project.pdf) lines.push(`最新 PDF：${project.pdf.name}（${Math.round(project.pdf.size / 1024)} KB）`)
    if (project.activity) lines.push(`最近改动：${project.activity.file}（${new Date(project.activity.at).toISOString().slice(0, 16).replace('T', ' ')}）`)
    if (project.reviews > 0) lines.push(`已有评审/修改意见文件：${project.reviews} 个`)
    if (project.tracker) lines.push(`任务追踪文件：${project.tracker}`)
    const reviewFiles = listReviewFiles(project.path)
    if (reviewFiles.length > 0) lines.push(`评审相关文件：${reviewFiles.join('、')}`)
  }
  const recent = (runs ?? []).slice(0, 6)
  if (recent.length > 0) {
    lines.push('', '## 最近由研究生执行的干活动作')
    for (const run of recent) {
      const when = new Date(run.startedAt ?? 0).toISOString().slice(0, 16).replace('T', ' ')
      const head = (run.output ?? '').replace(/\s+/g, ' ').slice(0, 240)
      lines.push(`- [${when}] ${run.skill || '自由指令'} → ${run.status}（${Math.round((run.durationMs ?? 0) / 1000)}s）${run.error ? ` 错误：${run.error.slice(0, 120)}` : ''}`)
      if (head) lines.push(`  产出摘要：${head}`)
    }
  } else {
    lines.push('', '## 最近由研究生执行的干活动作', '（暂无记录：这个项目还没有通过本插件派活）')
  }
  if (digest) {
    lines.push('', '## 可用技能清单（slug: 用途）', digest)
  }
  if (extra) lines.push('', '## 用户补充要求', extra)
  return lines.join('\n')
}

function listReviewFiles(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /review|评审|审稿|修改意见|rebuttal/i.test(entry.name))
      .slice(0, 6)
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

async function callRole(document, roleKey, messages, options = {}) {
  const resolved = resolveRole(document, roleKey === 'reviewer' && !document.roles?.reviewer?.providerId ? 'advisor' : roleKey)
  const attempts = []
  for (const link of resolved.chain) {
    if (!link.baseUrl) {
      attempts.push({ providerId: link.providerId, model: link.model, error: '缺少 base URL' })
      continue
    }
    if (!link.apiKey) {
      attempts.push({ providerId: link.providerId, model: link.model, error: '缺少 API Key' })
      continue
    }
    const result = await chat({
      kind: link.kind, baseUrl: link.baseUrl, apiKey: link.apiKey, model: link.model,
      messages, temperature: options.temperature ?? 0.2,
      maxTokens: tokenBudgetFor(link.model, options.maxTokens ?? 4_096),
      json: options.json ?? true, timeoutMs: options.timeoutMs ?? 240_000, signal: options.signal,
    })
    attempts.push({ providerId: link.providerId, model: link.model, ok: result.ok, status: result.status, error: result.error, latencyMs: result.latencyMs })
    if (result.ok && result.text.trim().length > 0) {
      return { ok: true, ...result, link, attempts, resolved }
    }
  }
  return { ok: false, text: '', error: attempts.length > 0 ? (attempts[attempts.length - 1].error || '所有候选模型都失败') : `角色 ${roleKey} 未绑定可用模型`, attempts, resolved }
}

/** Ask the advisor to judge the project and propose next actions. */
export async function reviewProject({ document, project, runs, digest, extra, signal }) {
  const dossier = buildDossier({ project, runs, digest, extra })
  const result = await callRole(document, 'advisor', [
    { role: 'system', content: ADVISOR_SYSTEM },
    { role: 'user', content: `${dossier}\n\n请按系统提示的 JSON 结构给出判断。` },
  ], { signal })

  const payload = result.ok ? parseJsonAnswer(result.text) : null
  const review = {
    id: randomUUID(),
    at: Date.now(),
    projectPath: project?.path ?? '',
    project: project?.name ?? '',
    ok: result.ok,
    model: result.link?.model ?? '',
    providerId: result.link?.providerId ?? '',
    latencyMs: result.latencyMs ?? 0,
    attempts: result.attempts ?? [],
    verdict: payload?.verdict ?? (result.ok ? '（模型未按 JSON 回答）' : '调用失败'),
    score: Number.isFinite(payload?.score) ? Math.max(0, Math.min(100, payload.score)) : null,
    stage: payload?.stage ?? '',
    strengths: Array.isArray(payload?.strengths) ? payload.strengths.slice(0, 3).map(String) : [],
    corrections: Array.isArray(payload?.corrections)
      ? payload.corrections.slice(0, 6).map((item) => ({ problem: String(item?.problem ?? ''), fix: String(item?.fix ?? ''), severity: String(item?.severity ?? 'medium') }))
      : [],
    nextActions: Array.isArray(payload?.next_actions)
      ? payload.next_actions.slice(0, 3).map((item) => ({ title: String(item?.title ?? ''), skill: String(item?.skill ?? ''), prompt: String(item?.prompt ?? ''), why: String(item?.why ?? '') }))
      : [],
    risks: Array.isArray(payload?.risks) ? payload.risks.slice(0, 3).map(String) : [],
    raw: payload ? '' : (result.text ?? '').slice(0, 4_000),
    error: result.ok ? '' : result.error,
  }
  persist('reviews', review)
  return review
}

/** Ask the advisor to break a goal into dispatchable steps. */
export async function planProject({ document, project, goal, digest, signal }) {
  const dossier = buildDossier({ project, runs: loadState().runs, digest, extra: goal })
  const result = await callRole(document, 'advisor', [
    { role: 'system', content: `你是科研导师。把用户目标拆成可以交给研究生逐条执行的任务。
只输出 JSON：{"summary":"一句话方案","steps":[{"title":"任务名","skill":"技能 slug（可空）","prompt":"给研究生的完整指令","done_when":"完成判据"}]}
steps 最多 6 条，按依赖顺序排列，每条必须能独立执行。` },
    { role: 'user', content: `${dossier}\n\n目标：${goal}\n\n请给出 JSON 方案。` },
  ], { signal })

  const payload = result.ok ? parseJsonAnswer(result.text) : null
  const steps = Array.isArray(payload?.steps)
    ? payload.steps.slice(0, 6).map((step, index) => ({
      id: `${Date.now()}-${index}`,
      title: String(step?.title ?? `步骤 ${index + 1}`),
      skill: String(step?.skill ?? ''),
      prompt: String(step?.prompt ?? ''),
      doneWhen: String(step?.done_when ?? ''),
      status: 'pending',
    }))
    : []
  const plan = {
    id: randomUUID(),
    at: Date.now(),
    projectPath: project?.path ?? '',
    project: project?.name ?? '',
    goal,
    summary: payload?.summary ?? (result.ok ? (result.text ?? '').slice(0, 300) : ''),
    steps,
    ok: result.ok && steps.length > 0,
    model: result.link?.model ?? '',
    providerId: result.link?.providerId ?? '',
    error: result.ok ? (steps.length === 0 ? '模型没有给出可执行步骤' : '') : result.error,
    raw: payload ? '' : (result.text ?? '').slice(0, 4_000),
  }
  persist('plans', plan)
  return plan
}

/** Short critique of one worker run, for the run console. */
export async function critiqueRun({ document, run, project, signal }) {
  const result = await callRole(document, 'advisor', [
    { role: 'system', content: '你是科研导师，正在检查研究生刚交上来的工作。用 ≤120 字指出：做得对不对、还缺什么、下一步一句指令。直接输出中文，不要 JSON。' },
    { role: 'user', content: `项目：${project?.name ?? run.project ?? ''}\n任务：${run.skill || '自由指令'}\n研究生产出：\n${(run.output || run.error || '').slice(0, 6_000)}` },
  ], { signal, json: false, maxTokens: 600 })
  const entry = {
    id: randomUUID(), at: Date.now(), runId: run.id, projectPath: run.projectPath ?? '',
    ok: result.ok, model: result.link?.model ?? '', text: (result.text ?? '').slice(0, 2_000), error: result.ok ? '' : result.error,
  }
  persist('critiques', entry)
  return entry
}

function persist(key, entry) {
  const state = loadState()
  const limit = key === 'plans' ? PLAN_LIMIT : REVIEW_LIMIT
  const list = [entry, ...(Array.isArray(state[key]) ? state[key] : [])].slice(0, limit)
  patchState({ [key]: list })
}

/** Unified, newest-first activity feed for the panel. */
export function timeline(state) {
  const events = []
  for (const run of state.runs ?? []) {
    events.push({ kind: 'run', at: run.startedAt ?? 0, title: `${run.skill || '自由指令'} · ${run.project ?? ''}`, status: run.status, ref: run.id, detail: run.error || (run.output ?? '').slice(0, 160) })
  }
  for (const review of state.reviews ?? []) {
    events.push({ kind: 'review', at: review.at ?? 0, title: `导师巡视：${review.verdict}`, status: review.ok ? 'done' : 'error', ref: review.id, detail: (review.corrections ?? []).map((item) => item.problem).join('；').slice(0, 160) })
  }
  for (const plan of state.plans ?? []) {
    events.push({ kind: 'plan', at: plan.at ?? 0, title: `方案：${plan.goal?.slice(0, 40) ?? ''}`, status: plan.ok ? 'done' : 'error', ref: plan.id, detail: (plan.steps ?? []).map((step) => step.title).join(' → ').slice(0, 160) })
  }
  for (const critique of state.critiques ?? []) {
    events.push({ kind: 'critique', at: critique.at ?? 0, title: '导师批注', status: critique.ok ? 'done' : 'error', ref: critique.runId ?? critique.id, detail: (critique.text ?? '').slice(0, 160) })
  }
  return events.sort((a, b) => b.at - a.at).slice(0, 40)
}

export { catalogDigest }
