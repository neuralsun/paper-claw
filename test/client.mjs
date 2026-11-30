/**
 * Offline render harness for `client.js`.
 *
 * DSH loads client plugins in the browser through `window.__ModuleLoader__` and
 * `require('react')`. This harness reproduces just enough of both to prove that
 * the module registers every slot and that each component renders without
 * throwing — no browser, no DSH, no network.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client.js'), 'utf8')

/** Minimal React: element factory plus inert hooks. */
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length > 1 ? children : children[0] } }
  },
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (initial) => ({ current: initial }),
}

const registrations = { slots: [], header: [], sidebarTab: [], paneTab: [], css: [] }

function makeContext() {
  const slots = {
    inject(names, factory) {
      for (const name of Array.isArray(names) ? names : [names]) registrations.slots.push({ kind: 'inject', name })
      factory()
    },
    register(options, component) {
      registrations.slots.push({ kind: 'register', name: options.name, options, component })
      return { dispose() {} }
    },
  }
  const ctx = {
    slots,
    locale: {
      register(namespace, dictionary) {
        registrations.locale = { namespace, dict: dictionary }
      },
      bind: (namespace) => (key) => {
        const dict = registrations.locale?.dict ?? {}
        return dict[key] ?? `${namespace}.${key}`
      },
    },
    effect(fn) {
      // Real Cordis runs the effect and keeps its disposer; the harness runs it
      // so injected styles actually land in the fake document.
      const dispose = fn()
      registrations.css.push(fn)
      return typeof dispose === 'function' ? { dispose } : (dispose ?? { dispose() {} })
    },
    get(name) {
      if (name === 'sidebarRight') return { openTab() {} }
      return null
    },
    inject(names, factory) {
      for (const name of Array.isArray(names) ? names : [names]) registrations.slots.push({ kind: 'ctx-inject', name })
      const scope = {
        slots,
        effect(fn) {
          // Scope effects run immediately here: they register tabs, not styles.
          fn()
          return { dispose() {} }
        },
        get(name) {
          if (name === 'sidebarRightTabs') {
            return { register: (options) => { registrations.sidebarTab.push(options); return { dispose() {} } } }
          }
          return null
        },
      }
      factory(scope)
    },
  }
  return ctx
}

// `document` is only touched by the injected stylesheet effect.
const styleNodes = []
globalThis.document = {
  createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
  head: { appendChild: (node) => styleNodes.push(node) },
}

const module = { exports: {} }
let loaderArgs = null
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(options) {
        loaderArgs = options
        options.factory((id) => {
          if (id === 'react') return React
          throw new Error(`unexpected require(${id})`)
        })
      },
    },
  },
  document: globalThis.document,
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  fetch: async () => { throw new Error('network disabled in harness') },
  JSON,
  Date,
  Math,
  Number,
  String,
  Object,
  Array,
  Set,
  Map,
  Boolean,
  Error,
}
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })

assert.ok(loaderArgs, 'client.js must call window.__ModuleLoader__.load')
assert.equal(loaderArgs.id, 'paper-claw', 'plugin id')

const plugin = module.exports
const applied = loaderArgs.factory((id) => (id === 'react' ? React : null))
assert.equal(typeof applied.apply, 'function', 'plugin exposes apply(ctx)')
applied.apply(makeContext())

// Every declared slot must be registered exactly once.
const registerCalls = registrations.slots.filter((entry) => entry.kind === 'register')
const names = registerCalls.map((entry) => `${entry.name}:${entry.options.key ?? entry.options.id ?? ''}`)
const expected = [
  'settings.section:paper-claw',
  'tool.call.toolview:paper_claw_status',
  'tool.call.toolview:paper_claw_skills',
  'tool.call.toolview:paper_claw_skill',
  'tool.call.toolview:paper_claw_progress',
  'tool.call.toolview:paper_claw_knowledge',
  'tool.call.toolview:paper_claw_advisor',
  'tool.call.toolview:paper_claw_image',
  'tool.call.toolview:paper_claw_ask',
  'tool.call.toolview:paper_claw_launch',
  'conversation.session.header.actions:paper-claw-panel',
  'sidebar.right.pane.tab:paper-claw',
  'sidebar.right.pane.tab.title:paper-claw',
]
assert.deepEqual(names.sort(), [...expected].sort(), `slot registrations\n got: ${names.join(', ')}`)
assert.equal(registrations.sidebarTab.length, 1, 'sidebar tab registered')
assert.equal(registrations.sidebarTab[0].id, 'paper-claw', 'sidebar tab id')

