/** Offline integration: library discovery, search, DSH registration and resources. */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tempRoot = join(root, 'test', 'tmp')
mkdirSync(tempRoot, { recursive: true })
const work = mkdtempSync(join(tempRoot, 'ei-skill-'))
assert.ok(!relative(tempRoot, work).startsWith('..') && !isAbsolute(relative(tempRoot, work)))
process.env.DSH_HOME = join(work, 'dsh')
process.env.PAPER_CLAW_STATE_DIR = join(work, 'state')
globalThis.fetch = async () => { throw new Error('Network is forbidden in this test') }

try {
  const { loadSkills, findSkill } = await import('../lib/skills.js')
  const { searchSkills, readSkill } = await import('../lib/knowledge.js')
  const { createSkillsProvider } = await import('../lib/skills-provider.js')
  const { syncSkillLinks, clearSkillLinks } = await import('../lib/skill-links.js')
  const manifest = JSON.parse(readFileSync(join(root, 'skiil-my', 'skills.json'), 'utf8'))
  assert.equal(manifest.repoRoot, 'skiil-my')
  assert.equal(manifest.env.PAPER_CLAW_USER_SKILLS_DIR, './skiil-my/library')
  assert.ok(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).files.includes('skiil-my/'))
  const catalog = loadSkills(root)
  assert.equal(catalog.total, manifest.counts.total)
  const skill = findSkill(catalog.skills, 'ei-conference-paper')
  assert.ok(skill)
  assert.equal(skill.origin, 'library')
  assert.equal(skill.displayName, 'EI会议论文与返修')
  assert.equal(relative(root, skill.path).replaceAll('\\', '/'), 'skiil-my/library/ei-conference-paper/SKILL.md')
  assert.ok(searchSkills(root, 'EI会议返修', { limit: 10 }).skills.some(row => row.name === skill.name))
  assert.ok(readSkill(root, skill.name).content.includes('references/experiments.md'))
  for (const [, resource] of skill.body.matchAll(/\]\(([^)]+)\)/g)) {
    assert.ok(existsSync(join(dirname(skill.path), resource)), resource)
  }
  const provider = createSkillsProvider(() => ({ exposeSkills: true, skillRank: 600, installDir: root }))({})
  const candidates = await provider.list({})
  const candidate = candidates.candidates.find(row => row.name === skill.name)
  assert.ok(candidate?.invocation.userInvocable)
  assert.ok((await provider.get(candidate, {})).content.includes('基础指标＋派生联合指标'))
  const links = syncSkillLinks({ installDir: root })
  assert.ok(links.ok)
  const linked = join(process.env.DSH_HOME, 'skills', skill.name)
  assert.equal(realpathSync(linked), realpathSync(dirname(skill.path)))
  assert.ok(existsSync(join(linked, 'references', 'experiments.md')))
  assert.ok(existsSync(join(linked, 'assets', 'revision-matrix.csv')))
  // An existing installation must recover when a renamed directory leaves a dangling link.
  const previousTarget = join(work, 'previous-library', skill.name)
  mkdirSync(previousTarget, { recursive: true })
  rmSync(linked, { force: true })
  symlinkSync(previousTarget, linked, 'junction')
  const linkManifestPath = join(process.env.DSH_HOME, 'skills', '.paper-claw-skills.json')
  const previousManifest = JSON.parse(readFileSync(linkManifestPath, 'utf8'))
  previousManifest.entries[skill.name] = previousTarget
  writeFileSync(linkManifestPath, JSON.stringify(previousManifest), 'utf8')
  rmdirSync(previousTarget)
  assert.equal(existsSync(linked), false)
  assert.ok(syncSkillLinks({ installDir: root }).ok)
  assert.equal(realpathSync(linked), realpathSync(dirname(skill.path)))
  assert.ok(existsSync(join(linked, 'references', 'experiments.md')))
  clearSkillLinks()
  console.log('EI skill OK — manifest · search · provider · resource links · directory rename recovery · isolated DSH discovery; no model calls')
} finally {
  const rel = relative(tempRoot, work)
  assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel))
  rmSync(work, { recursive: true, force: true })
}
