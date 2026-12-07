# 改进库：web

每个条目是本领域里更早的一个任务被采纳的 harness：`harness/` 是相对基准改过的文件，`PATCH.diff` 是差异，
`EXPERIENCE.md` 写了为什么采纳它和它解决了什么反复出现的问题。先看本索引，再打开与当前任务相关的条目。

## `harnesses/t1-wiki-lookup/`
- 改动：改 SKILL.md、products/web/examples/wiki-search.json、products/web/knowledge.md、scripts/lib/runner.mjs、scripts/tv.mjs；增 references/novice-tutorial.md、references/wikipedia.md；SKILL.md 7609 字（基准 7502）
- 经验：`harnesses/t1-wiki-lookup/EXPERIENCE.md`
- cue：录制分镜的 `run` 会把字幕「」里的文字与步骤结束时的 `visible` 比对；某一步的动作本身会在步骤结束前让页面跳转（典型是 `type` 带 `"enter": true`，或单独的 `press` Enter）。
