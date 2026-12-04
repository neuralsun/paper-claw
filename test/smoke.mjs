/**
 * End-to-end smoke test for paper-claw 1.4.0.
 *
 * Runs the real plugin against a fake Cordis host: no DSH, no browser, no
 * network, no paper-claw server. Everything that touches disk is redirected into a
 * temp directory, so a test run never edits the user's profile or state.
 *
 * Covers: tool set, panel route surface, the skill knowledge base, model
 * role resolution and fallback, run/history persistence, progress scanning,
 * advisor graceful failure, and the callers' JSON/text extraction.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** The published version, so a release bump never breaks the suite. */
const PKG = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'))

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = join(here, '..')
const paperClawRoot = process.env.PAPER_CLAW_ROOT ?? join(homedir(), 'paper-claw')

const work = mkdtempSync(join(tmpdir(), 'paper-claw-smoke-'))
// A stand-in paper-claw engine: the plugin ships its own skills, but first-run
// provider seeding reads the engine's .env / codex config, so the test needs
// one on disk instead of the author's machine.
const engineRoot = join(work, 'paper-claw-engine')
mkdirSync(join(engineRoot, 'app', 'paper-claw', '.codex-home'), { recursive: true })
writeFileSync(join(engineRoot, 'app', 'paper-claw', '.env'), 'SCOSINE_API_KEY=sk-test-fixture-key\n', 'utf8')
writeFileSync(
  join(engineRoot, 'app', 'paper-claw', '.codex-home', 'config.toml'),
  ['model = "relay-model"', 'model_provider = "relay"', '', '[model_providers.relay]', 'name = "relay"', 'base_url = "https://api.example/v1"', 'env_key = "SCOSINE_API_KEY"'].join('\n'),
  'utf8',
)
process.env.PAPER_CLAW_STATE_DIR = work

const load = (relative) => import(pathToFileURL(join(pluginRoot, relative)).href)

// ── a project that looks like a real paper ──────────────────────────────────
const project = join(work, 'prodect', 'demo-paper')
mkdirSync(join(project, 'figures'), { recursive: true })
writeFileSync(join(project, 'main.tex'), [
  '\\documentclass{article}',
  '\\begin{document}',
  '\\section{Introduction}', '\\cite{a}\\cite{b}\\cite{c}',
  '\\section{Method}', '\\includegraphics[width=\\linewidth]{figures/a.pdf}',
  '\\section{Results}', '\\includegraphics{figures/b.pdf}',
  '\\input{numbers}',
  '\\bibliography{references}',
  '\\end{document}',
].join('\n'), 'utf8')
writeFileSync(join(project, 'references.bib'), Array.from({ length: 12 }, (_, index) => `@article{k${index}, title={T${index}}}`).join('\n\n'), 'utf8')
writeFileSync(join(project, 'main.pdf'), '%PDF-1.7 fake', 'utf8')
writeFileSync(join(project, 'review_round1.md'), '# 审稿意见', 'utf8')
writeFileSync(join(project, 'figures', 'a.pdf'), '%PDF-1.7', 'utf8')
writeFileSync(join(project, 'figures', 'b.pdf'), '%PDF-1.7', 'utf8')

// ── fake Cordis host ────────────────────────────────────────────────────────
const registeredTools = new Map()
const registeredRoutes = new Map()
let skillProvider = null
const logLines = []

function makeCtx() {
  const ctx = {
    logger: {
      info: (message) => logLines.push(`info ${message}`),
      warn: (message) => logLines.push(`warn ${message}`),
    },
    effect(fn) {
      fn()
      return { dispose() {} }
    },
    tools: { register: (tool) => registeredTools.set(tool.name, tool) },
    get(name) {
      if (name === 'connection') {
        return {
          fetch: {
            register: ({ path, methods, fetch }) => {
              registeredRoutes.set(path, { methods, fetch })
              return { dispose() {} }
            },
          },
        }
      }
      if (name === 'skills') return { registerProvider: (provider) => { skillProvider = provider } }
      return null
    },
    inject(names, factory) {
      // A real Cordis scope exposes the injected services as properties too.
      const scoped = {
        ...ctx,
        logger: ctx.logger,
        skills: ctx.get('skills'),
        connection: ctx.get('connection'),
        get: (name) => ctx.get(name),
        effect: (fn) => ctx.effect(fn),
      }
      factory(scoped)
    },
  }
  return ctx
}