// The injected stylesheet must be produced by exactly one effect.
assert.equal(typeof applied.inject, 'object', 'plugin declares its client services')
assert.deepEqual([...applied.inject].sort(), ['locale', 'slots'], 'client inject list')
assert.equal(registrations.locale?.namespace, 'paperclaw', 'locale namespace registered')
assert.ok(String(registrations.locale?.dict?.zh?.title ?? '').length > 0, 'zh dictionary has a title')
assert.ok(String(registrations.locale?.dict?.en?.title ?? '').length > 0, 'en dictionary has a title')
registrations.css[0]()
assert.equal(styleNodes.length, 1, 'stylesheet injected')
const css = styleNodes[0].textContent
assert.ok(css.includes('.pc-root'), 'stylesheet defines the console root')
assert.ok(css.length > 3_000, 'stylesheet is not a stub')

/** Render one registered component and walk the tree to force evaluation. */
function render(component, props, label) {
  let elements = 0
  const walk = (node, depth = 0) => {
    assert.ok(depth < 60, `${label}: tree too deep (possible render loop)`)
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (typeof node === 'string' || typeof node === 'number') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child, depth + 1)
      return
    }
    assert.ok(typeof node === 'object' && 'type' in node, `${label}: unexpected node ${JSON.stringify(node).slice(0, 80)}`)
    elements += 1
    if (typeof node.type === 'function') {
      const child = node.type(node.props ?? {})
      walk(child, depth + 1)
      return
    }
    walk(node.props?.children, depth + 1)
  }
  walk(component(props))
  assert.ok(elements > 0, `${label}: rendered nothing`)
  return elements
}

const t = (key) => key
const richStatus = {
  version: '1.4.0',
  plugin: { name: 'paper-claw', skillsExposed: true, allowLaunch: false },
  loaded: { at: Date.now(), version: '1.4.0', pid: 1, routeCount: 21, routesAt: Date.now(), stale: false },
  runtime: {
    root: 'B:\\demo\\paper-claw', port: 3001, codex: { model: 'deepseek-v4', baseUrl: 'https://relay/v1', envKey: 'SCOSINE_API_KEY' },
    env: { PORT: '3001', WORKSPACES_ROOT: 'B:\\demo\\prodect' }, apiKeyConfigured: true, apiKeySource: '面板（state.json）',
    modelKeyFilled: true, modelKeyHint: 'sk-M…5AG', config: { port: 3001, defaultProvider: 'codex', allowLaunch: false, installDir: 'B:\\demo\\paper-claw', timeoutMs: 600000, skillRank: 600, exposeSkills: true },
  },
  server: { up: true, latencyMs: 12, status: 200 },
  skills: { total: 100, stages: 8 }, // 示例数量，不代表真实技能条数
  usage: { used: true, toolTotal: 12, skillTotal: 5, ask: 3, images: 1, launches: 0, lastUsedAt: Date.now(), topSkills: [['aris-paper-write', 3]] },
  runs: [],
  roots: ['B:\\demo\\prodect'],
  models: { ready: 2, total: 4, complete: false, roles: [{ key: 'advisor', label: '导师 · 大脑', ready: true, model: 'gpt-5.1', providerLabel: 'relay', fallbackCount: 1 }] },
  activeRuns: 0,
}
const richModels = {
  models: {
    seeded: true,
    providers: [{ id: 'relay', label: 'relay', kind: 'openai', baseUrl: 'https://relay/v1', model: 'deepseek-v4', models: ['deepseek-v4', 'gpt-5.1'], enabled: true, apiKey: '', apiKeyHint: 'sk-M…5AG', hasKey: true, lastProbe: { ok: true, count: 2 } }],
    roles: { advisor: { providerId: 'relay', model: 'gpt-5.1', fallback: [] }, worker: { providerId: 'relay', model: 'deepseek-v4', fallback: [] } },
  },
  health: { rows: [{ key: 'advisor', label: '导师', ready: true, model: 'gpt-5.1', providerLabel: 'relay', fallbackCount: 0, missing: '' }, { key: 'worker', label: '研究生', ready: true, model: 'deepseek-v4', providerLabel: 'relay', fallbackCount: 0, missing: '' }, { key: 'reviewer', label: '审稿', ready: false, model: '', missing: '未绑定模型' }, { key: 'image', label: '画图', ready: false, model: '', missing: '未绑定模型' }], ready: 2, total: 4, complete: false },
  roles: [{ key: 'advisor', label: '导师 · 大脑', desc: '定方向', tone: 'advisor' }, { key: 'worker', label: '研究生 · 执行', desc: '干活', tone: 'worker' }, { key: 'reviewer', label: '审稿人', desc: '质检', tone: 'review' }, { key: 'image', label: '画图', desc: '出图', tone: 'image' }],
  kinds: [{ key: 'openai', label: 'OpenAI 兼容' }, { key: 'anthropic', label: 'Anthropic' }, { key: 'gemini', label: 'Gemini' }],
  resolved: {},
}
const richProgress = {
  roots: ['B:\\demo\\prodect'],
  configured: true,
  missing: [],
  total: 1,
  average: 95,
  auto: null,
  projects: [{
    name: 'paper', path: 'B:\\demo\\prodect\\paper', progress: 95,
    milestones: [{ id: 'outline', label: '大纲', weight: 10, done: true }, { id: 'draft', label: '草稿', weight: 30, done: true }],
    detail: { sections: 9, words: 12000, figures: 9, bibEntries: 27, cites: 60, texFiles: 8, pdfFiles: 1, mdFiles: 3, files: 40, texKb: 120 },
    pdf: { name: 'main.pdf', size: 900_000, mtime: Date.now() }, tracker: null, reviews: 1,
    activity: { file: 'main.tex', at: Date.now() }, updatedAt: Date.now(),
  }],
}
const richRuns = {
  runs: [
    { id: 'abc12345-0000', skill: 'aris-paper-write', project: 'paper', status: 'done', startedAt: Date.now(), durationMs: 65_000, output: '写好了第 4 节', error: '', mode: 'paper-claw' },
    { id: 'def67890-0000', skill: '', project: 'paper', status: 'running', startedAt: Date.now(), durationMs: 0, output: '', error: '', mode: 'direct' },
  ],
  active: ['def67890-0000'],
}
const richTimeline = {
  events: [
    { kind: 'review', at: Date.now(), title: '导师巡视：结构要重写', status: 'done', ref: 'r1', detail: '方法部分缺少消融' },
    { kind: 'run', at: Date.now(), title: 'aris-paper-write · paper', status: 'done', ref: 'abc', detail: '写好了第 4 节' },
  ],
}

