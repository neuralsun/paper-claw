# Contributing

欢迎改这个插件。为了不把 DSH 跑挂，提交前请走完下面几步。

## 开发环境

- Node ≥ 22（`node --version`）
- 一份可用的 DSH（0.2.x），profile 里把本仓库 `link:` 进去
- 可选：一份 dr-claw 离线版，用来验证技能清单与 `/api/agent` 路径

```powershell
cd "$env:USERPROFILE\.dsh\profiles\desktop"
# dependencies 里加： "paper-claw": "link:C:/Users/<you>/plugins/paper-claw"
powershell -ExecutionPolicy Bypass -File install.ps1 -SkipPnpm
```

改完代码必须重启 DSH 才会加载新的宿主侧代码。前端面板会随插件一起重载。

## 提交前检查

```bash
node --check index.js
node --check client.js
for f in lib/*.js; do node --check "$f"; done
npm test
```

`npm test` 必须两项都过：

- `test/smoke.mjs`：假宿主跑真实插件，覆盖工具数、端点数、技能数、角色解析与降级、进度数学、运行历史、失败语义、状态文件 BOM 兼容。**不允许访问网络或真实 dr-claw**。
- `test/client.mjs`：桩掉 `__ModuleLoader__` 和 React，断言插槽注册数量与每个组件的渲染。

新增能力时请同步：
1. 工具/端点加入对应清单（`lib/tools.js` 返回值、`lib/routes.js`/`lib/api-console.js` 的 handler）；
2. `test/smoke.mjs` 的 `expectedTools` / `expectedRoutes`；
3. `client.js` 的 `toolNames`（新工具要有卡片）；
4. `README.md` 的能力表与端点表。

## 代码风格

- ESM，无运行时依赖；前端只 `require('react')`。
- 文件顶部一段说明「这个模块为什么存在」，而不是「这是什么」。
- 注释解释**取舍**（为什么不用递归、为什么空 Key 不覆盖），复述代码的注释不要。
- 中文文案与英文标识符混排没问题，但日志和错误信息要能直接给人看。
- 不要写 `console.log`；后端用 `ctx.logger`，前端靠面板呈现。

## 边界（会被 review 直接打回的）

- 把 API Key 写进包、日志、错误信息或前端响应。
- 改 `wire_api`（必须是 `responses`）。
- 修改 dr-claw 目录里除 `.env` / codex config 之外的文件；`.env` 写前必须留备份。
- 在测试里访问网络、真实 dr-claw、或用户的真实 `state.json`。
- 让面板绕过 `callers.chat` / `/api/agent` 自己发请求。
- 把「缺模型」写成静默失败。

## 提 PR

1. 一个 PR 一件事，说明动机与影响面；
2. 附上 `npm test` 输出；
3. 涉及界面就贴截图（明暗主题各一张最好）；
4. 涉及行为变更就在 `README.md` 里同步一句。
