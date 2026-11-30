/**
 * Reads paper-claw's packaged skill library: `skills-repo/skills.json` plus each
 * skill's `SKILL.md`.
 *
 * Everything here is read-only and defensive: a missing manifest, an
 * unreadable file or a malformed frontmatter degrades one skill instead of
 * failing the tool call. Results are cached briefly so a catalog listing does
 * not re-read every skill file on every turn.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const CACHE_TTL_MS = 30_000
const cache = new Map()

/** kebab-case per DSH skill-name grammar. */
export function toSkillSlug(name) {
  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug.length > 0 ? slug : 'skill'
}

function stripFrontmatter(text) {
  if (!text.startsWith('---')) return { frontmatter: '', body: text }
  const end = text.indexOf('\n---', 3)
  if (end === -1) return { frontmatter: '', body: text }
  const frontmatter = text.slice(3, end)
  const body = text.slice(text.indexOf('\n', end + 1) + 1)
  return { frontmatter, body }
}

function parseFrontmatter(frontmatter) {
  const result = { name: '', description: '', license: '' }
  if (frontmatter.length === 0) return result
  const lines = frontmatter.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const scalar = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (!scalar) continue
    const key = scalar[1]
    const rest = scalar[2].trim()
    if (key !== 'name' && key !== 'description' && key !== 'license') continue
    if (rest === '' || rest === '|' || rest === '>' || rest === '|-' || rest === '>-') {
      const collected = []
      for (let next = index + 1; next < lines.length; next += 1) {
        const candidate = lines[next]
        if (/^[A-Za-z0-9_-]+:/.test(candidate) && !candidate.startsWith(' ')) break
        if (candidate.trim().length === 0) {
          collected.push('')
          continue
        }
        collected.push(candidate.trim())
      }
      result[key] = collected.join('\n').trim()
      continue
    }
    result[key] = rest.replace(/^["']|["']$/g, '')
  }
  return result
}

function firstSentence(text, fallback, limit = 200) {
  const flat = String(text).replace(/\s+/g, ' ').trim()
  if (flat.length === 0) return fallback
  const stop = flat.search(/\.\s|。|;\s/)
  let sentence = stop === -1 ? flat : flat.slice(0, stop + 1)
  if (sentence.length > limit) sentence = `${sentence.slice(0, limit - 1)}…`
  return sentence
}

function skillFile(root, dir) {
  for (const bucket of ['bundled', 'library']) {
    const path = join(root, 'skills-repo', bucket, dir, 'SKILL.md')
    if (existsSync(path)) return path
  }
  const direct = join(root, 'skills-repo', dir, 'SKILL.md')
  return existsSync(direct) ? direct : ''
}

function loadManifest(root) {
  const path = join(root, 'skills-repo', 'skills.json')
  if (!existsSync(path)) return undefined
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * Load, normalize and cache the packaged skill list.
 * @param root paper-claw package root.
 * @returns `{ total, skills, stages }`; empty when the manifest is absent.
 */
export function loadSkills(root) {
  if (!root) return { total: 0, skills: [], stages: [] }
  const manifestPath = join(root, 'skills-repo', 'skills.json')
  let stamp = 0
  try {
    stamp = existsSync(manifestPath) ? statSync(manifestPath).mtimeMs : 0
  } catch {
    stamp = 0
  }
  const cacheKey = `${root}::${stamp}`
  const hit = cache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value

  const manifest = loadManifest(root)
  const rawSkills = Array.isArray(manifest?.skills) ? manifest.skills : []
  const used = new Set()
  const skills = []

  for (const entry of rawSkills) {
    const rawName = typeof entry?.name === 'string' ? entry.name : ''
    if (rawName.length === 0) continue
    const dir = typeof entry.dir === 'string' && entry.dir.length > 0 ? entry.dir : rawName
    const path = skillFile(root, dir)
    let description = ''
    let body = ''
    if (path.length > 0) {
      try {
        const text = readFileSync(path, 'utf8')
        const { frontmatter, body: inner } = stripFrontmatter(text)
        const parsed = parseFrontmatter(frontmatter)
        description = parsed.description
        body = inner
      } catch {
        description = ''
      }
    }
    let slug = toSkillSlug(rawName)
    if (used.has(slug)) {
      let suffix = 2
      while (used.has(`${slug}-${suffix}`)) suffix += 1
      slug = `${slug}-${suffix}`
    }
    used.add(slug)
    const label = typeof entry.displayName === 'string' && entry.displayName.length > 0 ? entry.displayName : rawName
    // Manifest labels carry their own prefix, e.g. "阶段: 论文撰写" / "类别: 训练与调优".
    const stageLabel = typeof entry.stage === 'string' ? entry.stage.trim() : ''
    const stageSplit = /^([^:：]+)[:：]\s*(.+)$/.exec(stageLabel)
    skills.push({
      name: slug,
      paperClawName: rawName,
      displayName: label,
      stageLabel,
      group: stageSplit ? stageSplit[1].trim() : '',
      stage: stageSplit ? stageSplit[2].trim() : stageLabel,
      domain: typeof entry.domain === 'string' ? entry.domain.replace(/^[^:：]+[:：]\s*/, '').trim() : '',
      origin: typeof entry.origin === 'string' ? entry.origin : '',
      path,
      description: firstSentence(description, label),
      fullDescription: description.replace(/\s+/g, ' ').trim(),
      body,
    })
  }

  const stages = [...new Set(skills.map((skill) => skill.stage).filter((stage) => stage.length > 0))].sort()
  const value = { total: skills.length, skills, stages }
  cache.set(cacheKey, { at: Date.now(), value })
  return value
}

/** DSH-facing skill body: instructions plus where the packaged resources live. */
export function renderSkillContent(skill, root) {
  const lines = []
  const label = skill.stageLabel || (skill.stage ? `${skill.group || '阶段'}: ${skill.stage}` : '')
  if (label) lines.push(`> paper-claw 技能：\`${skill.paperClawName}\` · ${label}${skill.domain ? ` · 领域 ${skill.domain}` : ''}`)
  else lines.push(`> paper-claw 技能：\`${skill.paperClawName}\``)
  if (skill.path) lines.push(`> 源文件：\`${skill.path}\``)
  if (root) lines.push(`> 资源根目录：\`${join(root, 'skills-repo')}\`（技能内引用的 references/scripts/assets 相对该技能目录解析）`)
  lines.push('')
  const body = (skill.body ?? '').trim()
  lines.push(body.length > 0 ? body : skill.fullDescription || skill.displayName)
  return lines.join('\n')
}

/** Find one skill by DSH slug, paper-claw name or display name (case-insensitive). */
export function findSkill(skills, name) {
  const wanted = String(name ?? '').trim().toLowerCase()
  if (wanted.length === 0) return undefined
  return (
    skills.find((skill) => skill.name === wanted) ??
    skills.find((skill) => skill.paperClawName.toLowerCase() === wanted) ??
    skills.find((skill) => skill.displayName.toLowerCase() === wanted) ??
    skills.find((skill) => skill.name.includes(toSkillSlug(wanted)))
  )
}
