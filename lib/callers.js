/**
 * One HTTP surface for every model family the panel can drive.
 *
 * Three wire shapes are supported, which covers every endpoint a research
 * workstation realistically swaps in:
 *
 *  - `openai`    — `POST /chat/completions` (OpenAI, DeepSeek, Moonshot, vLLM,
 *                  LM Studio, any relay or aggregator that speaks the same API)
 *  - `anthropic` — `POST /v1/messages`
 *  - `gemini`    — `POST /v1beta/models/<model>:generateContent`
 *
 * Base URLs are normalised so a user can paste `https://host`, `https://host/v1`
 * or a relay path that already ends in `/v1` without thinking about it.
 */

const DEFAULT_TIMEOUT_MS = 180_000

/**
 * Model families whose first thousands of tokens are internal reasoning.
 *
 * Matching is deliberately aggressive: guessing wrong in the permissive
 * direction only costs headroom, while guessing wrong in the stingy direction
 * reproduces the failure this list exists to prevent — a reasoning model spends
 * the whole completion budget thinking, returns `finish_reason: length` with an
 * empty body, and the step looks "done" with nothing in it.
 */
const REASONING_MODEL_PATTERN = /(?:^|[-_.\/])(r1|o1|o3|o4|qwq|reasoner|reasoning|thinking|think)(?:$|[-_.\/])|-max$|reasoning/i

/** Whether a model name looks like a reasoning model. */
export function isReasoningModel(model) {
  return REASONING_MODEL_PATTERN.test(String(model ?? '').trim())
}

/**
 * Completion budget for one model call.
 *
 * Non-reasoning models get the caller's budget; reasoning models get three
 * times it, capped, because their visible output is only the tail of the
 * completion. Callers can still pass an explicit `maxTokens` to override.
 */
export function tokenBudgetFor(model, base = 6_000, ceiling = 24_000) {
  const size = Number.isFinite(Number(base)) && Number(base) > 0 ? Number(base) : 6_000
  const cap = Number.isFinite(Number(ceiling)) && Number(ceiling) > 0 ? Number(ceiling) : 24_000
  const wanted = isReasoningModel(model) ? size * 3 : size
  return Math.min(Math.round(wanted), cap)
}

/** Why a completion ended, across the three wire shapes. */
function finishReasonOf(payload) {
  const choices = Array.isArray(payload?.choices) ? payload.choices : []
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : []
  return String(
    choices[0]?.finish_reason ?? payload?.stop_reason ?? candidates[0]?.finishReason ?? '',
  ).trim()
}

/** Length of any reasoning channel the provider exposes separately from the text. */
function reasoningCharsOf(payload) {
  const message = Array.isArray(payload?.choices) ? payload.choices[0]?.message : undefined
  for (const value of [message?.reasoning_content, message?.reasoning, payload?.reasoning_content]) {
    if (typeof value === 'string' && value.length > 0) return value.length
  }
  const details = payload?.usage?.completion_tokens_details
  const tokens = Number(details?.reasoning_tokens ?? 0)
  return Number.isFinite(tokens) && tokens > 0 ? tokens : 0
}

function joinUrl(baseUrl, path, options = {}) {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '')
  if (base.length === 0) throw new Error('该模型没有配置 base URL')
  const clean = path.startsWith('/') ? path : `/${path}`
  if (options.requireV1 && !/\/v\d+(?:beta)?$|\/v\d+\//.test(base)) return `${base}/v1${clean}`
  return `${base}${clean}`
}

function withTimeout(signal, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(`模型请求超时（${timeoutMs} ms）`)), timeoutMs)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true })
  }
  return { signal: controller.signal, dispose() { clearTimeout(timer) } }
}

const TEXT_KEYS = new Set(['text', 'content', 'output_text', 'result', 'answer', 'response', 'completion'])

