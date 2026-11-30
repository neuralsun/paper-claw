/**
 * Paper-writing progress for the panel.
 *
 * It scans each watched project directory (depth-limited, symlink-free) for
 * LaTeX/PDF/bibliography/review artifacts and turns them into a small milestone
 * checklist. Nothing is written and no tool is executed: a missing file is
 * simply a milestone that has not happened yet.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

const MAX_PROJECTS = 40

/** Filenames that mark a real paper root rather than an include fragment. */
const STRONG_FILE = /^(main|paper|manuscript|thesis|article|draft|report)\.(tex|pdf|typ|md)$/

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.venv',
  'venv',
  '__pycache__',
  'dist',
  'build',
  '.next',
  '.cache',
  '.idea',
  '.vscode',
  'site-packages',
])

const MAX_DEPTH = 4
const MAX_FILES = 4000

const MILESTONES = [
  { id: 'outline', label: '大纲/结构', weight: 10 },
  { id: 'draft', label: '章节草稿', weight: 30 },
  { id: 'figures', label: '图表', weight: 15 },
  { id: 'citations', label: '参考文献', weight: 10 },
  { id: 'compiled', label: '编译出 PDF', weight: 20 },
  { id: 'review', label: '评审记录', weight: 10 },
  { id: 'rebuttal', label: 'Rebuttal', weight: 5 },
]

function walk(dir, depth, sink) {
  if (depth > MAX_DEPTH || sink.length > MAX_FILES) return
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (sink.length > MAX_FILES) return
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      walk(join(dir, entry.name), depth + 1, sink)
      continue
    }
    if (!entry.isFile()) continue
    const path = join(dir, entry.name)
    let info
    try {
      info = statSync(path)
    } catch {
      continue
    }
    sink.push({ path, name: entry.name, size: info.size, mtime: info.mtimeMs })
  }
}

function readHead(path, bytes = 400_000) {
  try {
    const text = readFileSync(path, 'utf8')
    return text.length > bytes ? text.slice(0, bytes) : text
  } catch {
    return ''
  }
}

function countMatches(text, pattern) {
  const found = text.match(pattern)
  return found ? found.length : 0
}

