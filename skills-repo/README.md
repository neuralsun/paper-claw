# dr-claw 专用技能仓库

本仓库是 dr-claw 离线版（B:\桌面\RAE\paper_工具\dr-claw-离线版）的**独立技能库**，与操作者个人的全局技能仓库（~/.claude、~/.codex、~/.gemini）完全隔离，互不影响。

## 结构

- `bundled/` — 软件内置技能包完整快照（121 个，只读备份）
- `library/` — 本应用的用户技能库（app 通过 DR_CLAW_USER_SKILLS_DIR 指向此处；放入含 SKILL.md 的文件夹即可在应用中出现）
- `skills.json` — **JSON API 清单**：全部技能的 name / command / displayName / description / stage / domain / origin

## 隔离措施（已在 app\.env 配置）

| 环境变量 | 作用 |
|---|---|
| `DR_CLAW_USER_SKILLS_DIR` | 用户技能库指向本仓库 library/，不再使用 ~/.dr-claw/skills |
| `CODEX_HOME` | codex 会话使用 app\.codex-home，不读 ~/.codex（个人 21 个技能不可见） |
| `CLAUDE_CONFIG_DIR` | claude 会话使用 app\.claude-home，不读 ~/.claude（个人技能不可见） |

个人仓库只读不写，本应用永不修改它们。