// @vitest-environment jsdom
/**
 * tablePro 单选 / 多选 v-model（v-model:selected-rows / v-model:selected-row）集成测试
 *
 * 重点覆盖：
 *   1. 静态分页：切换当前页码、切换页大小后的选中恢复与模型保持；
 *   2. 跨页保留（checkboxConfig.reserve）下的多选累积；
 *   3. 数据对象被替换（远程刷新）后按键恢复；
 *   4. 虚拟滚动：模型指定未渲染行、滚动到该行后的 DOM 勾选态，以及滚动往返后保持；
 *   5. 外部清空 / 不存在的主键等边界。
 */
import { describe, it, expect, beforeAll } from "vitest";
import { h } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { VxeTable, VxeColumn, VxeColgroup, VxeGrid, VxeToolbar } from "vxe-table";
import {
  VxeButton,
  VxeButtonGroup,
  VxeTooltip,
  VxeModal,
  VxeInput,
  VxeCheckbox,
  VxeIcon,
} from "vxe-pc-ui";
import TablePro from "@/components/tablePro/index.vue";
import TableProTabPanel from "@/views/components/TableProTabPanel.vue";
import Pagination from "@/components/tablePro/pagination/Pagination.vue";

beforeAll(() => {
  global.ResizeObserver =
    global.ResizeObserver ||
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  global.IntersectionObserver =
    global.IntersectionObserver ||
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  window.matchMedia =
    window.matchMedia ||
    (() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

const PLUGINS = [
  ElementPlus,
  VxeTable,
  VxeColumn,
  VxeColgroup,
  VxeGrid,
  VxeToolbar,
  VxeButton,
  VxeButtonGroup,
  VxeTooltip,
  VxeModal,
  VxeInput,
  VxeCheckbox,
  VxeIcon,
];

const COLUMNS = [
  { type: "checkbox", width: 50 },
  { type: "radio", width: 50 },
  { field: "name", title: "姓名" },
];

const makeRows = (n) =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `name-${i + 1}` }));

const mountTable = async (props = {}) => {
  const wrapper = mount(TablePro, {
    props: {
      columns: COLUMNS,
      data: makeRows(3),
      pagination: false,
      showToolbar: false,
      ...props,
    },
    global: { plugins: PLUGINS },
  });
  await flushPromises();
  return wrapper;
};

/** 触发内部分页 change（等价于用户点击页码 / 切换页大小） */
const changePager = async (wrapper, partial) => {
  wrapper.findComponent(Pagination).vm.$emit("change", partial);
  await flushPromises();
};

/** 模拟父级 v-model 回写 */
const syncModel = async (wrapper, prop, value) => {
  await wrapper.setProps({ [prop]: value });
  await flushPromises();
};

/** 点击可视行的多选 / 单选框 */
const clickRowIcon = async (wrapper, rowIndex, kind = "checkbox") => {
  const row = wrapper.findAll("tr.vxe-body--row")[rowIndex];
  const selector = kind === "radio" ? ".vxe-radio--icon" : ".vxe-checkbox--icon";
  await row.find(selector).trigger("click");
  await flushPromises();
};

/** 表格记录（含未渲染的虚拟行） */
const checkboxIds = (wrapper) =>
  wrapper.vm.getCheckboxRecords().map((row) => row.id);
const radioId = (wrapper) => wrapper.vm.getRadioRecord()?.id ?? null;

/** 当前 DOM 中处于勾选态的行主键（虚拟滚动下仅可视行） */
const checkedDomRowIds = (wrapper) =>
  wrapper
    .findAll("tr.vxe-body--row")
    .filter((row) => row.find(".vxe-cell--checkbox.is--checked").exists())
    .map((row) => Number(row.attributes("rowid")));

const radioDomRowId = (wrapper) => {
  const row = wrapper
    .findAll("tr.vxe-body--row")
    .find((tr) => tr.find(".vxe-cell--radio.is--checked").exists());
  return row ? Number(row.attributes("rowid")) : null;
};