/** Estimate the paper state of one project directory. */
export function scanProject(dir) {
  const files = []
  walk(dir, 0, files)
  const texFiles = files.filter((file) => file.name.endsWith('.tex'))
  const bibFiles = files.filter((file) => file.name.endsWith('.bib'))
  const pdfFiles = files.filter((file) => file.name.toLowerCase().endsWith('.pdf'))
  const mdFiles = files.filter((file) => file.name.toLowerCase().endsWith('.md'))
  const figureFiles = files.filter((file) => /\.(png|jpe?g|svg|pdf)$/i.test(file.name) && /(fig|figure|image|plot)/i.test(relative(dir, file.path)))

  let sections = 0
  let words = 0
  let graphics = 0
  let cites = 0
  let texChars = 0
  for (const file of texFiles.slice(0, 60)) {
    const text = readHead(file.path)
    if (text.length === 0) continue
    texChars += text.length
    sections += countMatches(text, /\\section\*?\{/g)
    graphics += countMatches(text, /\\includegraphics(\[[^\]]*\])?\{/g)
    cites += countMatches(text, /\\cite[a-z]*\{/g)
    words += countMatches(text, /[A-Za-z][A-Za-z'-]+/g)
  }
  let bibEntries = 0
  for (const file of bibFiles.slice(0, 20)) {
    bibEntries += countMatches(readHead(file.path), /^\s*@[A-Za-z]+\s*[{(]/gm)
  }

  const nameLower = (value) => value.toLowerCase()
  const hasOutline = mdFiles.some((file) => /outline|提纲/.test(nameLower(file.name))) || files.some((file) => /(^|[\\/])sections?[\\/]/.test(file.path))
  const hasReview = files.some((file) => /review|评审|审稿/.test(nameLower(file.name)) && /\.(md|txt|json)$/.test(nameLower(file.name)))
  const hasRebuttal = files.some((file) => /rebuttal|reponse|答复/.test(nameLower(file.name)))
  const tracker = files.find((file) => /^(tasks|research_brief|experiment_plan)\.json$/.test(file.name))
  const latestPdf = pdfFiles.sort((a, b) => b.mtime - a.mtime)[0]
  const latestMtime = files.reduce((max, file) => (file.mtime > max ? file.mtime : max), 0)
  const sectionsDir = files.filter((file) => file.name.endsWith('.tex') && /[\\/]sections?[\\/]/.test(file.path)).length

  const done = {
    outline: hasOutline || sections >= 1,
    draft: sections >= 3 || words > 800 || sectionsDir >= 3,
    figures: graphics >= 1 || figureFiles.length >= 1,
    citations: bibEntries >= 10 || cites >= 10,
    compiled: Boolean(latestPdf),
    review: hasReview,
    rebuttal: hasRebuttal,
  }

  let progress = 0
  const milestones = MILESTONES.map((milestone) => {
    const ok = Boolean(done[milestone.id])
    if (ok) progress += milestone.weight
    return { ...milestone, done: ok }
  })

  const detail = {
    sections,
    words,
    figures: Math.max(graphics, figureFiles.length),
    bibEntries,
    cites,
    texFiles: texFiles.length,
    pdfFiles: pdfFiles.length,
    mdFiles: mdFiles.length,
    files: files.length,
    texKb: Math.round(texChars / 1024),
  }

  const latest = files.reduce((best, file) => (best === null || file.mtime > best.mtime ? file : best), null)
  const reviews = files.filter((file) => /review|评审|审稿|修改意见/.test(nameLower(file.name)) && /\.(md|txt|json)$/.test(nameLower(file.name))).length

  return {
    name: basename(dir),
    path: dir,
    progress,
    milestones,
    detail,
    pdf: latestPdf ? { name: basename(latestPdf.path), size: latestPdf.size, mtime: latestPdf.mtime } : null,
    tracker: tracker ? basename(tracker.path) : null,
    reviews,
    activity: latest
      ? { file: relative(dir, latest.path), at: latest.mtime }
      : null,
    updatedAt: latestMtime,
  }
}

/**
 * Scan watched roots. Each root may itself be a project or a container of
 * projects; a root with its own `.tex`/`.bib` files is treated as a project.
 */
export function scanRoots(roots) {
  const out = []
  for (const raw of roots) {
    const root = String(raw ?? '').trim()
    if (root.length === 0) continue
    if (!existsSync(root)) {
      out.push({ root, exists: false, projects: [] })
      continue
    }
    const found = new Map()
    const add = (dir) => {
      const key = dir.toLowerCase()
      if (found.has(key)) return
      found.set(key, scanProject(dir))
    }
    // A root is either a project, a container of projects, or a container of
    // containers (prodect/Experiment/paper). Only direct children are tested:
    // a recursive walk would label every parent of a project a project.
    // Bounded depth-first walk: a directory that looks like a project is added
    // and not descended into, so paper/sections or paper/figures never show up as
    // separate projects, while prodect/Experiment/<name>/paper still is found.
    const visit = (dir, depth) => {
      if (depth > MAX_DEPTH || found.size >= MAX_PROJECTS) return
      if (looksLikeProject(dir)) {
        add(dir)
        return
      }
      for (const child of childDirs(dir)) visit(child, depth + 1)
    }
    visit(root, 0)
    const projects = [...found.values()].sort((a, b) => b.updatedAt - a.updatedAt)
    out.push({ root, exists: true, projects })
  }
  return out
}

/** Immediate subdirectories worth scanning. */
function childDirs(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name))
      .map((entry) => join(dir, entry.name))
  } catch {
    return []
  }
}

/** Suggested roots when the user has not added any: paper-claw workspaces. */
export function defaultRoots(config, paperClawRoot, envWorkspace) {
  const list = []
  if (Array.isArray(config.projectRoots)) list.push(...config.projectRoots)
  if (typeof envWorkspace === 'string' && envWorkspace.length > 0) list.push(envWorkspace)
  if (paperClawRoot) {
    for (const name of ['workspace', 'projects', 'Workspace']) list.push(join(paperClawRoot, name))
  }
  return [...new Set(list.filter((root) => typeof root === 'string' && root.length > 0))]
}

/**
 * Metadata-only project directory test: a directory qualifies when it directly
 * holds a `.tex` or `.bib` file. Cheap because it never reads file contents.
 */
export function looksLikeProject(dir) {
  try {
    const entries = readdirSync(dir, { withFileTypes: true })
    let tex = 0
    let bib = 0
    let pdf = 0
    let strong = 0
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const lower = entry.name.toLowerCase()
      if (STRONG_FILE.test(lower)) strong += 1
      if (lower.endsWith('.tex')) tex += 1
      else if (lower.endsWith('.bib')) bib += 1
      else if (lower.endsWith('.pdf')) pdf += 1
    }
    if (tex + bib === 0) return null
    // A folder of LaTeX fragments (runs/numbers_v2_smoke.tex, research/v31/tables_main.tex)
    // is not a paper: require a main file, a bibliography, or a compiled pair.
    const qualifies = strong > 0 || bib > 0 || (tex >= 2 && pdf >= 1)
    return qualifies ? { tex, bib, pdf } : null
  } catch {
    return null
  }
}

/**
 * Find project directories under a set of base directories.
 *
 * Discovery is deliberately shallow (≤4 levels) and metadata-only, so it can run
 * on every panel refresh without walking gigabytes of experiment output.
 *
 * @returns `{ bases, candidates, scanned }` where each candidate is
 * `{ path, name, tex, bib, pdf }`.
 */
export function discoverProjects(bases, options = {}) {
  const maxDepth = Math.min(Math.max(Number(options.maxDepth) || 3, 1), 5)
  const limit = Math.min(Math.max(Number(options.limit) || 24, 1), 100)
  const candidates = []
  const seen = new Set()
  let scanned = 0

  const visit = (dir, depth) => {
    if (depth > maxDepth || candidates.length >= limit) return
    scanned += 1
    const hit = looksLikeProject(dir)
    if (hit) {
      const key = dir.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        candidates.push({ path: dir, name: basename(dir), ...hit })
      }
      return
    }
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (candidates.length >= limit) return
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      visit(join(dir, entry.name), depth + 1)
    }
  }

  for (const raw of bases) {
    const base = String(raw ?? '').trim()
    if (base.length === 0 || !existsSync(base)) continue
    visit(base, 0)
  }
  candidates.sort((a, b) => a.path.localeCompare(b.path))
  return { bases: [...new Set(bases.filter(Boolean))], candidates, scanned }
}
