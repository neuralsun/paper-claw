// Static render of the new 模型编队 tab inside a fixed-height pane, so the
// scroll layout and the per-role editor can be checked without restarting DSH.
import { readFileSync, writeFileSync } from 'node:fs'

const dir = 'B:/桌面/RAE/paper_工具/new_my_tool/paper-claw'
const client = readFileSync(`${dir}/client.js`, 'utf8')
const start = client.indexOf('const CSS = `') + 'const CSS = `'.length
const css = client.slice(start, client.indexOf('\n`\n', start))

const svg = (d, size = 13) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const emblem = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 3.4h6.1l4.5 4.4v12.5a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4V4.8a1.4 1.4 0 0 1 1.4-1.4z"/><path d="M13.2 3.5 17.7 8h-3.2a1.3 1.3 0 0 1-1.3-1.3z" opacity="0.62"/><g opacity="0.92"><path d="M7.9 13.4c-.6 2-.9 3.8-.8 5.5"/><path d="M11.2 12.6c-.6 2.2-.9 4.2-.8 6.1"/><path d="M14.5 11.9c-.6 2.4-.9 4.6-.8 6.7"/></g></svg>`

const roleCard = ({ tone, label, desc, ready, mode, kind, model, baseUrl, keyHint, state, kindOptions }) => `
  <div class="drc-role" data-role="${tone}" data-ready="${ready ? 1 : 0}">
    <div class="drc-role-head">
      <span class="drc-role-name"><span class="drc-dot" data-tone="${ready ? 'ok' : 'bad'}"></span>${label}</span>
      <div class="drc-mode">
        <button data-on="${mode === 'self' ? 1 : 0}">独立配置</button>
        <button data-on="${mode === 'provider' ? 1 : 0}">复用 provider</button>
      </div>
    </div>
    <div class="drc-role-desc">${desc}</div>
    ${mode === 'self' ? `
    <div class="drc-role-grid">
      <div class="drc-field"><label>kind</label><select class="drc-select">${kindOptions}</select></div>
      <div class="drc-field"><label>model</label><input class="drc-input drc-mono" value="${model}"><p class="drc-hint">手填模型名，或先测试连接</p></div>
    </div>
    <div class="drc-role-grid">
      <div class="drc-field"><label>base URL</label><input class="drc-input drc-mono" value="${baseUrl}"><p class="drc-hint">带不带 /v1 都行，会自动补齐</p></div>
      <div class="drc-field"><label>API Key</label><input class="drc-input drc-mono" type="password" value="${keyHint}"><p class="drc-hint">${keyHint ? '已存 ' + keyHint + '，留空不改' : '只写本机 state.json'}</p></div>
    </div>` : `
    <div class="drc-role-grid">
      <div class="drc-field"><label>provider</label><select class="drc-select"><option>dr-claw 中转（openai）</option></select></div>
      <div class="drc-field"><label>model</label><input class="drc-input drc-mono" value="${model}"><p class="drc-hint">留空 = 用该 provider 的默认模型</p></div>
    </div>`}
    <div class="drc-role-state" data-ready="${ready ? 1 : 0}">
      <span>${state}</span>
      ${mode === 'self' ? '<button class="drc-btn" data-kind="ghost">测试连接</button>' : ''}
    </div>
  </div>`

const kinds = `<option>OpenAI 兼容（/chat/completions）</option><option>Anthropic（/v1/messages）</option><option>Google Gemini（generateContent）</option>`

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:#f6f7fb;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1c2333}
  /* emulate the right sidebar pane: fixed height, overflow hidden */
  .pane{height:700px;width:860px;overflow:hidden;padding:16px;box-sizing:border-box;display:flex}
  ${css}
