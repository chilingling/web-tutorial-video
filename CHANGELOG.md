# 更新日志

格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 新增

- 仓库按 Agent Skills 开源仓库的结构组织：skill 本体在 `skills/web-tutorial-video/`，附 Claude Code 插件与插件市场清单。
- `tools/validate-skill.mjs`：按 Agent Skills 规范校验 frontmatter 和文档里的相对链接；`npm test` 覆盖分镜校验和 harness 工具。
- `harness/`：按 Harness² 方法迭代 skill 的工具、分级任务、各阶段提示词和改进库。
- `references/craft.md` §后期处理：竖版、平台导出、背景音乐和 GIF 交给 ffmpeg-skill。
- README 首页加入演示 GIF、示例成片和四种风格的对比图，素材由 `tools/build-readme-assets.mjs` 生成。

### 修复

- `run --out` 指向仓库以外的目录、且仓库里还没有 `tmp/tutorial-video/` 时，写运行计数报 ENOENT。

## [0.1.0] - 2026-12-06

- 首次发布。
