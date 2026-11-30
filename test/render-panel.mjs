/**
 * Real-markup renderer for the panel: loads `client.js` the way DSH does (through
 * `window.__ModuleLoader__.load`), runs `apply(ctx)` against slot stubs, renders the
 * panel with a tiny React implementation (state + effects + render loop), and writes
 * a standalone HTML page. Screenshotting that page is how the design gets reviewed
 * without restarting DSH.
 *
 *   node test/render-panel.mjs [--dark] [--out test/out/panel.html]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const argv = process.argv.slice(2)
const dark = argv.includes('--dark')
const outAt = argv.indexOf('--out')
const outPath = outAt >= 0 ? argv[outAt + 1] : join(here, 'out', dark ? 'panel-dark.html' : 'panel.html')

const source = readFileSync(join(root, 'client.js'), 'utf8')
const cssStart = source.indexOf('const CSS = `') + 'const CSS = `'.length
const css = source.slice(cssStart, source.indexOf('`', cssStart))
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

// ── fixture: realistic panel data ──────────────────────────────────────────
const now = Date.now()
const ago = (minutes) => new Date(now - minutes * 60_000).toISOString()
const FIXTURE = {
  status: {
    version,
    loaded: { version, pid: 51284, routeCount: 31, routesAt: ago(3), stale: false },
    skills: { total: 146, stages: 7 },
    server: { up: true, latencyMs: 41 },
    runtime: { port: 6114, root: '<install>/paper-claw', apiKeyConfigured: true, apiKeySource: 'state', modelKeyFilled: true, modelKeyHint: 'sk-…7f2a' },
    plugin: { ok: true },
    usage: {
      used: true, toolTotal: 128, skillTotal: 34, ask: 12, images: 6,
      lastUsedAt: ago(9),
      topSkills: [['topconf-figure', 9], ['nature-writing', 7], ['aris-paper-write', 5], ['nature-statistics', 4], ['aris-paper-figure', 3], ['nature-response', 2]],
    },
  },
  'models/state': {
    kinds: ['openai', 'anthropic'],
    roles: [{ key: 'advisor' }, { key: 'worker' }, { key: 'review' }, { key: 'image' }],
    models: { providers: [{ id: 'gw', label: '自建网关', kind: 'openai', baseUrl: 'https://gw.local/v1', model: 'gpt-5.4', enabled: true, models: [] }], roles: {} },
    health: {
      complete: true, ready: 4, total: 4,
      rows: [
        { key: 'advisor', label: '导师', ready: true, model: 'gpt-5.4', providerLabel: '自建网关', fallbackCount: 2, missing: '' },
        { key: 'worker', label: '研究生', ready: true, model: 'deepseek-v3.2', providerLabel: '自建网关', fallbackCount: 1, missing: '' },
        { key: 'review', label: '审稿人', ready: true, model: 'gpt-5.4-mini', providerLabel: '自建网关', fallbackCount: 0, missing: '' },
        { key: 'image', label: '画图', ready: true, model: 'gpt-image-1', providerLabel: '自建网关', fallbackCount: 1, missing: '' },
      ],
    },
  },
  timeline: { events: [
    { kind: 'plan', ref: 'r1', title: '研究生：跑通消融实验', status: 'done', at: ago(24), detail: '4/4 组完成，写回 paper-claw-pipeline/ablation.md' },
    { kind: 'review', ref: 'r2', title: '审稿人：指出缺少显著性检验', status: 'done', at: ago(52), detail: '建议补 paired t-test 与效应量' },
    { kind: 'critique', ref: 'r3', title: '导师：方法主图信息密度过高', status: 'done', at: ago(88), detail: '按 topconf-figure 语义合同拆成两张' },
    { kind: 'plan', ref: 'r4', title: '画图：重画 Figure 1', status: 'running', at: ago(120), detail: '原生矢量重建中' },
    { kind: 'plan', ref: 'r5', title: '研究生：解析 12 篇 related work', status: 'done', at: ago(190), detail: '技能 nature-academic-search' },
  ] },
  progress: { stages: [], percent: 0 },
  'run/list': { runs: [] },
  'pipeline/list': { templates: [], runs: [] },
}

// ── tiny React ─────────────────────────────────────────────────────────────
let dirty = false
let currentType = null
let hookIndex = 0
const stateSlots = new Map()
const effectSlots = new Map()

function useState(initial) {
  const list = stateSlots.get(currentType) ?? []
  stateSlots.set(currentType, list)
  const index = hookIndex++
  if (!(index in list)) list[index] = typeof initial === 'function' ? initial() : initial
  const set = (next) => {
    const value = typeof next === 'function' ? next(list[index]) : next
    if (value !== list[index]) { list[index] = value; dirty = true }
  }
  return [list[index], set]
}

const React = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.length > 1 ? children : children[0] } }),
  useState,
  useEffect: (fn) => {
    const list = effectSlots.get(currentType) ?? []
    effectSlots.set(currentType, list)
    if (!list.includes(fn)) list.push(fn)
  },
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (initial) => ({ current: initial }),
}

// ── host stubs ─────────────────────────────────────────────────────────────
const registrations = []
const fakeDocument = {
  head: { appendChild() {} },
  createElement: () => ({ dataset: {}, set textContent(value) { this._text = value }, get textContent() { return this._text }, remove() {} }),
}

const scope = {
  slots: {
    inject(names, factory) { factory() },
    register(options, component) { registrations.push({ name: options.name, options, component }); return { dispose() {} } },
  },
  effect(fn) { fn(); return { dispose() {} } },
  get(name) {
    if (name === 'sidebarRightTabs') return { register: () => ({ dispose() {} }) }
    if (name === 'sidebarRight') return { openTab() {} }
    return null
  },
}

const ctx = {
  slots: scope.slots,
  locale: { register() {}, bind: () => (key) => LABELS[key] ?? key },
  effect(fn) { fn(); return { dispose() {} } },
  get: scope.get,
  inject(names, factory) { factory(scope) },
}

const response = (path) => ({ ok: true, status: 200, text: async () => JSON.stringify(FIXTURE[path] ?? {}) })
const fakeFetch = async (url) => response(String(url).replace('/api/paper-claw/', ''))

let plugin = null
const windowStub = {
  __ModuleLoader__: {
    load(options) { plugin = options.factory(() => React) },
    require: () => React,
  },
}

const runner = new Function(
  'window', 'document', 'fetch', 'console', 'setTimeout', 'clearTimeout', 'navigator', 'requestAnimationFrame', 'Date', 'JSON', 'Math', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Promise', 'URL', 'encodeURIComponent',
  `${source}\nreturn window.__ModuleLoader__`,
)
runner(windowStub, fakeDocument, fakeFetch, console, setTimeout, clearTimeout, { userAgent: 'node' }, (fn) => fn(), Date, JSON, Math, Object, Array, String, Number, Boolean, Promise, URL, encodeURIComponent)

if (!plugin) throw new Error('module factory did not run')
plugin.apply(ctx)

const panelSlot = registrations.find((entry) => entry.name === 'sidebar.right.pane.tab')
  ?? registrations.find((entry) => entry.name === 'settings.section')
if (!panelSlot) throw new Error('panel slot missing: ' + registrations.map((entry) => entry.name).join(', '))

/** Panel copy for the preview: the real strings come from the plugin locale. */
const LABELS = {
  title: 'paper-claw 控制台',
  subtitle: '多模型科研编队 · 导师定方向 · 研究生干活 · 审稿人挑错 · 画图出图 · 技能全内置 · provider 随时换',
  refresh: '刷新',
  section: 'paper-claw',
  tabOverview: '概览', tabModels: '模型编队', tabKnowledge: '知识库',
  tabStudio: '导师工作台', tabProgress: '论文进度', tabPipeline: '流水线', tabSettings: '设置',
}
const t = (key) => LABELS[key] ?? key

