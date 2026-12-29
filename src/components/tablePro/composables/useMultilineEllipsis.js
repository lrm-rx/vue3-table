import { onBeforeUnmount, onMounted, watch } from "vue";
import {
  MULTILINE_ELLIPSIS_CELL_CLASS,
  MULTILINE_ELLIPSIS_OVERFLOW_CLASS,
  findCellParts,
  isFillCandidateCell,
  isInlineOnlyCellContent,
  parsePixelValue,
  resolveLineHeight,
  resolveMultilineCount,
} from "../utils/rowHeightEllipsis.js";

const BODY_TABLE_SELECTOR = ".vxe-table--body";
const BODY_ROW_SELECTOR = ".vxe-body--row";
const BODY_CELL_CLASS = "vxe-body--column";
const OVERFLOW_EPSILON = 1;

const requestFrame = (callback) => {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(callback);
  }
  return setTimeout(callback, 0);
};

const cancelFrame = (id) => {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id);
  } else {
    clearTimeout(id);
  }
};

const clearFillState = (td) => {
  if (!td) return;
  td.classList.remove(
    MULTILINE_ELLIPSIS_CELL_CLASS,
    MULTILINE_ELLIPSIS_OVERFLOW_CLASS,
  );
  if (td.style.getPropertyValue("--tp-fill-lines")) {
    td.style.removeProperty("--tp-fill-lines");
  }
  if (td.style.getPropertyValue("--tp-fill-height")) {
    td.style.removeProperty("--tp-fill-height");
  }
};

const writeFillState = (td, lines, height) => {
  if (!td.classList.contains(MULTILINE_ELLIPSIS_CELL_CLASS)) {
    td.classList.add(MULTILINE_ELLIPSIS_CELL_CLASS);
  }
  const nextLines = String(lines);
  if (td.style.getPropertyValue("--tp-fill-lines") !== nextLines) {
    td.style.setProperty("--tp-fill-lines", nextLines);
  }
  const nextHeight = `${height}px`;
  if (td.style.getPropertyValue("--tp-fill-height") !== nextHeight) {
    td.style.setProperty("--tp-fill-height", nextHeight);
  }
};

const clearAllFillStates = (root) => {
  if (!root) return;
  root
    .querySelectorAll(
      `.${MULTILINE_ELLIPSIS_CELL_CLASS}, .${MULTILINE_ELLIPSIS_OVERFLOW_CLASS}`,
    )
    .forEach(clearFillState);
};

const syncResizeTargets = (root, resizeObserver, observedTargets) => {
  if (!resizeObserver || !root) return;
  const nextTargets = new Set([
    root,
    ...root.querySelectorAll(BODY_TABLE_SELECTOR),
  ]);
  observedTargets.forEach((el) => {
    if (!nextTargets.has(el) || !el.isConnected) {
      resizeObserver.unobserve(el);
      observedTargets.delete(el);
    }
  });
  nextTargets.forEach((el) => {
    if (!observedTargets.has(el)) {
      resizeObserver.observe(el);
      observedTargets.add(el);
    }
  });
};

const resolveColumnMetrics = (td, cell, wrapper, view, cache, columnKey) => {
  const cached = cache.get(columnKey);
  if (cached) return cached;
  const tdStyle = view.getComputedStyle(td);
  const cellStyle = view.getComputedStyle(cell);
  const wrapperStyle = view.getComputedStyle(wrapper);
  const metrics = {
    tdPadding:
      parsePixelValue(tdStyle.paddingTop) +
      parsePixelValue(tdStyle.paddingBottom),
    cellPadding:
      parsePixelValue(cellStyle.paddingTop) +
      parsePixelValue(cellStyle.paddingBottom),
    lineHeight: resolveLineHeight(wrapperStyle),
  };
  if (columnKey) cache.set(columnKey, metrics);
  return metrics;
};

const resolveFillTarget = (td, view, cache) => {
  if (!td.classList?.contains(BODY_CELL_CLASS)) return null;
  if (!isFillCandidateCell(td)) return null;
  const parts = findCellParts(td);
  if (!parts) return null;
  const tdHeightRaw = td.clientHeight;
  if (tdHeightRaw <= 0) return null;
  const { cell, wrapper } = parts;
  const columnKey = wrapper.getAttribute("colid");
  const metrics = resolveColumnMetrics(
    td,
    cell,
    wrapper,
    view,
    cache,
    columnKey,
  );
  const tdContentHeight = tdHeightRaw - metrics.tdPadding;
  const availableHeight = tdContentHeight - metrics.cellPadding;
  const lines = resolveMultilineCount(availableHeight, metrics.lineHeight);
  if (lines < 2) return null;
  if (!isInlineOnlyCellContent(wrapper, view)) return null;
  return { lines, height: tdContentHeight, wrapper };
};

