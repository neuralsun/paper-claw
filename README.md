<div align="center">

<img src="icon.svg" width="104" height="104" alt="paper-claw">

# paper-claw

**A research crew inside DeepSeek Harness.**<br>
A strong model sets direction. A cheap model does the work. A reviewer hunts the flaws. An image model draws the figure.<br>
One `@paper-claw` message starts it; the rounds run themselves.

<p>
  <a href="https://github.com/neuralsun/paper-claw/releases"><img alt="release" src="https://img.shields.io/github/v/release/neuralsun/paper-claw?color=6C5CE7&label=release"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-3D7BE0"></a>
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A522-1FBFA6">
  <img alt="host" src="https://img.shields.io/badge/host-DeepSeek%20Harness-6C5CE7">
</p>

<p>
  <a href="README.zh-CN.md"><img alt="中文" src="https://img.shields.io/badge/README-%E4%B8%AD%E6%96%87-FFC53D?style=for-the-badge"></a>
</p>

</div>

---

```
@paper-claw auto research: push the KV-cache compression line to a workshop submission
```

Four roles, each bound to its own model, working in sequence in the background — advisor, worker, reviewer, image. No window switching, no prompt copied four times, no "draft" that ignores its own reviewer.

## What it does

| What you need | What you get |
| --- | --- |
| Someone who actually understands the field | **Advisor** (bind your strongest model) answers first, justifies second, names the next move last. No filler. |
| Someone who finishes the job | **Worker** (bind a cheap model) produces checkable experiment plans, draft sections, figure lists |
| Someone who attacks the work | **Reviewer** scores novelty / experimental sufficiency / writing, and every criticism points at a specific place |
| Figures that survive review | **Image** follows a top-conference method-figure contract; exports editable PPTX / SVG / matching PNG |
| Staying current | **Paper feed** pulls arXiv, HuggingFace, GitHub and Semantic Scholar into local storage, clusters them, and hands back grounded idea seeds |
| Not clicking step by step | **Auto research** chains rounds: round 2 onward must first answer "the three most fatal problems in round 1" |

## Architecture

<img src="docs/architecture.svg" width="100%" alt="paper-claw architecture — animated: you and the paper feed hand work to the auto-research engine, which drives four model roles across rounds; each role writes artifacts into paper-claw-pipeline/">

Every step is one role plus one model plus one artifact. If a model returns 429 / 500 / timeout, the degrade chain moves to the next entry and records why.

## Interface

<div align="center">
<table>
<tr>
<td align="center"><img src="docs/preview-panel.png" width="470" alt="overview"><br><sub>Overview — crew readiness, usage, activity</sub></td>
<td align="center"><img src="docs/preview-pipeline.png" width="470" alt="pipeline and auto research"><br><sub>Pipeline — auto research lanes, rounds, live log</sub></td>
</tr>
</table>
</div>

## Roles

| Role | Job | Bind |
| --- | --- | --- |
| `advisor` | direction, task split, first-draft review, weak-claim hunt | your strongest model |
| `worker` | experiment plans, sections, figure lists, code | cheap, long-output model |
| `reviewer` | top-venue style critique, rebuttal drafting | strict, strong model |
| `image` | method figures, schematics, design prompts | GPT image or Gemini image |

Each role takes a provider + model, and optionally a **fallback chain**. Every attempt is recorded on the step (`attempts`), so "401 means key, 404 means the base URL is missing `/v1`, timeout means the gateway" is something the panel tells you instead of something you guess.

## Auto research

**Mention it once; every role runs as a background sub-agent.**

- One trigger: `@paper-claw auto research: <goal>` returns a run id immediately and keeps working in the background — the conversation is never blocked.
- Rounds: 2 by default, up to 6. From round 2 on, the previous round's output is fed back in, and the first thing every round must do is name the three most fatal problems.
- Lanes: four live columns show who is working, with which model, and how long the step took.
- Control: pause / resume / cancel take effect immediately; after a DSH restart the run is marked `interrupted` (never faked as running) and history is kept.
- Record: each run lands in `~/.dsh/paper-claw/autoresearch.json`; every step''s output lands in `<project>/paper-claw-pipeline/run-<timestamp>/`, so a rerun never overwrites the previous one.
- An empty answer is a failure: when a model returns 200 with no body — a reasoner that spent the budget thinking, or a relay that swallowed `content` — the step is marked failed and retried once instead of being recorded as done. The budget is sized per model, and `finish_reason=length` doubles it.
- One call has a ceiling: 240 s per model call (`stepTimeoutMs`), never the whole run''s wall clock; a failed link falls through to the next model in the chain.

```
@paper-claw auto research: push KV-cache compression to workshop level, round 2 fills in ablations
@paper-claw auto research for 3 rounds using the idea template
@paper-claw where is it now        → round, lanes, latest log
@paper-claw pause / resume / cancel
```

## Paper feed

Four public sources, no credentials:

