// Render the console CSS with representative markup so the look can be reviewed
// without restarting DSH. Static HTML only; the real panel comes from client.js.
import { readFileSync, writeFileSync } from 'node:fs'

const dir = 'B:/桌面/RAE/paper_工具/new_my_tool/dsh-dr-claw'
const client = readFileSync(`${dir}/client.js`, 'utf8')
const start = client.indexOf('const CSS = `') + 'const CSS = `'.length
const css = client.slice(start, client.indexOf('\n`\n', start))

const svg = (d, size = 16) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const claw = 'M6 3.2c0 3.1-.7 5.2-2.2 6.6M11 2.6c0 3.4-.7 5.7-2.2 7.2M16 3.4c0 3-.7 5-2.2 6.3'

const role = (tone, label, sub, model, ready) => `
  <div class="drc-role" data-role="${tone}" data-ready="${ready ? 1 : 0}">
    <div class="drc-role-head">
      <span class="drc-role-name"><span class="drc-dot" data-tone="${ready ? 'ok' : 'bad'}"></span>${label}
        <span class="drc-badge" data-tone="${ready ? 'ok' : 'bad'}">${ready ? '已就绪' : '未绑定'}</span></span>
    </div>
    <div class="drc-role-desc">${sub}</div>
    <div class="drc-row"><span class="drc-chip drc-mono">${model}</span></div>
  </div>`

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  body{margin:0;padding:22px;background:#f6f7fb;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1c2333;width:880px}
  ${css}
</style></head><body>
<div class="drc-root">
  <div class="drc-head">
    <div class="drc-hero">
      <span class="drc-logo"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 3.4h6.1l4.5 4.4v12.5a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4V4.8a1.4 1.4 0 0 1 1.4-1.4z"/><path d="M13.2 3.5 17.7 8h-3.2a1.3 1.3 0 0 1-1.3-1.3z" opacity="0.62"/><g opacity="0.92"><path d="M7.9 13.4c-.6 2-.9 3.8-.8 5.5"/><path d="M11.2 12.6c-.6 2.2-.9 4.2-.8 6.1"/><path d="M14.5 11.9c-.6 2.4-.9 4.6-.8 6.7"/></g></svg></span>
      <div class="drc-hero-text">
        <h2>paper-claw 控制台 <span class="drc-ver">v1.4.0</span></h2>
        <p>多模型科研编队 · 导师定方向 · 研究生干活 · 审稿人挑错 · 画图出图 · 121 技能内置 · provider 随时换</p>
      </div>
    </div>
    <div class="drc-hero-meta">
      <span class="drc-badge" data-tone="warn">编队 1/4</span>
      <span class="drc-badge" data-tone="info">技能 121</span>
      <span class="drc-badge" data-tone="ok">服务 在线</span>
      <span class="drc-badge">工具 9</span>
    </div>
  </div>
  <div class="drc-tabstrip"><div class="drc-tabs">
    <button class="drc-tab" data-active="1">${svg('M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z',13)}概览</button>
    <button class="drc-tab">${svg('M4 4.5h5.5a2 2 0 0 1 2 2V17a2.5 2.5 0 0 0-2-1H4z',13)}模型编队</button>
    <button class="drc-tab">${svg('M3 8h14M5 8V5.5',13)}知识库</button>
    <button class="drc-tab">${svg('M3 8h14',13)}导师工作台</button>
    <button class="drc-tab">${svg('M4 16V8M9 16V4M14 16v-6',13)}论文进度</button>
  </div></div>

  <div class="drc-grid">
    <div class="drc-card">
      <div class="drc-row-between"><h3>插件状态</h3><span class="drc-badge" data-tone="ok">已加载</span></div>
      <dl class="drc-kv">
        <dt>版本</dt><dd>1.4.0（运行 1.4.0）</dd>
        <dt>进程</dt><dd>pid 26468 · 路由 27 个</dd>
        <dt>技能</dt><dd>121 个 · 24 阶段</dd>
        <dt>路由</dt><dd>前端工具 9 个</dd>
      </dl>
    </div>
    <div class="drc-card">
      <div class="drc-row-between"><h3>paper-claw 服务</h3><span class="drc-badge" data-tone="ok">在线</span></div>
      <dl class="drc-kv">
        <dt>端口</dt><dd>3001</dd>
        <dt>目录</dt><dd>B:\\桌面\\RAE\\paper_工具\\dr-claw-离线版</dd>
        <dt>应用 Key</dt><dd>未配置</dd>
        <dt>模型 Key</dt><dd>已填写 sk-M…t5AG</dd>
      </dl>
      <p class="drc-hint">dr-claw 离线时仍可用「直连模型」派活，只用你自己的知识库注入。</p>
    </div>
  </div>

  <div class="drc-grid">
    <div class="drc-card">
      <div class="drc-row-between"><h3>模型编队</h3><span class="drc-badge" data-tone="warn">1/4 就绪</span></div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${role('advisor','导师 · 大脑','拆任务、定方向、审初稿，指到 GPT 一家即可。','未绑定模型',false)}
        ${role('worker','研究生 · 执行','写代码跑实验、整理结果、出初稿。','deepseek-v4.1-flash',true)}
        ${role('reviewer','审稿人 · 质检','挑 novelty 与证据漏洞，模拟审稿意见。','claude-sonnet-4.5',true)}
        ${role('image','画图 · 出图','按导师与研究生给的提示词出图。','未绑定模型',false)}
      </div>
    </div>
    <div class="drc-card">
      <div class="drc-row-between"><h3>使用证据</h3><span class="drc-badge" data-tone="ok">已被调用</span></div>
      <dl class="drc-kv">
        <dt>工具调用</dt><dd>12</dd>
        <dt>技能加载</dt><dd>3</dd>
        <dt>派活</dt><dd>2</dd>
        <dt>出图</dt><dd>0</dd>
      </dl>
      <div class="drc-bar drc-live"><span style="width:68%"></span></div>
      <p class="drc-hint">DSH 里用「/技能名」或让模型读技能，技能加载数就会动。</p>
    </div>
  </div>

  <div class="drc-card">
    <div class="drc-row-between"><h3>动态时间线</h3><span class="drc-badge">最近 20 条</span></div>
    <div class="drc-tl">
      <div class="drc-tl-item" data-tone="ok"><span class="drc-tl-dot"></span><div class="drc-tl-body"><b>投递任务 · becr_harness_v2</b><span>12:04 · codex · 运行中</span></div></div>
      <div class="drc-tl-item" data-tone="warn"><span class="drc-tl-dot"></span><div class="drc-tl-body"><b>导师巡视 · paper_harness</b><span>11:58 · 硬伤 3 项</span></div></div>
      <div class="drc-tl-item"><span class="drc-tl-dot"></span><div class="drc-tl-body"><b>读取技能 · aris-paper-write</b><span>11:52</span></div></div>
    </div>
  </div>

  <div class="drc-card"><div class="drc-empty">${svg('M5 2.5h6.2L15 6.3V17',22)}<p>还没有派人干活：选个项目，让导师先巡视一遍。</p></div></div>
</div></body></html>`

writeFileSync(`${dir}/test/preview.html`, html, 'utf8')
console.log(`preview.html written (${html.length} chars)`)
