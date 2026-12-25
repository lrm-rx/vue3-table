/**
 * 单元格编辑选项归一化（纯函数）。
 *
 * editOptions / editRender.options 等处的选项数组统一归一化为
 * [{ label, value, ... }]，供 ElSelect / ElSelectV2 / ElRadio / ElCheckbox
 * 及其 Button 变体的选项渲染与非编辑态 label 回退复用。
 *
 * 支持形态：
 *   1. 标量数组：["研发部", "产品部"]、[1, 2]（label = value = 原值）
 *   2. 标准对象数组：[{ label: "研发部", value: "dev", disabled?: true }]
 *   3. 自定义字段对象数组：[{ name: "研发部", id: "dev" }]
 *      + fieldNames / editOptionKeys 映射 { label: "name", value: "id" }
 *   4. 以上形态可混合出现；null / undefined 项忽略。
 *
 * 与 formPro 的选项结构保持兼容：对象选项上的 props（如 { disabled: true }）
 * 由渲染层透传给子项组件。
 *
 * 性能：按「原数组引用 + 字段映射签名」做 WeakMap 缓存——标准对象数组零拷贝
 * 直接复用原数组；其它形态只缓存归一化结果，并在原数组 / 选项字段变化时失效。
 * ElSelectV2 大数据量列表重复渲染时不会反复拷贝整份选项。
 */
import { isEqual } from "lodash-es";

export const DEFAULT_EDIT_OPTION_KEYS = Object.freeze({
  label: "label",
  value: "value",
  disabled: "disabled",
});

const isObjectLike = (value) => value !== null && typeof value === "object";

const isKeyName = (value) => typeof value === "string" && value.length > 0;

/**
 * 合并多个来源的字段映射（后者优先级更高）。
 * 每个来源形如 { label?: string, value?: string, disabled?: string }，
 * 仅接受非空字符串键名（忽略 Element Plus props 里同名的布尔 / 对象配置）。
 * 未配置的字段回退 label / value / disabled。
 *
 * @param {...Object} sources 按优先级从低到高传入
 * @returns {{ label: string, value: string, disabled: string }}
 */
export const resolveEditOptionKeys = (...sources) => {
  const keys = { ...DEFAULT_EDIT_OPTION_KEYS };
  sources.forEach((source) => {
    if (!isObjectLike(source)) return;
    if (isKeyName(source.label)) keys.label = source.label;
    if (isKeyName(source.value)) keys.value = source.value;
    if (isKeyName(source.disabled)) keys.disabled = source.disabled;
  });
  return keys;
};

const readOptionLabel = (raw, keys) =>
  raw[keys.label] ?? raw.label ?? raw[keys.value] ?? raw.value;

const readOptionValue = (raw, keys) =>
  raw[keys.value] ?? raw.value ?? raw[keys.label] ?? raw.label;

const readOptionDisabled = (raw, keys) => raw[keys.disabled] ?? raw.disabled;

// 按已解析的映射直接归一化单个选项（不重复解析 keys；大列表热路径）
const normalizeOptionByKeys = (raw, keys) => {
  if (raw === null || raw === undefined) return null;
  if (!isObjectLike(raw)) {
    return { label: raw, value: raw };
  }
  const label = readOptionLabel(raw, keys);
  const value = readOptionValue(raw, keys);
  if (label === undefined && value === undefined) return null;
  const disabled = readOptionDisabled(raw, keys);
  // 标准对象（label / value 指向自身字段，且 disabled 无需重映射）直接复用
  const keepRaw =
    raw.label === label &&
    raw.value === value &&
    (disabled === undefined || raw.disabled === disabled);
  if (keepRaw) return raw;
  const option = { ...raw, label, value };
  if (disabled !== undefined) option.disabled = disabled;
  return option;
};

/**
 * 归一化单个选项，无法识别时返回 null。
 *   - 标量（字符串 / 数字 / 布尔等）→ { label: 原值, value: 原值 }
 *   - 对象 → 按 keys 取 label / value（未命中回退标准字段；一侧缺失取另一侧）；
 *     disabled 同样支持自定义字段映射；其余字段（含 props）原样保留。
 *     已是标准字段且一致时直接复用原对象，避免无意义拷贝并保留响应式引用。
 */
export const normalizeEditOption = (raw, keys) =>
  normalizeOptionByKeys(raw, resolveEditOptionKeys(keys));

// 选项归一化缓存：WeakMap<原始数组, Map<字段映射签名, 缓存条目>>。
//   · 零拷贝条目：{ list, zeroCopy: true }（list 即原数组，原地变更天然同步）
//   · 普通条目：{ list, zeroCopy: false, sources, indexMap }
//     sources 记录构建时的原始项，供逐项校验（读取字段同时建立响应式依赖）
const editOptionsCache = new WeakMap();

