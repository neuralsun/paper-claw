/**
 * Model registry and role binding.
 *
 * The panel's whole point is that *roles* are stable and *models* are
 * swappable: the advisor is "whoever is bound to the advisor role right now",
 * so a drained GPT quota is fixed by repointing the role, not by editing code.
 *
 * Each role has two independent ways to reach a model:
 *
 * 1. `api` — the role's own endpoint: kind + base URL + key + model name.
 *    This is the default surface in the panel: 导师用 GPT、研究生用 DeepSeek、
 *    画图用 Gemini 各自填各自的 Key，互不干扰。
 * 2. `providerId` — reuse a shared provider from the pool (relay, local vLLM,
 *    one key shared by several roles).
 *
 * Resolution order is: own `api` first, then the shared provider, then the
 * ordered fallback chain. Every link records who actually served the answer.
 */
import { loadState, patchState } from './state.js'

/** Roles the console drives, in the order the UI shows them. */
export const ROLES = [
  { key: 'advisor', label: '导师 · 大脑', desc: '定方向、拆任务、审初稿、纠错', tone: 'advisor' },
  { key: 'worker', label: '研究生 · 执行', desc: '照方案跑实验、整理结果、写初稿', tone: 'worker' },
  { key: 'reviewer', label: '审稿人 · 质检', desc: '模拟顶会审稿，挑硬伤（可空=复用导师）', tone: 'reviewer' },
  { key: 'image', label: '画图 · 出图', desc: '按导师/研究生的措辞出图', tone: 'image' },
]

export const KINDS = [
  { key: 'openai', label: 'OpenAI 兼容（/chat/completions）', hint: 'OpenAI / DeepSeek / 中转 / vLLM / LM Studio / Ollama' },
  { key: 'anthropic', label: 'Anthropic（/v1/messages）', hint: 'Claude 官方或兼容网关' },
  { key: 'gemini', label: 'Google Gemini（generateContent）', hint: 'Gemini 官方或反代' },
]

/** A provider entry with every field present, so the UI never sees undefined. */
function normalizeProvider(raw) {
  return {
    id: String(raw?.id ?? '').trim(),
    label: String(raw?.label ?? raw?.id ?? '未命名'),
    kind: KINDS.some((kind) => kind.key === raw?.kind) ? raw.kind : 'openai',
    baseUrl: String(raw?.baseUrl ?? '').trim(),
    apiKey: String(raw?.apiKey ?? ''),
    keySource: String(raw?.keySource ?? 'state'),
    model: String(raw?.model ?? '').trim(),
    models: Array.isArray(raw?.models) ? raw.models.filter((model) => typeof model === 'string') : [],
    enabled: raw?.enabled !== false,
    tags: Array.isArray(raw?.tags) ? raw.tags.filter((tag) => typeof tag === 'string') : [],
    lastProbe: raw?.lastProbe && typeof raw.lastProbe === 'object' ? raw.lastProbe : null,
  }
}

/** A role's own endpoint. `baseUrl === ''` means "not configured here". */
function normalizeRoleApi(raw) {
  return {
    kind: KINDS.some((kind) => kind.key === raw?.kind) ? raw.kind : 'openai',
    baseUrl: String(raw?.baseUrl ?? '').trim(),
    apiKey: String(raw?.apiKey ?? ''),
    keySource: String(raw?.keySource ?? 'state'),
    model: String(raw?.model ?? '').trim(),
    models: Array.isArray(raw?.models) ? raw.models.filter((model) => typeof model === 'string') : [],
    lastProbe: raw?.lastProbe && typeof raw.lastProbe === 'object' ? raw.lastProbe : null,
  }
}

function normalizeBinding(raw) {
  return {
    providerId: String(raw?.providerId ?? ''),
    model: String(raw?.model ?? '').trim(),
    api: normalizeRoleApi(raw?.api),
    fallback: Array.isArray(raw?.fallback)
      ? raw.fallback.map((item) => ({ providerId: String(item?.providerId ?? ''), model: String(item?.model ?? '').trim() })).filter((item) => item.providerId.length > 0)
      : [],
  }
}

/** Read models from state, seeding a first provider from paper-claw's own relay. */
export function readModels(seed) {
  const state = loadState()
  const stored = state.models
  if (stored && Array.isArray(stored.providers) && stored.providers.length > 0) {
    return {
      providers: stored.providers.map(normalizeProvider),
      roles: Object.fromEntries(ROLES.map((role) => [role.key, normalizeBinding(stored.roles?.[role.key])])),
      seeded: Boolean(stored.seeded),
    }
  }
  return seedState(seed)
}

/**
 * First-run defaults: one provider built from paper-claw's own `.env` relay, the
 * worker role pointed at it, and the other roles left explicitly empty so the
 * panel shows "未绑定" instead of pretending to work.
 */
export function seedState(seed = {}) {
  const provider = normalizeProvider({
    id: 'relay',
    label: 'paper-claw 中转',
    kind: 'openai',
    baseUrl: seed.baseUrl ?? '',
    apiKey: seed.apiKey ?? '',
    model: seed.model ?? '',
    models: seed.model ? [seed.model] : [],
    enabled: true,
    tags: ['worker'],
  })
  const roles = Object.fromEntries(ROLES.map((role) => [role.key, normalizeBinding({})]))
  roles.worker = normalizeBinding({ providerId: provider.baseUrl ? provider.id : '', model: provider.model })
  return { providers: provider.baseUrl || provider.model ? [provider] : [], roles, seeded: true }
}

/**
 * Persist the models document.
 *
 * Merge rules that protect secrets: a masked (`sk-a…z123`) or empty key coming
 * from the browser never overwrites the stored one, for providers *and* for a
 * role's own endpoint.
 */
