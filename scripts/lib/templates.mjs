// 视频模板：片头、章节过渡、字幕、推近、片尾的组合。分镜只写模板名（顶层 "template"），其余由这里决定。
// 颜色、字体、动效时长取自 brand/brand.json，这里只选择用哪种版式。
export const TEMPLATES = {
  tutorial: {
    use: '安装、配置、使用演示：观众照着视频操作',
    minSeconds: 15,
    maxSeconds: 180,
    chapters: [2, 5],
    // 片头：标题卡，logo 入场后标题上移淡入
    window: { width: 1640, height: 900 },
    intro: { kind: 'title', ms: 2600, kicker: '教程' },
    // 章节：画面上一直显示当前章节（步骤指示），从第 2 章起换章时插入章节过渡（第 1 章紧跟标题卡）。
    // 两者各有几种做法（INDICATORS、TRANSITIONS），render 的 --indicator、--transition 可以换
    chapter: { kind: 'steps', indicator: 'caption', transition: 'pullback' },
    captionSize: 30,
    // 推近：输入框打字、AI 回答出现时自动触发
    zoom: { scale: 1.5, sidepanelScale: 1.8, onClickSmall: false },
    outro: { kind: 'end', ms: 3200 }
  },
  promo: {
    use: '功能宣传、发布、社区分享：让观众知道这个功能能做什么',
    minSeconds: 15,
    maxSeconds: 60,
    chapters: [1, 5],
    // 片头：品牌动画（logo + 产品名）接标题，一个连续片段
    window: { width: 1640, height: 900 },
    intro: { kind: 'sting', ms: 3600, kicker: '新功能' },
    // 章节：不插全屏卡，章节开始时左下角滑入品牌条
    chapter: { kind: 'lowerThird', ms: 2600, label: false },
    captionSize: 34,
    zoom: { scale: 1.6, sidepanelScale: 1.8, onClickSmall: true },
    outro: { kind: 'logo', ms: 3000 }
  },
  'doc-clip': {
    use: '没有片头片尾的视频：首帧就是产品画面，网页铺满画面',
    minSeconds: 5,
    maxSeconds: 180,
    chapters: [1, 5],
    // 不画窗口外框和地址栏，网页铺满画面；窗口取网页区域为 16:9 的尺寸（浏览器标签栏和工具栏约 87 px 高）。
    // 画面缩小显示（例如嵌进文档栏）时字幕也要看得清，字幕加大
    frame: false,
    window: { width: 1600, height: 987 },
    intro: { kind: 'none', ms: 0 },
    chapter: { kind: 'none', ms: 0, label: false },
    captionSize: 40,
    zoom: { scale: 1.5, sidepanelScale: 1.8, onClickSmall: false },
    outro: { kind: 'hold', ms: 1500 }
  }
}

export const TEMPLATE_NAMES = Object.keys(TEMPLATES)

/** 步骤指示：演示过程中怎样显示当前在第几章 */
export const INDICATORS = {
  caption: '字幕盒左侧显示「2/3」编号，每章第一条字幕在文字上方多一行章节名',
  band: '窗口上方的步骤条列出全部章节并高亮当前章，窗口相应缩小'
}

/** 章节过渡：从第 2 章起，换章时插入的片段。ms 是片段时长 */
export const TRANSITIONS = {
  pullback: { ms: 2000, use: '窗口缩到右侧，左侧列出全部章节并高亮当前章，再推回原画面' },
  dim: { ms: 1800, use: '画面原地虚化压暗，叠加章节列表' },
  card: { ms: 1800, use: '全屏章节卡：「第 N 步」和章节标题' }
}

export const templateOf = (spec) => TEMPLATES[spec.template ?? 'tutorial'] ?? TEMPLATES.tutorial

/**
 * 检查 render 的 --indicator、--transition。返回错误说明，没有错误时返回空串。
 * 只有章节显示为 steps 的模板（tutorial）能换；其他模板的章节显示是固定的
 */
export function lookError(spec, opts) {
  const tpl = templateOf(spec)
  for (const [key, list] of [
    ['indicator', INDICATORS],
    ['transition', TRANSITIONS]
  ]) {
    if (opts[key] === undefined) continue
    if (tpl.chapter.kind !== 'steps') return `--${key} 只用于 tutorial 模板；"${spec.template}" 模板的章节显示是固定的`
    if (!Object.hasOwn(list, opts[key])) {
      const names = Object.entries(list).map(([n, v]) => `${n}（${typeof v === 'string' ? v : v.use}）`)
      return `--${key} 只能是 ${names.join('、')}，当前是 ${JSON.stringify(opts[key])}`
    }
  }
  return ''
}
