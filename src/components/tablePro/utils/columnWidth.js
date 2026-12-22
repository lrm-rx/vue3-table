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
  // 单元格左右内边距 + 边框预算（vxe small 尺寸左右各 6px）
  padding: 12,
  // 表头字号（TablePro 默认 size=small，表格字号 12px）
  fontSize: 12,
  // 表头字重（vxe 表头默认 700，粗体文本更宽，测量需一致）
  fontWeight: 700,
  // 每个普通表头图标（排序 / 过滤 / 编辑）预留宽度（实测 17~18px）
  iconWidth: 18,
  // 必填星号预留宽度（实测约 10px）
  requiredIconWidth: 10,
  // 自动列宽只作为默认宽度：用户拖拽可继续调小，此处为拖拽下限
  resizableMinWidth: 40,
  fontFamily: DEFAULT_FONT_FAMILY,
}

// 列参数标记：该列的宽度由自动列宽 / columnMinWidth 兜底，
// 拖拽调整时允许小于该值（显式配置 width / minWidth 的列不标记，保持原下限）
export const AUTO_COLUMN_WIDTH_FLAG = "__tableProAutoWidth"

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
  const fontWeight = Number(config.fontWeight) || AUTO_COLUMN_WIDTH_DEFAULTS.fontWeight
  const fontFamily = config.fontFamily || DEFAULT_FONT_FAMILY
  const cacheKey = `${fontSize}|${fontWeight}|${fontFamily}|${str}`
  const cached = TEXT_WIDTH_CACHE.get(cacheKey)
  if (cached != null) return cached
  let width = 0
  const span = getMeasureSpan()
  if (span) {
    span.style.font = `${fontSize}px ${fontFamily}`
    span.style.fontWeight = String(fontWeight)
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

/**
 * 标记该列宽度来自自动计算 / columnMinWidth 兜底（params 上打内部标记）
 * 仅这类列的拖拽下限会被放宽，显式配置 width / minWidth 的列保持原下限
 * @param {Object} col 已转换的列配置
 */
export const markAutoColumnWidth = (col) => {
  if (!col) return
  const params = col.params && typeof col.params === 'object' ? col.params : {}
  col.params = { ...params, [AUTO_COLUMN_WIDTH_FLAG]: true }
}

/**
 * 拖拽调整列宽时的最小宽度（vxe resizableConfig.minWidth 回调）
 * 自动列宽只作为默认宽度：返回较小下限，允许用户把列拖得比自动值更窄并写入个性化配置；
 * 非自动列返回 'auto'，交给 vxe 原有逻辑（尊重列自身 minWidth）
 * @param {Object} column vxe 内部列
 * @param {boolean|Object} option autoColumnWidth prop
 * @returns {number|'auto'}
 */
export const resolveColumnDragMinWidth = (column, option) => {
  if (!column || !column.params || !column.params[AUTO_COLUMN_WIDTH_FLAG]) return 'auto'
  const cfg = normalizeAutoColumnWidthConfig(option)
  return (cfg && Number(cfg.resizableMinWidth)) || AUTO_COLUMN_WIDTH_DEFAULTS.resizableMinWidth
}

// 表头除标题外的图标数量：排序 / 过滤 / 编辑 / 前后缀图标
// 前后缀来自 headerPrefix / headerSuffix（已归一化为 titlePrefix / titleSuffix）或原生配置
const countHeaderIcons = (col) => {
  if (!col) return 0
  let count = 0
  if (col.sortable) count += 1
  if ((Array.isArray(col.filters) && col.filters.length) || col.filterRender) count += 1
  if (col.editRender) count += 1
  if (col.titlePrefix || col.headerPrefix) count += 1
  if (col.titleSuffix || col.headerSuffix) count += 1
  return count
}

const getByPath = (target, path) => {
  if (!target || path == null) return null
  return String(path)
    .split('.')
    .reduce((result, key) => (result == null ? result : result[key]), target)
}

/**
 * 判断列是否配置了必填规则（vxe 会在表头渲染必填星号，需预留宽度）
 * 列自身 rules 优先，其次取表格级 editRules[field]（支持点号字段）
 * @param {Object} col 列配置
 * @param {Object} editRules 表格级校验规则
 */
export const isRequiredColumn = (col, editRules) => {
  if (!col) return false
  const rules = col.rules || getByPath(editRules, col.field)
  return Array.isArray(rules) && rules.some((rule) => !!(rule && rule.required))
}

/**
 * 计算单列自动最小列宽
 * @param {Object} col 已转换的列配置（含 title / sortable / filters / editRender 等）
 * @param {Object} config 归一化后的自动列宽配置
 * @param {Object} options 附加信息（isRequired：是否必填列）
 * @returns {number} px
 */
export const computeAutoColumnWidth = (col, config, options = {}) => {
  const cfg = config || AUTO_COLUMN_WIDTH_DEFAULTS
  const title = col && col.title != null ? String(col.title) : ''
  const titleWidth = measureTextWidth(title, cfg)
  const iconWidth = Number(cfg.iconWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.iconWidth
  const requiredIconWidth =
    Number(cfg.requiredIconWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.requiredIconWidth
  const padding = Number(cfg.padding) || AUTO_COLUMN_WIDTH_DEFAULTS.padding
  const iconTotal = countHeaderIcons(col) * iconWidth + (options.isRequired ? requiredIconWidth : 0)
  const width = Math.ceil(titleWidth + iconTotal + padding)
  const minWidth = Number(cfg.minWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.minWidth
  const maxWidth = Math.max(minWidth, Number(cfg.maxWidth) || AUTO_COLUMN_WIDTH_DEFAULTS.maxWidth)
  return Math.min(Math.max(width, minWidth), maxWidth)
}