/** 等待虚拟滚动渲染批次落地（vxe 的渲染批次带定时器，给足余量避免并行跑测抖动） */
const settle = async () => {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, 40));
  await flushPromises();
};

const pagerProps = (currentPage, pageSize) => ({
  currentPage,
  pageSize,
  total: 0,
});

describe("tablePro v-model 选中值：静态分页", () => {
  it("切换页码：按绑定值在对应页恢复选中，模型不被组件改写", async () => {
    const wrapper = await mountTable({
      data: makeRows(6),
      pagination: true,
      pagerConfig: pagerProps(1, 2),
      selectionValueMode: "key",
      selectedRows: [3],
    });

    // 第 1 页（1、2）不含 3
    expect(checkboxIds(wrapper)).toEqual([]);

    await changePager(wrapper, pagerProps(2, 2));
    expect(checkboxIds(wrapper)).toEqual([3]);
    expect(wrapper.vm.selectedListIds).toEqual([3]);
    expect(checkedDomRowIds(wrapper)).toEqual([3]);

    // 第 3 页（5、6）：无匹配行，模型保持不变
    await changePager(wrapper, pagerProps(3, 2));
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(wrapper.emitted("update:selectedRows")).toBeFalsy();

    // 返回第 2 页再次恢复
    await changePager(wrapper, pagerProps(2, 2));
    expect(checkboxIds(wrapper)).toEqual([3]);

    wrapper.unmount();
  });

  it("切换页大小：同页内选中保持；缩小页大小回到第 1 页后仅显示当前页选中", async () => {
    const wrapper = await mountTable({
      data: makeRows(12),
      pagination: true,
      pagerConfig: pagerProps(2, 2),
      selectionValueMode: "key",
      selectedRows: [3],
    });
    // 第 2 页（3、4）选中 3
    expect(checkboxIds(wrapper)).toEqual([3]);

    // 页大小 2 → 5：回到第 1 页（1~5），3 仍在
    await changePager(wrapper, pagerProps(1, 5));
    expect(checkboxIds(wrapper)).toEqual([3]);
    expect(checkedDomRowIds(wrapper)).toEqual([3]);

    // 页大小 5 → 2：第 1 页（1、2）不含 3，模型仍保持 [3]
    await changePager(wrapper, pagerProps(1, 2));
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(wrapper.props("selectedRows")).toEqual([3]);
  });

  it("用户勾选 → v-model 回写 → 切换页码后回到原页仍保持", async () => {
    const wrapper = await mountTable({
      data: makeRows(6),
      pagination: true,
      pagerConfig: pagerProps(1, 2),
      selectionValueMode: "key",
      selectedRows: [],
    });

    await clickRowIcon(wrapper, 0);
    const emitted = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect(emitted).toEqual([1]);

    await syncModel(wrapper, "selectedRows", emitted);
    await changePager(wrapper, pagerProps(2, 2));
    // 第 2 页无选中，且组件不会反向清空模型
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(wrapper.emitted("update:selectedRows")).toHaveLength(1);

    await changePager(wrapper, pagerProps(1, 2));
    expect(checkboxIds(wrapper)).toEqual([1]);

    wrapper.unmount();
  });

  it("checkboxConfig.reserve：跨页勾选累积为完整模型（[1, 3]）", async () => {
    const wrapper = await mountTable({
      data: makeRows(6),
      pagination: true,
      pagerConfig: pagerProps(1, 2),
      checkboxConfig: { reserve: true },
      selectionValueMode: "key",
      selectedRows: [],
    });

    await clickRowIcon(wrapper, 0); // id 1
    await syncModel(wrapper, "selectedRows", [1]);

    await changePager(wrapper, pagerProps(2, 2));
    // reserve 下越页后已选行进入「保留记录」，组件收集的选中集合包含 id 1
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(wrapper.vm.selectedListIds).toEqual([1]);

    await clickRowIcon(wrapper, 0); // id 3
    const emitted = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect([...emitted].sort((a, b) => a - b)).toEqual([1, 3]);
    await syncModel(wrapper, "selectedRows", [1, 3]);

    await changePager(wrapper, pagerProps(1, 2));
    expect(checkedDomRowIds(wrapper)).toEqual([1]);
    expect(wrapper.vm.selectedListIds.slice().sort((a, b) => a - b)).toEqual([
      1, 3,
    ]);

    wrapper.unmount();
  });

  it("单选：切换页码时按绑定标识恢复当前页选中", async () => {
    const wrapper = await mountTable({
      data: makeRows(6),
      pagination: true,
      pagerConfig: pagerProps(1, 2),
      selectionValueMode: "key",
      selectedRow: 5,
    });

    expect(radioId(wrapper)).toBe(null);

    await changePager(wrapper, pagerProps(3, 2));
    expect(radioId(wrapper)).toBe(5);
    expect(radioDomRowId(wrapper)).toBe(5);

    // 第 1 页不含 5：不误选其它行
    await changePager(wrapper, pagerProps(1, 2));
    expect(radioId(wrapper)).toBe(null);
    expect(wrapper.emitted("update:selectedRow")).toBeFalsy();

    wrapper.unmount();
  });

  it("row 模式单选：绑定行对象回填，外部改写为另一行对象后同步切换", async () => {
    const rows = makeRows(3);
    const wrapper = await mountTable({ data: rows, selectedRow: rows[1] });
    expect(radioId(wrapper)).toBe(2);
    expect(radioDomRowId(wrapper)).toBe(2);

    await syncModel(wrapper, "selectedRow", rows[2]);
    expect(radioId(wrapper)).toBe(3);
    expect(radioDomRowId(wrapper)).toBe(3);

    wrapper.unmount();
  });

  it("数据对象被替换（远程刷新）后按 key 恢复，row 模式不依赖行引用", async () => {
    const firstRows = makeRows(3);
    const wrapper = await mountTable({
      data: firstRows,
      selectionValueMode: "row",
      selectedRows: [firstRows[1]],
    });
    expect(checkboxIds(wrapper)).toEqual([2]);

    // 同 id 的全新对象（模拟接口重新返回）
    await wrapper.setProps({ data: makeRows(3) });
    await flushPromises();
    await settle();
    expect(checkboxIds(wrapper)).toEqual([2]);
    expect(checkedDomRowIds(wrapper)).toEqual([2]);

    wrapper.unmount();
  });
});

