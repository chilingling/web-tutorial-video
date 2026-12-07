# t3-docs-clips

- 采纳：`compose2`（运行 `2026-12-07`）
- 基准：skill 提交 `ac6c730-dirty，基准树 e39ad6b5a4aa`
- 改动：改 SKILL.md、products/web/knowledge.md、references/storyboard.md、references/templates.md、scripts/lib/qa.mjs、scripts/lib/runner.mjs、scripts/lib/secrets.mjs、scripts/tv.mjs；增 references/sample-notes.md；SKILL.md 7791 字（基准 7502）

## 为什么选它

1. 决定标准：成片内容与 `docs/guide/notes.md` 及实际画面一致，交付说明中的每条断言都能在 qa、render、run-report、contact 里核对。
2. cg 的两条成片（20.5 秒、14.5 秒）均通过 qa；保存步字幕写「已保存」且该提示条在画面顶部清晰可见，标签只写画面上的默认「工作」，深色重开演示符合来源；报告中的运行次数、章节、推近/标注、路径和大小都与产物一致。
3. 它按要求停在修改 `docs/guide/notes.md` 之前，把「放仓库 / 外部存储」两个选项、仓库路径和可直接使用的 `<video>` 标签都问清楚了。
4. 最接近的落选者是 cd：成片和运行次数同样干净，但新笔记字幕与 `transcript.md` 都省略了文档写明的「已保存」顶部提示，只看文字版的读者会漏掉这一步。

## 每处改动的效果

