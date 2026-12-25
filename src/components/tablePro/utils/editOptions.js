/**
 * 单元格编辑选项归一化（纯函数）。
 *
 * editOptions / editRender.options 等处的选项数组统一归一化为
 * [{ label, value, ... }]，供 ElSelect / ElRadio / ElCheckbox 及其
 * Button 变体的子项渲染与非编辑态 label 回退复用。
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

/**
 * 归一化单个选项，无法识别时返回 null。
 *   - 标量（字符串 / 数字 / 布尔等）→ { label: 原值, value: 原值 }
 *   - 对象 → 按 keys 取 label / value（未命中回退标准字段；一侧缺失取另一侧）；
 *     disabled 同样支持自定义字段映射；其余字段（含 props）原样保留。
 *     已是标准字段且一致时直接复用原对象，避免无意义拷贝并保留响应式引用。
 */
export const normalizeEditOption = (raw, keys) => {
  if (raw === null || raw === undefined) return null;
  if (!isObjectLike(raw)) {
    return { label: raw, value: raw };
  }
  const { label: labelKey, value: valueKey, disabled: disabledKey } =
    resolveEditOptionKeys(keys);
  const label = raw[labelKey] ?? raw.label ?? raw[valueKey] ?? raw.value;
  const value = raw[valueKey] ?? raw.value ?? raw[labelKey] ?? raw.label;
  if (label === undefined && value === undefined) return null;

  const disabled = raw[disabledKey] ?? raw.disabled;
  const enabled = disabled !== undefined;
  // 标准对象（label / value 指向自身字段，且 disabled 无需重映射）直接复用
  if (
    raw.label === label &&
    raw.value === value &&
    (!enabled || raw.disabled === disabled)
  ) {
    return raw;
  }
  const option = { ...raw, label, value };
  if (enabled) option.disabled = disabled;
  return option;
};

/**
 * 归一化选项数组：逐项处理、忽略 null / undefined / 无法识别的对象，
 * 始终返回新的对象数组（不修改入参数组）。
 */
export const normalizeEditOptions = (options, keys) => {
  if (!Array.isArray(options)) return [];
  const resolvedKeys = resolveEditOptionKeys(keys);
  const list = [];
  for (let i = 0; i < options.length; i += 1) {
    const option = normalizeEditOption(options[i], resolvedKeys);
    if (option) list.push(option);
  }
  return list;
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
export const formatEditOptionValue = (value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(formatEditOptionValue).join(",");
  if (typeof value === "object") {
    for (const key of ["label", "name", "title", "text", "value"]) {
      const candidate = value[key];
      if (
        candidate !== null &&
        candidate !== undefined &&
        typeof candidate !== "object"
      ) {
        return String(candidate);
      }
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
};
