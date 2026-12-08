/**
 * Expose paper-claw's packaged skills to DSH through the harness skills directory.
 *
 * DSH discovers skills from `<dshHome>/skills` (one directory bundle or one flat
 * `.md` per skill) and watches that root, so a link farm here is picked up
 * without restarting the harness. Each link points at the original skill
 * directory, which keeps a skill's `references/`, `scripts/` and `assets/`
 * resolvable exactly as the packaged body expects.
 *
 * Only links this module created are ever replaced or removed; a directory the
 * user made by hand is left alone.
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { resolveRoot } from './config.js'
import { loadSkills } from './skills.js'

const MANIFEST = '.paper-claw-skills.json'
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Harness home: `DSH_HOME` wins, otherwise `~/.dsh`. */
export function dshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.length > 0) return resolve(fromEnv)
  return join(homedir(), '.dsh')
}

/** Read `name` / `description` out of a SKILL.md frontmatter block. */
function frontmatter(file) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return {}
  }
  if (!text.startsWith('---')) return {}
  const end = text.indexOf('\n---', 3)
  if (end < 0) return {}
  const block = text.slice(3, end)
  const name = /^name:\s*(.+)$/m.exec(block)?.[1]?.trim().replace(/^["']|["']$/g, '')
  const description = /^description:\s*(.+)$/m.exec(block)?.[1]?.trim()
  return { name, description }
}

function readManifest(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    return parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object' ? parsed : { version: 1, entries: {} }
  } catch {
    return { version: 1, entries: {} }
  }
}

/** Whether `link` is a link (junction/symlink) rather than a real directory. */
function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

function linkTarget(path) {
  try {
    return realpathSync(path)
  } catch {
    return ''
  }
}

/**
 * Create or refresh one link per packaged skill.
 * @param config effective plugin config (needs the paper-claw root).
 * @param logger optional Cordis logger.
 * @returns a summary suitable for the panel and for a load-time log line.
 */
export function syncSkillLinks(config, logger) {
  const root = resolveRoot(config)
  if (!root) return { ok: false, reason: '未找到 paper-claw 目录', dir: '', linked: 0, skipped: 0, removed: 0, total: 0 }

  const { skills } = loadSkills(root)
  const dir = join(dshHome(), 'skills')
  const manifestPath = join(dir, MANIFEST)
  const previous = readManifest(manifestPath)
  const entries = {}
  let linked = 0
  let skipped = 0

  try {
    mkdirSync(dir, { recursive: true })
  } catch (error) {
    logger?.warn?.(`paper-claw: 无法创建技能目录 ${dir}：${error?.message ?? error}`)
    return { ok: false, reason: '技能目录不可写', dir, linked: 0, skipped: 0, removed: 0, total: skills.length }
  }

  for (const skill of skills) {
    if (!skill.path) continue
    const meta = frontmatter(skill.path)
    const name = meta.name
    if (typeof name !== 'string' || !NAME_RE.test(name) || typeof meta.description !== 'string' || meta.description.length === 0) {
      skipped += 1
      continue
    }
    const target = dirname(skill.path)
    const link = join(dir, name)
    const existed = existsSync(link) || isLink(link)
    const managed = Object.prototype.hasOwnProperty.call(previous.entries, name)
    if (existed && !isLink(link)) {
      // A real directory here belongs to the user; never replace it.
      skipped += 1
      continue
    }
    if (existed && isLink(link) && !managed) {
      // Someone else's link; leave it, but do not claim it in our manifest.
      if (linkTarget(link).toLowerCase() === resolve(target).toLowerCase()) {
        entries[name] = target
        linked += 1
      } else {
        skipped += 1
      }
      continue
    }
    if (existed && isLink(link) && managed) {
      if (linkTarget(link).toLowerCase() === resolve(target).toLowerCase()) {
        entries[name] = target
        linked += 1
        continue
      }
      try {
        rmSync(link, { force: true })
      } catch {
        /* fall through: the replace below will report the real failure */
      }
    }
    try {
      symlinkSync(target, link, 'junction')
      entries[name] = target
      linked += 1
    } catch (error) {
      skipped += 1
      logger?.warn?.(`paper-claw: 技能链接失败 ${name}：${error?.message ?? error}`)
    }
  }

  // Drop links we created for skills that no longer exist.
  let removed = 0
  for (const name of Object.keys(previous.entries)) {
    if (Object.prototype.hasOwnProperty.call(entries, name)) continue
    const link = join(dir, name)
    if (!isLink(link)) continue
    try {
      rmSync(link, { force: true })
      removed += 1
    } catch {
      /* a stale link that cannot be removed is harmless */
    }
  }

  try {
    writeFileSync(manifestPath, `${JSON.stringify({ version: 1, root, entries }, null, 2)}\n`, 'utf8')
  } catch (error) {
    logger?.warn?.(`paper-claw: 技能清单写入失败：${error?.message ?? error}`)
  }

  return { ok: true, dir, root, linked, skipped, removed, total: skills.length }
}

/**
 * Read-only view of the link farm: how many packaged skills exist, how many are
 * reachable through the harness skills directory right now.
 */
export function skillLinkStatus(config) {
  const root = resolveRoot(config)
  const dir = join(dshHome(), 'skills')
  if (!root) return { ok: false, reason: '未找到 paper-claw 目录', dir, linked: 0, total: 0, missing: 0 }
  const { skills } = loadSkills(root)
  const manifest = readManifest(join(dir, MANIFEST))
  let linked = 0
  for (const skill of skills) {
    if (!skill.path) continue
    const name = frontmatter(skill.path).name
    if (typeof name !== 'string' || !NAME_RE.test(name)) continue
    const link = join(dir, name)
    if (!Object.prototype.hasOwnProperty.call(manifest.entries, name)) continue
    if (!isLink(link)) continue
    if (linkTarget(link).toLowerCase() !== resolve(dirname(skill.path)).toLowerCase()) continue
    linked += 1
  }
  return { ok: true, dir, root, linked, total: skills.length, missing: Math.max(0, skills.length - linked) }
}

/** Remove every link this plugin created (used by uninstall and by tests). */
export function clearSkillLinks(logger) {
  const dir = join(dshHome(), 'skills')
  const manifestPath = join(dir, MANIFEST)
  const previous = readManifest(manifestPath)
  let removed = 0
  for (const name of Object.keys(previous.entries)) {
    const link = join(dir, name)
    if (!isLink(link)) continue
    try {
      rmSync(link, { force: true })
      removed += 1
    } catch {
      /* ignore */
    }
  }
  try {
    rmSync(manifestPath, { force: true })
  } catch {
    /* ignore */
  }
  if (existsSync(dir)) {
    try {
      if (readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
  }
  logger?.info?.(`paper-claw: 已移除 ${removed} 个技能链接`)
  return { removed }
}
