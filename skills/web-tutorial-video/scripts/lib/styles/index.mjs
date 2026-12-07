// 视觉风格：与模板正交。模板决定结构（片头、章节怎么显示、时长范围），风格决定每个部分怎么画。
// 分镜顶层的 style 选风格，render 的 --style 可以对已有的运行目录换风格重新合成。
// 风格对象里没有写的部分（例如 studio 的片头）沿用 scenes.mjs 与 cards.mjs 的默认实现。
import studio from './studio.mjs'
import anime from './anime.mjs'
import notebook from './notebook.mjs'
import pixel from './pixel.mjs'

export const STYLES = { studio, anime, notebook, pixel }
export const STYLE_NAMES = Object.keys(STYLES)
export const styleOf = (name) => STYLES[name ?? 'studio'] ?? studio