// ── serialise ──────────────────────────────────────────────────────────────
const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const UNITLESS = new Set(['opacity', 'zIndex', 'flexGrow', 'flexShrink', 'order', 'lineHeight', 'fontWeight', 'strokeWidth', 'gridRow', 'gridColumn', 'zoom'])
const styleOf = (style) => Object.entries(style)
  .filter(([, value]) => value !== undefined && value !== null)
  .map(([key, value]) => {
    const name = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    const css = typeof value === 'number' && !UNITLESS.has(key) ? `${value}px` : value
    return `${name}:${css}`
  })
  .join(';')

const VOID = new Set(['img', 'input', 'br', 'hr'])
const SVG_LEAF = new Set(['path', 'circle', 'rect', 'stop', 'polyline', 'polygon', 'use', 'line', 'ellipse'])
/** React-style camelCase SVG presentation attributes → real SVG attribute names. */
const SVG_ATTR = {
  stopColor: 'stop-color', stopOpacity: 'stop-opacity',
  strokeWidth: 'stroke-width', strokeDasharray: 'stroke-dasharray', strokeDashoffset: 'stroke-dashoffset',
  strokeLinecap: 'stroke-linecap', strokeLinejoin: 'stroke-linejoin', strokeOpacity: 'stroke-opacity',
  fillOpacity: 'fill-opacity', fillRule: 'fill-rule', clipPath: 'clip-path', textAnchor: 'text-anchor',
}

