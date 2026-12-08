# paper-claw 专用技能仓库

本仓库是本插件自带的**独立技能库**，与操作者个人的全局技能仓库（~/.claude、~/.codex、~/.gemini）完全隔离，互不影响。

## 结构

- `bundled/` — 软件内置技能包完整快照（121 个，只读备份）
- `library/` — 本应用的用户技能库（app 通过 PAPER_CLAW_USER_SKILLS_DIR 指向此处；放入含 SKILL.md 的文件夹即可在应用中出现）
- `skills.json` — **JSON API 清单**：全部技能的 name / command / displayName / description / stage / domain / origin

## 隔离措施（已在 app\.env 配置）

| 环境变量 | 作用 |
|---|---|
| `PAPER_CLAW_USER_SKILLS_DIR` | 用户技能库指向本仓库 library/，不再使用 ~/.paper-claw/skills |
| `CODEX_HOME` | codex 会话使用 app\.codex-home，不读 ~/.codex（个人 21 个技能不可见） |
| `CLAUDE_CONFIG_DIR` | claude 会话使用 app\.claude-home，不读 ~/.claude（个人技能不可见） |

个人仓库只读不写，本应用永不修改它们。

## 应用技能：EI会议论文与返修

- 目录：`library/ei-conference-paper/`，通过 `skills.json` 注册，保留内置快照不变。
- 命令：`/ei-conference-paper`；可搜索“EI会议”“投稿返修”。
- 功能：版本身份、意见台账、实验/成本补证、差异高亮、终稿与代码交付。
- 包含参考材料、返修台账和交接模板；来源：[独立技能仓库](https://github.com/neuralsun/ei-conference-paper)，MIT许可。
- 仅加入本应用技能库，不修改个人全局技能或模型配置，不启动付费实验。
