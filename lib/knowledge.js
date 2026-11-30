/**
 * Skill knowledge base for the panel.
 *
 * The bundled paper-claw skills are indexed once (TTL-cached) into a searchable
 * catalog: any model — advisor, worker, image — can ask for a skill by intent
 * and read its full body without the user remembering its slug. Nothing is
 * executed here; this module is pure read + text scoring over `skills-repo`.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { loadSkills, renderSkillContent } from './skills.js'

const CACHE_TTL_MS = 60_000
const BODY_SCAN_LIMIT = 40

/** Per-root cache keyed by the manifest mtime, so an edited repo re-indexes. */
const indexCache = new Map()
/** Lower-cased skill text for body scoring; same stamp, same invalidation. */
const bodyCache = new Map()
let bodyCacheStamp = ''

/** Full, lower-cased text of one skill (headers + markdown body), cached. */
function bodyText(root, skill) {
  const stampKey = `${root}::${stamp(root)}`
  if (stampKey !== bodyCacheStamp) {
    bodyCache.clear()
    bodyCacheStamp = stampKey
  }
  const hit = bodyCache.get(skill.name)
  if (hit !== undefined) return hit
  let text = ''
  try {
    text = renderSkillContent(skill, root).toLowerCase()
  } catch {
    text = ''
  }
  bodyCache.set(skill.name, text)
  return text
}

function stamp(root) {
  try {
    const path = join(root, 'skills-repo', 'skills.json')
    return existsSync(path) ? statSync(path).mtimeMs : 0
  } catch {
    return 0
  }
}

/** Words that carry no retrieval signal in this domain. */
const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'for', 'to', 'in', 'on', 'with', 'use', 'using',
  'when', 'how', 'what', 'skill', 'skills', 'paper', '写', '论文', '技能', '使用', '需要',
])

const CJK = /[\u4e00-\u9fa5]/

/**
 * Chinese intent → English vocabulary.
 *
 * Most skill bodies are English, but users (and the panel's search box) think in
 * Chinese. Expanding a handful of domain words bridges that gap far better than
 * fuzzy matching: `画论文示意图` has to reach `aris-paper-figure`.
 */
const SYNONYMS = new Map([
  ['主图', ['figure', 'architecture', 'schematic']],
  ['方法主图', ['figure', 'architecture']],
  ['架构图', ['architecture', 'figure', 'diagram']],
  ['网络结构图', ['architecture', 'figure']],
  ['示意图', ['figure', 'diagram', 'schematic', 'illustration']],
  ['图', ['figure', 'plot', 'diagram']],
  ['配图', ['figure', 'illustration']],
  ['画图', ['figure', 'plot', 'illustration', 'image']],
  ['出图', ['figure', 'image', 'plot']],
  ['海报', ['poster']],
  ['幻灯片', ['slide', 'slides', 'beamer']],
  ['演示', ['slides', 'presentation']],
  ['写作', ['writing', 'write', 'draft']],
  ['撰写', ['writing', 'write', 'draft']],
  ['初稿', ['draft', 'writing']],
  ['润色', ['polish', 'style', 'writing']],
  ['改写', ['rewrite', 'revise']],
  ['大纲', ['outline', 'plan']],
  ['编译', ['compile', 'latex', 'pdf']],
  ['排版', ['latex', 'compile', 'format']],
  ['消融', ['ablation']],
  ['实验', ['experiment', 'run']],
  ['复现', ['reproduce', 'baseline']],
  ['基线', ['baseline']],
  ['指标', ['metric', 'result']],
  ['结果', ['result', 'claim']],
  ['审稿', ['review', 'reviewer']],
  ['评审', ['review']],
  ['反驳', ['rebuttal']],
  ['回复', ['rebuttal', 'response']],
  ['证明', ['proof', 'theorem']],
  ['公式', ['formula', 'derivation']],
  ['推导', ['derive', 'derivation']],
  ['文献', ['literature', 'arxiv', 'paper', 'survey']],
  ['调研', ['survey', 'research', 'literature']],
  ['查文献', ['arxiv', 'semantic', 'scholar', 'literature']],
  ['综述', ['survey', 'review']],
  ['想法', ['idea', 'novelty']],
  ['选题', ['idea', 'proposal', 'direction']],
  ['新颖', ['novelty']],
  ['方案', ['plan', 'proposal', 'refine']],
  ['实验计划', ['experiment', 'plan']],
  ['训练', ['training', 'train']],
  ['微调', ['fine-tune', 'finetune', 'lora']],
  ['推理', ['inference', 'serving', 'vllm']],
  ['部署', ['deploy', 'serving']],
  ['显存', ['gpu', 'memory']],
  ['算力', ['compute', 'gpu']],
  ['监控', ['monitor', 'wandb']],
  ['知识库', ['wiki', 'knowledge']],
  ['幻灯片制作', ['slides', 'beamer']],
])