describe("tablePro v-model 选中值：远程分页", () => {
  const serverRows = makeRows(36);
  const createRequestApi = (requested) => async ({ pageNum = 1, pageSize = 10 }) => {
    requested.push({ pageNum, pageSize });
    const start = (pageNum - 1) * pageSize;
    return {
      list: serverRows.slice(start, start + pageSize),
      total: serverRows.length,
    };
  };

  it("异步数据后到：首屏预置绑定值在对应页恢复选中，切换页码再次回填", async () => {
    const requested = [];
    const wrapper = await mountTable({
      data: undefined,
      requestApi: createRequestApi(requested),
      pagination: true,
      selectionValueMode: "key",
      selectedRows: [11], // 第 2 页首行
    });
    await settle();

    // 首屏第 1 页（1~10）不含 11
    expect(requested.at(-1)).toMatchObject({ pageNum: 1, pageSize: 10 });
    expect(checkboxIds(wrapper)).toEqual([]);

    await changePager(wrapper, { ...wrapper.vm.currentPager, currentPage: 2 });
    await settle();
    expect(requested.at(-1)).toMatchObject({ pageNum: 2, pageSize: 10 });
    expect(checkboxIds(wrapper)).toEqual([11]);

    await changePager(wrapper, { ...wrapper.vm.currentPager, currentPage: 1 });
    await settle();
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(wrapper.emitted("update:selectedRows")).toBeFalsy();

    wrapper.unmount();
  });

  it("远程模式切换页大小：同页内选中保持", async () => {
    const requested = [];
    const wrapper = await mountTable({
      data: undefined,
      requestApi: createRequestApi(requested),
      pagination: true,
      selectionValueMode: "key",
      selectedRows: [3],
    });
    await settle();
    expect(checkboxIds(wrapper)).toEqual([3]);

    await changePager(wrapper, { currentPage: 1, pageSize: 20, total: 36 });
    await settle();
    expect(requested.at(-1)).toMatchObject({ pageNum: 1, pageSize: 20 });
    expect(checkboxIds(wrapper)).toEqual([3]);

    wrapper.unmount();
  });

  it("远程模式用户勾选：抛出绑定值且切页后不回写清空", async () => {
    const requested = [];
    const wrapper = await mountTable({
      data: undefined,
      requestApi: createRequestApi(requested),
      pagination: true,
      selectionValueMode: "key",
      selectedRows: [],
    });
    await settle();

    await clickRowIcon(wrapper, 1); // id 2
    const emitted = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect(emitted).toEqual([2]);
    await syncModel(wrapper, "selectedRows", emitted);

    await changePager(wrapper, { ...wrapper.vm.currentPager, currentPage: 3 });
    await settle();
    expect(checkboxIds(wrapper)).toEqual([]);

    await changePager(wrapper, { ...wrapper.vm.currentPager, currentPage: 1 });
    await settle();
    expect(checkboxIds(wrapper)).toEqual([2]);
    expect(wrapper.emitted("update:selectedRows")).toHaveLength(1);

    wrapper.unmount();
  });
});