const getEditOptionsBucket = (options) => {
  const cached = editOptionsCache.get(options);
  if (cached) return cached;
  const bucket = new Map();
  editOptionsCache.set(options, bucket);
  return bucket;
};

const buildNormalizedEditOptions = (options, keys) => {
  const length = options.length;
  const list = [];
  const sources = new Array(length);
  const indexMap = new Int32Array(length);
  let zeroCopy = true;
  for (let i = 0; i < length; i += 1) {
    const raw = options[i];
    sources[i] = raw;
    const option = normalizeOptionByKeys(raw, keys);
    if (!option) {
      indexMap[i] = -1;
      zeroCopy = false;
      continue;
    }
    indexMap[i] = list.length;
    if (option !== raw) zeroCopy = false;
    list.push(option);
  }
  if (zeroCopy) return { list: options, zeroCopy: true };
  return { list, zeroCopy: false, sources, indexMap };
};

/**
 * 校验非零拷贝缓存是否仍与当前数组一致。
 * 逐项读取 label / value / disabled / props，保证响应式依赖可被追踪；
 * 任一项被替换、数组长度变化或字段变更时返回 false（调用方重新归一化）。
 */
const isOptionCacheItemFresh = (raw, option, keys) => {
  if (!isObjectLike(raw)) return true;
  const label = readOptionLabel(raw, keys);
  const value = readOptionValue(raw, keys);
  if (!option) return label === undefined && value === undefined;
  if (label !== option.label || value !== option.value) return false;
  if (readOptionDisabled(raw, keys) !== option.disabled) return false;
  return raw.props === option.props;
};

const isEditOptionsCacheFresh = (options, entry, keys) => {
  if (options.length !== entry.indexMap.length) return false;
  const { sources, indexMap, list } = entry;
  for (let i = 0; i < options.length; i += 1) {
    if (options[i] !== sources[i]) return false;
    if (!isOptionCacheItemFresh(options[i], list[indexMap[i]], keys)) return false;
  }
  return true;
};

/**
 * 归一化选项数组：逐项处理、忽略 null / undefined / 无法识别的对象。
 * 返回的数组可能被缓存复用（标准对象数组直接复用原数组引用），调用方不要原地修改它。
 */
export const normalizeEditOptions = (options, keys) => {
  if (!Array.isArray(options)) return [];
  const resolvedKeys = resolveEditOptionKeys(keys);
  const signature = `${resolvedKeys.label}\u0000${resolvedKeys.value}\u0000${resolvedKeys.disabled}`;
  const bucket = getEditOptionsBucket(options);
  const cached = bucket.get(signature);
  if (cached) {
    if (cached.zeroCopy) return cached.list;
    if (isEditOptionsCacheFresh(options, cached, resolvedKeys)) return cached.list;
  }
  const entry = buildNormalizedEditOptions(options, resolvedKeys);
  bucket.set(signature, entry);
  return entry.list;
};

/**
 * 选项值与单元格值是否等价：
 *   - 原始值：=== 优先，其次按字符串比较（兼容数字 / 字符串混用，保持原有行为）；
 *   - 对象值（如多选 checkbox 的 value 为对象）：按内容深度比较，
 *     避免 String(obj) 恒为 "[object Object]" 导致误命中第一个选项。
 */
export const isSameEditOptionValue = (optionValue, cellValue) => {
  if (optionValue === cellValue) return true;
  if (optionValue === null || optionValue === undefined) return false;
  if (cellValue === null || cellValue === undefined) return false;
  const optionType = typeof optionValue;
  const cellType = typeof cellValue;
  if (optionType === "object" && cellType === "object") {
    return isEqual(optionValue, cellValue);
  }
  if (optionType === "object" || cellType === "object") return false;
  return String(optionValue) === String(cellValue);
};

/**
 * 未命中选项时的展示文本：标量 String 化；对象优先取常见文本字段，
 * 避免直接显示 "[object Object]"；数组逐个格式化后以逗号连接（兼容原有数组展示）。
 */
const isPrimitiveText = (value) =>
  value !== null && value !== undefined && typeof value !== "object";

const pickObjectText = (value) => {
  for (const key of ["label", "name", "title", "text", "value"]) {
    const candidate = value[key];
    if (isPrimitiveText(candidate)) return String(candidate);
  }
  return null;
};

export const formatEditOptionValue = (value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(formatEditOptionValue).join(",");
  if (typeof value !== "object") return String(value);
  const text = pickObjectText(value);
  if (text !== null) return text;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};
