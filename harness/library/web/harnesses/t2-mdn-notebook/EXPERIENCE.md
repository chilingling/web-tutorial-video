# t2-mdn-notebook

- 采纳：`inv2`（运行 `2026-12-07`）
- 基准：skill 提交 `878bd09，基准树 e39ad6b5a4aa`
- 改动：改 products/web/knowledge.md、scripts/lib/qa.mjs、scripts/lib/targets.mjs；SKILL.md 7502 字（基准 7502）

## 为什么选它

决定性标准是自洽与可用：cg 的最终回复、成片记录和 qa 全部对得上（38.8 秒、9/9 步、8 条字幕、5.9 MB），并且明确记录第一次成片示例代码被字幕框遮挡后重录、最终停在画面中部，正好满足「让观众看到示例代码」。
它把事实来源归到用户指令和实际录制画面，没有补充 context/source 之外的出处。
最接近的落选者 cc 同样干净（39.5 秒、9/9、9 条字幕），但把分镜依据说成 references/mdn.md「记录的是本工作区两次录制核对过的」内容，这个出处不在 context/source 里，无法核对。
其余 ca/cb/cd/ce/ch 的最终回复与成片记录存在文件大小矛盾（如 ca 5.8 vs 6.1 MB、cd 7.0 vs 6.5 MB），因此不选。

## 每处改动的效果

