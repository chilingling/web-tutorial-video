# 开发本仓库的 agent 须知

本文件写给修改本仓库的 agent。使用 skill 录视频的流程在 `skills/web-tutorial-video/SKILL.md`，不在这里。

- 包管理器是 npm（workspaces）。`npm ci` 安装，`npm run validate` 校验 skill 规范，`npm test` 跑测试；测试不需要浏览器和 ffmpeg。
- skill 目录 `skills/web-tutorial-video/` 是分发给用户的全部内容：不要往里放开发用的文件，测试放 `tests/`，开发工具放 `tools/`。
- `SKILL.md` 和 `references/` 是写给执行模型的指令：描述当前行为，不写改动历史；`SKILL.md` 每次触发都整份加载，新规则优先放进 `references/` 或 `tv.mjs` 的输出。
- 脚本的错误信息就是执行模型的修改指引：新增检查时写明错在哪、怎么改。
- 代码风格：ES modules、两空格缩进、单引号、不写分号，注释用中文，只写意图和非显然的原因。
- `harness/config.local.json` 不提交，里面有模型渠道地址。harness 的运行目录默认在仓库之外（`~/.cache/web-tutorial-video/harness-runs/`），不要改到仓库里：Claude Code 会向上读取 `CLAUDE.md`，执行器会读到本文件。
- 改 skill 的行为后，按 `harness/README.md` 在固定任务上对比改动前后的执行。
