// activityFlow 公共常量与纯函数工具：值归一化、tooltip 归一化、数据克隆。
import { markRaw } from "vue";

export const ACTIVITY_FLOW_KEY = Symbol("activityFlow");

export const DEFAULT_ITEM_COLOR = "#409eff";

// 状态枚举默认映射：0% 与 100% 两个极端值，也允许通过自定义 statusMap 配置中间比例。
export const DEFAULT_STATUS_MAP = {
  unsubmitted: { label: "未提交", ratio: 0, color: "#909399" },
  submitted: { label: "已提交", ratio: 100, color: "#409eff" },
  processing: { label: "未完成", ratio: 0, color: "#e6a23c" },
  completed: { label: "已完成", ratio: 100, color: "#67c23a" },
  rejected: { label: "已驳回", ratio: 0, color: "#f56c6c" },
};

const clampPercent = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(100, Math.max(0, number));
};


/** 十六进制颜色转 rgba，用于进度填充的浅色底；非 hex 颜色原样返回。 */
export const toRgba = (color, alpha = 1) => {
  if (typeof color !== "string") return color;
  const hex = color.replace("#", "");
  const full = hex.length === 3
    ? hex.split("").map((char) => char + char).join("")
    : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return color;
  const value = Number.parseInt(full, 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
};

/** 条目展示名称：label 优先，兼容 name / title。 */
export const resolveItemLabel = (item) => item?.label ?? item?.name ?? item?.title ?? "";

/**
 * 统一数值 / 状态枚举 / 对象三种取值：
 * 23 -> 23%，"completed" -> 100%，{ ratio: 40, label: "进行中" } -> 40%。
 */
export const resolveItemState = (item, statusMap = DEFAULT_STATUS_MAP) => {
  const raw = item?.value;
  const preset = typeof raw === "string" ? (statusMap || {})[raw] : null;
  const objectValue = raw !== null && typeof raw === "object" ? raw : null;
  const ratio = clampPercent(
    typeof raw === "number" ? raw : objectValue?.ratio ?? preset?.ratio ?? 0,
  );
  const color = item?.color || objectValue?.color || preset?.color || DEFAULT_ITEM_COLOR;
  const caption = objectValue?.label
    || preset?.label
    || (typeof raw === "number" || objectValue ? `${ratio}%` : "");

  return { ratio, color, fill: toRgba(color, 0.22), caption };
};

/** tooltip 支持字符串（\n 换行）、函数（JSX / render）、数组、{ text | html | render }；false 表示显式关闭。 */
export const normalizeTooltip = (tooltip) => {
  if (tooltip === null || tooltip === undefined || tooltip === "" || tooltip === false) {
    return null;
  }
  if (typeof tooltip === "function") return { render: tooltip };
  if (Array.isArray(tooltip)) {
    const lines = tooltip.filter((line) => line !== null && line !== undefined && line !== "");
    return lines.length ? { text: lines.join("\n") } : null;
  }
  if (typeof tooltip === "object") {
    if (typeof tooltip.render === "function") return { render: tooltip.render };
    if (tooltip.html) return { html: String(tooltip.html) };
    if (tooltip.text !== null && tooltip.text !== undefined && tooltip.text !== "") {
      return { text: String(tooltip.text) };
    }
    return null;
  }
  return { text: String(tooltip) };
};

/** 条目 tooltip 取值：item.tooltip === false 显式关闭，未配置时回退分组 tooltip。 */
export const resolveItemTooltip = (item, group) => {
  if (item && item.tooltip === false) return null;
  return item?.tooltip ?? group?.tooltip ?? null;
};

/** 批量改值入参归一化：支持 [[key, value]] / [{ key, value }] / Record<key, value>。 */
export const normalizeValueEntries = (entries) => {
  if (Array.isArray(entries)) {
    return entries.reduce((list, entry) => {
      if (Array.isArray(entry) && entry.length >= 2) {
        list.push([entry[0], entry[1]]);
        return list;
      }
      if (entry && typeof entry === "object" && entry.key !== undefined) {
        list.push([entry.key, entry.value]);
      }
      return list;
    }, []);
  }
  if (entries && typeof entries === "object") return Object.entries(entries);
  return [];
};

/** 图标配置通常包含组件/渲染函数，标记为 raw 避免被响应式代理包裹（消除 Vue 警告）。 */
export const cloneItem = (item) => {
  if (!item) return item;
  const cloned = { ...item };
  if (item.icon) cloned.icon = markRaw(item.icon);
  return cloned;
};

export const cloneGroup = (group) => {
  if (!group) return group;
  const cloned = { ...group, items: (group.items || []).map(cloneItem) };
  if (group.icon) cloned.icon = markRaw(group.icon);
  return cloned;
};

export const cloneGroups = (groups = []) => (Array.isArray(groups) ? groups.map(cloneGroup) : []);

export const cloneLinks = (links = []) => (Array.isArray(links) ? links.map((link) => ({ ...link })) : []);
