/**
 * Persistent plugin state: panel settings, the app-level key, the project roots
 * the progress scanner watches, usage counters and the run history.
 *
 * Everything lives in one small JSON document next to the DSH profile so panel
 * edits survive a plugin reinstall. Writes are atomic (temp file + rename) and
 * never fatal: a read-only or corrupt state file must not stop the plugin from
 * loading, it only makes counters forget.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Bump when the document shape changes. */
const STATE_VERSION = 1

/** Runs kept in history (newest first). */
const RUN_LIMIT = 20

/** Pipeline jobs kept in history (newest first). */
const PIPELINE_LIMIT = 12

export function statePath() {
  const base = process.env.PAPER_CLAW_STATE_DIR || join(homedir(), '.dsh', 'paper-claw')
  return join(base, 'state.json')
}

/**
 * Older builds kept everything in ~/.dsh/paper-claw. Adopt that file once so a
 * rename never loses model bindings, keys, roots or the run history.
 */
function adoptLegacyState() {
  if (process.env.PAPER_CLAW_STATE_DIR) return
  const next = statePath()
  if (existsSync(next)) return
  const legacy = join(homedir(), '.dsh', 'paper-claw', 'state.json')
  if (!existsSync(legacy)) return
  try {
    mkdirSync(dirname(next), { recursive: true })
    copyFileSync(legacy, next)
  } catch {}
}
adoptLegacyState()

export function emptyState() {
  return {
    version: STATE_VERSION,
    settings: {},
    apiKey: '',
    projectRoots: [],
    usage: { tools: {}, skills: {}, ask: 0, launches: 0, lastUsedAt: 0, lastAskAt: 0 },
    runs: [],
    pipelines: [],
    updatedAt: 0,
  }
}

/** Recursively merge plain objects so a partial write never drops a sibling key. */
function merge(base, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) }
  for (const [key, value] of Object.entries(patch)) {
    out[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(out[key], value) : value
  }
  return out
}

/** Read the state document; a missing, BOM-prefixed or broken file yields defaults. */
export function loadState() {
  let raw
  try {
    raw = readFileSync(statePath(), 'utf8')
  } catch {
    return emptyState()
  }
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
    const state = merge(emptyState(), parsed)
    state.usage = merge(emptyState().usage, parsed?.usage)
    if (!Array.isArray(state.projectRoots)) state.projectRoots = []
    if (!Array.isArray(state.runs)) state.runs = []
    if (!Array.isArray(state.pipelines)) state.pipelines = []
    return state
  } catch {
    return emptyState()
  }
}

export function saveState(state) {
  const target = statePath()
  const next = { ...state, version: STATE_VERSION, updatedAt: Date.now() }
  mkdirSync(dirname(target), { recursive: true })
  const temp = `${target}.tmp-${process.pid}`
  writeFileSync(temp, JSON.stringify(next, null, 2), 'utf8')
  renameSync(temp, target)
  return next
}

/** Read-modify-write with a merge patch; returns the saved document. */
export function patchState(patch) {
  return saveState(merge(loadState(), patch))
}

function bump(map, key) {
  if (typeof key !== 'string' || key.length === 0) return map
  return { ...map, [key]: (map[key] ?? 0) + 1 }
}

/** Count one tool invocation (proof the model actually used the plugin). */
export function recordToolUse(name) {
  const state = loadState()
  const usage = { ...state.usage, tools: bump(state.usage.tools, name), lastUsedAt: Date.now() }
  if (name === 'paper_claw_ask' || name === 'paper_claw_run') {
    usage.ask += 1
    usage.lastAskAt = Date.now()
  }
  if (name === 'paper_claw_launch') usage.launches += 1
  return patchState({ usage })
}

/** Count one skill load, i.e. DSH read the skill body from paper-claw's repo. */
export function recordSkillUse(name) {
  const state = loadState()
  return patchState({ usage: { ...state.usage, skills: bump(state.usage.skills, name) } })
}

/** Remember a project root the agent actually worked in. */
export function rememberProjectRoot(root) {
  if (typeof root !== 'string' || root.trim().length === 0) return
  const state = loadState()
  if (!state.projectRoots.includes(root)) {
    patchState({ projectRoots: [root, ...state.projectRoots].slice(0, 12) })
  }
}

/**
 * Stamp a load so the panel can prove which build the running host mounted.
 * Called once from apply(); failures are ignored because a read-only state
 * directory must never stop the plugin from loading.
 */
export function markLoaded(version) {
  try {
    return patchState({ loadedAt: Date.now(), loadedVersion: version, loadedPid: process.pid })
  } catch {
    return null
  }
}

/** Stamp the panel-route registration (proof the backend half is live). */
export function markRoutes(count) {
  try {
    return patchState({ routesAt: Date.now(), routeCount: count, routesPid: process.pid })
  } catch {
    return null
  }
}

/** Append or update one run record, keeping the newest RUN_LIMIT entries. */
export function recordRun(run) {
  const state = loadState()
  const trimmed = {
    ...run,
    output: typeof run.output === 'string' ? run.output.slice(-4_000) : '',
  }
  const runs = [trimmed, ...state.runs.filter((item) => item.id !== trimmed.id)].slice(0, RUN_LIMIT)
  return patchState({ runs })
}

export function findRun(id) {
  if (typeof id !== 'string' || id.length === 0) return null
  return loadState().runs.find((item) => item.id === id) ?? null
}

/** Append or update one pipeline job, keeping the newest PIPELINE_LIMIT. */
export function recordPipeline(job) {
  if (!job || typeof job.id !== 'string') return null
  const state = loadState()
  const pipelines = [job, ...state.pipelines.filter((item) => item.id !== job.id)].slice(0, PIPELINE_LIMIT)
  return patchState({ pipelines })
}

export function findPipeline(id) {
  if (typeof id !== 'string' || id.length === 0) return null
  return loadState().pipelines.find((item) => item.id === id) ?? null
}

export function listPipelines() {
  return loadState().pipelines
}
