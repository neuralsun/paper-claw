// Render the console look with representative markup so the design can be
// reviewed without restarting DSH. Static HTML only; the real panel comes from
// client.js — this file never ships in the plugin.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const client = readFileSync(join(root, 'client.js'), 'utf8')
const open = client.indexOf('const CSS = `') + 'const CSS = `'.length
const close = client.indexOf('`', open)
const css = client.slice(open, close)
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const dark = process.argv.includes('--dark')

const svg = (d, size = 13) =>
  `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const logo = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 3.4h6.1l4.5 4.4v12.5a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4V4.8a1.4 1.4 0 0 1 1.4-1.4z"/><path d="M13.2 3.5 17.7 8h-3.2a1.3 1.3 0 0 1-1.3-1.3z" opacity="0.62"/><g opacity="0.92"><path d="M7.9 13.4c-.6 2-.9 3.8-.8 5.5"/><path d="M11.2 12.6c-.6 2.2-.9 4.2-.8 6.1"/><path d="M14.5 11.9c-.6 2.4-.9 4.6-.8 6.7"/></g></svg>`
const mark = (size = 13) => `<svg viewBox="0 0 96 96" width="${size}" height="${size}"><defs><linearGradient id="mb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c5ce7"/><stop offset=".52" stop-color="#3d7be0"/><stop offset="1" stop-color="#1fbfa6"/></linearGradient><linearGradient id="ms" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dce8fc"/></linearGradient></defs><rect x="2" y="2" width="92" height="92" rx="23" fill="url(#mb)"/><path d="M69 78.5H31a5 5 0 0 1-5-5V22a5 5 0 0 1 5-5h22.5L69 32.5z" fill="url(#ms)"/><path d="M53.5 17 69 32.5H57.5a4 4 0 0 1-4-4z" fill="#afc6ee"/><g fill="#9cb2d6"><rect x="35" y="39.5" width="22" height="3" rx="1.5"/><rect x="35" y="46" width="14" height="3" rx="1.5"/></g><g fill="none" stroke="#1b6f9c" stroke-width="6" stroke-linecap="round"><path d="M33 56.5C31 64 29.6 71.5 30 78"/><path d="M42 55C40 63 38.6 71.5 39 79.5"/><path d="M51 53.5C49 62 47.6 71.5 48 80.5"/></g></svg>`

const badge = (tone, text) => `<span class="drc-badge"${tone ? ` data-tone="${tone}"` : ''}>${text}</span>`
const kv = (pairs) => `<dl class="drc-kv">${pairs.map(([k, v, mono]) => `<dt>${k}</dt><dd${mono ? ' class="drc-mono"' : ''}>${v}</dd>`).join('')}</dl>`

const role = (tone, label, desc, mode, ready, fields) => `
  <div class="drc-role" data-role="${tone}" data-ready="${ready ? 1 : 0}">
    <div class="drc-role-head">
      <span class="drc-role-name"><span class="drc-avatar">${label[0]}</span><span>${label}</span><span class="drc-dot" data-tone="${ready ? 'ok' : 'bad'}"></span></span>
      <div class="drc-mode"><button data-on="${mode === 'self' ? 1 : 0}">独立配置</button><button data-on="${mode === 'provider' ? 1 : 0}">复用 provider</button></div>
    </div>
    <div class="drc-role-desc">${desc}</div>
    <div class="drc-role-grid">${fields}</div>
    <div class="drc-role-state"${ready ? ' data-ready="1"' : ''}><span class="drc-dot" data-tone="${ready ? 'ok' : 'bad'}"></span>${ready ? '链路就绪：gpt-5.4 · 2 层降级' : '未绑定模型：填 kind / 地址 / Key / 模型名'}</div>
  </div>`

const field = (label, value, mono) => `
  <div class="drc-field"><label>${label}</label>
    <input class="drc-input${mono ? ' drc-mono' : ''}" value="${value}" readonly></div>`

const tab = (icon, label, active) => `<button class="drc-tab" data-active="${active ? 1 : 0}">${svg(icon)}${label}</button>`

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>paper-claw ${version} preview</title><style>
  html,body{margin:0}
  body{padding:20px;background:${dark ? '#15171c' : '#f5f6fa'};color:${dark ? '#e7e9f0' : '#1b2133'};
    font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;width:880px;color-scheme:${dark ? 'dark' : 'light'}}
  .frame{height:820px;display:flex}
  ${css}