| Source | What it brings | Why |
| --- | --- | --- |
| arXiv | newest preprints by submission date | who is moving in this direction right now |
| HuggingFace | daily papers + community upvotes | what the community already validated |
| GitHub | research repositories ranked by stars | baselines and datasets you can run today |
| Semantic Scholar | published venues + citation counts | comparison baselines and citation framing |

Results are stored in `~/.dsh/paper-claw/news/news-results-<source>.json`. **A failed fetch never overwrites the last good data** — the card shows ⚠ with the real reason (rate limit, timeout, DNS) and yesterday's items stay readable.

Clustering is local and deterministic (token overlap over title + abstract + tags, no model call), then each cluster yields an idea seed:

```
cache / compression: CacheFlow
  why:      3 related items point at the same open problem
  how:      move CacheFlow's trick onto retrieval-heavy workloads; start with a minimal comparison
  sources:  arXiv / GitHub
```

## Pipelines

Six templates, or compose steps yourself:

| Template | Chain | When |
| --- | --- | --- |
| `full` | survey → idea → novelty → experiment → write → figures → review | one chain, end to end |
| `idea` | survey → idea → novelty | fastest path to a fundable topic |
| `experiment` | plan → ablations → monitoring | ready to queue on a cluster |
| `paper` | write → figures → compile check | outline to submittable PDF |
| `review` | review → rebuttal → proof check | get beaten up before you submit |
| `figure` | figure plan → semantic contract → style pass → vector rebuild | main figure that survives review |

```
<your project>/
├─ paper-claw-pipeline/     run-<timestamp>/01-survey.md … 07-review.md — one folder per run
├─ paper/                   your LaTeX, compiled by you
└─ figures/
```

Pipelines give you material, not a finished paper. Numbers come from runs — either yours or one it actually started. Never invented.

## Install

Node ≥ 22 and DeepSeek Harness. Windows is the primary platform (PowerShell 5.1+):

```powershell
git clone https://github.com/neuralsun/paper-claw.git "$HOME\plugins\paper-claw"
powershell -ExecutionPolicy Bypass -File "$HOME\plugins\paper-claw\install.ps1" -SkipPnpm
```

The script registers the plugin, links the bundled skills into `~/.dsh/skills`, and runs a self-check. The skill library ships with the package (`skills-repo/`), so nothing external is needed. Restart DSH afterwards and the paper-claw icon appears in the right sidebar.

Drop `-SkipPnpm` if pnpm is already available. To pin it inside a workspace: `"paper-claw": "link:C:/Users/<you>/plugins/paper-claw"`. Uninstall with `uninstall.ps1 -RestoreBackup`. On macOS / Linux the path is `~/plugins/paper-claw` and `install.ps1` runs under `pwsh`.

### Sixty seconds

1. **Models** page: add a provider — `base URL`, `API key`, model list. Any OpenAI-compatible gateway works (official, proxy, local vLLM / LM Studio).
2. Bind the four roles; click **Test** to see the status code (401 = key, 404 = base URL missing `/v1`, timeout = gateway).
3. In chat, `@paper-claw` to ask anything; use the **Pipeline** page to run a template; use **Auto research** in the panel or in chat to let it run by itself.

## Models and config

`~/.dsh/paper-claw/state.json` holds two things: the provider table and the role bindings. Edit it in the panel or by hand — writes are sparse merges, so only the fields you touched change.

```jsonc
{
  "providers": [
    {
      "id": "my-gateway",
      "label": "My gateway",
      "kind": "openai",                       // openai | anthropic | gemini
      "baseUrl": "https://api.example.com/v1",
      "apiKey": "sk-…",                       // stays on this machine
      "default": "some-strong-model",
      "models": ["some-strong-model", "some-cheap-model"]
    }
  ],
  "roles": {
    "advisor":  { "providerId": "my-gateway", "model": "some-strong-model",
                  "fallback": [{ "providerId": "my-gateway", "model": "some-cheap-model" }] },
    "worker":   { "providerId": "my-gateway", "model": "some-cheap-model" },
    "reviewer": { "providerId": "my-gateway", "model": "some-strong-model" },
    "image":    { "providerId": "", "model": "" }
  }
}
```

Keys are written to that local file only; requests go straight to the base URL you configured. No bundled proxy, no telemetry, no sharing.

Everything lives under `~/.dsh/paper-claw/`:

| File | Contents |
| --- | --- |
| `state.json` | providers, role bindings, usage counters |
| `autoresearch.json` | auto-research history (last 20 runs, with per-round logs) |
| `news/news-results-<source>.json` | last fetch per source |
| `news/news-config.json` | per-source query and item count |

Environment variables: `PAPER_CLAW_STATE_DIR`, `PAPER_CLAW_NEWS_DATA_DIR`, `PAPER_CLAW_USER_SKILLS_DIR`, `PAPER_CLAW_API_KEY`.

## Tools

Callable by the model, sharing the same endpoints as the panel:

