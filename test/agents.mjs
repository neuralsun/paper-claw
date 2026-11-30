/**
 * 论文动态 + 自动研究：离线功能测试。
 *
 * 两个模块都不许在测试里上网、不许真调模型：
 * - news 用假 fetch 走通「抓取 → 归一化 → 落盘 → 聚簇 → 失败不覆盖旧数据」；
 * - autoresearch 用假流水线走通「多轮接力 → 角色泳道 → 暂停/取消 → 重启标记中断」。
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const work = mkdtempSync(join(tmpdir(), 'paper-claw-agents-'))
process.env.PAPER_CLAW_NEWS_DATA_DIR = join(work, 'news')
process.env.PAPER_CLAW_STATE_DIR = join(work, 'state')

const news = await import('../lib/news.js')
const { createAutoResearch } = await import('../lib/autoresearch.js')

const quiet = { info() {}, warn() {} }

// ── 1) 论文动态：四个源各一条真实形状的响应 ────────────────────────────────
const ARXIV = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2601.00001v1</id>
    <title>CacheFlow: Query-Aware KV Cache Compression</title>
    <summary>We keep only tokens that survive a learned saliency score &amp; recover 92% accuracy.</summary>
    <published>2026-11-28T05:00:00Z</published>
    <author><name>A. Researcher</name></author>
    <category term="cs.LG"/>
  </entry>
  <entry>
    <id>http://arxiv.org/abs/2601.00002v1</id>
    <title>Token Eviction Limits</title>
    <summary>Eviction degrades on exact recall.</summary>
    <published>2026-11-27T05:00:00Z</published>
    <author><name>B. Researcher</name></author>
    <category term="cs.CL"/>
  </entry>
</feed>`
const HF = JSON.stringify([
  { paper: { id: '2601.00003', title: 'Sparse Attention Revisited', summary: 'A controlled study.', publishedAt: '2026-11-27T08:00:00Z', authors: [{ name: 'C. Author' }] }, upvotes: 218, publishedAt: '2026-11-27T09:00:00Z' },
])
const GH = JSON.stringify({ items: [
  { full_name: 'openlab/kv-cache-lab', description: 'Benchmark harness.', html_url: 'https://github.com/openlab/kv-cache-lab', stargazers_count: 1400, pushed_at: '2026-11-26T10:00:00Z', topics: ['kv-cache'], owner: { login: 'openlab' } },
] })
const S2 = JSON.stringify({ data: [
  { paperId: 's2-1', title: 'On the Limits of Token Eviction', abstract: 'Sharp degradation under recall.', url: 'https://s2/1', venue: 'ACL', year: 2026, citationCount: 84, authors: [{ name: 'D. Author' }] },
] })

const calls = []
const routes = (url) => {
  if (url.includes('export.arxiv.org')) return ARXIV
  if (url.includes('huggingface.co')) return HF
  if (url.includes('api.github.com')) return GH
  if (url.includes('semanticscholar.org')) return S2
  throw new Error(`unexpected url ${url}`)
}
globalThis.fetch = async (url) => {
  calls.push(String(url))
  return { ok: true, status: 200, text: async () => routes(String(url)) }
}

const arxiv = await news.search('arxiv')
assert.equal(arxiv.ok, true, 'arxiv ok')
assert.equal(arxiv.items.length, 2, 'both entries parsed')
assert.equal(arxiv.items[0].title, 'CacheFlow: Query-Aware KV Cache Compression', 'title decoded')
assert.ok(arxiv.items[0].summary.includes('&'), 'html entity decoded')
assert.equal(arxiv.items[0].url, 'https://arxiv.org/abs/2601.00001v1', 'http upgraded to https')
assert.equal(arxiv.items[0].published, '2026-11-28', 'published day')
assert.deepEqual(arxiv.items[0].tags, ['cs.LG'], 'category tags')

const hf = await news.search('huggingface')
assert.equal(hf.items[0].url, 'https://huggingface.co/papers/2601.00003', 'hf paper url')
assert.equal(hf.items[0].extra, '▲ 218', 'upvotes kept')
const gh = await news.search('github')
assert.equal(gh.items[0].extra, '★ 1400', 'stars kept')
assert.equal(gh.items[0].tags[0], 'code', 'repo tag')
const s2 = await news.search('semantic')
assert.equal(s2.items[0].extra, '引用 84', 'citations kept')

const all = news.results()
assert.equal(all.total, 5, `stored 5 items, got ${all.total}`)
assert.ok(existsSync(join(news.dataDir(), 'news-results-arxiv.json')), 'result file on disk')
assert.equal(all.sources.filter((row) => row.ok).length, 4, 'four sources healthy')

// 检索设置能存能读
const saved = news.saveConfig({ arxiv: { query: 'KV cache', limit: 7 } })
assert.equal(saved.arxiv.query, 'KV cache', 'config saved')
assert.equal(news.config().arxiv.limit, 7, 'config persisted')

// 聚簇 + 选题种子
const digest = news.digest({ limit: 4 })
assert.ok(digest.total >= 5, 'digest sees the store')
assert.ok(digest.clusters.length >= 1, 'at least one cluster')
assert.equal(digest.seeds[0].citations.length > 0, true, 'seed carries citations')
assert.ok(digest.seeds[0].shape.length > 10, 'seed has an actionable shape')

// 抓取失败不许覆盖上次成功的数据
globalThis.fetch = async () => { throw new Error('ECONNRESET') }
await assert.rejects(() => news.search('arxiv'), /抓取失败/, 'network failure surfaces')
const kept = JSON.parse(readFileSync(join(news.dataDir(), 'news-results-arxiv.json'), 'utf8'))
assert.equal(kept.items.length, 2, 'previous items kept after a failed fetch')
assert.equal(kept.ok, false, 'failure recorded')
assert.ok(kept.error.includes('ECONNRESET'), 'failure reason recorded')
assert.equal(news.results().total, 5, 'store still serves old data')

// ── 2) 自动研究：假流水线驱动多轮 ───────────────────────────────────────────
const STEP_SHAPE = [
  { id: 'survey', title: '文献调研', role: 'advisor' },
  { id: 'idea', title: '选题成形', role: 'advisor' },
  { id: 'experiment', title: '实验方案', role: 'worker' },
  { id: 'review', title: '审稿与反驳', role: 'reviewer' },
  { id: 'figure', title: '图表方案', role: 'image' },
]

function fakePipeline({ stepsPerJob = STEP_SHAPE.length, failAt = -1 } = {}) {
  const jobs = new Map()
  let tick = 0
  const engine = {
    calls: { start: [], act: [] },
    templates: () => [{ key: 'full', label: '全流程', desc: '', steps: STEP_SHAPE }],
    start({ template, projectPath, goal }) {
      assert.equal(template, 'full')
      assert.ok(existsSync(projectPath), 'project path exists when starting')
      const job = {
        id: `job-${jobs.size + 1}`, template, label: '全流程', projectPath, goal,
        status: 'queued', done: 0, total: stepsPerJob * 2, error: '', log: [],
        steps: Array.from({ length: stepsPerJob * 2 }, (_, index) => ({
          id: `${index}`, title: `步骤 ${index + 1}`, role: STEP_SHAPE[index % STEP_SHAPE.length].role,
          status: 'pending', output: '', error: '', model: 'gpt-5.4', artifact: '', durationMs: 0,
        })),
      }
      jobs.set(job.id, job)
      engine.calls.start.push(job.id)
      return { ...job }
    },
    get(id) {
      const job = jobs.get(id)
      if (!job) return null
      if (job.status === 'running' || job.status === 'queued') {
        tick += 1
        const current = job.steps[job.done]
        if (current) {
          current.status = 'running'
          job.status = 'running'
          if (job.done === failAt) {
            current.status = 'error'
            current.error = '模型 500'
            job.status = 'error'
            job.error = '步骤失败'
          } else if (tick % 2 === 0) {
            current.status = 'done'
            current.output = '产出'
            job.done += 1
            if (job.done === job.steps.length) {
              job.status = 'done'
              job.log.push({ at: Date.now(), level: 'ok', text: '完成' })
            }
          }
        }
      }
      return { ...job, steps: job.steps.map((step) => ({ ...step })) }
    },
    list: () => [...jobs.values()],
    act(id, action) {
      const job = jobs.get(id)
      engine.calls.act.push(`${action}:${id}`)
      if (action === 'cancel') { job.status = 'cancelled'; job.steps.forEach((step) => { if (step.status !== 'done') step.status = 'cancelled' }) }
      return { ...job }
    },
    reconcile: () => 0,
    activeCount: () => 0,
  }
  return engine
}

const project = join(work, 'paper')
mkdirSync(project, { recursive: true })

{
  const pipeline = fakePipeline()
  const engine = createAutoResearch({ pipeline, logger: quiet, pollMs: 2 })
  const started = engine.start({ projectPath: project, goal: '把这条线推到 workshop', rounds: 2 })
  assert.equal(started.status, 'running', 'run starts running')
  assert.equal(started.rounds, 2, 'rounds honoured')
  assert.equal(started.lanes.length, 4, 'four role lanes')

  const deadline = Date.now() + 8_000
  let view = engine.get(started.id)
  while (view && !['done', 'error', 'cancelled'].includes(view.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5))
    view = engine.get(started.id)
  }
  assert.equal(view.status, 'done', `run finished (got ${view.status} ${view.error})`)
  assert.equal(view.round, 2, 'both rounds ran')
  assert.equal(pipeline.calls.start.length, 2, 'two pipeline jobs')
  assert.equal(view.doneSteps, STEP_SHAPE.length * 2 * 2, 'every step counted across rounds')
  assert.equal(view.lanes.find((lane) => lane.role === 'advisor').done, 8, 'advisor lane accumulated both rounds')
  assert.ok(view.log.some((line) => line.text.includes('第 2/2 轮启动')), 'round-two log line')
}

{
  // 目标透传：第二轮的 goal 必须带上「先挑上一轮最致命的问题」
  const pipeline = fakePipeline()
  const seen = []
  const start = pipeline.start
  pipeline.start = (payload) => { seen.push(payload.goal); return start(payload) }
  const engine = createAutoResearch({ pipeline, logger: quiet, pollMs: 2 })
  const run = engine.start({ projectPath: project, goal: 'KV cache', rounds: 2 })
  const deadline = Date.now() + 8_000
  let view = engine.get(run.id)
  while (view && !['done', 'error', 'cancelled'].includes(view.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5))
    view = engine.get(run.id)
  }
  assert.equal(seen.length, 2, 'two rounds')
  assert.equal(seen[0], 'KV cache', 'first round carries the user goal')
  assert.ok(seen[1].includes('最致命的 3 个问题'), 'second round feeds the first round back in')
}

{
  // 暂停 → 取消：都不能把界面卡在「running」
  const pipeline = fakePipeline({ stepsPerJob: 40 })
  const engine = createAutoResearch({ pipeline, logger: quiet, pollMs: 2 })
  const run = engine.start({ projectPath: project, goal: '长跑', rounds: 3 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const paused = engine.act(run.id, 'pause')
  assert.equal(paused.status, 'paused', 'pause recorded')
  assert.equal(engine.act(run.id, 'resume').status, 'running', 'resume allowed')
  const cancelled = engine.act(run.id, 'cancel')
  assert.equal(cancelled.status, 'cancelled', 'cancel recorded')
  assert.ok(pipeline.calls.act.some((entry) => entry.startsWith('cancel:')), 'cancel forwarded to the pipeline')
}

{
  // 重启后不许假装还在跑
  const stored = join(process.env.PAPER_CLAW_STATE_DIR, 'autoresearch.json')
  const rows = JSON.parse(readFileSync(stored, 'utf8'))
  rows.unshift({ ...rows[0], id: 'zombie', status: 'running' })
  writeFileSync(stored, JSON.stringify(rows), 'utf8')
  const engine = createAutoResearch({ pipeline: fakePipeline(), logger: quiet, pollMs: 2 })
  assert.equal(engine.reconcile(), 1, 'one zombie marked interrupted')
  assert.equal(engine.get('zombie').status, 'interrupted', 'zombie is interrupted')
  assert.equal(engine.list().length >= 3, true, 'history survives')
}

rmSync(work, { recursive: true, force: true })
console.log('agents OK — news 4 sources · digest clusters + seeds · failure keeps old data · autoresearch 2 rounds · pause/cancel/reconcile')
