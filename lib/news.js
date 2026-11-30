/**
 * 论文动态：多源抓取 → 归一化 → 落盘 → 聚簇 → 选题种子。
 *
 * 只依赖运行时自带的 fetch，不发 Python、不装包：离线环境里源不可达时
 * 直接把失败写进结果文件，面板照旧能看到「上次成功的数据 + 这次为什么没刷到」。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const FETCH_TIMEOUT_MS = 20_000
const MAX_ITEMS = 120
const RESULTS_KEEP = 400

export const SOURCES = [
  {
    key: 'arxiv',
    label: 'arXiv',
    home: 'https://arxiv.org',
    hint: '预印本，按提交时间倒序；categories 控制学科范围',
    defaults: {
      query: 'large language model OR vision-language model OR AI agent',
      categories: 'cs.AI,cs.LG,cs.CL,cs.CV',
      limit: 20,
    },
  },
  {
    key: 'huggingface',
    label: 'HuggingFace',
    home: 'https://huggingface.co/papers',
    hint: '每日精选论文榜，带社区点赞数',
    defaults: { query: '', limit: 20 },
  },
  {
    key: 'github',
    label: 'GitHub',
    home: 'https://github.com/trending',
    hint: '按 star 排序的科研代码仓库',
    defaults: { query: 'topic:research topic:deep-learning', limit: 12 },
  },
  {
    key: 'semantic',
    label: 'Semantic Scholar',
    home: 'https://www.semanticscholar.org',
    hint: '正式发表文献，带引用数，用来给选题找基线',
    defaults: { query: 'large language model efficiency', limit: 15 },
  },
]

export function dataDir() {
  const base = process.env.PAPER_CLAW_NEWS_DATA_DIR || process.env.PAPER_CLAW_STATE_DIR || join(homedir(), '.dsh', 'paper-claw')
  const dir = join(base, 'news')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

const fileOf = (name) => join(dataDir(), name)
const readJson = (path, fallback) => {
  try {
    if (!existsSync(path)) return fallback
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}
const writeJson = (path, value) => {
  try {
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    return true
  } catch {
    return false
  }
}

const sourceOf = (key) => SOURCES.find((source) => source.key === key) ?? null

export function config() {
  const stored = readJson(fileOf('news-config.json'), {})
  const merged = {}
  for (const source of SOURCES) merged[source.key] = { ...source.defaults, ...(stored[source.key] ?? {}) }
  return merged
}

export function saveConfig(patch = {}) {
  const next = config()
  for (const source of SOURCES) {
    const incoming = patch?.[source.key]
    if (!incoming || typeof incoming !== 'object') continue
    for (const [field, value] of Object.entries(incoming)) {
      if (value === undefined || value === null) continue
      next[source.key][field] = typeof value === 'string' ? value : value
    }
  }
  writeJson(fileOf('news-config.json'), next)
  return next
}

const decode = (text) => String(text ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const clip = (text, size = 460) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > size ? `${value.slice(0, size - 1)}…` : value
}

const asDay = (value) => {
  const stamp = typeof value === 'number' ? value * 1000 : Date.parse(String(value ?? ''))
  if (!Number.isFinite(stamp)) return ''
  return new Date(stamp).toISOString().slice(0, 10)
}

async function request(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'application/json, application/atom+xml, text/xml;q=0.9, */*;q=0.8', 'user-agent': 'paper-claw/1.7 (+https://github.com/neuralsun/paper-claw)' },
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`HTTP ${response.status} ${clip(text, 120)}`)
  return text
}

