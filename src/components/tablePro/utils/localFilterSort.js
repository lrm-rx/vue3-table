/**
 * 本地过滤 + 排序工具（由 tablePro 的 localFilterSort 布尔开关控制，与是否传 requestApi 无关）
 *
 * localFilterSort=true 时后端不参与表头过滤与列排序，「确认」动作不会产生请求，
 * 由组件对当前数据（静态数据为 props.data，远程数据为接口当前页数据）
 * 在本地完成过滤与排序后再下发给 vxe-grid。
 *
 * 过滤语义（与 vxe 过滤习惯一致）：
 *   - 同一列多个已确认 option 之间为「或」，不同列之间为「且」
 *   - FilterInput：字段值包含关键字（忽略大小写）
 *   - FilterCheckbox：字段值命中任一选中值（String 宽松比较，兼容数字/字符串选项值）
 *   - FilterDateRange：[start, end] 区间；仅一端有值时只约束该端，
 *     纯日期字符串（YYYY-MM-DD，无时间部分）的端点按整天处理（start 当天 00:00 起 / end 当天末尾止）
 *   - FilterNumberRange：[min, max] 数值区间；仅一端有值时只约束该端
 *
 * 排序语义：
 *   - 多字段按传入顺序依次比较（sorts 顺序即 vxe getSortColumns 的优先级顺序），
 *     是否允许多字段排序由 sortConfig.multiple 决定（vxe 侧控制单/多列，本地按状态透传）
 *   - 空值（null/undefined/''）恒排在最后，不随 asc/desc 翻转
 *   - 比较规则：均可转数字按数值比较；否则均可解析为日期按时间戳比较；否则按字符串比较
 *   - Array.prototype.sort 为稳定排序，比较相等的行保持原顺序
 */
import dayjs from "dayjs";

const isBlank = (v) => v == null || v === "";

// 字段取值：支持点号路径（a.b.c），与 vxe 读取单元格值的语义保持一致
// （vxe 通过 XEUtils.get(row, column.field) 取值，因此列展示/原生排序过滤天然支持嵌套字段）
// 按 field 记忆化编译取值器，避免每行每列重复 split
const fieldGetterCache = new Map();
const resolveFieldGetter = (field) => {
  const key = String(field);
  const cached = fieldGetterCache.get(key);
  if (cached) return cached;
  const segments = key.split(".");
  // 单段字段走最快路径，多段字段逐级下钻（路径中断视为空值）
  const isSingleSegment = segments.length === 1;
  const firstSegment = segments[0];
  const getter = (row) => {
    if (row == null) return undefined;
    if (isSingleSegment) return row[firstSegment];
    let cur = row;
    for (const seg of segments) {
      if (cur == null) return undefined;
      cur = cur[seg];
    }
    return cur;
  };
  fieldGetterCache.set(key, getter);
  return getter;
};

// 解析为 dayjs 实例，无法解析时返回 null
const toDay = (v) => {
  if (isBlank(v)) return null;
  const d = dayjs(v);
  return d.isValid() ? d : null;
};

// 是否为「纯日期字符串」（无时间部分，如 2024-01-01），用于区间端点的整天语义
const isDateOnlyString = (v) =>
  typeof v === "string" && /^\d{4}-\d{1,2}-\d{1,2}$/.test(v.trim());

// FilterInput：包含匹配（忽略大小写）
const matchFilterInput = (rowVal, data) => {
  const kw = String((data && data.value) ?? "").trim().toLowerCase();
  if (!kw) return true;
  return String(rowVal ?? "").toLowerCase().includes(kw);
};

// FilterCheckbox：命中任一选中值（String 宽松比较，兼容选项值与字段值类型不一致）
const matchFilterCheckbox = (rowVal, data) => {
  const vals = Array.isArray(data && data.values) ? data.values : [];
  if (!vals.length) return true;
  const rowStr = String(rowVal ?? "");
  return vals.some((v) => String(v) === rowStr);
};

// FilterDateRange：日期区间（区间生效时无法解析为日期的字段值视为不匹配）
const matchFilterDateRange = (rowVal, data) => {
  const values = Array.isArray(data && data.values) ? data.values : [];
  const start = values[0];
  const end = values[1];
  if (isBlank(start) && isBlank(end)) return true;
  const d = toDay(rowVal);
  if (!d) return false;
  const startDay = toDay(start);
  if (startDay) {
    const startBound = isDateOnlyString(start) ? startDay.startOf("day") : startDay;
    if (d.isBefore(startBound)) return false;
  }
  const endDay = toDay(end);
  if (endDay) {
    // 纯日期端点按当天末尾比较，保证「当天」数据被包含
    const endBound = isDateOnlyString(end) ? endDay.endOf("day") : endDay;
    if (d.isAfter(endBound)) return false;
  }
  return true;
};

