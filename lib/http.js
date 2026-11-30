/**
 * Minimal HTTP surface of a running paper-claw instance.
 *
 * Only two things are needed: `GET /` as a liveness probe, and
 * `POST /api/agent` (the app's documented external agent endpoint, which
 * accepts `x-api-key` or `?apiKey=`). Responses are normalized because the
 * endpoint answers either JSON or Server-Sent Events depending on `stream`.
 */

const TEXT_KEYS = new Set([
  'text',
  'content',
  'output',
  'result',
  'message',
  'answer',
  'response',
  'delta',
  'chunk',
  'assistant',
])

/** Base URL for a configured port. */
export function baseUrl(port) {
  return `http://127.0.0.1:${port}`
}

function withTimeout(exec, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(`paper-claw request timed out after ${timeoutMs} ms`)), timeoutMs)
  const signal = exec?.signal
  const onAbort = () => controller.abort(signal?.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    },
  }
}

function collectText(value, sink, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return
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
    if (TEXT_KEYS.has(key.toLowerCase())) collectText(inner, sink, depth + 1)
  }
}

function dedupe(chunks) {
  const seen = new Set()
  const out = []
  for (const chunk of chunks) {
    const key = chunk.trim()
    if (key.length === 0 || seen.has(key)) continue
    seen.add(key)
    out.push(chunk)
  }
  return out
}

function parseSse(text) {
  const chunks = []
  for (const block of text.split(/\r?\n\r?\n/)) {
    const payloads = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
    for (const payload of payloads) {
      if (payload.length === 0 || payload === '[DONE]') continue
      try {
        collectText(JSON.parse(payload), chunks)
      } catch {
        chunks.push(payload)
      }
    }
  }
  return dedupe(chunks).join('')
}

/**
 * Probe `GET /`.
 * @returns `{ up, status, latencyMs, error }`
 */
export async function probeServer(port, exec, timeoutMs = 5_000) {
  const started = Date.now()
  const scope = withTimeout(exec, timeoutMs)
  try {
    const response = await fetch(`${baseUrl(port)}/`, { signal: scope.signal })
    await response.arrayBuffer().catch(() => {})
    return { up: response.ok, status: response.status, latencyMs: Date.now() - started }
  } catch (error) {
    return { up: false, status: 0, latencyMs: Date.now() - started, error: error?.message ?? String(error) }
  } finally {
    scope.dispose()
  }
}

/**
 * Call `POST /api/agent` and normalize the answer to plain text.
 * @param options.port target port.
 * @param options.apiKey the app-level key created in paper-claw's own UI.
 * @param options.message the instruction for paper-claw's agent.
 * @param options.projectPath workspace the agent may read and modify.
 * @param options.provider codex | claude | cursor | gemini | openrouter | local | nano
 */
export async function callAgent(options, exec) {
  const { port, apiKey, message, projectPath, provider, model, timeoutMs } = options
  const scope = withTimeout(exec, timeoutMs)
  try {
    const body = { message, projectPath, provider, stream: false }
    if (model) body.model = model
    const response = await fetch(`${baseUrl(port)}/api/agent`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: scope.signal,
    })
    const contentType = response.headers.get('content-type') ?? ''
    const raw = await response.text()
    if (!response.ok) {
      const detail = raw.slice(0, 800)
      return { ok: false, status: response.status, text: '', error: detail.length > 0 ? detail : response.statusText }
    }
    if (contentType.includes('event-stream')) return { ok: true, status: response.status, text: parseSse(raw) }
    try {
      const json = JSON.parse(raw)
      const chunks = []
      collectText(json, chunks)
      const text = dedupe(chunks).join('\n').length > 0 ? dedupe(chunks).join('\n') : raw
      return { ok: true, status: response.status, text }
    } catch {
      return { ok: true, status: response.status, text: raw }
    }
  } catch (error) {
    return { ok: false, status: 0, text: '', error: error?.message ?? String(error) }
  } finally {
    scope.dispose()
  }
}

/** Poll `GET /` until the service answers or the deadline passes. */
export async function waitForServer(port, waitMs, exec) {
  const deadline = Date.now() + waitMs
  let last = { up: false, status: 0 }
  while (Date.now() < deadline) {
    last = await probeServer(port, exec, 3_000)
    if (last.up) return last
    if (exec?.signal?.aborted) break
    await new Promise((resolve) => setTimeout(resolve, 1_500))
  }
  return last
}
