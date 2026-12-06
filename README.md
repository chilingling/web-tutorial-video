# web-tutorial-video

录制网页产品教程视频和宣传短片的 agent skill。执行模型只写分镜文件（`tutorial.json`），`scripts/tv.mjs` 负责驱动浏览器操作、录屏、合成和质检，产出带字幕、片头片尾、封面和标注的成片。使用流程写在 [SKILL.md](SKILL.md)。

## 安装

需要 Node.js 20 以上和带 libx264 的 ffmpeg。

```bash
cd <本目录>
npm install
node scripts/tv.mjs doctor --product web
```

`doctor` 的每个 FAIL 都附带修复命令（例如安装 Playwright Chromium）。

把本目录复制或软链接到 agent 的 skill 目录即可使用，例如 Claude Code 的 `~/.claude/skills/web-tutorial-video`。

## 目录

| 路径 | 内容 |
| --- | --- |
| `SKILL.md` | 执行模型的流程：检查环境、确定内容、写分镜、录制、合成质检、交付 |
| `references/` | 分镜格式、模板与风格、字幕与节奏、Windows 录制、接入新产品 |
| `products/<产品>/` | 产品适配层与产品知识。`web` 是任意网站，不加载扩展 |
| `scripts/` | 录制核心：分镜校验、Playwright 录制、桌面录制、ffmpeg 合成、质检 |
| `brand/` | 视觉规范（颜色、字体、字号、动效）和字体文件，字体许可见 `brand/fonts/FONTS.md` |

## 接入新产品

产品需要专用页面、动作或启动配置（例如浏览器扩展）时，在 `products/` 下新建一个目录，按 [references/products.md](references/products.md) 实现 `adapter.mjs` 和 `knowledge.md`。核心按目录名自动发现产品，不用改 `scripts/`。

## 用户配置

凭证、已登录的浏览器配置、产品用到的模型配置和不随 skill 分发的品牌变体放在 `~/.tutorial-video/`，不进本目录。格式见 `references/storyboard.md` §凭证 和 `references/templates.md` §署名与品牌变体。
