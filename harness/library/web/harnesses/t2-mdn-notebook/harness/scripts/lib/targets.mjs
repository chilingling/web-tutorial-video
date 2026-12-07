// 分镜中的 target → Playwright locator。只取可见元素；多个匹配时取 nth（默认第一个）。
// 找不到时 listCandidates 列出当前页面上相近的可见元素，并给出可直接粘贴进分镜的 target。

export function describeTarget(t) {
  const { page, nth, exact, ...rest } = t
  return `${page ?? '当前页'} ${JSON.stringify(rest)}${nth ? ` 第 ${nth + 1} 个` : ''}`
}

function locatorFor(page, t) {
  const exact = t.exact ?? false
  if (t.css) return page.locator(t.css)
  if (t.role) return page.getByRole(t.role, { name: t.name, exact })
  if (t.placeholder) return page.getByPlaceholder(t.placeholder, { exact })
  if (t.label) return page.getByLabel(t.label, { exact })
  if (t.testId) return page.getByTestId(t.testId)
  return page.getByText(t.text, { exact })
}

export async function resolveTarget(page, t, { wait = true, timeout = 8000 } = {}) {
  const base = locatorFor(page, t).filter({ visible: true })
  const loc = base.nth(t.nth ?? 0)
  if (!wait) return loc
  try {
    await loc.waitFor({ state: 'visible', timeout })
  } catch {
    const total = await locatorFor(page, t)
      .count()
      .catch(() => 0)
    let why = total > 0 ? `匹配到 ${total} 个元素，但都不可见` : '页面上没有匹配的元素'
    // 名称常带图标文字或快捷键（例如按钮「保存 ⌘S」），exact 会让它整体匹配不上
    if (t.exact && total === 0) {
      const loose = locatorFor(page, { ...t, exact: false }).filter({ visible: true })
      const names = await loose
        .evaluateAll((els) =>
          els.slice(0, 5).map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim())
        )
        .catch(() => [])
      if (names.length)
        why += `。去掉 "exact": true 时能匹配到：${names.map((x) => `「${x.slice(0, 30)}」`).join('、')}`
    }
    throw new Error(`找不到目标 ${describeTarget(t)}${t.exact ? '（exact）' : ''}：${why}`)
  }
  if (t.nth != null) return loc
  // 没写 nth 时，跳过被弹窗遮罩盖住的同名元素（例如文档页代码块自带的「复制」和弹窗里的「复制」）。
  // 弹窗挂在 body 末尾，排在页面上所有同名元素之后，所以每个匹配都要查。
  // 都被盖住时多等一会儿：弹窗可能还在出现，此刻只有页面上被遮罩盖住的那些（点它们会超时）
  const deadline = Date.now() + 2500
  for (;;) {
    const i = await base
      .evaluateAll((els) =>
        els.findIndex((el) => {
          const r = el.getBoundingClientRect()
          const root = el.getRootNode()
          const hit = (root.elementFromPoint ? root : document).elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          return !!hit && (el === hit || el.contains(hit))
        })
      )
      .catch(() => -1)
    if (i >= 0) return base.nth(i)
    if (Date.now() > deadline) break
    await new Promise((r) => setTimeout(r, 250))
  }
  return loc
}