/**
 * Tokenize an intent for metadata scoring.
 *
 * Latin queries split on punctuation. CJK runs are kept whole, expanded to
 * overlapping bigrams/trigrams (Chinese has no spaces), and mapped through
 * {@link SYNONYMS} so Chinese phrasing can reach English skill text.
 */
function tokenize(query) {
  const raw = String(query ?? '')
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/u)
    .filter((token) => token.length > 0)
  const tokens = new Set()
  for (const token of raw) {
    if (!CJK.test(token)) {
      if (token.length >= 2 && !STOP.has(token)) tokens.add(token)
      continue
    }
    if (token.length >= 2 && !STOP.has(token)) tokens.add(token)
    for (const size of [2, 3]) {
      for (let index = 0; index + size <= token.length; index += 1) {
        const gram = token.slice(index, index + size)
        if (!STOP.has(gram)) tokens.add(gram)
      }
    }
  }
  for (const token of [...tokens]) {
    const mapped = SYNONYMS.get(token)
    if (mapped) for (const word of mapped) tokens.add(word)
  }
  return [...tokens]
}

/**
 * 意图 → 技能的显式绑定：figure 家族里有多个技能，「方法主图 / 架构图」
 * 按约定走 topconf-figure 的工作流，检索时把这些词加权顶到最前。
 */
const INTENT_PINS = [
  { when: ['主图', '方法主图', '架构图', '网络结构图', '框架图', 'method figure'], skill: 'topconf-figure', boost: 26 },
  { when: ['医学', '临床', '病例报告', 'medical', 'biomedical', 'clinical', 'case report', 'sci'], skill: 'nature-writing', boost: 24 },
  { when: ['统计', '样本量', 'p值', '置信区间', 'statistics', 'statistical'], skill: 'nature-statistics', boost: 20 },
  { when: ['审稿回复', 'rebuttal', 'response letter', '逐条回复'], skill: 'nature-response', boost: 20 },
]

function pinBoost(skill, tokens) {
  let score = 0
  for (const pin of INTENT_PINS) {
    if (pin.skill !== skill.name) continue
    if (pin.when.some((word) => tokens.includes(word.toLowerCase()))) score += pin.boost
  }
  return score
}

function scoreField(text, tokens, weight) {
  if (!text) return 0
  const lower = String(text).toLowerCase()
  let score = 0
  for (const token of tokens) {
    let index = lower.indexOf(token)
    let hits = 0
    while (index !== -1 && hits < 6) {
      hits += 1
      index = lower.indexOf(token, index + token.length)
    }
    score += hits * weight
  }
  return score
}

/**
 * Index every skill under `root`.
 * @returns `{ root, indexedAt, skills: [{name, displayName, stage, description, tags, ism}] }`
 */
export function indexSkills(root) {
  if (!root) return { root: null, indexedAt: 0, skills: [] }
  const key = `${root}::${stamp(root)}`
  const hit = indexCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value
  const { skills } = loadSkills(root)
  const indexed = skills.map((skill) => ({
    name: skill.name,
    displayName: skill.displayName,
    stage: skill.stage ?? '',
    domain: skill.domain ?? '',
    description: skill.description ?? '',
    tags: [skill.stage, skill.domain].filter(Boolean),
    chars: skill.chars ?? 0,
  }))
  const value = { root, indexedAt: Date.now(), skills: indexed }
  indexCache.set(key, { at: Date.now(), value })
  return value
}

/**
 * Rank skills for an intent.
 *
 * Metadata decides the shortlist; only the shortlist gets its body scanned, so
 * a query costs at most `BODY_SCAN_LIMIT` file reads on a cold cache.
 *
 * @returns `{ query, tokens, total, matched, skills: [{...skill, score, why}] }`
 */