const plugin = await load('index.js')
assert.equal(plugin.VERSION, PKG.version, 'plugin version')
assert.equal(plugin.name, 'paper-claw', 'loader identity')

const config = {
  installDir: engineRoot,
  port: 3999,
  apiKeyEnv: 'PAPER_CLAW_API_KEY',
  defaultProvider: 'codex',
  exposeSkills: true,
  skillRank: 600,
  allowLaunch: false,
  timeoutMs: 600_000,
}
plugin.apply(makeCtx(), config)

// ── 1) tool surface ─────────────────────────────────────────────────────────
const expectedTools = [
  'paper_claw_status', 'paper_claw_skills', 'paper_claw_skill', 'paper_claw_progress',
  'paper_claw_knowledge', 'paper_claw_advisor', 'paper_claw_image', 'paper_claw_ask', 'paper_claw_launch',
  'paper_claw_pipeline',
  'paper_claw_news', 'paper_claw_autoresearch',
]
assert.deepEqual([...registeredTools.keys()].sort(), [...expectedTools].sort(), 'twelve tools registered')
for (const tool of registeredTools.values()) {
  assert.equal(typeof tool.execute, 'function', `${tool.name} has execute`)
  assert.equal(tool.parameters?.type, 'object', `${tool.name} declares an object schema`)
  assert.equal(typeof tool.output?.render, 'function', `${tool.name} declares a render`)
}

// ── 2) skills provider (DSH catalog) ───────────────────────────────────────
assert.ok(skillProvider, 'skills provider registered')
// DSH calls the registered factory with a control object and uses what it returns.
const provider = skillProvider({})
assert.equal(provider.name, 'paper-claw', 'provider id')
const catalog = await provider.list({})
assert.equal(catalog.complete, true, 'catalog complete')
assert.ok(catalog.candidates.length > 50, 'skill catalog is populated')
const paperCandidate = catalog.candidates.find((candidate) => candidate.name === 'aris-paper-write')
assert.ok(paperCandidate, 'paper skill present')
assert.equal(paperCandidate.rank, 600, 'candidate rank from config')
assert.equal(paperCandidate.provider, 'paper-claw', 'candidate provider id')
const loaded = await provider.get(paperCandidate, {})
assert.ok(loaded.content.length > 1_000, 'provider returns the skill body')

// ── 2b) harness skill directory link farm ───────────────────────────────────
// DSH discovers skills from <DSH_HOME>/skills and watches that root, which is
// how the packaged skills reach the catalog and `/名字` invocation.
process.env.DSH_HOME = join(work, 'dsh-home')
const { clearSkillLinks, skillLinkStatus, syncSkillLinks } = await load('lib/skill-links.js')
const quiet = { info() {}, warn() {} }
const farm = syncSkillLinks({ installDir: paperClawRoot }, quiet)
assert.equal(farm.ok, true, 'link farm built')
assert.ok(farm.linked >= 100, `linked ${farm.linked} of ${farm.total} skills`)
assert.equal(farm.skipped, 0, 'every packaged skill has DSH-compatible frontmatter')
assert.equal(skillLinkStatus({ installDir: paperClawRoot }).linked, farm.linked, 'status matches the farm')
assert.equal(syncSkillLinks({ installDir: paperClawRoot }, quiet).linked, farm.linked, 're-sync is idempotent')
// A directory the user made by hand must survive a sync and a clear.
mkdirSync(join(process.env.DSH_HOME, 'skills', 'my-own-skill'), { recursive: true })
syncSkillLinks({ installDir: paperClawRoot }, quiet)
assert.ok(existsSync(join(process.env.DSH_HOME, 'skills', 'my-own-skill')), 'user skill dir untouched')
assert.equal(clearSkillLinks(quiet).removed, farm.linked, 'clear removes exactly our links')
assert.ok(existsSync(join(process.env.DSH_HOME, 'skills', 'my-own-skill')), 'clear keeps the user skill dir')

