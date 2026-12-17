/**
 * 列宽自动计算（表头标题测量）：列很多且未配置 width / minWidth 时，
 * 由表头标题文本宽度 + 图标/内边距预算得出最小列宽，避免标题被挤压。
 *
 * 优先级（由 columns.js 的 applyColumnWidth 组合）：
 *   列自身 width / minWidth > columnMinWidth（tablePro 级）> 自动计算
 *
 * 说明：
 *  - 仅测量表头标题，不采样数据内容，列宽不随数据长短抖动；
 *  - 浏览器环境用隐藏 span 实测文本宽度（与真实字体一致），无 DOM 环境
 *    （SSR / node 单测）按字符宽度估算，保证纯函数可测试、无副作用。
 */

// 与 Element Plus / 表格默认字体保持一致，仅用于文本测量
const DEFAULT_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'

export const AUTO_COLUMN_WIDTH_DEFAULTS = {
  // 自动计算结果下限（短标题列不会被压得过窄）
  minWidth: 80,
  // 自动计算结果上限（超长标题列截断并由 title 悬停展示完整内容）
  maxWidth: 320,
  // 单元格左右内边距 + 边框预算（vxe 默认左右各 8px + 边框）
  padding: 24,
  // 表头字号（文本测量基准）
  fontSize: 14,
  // 每个表头图标（排序 / 过滤 / 编辑）额外预留宽度
  iconWidth: 22,
  fontFamily: DEFAULT_FONT_FAMILY,
}

// 中日韩文字 / 全角标点：按 1em 估算；其余（ASCII 等）按约 0.55em 估算
const CJK_RE = /[\u2e80-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u3000-\u303f]/

/**
 * 无 DOM 环境下的文本宽度估算（单位 px，向上取整）
 * @param {*} text 文本
 * @param {number} fontSize 字号
 */
export const estimateTextWidth = (text, fontSize = AUTO_COLUMN_WIDTH_DEFAULTS.fontSize) => {
  const str = text == null ? '' : String(text)
  const size = Number(fontSize) || AUTO_COLUMN_WIDTH_DEFAULTS.fontSize
  let width = 0
  for (const ch of str) {
    width += CJK_RE.test(ch) ? size : size * 0.55
  }
  return Math.ceil(width)
}

// 复用的隐藏测量节点：一次创建，后续仅改文案与字体，避免反复挂载 DOM
let measureSpan = null
const getMeasureSpan = () => {
  if (typeof document === 'undefined' || !document.body) return null
  if (measureSpan && measureSpan.isConnected) return measureSpan
  const span = document.createElement('span')
  span.setAttribute('aria-hidden', 'true')
  span.style.cssText =
    'position:absolute;left:-9999px;top:-9999px;visibility:hidden;white-space:nowrap;padding:0;margin:0;border:0;line-height:1;'
  document.body.appendChild(span)
  measureSpan = span
  return span
}

// 文本宽度缓存：列配置不变时避免重复触发布局测量（列多时收益明显）
const TEXT_WIDTH_CACHE = new Map()
const TEXT_WIDTH_CACHE_LIMIT = 1000

/**
 * 测量文本渲染宽度（px，向上取整）
 * 浏览器环境用隐藏 span 实测；无 DOM / 测量失败时回退字符估算
 * @param {*} text 文本
 * @param {Object} config 自动列宽配置（读取 fontSize / fontFamily）
 */
export const measureTextWidth = (text, config = {}) => {
  const str = text == null ? '' : String(text)
  if (!str) return 0
  const fontSize = Number(config.fontSize) || AUTO_COLUMN_WIDTH_DEFAULTS.fontSize
  const fontFamily = config.fontFamily || DEFAULT_FONT_FAMILY
  const cacheKey = `${fontSize}|${fontFamily}|${str}`
  const cached = TEXT_WIDTH_CACHE.get(cacheKey)
  if (cached != null) return cached
  let width = 0
  const span = getMeasureSpan()
  if (span) {
    span.style.font = `${fontSize}px ${fontFamily}`
    span.textContent = str
    width = span.getBoundingClientRect
      ? Math.ceil(span.getBoundingClientRect().width)
      : span.offsetWidth
  }
  if (!width) width = estimateTextWidth(str, fontSize)
  if (TEXT_WIDTH_CACHE.size >= TEXT_WIDTH_CACHE_LIMIT) TEXT_WIDTH_CACHE.clear()
  TEXT_WIDTH_CACHE.set(cacheKey, width)
  return width
}

/**
 * 归一化 autoColumnWidth 入参：false / 空值表示关闭；true 用默认参数；对象覆盖默认参数
 * @param {boolean|Object} option autoColumnWidth prop
 * @returns {Object|null} 关闭时返回 null
 */
export const normalizeAutoColumnWidthConfig = (option) => {
  if (!option) return null
  const custom = option === true ? {} : option
  return { ...AUTO_COLUMN_WIDTH_DEFAULTS, ...custom }
}

// 表头除标题外的图标数量：排序 / 过滤 / 编辑（编辑图标在可编辑列常驻）
const countHeaderIcons = (col) => {
  if (!col) return 0
  let count = 0
  if (col.sortable) count += 1
  if ((Array.isArray(col.filters) && col.filters.length) || col.filterRender) count += 1
  if (col.editRender) count += 1
  return count
}

/**
 * 计算单列自动最小列宽
 * @param {Object} col 已转换的列配置（含 title / sortable / filters / editRender 等）
 * @param {Object} config 归一化后的自动列宽配置
 * @returns {number} px
 */
export const computeAutoColumnWidth = (col, config) => {
  const cfg = config || AUTO_COLUMN_WIDTH_DEFAULTS
  const title = col && col.title != null ? String(col.title) : ''
  const titleWidth = measureTextWidth(title, cfg)
  const iconWidth = Number(cfg.iconWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.iconWidth
  const padding = Number(cfg.padding) || AUTO_COLUMN_WIDTH_DEFAULTS.padding
  const width = Math.ceil(titleWidth + countHeaderIcons(col) * iconWidth + padding)
  const minWidth = Number(cfg.minWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.minWidth
  const maxWidth = Math.max(minWidth, Number(cfg.maxWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.maxWidth)
  return Math.min(Math.max(width, minWidth), maxWidth)
}
