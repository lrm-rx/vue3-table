// @vitest-environment jsdom
/**
 * multilineEllipsis：被 showOverflow:false 列撑高的行内，
 * 其余省略模式的纯文本 / 行内单元格按目标 td 高度显示多行 + 省略号。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";

let rafSeq = 0;
const rafTimers = new Map();
const mockRaf = (callback) => {
  const id = ++rafSeq;
  const timer = setTimeout(() => {
    rafTimers.delete(id);
    callback(Date.now());
  }, 0);
  rafTimers.set(id, timer);
  return id;
};
const mockCancelRaf = (id) => {
  const timer = rafTimers.get(id);
  if (timer) clearTimeout(timer);
  rafTimers.delete(id);
};

const settle = async (ms = 20) => {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, ms));
  await flushPromises();
};

const wrappers = [];
const mountTable = async ({ props = {}, renderAllSlots = false } = {}) => {
  const g = createVxeGridStub({ renderAllSlots });
  const wrapper = mount(TablePro, {
    props: {
      columns: [{ field: "name", title: "姓名" }],
      data: [],
      pagination: false,
      showToolbar: false,
      ...props,
    },
    global: {
      stubs: {
        "vxe-grid": g.stub,
        "vxe-button": true,
        "el-pagination": ElPaginationStub,
      },
    },
  });
  wrappers.push(wrapper);
  await flushPromises();
  return { wrapper, grid: g };
};

const createFakeContent = (def, wrapper) => {
  const text = def.content ?? "这是一段很长的文本内容";
  if (def.complex) {
    const block = document.createElement("div");
    block.style.display = "block";
    block.textContent = text;
    wrapper.appendChild(block);
    return;
  }
  if (def.inlineFlex) {
    const tag = document.createElement("span");
    tag.style.display = "inline-flex";
    tag.textContent = text;
    wrapper.appendChild(tag);
    return;
  }
  if (def.inline) {
    const inline = document.createElement("span");
    inline.style.display = "inline";
    inline.textContent = text;
    wrapper.appendChild(inline);
    return;
  }
  const label = document.createElement("span");
  label.className = "vxe-cell--label";
  label.style.display = "inline";
  const inner = document.createElement("span");
  inner.style.display = "inline";
  inner.textContent = text;
  label.appendChild(inner);
  wrapper.appendChild(label);
};

const getFillLines = (td) =>
  Number(td.style.getPropertyValue("--tp-fill-lines")) || 1;

const defineFakeHeights = (td, wrapper, def, lineHeight) => {
  const readHeight = () =>
    typeof def.height === "function" ? def.height() : def.height ?? 40;
  Object.defineProperty(td, "clientHeight", {
    configurable: true,
    get: readHeight,
  });
  Object.defineProperty(wrapper, "clientHeight", {
    configurable: true,
    get: () =>
      td.classList.contains("table-pro__cell--fill")
        ? getFillLines(td) * lineHeight
        : 0,
  });
  Object.defineProperty(wrapper, "scrollHeight", {
    configurable: true,
    get: () =>
      def.overflow === false ? getFillLines(td) * lineHeight : 200,
  });
  Object.defineProperty(wrapper, "scrollWidth", {
    configurable: true,
    get: () => 100,
  });
  Object.defineProperty(wrapper, "clientWidth", {
    configurable: true,
    get: () => 100,
  });
};

const createFakeTd = (def = {}, tds) => {
  const td = document.createElement("td");
  td.className = [
    "vxe-body--column",
    ...(def.classes ?? ["col--ellipsis"]),
  ].join(" ");
  if (def.rowSpan) td.rowSpan = def.rowSpan;
  if (def.colSpan) td.colSpan = def.colSpan;
  td.style.paddingTop = "0px";
  td.style.paddingBottom = "0px";
  const cell = document.createElement("div");
  cell.className = "vxe-cell";
  cell.style.paddingTop = "0px";
  cell.style.paddingBottom = "0px";
  const wrapper = document.createElement("div");
  wrapper.className = "vxe-cell--wrapper vxe-body-cell--wrapper";
  const lineHeight = Number.parseFloat(def.lineHeight ?? "22px") || 22;
  wrapper.style.lineHeight = `${lineHeight}px`;
  wrapper.style.fontSize = "14px";
  createFakeContent(def, wrapper);
  cell.appendChild(wrapper);
  td.appendChild(cell);
  defineFakeHeights(td, wrapper, def, lineHeight);
  tds.push(td);
  return td;
};

const buildFakeTable = (rows) => {
  const table = document.createElement("table");
  table.className = "vxe-table--body";
  const tbody = document.createElement("tbody");
  const tds = [];
  rows.forEach((row) => {
    const tr = document.createElement("tr");
    tr.className = "vxe-body--row";
    row.forEach((def = {}) => {
      tr.appendChild(createFakeTd(def, tds));
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return { table, tds };
};

const appendFakeTable = (wrapper, rows) => {
  const { table, tds } = buildFakeTable(rows);
  wrapper.element.appendChild(table);
  return { table, tds };
};

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", mockRaf);
  vi.stubGlobal("cancelAnimationFrame", mockCancelRaf);
});

afterEach(async () => {
  while (wrappers.length) {
    try {
      wrappers.pop().unmount();
    } catch {
      /* ignore */
    }
  }
  vi.unstubAllGlobals();
  await flushPromises();
});