// FilterNumberRange：数值区间（区间生效时空值/非数值字段值视为不匹配）
const matchFilterNumberRange = (rowVal, data) => {
  const values = Array.isArray(data && data.values) ? data.values : [];
  const min = values[0];
  const max = values[1];
  if (isBlank(min) && isBlank(max)) return true;
  // 注意 Number(null)=0 / Number('')=0，空值需先排除，避免被当作 0 参与区间比较
  if (isBlank(rowVal)) return false;
  const n = Number(rowVal);
  if (Number.isNaN(n)) return false;
  const minN = isBlank(min) ? null : Number(min);
  if (minN != null && !Number.isNaN(minN) && n < minN) return false;
  const maxN = isBlank(max) ? null : Number(max);
  if (maxN != null && !Number.isNaN(maxN) && n > maxN) return false;
  return true;
};

const FILTER_MATCHERS = {
  FilterInput: matchFilterInput,
  FilterCheckbox: matchFilterCheckbox,
  FilterDateRange: matchFilterDateRange,
  FilterNumberRange: matchFilterNumberRange,
};

// 排序值比较：空值恒最后 → 数值 → 日期 → 字符串
const compareSortValues = (a, b) => {
  const aEmpty = isBlank(a);
  const bEmpty = isBlank(b);
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) {
    return na === nb ? 0 : na - nb;
  }
  const da = toDay(a);
  const db = toDay(b);
  if (da && db) {
    return da.valueOf() - db.valueOf();
  }
  const sa = String(a);
  const sb = String(b);
  if (sa === sb) return 0;
  return sa < sb ? -1 : 1;
};

/**
 * 对全量数据执行本地过滤 + 排序
 * @param {Array} data 原始全量数据
 * @param {Array} filters getFilterSortState 收集的过滤状态（{ field, type, data, active, ... }）
 * @param {Array} sorts 排序状态（{ field|property, order }，数组顺序即排序优先级）
 * @returns 过滤 + 排序后的新数组（无生效条件时返回原数组引用）
 */
export const applyLocalFilterSort = (data, filters, sorts) => {
  const source = Array.isArray(data) ? data : [];
  const activeFilters = (filters || []).filter(
    (f) => f && f.active && f.field && FILTER_MATCHERS[f.type],
  );
  const activeSorts = (sorts || []).filter(
    (s) =>
      s &&
      (s.field || s.property) &&
      (s.order === "asc" || s.order === "desc"),
  );
  if (!activeFilters.length && !activeSorts.length) return source;

  // 过滤：按列分组收集匹配器，同列内「或」、列间「且」
  let rows = source;
  if (activeFilters.length) {
    const matchersByField = new Map();
    activeFilters.forEach((f) => {
      const matcher = FILTER_MATCHERS[f.type];
      const getValue = resolveFieldGetter(f.field);
      const list = matchersByField.get(f.field) || [];
      list.push((row) => matcher(getValue(row), f.data));
      matchersByField.set(f.field, list);
    });
    rows = source.filter((row) => {
      for (const matchers of matchersByField.values()) {
        if (!matchers.some((match) => match(row))) return false;
      }
      return true;
    });
  }
  if (!activeSorts.length) return rows;

  // 排序：多字段按优先级依次比较（desc 取反）
  const sortFields = activeSorts.map((s) => ({
    getValue: resolveFieldGetter(s.field || s.property),
    desc: s.order === "desc",
  }));
  return [...rows].sort((rowA, rowB) => {
    for (const { getValue, desc } of sortFields) {
      const a = rowA ? getValue(rowA) : undefined;
      const b = rowB ? getValue(rowB) : undefined;
      // 空值恒排最后，不随 asc/desc 翻转（不受 desc 取反影响）
      const aEmpty = isBlank(a);
      const bEmpty = isBlank(b);
      if (aEmpty || bEmpty) {
        if (aEmpty && bEmpty) continue; // 都空，交由下一排序字段决定
        return aEmpty ? 1 : -1;
      }
      const cmp = compareSortValues(a, b);
      if (cmp !== 0) return desc ? -cmp : cmp;
    }
    return 0;
  });
};

// ========== FilterCheckbox 本地选项提取（单趟融合 + 记忆化）==========
// 场景：localFilterSort=true 且列未配置静态 options 时，面板打开从分页前全量数据
// 提取去重值。语义与 applyLocalFilterSort 的过滤阶段完全一致：
//   · 应用其他列「已确认」的过滤条件（列间 AND / 同列 OR）
//   · 始终排除目标列自身的过滤 —— 确认过滤后再次打开仍显示完整选项集合
//   · 同趟统计每个取值的行数并写入 label 前缀（如 "(10)是"）：
//     行数为应用其他列过滤后的剩余行数，与面板数据口径一致；
//     数字 1 与字符串 "1" 按 String 归并为同一选项，计数累加
// 性能：
//   1) 单趟扫描：行级过滤 + 目标列去重融合在一次循环内，
//      不再先 applyLocalFilterSort 分配完整的过滤后中间数组（10 万行省时且省内存）；
//   2) 记忆化：WeakMap 以数据源数组为键（数据源被替换时旧缓存随 GC 自动释放），
//      二级 key 含「编辑版本 + 数据长度 + 目标列 + 其他列过滤签名」，
//      重复打开面板且条件未变时直接返回缓存引用（近乎零成本）；
//   3) 排序状态不影响选项成员，不参与签名（用户排序后重开选项一致）。
const checkboxOptionsCache = new WeakMap();
let checkboxOptionsTick = 0;

