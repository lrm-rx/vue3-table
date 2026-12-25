// @vitest-environment jsdom
/**
 * 真实 vxe-grid + 真实 Element Plus 的编辑选项端到端测试（jsdom）：
 * 覆盖「点击单元格 → 真实下拉/单选/多选控件渲染 → 用户选择 → 写回 row / 事件 / 回显」。
 * 与 TablePro.test.js 的桩测试互补：此处不 stub vxe-grid 与 ElementPlus 组件。
 */
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { nextTick, reactive } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const settle = async (ms = 40) => {
  await flushPromises();
  await nextTick();
  if (ms) await wait(ms);
  await flushPromises();
  await nextTick();
};

/** 轮询等待条件成立（返回 truthy 值即结束）；用于等待真实组件异步渲染/提交 */
const waitUntil = async (fn, timeout = 2500, interval = 30) => {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeout) {
    last = await fn();
    if (last) return last;
    await settle(interval);
  }
  throw new Error(`waitUntil timeout: last=${JSON.stringify(last)}`);
};

beforeAll(() => {
  if (!global.ResizeObserver) {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!global.requestAnimationFrame) {
    global.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    global.cancelAnimationFrame = (id) => clearTimeout(id);
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
});

const wrappers = [];

afterEach(async () => {
  while (wrappers.length) {
    const wrapper = wrappers.pop();
    try {
      wrapper.unmount();
    } catch {
      /* ignore */
    }
  }
  document.body.innerHTML = "";
  await flushPromises();
});

/**
 * 挂载真实 TablePro（真实 vxe-grid）。静态数据 + 不分页 + 不显示工具栏，
 * 便于用 document 查询真实的表格单元格与浮层。
 */
const mountRealTable = async ({
  columns,
  data,
  editOptions,
  editOptionKeys,
  editable = true,
  extraProps = {},
}) => {
  let changed = false;
  const wrapper = mount(TablePro, {
    attachTo: document.body,
    props: {
      columns,
      data,
      ...(editOptions !== undefined ? { editOptions } : {}),
      ...(editOptionKeys !== undefined ? { editOptionKeys } : {}),
      editable,
      pagination: false,
      showToolbar: false,
      autoColumnWidth: false,
      columnMinWidth: 180,
      defaultColumnConfig: { minWidth: 180 },
      height: 320,
      cellChanged: false,
      "onUpdate:cellChanged": (v) => {
        changed = v;
        wrapper.setProps({ cellChanged: v });
      },
      ...extraProps,
    },
    global: {
      plugins: [{ install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  await settle(80);
  return { wrapper, getChanged: () => changed };
};

const bodyRows = () =>
  [...document.querySelectorAll(".vxe-table--body .vxe-body--row")];

const cellAt = (rowIndex, columnIndex) => {
  const rows = bodyRows();
  const cells = rows[rowIndex]
    ? [...rows[rowIndex].querySelectorAll("td.vxe-body--column")]
    : [];
  return cells[columnIndex];
};

const cellText = (rowIndex, columnIndex) =>
  (cellAt(rowIndex, columnIndex)?.textContent || "").trim();

/** 点击某个数据单元格（vxe 点击进入编辑态 / 触发原生的点击逻辑） */
const clickCell = async (rowIndex, columnIndex) => {
  const cell = cellAt(rowIndex, columnIndex);
  expect(cell, `row ${rowIndex} col ${columnIndex} cell exists`).toBeTruthy();
  cell.click();
  await settle(80);
};

/** 当前页面所有 ElSelect 下拉项（已被卸载的组件 popper 会随 unmount 移除） */
const selectDropdownItems = () =>
  [...document.querySelectorAll(".el-select-dropdown__item")];

/** 等待当前下拉项文本与期望列表完全一致 */
const waitForSelectOptions = (expected) =>
  waitUntil(() => {
    const texts = selectDropdownItems().map((el) => el.textContent.trim());
    return texts.length === expected.length &&
      expected.every((label, i) => texts[i] === label)
      ? texts
      : null;
  });

/** 点击下拉中的某一项（按展示文本精确匹配） */
const clickSelectOption = async (label) => {
  for (let i = 0; i < 12; i += 1) {
    await settle(20);
    const item = selectDropdownItems().find(
      (el) => (el.textContent || "").trim() === label,
    );
    if (item) {
      item.click();
      await settle(80);
      return;
    }
  }
  const seen = selectDropdownItems().map((el) => (el.textContent || "").trim());
  throw new Error(`未找到下拉选项「${label}」，当前选项：${JSON.stringify(seen)}`);
};

/** 关闭当前编辑态（真实 vxe-grid 的 clearEdit），触发 tablePro 的写回逻辑 */
const closeEdit = async (wrapper) => {
  const result = wrapper.vm.gridRef.clearEdit?.();
  if (result && typeof result.then === "function") await result;
  await settle(60);
};

const editChangeEvents = (wrapper) =>
  wrapper.emitted("cell-edit-change") || [];

describe("真实 vxe-grid + Element Plus：编辑选项端到端", () => {
  it("ElSelect 字符串选项：打开下拉、选择、写回 row 并触发 cell-edit-change / cellChanged", async () => {
    const rows = [{ id: 1, name: "张三", dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        { field: "name", title: "姓名" },
        { field: "dept", title: "部门", editRender: { name: "ElSelect" } },
      ],
      data: rows,
      editOptions: { dept: ["研发部", "产品部", "设计部"] },
    });

    // 非编辑态：按字符串选项回显（值 = label）
    expect(cellText(0, 1)).toBe("研发部");
    expect(editChangeEvents(wrapper)).toHaveLength(0);

    // 点击部门单元格 → 真实 ElSelect 渲染 + 自动展开真实下拉
    await clickCell(0, 1);
    await waitForSelectOptions(["研发部", "产品部", "设计部"]);
    expect(document.querySelectorAll(".el-select__wrapper")).toHaveLength(1);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "研发部",
      "产品部",
      "设计部",
    ]);

    // 选择「产品部」：编辑中即时脏态翻 true；尚未关闭编辑态，row 仍为旧值
    await clickSelectOption("产品部");
    expect(getChanged()).toBe(true);
    expect(rows[0].dept).toBe("研发部");
    expect(editChangeEvents(wrapper)).toHaveLength(0);

    // 关闭编辑态 → 写回 row + 发出 cell-edit-change（value / cellValue）
    await closeEdit(wrapper);
    expect(rows[0].dept).toBe("产品部");
    expect(getChanged()).toBe(true);
    const events = editChangeEvents(wrapper);
    expect(events).toHaveLength(1);
    expect(events[0][0]).toMatchObject({
      field: "dept",
      value: "产品部",
      cellValue: "研发部",
    });
    // 非编辑态回显新值 + 编辑控件已销毁
    expect(cellText(0, 1)).toBe("产品部");
    expect(document.querySelectorAll(".el-select__wrapper")).toHaveLength(0);
    expect(wrapper.vm.getFullData()[0].dept).toBe("产品部");
  });

  it("ElSelect 再次选择相同值：不翻脏、不发 cell-edit-change", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [{ field: "dept", title: "部门", editRender: { name: "ElSelect" } }],
      data: rows,
      editOptions: { dept: ["研发部", "产品部"] },
    });

    await clickCell(0, 0);
    await settle(40);
    // 下拉中存在当前值「研发部」，点击它
    await clickSelectOption("研发部");
    expect(getChanged()).toBe(false);
    expect(rows[0].dept).toBe("研发部");

    await closeEdit(wrapper);
    expect(editChangeEvents(wrapper)).toHaveLength(0);
    expect(getChanged()).toBe(false);
    expect(rows[0].dept).toBe("研发部");
  });

  it("ElSelect + editOptionKeys 自定义字段：非编辑态显示映射 label，选择后写回原始 value", async () => {
    const rows = [{ id: 1, role: "admin" }];
    const { wrapper } = await mountRealTable({
      columns: [{ field: "role", title: "角色", editRender: { name: "ElSelect" } }],
      data: rows,
      editOptions: {
        role: [
          { name: "管理员", code: "admin" },
          { name: "访客", code: "viewer" },
        ],
      },
      editOptionKeys: { label: "name", value: "code" },
    });

    // 非编辑态 label 回退使用表级字段映射
    expect(cellText(0, 0)).toBe("管理员");

    await clickCell(0, 0);
    await waitForSelectOptions(["管理员", "访客"]);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "管理员",
      "访客",
    ]);

    await clickSelectOption("访客");
    await closeEdit(wrapper);
    expect(rows[0].role).toBe("viewer");
    expect(cellText(0, 0)).toBe("访客");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "role",
      value: "viewer",
      cellValue: "admin",
    });
  });

  it("ElSelect 多选（字符串选项）：勾选多个选项后写回数组，并按数组回显 label", async () => {
    const rows = [{ id: 1, skills: ["前端"] }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: {
            name: "ElSelect",
            props: { multiple: true, collapseTags: true },
          },
        },
      ],
      data: rows,
      editOptions: { skills: ["前端", "后端", "测试"] },
    });

    // 非编辑态数组回显：每个值映射成一个 span（文本连续）
    expect(cellText(0, 0)).toBe("前端");

    await clickCell(0, 0);
    await settle(60);
    await clickSelectOption("测试");
    // 多选下点击选项后下拉保持打开，继续勾选第二个
    await clickSelectOption("后端");
    expect(getChanged()).toBe(true);
    expect(rows[0].skills).toEqual(["前端"]);

    await closeEdit(wrapper);
    expect(rows[0].skills).toEqual(["前端", "测试", "后端"]);
    const event = editChangeEvents(wrapper)[0][0];
    expect(event.field).toBe("skills");
    expect(event.value).toEqual(["前端", "测试", "后端"]);
    expect(event.cellValue).toEqual(["前端"]);
    // 非编辑态回显全部已选 label
    const text = cellText(0, 0);
    expect(text).toContain("前端");
    expect(text).toContain("测试");
    expect(text).toContain("后端");
  });

  it("ElRadio 字符串选项：真实单选组渲染、点击切换并写回", async () => {
    const rows = [{ id: 1, role: "管理员" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [{ field: "role", title: "角色", editRender: { name: "ElRadio" } }],
      data: rows,
      editOptions: { role: ["管理员", "访客", "编辑"] },
    });
    expect(cellText(0, 0)).toBe("管理员");

    await clickCell(0, 0);
    const radios = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-radio")];
      return els.length === 3 ? els : null;
    });
    expect(radios.map((el) => el.textContent.trim())).toEqual([
      "管理员",
      "访客",
      "编辑",
    ]);
    // 初始值对应的单选项为选中态
    expect(radios[0].classList.contains("is-checked")).toBe(true);

    radios[1].querySelector("input").click();
    await settle(60);
    expect(getChanged()).toBe(true);
    expect(rows[0].role).toBe("管理员");

    await closeEdit(wrapper);
    expect(rows[0].role).toBe("访客");
    expect(cellText(0, 0)).toBe("访客");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "role",
      value: "访客",
      cellValue: "管理员",
    });
  });

  it("ElRadioButton 字符串选项：按钮式单选组渲染、点击切换并写回", async () => {
    const rows = [{ id: 1, level: "初级" }];
    const { wrapper } = await mountRealTable({
      columns: [
        { field: "level", title: "级别", editRender: { name: "ElRadioButton" } },
      ],
      data: rows,
      editOptions: { level: ["初级", "中级", "高级"] },
    });
    expect(cellText(0, 0)).toBe("初级");

    await clickCell(0, 0);
    const buttons = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-radio-button")];
      return els.length === 3 ? els : null;
    });
    expect(buttons.map((el) => el.textContent.trim())).toEqual([
      "初级",
      "中级",
      "高级",
    ]);
    expect(buttons[0].classList.contains("is-active")).toBe(true);

    buttons[2].querySelector("input").click();
    await settle(60);
    await closeEdit(wrapper);
    expect(rows[0].level).toBe("高级");
    expect(cellText(0, 0)).toBe("高级");
  });

  it("ElCheckbox 字符串选项（多选）：勾选后写回数组，并按数组回显 label", async () => {
    const rows = [{ id: 1, tags: ["前端"] }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [{ field: "tags", title: "技能", editRender: { name: "ElCheckbox" } }],
      data: rows,
      editOptions: { tags: ["前端", "测试", "运维"] },
    });
    expect(cellText(0, 0)).toBe("前端");

    await clickCell(0, 0);
    const checkboxes = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-checkbox")];
      return els.length === 3 ? els : null;
    });
    expect(checkboxes.map((el) => el.textContent.trim())).toEqual([
      "前端",
      "测试",
      "运维",
    ]);
    expect(checkboxes[0].classList.contains("is-checked")).toBe(true);

    checkboxes[1].querySelector("input").click();
    await settle(60);
    expect(checkboxes[1].classList.contains("is-checked")).toBe(true);
    expect(getChanged()).toBe(true);
    expect(rows[0].tags).toEqual(["前端"]);

    await closeEdit(wrapper);
    expect(rows[0].tags).toEqual(["前端", "测试"]);
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "tags",
      value: ["前端", "测试"],
      cellValue: ["前端"],
    });
    const text = cellText(0, 0);
    expect(text).toContain("前端");
    expect(text).toContain("测试");
    expect(text).not.toContain("运维");
  });

  it("ElCheckboxButton 字符串选项：按钮式多选组渲染、点击勾选并写回", async () => {
    const rows = [{ id: 1, tags: ["A"] }];
    const { wrapper } = await mountRealTable({
      columns: [
        { field: "tags", title: "标签", editRender: { name: "ElCheckboxButton" } },
      ],
      data: rows,
      editOptions: { tags: ["A", "B", "C"] },
    });
    expect(cellText(0, 0)).toBe("A");

    await clickCell(0, 0);
    const buttons = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-checkbox-button")];
      return els.length === 3 ? els : null;
    });
    expect(buttons.map((el) => el.textContent.trim())).toEqual(["A", "B", "C"]);
    expect(buttons[0].classList.contains("is-checked")).toBe(true);

    buttons[1].querySelector("input").click();
    await settle(60);
    await closeEdit(wrapper);
    expect(rows[0].tags).toEqual(["A", "B"]);
    const text = cellText(0, 0);
    expect(text).toContain("A");
    expect(text).toContain("B");
  });

  it("ElCheckbox 对象值选项：按内容深度比较回显、勾选后写回对象数组", async () => {
    const rows = [{ id: 1, tags: [{ id: "dev" }] }];
    const { wrapper } = await mountRealTable({
      columns: [{ field: "tags", title: "部门", editRender: { name: "ElCheckbox" } }],
      data: rows,
      editOptions: {
        tags: [
          { label: "研发部", value: { id: "dev" } },
          { label: "产品部", value: { id: "product" } },
        ],
      },
    });
    // 非编辑态：不同引用的同内容对象值命中选项 → 显示「研发部」（而非 [object Object]）
    expect(cellText(0, 0)).toBe("研发部");

    await clickCell(0, 0);
    const checkboxes = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-checkbox")];
      return els.length === 2 ? els : null;
    });
    expect(checkboxes[0].classList.contains("is-checked")).toBe(true);
    expect(checkboxes[1].classList.contains("is-checked")).toBe(false);

    checkboxes[1].querySelector("input").click();
    await settle(60);
    await closeEdit(wrapper);
    expect(rows[0].tags).toEqual([{ id: "dev" }, { id: "product" }]);
    const text = cellText(0, 0);
    expect(text).toContain("研发部");
    expect(text).toContain("产品部");
  });

  it("alwaysEdit + ElSelect 字符串选项：无需点击即渲染下拉，选择后经 blur 写回 row", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "dept",
          title: "部门",
          editRender: { name: "ElSelect", props: { placeholder: "请选择部门" } },
          alwaysEdit: true,
        },
      ],
      data: rows,
      editOptions: { dept: ["研发部", "产品部"] },
    });

    // 常驻：未点击单元格时已有真实 ElSelect
    const wrapperEl = document.querySelector(".el-select__wrapper");
    expect(wrapperEl).toBeTruthy();
    expect(wrapperEl.textContent).toContain("研发部");
    expect(cellAt(0, 0).className).not.toContain("vxe-cell--edit");

    wrapperEl.click();
    await waitForSelectOptions(["研发部", "产品部"]);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "研发部",
      "产品部",
    ]);
    await clickSelectOption("产品部");
    expect(getChanged()).toBe(true);
    expect(rows[0].dept).toBe("研发部");

    // 触发 ElSelect 的 blur 事件 → 常驻编辑器挂载的 onBlur 立即落盘
    const select = wrapper.findComponent({ name: "ElSelect" });
    select.vm.$emit("blur", new FocusEvent("blur"));
    await settle(60);
    expect(rows[0].dept).toBe("产品部");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "dept",
      value: "产品部",
      cellValue: "研发部",
    });
    const text = cellText(0, 0);
    expect(text).toContain("产品部");
  });

  it("alwaysEdit + ElCheckbox 字符串选项：勾选后经防抖写回数组", async () => {
    const rows = [{ id: 1, tags: ["前端"] }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        { field: "tags", title: "技能", editRender: { name: "ElCheckbox" }, alwaysEdit: true },
      ],
      data: rows,
      editOptions: { tags: ["前端", "测试"] },
    });

    const checkboxes = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-checkbox")];
      return els.length === 2 ? els : null;
    });
    expect(checkboxes[0].classList.contains("is-checked")).toBe(true);

    checkboxes[1].querySelector("input").click();
    await settle(60);
    expect(getChanged()).toBe(true);
    // 防抖窗口内 row 尚未写回
    expect(rows[0].tags).toEqual(["前端"]);

    // 等过 300ms 防抖 → 写回 row（轮询等待，避免固定延时在慢环境抖动）
    await waitUntil(() => rows[0].tags.length === 2);
    expect(rows[0].tags).toEqual(["前端", "测试"]);
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "tags",
      value: ["前端", "测试"],
      cellValue: ["前端"],
    });
  });

  it("editable=false：不渲染编辑控件，多选数组仍按字符串选项回显 label", async () => {
    const rows = [{ id: 1, skills: ["前端", "测试"] }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: { name: "ElSelect", props: { multiple: true } },
        },
      ],
      data: rows,
      editable: false,
      editOptions: { skills: ["前端", "后端", "测试"] },
    });

    const text = cellText(0, 0);
    expect(text).toContain("前端");
    expect(text).toContain("测试");
    expect(text).not.toContain("后端");
    expect(document.querySelector(".el-select")).toBeNull();

    // 点击也不进入编辑态（权限控制）
    await clickCell(0, 0);
    expect(document.querySelector(".el-select")).toBeNull();
    expect(editChangeEvents(wrapper)).toHaveLength(0);
  });

  it("editOptions 响应式：已打开的下拉随响应式数组原地 push 即时更新；替换 prop 后重建列", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const editOptions = reactive({ dept: ["研发部", "产品部"] });
    const { wrapper } = await mountRealTable({
      columns: [
        { field: "dept", title: "部门", editRender: { name: "ElSelect" } },
      ],
      data: rows,
      editOptions,
    });

    await clickCell(0, 0);
    await waitForSelectOptions(["研发部", "产品部"]);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "研发部",
      "产品部",
    ]);

    // 原地 push 响应式选项数组：真实编辑单元格的下拉选项即时新增
    editOptions.dept.push("设计部");
    await waitForSelectOptions(["研发部", "产品部", "设计部"]);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "研发部",
      "产品部",
      "设计部",
    ]);

    // 整体替换 prop：列配置重建后，重新打开的选项为最新值
    await closeEdit(wrapper);
    await wrapper.setProps({ editOptions: { dept: ["新部门", "另一部门"] } });
    await settle(80);
    await clickCell(0, 0);
    await waitForSelectOptions(["新部门", "另一部门"]);
    expect(selectDropdownItems().map((el) => el.textContent.trim())).toEqual([
      "新部门",
      "另一部门",
    ]);
  });

  it("ElSelect 多选对象值 + valueKey：非编辑态深度比较回显，勾选后写回对象数组", async () => {
    const rows = [{ id: 1, skills: [{ id: "dev" }] }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: {
            name: "ElSelect",
            props: { multiple: true, valueKey: "id" },
          },
        },
      ],
      data: rows,
      editOptions: {
        skills: [
          { label: "研发部", value: { id: "dev" } },
          { label: "产品部", value: { id: "product" } },
        ],
      },
    });

    // 非编辑态：对象值（新引用、同内容）命中选项 label
    expect(cellText(0, 0)).toBe("研发部");

    await clickCell(0, 0);
    await waitUntil(() => {
      const el = document.querySelector(".el-select__wrapper");
      return el && el.textContent.includes("研发部") ? true : null;
    });
    // ElSelect 的对象值按 valueKey 匹配，选中项标签展示 label
    expect(document.querySelector(".el-select__wrapper").textContent).toContain(
      "研发部",
    );

    await clickSelectOption("产品部");
    expect(rows[0].skills).toEqual([{ id: "dev" }]);

    await closeEdit(wrapper);
    expect(rows[0].skills).toEqual([{ id: "dev" }, { id: "product" }]);
    const text = cellText(0, 0);
    expect(text).toContain("研发部");
    expect(text).toContain("产品部");
  });

  it("editRender.props.options + 列级 fieldNames：ElRadio 自定义字段真实渲染，disabled 选项不可选", async () => {
    const rows = [{ id: 1, role: "a" }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "role",
          title: "角色",
          editRender: {
            name: "ElRadio",
            // 列级字段映射（含自定义 disabled 键名）
            fieldNames: { label: "name", value: "code", disabled: "off" },
            // 选项数组也可通过 editRender.props.options 提供（无需 editOptions prop）
            props: {
              options: [
                { name: "甲", code: "a" },
                { name: "乙", code: "b", off: true },
                { name: "丙", code: "c" },
              ],
            },
          },
        },
      ],
      data: rows,
    });

    // 非编辑态：使用 props.options + fieldNames 映射的 label 回显
    expect(cellText(0, 0)).toBe("甲");

    await clickCell(0, 0);
    const radios = await waitUntil(() => {
      const els = [...document.querySelectorAll(".el-radio")];
      return els.length === 3 ? els : null;
    });
    expect(radios.map((el) => el.textContent.trim())).toEqual(["甲", "乙", "丙"]);
    // 自定义 disabled 字段映射到真实单选项的禁用态
    expect(radios[1].classList.contains("is-disabled")).toBe(true);

    // 点击禁用项不生效
    radios[1].querySelector("input").click();
    await settle(40);
    expect(wrapper.vm.cellChanged).toBe(false);

    // 点击可用项 → 写回原始 value
    radios[2].querySelector("input").click();
    await settle(60);
    await closeEdit(wrapper);
    expect(rows[0].role).toBe("c");
    expect(cellText(0, 0)).toBe("丙");
  });

  it("ElSelectV2 字符串选项：点击单元格自动展开下拉、选择后写回 row 并回显", async () => {
    const rows = [{ id: 1, name: "张三", dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        { field: "name", title: "姓名" },
        { field: "dept", title: "部门", editRender: { name: "ElSelectV2" } },
      ],
      data: rows,
      editOptions: { dept: ["研发部", "产品部", "设计部"] },
    });

    expect(cellText(0, 1)).toBe("研发部");

    await clickCell(0, 1);
    await waitForSelectOptions(["研发部", "产品部", "设计部"]);
    // 真实 ElSelectV2 渲染（options prop 传入归一化后的对象数组）
    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    expect(v2.exists()).toBe(true);
    expect(v2.props("options").map((o) => o.value)).toEqual([
      "研发部",
      "产品部",
      "设计部",
    ]);

    await clickSelectOption("产品部");
    expect(getChanged()).toBe(true);
    // 尚未关闭编辑态：row 仍是旧值（说明选择后编辑态未被误清除）
    expect(rows[0].dept).toBe("研发部");
    expect(editChangeEvents(wrapper)).toHaveLength(0);

    await closeEdit(wrapper);
    expect(rows[0].dept).toBe("产品部");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "dept",
      value: "产品部",
      cellValue: "研发部",
    });
    expect(cellText(0, 1)).toBe("产品部");
    expect(wrapper.vm.getFullData()[0].dept).toBe("产品部");
  });

  it("ElSelectV2 + editOptionKeys 自定义字段：非编辑态显示映射 label，选择后写回原始 value", async () => {
    const rows = [{ id: 1, role: "admin" }];
    const { wrapper } = await mountRealTable({
      columns: [
        { field: "role", title: "角色", editRender: { name: "ElSelectV2" } },
      ],
      data: rows,
      editOptions: {
        role: [
          { name: "管理员", code: "admin" },
          { name: "访客", code: "viewer" },
        ],
      },
      editOptionKeys: { label: "name", value: "code" },
    });

    expect(cellText(0, 0)).toBe("管理员");

    await clickCell(0, 0);
    await waitForSelectOptions(["管理员", "访客"]);
    await clickSelectOption("访客");
    await closeEdit(wrapper);
    expect(rows[0].role).toBe("viewer");
    expect(cellText(0, 0)).toBe("访客");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "role",
      value: "viewer",
      cellValue: "admin",
    });
  });

  it("ElSelectV2 原生写法：editRender.props.options + props 字段映射，归一化后照常工作", async () => {
    const rows = [{ id: 1, level: "a" }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "level",
          title: "级别",
          editRender: {
            name: "ElSelectV2",
            props: {
              options: [
                { name: "初级", code: "a", off: false },
                { name: "高级", code: "b", off: true },
                { name: "专家", code: "c", off: false },
              ],
              props: { label: "name", value: "code", disabled: "off" },
            },
          },
        },
      ],
      data: rows,
    });

    expect(cellText(0, 0)).toBe("初级");

    await clickCell(0, 0);
    await waitForSelectOptions(["初级", "高级", "专家"]);
    await clickSelectOption("专家");
    await closeEdit(wrapper);
    expect(rows[0].level).toBe("c");
    expect(cellText(0, 0)).toBe("专家");
  });

  it("ElSelectV2 多选（字符串选项）：勾选后写回数组，并按数组回显", async () => {
    const rows = [{ id: 1, skills: ["前端"] }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: {
            name: "ElSelectV2",
            props: { multiple: true, collapseTags: true },
          },
        },
      ],
      data: rows,
      editOptions: { skills: ["前端", "后端", "测试"] },
    });

    expect(cellText(0, 0)).toBe("前端");

    await clickCell(0, 0);
    await waitForSelectOptions(["前端", "后端", "测试"]);
    await clickSelectOption("测试");
    expect(getChanged()).toBe(true);
    expect(rows[0].skills).toEqual(["前端"]);

    await closeEdit(wrapper);
    expect(rows[0].skills).toEqual(["前端", "测试"]);
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "skills",
      value: ["前端", "测试"],
      cellValue: ["前端"],
    });
    const text = cellText(0, 0);
    expect(text).toContain("前端");
    expect(text).toContain("测试");
    expect(text).not.toContain("后端");
  });

  it("alwaysEdit + ElSelectV2：常驻渲染，选择后经 blur 写回 row", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "dept",
          title: "部门",
          editRender: { name: "ElSelectV2", props: { placeholder: "请选择部门" } },
          alwaysEdit: true,
        },
      ],
      data: rows,
      editOptions: { dept: ["研发部", "产品部"] },
    });

    const wrapperEl = document.querySelector(".el-select__wrapper");
    expect(wrapperEl).toBeTruthy();
    expect(wrapperEl.textContent).toContain("研发部");

    wrapperEl.click();
    await waitForSelectOptions(["研发部", "产品部"]);
    await clickSelectOption("产品部");
    expect(getChanged()).toBe(true);
    expect(rows[0].dept).toBe("研发部");

    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    v2.vm.$emit("blur", new FocusEvent("blur"));
    await settle(60);
    expect(rows[0].dept).toBe("产品部");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "dept",
      value: "产品部",
      cellValue: "研发部",
    });
  });

  it("ElSelectV2 多选对象值 + valueKey：非编辑态深度比较回显，勾选后写回对象数组", async () => {
    const rows = [{ id: 1, skills: [{ id: "dev" }] }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: {
            name: "ElSelectV2",
            props: { multiple: true, valueKey: "id" },
          },
        },
      ],
      data: rows,
      editOptions: {
        skills: [
          { label: "研发部", value: { id: "dev" } },
          { label: "产品部", value: { id: "product" } },
        ],
      },
    });

    expect(cellText(0, 0)).toBe("研发部");

    await clickCell(0, 0);
    await waitForSelectOptions(["研发部", "产品部"]);
    await clickSelectOption("产品部");
    await closeEdit(wrapper);
    expect(rows[0].skills).toEqual([{ id: "dev" }, { id: "product" }]);
    const text = cellText(0, 0);
    expect(text).toContain("研发部");
    expect(text).toContain("产品部");
  });

  it("ElSelectV2 响应式：响应式数组原地 push 后缓存失效，已打开下拉即时更新", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const editOptions = reactive({ dept: ["研发部", "产品部"] });
    const { wrapper } = await mountRealTable({
      columns: [
        { field: "dept", title: "部门", editRender: { name: "ElSelectV2" } },
      ],
      data: rows,
      editOptions,
    });

    await clickCell(0, 0);
    await waitForSelectOptions(["研发部", "产品部"]);

    editOptions.dept.push("设计部");
    await waitForSelectOptions(["研发部", "产品部", "设计部"]);

    await closeEdit(wrapper);
    await wrapper.setProps({ editOptions: { dept: ["新部门"] } });
    await settle(80);
    await clickCell(0, 0);
    await waitForSelectOptions(["新部门"]);
  });

  it("ElSelectV2 editable=false：不渲染编辑控件，数组值仍按字符串选项回显 label", async () => {
    const rows = [{ id: 1, skills: ["前端", "测试"] }];
    const { wrapper } = await mountRealTable({
      columns: [
        {
          field: "skills",
          title: "技能",
          editRender: { name: "ElSelectV2", props: { multiple: true } },
        },
      ],
      data: rows,
      editable: false,
      editOptions: { skills: ["前端", "后端", "测试"] },
    });

    const text = cellText(0, 0);
    expect(text).toContain("前端");
    expect(text).toContain("测试");
    expect(text).not.toContain("后端");
    expect(document.querySelector(".el-select")).toBeNull();

    await clickCell(0, 0);
    expect(document.querySelector(".el-select")).toBeNull();
    expect(editChangeEvents(wrapper)).toHaveLength(0);
  });

  it("alwaysEdit + ElSelectV2：flushAlwaysEdit 强制写回尚未 blur 的选择", async () => {
    const rows = [{ id: 1, dept: "研发部" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "dept",
          title: "部门",
          editRender: { name: "ElSelectV2" },
          alwaysEdit: true,
        },
      ],
      data: rows,
      editOptions: { dept: ["研发部", "产品部"] },
    });

    document.querySelector(".el-select__wrapper").click();
    await waitForSelectOptions(["研发部", "产品部"]);
    await clickSelectOption("产品部");
    expect(getChanged()).toBe(true);
    expect(rows[0].dept).toBe("研发部");

    wrapper.vm.flushAlwaysEdit();
    await settle(40);
    expect(rows[0].dept).toBe("产品部");
    expect(editChangeEvents(wrapper)[0][0]).toMatchObject({
      field: "dept",
      value: "产品部",
      cellValue: "研发部",
    });
  });

  it("ElSelectV2 1000 项虚拟滚动：仅渲染可视窗口，过滤后可选到靠后项", async () => {
    const options = Array.from({ length: 1000 }, (_, i) => `选项${i}`);
    const rows = [{ id: 1, level: "选项0" }];
    const { wrapper, getChanged } = await mountRealTable({
      columns: [
        {
          field: "level",
          title: "级别",
          editRender: { name: "ElSelectV2", props: { filterable: true } },
        },
      ],
      data: rows,
      editOptions: { level: options },
    });
    expect(cellText(0, 0)).toBe("选项0");

    await clickCell(0, 0);
    await waitUntil(() => {
      const v2 = wrapper.findComponent({ name: "ElSelectV2" });
      if (!v2.exists()) return null;
      return v2.props("options").length === 1000 ? v2 : null;
    });
    await waitUntil(() => selectDropdownItems().length > 0 || null);
    // 虚拟滚动：DOM 只渲染可视窗口（远小于 1000 项）
    expect(selectDropdownItems().length).toBeGreaterThan(0);
    expect(selectDropdownItems().length).toBeLessThan(100);

    // 输入过滤到靠后的「选项999」（真实 ElSelectV2 内部过滤）
    const filterInput = document.querySelector(".el-select__input");
    filterInput.value = "999";
    filterInput.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(80);
    await waitForSelectOptions(["选项999"]);
    await clickSelectOption("选项999");
    expect(getChanged()).toBe(true);

    await closeEdit(wrapper);
    expect(rows[0].level).toBe("选项999");
    expect(cellText(0, 0)).toBe("选项999");
  });
});