describe("tablePro v-model 选中值：虚拟滚动", () => {
  const virtualProps = (extra = {}) => ({
    data: makeRows(200),
    height: 400,
    virtualYConfig: { enabled: true, gt: 20 },
    pagination: false,
    selectionValueMode: "key",
    ...extra,
  });

  it("模型指定未渲染行：记录正确，滚动到该行后 DOM 勾选", async () => {
    const wrapper = await mountTable(virtualProps({ selectedRows: [150] }));

    // 虚拟化生效：渲染行远小于全量
    expect(wrapper.vm.getFullData()).toHaveLength(200);
    expect(wrapper.findAll("tr.vxe-body--row").length).toBeLessThan(50);
    expect(checkboxIds(wrapper)).toEqual([150]);

    const row150 = wrapper.vm.getFullData().find((row) => row.id === 150);
    wrapper.vm.scrollToRow(row150);
    await settle();

    expect(checkedDomRowIds(wrapper)).toEqual([150]);

    wrapper.unmount();
  });

  it("row 模式：绑定行对象回填未渲染行，滚动后 DOM 勾选", async () => {
    const rows = makeRows(200);
    const wrapper = await mountTable({
      data: rows,
      height: 400,
      virtualYConfig: { enabled: true, gt: 20 },
      pagination: false,
      selectedRows: [rows[149]], // row 模式：直接绑定行对象
    });
    expect(checkboxIds(wrapper)).toEqual([150]);

    const row150 = wrapper.vm.getFullData().find((row) => row.id === 150);
    wrapper.vm.scrollToRow(row150);
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([150]);

    wrapper.unmount();
  });

  it("点击可视行勾选，滚动到远处再返回后选中保持", async () => {
    const wrapper = await mountTable(virtualProps());

    await clickRowIcon(wrapper, 0); // id 1
    expect(wrapper.emitted("update:selectedRows").at(-1)[0]).toEqual([1]);
    await syncModel(wrapper, "selectedRows", [1]);

    const fullData = wrapper.vm.getFullData();
    wrapper.vm.scrollToRow(fullData[179]);
    await settle();
    expect(checkboxIds(wrapper)).toEqual([1]);
    expect(checkedDomRowIds(wrapper)).not.toContain(1); // 已滚出可视区

    wrapper.vm.scrollToRow(fullData[0]);
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([1]);

    wrapper.unmount();
  });

  it("虚拟滚动下的单选：按标识回填并在滚动后正确显示", async () => {
    const wrapper = await mountTable(virtualProps({ selectedRow: 120 }));

    expect(radioId(wrapper)).toBe(120);

    const row120 = wrapper.vm.getFullData().find((row) => row.id === 120);
    wrapper.vm.scrollToRow(row120);
    await settle();
    expect(radioDomRowId(wrapper)).toBe(120);

    wrapper.vm.scrollToRow(wrapper.vm.getFullData()[0]);
    await settle();
    expect(radioDomRowId(wrapper)).toBe(null);

    wrapper.unmount();
  });

  it("虚拟滚动 row 模式单选：绑定行对象回填未渲染行，清空后取消选中", async () => {
    const rows = makeRows(200);
    const wrapper = await mountTable({
      data: rows,
      height: 400,
      virtualYConfig: { enabled: true, gt: 20 },
      pagination: false,
      selectedRow: rows[119], // row 模式：直接绑定行对象
    });
    expect(radioId(wrapper)).toBe(120);

    const row120 = wrapper.vm.getFullData().find((row) => row.id === 120);
    wrapper.vm.scrollToRow(row120);
    await settle();
    expect(radioDomRowId(wrapper)).toBe(120);

    await syncModel(wrapper, "selectedRow", null);
    expect(radioId(wrapper)).toBe(null);
    expect(radioDomRowId(wrapper)).toBe(null);

    wrapper.unmount();
  });

  it("虚拟滚动 + 分页：切换页码后按绑定值恢复当前页选中", async () => {
    const wrapper = await mountTable({
      data: makeRows(120),
      height: 400,
      virtualYConfig: { enabled: true, gt: 20 },
      pagination: true,
      pagerConfig: pagerProps(1, 50),
      selectionValueMode: "key",
      selectedRows: [60],
    });
    // 第 1 页（1~50）不含 60
    expect(checkboxIds(wrapper)).toEqual([]);

    await changePager(wrapper, pagerProps(2, 50));
    expect(checkboxIds(wrapper)).toEqual([60]);

    const row60 = wrapper.vm.getFullData().find((row) => row.id === 60);
    wrapper.vm.scrollToRow(row60);
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([60]);

    wrapper.unmount();
  });

  it("边界：绑定值含不存在的主键时无选中、无报错、不回写", async () => {
    const wrapper = await mountTable(virtualProps({ selectedRows: [9999] }));

    expect(checkboxIds(wrapper)).toEqual([]);
    expect(checkedDomRowIds(wrapper)).toEqual([]);
    expect(wrapper.emitted("update:selectedRows")).toBeFalsy();

    wrapper.unmount();
  });

  it("边界：外部清空绑定值后取消全部勾选", async () => {
    const wrapper = await mountTable(virtualProps({ selectedRows: [2, 4] }));
    expect(checkboxIds(wrapper)).toEqual([2, 4]);

    await syncModel(wrapper, "selectedRows", []);
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(checkedDomRowIds(wrapper)).toEqual([]);

    wrapper.unmount();
  });

  it("实例方法 clearSelection：同步清空表格勾选 / 单选与绑定值", async () => {
    const wrapper = await mountTable({
      selectionValueMode: "key",
      selectedRows: [1, 3],
      selectedRow: 2,
    });
    expect(checkboxIds(wrapper)).toEqual([1, 3]);
    expect(radioId(wrapper)).toBe(2);

    wrapper.vm.clearSelection();
    await flushPromises();

    expect(checkboxIds(wrapper)).toEqual([]);
    expect(checkedDomRowIds(wrapper)).toEqual([]);
    expect(radioId(wrapper)).toBe(null);
    expect(wrapper.emitted("update:selectedRows").at(-1)[0]).toEqual([]);
    expect(wrapper.emitted("update:selectedRow").at(-1)[0]).toBe(null);

    wrapper.unmount();
  });
});

