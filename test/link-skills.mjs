// Create the DSH skill link farm now, without restarting the harness.
import { syncSkillLinks } from '../lib/skill-links.js'

const summary = syncSkillLinks(
  { installDir: 'B:\\桌面\\RAE\\paper_工具\\dr-claw-离线版' },
  { info() {}, warn: (...args) => console.log('[warn]', ...args) },
)
console.log(JSON.stringify(summary, null, 2))
