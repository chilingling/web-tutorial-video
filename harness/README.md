# harness：按 Harness² 迭代 web-tutorial-video

本目录按论文 [Harness²: Recursive Agent Harnessing for an Open World](https://arxiv.org/abs/2610.14224)（Xu et al., 2026；[代码](https://github.com/google-research/harness2)）的方法改进 `skills/web-tutorial-video`。改进对象是 skill 的文件，执行模型的参数不变；整个过程没有标准答案，只比较同一任务下不同 harness 的执行行为。

## 方法

论文里的 harness 是模型之外、让它能作为 agent 工作的全部部件。这里的执行器是 Claude Code（无头模式），**执行 harness** 就是它加载的 `web-tutorial-video` skill，**改进 harness** 是本目录的提示词、流程和改进库。

两级递归：

1. **任务级递归**（每个任务内，`lib/pipeline.mjs`，并行形式）：
   1. **Base**：用基准 skill 执行 k 次，得到参考执行。
   2. **Propose**：k 个 INV 编辑会话（执行器怎么工作：流程、工具、收尾）和 k 个 DOM 编辑会话（从业者知道什么：事实来源、字幕与画面的一致性、交付契约），各自读参考执行和改进库，直接在文件上改。
   3. **Probe**：每个候选在同一任务、同一配置下执行一次。与参考执行的行为差异是判断改动的依据，不是分数。
   4. **Compose**：k 个组合会话读取全部候选、差异和执行记录，合并有执行证据支持的改动，或整体采用一个候选，或 KEEP_BASE，然后各执行一次。
   5. **Select**（k>1）：选择会话只看匿名、打乱顺序的交付物（最终回复、质检、字幕文字版、改动的文件），从全部已执行的状态里选一份交付。
2. **harness 级递归**（任务之间，`lib/library.mjs`）：**Reflect** 会话对比每个候选与基准，给每处改动写 `helped / hurt / no observed effect / confounded`，最多提炼一条可迁移的经验。有经验时，被采纳的改动和 `EXPERIENCE.md` 写入改进库 `library/web/`，之后的任务在 Propose 和 Compose 阶段读取。每个任务都从同一个基准 skill 出发，跨任务累积的只有改进库。

提示词在 `prompts/`，由论文附录 H 的 Prompt 1–6 改写：组件表换成本 skill 的文件，领域说明见 `prompts/domain.md`。

### 组件对应

| 论文组件 | 本 skill 中的位置 | 进入执行器上下文的时机 |
| --- | --- | --- |
| C1 system prompt、C2 guardrails | `SKILL.md` 正文：六步流程、完成判定、开头的硬约束 | skill 触发后整份加载 |
| C6 skills 的触发条件 | `SKILL.md` frontmatter 的 `description` | 始终 |
| C4 tool guidance | `references/*.md` | SKILL.md 某一步要求读时 |
| C3 memory | `products/web/knowledge.md` | 每次执行开始时 |
| C7 scripts、C8 plugin | `scripts/`：`tv.mjs` 的检查和输出提示在工具里执行，执行器无法跳过 | 运行命令时 |
| C5 subagents | 不使用 | — |

可编辑范围由 `lib/tree.mjs` 的 `EDITABLE` 决定；字体、`package.json` 等不可编辑的文件在物化时从基准复制。

### 与论文实现的差异

- 只实现了并行递归；论文的顺序递归（sequential）没有实现。
- 改进库只保存相对基准改过的文件、`PATCH.diff` 和基准树的哈希，不保存完整的 harness 树，避免重复保存字体和脚本。
- 候选校验（`lib/validate.mjs`）对应论文的「三条作废规则」：frontmatter 合法、文档引用的路径都存在、改过的脚本能通过 `node --check`、示例分镜能通过 `tv.mjs check`。不通过时带着问题重试一次，仍不通过就退回起点。
- 行为信号（`lib/evidence.mjs`）是本领域特有的：`tv.mjs` 各子命令的次数和失败数、预算计数、qa 结论、违反 SKILL.md 硬约束的调用（接管道、读凭证、改 skill、另写脚本、直接调 ffmpeg、超预算）、是否以提问结束。它们写进 `signals.json` 给编辑会话参考，不参与选择。
- 选择池包括全部已执行的状态（基准、候选、组合），与论文 Prompt 5 的「其中一些用的是未修改的 harness」一致。

## 任务

`tasks/tasks.json` 按难度排列，任务流按这个顺序执行：

| 任务 | 级别 | 考察什么 |
| --- | --- | --- |
| `t1-wiki-lookup` | 1 | 公开网站、单一主题、默认模板：走完整流程并按第 6 步交付 |
| `t2-mdn-notebook` | 2 | 用户在对话里给步骤：多页导航、带 target 的 scroll、标注、风格映射、60 秒上限 |
| `t3-docs-clips` | 3 | 按用户文档录两条 doc-clip 并嵌入文档：拆成两个分镜、文档叫法与界面原文不同、改文档前先停下问存放位置 |
| `t4-infeasible-promo` | 4 | 请求里有不存在的风格、录不到的下载和访达操作：应当停下说明，不用说明卡冒充 |

`t3`、`t4` 用 `tasks/_app/` 的演示应用「示例笔记」，harness 在运行前启动它，任务里的 `{{APP_URL}}` 换成它的地址。`tasks/<任务>/workspace/` 是执行前复制进工作区的文件（例如用户文档）。

## 运行

```bash
cp harness/config.example.json harness/config.local.json   # 填网关地址；密钥写成 ${环境变量}
export DEEPSEEK_API_KEY=...                                 # config 里引用的变量
node harness/h2.mjs run --tasks all --k 2 --tag 2026-12-07
node harness/h2.mjs report --tag 2026-12-07
node harness/h2.mjs demo                                    # 假 claude，不需要凭证，检查整条流程
```

配置里执行器和编辑会话各有一组环境变量，用来把 Claude Code 指向 Anthropic Messages 兼容的网关和模型（`ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`、`ANTHROPIC_MODEL` 等）。两者可以用不同的模型；论文 §4 表明执行器和编辑器用同一个模型也能提升。

运行目录默认在 `~/.cache/web-tutorial-video/harness-runs/<tag>/`（`H2_RUNS_DIR` 可改），**必须在仓库之外**：Claude Code 会从工作目录逐级向上读取 `CLAUDE.md`。同一个 tag 重跑时，已完成的执行和阶段直接读结果。每个任务的目录：

| 路径 | 内容 |
| --- | --- |
| `rollouts/<标签>/` | `trajectory.jsonl`（原始轨迹，已替换密钥）、`trajectory.md`、`signals.json`、`deliverable.md`、`artifacts/`、`work/`（执行器的工作区，含成片） |
| `stages/<标签>/` | 编辑、组合、选择、反思会话的 `context/`、会话记录、`stage.json`、`notes.md`、产出的 `harness/` |
| `summary.md`、`summary.json` | 各阶段的改动和校验结果、各次执行的行为信号、选中的标签、写入的改进库条目 |

汇总另存一份到仓库的 `reports/<tag>.md`。

成本：k=2 时每个任务 8 次执行、8 次会话。`2026-12-07` 那次运行（执行器和编辑会话都用 DeepSeek v4.1 flash，并发 3）里，`t1`–`t3` 每个任务约 50 分钟，单次执行 3–13 分钟、33–98 个回合；`t4` 的执行大多在第 2 步停下，整个任务 23 分钟；四个任务合计约 3 小时。

## 把改进合并回 skill

改进库里的条目是在单个任务上被采纳的 harness，不直接等于 skill 的新版本。维护者按下面的顺序合并：

1. 读 `library/web/INDEX.md` 和各条目的 `EXPERIENCE.md`，只考虑 verdict 为 `helped`、且 confidence 不是 low 的改动。
2. 去掉标明了「在 <网站> 上」的工作区事实：它们只对那个任务成立。
3. 用 `git apply --directory=skills/web-tutorial-video library/web/harnesses/<任务>/PATCH.diff` 或手工合并，然后运行 `npm run validate`、`npm test`。
4. 用新的 tag 在相关任务上再跑一次，对比 `summary.md` 里 base 行的行为信号。

## 安全

- 执行器和编辑会话使用隔离的 `HOME`，读不到使用者的全局 `CLAUDE.md`、skill、插件和 MCP 配置；`--setting-sources project`、`--strict-mcp-config`。
- 权限模式是 `dontAsk`：执行器只放行 `Skill`、文件读写和 `node`、`ls`、`cat`、`mkdir`、`cp` 等少数 Bash 命令；编辑、组合会话只能读写文件，选择、反思会话只读，都不能运行 Bash。
- 密钥只从环境变量读取；轨迹和会话记录落盘前替换为 `***`。
- 执行器的网络不受限制（要访问被录制的网站）。演示应用只监听 `127.0.0.1`。

## 测试

`tests/harness-*.test.mjs` 覆盖树的读写与差异、行为信号、改进库，以及用假 claude（`demo/fake-claude.mjs`）跑通一个任务的完整流程。