// ── 3) panel routes ────────────────────────────────────────────────────────
const routes = [...registeredRoutes.keys()].map((path) => path.replace('/api/paper-claw/', ''))
const expectedRoutes = [
  'status', 'settings', 'settings/save', 'settings/test', 'launch', 'progress', 'discover',
  'roots/add', 'roots/remove', 'skills/search', 'skills/link', 'run', 'run/list', 'run/clear',
  'models/state', 'models/save', 'models/probe',
  'knowledge/search', 'knowledge/read', 'knowledge/stages', 'knowledge/digest',
  'advisor/review', 'advisor/plan', 'advisor/critique', 'advisor/history',
  'image/generate', 'timeline',
  'pipeline/list', 'pipeline/start', 'pipeline/act', 'pipeline/get',
  'news/list', 'news/search', 'news/digest', 'news/config',
  'autoresearch/list', 'autoresearch/start', 'autoresearch/act', 'autoresearch/get',
]
assert.deepEqual(routes.sort(), [...expectedRoutes].sort(), `panel routes\n got: ${routes.join(', ')}`)

const call = async (path, body = {}) => {
  const entry = registeredRoutes.get(`/api/paper-claw/${path}`)
  assert.ok(entry, `route ${path} registered`)
  const response = await entry.fetch(new Request(`http://dsh.local/api/paper-claw/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
  return { status: response.status, body: await response.json() }
}

// ── 4) status: the panel's first paint ─────────────────────────────────────
const status = await call('status')
assert.equal(status.status, 200, 'status 200')
assert.equal(status.body.version, PKG.version, 'status reports version')
assert.equal(status.body.loaded.version, PKG.version, 'load stamp written')
assert.equal(status.body.loaded.pid, process.pid, 'load stamp pid')
assert.ok(status.body.loaded.routeCount >= expectedRoutes.length, 'route stamp written')
assert.ok(status.body.skills.total > 50, 'status sees the skill catalog')
assert.equal(status.body.server.up, false, 'paper-claw service is offline in the test')
assert.equal(status.body.runtime.apiKeyConfigured, false, 'no app key configured yet')
assert.equal(status.body.models.total, 4, 'four roles reported')
assert.equal(status.body.usage.used, true, 'loading a skill through DSH counts as usage')
assert.ok(status.body.usage.skillTotal >= 1, 'skill counter incremented')

// ── 5) knowledge base ──────────────────────────────────────────────────────
const search = await call('knowledge/search', { query: '论文写作', limit: 5 })
assert.ok(search.body.total > 50, 'knowledge index covers the skill library')
assert.ok(search.body.skills.length > 0, 'intent search returns rows')
assert.ok(
  search.body.skills.slice(0, 3).some((skill) => skill.name === 'aris-paper-write'),
  `Chinese intent reaches the writing skill (got ${search.body.skills.map((skill) => skill.name).join(', ')})`,
)

// A paraphrase with no literal skill name must still land on the right family.
const figureSearch = await call('knowledge/search', { query: '画论文示意图', limit: 5 })
assert.ok(
  figureSearch.body.skills.some((skill) => /figure|illustration|diagram/.test(skill.name)),
  `figure intent reaches figure skills (got ${figureSearch.body.skills.map((skill) => skill.name).join(', ')})`,
)

// 方法主图必须命中内置的顶会架构图技能，而不是随便一个 figure 技能。
const methodFigure = await call('knowledge/search', { query: '画方法主图', limit: 5 })
assert.ok(
  methodFigure.body.skills.some((skill) => skill.name === 'topconf-figure'),
  `方法主图意图命中 topconf-figure (got ${methodFigure.body.skills.map((skill) => skill.name).join(', ')})`,
)
// 医学写作是重点场景：意图必须落到内置的 nature-writing。
const medical = await call('knowledge/search', { query: '写医学文章', limit: 5 })
assert.ok(
  medical.body.skills.some((skill) => skill.name === 'nature-writing'),
  `医学写作意图命中 nature-writing (got ${medical.body.skills.map((skill) => skill.name).join(', ')})`,
)
const medicalSkill = await call('knowledge/read', { name: 'nature-writing' })
assert.equal(medicalSkill.status, 200, '内置 nature-writing 可读')
assert.ok(medicalSkill.body.content.length > 200, '医学写作技能正文非空')

const figureSkill = await call('knowledge/read', { name: 'topconf-figure' })
assert.equal(figureSkill.status, 200, '内置 topconf-figure 可读')
assert.ok(figureSkill.body.content.includes('语义合同'), '技能正文是顶会架构图工作流')
assert.ok(figureSkill.body.content.includes('质量门'), '技能正文包含质量门')

const read = await call('knowledge/read', { name: 'aris-paper-write' })
assert.equal(read.status, 200, 'read one skill')
assert.ok(read.body.content.length > 1_000, 'skill body is the real markdown')
assert.ok(read.body.content.includes('#'), 'body looks like markdown')

const stages = await call('knowledge/stages')
assert.ok(stages.body.stages.length > 3, 'catalog has lifecycle stages')
assert.ok(stages.body.total > 50, 'stage total')

const missing = await call('knowledge/read', { name: 'no-such-skill' })
assert.equal(missing.status, 500, 'unknown skill is an error')
assert.ok(String(missing.body.error).includes('没有技能'), 'error names the problem')

// ── 6) model registry: roles, fallback, masking ────────────────────────────
const models = await call('models/state')
assert.equal(models.body.models.providers.length, 1, 'seeded one provider from paper-claw .env')
assert.equal(models.body.models.providers[0].hasKey, true, 'seeded provider carries the relay key')
assert.equal(models.body.models.providers[0].apiKey, '', 'key is never returned to the browser')
assert.ok(models.body.models.providers[0].apiKeyHint.includes('…'), 'masked hint returned')
assert.equal(models.body.models.roles.worker.model, models.body.models.providers[0].model, 'worker bound to the relay model')
assert.equal(models.body.health.rows.find((row) => row.key === 'advisor').ready, false, 'advisor unbound on first run')

const saved = await call('models/save', {
  providers: [
    { id: 'relay', label: '中转', kind: 'openai', baseUrl: 'https://relay.example/v1', model: 'deepseek-v4', models: ['deepseek-v4', 'gpt-5.1'], enabled: true },
    { id: 'gpt', label: 'GPT 官方', kind: 'openai', baseUrl: 'https://api.example/v1', apiKey: 'sk-primary', model: 'gpt-5.1', enabled: true },
    { id: 'img', label: '画图', kind: 'openai', baseUrl: 'https://img.example/v1', apiKey: 'sk-image', model: 'gpt-image-1', enabled: true },
  ],
  roles: {
    advisor: { providerId: 'gpt', model: 'gpt-5.1', fallback: [{ providerId: 'relay', model: 'deepseek-v4' }] },
    worker: { providerId: 'relay', model: 'deepseek-v4', fallback: [] },
    image: { providerId: 'img', model: 'gpt-image-1', fallback: [] },
  },
})
assert.equal(saved.status, 200, 'models saved')
assert.equal(saved.body.health.ready, 3, 'three roles ready')
assert.equal(saved.body.health.complete, false, 'reviewer still unbound')
const advisorRow = saved.body.health.rows.find((row) => row.key === 'advisor')
assert.equal(advisorRow.ready, true, 'advisor ready')
assert.equal(advisorRow.fallbackCount, 1, 'advisor has one fallback link')

const rgba = await load('lib/models.js')
const document = rgba.readModels()
const resolved = rgba.resolveRole(document, 'advisor')
assert.equal(resolved.chain.length, 2, 'fallback chain resolved')
assert.deepEqual(resolved.chain.map((link) => link.providerId), ['gpt', 'relay'], 'primary first, then fallback')
assert.equal(resolved.primary.model, 'gpt-5.1', 'primary model')
assert.equal(rgba.resolveRole(document, 'reviewer').missing, '未绑定模型', 'unbound role reports why')

// mask round-trip: an empty key in a later save must not wipe the stored one
await call('models/save', { providers: [{ id: 'gpt', label: 'GPT 官方', kind: 'openai', baseUrl: 'https://api.example/v1', apiKey: '', model: 'gpt-5.1', enabled: true }] })
const after = rgba.readModels()
assert.equal(after.providers.find((provider) => provider.id === 'gpt').apiKey, 'sk-primary', 'blank key keeps the stored secret')

// per-role endpoint: a role's own key/base URL wins over any shared provider
await call('models/save', {
  providers: [{ id: 'relay', label: '中转', kind: 'openai', baseUrl: 'https://relay.example/v1', model: 'deepseek-v4', enabled: true }],
  roles: {
    advisor: { providerId: 'gpt', api: { kind: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant-self', model: 'claude-sonnet-4-5' } },
    worker: { providerId: 'relay', model: 'deepseek-v4' },
  },
})
const selfDoc = rgba.readModels()
const selfResolved = rgba.resolveRole(selfDoc, 'advisor')
assert.equal(selfResolved.mode, 'self', 'a role with its own endpoint resolves self first')
assert.equal(selfResolved.primary.providerId, 'self:advisor', 'own endpoint is the primary link')
assert.equal(selfResolved.primary.kind, 'anthropic', 'own kind is kept')
assert.equal(selfResolved.primary.apiKey, 'sk-ant-self', 'own key is stored')
assert.equal(rgba.roleHealth(selfDoc).rows.find((row) => row.key === 'advisor').ready, true, 'self-configured role is ready')
const maskedSelf = rgba.maskModels(selfDoc)
assert.equal(maskedSelf.roles.advisor.api.apiKey, '', 'role key never returns to the browser')
assert.ok(maskedSelf.roles.advisor.api.apiKeyHint.includes('…'), 'role key is masked')

// a later save that only carries providers must not wipe the role endpoint
await call('models/save', { providers: [{ id: 'relay', label: '中转', kind: 'openai', baseUrl: 'https://relay.example/v1', model: 'deepseek-v4', enabled: true }] })
assert.equal(rgba.readModels().roles.advisor.api.baseUrl, 'https://api.anthropic.com', 'providers-only save keeps role endpoint')

// blank key from the browser keeps the stored role secret
await call('models/save', { roles: { advisor: { api: { kind: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: '', model: 'claude-sonnet-4-5' } } } })
assert.equal(rgba.readModels().roles.advisor.api.apiKey, 'sk-ant-self', 'blank role key keeps the stored secret')

// ── 7) progress: real milestone math ───────────────────────────────────────
const added = await call('roots/add', { roots: [join(work, 'prodect')] })
assert.deepEqual(added.body.accepted, [join(work, 'prodect')], 'root accepted')
const progress = await call('progress')
assert.equal(progress.body.configured, true, 'roots configured')
const scanned = progress.body.projects.find((item) => item.name === 'demo-paper')
assert.ok(scanned, 'demo project discovered')
assert.ok(scanned.detail.sections >= 3, 'sections counted')
assert.ok(scanned.detail.bibEntries >= 12, 'bibliography counted')
assert.ok(scanned.detail.figures >= 2, 'figures counted')
assert.ok(scanned.pdf, 'compiled PDF detected')
assert.ok(scanned.activity?.file, 'latest activity reported')
assert.ok(scanned.progress >= 70, `progress is plausible (${scanned.progress}%)`)
assert.equal(scanned.milestones.find((item) => item.id === 'review').done, true, 'review milestone set')
assert.equal(scanned.milestones.find((item) => item.id === 'rebuttal').done, false, 'rebuttal milestone open')

const discovery = await call('discover', { base: join(work, 'prodect') })
assert.ok(discovery.body.candidates.some((candidate) => candidate.path === project), 'discovery finds the project dir')
assert.equal(discovery.body.candidates.find((candidate) => candidate.path === project).added, true, 'already-added candidates are marked')

// ── 8) runs and history ────────────────────────────────────────────────────
const stateLib = await load('lib/state.js')
stateLib.recordRun({ id: 'r1', skill: 'aris-paper-write', project: 'demo-paper', status: 'done', startedAt: Date.now(), durationMs: 1200, output: '写好了引言', error: '' })
stateLib.recordRun({ id: 'r2', skill: '', project: 'demo-paper', status: 'error', startedAt: Date.now(), durationMs: 10, output: '', error: '模型未绑定' })
const runs = await call('run/list')
assert.equal(runs.body.runs.length, 2, 'two runs in history')
assert.equal(runs.body.runs[0].id, 'r2', 'newest first')
assert.equal(stateLib.findRun('r1').skill, 'aris-paper-write', 'run lookup by id')
const cleared = await call('run/clear')
assert.equal(cleared.status, 200, 'history cleared')
assert.equal((await call('run/list')).body.runs.length, 0, 'history empty after clear')

// a run without a usable worker must fail loudly and record the failure
const directRun = await call('run', { mode: 'direct', message: '写点什么', projectPath: project })
assert.equal(directRun.status, 200, 'run accepted (async)')
await new Promise((resolve) => setTimeout(resolve, 400))
const afterRun = await call('run/list')
const recorded = afterRun.body.runs.find((run) => run.id === directRun.body.id)
assert.ok(recorded, 'async run recorded')
assert.equal(recorded.status, 'error', 'direct mode without a bound model fails')
assert.ok(/未绑定|缺少|候选/.test(recorded.error), `failure explains itself: ${recorded.error}`)

// ── 9) advisor without a reachable model degrades honestly ─────────────────
const review = await call('advisor/review', { projectPath: project })
assert.equal(review.status, 200, 'review endpoint answers')
assert.equal(review.body.review.ok, false, 'review failed without network')
assert.ok(review.body.review.verdict.length > 0, 'verdict has a fallback string')
assert.ok(review.body.review.attempts.length > 0, 'attempts recorded for debugging')

const history = await call('advisor/history')
assert.equal(history.body.reviews.length, 1, 'review persisted')
assert.ok(history.body.timeline.some((event) => event.kind === 'review'), 'timeline includes the review')

const planError = await call('advisor/plan', { projectPath: project, goal: '' })
assert.equal(planError.status, 500, 'plan needs a goal')

const imageError = await call('image/generate', { prompt: '示意图' })
assert.equal(imageError.status, 200, 'image endpoint answers')
assert.equal(imageError.body.ok, false, 'image fails without a reachable provider')

// ── 10) callers: envelope handling ─────────────────────────────────────────
const callers = await load('lib/callers.js')
assert.equal(callers.extractText({ choices: [{ message: { content: 'hello' } }] }), 'hello', 'openai envelope')
assert.equal(callers.extractText({ content: [{ text: 'a' }, { text: 'b' }] }), 'a\nb', 'anthropic envelope')
assert.equal(callers.extractText({ candidates: [{ content: { parts: [{ text: 'g' }] } }] }), 'g', 'gemini envelope')
assert.deepEqual(callers.parseJsonAnswer('```json\n{"ok":1}\n```'), { ok: 1 }, 'fenced JSON')
assert.deepEqual(callers.parseJsonAnswer('前缀 {"a":[1,2]} 后缀'), { a: [1, 2] }, 'embedded JSON')
assert.equal(callers.parseJsonAnswer('not json'), null, 'garbage is rejected')

const noModel = await callers.chat({ messages: [{ role: 'user', content: 'x' }] })
assert.equal(noModel.ok, false, 'chat without a model refuses')
assert.ok(noModel.error.includes('model'), 'refusal names the missing field')

const badUrl = await callers.chat({ baseUrl: '', apiKey: 'k', model: 'm', messages: [], timeoutMs: 1_000 })
assert.equal(badUrl.ok, false, 'empty base URL refused')
assert.ok(badUrl.error.includes('base URL'), 'refusal names the missing field')

// ── 11) settings: safe writes only ─────────────────────────────────────────
const settings = await call('settings')
assert.equal(settings.status, 200, 'settings 200')
assert.equal(settings.body.config.installDir, engineRoot, 'install dir reported')
assert.ok(settings.body.runtime.codex.wireApi === 'responses' || settings.body.runtime.codex.wireApi === undefined, 'wire_api untouched')
assert.equal(settings.body.runtime.envKeyName.length > 0, true, 'env key name resolved')

const saveSettings = await call('settings/save', { settings: { allowLaunch: true, timeoutMs: 900_000 } })
assert.equal(saveSettings.status, 200, 'settings saved')
const savedState = stateLib.loadState()
assert.equal(savedState.settings.allowLaunch, true, 'override persisted')
assert.equal(stateLib.loadState().settings.timeoutMs, 900_000, 'second override persisted')

const apiKeySave = await call('settings/save', { apiKey: 'paper-claw-api-abc' })
assert.equal(apiKeySave.status, 200, 'app key saved')
assert.equal(stateLib.loadState().apiKey, 'paper-claw-api-abc', 'app key persisted')
const statusAfter = await call('status')
assert.equal(statusAfter.body.runtime.apiKeyConfigured, true, 'panel sees the key')
assert.equal(statusAfter.body.runtime.apiKeySource, '面板（state.json）', 'key source reported')

const masked = await call('settings')
assert.equal(masked.body.apiKeyMasked.includes('…'), true, 'settings masks the key')
assert.ok(!JSON.stringify(masked.body).includes('paper-claw-api-abc'), 'full key never leaves the host')

// ── 12) launch stays gated ─────────────────────────────────────────────────
// The gate must hold while allowLaunch is false; turn it back off explicitly so
// this test can never spawn the real application.
await call('settings/save', { settings: { allowLaunch: false } })
const launch = await call('launch')
assert.equal(launch.status, 403, 'launch refused with allowLaunch=false')
assert.ok(String(launch.body.error).includes('allowLaunch'), 'refusal explains the gate')

// ── 13) tools execute offline ──────────────────────────────────────────────
const exec = { signal: AbortSignal.timeout(5_000) }
const statusTool = await registeredTools.get('paper_claw_status').execute({}, exec)
assert.ok(statusTool.skills.total > 50, 'status tool sees the catalog')
assert.ok(statusTool.rendered.includes('paper-claw'), 'status tool renders text')
assert.equal(statusTool.apiKeyConfigured, true, 'status tool sees the saved key')

const knowledgeTool = await registeredTools.get('paper_claw_knowledge').execute({ action: 'search', query: '消融', limit: 3 }, exec)
assert.ok(knowledgeTool.skills.length > 0, 'knowledge tool searches')
assert.ok(knowledgeTool.rendered.includes('知识库'), 'knowledge tool renders text')
const knowledgeRead = await registeredTools.get('paper_claw_knowledge').execute({ action: 'read', name: 'aris-paper-write' }, exec)
assert.ok(knowledgeRead.content.length > 1_000, 'knowledge tool reads a body')

const progressTool = await registeredTools.get('paper_claw_progress').execute({ root: join(work, 'prodect') }, exec)
assert.ok(progressTool.projects.length > 0, 'progress tool scans a root')

const launchTool = await registeredTools.get('paper_claw_launch')
await assert.rejects(() => launchTool.execute({}, exec), /allowLaunch|允许启动|关闭/, 'launch tool stays gated')

const advisorTool = await registeredTools.get('paper_claw_advisor').execute({ action: 'review', projectPath: project }, exec)
assert.ok(advisorTool.review, 'advisor tool returns a review record')

// ── 14) state file hygiene ─────────────────────────────────────────────────
const raw = JSON.parse((await import('node:fs')).readFileSync(join(work, 'state.json'), 'utf8'))
assert.equal(raw.version, 1, 'state version')
assert.ok(raw.loadedAt > 0 && raw.routesAt > 0, 'stamps present')
assert.ok(Array.isArray(raw.projectRoots), 'roots persisted')

// BOM tolerance: a state file written by PowerShell must still load.
writeFileSync(join(work, 'state.json'), `\uFEFF${JSON.stringify({ ...raw, projectRoots: ['B:\\bom-root'] })}`, 'utf8')
assert.deepEqual(stateLib.loadState().projectRoots, ['B:\\bom-root'], 'BOM-prefixed state loads')

rmSync(work, { recursive: true, force: true })
console.log(`smoke OK — ${registeredTools.size} tools, ${registeredRoutes.size} routes, ${search.body.total} skills, ${(await call('pipeline/list')).body.templates.length} pipelines, state ${join(work, 'state.json')} cleaned`)
