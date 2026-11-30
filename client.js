/**
 * paper-claw — visual console for DSH.
 *
 * One console, six views: 概览 / 模型编队 / 知识库 / 导师工作台 / 论文进度 / 设置.
 * Slot registrations: settings section, sidebar tab, header shortcut, and one
 * tool view per registered tool.
 *
 * The panel is dependency-free on purpose: it only uses `require('react')` and
 * theme-neutral CSS (translucent borders + `currentColor`), so it looks native in
 * both DSH light and dark themes without shipping a stylesheet build.
 */
window.__ModuleLoader__.load({
  id: 'paper-claw',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const zh = {
      title: 'paper-claw 控制台',
      subtitle: '多模型科研编队 · 导师定方向 · 研究生干活 · 审稿人挑错 · 画图出图 · 技能全内置 · provider 随时换',
      tabOverview: '概览',
      tabModels: '模型编队',
      tabKnowledge: '知识库',
      tabStudio: '导师工作台',
      tabProgress: '论文进度',
      tabPipeline: '流水线',
      tabSettings: '设置',
      loading: '读取中…',
      refresh: '刷新',
      save: '保存',
      saving: '保存中…',
      saved: '已保存',
      test: '测试',
      testing: '测试中…',
      add: '添加',
      remove: '移除',
      cancel: '取消',
      close: '关闭',
      empty: '暂无数据',
      never: '还没有记录',
      online: '在线',
      offline: '离线',
      yes: '是',
      no: '否',
      copy: '复制',
      copied: '已复制',
    }

    const CSS = `
.pc-root{--pc-line:rgba(127,127,127,.19);--pc-line-strong:rgba(127,127,127,.33);--pc-soft:rgba(127,127,127,.085);--pc-softer:rgba(127,127,127,.048);
  --pc-ok:#22a06b;--pc-warn:#c8871f;--pc-bad:#d2504f;--pc-info:#3f7fd0;--pc-advisor:#7b5bd6;--pc-worker:#2f80c9;--pc-review:#b8860b;--pc-image:#c95ea4;
  --pc-brand:#6c5ce7;--pc-brand-2:#1fbfa6;--pc-brand-3:#3d7be0;--pc-radius:16px;--pc-radius-sm:11px;
  display:flex;flex-direction:column;gap:13px;font-size:12.5px;line-height:1.58;color:inherit;container-type:inline-size;
  -webkit-font-smoothing:antialiased}
.pc-root *,.pc-root *:before,.pc-root *:after{box-sizing:border-box}

/* ── header ─────────────────────────────────────────── */
.pc-head{position:relative;display:flex;flex-direction:column;gap:11px;padding:15px 16px 14px;border:1px solid var(--pc-line);border-radius:var(--pc-radius);overflow:hidden;
  background:
    radial-gradient(120% 140% at 0% 0%,color-mix(in srgb,var(--pc-brand) 17%,transparent) 0%,transparent 58%),
    radial-gradient(110% 130% at 100% 0%,color-mix(in srgb,var(--pc-brand-2) 14%,transparent) 0%,transparent 62%),
    linear-gradient(180deg,color-mix(in srgb,currentColor 3%,transparent),transparent 72%);
  box-shadow:inset 0 1px 0 color-mix(in srgb,currentColor 9%,transparent)}
.pc-head:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:linear-gradient(180deg,var(--pc-brand),var(--pc-brand-3) 55%,var(--pc-brand-2))}
.pc-head:after{content:"";position:absolute;inset:0 0 auto auto;width:190px;height:190px;transform:translate(38%,-56%);border-radius:50%;pointer-events:none;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--pc-brand-2) 15%,transparent),transparent 72%);filter:blur(3px);opacity:.85}
.pc-hero{display:flex;align-items:center;gap:12px;min-width:0;position:relative}
.pc-logo{flex:0 0 auto;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;color:#fff;position:relative;
  background:linear-gradient(135deg,var(--pc-brand) 0%,var(--pc-brand-3) 54%,var(--pc-brand-2) 100%);
  box-shadow:0 6px 16px -6px color-mix(in srgb,var(--pc-brand) 62%,transparent),inset 0 1px 0 rgba(255,255,255,.28)}
.pc-logo:after{content:"";position:absolute;inset:-3px;border-radius:15px;border:1px solid color-mix(in srgb,var(--pc-brand) 26%,transparent);pointer-events:none}
.pc-logo svg{width:22px;height:22px;display:block}
.pc-hero-text{display:flex;flex-direction:column;gap:3px;min-width:0}
.pc-hero-text h2{margin:0;font-size:15.5px;font-weight:660;letter-spacing:.15px;display:flex;align-items:center;gap:8px;line-height:1.28}
.pc-hero-text p{margin:0;opacity:.62;font-size:11.5px;overflow-wrap:anywhere}
.pc-ver{font-size:9.5px;font-weight:640;padding:1.5px 7px;border-radius:999px;letter-spacing:.35px;font-variant-numeric:tabular-nums;
  color:color-mix(in srgb,var(--pc-brand) 82%,currentColor);background:color-mix(in srgb,var(--pc-brand) 14%,transparent);
  border:1px solid color-mix(in srgb,var(--pc-brand) 32%,transparent)}
.pc-hero-meta{display:flex;gap:6px;flex-wrap:wrap;align-items:center;position:relative}

/* ── tabs ───────────────────────────────────────────── */
.pc-tabstrip{display:flex;gap:6px;overflow-x:auto;padding:4px;border:1px solid var(--pc-line);border-radius:13px;background:var(--pc-softer);scrollbar-width:none}
.pc-tabstrip::-webkit-scrollbar{height:0}
.pc-tabs{display:flex;gap:3px;min-width:0}
.pc-tab{appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;padding:6px 12px;border-radius:10px;cursor:pointer;opacity:.68;white-space:nowrap;
  display:inline-flex;align-items:center;gap:6px;transition:opacity .16s ease,background .16s ease,box-shadow .16s ease,transform .16s ease}
.pc-tab:hover{opacity:.95;background:var(--pc-soft)}
.pc-tab:active{transform:translateY(1px)}
.pc-tab[data-active="1"]{opacity:1;font-weight:620;
  background:linear-gradient(180deg,color-mix(in srgb,var(--pc-brand) 20%,transparent),color-mix(in srgb,var(--pc-brand) 9%,transparent));
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc-brand) 36%,transparent),0 1px 2px rgba(0,0,0,.07)}
.pc-tab svg{width:13px;height:13px;opacity:.82;flex:0 0 auto}

/* ── layout ─────────────────────────────────────────── */
.pc-body{display:flex;flex-direction:column;gap:12px}
.pc-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(258px,1fr));align-items:start}
  .pc-charts{align-items:start}
.pc-grid-2{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.pc-split{display:grid;gap:12px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
@container(max-width:520px){.pc-split{grid-template-columns:minmax(0,1fr)}.pc-hero-text p{font-size:11px}}

/* ── cards ──────────────────────────────────────────── */
.pc-card{position:relative;display:flex;flex-direction:column;gap:11px;padding:14px 15px;border:1px solid var(--pc-line);border-radius:var(--pc-radius);
  background:linear-gradient(180deg,color-mix(in srgb,currentColor 3.2%,transparent),transparent 64%);
  box-shadow:inset 0 1px 0 color-mix(in srgb,currentColor 7%,transparent),0 1px 2px rgba(0,0,0,.035);
  transition:border-color .18s ease,box-shadow .18s ease,transform .18s ease}
.pc-card:hover{border-color:var(--pc-line-strong);box-shadow:inset 0 1px 0 color-mix(in srgb,currentColor 8%,transparent),0 6px 18px -12px rgba(0,0,0,.42)}
.pc-card h3{margin:0;font-size:12.5px;font-weight:640;letter-spacing:.1px;display:flex;align-items:center;gap:7px;min-width:0}
.pc-card h3:before{content:"";flex:0 0 auto;width:5px;height:5px;border-radius:50%;
  background:linear-gradient(135deg,var(--pc-brand),var(--pc-brand-2))}
.pc-card h3 .pc-mono{font-size:11px;opacity:.85}
.pc-card h3 .pc-badge{margin-left:2px}

/* ── rows / dots / badges ───────────────────────────── */
.pc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.pc-row-between{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;min-width:0}
.pc-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:var(--pc-line-strong);
  box-shadow:0 0 0 3px color-mix(in srgb,currentColor 7%,transparent)}
.pc-dot[data-tone="ok"]{background:var(--pc-ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-ok) 22%,transparent)}
.pc-dot[data-tone="bad"]{background:var(--pc-bad);box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-bad) 20%,transparent)}
.pc-dot[data-tone="warn"]{background:var(--pc-warn);box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-warn) 20%,transparent)}
.pc-dot[data-tone="info"]{background:var(--pc-info);box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-info) 20%,transparent)}
.pc-live{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;opacity:.8}
.pc-live:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--pc-ok);animation:pc-pulse 2.4s ease-in-out infinite}
@keyframes pc-pulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--pc-ok) 45%,transparent)}55%{box-shadow:0 0 0 4px transparent}}
.pc-badge{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:560;padding:2px 8px;border-radius:999px;white-space:nowrap;
  background:var(--pc-soft);border:1px solid var(--pc-line);font-variant-numeric:tabular-nums;line-height:1.5}
.pc-badge[data-tone="ok"]{color:color-mix(in srgb,var(--pc-ok) 88%,currentColor);background:color-mix(in srgb,var(--pc-ok) 12%,transparent);border-color:color-mix(in srgb,var(--pc-ok) 32%,transparent)}
.pc-badge[data-tone="warn"]{color:color-mix(in srgb,var(--pc-warn) 90%,currentColor);background:color-mix(in srgb,var(--pc-warn) 12%,transparent);border-color:color-mix(in srgb,var(--pc-warn) 32%,transparent)}
.pc-badge[data-tone="bad"]{color:color-mix(in srgb,var(--pc-bad) 90%,currentColor);background:color-mix(in srgb,var(--pc-bad) 12%,transparent);border-color:color-mix(in srgb,var(--pc-bad) 32%,transparent)}
.pc-badge[data-tone="info"]{color:color-mix(in srgb,var(--pc-info) 88%,currentColor);background:color-mix(in srgb,var(--pc-info) 12%,transparent);border-color:color-mix(in srgb,var(--pc-info) 30%,transparent)}
.pc-hint{margin:0;font-size:11px;opacity:.67;line-height:1.55;overflow-wrap:anywhere}
.pc-mono{font-family:ui-monospace,SFMono-Regular,"JetBrains Mono",Menlo,Consolas,monospace;font-size:11px;font-variant-numeric:tabular-nums;letter-spacing:-.15px}

/* ── buttons / inputs ───────────────────────────────── */
.pc-btn{appearance:none;font:inherit;font-size:11.5px;font-weight:560;line-height:1.5;padding:5px 12px;border-radius:9px;cursor:pointer;white-space:nowrap;
  display:inline-flex;align-items:center;gap:6px;color:inherit;border:1px solid var(--pc-line-strong);background:var(--pc-soft);
  transition:background .15s ease,border-color .15s ease,box-shadow .15s ease,transform .12s ease,filter .15s ease}
.pc-btn:hover{background:color-mix(in srgb,currentColor 11%,transparent);border-color:var(--pc-line-strong)}
.pc-btn:active{transform:translateY(1px)}
.pc-btn:focus-visible{outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-brand) 30%,transparent)}
.pc-btn[data-kind="primary"]{color:#fff;border-color:transparent;
  background:linear-gradient(180deg,color-mix(in srgb,var(--pc-brand) 88%,#fff 12%),color-mix(in srgb,var(--pc-brand) 92%,#000 8%));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 3px 10px -6px color-mix(in srgb,var(--pc-brand) 78%,transparent)}
.pc-btn[data-kind="primary"]:hover{filter:brightness(1.06)}
.pc-btn[data-kind="ghost"]{background:transparent;border-color:transparent;opacity:.72;padding:4px 8px}
.pc-btn[data-kind="ghost"]:hover{opacity:1;background:var(--pc-soft)}
.pc-btn[disabled]{opacity:.45;cursor:not-allowed;transform:none;filter:none}
.pc-btn svg{width:12px;height:12px}
.pc-input,.pc-select{font:inherit;font-size:11.5px;color:inherit;width:100%;padding:6px 9px;border-radius:9px;
  border:1px solid var(--pc-line-strong);background:color-mix(in srgb,currentColor 3%,transparent);
  transition:border-color .15s ease,box-shadow .15s ease,background .15s ease}
.pc-input:hover,.pc-select:hover{border-color:color-mix(in srgb,var(--pc-brand) 34%,var(--pc-line-strong))}
.pc-input:focus,.pc-select:focus{outline:none;border-color:color-mix(in srgb,var(--pc-brand) 62%,transparent);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--pc-brand) 20%,transparent);background:color-mix(in srgb,currentColor 5%,transparent)}
.pc-input::placeholder{opacity:.42}
.pc-select{appearance:none;padding-right:24px;cursor:pointer;
  background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);
  background-position:calc(100% - 13px) calc(50% + 1px),calc(100% - 9px) calc(50% + 1px);background-size:4px 4px,4px 4px;background-repeat:no-repeat;opacity:1}
.pc-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.pc-field>label{font-size:10px;font-weight:600;opacity:.55;letter-spacing:.35px;text-transform:uppercase}
.pc-field>label .pc-hint{text-transform:none;letter-spacing:0;font-weight:400}

/* ── key/value metrics ──────────────────────────────── */
.pc-kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 12px;margin:0;align-items:baseline}
.pc-kv dt{font-size:10.5px;opacity:.62;white-space:nowrap;letter-spacing:.2px}
.pc-kv dd{margin:0;font-size:11.5px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.pc-kv dd.pc-mono{font-size:10.5px}

/* ── progress ───────────────────────────────────────── */
.pc-bar{height:8px;border-radius:999px;background:var(--pc-soft);overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,.09)}
.pc-bar>i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--pc-brand),var(--pc-brand-3) 60%,var(--pc-brand-2));
  box-shadow:0 0 8px -2px color-mix(in srgb,var(--pc-brand) 60%,transparent);transition:width .5s cubic-bezier(.22,1,.36,1)}

/* ── chips / lists ──────────────────────────────────── */
.pc-chips{display:flex;gap:6px;flex-wrap:wrap}
.pc-chip{display:inline-flex;align-items:center;gap:5px;padding:2.5px 9px;border-radius:999px;font-size:10.5px;
  border:1px solid var(--pc-line);background:var(--pc-softer);opacity:.9}
.pc-chip:before{content:"";width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.5}
.pc-list{display:flex;flex-direction:column;gap:7px;min-height:0}
.pc-item{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:var(--pc-radius-sm);border:1px solid var(--pc-line);
  background:var(--pc-softer);transition:border-color .15s ease,background .15s ease,transform .15s ease}
.pc-item:hover{border-color:var(--pc-line-strong);background:var(--pc-soft);transform:translateY(-1px)}
.pc-item-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.pc-item-title{font-size:11.5px;font-weight:600;display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}
.pc-item-meta{font-size:10.5px;opacity:.67;overflow-wrap:anywhere}

/* ── roles ──────────────────────────────────────────── */
.pc-role{position:relative;display:flex;flex-direction:column;gap:9px;padding:12px 13px 12px 15px;border-radius:13px;border:1px solid var(--pc-line);
  background:linear-gradient(180deg,var(--pc-softer),transparent 70%);overflow:hidden;transition:border-color .18s ease,box-shadow .18s ease}
.pc-role:hover{border-color:var(--pc-line-strong);box-shadow:0 8px 20px -16px rgba(0,0,0,.5)}
.pc-role:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:var(--pc-advisor);opacity:.85}
.pc-role[data-role="worker"]:before{background:var(--pc-worker)}
.pc-role[data-role="reviewer"]:before{background:var(--pc-review)}
.pc-role[data-role="image"]:before{background:var(--pc-image)}
.pc-role[data-ready="1"]{background:linear-gradient(180deg,var(--pc-softer),transparent 58%)}
.pc-role-head{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:640}
.pc-role-name{display:flex;align-items:center;gap:7px;flex:1;min-width:0}
.pc-avatar{flex:0 0 auto;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:10.5px;font-weight:700;color:#fff;
  background:linear-gradient(135deg,var(--pc-advisor),color-mix(in srgb,var(--pc-advisor) 55%,var(--pc-brand-3)))}
.pc-role[data-role="worker"] .pc-avatar{background:linear-gradient(135deg,var(--pc-worker),color-mix(in srgb,var(--pc-worker) 55%,var(--pc-brand-2)))}
.pc-role[data-role="reviewer"] .pc-avatar{background:linear-gradient(135deg,var(--pc-review),color-mix(in srgb,var(--pc-review) 55%,var(--pc-brand-3)))}
.pc-role[data-role="image"] .pc-avatar{background:linear-gradient(135deg,var(--pc-image),color-mix(in srgb,var(--pc-image) 55%,var(--pc-brand)))}
.pc-avatar svg{width:12px;height:12px}
.pc-role-desc{font-size:10.5px;opacity:.66;line-height:1.5}

/* ── timeline ───────────────────────────────────────── */
.pc-tl{display:flex;flex-direction:column;gap:0;padding-left:2px}
.pc-tl-item{display:flex;gap:10px;padding:7px 0;position:relative}
.pc-tl-item:before{content:"";position:absolute;left:4.5px;top:17px;bottom:-2px;width:1px;background:var(--pc-line)}
.pc-tl-item:last-child:before{display:none}
.pc-tl-dot{flex:0 0 auto;width:10px;height:10px;border-radius:50%;margin-top:4px;border:2px solid var(--pc-brand);background:transparent;
  box-shadow:0 0 0 3px color-mix(in srgb,currentColor 5%,transparent)}
.pc-tl-item[data-tone="ok"] .pc-tl-dot{border-color:var(--pc-ok)}
.pc-tl-item[data-tone="warn"] .pc-tl-dot{border-color:var(--pc-warn)}
.pc-tl-item[data-tone="bad"] .pc-tl-dot{border-color:var(--pc-bad)}
.pc-tl-body{display:flex;flex-direction:column;gap:2px;min-width:0}
.pc-tl-body b{font-weight:600;font-size:11.5px}
.pc-tl-body span{font-size:10.5px;opacity:.66}

/* ── misc ───────────────────────────────────────────── */
.pc-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px 12px;border:1px dashed var(--pc-line-strong);
  border-radius:13px;opacity:.74;text-align:center;background:var(--pc-softer)}
.pc-empty svg{width:22px;height:22px;opacity:.5}
.pc-empty p{margin:0;font-size:11px}
.pc-ok{color:var(--pc-ok)}
.pc-err{color:color-mix(in srgb,var(--pc-bad) 92%,currentColor);font-size:11px;border:1px solid color-mix(in srgb,var(--pc-bad) 34%,transparent);
  background:color-mix(in srgb,var(--pc-bad) 9%,transparent);border-radius:10px;padding:8px 10px;overflow-wrap:anywhere}
.pc-pre{font-family:ui-monospace,SFMono-Regular,"JetBrains Mono",Menlo,Consolas,monospace;font-size:10.5px;line-height:1.5;white-space:pre-wrap;
  overflow-wrap:anywhere;margin:0;max-height:260px;overflow:auto;padding:9px 10px;border-radius:10px;background:var(--pc-soft);border:1px solid var(--pc-line)}
.pc-scroll{overflow:auto;max-height:320px;scrollbar-width:thin}
.pc-imgs{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.pc-imgs img{width:100%;border-radius:11px;border:1px solid var(--pc-line);display:block;transition:transform .2s ease,box-shadow .2s ease}
.pc-imgs img:hover{transform:translateY(-2px);box-shadow:0 10px 22px -14px rgba(0,0,0,.6)}
.pc-prov{display:flex;flex-direction:column;gap:8px;padding:11px 12px;border:1px solid var(--pc-line);border-radius:12px;background:var(--pc-softer)}
.pc-spin{display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid var(--pc-line-strong);border-top-color:var(--pc-brand);animation:pc-spin .8s linear infinite}
@keyframes pc-spin{to{transform:rotate(360deg)}}

/* ── external chips: tab title + header action ─────── */
.pc-tabchip{display:inline-flex;align-items:center;gap:6px;min-width:0;font-weight:560}
.pc-tabchip svg{flex:0 0 auto;display:block}
.pc-tabchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-headbtn{appearance:none;font:inherit;font-size:11px;font-weight:560;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:2.5px 9px 2.5px 6px;border-radius:999px;border:1px solid color-mix(in srgb,var(--pc-brand) 30%,var(--pc-line));
  background:color-mix(in srgb,var(--pc-brand) 10%,transparent);transition:background .15s ease,border-color .15s ease,transform .12s ease}
.pc-headbtn:hover{background:color-mix(in srgb,var(--pc-brand) 18%,transparent);border-color:color-mix(in srgb,var(--pc-brand) 48%,transparent)}
.pc-headbtn:active{transform:translateY(1px)}
.pc-headbtn svg{width:13px;height:13px;display:block}

/* ── scroll layout: header + tabs stay, the body scrolls ── */
.pc-root{width:100%;height:100%;max-height:100%;min-height:0;overflow:hidden;padding-bottom:0;box-sizing:border-box}
.pc-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding-right:4px;padding-bottom:22px;scrollbar-width:thin;overscroll-behavior:contain;
  animation:pc-in .24s ease-out both}
@keyframes pc-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
.pc-body::-webkit-scrollbar{width:9px}
.pc-body::-webkit-scrollbar-thumb{background:var(--pc-line-strong);border-radius:999px;border:3px solid transparent;background-clip:padding-box}
.pc-body::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--pc-brand) 42%,var(--pc-line-strong));background-clip:padding-box}
.pc-body::-webkit-scrollbar-track{background:transparent}
.pc-card{flex:0 0 auto}

/* ── role editor ── */
.pc-mode{display:inline-flex;border:1px solid var(--pc-line);border-radius:9px;overflow:hidden;background:var(--pc-softer);flex:0 0 auto}
.pc-mode button{appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:10.5px;padding:3px 9px;cursor:pointer;opacity:.6;white-space:nowrap;
  transition:opacity .15s ease,background .15s ease}
.pc-mode button[data-on="1"]{opacity:1;font-weight:620;
  background:linear-gradient(180deg,color-mix(in srgb,var(--pc-brand) 22%,transparent),color-mix(in srgb,var(--pc-brand) 10%,transparent));
  color:color-mix(in srgb,var(--pc-brand) 86%,currentColor)}
.pc-mode button:hover{opacity:.92}
.pc-role-form{display:grid;gap:8px}
.pc-role-grid{display:grid;gap:8px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
@container(max-width:460px){.pc-role-grid{grid-template-columns:minmax(0,1fr)}}
.pc-role-state{font-size:10.5px;opacity:.7;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.pc-role-state[data-ready="1"]{color:var(--pc-ok);opacity:.92}
.pc-prov-collapsed{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pc-note{font-size:10.5px;color:var(--pc-ok);opacity:.92;overflow-wrap:anywhere}

/* ── pipeline ──────────────────────────────────────── */
.pc-steps{display:flex;flex-direction:column;gap:6px}
.pc-step{display:grid;grid-template-columns:16px minmax(0,1fr) auto;align-items:start;gap:9px;padding:8px 10px;border-radius:11px;
  border:1px solid var(--pc-line);background:var(--pc-softer);transition:border-color .15s ease,background .15s ease}
.pc-step[data-status="running"]{border-color:color-mix(in srgb,var(--pc-brand) 54%,var(--pc-line));background:color-mix(in srgb,var(--pc-brand) 9%,var(--pc-softer))}
.pc-step[data-status="done"]{border-color:color-mix(in srgb,var(--pc-ok) 30%,var(--pc-line))}
.pc-step[data-status="error"]{border-color:color-mix(in srgb,var(--pc-bad) 42%,var(--pc-line))}
.pc-step-dot{width:16px;height:16px;border-radius:50%;display:grid;place-items:center;font-size:9px;font-weight:700;color:#fff;
  background:color-mix(in srgb,currentColor 22%,transparent);border:1px solid var(--pc-line-strong);margin-top:1px}
.pc-step[data-status="running"] .pc-step-dot{background:linear-gradient(135deg,var(--pc-brand),var(--pc-brand-3));border-color:transparent;animation:pc-pulse 1.4s ease-in-out infinite}
.pc-step[data-status="done"] .pc-step-dot{background:linear-gradient(135deg,var(--pc-ok),color-mix(in srgb,var(--pc-ok) 62%,var(--pc-brand-2)));border-color:transparent}
.pc-step[data-status="error"] .pc-step-dot{background:linear-gradient(135deg,var(--pc-bad),color-mix(in srgb,var(--pc-bad) 70%,var(--pc-warn)));border-color:transparent}
.pc-step[data-status="skipped"] .pc-step-dot,.pc-step[data-status="pending"] .pc-step-dot{opacity:.6;font-size:10px}
@keyframes pc-pulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--pc-brand) 42%,transparent)}50%{box-shadow:0 0 0 5px transparent}}
.pc-step-body{display:flex;flex-direction:column;gap:2px;min-width:0}
.pc-step-title{font-size:11.5px;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pc-step-meta{font-size:10.5px;opacity:.66;overflow-wrap:anywhere}
.pc-log{display:flex;flex-direction:column;gap:3px;max-height:190px;overflow:auto;font-size:10.5px;line-height:1.5;
  font-family:ui-monospace,SFMono-Regular,"JetBrains Mono",Menlo,Consolas,monospace}
.pc-news{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.pc-news-card{display:flex;flex-direction:column;gap:6px;padding:12px 13px;border:1px solid var(--pc-line);border-radius:12px;background:var(--pc-soft);text-decoration:none;color:inherit;transition:transform .18s cubic-bezier(.3,.8,.3,1),border-color .18s,background .18s}
.pc-news-card:hover{transform:translateY(-2px);border-color:var(--pc-brand);background:var(--pc-softer)}
.pc-news-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pc-news-date,.pc-news-extra{font-size:10.5px;opacity:.6;font-variant-numeric:tabular-nums}
.pc-news-extra{margin-left:auto;color:var(--pc-brand-2)}
.pc-news-title{font-size:12.8px;line-height:1.45;font-weight:600;letter-spacing:.1px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pc-news-abs{margin:0;font-size:11.2px;line-height:1.55;opacity:.66;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pc-news-tags{display:flex;gap:4px;flex-wrap:wrap}
.pc-auto{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;margin-bottom:10px}
.pc-auto-ring{display:flex;flex-direction:column;align-items:center;gap:6px}
.pc-auto-ring-meta{display:flex;flex-direction:column;align-items:center;gap:1px;font-size:10px;opacity:.66;font-variant-numeric:tabular-nums}
.pc-auto-ring-meta strong{font-size:11px;opacity:.9}
.pc-lanes{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.pc-lane{position:relative;display:grid;grid-template-columns:18px 1fr 8px;gap:7px;align-items:start;padding:9px 10px;border:1px solid var(--pc-line);border-radius:11px;background:var(--pc-soft);animation:pc-rise .5s cubic-bezier(.3,.8,.3,1) both;animation-delay:calc(var(--i,0)*55ms)}
.pc-lane[data-state="running"]{border-color:var(--pc-brand);background:var(--pc-softer)}
.pc-lane[data-state="done"]{border-color:color-mix(in oklab,var(--pc-ok) 45%,var(--pc-line))}
.pc-lane[data-state="error"]{border-color:color-mix(in oklab,var(--pc-bad) 55%,var(--pc-line))}
.pc-lane-mark{font-size:11px;line-height:1.6;color:var(--pc-brand-2)}
.pc-lane-body{min-width:0}
.pc-lane-title{display:flex;align-items:baseline;gap:5px;font-size:12px;font-weight:600}
.pc-lane-meta{font-size:10.5px;line-height:1.45;opacity:.66;margin-top:2px;word-break:break-word}
.pc-lane-dot{width:7px;height:7px;border-radius:50%;margin-top:4px;background:var(--pc-line)}
.pc-lane[data-state="running"] .pc-lane-dot{background:var(--pc-brand);animation:pc-pulse 1.6s ease-in-out infinite}
.pc-lane[data-state="done"] .pc-lane-dot{background:var(--pc-ok)}
.pc-lane[data-state="error"] .pc-lane-dot{background:var(--pc-bad)}
.pc-seed-shape{margin:4px 0 0;font-size:11px;line-height:1.5;opacity:.74;padding-left:9px;border-left:2px solid var(--pc-brand-3)}
@keyframes pc-pulse{0%,100%{opacity:.45;transform:scale(.86)}50%{opacity:1;transform:scale(1.12)}}
.pc-log div{display:grid;grid-template-columns:52px 12px minmax(0,1fr);gap:6px;opacity:.82}
.pc-log time{opacity:.6;font-variant-numeric:tabular-nums}
.pc-log span{overflow-wrap:anywhere}
.pc-log div[data-level="error"]{color:color-mix(in srgb,var(--pc-bad) 88%,currentColor);opacity:1}
.pc-log div[data-level="ok"]{color:color-mix(in srgb,var(--pc-ok) 82%,currentColor)}
.pc-log div[data-level="warn"]{color:color-mix(in srgb,var(--pc-warn) 88%,currentColor)}

/* ── v1.6 视觉层：动态图、图表、玻璃卡片 ─────────────── */
.pc-body{
  background-image:
    radial-gradient(60% 40% at 8% -6%,color-mix(in srgb,var(--pc-brand) 11%,transparent),transparent 70%),
    radial-gradient(55% 38% at 96% 0%,color-mix(in srgb,var(--pc-brand-2) 10%,transparent),transparent 72%);
  background-repeat:no-repeat}
.pc-card{
  background:
    linear-gradient(180deg,color-mix(in srgb,currentColor 3.5%,transparent),transparent 44%),
    color-mix(in srgb,currentColor 1.2%,transparent);
  border:1px solid color-mix(in srgb,var(--pc-line) 78%,transparent);
  box-shadow:0 1px 2px rgba(16,20,32,.04),inset 0 1px 0 color-mix(in srgb,currentColor 7%,transparent);
  animation:pc-rise .52s cubic-bezier(.22,.68,.28,1) both;
  animation-delay:calc(var(--i,0) * 55ms);
  transition:border-color .18s ease,box-shadow .22s ease,transform .22s cubic-bezier(.22,.68,.28,1)}
.pc-card:hover{
  transform:translateY(-1.5px);
  border-color:color-mix(in srgb,var(--pc-brand) 34%,var(--pc-line));
  box-shadow:0 10px 26px -18px color-mix(in srgb,var(--pc-brand) 70%,transparent),0 1px 2px rgba(16,20,32,.05)}
@keyframes pc-rise{from{opacity:0;transform:translateY(7px) scale(.996)}to{opacity:1;transform:none}}

.pc-head:before{animation:pc-head-flow 9s linear infinite;background-size:100% 220%}
@keyframes pc-head-flow{0%{background-position:0 0}50%{background-position:0 100%}100%{background-position:0 0}}
.pc-head:after{animation:pc-orbit 14s ease-in-out infinite alternate}
@keyframes pc-orbit{from{transform:translate(38%,-56%) scale(1)}to{transform:translate(24%,-44%) scale(1.12)}}

.pc-tab{position:relative;transition:background .16s ease,color .16s ease,opacity .16s ease}
.pc-tab[data-active="1"]:after{
  content:"";position:absolute;left:8px;right:8px;bottom:1px;height:2px;border-radius:2px;
  background:linear-gradient(90deg,var(--pc-brand),var(--pc-brand-3) 55%,var(--pc-brand-2));
  box-shadow:0 0 10px -1px color-mix(in srgb,var(--pc-brand) 72%,transparent);
  animation:pc-tab-in .3s ease-out both}
@keyframes pc-tab-in{from{transform:scaleX(.3);opacity:0}to{transform:scaleX(1);opacity:1}}

/* KPI 条 */
.pc-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
@container(max-width:640px){.pc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pc-kpi{position:relative;display:flex;flex-direction:column;gap:3px;padding:10px 11px 9px;border-radius:13px;overflow:hidden;
  border:1px solid color-mix(in srgb,var(--pc-line) 76%,transparent);
  background:linear-gradient(180deg,color-mix(in srgb,var(--pc-tone,var(--pc-brand)) 9%,transparent),transparent 68%),color-mix(in srgb,currentColor 1.5%,transparent);
  animation:pc-rise .55s cubic-bezier(.22,.68,.28,1) both;animation-delay:calc(var(--i,0) * 60ms)}
.pc-kpi:before{content:"";position:absolute;inset:0 0 auto 0;height:2px;
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--pc-tone,var(--pc-brand)) 78%,transparent),transparent)}
.pc-kpi[data-tone="ok"]{--pc-tone:var(--pc-ok)}
.pc-kpi[data-tone="warn"]{--pc-tone:var(--pc-warn)}
.pc-kpi[data-tone="bad"]{--pc-tone:var(--pc-bad)}
.pc-kpi[data-tone="info"]{--pc-tone:var(--pc-info)}
.pc-kpi[data-tone="image"]{--pc-tone:var(--pc-image)}
.pc-kpi-label{font-size:10px;font-weight:600;letter-spacing:.34px;text-transform:uppercase;opacity:.58}
.pc-kpi-value{font-size:21px;font-weight:680;line-height:1.15;letter-spacing:-.2px;font-variant-numeric:tabular-nums;
  color:color-mix(in srgb,var(--pc-tone,var(--pc-brand)) 62%,currentColor)}
.pc-kpi-sub{font-size:10px;opacity:.6;display:flex;gap:4px;align-items:center;flex-wrap:wrap}

/* 迷你折线 */
.pc-spark{display:block;width:100%;overflow:hidden;color:var(--pc-tone,var(--pc-brand))}
.pc-spark[data-tone="ok"]{--pc-tone:var(--pc-ok)}
.pc-spark[data-tone="warn"]{--pc-tone:var(--pc-warn)}
.pc-spark[data-tone="image"]{--pc-tone:var(--pc-image)}
.pc-spark-empty{border-radius:6px;background:linear-gradient(90deg,var(--pc-soft),var(--pc-softer),var(--pc-soft));
  background-size:220% 100%;animation:pc-shimmer 1.9s linear infinite}
@keyframes pc-shimmer{from{background-position:0 0}to{background-position:-220% 0}}
.pc-spark-line{fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;
  vector-effect:non-scaling-stroke;stroke-dasharray:100;stroke-dashoffset:0;animation:pc-draw 1.15s .12s cubic-bezier(.3,.8,.3,1) both}
@keyframes pc-draw{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
.pc-spark-area{opacity:0;animation:pc-fade .8s .45s ease-out forwards}
@keyframes pc-fade{to{opacity:1}}
.pc-spark-dot{fill:currentColor;animation:pc-dot-pulse 2.4s ease-in-out infinite}
@keyframes pc-dot-pulse{0%,100%{opacity:.55}50%{opacity:1}}

/* 环形进度 */
.pc-ring{position:relative;display:grid;place-items:center;flex:0 0 auto}
.pc-ring svg{width:100%;height:100%;transform:rotate(-90deg)}
.pc-ring-track{fill:none;stroke:var(--pc-line);stroke-width:7}
.pc-ring-fill{fill:none;stroke-width:7;stroke-linecap:round;
  stroke:var(--pc-tone,var(--pc-brand));
  animation:pc-ring-in 1.1s cubic-bezier(.25,.75,.3,1) both}
@keyframes pc-ring-in{from{stroke-dasharray:0 999}}
.pc-ring[data-tone="ok"]{--pc-tone:var(--pc-ok)}
.pc-ring[data-tone="warn"]{--pc-tone:var(--pc-warn)}
.pc-ring-text{position:absolute;display:flex;flex-direction:column;align-items:center;line-height:1.05}
.pc-ring-text strong{font-size:17px;font-weight:680;font-variant-numeric:tabular-nums}
.pc-ring-text span{font-size:9.5px;opacity:.6;letter-spacing:.2px}

/* 横向条形 */
.pc-bars{display:flex;flex-direction:column;gap:6px}
.pc-bars-row{display:grid;grid-template-columns:minmax(64px,1fr) minmax(40px,30%) 30px;gap:8px;align-items:center;font-size:10.5px;
  animation:pc-rise .5s cubic-bezier(.22,.68,.28,1) both;animation-delay:calc(var(--i,0) * 45ms)}
.pc-bars-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.82}
.pc-bars-track{position:relative;height:6px;border-radius:999px;background:var(--pc-soft);overflow:hidden}
.pc-bars-track i{display:block;height:100%;border-radius:999px;transform-origin:left;
  background:linear-gradient(90deg,color-mix(in srgb,var(--pc-brand) 78%,transparent),var(--pc-brand-2));
  animation:pc-bars-in .85s .1s cubic-bezier(.25,.8,.3,1) both}
@keyframes pc-bars-in{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.pc-bars-num{font-variant-numeric:tabular-nums;opacity:.62;text-align:right}

/* 图表区与指标卡 */
.pc-charts{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:11px}
@container(max-width:560px){.pc-charts{grid-template-columns:minmax(0,1fr)}}
.pc-gauge{display:flex;align-items:center;gap:13px}
.pc-gauge-side{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1 1 auto}
.pc-legend{display:flex;flex-wrap:wrap;gap:5px 10px;font-size:10px;opacity:.72}
.pc-legend i{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:4px;vertical-align:1px}
.pc-statline{display:flex;align-items:baseline;gap:6px;font-size:10.5px;opacity:.72}
.pc-statline strong{font-size:14px;font-weight:660;opacity:1;font-variant-numeric:tabular-nums}

@media (prefers-reduced-motion:reduce){
  .pc-card,.pc-kpi,.pc-bars-row,.pc-spark-line,.pc-spark-area,.pc-spark-dot,.pc-ring-fill,.pc-bars-track i,
  .pc-head:before,.pc-head:after,.pc-tab[data-active="1"]:after,.pc-spark-empty{animation:none!important}
}
@media (prefers-reduced-motion:reduce){
  .pc-body,.pc-tab,.pc-card,.pc-item,.pc-imgs img,.pc-btn{animation:none!important;transition:none!important}
  .pc-live:before{animation:none}
}
`

    // ───────────────────────── helpers ─────────────────────────
    const api = async (path, body) => {
      const response = await fetch(`/api/paper-claw/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      })
      const text = await response.text()
      let payload
      try {
        payload = text.length > 0 ? JSON.parse(text) : {}
      } catch {
        throw new Error(`${path} 返回了非 JSON 内容（HTTP ${response.status}）`)
      }
      if (!response.ok || payload?.error) throw new Error(payload?.error ?? `HTTP ${response.status}`)
      return payload
    }

    const time = (value) => {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      const pad = (n) => String(n).padStart(2, '0')
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }
    const dur = (ms) => (!ms || ms < 1000 ? `${Math.round((ms || 0))} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`)
    const short = (value, limit = 90) => {
      const text = String(value ?? '').replace(/\s+/g, ' ').trim()
      return text.length > limit ? `${text.slice(0, limit)}…` : text
    }
    const tone = (value) => (value === 'ok' || value === 'done' ? 'ok' : value === 'running' || value === 'pending' ? 'warn' : value === 'bad' || value === 'error' ? 'bad' : 'info')

    // atoms
    const Badge = ({ children, t: badgeTone = 'info', title }) => h('span', { className: 'pc-badge', 'data-tone': badgeTone, title }, children)
    const Dot = ({ on, color }) => h('span', { className: 'pc-dot', style: { background: color ?? (on ? 'var(--pc-ok)' : 'var(--pc-bad)' ) } })
    const Card = ({ title, sub, right, children, style }) =>
      h('section', { className: 'pc-card', style },
        (title || right) && h('div', { className: 'pc-row-between' },
          h('h3', null, title, sub ? h('span', { className: 'pc-chip' }, sub) : null),
          right),
        children)
    const Field = ({ label, hint, children }) =>
      h('div', { className: 'pc-field' }, label ? h('label', null, label) : null, children, hint ? h('p', { className: 'pc-hint' }, hint) : null)
    const Bar = ({ value }) => h('div', { className: 'pc-bar' }, h('i', { style: { width: `${Math.max(0, Math.min(100, value || 0))}%` } }))
    const Err = ({ children }) => (children ? h('div', { className: 'pc-err' }, children) : null)
    const Empty = ({ children }) => h('div', { className: 'pc-empty' }, children)
    const Spinner = () => h('span', { className: 'pc-spin' })

    // ── v1.6 图表原子：真实数据驱动的迷你折线 / 环形 / 条形 ──
    /** 迷你折线：描边进场，末点呼吸；序列不足两个点时显示骨架。 */
    function Spark({ values, tone = 'brand', height = 30 }) {
      const series = (values ?? []).filter((value) => Number.isFinite(value))
      if (series.length < 2) return h('div', { className: 'pc-spark pc-spark-empty', style: { height } })
      const max = Math.max(...series)
      const min = Math.min(...series, 0)
      const span = max - min || 1
      const step = 100 / (series.length - 1)
      const flat = max === min
      const points = series.map((value, index) => [
        2 + (index * step * 96) / 100,
        flat ? 56 : 90 - ((value - min) / span) * 76,
      ])
      const line = points.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ')
      const last = points[points.length - 1]
      const gradientId = 'pcSparkFill-' + tone
      return h('svg', {
        className: 'pc-spark', viewBox: '0 0 100 100', preserveAspectRatio: 'none',
        style: { height }, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false',
      },
      h('defs', null,
        h('linearGradient', { id: gradientId, x1: '0', y1: '0', x2: '0', y2: '1' },
          h('stop', { offset: '0', stopColor: 'currentColor', stopOpacity: '0.32' }),
          h('stop', { offset: '1', stopColor: 'currentColor', stopOpacity: '0' }))),
      h('polygon', { className: 'pc-spark-area', points: '0,100 ' + line + ' 100,100', fill: 'url(#' + gradientId + ')' }),
      h('polyline', { className: 'pc-spark-line', points: line, pathLength: '100' }),
      h('circle', { className: 'pc-spark-dot', cx: last[0].toFixed(2), cy: last[1].toFixed(2), r: '2.4' }))
    }

    /** 环形进度：dasharray 由数值算出，进场动画交给 CSS。 */
    function Ring({ value, sub, size = 88, tone = 'brand' }) {
      const percent = Math.max(0, Math.min(100, Number(value) || 0))
      const radius = 42
      const circumference = 2 * Math.PI * radius
      const filled = ((circumference * percent) / 100).toFixed(1)
      return h('div', { className: 'pc-ring', 'data-tone': tone, style: { width: size, height: size } },
        h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' },
          h('defs', null,
            h('linearGradient', { id: 'pcRingFill', x1: '0', y1: '0', x2: '1', y2: '1' },
              h('stop', { offset: '0', stopColor: 'var(--pc-brand)' }),
              h('stop', { offset: '0.62', stopColor: 'var(--pc-brand-3)' }),
              h('stop', { offset: '1', stopColor: 'var(--pc-brand-2)' }))),
          h('circle', { className: 'pc-ring-track', cx: '50', cy: '50', r: radius }),
          h('circle', {
            className: 'pc-ring-fill', cx: '50', cy: '50', r: radius,
            style: { strokeDasharray: filled + ' ' + circumference.toFixed(1), stroke: 'url(#pcRingFill)' },
          })),
        h('div', { className: 'pc-ring-text' },
          h('strong', null, Math.round(percent) + '%'),
          sub ? h('span', null, sub) : null))
    }

    /** 横向条形：角色降级层数、技能调用次数这类离散量。 */
    function Bars({ rows }) {
      return h('div', { className: 'pc-bars' },
        (rows ?? []).map((row, index) =>
          h('div', { key: row.label, className: 'pc-bars-row', style: { '--i': index } },
            h('span', { className: 'pc-bars-label', title: row.title ?? row.label }, row.label),
            h('span', { className: 'pc-bars-track' }, h('i', { style: { width: Math.max(2, Math.min(100, Number(row.value) || 0)) + '%' } })),
            h('span', { className: 'pc-bars-num' }, row.text ?? ''))))
    }

    /** 时间线按小时分桶，喂给 Spark。 */
    function hourlyBuckets(events, hours = 12) {
      const buckets = new Array(hours).fill(0)
      const now = Date.now()
      for (const event of events ?? []) {
        const at = new Date(event && event.at ? event.at : 0).getTime()
        if (!Number.isFinite(at)) continue
        const index = hours - 1 - Math.floor((now - at) / 3600000)
        if (index >= 0 && index < hours) buckets[index] += 1
      }
      return buckets
    }
    function useRemote(path, body, initial) {
      const [data, setData] = useState(initial)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const load = useCallback(async () => {
        setLoading(true)
        try {
          setData(await api(path, body ?? {}))
          setError('')
        } catch (problem) {
          setError(problem.message ?? String(problem))
        } finally {
          setLoading(false)
        }
      }, [path, JSON.stringify(body ?? {})])
      useEffect(() => { void load() }, [load])
      return { data, error, loading, reload: load, setData }
    }

    /** The app icon in stroke form: sheet + folded corner + three claw slashes. */
    function Logo({ size = 21 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
      h('path', { d: 'M7.2 3.4h6.1l4.5 4.4v12.5a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4V4.8a1.4 1.4 0 0 1 1.4-1.4z' }),
      h('path', { d: 'M13.2 3.5 17.7 8h-3.2a1.3 1.3 0 0 1-1.3-1.3z', opacity: '0.62' }),
      h('g', { opacity: '0.92' },
        h('path', { d: 'M7.9 13.4c-.6 2-.9 3.8-.8 5.5' }),
        h('path', { d: 'M11.2 12.6c-.6 2.2-.9 4.2-.8 6.1' }),
        h('path', { d: 'M14.5 11.9c-.6 2.4-.9 4.6-.8 6.7' })),
      )
    }

    /**
     * The shipped app mark in colour: gradient tile, sheet with a folded corner,
     * three claw slashes. Used wherever the plugin is listed outside its own
     * panel — the sidebar-right tab chip, the doorway capsule and the session
     * header button — so the identity matches `icon.svg`.
     */
    function Mark({ size = 16 }) {
      return h('svg', {
        viewBox: '0 0 96 96', width: size, height: size, 'aria-hidden': 'true', focusable: 'false',
      },
      h('defs', null,
        h('linearGradient', { id: 'drcMarkBg', x1: '0', y1: '0', x2: '1', y2: '1' },
          h('stop', { offset: '0', stopColor: '#6c5ce7' }),
          h('stop', { offset: '0.52', stopColor: '#3d7be0' }),
          h('stop', { offset: '1', stopColor: '#1fbfa6' })),
        h('linearGradient', { id: 'drcMarkSheet', x1: '0.15', y1: '0', x2: '0.85', y2: '1' },
          h('stop', { offset: '0', stopColor: '#ffffff' }),
          h('stop', { offset: '1', stopColor: '#dce8fc' }))),
      h('rect', { x: 2, y: 2, width: 92, height: 92, rx: 23, fill: 'url(#drcMarkBg)' }),
      h('path', { d: 'M69 78.5H31a5 5 0 0 1-5-5V22a5 5 0 0 1 5-5h22.5L69 32.5z', fill: 'url(#drcMarkSheet)' }),
      h('path', { d: 'M53.5 17 69 32.5H57.5a4 4 0 0 1-4-4z', fill: '#afc6ee' }),
      h('g', { fill: '#9cb2d6' },
        h('rect', { x: 35, y: 39.5, width: 22, height: 3, rx: 1.5 }),
        h('rect', { x: 35, y: 46, width: 14, height: 3, rx: 1.5 })),
      h('g', { fill: 'none', stroke: '#1b6f9c', strokeWidth: 6, strokeLinecap: 'round' },
        h('path', { d: 'M33 56.5C31 64 29.6 71.5 30 78' }),
        h('path', { d: 'M42 55C40 63 38.6 71.5 39 79.5' }),
        h('path', { d: 'M51 53.5C49 62 47.6 71.5 48 80.5' })),
      )
    }

    const GLYPH = {
      claw: 'M6 3.2c0 3.1-.7 5.2-2.2 6.6M11 2.6c0 3.4-.7 5.7-2.2 7.2M16 3.4c0 3-.7 5-2.2 6.3',
      doc: 'M5 2.5h6.2L15 6.3V17a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 17V4a1.5 1.5 0 0 1 1-1.5z',
      grid: 'M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z',
      book: 'M4 4.5h5.5a2 2 0 0 1 2 2V17a2.5 2.5 0 0 0-2-1H4zM16 4.5h-2.5a2 2 0 0 0-2 2V17a2.5 2.5 0 0 1 2-1H16z',
      desk: 'M3 8h14M5 8V5.5h14V8M5 8v9M15.5 8v9M9 12h6',
      chart: 'M4 16V8M9 16V4M14 16v-6M17 16H3',
      gear: 'M10 6.6A3.4 3.4 0 1 0 10 13.4A3.4 3.4 0 1 0 10 6.6M10 2v2M10 16v2M2 10h2M16 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4',
      play: 'M6.5 4.8v10.4L15.5 10z',
      refresh: 'M16 8A6.5 6.5 0 1 0 16.4 12M16 3.5V8h-4.2',
      alert: 'M10 3.2 2.6 16.4h14.8zM10 8v4M10 14h.01',
      spark: 'M10 2.6l1.6 4.6 4.6 1.6-4.6 1.6L10 15l-1.6-4.6L3.8 8.8l4.6-1.6z',
      link: 'M8.2 11.8 11.8 8.2M7.4 12.6l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7l2.3-2.3a2.6 2.6 0 0 1 3.7 0M12.6 7.4l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7l-2.3 2.3a2.6 2.6 0 0 1-3.7 0',
      pen: 'M13.6 3.4l3 3-9.2 9.2-4 1 1-4z',
      image: 'M3 4.5h14v11H3zM3 12.4l4-3.6 3.4 3 2.6-2.2 4 3.4M12.6 7.4h.01',
    }

    function Icon({ name = 'claw', size = 16, stroke = 1.7 }) {
      const d = GLYPH[name] ?? GLYPH.claw
      const filled = name === 'play'
      return h('svg', {
        viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', focusable: 'false',
        fill: filled ? 'currentColor' : 'none', stroke: filled ? 'none' : 'currentColor',
        strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
      }, h('path', { d }))
    }

    // ───────────────────────── 概览 ─────────────────────────
    function Overview({ status, models, timeline, reloadAll, t }) {
      const roles = models?.health?.rows ?? []
      const pluginOk = Boolean(status)
      const up = Boolean(status?.server?.up)
      const used = Boolean(status?.usage?.used)
      const ready = models?.health?.ready ?? 0
      const total = models?.health?.total ?? 0
      const events = timeline ?? []
      const activity = hourlyBuckets(events, 12)
      const counts = events.reduce((acc, event) => {
        const key = event.kind ?? 'other'
        acc[key] = (acc[key] ?? 0) + 1
        return acc
      }, {})
      const topSkills = status?.usage?.topSkills ?? []
      const skillPeak = Math.max(1, ...topSkills.map(([, count]) => Number(count) || 0))
      const fallbackRows = roles
        .filter((role) => role.ready)
        .slice(0, 4)
        .map((role) => ({ label: role.label, value: Math.min(100, (role.fallbackCount ?? 0) * 25), text: String(role.fallbackCount ?? 0) + ' 层' }))

      return h('div', { className: 'pc-body' },
        h('div', { className: 'pc-kpis' },
          h('div', { className: 'pc-kpi', 'data-tone': 'info', style: { '--i': 0 } },
            h('span', { className: 'pc-kpi-label' }, '技能库'),
            h('strong', { className: 'pc-kpi-value' }, String(status?.skills?.total ?? 0)),
            h('span', { className: 'pc-kpi-sub' }, String(status?.skills?.stages ?? 0) + ' 个阶段 · 全内置')),
          h('div', { className: 'pc-kpi', 'data-tone': total > 0 && ready === total ? 'ok' : 'warn', style: { '--i': 1 } },
            h('span', { className: 'pc-kpi-label' }, '编队就绪'),
            h('strong', { className: 'pc-kpi-value' }, ready + '/' + total),
            h('span', { className: 'pc-kpi-sub' }, models?.health?.complete ? '四条链路都在线' : '还有角色没绑定')),
          h('div', { className: 'pc-kpi', 'data-tone': used ? 'brand' : 'warn', style: { '--i': 2 } },
            h('span', { className: 'pc-kpi-label' }, '工具调用'),
            h('strong', { className: 'pc-kpi-value' }, String(status?.usage?.toolTotal ?? 0)),
            h('span', { className: 'pc-kpi-sub' }, '技能 ' + String(status?.usage?.skillTotal ?? 0) + ' · 派活 ' + String(status?.usage?.ask ?? 0)),
            h(Spark, { values: activity, tone: 'brand', height: 24 })),
          h('div', { className: 'pc-kpi', 'data-tone': 'image', style: { '--i': 3 } },
            h('span', { className: 'pc-kpi-label' }, '出图'),
            h('strong', { className: 'pc-kpi-value' }, String(status?.usage?.images ?? 0)),
            h('span', { className: 'pc-kpi-sub' }, up ? '服务在线 ' + String(status?.server?.latencyMs ?? 0) + ' ms' : '服务离线'))),

        h('div', { className: 'pc-charts' },
          h(Card, {
            title: '编队健康', sub: 'health', style: { '--i': 4 },
            right: h(Badge, { t: models?.health?.complete ? 'ok' : 'warn' }, (models?.health?.total ?? 0) + ' 个角色'),
          },
            h('div', { className: 'pc-gauge' },
              h(Ring, { value: total > 0 ? (ready / total) * 100 : 0, sub: '就绪', tone: total > 0 && ready === total ? 'ok' : 'warn' }),
              h('div', { className: 'pc-gauge-side' },
                h('div', { className: 'pc-statline' }, '就绪 ', h('strong', null, String(ready)), ' / ' + String(total)),
                h('div', { className: 'pc-legend' },
                  h('span', null, h('i', { style: { background: 'var(--pc-advisor)' } }), '导师'),
                  h('span', null, h('i', { style: { background: 'var(--pc-worker)' } }), '研究生'),
                  h('span', null, h('i', { style: { background: 'var(--pc-review)' } }), '审稿'),
                  h('span', null, h('i', { style: { background: 'var(--pc-image)' } }), '画图')),
                fallbackRows.length > 0
                  ? h(Bars, { rows: fallbackRows })
                  : h('p', { className: 'pc-hint' }, '绑定模型后这里显示每条链路的降级层数。')))),

          h(Card, {
            title: '近 12 小时活动', sub: 'timeline', style: { '--i': 5 },
            right: h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: reloadAll }, t('refresh')),
          },
            h(Spark, { values: activity, tone: events.length > 0 ? 'ok' : 'warn', height: 46 }),
            h('div', { className: 'pc-legend' },
              h('span', null, h('i', { style: { background: 'var(--pc-worker)' } }), '派活 ' + String(counts.plan ?? 0)),
              h('span', null, h('i', { style: { background: 'var(--pc-review)' } }), '评审 ' + String(counts.review ?? 0)),
              h('span', null, h('i', { style: { background: 'var(--pc-info)' } }), '批评 ' + String(counts.critique ?? 0))),
            topSkills.length > 0
              ? h(Bars, { rows: topSkills.slice(0, 4).map(([name, count]) => ({ label: name, value: ((Number(count) || 0) / skillPeak) * 100, text: '×' + count })) })
              : h('p', { className: 'pc-hint' }, '还没有技能调用记录。'))),

        h('div', { className: 'pc-grid' },
          h(Card, { title: '插件状态', style: { '--i': 6 }, right: h(Badge, { t: pluginOk ? 'ok' : 'bad' }, pluginOk ? '已加载' : '未响应') },
            h('dl', { className: 'pc-kv' },
              h('dt', null, '版本'), h('dd', null, `${status?.version ?? '—'}（运行 ${status?.loaded?.version ?? '—'}）`),
              h('dt', null, '进程'), h('dd', null, `pid ${status?.loaded?.pid ?? '—'} · ${status?.loaded?.routesAt ? `路由 ${status.loaded.routeCount} 个` : '路由未注册'}`),
              h('dt', null, '技能'), h('dd', null, `${status?.skills?.total ?? 0} 个 · ${status?.skills?.stages ?? 0} 阶段`),
              h('dt', null, '路由'), h('dd', null, `前端工具 ${status?.plugin ? '9' : '—'} 个`)),
            status?.loaded?.stale ? h('div', { className: 'pc-hint' }, '⚠ 运行的是旧版本，重启 DSH 后生效') : null),

          h(Card, {
            title: 'paper-claw 服务', style: { '--i': 7 },
            right: h(Badge, { t: up ? 'ok' : 'bad' }, up ? `在线 ${status?.server?.latencyMs ?? 0} ms` : '离线'),
          },
            h('dl', { className: 'pc-kv' },
              h('dt', null, '端口'), h('dd', null, status?.runtime?.port ?? '—'),
              h('dt', null, '目录'), h('dd', { className: 'pc-mono' }, short(status?.runtime?.root ?? '未找到', 46)),
              h('dt', null, '应用 Key'), h('dd', null, status?.runtime?.apiKeyConfigured ? `已配置（${status.runtime.apiKeySource}）` : '未配置'),
              h('dt', null, '模型 Key'), h('dd', null, status?.runtime?.modelKeyFilled ? `已填写 ${status.runtime.modelKeyHint}` : '未填写')),
            h('p', { className: 'pc-hint' }, up ? '执行方式：优先走 paper-claw 的 agent（有 CLI/文件权限），失败自动降级为直连模型。' : 'paper-claw 离线时仍可用「直连模型」派活，技能由插件自己的知识库注入。')),

          h(Card, { title: '模型编队', style: { '--i': 8 }, right: h(Badge, { t: models?.health?.complete ? 'ok' : 'warn' }, `${models?.health?.ready ?? 0}/${models?.health?.total ?? 0} 就绪`) },
            roles.length === 0 ? h(Empty, null, '打开「模型编队」绑定导师与研究生') : null,
            h('div', { className: 'pc-list', style: { maxHeight: 200 } },
              roles.map((role) =>
                h('div', { key: role.key, className: 'pc-item' },
                  h(Dot, { on: role.ready }),
                  h('div', { className: 'pc-item-main' },
                    h('div', { className: 'pc-item-title' }, role.label, ' ',
                      h('span', { className: 'pc-mono', style: { opacity: .6 } }, role.model || '未绑定')),
                    h('div', { className: 'pc-item-meta' },
                      role.ready
                        ? `${role.providerLabel}${role.fallbackCount ? ` · 降级 ${role.fallbackCount} 层` : ''}`
                        : (role.missing || '未绑定'))))
              ))),

          h(Card, { title: '使用证据', style: { '--i': 9 }, right: h(Badge, { t: used ? 'ok' : 'warn' }, used ? '已被调用' : '还没有调用') },
            h('dl', { className: 'pc-kv' },
              h('dt', null, '工具调用'), h('dd', null, String(status?.usage?.toolTotal ?? 0)),
              h('dt', null, '技能加载'), h('dd', null, String(status?.usage?.skillTotal ?? 0)),
              h('dt', null, '派活'), h('dd', null, String(status?.usage?.ask ?? 0)),
              h('dt', null, '出图'), h('dd', null, String(status?.usage?.images ?? 0)),
              h('dt', null, '最近'), h('dd', null, time(status?.usage?.lastUsedAt))),
            topSkills.length > 0
              ? h('div', { className: 'pc-chips' }, topSkills.map(([name, count]) => h('span', { key: name, className: 'pc-chip' }, `${name} ×${count}`)))
              : h('p', { className: 'pc-hint' }, 'DSH 里用 `/技能名` 或让模型读技能，这里就会开始计数。'))),

        h(Card, { title: '动态时间线', style: { '--i': 10 }, right: h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: reloadAll }, t('refresh')) },
          events.length === 0
            ? h(Empty, null, '还没有动作。去「导师工作台」让导师巡视一次，或派活给研究生。')
            : h('div', { className: 'pc-list' },
              timeline.map((event) => h('div', { key: `${event.kind}-${event.ref}`, className: 'pc-item' },
                h(Dot, { color: event.kind === 'review' ? 'var(--pc-advisor)' : event.kind === 'plan' ? 'var(--pc-review)' : event.kind === 'critique' ? 'var(--pc-info)' : 'var(--pc-worker)' }),
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' }, event.title || event.kind),
                  h('div', { className: 'pc-item-meta' }, `${time(event.at)} · ${short(event.detail ?? '', 110)}`)),
                h(Badge, { t: tone(event.status) }, event.status ?? ''))))))
    }

    // ───────────────────────── 模型编队 ─────────────────────────
    function ModelsPanel({ models, reload, t }) {
      const [draft, setDraft] = useState(null)
      const [busy, setBusy] = useState('')
      const [note, setNote] = useState('')
      const [error, setError] = useState('')
      const [probes, setProbes] = useState({})
      const [showPool, setShowPool] = useState(false)

      const document = draft ?? models?.models ?? { providers: [], roles: {} }
      const kinds = models?.kinds ?? []
      const roleDefs = models?.roles ?? []
      const rows = models?.health?.rows ?? []

      useEffect(() => { setDraft(null) }, [models])

      const bindingOf = (roleKey) => document.roles?.[roleKey] ?? { providerId: '', model: '', api: {}, fallback: [] }
      const apiOf = (roleKey) => bindingOf(roleKey).api ?? { kind: 'openai', baseUrl: '', apiKey: '', model: '', models: [] }
      const modeOf = (roleKey) => (apiOf(roleKey).baseUrl ? 'self' : (bindingOf(roleKey).providerId ? 'provider' : 'self'))

      const patchRole = (roleKey, patch) => {
        setDraft({ ...document, roles: { ...document.roles, [roleKey]: { ...bindingOf(roleKey), ...patch } } })
      }
      const patchApi = (roleKey, patch) => {
        setDraft({ ...document, roles: { ...document.roles, [roleKey]: { ...bindingOf(roleKey), api: { ...apiOf(roleKey), ...patch } } } })
      }
      const setMode = (roleKey, next) => {
        if (next === 'self') patchRole(roleKey, { providerId: '', model: '' })
        else patchApi(roleKey, { baseUrl: '', apiKey: '' })
      }
      const patchProvider = (index, patch) => {
        const providers = document.providers.map((provider, position) => (position === index ? { ...provider, ...patch } : provider))
        setDraft({ ...document, providers })
      }
      const addProvider = () => setDraft({
        ...document,
        providers: [...document.providers, {
          id: `provider-${Date.now().toString(36)}`, label: '新 provider', kind: 'openai',
          baseUrl: '', apiKey: '', model: '', models: [], enabled: true, tags: [], apiKeyHint: '', hasKey: false,
        }],
      })
      const removeProvider = (index) => setDraft({ ...document, providers: document.providers.filter((_, position) => position !== index) })

      const save = async () => {
        setBusy('save')
        setError('')
        setNote('')
        try {
          const saved = await api('models/save', { providers: document.providers, roles: document.roles })
          setNote(`已保存 · ${saved.health.ready}/${saved.health.total} 就绪`)
          await reload()
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }

      const probeRole = async (roleKey) => {
        const api_ = apiOf(roleKey)
        setBusy(`role:${roleKey}`)
        setError('')
        try {
          const result = await api('models/probe', {
            providerId: `self:${roleKey}`, kind: api_.kind, baseUrl: api_.baseUrl, apiKey: api_.apiKey,
          })
          setProbes({ ...probes, [`role:${roleKey}`]: { ok: result.ok, count: result.models?.length ?? 0, error: result.error ?? '', models: result.models ?? [] } })
          if (result.ok && result.models?.length > 0 && !api_.model) patchApi(roleKey, { models: result.models, model: result.models[0] })
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }
      const probeProvider = async (provider) => {
        setBusy(provider.id)
        setError('')
        try {
          const result = await api('models/probe', { providerId: provider.id, kind: provider.kind, baseUrl: provider.baseUrl, apiKey: provider.apiKey })
          setProbes({ ...probes, [provider.id]: { ok: result.ok, count: result.models?.length ?? 0, error: result.error ?? '', models: result.models ?? [] } })
          if (result.ok && result.models?.length > 0) patchProvider(document.providers.findIndex((item) => item.id === provider.id), { models: result.models })
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }

      const roleCard = (role) => {
        const binding = bindingOf(role.key)
        const apiConfig = apiOf(role.key)
        const mode = modeOf(role.key)
        const health = rows.find((row) => row.key === role.key)
        const probeState = probes[`role:${role.key}`]
        const provider = document.providers.find((item) => item.id === binding.providerId)
        const ready = Boolean(health?.ready)

        return h('div', { key: role.key, className: 'pc-role', 'data-role': role.tone, 'data-ready': ready ? '1' : '0' },
          h('div', { className: 'pc-role-head' },
            h('span', { className: 'pc-role-name' },
              h('span', { className: 'pc-avatar' }, role.label.slice(0, 1)),
              h('span', null, role.label),
              h('span', { className: 'pc-dot', 'data-tone': ready ? 'ok' : 'bad' })),
            h('div', { className: 'pc-mode' },
              h('button', { 'data-on': mode === 'self' ? '1' : '0', onClick: () => setMode(role.key, 'self'), title: '这个角色用自己的 Key 和地址' }, '独立配置'),
              h('button', { 'data-on': mode === 'provider' ? '1' : '0', onClick: () => setMode(role.key, 'provider'), title: '复用下面 provider 池里的某一条' }, '复用 provider'))),
          h('div', { className: 'pc-role-desc' }, role.desc),

          mode === 'self'
            ? h('div', { className: 'pc-role-grid' },
              h(Field, { label: 'kind' },
                h('select', { className: 'pc-select', value: apiConfig.kind, onChange: (event) => patchApi(role.key, { kind: event.target.value }) },
                  kinds.map((kind) => h('option', { key: kind.key, value: kind.key }, kind.label)))),
              h(Field, { label: 'model', hint: (apiConfig.models ?? []).length > 0 ? `${apiConfig.models.length} 个可选` : '手填模型名，或先测试连接' },
                h('input', {
                  className: 'pc-input pc-mono', list: `pc-role-models-${role.key}`, value: apiConfig.model,
                  placeholder: apiConfig.kind === 'gemini' ? 'gemini-3-pro' : apiConfig.kind === 'anthropic' ? 'claude-sonnet-4-5' : 'gpt-5.1 / deepseek-v4',
                  onChange: (event) => patchApi(role.key, { model: event.target.value }),
                }),
                h('datalist', { id: `pc-role-models-${role.key}` }, (apiConfig.models ?? []).map((name) => h('option', { key: name, value: name })))))
            : h('div', { className: 'pc-role-grid' },
              h(Field, { label: 'provider' },
                h('select', { className: 'pc-select', value: binding.providerId, onChange: (event) => patchRole(role.key, { providerId: event.target.value, model: '' }) },
                  h('option', { value: '' }, '— 选择 —'),
                  document.providers.map((item) => h('option', { key: item.id, value: item.id }, `${item.label}（${item.kind}）`)))),
              h(Field, { label: 'model', hint: (provider?.models ?? []).length > 0 ? `${provider.models.length} 个可选` : '留空 = 用该 provider 的默认模型' },
                h('input', {
                  className: 'pc-input pc-mono', list: `pc-role-models-${role.key}`, value: binding.model,
                  placeholder: provider?.model || '默认模型',
                  onChange: (event) => patchRole(role.key, { model: event.target.value }),
                }),
                h('datalist', { id: `pc-role-models-${role.key}` }, (provider?.models ?? []).map((name) => h('option', { key: name, value: name }))))),

          mode === 'self'
            ? h('div', { className: 'pc-role-grid' },
              h(Field, { label: 'base URL', hint: '带不带 /v1 都行，会自动补齐' },
                h('input', {
                  className: 'pc-input pc-mono', value: apiConfig.baseUrl, placeholder: 'https://api.openai.com/v1',
                  onChange: (event) => patchApi(role.key, { baseUrl: event.target.value }),
                })),
              h(Field, { label: 'API Key', hint: apiConfig.hasKey ? `已存 ${apiConfig.apiKeyHint}，留空不改` : '只写本机 state.json' },
                h('input', {
                  className: 'pc-input pc-mono', type: 'password', value: apiConfig.apiKey ?? '',
                  placeholder: apiConfig.hasKey ? '••••••••（留空不改）' : 'sk-…',
                  onChange: (event) => patchApi(role.key, { apiKey: event.target.value }),
                })))
            : h('div', { className: 'pc-row' },
              h('select', {
                className: 'pc-select', style: { maxWidth: 140 }, onChange: (event) => {
                  const target = event.target.value
                  if (!target) return
                  patchRole(role.key, { fallback: [...(binding.fallback ?? []), { providerId: target, model: '' }] })
                  event.target.value = ''
                },
              },
                h('option', { value: '' }, '＋ 降级层'),
                document.providers.filter((item) => item.id !== binding.providerId).map((item) => h('option', { key: item.id, value: item.id }, item.label))),
              (binding.fallback ?? []).length > 0
                ? h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => patchRole(role.key, { fallback: [] }) }, '清空降级')
                : null),

          h('div', { className: 'pc-role-state', 'data-ready': ready ? '1' : '0' },
            h('span', null, ready
              ? `${health?.model || ''} · ${health?.providerLabel || ''}${health?.kind ? ` · ${health.kind}` : ''}`
              : (health?.missing || '未绑定模型')),
            mode === 'self'
              ? h('button', {
                className: 'pc-btn', 'data-kind': 'ghost', disabled: busy === `role:${role.key}` || !apiConfig.baseUrl,
                onClick: () => probeRole(role.key),
              }, busy === `role:${role.key}` ? t('testing') : t('test'))
              : null),
          probeState
            ? (probeState.ok
              ? h('div', { className: 'pc-note' }, `可用模型 ${probeState.count} 个：${short((probeState.models ?? []).slice(0, 6).join(', '), 120)}`)
              : h('div', { className: 'pc-err' }, probeState.error))
            : null)
      }

      return h('div', { className: 'pc-body' },
        h(Card, {
          title: '四个角色，各配各的',
          sub: `${models?.health?.ready ?? 0}/${models?.health?.total ?? 0} 就绪`,
          right: h('div', { className: 'pc-row' },
            h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'save', onClick: save },
              busy === 'save' ? t('saving') : t('save'))),
        },
          h('p', { className: 'pc-hint' }, '导师、研究生、审稿人、画图各自填自己的 kind / 地址 / Key / 模型名，互不影响；同一家的地址也可以四个角色共用同一个 Key。填完点右上「保存」。'),
          error ? h(Err, null, error) : null,
          note ? h('div', { className: 'pc-note' }, note) : null,
          h('div', { className: 'pc-grid' }, roleDefs.map(roleCard))),

        h(Card, {
          title: '共享 provider 池（可选）',
          sub: `${document.providers.length} 个`,
          right: h('div', { className: 'pc-row' },
            h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => setShowPool(!showPool) }, showPool ? '收起' : '展开'),
            h('button', { className: 'pc-btn', onClick: addProvider }, '＋ provider')),
        },
          h('p', { className: 'pc-hint' }, '一条 endpoint 给多个角色用，或当中转/本地 vLLM 备用时放这里；角色选「复用 provider」即可指向它。base URL 带不带 /v1 会自动补齐，Key 只存在本机 state.json。'),
          showPool
            ? (document.providers.length === 0
              ? h(Empty, null, '还没有 provider：点右上「＋ provider」')
              : h('div', { className: 'pc-list', style: { maxHeight: 'none' } },
                document.providers.map((provider, index) => h('div', { key: provider.id, className: 'pc-prov', 'data-enabled': provider.enabled ? '1' : '0' },
                  h('div', { className: 'pc-row-between' },
                    h('div', { className: 'pc-row' },
                      h('input', { className: 'pc-input', style: { maxWidth: 150 }, value: provider.label, onChange: (event) => patchProvider(index, { label: event.target.value }) }),
                      h(Badge, { t: provider.hasKey || provider.apiKey ? 'ok' : 'warn' }, provider.apiKeyHint || (provider.hasKey ? '有 Key' : '无 Key'))),
                    h('div', { className: 'pc-row' },
                      h('label', { className: 'pc-hint', style: { display: 'flex', gap: 4, alignItems: 'center' } },
                        h('input', { type: 'checkbox', checked: provider.enabled, onChange: (event) => patchProvider(index, { enabled: event.target.checked }) }), '启用'),
                      h('button', { className: 'pc-btn', disabled: busy === provider.id || !provider.baseUrl, onClick: () => probeProvider(provider) },
                        busy === provider.id ? t('testing') : t('test')),
                      h('button', { className: 'pc-btn', 'data-kind': 'danger', onClick: () => removeProvider(index) }, t('remove')))),
                  h('div', { className: 'pc-role-grid' },
                    h(Field, { label: 'kind' },
                      h('select', { className: 'pc-select', value: provider.kind, onChange: (event) => patchProvider(index, { kind: event.target.value }) },
                        kinds.map((kind) => h('option', { key: kind.key, value: kind.key }, kind.label)))),
                    h(Field, { label: 'base URL' },
                      h('input', { className: 'pc-input pc-mono', value: provider.baseUrl, placeholder: 'https://api.example.com/v1', onChange: (event) => patchProvider(index, { baseUrl: event.target.value }) }))),
                  h('div', { className: 'pc-role-grid' },
                    h(Field, { label: 'API Key', hint: provider.hasKey ? `已存 ${provider.apiKeyHint}，留空不改` : '只写本机 state.json' },
                      h('input', { className: 'pc-input pc-mono', type: 'password', value: provider.apiKey ?? '', placeholder: provider.hasKey ? '••••••••（留空不改）' : 'sk-…', onChange: (event) => patchProvider(index, { apiKey: event.target.value }) })),
                    h(Field, { label: '默认 model' },
                      h('input', { className: 'pc-input pc-mono', list: `pc-prov-models-${provider.id}`, value: provider.model, placeholder: '该 provider 的默认模型', onChange: (event) => patchProvider(index, { model: event.target.value }) }),
                      h('datalist', { id: `pc-prov-models-${provider.id}` }, (provider.models ?? []).map((name) => h('option', { key: name, value: name }))))),
                  probes[provider.id]
                    ? (probes[provider.id].ok
                      ? h('div', { className: 'pc-note' }, `可用模型 ${probes[provider.id].count} 个`)
                      : h('div', { className: 'pc-err' }, probes[provider.id].error))
                    : null))))
            : h('div', { className: 'pc-prov-collapsed' },
              h('span', { className: 'pc-hint' }, document.providers.length > 0
                ? `已有：${short(document.providers.map((item) => item.label).join('、'), 90)}`
                : '池子为空'),
              h('span', { className: 'pc-hint' }, '默认折叠，避免占满屏'))))
    }

    // ───────────────────────── 知识库 ─────────────────────────
    function Knowledge({ t }) {
      const [query, setQuery] = useState('')
      const [result, setResult] = useState(null)
      const [stages, setStages] = useState(null)
      const [open, setOpen] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [links, setLinks] = useState(null)

      const search = async (value) => {
        setBusy(true)
        setError('')
        try {
          setResult(await api('knowledge/search', { query: value, limit: 24 }))
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy(false)
        }
      }
      const loadStages = async () => {
        try {
          setStages(await api('knowledge/stages', {}))
        } catch (problem) {
          setError(problem.message)
        }
      }
      const read = async (name) => {
        setBusy(true)
        setError('')
        try {
          setOpen(await api('knowledge/read', { name }))
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy(false)
        }
      }
      const relink = async () => {
        setBusy(true)
        setError('')
        try {
          const summary = await api('skills/link', {})
          setLinks(summary)
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy(false)
        }
      }
      const loadLinks = async () => {
        try {
          const view = await api('status', {})
          setLinks(view?.skills?.links ?? null)
        } catch {
          /* the link row is informational; the search above already surfaces errors */
        }
      }
      useEffect(() => { void loadStages(); void search(''); void loadLinks() }, [])

      return h('div', { className: 'pc-body' },
        h(Card, { title: '技能知识库', sub: `${result?.total ?? stages?.total ?? 0} 个` },
          h('p', { className: 'pc-hint' }, '技能已全部内置进插件：任何模型（导师/研究生/画图）都能按意图检索并读取 SKILL.md，不依赖 paper-claw 是否在跑。'),
          h('div', { className: 'pc-role-state', 'data-ready': links?.ok && (links?.missing ?? 1) === 0 ? 1 : 0 },
            h('span', null, links
              ? `DSH 技能目录：${links.linked}/${links.total} 已链接 → ${links.dir}`
              : 'DSH 技能目录：检查中…'),
            h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: busy, onClick: () => void relink() }, '重建链接')),
          h('div', { className: 'pc-row' },
            h('input', {
              className: 'pc-input', value: query, placeholder: '按意图搜：画论文示意图 / rebuttal / 消融实验 / 审稿…',
              onChange: (event) => setQuery(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') void search(query) },
            }),
            h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy, onClick: () => search(query) }, busy ? t('loading') : '搜索')),
          error ? h(Err, null, error) : null,
          result
            ? h('div', { className: 'pc-list' },
              (result.skills ?? []).map((skill) => h('div', { key: skill.name, className: 'pc-item' },
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' }, h('span', { className: 'pc-mono' }, skill.name), ' ', h(Badge, { t: 'info' }, skill.stage || '技能')),
                  h('div', { className: 'pc-item-meta' }, short(skill.description, 130))),
                h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => read(skill.name) }, '读取'))))
            : h(Empty, null, busy ? t('loading') : '输入关键词')),
        open
          ? h(Card, {
            title: open.displayName || open.name,
            sub: open.stage,
            right: h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => setOpen(null) }, t('close')),
          }, h('pre', { className: 'pc-pre', style: { maxHeight: 420 } }, open.content))
          : null,
        stages
          ? h(Card, { title: '按阶段浏览', sub: `${stages.stages?.length ?? 0} 个阶段` },
            h('div', { className: 'pc-scroll', style: { maxHeight: 320 } },
              (stages.stages ?? []).map((stage) => h('div', { key: stage.stage },
                h('div', { className: 'pc-row', style: { marginBottom: 4 } },
                  h('strong', { style: { fontSize: 11.5 } }, stage.stage),
                  stage.hint ? h('span', { className: 'pc-chip' }, stage.hint) : null),
                h('div', { className: 'pc-chips' },
                  stage.skills.map((skill) => h('button', {
                    key: skill.name, className: 'pc-btn', 'data-kind': 'ghost', style: { fontSize: 10.5 },
                    title: skill.description, onClick: () => read(skill.name),
                  }, skill.name)))))))
          : null
      )
    }

    // ───────────────────────── 导师工作台 ─────────────────────────
    function Studio({ status, projects, models, runs, refreshRuns, reloadAll, t }) {
      const [projectPath, setProjectPath] = useState('')
      const [extra, setExtra] = useState('')
      const [goal, setGoal] = useState('')
      const [skill, setSkill] = useState('')
      const [message, setMessage] = useState('')
      const [mode, setMode] = useState('auto')
      const [review, setReview] = useState(null)
      const [plan, setPlan] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [prompt, setPrompt] = useState('')
      const [image, setImage] = useState(null)
      const [skills, setSkills] = useState([])

      useEffect(() => {
        if (!projectPath && projects.length > 0) setProjectPath(projects.find((project) => project.pdf)?.path ?? projects[0].path)
      }, [projects, projectPath])

      useEffect(() => {
        let alive = true
        api('knowledge/search', { query: '', limit: 200 })
          .then((result) => { if (alive) setSkills(result.skills ?? []) })
          .catch(() => {})
        return () => { alive = false }
      }, [])

      const call = async (tag, path, body, apply) => {
        setBusy(tag)
        setError('')
        try {
          const result = await api(path, body)
          apply(result)
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }

      const advisorReady = (models?.health?.rows ?? []).find((row) => row.key === 'advisor')?.ready
      const workerReady = (models?.health?.rows ?? []).find((row) => row.key === 'worker')?.ready

      return h('div', { className: 'pc-body' },
        h(Card, {
          title: '导师 · 巡视',
          sub: advisorReady ? '就绪' : '未绑定导师模型',
          right: h(Badge, { t: advisorReady ? 'ok' : 'warn' }, advisorReady ? 'upside' : '先绑定模型'),
        },
          h('p', { className: 'pc-hint' }, '把项目现状 + 研究生最近动作喂给导师，返回结论、硬伤与下一步。这一步不花钱改文件，只出判断。'),
          h(Field, { label: '项目' },
            h('select', { className: 'pc-select', value: projectPath, onChange: (event) => setProjectPath(event.target.value) },
              h('option', { value: '' }, '— 选择项目 —'),
              projects.map((project) => h('option', { key: project.path, value: project.path }, `${project.name}（${project.progress}%）`)))),
          h(Field, { label: '补充要求（可选）' }, h('textarea', { className: 'pc-area', value: extra, onChange: (event) => setExtra(event.target.value), placeholder: '例如：距离 NeurIPS 截止 10 天，优先补消融和写作' })),
          h('div', { className: 'pc-row' },
            h('button', {
              className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'review' || !advisorReady,
              onClick: () => call('review', 'advisor/review', { projectPath, extra }, (result) => setReview(result.review)),
            }, busy === 'review' ? '导师思考中…' : '让导师巡视'),
            h('button', {
              className: 'pc-btn', disabled: busy === 'plan' || !advisorReady || goal.trim().length === 0,
              onClick: () => call('plan', 'advisor/plan', { projectPath, goal }, (result) => setPlan(result.plan)),
            }, busy === 'plan' ? '拆解中…' : '拆成任务')),
          h(Field, { label: '目标（拆任务用）' }, h('input', { className: 'pc-input', value: goal, placeholder: '例如：两周内把方法部分定稿并补齐消融', onChange: (event) => setGoal(event.target.value) })),
          error ? h(Err, null, error) : null,
          review
            ? h('div', { className: 'pc-body' },
              h('div', { className: 'pc-row' },
                h(Badge, { t: review.ok ? 'ok' : 'bad' }, review.verdict || '无结论'),
                review.score !== null ? h(Badge, { t: 'info' }, `${review.score}/100`) : null,
                review.model ? h('span', { className: 'pc-hint' }, review.model) : null),
              (review.corrections ?? []).length > 0
                ? h('div', null, h('div', { className: 'pc-hint' }, '硬伤'), h('div', { className: 'pc-list' },
                  review.corrections.map((item, index) => h('div', { key: index, className: 'pc-item' },
                    h(Dot, { color: item.severity === 'high' ? 'var(--pc-bad)' : item.severity === 'medium' ? 'var(--pc-warn)' : 'var(--pc-info)' }),
                    h('div', { className: 'pc-item-main' },
                      h('div', { className: 'pc-item-title' }, item.problem),
                      h('div', { className: 'pc-item-meta' }, item.fix))))))
                : null,
              (review.nextActions ?? []).length > 0
                ? h('div', null, h('div', { className: 'pc-hint' }, '导师下一步'), h('div', { className: 'pc-list' },
                  review.nextActions.map((action, index) => h('div', { key: index, className: 'pc-item' },
                    h('div', { className: 'pc-item-main' },
                      h('div', { className: 'pc-item-title' }, action.title, action.skill ? h(Badge, { t: 'info' }, action.skill) : null),
                      h('div', { className: 'pc-item-meta' }, short(action.why || action.prompt, 120))),
                    h('button', {
                      className: 'pc-btn', 'data-kind': 'ghost',
                      onClick: () => { setSkill(action.skill || ''); setMessage(action.prompt || action.title) },
                    }, '填入派活')))))
                : null,
              review.raw ? h('pre', { className: 'pc-pre' }, review.raw) : null)
            : null),

        h(Card, { title: '派活 · 研究生', sub: workerReady || status?.server?.up ? '可用' : '未绑定研究生模型' },
          h('p', { className: 'pc-hint' }, 'auto：paper-claw 在线就走它的 agent（能用 CLI/改文件），否则直接调你绑定的研究生模型，技能说明从知识库注入。'),
          h('div', { className: 'pc-split' },
            h(Field, { label: '技能（可空）' },
              h('select', { className: 'pc-select', value: skill, onChange: (event) => setSkill(event.target.value) },
                h('option', { value: '' }, '— 自由指令 —'),
                skills.map((item) => h('option', { key: item.name, value: item.name }, item.name)))),
            h(Field, { label: '执行方式' },
              h('select', { className: 'pc-select', value: mode, onChange: (event) => setMode(event.target.value) },
                h('option', { value: 'auto' }, 'auto（推荐）'),
                h('option', { value: 'paper-claw' }, 'paper-claw agent'),
                h('option', { value: 'direct' }, '直连模型')))),
          h(Field, { label: '给研究生的话' },
            h('textarea', { className: 'pc-area', value: message, placeholder: '例如：用 aris-paper-write 把第 4 节改成 claim-first 写法，并列出还缺哪些实验', onChange: (event) => setMessage(event.target.value) })),
          h('div', { className: 'pc-row' },
            h('button', {
              className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'run' || message.trim().length === 0 || !projectPath,
              onClick: () => call('run', 'run', { skill, message, projectPath, mode, provider: status?.runtime?.config?.defaultProvider }, (result) => {
                setMessage('')
                void refreshRuns()
                setExtra(`已派活：${result.id.slice(0, 8)}`)
              }),
            }, busy === 'run' ? '派活中…' : '派活')),
          (runs ?? []).length > 0
            ? h('div', null, h('div', { className: 'pc-hint' }, '最近运行'), h('div', { className: 'pc-list' },
              runs.slice(0, 6).map((run) => h('div', { key: run.id, className: 'pc-item' },
                h(Dot, { on: run.status === 'done', color: run.status === 'running' ? 'var(--pc-warn)' : run.status === 'done' ? 'var(--pc-ok)' : 'var(--pc-bad)' }),
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' }, `${run.skill || '自由指令'}${run.mode ? ` · ${run.mode}` : ''}`, ' ', h(Badge, { t: tone(run.status) }, run.status)),
                  h('div', { className: 'pc-item-meta' }, `${time(run.startedAt)} · ${dur(run.durationMs)}${run.error ? ` · ${short(run.error, 80)}` : ''}`),
                  run.output ? h('details', null, h('summary', { className: 'pc-hint' }, '产出'), h('pre', { className: 'pc-pre' }, run.output)) : null),
                run.status === 'done'
                  ? h('button', {
                    className: 'pc-btn', 'data-kind': 'ghost', disabled: busy === `critique-${run.id}`,
                    onClick: () => call(`critique-${run.id}`, 'advisor/critique', { id: run.id }, (result) => setReview({
                      ok: result.critique.ok, verdict: short(result.critique.text, 40), score: null, corrections: [], nextActions: [], raw: result.critique.text, model: result.critique.model,
                    })),
                  }, '导师批注')
                  : null))))
            : null),

        h(Card, { title: '画图', sub: (models?.health?.rows ?? []).find((row) => row.key === 'image')?.ready ? '就绪' : '未绑定画图模型' },
          h('p', { className: 'pc-hint' }, '提示词照导师/研究生的措辞写；勾选保存会写进项目 figures/ 目录。'),
          h(Field, { label: 'prompt' },
            h('textarea', { className: 'pc-area', value: prompt, placeholder: '论文方法总览图：左侧输入，中间三模块，右侧输出；扁平矢量，白底，蓝紫配色', onChange: (event) => setPrompt(event.target.value) })),
          h('div', { className: 'pc-row' },
            h('button', {
              className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'image' || prompt.trim().length === 0,
              onClick: () => call('image', 'image/generate', { prompt, projectPath, save: true }, setImage),
            }, busy === 'image' ? '出图中…' : '出图并保存')),
          image
            ? h('div', null,
              image.ok
                ? h('div', { className: 'pc-imgs' }, image.images.map((src, index) => h('img', { key: index, src, alt: `generated-${index}` })))
                : h(Err, null, image.error),
              (image.saved ?? []).length > 0 ? h('p', { className: 'pc-hint pc-mono' }, image.saved.join('\n')) : null,
              image.ok ? h('p', { className: 'pc-hint' }, `${image.model} · ${dur(image.latencyMs)}`) : null)
            : null),

        plan
          ? h(Card, { title: '导师方案', sub: plan.ok ? `${plan.steps.length} 步` : '未生成' },
            h('p', { className: 'pc-hint' }, plan.summary || plan.error),
            h('div', { className: 'pc-list' },
              (plan.steps ?? []).map((step, index) => h('div', { key: step.id ?? index, className: 'pc-item' },
                h('span', { className: 'pc-chip' }, String(index + 1)),
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' }, step.title, step.skill ? h(Badge, { t: 'info' }, step.skill) : null),
                  h('div', { className: 'pc-item-meta' }, short(step.doneWhen || step.prompt, 130))),
                h('button', {
                  className: 'pc-btn', 'data-kind': 'ghost',
                  onClick: () => { setSkill(step.skill || ''); setMessage(step.prompt || step.title) },
                }, '填入派活')))))
          : null
      )
    }

    // ───────────────────────── 进度 ─────────────────────────
    function Progress({ progress, addRoot, removeRoot, discover, busy, t }) {
      const [value, setValue] = useState('')
      const [found, setFound] = useState(null)
      return h('div', { className: 'pc-body' },
        h(Card, {
          title: '论文进度',
          sub: progress?.configured ? `${progress.projects.length} 个项目` : '自动发现',
          right: h('div', { className: 'pc-row' },
            h('button', { className: 'pc-btn', disabled: busy === 'discover', onClick: async () => setFound(await discover()) }, busy === 'discover' ? '扫描中…' : '自动发现')),
        },
          progress?.configured
            ? null
            : h('p', { className: 'pc-hint' }, '还没添加项目目录，下面是自动扫描到的候选；添加后进度会一直跟踪。'),
          h('div', { className: 'pc-row' },
            h('input', { className: 'pc-input', value, placeholder: '添加项目根目录，例如 D:\\research\\my-project', onChange: (event) => setValue(event.target.value) }),
            h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: !value.trim(), onClick: async () => { await addRoot(value.trim()); setValue('') } }, t('add'))),
          (found?.candidates ?? []).length > 0
            ? h('div', { className: 'pc-list' },
              found.candidates.map((candidate) => h('div', { key: candidate.path, className: 'pc-item' },
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' }, candidate.name),
                  h('div', { className: 'pc-item-meta pc-mono' }, `${candidate.path} · tex ${candidate.tex} · bib ${candidate.bib} · pdf ${candidate.pdf}`)),
                candidate.added
                  ? h(Badge, { t: 'ok' }, '已添加')
                  : h('button', { className: 'pc-btn', onClick: async () => { await addRoot(candidate.path) } }, t('add')))))
            : null,
          (progress?.roots ?? []).length > 0
            ? h('div', { className: 'pc-chips' }, progress.roots.map((root) => h('span', { key: root, className: 'pc-chip pc-mono' },
              short(root.split(/[\\/]/).pop(), 22),
              h('button', { className: 'pc-btn', 'data-kind': 'ghost', style: { padding: '0 4px', fontSize: 10 }, onClick: () => removeRoot(root) }, '×'))))
            : null,

          h('div', { className: 'pc-grid' },
            (progress?.projects ?? []).map((project) => h(Card, { key: project.path, title: project.name, sub: `${project.progress}%` },
              h(Bar, { value: project.progress }),
              h('div', { className: 'pc-chips' },
                project.milestones.map((milestone) => h('span', { key: milestone.id, className: 'pc-chip', 'data-done': milestone.done ? '1' : '0' }, milestone.label))),
              h('dl', { className: 'pc-kv' },
                h('dt', null, '章节'), h('dd', null, project.detail.sections),
                h('dt', null, '图表'), h('dd', null, project.detail.figures),
                h('dt', null, '引用'), h('dd', null, project.detail.bibEntries),
                h('dt', null, '正文'), h('dd', null, `${project.detail.words} 词 · ${project.detail.texFiles} tex`),
                h('dt', null, '最近'), h('dd', null, project.activity ? `${short(project.activity.file, 26)} · ${time(project.activity.at)}` : '—')),
              project.pdf ? h('p', { className: 'pc-hint pc-mono' }, `${project.pdf.name} · ${Math.round(project.pdf.size / 1024)} KB`) : null,
              project.reviews > 0 ? h('p', { className: 'pc-hint' }, `评审/修改意见 ${project.reviews} 份`) : null))),
          (progress?.projects ?? []).length === 0 ? h(Empty, null, '没有扫描到项目：添加目录，或点「自动发现」') : null)
      )
    }

    // ───────────────────────── 设置 ─────────────────────────
    function Settings({ status, t }) {
      const runtime = status?.runtime ?? {}
      const config = runtime.config ?? {}
      const [form, setForm] = useState(null)
      const [busy, setBusy] = useState('')
      const [note, setNote] = useState('')
      const [error, setError] = useState('')

      useEffect(() => {
        if (!form) {
          setForm({
            installDir: config.installDir ?? '',
            port: config.port ?? 3001,
            defaultProvider: config.defaultProvider ?? 'codex',
            exposeSkills: config.exposeSkills !== false,
            allowLaunch: Boolean(config.allowLaunch),
            timeoutMs: config.timeoutMs ?? 600000,
            skillRank: config.skillRank ?? 600,
            apiKey: '',
            modelKey: '',
            model: runtime.codex?.model ?? '',
            baseUrl: runtime.codex?.baseUrl ?? '',
            envKey: runtime.codex?.envKey ?? '',
            workspacesRoot: runtime.env?.WORKSPACES_ROOT ?? '',
            envPort: runtime.env?.PORT ?? '',
          })
        }
      }, [status])
      if (!form) return h('div', { className: 'pc-card' }, h('span', { className: 'pc-live' }, h(Spinner), t('loading')))

      const set = (patch) => setForm({ ...form, ...patch })
      const save = async () => {
        setBusy('save')
        setError('')
        setNote('')
        try {
          const result = await api('settings/save', { ...form, settings: form })
          setNote((result.results ?? []).join(' · ') || '已保存')
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }
      const test = async () => {
        setBusy('test')
        setError('')
        try {
          const result = await api('settings/test', {})
          setNote(result.up ? `paper-claw 在线（${result.latencyMs} ms）` : (result.hint || '离线'))
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }
      const launch = async () => {
        setBusy('launch')
        setError('')
        try {
          const result = await api('launch', {})
          setNote(result.ok ? `已启动（${result.port}）` : (result.hint || '已触发但端口未就绪'))
        } catch (problem) {
          setError(problem.message)
        } finally {
          setBusy('')
        }
      }

      return h('div', { className: 'pc-body' },
        h(Card, { title: 'paper-claw 基础', right: h('div', { className: 'pc-row' },
          h('button', { className: 'pc-btn', disabled: busy === 'test', onClick: test }, busy === 'test' ? t('testing') : '测试连接'),
          h('button', { className: 'pc-btn', disabled: busy === 'launch' || !config.allowLaunch, onClick: launch }, busy === 'launch' ? '启动中…' : '启动 paper-claw'),
          h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'save', onClick: save }, busy === 'save' ? t('saving') : t('save'))) },
          h('div', { className: 'pc-split' },
            h(Field, { label: '安装目录', hint: 'paper-claw 安装根目录' }, h('input', { className: 'pc-input pc-mono', value: form.installDir, onChange: (event) => set({ installDir: event.target.value }) })),
            h(Field, { label: '服务端口' }, h('input', { className: 'pc-input', value: form.port, onChange: (event) => set({ port: Number(event.target.value) || 0 }) }))),
          h('div', { className: 'pc-split' },
            h(Field, { label: '默认通道 provider' }, h('input', { className: 'pc-input', value: form.defaultProvider, onChange: (event) => set({ defaultProvider: event.target.value }) })),
            h(Field, { label: '调用超时 ms' }, h('input', { className: 'pc-input', value: form.timeoutMs, onChange: (event) => set({ timeoutMs: Number(event.target.value) || 600000 }) }))),
          h('div', { className: 'pc-row' },
            h('label', { className: 'pc-hint', style: { display: 'flex', gap: 5, alignItems: 'center' } },
              h('input', { type: 'checkbox', checked: form.exposeSkills, onChange: (event) => set({ exposeSkills: event.target.checked }) }), '把技能注册进 DSH'),
            h('label', { className: 'pc-hint', style: { display: 'flex', gap: 5, alignItems: 'center' } },
              h('input', { type: 'checkbox', checked: form.allowLaunch, onChange: (event) => set({ allowLaunch: event.target.checked }) }), '允许面板/工具启动 paper-claw')),
          note ? h('div', { className: 'pc-ok' }, note) : null,
          error ? h(Err, null, error) : null),

        h(Card, { title: 'paper-claw 应用 Key', sub: runtime.apiKeyConfigured ? '已配置' : '未配置' },
          h('p', { className: 'pc-hint' }, '在 paper-claw 自己的界面 → API Keys 生成，填这里后本机工具与面板派活可用；只存在 state.json。'),
          h(Field, { label: '应用 API Key' },
            h('input', { className: 'pc-input pc-mono', type: 'password', value: form.apiKey, placeholder: runtime.apiKeyConfigured ? '••••••••（留空不改）' : 'paper-claw-api-…', onChange: (event) => set({ apiKey: event.target.value }) })),
          h('p', { className: 'pc-hint' }, `来源：${runtime.apiKeySource ?? '未配置'}`)),

        h(Card, { title: '模型中转（paper-claw .env / codex config）', sub: runtime.modelKeyFilled ? `Key ${runtime.modelKeyHint}` : 'Key 未填' },
          h('p', { className: 'pc-hint' }, '这里改的是 paper-claw 自己跑 codex 用的中转；插件编队里的 provider 在「模型编队」页单独配。wire_api 固定 responses，不动。'),
          h('div', { className: 'pc-split' },
            h(Field, { label: '模型名 (model)' }, h('input', { className: 'pc-input pc-mono', value: form.model, onChange: (event) => set({ model: event.target.value }) })),
            h(Field, { label: '中转地址 (base_url)' }, h('input', { className: 'pc-input pc-mono', value: form.baseUrl, onChange: (event) => set({ baseUrl: event.target.value }) }))),
          h('div', { className: 'pc-split' },
            h(Field, { label: 'Key 变量名 (env_key)' }, h('input', { className: 'pc-input pc-mono', value: form.envKey, onChange: (event) => set({ envKey: event.target.value }) })),
            h(Field, { label: '模型 Key', hint: '写入 .env，留空不改' }, h('input', { className: 'pc-input pc-mono', type: 'password', value: form.modelKey, placeholder: 'sk-…', onChange: (event) => set({ modelKey: event.target.value }) }))),
          h('div', { className: 'pc-split' },
            h(Field, { label: 'WORKSPACES_ROOT' }, h('input', { className: 'pc-input pc-mono', value: form.workspacesRoot, onChange: (event) => set({ workspacesRoot: event.target.value }) })),
            h(Field, { label: '.env PORT' }, h('input', { className: 'pc-input', value: form.envPort, onChange: (event) => set({ envPort: event.target.value }) })))),

        h(Card, { title: '运行信息' },
          h('dl', { className: 'pc-kv' },
            h('dt', null, 'state.json'), h('dd', { className: 'pc-mono' }, '~/.dsh/paper-claw/state.json'),
            h('dt', null, '加载时间'), h('dd', null, time(status?.loaded?.at)),
            h('dt', null, '路由'), h('dd', null, `${status?.loaded?.routeCount ?? 0} 个 · ${time(status?.loaded?.routesAt)}`),
            h('dt', null, '技能'), h('dd', null, `${status?.skills?.total ?? 0} 个 / ${status?.skills?.stages ?? 0} 阶段`)))
      )
    }

    // ───────────────────────── 流水线 ─────────────────────────
    const STEP_MARK = { done: '✓', running: '▶', error: '✗', skipped: '－', cancelled: '×', pending: '·' }
    const JOB_TONE = { done: 'ok', running: 'info', queued: 'info', paused: 'warn', error: 'bad', cancelled: 'warn', interrupted: 'warn' }

    function Pipeline({ t }) {
      const remote = useRemote('pipeline/list', {})
      const progress = useRemote('progress', {})
      const [template, setTemplate] = useState('full')
      const [projectPath, setProjectPath] = useState('')
      const [goal, setGoal] = useState('')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [openId, setOpenId] = useState('')

      const jobs = remote.data?.jobs ?? []
      const templates = remote.data?.templates ?? []
      const candidates = (progress.data?.projects ?? []).map((project) => project.path).filter(Boolean)
      const activeJob = jobs.find((job) => ['running', 'queued', 'paused'].includes(job.status)) ?? null

      useEffect(() => {
        if (!activeJob) return undefined
        const timer = setInterval(() => { void remote.reload() }, 2500)
        return () => clearInterval(timer)
      }, [activeJob?.id, activeJob?.status, remote.reload])

      useEffect(() => {
        if (projectPath.length === 0 && candidates.length > 0) setProjectPath(candidates[0])
      }, [candidates.join('|')])

      const start = async () => {
        setBusy('start'); setError('')
        try {
          const result = await api('pipeline/start', { template, projectPath, goal })
          setOpenId(result.job?.id ?? '')
          await remote.reload()
        } catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }
      const act = async (id, action) => {
        setBusy(action); setError('')
        try { await api('pipeline/act', { id, action }); await remote.reload() }
        catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }

      const selected = templates.find((item) => item.key === template) ?? templates[0] ?? null
      const detail = jobs.find((job) => job.id === openId) ?? activeJob ?? jobs[0] ?? null
      const pct = (job) => (job && job.total > 0 ? Math.round((job.done / job.total) * 100) : 0)

      const stepList = (job) => h('div', { className: 'pc-steps' },
        (job.steps ?? []).map((step, index) => h('div', { key: step.id ?? index, className: 'pc-step', 'data-status': step.status },
          h('span', { className: 'pc-step-dot' }, STEP_MARK[step.status] ?? '·'),
          h('div', { className: 'pc-step-body' },
            h('div', { className: 'pc-step-title' },
              `${index + 1}. ${step.title}`,
              h('span', { className: 'pc-chip' }, step.role),
              step.skills?.length ? h('span', { className: 'pc-mono', style: { opacity: .55, fontSize: 10 } }, step.skills[0]) : null),
            h('div', { className: 'pc-step-meta' },
              step.status === 'done'
                ? `${step.model || '默认模型'}${step.provider ? ` · ${step.provider}` : ''} · ${dur(step.durationMs)}${step.artifact ? ` · ${step.artifact}` : ''}`
                : step.status === 'running' ? '正在跑…'
                  : step.status === 'error' ? step.error
                    : step.status === 'skipped' ? (step.error || '该角色没绑模型，已跳过')
                      : step.status === 'pending' ? step.goal : step.status)),
          step.status === 'done' && step.output
            ? h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => setOpenId(openId === `out:${step.id}` ? '' : `out:${step.id}`) }, openId === `out:${step.id}` ? '收起' : '看产出')
            : null)),
        (job.steps ?? []).map((step) => (openId === `out:${step.id}` && step.output
          ? h('pre', { key: `pre-${step.id}`, className: 'pc-pre' }, step.output)
          : null)))

      return h('div', { className: 'pc-body' },
        h(AutoResearch, { candidates, templates }),
        h('div', { className: 'pc-grid' },
          h(Card, {
            style: { alignSelf: 'start' },
            title: '启动流水线',
            sub: `${templates.length} 条模板`,
            right: h(Badge, { t: activeJob ? 'info' : remote.data?.available ? 'ok' : 'warn' }, activeJob ? '有任务在跑' : remote.data?.available ? '引擎就绪' : '引擎未启用'),
          },
            h('div', { className: 'pc-role-form' },
              h(Field, { label: '流水线' },
                h('select', { className: 'pc-select', value: template, onChange: (event) => setTemplate(event.target.value) },
                  templates.map((item) => h('option', { key: item.key, value: item.key }, `${item.label} · ${item.steps.length} 步`)))),
              selected ? h('p', { className: 'pc-hint' }, selected.desc) : null,
              h(Field, { label: '论文项目目录', hint: candidates.length > 0 ? '下拉是你的进度目录；每步产出写进 <项目>/paper-claw-pipeline/' : '还没登记项目？去「论文进度」加一个，或直接手填路径。' },
                h('div', { className: 'pc-role-grid' },
                  h('select', { className: 'pc-select', value: candidates.includes(projectPath) ? projectPath : '', onChange: (event) => setProjectPath(event.target.value || projectPath) },
                    h('option', { value: '' }, candidates.length > 0 ? '选择项目…' : '（没有可选项）'),
                    candidates.map((path) => h('option', { key: path, value: path }, short(path, 46)))),
                  h('input', { className: 'pc-input', value: projectPath, placeholder: 'D:\\papers\\my-paper', onChange: (event) => setProjectPath(event.target.value) }))),
              h(Field, { label: '这次的目标（可选）' },
                h('textarea', { className: 'pc-input', rows: 2, value: goal, placeholder: '例如：围绕 KV cache 压缩写一篇 workshop 论文，重点在延迟-精度权衡', onChange: (event) => setGoal(event.target.value) })),
              h('div', { className: 'pc-row-between' },
                h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy === 'start' || projectPath.trim().length === 0, onClick: start },
                  busy === 'start' ? h(Spinner) : h(Icon, { name: 'play', size: 11 }), ' 让编队跑起来'),
                h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => void remote.reload() }, h(Icon, { name: 'refresh', size: 11 }), ' 刷新')),
              h('p', { className: 'pc-hint' }, '在对话里也可以直接说「@paper-claw 把这个项目走一遍全流程」，模型会调 paper_claw_pipeline 在后台启动，随时可以问进度或叫停。'),
              h(Err, null, error))),

          h(Card, {
            style: { alignSelf: 'start' },
            title: '当前流水线',
            right: detail ? h(Badge, { t: JOB_TONE[detail.status] ?? 'info' }, detail.status) : null,
          },
            !detail
              ? h(Empty, null, h('p', null, '还没有跑过流水线'), h('p', { className: 'pc-hint' }, '选一条模板 + 项目目录，点「让编队跑起来」。'))
              : h('div', { className: 'pc-role-form' },
                h('div', { className: 'pc-row-between' },
                  h('div', { className: 'pc-item-main' },
                    h('div', { className: 'pc-item-title' }, detail.label, h('span', { className: 'pc-chip' }, detail.project || '—')),
                    h('div', { className: 'pc-item-meta' }, `${detail.done}/${detail.total} 步 · ${detail.durationMs ? dur(detail.durationMs) : '进行中'} · ${time(detail.createdAt)}`)),
                  h('div', { className: 'pc-chips' },
                    h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: busy !== '' || detail.status !== 'running', onClick: () => act(detail.id, 'pause') }, '暂停'),
                    h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: busy !== '' || detail.status !== 'paused', onClick: () => act(detail.id, 'resume') }, '恢复'),
                    h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: busy !== '' || !['running', 'paused', 'queued'].includes(detail.status), onClick: () => act(detail.id, 'cancel') }, '取消'))),
                h(Bar, { value: pct(detail) }),
                detail.error ? h(Err, null, detail.error) : null,
                stepList(detail),
                (detail.log ?? []).length > 0
                  ? h('div', { className: 'pc-log' }, (detail.log ?? []).slice(-40).map((line, index) => h('div', { key: index, 'data-level': line.level },
                    h('time', null, new Date(line.at).toLocaleTimeString('zh-CN', { hour12: false })),
                    h('span', null, line.level === 'ok' ? '✓' : line.level === 'error' ? '✗' : line.level === 'warn' ? '!' : '·'),
                    h('span', null, line.text))))
                  : null))
        ),

        h(Card, { title: '历史', sub: `${jobs.length} 条`, right: h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => void remote.reload() }, '刷新') },
          jobs.length === 0
            ? h(Empty, null, '流水线记录会存在本地 state.json，重启 DSH 也还在。')
            : h('div', { className: 'pc-list' },
              jobs.map((job) => h('div', {
                key: job.id, className: 'pc-item', 'data-open': openId === job.id ? '1' : '0',
                style: { cursor: 'pointer' }, onClick: () => setOpenId(job.id === openId ? '' : job.id),
              },
                h('div', { className: 'pc-item-main' },
                  h('div', { className: 'pc-item-title' },
                    job.label,
                    h(Badge, { t: JOB_TONE[job.status] ?? 'info' }, job.status),
                    h('span', { className: 'pc-mono', style: { opacity: .55, fontSize: 10 } }, job.id.slice(0, 8))),
                  h('div', { className: 'pc-item-meta' },
                    `${job.done}/${job.total} 步 · ${job.project || '—'} · ${time(job.createdAt)}${job.error ? ` · ${short(job.error, 60)}` : ''}`))))))
      )
    }

    // ───────────────────────── 论文动态 ─────────────────────────
    const SOURCE_TONE = { arxiv: 'brand', huggingface: 'ok', github: 'info', semantic: 'review' }

    function News() {
      const feed = useRemote('news/list', {})
      const [source, setSource] = useState('all')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [digest, setDigest] = useState(null)

      const items = feed.data?.items ?? []
      const sources = feed.data?.sources ?? []
      const shown = (source === 'all' ? items : items.filter((item) => item.source === source)).slice(0, 40)
      const fetched = sources.filter((row) => row.fetchedAt > 0)
      const clusterRows = (digest?.clusters ?? []).slice(0, 6).map((cluster) => ({
        label: cluster.topic.join(' / ') || '话题',
        title: cluster.items.map((item) => item.title).join(' · '),
        value: Math.min(100, cluster.size * 16),
        text: `${cluster.size} 条`,
      }))

      const refresh = async () => {
        setBusy('search'); setError('')
        try {
          await api('news/search', { source: 'all' })
          await feed.reload()
          setDigest(null)
        } catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }
      const seeds = async () => {
        setBusy('digest'); setError('')
        try {
          const view = await api('news/digest', { limit: 8 })
          setDigest(view.digest)
        } catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }

      return h('div', { className: 'pc-body' },
        h('div', { className: 'pc-kpis' },
          h('div', { className: 'pc-kpi', 'data-tone': 'info', style: { '--i': 0 } },
            h('span', { className: 'pc-kpi-label' }, '已落盘动态'),
            h('strong', null, String(items.length)),
            h('span', { className: 'pc-kpi-sub' }, fetched.length > 0 ? `${fetched.length} 个源有数据` : '还没抓过')),
          h('div', { className: 'pc-kpi', 'data-tone': 'ok', style: { '--i': 1 } },
            h('span', { className: 'pc-kpi-label' }, '最近一次'),
            h('strong', null, feed.data?.latest ? time(feed.data.latest).split(' ').slice(-1)[0] : '—'),
            h('span', { className: 'pc-kpi-sub' }, feed.data?.latest ? time(feed.data.latest) : '点右边刷新')),
          h('div', { className: 'pc-kpi', 'data-tone': 'brand', style: { '--i': 2 } },
            h('span', { className: 'pc-kpi-label' }, '聚出来的话题'),
            h('strong', null, String(digest?.clusters?.length ?? 0)),
            h('span', { className: 'pc-kpi-sub' }, digest ? `${digest.seeds.length} 个选题种子` : '还没聚簇')),
          h('div', { className: 'pc-kpi', 'data-tone': 'advisor', style: { '--i': 3 } },
            h('span', { className: 'pc-kpi-label' }, '源'),
            h('strong', null, `${sources.length}`),
            h('span', { className: 'pc-kpi-sub' }, 'arXiv / HF / GitHub / S2'))),

        h(Card, {
          title: '抓取与筛选',
          sub: '论文动态只读落盘，随时可以重新抓',
          right: h('div', { className: 'pc-chips' },
            h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy !== '', onClick: refresh },
              busy === 'search' ? h(Spinner) : h(Icon, { name: 'refresh', size: 11 }), ' 刷新全部'),
            h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: busy !== '' || items.length === 0, onClick: seeds },
              busy === 'digest' ? h(Spinner) : h(Icon, { name: 'spark', size: 11 }), ' 生成选题种子')),
        },
          h('div', { className: 'pc-chips' },
            h('button', { className: 'pc-tab', 'data-active': source === 'all' ? '1' : '0', onClick: () => setSource('all') }, `全部 ${items.length}`),
            sources.map((row) => h('button', {
              key: row.key, className: 'pc-tab', 'data-active': source === row.key ? '1' : '0',
              title: row.error || row.hint, onClick: () => setSource(row.key),
            }, `${row.label} ${items.filter((item) => item.source === row.key).length}${row.ok === false ? ' ⚠' : ''}`))),
          h('p', { className: 'pc-hint' },
            '每个源单独落盘：抓失败不会覆盖上次成功的数据，卡片上会标 ⚠ 并注明原因。抓取都在后台，不会卡住面板。'),
          error ? h(Err, null, error) : null),

        shown.length === 0
          ? h(Empty, null,
            h('p', null, items.length === 0 ? '本地还没有动态' : '这个源还没有数据'),
            h('p', { className: 'pc-hint' }, '点「刷新全部」，或在对话里说「@paper-claw 抓一下今天的论文动态」。'))
          : h('div', { className: 'pc-news' },
            shown.map((item, index) => h('a', {
              key: `${item.source}-${item.id}-${index}`, className: 'pc-news-card', href: item.url,
              target: '_blank', rel: 'noreferrer noopener', style: { '--i': index },
            },
              h('div', { className: 'pc-news-top' },
                h('span', { className: 'pc-chip', 'data-tone': SOURCE_TONE[item.source] ?? 'brand' }, item.sourceLabel),
                item.published ? h('span', { className: 'pc-news-date' }, item.published) : null,
                item.extra ? h('span', { className: 'pc-news-extra' }, item.extra) : null),
              h('strong', { className: 'pc-news-title' }, item.title),
              item.summary ? h('p', { className: 'pc-news-abs' }, item.summary) : null,
              (item.tags ?? []).length > 0
                ? h('div', { className: 'pc-news-tags' }, item.tags.slice(0, 4).map((tag, tagIndex) => h('span', { key: tagIndex, className: 'pc-chip' }, tag)))
                : null))),

        digest
          ? h('div', { className: 'pc-grid' },
            h(Card, { title: '话题聚簇', sub: `${digest.clusters.length} 簇 · ${digest.total} 条`, style: { alignSelf: 'start' } },
              clusterRows.length > 0 ? h(Bars, { rows: clusterRows }) : h(Empty, null, '数据太少，先多抓几个源')),
            h(Card, { title: '可立项的种子', sub: `${digest.seeds.length} 条`, style: { alignSelf: 'start' } },
              digest.seeds.length === 0
                ? h(Empty, null, '还没有种子，先多抓一点动态')
                : h('div', { className: 'pc-list' },
                  digest.seeds.map((seed) => h('div', { key: seed.id, className: 'pc-item' },
                    h('div', { className: 'pc-item-main' },
                      h('div', { className: 'pc-item-title' }, seed.title),
                      h('div', { className: 'pc-item-meta' }, seed.why),
                      h('p', { className: 'pc-seed-shape' }, seed.shape),
                      h('div', { className: 'pc-chips' },
                        seed.sources.map((label, index) => h('span', { key: index, className: 'pc-chip' }, label)),
                        h('span', { className: 'pc-chip', 'data-tone': 'ok' }, `${seed.citations.length} 条依据`))))))))
          : null)
    }

    // ───────────────────────── 自动研究 ─────────────────────────
    const LANE_MARK = { running: '▶', done: '✓', error: '✗', idle: '·' }
    const RUN_TONE = { running: 'info', paused: 'warn', done: 'ok', error: 'bad', cancelled: 'warn', interrupted: 'warn' }

    function AutoResearch({ candidates, templates }) {
      const remote = useRemote('autoresearch/list', {})
      const [projectPath, setProjectPath] = useState('')
      const [goal, setGoal] = useState('')
      const [rounds, setRounds] = useState('2')
      const [template, setTemplate] = useState('full')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')

      const runs = remote.data?.runs ?? []
      const run = runs.find((item) => ['running', 'paused'].includes(item.status)) ?? runs[0] ?? null
      const live = Boolean(run && ['running', 'paused'].includes(run.status))

      useEffect(() => {
        if (!live) return undefined
        const timer = setInterval(() => { void remote.reload() }, 2500)
        return () => clearInterval(timer)
      }, [live, run?.id, remote.reload])

      useEffect(() => {
        if (projectPath.length === 0 && candidates.length > 0) setProjectPath(candidates[0])
      }, [candidates.join('|')])

      const start = async () => {
        setBusy('start'); setError('')
        try {
          await api('autoresearch/start', { projectPath, goal, rounds: Number(rounds) || 2, template })
          await remote.reload()
        } catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }
      const act = async (action) => {
        if (!run) return
        setBusy(action); setError('')
        try { await api('autoresearch/act', { id: run.id, action }); await remote.reload() }
        catch (problem) { setError(problem.message ?? String(problem)) } finally { setBusy('') }
      }

      const pct = run && run.rounds > 0 ? Math.round(((run.round - (run.status === 'running' ? 0.4 : 0)) / run.rounds) * 100) : 0

      return h(Card, {
        title: '自动研究',
        sub: '导师 / 研究生 / 审稿人 / 画图 四个角色在后台接力，一轮跑完自动接下一轮',
        right: run ? h(Badge, { t: RUN_TONE[run.status] ?? 'info' }, `${run.status} · 第 ${run.round}/${run.rounds} 轮`) : h(Badge, { t: 'warn' }, '未启动'),
        style: { alignSelf: 'start' },
      },
        h('div', { className: 'pc-auto' },
          h('div', { className: 'pc-auto-ring' },
            h(Ring, { value: pct, size: 96, sub: run ? `${run.round}/${run.rounds}` : '—', tone: run && run.status === 'error' ? 'bad' : 'brand' }),
            run ? h('div', { className: 'pc-auto-ring-meta' },
              h('strong', null, run.templateLabel),
              h('span', null, `${run.doneSteps}/${run.totalSteps || '?'} 步`),
              h('span', null, run.durationMs ? dur(run.durationMs) : '进行中')) : null),
          h('div', { className: 'pc-lanes' },
            (run?.lanes ?? (remote.data?.roles ?? []).map((role) => ({ ...role, state: 'idle', done: 0 }))).map((lane, index) =>
              h('div', { key: lane.role, className: 'pc-lane', 'data-state': lane.state, style: { '--i': index } },
                h('span', { className: 'pc-lane-mark' }, LANE_MARK[lane.state] ?? '·'),
                h('div', { className: 'pc-lane-body' },
                  h('div', { className: 'pc-lane-title' }, lane.label,
                    h('span', { className: 'pc-mono', style: { opacity: .5, fontSize: 10 } }, lane.role)),
                  h('div', { className: 'pc-lane-meta' },
                    lane.state === 'running'
                      ? `正在做「${lane.current || '…'}」${lane.model ? ` · ${lane.model}` : ''}`
                      : lane.state === 'done' ? `完成 ${lane.done} 步` : lane.state === 'error' ? '这一步出错' : lane.hint)),
                h('span', { className: 'pc-lane-dot' }))))),

        h('div', { className: 'pc-role-form' },
          h(Field, { label: '论文项目目录', hint: '每一轮的产出都写进 <项目>/paper-claw-pipeline/' },
            h('div', { className: 'pc-role-grid' },
              h('select', { className: 'pc-select', value: candidates.includes(projectPath) ? projectPath : '', onChange: (event) => setProjectPath(event.target.value || projectPath) },
                h('option', { value: '' }, candidates.length > 0 ? '选择项目…' : '（先去「论文进度」登记）'),
                candidates.map((path) => h('option', { key: path, value: path }, short(path, 44)))),
              h('input', { className: 'pc-input', value: projectPath, placeholder: 'D:\\papers\\my-paper', onChange: (event) => setProjectPath(event.target.value) }))),
          h('div', { className: 'pc-role-grid' },
            h(Field, { label: '轮次' },
              h('select', { className: 'pc-select', value: rounds, onChange: (event) => setRounds(event.target.value) },
                ['1', '2', '3', '4'].map((value) => h('option', { key: value, value }, `${value} 轮`)))),
            h(Field, { label: '每轮用哪条流水线' },
              h('select', { className: 'pc-select', value: template, onChange: (event) => setTemplate(event.target.value) },
                templates.map((item) => h('option', { key: item.key, value: item.key }, `${item.label} · ${item.steps.length} 步`))))),
          h(Field, { label: '目标（建议写清）' },
            h('textarea', { className: 'pc-input', rows: 2, value: goal, placeholder: '例如：把 KV cache 压缩这条线推到能投 workshop 的程度，第 2 轮专门补消融', onChange: (event) => setGoal(event.target.value) })),
          h('div', { className: 'pc-row-between' },
            h('button', { className: 'pc-btn', 'data-kind': 'primary', disabled: busy !== '' || live || projectPath.trim().length === 0, onClick: start },
              busy === 'start' ? h(Spinner) : h(Icon, { name: 'spark', size: 11 }), ' 交给编队自动研究'),
            h('div', { className: 'pc-chips' },
              h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: !run || busy !== '' || run.status !== 'running', onClick: () => act('pause') }, '暂停'),
              h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: !run || busy !== '' || run.status !== 'paused', onClick: () => act('resume') }, '恢复'),
              h('button', { className: 'pc-btn', 'data-kind': 'ghost', disabled: !run || busy !== '' || !live, onClick: () => act('cancel') }, '取消'))),
          h('p', { className: 'pc-hint' }, '在对话里 @paper-claw 说「自动研究：<目标>」也会直接开跑，模型调的是同一套引擎；面板这里看到的就是它的实时状态。'),
          error ? h(Err, null, error) : null,
          run && (run.log ?? []).length > 0
            ? h('div', { className: 'pc-log' }, run.log.slice(-8).map((line, index) => h('div', { key: index, 'data-level': line.level },
              h('time', null, new Date(line.at).toLocaleTimeString('zh-CN', { hour12: false })),
              h('span', null, line.level === 'ok' ? '✓' : line.level === 'error' ? '✗' : line.level === 'warn' ? '!' : '·'),
              h('span', null, line.text))))
            : null))
    }

    // ───────────────────────── shell ─────────────────────────
    const TABS = [
      { key: 'overview', label: '概览', icon: 'grid' },
      { key: 'models', label: '模型编队', icon: 'desk' },
      { key: 'knowledge', label: '知识库', icon: 'book' },
      { key: 'pipeline', label: '流水线', icon: 'play' },
      { key: 'news', label: '论文动态', icon: 'doc' },
      { key: 'studio', label: '导师工作台', icon: 'claw' },
      { key: 'progress', label: '论文进度', icon: 'chart' },
      { key: 'settings', label: '设置', icon: 'gear' },
    ]

    function Panel(props) {
      const { t } = props
      const [tab, setTab] = useState(props.initialTab ?? 'overview')
      const [busy, setBusy] = useState('')
      const status = useRemote('status', {})
      const models = useRemote('models/state', {})
      const progress = useRemote('progress', {})
      const runs = useRemote('run/list', {})
      const timeline = useRemote('timeline', { limit: 20 })

      const reloadAll = useCallback(() => {
        void status.reload()
        void models.reload()
        void progress.reload()
        void runs.reload()
        void timeline.reload()
      }, [status.reload, models.reload, progress.reload, runs.reload, timeline.reload])

      useEffect(() => {
        const timer = setInterval(() => { void runs.reload(); void status.reload() }, 8000)
        return () => clearInterval(timer)
      }, [runs.reload, status.reload])

      const addRoot = async (root) => {
        setBusy('add')
        try {
          await api('roots/add', { roots: [root] })
          await progress.reload()
        } finally {
          setBusy('')
        }
      }
      const removeRoot = async (root) => {
        await api('roots/remove', { root })
        await progress.reload()
      }
      const discover = async () => {
        setBusy('discover')
        try {
          return await api('discover', {})
        } finally {
          setBusy('')
        }
      }

      const projects = progress.data?.projects ?? []
      const events = timeline.data?.events ?? []

      return h('div', { className: 'pc-root' },
        h('div', { className: 'pc-head' },
          h('div', { className: 'pc-hero' },
            h('span', { className: 'pc-logo' }, h(Logo, { size: 22 })),
            h('div', { className: 'pc-hero-text' },
              h('h2', null, t('title'), h('span', { className: 'pc-ver' }, 'v' + (status.data?.version ?? '1.1.0'))),
              h('p', null, t('subtitle')))),
          h('div', { className: 'pc-hero-meta' },
            h('span', { className: 'pc-live' }, '运行中'),
            h('span', { className: 'pc-badge', 'data-tone': models.data?.health?.complete ? 'ok' : 'warn' },
              '编队 ', `${models.data?.health?.ready ?? 0}/${models.data?.health?.total ?? 0}`),
            h('span', { className: 'pc-badge', 'data-tone': status.data?.skills?.total ? 'info' : 'warn' },
              '技能 ', String(status.data?.skills?.total ?? 0)),
            h('span', { className: 'pc-badge', 'data-tone': status.data?.server?.up ? 'ok' : 'warn' },
              '服务 ', status.data?.server?.up ? '在线' : '离线'),
            h('span', { className: 'pc-badge' }, '工具 ', String(status.data?.tools?.length ?? 9)))),
        h('div', { className: 'pc-tabstrip' },
          h('div', { className: 'pc-tabs' }, TABS.map((item) => h('button', {
            key: item.key, className: 'pc-tab', 'data-active': tab === item.key ? '1' : '0', onClick: () => setTab(item.key),
          }, h(Icon, { name: item.icon, size: 13 }), item.label)))),
        status.error ? h(Err, null, `面板路由不可用：${status.error}（重启 DSH 让新版本插件加载）`) : null,
        tab === 'overview' ? h(Overview, { status: status.data, models: models.data, timeline: events, reloadAll, t }) : null,
        tab === 'models' ? h(ModelsPanel, { models: models.data, reload: models.reload, t }) : null,
        tab === 'knowledge' ? h(Knowledge, { t }) : null,
        tab === 'pipeline' ? h(Pipeline, { t }) : null,
        tab === 'news' ? h(News, {}) : null,
        tab === 'studio' ? h(Studio, {
          status: status.data, projects, models: models.data, runs: runs.data?.runs ?? [],
          refreshRuns: runs.reload, reloadAll, t,
        }) : null,
        tab === 'progress' ? h(Progress, { progress: progress.data, addRoot, removeRoot, discover, busy, t }) : null,
        tab === 'settings' ? h(Settings, { status: status.data, t }) : null
      )
    }

    /** Settings slot renders the same console so there is one source of truth. */
    const SettingsPanel = (props) => h(Panel, props)

    /** One compact renderer for every tool the plugin registers. */
    function ToolCard(props) {
      const name = props?.call?.name ?? props?.name ?? ''
      const value = props?.call?.result ?? props?.result ?? null
      const [open, setOpen] = useState(false)
      const summary = useMemo(() => {
        if (!value || typeof value !== 'object') return String(value ?? '')
        return value.rendered ? String(value.rendered).slice(0, 400) : short(JSON.stringify(value), 400)
      }, [value])
      return h('div', { className: 'pc-card', style: { marginTop: 6 } },
        h('div', { className: 'pc-row-between' },
          h('h3', null, h('span', { className: 'pc-mono' }, name)),
          h('button', { className: 'pc-btn', 'data-kind': 'ghost', onClick: () => setOpen(!open) }, open ? '收起' : '展开')),
        h('pre', { className: 'pc-pre' }, open ? JSON.stringify(value, null, 2) : summary))
    }

    // English chrome: only visible labels are translated; anything else falls
    // back to the Chinese string so a partial dictionary never renders a key.
    const en = {
      ...zh,
      title: 'paper-claw console',
      subtitle: 'Multi-model research team: advisor plans, worker executes, image role draws, bundled skills built in',
      tabOverview: 'Overview',
      tabModels: 'Model team',
      tabKnowledge: 'Knowledge',
      tabStudio: 'Advisor desk',
      tabProgress: 'Paper progress',
      tabSettings: 'Settings',
      section: 'paper-claw',
      save: 'Save',
      saving: 'Saving…',
      test: 'Test',
      testing: 'Testing…',
      refresh: 'Refresh',
      loading: 'Loading…',
      add: 'Add',
      remove: 'Remove',
      close: 'Close',
    }

    return {
      name: 'paper-claw',
      inject: ['slots', 'locale'],
      apply(ctx) {
        // Locale must be registered before bind(), and a missing namespace must
        // never take the whole panel down.
        ctx.effect(() => ctx.locale.register('paperclaw', { zh, en }))
        const t = (() => {
          try {
            return ctx.locale.bind('paperclaw')
          } catch {
            return (key) => zh[key] ?? key
          }
        })()
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.pluginCss = 'paper-claw'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        })

        const register = (slotName, options, Component) =>
          ctx.slots.inject(slotName, () =>
            ctx.slots.register({ name: slotName, locale: 'paperclaw', ...options }, (props) => h(Component, { ...props, t })))

        register('settings.section', { id: 'paper-claw', order: 128, label: () => t('section') }, SettingsPanel)

        const toolNames = [
          'paper_claw_status', 'paper_claw_skills', 'paper_claw_skill', 'paper_claw_progress',
          'paper_claw_knowledge', 'paper_claw_advisor', 'paper_claw_image', 'paper_claw_ask', 'paper_claw_launch',
        ]
        for (const toolName of toolNames) register('tool.call.toolview', { key: toolName }, ToolCard)

        register('conversation.session.header.actions', { id: 'paper-claw-panel', order: 25 }, () =>
          h('button', {
            className: 'pc-headbtn',
            onClick: () => ctx.get('sidebarRight')?.openTab('paper-claw'),
            title: t('subtitle'),
          }, h(Mark, { size: 13 }), '论文编队'))

        ctx.inject(['sidebarRightTabs', 'sidebarRight'], (scope) => {
          scope.effect(() =>
            scope.get('sidebarRightTabs').register({
              id: 'paper-claw',
              kind: 'paper-claw',
              title: () => t('title'),
              keepMounted: true,
              guide: [{
                id: 'paper-claw-console',
                order: 41,
                title: () => t('title'),
                description: () => t('subtitle'),
                icon: Mark,
              }],
            }))
          scope.slots.inject('sidebar.right.pane.tab', () =>
            scope.slots.register(
              { name: 'sidebar.right.pane.tab', key: 'paper-claw', locale: 'paperclaw' },
              (props) => h(Panel, { ...props, t })))
          // The chip in the sidebar-right tab strip: shipped mark + panel name.
          scope.slots.inject('sidebar.right.pane.tab.title', () =>
            scope.slots.register(
              { name: 'sidebar.right.pane.tab.title', key: 'paper-claw' },
              () => h('span', { className: 'pc-tabchip' }, h(Mark, { size: 13 }), h('span', null, t('title')))))
        })
      },
    }
  },
})
