# t1-wiki-lookup

- 采纳：`compose2`（运行 `2026-12-07`）
- 基准：skill 提交 `ac6c730-dirty，基准树 e39ad6b5a4aa`
- 改动：改 SKILL.md、products/web/examples/wiki-search.json、products/web/knowledge.md、scripts/lib/runner.mjs、scripts/tv.mjs；增 references/novice-tutorial.md、references/wikipedia.md；SKILL.md 7609 字（基准 7502）

## 为什么选它

决定性标准是新手教程的「识别」是否成立：第一次用的人必须能在画面上看到并被字幕点名目标条目的标题和第一段，才认得出自己到了哪里。cb 明确写了「页面标题是「长城」」「第一段第一句说明长城是什么」，入口、输入、提交、左侧目录、右侧信息框、目录跳转与高亮齐全；qa 13/13 步、12 条字幕、推近 1 处/标注 2 处与交付说明一致。最接近的落选者 cg 镜头内容同样完整（34.7 秒、10/10 步），但交付说明里「理由同上」没有指代对象，也没有说明界面把词条称「条目」、搜索框 placeholder 不在 visible 这类核对限制；cb 对这些逐条写清，用户可以直接核对。

## 每处改动的效果

```
component: scripts/lib/runner.mjs
candidates: inv1, inv2
change: `labelChecks` 记录这一步是否由回车触发跳转（inv1 记 `action`/`enter`；inv2 记 `typedThenEnter`，仅在 `type` 带 `enter` 且引用文字来自 `text` 时置位），供 `tv.mjs` 的 WARN 分支使用。
observed: 字段本身不改变录制；inv1 [42] 与 inv2 [45] 的 WARN 因它得以区分 `type`+`enter`，base1 [37] 与 base2 [55] 只有通用提示。字段与 `tv.mjs` 同时改动，执行无法单独分离两者。
verdict: confounded

component: scripts/lib/runner.mjs
candidates: compose1, compose2
change: compose1 记录 `enter`/`typed`；compose2 记录 `action`/`enter`/`key`，供 `type` 与 `press` Enter 两条 WARN 分支使用。
observed: compose1 与 compose2 的 `type`/`press` 步都没有触发 label WARN（示例已拆分），新字段在两次执行里没有被读取；compose2 唯一的 WARN 是 [46] 的 placeholder，走的是通用分支。
verdict: no observed effect

component: scripts/tv.mjs
candidates: inv1, inv2
change: 对 `type` 带 `"enter": true` 的「字幕引用的文字不在画面上」WARN，改为直接给出拆分 `type`+`press` 或把字幕移到 `wait`/`pause` 的改法（inv1 给两个选项，inv2 直接给拆分）。
observed: inv1 [42] 收到 WARN 后 [43] 立即判定拆分，[48] 改分镜、[52] 探测通过；inv2 [45] 收到后 [46] 同样判定，[56] 改分镜、[63] 探测通过。base1 [37] 与 base2 [55] 收到通用「改成界面上的原文」后，分别经 [38]–[46]、[56]–[68] 读 `visible`/截图才确定拆分，[48]、[69] 才改。差别是把诊断从读画面提前到 WARN 文本本身。
verdict: helped

component: scripts/tv.mjs
candidates: compose1, compose2
change: 增加 `press` 按 Enter 的 WARN 分支，与 `type`+`enter` 分支并列，提示不要在该步字幕引用输入内容或把字幕移到 `wait`/`pause`。
observed: compose1 与 compose2 的示例已把输入和回车拆开，分镜在 `press` 步也没有再引用输入文字，两个分支都没有执行（compose1 全程无 WARN；compose2 [46] 的 WARN 是 placeholder）。dom1 [38] 在 `press` 步收到通用 WARN 后 [44] 改的是字幕措辞，但 dom1 没有这个分支，不能据此评价该分支。
verdict: no observed effect

component: products/web/examples/wiki-search.json
candidates: dom1, dom2, compose1, compose2
change: 把示例的 `type`(`enter: true`) 拆成 `type` + `press` Enter，`wait` 目标从正文「万里长城」改成 heading「长城」；dom1 保留原字幕，dom2/compose1/compose2 另给 `press` 步字幕和 `done` id。
observed: base1 [27] 与 base2 [34] 照抄示例的 `type`+`enter`，分别在 [37]、[55] 得到 `type` 步 WARN；四个候选都照抄拆分结构，`type` 步 WARN 全部没有出现。dom1 [38] 仍在 `press` 步得到同类 WARN，但那是 dom1 自己给 `press` 字幕加了「长城」引用（示例的 `press` 字幕本身不含引号），不是示例结构导致的。base2 的 `wait`「万里长城」在 [55] 0.0 秒通过且成片沿用；四个候选都改用 heading wait。四个候选同时改了建议拆分的文档，示例的独立贡献无法分离。
verdict: confounded

component: products/web/knowledge.md
candidates: dom1
change: 在 §事实来源 增加 `visible` 链接文字省略的说明；新增「已核实的站点 / zh.wikipedia.org」；示例动作列表补 `press`。
observed: dom1 [21] 用 §已核实的站点 作为「用户只给主题」时的操作路径依据，[91] 与交付 [26] 把事实来源写成 `knowledge.md` 的站点一节，而不是用户说明或用户文档；其他执行的事实来源都写用户对话。单次执行且同时改了 `craft.md` 和示例。
verdict: confounded

component: products/web/knowledge.md
candidates: dom2, compose1, compose2
change: 补「用户说了在哪个网站做什么就是操作路径」；dom2 删除「交付说明里写明事实来源」一句；compose1/compose2 补 `visible` 链接/分段说明（两种措辞）。
observed: base1 [19]、base2 [26]、inv1 [21]、inv2 [23] 都就不足的操作路径犹豫但继续；dom2/compose1/compose2 读后没有停，也只体现在推理文字，工具调用和交付没有差别。compose1 [48] 与 compose2 [59] 看 `visible` 时没有出现链接拼接导致的 WARN；删除交付说明一句后 dom2 的交付仍写了事实来源。
verdict: no observed effect

component: references/craft.md
candidates: dom1
change: 加「带 `enter` 的 `type` 要拆成 `type`+`press`」与「指代界面部位用画面上的叫法」两条规则。
observed: dom1 [29] 在第一次探测前就写成拆分结构，但示例同样已拆分；[38] 的 WARN 落在 `press` 步，`craft.md` 的 `type`+`enter` 规则没有覆盖，[44] 改的是字幕措辞。命名规则下 dom1 用「目录」「信息框」，base1 [64] 用了「引言」而 base2 [60]/[83] 没有；没有执行能分离规则与示例/知识的作用。
verdict: no observed effect

component: references/wikipedia.md
candidates: dom2, compose1, compose2
change: 新建按站点记录的参考：搜索框、联想列表、回车直达、目录、信息框、首段链接省略、横幅/外观面板、界面「条目」；并给出等 heading 与拆 `type`/`press` 的写法。
observed: dom2 [9]–[12]、compose1 [13]–[14]、compose2 [14]–[15] 都读了；三次执行都用 heading 等标题，没有 `type` 步 WARN。base1 [27] 也自行选了 heading，base2 [55] 仍用「万里长城」并沿用，说明文档不是唯一来源；拆 `type`/`press` 同时由示例和文档给出，无法分离。
verdict: confounded

component: references/novice-tutorial.md
candidates: dom2, compose2
change: 新建新手教程规则：识别步必须点名标题或第一段第一句，按入口/到达/识别/结构/一个操作/收尾组织，并规定界面叫法与同名页核对。
observed: dom2 [27] 明确按本文件规划章节，成片 4 章并含「认准长城词条」和首段引用；compose2 [23] 同样据此规划 4 章，[36] 写入 `title`+`intro` 步，成片 4 章、2 处标注。没有该文件的 compose1 [29]–[34] 是 3 章、无独立识别章。代价：compose2 [46] 在 `searchbox` 字幕引用 placeholder「搜索维基百科」得到 WARN，[47] 明确说这是「novice doc wants to use the interface name」导致的，[52] 去掉引号才通过。两次执行各只有一次，且 compose1/compose2 还差 wikipedia 版本和脚本形式。
verdict: confounded

component: references/templates.md
candidates: dom2
change: 第 5 条补「`end.lines` 的下一步不能是片子里已演示过的动作」。
observed: dom2 第 4 章刚演示点目录跳转，片尾仍写「下一步：在左侧目录里挑一节慢慢读」（[67] 与交付 transcript），规则没有改变行为；其他执行没有这条规则，也没有可比的片尾差异。
verdict: no observed effect

component: SKILL.md
candidates: dom2, compose2
change: 第 2 步新增第 5 项，观众是新手时读 `novice-tutorial.md`，录维基百科时读 `wikipedia.md`。
observed: dom2 [9]–[12] 与 compose2 [15]–[17] 都因这一项读了新文件，dom2 [27]、compose2 [23] 随后的规划直接引用新文件；dom2/compose2 的其他差异与文件内容混在一起，无法分离触发项本身。
verdict: confounded

component: SKILL.md
candidates: compose1, compose2
change: 第 4 步删掉 WARN 五类枚举，保留「每条 WARN 都写了原因和改法」与 `visible` 说明。
observed: compose1 全程无 WARN；compose2 [46] 的 placeholder WARN 由保留的「字幕引用的文字不在画面上」说明处理。两次执行都没有需要该枚举才能处理的 WARN，也没有出现因删除而漏项。
verdict: no observed effect
```