describe("multilineEllipsis 多行省略填充行高", () => {
  it("默认关闭无影响；开启后仅高行中的纯文本省略单元格按 td 高度填充", async () => {
    const off = await mountTable();
    const offFake = appendFakeTable(off.wrapper, [
      [{ classes: ["col--ellipsis"], height: 99 }],
    ]);
    await settle();
    expect(
      offFake.tds[0].classList.contains("table-pro__cell--fill"),
    ).toBe(false);
    off.wrapper.unmount();

    const on = await mountTable({ props: { multilineEllipsis: true } });
    expect(on.wrapper.classes()).toContain("is--multiline-ellipsis");
    const fake = appendFakeTable(on.wrapper, [
      [
        { classes: [], complex: true, height: 99 },
        { classes: ["col--ellipsis"], height: 99, content: "高行文本" },
      ],
      [
        { classes: [], complex: true, height: 40 },
        { classes: ["col--ellipsis"], height: 40, content: "单行文本" },
      ],
    ]);
    await settle();
    const tallTd = fake.tds[1];
    const shortTd = fake.tds[3];
    expect(tallTd.classList.contains("table-pro__cell--fill")).toBe(true);
    expect(tallTd.style.getPropertyValue("--tp-fill-lines")).toBe("4");
    expect(tallTd.style.getPropertyValue("--tp-fill-height")).toBe("99px");
    expect(
      tallTd.classList.contains("table-pro__cell--fill-overflow"),
    ).toBe(true);
    expect(shortTd.classList.contains("table-pro__cell--fill")).toBe(false);

    on.wrapper.unmount();
    expect(tallTd.classList.contains("table-pro__cell--fill")).toBe(false);
    expect(tallTd.classList.contains("table-pro__cell--fill-overflow")).toBe(
      false,
    );
  });

  it("复杂 JSX / 操作列 / 活跃编辑 / 非省略列保持原有单行省略", async () => {
    const { wrapper } = await mountTable({
      props: { multilineEllipsis: true },
    });
    const fake = appendFakeTable(wrapper, [
      [
        { classes: ["col--ellipsis"], complex: true, height: 99 },
        {
          classes: ["col--ellipsis", "table-pro__col--no-ellipsis"],
          height: 99,
        },
        { classes: ["col--ellipsis", "col--active"], height: 99 },
        { classes: [], height: 99 },
        { classes: ["col--ellipsis"], inlineFlex: true, height: 99 },
        { classes: ["col--ellipsis"], inline: true, height: 99 },
      ],
    ]);
    await settle();
    expect(
      fake.tds.slice(0, 5).some((td) =>
        td.classList.contains("table-pro__cell--fill"),
      ),
    ).toBe(false);
    expect(fake.tds[5].classList.contains("table-pro__cell--fill")).toBe(true);
  });
});

