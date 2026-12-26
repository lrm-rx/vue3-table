/**
 * 表头过滤的统一「过滤状态模型」（纯函数，供 v-model:filters / setFilterState / 持久化复用）。
 *
 * 规范模型为 { [field]: value }，只包含当前已生效（active）的过滤字段：
 *   · FilterInput                → string（已 trim，空字符串视为无过滤）
 *   · FilterCheckbox             → array（拷贝，去掉 null / undefined / ""）
 *   · FilterDateRange / NumberRange → [start, end]（null 表示该端为空）
 *
 * 组件内部 vxe 列的 filters[].data 结构由本模块统一与规范模型互转，
 * 页面与存储层只接触规范模型，不需要关心 vxe 的 data 结构。
 */
import { isEqual } from "lodash-es";
import { FILTER_DEFAULTS } from "../filters/filter-config.js";
import { buildFilterDataFromDefault } from "./filterState.js";
import { forEachLeafColumn } from "./columns.js";

const isPresent = (value) =>
  value !== null && value !== undefined && value !== "";

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isFilterType = (type) =>
  typeof type === "string" && !!FILTER_DEFAULTS[type];

/** vxe 过滤 data → 规范值；未激活 / 空值返回 undefined */
export const filterDataToValue = (type, data) => {
  const d = isObject(data) ? data : {};
  if (type === "FilterInput") {
    const value = d.value == null ? "" : String(d.value).trim();
    return value === "" ? undefined : value;
  }
  if (type === "FilterCheckbox") {
    const values = Array.isArray(d.values) ? d.values.filter(isPresent) : [];
    return values.length ? values.slice() : undefined;
  }
  if (type === "FilterDateRange" || type === "FilterNumberRange") {
    const values = Array.isArray(d.values) ? d.values : [];
    const first = isPresent(values[0]) ? values[0] : null;
    const second = isPresent(values[1]) ? values[1] : null;
    return first === null && second === null ? undefined : [first, second];
  }
  return undefined;
};

/** 规范值 → vxe 过滤 data（空值统一落到 empty 结构） */
export const filterValueToData = (type, value) => {
  if (!isFilterType(type)) return null;
  const raw = value === undefined ? null : value;
  return buildFilterDataFromDefault(type, raw);
};

export const cloneFilterState = (state) => {
  const out = {};
  Object.keys(state || {}).forEach((field) => {
    const value = state[field];
    out[field] = Array.isArray(value) ? value.slice() : value;
  });
  return out;
};

/** 按列类型归一化外部 patch / 存储数据，非法字段与空值直接丢弃 */
export const normalizeFilterState = (rawState, fieldTypes) => {
  const out = {};
  const types = isObject(fieldTypes) ? fieldTypes : {};
  if (!isObject(rawState)) return out;
  Object.keys(rawState).forEach((field) => {
    const type = types[field];
    if (!isFilterType(type)) return;
    const data = filterValueToData(type, rawState[field]);
    const value = filterDataToValue(type, data);
    if (value !== undefined) out[field] = value;
  });
  return out;
};

/** 详细过滤状态（getFilterSortState().filters）→ 规范模型（仅 active 项） */
export const collectFilterState = (filters) => {
  const out = {};
  for (const item of filters || []) {
    if (!item || !item.active || !item.field) continue;
    const value = filterDataToValue(item.type, item.data);
    if (value === undefined) continue;
    if (!(item.field in out)) out[item.field] = value;
  }
  return out;
};

export const isSameFilterState = (a, b) => isEqual(a || {}, b || {});

/** 从列配置收集 field → 过滤渲染器名（用于规范化 / 展示） */
export const collectFilterFieldTypes = (columns) => {
  const types = {};
  forEachLeafColumn(columns || [], (col) => {
    const type = col && col.filterRender && col.filterRender.name;
    if (col && col.field && isFilterType(type)) types[col.field] = type;
  });
  return types;
};