const collectTableFillTargets = (table, targets) => {
  const view = table.ownerDocument?.defaultView;
  if (!view) return;
  const metricsByColumn = new Map();
  for (const row of table.querySelectorAll(BODY_ROW_SELECTOR)) {
    for (const td of row.children) {
      const target = resolveFillTarget(td, view, metricsByColumn);
      if (target) targets.set(td, target);
    }
  }
};

const collectFillTargets = (root) => {
  const targets = new Map();
  root.querySelectorAll(BODY_TABLE_SELECTOR).forEach((table) => {
    collectTableFillTargets(table, targets);
  });
  return targets;
};

const getFilledCells = (root) =>
  new Set(
    root.querySelectorAll(
      `.${MULTILINE_ELLIPSIS_CELL_CLASS}, .${MULTILINE_ELLIPSIS_OVERFLOW_CLASS}`,
    ),
  );

const applyFillTargets = (targets, previouslyFilled) => {
  previouslyFilled.forEach((td) => {
    if (!targets.has(td)) clearFillState(td);
  });
  targets.forEach((target, td) => {
    writeFillState(td, target.lines, target.height);
  });
};

const syncFillOverflowMarkers = (targets) => {
  targets.forEach((target, td) => {
    const { wrapper } = target;
    const overflow =
      wrapper.scrollHeight > wrapper.clientHeight + OVERFLOW_EPSILON ||
      wrapper.scrollWidth > wrapper.clientWidth + OVERFLOW_EPSILON;
    const hasClass = td.classList.contains(MULTILINE_ELLIPSIS_OVERFLOW_CLASS);
    if (overflow && !hasClass) {
      td.classList.add(MULTILINE_ELLIPSIS_OVERFLOW_CLASS);
    } else if (!overflow && hasClass) {
      td.classList.remove(MULTILINE_ELLIPSIS_OVERFLOW_CLASS);
    }
  });
};

const scanFillTargets = (root) => {
  const previouslyFilled = getFilledCells(root);
  const targets = collectFillTargets(root);
  applyFillTargets(targets, previouslyFilled);
  syncFillOverflowMarkers(targets);
};

/**
 * 多行省略填充行高：
 * 当表格中存在 showOverflow:false 列（或合并单元格）把行撑高时，
 * 同一行内处于省略模式的其他纯文本 / 行内内容单元格，按目标 td 实际高度
 * 计算可显示行数，并用 -webkit-line-clamp 展示多行 + 省略号。
 *
 * 只读 vxe 已算好的行高，不反向撑高行，不改动 vxe 的行高计算逻辑。
 */
export const useMultilineEllipsis = ({ rootRef, active }) => {
  let mutationObserver = null;
  let resizeObserver = null;
  let observedResizeTargets = new Set();
  let frameId = null;
  let started = false;
  let stopActiveWatch = null;

  const scan = () => {
    const root = rootRef.value;
    if (!root || !active.value) return;
    scanFillTargets(root);
  };

  const schedule = () => {
    if (!started || frameId != null) return;
    frameId = requestFrame(() => {
      frameId = null;
      scan();
    });
  };

  const start = () => {
    if (started || !active.value) return;
    const root = rootRef.value;
    if (!root) return;
    started = true;
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(() => {
        syncResizeTargets(rootRef.value, resizeObserver, observedResizeTargets);
        schedule();
      });
      mutationObserver.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(schedule);
      syncResizeTargets(root, resizeObserver, observedResizeTargets);
    }
    schedule();
  };

  const stop = () => {
    if (!started) return;
    started = false;
    if (frameId != null) {
      cancelFrame(frameId);
      frameId = null;
    }
    mutationObserver?.disconnect();
    mutationObserver = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    observedResizeTargets = new Set();
    clearAllFillStates(rootRef.value);
  };

  onMounted(() => {
    stopActiveWatch = watch(
      active,
      (enabled) => {
        if (enabled) start();
        else stop();
      },
      { immediate: true },
    );
  });

  onBeforeUnmount(() => {
    stopActiveWatch?.();
    stopActiveWatch = null;
    stop();
  });
};