describe("tablePro 选中值：临时新增行", () => {
  it("key 模式：临时行勾选后绑定值含临时标识，外部回写与数据重载后仍保持选中", async () => {
    const wrapper = await mountTable({
      selectionValueMode: "key",
      rowConfig: { keyField: "id" },
    });
    await wrapper.vm.insertRow({ name: "临时行" });
    await settle();

    await clickRowIcon(wrapper, 0); // insertRow 插入在顶部
    const emitted = wrapper.emitted("update:selectedRows").at(-1)[0];
    const tempId = emitted[0];
    expect(typeof tempId).toBe("string");
    expect(tempId.startsWith("row_")).toBe(true);
    expect(checkboxIds(wrapper)).toEqual([tempId]);

    // 父级清空后再回写同一临时标识：按标识恢复选中
    await syncModel(wrapper, "selectedRows", []);
    expect(checkboxIds(wrapper)).toEqual([]);
    await syncModel(wrapper, "selectedRows", [tempId]);
    expect(checkboxIds(wrapper)).toEqual([tempId]);

    // 数据重载（临时行被重新插入）后仍按临时标识恢复
    await wrapper.setProps({ data: makeRows(3) });
    await settle();
    expect(checkboxIds(wrapper)).toEqual([tempId]);

    wrapper.unmount();
  });

  it("row 模式：临时行勾选后绑定值为行对象", async () => {
    const wrapper = await mountTable({});
    await wrapper.vm.insertRow({ id: 99, name: "临时行-R" });
    await settle();

    await clickRowIcon(wrapper, 0);
    const emitted = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect(emitted).toHaveLength(1);
    expect(emitted[0].id).toBe(99);
    expect(emitted[0].name).toBe("临时行-R");

    wrapper.unmount();
  });
});

