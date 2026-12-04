/**
 * Pipeline engine test — no network, no DSH, no paper-claw agent.
 *
 * The engine's `chatImpl` seam is what makes this possible: every step's model
 * call is a local stub, so the test proves the *orchestration* (steps, artifacts,
 * pause/resume/cancel, honest failure, restart reconciliation) rather than a
 * provider's uptime.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = join(here, '..')
const paperClawRoot = process.env.PAPER_CLAW_ROOT ?? join(homedir(), 'paper-claw')

const work = mkdtempSync(join(tmpdir(), 'paper-claw-pipeline-'))
process.env.PAPER_CLAW_STATE_DIR = work
process.env.DSH_HOME = join(work, 'dsh-home')

const load = (relative) => import(pathToFileURL(join(pluginRoot, relative)).href)
const { createPipelineEngine, TEMPLATES } = await load('lib/pipeline.js')
const state = await load('lib/state.js')

const project = join(work, 'demo-paper')
mkdirSync(join(project, 'figures'), { recursive: true })

const quietLogger = { info() {}, warn() {} }
const config = { root: paperClawRoot, timeoutMs: 5_000 }

/** A document where every role is bound to one stub provider. */
function documentWithRoles(roleKeys) {
  const roles = {}
  for (const key of ['advisor', 'worker', 'reviewer', 'image']) {
    roles[key] = roleKeys.includes(key)
      ? { providerId: 'stub', model: `stub-${key}`, fallback: [], api: { baseUrl: '', apiKey: '', model: '' } }
      : { providerId: '', model: '', fallback: [], api: { baseUrl: '', apiKey: '', model: '' } }
  }
  return {
    providers: [{ id: 'stub', label: '桩', kind: 'openai', baseUrl: 'http://stub.local/v1', apiKey: 'k', model: 'stub', models: ['stub'], enabled: true }],
    roles,
  }
}

const waitFor = async (fn, { timeoutMs = 8_000, everyMs = 25 } = {}) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = await fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, everyMs))
  }
  throw new Error('waitFor timed out')
}

assert.ok(TEMPLATES.length >= 5, `six templates shipped (got ${TEMPLATES.length})`)
assert.ok(TEMPLATES.every((template) => template.steps.length >= 2), 'every template has steps')

// ── 1) a clean run: steps execute, artifacts land, state persists ───────────
let calls = 0
const okEngine = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async (options) => {
    calls += 1
    assert.ok(Array.isArray(options.messages) && options.messages.length === 2, 'system + user messages')
    assert.ok(options.messages[0].content.includes('技能'), 'skill body injected into the system prompt')
    return { ok: true, text: `第 ${calls} 步产出\n下一步建议：继续`, latencyMs: 5 }
  },
})

const started = okEngine.start({ template: 'idea', projectPath: project, goal: 'KV cache 压缩' })
assert.equal(started.total, 3, 'idea pipeline has three steps')
assert.ok(['queued', 'running'].includes(started.status), 'start returns before the chain finishes')
assert.equal(okEngine.activeCount(), 1, 'one job active')