</style></head><body>
<div class="pane"><div class="drc-root">
  <div class="drc-head">
    <div class="drc-hero">
      <span class="drc-logo">${emblem}</span>
      <div class="drc-hero-text">
        <h2>paper-claw 控制台 <span class="drc-ver">v1.4.0</span></h2>
        <p>多模型科研编队 · 导师定方向 · 研究生干活 · 审稿人挑错 · 画图出图 · 121 技能内置 · provider 随时换</p>
      </div>
    </div>
    <div class="drc-hero-meta">
      <span class="drc-badge" data-tone="warn">编队 2/4</span>
      <span class="drc-badge" data-tone="info">技能 121</span>
      <span class="drc-badge" data-tone="ok">服务 在线</span>
      <span class="drc-badge">工具 9</span>
    </div>
  </div>
  <div class="drc-tabstrip"><div class="drc-tabs">
    <button class="drc-tab">${svg('M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z')}概览</button>
    <button class="drc-tab" data-active="1">${svg('M3 8h14M5 8V5.5h14V8M5 8v9M15.5 8v9M9 12h6')}模型编队</button>
    <button class="drc-tab">${svg('M4 4.5h5.5a2 2 0 0 1 2 2V17')}知识库</button>
    <button class="drc-tab">${svg('M6 3.2c0 3.1-.7 5.2-2.2 6.6M11 2.6c0 3.4-.7 5.7-2.2 7.2')}导师工作台</button>
    <button class="drc-tab">${svg('M4 16V8M9 16V4M14 16v-6M17 16H3')}论文进度</button>
    <button class="drc-tab">${svg('M10 6.6A3.4 3.4 0 1 0 10 13.4A3.4 3.4 0 1 0 10 6.6')}设置</button>
  </div></div>

  <div class="drc-body">
    <div class="drc-card">
      <div class="drc-row-between">
        <h3>四个角色，各配各的 <span class="drc-badge" data-tone="warn">2/4 就绪</span></h3>
        <div class="drc-row"><button class="drc-btn" data-kind="primary">保存</button></div>
      </div>
      <p class="drc-hint">导师、研究生、审稿人、画图各自填自己的 kind / 地址 / Key / 模型名，互不影响；同一家的地址也可以四个角色共用同一个 Key。填完点右上「保存」。</p>
      <div class="drc-grid" style="grid-template-columns:minmax(0,1fr)">
        ${roleCard({ tone: 'advisor', label: '导师 · 大脑', desc: '定方向、拆任务、审初稿、纠错', ready: true, mode: 'self', kind: 'OpenAI', model: 'gpt-5.1', baseUrl: 'https://api.openai.com/v1', keyHint: 'sk-o…9f2c', state: 'gpt-5.1 · 独立配置 · openai', kindOptions: kinds })}
        ${roleCard({ tone: 'worker', label: '研究生 · 执行', desc: '照方案跑实验、整理结果、写初稿', ready: true, mode: 'provider', kind: 'OpenAI', model: 'deepseek-v4.1-flash', baseUrl: '', keyHint: '', state: 'deepseek-v4.1-flash · dr-claw 中转 · openai', kindOptions: kinds })}
        ${roleCard({ tone: 'reviewer', label: '审稿人 · 质检', desc: '模拟顶会审稿，挑硬伤（可空=复用导师）', ready: false, mode: 'self', kind: 'Anthropic', model: '', baseUrl: '', keyHint: '', state: '未绑定模型', kindOptions: kinds })}
        ${roleCard({ tone: 'image', label: '画图 · 出图', desc: '按导师/研究生的措辞出图', ready: true, mode: 'self', kind: 'Gemini', model: 'gemini-3-pro-image', baseUrl: 'https://generativelanguage.googleapis.com', keyHint: 'AIza…7f1', state: 'gemini-3-pro-image · 独立配置 · gemini', kindOptions: kinds })}
      </div>
    </div>

    <div class="drc-card">
      <div class="drc-row-between">
        <h3>共享 provider 池（可选） <span class="drc-badge">1 个</span></h3>
        <div class="drc-row"><button class="drc-btn" data-kind="ghost">展开</button><button class="drc-btn">＋ provider</button></div>
      </div>
      <p class="drc-hint">一条 endpoint 给多个角色用，或当中转/本地 vLLM 备用时放这里；角色选「复用 provider」即可指向它。</p>
      <div class="drc-prov-collapsed"><span class="drc-hint">已有：dr-claw 中转</span><span class="drc-hint">默认折叠，避免占满屏</span></div>
    </div>

    <div class="drc-card"><div class="drc-empty"><p>底部内容：这一块只有在 .drc-body 能滚动时才看得到</p></div></div>
  </div>
</div></div>
<script>
  if (location.hash === '#bottom') {
    const body = document.querySelector('.drc-body')
    body.scrollTop = body.scrollHeight
  }
</script>
</body></html>`

writeFileSync(`${dir}/test/preview-team.html`, html, 'utf8')
console.log(`preview-team.html written (${html.length} chars)`)