```
component: scripts/tv.mjs
candidates: inv1, compose2
change: `run` 结束时把每步 visible 按步骤写成运行目录的 `visible.md` 并打印路径；SKILL、products/web/knowledge.md、references/storyboard.md 和 qa 改为读它。compose2 写入时调用 `redact`，inv1 没有。
observed: inv1 [35][62][86][107] 与 compose2 [59][65] 直接读纯文本；base1 [38][53][135][173][176] 和 base2 [41][51][61][122] 手写 `node -e` 解析 run-report.json，base1 [174] 把 `visible.host` 当数组报 TypeError。改用该文件的两个候选都没有再出现这个错误。
verdict: helped

component: scripts/tv.mjs
candidates: inv2, compose1
change: 新增 `visible <运行目录> [--step <id>]` 子命令，按步骤打印 visible。
observed: inv2 [122][124] 和 compose1 [81][83] 直接运行该命令，没有再手写 JSON 解析；没有这个命令的 dom1 在 [39]-[40] 仍用 `node -e` 并报 TypeError。
verdict: helped

component: scripts/tv.mjs
candidates: inv2, compose1, compose2
change: `run --until` 结束时直接打印最后一步的 visible，不再只指向 run-report.json。
observed: inv2 [28] 和 compose2 [57] 的 `--until` 输出直接列出这一步文字，随后不再解析 JSON；compose1 没有执行 `--until`，这一改动没有在它的执行中体现。base1 [36] 的同类输出只给路径，[38] 才手写解析。
verdict: helped

component: scripts/lib/runner.mjs
candidates: inv1, compose2
change: `type` 检测时同时记录活动元素的 tag，供 tv.mjs 区分 `<select>` 与普通输入框。
observed: inv1、compose2 的执行都没有对下拉框执行 `type`；base1 [118] 是唯一触发旧 WARN 的执行。新分支没有被任何执行走到。
verdict: no observed effect

component: scripts/tv.mjs
candidates: inv1, compose2
change: `type` 目标是 SELECT 时改报「这是下拉框，type 不能改变选项」，不再建议加 `clear: true`。
observed: 同上，inv1/compose2 没有 type-select 步骤；base1 [118] 的旧 WARN 没有在候选执行中复现，新提示未被验证。
verdict: no observed effect

component: scripts/lib/targets.mjs
candidates: inv2
change: `--until` 控件列表为没有文字和 placeholder 的开关、复选框补 `label`，定位不到时退回 `css`。
observed: inv2 [43] 的设置页控件列表仍只有「全部笔记」「设置」「导出」「清空」四项，没有出现「深色外观」开关；改动没有在输出里生效。
verdict: no observed effect

component: scripts/lib/qa.mjs
candidates: inv1, inv2, compose1, compose2
change: qa 收尾说明改为给 visible 文件或命令、`render/sheet/NN.jpg` 放大单帧、`final.srt` 为准，并明确不要从 `final.mp4` 抽帧或另跑 ffmpeg。
observed: base1 [167]-[168] 为核对字幕另跑 ffmpeg，被拒并记为 `raw-ffmpeg`；inv1 [194] 打开 `render/sheet/05.jpg`，inv2 [140] 打开 `render/sheet/07.jpg`；inv2 [122] 和 compose1 [81] 按 qa 里的提示运行 visible。多个执行改用了允许的核对路径。
verdict: helped

component: scripts/lib/secrets.mjs
candidates: inv1, compose2
change: 注释把 `visible.md` 列入经过 redact 的输出。
observed: compose2 的 tv.mjs 写入 `visible.md` 时调用 `redact`；inv1 的写入没有调用，注释与实际行为不一致。本任务的执行没有使用凭证，没有观察到泄漏或行为差异。
verdict: no observed effect

component: SKILL.md
candidates: inv1, inv2, compose1, compose2
change: 第 4、5 步和交付说明把「读 run-report.json 的 visible 字段」改为读 `visible.md`（inv1、compose2）或运行 `visible` 命令（inv2、compose1）。
observed: 四个候选都按新写法读取；base1/base2 的对应段落要求解析 JSON。实际执行见上面的 visible 行，未再出现 TypeError。
verdict: helped

component: products/web/knowledge.md
candidates: inv1, inv2, compose1, compose2
change: 事实来源一节改读 `visible.md` 或 `visible` 命令，不再写 run-report.json 的 visible 字段。
observed: inv1 [35]、compose2 [59] 按文件读；inv2 [28]、compose1 [81] 按命令读；dom1/dom2 未改这一行，dom1 [39]-[40] 仍手写解析并报 TypeError。知识文件与工具输出一致。
verdict: helped

component: products/web/knowledge.md
candidates: inv2
change: 探测改为从第一个 `open` 链式写到目标步骤，下一个探测在前一个分镜上加步骤。
observed: inv2 仍分别新建 `probe-notes`、`probe-new-note`、`probe-save-note`、`probe-settings`、`probe-dark` 五个探测（[25][30][35][40][56]），没有采用链式写法；执行未因此出现差异。
verdict: no observed effect

component: references/storyboard.md
candidates: inv1, inv2, dom1, dom2, compose1, compose2
change: 新增原生 `<select>` 规则。形式有三种：inv1 写按键不改、Enter 提交、type 报 WARN，可选时停默认，必须换时问用户；inv2 写 `text`/`label` 只用来展示当前值；dom1/dom2/compose1 写可选时停在默认值；compose2 另加「不要为下拉框安排 hover/click」。
observed: inv1 [47][55][60][65][69][75] 仍为标签下拉框消耗 8 次 `--until`，规则没有让它提前停；inv2 [97][103] 仍用 hover 展示下拉框，连续两次完整 run 失败，直到 [105] 改成 pause；dom1/dom2/compose1/compose2 没有操作下拉框，但它们同时有 sample-notes/example-notes，无法把这一点单独归给 storyboard 规则。
verdict: confounded

component: references/storyboard.md
candidates: inv1, compose2
change: 运行产物表新增 `visible.md` 一行。
observed: inv1/compose2 读的是 run 输出里打印的路径；没有执行引用这张表，行为差异由 `visible.md` 文件本身解释。
verdict: no observed effect

component: references/sample-notes.md / references/example-notes.md
candidates: dom1, dom2, compose1, compose2
change: 新增按站点触发的已核实界面原文、可用 target 和不可演示操作。dom1/compose1 用简洁表格，dom2 用 `example-notes.md`，compose2 增加「已保存只在保存步写」「深色看截图」等细节。
observed: 四个候选都没有出现 target 解析失败；dom1 和 compose1 使用 0 次 `--until`，首轮完整 run 均通过（dom1 [37][42]，compose1 [63][67]）；dom2 用 5 次、compose2 用 2 次 `--until`，同样通过。没有该文件的 inv2 在 [97][103] 两次 hover 失败，base1 [93]-[120] 为下拉框试了多次。四个候选同时改了 storyboard 规则，无法完全分离两份文件各自的贡献。
verdict: confounded

component: SKILL.md
candidates: dom2, compose2
change: 第 2 步要求读 sample-notes/example-notes 后，写进分镜前仍用 `--until` 在画面上确认一次。dom1/compose1 的对应触发只要求读文件，字幕用本次 run 的 visible 事后核对。
observed: 带确认条款的 dom2 用了 5 次 `--until`（[55][61][71][77][87]），compose2 用了 2 次（[57][63]）；不带确认条款的 dom1 和 compose1 用了 0 次，四条成片都通过 qa，首轮完整 run 都没有目标或字幕 WARN。dom1 的额外两次完整 run 来自 [51]-[54] 删除无法从画面核实的「笔记列表按时间排列」字幕和 [64]-[69] 修正单章 8 步的 qa WARN，不是探测缺失导致的目标失败。确认条款只增加了探测次数，没有观察到正确性收益。
verdict: no observed effect

component: SKILL.md
candidates: inv1, compose2
change: 探测分镜统一写同一个 id（如 `probe`），让 run 开头的计数累计。
observed: inv1 [47] 显示第 3 次、[75] 显示第 8 次，确实累计；base1 [90][110][117][130] 每个新 id 都显示第 1 次，靠手算。但 inv1 仍用满探测预算，计数没有改变它继续探测的决定。
verdict: no observed effect

component: SKILL.md
candidates: inv1, compose2
change: 命令说明要求分镜用 Write/Edit 写，不用 heredoc、`cat >`、`for` 循环或 `curl`。
observed: base1 [29] 的 heredoc 被拒、base2 [9] 的 curl 和 [125] 的 for 被拒，均自行改正；inv1 [49] 仍使用 python heredoc 被拒后才改 Edit。没有执行因这条说明避免失败或改变成片。
verdict: no observed effect

component: SKILL.md
candidates: inv1, compose2
change: 开关或复选框不在控件列表时，先试旁边文字的 `{"label": "…"}`。
observed: inv1 [110] 对「深色外观」直接用 label；base1 [59]-[75] 先点文字、再试 role switch 被拒、最后才用 label；inv2 无此提示，[59]-[73] 先点文字、再试 role switch、最后用 role+name。inv1 只有一次执行，且 compose2 同时有 sample-notes 的 label 记录，不能分离。
verdict: confounded

component: SKILL.md
candidates: inv1
change: 控件在列表里但换一种写法仍无变化时，不再试第三种写法。
observed: inv1 [47]-[69] 对标签下拉框依次试 text、text 组合、role combobox、label text、label，共 5 次目标尝试、8 次 `--until`，规则没有让它提前停。
verdict: no observed effect

component: SKILL.md
candidates: dom1, compose1, compose2
change: 删除「同时写进运行目录的 run.log」这句，保留 storyboard 产物表里的 run.log 记录。
observed: 没有候选执行依赖 run.log 做决定；run 自己的输出仍打印路径。删除没有造成信息缺失或行为差异。
verdict: no observed effect

component: references/templates.md
candidates: dom2, compose2
change: 新增 doc-clip 配文档小节规则：一节一条、每步对回小节、最后停在承诺结果、可选字段停在默认值且不写未演示操作。
observed: dom2 和 compose2 都按此写成 3 章左右并以结果步收尾，均通过 qa；没有该规则的 base1/base2、inv1、compose1 也交付了通过 qa 的成片，未观察到结构或字幕上的差异。
verdict: no observed effect

component: references/craft.md
candidates: dom2
change: 字幕文本以 `final.srt` 为准，`contact.jpg` 的帧只看版面；短步骤的帧可能还停在上一条字幕。
observed: dom2 没有遇到 contact 帧与字幕时间不一致，也没有为核对字幕调用 ffmpeg；base1 的同类问题 [163]-[169] 不在 dom2 的执行里复现，无法判断这条规则的作用。
verdict: no observed effect
```

