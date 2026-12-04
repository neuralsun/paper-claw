/**
 * Panel routes for the paper-claw plugin.
 *
 * Every route is POST + JSON on `/api/paper-claw/*`, registered through the
 * DSH connection service so the browser inherits the session's own auth. The
 * panel never gets a second execution path: `launch` spawns paper-claw's own
 * launcher, `run` posts to paper-claw's documented `/api/agent`, and every other
 * handler is read-only over files.
 */
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'

import { createConsoleHandlers } from './api-console.js'
import { probeServer, waitForServer } from './http.js'
import { readModels, roleHealth } from './models.js'
import { discoverProjects, scanRoots } from './progress.js'
import { describeRuntime, effectiveConfig, readWriteTargets, writeCodexConfig, writeEnvKeys } from './settings.js'
import { skillLinkStatus, syncSkillLinks } from './skill-links.js'
import * as news from './news.js'
import { loadSkills } from './skills.js'
import { findRun, loadState, markRoutes, patchState } from './state.js'
import { startWorkerRun } from './worker.js'

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

/** At most two panel-launched agent runs at once, so DSH work is not starved. */
const MAX_ACTIVE_RUNS = 2

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

function asString(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function asNumber(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

export function registerRoutes(ctx, { getLoaderConfig, onChanged, pipeline = null, autoresearch = null }) {
  const connection = ctx.get('connection')
  if (!connection?.fetch?.register) {
    ctx.logger?.warn?.('paper-claw: connection.fetch 不可用，面板路由未注册（工具与技能不受影响）')
    return
  }

  /** Runs started from the panel during this process lifetime. */
  const active = new Map()

  const runtime = () => {
    const state = loadState()
    const { config, overrides } = effectiveConfig(getLoaderConfig(), state)
    return { state, config, overrides }
  }

  const appKey = (state, config) => state.apiKey || process.env[config.apiKeyEnv] || ''

  /** Bases worth scanning when the user has not pinned any project root. */
  const discoveryBases = (facts) => {
    const bases = [facts.env.WORKSPACES_ROOT, process.cwd(), dirname(process.cwd())]
    return [...new Set(bases.filter((base) => typeof base === 'string' && base.length > 0))]
  }

  const handlers = {
    async status() {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const skills = loadSkills(facts.root)
      const probe = await probeServer(facts.port, { signal: AbortSignal.timeout(8_000) }, 4_000)
      const tools = state.usage.tools ?? {}
      const skillsUsed = state.usage.skills ?? {}
      return {
        version: VERSION,
        plugin: { name: 'paper-claw', skillsExposed: config.exposeSkills, allowLaunch: config.allowLaunch },
        loaded: {
          at: state.loadedAt ?? 0,
          version: state.loadedVersion ?? '',
          pid: state.loadedPid ?? 0,
          routesAt: state.routesAt ?? 0,
          routeCount: state.routeCount ?? 0,
          stale: Boolean(state.loadedVersion) && state.loadedVersion !== VERSION,
        },
        runtime: facts,
        server: { up: probe.up, status: probe.status, latencyMs: probe.latencyMs, error: probe.error ?? '' },
        skills: { total: skills.total, stages: skills.stages.length, prefix: 'paper-claw', links: skillLinkStatus(config) },
        usage: {
          used: Object.keys(tools).length > 0 || Object.keys(skillsUsed).length > 0,
          tools,
          toolTotal: Object.values(tools).reduce((sum, count) => sum + count, 0),
          skills: skillsUsed,
          skillTotal: Object.values(skillsUsed).reduce((sum, count) => sum + count, 0),
          ask: state.usage.ask ?? 0,
          launches: state.usage.launches ?? 0,
          lastUsedAt: state.usage.lastUsedAt ?? 0,
          lastAskAt: state.usage.lastAskAt ?? 0,
          topSkills: Object.entries(skillsUsed).sort((a, b) => b[1] - a[1]).slice(0, 8),
        },
        runs: state.runs.slice(0, 5).map((run) => ({
          id: run.id, skill: run.skill, project: run.project, status: run.status,
          startedAt: run.startedAt, durationMs: run.durationMs, error: run.error,
        })),
        roots: state.projectRoots,
        models: (() => {
          const doc = readModels({ baseUrl: facts.codex?.baseUrl ?? '', apiKey: '', model: facts.codex?.model ?? '' })
          const health = roleHealth(doc)
          return { ready: health.ready, total: health.total, complete: health.complete, roles: health.rows }
        })(),
        activeRuns: active.size,
      }
    },

    async settings() {
      const { state, config, overrides } = runtime()
      const facts = describeRuntime(config, state)
      return {
        version: VERSION,
        config: { ...config, apiKey: undefined },
        overrides,
        runtime: facts,
        apiKeyMasked: state.apiKey ? `${state.apiKey.slice(0, 4)}…${state.apiKey.slice(-4)}` : '',
      }
    },

    async 'skills/link'() {
      const { config } = runtime()
      const summary = syncSkillLinks(config, ctx.logger)
      ctx.logger?.info?.(`paper-claw: 技能链接已刷新 ${summary.linked}/${summary.total}`)
      return summary
    },

    async 'settings/save'(body) {
      const incoming = body?.settings ?? body ?? {}
      const current = runtime()
      const facts = describeRuntime(current.config, current.state)
      const targetRoot = asString(incoming.installDir) && existsSync(asString(incoming.installDir))
        ? asString(incoming.installDir)
        : facts.root
      const results = []

      const settings = {}
      for (const key of ['installDir', 'port', 'apiKeyEnv', 'defaultProvider', 'exposeSkills', 'skillRank', 'allowLaunch', 'timeoutMs', 'stepTimeoutMs', 'stepRetries', 'stepMaxTokens']) {
        if (incoming[key] !== undefined) settings[key] = incoming[key]
      }
      if (Object.keys(settings).length > 0) {
        patchState({ settings: { ...loadState().settings, ...settings } })
        results.push(`插件配置已保存（${Object.keys(settings).join(', ')}）`)
      }

      if (typeof body?.apiKey === 'string') {
        patchState({ apiKey: body.apiKey.trim() })
        results.push(body.apiKey.trim().length > 0 ? '应用 API Key 已保存' : '应用 API Key 已清空')
      }

      if (targetRoot) {
        const envPatch = {}
        if (typeof body?.modelKey === 'string' && body.modelKey.trim().length > 0) {
          const keyName = readWriteTargets(targetRoot).codex.envKey || 'SCOSINE_API_KEY'
          envPatch[keyName] = body.modelKey.trim()
        }
        if (asString(body?.workspacesRoot).length > 0) envPatch.WORKSPACES_ROOT = asString(body.workspacesRoot)
        if (body?.envPort !== undefined && asNumber(body.envPort, 0) > 0) envPatch.PORT = String(asNumber(body.envPort, 3001))
        if (Object.keys(envPatch).length > 0) {
          const written = writeEnvKeys(targetRoot, envPatch)
          results.push(`已写入 .env：${written.changed.join(', ')}（备份 ${written.path}.bak-dshpaperclaw）`)
        }
        const codexPatch = {
          model: asString(body?.model),
          baseUrl: asString(body?.baseUrl),
          envKey: asString(body?.envKey),
        }
        if (codexPatch.model || codexPatch.baseUrl || codexPatch.envKey) {
          const written = writeCodexConfig(targetRoot, codexPatch)
          results.push(written.changed === 0
            ? 'codex 配置无变化'
            : `已改写 codex 配置 ${written.changed} 处（备份 ${written.path}.bak-dshpaperclaw-*）`)
        }
      } else {
        results.push('还没有可用的 paper-claw 目录，模型 Key / codex 配置未写入')
      }

      onChanged?.()
      const { state, config } = runtime()
      return { ok: true, results, runtime: describeRuntime(config, state) }
    },

    async 'settings/test'() {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const probe = await probeServer(facts.port, { signal: AbortSignal.timeout(10_000) }, 5_000)
      const key = appKey(state, config)
      return {
        ok: probe.up,
        port: facts.port,
        up: probe.up,
        latencyMs: probe.latencyMs,
        status: probe.status,
        error: probe.error ?? '',
        apiKeyConfigured: key.length > 0,
        apiKeyHint: key.length > 0 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
        hint: probe.up ? '' : 'paper-claw 没在跑：点「启动 paper-claw」，或在它自己的窗口里启动',
      }
    },

    async launch() {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      if (!config.allowLaunch) throw Object.assign(new Error('配置里 allowLaunch=false，启动功能被关闭（可在面板打开）'), { status: 403 })
      if (!facts.root) throw new Error('未找到 paper-claw 目录，无法启动')
      let launcher = join(facts.root, '启动.bat')
      if (!existsSync(launcher)) {
        const candidates = ['start.bat', 'run.bat', 'paper-claw.bat', join('app', 'paper-claw', 'start.bat')]
        launcher = candidates.map((name) => join(facts.root, name)).find((path) => existsSync(path)) ?? ''
      }
      if (!launcher) throw new Error('paper-claw 目录里没找到启动脚本')
      const child = spawn('cmd.exe', ['/c', 'start', '', launcher], { cwd: facts.root, detached: true, stdio: 'ignore' })
      child.unref()
      patchState({ usage: { ...loadState().usage, launches: (loadState().usage.launches ?? 0) + 1 } })
      const up = await waitForServer(facts.port, 60_000, { signal: AbortSignal.timeout(70_000) })
      return { ok: up.up, launcher, port: facts.port, latencyMs: up.latencyMs ?? 0, hint: up.up ? '' : '已触发启动，但 60 秒内端口未就绪，看 paper-claw 窗口里的报错' }
    },

    async progress(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const explicit = asString(body?.root)
      let roots = explicit ? [explicit] : [...new Set([...state.projectRoots, ...(config.projectRoots ?? [])])]
      const configured = roots.length > 0
      if (!configured) {
        const discovery = discoverProjects(discoveryBases(facts), { maxDepth: 3, limit: 8 })
        roots = discovery.candidates.map((candidate) => candidate.path)
      }
      const scanned = scanRoots(roots)
      const missing = scanned.filter((entry) => !entry.exists).map((entry) => entry.root)
      const projects = scanned.flatMap((entry) => entry.projects)
      return {
        roots,
        configured,
        missing,
        projects,
        total: projects.length,
        average: projects.length === 0 ? 0 : Math.round(projects.reduce((sum, project) => sum + project.progress, 0) / projects.length),
        auto: configured ? null : discoverProjects(discoveryBases(facts), { maxDepth: 3, limit: 24 }),
      }
    },

    async discover(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const extra = asString(body?.base)
      const bases = extra ? [extra, ...discoveryBases(facts)] : discoveryBases(facts)
      const found = discoverProjects(bases, { maxDepth: asNumber(body?.maxDepth, 3), limit: asNumber(body?.limit, 24) })
      const known = state.projectRoots.map((root) => String(root ?? '').trim().replace(/[\\/]+$/, '')).filter(Boolean)
      // A candidate counts as added when it is a configured root *or* lives under
      // one: adding prodect/ covers prodect/paper, which is what the panel shows.
      const covered = (candidatePath) =>
        known.some((root) => {
          const lower = candidatePath.toLowerCase()
          return lower === root.toLowerCase() || lower.startsWith(`${root.toLowerCase()}${sep}`)
        })
      return {
        ...found,
        candidates: found.candidates.map((candidate) => ({ ...candidate, added: covered(candidate.path) })),
        workspaceRoot: facts.env.WORKSPACES_ROOT,
      }
    },

    async 'roots/add'(body) {
      const list = Array.isArray(body?.roots) ? body.roots : [body?.root]
      const state = loadState()
      const accepted = []
      const rejected = []
      for (const raw of list) {
        const root = asString(raw)
        if (root.length === 0) continue
        if (!existsSync(root) || !statSync(root).isDirectory()) {
          rejected.push(root)
          continue
        }
        accepted.push(root)
      }
      const next = [...new Set([...accepted, ...state.projectRoots])].slice(0, 12)
      patchState({ projectRoots: next })
      return { roots: next, accepted, rejected }
    },

    async 'roots/remove'(body) {
      const root = asString(body?.root)
      const state = loadState()
      const next = state.projectRoots.filter((item) => item !== root)
      patchState({ projectRoots: next })
      return { roots: next }
    },

    async 'skills/search'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const { skills, total } = loadSkills(facts.root)
      const query = asString(body?.query).toLowerCase()
      const limit = Math.min(Math.max(asNumber(body?.limit, 30), 1), 200)
      const matched = skills.filter((skill) => {
        if (query.length === 0) return true
        return skill.name.includes(query) || skill.displayName.toLowerCase().includes(query) || skill.description.toLowerCase().includes(query)
      })
      return {
        total,
        matched: matched.length,
        skills: matched.slice(0, limit).map((skill) => ({
          name: skill.name,
          displayName: skill.displayName,
          stage: skill.stage,
          description: skill.description,
          loads: state.usage.skills[skill.name] ?? 0,
        })),
      }
    },

    async run(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const key = appKey(state, config)
      if (active.size >= MAX_ACTIVE_RUNS) {
        throw Object.assign(new Error(`已有 ${active.size} 个面板任务在跑，先等一个结束（避免影响你其他任务）`), { status: 429 })
      }
      const projectPath = asString(body?.projectPath)
      if (projectPath.length === 0) throw Object.assign(new Error('选一个项目目录'), { status: 400 })
      if (!existsSync(projectPath)) throw Object.assign(new Error(`目录不存在：${projectPath}`), { status: 400 })
      const skill = asString(body?.skill)
      const extra = asString(body?.message)
      const message = skill.length > 0
        ? `使用技能 ${skill}。${extra.length > 0 ? `\n\n任务：${extra}` : ''}`
        : extra
      if (message.trim().length === 0) throw Object.assign(new Error('写点要求，或选一个技能'), { status: 400 })

      const mode = asString(body?.mode) || 'auto'
      const provider = asString(body?.provider) || config.defaultProvider
      const model = asString(body?.model)
      const timeoutMs = Math.min(Math.max(asNumber(body?.timeoutMs, config.timeoutMs), 30_000), 3_600_000)

      if (mode !== 'direct') {
        const probe = await probeServer(facts.port, { signal: AbortSignal.timeout(6_000) }, 4_000)
        if (!probe.up && mode === 'paper-claw') {
          throw Object.assign(new Error(`paper-claw 没在跑（端口 ${facts.port}），先启动它，或把执行方式切成「直连模型」`), { status: 503 })
        }
        if (!probe.up && !key) {
          throw Object.assign(new Error('paper-claw 没在跑，且没有可直连的工作角色模型（面板「模型」页配置）'), { status: 503 })
        }
      }
      if (mode !== 'direct' && !key && mode === 'paper-claw') {
        throw Object.assign(new Error('先在面板「应用 API」里填 paper-claw 的 API Key'), { status: 400 })
      }

      const document = readModels({ baseUrl: facts.codex?.baseUrl ?? '', apiKey: '', model: facts.codex?.model ?? '' })
      const started = startWorkerRun({
        mode, skill, message, projectPath,
        projectName: projectPath.split(/[\\/]/).pop(),
        provider, model,
        port: facts.port, apiKey: key, timeoutMs,
        document, root: facts.root,
        signal: AbortSignal.timeout(timeoutMs + 15_000),
      })
      active.set(started.id, started.startedAt)
      setTimeout(() => active.delete(started.id), Math.min(timeoutMs + 20_000, 3_700_000)).unref?.()
      return { ...started, message, projectPath, provider, model, timeoutMs }
    },

    async 'run/list'(body) {
      const { state } = runtime()
      const id = asString(body?.id)
      if (id.length > 0) {
        const run = findRun(id)
        if (!run) throw Object.assign(new Error(`没有这个运行记录：${id}`), { status: 404 })
        return { run, running: active.has(id) }
      }
      return {
        runs: state.runs,
        active: [...active.keys()],
        limit: 20,
      }
    },

    async 'run/clear'() {
      patchState({ runs: [] })
      return { ok: true }
    },

    /** Pipeline surface: the panel drives the same engine the model-side tool uses. */
    async 'pipeline/list'() {
      if (!pipeline) return { available: false, jobs: [], templates: [] }
      return { available: true, active: pipeline.activeCount(), jobs: pipeline.list(), templates: pipeline.templates() }
    },

    async 'pipeline/start'(body) {
      if (!pipeline) throw Object.assign(new Error('流水线引擎未初始化，重装 paper-claw 1.4.0+'), { status: 503 })
      const template = asString(body?.template) || 'full'
      const projectPath = asString(body?.projectPath)
      if (projectPath.length === 0) throw Object.assign(new Error('先选一个论文项目目录（或手填路径）'), { status: 400 })
      const job = pipeline.start({ template, projectPath, goal: asString(body?.goal) })
      return { job, jobs: pipeline.list() }
    },

    async 'pipeline/act'(body) {
      if (!pipeline) throw Object.assign(new Error('流水线引擎未初始化，重装 paper-claw 1.4.0+'), { status: 503 })
      const id = asString(body?.id)
      const action = asString(body?.action)
      if (id.length === 0) throw Object.assign(new Error('需要流水线 id'), { status: 400 })
      if (!['pause', 'resume', 'cancel'].includes(action)) throw Object.assign(new Error(`不认识的动作：${action}`), { status: 400 })
      return { job: pipeline.act(id, action), jobs: pipeline.list() }
    },

    async 'pipeline/get'(body) {
      if (!pipeline) return { available: false, job: null }
      const id = asString(body?.id)
      if (id.length === 0) throw Object.assign(new Error('需要流水线 id'), { status: 400 })
      const job = pipeline.get(id)
      if (!job) throw Object.assign(new Error(`没有这条流水线：${id}`), { status: 404 })
      return { available: true, job }
    },
async 'news/list'() {
      const view = news.results()
      return { available: true, sources: view.sources, items: view.items, latest: view.latest, total: view.total, config: news.config() }
    },

    async 'news/search'(body) {
      const source = asString(body?.source) || 'all'
      const limit = Number(body?.limit) || 0
      const overrides = limit > 0 ? { limit } : {}
      if (source === 'all') {
        const rows = await news.searchMany([])
        return { rows, ...news.results() }
      }
      const payload = await news.search(source, overrides)
      return { rows: [{ key: source, ok: true, result: payload }], ...news.results() }
    },

    async 'news/digest'(body) {
      return { digest: news.digest({ limit: Number(body?.limit) || 8 }) }
    },

    async 'news/config'(body) {
      const patch = body?.config
      if (patch && typeof patch === 'object') return { config: news.saveConfig(patch) }
      return { config: news.config() }
    },

    async 'autoresearch/list'() {
      if (!autoresearch) return { available: false, runs: [], roles: [] }
      return { available: true, runs: autoresearch.list(), roles: autoresearch.roles }
    },

    async 'autoresearch/start'(body) {
      if (!autoresearch) throw Object.assign(new Error('自动研究引擎未初始化，重装 paper-claw 1.7.0+'), { status: 503 })
      const projectPath = asString(body?.projectPath)
      if (projectPath.length === 0) throw Object.assign(new Error('先选一个论文项目目录（或手填路径）'), { status: 400 })
      const run = autoresearch.start({
        projectPath,
        goal: asString(body?.goal),
        rounds: Number(body?.rounds) || 2,
        template: asString(body?.template) || 'full',
      })
      return { run, runs: autoresearch.list() }
    },

    async 'autoresearch/act'(body) {
      if (!autoresearch) throw Object.assign(new Error('自动研究引擎未初始化，重装 paper-claw 1.7.0+'), { status: 503 })
      const id = asString(body?.id)
      const action = asString(body?.action)
      if (id.length === 0) throw Object.assign(new Error('需要自动研究 id'), { status: 400 })
      if (!['pause', 'resume', 'cancel'].includes(action)) throw Object.assign(new Error(`不认识的动作：${action}`), { status: 400 })
      return { run: autoresearch.act(id, action), runs: autoresearch.list() }
    },

    async 'autoresearch/get'(body) {
      if (!autoresearch) return { available: false, run: null }
      const id = asString(body?.id)
      if (id.length === 0) throw Object.assign(new Error('需要自动研究 id'), { status: 400 })
      const run = autoresearch.get(id)
      if (!run) throw Object.assign(new Error(`没有这次自动研究：${id}`), { status: 404 })
      return { available: true, run }
    },
  }

  const all = { ...handlers, ...createConsoleHandlers({ runtime }) }

  for (const [path, handle] of Object.entries(all)) {
    ctx.effect(() =>
      connection.fetch.register({
        path: `/api/paper-claw/${path}`,
        methods: ['POST'],
        requestBody: 'buffered',
        async fetch(request) {
          try {
            const raw = await request.text()
            if (raw.length > 65536) return json({ error: 'request too large' }, 413)
            let body = {}
            try {
              body = raw.length > 0 ? JSON.parse(raw) : {}
            } catch {
              return json({ error: 'invalid JSON' }, 400)
            }
            return json(await handle(body, request.signal))
          } catch (error) {
            const status = error?.status ?? 500
            return json({ error: error?.message ?? String(error) }, status)
          }
        },
      }),
    )
  }
  markRoutes(Object.keys(all).length)
  ctx.logger?.info?.(`paper-claw: 面板路由已注册 /api/paper-claw/*（${Object.keys(handlers).length} 个端点）`)
}