// 单元格编辑提交（值变化）后调用：使所有数据源的提取缓存整体失效
export const bumpCheckboxOptionsCache = () => {
  checkboxOptionsTick += 1;
};

// 其他列过滤状态 → 稳定签名（排序无关：先排序字段名再拼接，列收集顺序变化不影响 key）
const buildOtherFiltersSignature = (groups) => {
  const parts = [];
  groups.forEach((matchers, field) => {
    // matchers 顺序与 filters 一致；data 为原始输入（字符串/数字/null），可安全 JSON 序列化
    matchers.forEach((m) => {
      parts.push(`${field}:${m.__type}:${JSON.stringify(m.__data ?? null)}`);
    });
  });
  parts.sort();
  return parts.join("~");
};

// 构建「其他列」匹配器分组（排除目标列自身、忽略未激活/未知类型）
// 返回 Map<field, matcherFn[]>，matcherFn 挂 __type/__data 供缓存签名使用
const buildOtherFilterGroups = (field, filters) => {
  const groups = new Map();
  (filters || []).forEach((f) => {
    if (
      !f ||
      !f.active ||
      !f.field ||
      f.field === field ||
      !FILTER_MATCHERS[f.type]
    ) {
      return;
    }
    const matcher = FILTER_MATCHERS[f.type];
    const getValue = resolveFieldGetter(f.field);
    const list = groups.get(f.field) || [];
    // 挂元数据供签名使用（匹配时忽略）
    const fn = (row) => matcher(getValue(row), f.data);
    fn.__type = f.type;
    fn.__data = f.data;
    list.push(fn);
    groups.set(f.field, list);
  });
  return groups;
};

// 同一列的多个过滤条件为「或」：命中任一即通过（显式循环，避免逐行分配回调闭包）
const isAnyMatcherHit = (matchers, row) => {
  for (const match of matchers) {
    if (match(row)) return true;
  }
  return false;
};

// 其他列过滤：列间「且」、同列「或」，全部通过才返回 true
const isRowMatchedByGroups = (row, groupList) => {
  for (const matchers of groupList) {
    if (!isAnyMatcherHit(matchers, row)) return false;
  }
  return true;
};

/**
 * 单趟统计：对通过「其他列」过滤的行，按 String 键归并目标列取值并计数
 * @param {Array} source 全量数据
 * @param {Array<Array<Function>>} groupList 其他列匹配器分组
 * @param {Function} getFieldValue 目标列取值器（支持点号路径）
 * @returns {Map<string, {value:*, count:number}>} 保持首次出现顺序的计数表
 */
const tallyFieldValues = (source, groupList, getFieldValue) => {
  const tally = new Map();
  for (let i = 0; i < source.length; i += 1) {
    const row = source[i];
    if (!row) continue;
    if (!isRowMatchedByGroups(row, groupList)) continue;
    const v = getFieldValue(row);
    // 空值与对象/数组类型不生成选项（无法按 String 宽松比较有效命中）
    if (v == null || v === "" || typeof v === "object") continue;
    // 与 FilterCheckbox 匹配一致按 String 归并，保留首次出现的原始值并累计行数
    const k = String(v);
    const entry = tally.get(k);
    if (entry) {
      entry.count += 1;
    } else {
      tally.set(k, { value: v, count: 1 });
    }
  }
  return tally;
};

/**
 * 从全量数据提取目标列的去重选项（带缓存）
 * @param {Array} data 分页前全量数据（作为 WeakMap 缓存键，替换数据源自动换新缓存）
 * @param {string} field 目标列字段名
 * @param {Array} filters getFilterSortState 收集的全部列过滤状态
 * @returns {Array<{label:string, value:*}>} 去重选项（label 前缀 "(行数)"，
 *   保持首次出现顺序与原始值类型）
 */
export const extractCheckboxOptions = (data, field, filters) => {
  const source = Array.isArray(data) ? data : [];
  if (!field || !source.length) return [];

  // 其他列过滤条件（排除自身列）：既参与行过滤，也参与缓存签名
  const groups = buildOtherFilterGroups(field, filters);
  const cacheKey = `${checkboxOptionsTick}|${source.length}|${field}|${buildOtherFiltersSignature(groups)}`;
  let cacheMap = checkboxOptionsCache.get(source);
  if (cacheMap && cacheMap.has(cacheKey)) return cacheMap.get(cacheKey);

  // 单趟融合：其他列 AND（同列 OR）通过即提取目标列值，按 String 键归并计数
  const tally = tallyFieldValues(
    source,
    [...groups.values()],
    resolveFieldGetter(field),
  );

  // 计数写入 label 前缀：如 value=1 出现 10 次 → { label: "(10)1", value: 1 }
  const result = [];
  tally.forEach((entry, k) => {
    result.push({ label: `(${entry.count})${k}`, value: entry.value });
  });

  if (!cacheMap) {
    cacheMap = new Map();
    checkboxOptionsCache.set(source, cacheMap);
  }
  cacheMap.set(cacheKey, result);
  return result;
};
