/**
 * Exposes paper-claw's packaged skills to DSH's skill registry.
 *
 * The provider is dynamic: every `list()` re-reads the manifest through the
 * short-lived cache in skills.js, so replacing the paper-claw package or editing a
 * SKILL.md is reflected without restarting DSH. Loading a skill through the
 * registry is counted in the plugin's usage state, which is what the panel's
 * "是否在用" block reports.
 */
import { resolveRoot } from './config.js'
import { loadSkills, renderSkillContent } from './skills.js'
import { recordSkillUse } from './state.js'

const PROVIDER_NAME = 'paper-claw'

/**
 * Build the registry provider factory.
 * @param getConfig returns the current effective config (panel edits included).
 * @param logger optional Cordis logger for warnings.
 */
export function createSkillsProvider(getConfig, logger) {
  return function provider(control) {
    return {
      name: PROVIDER_NAME,
      async list(options) {
        if (options?.signal?.aborted) throw options.signal.reason
        const config = getConfig()
        if (!config.exposeSkills) return { candidates: [], complete: true }
        const root = resolveRoot(config)
        if (!root) {
          logger?.warn?.('paper-claw 目录未找到：技能未注册。在面板里填写安装目录，或设环境变量 PAPER_CLAW_HOME。')
          return { candidates: [], complete: false }
        }
        const { skills } = loadSkills(root)
        const candidates = skills.map((skill) => ({
          name: skill.name,
          description: skill.description,
          source: 'paper-claw',
          provider: PROVIDER_NAME,
          rank: config.skillRank,
          invocation: { modelInvocable: true, userInvocable: true },
          ...(skill.path ? { path: skill.path } : {}),
        }))
        return { candidates, complete: true }
      },
      async get(candidate, options) {
        if (options?.signal?.aborted) throw options.signal.reason
        const config = getConfig()
        const root = resolveRoot(config)
        const { skills } = loadSkills(root)
        const skill = skills.find((item) => item.name === candidate.name)
        if (!skill) throw new Error(`paper-claw skill "${candidate.name}" is no longer available`)
        try {
          recordSkillUse(skill.name)
        } catch {
          /* usage counters are best-effort */
        }
        return {
          name: skill.name,
          description: skill.description,
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'paper-claw',
          provider: PROVIDER_NAME,
          ...(skill.path ? { path: skill.path } : {}),
          content: renderSkillContent(skill, root),
        }
      },
    }
  }
}
