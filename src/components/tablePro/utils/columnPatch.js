/**
 * 列配置补丁（实例方法 updateColumnConfig 的纯逻辑）
 *
 * 支持单个 / 批量修改列配置，按 field、path（从根到目标列的 title / field 序列）
 * 或 title（分组父列）定位，递归 children 命中深层列，并把补丁深合并进列配置。
 *
 * 设计要点：
 *  - 不修改入参 columns：只在命中补丁的分支上浅拷贝节点，未命中列原样返回（引用不变）；
 *  - 深合并：普通对象逐层合并（params / slots / headerPrefix 等），数组与函数整体替换，
 *    值为 undefined 表示删除该配置项；
 *  - 未传补丁时直接返回原数组，不产生任何遍历开销。
 */

const PATH_SEPARATOR = '\u0000'

const isPlainObject = (value) =>
  value != null &&
  typeof value === 'object' &&
  Object.getPrototypeOf(value) === Object.prototype

// 单条补丁拆分：选择器（定位用）+ payload（要写入的配置）
// path 仅用于定位，不写入列配置；field 作为定位键时不参与写入；
// title 仅在既无 path 也无 field 时作为定位键，否则作为普通配置项写入
const normalizeColumnPatch = (patch) => {
  if (!patch || typeof patch !== 'object') return null
  const { path, field, ...rest } = patch
  if (Array.isArray(path) && path.length) return { selector: { path }, payload: rest }
  if (field != null) return { selector: { field }, payload: rest }
  if (patch.title != null) {
    const { title, ...payload } = rest
    return { selector: { title }, payload }
  }
  return null
}

// 路径键：从根到该列的分段序列（分别按 title 与 field 归一化，两种写法都能命中）
const resolvePathKey = (segments) => segments.map((item) => String(item)).join(PATH_SEPARATOR)

const isPatchHit = (selector, col, keys) => {
  if (selector.path) {
    const key = resolvePathKey(selector.path)
    return key === keys.titles || key === keys.fields
  }
  if (selector.field != null) return col.field === selector.field
  return col.title === selector.title
}

/**
 * 深合并列配置：普通对象逐层合并，其余（数组 / 函数 / 基础值）整体替换，undefined 删除配置项
 * @param {Object} target 原列配置
 * @param {Object} payload 补丁内容
 * @returns {Object} 新列配置（不修改入参）
 */
export const mergeColumnConfig = (target, payload) => {
  const merged = { ...target }
  Object.keys(payload).forEach((key) => {
    const value = payload[key]
    if (value === undefined) {
      delete merged[key]
      return
    }
    const origin = target[key]
    merged[key] = isPlainObject(value) && isPlainObject(origin)
      ? mergeColumnConfig(origin, value)
      : value
  })
  return merged
}

// 单个列节点：先合并自身命中的补丁（浅层优先），再以补丁后的标题递归子列
const patchColumnNode = (col, patches, titles, fields) => {
  if (!col || typeof col !== 'object') return col
  const titleSeg = col.title != null ? col.title : col.field ?? ''
  const fieldSeg = col.field != null ? col.field : col.title ?? ''
  const nextTitles = titles.concat(titleSeg)
  const nextFields = fields.concat(fieldSeg)
  const keys = { titles: resolvePathKey(nextTitles), fields: resolvePathKey(nextFields) }
  const hit = patches.filter((item) => isPatchHit(item.selector, col, keys))
  const next = hit.length
    ? hit.reduce((result, item) => mergeColumnConfig(result, item.payload), col)
    : col
  if (!Array.isArray(next.children) || !next.children.length) return next
  const childTitles = titles.concat(next.title != null ? next.title : next.field ?? '')
  const childFields = fields.concat(next.field != null ? next.field : next.title ?? '')
  const children = next.children.map((child) =>
    patchColumnNode(child, patches, childTitles, childFields),
  )
  if (children.every((child, index) => child === next.children[index])) return next
  return { ...next, children }
}

/**
 * 应用列配置补丁，返回新的列配置树
 * @param {Object[]} columns 原始列配置（props.columns）
 * @param {Object[]} patches 补丁数组，元素形如 { field | path | title, ...要修改的配置 }
 * @returns {Object[]} 未传补丁或补丁无效时返回原数组引用
 */
export const applyColumnPatches = (columns, patches) => {
  if (!Array.isArray(columns) || !patches || !patches.length) return columns
  const list = patches.map(normalizeColumnPatch).filter(Boolean)
  if (!list.length) return columns
  return columns.map((col) => patchColumnNode(col, list, [], []))
}
