// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  isFillEligibleCell,
  isInlineOnlyCellContent,
  findCellParts,
  parsePixelValue,
  resolveLineHeight,
  resolveMultilineCount,
} from "../../src/components/tablePro/utils/rowHeightEllipsis.js";

const createFakeView = () => ({
  getComputedStyle: (el) => ({
    display:
      el.getAttribute("data-display") ||
      (el.tagName.toLowerCase() === "span" ? "inline" : "block"),
  }),
});

const makeCell = ({ classes = "vxe-body--column col--ellipsis", content } = {}) => {
  const td = document.createElement("td");
  td.className = classes;
  const cell = document.createElement("div");
  cell.className = "vxe-cell";
  const wrapper = document.createElement("div");
  wrapper.className = "vxe-cell--wrapper";
  if (content) wrapper.appendChild(content);
  cell.appendChild(wrapper);
  td.appendChild(cell);
  return { td, cell, wrapper };
};

const makeTextLabel = (text = "很长很长的一段文本") => {
  const label = document.createElement("span");
  label.className = "vxe-cell--label";
  const inner = document.createElement("span");
  inner.textContent = text;
  label.appendChild(inner);
  return label;
};

describe("rowHeightEllipsis 纯函数", () => {
  it("resolveMultilineCount 按可用高度与行高取整，并含 subpixel 容差", () => {
    expect(resolveMultilineCount(40, 22)).toBe(1);
    expect(resolveMultilineCount(44, 22)).toBe(2);
    expect(resolveMultilineCount(99, 20)).toBe(4);
    expect(resolveMultilineCount(100, 20)).toBe(5);
    expect(resolveMultilineCount(0, 20)).toBe(0);
    expect(resolveMultilineCount(40, 0)).toBe(0);
    expect(resolveMultilineCount("x", 20)).toBe(0);
  });

  it("resolveLineHeight 读取像素值，normal / 缺失时按 fontSize 兜底", () => {
    expect(resolveLineHeight({ lineHeight: "20px", fontSize: "14px" })).toBe(20);
    expect(resolveLineHeight({ lineHeight: "normal", fontSize: "16px" })).toBe(24);
    expect(resolveLineHeight({ fontSize: "12px" })).toBe(18);
    expect(resolveLineHeight(null)).toBe(21);
  });

  it("parsePixelValue 对非数字返回 0", () => {
    expect(parsePixelValue("8px")).toBe(8);
    expect(parsePixelValue("")).toBe(0);
    expect(parsePixelValue("auto")).toBe(0);
  });

  it("isInlineOnlyCellContent 只允许文本与 inline 元素", () => {
    const view = createFakeView();

    const textOnly = document.createElement("div");
    textOnly.textContent = "纯文本";
    expect(isInlineOnlyCellContent(textOnly, view)).toBe(true);

    const defaultLabel = document.createElement("div");
    defaultLabel.appendChild(makeTextLabel());
    expect(isInlineOnlyCellContent(defaultLabel, view)).toBe(true);

    const blockHolder = document.createElement("div");
    const block = document.createElement("div");
    block.textContent = "块级";
    blockHolder.appendChild(block);
    expect(isInlineOnlyCellContent(blockHolder, view)).toBe(false);

    const inlineFlex = document.createElement("span");
    inlineFlex.setAttribute("data-display", "inline-flex");
    inlineFlex.textContent = "标签";
    const holder = document.createElement("div");
    holder.appendChild(inlineFlex);
    expect(isInlineOnlyCellContent(holder, view)).toBe(false);

    const svgHolder = document.createElement("div");
    svgHolder.appendChild(document.createElement("svg"));
    expect(isInlineOnlyCellContent(svgHolder, view)).toBe(false);

    const empty = document.createElement("div");
    empty.appendChild(document.createElement("span"));
    expect(isInlineOnlyCellContent(empty, view)).toBe(false);
    expect(isInlineOnlyCellContent(null, view)).toBe(false);
  });

  it("isFillEligibleCell 仅对省略模式下的纯文本 / 行内内容生效，排除复杂 JSX 与特殊列", () => {
    const view = createFakeView();

    const textCell = makeCell({ content: makeTextLabel() });
    expect(isFillEligibleCell(textCell.td, view)).toBe(true);
    expect(findCellParts(textCell.td)).toEqual({
      cell: textCell.cell,
      wrapper: textCell.wrapper,
    });

    const offCell = makeCell({
      classes: "vxe-body--column",
      content: makeTextLabel(),
    });
    expect(isFillEligibleCell(offCell.td, view)).toBe(false);

    const actionCell = makeCell({
      classes:
        "vxe-body--column col--ellipsis table-pro__col--no-ellipsis",
      content: makeTextLabel(),
    });
    expect(isFillEligibleCell(actionCell.td, view)).toBe(false);

    const editingCell = makeCell({
      classes: "vxe-body--column col--ellipsis col--active",
      content: makeTextLabel(),
    });
    expect(isFillEligibleCell(editingCell.td, view)).toBe(false);

    const block = document.createElement("div");
    block.textContent = "多块 JSX";
    const complexCell = makeCell({ content: block });
    expect(isFillEligibleCell(complexCell.td, view)).toBe(false);

    const emptyCell = makeCell({ content: makeTextLabel("  ") });
    expect(isFillEligibleCell(emptyCell.td, view)).toBe(false);
  });
});
