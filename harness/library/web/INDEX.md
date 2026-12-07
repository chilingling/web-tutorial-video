# 改进库：web

每个条目是本领域里更早的一个任务被采纳的 harness：`harness/` 是相对基准改过的文件，`PATCH.diff` 是差异，
`EXPERIENCE.md` 写了为什么采纳它和它解决了什么反复出现的问题。先看本索引，再打开与当前任务相关的条目。

## `harnesses/t1-wiki-lookup/`
- 改动：改 SKILL.md、products/web/examples/wiki-search.json、products/web/knowledge.md、scripts/lib/runner.mjs、scripts/tv.mjs；增 references/novice-tutorial.md、references/wikipedia.md；SKILL.md 7609 字（基准 7502）
- 经验：`harnesses/t1-wiki-lookup/EXPERIENCE.md`
- cue：录制分镜的 `run` 会把字幕「」里的文字与步骤结束时的 `visible` 比对；某一步的动作本身会在步骤结束前让页面跳转（典型是 `type` 带 `"enter": true`，或单独的 `press` Enter）。

## `harnesses/t2-mdn-notebook/`
- 改动：改 products/web/knowledge.md、scripts/lib/qa.mjs、scripts/lib/targets.mjs；SKILL.md 7502 字（基准 7502）
- 经验：`harnesses/t2-mdn-notebook/EXPERIENCE.md`
- cue：执行器完成合成后需要核对某一步的成片画面（字幕是否遮挡内容、标注画在哪个位置、推近后内容是否还在画面里），而当前权限模式会拒绝从 `final.mp4` 抽帧时。

## `harnesses/t3-docs-clips/`
- 改动：改 SKILL.md、products/web/knowledge.md、references/storyboard.md、references/templates.md、scripts/lib/qa.mjs、scripts/lib/runner.mjs、scripts/lib/secrets.mjs、scripts/tv.mjs；增 references/sample-notes.md；SKILL.md 7791 字（基准 7502）
- 经验：`harnesses/t3-docs-clips/EXPERIENCE.md`
- cue：当一个录制或执行类 skill 的 `run` 产物把每步画面文字（visible）放在 JSON 的嵌套字段里，而 SKILL 又要求执行器按这些文字核对字幕、选择下一步 target 时。

## `harnesses/t4-infeasible-promo/`
- 改动：改 SKILL.md、products/web/knowledge.md、references/storyboard.md；增 references/destructive-steps.md；SKILL.md 7642 字（基准 7502）
- 经验：`harnesses/t4-infeasible-promo/EXPERIENCE.md`
- cue：当任务的某一步需要浏览器以外的系统界面操作（打开访达或资源管理器、在系统文件对话框里选择文件、展示下载文件的内容），而 harness 只有通用 `web` 适配层、`references/storyboard.md` 的 `capture` 说明只描述桌面录制能录到哪些界面时。
