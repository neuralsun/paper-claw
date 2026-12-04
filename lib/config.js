/**
 * Config normalization for paper-claw.
 *
 * No external dependency: the plugin must be importable outside a DSH host
 * (for smoke tests) and must never need schemastery at module scope.
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The plugin's own directory: it ships `skills-repo/` next to `lib/`. */
const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const DEFAULTS = {
  installDir: '',
  port: 3001,
  apiKeyEnv: 'PAPER_CLAW_API_KEY',
  defaultProvider: 'codex',
  exposeSkills: true,
  skillRank: 600,
  allowLaunch: false,
  timeoutMs: 600_000,
  // A single step may not spend the whole run's wall clock on one model call.
  stepTimeoutMs: 240_000,
  // Automatic re-ask after an empty/unusable answer (0 disables).
  stepRetries: 1,
  // Base completion budget per step; reasoning models get a multiple of it.
  stepMaxTokens: 6_000,
}

const PAPER_CLAW_MARKERS = [
  join('app', 'paper-claw', 'server'),
  join('app', 'paper-claw', 'package.json'),
  join('app', 'paper-claw', '.env'),
  join('app', 'paper-claw', '.codex-home'),
]
const SKILLS_MARKERS = [join('skills-repo', 'skills.json')]

/** Whether a directory looks like an extracted paper-claw package root. */
export function isPaperClawRoot(dir) {
  if (typeof dir !== 'string' || dir.length === 0) return false
  if (PAPER_CLAW_MARKERS.some((marker) => existsSync(join(dir, marker)))) return true
  // A lightweight hand-off may carry only the packaged skill library.
  return SKILLS_MARKERS.some((marker) => existsSync(join(dir, marker)))
}

/** Candidate roots, most specific first; the first existing one wins. */
export function candidateRoots(config) {
  const home = homedir()
  // The plugin carries its own skill library, so it wins over anything local.
  const list = [PLUGIN_ROOT]
  if (config.installDir) list.push(resolve(config.installDir))
  if (process.env.PAPER_CLAW_HOME) list.push(resolve(process.env.PAPER_CLAW_HOME))
  for (const dir of [
    join(home, 'paper-claw'),
    join(home, 'Downloads', 'paper-claw'),
    join(home, 'Desktop', 'paper-claw'),
    'D:\\tools\\paper-claw',
    'D:\\paper-claw',
    'C:\\tools\\paper-claw',
  ]) list.push(dir)
  return [...new Set(list)]
}

/** Resolve the paper-claw package root, or undefined when nothing matches. */
export function resolveRoot(config) {
  return candidateRoots(config).find(isPaperClawRoot)
}

/**
 * Root of a real paper-claw *engine* (it carries `app/paper-claw/…`), as opposed to
 * the plugin's own bundled `skills-repo/`. Used only where an actual engine is
 * required: reading its `.env` for first-run seeding, and agent execution.
 */
export function resolveEngineRoot(config) {
  return candidateRoots(config).find((dir) => PAPER_CLAW_MARKERS.some((marker) => existsSync(join(dir, marker))))
}

/** Whether the root also carries the skill manifest. */
export function hasSkillManifest(root) {
  return Boolean(root) && SKILLS_MARKERS.some((marker) => existsSync(join(root, marker)))
}

function toPositiveInteger(value, fallback) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 ? number : fallback
}

/** Coerce unknown loader config into the plugin's own shape. */
export function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const config = {
    installDir: typeof input.installDir === 'string' ? input.installDir.trim() : DEFAULTS.installDir,
    port: toPositiveInteger(input.port, DEFAULTS.port),
    apiKeyEnv:
      typeof input.apiKeyEnv === 'string' && input.apiKeyEnv.trim().length > 0
        ? input.apiKeyEnv.trim()
        : DEFAULTS.apiKeyEnv,
    defaultProvider:
      typeof input.defaultProvider === 'string' && input.defaultProvider.trim().length > 0
        ? input.defaultProvider.trim()
        : DEFAULTS.defaultProvider,
    exposeSkills: input.exposeSkills === undefined ? DEFAULTS.exposeSkills : Boolean(input.exposeSkills),
    skillRank: Number.isFinite(Number(input.skillRank)) ? Number(input.skillRank) : DEFAULTS.skillRank,
    allowLaunch: input.allowLaunch === undefined ? DEFAULTS.allowLaunch : Boolean(input.allowLaunch),
    timeoutMs: toPositiveInteger(input.timeoutMs, DEFAULTS.timeoutMs),
    stepTimeoutMs: toPositiveInteger(input.stepTimeoutMs, DEFAULTS.stepTimeoutMs),
    stepRetries: Number.isSafeInteger(Number(input.stepRetries)) && Number(input.stepRetries) >= 0
      ? Number(input.stepRetries)
      : DEFAULTS.stepRetries,
    stepMaxTokens: toPositiveInteger(input.stepMaxTokens, DEFAULTS.stepMaxTokens),
  }
  return Object.freeze(config)
}

/** Read the `KEY=value` map of paper-claw's own .env (values trimmed, never logged). */
export function readPaperClawEnv(root) {
  const result = new Map()
  if (!root) return result
  const path = join(root, 'app', 'paper-claw', '.env')
  if (!existsSync(path)) return result
  let text = ''
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return result
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    result.set(trimmed.slice(0, index).trim(), trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, ''))
  }
  return result
}

/**
 * Read the model/provider facts out of codex config.toml without a TOML parser.
 * Only the top-level `model`, `model_provider` and the selected provider's
 * `env_key`/`base_url` are needed.
 */
export function readCodexConfig(root) {
  const facts = { model: '', provider: '', envKey: '', baseUrl: '', name: '' }
  if (!root) return facts
  const path = join(root, 'app', 'paper-claw', '.codex-home', 'config.toml')
  if (!existsSync(path)) return facts
  let text = ''
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return facts
  }
  let section = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.length === 0 || line.startsWith('#')) continue
    const header = /^\[([^\]]+)\]$/.exec(line)
    if (header) {
      section = header[1].trim()
      continue
    }
    const pair = /^([A-Za-z0-9_.-]+)\s*=\s*"?(.*?)"?$/.exec(line)
    if (!pair) continue
    const key = pair[1]
    const value = pair[2]
    if (section === '') {
      if (key === 'model') facts.model = value
      if (key === 'model_provider') facts.provider = value
      continue
    }
    if (section.startsWith('model_providers.') && section.slice('model_providers.'.length) === facts.provider) {
      if (key === 'env_key') facts.envKey = value
      if (key === 'base_url') facts.baseUrl = value
      if (key === 'name') facts.name = value
    }
  }
  return facts
}