describe("multilineEllipsis 固定列 / 合并单元格与 tooltip", () => {
  it("多张 body 表（固定列副本）与合并单元格按各自 td 高度填充", async () => {
    const { wrapper } = await mountTable({
      props: { multilineEllipsis: true },
    });
    const main = appendFakeTable(wrapper, [
      [
        { classes: [], complex: true, height: 150 },
        { classes: ["col--ellipsis"], rowSpan: 2, height: 150 },
      ],
      [
        { classes: [], complex: true, height: 40 },
        { classes: ["col--ellipsis"], height: 40 },
      ],
    ]);
    const fixed = appendFakeTable(wrapper, [
      [{ classes: ["col--ellipsis"], height: 99 }],
    ]);
    await settle();
    const mergedTd = main.tds[1];
    expect(mergedTd.classList.contains("table-pro__cell--fill")).toBe(true);
    expect(mergedTd.style.getPropertyValue("--tp-fill-lines")).toBe("6");
    expect(fixed.tds[0].classList.contains("table-pro__cell--fill")).toBe(true);
    expect(fixed.tds[0].style.getPropertyValue("--tp-fill-lines")).toBe("4");
    expect(main.tds[3].classList.contains("table-pro__cell--fill")).toBe(false);
  });

  it("被截断单元格通过 tooltipConfig.contentMethod 返回完整文本（vxe tooltip）", async () => {
    const { wrapper, grid } = await mountTable({
      props: { multilineEllipsis: true },
    });
    const fake = appendFakeTable(wrapper, [
      [
        {
          classes: ["col--ellipsis"],
          height: 99,
          content: "完整文本内容",
          overflow: true,
        },
        {
          classes: ["col--ellipsis"],
          height: 99,
          content: "未溢出文本",
          overflow: false,
        },
      ],
    ]);
    await settle();
    const attrs = wrapper.findComponent({ name: "VxeGridStub" }).vm.$attrs;
    const contentMethod = attrs.tooltipConfig.contentMethod;
    expect(
      contentMethod({ cell: fake.tds[0], column: { type: "" } }),
    ).toBe("完整文本内容");
    expect(
      contentMethod({ cell: fake.tds[1], column: { type: "" } }),
    ).toBeUndefined();
    expect(grid).toBeTruthy();
  });
});

describe("multilineEllipsis 换行切换与观察器", () => {
  it("工具栏换行按钮仍可切换；全局换行时自动停用并清理，切回后重新计算", async () => {
    const { wrapper } = await mountTable({
      props: {
        multilineEllipsis: true,
        showToolbar: true,
        toolbarConfig: { wrapToggle: true },
      },
      renderAllSlots: true,
    });
    const fake = appendFakeTable(wrapper, [
      [{ classes: ["col--ellipsis"], height: 99 }],
    ]);
    await settle();
    const td = fake.tds[0];
    expect(td.classList.contains("table-pro__cell--fill")).toBe(true);
    const button = wrapper.find(".table-pro__toggle-wrap-btn");
    expect(button.exists()).toBe(true);
    await button.trigger("click");
    await settle();
    expect(wrapper.vm.wrapText).toBe(true);
    expect(wrapper.classes()).toContain("is--wrap-text");
    expect(wrapper.classes()).not.toContain("is--multiline-ellipsis");
    expect(td.classList.contains("table-pro__cell--fill")).toBe(false);
    await button.trigger("click");
    await settle();
    expect(wrapper.vm.wrapText).toBe(false);
    expect(wrapper.classes()).toContain("is--multiline-ellipsis");
    expect(td.classList.contains("table-pro__cell--fill")).toBe(true);
  });

  it("DOM 变化后由 MutationObserver + rAF 重新计算行数", async () => {
    const { wrapper } = await mountTable({
      props: { multilineEllipsis: true },
    });
    let height = 99;
    const fake = appendFakeTable(wrapper, [
      [{ classes: ["col--ellipsis"], height: () => height }],
    ]);
    await settle();
    const td = fake.tds[0];
    expect(td.style.getPropertyValue("--tp-fill-lines")).toBe("4");
    height = 139;
    // 触发 characterData / childList 变化
    td.querySelector(".vxe-cell--label > span").textContent = "变化后的文本";
    await settle();
    expect(td.style.getPropertyValue("--tp-fill-lines")).toBe("6");
  });

  it("容器尺寸变化由 ResizeObserver 触发重新计算", async () => {
    const callbacks = [];
    class FakeResizeObserver {
      constructor(callback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const { wrapper } = await mountTable({
      props: { multilineEllipsis: true },
    });
    let height = 99;
    const fake = appendFakeTable(wrapper, [
      [{ classes: ["col--ellipsis"], height: () => height }],
    ]);
    await settle();
    expect(fake.tds[0].style.getPropertyValue("--tp-fill-lines")).toBe("4");
    height = 139;
    callbacks.forEach((callback) => callback([]));
    await settle();
    expect(fake.tds[0].style.getPropertyValue("--tp-fill-lines")).toBe("6");
  });
});
