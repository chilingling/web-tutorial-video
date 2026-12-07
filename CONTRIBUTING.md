# 贡献指南

欢迎提交 issue 和 pull request。本文件说明改动放在哪里、怎么验证、PR 需要写什么。

## 环境

```bash
npm ci
npm run validate
npm test
```

`npm test` 不需要浏览器和 ffmpeg。改了录制、合成或质检时，还要在本机完整录一次示例分镜：

```bash
node skills/web-tutorial-video/scripts/tv.mjs doctor --product web
node skills/web-tutorial-video/scripts/tv.mjs make skills/web-tutorial-video/products/web/examples/wiki-search.json
```

`make` 最后输出的 `qa` 结论必须是「通过」，并打开 `contact.jpg` 看一遍画面。

## 改动放在哪里

| 改什么 | 放在 | 注意 |
| --- | --- | --- |
| agent 的流程、完成判定、硬约束 | `skills/web-tutorial-video/SKILL.md` | 每次触发 skill 都会整份加载，加一段就考虑删一段；正文不超过 500 行 |
| 某个场景才需要的规则 | `skills/web-tutorial-video/references/` | 在 SKILL.md 对应步骤里写明何时读它 |
| 录制、合成、质检 | `skills/web-tutorial-video/scripts/` | 错误信息要写明改法：agent 按输出改分镜 |
| 某个产品专用的页面和动作 | `skills/web-tutorial-video/products/<产品>/` | 接口见 `references/products.md` |
| harness 迭代工具 | `harness/` | 见 `harness/README.md` |

skill 目录里的文字是写给执行模型的指令。描述当前行为，不写改动历史；一个规则只在一个位置维护，其他地方引用它。

## 用 harness 验证对 skill 的改动

改 SKILL.md 或 references 时，可以用 `harness/` 在固定任务上对比改动前后的执行行为（见 `harness/README.md` §运行）。PR 里引用 `harness/reports/<tag>.md` 的结论即可；运行目录在仓库之外，不提交。

## Pull request

- 一个 PR 做一件事。
- 写清楚：要解决的问题、改动结果、怎么验证的（跑了哪些命令、结论是什么）。
- 新功能或修复附测试：测试放在 `tests/`，用 `node:test`，通过公开接口（CLI、导出函数）测行为。
- commit message 用 [Conventional Commits](https://www.conventionalcommits.org/)，例如 `fix(run): --out 指向仓库外时先创建计数目录`。
- 用户可见的改动在 `CHANGELOG.md` 的「未发布」一节补一行。

## 行为准则

参与本项目即表示同意遵守 [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/)。不当行为请按 [SECURITY.md](SECURITY.md) 里的私下联系方式报告。