/** 当前页可见的可交互元素，按与目标文字的相似度排序，最多 12 个 */
export async function listCandidates(page, t) {
  const want = String(t.text ?? t.name ?? t.placeholder ?? t.label ?? '')
  const items = await page.evaluate(() => {
    const BUTTON_INPUT = (el) => el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type)
    const out = []
    const seen = new Set()
    const sel =
      'button, a, input, textarea, select, [role], [contenteditable="true"], [tabindex], li, label, [class*="item"], [class*="btn"]'
    const walk = (root) => {
      for (const el of root.querySelectorAll(sel)) {
        if (seen.has(el)) continue
        seen.add(el)
        const r = el.getBoundingClientRect()
        if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue
        const style = getComputedStyle(el)
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue
        // 输入框里的值可能是账号或密码，不收；按钮类 input 的 value 就是按钮文字
        const text = (el.innerText || (BUTTON_INPUT(el) ? el.value : '') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
        const aria = el.getAttribute('aria-label') || el.getAttribute('title') || ''
        const ph = el.getAttribute('placeholder') || ''
        if (!text && !aria && !ph) continue
        out.push({ tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), text, aria, ph, id: el.id })
      }
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot)
    }
    walk(document)
    return out
  })
  const score = (c) => {
    const hay = `${c.text} ${c.aria} ${c.ph}`
    if (!want) return 0
    if (hay.includes(want)) return 100
    let s = 0
    for (const ch of new Set(want)) if (hay.includes(ch)) s += 1
    return (s / new Set(want).size) * 60
  }
  return items
    .map((c) => ({ ...c, score: score(c) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((c) => {
      const pageField = t.page ? { page: t.page } : {}
      let target
      if (c.ph) target = { ...pageField, placeholder: c.ph }
      else if (c.tag === 'button' || c.role === 'button')
        target = { ...pageField, role: 'button', name: c.text || c.aria }
      else if (c.id) target = { ...pageField, css: `#${c.id}` }
      else target = { ...pageField, text: c.text || c.aria }
      return { seen: `${c.tag}${c.role ? `[role=${c.role}]` : ''} "${c.text || c.aria || c.ph}"`, target }
    })
}

/**
 * 当前页可见的可交互控件（链接、按钮、输入框、开关、复选框、标签页、树节点），包括没有文字的开关。
 * target 与 resolveTarget 的匹配规则一致：多个元素匹配同一个 target 时按位置给出 nth。
 * 没有文字或文字重复的控件附带所在卡片或行的标题（near），用来判断是哪一个。
 */
export async function listControls(page, pageName) {
  const items = await page.evaluate(() => {
    const SEL =
      'button, a[href], input, textarea, select, [role=switch], [role=checkbox], [role=button], [role=tab], [role=treeitem], [role=menuitem], [aria-checked], [class*="switch"]'
    const all = []
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        all.push(el)
        if (el.shadowRoot) walk(el.shadowRoot)
      }
    }
    walk(document)
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth)
        return false
      const st = getComputedStyle(el)
      return st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) !== 0
    }
    const clean = (s) => (s || '').trim().replace(/\s+/g, ' ')
    // 输入框里的值可能是账号或密码，不收；按钮类 input 的 value 就是按钮文字
    const BUTTON_INPUT = (el) => el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type)
    const firstLine = (el) =>
      clean((el.innerText || (BUTTON_INPUT(el) ? el.value : '') || '').split('\n').find((l) => l.trim()))
    const controls = all.filter((el) => el.matches(SEL) && visible(el))
    // 嵌套的控件只保留最外层（开关内部的 input、按钮里的图标）
    const top = controls.filter((el) => !controls.some((o) => o !== el && o.contains(el)))
    // 多取一些：其中定位不到的会在下面跳过，输出仍最多 40 个
    return top.slice(0, 80).map((el) => {
      // 往上找第一行文字不属于任何控件的祖先：通常是卡片或设置行的标题
      let near = ''
      for (let p = el.parentElement, i = 0; p && i < 8 && !near; p = p.parentElement, i++) {
        const own = new Set(controls.filter((c) => p.contains(c)).map(firstLine))
        const line = clean((p.innerText || '').split('\n').find((l) => l.trim() && !own.has(clean(l))))
        if (line && line.length <= 30) near = line
      }
      const r = el.getBoundingClientRect()
      const cls = [...el.classList].find((c) => /switch|checkbox|toggle|btn|button/i.test(c)) ?? el.classList[0]
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role'),
        text: firstLine(el).slice(0, 30),
        aria: clean(el.getAttribute('aria-label') || el.getAttribute('title')),
        ph: clean(el.getAttribute('placeholder')),
        css: cls ? `.${CSS.escape(cls)}` : '',
        near,
        cx: r.x + r.width / 2,
        cy: r.y + r.height / 2
      }
    })
  })
  const out = []
  for (const c of items) {
    const pg = { page: pageName }
    let target
    if (c.ph) target = { ...pg, placeholder: c.ph }
    else if (c.text || c.aria) {
      const name = c.text || c.aria
      target = c.tag === 'button' || c.role === 'button' ? { ...pg, role: 'button', name } : { ...pg, text: name }
    } else if (c.css) target = { ...pg, css: c.css }
    else continue
    // 与执行时相同的匹配：多个可见元素匹配时，按中心点找出这个控件是第几个
    let loc = locatorFor(page, target).filter({ visible: true })
    let n = await loc.count().catch(() => 0)
    // 文字是别的元素文字的一部分时（「设置」与导航里的「模型设置」）用 exact，nth 只在同名元素之间数
    if (n > 1 && (target.text || target.name)) {
      const exactLoc = locatorFor(page, { ...target, exact: true }).filter({ visible: true })
      const m = await exactLoc.count().catch(() => 0)
      if (m >= 1 && m < n) {
        target.exact = true
        loc = exactLoc
        n = m
      }
    }
    if (n === 0) continue
    if (n > 1) {
      const boxes = await loc.evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect()
          return [r.x, r.y, r.right, r.bottom]
        })
      )
      const nth = boxes.findIndex(([x, y, R, B]) => c.cx >= x && c.cx <= R && c.cy >= y && c.cy <= B)
      if (nth < 0) continue
      if (nth > 0) target.nth = nth
    }
    const kind = c.role ?? (c.tag === 'input' ? 'input' : c.tag)
    const label = c.text || c.aria || c.ph
    const showNear = c.near && (!label || n > 1)
    // 只有 aria-label 的控件（例如图标按钮）：target 能定位，但这个名称不是控件在画面上显示的文字
    const ariaOnly = !c.text && !!c.aria && !c.ph
    out.push({
      seen: `${kind} "${label || '（无文字）'}"${showNear ? `，所在卡片或行「${c.near}」` : ''}${ariaOnly ? '，名称来自无障碍属性，不是画面上的文字（字幕不要用「」引用）' : ''}`,
      target
    })
    if (out.length >= 40) break
  }
  return out
}