describe("tablePro 选中值：实例暴露", () => {
  it("selectedRowsValue / selectedRowValue 与绑定值同步，key / row 模式取值一致", async () => {
    const rows = makeRows(3);
    const keyed = await mountTable({
      selectionValueMode: "key",
      selectedRows: [1],
      selectedRow: 2,
    });
    expect(keyed.vm.selectedRowsValue).toEqual([1]);
    expect(keyed.vm.selectedRowValue).toBe(2);

    await syncModel(keyed, "selectedRows", [1, 3]);
    await syncModel(keyed, "selectedRow", 3);
    expect(keyed.vm.selectedRowsValue).toEqual([1, 3]);
    expect(keyed.vm.selectedRowValue).toBe(3);
    keyed.unmount();

    // row 模式：暴露的即为行对象（表格内部行，按字段取值；与父级原始对象按主键对应）
    const rowMode = await mountTable({
      data: rows,
      selectedRows: [rows[0]],
      selectedRow: rows[1],
    });
    expect(rowMode.vm.selectedRowsValue.map((row) => row.id)).toEqual([1]);
    expect(rowMode.vm.selectedRowsValue[0].name).toBe("name-1");
    expect(rowMode.vm.selectedRowValue.id).toBe(2);
    expect(rowMode.vm.selectedRowValue.name).toBe("name-2");
    rowMode.unmount();
  });
});

describe("tablePro 选中值：toolbarButtons 插槽透出", () => {
  it("插槽可读取 selectedRowsValue / selectedRowValue，并随绑定值更新", async () => {
    const wrapper = mount(TablePro, {
      props: {
        columns: COLUMNS,
        data: makeRows(3),
        pagination: false,
        showToolbar: true,
        selectionValueMode: "key",
        selectedRows: [1],
        selectedRow: 2,
      },
      slots: {
        toolbarButtons: (scope) =>
          h(
            "span",
            { class: "slot-probe" },
            `${JSON.stringify(scope.selectedRowsValue)}|${scope.selectedRowValue}`,
          ),
      },
      global: { plugins: PLUGINS },
    });
    await flushPromises();

    expect(wrapper.find(".slot-probe").text()).toBe("[1]|2");

    // 父级改写绑定值后，插槽内取值同步刷新
    await wrapper.setProps({ selectedRows: [1, 2] });
    await flushPromises();
    expect(wrapper.find(".slot-probe").text()).toBe("[1,2]|2");

    wrapper.unmount();
  });
});

