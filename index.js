/**
 * paper-claw — paper-claw（本地 AI 科研助手）的 DeepSeek Harness 接入插件。
 *
 * 三层能力：
 *  1. SKILL.md 技能注册成 DSH 原生技能（技能目录 / `/名字`）。
 *  2. 9 个工具：status / skills / skill / progress / knowledge / advisor / image / ask / launch。
 *  3. 多模型编队：导师(GPT) / 研究生(DeepSeek) / 审稿人 / 画图，角色与 provider/URL/Key 全可热换，缺模型自动降级。
 *  3. 可视化面板：DSH 设置页的「paper-claw」段 + 右侧栏「paper-claw」标签页，
 *     用来配置模型与应用 API、查看是否真的在用、看论文写作进度。
 *
 * 配置来源：profile 的 cordis.patch.yml（基础）+ 面板保存的覆盖项
 * （`~/.dsh/paper-claw/state.json`）。面板改动即时生效，无需重启。
 */
import { readFileSync } from 'node:fs'
import { hasSkillManifest, normalizeConfig, resolveRoot } from './lib/config.js'
import { readModels } from './lib/models.js'
import { createAutoResearch } from './lib/autoresearch.js'
import { createPipelineEngine } from './lib/pipeline.js'
import { registerRoutes } from './lib/routes.js'
import { effectiveConfig } from './lib/settings.js'
import { syncSkillLinks } from './lib/skill-links.js'
import { createSkillsProvider } from './lib/skills-provider.js'
import { loadSkills } from './lib/skills.js'
import { loadState, markLoaded } from './lib/state.js'
import { createTools } from './lib/tools.js'

/** Stable Loader identity (matches the id used in cordis.patch.yml). */
export const name = 'paper-claw'

/** Tools are mandatory; the skill registry and connection service are optional. */
export const inject = ['tools']

/** Reported by the panel so a stale build is visible at a glance. */
export const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version

/**
 * Mount the paper-claw bridge.
 * @param ctx agent-scoped Cordis context exposing `tools`.
 * @param rawConfig loader config from the profile patch.
 */
export function apply(ctx, rawConfig) {
  const holder = { loaderConfig: rawConfig ?? {}, state: loadState() }
  const getRuntime = () => effectiveConfig(holder.loaderConfig, holder.state)
  const getConfig = () => getRuntime().config

  markLoaded(VERSION)

  // The pipeline engine drives the bound role models directly, so the 科研流水线
  // works with only this plugin installed: no paper-claw window, no agent endpoint.
  const pipeline = createPipelineEngine({
    getConfig,
    getDocument: () => readModels({}),
    logger: ctx.logger,
  })
  try {
    const interrupted = pipeline.reconcile()
    if (interrupted > 0) ctx.logger?.info?.(`paper-claw: ${interrupted} 条流水线因重启标记为中断`)
  } catch (error) {
    ctx.logger?.warn?.(`paper-claw: 流水线状态恢复失败：${error?.message ?? error}`)
  }

  // 自动研究：四个角色按轮次接力，每一轮都是一条真实流水线任务。
  const autoresearch = createAutoResearch({ pipeline, logger: ctx.logger })
  try {
    const orphaned = autoresearch.reconcile()
    if (orphaned > 0) ctx.logger?.info?.(`paper-claw: ${orphaned} 次自动研究因重启标记为中断`)
  } catch (error) {
    ctx.logger?.warn?.(`paper-claw: 自动研究状态恢复失败：${error?.message ?? error}`)
  }

  for (const tool of createTools(getConfig, { pipeline, autoresearch })) ctx.tools.register(tool)

  const provider = createSkillsProvider(getConfig, ctx.logger)
  if (typeof ctx.inject === 'function') ctx.inject(['skills'], (scoped) => scoped.skills.registerProvider(provider))
  else if (typeof ctx.get === 'function' && ctx.get('skills')) ctx.skills.registerProvider(provider)

  // The harness discovers skills from `<DSH_HOME>/skills` and watches that root,
  // which works in every composition. Keep one link per packaged skill there so
  // the bundled paper-claw skills show up in the catalog and `/名字` invocation.
  try {
    const links = syncSkillLinks(getConfig(), ctx.logger)
    if (links.ok && links.linked > 0) {
      ctx.logger?.info?.(`paper-claw: ${links.linked}/${links.total} 个技能已链接到 ${links.dir}`)
    } else if (!links.ok) {
      ctx.logger?.warn?.(`paper-claw: 技能链接未建立（${links.reason}）`)
    }
  } catch (error) {
    ctx.logger?.warn?.(`paper-claw: 技能链接失败：${error?.message ?? error}`)
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], (scoped) =>
      registerRoutes(scoped, {
        getLoaderConfig: () => holder.loaderConfig,
        pipeline,
        autoresearch,
        onChanged: () => {
          holder.state = loadState()
          scoped.logger?.info?.('paper-claw: 面板设置已更新')
        },
      }),
    )
  }

  try {
    const config = getConfig()
    const root = resolveRoot(config)
    if (!root) {
      ctx.logger?.info?.('paper-claw 插件已加载，但未找到 paper-claw 目录：在 DSH 设置 → paper-claw 面板填写安装目录')
      return
    }
    const { total } = loadSkills(root)
    ctx.logger?.info?.(
      `paper-claw 插件已加载：${root} · 技能 ${hasSkillManifest(root) ? total : 0} 个 · 端口 ${config.port} · ${config.exposeSkills ? '技能已注册' : '技能未注册'}`,
    )
  } catch (error) {
    ctx.logger?.warn?.(`paper-claw 插件初始化提示失败：${error?.message ?? error}`)
  }
}

export { normalizeConfig, effectiveConfig }
