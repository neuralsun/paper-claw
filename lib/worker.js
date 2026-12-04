/**
 * The worker: the role that actually does the reading, running and drafting.
 *
 * Two transports, chosen at call time:
 *  - `paper-claw` — POST paper-claw's own `/api/agent`, so the worker has that app's
 *    CLIs, MCP servers, skills and filesystem access.
 *  - `direct`  — a plain chat call against whichever model the worker role is
 *    bound to. The skill body is injected from this plugin's own knowledge base,
 *    which is what makes "any model can use the bundled skills" true even when
 *    paper-claw's CLIs are unavailable.
 *
 * `auto` prefers paper-claw and silently degrades to `direct`, recording which path
 * served the run.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { chat, tokenBudgetFor } from './callers.js'
import { readSkill } from './knowledge.js'
import { resolveRole } from './models.js'
import { loadState, patchState, recordRun, rememberProjectRoot } from './state.js'

const MAX_CONTEXT_FILES = 6
const MAX_CONTEXT_BYTES = 12_000

/** Files worth showing a direct-mode worker, in priority order. */
const CONTEXT_CANDIDATES = ['main.tex', 'outline.md', 'plan.md', 'README.md', 'research_brief.json', 'notes.md']

function readIfExists(path, limit = MAX_CONTEXT_BYTES) {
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
  for (const name of CONTEXT_CANDIDATES) {
    const text = readIfExists(join(projectPath, name))
    if (text.length > 0) blocks.push(`### ${name}\n\`\`\`\n${text}\n\`\`\``)
    if (blocks.length >= MAX_CONTEXT_FILES) break
  }
  return blocks.join('\n\n')
}

function finishRun(record, patch) {
  const state = loadState()
  const previous = state.runs.find((run) => run.id === record.id) ?? record
  return recordRun({ ...previous, ...patch })
}

/**
 * Run the worker through paper-claw's agent endpoint.
 *
 * @returns `{ ok, id, mode, text, error, latencyMs }`
 */
export async function runViaPaperClaw(options) {
  const { port, apiKey, projectPath, message, provider, model, timeoutMs, signal } = options
  const { callAgent } = await import('./http.js')
  const started = Date.now()
  const result = await callAgent({ port, apiKey, message, projectPath, provider, model, timeoutMs }, { signal })
  return { ok: result.ok, text: result.text ?? '', error: result.ok ? '' : (result.error ?? `HTTP ${result.status}`), latencyMs: Date.now() - started, status: result.status }
}

/**
 * Run the worker directly against its bound model, injecting the skill body.
 *
 * @returns `{ ok, id, mode, text, error, latencyMs, link }`
 */
export async function runDirect(options) {
  const { document, skill, message, projectPath, projectName, signal, temperature } = options
  const resolved = resolveRole(document, 'worker')
  const attempts = []
  for (const link of resolved.chain) {
    if (!link.baseUrl || !link.apiKey) {
      attempts.push({ providerId: link.providerId, model: link.model, error: !link.baseUrl ? '缺少 base URL' : '缺少 API Key' })
      continue
    }
    const parts = []
    parts.push('你是一名严谨的科研执行者（研究生），按照导师的方法论工作：先读输入，再动手，最后给出可核对的产出与下一步建议。')
    if (skill) {
      try {
        const definition = readSkill(options.root, skill)
        parts.push(`# 必须遵循的技能说明\n${definition.content}`)
      } catch (error) {
        parts.push(`# 技能说明缺失\n（无法读取技能 ${skill}：${error.message}，按你自己的判断执行）`)
      }
    }
    if (projectPath) {
      const context = projectContext(projectPath)
      if (context.length > 0) parts.push(`# 项目现有内容\n${context}`)
    }
    const started = Date.now()
    const result = await chat({
      kind: link.kind, baseUrl: link.baseUrl, apiKey: link.apiKey, model: link.model,
      messages: [
        { role: 'system', content: parts.join('\n\n') },
        { role: 'user', content: message },
      ],
      temperature: temperature ?? 0.4,
      // A reasoning model spends most of this budget before it writes anything,
      // so the budget follows the model rather than a fixed 8192.
      maxTokens: tokenBudgetFor(link.model, 8_192),
      timeoutMs: options.timeoutMs ?? 600_000,
      signal,
    })
    const body = String(result.text ?? '')
    const empty = Boolean(result.ok) && body.trim().length === 0
    attempts.push({
      providerId: link.providerId, model: link.model, ok: Boolean(result.ok) && !empty,
      status: result.status,
      error: empty ? `空产出${result.finishReason ? `（finish_reason=${result.finishReason}）` : ''}` : result.error,
      latencyMs: result.latencyMs, finishReason: result.finishReason ?? '', reasoningChars: result.reasoningChars ?? 0,
    })
    if (result.ok && !empty) {
      return { ok: true, text: body, error: '', latencyMs: Date.now() - started, link, attempts, projectName }
    }
  }
  return {
    ok: false, text: '', latencyMs: 0, link: resolved.primary, attempts,
    error: attempts.length > 0 ? (attempts[attempts.length - 1].error || '所有候选模型都失败') : '工作角色未绑定可用模型（面板「模型」页配置）',
  }
}

