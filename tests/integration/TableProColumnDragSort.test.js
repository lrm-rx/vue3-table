// @vitest-environment jsdom
/**
 * tablePro 列个性化面板 · 拖拽排序 —— jsdom 端到端验证
 *
 * 面板内部的拖拽排序完全由 vxe-table 的 custom panel 实现（HTML5 drag 事件）：
 *   mousedown(拖拽手柄) → dragstart(源行) → dragover(目标行) → dragend(源行)
 * 本测试按这条真实事件链驱动，验证：
 *   · 根级列拖拽后，面板顺序与表格列顺序同步更新（immediate: true 实时生效）
 *   · 分组子列只能同级拖拽，跨分组拖拽被拒绝
 */
import { describe, it, expect, beforeAll } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { VxeGrid } from "vxe-table";
import { VxeButton, VxeTooltip } from "vxe-pc-ui";
import TablePro from "@/components/tablePro/index.vue";

// jsdom 缺失的浏览器 API（vxe 依赖）
beforeAll(() => {
  if (!global.ResizeObserver) {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!global.IntersectionObserver) {
    global.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!window.matchMedia) {
    window.matchMedia = () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    });
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

const nextFrame = () => new Promise((r) => setTimeout(r, 30));

const mountTable = async (columns, data) => {
  const wrapper = mount(TablePro, {
    attachTo: document.body,
    props: {
      columns,
      data,
      pagination: false,
    },
    global: { plugins: [ElementPlus, VxeGrid, VxeButton, VxeTooltip] },
  });
  await flushPromises();
  await nextFrame();
  return wrapper;
};

// 面板里的「全选」行与列行共用 .vxe-table-custom--option，列行额外带 colid 属性
const ROW_SELECTOR = ".vxe-table-custom--option[colid]";

/** 点击工具栏「个性化设置」打开列设置面板 */
const openPanel = async (wrapper) => {
  const btn = wrapper.find(".vxe-toolbar-custom-target");
  expect(btn.exists()).toBe(true);
  await btn.trigger("click");
  await flushPromises();
  await nextFrame();
  const rows = wrapper.findAll(ROW_SELECTOR);
  expect(rows.length).toBeGreaterThan(0);
  return rows;
};

/** 读取面板当前列名顺序 */
const panelTitles = (wrapper) =>
  wrapper
    .findAll(ROW_SELECTOR)
    .map((row) => row.element.querySelector(".vxe-table-custom--checkbox-label")?.textContent.trim());

const gridColumns = (wrapper) =>
  wrapper
    .findComponent({ name: "VxeGrid" })
    .vm.getColumns()
    .map((column) => column.field);

/**
 * 按 vxe custom panel 的真实事件链完成一次拖拽
 * @param {number} fromIndex 源行下标（面板当前顺序）
 * @param {number} toIndex 目标行下标
 * @param {'top'|'bottom'} pos 插入到目标行上方/下方
 */
const dragOption = async (wrapper, fromIndex, toIndex, pos = "top") => {
  const rows = wrapper.findAll(ROW_SELECTOR);
  const from = rows[fromIndex].element;
  const to = rows[toIndex].element;
  const handle = from.querySelector(".vxe-table-custom--sort-btn");
  expect(handle).toBeTruthy();

  // 1. 按下拖拽手柄：vxe 在此记录 dragCol 并把行设为 draggable
  handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  // 2. 开始拖拽
  from.dispatchEvent(new Event("dragstart", { bubbles: true }));
  // 3. 拖到目标行：jsdom 无布局，需补 clientHeight 与 rect 以决定插入在目标上方
  Object.defineProperty(to, "clientHeight", { value: 40, configurable: true });
  to.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 200,
    bottom: 40,
    width: 200,
    height: 40,
    toJSON: () => ({}),
  });
  to.dispatchEvent(
    new MouseEvent("dragover", {
      bubbles: true,
      clientX: 10,
      clientY: pos === "top" ? 10 : 30,
    })
  );
  // 4. 结束拖拽：vxe 在这里真正调换列顺序
  from.dispatchEvent(new Event("dragend", { bubbles: true }));

  await flushPromises();
  await nextFrame();
};

describe("tablePro 列设置面板 —— 拖拽排序", () => {
  it("根级列拖拽：A 拖到 C 上方后，面板与表格列顺序同步变为 B、A、C", async () => {
    const columns = [
      { field: "a", title: "A", width: 100 },
      { field: "b", title: "B", width: 100 },
      { field: "c", title: "C", width: 100 },
    ];
    const wrapper = await mountTable(columns, [{ a: 1, b: 2, c: 3 }]);
    await openPanel(wrapper);

    expect(panelTitles(wrapper)).toEqual(["A", "B", "C"]);
    expect(gridColumns(wrapper)).toEqual(["a", "b", "c"]);

    // 第 0 行（A）拖到第 2 行（C）上方
    await dragOption(wrapper, 0, 2, "top");

    expect(panelTitles(wrapper)).toEqual(["B", "A", "C"]);
    expect(gridColumns(wrapper)).toEqual(["b", "a", "c"]);
  });

  it("分组子列拖拽：同级子列可互换，跨分组子列拖拽被拒绝", async () => {
    const columns = [
      {
        field: "g1",
        title: "G1",
        children: [
          { field: "a1", title: "A1", width: 100 },
          { field: "a2", title: "A2", width: 100 },
        ],
      },
      {
        field: "g2",
        title: "G2",
        children: [{ field: "b1", title: "B1", width: 100 }],
      },
    ];
    const wrapper = await mountTable(columns, [{ a1: 1, a2: 2, b1: 3 }]);
    await openPanel(wrapper);

    expect(panelTitles(wrapper)).toEqual(["G1", "A1", "A2", "G2", "B1"]);

    // 跨分组：B1（G2 的子列）拖到 A1（G1 的子列）上方 → 被 vxe 拒绝，顺序不变
    await dragOption(wrapper, 4, 1, "top");
    expect(panelTitles(wrapper)).toEqual(["G1", "A1", "A2", "G2", "B1"]);

    // 同级：A2 拖到 A1 上方 → 允许，A2 与 A1 互换
    await dragOption(wrapper, 2, 1, "top");
    expect(panelTitles(wrapper)).toEqual(["G1", "A2", "A1", "G2", "B1"]);
    expect(gridColumns(wrapper)).toEqual(["a2", "a1", "b1"]);
  });
});
