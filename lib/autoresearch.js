/**
 * 自动研究：把「导师 / 研究生 / 审稿人 / 画图」四个角色当作后台子智能体，
 * 按轮次自动接力跑流水线，直到把给定目标推到可交付，或者轮次用尽。
 *
 * 它本身不直接调模型：每一轮都是一条真实的流水线任务（lib/pipeline.js），
 * 所以暂停/取消、产出落盘、降级链、历史记录都跟手动跑完全一致。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const POLL_MS = 1_500
const KEEP_RUNS = 20
const LOG_LIMIT = 160

export const ROLE_LANES = [
  { role: 'advisor', label: '导师', hint: '定方向、拆任务、指硬伤' },
  { role: 'worker', label: '研究生', hint: '动手做实验、写正文、出图配方' },
  { role: 'reviewer', label: '审稿人', hint: '挑致命缺陷、写反驳' },
  { role: 'image', label: '画图', hint: '方法主图与示意图' },
]

const TERMINAL = new Set(['done', 'error', 'cancelled', 'interrupted'])

function storePath() {
  const base = process.env.PAPER_CLAW_STATE_DIR || join(homedir(), '.dsh', 'paper-claw')
  if (!existsSync(base)) mkdirSync(base, { recursive: true })
  return join(base, 'autoresearch.json')
}

const readStore = () => {
  try {
    const raw = JSON.parse(readFileSync(storePath(), 'utf8'))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

export function createAutoResearch({ pipeline, logger, pollMs = POLL_MS }) {
  const live = new Map()

  const log = (run, level, text) => {
    // own: true 的行由编排器自己写，同步流水线日志时必须保留
    run.log.push({ at: Date.now(), level, text: String(text).slice(0, 400), own: true })
    if (run.log.length > LOG_LIMIT) run.log.splice(0, run.log.length - LOG_LIMIT)
  }

  const persist = (run) => {
    try {
      const rows = readStore().filter((row) => row.id !== run.id)
      rows.unshift(plain(run))
      writeFileSync(storePath(), `${JSON.stringify(rows.slice(0, KEEP_RUNS), null, 2)}\n`, 'utf8')
    } catch (error) {
      logger?.warn?.(`paper-claw: 自动研究记录写入失败：${error?.message ?? error}`)
    }
  }

  const plain = (run) => {
    const { controller, ...rest } = run
    return rest
  }

  const lanes = (run) => ROLE_LANES.map((lane) => {
    const steps = (run.timeline ?? []).filter((step) => step.role === lane.role)
    const active = [...steps].reverse().find((step) => step.status === 'running')
    const done = steps.filter((step) => step.status === 'done').length
    const failed = steps.filter((step) => step.status === 'error').length
    const state = active ? 'running' : failed > 0 && !active ? 'error' : done > 0 ? 'done' : 'idle'
    return {
      ...lane, state, done, failed,
      current: active?.title ?? '',
      model: active?.model ?? [...steps].reverse().find((step) => step.model)?.model ?? '',
      steps: steps.map((step) => ({ title: step.title, status: step.status, round: step.round })),
    }
  })

  const summary = (run) => ({
    id: run.id, projectPath: run.projectPath, project: run.project, goal: run.goal,
    template: run.template, templateLabel: run.templateLabel, rounds: run.rounds, round: run.round,
    status: run.status, error: run.error ?? '', createdAt: run.createdAt, startedAt: run.startedAt,
    finishedAt: run.finishedAt, durationMs: run.durationMs,
    jobId: run.jobId, jobs: run.jobs ?? [], lanes: lanes(run),
    doneSteps: (run.timeline ?? []).filter((step) => step.status === 'done').length,
    totalSteps: run.plannedSteps ?? 0,
    log: run.log,
    output: run.output ?? '',
  })

  /** Mirror the live job into the run: rounds, step timeline, lane state, log tail. */
  const sync = (run, view) => {
    if (!view) return
    run.jobStatus = view.status
    run.plannedSteps = (run.jobs ?? []).reduce((sum, job) => sum + (job.total ?? 0), 0) || view.total
    const steps = (view.steps ?? []).map((step) => ({
      id: step.id, title: step.title, role: step.role, status: step.status,
      model: step.model ?? '', artifact: step.artifact ?? '', error: step.error ?? '',
      durationMs: step.durationMs ?? 0, round: run.round,
    }))
    const earlier = (run.timeline ?? []).filter((step) => step.round !== run.round)
    run.timeline = [...earlier, ...steps]
    const lastJob = (run.jobs ?? []).find((job) => job.id === view.id)
    if (lastJob) {
      lastJob.status = view.status
      lastJob.done = view.done
      lastJob.total = view.total
      lastJob.finishedAt = view.finishedAt ?? 0
    }
    run.output = view.output || run.output || ''
    // 日志：流水线自己的行照搬，编排器写的行（轮次、暂停、取消）保留下来
    const own = (run.log ?? []).filter((line) => line.own)
    const fromJob = (view.log ?? []).map((line) => ({ ...line, own: false, round: run.round }))
    run.log = [...own.map((line) => ({ ...line, round: run.round })), ...fromJob]
      .sort((left, right) => (left.at ?? 0) - (right.at ?? 0))
      .slice(-LOG_LIMIT)
    persist(run)
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const goalFor = (run, round) => {
    if (round === 1) return run.goal
    return [
      run.goal,
      `第 ${round} 轮：上一轮产出已写进项目目录的 paper-claw-pipeline/。先指出上一轮最致命的 3 个问题（证据 — 缺陷 — 修法），再给出修正后的完整内容；不要重复上一轮已经站得住的部分。`,
    ].filter(Boolean).join('\n\n')
  }

  async function drive(run) {
    try {
      for (let round = 1; round <= run.rounds; round += 1) {
        if (run.cancelRequested) break
        run.round = round
        const started = pipeline.start({ template: run.template, projectPath: run.projectPath, goal: goalFor(run, round) })
        run.jobId = started.id
        run.jobs = [...(run.jobs ?? []), { id: started.id, label: started.label, status: started.status, done: 0, total: started.total, createdAt: started.createdAt }]
        log(run, 'info', `第 ${round}/${run.rounds} 轮启动：${started.label} · ${started.total} 步`)
        persist(run)

        let view = started
        while (true) {
          if (run.cancelRequested) {
            try { pipeline.act(run.jobId, 'cancel') } catch { /* 已结束 */ }
            break
          }
          view = pipeline.get(run.jobId) ?? view
          sync(run, view)
          if (TERMINAL.has(view.status)) break
          await sleep(pollMs)
        }

        if (run.cancelRequested) break
        if (view.status === 'error') {
          run.status = 'error'
          run.error = view.error || '流水线报错'
          log(run, 'error', `第 ${round} 轮失败：${run.error}`)
          break
        }
        if (view.status === 'cancelled' || view.status === 'interrupted') {
          run.status = view.status
          break
        }
        const done = view.done ?? 0
        if (done === 0) {
          run.status = 'error'
          run.error = '这一轮没有任何步骤产出：先在「模型编队」给导师和研究生绑一个可用模型'
          log(run, 'error', run.error)
          break
        }
        if (round < run.rounds) log(run, 'ok', `第 ${round} 轮完成（${done}/${view.total} 步），交给下一轮补齐`)
      }

      if (run.cancelRequested) {
        run.status = 'cancelled'
      } else if (run.status !== 'error') {
        run.status = 'done'
        log(run, 'ok', `自动研究结束：${run.rounds} 轮，共产出 ${(run.timeline ?? []).filter((step) => step.status === 'done').length} 段内容`)
      }
    } catch (error) {
      run.status = 'error'
      run.error = error?.message ?? String(error)
      log(run, 'error', `自动研究中止：${run.error}`)
    } finally {
      run.finishedAt = Date.now()
      run.durationMs = run.startedAt > 0 ? run.finishedAt - run.startedAt : 0
      persist(run)
      live.delete(run.id)
      logger?.info?.(`paper-claw: 自动研究 ${run.status}（${run.round}/${run.rounds} 轮）`)
    }
  }

  function start({ projectPath, goal, rounds = 2, template = 'full' } = {}) {
    const path = typeof projectPath === 'string' ? projectPath.trim() : ''
    if (path.length === 0) throw Object.assign(new Error('需要 projectPath：自动研究把每轮产出写进这个项目目录'), { status: 400 })
    if (!existsSync(path)) throw Object.assign(new Error(`项目目录不存在：${path}`), { status: 400 })
    const busy = [...live.values()].filter((run) => run.status === 'running' || run.status === 'paused')
    if (busy.length > 0) throw Object.assign(new Error('已经有一轮自动研究在跑，先等它结束或取消'), { status: 429 })
    const templateMeta = pipeline.templates().find((item) => item.key === template)
    if (!templateMeta) throw Object.assign(new Error(`没有这条流水线：${template}`), { status: 400 })

    const run = {
      id: randomUUID(),
      projectPath: path,
      project: path.split(/[\\/]/).filter(Boolean).pop() ?? path,
      goal: typeof goal === 'string' ? goal.trim() : '',
      template, templateLabel: templateMeta.label,
      rounds: Math.max(1, Math.min(6, Number(rounds) || 2)),
      round: 0, status: 'running', error: '',
      createdAt: Date.now(), startedAt: Date.now(), finishedAt: 0, durationMs: 0,
      jobId: '', jobs: [], timeline: [], log: [], output: '',
      plannedSteps: templateMeta.steps.length,
      cancelRequested: false,
    }
    log(run, 'info', `自动研究启动 · ${templateMeta.label} × ${run.rounds} 轮 · 项目 ${run.project}`)
    live.set(run.id, run)
    persist(run)
    void drive(run)
    return summary(run)
  }

  function get(id) {
    const run = live.get(id)
    if (run) return summary(run)
    const stored = readStore().find((row) => row.id === id)
    return stored ? summary({ ...stored, lanes: [] }) : null
  }

  function list() {
    const stored = readStore().map((row) => summary({ ...row, timeline: row.timeline ?? [], log: row.log ?? [] }))
    const liveIds = new Set([...live.values()].map((run) => run.id))
    const fresh = [...live.values()].map(summary)
    return [...fresh.filter((run) => !stored.some((row) => row.id === run.id)), ...stored].filter((run) => run)
      .sort((left, right) => right.createdAt - left.createdAt)
      .map((run) => (liveIds.has(run.id) ? run : { ...run, stale: !liveIds.has(run.id) }))
  }

  function act(id, action) {
    const run = live.get(id)
    if (!run) {
      const stored = readStore().find((row) => row.id === id)
      if (!stored) throw Object.assign(new Error(`没有这次自动研究：${id}`), { status: 404 })
      if (action === 'cancel' && ['running', 'paused'].includes(stored.status)) {
        const rows = readStore().map((row) => (row.id === id ? { ...row, status: 'cancelled', finishedAt: Date.now() } : row))
        writeFileSync(storePath(), `${JSON.stringify(rows, null, 2)}\n`, 'utf8')
        return summary({ ...stored, status: 'cancelled' })
      }
      throw Object.assign(new Error(`这次自动研究已经结束（${stored.status}）`), { status: 409 })
    }
    if (action === 'pause') {
      if (run.status !== 'running') throw Object.assign(new Error('只有在跑的自动研究能暂停'), { status: 409 })
      run.status = 'paused'
      if (run.jobId) { try { pipeline.act(run.jobId, 'pause') } catch { /* 步骤间隙 */ } }
      log(run, 'info', '已暂停')
    } else if (action === 'resume') {
      if (run.status !== 'paused') throw Object.assign(new Error('这次自动研究没有暂停'), { status: 409 })
      run.status = 'running'
      if (run.jobId) { try { pipeline.act(run.jobId, 'resume') } catch { /* 步骤间隙 */ } }
      log(run, 'info', '已恢复')
    } else if (action === 'cancel') {
      run.cancelRequested = true
      // 立刻反映到界面上，别让按钮点完还显示「running」
      run.status = 'cancelled'
      run.finishedAt = Date.now()
      if (run.jobId) { try { pipeline.act(run.jobId, 'cancel') } catch { /* 已结束 */ } }
      log(run, 'warn', '已请求取消')
    } else {
      throw Object.assign(new Error(`不认识的动作：${action}`), { status: 400 })
    }
    persist(run)
    return summary(run)
  }

  /** DSH 重启后没有控制权：把上次还在跑的标成中断，而不是假装还在跑。 */
  function reconcile() {
    const rows = readStore()
    let changed = 0
    const next = rows.map((row) => {
      if (['running', 'paused'].includes(row.status)) {
        changed += 1
        return { ...row, status: 'interrupted', error: 'DSH 重启，自动研究中断', finishedAt: Date.now() }
      }
      return row
    })
    if (changed > 0) {
      try { writeFileSync(storePath(), `${JSON.stringify(next, null, 2)}\n`, 'utf8') } catch { /* 只影响历史 */ }
    }
    return changed
  }

  return { start, get, list, act, reconcile, roles: ROLE_LANES }
}