function collectText(value, sink, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return
  if (typeof value === 'string') {
    if (value.trim().length > 0) sink.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, sink, depth + 1)
    return
  }
  if (typeof value !== 'object') return
  for (const [key, inner] of Object.entries(value)) {
    if (typeof inner === 'string' && TEXT_KEYS.has(key.toLowerCase())) sink.push(inner)
    else if (typeof inner === 'object') collectText(inner, sink, depth + 1)
  }
}

/** Best-effort plain text out of any provider envelope. */
export function extractText(payload) {
  if (typeof payload === 'string') return payload
  const sink = []
  collectText(payload, sink)
  return sink.join('\n').trim()
}

/** Strip ``` fences around a JSON answer so `JSON.parse` can take it. */
export function parseJsonAnswer(text) {
  if (typeof text !== 'string') return null
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = (fenced ? fenced[1] : text).trim()
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(candidate.slice(start, end + 1))
  } catch {
    return null
  }
}

function authHeaders(kind, apiKey) {
  if (kind === 'anthropic') {
    return { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
  }
  if (kind === 'gemini') return {}
  return { authorization: `Bearer ${apiKey}` }
}

/**
 * Ask one model for text.
 *
 * @param options.kind `openai` | `anthropic` | `gemini`
 * @returns `{ ok, text, error, status, latencyMs, model, usage }`
 */
export async function chat(options) {
  const {
    kind = 'openai', baseUrl, apiKey, model, messages,
    temperature = 0.3, maxTokens = 4096, json = false,
    timeoutMs = DEFAULT_TIMEOUT_MS, signal,
  } = options
  if (!model) return { ok: false, status: 0, text: '', error: '该角色没有绑定 model', latencyMs: 0 }
  const scope = withTimeout(signal, timeoutMs)
  const started = Date.now()
  try {
    let url
    let body
    if (kind === 'anthropic') {
      url = joinUrl(baseUrl, '/v1/messages')
      body = {
        model,
        max_tokens: maxTokens,
        temperature,
        system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n') || undefined,
        messages: messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
      }
    } else if (kind === 'gemini') {
      url = joinUrl(baseUrl, `/v1beta/models/${encodeURIComponent(model)}:generateContent`) + (apiKey ? `?key=${encodeURIComponent(apiKey)}` : '')
      body = {
        systemInstruction: { parts: [{ text: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n') }] },
        contents: messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { temperature, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
      }
    } else {
      url = joinUrl(baseUrl, '/chat/completions', { requireV1: true })
      body = {
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(kind, apiKey) },
      body: JSON.stringify(body),
      signal: scope.signal,
    })
    const raw = await response.text()
    const latencyMs = Date.now() - started
    if (!response.ok) {
      return { ok: false, status: response.status, text: '', error: `HTTP ${response.status}: ${raw.slice(0, 500)}`, latencyMs, model }
    }
    let payload
    try {
      payload = JSON.parse(raw)
    } catch {
      return { ok: true, status: response.status, text: raw, error: '', latencyMs, model, finishReason: '', reasoningChars: 0 }
    }
    const text = extractText(payload)
    return {
      ok: true,
      status: response.status,
      text,
      error: '',
      latencyMs,
      model,
      usage: payload?.usage ?? payload?.usageMetadata ?? null,
      // Observation only: whether an empty body is the caller's problem or the
      // provider's is decided one layer up, but the evidence belongs on the result.
      finishReason: finishReasonOf(payload),
      reasoningChars: reasoningCharsOf(payload),
    }
  } catch (error) {
    return { ok: false, status: 0, text: '', error: error?.message ?? String(error), latencyMs: Date.now() - started, model }
  } finally {
    scope.dispose()
  }
}

/**
 * List models behind one endpoint, so the panel can populate a picker instead
 * of asking the user to type a model name from memory.
 */
export async function probeProvider(options) {
  const { kind = 'openai', baseUrl, apiKey, timeoutMs = 15_000, signal } = options
  const scope = withTimeout(signal, timeoutMs)
  const started = Date.now()
  try {
    let url
    if (kind === 'anthropic') url = joinUrl(baseUrl, '/v1/models')
    else if (kind === 'gemini') url = joinUrl(baseUrl, '/v1beta/models') + (apiKey ? `?key=${encodeURIComponent(apiKey)}` : '')
    else url = joinUrl(baseUrl, '/models', { requireV1: true })
    const response = await fetch(url, { headers: authHeaders(kind, apiKey), signal: scope.signal })
    const raw = await response.text()
    const latencyMs = Date.now() - started
    if (!response.ok) return { ok: false, models: [], error: `HTTP ${response.status}: ${raw.slice(0, 300)}`, latencyMs }
    let models = []
    try {
      const payload = JSON.parse(raw)
      const list = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.models) ? payload.models : []
      models = list
        .map((item) => (typeof item === 'string' ? item : item?.id ?? item?.name ?? ''))
        .map((name) => String(name).replace(/^models\//, ''))
        .filter((name) => name.length > 0)
        .sort()
    } catch {
      models = []
    }
    return { ok: true, models, error: '', latencyMs, count: models.length }
  } catch (error) {
    return { ok: false, models: [], error: error?.message ?? String(error), latencyMs: Date.now() - started }
  } finally {
    scope.dispose()
  }
}

/**
 * Generate images with an image-capable endpoint.
 *
 * OpenAI-compatible endpoints use `/images/generations`; Gemini uses
 * `generateContent` with image modalities. Returns data URLs so the panel can
 * preview without a second request.
 */
export async function generateImage(options) {
  const { kind = 'openai', baseUrl, apiKey, model, prompt, size = '1024x1024', n = 1, timeoutMs = 300_000, signal } = options
  if (!model) return { ok: false, images: [], error: '画图角色没有绑定 model' }
  const scope = withTimeout(signal, timeoutMs)
  const started = Date.now()
  try {
    if (kind === 'gemini') {
      const url = joinUrl(baseUrl, `/v1beta/models/${encodeURIComponent(model)}:generateContent`) + (apiKey ? `?key=${encodeURIComponent(apiKey)}` : '')
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
        signal: scope.signal,
      })
      const raw = await response.text()
      if (!response.ok) return { ok: false, images: [], error: `HTTP ${response.status}: ${raw.slice(0, 400)}`, latencyMs: Date.now() - started }
      const payload = JSON.parse(raw)
      const parts = payload?.candidates?.[0]?.content?.parts ?? []
      const images = parts
        .filter((part) => part?.inlineData?.data)
        .map((part) => `data:${part.inlineData.mimeType ?? 'image/png'};base64,${part.inlineData.data}`)
      const text = parts.map((part) => part?.text ?? '').join('\n').trim()
      return { ok: images.length > 0, images, text, error: images.length > 0 ? '' : 'Gemini 没有返回图片', latencyMs: Date.now() - started }
    }
    const url = joinUrl(baseUrl, '/images/generations', { requireV1: true })
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(kind, apiKey) },
      body: JSON.stringify({ model, prompt, n, size, response_format: 'b64_json' }),
      signal: scope.signal,
    })
    const raw = await response.text()
    if (!response.ok) return { ok: false, images: [], error: `HTTP ${response.status}: ${raw.slice(0, 400)}`, latencyMs: Date.now() - started }
    const payload = JSON.parse(raw)
    const list = Array.isArray(payload?.data) ? payload.data : []
    const images = list.map((item) => (item?.b64_json ? `data:image/png;base64,${item.b64_json}` : item?.url ?? '')).filter(Boolean)
    return { ok: images.length > 0, images, text: '', error: images.length > 0 ? '' : '端点没有返回图片', latencyMs: Date.now() - started }
  } catch (error) {
    return { ok: false, images: [], error: error?.message ?? String(error), latencyMs: Date.now() - started }
  } finally {
    scope.dispose()
  }
}