describe("tablePro 选中值：多页签（同一实例切换参数）", () => {
  it("每页签独立绑定值：切页签互不污染，切回自动恢复", async () => {
    const rowsB = Array.from({ length: 3 }, (_, i) => ({
      id: 101 + i,
      name: `B-${101 + i}`,
    }));
    const rowsByTab = { A: makeRows(3), B: rowsB };
    const selections = { A: [], B: [] };
    const wrapper = await mountTable({
      selectionValueMode: "key",
      data: rowsByTab.A,
      selectedRows: selections.A,
    });

    await clickRowIcon(wrapper, 0);
    await clickRowIcon(wrapper, 1);
    selections.A = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect(selections.A).toEqual([1, 2]);
    await syncModel(wrapper, "selectedRows", selections.A);

    // 切到 B：实例不变，仅切换 data 与绑定值
    await syncModel(wrapper, "data", rowsByTab.B);
    await syncModel(wrapper, "selectedRows", selections.B);
    await settle();
    expect(checkboxIds(wrapper)).toEqual([]);
    expect(checkedDomRowIds(wrapper)).toEqual([]);
    const emitsBefore = wrapper.emitted("update:selectedRows").length;

    // 在 B 勾选：只抛出 B 的标识
    await clickRowIcon(wrapper, 0);
    selections.B = wrapper.emitted("update:selectedRows").at(-1)[0];
    expect(selections.B).toEqual([101]);
    expect(wrapper.emitted("update:selectedRows").length).toBe(emitsBefore + 1);

    // 切回 A：按 A 的绑定值自动恢复
    await syncModel(wrapper, "data", rowsByTab.A);
    await syncModel(wrapper, "selectedRows", selections.A);
    await settle();
    expect(checkboxIds(wrapper)).toEqual([1, 2]);
    expect(checkedDomRowIds(wrapper)).toEqual([1, 2]);

    // 仅收集非空页签：{ A: [1,2], B: [101] }
    expect(
      Object.fromEntries(
        Object.entries(selections).filter(([, value]) => value.length),
      ),
    ).toEqual({ A: [1, 2], B: [101] });

    wrapper.unmount();
  });

  it("共用同一绑定值时新页签会按同主键回填（因此切页签必须切换绑定值）", async () => {
    const rowsByTab = { A: makeRows(3), B: makeRows(3) }; // 两页签主键相同
    const wrapper = await mountTable({
      selectionValueMode: "key",
      data: rowsByTab.A,
      selectedRows: [],
    });

    await clickRowIcon(wrapper, 0);
    await clickRowIcon(wrapper, 1);
    await syncModel(wrapper, "selectedRows", [1, 2]);

    // 只换数据、不换绑定值：B 会按 [1,2] 回填同主键行
    await syncModel(wrapper, "data", rowsByTab.B);
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([1, 2]);

    // 在 B 继续勾选会把上一个页签的选中一起抛出（受控语义，非组件串数据）
    await clickRowIcon(wrapper, 2);
    expect(wrapper.emitted("update:selectedRows").at(-1)[0]).toEqual([1, 2, 3]);

    wrapper.unmount();
  });
});

describe("tablePro 选中值：子组件封装透传", () => {
  it("props 下发选中值、勾选上抛事件、ref 暴露 clearSelection", async () => {
    const wrapper = mount(TableProTabPanel, {
      props: {
        columns: COLUMNS,
        data: makeRows(3),
        selectedRows: [1],
      },
      global: { plugins: PLUGINS },
    });
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([1]);

    // 子组件内勾选：事件原样上抛
    await clickRowIcon(wrapper, 2);
    expect(wrapper.emitted("update:selectedRows").at(-1)[0]).toEqual([1, 3]);

    // 父组件改写 props：子表格同步
    await wrapper.setProps({ selectedRows: [2, 3] });
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([2, 3]);

    // 父组件通过 ref 调子组件暴露方法：清空选中并上抛
    wrapper.vm.clearSelection();
    await settle();
    expect(checkedDomRowIds(wrapper)).toEqual([]);
    expect(wrapper.emitted("update:selectedRows").at(-1)[0]).toEqual([]);

    wrapper.unmount();
  });
});