function renderNode(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (Array.isArray(node)) return node.map(renderNode).join('')
  if (typeof node !== 'object') return escapeHtml(node)
  const { type, props } = node
  if (typeof type === 'function') {
    const previousType = currentType
    const previousIndex = hookIndex
    currentType = type
    hookIndex = 0
    let output
    try { output = type(props ?? {}) } finally { currentType = previousType; hookIndex = previousIndex }
    return renderNode(output)
  }
  const attributes = []
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key === 'children' || key === 'key' || value === null || value === undefined || value === false) continue
    if (key === 'style' && typeof value === 'object') { attributes.push(`style="${styleOf(value)}"`); continue }
    if (key === 'className') { attributes.push(`class="${escapeHtml(value)}"`); continue }
    if (SVG_ATTR[key]) { attributes.push(`${SVG_ATTR[key]}="${escapeHtml(String(value))}"`); continue }
    if (key.startsWith('on')) continue
    if (value === true) { attributes.push(key); continue }
    attributes.push(`${key}="${escapeHtml(String(value))}"`)
  }
  const open = `<${type}${attributes.length ? ' ' + attributes.join(' ') : ''}>`
  if (VOID.has(type)) return open
  if (SVG_LEAF.has(type)) return open.replace(/>$/, ' />')
  return `${open}${renderNode(props?.children)}</${type}>`
}

let html = ''
for (let pass = 0; pass < 30; pass += 1) {
  dirty = false
  html = renderNode(React.createElement(panelSlot.component, { t: (key) => LABELS[key] ?? key }))
  for (const list of effectSlots.values()) for (const fn of list) fn()
  await new Promise((resolve) => setTimeout(resolve, 6))
  if (!dirty) break
}

mkdirSync(dirname(outPath), { recursive: true })
const page = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>paper-claw ${version} panel</title><style>
html,body{margin:0}
body{padding:18px;background:${dark ? '#15171c' : '#f4f5fa'};color:${dark ? '#e7e9f0' : '#1b2133'};
  font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;width:900px;color-scheme:${dark ? 'dark' : 'light'}}
.stage{display:flex;height:1560px}
${css}
</style></head><body><div class="stage">${html}</div></body></html>`
writeFileSync(outPath, page, 'utf8')
console.log(`rendered ${outPath} · ${(page.length / 1024).toFixed(0)} KB · ${dark ? 'dark' : 'light'} · slots ${registrations.length}`)
// The render loop can leave stray handles behind; exit explicitly so callers never hang.
process.exit(0)