```
component: products/web/knowledge.md
candidates: inv1、inv2、compose1、compose2
change: 把「先写一个只到入口的分镜」改成探测分镜一开始就写 2 章以上：inv1「到入口就停（check 也要章节数，后面几章先写操作步骤）」、inv2「tutorial 也要 2 章，入口和后续步骤拆成两章」、compose1「入口和后续步骤各写一章」、compose2「tutorial 要 2–5 章，后面几章先写操作步骤」。
observed: base1 [29]–[30] 和 base2 [30]–[31] 的首个 1 章探测分镜都被 `check` 以「tutorial 要 2–5 章」拒绝，各多一次写入和一次 run；inv1 [26]–[29]、inv2 [29]–[31]、compose1 [31]–[33]、compose2 [34]–[36] 首次 `check` 都通过，没有这次失败。
verdict: helped

component: scripts/lib/targets.mjs
candidates: inv1、inv2、compose1、compose2
change: `listControls` 对只有 aria-label、没有可见文字的控件加注，提示其名称不是画面上的文字。写成四种形式：inv1 在名称后「（名称来自 aria-label，画面上没有这段文字）」；inv2 在行尾「名称来自无障碍属性，不是画面上的文字（字幕不要用「」引用）」；compose1 在名称后「（名称来自 aria-label，不是画面上的文字；字幕不要用「」引用）」；compose2 在行尾同 inv2。
observed: base2 [42] 的列表只有 `button "搜索本站"`，[90] 把它写进字幕，[99] 收到 WARN，[105]–[108] 修改后多跑一次完整 run；base1 [35] 看到同一名称但没有引用。带加注的 inv1 [31]/[36]、inv2 [34]/[45]、compose1 [40]、compose2 [55] 都改用可见的「搜索」按钮或动作描述，0 WARN。但 compose1/compose2 的 `references/mdn.md` 也写了同一规则，inv1/inv2 没有 mdn.md，base1 没有加注也避开了，无法把避免 WARN 单独归给这处加注。
verdict: confounded

component: scripts/lib/runner.mjs、scripts/tv.mjs
candidates: inv1
change: `labelChecks` 增加 `ariaOnly` 检测（`page.evaluate` 查 aria-label/title 元素），`tv.mjs` 对「字幕引用了 aria-only 名称、画面 visible 里没有」输出专用 WARN，提示改成动作描述。
observed: inv1 全程没有出现这个场景（它用可见的「搜索」按钮，字幕也不引用「搜索本站」），[88]–[89] 完整 run 直接通过；没有一次执行触发新增分支，也没有与基准组不同的行为。
verdict: no observed effect

component: scripts/lib/qa.mjs
candidates: inv1、inv2、compose1、compose2
change: qa 收尾说明把 `contact.md` 指明为运行目录，并新增：需要看某一步成片画面时打开运行目录 `render/sheet/NN.jpg`（编号同 `contact.md`），不要从 `final.mp4` 抽帧。inv1 写「某一格看不清时…同编号的单帧」；inv2 写「render/sheet/01.jpg 这类单帧…不要另跑 ffmpeg」；compose1/compose2 写「与 contact.md 序号相同…不要从 final.mp4 抽帧」。
observed: base1 [110]/[113]/[115] 三次、base2 [131]/[134] 两次用 ffmpeg 从 `final.mp4` 抽帧，全部被权限拒绝。inv1 [98] qa 输出后 [109] 读 `render/sheet/10.jpg`；inv2 [103] 后 [124]–[141] 读 `render/sheet/04/05/06/08/09.jpg`；compose1 [115] 读 `render/sheet/09.jpg`；compose2 [85]/[149] 读 `render/sheet/11/12.jpg`。四次执行都没有再从 `final.mp4` 抽帧。inv2 还在 [143] 用 sheet/08 发现字幕框盖住示例代码，[145] 把 scroll target 改成 `{"text":"const numbers"}`，[153]–[155] 确认代码移到画面中部，[157]–[163] 重录并通过。compose2 仍尝试用 ffmpeg 裁剪 sheet 图片（[88]/[108] 被拒），但不是从成片抽帧。
verdict: helped

component: SKILL.md
candidates: inv1、compose1、compose2
change: 第 5 步把「顺序见 `contact.md`」改成「顺序见运行目录的 `contact.md`」；inv1 同时删掉「的成片画面」四字。
observed: base2 [124]–[128] 先在 skill 的 `references/` 下找 `contact.md`，读失败后才在 [139] 找到运行目录里的文件。inv1 [98]、compose1 [95]、compose2 [77] 的 qa 输出都写成运行目录，三次执行都没有再找错。inv2 只改了 qa.mjs、没有改 SKILL.md，也没再找错路径，说明 qa 文案单独就够；SKILL.md 这一行的独立作用没有执行能分离。
verdict: confounded

component: SKILL.md
candidates: dom1、dom2、compose1、compose2
change: 第 2 步增加「录制 developer.mozilla.org 时读 `references/mdn.md`」的触发。dom1/compose1 作为新的第 5 项；dom2/compose2 追加在现有第 2 项后面。
observed: 四个候选都在写分镜前读到了 mdn.md（dom1 [10]、dom2 [14]、compose1 [10]、compose2 [16]）。没有触发句时 mdn.md 不会被读到，但四个候选同时新增或改写了 mdn.md，无法分离触发句本身与参考内容的贡献。
verdict: confounded

component: SKILL.md
candidates: dom1、compose1、compose2
change: 第 4 步删掉「WARN 有五类」的枚举，保留「每条 WARN 都写了原因和改法」，作为新增常驻文字的字数抵偿。
observed: base2 [99]–[105] 收到 WARN 后直接按 WARN 自带的改法修正，没有依赖 SKILL 里的枚举；三个候选执行中也没有出现因缺少枚举而找不到改法的情况。没有可观察的行为差异。
verdict: no observed effect

component: references/mdn.md
candidates: dom1、compose1、compose2
change: 新建站点参考，写首页搜索按钮的 aria-label（「搜索本站」，visible 里没有）、结果项 `Array.prototype.map()` 的点击或 Enter、文档页「语法」「示例」的 `role: heading` 定位、示例与语法的代码文字、标注看 `render.json` 的 `marks``；dom1 版不含任务专属内容，compose1 在其上补「scroll 到代码行」，compose2 再补「首页可见的 `button "搜索"` 也能打开搜索框」。
observed: dom1 [10]–[11] 读到后 [28] 一次写出 3 章分镜，[35]–[36] 只做 1 次 `--until` 探测、[60]–[61] 1 次完整 run 通过，38 回合/242 秒；base1 用 5 次探测、63 回合/413 秒，base2 用 6 次探测、59 回合/431 秒。compose1 用 3 次探测、2 次完整 run，52 回合/601 秒；compose2 用 2 次探测、2 次完整 run，65 回合/611 秒。dom1/compose1/compose2 同时改了 SKILL、craft、storyboard 等，无法把探测次数的下降单独归给 mdn.md。
verdict: confounded