## 可迁移的经验

- **cue**: 录制分镜的 `run` 会把字幕「」里的文字与步骤结束时的 `visible` 比对；某一步的动作本身会在步骤结束前让页面跳转（典型是 `type` 带 `"enter": true`，或单独的 `press` Enter）。
- **lesson**: 在 `scripts/tv.mjs` 的「字幕引用的文字不在画面上」WARN 分支里，先用 `scripts/lib/runner.mjs` 的 `labelChecks` 记录的动作字段判断该步是否会跳转；会跳转时直接输出拆分改法：把 `type` 的 `"enter": true` 去掉，下一步写 `{"do":"press","key":"Enter"}`；可再把「把字幕移到后面的 `wait`/`pause`」作为备选。不要只输出「改成界面上的原文」。
- **evidence**: base1 [37]（`type-query`）与 base2 [55]（`type`）收到通用 WARN，分别到 [48]、[69] 才通过读 `visible`/截图推断出拆分；inv1 [42] 与 inv2 [45] 收到写明拆分的 WARN 后，[43]/[46] 立即判定，[48]/[56] 改成 `type`+`press`，随后探测通过。inv1/inv2 只改了 `scripts/lib/runner.mjs` 和 `scripts/tv.mjs`，没有改文档或示例。
- **confidence**: medium：两次候选执行都按 WARN 的拆分建议改对，但同一模型、基准最终也自行改对，成片都通过；`press` Enter 分支没有被任何执行触发，dom1 [38] 在 `press` 步只收到通用 WARN 后改的是字幕措辞。
