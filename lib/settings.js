/**
 * Effective configuration and the two write paths the panel owns.
 *
 * Reads merge the loader config (profile cordis.patch.yml) with the panel's
 * saved overrides in state.json. Writes only ever touch:
 *  - paper-claw's `app/paper-claw/.env` (model relay key),
 *  - paper-claw's `app/paper-claw/.codex-home/config.toml` (model / base_url /
 *    env_key lines only, after writing a timestamped backup).
 * Codex accepts only `wire_api = "responses"`, so that line is never offered as
 * a free-text field: the UI reports it instead.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { normalizeConfig, readCodexConfig, readPaperClawEnv, resolveEngineRoot, resolveRoot } from './config.js'

const EDITABLE = [
  'installDir',
  'port',
  'apiKeyEnv',
  'defaultProvider',
  'exposeSkills',
  'skillRank',
  'allowLaunch',
  'timeoutMs',
  /* pipeline robustness knobs: per-call deadline, retries, base token budget */
  'stepTimeoutMs',
  'stepRetries',
  'stepMaxTokens',
]

/** Loader config + saved overrides. */
export function effectiveConfig(loaderConfig, state) {
  const overrides = {}
  for (const key of EDITABLE) {
    if (state?.settings && state.settings[key] !== undefined) overrides[key] = state.settings[key]
  }
  const config = normalizeConfig({ ...loaderConfig, ...overrides })
  return { config, overrides }
}

function envPath(root) {
  return join(root, 'app', 'paper-claw', '.env')
}

function codexConfigPath(root) {
  return join(root, 'app', 'paper-claw', '.codex-home', 'config.toml')
}

/** Current state of the two files the panel edits. */
export function readWriteTargets(root) {
  if (!root) return { envPath: '', configPath: '', env: new Map(), codex: readCodexConfig(undefined) }
  return {
    envPath: envPath(root),
    configPath: codexConfigPath(root),
    env: readPaperClawEnv(root),
    codex: readCodexConfig(root),
  }
}

/** Replace or append one KEY=value in paper-claw's .env, keeping other lines. */
export function writeEnvKey(root, key, value) {
  return writeEnvKeys(root, { [key]: value })
}

/**
 * Replace or append several `.env` keys in one pass, so a multi-field save
 * writes the file once and leaves exactly one backup.
 */
export function writeEnvKeys(root, patch) {
  const path = envPath(root)
  if (!existsSync(path)) throw new Error(`未找到 paper-claw 的 .env：${path}`)
  const keys = Object.entries(patch).filter(([key, value]) => key && typeof value === 'string' && value.length > 0)
  if (keys.length === 0) return { path, changed: [], replaced: [] }
  const original = readFileSync(path, 'utf8')
  const lines = original.split(/\r?\n/)
  const replaced = []
  const remaining = new Map(keys)
  const next = lines.map((line) => {
    for (const [key, value] of remaining) {
      const pattern = new RegExp(`^\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=`)
      if (!pattern.test(line)) continue
      remaining.delete(key)
      replaced.push(key)
      return `${key}=${value}`
    }
    return line
  })
  for (const [key, value] of remaining) next.push(`${key}=${value}`)
  copyFileSync(path, `${path}.bak-dshpaperclaw`)
  writeFileSync(path, next.join('\n'), 'utf8')
  return { path, changed: keys.map(([key]) => key), replaced }
}

/** Rewrite only `model`, and the selected provider's `base_url` / `env_key`. */
export function writeCodexConfig(root, patch) {
  const path = codexConfigPath(root)
  if (!existsSync(path)) throw new Error(`未找到 codex 配置：${path}`)
  const facts = readCodexConfig(root)
  const provider = facts.provider
  if (!provider) throw new Error('codex config.toml 里没有 model_provider，无法安全改写')
  const original = readFileSync(path, 'utf8')
  const lines = original.split(/\r?\n/)
  let section = ''
  let changed = 0
  const next = lines.map((raw) => {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(raw)
    if (header) {
      section = header[1].trim()
      return raw
    }
    const keyMatch = /^(\s*)([A-Za-z0-9_.-]+)(\s*=\s*)"?(.*?)"?\s*$/.exec(raw)
    if (!keyMatch) return raw
    const [, indent, key, assign] = keyMatch
    const inProvider = section === `model_providers.${provider}`
    if (section === '' && key === 'model' && typeof patch.model === 'string' && patch.model.length > 0 && patch.model !== facts.model) {
      changed += 1
      return `${indent}${key}${assign}"${patch.model}"`
    }
    if (inProvider && key === 'base_url' && typeof patch.baseUrl === 'string' && patch.baseUrl.length > 0 && patch.baseUrl !== facts.baseUrl) {
      changed += 1
      return `${indent}${key}${assign}"${patch.baseUrl}"`
    }
    if (inProvider && key === 'env_key' && typeof patch.envKey === 'string' && patch.envKey.length > 0 && patch.envKey !== facts.envKey) {
      changed += 1
      return `${indent}${key}${assign}"${patch.envKey}"`
    }
    return raw
  })
  if (changed === 0) return { path, changed: 0 }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  copyFileSync(path, `${path}.bak-dshpaperclaw-${stamp}`)
  writeFileSync(path, next.join('\n'), 'utf8')
  return { path, changed }
}

/** Everything the panel's status block needs, without executing anything. */
export function describeRuntime(config, state) {
  const root = resolveRoot(config)
  /** Where the paper-claw engine lives, when the user actually has one. */
  const engineRoot = resolveEngineRoot(config) ?? null
  const targets = readWriteTargets(engineRoot ?? root)
  const envKeyName = targets.codex.envKey || 'SCOSINE_API_KEY'
  const modelKey = targets.env.get(envKeyName) ?? targets.env.get('SCOSINE_API_KEY') ?? ''
  const apiKeyFilled = typeof state?.apiKey === 'string' && state.apiKey.length > 0
  const apiKeyFromEnv = Boolean(config.apiKeyEnv && process.env[config.apiKeyEnv])
  return {
    root: root ?? null,
    engineRoot,
    port: Number(config.port) || Number(targets.env.get('PORT')) || 3001,
    codex: targets.codex,
    envKeyName,
    modelKeyFilled: modelKey.length > 0,
    modelKeyHint: modelKey.length > 0 ? `${modelKey.slice(0, 4)}…${modelKey.slice(-4)}` : '',
    apiKeyFilled,
    /** Alias kept because the panel badges read this name. */
    apiKeyConfigured: apiKeyFilled || apiKeyFromEnv,
    apiKeyEnv: apiKeyFromEnv ? 'env' : apiKeyFilled ? 'state' : '',
    apiKeySource: apiKeyFromEnv ? `环境变量 ${config.apiKeyEnv}` : apiKeyFilled ? '面板（state.json）' : '未配置',
    /** Non-secret `.env` facts the panel shows and may rewrite. */
    env: {
      PORT: targets.env.get('PORT') ?? '',
      WORKSPACES_ROOT: targets.env.get('WORKSPACES_ROOT') ?? '',
      CODEX_HOME: targets.env.get('CODEX_HOME') ?? '',
      USER_SKILLS_DIR: targets.env.get('PAPER_CLAW_USER_SKILLS_DIR') ?? '',
      hasApiKey: Boolean(targets.env.get('API_KEY')),
    },
    /** paper-claw's own external API key is unset ⇒ /api/agent needs a key row anyway. */
    serverRequiresApiKey: true,
    config,
  }
}