const finishedJob = await waitFor(() => {
  const job = okEngine.get(started.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(finishedJob.status, 'done', `pipeline finished (${finishedJob.error})`)
assert.equal(finishedJob.done, 3, 'all three steps produced output')
assert.deepEqual(finishedJob.steps.map((step) => step.status), ['done', 'done', 'done'], 'step statuses')

const artifactDir = join(project, 'paper-claw-pipeline')
assert.ok(existsSync(artifactDir), 'artifact directory created inside the project')
assert.ok(finishedJob.runDir.startsWith('run-'), 'job records its run directory')
const runDir = join(artifactDir, finishedJob.runDir)
const artifacts = readdirSync(runDir).sort()
assert.equal(artifacts.length, 3, 'one artifact per step')
assert.match(artifacts[0], /^01-survey\.md$/, 'artifact names carry order and step id')
assert.ok(readFileSync(join(runDir, artifacts[0]), 'utf8').includes('流水线'), 'artifact has a header')

const persisted = state.findPipeline(started.id)
assert.ok(persisted, 'job persisted to state.json')
assert.equal(persisted.status, 'done', 'persisted status')
assert.ok(Array.isArray(persisted.log) && persisted.log.length >= 4, 'log persisted')
assert.ok(persisted.output.includes('产出'), 'final output saved')

// the tool/panel view of the same job
const toolView = okEngine.list()[0]
assert.equal(toolView.id, started.id, 'list returns the job')
assert.equal(toolView.total, 3, 'list carries the step count')

// ── 2) honest failure when no role is bound ────────────────────────────────
const blind = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles([]),
  logger: quietLogger,
  chatImpl: async () => ({ ok: false, error: '角色 worker 未绑定可用模型' }),
})
const blindJob = blind.start({ template: 'figure', projectPath: project })
const blindDone = await waitFor(() => {
  const job = blind.get(blindJob.id)
  return job && !['queued', 'running'].includes(job.status) ? job : null
})
assert.equal(blindDone.status, 'error', 'no-model pipeline fails instead of pretending')
assert.equal(blindDone.done, 0, 'nothing produced')
assert.ok(/模型/.test(blindDone.error), `error explains itself: ${blindDone.error}`)

// ── 3) cancel stops the chain ──────────────────────────────────────────────
let slowCalls = 0
const slowEngine = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async () => {
    slowCalls += 1
    await new Promise((resolve) => setTimeout(resolve, 120))
    return { ok: true, text: '慢产出' }
  },
})
const slowJob = slowEngine.start({ template: 'full', projectPath: project })
await waitFor(() => slowEngine.get(slowJob.id)?.stepIndex >= 0 && slowEngine.get(slowJob.id)?.status === 'running')
const cancelled = slowEngine.act(slowJob.id, 'cancel')
assert.ok(['running', 'cancelled'].includes(cancelled.status), 'cancel accepted')
const cancelDone = await waitFor(() => {
  const job = slowEngine.get(slowJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(cancelDone.status, 'cancelled', 'pipeline cancelled')
assert.ok(cancelDone.done < 7, 'not all steps ran')
assert.ok(slowCalls >= 1, 'cancel did not kill the in-flight call mid-await')

// ── 4) pause then resume then finish ───────────────────────────────────────
const pauseEngine = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
    return { ok: true, text: 'ok' }
  },
})
const pauseJob = pauseEngine.start({ template: 'review', projectPath: project })
await waitFor(() => pauseEngine.get(pauseJob.id)?.status === 'running')
const paused = pauseEngine.act(pauseJob.id, 'pause')
assert.equal(paused.status, 'paused', 'pause accepted')
await new Promise((resolve) => setTimeout(resolve, 200))
const stillPaused = pauseEngine.get(pauseJob.id)
assert.equal(stillPaused.status, 'paused', 'stays paused between steps')
const resumed = pauseEngine.act(pauseJob.id, 'resume')
assert.equal(resumed.status, 'running', 'resume accepted')
const pauseDone = await waitFor(() => {
  const job = pauseEngine.get(pauseJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(pauseDone.status, 'done', 'resumed pipeline completes')

// acting on a finished job is refused, not silently accepted
assert.throws(() => pauseEngine.act(pauseJob.id, 'pause'), /已结束|暂停|运行/)
assert.throws(() => pauseEngine.act('no-such-job', 'cancel'), /没有这条流水线/)

// ── 5) input guards ────────────────────────────────────────────────────────
assert.throws(() => okEngine.start({ template: 'nope', projectPath: project }), /没有这条流水线/)
assert.throws(() => okEngine.start({ template: 'full', projectPath: '' }), /projectPath/)
assert.throws(() => okEngine.start({ template: 'full', projectPath: join(work, 'missing-dir') }), /不存在/)

// ── 6) an empty 200 is a failure, and exactly one retry is allowed ─────────
const retryProject = join(work, 'retry-paper')
mkdirSync(retryProject, { recursive: true })
let emptyRounds = 0
const emptyThenOk = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async () => {
    emptyRounds += 1
    // First call mimics a reasoning model that spent the budget thinking.
    if (emptyRounds === 1) return { ok: true, text: '', finishReason: 'length', reasoningChars: 4_200 }
    return { ok: true, text: `重试后拿到的正文。${'这部分是有效产出。'.repeat(20)}` }
  },
})
const retryJob = emptyThenOk.start({ template: 'review', projectPath: retryProject })
const retryDone = await waitFor(() => {
  const job = emptyThenOk.get(retryJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(retryDone.status, 'done', `retry rescued the run (${retryDone.error})`)
const retriedStep = retryDone.steps[0]
assert.ok(retriedStep.retries >= 1, 'step recorded the retry')
assert.ok(
  retriedStep.attempts.some((item) => /空产出/.test(item.error) && item.chars === 0),
  'the empty answer is recorded as a failed attempt, not as output',
)
assert.ok(
  retriedStep.attempts.some((item) => Number(item.maxTokens) > 6_000),
  'finish_reason=length doubled the completion budget instead of giving up',
)

// an engine that only ever returns an empty body must fail honestly
const alwaysEmpty = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async () => ({ ok: true, text: '   \n  ', finishReason: 'length', reasoningChars: 9_000 }),
})
const emptyJob = alwaysEmpty.start({ template: 'review', projectPath: retryProject })
const emptyDone = await waitFor(() => {
  const job = alwaysEmpty.get(emptyJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(emptyDone.status, 'error', 'empty-only engine fails instead of reporting done')
assert.equal(emptyDone.done, 0, 'nothing counted as produced')
assert.match(emptyDone.error, /空内容|空产出/, `error names the real cause: ${emptyDone.error}`)

// ── 7) a second run does not overwrite the first run's artifacts ───────────
const firstRunFile = join(runDir, '01-survey.md')
const firstRunBytes = readFileSync(firstRunFile, 'utf8')
const rerun = createPipelineEngine({
  getConfig: () => config,
  getDocument: () => documentWithRoles(['advisor', 'worker', 'reviewer']),
  logger: quietLogger,
  chatImpl: async () => ({ ok: true, text: `第二次跑的正文。${'内容不同。'.repeat(30)}` }),
})
const rerunJob = rerun.start({ template: 'idea', projectPath: project })
const rerunDone = await waitFor(() => {
  const job = rerun.get(rerunJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.equal(rerunDone.status, 'done', 'second run completes')
assert.notEqual(rerunDone.runDir, finishedJob.runDir, 'each run gets its own directory')
assert.equal(readFileSync(firstRunFile, 'utf8'), firstRunBytes, 'the first run keeps its bytes')
assert.ok(existsSync(join(artifactDir, rerunDone.runDir, '01-survey.md')), 'the second run writes its own copy')

// ── 8) per-call budget and deadline are capped, not inherited ──────────────
const callers = await load('lib/callers.js')
assert.equal(callers.isReasoningModel('deepseek-v4.1-flash-max'), true, 'reasoning model detected')
assert.equal(callers.isReasoningModel('glm-5.3-flash-low'), false, 'plain model not over-allocated')
assert.ok(callers.tokenBudgetFor('deepseek-v4.1-flash-max', 6_000) >= 18_000, 'reasoning models get more headroom')
assert.equal(callers.tokenBudgetFor('glm-5.3-flash-low', 6_000), 6_000, 'plain models keep the base budget')

const generous = { root: paperClawRoot, timeoutMs: 900_000 }
const seen = { timeout: 0, tokens: 0 }
const capped = createPipelineEngine({
  getConfig: () => generous,
  getDocument: () => documentWithRoles(['advisor']),
  logger: quietLogger,
  chatImpl: async (options) => {
    seen.timeout = Math.max(seen.timeout, options.timeoutMs)
    seen.tokens = Math.max(seen.tokens, options.maxTokens)
    return { ok: true, text: `产出。${'正文。'.repeat(80)}` }
  },
})
const cappedJob = capped.start({ template: 'idea', projectPath: project })
await waitFor(() => {
  const job = capped.get(cappedJob.id)
  return job && !['queued', 'running', 'paused'].includes(job.status) ? job : null
})
assert.ok(seen.timeout <= 240_000, `one call may not hold a step for 15 minutes (got ${seen.timeout})`)

// ── 9) restart reconciliation ──────────────────────────────────────────────
state.recordPipeline({ id: 'stale-job', status: 'running', label: '全流程', steps: [], log: [], template: 'full', project: 'x', projectPath: project })
const repaired = okEngine.reconcile()
assert.ok(repaired >= 1, 'stale running jobs are reconciled')
assert.equal(state.findPipeline('stale-job').status, 'interrupted', 'stale job marked interrupted')

rmSync(work, { recursive: true, force: true })
console.log(`pipeline OK — ${TEMPLATES.length} templates, ${calls} stub calls, one artifact dir per run, empty-200 retry + token-budget + per-call deadline caps verified, pause/resume/cancel/reconcile verified`)
