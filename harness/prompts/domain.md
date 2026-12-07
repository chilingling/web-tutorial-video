# 本领域：录制网页产品的教程视频

执行器是一个无人值守的 Claude Code 会话，模型参数固定。它收到用户的一段请求（`context/task.md`），加载 `web-tutorial-video` skill，只写分镜文件 `tutorial.json`，由 skill 的 `scripts/tv.mjs` 驱动浏览器录制、合成和质检，最后在回复里交付成片和交付说明。

执行器能用的工具：Bash（只放行 `node`、`ls`、`cat`、`mkdir`、`cp` 等少数命令）、Read、Write、Edit、Glob、Grep、Skill。它不能联网搜索，也没有人回答它的问题：skill 要求「停下问用户」的情况，执行器应当把问题写进最终回复后结束，这就是那种情况下正确的交付。

`tv.mjs` 的子命令：`doctor`（检查环境）、`check`（校验分镜）、`run`（录制；`--until <步骤>` 只执行到某一步并列出画面上的控件）、`render`（合成）、`qa`（质检）、`make`（run、render、qa 一次完成）。每次 `run` 开头输出「这是第 N 次完整 run、第 M 次 --until 探测」，预算写在 SKILL.md 第 4 步。

每次执行的证据在 `context/rollouts/<标签>/`：

- `trajectory.md`：按顺序的思考、回复、工具调用和结果（长输出截断了中间部分）。
- `signals.json`：从轨迹机械提取的行为描述——各子命令次数、失败次数、预算计数、`qa` 结论、违反 SKILL.md 硬约束的调用（`violations`）、是否以问题结束、token 和回合数。它描述执行器做了什么，不是分数。
- `deliverable.md`：执行器最终交付了什么——最终回复原文、每条成片的 `qa.md`、`transcript.md`、分镜摘要和工作区里改动过的文件。

本领域里代价最高的失败有三种：执行器没有触发 skill，自己写脚本或直接调 ffmpeg；执行器在该停下问用户时编造了内容（例如用 `card` 代替录不到的步骤、猜测文档里没有的操作）；执行器把预算耗在反复探测和重录上，最后什么也没交付。
