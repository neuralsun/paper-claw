/**
 * Console handlers: model registry, knowledge base, advisor, image generation
 * and the activity timeline.
 *
 * Kept apart from `routes.js` so the transport wrapper (single JSON POST
 * surface) stays identical for every endpoint while each domain owns its logic.
 */
import { existsSync } from 'node:fs'

import { critiqueRun, planProject, reviewProject, timeline } from './advisor.js'
import { generateImage } from './callers.js'
import { catalogDigest, catalogStages, readSkill, searchSkills } from './knowledge.js'
import { KINDS, ROLES, maskModels, readModels, resolveAll, roleHealth, writeModels } from './models.js'
import { scanProject } from './progress.js'
import { describeRuntime, readWriteTargets } from './settings.js'
import { findRun, loadState } from './state.js'
import { recordImageUse, saveGeneratedImage } from './worker.js'

function asString(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

/**
 * @param deps.runtime `() => { state, config, overrides }`
 */
export function createConsoleHandlers({ runtime }) {
  /** Models seeded from paper-claw's own relay on first use. */
  const modelsFor = (facts) => {
    const engineRoot = facts.engineRoot ?? facts.root
    const targets = engineRoot ? readWriteTargets(engineRoot) : { env: new Map(), codex: {} }
    const keyName = targets.codex?.envKey || 'SCOSINE_API_KEY'
    return readModels({
      baseUrl: targets.codex?.baseUrl ?? '',
      apiKey: targets.env?.get(keyName) ?? targets.env?.get('SCOSINE_API_KEY') ?? '',
      model: targets.codex?.model ?? '',
    })
  }

  const projectFor = (projectPath) => {
    if (!projectPath || !existsSync(projectPath)) return null
    return scanProject(projectPath)
  }

  return {
    async 'models/state'() {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      return {
        models: maskModels(document),
        health: roleHealth(document),
        resolved: resolveAll(document),
        roles: ROLES,
        kinds: KINDS,
        skills: catalogDigest(facts.root, { limit: 0 }).total,
      }
    },

    async 'models/save'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const current = modelsFor(facts)
      const next = {
        providers: Array.isArray(body?.providers) ? body.providers : current.providers,
        roles: body?.roles && typeof body.roles === 'object' ? { ...current.roles, ...body.roles } : current.roles,
      }
      const saved = writeModels(next)
      return { ok: true, models: maskModels(saved), health: roleHealth(saved) }
    },

    async 'models/probe'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      const providerId = asString(body?.providerId)
      const existing = document.providers.find((provider) => provider.id === providerId)
      const probeTarget = {
        kind: asString(body?.kind) || existing?.kind || 'openai',
        baseUrl: asString(body?.baseUrl) || existing?.baseUrl || '',
        apiKey: asString(body?.apiKey) || existing?.apiKey || '',
      }
      if (!probeTarget.baseUrl) throw new Error('先填 base URL 再测试')
      const { probeProvider } = await import('./callers.js')
      const result = await probeProvider({ ...probeTarget, signal: AbortSignal.timeout(20_000) })
      if (providerId && existing) {
        const providers = document.providers.map((provider) => (
          provider.id === providerId
            ? { ...provider, lastProbe: { at: Date.now(), ok: result.ok, count: result.models.length, error: result.error }, models: result.ok && result.models.length > 0 ? result.models : provider.models }
            : provider
        ))
        writeModels({ providers, roles: document.roles })
      }
      return { ...result, providerId, tested: { kind: probeTarget.kind, baseUrl: probeTarget.baseUrl } }
    },

    async 'knowledge/search'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      return searchSkills(facts.root, asString(body?.query), { limit: body?.limit })
    },

    async 'knowledge/read'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const name = asString(body?.name)
      if (name.length === 0) throw new Error('缺少技能名')
      return readSkill(facts.root, name)
    },

    async 'knowledge/stages'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const stages = catalogStages(facts.root)
      const query = asString(body?.query).toLowerCase()
      if (query.length === 0) return { total: stages.reduce((sum, stage) => sum + stage.skills.length, 0), stages }
      return {
        total: stages.reduce((sum, stage) => sum + stage.skills.length, 0),
        stages: stages
          .map((stage) => ({ ...stage, skills: stage.skills.filter((skill) => skill.name.includes(query) || skill.description.toLowerCase().includes(query)) }))
          .filter((stage) => stage.skills.length > 0),
      }
    },

    async 'knowledge/digest'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      return catalogDigest(facts.root, { limit: body?.limit ?? 200 })
    },

    async 'advisor/review'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      const projectPath = asString(body?.projectPath)
      const project = projectFor(projectPath)
      if (projectPath.length > 0 && !project) throw new Error(`目录不存在：${projectPath}`)
      const review = await reviewProject({
        document,
        project,
        runs: loadState().runs.filter((run) => !projectPath || run.projectPath === projectPath),
        digest: catalogDigest(facts.root, { limit: 60 }).text,
        extra: asString(body?.extra),
        signal: AbortSignal.timeout(300_000),
      })
      return { review, health: roleHealth(document) }
    },

    async 'advisor/plan'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      const projectPath = asString(body?.projectPath)
      const goal = asString(body?.goal)
      if (goal.length === 0) throw new Error('写一句目标，导师才能拆任务')
      const project = projectFor(projectPath)
      const plan = await planProject({
        document, project, goal,
        digest: catalogDigest(facts.root, { limit: 60 }).text,
        signal: AbortSignal.timeout(300_000),
      })
      return { plan, health: roleHealth(document) }
    },

    async 'advisor/critique'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      const id = asString(body?.id)
      const run = findRun(id)
      if (!run) throw new Error(`没有这个运行记录：${id}`)
      const project = projectFor(run.projectPath)
      const critique = await critiqueRun({ document, run, project, signal: AbortSignal.timeout(180_000) })
      return { critique }
    },

    async 'advisor/history'(body) {
      const state = loadState()
      const limit = Math.min(Math.max(Number(body?.limit) || 10, 1), 30)
      return {
        reviews: (state.reviews ?? []).slice(0, limit),
        plans: (state.plans ?? []).slice(0, limit),
        critiques: (state.critiques ?? []).slice(0, limit),
        timeline: timeline(state),
      }
    },

    async 'image/generate'(body) {
      const { state, config } = runtime()
      const facts = describeRuntime(config, state)
      const document = modelsFor(facts)
      const prompt = asString(body?.prompt)
      if (prompt.length === 0) throw new Error('写画图提示词')
      const resolved = resolveAll(document).image
      const link = resolved.chain.find((item) => item.baseUrl)
      if (!link) {
        return {
          ok: false, model: '', providerId: '', images: [], saved: [], text: '', latencyMs: 0,
          error: '画图角色未绑定可用模型（面板「模型编队」把 image 角色指到一个出图模型）',
          note: '',
        }
      }
      const result = await generateImage({
        kind: link.kind, baseUrl: link.baseUrl, apiKey: link.apiKey, model: link.model,
        prompt, size: asString(body?.size) || '1024x1024',
        timeoutMs: 420_000, signal: AbortSignal.timeout(420_000),
      })
      let saved = []
      if (result.ok && body?.save === true) {
        const projectPath = asString(body?.projectPath)
        saved = result.images.map((image, index) => saveGeneratedImage(projectPath, image, asString(body?.name) || `panel-fig-${Date.now()}-${index + 1}`))
      }
      if (result.ok) recordImageUse()
      return {
        ok: result.ok,
        model: link.model,
        providerId: link.providerId,
        images: result.images,
        saved,
        text: result.text ?? '',
        error: result.error ?? '',
        latencyMs: result.latencyMs ?? 0,
        note: result.ok && body?.save !== true ? '未保存到磁盘（勾选保存会写进项目 figures/）' : '',
      }
    },

    async timeline(body) {
      const state = loadState()
      const limit = Math.min(Math.max(Number(body?.limit) || 20, 1), 40)
      return { events: timeline(state).slice(0, limit) }
    },
  }
}
