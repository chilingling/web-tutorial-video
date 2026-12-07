<div align="center">

# web-tutorial-video

让 agent 录制网页产品的教程视频和宣传短片

[![CI](https://github.com/chilingling/web-tutorial-video/actions/workflows/ci.yml/badge.svg)](https://github.com/chilingling/web-tutorial-video/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-compatible-6f42c1)](https://agentskills.io)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org)

中文 | [English](README.en.md)

<img src="docs/assets/demo.gif" alt="演示：agent 录制的「示例笔记」教程片段，包括片头、点击「新建笔记」、填写表单和保存" width="800">

</div>

web-tutorial-video 是一个 [Agent Skill](https://agentskills.io)。agent 只写分镜文件（`tutorial.json`），skill 自带的 `tv.mjs` 驱动浏览器操作、录屏、合成和质检，产出带字幕、片头片尾、封面和标注的 MP4，以及字幕文件、章节时间和文字版。

上面的 GIF 截自一条完整成片：[demo-tutorial.mp4](docs/assets/demo-tutorial.mp4)（38 秒，1080p，studio 风格）。同一次录制换成像素风格合成的版本是 [demo-pixel.mp4](docs/assets/demo-pixel.mp4)。

## 功能

- **三种模板**：`tutorial`（教程，默认）、`promo`（宣传片）、`doc-clip`（不带片头片尾，用来嵌入文档）。
- **四种画面风格**：同一次录制可以按不同风格重新合成，不用重录。

  <img src="docs/assets/styles.jpg" alt="四种风格的封面：studio、anime、notebook、pixel" width="720">

  | 左上 `studio`（默认） | 右上 `anime`（漫画） | 左下 `notebook`（手账） | 右下 `pixel`（像素） |
  | --- | --- | --- | --- |

- **镜头与标注**：操作时自动推近、加聚光灯，可加箭头和圈注；超过 3 秒的等待自动加速。
- **质检**：检查字幕停留时长、字幕里引用的界面文字是否出现在画面上、黑屏、画面静止和凭证泄露，结论写在 `qa.md`。
- **凭证安全**：分镜里只写凭证引用名，录制时从用户的凭证文件取值；产物和日志里出现的凭证值都会被替换掉。
- **真实浏览器窗口**：分镜设 `"capture": "desktop"` 时录真实屏幕，画面里有浏览器工具栏和系统文件夹对话框，支持 macOS 和 Windows。

## 工作流程

```mermaid
flowchart LR
  U[用户：网站和操作步骤] --> A[agent 写分镜 tutorial.json]
  A --> C[tv.mjs check<br>校验分镜]
  C --> R[tv.mjs run<br>Playwright 操作并录屏]
  R --> M[tv.mjs render<br>ffmpeg 合成字幕、片头、标注]
  M --> Q[tv.mjs qa<br>质检]
  Q -->|不通过：按提示改分镜| A
  Q -->|通过| D[交付 final.mp4、字幕、封面、章节]
```

agent 按 [SKILL.md](skills/web-tutorial-video/SKILL.md) 的六步流程执行：检查环境、确定内容、写分镜、录制、合成质检、交付。`tv.mjs` 的每条报错都写明改法，agent 只需要改分镜，不需要自己写脚本或调用 ffmpeg。

## 快速开始

### 1. 安装 skill

Claude Code（插件市场）：

```
/plugin install web-tutorial-video --marketplace chilingling/web-tutorial-video
```

其他支持 Agent Skills 的 agent：把 [`skills/web-tutorial-video/`](skills/web-tutorial-video) 整个目录复制或软链接到 agent 的 skill 目录，例如 `~/.claude/skills/web-tutorial-video`。

### 2. 准备依赖

需要 Node.js 20 以上和带 libx264 的 ffmpeg。在 skill 目录里安装依赖并检查环境：

```bash
cd <skill 目录>
npm install
node scripts/tv.mjs doctor --product web
```

`doctor` 的每个 FAIL 都附带修复命令（例如安装 Playwright Chromium）。Windows 上的准备见 [references/windows.md](skills/web-tutorial-video/references/windows.md)。

### 3. 对 agent 说

> 录个教程：在维基百科搜索「长城」，打开词条，滚到「历史」一节。

> 按 docs/guide.md 的步骤给「新建笔记」录一段 doc-clip，嵌进文档里。

> 给新上线的深色模式做个 30 秒宣传片，用像素风格。

agent 会先确认要录的内容，再写分镜、录制和质检，最后交付成片路径、字幕和质检结论。

## 输出

一次运行的目录里包含：

| 文件 | 内容 |
| --- | --- |
| `final.mp4` | 成片，默认 1440p，可选 1080p、2160p |
| `cover.jpg`、`cover-wide.jpg`、`cover-3x4.jpg` | 横版、宽幅和竖版封面 |
| `final.srt`、`chapters.txt`、`transcript.md` | 字幕、章节时间、文字版 |
| `qa.md`、`contact.jpg` | 质检结论和关键帧拼图 |

竖版、按平台规格导出、背景音乐和 GIF 预览这类后期处理交给 [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill)，接法见 [craft.md §后期处理](skills/web-tutorial-video/references/craft.md)。

## 配置

凭证、已登录的浏览器配置和品牌变体放在 `~/.tutorial-video/`，不随 skill 分发：

- 凭证文件格式见 [storyboard.md §凭证](skills/web-tutorial-video/references/storyboard.md)。
- 署名和品牌变体见 [templates.md §署名与品牌变体](skills/web-tutorial-video/references/templates.md)。
- 产品需要专用页面、动作或启动配置（例如浏览器扩展）时，在 `skills/web-tutorial-video/products/` 下新建目录，按 [products.md](skills/web-tutorial-video/references/products.md) 实现 `adapter.mjs` 和 `knowledge.md`。核心按目录名自动发现产品，不用改 `scripts/`。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| [`skills/web-tutorial-video/`](skills/web-tutorial-video) | skill 本体，安装时只需要这个目录 |
| `skills/web-tutorial-video/SKILL.md` | agent 的流程：六个步骤、每步的完成判定和硬约束 |
| `skills/web-tutorial-video/references/` | 分镜格式、模板与风格、字幕与节奏、Windows 录制、接入新产品 |
| `skills/web-tutorial-video/products/<产品>/` | 产品适配层与产品知识。`web` 是任意网站 |
| `skills/web-tutorial-video/scripts/` | 录制核心：分镜校验、Playwright 录制、桌面录制、ffmpeg 合成、质检 |
| `skills/web-tutorial-video/brand/` | 视觉规范和字体文件，字体许可见 `brand/fonts/FONTS.md` |
| [`harness/`](harness) | 按 Harness² 方法迭代这个 skill 的工具、任务、提示词和改进库 |
| `tests/`、`tools/` | 测试、skill 规范校验、README 素材生成脚本 |
| `.claude-plugin/` | Claude Code 插件与插件市场清单 |

## 迭代 skill：Harness²

[`harness/`](harness) 按论文 [Harness²: Recursive Agent Harnessing for an Open World](https://arxiv.org/abs/2610.14224)（[代码](https://github.com/google-research/harness2)）的方法改进这个 skill：

1. 同一个任务先用当前 skill 执行 k 次，作为参考。
2. 编辑会话分「执行器怎么工作」（INV）和「从业者知道什么」（DOM）两个维度提出改动，每个候选实际执行一次。
3. 组合会话按候选与参考执行的行为差异合并改动；选择会话在匿名的交付物里选一份。
4. 反思会话判断每处改动的效果，把被采纳的改动和经验写入改进库，供之后的任务参考。

整个过程不依赖标准答案。四个分级任务、运行方式、成本和把改进合并回 skill 的步骤见 [harness/README.md](harness/README.md)，每次运行的汇总在 [`harness/reports/`](harness/reports)。

## 开发

```bash
npm ci            # 安装 workspace 依赖
npm run validate  # 按 Agent Skills 规范校验 SKILL.md 和文档里的相对链接
npm test          # 单元测试与集成测试（不需要浏览器和 ffmpeg）
```

README 里的 GIF、示例 MP4 和风格对比图由 `node tools/build-readme-assets.mjs` 用演示应用「示例笔记」录制生成（需要 ffmpeg 和 Playwright Chromium）。

贡献流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题见 [SECURITY.md](SECURITY.md)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。

## 常见问题

**skill 支持什么语言？**
skill 的指令和模板里的固定文字（例如片头的「教程」标签）是中文。字幕内容由 agent 按用户的要求写。

**需要登录的网站怎么录？**
把账号密码写进 `~/.tutorial-video/credentials.json`，分镜里只写引用名；也可以用 `tv.mjs login` 手动登录一次，分镜用 `setup.profile` 复用已登录的浏览器配置。见 [storyboard.md §凭证](skills/web-tutorial-video/references/storyboard.md)。

**录不到的操作怎么办？**
命令行操作、关闭和重新打开浏览器等步骤录不到。agent 会停下来说明是哪几步，由用户决定怎么改，不会用说明卡代替这些步骤。

## 致谢

- [Harness²](https://github.com/google-research/harness2)：`harness/` 的方法和提示词来源。
- [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill)：成片的后期处理。
- [Playwright](https://playwright.dev) 和 [FFmpeg](https://ffmpeg.org)：录制与合成。
- 字体：Noto Sans SC、站酷快乐体、霞鹜文楷、Fusion Pixel Font，来源见 [FONTS.md](skills/web-tutorial-video/brand/fonts/FONTS.md)。

## 许可证

代码按 [MIT](LICENSE) 许可。`skills/web-tutorial-video/brand/fonts/` 下的字体按 SIL Open Font License 1.1 分发，来源与版权见 [FONTS.md](skills/web-tutorial-video/brand/fonts/FONTS.md)。