</style></head><body>
<div class="frame"><div class="drc-root">
  <div class="drc-head">
    <div class="drc-hero">
      <span class="drc-logo">${logo}</span>
      <div class="drc-hero-text">
        <h2>paper-claw 控制台 <span class="drc-ver">v${version}</span></h2>
        <p>多模型科研编队 · 导师定方向 · 研究生干活 · 审稿人挑错 · 画图出图 · 121 技能内置</p>
      </div>
    </div>
    <div class="drc-hero-meta">
      <span class="drc-live">运行中</span>
      ${badge('ok', '编队 3/4')}
      ${badge('info', '技能 121')}
      ${badge('ok', '服务 在线')}
      ${badge('', '工具 9')}
    </div>
  </div>

  <div class="drc-tabstrip"><div class="drc-tabs">
    ${tab('M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z', '概览', true)}
    ${tab('M3 8h14M5 8V5.5h14V8M5 8v9M15.5 8v9M9 12h6', '模型编队', false)}
    ${tab('M4 4.5h5.5a2 2 0 0 1 2 2V17a2.5 2.5 0 0 0-2-1H4zM16 4.5h-2.5a2 2 0 0 0-2 2V17a2.5 2.5 0 0 1 2-1H16z', '知识库', false)}
    ${tab('M6 3.2c0 3.1-.7 5.2-2.2 6.6M11 2.6c0 3.4-.7 5.7-2.2 7.2M16 3.4c0 3-.7 5-2.2 6.3', '导师工作台', false)}
    ${tab('M4 16V8M9 16V4M14 16v-6M17 16H3', '论文进度', false)}
    ${tab('M10 6.6A3.4 3.4 0 1 0 10 13.4A3.4 3.4 0 1 0 10 6.6M10 2v2M10 16v2M2 10h2M16 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4', '设置', false)}
  </div></div>

  <div class="drc-body">
    <div class="drc-grid">
      <div class="drc-card">
        <div class="drc-row-between"><h3>插件状态</h3>${badge('ok', '已加载')}</div>
        ${kv([['版本', `${version}（运行 ${version}）`], ['进程', 'pid 43120 · 路由 27 个'], ['技能', '121 个 · 8 阶段'], ['路由', '前端工具 9 个']])}
      </div>
      <div class="drc-card">
        <div class="drc-row-between"><h3>paper-claw 服务</h3>${badge('ok', '在线 42 ms')}</div>
        ${kv([['端口', '3001'], ['目录', 'B:\\桌面\\RAE\\paper_工具\\dr-claw-离线版', true], ['应用 Key', '已配置（文件）'], ['模型 Key', '已填写 sk-a…z123']])}
        <p class="drc-hint">执行方式：优先走 agent（有 CLI / 文件权限），失败自动降级为直连模型。</p>
      </div>
    </div>

    <div class="drc-card">
      <div class="drc-row-between"><h3>论文进度</h3>${badge('ok', '72%')}</div>
      <div class="drc-bar"><i style="width:72%"></i></div>
      <div class="drc-chips">
        <span class="drc-chip">大纲 ✓</span><span class="drc-chip">初稿 ✓</span><span class="drc-chip">图表 6/9</span>
        <span class="drc-chip">引用 41</span><span class="drc-chip">编译 ✓</span><span class="drc-chip">Rebuttal —</span>
      </div>
      <div class="drc-list">
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">Attention Is All You Need Again <span class="drc-badge" data-tone="ok">imra</span></div>
          <div class="drc-item-meta">main.tex · 最近改动 12 分钟前 · figures/ 9 个文件</div></div>
          <button class="drc-btn" data-kind="ghost">打开</button></div>
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">KV-Cache Compression Survey <span class="drc-badge" data-tone="warn">draft</span></div>
          <div class="drc-item-meta">outline.md · 最近改动 2 小时前</div></div>
          <button class="drc-btn" data-kind="ghost">打开</button></div>
      </div>
    </div>

    <div class="drc-card">
      <div class="drc-row-between"><h3>模型编队</h3>${badge('ok', '3/4 就绪')}</div>
      <p class="drc-hint">导师、研究生、审稿人、画图各自填自己的 kind / 地址 / Key / 模型名，互不影响。</p>
      <div class="drc-grid">
        ${role('advisor', '导师', 'GPT 系大脑：定方向、拆任务、审稿意见', 'self', true, field('kind', 'openai') + field('model', 'gpt-5.4', true))}
        ${role('worker', '研究生', 'DeepSeek 常用手下：写代码、跑实验、改 LaTeX', 'self', true, field('kind', 'openai') + field('model', 'deepseek-v4', true))}
        ${role('reviewer', '审稿人', '按顶会标准挑错：novelty / 实验 / 写作', 'provider', true, field('provider', 'relay-anthropic') + field('model', 'claude-sonnet-4-5', true))}
        ${role('image', '画图', 'GPT image / Gemini 出图，直接落 figures/', 'self', false, field('kind', 'gemini') + field('model', 'gemini-3-pro-image', true))}
      </div>
    </div>
  </div>
</div></div>
</body></html>`

writeFileSync(join(here, 'preview.html'), html)
console.log(`preview.html written · css ${css.length} chars · v${version}`)