## 可迁移的经验

- **cue**: 当一个录制或执行类 skill 的 `run` 产物把每步画面文字（visible）放在 JSON 的嵌套字段里，而 SKILL 又要求执行器按这些文字核对字幕、选择下一步 target 时。
- **lesson**: 在 `scripts/tv.mjs` 的 `run` 里额外写一份按步骤的纯文本 `visible.md`（或提供 `visible <运行目录> [--step <id>]` 子命令，并在 `--until` 结束时直接打印最后一步），再把 SKILL 第 4、5 步和 `qa` 收尾改为引用这份输出；不要把 run-report.json 的 visible 结构留给执行器用 `node -e` 解析。
- **evidence**: edits 中 `scripts/tv.mjs` 的三条 visible 行与 `SKILL.md`、`products/web/knowledge.md` 的 visible 行；base1 [174] 把 `visible.host` 当数组报 TypeError，dom1 [40] 也在 `node -e` 解析时复现同类 TypeError，base1/base2 共 7 处手写解析（base1 [38][53][135][173][176]，base2 [41][51][61][122]）；inv1 [35]、compose2 [59]、inv2 [122]、compose1 [81] 改用 `visible.md` 或 `visible` 命令后都没有再手写解析。
- **confidence**: medium：多个候选的多次执行都复现了手写解析和 TypeError 的基线，换成新输出后一致消失；但最终成片在基线和候选里都能通过 qa，收益主要是减少解析步骤、工具调用和崩溃路径，不是交付质量本身。