/**
 * Start a worker run and record it.
 *
 * Returns immediately with the run id; the promise keeps writing the final
 * record, so both the panel and `paper_claw_run` can poll the same history.
 */
export function startWorkerRun(options) {
  const {
    mode = 'auto', skill, message, projectPath, projectName, provider, model,
    port, apiKey, timeoutMs, document, root, signal,
  } = options
  const id = randomUUID()
  const startedAt = Date.now()
  const record = {
    id, skill, message, projectPath, project: projectName ?? (projectPath ? projectPath.split(/[\\/]/).pop() : ''),
    provider: provider ?? '', model: model ?? '', mode, status: 'running', startedAt, durationMs: 0, output: '', error: '',
  }
  recordRun(record)
  if (projectPath) rememberProjectRoot(projectPath)

  const promise = (async () => {
    const chosen = mode === 'direct'
      ? 'direct'
      : mode === 'paper-claw'
        ? 'paper-claw'
        : (apiKey && port ? 'paper-claw' : 'direct')
    let result
    if (chosen === 'paper-claw') {
      result = await runViaPaperClaw({ port, apiKey, projectPath, message, provider, model, timeoutMs, signal })
      if (!result.ok && mode === 'auto') {
        const fallback = await runDirect({ document, root, skill, message, projectPath, projectName, signal, timeoutMs })
        if (fallback.ok) result = { ...fallback, mode: 'direct', degraded: true }
        else result = { ...result, degraded: false, directError: fallback.error }
      }
    } else {
      result = { ...(await runDirect({ document, root, skill, message, projectPath, projectName, signal, timeoutMs })), mode: 'direct' }
    }
    return finishRun(record, {
      mode: result.mode ?? chosen,
      status: result.ok ? 'done' : 'error',
      durationMs: Date.now() - startedAt,
      output: result.text ?? '',
      error: result.ok ? '' : (result.error ?? ''),
      model: result.link?.model ?? model ?? '',
      provider: result.link?.providerId ?? provider ?? '',
      degraded: Boolean(result.degraded),
    })
  })()
  promise.catch((error) => finishRun(record, { status: 'error', durationMs: Date.now() - startedAt, error: error?.message ?? String(error) }))
  return { id, mode: mode === 'auto' ? (apiKey && port ? 'paper-claw' : 'direct') : mode, startedAt }
}

/** Persist a generated image next to the project's figures and return its path. */
export function saveGeneratedImage(projectPath, base64OrDataUrl, name) {
  const match = /^data:(image\/(png|jpeg|webp));base64,(.*)$/i.exec(base64OrDataUrl)
  const mime = match ? match[1] : 'image/png'
  const data = match ? match[3] : base64OrDataUrl
  const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png'
  const dir = projectPath && existsSync(projectPath) ? join(projectPath, 'figures') : ''
  if (!dir) throw new Error('项目目录不存在，无法保存图片')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${name ?? `panel-fig-${Date.now()}`}.${ext}`)
  writeFileSync(file, Buffer.from(data, 'base64'))
  return file
}

/** Count panel images generated so far (kept in usage, not on disk twice). */
export function recordImageUse() {
  const state = loadState()
  patchState({ usage: { ...state.usage, images: (state.usage.images ?? 0) + 1 } })
}