export function writeModels(next) {
  const current = readModels()
  const byId = new Map(current.providers.map((provider) => [provider.id, provider]))
  const providers = (Array.isArray(next.providers) ? next.providers : current.providers).map((raw) => {
    const provider = normalizeProvider(raw)
    const previous = byId.get(provider.id)
    const incomingKey = String(raw?.apiKey ?? '')
    if (previous && (incomingKey.length === 0 || incomingKey.includes('…'))) provider.apiKey = previous.apiKey
    if (previous && provider.apiKey.length === 0 && previous.keySource === 'env') provider.keySource = 'env'
    return provider
  })
  const roles = Object.fromEntries(ROLES.map((role) => {
    const base = current.roles[role.key] ?? {}
    const incoming = next.roles?.[role.key]
    // Sparse merge: a payload that only carries some fields (or only providers)
    // must not wipe a role's own endpoint, its key or its fallback chain.
    const merged = {
      providerId: incoming?.providerId ?? base.providerId ?? '',
      model: incoming?.model ?? base.model ?? '',
      api: { ...(base.api ?? {}), ...(incoming?.api ?? {}) },
      fallback: Array.isArray(incoming?.fallback) ? incoming.fallback : base.fallback,
    }
    const binding = normalizeBinding(merged)
    const previous = base.api
    const incomingKey = String(incoming?.api?.apiKey ?? '')
    if (previous && (incomingKey.length === 0 || incomingKey.includes('…'))) binding.api.apiKey = previous.apiKey
    if (previous && binding.api.apiKey.length === 0 && previous.keySource === 'env') binding.api.keySource = 'env'
    return [role.key, binding]
  }))
  const document = { providers, roles, seeded: true, updatedAt: Date.now() }
  patchState({ models: document })
  return document
}

/** Response-safe view: keys become a short hint. */
export function maskModels(document) {
  const hint = (key) => (key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '')
  return {
    seeded: document.seeded,
    providers: document.providers.map((provider) => ({
      ...provider,
      apiKey: '',
      apiKeyHint: hint(provider.apiKey),
      hasKey: provider.apiKey.length > 0,
    })),
    roles: Object.fromEntries(Object.entries(document.roles).map(([key, binding]) => [key, {
      ...binding,
      api: {
        ...binding.api,
        apiKey: '',
        apiKeyHint: hint(binding.api.apiKey),
        hasKey: binding.api.apiKey.length > 0,
        configured: binding.api.baseUrl.length > 0,
      },
    }])),
  }
}

function usable(provider) {
  return Boolean(provider && provider.enabled && provider.baseUrl)
}

/**
 * Resolve a role into an ordered attempt chain.
 *
 * @returns `{ role, primary, chain, missing, mode }` — `chain` is what to try, in order.
 */
export function resolveRole(document, roleKey) {
  const binding = document.roles?.[roleKey]
  if (!binding) return { role: roleKey, primary: null, chain: [], missing: '角色不存在', mode: 'none' }

  const chain = []
  const api = binding.api ?? {}

  // 1. the role's own endpoint wins — that is what "每个角色单独配置" means.
  if (api.baseUrl) {
    chain.push({
      providerId: `self:${roleKey}`,
      label: '独立配置',
      kind: api.kind,
      baseUrl: api.baseUrl,
      apiKey: api.apiKey,
      model: api.model,
      via: 'self',
    })
  }

  // 2. shared providers: primary binding, then the fallback chain.
  const byId = new Map(document.providers.map((provider) => [provider.id, provider]))
  const push = (providerId, model, via) => {
    const provider = byId.get(providerId)
    if (!usable(provider)) return
    const resolved = model || provider.model
    if (!resolved) return
    chain.push({
      providerId: provider.id,
      label: provider.label,
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: resolved,
      via,
    })
  }
  push(binding.providerId, binding.model, 'primary')
  for (const item of binding.fallback) push(item.providerId, item.model, 'fallback')

  let missing = ''
  if (chain.length === 0) {
    if (api.baseUrl) missing = '独立配置缺少模型名'
    else if (binding.providerId) missing = '绑定的 provider 或 model 不可用'
    else missing = '未绑定模型'
  } else if (!chain[0].model) {
    missing = '独立配置缺少模型名'
  }

  return { role: roleKey, primary: chain[0] ?? null, chain, missing, mode: api.baseUrl ? 'self' : (chain.length > 0 ? 'provider' : 'none') }
}

/** Resolve every role at once, for the panel's role matrix. */
export function resolveAll(document) {
  return Object.fromEntries(ROLES.map((role) => [role.key, resolveRole(document, role.key)]))
}

/** Which roles are ready, and what is missing — the panel's health line. */
export function roleHealth(document) {
  const resolved = resolveAll(document)
  const rows = ROLES.map((role) => {
    const entry = resolved[role.key]
    const primary = entry.primary
    return {
      key: role.key,
      label: role.label,
      // A keyless endpoint is legitimate (localhost vLLM / Ollama / relay with
      // an env key): base URL plus a model name is what makes a role callable.
      ready: Boolean(primary && primary.baseUrl && primary.model),
      mode: entry.mode,
      providerId: primary?.providerId ?? '',
      providerLabel: primary?.label ?? '',
      kind: primary?.kind ?? '',
      baseUrl: primary?.baseUrl ?? '',
      model: primary?.model ?? '',
      fallbackCount: Math.max(entry.chain.length - 1, 0),
      missing: entry.missing,
      keyless: Boolean(primary && !primary.apiKey),
    }
  })
  const ready = rows.filter((row) => row.ready).length
  return { rows, ready, total: rows.length, complete: ready === rows.length }
}