function parseArxiv(xml, limit) {
  const items = []
  const blocks = String(xml).split('<entry>').slice(1)
  for (const block of blocks) {
    if (items.length >= limit) break
    const id = decode((block.match(/<id>([\s\S]*?)<\/id>/) ?? [])[1] ?? '')
    const title = decode((block.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? '')
    if (!title) continue
    const summary = clip(decode((block.match(/<summary>([\s\S]*?)<\/summary>/) ?? [])[1] ?? ''))
    const published = asDay((block.match(/<published>([\s\S]*?)<\/published>/) ?? [])[1] ?? '')
    const categories = [...block.matchAll(/term="([^"]+)"/g)].map((match) => match[1]).slice(0, 4)
    const authors = [...block.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((match) => decode(match[1])).slice(0, 6)
    items.push({
      id: id || title, title, summary, url: id.replace('http://', 'https://'), published,
      authors, tags: categories, extra: categories[0] ?? '',
    })
  }
  return items
}

function parseHuggingFace(text, limit) {
  const payload = JSON.parse(text)
  const rows = Array.isArray(payload) ? payload : payload?.dailyPapers ?? []
  const items = []
  for (const row of rows) {
    if (items.length >= limit) break
    const paper = row?.paper ?? row
    const title = clip(paper?.title ?? '', 240)
    if (!title) continue
    items.push({
      id: String(paper?.id ?? row?.paper?.id ?? title),
      title,
      summary: clip(paper?.summary ?? ''),
      url: paper?.id ? `https://huggingface.co/papers/${paper.id}` : 'https://huggingface.co/papers',
      published: asDay(row?.publishedAt ?? paper?.publishedAt),
      authors: (paper?.authors ?? []).map((author) => author?.name ?? author).filter(Boolean).slice(0, 6),
      tags: ['huggingface'],
      extra: row?.upvotes ? `▲ ${row.upvotes}` : '',
    })
  }
  return items
}

function parseGithub(text, limit) {
  const payload = JSON.parse(text)
  const items = []
  for (const repo of payload?.items ?? []) {
    if (items.length >= limit) break
    if (!repo?.full_name) continue
    items.push({
      id: repo.full_name,
      title: repo.full_name,
      summary: clip(repo.description ?? ''),
      url: repo.html_url,
      published: asDay(repo.pushed_at),
      authors: [repo.owner?.login ?? ''],
      tags: ['code', ...(repo.topics ?? []).slice(0, 3)],
      extra: `★ ${repo.stargazers_count ?? 0}`,
    })
  }
  return items
}

function parseSemantic(text, limit) {
  const payload = JSON.parse(text)
  const items = []
  for (const paper of payload?.data ?? []) {
    if (items.length >= limit) break
    const title = clip(paper?.title ?? '', 240)
    if (!title) continue
    items.push({
      id: String(paper?.paperId ?? title),
      title,
      summary: clip(paper?.abstract ?? ''),
      url: paper?.url ?? `https://www.semanticscholar.org/paper/${paper?.paperId ?? ''}`,
      published: asDay(paper?.year ? `${paper.year}-01-01` : ''),
      authors: (paper?.authors ?? []).map((author) => author?.name ?? author).filter(Boolean).slice(0, 6),
      tags: [paper?.venue ?? 'venue'].filter(Boolean),
      extra: paper?.citationCount != null ? `引用 ${paper.citationCount}` : '',
    })
  }
  return items
}

function buildUrl(source, settings) {
  const limit = Math.max(1, Math.min(MAX_ITEMS, Number(settings.limit) || 20))
  if (source.key === 'arxiv') {
    const categories = String(settings.categories ?? '').split(',').map((value) => value.trim()).filter(Boolean)
    const words = String(settings.query ?? '').trim()
    const parts = []
    if (words) parts.push(`all:${encodeURIComponent(words)}`)
    for (const category of categories) parts.push(`cat:${category}`)
    const query = parts.length > 0 ? parts.join('+OR+') : 'all:machine+learning'
    return `https://export.arxiv.org/api/query?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=${limit}`
  }
  if (source.key === 'huggingface') return `https://huggingface.co/api/daily_papers?limit=${limit}`
  if (source.key === 'github') {
    const query = encodeURIComponent(String(settings.query ?? '').trim() || 'topic:research')
    return `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=${limit}`
  }
  if (source.key === 'semantic') {
    const query = encodeURIComponent(String(settings.query ?? '').trim() || 'large language model')
    return `https://api.semanticscholar.org/graph/v1/paper/search?query=${query}&limit=${limit}&fields=title,abstract,url,venue,year,citationCount,authors`
  }
  throw new Error(`不认识的源：${source.key}`)
}

function parse(source, text, limit) {
  if (source.key === 'arxiv') return parseArxiv(text, limit)
  if (source.key === 'huggingface') return parseHuggingFace(text, limit)
  if (source.key === 'github') return parseGithub(text, limit)
  return parseSemantic(text, limit)
}

const dedupe = (items) => {
  const seen = new Set()
  const out = []
  for (const item of items) {
    const key = String(item.title ?? '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/** Fetch one source and persist the result; failures keep the previous file intact. */
export async function search(sourceKey, overrides = {}) {
  const source = sourceOf(sourceKey)
  if (!source) throw Object.assign(new Error(`不认识的源：${sourceKey}`), { status: 400 })
  const settings = { ...config()[source.key], ...overrides }
  const limit = Math.max(1, Math.min(MAX_ITEMS, Number(settings.limit) || 20))
  const startedAt = Date.now()
  try {
    const url = buildUrl(source, settings)
    const text = await request(url)
    const items = dedupe(parse(source, text, limit)).slice(0, limit)
    const payload = {
      source: source.key, label: source.label, fetchedAt: Date.now(), durationMs: Date.now() - startedAt,
      ok: true, error: '', query: String(settings.query ?? ''), items,
    }
    writeJson(fileOf(`news-results-${source.key}.json`), payload)
    return payload
  } catch (error) {
    const previous = readJson(fileOf(`news-results-${source.key}.json`), null)
    const payload = {
      ...(previous ?? { source: source.key, label: source.label, items: [] }),
      fetchedAt: previous?.fetchedAt ?? 0, attemptAt: Date.now(), ok: false,
      error: clip(error?.message ?? String(error), 300), query: String(settings.query ?? ''),
    }
    writeJson(fileOf(`news-results-${source.key}.json`), payload)
    throw Object.assign(new Error(`${source.label} 抓取失败：${payload.error}`), { status: 502, result: payload })
  }
}

export async function searchMany(keys = []) {
  const targets = keys.length > 0 ? keys : SOURCES.map((source) => source.key)
  const settled = await Promise.allSettled(targets.map((key) => search(key)))
  return settled.map((entry, index) => (entry.status === 'fulfilled'
    ? { key: targets[index], ok: true, result: entry.value }
    : { key: targets[index], ok: false, error: entry.reason?.result ?? { error: entry.reason?.message ?? String(entry.reason) } }))
}

export function results() {
  const rows = []
  for (const source of SOURCES) {
    const payload = readJson(fileOf(`news-results-${source.key}.json`), null)
    rows.push({
      key: source.key, label: source.label, home: source.home, hint: source.hint,
      fetchedAt: payload?.fetchedAt ?? 0, attemptAt: payload?.attemptAt ?? payload?.fetchedAt ?? 0,
      ok: payload ? payload.ok !== false : false,
      error: payload?.error ?? '', query: payload?.query ?? '',
      items: (payload?.items ?? []).slice(0, RESULTS_KEEP),
    })
  }
  const items = rows.flatMap((row) => row.items.map((item) => ({ ...item, source: row.key, sourceLabel: row.label })))
  const latest = rows.reduce((max, row) => Math.max(max, row.attemptAt || 0), 0)
  return { sources: rows.map(({ items: _items, ...rest }) => rest), items, latest, total: items.length }
}

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'via', 'using', 'based', 'towards', 'into', 'over', 'under', 'than', 'are', 'was', 'were', 'have', 'has', 'can', 'not', 'you', 'our', 'their', 'its', 'new', 'toward'])

const tokens = (text) => [...new Set(String(text ?? '').toLowerCase().match(/[a-z][a-z0-9-]{3,}|[\u4e00-\u9fa5]{2,}/g) ?? [])]
  .filter((token) => !STOP.has(token))

/** Greedy clustering over title/summary tokens; deterministic, no model call. */
export function digest({ limit = 8 } = {}) {
  const { items } = results()
  const docs = items.map((item) => ({ item, tokens: new Set([...tokens(item.title), ...tokens(item.summary).slice(0, 24), ...tokens((item.tags ?? []).join(' '))]) }))
  const clusters = []
  for (const doc of docs) {
    let placed = false
    for (const cluster of clusters) {
      const shared = [...doc.tokens].filter((token) => cluster.tokens.has(token)).length
      const union = new Set([...doc.tokens, ...cluster.tokens]).size || 1
      if (shared >= 2 && shared / union >= 0.16) {
        cluster.docs.push(doc)
        for (const token of doc.tokens) cluster.tokens.add(token)
        placed = true
        break
      }
    }
    if (!placed) clusters.push({ tokens: new Set(doc.tokens), docs: [doc] })
  }
  const scored = clusters
    .map((cluster) => {
      const keys = [...cluster.tokens]
      const counts = new Map()
      for (const doc of cluster.docs) for (const token of doc.tokens) if (keys.includes(token)) counts.set(token, (counts.get(token) ?? 0) + 1)
      const topic = [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, 3).map(([token]) => token)
      return { topic, size: cluster.docs.length, items: cluster.docs.map((doc) => doc.item) }
    })
    .sort((left, right) => right.size - left.size || right.topic.length - left.topic.length)
    .slice(0, Math.max(1, Math.min(20, limit)))

  const seeds = scored.slice(0, 5).map((cluster, index) => {
    const lead = cluster.items[0]
    const second = cluster.items[1]
    const theme = cluster.topic.join(' / ') || '这个话题'
    const shapes = [
      `把《${clip(lead.title, 70)}》的做法搬到另一个任务上，先做最小可行对比`,
      `用${second ? `《${clip(second.title, 60)}》的` : ''}评测口径重做《${clip(lead.title, 60)}》，看数字是否还成立`,
      `${theme} 这条线上找两个结论互相矛盾的工作，做一个能分辨它们的实验`,
      `把《${clip(lead.title, 60)}》的假设拆成可证伪的小命题，逐个设计单变量实验`,
      `${theme} 缺的是什么数据？先补数据集，再谈方法`,
    ]
    return {
      id: `seed-${index + 1}`,
      title: `${theme}：${clip(lead.title, 74)}`,
      why: `${cluster.size} 条相关动态指向同一处未解决的问题`,
      shape: shapes[index % shapes.length],
      sources: [...new Set(cluster.items.map((item) => item.sourceLabel))],
      citations: cluster.items.slice(0, 3).map((item) => ({ title: clip(item.title, 90), url: item.url, source: item.sourceLabel })),
    }
  })

  return {
    generatedAt: Date.now(),
    total: items.length,
    clusters: scored.map((cluster, index) => ({
      id: `cluster-${index + 1}`, topic: cluster.topic, size: cluster.size,
      items: cluster.items.slice(0, 6).map((item) => ({ title: clip(item.title, 120), url: item.url, source: item.sourceLabel, published: item.published, extra: item.extra })),
    })),
    seeds,
  }
}

export function summary() {
  const { sources, total, latest } = results()
  return {
    sources: sources.map((source) => ({ ...source, count: (results().items.filter((item) => item.source === source.key)).length })),
    total, latest,
    fetched: sources.filter((source) => source.fetchedAt > 0).length,
  }
}