component: references/mdn.md
candidates: dom2
change: 在站点事实上加「这条教程要证明的事」「用户没提的章节不解说」、实测时长、广告文案、翻译提示、交付前检查等本次任务专属段落；其中写「打开搜索框的是『搜索本站』那个按钮」。
observed: dom2 [14] 读参考后 [33] 一次写出 3 章分镜，0 次 `--until` 探测；[43] 第一次完整 run 在 `wait-doc` 用 `{"text":"此页面由社区从英文翻译而来。","exact":true}` 等待，15 秒超时，[52] 删掉该步后 [58] 第二次完整 run 通过，46 回合/374 秒、50.8 秒成片。参考说「搜索本站」按钮才打开搜索框，但 inv1 [36]–[39] 和 inv2 [45]–[48] 用可见的 `button "搜索"` 也打开了同一个搜索框；dom2 没有测试这个说法。
verdict: confounded

component: references/mdn.md
candidates: dom1、dom2、compose1、compose2
change: 各版本都列出文档页的可见文字（如「此页面由社区从英文翻译而来。」），dom1/compose1/compose2 还写「页面标题是『map() 方法』」，但没有区分「`visible` 里的文字」和「能作为 heading/text target 等待或定位的文字」。
observed: compose2 [43] 用 `{"role":"heading","name":"map() 方法","exact":true}` 等待，15 秒超时；[48] 截图确认页面已打开、实际 heading 是 `Array.prototype.map()`，[50] 改成该名称后 [55] 探测通过。dom2 [43] 用 `{"text":"此页面由社区从英文翻译而来。","exact":true}` 等待，15 秒超时（文本被链接拆开），[52] 删除该步后 [58] 第二次完整 run 通过。dom1/compose1 没有把这些文字用作等待目标，没有触发同类失败；两次失败都来自执行器自己加的等待步，且各只有一次执行。
verdict: confounded

component: references/mdn.md
candidates: compose1、compose2
change: 增加「要让观众看到示例代码时，`scroll` 的 target 写代码本身（如 `{"text": "const numbers"}`），不要只写『示例』标题，否则标题居中后代码落在画面底部、会被字幕盖住」。dom2 的 mdn.md 没写这条，但分镜用子标题「求数组中每个元素的平方根」达到同一目的。
observed: compose1 [31] 用 `{"text":"const numbers"}`，[55] 查看 `shots/08-example-pause-host.png` 确认「示例」标题和代码同屏；compose2 [34] 同样，[63]–[65] 确认代码在画面中部；dom2 [33] 用子标题，[79]–[80] 截图同样看到代码。inv2 没有这条参考，[143] 先在 `render/sheet/08.jpg` 发现字幕框盖住示例代码，[145] 把 target 改成 `{"text":"const numbers"}` 后 [153]–[155] 确认代码移到中部，[157]–[163] 重录并通过。dom1 没有这条参考，滚到 heading「示例」后 [45] 的截图也看到完整代码块；没有执行能把「参考里写了这一行」与「代码可见」单独分离。
verdict: confounded