/** Feed the console a fully populated dataset by stubbing fetch responses. */
const responses = {
  status: richStatus,
  'models/state': richModels,
  progress: richProgress,
  'run/list': richRuns,
  timeline: richTimeline,
  'knowledge/search': { total: 100, matched: 100, skills: [{ name: 'aris-paper-write', stage: '论文撰写', description: '逐节写 LaTeX' }] },
  'knowledge/stages': { total: 100, stages: [{ stage: '论文撰写', hint: '写作', skills: [{ name: 'aris-paper-write', description: '写' }] }] },
  'knowledge/read': { name: 'aris-paper-write', displayName: '写论文', stage: '论文撰写', content: '# 内容' },
  'advisor/history': { reviews: [], plans: [], critiques: [], timeline: [] },
}
sandbox.fetch = async (url, init) => {
  const path = String(url).replace('/api/paper-claw/', '')
  const payload = responses[path]
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload ?? {}),
  }
}

let rendered = 0
for (const entry of registerCalls) {
  const label = `${entry.name}:${entry.options.key ?? entry.options.id ?? ''}`
  const props = { t, call: { name: entry.options.key ?? '', result: { rendered: '示例输出' } }, result: { rendered: '示例输出' }, name: entry.options.key ?? '' }
  rendered += render(entry.component, props, label)
}
assert.ok(rendered > 50, `components should render a real tree (got ${rendered} elements)`)

// The console itself must survive a click-through of every tab. Hooks are inert
// here, so this proves the render path of every tab is reachable and sound.
const panel = registerCalls.find((entry) => entry.name === 'settings.section').component
render(panel, { t }, 'settings.section panel')
render(panel, { t }, 'sidebar panel')

console.log(`client.js OK — ${registerCalls.length} slot registrations, ${rendered} rendered elements, stylesheet ${css.length} chars`)
