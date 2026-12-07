// 普通网页的适配层：不加载扩展，没有产品专用的页面、动作和 setup 字段，只用录制核心的通用能力。
// 也是适配层接口的最小实现。新产品复制本目录为 products/<名字>/，按需要实现下面各项；
// 录制核心（scripts/lib/）通过这些导出调用产品专用的部分，导出名和签名不能改。

/** 产品页面：分镜 target.page、step.page 可用的名字（host 和新开的标签页由核心管理） */
export const pages = []

/**
 * 产品动作：{ <do>: { required: [字段], optional: [字段], run: (runner, step) => Promise } }。
 * 字段校验由核心完成；run 在录制时执行，runner 是 Runner 实例（scripts/lib/runner.mjs）
 */
export const actions = {}

/** setup 里属于这个产品的字段（核心字段 window、capture、profile 之外）与默认值 */
export const setupKeys = []
export const setupDefaults = {}

/** 与主页面并排显示的停靠面板的页面名（例如浏览器侧边栏）：录制时和网页同屏，合成时放在画面右侧。没有时为 null */
export const dock = null

/** 录制时挂到 Runner 实例上的方法，供 actions 的 run 调用，this 是 Runner */
export const methods = {}

/** setup 里本产品字段的校验，错误文字追加到 errors。desktop 为真表示 "capture": "desktop" */
export function validateSetup(setup, errors, { desktop }) {}

/** 动作之间的先后规则。返回逐步调用的检查函数 (step, at, errors)，按分镜顺序检查（例如先打开面板才能在面板里操作） */
export const stepRules = (setup, { desktop }) => (step, at, errors) => {}

/** 启动浏览器前的准备，参数是 Runner 实例（例如确定扩展目录） */
export function prepare(r) {}

/** 页面录制时追加的浏览器启动参数（例如加载扩展） */
export const launchArgs = (r) => []

/** 浏览器启动后、开始录像前（例如连接扩展、写入配置、登录） */
export async function afterLaunch(r) {}

/** 写进 timeline.json 的产品信息，合成时 appearance 读取 */
export const timelineInfo = (r) => ({})

/**
 * 默认署名文件（brand.json 的绝对路径）：name、logo、org、slogan、outro，文件路径相对署名文件所在目录。
 * null 表示没有默认署名：片头片尾的产品名取分镜的 productName，出品方和片尾信息由用户用品牌变体指定
 */
export const identityFile = null

/**
 * 合成用的产品外观。icon：停靠面板标题条、地址栏用的图标（data URL）；name：显示名；logo：片头片尾和封面的 logo.svg 路径。
 * icon 为 null 时片头片尾和封面不画产品 logo
 */
export const appearance = (tl, fallbackName) => ({ icon: null, name: fallbackName, logo: null })

/** 桌面录制（"capture": "desktop"）启动后要加载的扩展目录；不加载时为 undefined */
export const extensionDirFor = (spec) => undefined

/** doctor 里本产品的检查项。add(ok, 名称, 详情, 修复办法) 记一行检查结果；rows 用来记不计入 FAIL 的 INFO 行 */
export function doctor(spec, add, rows) {}
