/**
 * Render the 流水线 tab from the *real* stylesheet, so a screenshot proves the
 * CSS rather than a hand-drawn mock.
 *
 * Usage: node test/preview-pipeline.mjs [--dark]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dark = process.argv.includes('--dark')
const client = readFileSync(join(here, '..', 'client.js'), 'utf8')
const version = /export const VERSION = '([^']+)'/.exec(readFileSync(join(here, '..', 'index.js'), 'utf8'))?.[1] ?? '0.0.0'

const open = client.indexOf('const CSS = `')
if (open < 0) throw new Error('CSS template not found')
const close = client.indexOf('`', open + 'const CSS = `'.length)
if (close < 0) throw new Error('CSS template not closed')
const css = client.slice(open + 'const CSS = `'.length, close)

const svg = (d) => `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const badge = (tone, text) => `<span class="drc-badge"${tone ? ` data-tone="${tone}"` : ''}>${text}</span>`

const GLYPH = {
  grid: 'M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z',
  desk: 'M3 8h14M5 8V5.5h14V8M5 8v9M15.5 8v9M9 12h6',
  book: 'M4 4.5h5.5a2 2 0 0 1 2 2V17a2.5 2.5 0 0 0-2-1H4zM16 4.5h-2.5a2 2 0 0 0-2 2V17a2.5 2.5 0 0 1 2-1H16z',
  play: 'M6.5 4.8v10.4L15.5 10z',
  claw: 'M6 3.2c0 3.1-.7 5.2-2.2 6.6M11 2.6c0 3.4-.7 5.7-2.2 7.2M16 3.4c0 3-.7 5-2.2 6.3',
  chart: 'M4 16V8M9 16V4M14 16v-6M17 16H3',
  gear: 'M10 6.6A3.4 3.4 0 1 0 10 13.4A3.4 3.4 0 1 0 10 6.6M10 2v2M10 16v2M2 10h2M16 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4',
  refresh: 'M16 8A6.5 6.5 0 1 0 16.4 12M16 3.5V8h-4.2',
  alert: 'M10 3.2 2.6 16.4h14.8zM10 8v4M10 14h.01',
}
const tab = (icon, label, active) => `<button class="drc-tab" data-active="${active ? 1 : 0}">${svg(GLYPH[icon] ?? GLYPH.claw)}${label}</button>`

const MARK = { done: '✓', running: '▶', error: '✗', skipped: '－', pending: '·' }
const steps = [
  { title: '文献调研', role: 'advisor', status: 'done', meta: 'gpt-5.1 · self:advisor · 3m 12s · paper-claw-pipeline/01-survey.md' },
  { title: '选题成形', role: 'advisor', status: 'done', meta: 'gpt-5.1 · self:advisor · 2m 41s · 02-idea.md' },
  { title: '新颖性检查', role: 'reviewer', status: 'done', meta: 'claude-opus · relay · 1m 08s · 03-novelty.md' },
  { title: '实验方案', role: 'worker', status: 'running', meta: '正在跑…' },
  { title: '初稿写作', role: 'worker', status: 'pending', meta: '按 IMRA 结构写出方法、实验与分析段落，标注待补数字与图表位置。' },
  { title: '图表方案', role: 'worker', status: 'pending', meta: '列出正文所需图表：每张图画什么、用什么类型、坐标轴与图注怎么写。' },
  { title: '审稿与反驳', role: 'reviewer', status: 'pending', meta: '按顶会标准给出评分理由、主要缺陷和可直接使用的 rebuttal 草稿。' },
]

const stepHtml = steps.map((step, index) => `
  <div class="drc-step" data-status="${step.status}">
    <span class="drc-step-dot">${MARK[step.status]}</span>
    <div class="drc-step-body">
      <div class="drc-step-title">${index + 1}. ${step.title}<span class="drc-chip">${step.role}</span><span class="drc-mono" style="opacity:.55;font-size:10px">${index === 0 ? 'aris-research-lit' : index === 1 ? 'aris-idea-creator' : index === 2 ? 'aris-novelty-check' : index === 3 ? 'aris-experiment-plan' : index === 4 ? 'aris-paper-write' : index === 5 ? 'aris-paper-figure' : 'aris-rebuttal'}</span></div>
      <div class="drc-step-meta">${step.meta}</div>
    </div>
    ${step.status === 'done' ? '<button class="drc-btn" data-kind="ghost">看产出</button>' : ''}
  </div>`).join('')

const log = [
  ['10:12:04', '✓', 'ok', '第 1/7 步开始：文献调研（advisor）'],
  ['10:15:16', '✓', 'ok', '文献调研 完成 · gpt-5.1 · 192s · 01-survey.md'],
  ['10:15:17', '·', 'info', '第 2/7 步开始：选题成形（advisor）'],
  ['10:17:58', '✓', 'ok', '选题成形 完成 · gpt-5.1 · 161s · 02-idea.md'],
  ['10:18:02', '✓', 'ok', '新颖性检查 完成 · claude-opus · 68s · 03-novelty.md'],
  ['10:18:04', '▶', 'info', '第 4/7 步开始：实验方案（worker）'],
].map(([time, mark, level, text]) => `<div data-level="${level}"><time>${time}</time><span>${mark}</span><span>${text}</span></div>`).join('')

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>paper-claw ${version} · 流水线 preview</title><style>
  html,body{margin:0}
  body{padding:20px;background:${dark ? '#15171c' : '#f5f6fa'};color:${dark ? '#e7e9f0' : '#1b2133'};
    font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;width:880px;color-scheme:${dark ? 'dark' : 'light'}}
  ${css}
</style></head><body>
<div class="drc-root">
  <div class="drc-head">
    <div class="drc-hero">
      <span class="drc-logo"><svg viewBox="0 0 20 20" width="13" height="13" fill="currentColor"><path d="${GLYPH.play}"/></svg></span>
      <div class="drc-hero-text">
        <h2>paper-claw 控制台 <span class="drc-ver">v${version}</span></h2>
        <p>科研流水线：文献 → 选题 → 新颖性 → 实验 → 写作 → 图表 → 审稿，后台跑、随时叫停</p>
      </div>
    </div>
    <div class="drc-hero-meta">
      <span class="drc-live">运行中</span>
      ${badge('ok', '编队 4/4')}
      ${badge('info', '技能 121')}
      ${badge('ok', '服务 在线')}
      ${badge('', '工具 10')}
    </div>
  </div>

  <div class="drc-tabstrip"><div class="drc-tabs">
    ${tab('grid', '概览', false)}
    ${tab('desk', '模型编队', false)}
    ${tab('book', '知识库', false)}
    ${tab('play', '流水线', true)}
    ${tab('claw', '导师工作台', false)}
    ${tab('chart', '论文进度', false)}
    ${tab('gear', '设置', false)}
  </div></div>

  <div class="drc-body">
    <div class="drc-grid">
      <div class="drc-card">
        <div class="drc-row-between"><h3>启动流水线<span class="drc-chip">6 条模板</span></h3>${badge('info', '有任务在跑')}</div>
        <div class="drc-role-form">
          <div class="drc-field"><label>流水线</label><select class="drc-select"><option>全流程 · 7 步</option></select></div>
          <p class="drc-hint">文献 → 选题 → 新颖性 → 实验方案 → 写作 → 图表 → 评审，一条链跑到底</p>
          <div class="drc-field"><label>论文项目目录</label>
            <div class="drc-role-grid">
              <select class="drc-select"><option>D:\papers\kv-cache-paper</option></select>
              <input class="drc-input" value="D:\\papers\\kv-cache-paper">
            </div>
            <p class="drc-hint">每步产出写进 &lt;项目&gt;/paper-claw-pipeline/</p>
          </div>
          <div class="drc-field"><label>这次的目标（可选）</label>
            <textarea class="drc-input" rows="2">围绕 KV cache 压缩写一篇 workshop 论文，重点在延迟-精度权衡</textarea></div>
          <div class="drc-row-between">
            <button class="drc-btn" data-kind="primary">${svg(GLYPH.play)} 让编队跑起来</button>
            <button class="drc-btn" data-kind="ghost">${svg(GLYPH.refresh)} 刷新</button>
          </div>
          <p class="drc-hint">在对话里也可以直接说「@paper-claw 把这个项目走一遍全流程」，模型会调 paper_claw_pipeline 在后台启动。</p>
        </div>
      </div>

      <div class="drc-card">
        <div class="drc-row-between"><h3>当前流水线</h3>${badge('info', 'running')}</div>
        <div class="drc-role-form">
          <div class="drc-row-between">
            <div class="drc-item-main">
              <div class="drc-item-title">全流程 <span class="drc-chip">kv-cache-paper</span></div>
              <div class="drc-item-meta">3/7 步 · 7 分 21 秒 · 18:44:02</div>
            </div>
            <div class="drc-chips">
              <button class="drc-btn" data-kind="ghost">暂停</button>
              <button class="drc-btn" data-kind="ghost">恢复</button>
              <button class="drc-btn" data-kind="ghost">取消</button>
            </div>
          </div>
          <div class="drc-bar"><i style="width:43%"></i></div>
          <div class="drc-steps">${stepHtml}</div>
          <div class="drc-log">${log}</div>
        </div>
      </div>
    </div>

    <div class="drc-card">
      <div class="drc-row-between"><h3>历史<span class="drc-chip">4 条</span></h3><button class="drc-btn" data-kind="ghost">刷新</button></div>
      <div class="drc-list">
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">全流程 ${badge('info', 'running')}<span class="drc-mono" style="opacity:.55;font-size:10px">8f2c19ab</span></div><div class="drc-item-meta">3/7 步 · kv-cache-paper · 今天 18:44</div></div></div>
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">审稿模拟 ${badge('ok', 'done')}<span class="drc-mono" style="opacity:.55;font-size:10px">2a77e014</span></div><div class="drc-item-meta">3/3 步 · transformer-paper · 今天 16:02</div></div></div>
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">选题冲刺 ${badge('ok', 'done')}<span class="drc-mono" style="opacity:.55;font-size:10px">91bd4c02</span></div><div class="drc-item-meta">3/3 步 · diffusion-notes · 昨天 21:15</div></div></div>
        <div class="drc-item"><div class="drc-item-main"><div class="drc-item-title">实验落地 ${badge('warn', 'cancelled')}<span class="drc-mono" style="opacity:.55;font-size:10px">7c0e5d18</span></div><div class="drc-item-meta">1/3 步 · kv-cache-paper · 昨天 19:40</div></div></div>
      </div>
    </div>
  </div>
</div>
</body></html>`

writeFileSync(join(here, dark ? 'preview-pipeline-dark.html' : 'preview-pipeline.html'), html)
console.log(`preview written: ${dark ? 'preview-pipeline-dark.html' : 'preview-pipeline.html'} (css ${css.length} chars, ${steps.length} steps)`)
