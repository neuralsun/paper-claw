// Create the DSH skill link farm now, without restarting the harness.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { syncSkillLinks } from '../lib/skill-links.js'

const summary = syncSkillLinks(
  { installDir: process.env.PAPER_CLAW_ROOT ?? join(homedir(), "paper-claw") },
  { info() {}, warn: (...args) => console.log('[warn]', ...args) },
)
console.log(JSON.stringify(summary, null, 2))
