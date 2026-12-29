// ========== 多行省略填充行高（multilineEllipsis）纯函数与常量 ==========
// 仅作用于 showOverflow 非 false 的省略单元格；showOverflow:false 的列作为行高来源
// 保持自然撑高，不在此处裁剪或添加省略号。

export const MULTILINE_ELLIPSIS_CELL_CLASS = "table-pro__cell--fill";
export const MULTILINE_ELLIPSIS_OVERFLOW_CLASS =
  "table-pro__cell--fill-overflow";

// 不参与多行填充的单元格：编辑激活态、特殊列、操作列、常驻编辑列
export const MULTILINE_ELLIPSIS_EXCLUDED_CLASSES = [
  "col--active",
  "col--checkbox",
  "col--radio",
  "col--seq",
  "col--expand",
  "table-pro__col--no-ellipsis",
  "table-pro__col--always-edit",
];

export const MULTILINE_ELLIPSIS_EXCLUDED_SELECTOR =
  MULTILINE_ELLIPSIS_EXCLUDED_CLASSES.map((name) => `.${name}`).join(",");

export const parsePixelValue = (value) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// 按可用高度与行高计算可显示行数；+0.5px 容差避免 subpixel 把刚好两行算成一行
export const resolveMultilineCount = (availableHeight, lineHeight) => {
  const height = Number(availableHeight);
  const line = Number(lineHeight);
  if (
    !Number.isFinite(height) ||
    !Number.isFinite(line) ||
    height <= 0 ||
    line <= 0
  ) {
    return 0;
  }
  return Math.max(1, Math.floor((height + 0.5) / line));
};

export const resolveLineHeight = (style) => {
  const raw = style?.lineHeight;
  if (raw && raw !== "normal") {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const fontSize = Number.parseFloat(style?.fontSize);
  return (Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 14) * 1.5;
};

// 纯文本 / 行内元素内容判定：
// 任何块级、flex/grid、inline-flex/inline-block、svg 等元素都视为复杂 JSX，
// 保持现有单行省略模式，不参与多行填充。
export const isInlineOnlyCellContent = (wrapper, view) => {
  if (!wrapper || !view) return false;
  if (!wrapper.textContent?.trim()) return false;
  const doc = wrapper.ownerDocument;
  if (!doc) return false;
  const walker = doc.createTreeWalker(wrapper, 1); // SHOW_ELEMENT
  let node = walker.nextNode();
  while (node) {
    if (node.tagName?.toLowerCase() === "svg") return false;
    const display = view.getComputedStyle(node)?.display;
    if (display !== "inline") return false;
    node = walker.nextNode();
  }
  return true;
};

export const findCellParts = (td) => {
  const cell = Array.from(td?.children || []).find((el) =>
    el.classList?.contains("vxe-cell"),
  );
  const wrapper = Array.from(cell?.children || []).find((el) =>
    el.classList?.contains("vxe-cell--wrapper"),
  );
  return wrapper ? { cell, wrapper } : null;
};

// 候选单元格：省略模式且未被排除，并具备 vxe-cell / wrapper 结构
// （内容是否为纯文本 / 行内元素由 isInlineOnlyCellContent 在确认行高足够后再判定）
export const isFillCandidateCell = (td) => {
  if (!td?.classList?.contains("col--ellipsis")) return false;
  if (td.matches?.(MULTILINE_ELLIPSIS_EXCLUDED_SELECTOR)) return false;
  return !!findCellParts(td);
};

export const isFillEligibleCell = (td, view) => {
  if (!isFillCandidateCell(td)) return false;
  const computedView = view || td.ownerDocument?.defaultView;
  return isInlineOnlyCellContent(
    findCellParts(td)?.wrapper,
    computedView,
  );
};