| Tool | Purpose |
| --- | --- |
| `paper_claw_status` | version, crew readiness, skill links, active jobs |
| `paper_claw_skills` / `paper_claw_skill` | list / filter by stage / read one SKILL.md |
| `paper_claw_knowledge` | Chinese-intent search over the skill library |
| `paper_claw_pipeline` | start / status / pause / resume / cancel a pipeline |
| `paper_claw_autoresearch` | auto research: start / status / list / pause / resume / cancel / roles |
| `paper_claw_news` | paper feed: sources / search / results / digest / config |
| `paper_claw_advisor` | ask the advisor alone: direction, draft review, task split |
| `paper_claw_image` | run the image role with the `topconf-figure` contract applied |
| `paper_claw_progress` | scan a project and report writing milestones |
| `paper_claw_ask` | hand a full skill pipeline to a local runtime, if one is installed |
| `paper_claw_launch` | start the packaged runtime (off unless explicitly enabled) |

Full endpoint list, module boundaries and state machines: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Layout

```
paper-claw/
├─ index.js              entry: tools, routes, panel slots, skill provider
├─ client.js             panel (seven pages, plain DOM, no build step)
├─ lib/
│  ├─ tools.js           12 tools
│  ├─ routes.js          39 HTTP endpoints
│  ├─ models.js          provider / role resolution / degrade chain
│  ├─ callers.js         the four role call paths with retries
│  ├─ pipeline.js        pipeline engine (templates, state machine, artifacts)
│  ├─ autoresearch.js    auto research (rounds, lanes, history)
│  ├─ news.js            paper feed (fetch, normalize, cluster, seeds)
│  ├─ knowledge.js       skill index and intent search
│  ├─ skills*.js         skill loading and DSH skill-dir linking
│  ├─ progress.js        paper milestone scan
│  └─ state.js           state I/O (atomic writes, BOM tolerance, migration)
├─ docs/                 architecture, install notes, screenshots
├─ install.ps1           register plugin, link skills, self-check
└─ test/                 smoke, panel render, pipeline, auto research, previews
```

## Development

```powershell
node test/smoke.mjs          # tools, routes, skill library, degrade chain, state file
node test/pipeline.mjs       # templates, pause / resume / cancel / restart reconcile
node test/agents.mjs         # paper feed sources + clustering + failed-fetch; auto research rounds
node test/client.mjs         # panel render, slot registration, stylesheet
node test/render-panel.mjs   # render the real panel to HTML (--dark, --tab news)
```

`test/render-panel.mjs` loads `client.js` the way DSH does (`__ModuleLoader__.load` → `apply(ctx)`), runs real state and effects through a mini React, and writes `test/out/panel.html` — open it in a browser to review the design without starting DSH. `test/agents.mjs` is fully offline: a fake `fetch` for the four sources and a fake pipeline for auto research. No network, no model calls.

## Third-party skills

Two third-party libraries ship inside the package; copyright stays with their authors and the original licenses are kept:

- [`Yuan1z0825/nature-skills`](https://github.com/Yuan1z0825/nature-skills) — Apache-2.0, medical / biomedical writing workflows. License and provenance: `skills-repo/bundled/NATURE-SKILLS-LICENSE.txt`, `NATURE-SKILLS-NOTICE.md`.
- [`neuralsun/topconf-figure-skill`](https://github.com/neuralsun/topconf-figure-skill) — MIT, how to draw a top-conference method figure and gate it.

To keep the package small, only skill bodies plus `references/` and `scripts/` are bundled; sample images, PDFs, slides and upstream test fixtures are not.

## FAQ

**Skills don't show up in the DSH skill directory?**
Check the line at the top of the **Knowledge** page: `DSH skill directory: N linked → ~/.dsh/skills`. If it isn't fully green, press **Relink** (endpoint `skills/link`). The plugin does this once on load; it only maintains its own links and never touches skills you placed there yourself.

**A role shows "not ready"?**
That cell is missing a kind, a model name, or a key. **Test** prints the status code.

**One model keeps failing but I don't want to rebind?**
Add a `fallback` entry; the degrade chain tries the next one and `step.attempts` records each reason.

**Auto research says running but nothing moves?**
Look at the lanes: `idle` means that step hasn't reached that role yet. If everything is `idle` while the status is `running`, the advisor cell probably has no usable model — crew readiness at the top of the overview page names exactly what's missing.

**A paper-feed source is stuck on ⚠?**
Unauthenticated GitHub allows 60 requests per hour; Semantic Scholar occasionally rate-limits. The card states the real reason and never fabricates items; press **Refresh all** a bit later.

**I closed DSH mid-run?**
After restart the run is `interrupted`; completed steps are not re-run and history is intact.

**Do I need to reconfigure on a new machine?**
Yes. Keys are never committed and never travel with the repo — they live only in the local state file.

---

The skill library **ships with the plugin** (`skills-repo/`), so search and `/skill-name` work immediately after install — no separate engine required.

MIT © 2026 YG · [LICENSE](LICENSE) · ideas and bugs → [Issues](https://github.com/neuralsun/paper-claw/issues) · [中文说明](README.zh-CN.md)