export function searchSkills(root, query, options = {}) {
  const index = indexSkills(root)
  const limit = Math.min(Math.max(Number(options.limit) || 12, 1), 60)
  const tokens = tokenize(query)
  if (tokens.length === 0) {
    return { query, tokens, total: index.skills.length, matched: index.skills.length, skills: index.skills.slice(0, limit).map((skill) => ({ ...skill, score: 0, why: '全部' })) }
  }
  const scored = index.skills
    .map((skill) => {
      const nameScore = scoreField(skill.name, tokens, 8)
      const displayScore = scoreField(skill.displayName, tokens, 5)
      const descScore = scoreField(skill.description, tokens, 2)
      const tagScore = scoreField(skill.tags.join(' '), tokens, 3)
      return { skill, score: nameScore + displayScore + descScore + tagScore + pinBoost(skill, tokens), why: nameScore > 0 ? 'name' : descScore > 0 ? 'description' : tagScore > 0 ? 'stage' : '' }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)

  const shortlist = scored.slice(0, BODY_SCAN_LIMIT)
  // Metadata alone misses paraphrases ("画论文示意图" vs `aris-paper-figure`).
  // Filling the remaining slots from cached bodies keeps recall high without
  // re-reading every SKILL.md on every keystroke.
  if (root && shortlist.length < limit) {
    const seen = new Set(shortlist.map((row) => row.skill.name))
    for (const skill of index.skills) {
      if (seen.has(skill.name)) continue
      const bodyScore = scoreField(bodyText(root, skill), tokens, 1)
      if (bodyScore > 0) {
        seen.add(skill.name)
        shortlist.push({ skill, score: bodyScore, why: 'body' })
      }
    }
    shortlist.sort((a, b) => b.score - a.score)
  }

  return {
    query,
    tokens,
    total: index.skills.length,
    matched: scored.length > 0 ? Math.max(scored.length, shortlist.length) : shortlist.length,
    skills: shortlist.slice(0, limit).map((row) => ({ ...row.skill, score: row.score, why: row.why })),
  }
}

/** Read one skill's full markdown body, or throw a readable error. */
export function readSkill(root, name) {
  if (!root) throw new Error('未找到 paper-claw 目录，知识库为空')
  const { skills } = loadSkills(root)
  const skill = skills.find((item) => item.name === name) ?? skills.find((item) => item.displayName === name)
  if (!skill) throw new Error(`知识库里没有技能：${name}`)
  return { name: skill.name, displayName: skill.displayName, stage: skill.stage ?? '', description: skill.description ?? '', content: renderSkillContent(skill, root) }
}

const STAGE_USE = [
  { match: /idea|survey|lit|novelty|research/i, hint: '选方向、查文献、验新颖性' },
  { match: /experiment|run|compute|training|ablation/i, hint: '跑实验、监控、消融' },
  { match: /paper|write|compile|figure|slide|poster/i, hint: '写作、编译、出图表' },
  { match: /review|rebuttal|proof/i, hint: '审稿、反驳、形式化' },
]

/** A compact, prompt-ready digest of the catalog (names + one-line purpose). */
export function catalogDigest(root, options = {}) {
  const index = indexSkills(root)
  const limit = Math.min(Math.max(Number(options.limit) || 200, 1), 200)
  const lines = index.skills.slice(0, limit).map((skill) => `- ${skill.name}: ${(skill.description || '').replace(/\s+/g, ' ').slice(0, 150)}`)
  return { total: index.skills.length, text: lines.join('\n') }
}

/** Group the catalog by lifecycle stage for the panel's knowledge browser. */
export function catalogStages(root) {
  const index = indexSkills(root)
  const groups = new Map()
  for (const skill of index.skills) {
    const stage = skill.stage || '其他'
    if (!groups.has(stage)) groups.set(stage, [])
    groups.get(stage).push({ name: skill.name, displayName: skill.displayName, description: skill.description })
  }
  return [...groups.entries()].map(([stage, skills]) => ({ stage, hint: STAGE_USE.find((row) => row.match.test(stage))?.hint ?? '', skills }))
}

/** Read a file's text head, used by the advisor dossier builder. */
export function readTextHead(path, bytes = 20_000) {
  try {
    const text = readFileSync(path, 'utf8')
    return text.length > bytes ? `${text.slice(0, bytes)}\n…（已截断）` : text
  } catch {
    return ''
  }
}
