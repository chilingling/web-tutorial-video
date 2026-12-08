<div align="center">

# web-tutorial-video

Let your agent record tutorial videos and short promos of web products

[![CI](https://github.com/chilingling/web-tutorial-video/actions/workflows/ci.yml/badge.svg)](https://github.com/chilingling/web-tutorial-video/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-compatible-6f42c1)](https://agentskills.io)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org)

[中文](README.md) | English

<img src="docs/assets/demo.gif" alt="Demo: an agent-recorded tutorial of a sample notes app — intro card, clicking “New note”, filling in the form and saving" width="800">

</div>

web-tutorial-video is an [Agent Skill](https://agentskills.io). The agent only writes a storyboard (`tutorial.json`); the bundled `tv.mjs` drives the browser, records the screen, composes the video and runs QA. The result is an MP4 with subtitles, intro and outro cards, covers and annotations, plus an SRT file, chapter timestamps and a transcript.

The GIF above is cut from a full video: [demo-tutorial.mp4](docs/assets/demo-tutorial.mp4) (38 s, 1080p, `studio` style). The same recording composed in the `pixel` style is [demo-pixel.mp4](docs/assets/demo-pixel.mp4).

> The skill's instructions and the fixed text in its templates are in Chinese.

## Features

- **Three templates**: `tutorial` (default), `promo`, and `doc-clip` (no intro or outro, for embedding in docs).
- **Four visual styles**: one recording can be re-composed in any style without recording again.

  <img src="docs/assets/styles.jpg" alt="Covers in the four styles: studio, anime, notebook, pixel" width="720">

  | Top left `studio` (default) | Top right `anime` | Bottom left `notebook` | Bottom right `pixel` |
  | --- | --- | --- | --- |

- **Camera and marks**: automatic zoom and spotlight on each action, optional arrow and circle marks; waits longer than 3 seconds are sped up.
- **QA**: checks subtitle reading time, whether UI text quoted in subtitles is on screen, black frames, frozen frames and leaked credentials; the verdict goes to `qa.md`.
- **Credentials**: the storyboard only names a credential; values are read from the user's credentials file at recording time and redacted from every artifact and log.
- **Real browser window**: with `"capture": "desktop"` the real screen is recorded, including the browser toolbar and system file dialogs (macOS and Windows).

## How it works

```mermaid
flowchart LR
  U[User: site and steps] --> A[Agent writes tutorial.json]
  A --> C[tv.mjs check<br>validate storyboard]
  C --> R[tv.mjs run<br>Playwright acts and records]
  R --> M[tv.mjs render<br>ffmpeg composes subtitles, cards, marks]
  M --> Q[tv.mjs qa<br>quality checks]
  Q -->|fail: fix storyboard as told| A
  Q -->|pass| D[Deliver final.mp4, subtitles, covers, chapters]
```

The agent follows the six steps in [SKILL.md](skills/web-tutorial-video/SKILL.md): check the environment, settle the content, write the storyboard, record, compose and QA, deliver. Every `tv.mjs` error says how to fix it, so the agent only edits the storyboard and never writes its own scripts or ffmpeg commands.

## Quick start

### 1. Install the skill

Claude Code (plugin marketplace):

```
/plugin install web-tutorial-video --marketplace chilingling/web-tutorial-video
```

Other agents that support Agent Skills: copy or symlink [`skills/web-tutorial-video/`](skills/web-tutorial-video) into the agent's skills directory, for example `~/.claude/skills/web-tutorial-video`.

### 2. Install dependencies

Node.js 20+ and ffmpeg with libx264 are required. In the skill directory:

```bash
cd <skill directory>
npm install
node scripts/tv.mjs doctor --product web
```

Each FAIL from `doctor` comes with the command that fixes it (for example installing Playwright Chromium). For Windows see [references/windows.md](skills/web-tutorial-video/references/windows.md).

### 3. Ask the agent

> Record a tutorial: search Wikipedia for “Great Wall”, open the article and scroll to the History section.

> Following the steps in docs/guide.md, record a doc-clip of “New note” to embed in the docs.

> Make a 30-second promo for the new dark mode in the pixel style.

The agent confirms the content first, then writes the storyboard, records, runs QA and reports the video path, subtitles and QA verdict.

## Output

A run directory contains:

| File | Content |
| --- | --- |
| `final.mp4` | The video, 1440p by default; 1080p and 2160p optional |
| `cover.jpg`, `cover-wide.jpg`, `cover-3x4.jpg` | Landscape, wide and portrait covers |
| `final.srt`, `chapters.txt`, `transcript.md` | Subtitles, chapter timestamps, transcript |
| `qa.md`, `contact.jpg` | QA verdict and contact sheet of key frames |

Vertical crops, platform presets, background music and GIF previews are delegated to [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill); see [craft.md §后期处理](skills/web-tutorial-video/references/craft.md).

## Configuration

Credentials, logged-in browser profiles and brand variants live in `~/.tutorial-video/` and are not shipped with the skill:

- Credentials file format: [storyboard.md §凭证](skills/web-tutorial-video/references/storyboard.md).
- Byline and brand variants: [templates.md §署名与品牌变体](skills/web-tutorial-video/references/templates.md).
- When a product needs its own pages, actions or launch settings (for example a browser extension), create a directory under `skills/web-tutorial-video/products/` and implement `adapter.mjs` and `knowledge.md` as described in [products.md](skills/web-tutorial-video/references/products.md). The core discovers products by directory name, so `scripts/` needs no changes.

## Repository layout

| Path | Content |
| --- | --- |
| [`skills/web-tutorial-video/`](skills/web-tutorial-video) | The skill itself; installing needs only this directory |
| `skills/web-tutorial-video/SKILL.md` | The agent's workflow: six steps, the done criteria of each step and hard constraints |
| `skills/web-tutorial-video/references/` | Storyboard format, templates and styles, subtitles and pacing, Windows recording, adding a product |
| `skills/web-tutorial-video/products/<product>/` | Product adapters and product knowledge; `web` covers any website |
| `skills/web-tutorial-video/scripts/` | Recording core: storyboard validation, Playwright recording, desktop recording, ffmpeg composition, QA |
| `skills/web-tutorial-video/brand/` | Visual guidelines and font files; font licenses in `brand/fonts/FONTS.md` |
| [`harness/`](harness) | Tools, tasks, prompts and improvement library for iterating on this skill with Harness² |
| `tests/`, `tools/` | Tests, skill spec validation, README asset generation |
| `.claude-plugin/` | Claude Code plugin and marketplace manifests |

## Improving the skill with Harness²

[`harness/`](harness) applies the method of [Harness²: Recursive Agent Harnessing for an Open World](https://arxiv.org/abs/2610.14224) ([code](https://github.com/google-research/harness2)) to this skill:

1. Each task first runs k times with the current skill as reference.
2. Editor sessions propose changes along two scopes, how the agent works (INV) and what a practitioner knows (DOM); every candidate is executed once.
3. Composer sessions merge the changes that the behavioral contrasts support; a selector picks one deliverable from anonymized outputs.
4. A reflector judges each change and writes the adopted change plus a lesson into an improvement library that later tasks read.

No ground-truth answers are involved. The four graded tasks, how to run them, cost and how to merge improvements back into the skill are in [harness/README.md](harness/README.md); run summaries are in [`harness/reports/`](harness/reports).

## Development

```bash
npm ci            # install workspace dependencies
npm run validate  # check SKILL.md against the Agent Skills spec and relative links in docs
npm test          # unit and integration tests (no browser or ffmpeg needed)
```

The GIF, sample MP4s and style sheet in this README are generated by `node tools/build-readme-assets.mjs` from the bundled demo app (needs ffmpeg and Playwright Chromium).

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and [CHANGELOG.md](CHANGELOG.md).

## FAQ

**Which languages does the skill support?**
The skill's instructions and the fixed text in its templates (for example the 「教程」 label on the intro card) are in Chinese. The agent writes the subtitles in whatever language the user asks for.

**How do I record a site that requires login?**
Put the account and password in `~/.tutorial-video/credentials.json` and refer to them by name in the storyboard. Alternatively, log in once by hand with `tv.mjs login` and reuse the logged-in browser profile through `setup.profile`. See [storyboard.md §凭证](skills/web-tutorial-video/references/storyboard.md).

**What about steps that cannot be recorded?**
Command-line steps, closing and reopening the browser and similar steps cannot be recorded. The agent stops, lists those steps and lets the user decide how to change the plan; it does not replace them with explanation cards.

## Acknowledgements

- [Harness²](https://github.com/google-research/harness2) for the method and prompts behind `harness/`.
- [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) for post-processing.
- [Playwright](https://playwright.dev) and [FFmpeg](https://ffmpeg.org) for recording and composing.
- Fonts: Noto Sans SC, ZCOOL KuaiLe, LXGW WenKai and Fusion Pixel Font; see [FONTS.md](skills/web-tutorial-video/brand/fonts/FONTS.md).

## License

Code: [MIT](LICENSE). Fonts under `skills/web-tutorial-video/brand/fonts/` are distributed under the SIL Open Font License 1.1; see [FONTS.md](skills/web-tutorial-video/brand/fonts/FONTS.md).
