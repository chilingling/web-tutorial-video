# 更新日志

格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 新增

- 仓库按 Agent Skills 开源仓库的结构组织：skill 本体在 `skills/web-tutorial-video/`，附 Claude Code 插件与插件市场清单。
- `tools/validate-skill.mjs`：按 Agent Skills 规范校验 frontmatter 和文档里的相对链接；`npm test` 覆盖分镜校验和 harness 工具。
- `harness/`：按 Harness² 方法迭代 skill 的工具、分级任务、各阶段提示词和改进库。
- `references/craft.md` §后期处理：竖版、平台导出、背景音乐和 GIF 交给 ffmpeg-skill。
- README 首页加入演示 GIF、示例成片和四种风格的对比图，素材由 `tools/build-readme-assets.mjs` 生成。
- `run` 在运行目录写出 `visible.md`（按步骤列出画面上的文字），`--until` 结束时直接打印这一步的文字；SKILL.md、`knowledge.md` 和 `qa` 改为引用它。
- harness 首轮运行（4 个任务，k=2）的汇总 `harness/reports/2026-12-07.md` 和改进库条目。

### 变更

以下改动来自 harness 首轮运行中判定为 helped 的条目：

- 字幕引用的文字不在画面上、且这一步是带 `enter` 的 `type` 时，WARN 直接给出拆分成 `type` 和 `press` 的改法。
- `qa.md` 的收尾说明指向 `render/sheet/NN.jpg` 单帧，不再需要从成片抽帧。
- `products/web/knowledge.md`：探测分镜按 `tutorial` 的章节下限写 2 章；新增 §录制限制，说明桌面录制不增加操作系统界面的动作。

### 修复

- `run --out` 指向仓库以外的目录、且仓库里还没有 `tmp/tutorial-video/` 时，写运行计数报 ENOENT。
- harness 只读取会话 `result` 字段，模型把最终回复拆成几条消息时丢掉前面的部分；改为拼接最后一次工具调用之后的全部文字。

## [0.1.0] - 2026-12-06

- 首次发布。