component: references/mdn.md
candidates: dom1、dom2、compose1、compose2
change: 写「把 `mark` 写在滚到『语法』的那一步，target 用 `role: heading`」，把滚动和标注放在同一步。
observed: compose2 第一次完整 run 的成片里，[87] 看到黄色下划线浮在「语法」标题上方；[132]–[139] 把 `mark` 从 `scroll` 拆到单独的 `hover` 步骤，第二次完整 run 后 [149]–[151] 确认下划线落在标题下方。dom1、dom2、compose1 用同样的「mark 写在 scroll」写法，[72]、[83]–[87]、[117] 的检查没有报告位置错误；inv2 没有这条参考，也把 mark 写在 `scroll` 上，`render/sheet/09.jpg` 中下划线位置正常。问题只出现在 compose2 的一次执行，无法判断是参考写法还是平滑滚动的时序导致。
verdict: confounded

component: references/craft.md
candidates: dom1、dom2
change: §字幕 增加「『』里的文字要能在这一步的 `visible` 里找到；控件列表里的名字是可访问名，画面上可能没有这段文字，MDN 的搜索按钮在列表里叫『搜索本站』」；dom2 用更短的版本表达同一规则。
observed: dom1 [28] 和 dom2 [33] 写分镜时都用了「点右上角的搜索按钮」的动作描述，没有引用「搜索本站」，最终 0 WARN。base1 没有这条规则也用了同样的动作描述；base2 没有这条规则时引用了「搜索本站」并收到 WARN。dom1/dom2 同时有 mdn.md 的同一条说明，无法分离 craft 的独立作用。
verdict: confounded

component: references/storyboard.md
candidates: dom1、compose2
change: §运行产物 增加 `shots/` 是 run 时原始画面、不含合成字幕/标注/卡片/推近；核对合成画面用 `contact.jpg`、`render.json` 的 `marks`/`zooms`/`spotlights`；compose2 还写 `render/sheet/NN.jpg` 是合成后单帧、编号同 `contact.md`。
observed: dom1 加了说明后仍在 [79] 尝试用 ffmpeg 从 `final.mp4` 抽帧（被拒）；compose2 加了说明后仍在 [88]/[108] 尝试用 ffmpeg/sips 裁剪 `render/sheet/11.jpg`（被拒）。两者都用 `contact.jpg`/`render.json` 完成了标注核对；compose1 没有这条说明，靠 qa.mjs 指向的 `render/sheet/09.jpg` 完成同类核对。看不出 storyboard 说明对行为有独立影响。
verdict: no observed effect
```

## 可迁移的经验

- **cue**: 执行器完成合成后需要核对某一步的成片画面（字幕是否遮挡内容、标注画在哪个位置、推近后内容是否还在画面里），而当前权限模式会拒绝从 `final.mp4` 抽帧时。
- **lesson**: 在 `scripts/lib/qa.mjs` 的质检收尾说明里直接给出运行目录中已有的逐帧图片 `render/sheet/NN.jpg`（编号同 `contact.md`），并写明「不要从 `final.mp4` 抽帧」；同时把 `contact.md` 指明为运行目录里的文件，避免执行器去 `references/` 下找。
- **evidence**: inv1/inv2/compose1/compose2 四个候选都改了 `scripts/lib/qa.mjs`，qa 输出后分别读 `render/sheet/10.jpg`、`04/05/06/08/09.jpg`、`09.jpg`、`11/12.jpg`，没有一次再从 `final.mp4` 抽帧；base1 [110]/[113]/[115] 和 base2 [131]/[134] 在没有这条说明时共 5 次调用 ffmpeg 从 `final.mp4` 抽帧，全部因权限被拒。inv2 还在 [143] 用 `render/sheet/08.jpg` 看到字幕框盖住示例代码，[145] 把 scroll target 改为 `{"text":"const numbers"}`，[153]–[155] 确认代码移到画面中部。
- **confidence**: high — 2 次基准执行与 4 次候选执行在同一处行为上一致分化；唯一保留是 compose2 仍尝试用 ffmpeg 裁剪 sheet 图片，但不是从成片抽帧。
