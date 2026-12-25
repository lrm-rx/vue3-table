import { describe, it, expect } from "vitest";
import { h, ref } from "vue";
import {
  buildColumns,
  findColumnByField,
  forEachLeafColumn,
  NO_ELLIPSIS_CLASS,
  resolveParamKey,
  wrapBareTextVNodes,
} from "../../src/components/tablePro/utils/columns.js";
import { AUTO_COLUMN_WIDTH_FLAG } from "../../src/components/tablePro/utils/columnWidth.js";

// 与 index.vue 中 mergedColumns computed 传参一致
const makeCtx = (over = {}) => {
  const editLocalState = {};
  return {
    columns: [],
    defaultColumnConfig: { showOverflow: "tooltip", minWidth: 120 },
    initParam: {},
    slots: {},
    editable: true,
    editOptions: {},
    cellEditProps: {},
    editLocalState,
    resolveEditStateKey: (row, field) =>
      `id:${row && row.id}:${String(field)}`,
    emit: () => {},
    // 与 index.vue 中 autoColumnWidth / columnMinWidth 的 prop 默认值保持一致
    autoColumnWidth: true,
    columnMinWidth: null,
    editRules: null,
    ...over,
  };
};
const run = (columns, over = {}) => {
  const ctx = makeCtx({ columns, ...over });
  return { result: buildColumns(ctx), ctx };
};

describe("基础拷贝与公共列配置", () => {
  it("不修改原始列对象；返回新对象并补齐 slots", () => {
    const raw = { field: "a", title: "A" };
    const { result } = run([raw]);
    expect(result[0]).not.toBe(raw);
    expect(raw.slots).toBeUndefined();
    expect(result[0].slots).toEqual({});
  });

  it("普通数据列合并公共配置（列自身优先级更高）", () => {
    // 关闭自动列宽，验证公共配置的默认 minWidth 合并逻辑
    const { result } = run(
      [
        { field: "a", title: "A" },
        { field: "b", title: "B", showOverflow: false, minWidth: 200 },
      ],
      { autoColumnWidth: false },
    );
    expect(result[0]).toMatchObject({ showOverflow: "tooltip", minWidth: 120 });
    expect(result[1]).toMatchObject({ showOverflow: false, minWidth: 200 });
  });

  it("特殊列（checkbox/seq）不套公共列配置", () => {
    const { result } = run([
      { type: "checkbox", width: 50 },
      { type: "seq", width: 60 },
    ]);
    expect(result[0].minWidth).toBeUndefined();
    expect(result[0].showOverflow).toBeUndefined();
    expect(result[1].minWidth).toBeUndefined();
  });
});

describe("列宽兜底：显式宽度 > columnMinWidth > 自动计算", () => {
  it("默认按表头标题自动计算最小列宽，显式 width / minWidth 不干预", () => {
    const { result } = run([
      { field: "a", title: "姓名" },
      { field: "b", title: "B", minWidth: 200 },
      { field: "c", title: "C", width: 90 },
    ]);
    // 短标题达不到下限，按默认 minWidth 80
    expect(result[0].minWidth).toBe(80);
    expect(result[1].minWidth).toBe(200);
    expect(result[2].width).toBe(90);
    // 显式 width 的列不参与自动计算，保留公共配置合并结果
    expect(result[2].minWidth).toBe(120);
    // 自动兜底的列打上可拖拽调小标记，显式配置宽度的列不标记
    expect(result[0].params[AUTO_COLUMN_WIDTH_FLAG]).toBe(true);
    expect(result[1].params?.[AUTO_COLUMN_WIDTH_FLAG]).toBeUndefined();
    expect(result[2].params?.[AUTO_COLUMN_WIDTH_FLAG]).toBeUndefined();
  });

  it("长标题按文本宽度放大，且不超过默认 maxWidth", () => {
    const { result } = run([{ field: "a", title: "这是一个很长的列标题" }]);
    // 10 个中文 * 12px + 12px 内边距 = 132
    expect(result[0].minWidth).toBe(132);
    const { result: long } = run([
      { field: "b", title: "超长标题".repeat(20) },
    ]);
    expect(long[0].minWidth).toBe(320);
  });

  it("排序 / 过滤 / 编辑图标计入宽度预算", () => {
    const { result } = run([
      {
        field: "a",
        title: "姓名",
        sortable: true,
        filterType: "FilterInput",
        editRender: { name: "ElInput" },
      },
    ]);
    // 标题 24 + 内边距 12 + 图标 3 * 18 = 90
    expect(result[0].minWidth).toBe(90);
  });

  it("必填规则的列额外预留星号宽度", () => {
    const { result } = run(
      [
        {
          field: "a",
          title: "姓名",
          sortable: true,
          filterType: "FilterInput",
          editRender: { name: "ElInput" },
        },
      ],
      { editRules: { a: [{ required: true, message: "必填" }] } },
    );
    // 标题 24 + 内边距 12 + 图标 3 * 18 + 星号 10 = 100
    expect(result[0].minWidth).toBe(100);
  });

  it("自定义表头（headerRender / slots.header）不按 title 计算，避免表头内容被挤压", () => {
    const { result } = run([
      { field: "a", title: "手机号", headerRender: () => h("span", null, "📱 手机号") },
      { field: "b", title: "姓名", slots: { header: () => h("span", null, "姓名（插槽）") } },
    ]);
    // 保留公共配置默认宽度
    expect(result[0].minWidth).toBe(120);
    expect(result[1].minWidth).toBe(120);
  });

  it("columnMinWidth 优先于自动计算，统一作用于未配置宽度的列", () => {
    const { result } = run(
      [
        { field: "a", title: "姓名" },
        { field: "b", title: "这是一个很长的列标题" },
        { field: "c", title: "编码", minWidth: 300 },
      ],
      { columnMinWidth: 160 },
    );
    expect(result[0].minWidth).toBe(160);
    expect(result[1].minWidth).toBe(160);
    expect(result[2].minWidth).toBe(300);
    // 表级统一列宽同样允许拖拽调小，显式 minWidth 的列保持原下限
    expect(result[0].params[AUTO_COLUMN_WIDTH_FLAG]).toBe(true);
    expect(result[2].params?.[AUTO_COLUMN_WIDTH_FLAG]).toBeUndefined();
  });

  it("autoColumnWidth=false 时回退到 defaultColumnConfig.minWidth", () => {
    const { result } = run([{ field: "a", title: "姓名" }], {
      autoColumnWidth: false,
    });
    expect(result[0].minWidth).toBe(120);
  });

  it("autoColumnWidth 支持对象微调 minWidth / maxWidth / padding", () => {
    const { result } = run(
      [{ field: "a", title: "姓名" }],
      {
        autoColumnWidth: { minWidth: 100, maxWidth: 100, padding: 0 },
      },
    );
    expect(result[0].minWidth).toBe(100);
  });

  it("无标题列（完全自定义表头）不参与自动计算，保留公共配置结果", () => {
    const { result } = run([
      { field: "a", headerRender: () => h("span", null, "自定义") },
    ]);
    expect(result[0].minWidth).toBe(120);
  });

  it("特殊列（checkbox/seq）与分组列的子列", () => {
    const { result } = run([
      { type: "checkbox", width: 50 },
      {
        title: "基础信息",
        children: [{ field: "a", title: "姓名" }],
      },
    ]);
    expect(result[0].minWidth).toBeUndefined();
    expect(result[1].children[0].minWidth).toBe(80);
  });
});

describe("对齐默认值", () => {
  it("checkbox/seq 默认居中对齐", () => {
    const { result } = run([{ type: "checkbox", width: 50 }]);
    expect(result[0]).toMatchObject({ align: "center", headerAlign: "center" });
  });

  it("数据列：无配置默认 left/left", () => {
    const { result } = run([{ field: "a" }]);
    expect(result[0]).toMatchObject({ align: "left", headerAlign: "left" });
  });

  it("仅配 headerAlign 时对齐同步；仅配 align 时 headerAlign 不强制覆盖", () => {
    const onlyHeader = run([{ field: "a", headerAlign: "right" }]).result[0];
    expect(onlyHeader.align).toBe("right");

    const onlyAlign = run([{ field: "a", align: "center" }]).result[0];
    expect(onlyAlign.align).toBe("center");
    expect(onlyAlign.headerAlign).toBeUndefined();
  });
});

describe("filterType / filterRender 自动注入", () => {
  it("filterType 简写注入 filters + filterRender", () => {
    const { result } = run([{ field: "name", title: "姓名", filterType: "FilterInput" }]);
    const col = result[0];
    expect(col.filterRender).toEqual({ name: "FilterInput" });
    expect(col.filters).toEqual([{ data: { value: "" } }]);
  });

  it("已有 filterRender.name 时省略 filterType 同样注入 filters，且保留用户 filterRender", () => {
    const { result } = run([
      {
        field: "role",
        filterRender: { name: "FilterCheckbox", props: { options: [] } },
      },
    ]);
    expect(result[0].filterRender).toEqual({
      name: "FilterCheckbox",
      props: { options: [] },
    });
    expect(result[0].filters).toEqual([{ data: { values: [], search: "" } }]);
  });

  it("回归：同类型多列的默认 data（含 values 数组）互不共享", () => {
    const { result } = run([
      { field: "a", filterType: "FilterCheckbox" },
      { field: "b", filterType: "FilterCheckbox" },
      { field: "c", filterType: "FilterDateRange" },
      { field: "d", filterType: "FilterDateRange" },
    ]);
    const [ca, cb, cc, cd] = result;
    expect(ca.filters[0].data.values).not.toBe(cb.filters[0].data.values);
    expect(cc.filters[0].data.values).not.toBe(cd.filters[0].data.values);
    // 修改一列不影响其他列
    ca.filters[0].data.values.push("x");
    cc.filters[0].data.values[0] = "2024-01-01";
    expect(cb.filters[0].data.values).toEqual([]);
    expect(cd.filters[0].data.values).toEqual([null, null]);
  });

  it("initParam.filters 默认值注入 data 并标记 checked", () => {
    const { result } = run(
      [
        { field: "name", filterType: "FilterInput" },
        { field: "role", filterType: "FilterCheckbox" },
        { field: "age", filterType: "FilterNumberRange" },
      ],
      { initParam: { filters: { name: "张", role: ["admin"], age: [1, 9] } } },
    );
    const [name, role, age] = result;
    expect(name.filters[0].data).toEqual({ value: "张" });
    expect(name.filters[0].checked).toBe(true);
    expect(role.filters[0].data.values).toEqual(["admin"]);
    expect(role.filters[0].checked).toBe(true);
    expect(age.filters[0].data.values).toEqual([1, 9]);
    expect(age.filters[0].checked).toBe(true);
  });

  it("defaultColumnConfig.filterDefaults 允许覆盖注入的默认 data", () => {
    const { result } = run([{ field: "x", filterType: "FilterInput" }], {
      defaultColumnConfig: {
        showOverflow: "tooltip",
        minWidth: 120,
        filterDefaults: {
          FilterInput: {
            filters: [{ data: { value: "pre" } }],
            filterRender: { name: "FilterInput" },
          },
        },
      },
    });
    expect(result[0].filters[0].data).toEqual({ value: "pre" });
  });
});

describe("render / headerRender → slots", () => {
  it("函数式 render → slots.default（参数含 row/cellValue/$table 等）", () => {
    const spy = (params) => h("span", null, String(params.cellValue));
    const { result } = run([
      { field: "a", title: "A", render: spy },
    ]);
    const scope = {
      row: { a: "hello" },
      cellValue: "hello",
      $rowIndex: 2,
      $columnIndex: 3,
      $table: { name: "t" },
    };
    const vnode = result[0].slots.default(scope);
    expect(vnode.type).toBe("span");
    expect(vnode.children).toBe("hello");
  });

  it("render 抛错时兜底为红色错误 span（不向上抛）", () => {
    const { result } = run([{ field: "a", render: () => { throw new Error("boom"); } }]);
    const vnode = result[0].slots.default({ row: {}, cellValue: 1 });
    expect(vnode.type).toBe("span");
    expect(vnode.children).toBe("boom");
  });

  it("函数式 render 返回的数组子级裸文本会被包一层 .table-pro__cell-text", () => {
    const { result } = run([
      {
        field: "email",
        render: (params, hh) =>
          hh("span", { style: "display:inline-flex" }, [
            hh("svg"),
            `${params.cellValue}`,
          ]),
      },
    ]);
    const vnode = result[0].slots.default({
      row: { email: "a@b.com" },
      cellValue: "a@b.com",
    });
    expect(vnode.type).toBe("span");
    // 裸文本被包为具名元素，svg 保持原样
    expect(vnode.children[0].type).toBe("svg");
    expect(vnode.children[1].type).toBe("span");
    expect(vnode.children[1].props.class).toBe("table-pro__cell-text");
    expect(vnode.children[1].children).toBe("a@b.com");
  });

  it("元素唯一文本子级（非数组）不额外包裹", () => {
    const { result } = run([
      { field: "a", render: (p, hh) => hh("span", null, String(p.cellValue)) },
    ]);
    const vnode = result[0].slots.default({
      row: { a: "x" },
      cellValue: "x",
    });
    expect(vnode.type).toBe("span");
    expect(vnode.children).toBe("x");
  });

  it("wrapBareTextVNodes：顶层裸文本/数字包裹，纯空白保留", () => {
    const nodes = wrapBareTextVNodes(["abc", "  ", 12]);
    expect(nodes[0].props.class).toBe("table-pro__cell-text");
    expect(nodes[0].children).toBe("abc");
    expect(nodes[1]).toBe("  ");
    expect(nodes[2].props.class).toBe("table-pro__cell-text");
    expect(nodes[2].children).toBe("12");
  });

  it("字符串 render 命中外部具名插槽 → slots.default 引用插槽名", () => {
    const slotFn = () => null;
    const { result } = run([{ field: "phone", render: "cell_phone" }], {
      slots: { cell_phone: slotFn },
    });
    expect(result[0].slots.default).toBe("cell_phone");
  });

  it("字符串 render 未命中插槽时不引用", () => {
    const { result } = run([{ field: "phone", render: "cell_phone" }], { slots: {} });
    expect(result[0].slots.default).toBeUndefined();
  });

  it("headerRender 函数式/字符串式分别注入 slots.header", () => {
    const headerFn = (params) => h("b", null, params.title);
    const slotFn = () => null;
    const { result } = run(
      [
        { field: "a", title: "A", headerRender: headerFn },
        { field: "b", title: "B", headerRender: "header_b" },
      ],
      { slots: { header_b: slotFn } },
    );
    const scope = { $table: {}, $rowIndex: 0, $columnIndex: 1 };
    const vnode = result[0].slots.header(scope);
    expect(vnode.type).toBe("b");
    expect(vnode.children).toBe("A");
    expect(result[1].slots.header).toBe("header_b");
  });
});

describe("editRender 分流", () => {
  const scopeFor = (field, row, cellValue, table = {}) => ({
    row,
    column: { field },
    cellValue,
    $rowIndex: 0,
    $columnIndex: 0,
    $table: table,
  });

  it("函数式 editRender：editable 开启则注入 slots.edit 并保留对象式标记 editRender", () => {
    const userEdit = (params) => h("input", { value: params.cellValue });
    const { result } = run([{ field: "a", title: "A", editRender: userEdit }]);
    const col = result[0];
    expect(col.editable).toBe(true);
    // vxe 仅凭 isEnableConf(column.editRender) 判定可编辑（点击激活/编辑图标/编辑插槽渲染），
    // 函数会被替换为对象式标记（实际渲染由 slots.edit 接管），不能删除否则列不可编辑
    // autofocus: true 让 vxe handleFocus 在编辑激活后自动聚焦 cell 内第一个 input/textarea
    expect(col.editRender).toEqual({ name: "TableProSlotEdit", autofocus: true });
    const vnode = col.slots.edit(scopeFor("a", { a: "x" }, "x"));
    expect(vnode.type).toBe("input");
  });

  it("editable=false（权限控制）：函数式 editRender 不设 editable、不建 slots.edit、移除 editRender", () => {
    const { result } = run([{ field: "a", editRender: () => h("input") }], {
      editable: false,
    });
    expect(result[0].editable).toBeUndefined();
    expect(result[0].slots.edit).toBeUndefined();
    expect(result[0].editRender).toBeUndefined();
  });

  it("字符串式 editRender 命中插槽 → slots.edit 包装函数（含自动弹出钩子）+ 对象式标记；未命中则移除配置", () => {
    const FakeSelect = { name: "FakeSelect", render: () => null };
    const slotFn = () => h(FakeSelect);
    const hit = run([{ field: "e", editRender: "edit_e" }], { slots: { edit_e: slotFn } });
    // 原为字符串引用，现包装为函数以注入 onVnodeMounted（点击进入编辑后立刻弹出面板）；
    // vxe 对函数与字符串的处理等价（callSlot），行为不变
    expect(typeof hit.result[0].slots.edit).toBe("function");
    expect(hit.result[0].editRender).toEqual({ name: "TableProSlotEdit", autofocus: true });
    const vnode = hit.result[0].slots.edit(scopeFor("e", { e: 1 }, 1));
    expect(vnode.type).toBe(FakeSelect);
    expect(typeof vnode.props.onVnodeMounted).toBe("function");

    const miss = run([{ field: "e", editRender: "edit_e" }], { slots: {} });
    expect(miss.result[0].slots.edit).toBeUndefined();
    expect(miss.result[0].editRender).toBeUndefined();
  });

  it("插槽自动弹出：组件 vnode 附加 onVnodeMounted，元素/文本 vnode 不附加", () => {
    const FakeComp = { name: "FakeComp", render: () => null };
    const fnEdit = () => h(FakeComp);
    const fnCol = run([{ field: "a", editRender: fnEdit }]).result[0];
    const fnVnode = fnCol.slots.edit(scopeFor("a", { a: 1 }, 1));
    expect(fnVnode.type).toBe(FakeComp);
    expect(typeof fnVnode.props.onVnodeMounted).toBe("function");

    // 元素 vnode（如普通 input）不包裹，保持原样（原有聚焦行为由 vxe autofocus 兜底）
    const elCol = run([{ field: "b", editRender: () => h("input") }]).result[0];
    const elVnode = elCol.slots.edit(scopeFor("b", { b: "x" }, "x"));
    expect(elVnode.type).toBe("input");
    expect(elVnode.props?.onVnodeMounted).toBeUndefined();
  });

  it("对象式 editRender + slots.edit 字符串：包装为函数以附加自动弹出钩子", () => {
    const FakeComp = { name: "FakeComp2", render: () => null };
    const slotFn = () => h(FakeComp);
    const { result } = run(
      [{ field: "a", editRender: { name: "ElInput" }, slots: { edit: "edit_a" } }],
      { slots: { edit_a: slotFn } },
    );
    expect(typeof result[0].slots.edit).toBe("function");
    const vnode = result[0].slots.edit(scopeFor("a", { a: 1 }, 1));
    expect(vnode.type).toBe(FakeComp);
    expect(typeof vnode.props.onVnodeMounted).toBe("function");
  });

  it("对象式 editRender（ElInput）：slots.edit 渲染受控组件并同步编辑本地态", () => {
    const { result, ctx } = run([
      { field: "name", title: "姓名", editRender: { name: "ElInput" } },
    ]);
    const col = result[0];
    expect(col.editable).toBe(true);
    // 未提供 render/slots.default 时自动补 label 回退
    expect(typeof col.slots.default).toBe("function");

    const row = { id: 1, name: "v1" };
    const vnode = col.slots.edit(scopeFor("name", row, "v1"));
    expect(vnode.type.name || vnode.type.__name).toBe("ElInput");
    expect(vnode.props.modelValue).toBe("v1");
    expect(vnode.props.title).toBe("姓名");

    // v-model 更新写入 editLocalState
    vnode.props["onUpdate:modelValue"]("v2");
    expect(ctx.editLocalState["id:1:name"]).toBe("v2");
    // 二次渲染不再覆盖已修改的本地值
    const again = col.slots.edit(scopeFor("name", row, "v1"));
    expect(again.props.modelValue).toBe("v2");
  });

  it("对象式 editRender（ElSelect）：options 来源优先级 + 默认插槽子项", () => {
    const options = [
      { label: "开发", value: "dev" },
      { label: "测试", value: "qa" },
    ];
    const { result } = run(
      [{ field: "dept", title: "部门", editRender: { name: "ElSelect" } }],
      { editOptions: { dept: options } },
    );
    const col = result[0];
    const row = { id: 2, dept: "dev" };
    const vnode = col.slots.edit(scopeFor("dept", row, "dev"));
    expect(vnode.type.name || vnode.type.__name).toBe("ElSelect");
    // 编辑态组件需要挂载后自动弹出（ElSelect 在自动弹出集合内）
    expect(typeof vnode.props.onVnodeMounted).toBe("function");

    // 非编辑态 label 回退：编辑态未注入时通过 slots.default 渲染 label
    const fallback = col.slots.default(scopeFor("dept", { id: 2, dept: "dev" }, "dev"));
    expect(fallback.type).toBe("span");
    expect(fallback.children).toBe("开发");
  });

  it("editRender.options（顶层）优先于 editOptions", () => {
    const { result } = run(
      [
        {
          field: "role",
          editRender: {
            name: "ElRadio",
            options: [{ label: "A", value: 1 }],
          },
        },
      ],
      { editOptions: { role: [{ label: "B", value: 2 }] } },
    );
    const col = result[0];
    const row = { id: 3, role: 1 };
    const vnode = col.slots.edit(scopeFor("role", row, 1));
    expect(vnode.type.name || vnode.type.__name).toBe("ElRadioGroup");
    // label 回退同样优先使用 editRender.options
    const fallback = col.slots.default(scopeFor("role", row, 1));
    expect(fallback.children).toBe("A");
  });

  it("数组字段 label 回退渲染多个 span", () => {
    const { result } = run(
      [{ field: "tags", editRender: { name: "ElCheckbox" } }],
      { editOptions: { tags: [{ label: "一", value: 1 }, { label: "二", value: 2 }] } },
    );
    const fallback = result[0].slots.default(
      scopeFor("tags", { id: 4, tags: [1, 3] }, [1, 3]),
    );
    expect(fallback.type).toBe("span");
    expect(Array.isArray(fallback.children)).toBe(true);
    expect(fallback.children).toHaveLength(2);
  });

  it("TextareaPopoverEdit：透传三按钮事件 payload {row,column,field,value}", () => {
    const emitted = [];
    const { result } = run(
      [{ field: "remark", title: "备注", editRender: { name: "TextareaPopoverEdit" } }],
      { emit: (...args) => emitted.push(args) },
    );
    const col = result[0];
    const row = { id: 5, remark: "old" };
    expect(col.slots.edit({ ...scopeFor("remark", row, "old"), isHidden: true })).toBeNull();
    const vnode = col.slots.edit(scopeFor("remark", row, "old"));
    expect(vnode.type.name || vnode.type.__name).toBe("TextareaPopoverEdit");
    expect(typeof vnode.props.onClear).toBe("function");
    expect(typeof vnode.props.onCancel).toBe("function");
    expect(typeof vnode.props.onConfirm).toBe("function");

    vnode.props.onClear({ value: "" });
    vnode.props.onCancel({ value: "cancel" });
    vnode.props.onConfirm({ value: "new" });
    expect(emitted.map((e) => e[0])).toEqual([
      "textarea-clear",
      "textarea-cancel",
      "textarea-confirm",
    ]);
    const [, payload] = emitted[2];
    expect(payload).toMatchObject({ row, field: "remark", value: "new" });
    expect(payload.column.field).toBe("remark");
  });

  it("弹出面板类（ElSelect）自动追加 ignore-clear popperClass", () => {
    const { result } = run([
      {
        field: "a",
        editRender: {
          name: "ElSelect",
          props: { popperClass: "my-popper" },
        },
      },
    ]);
    const row = { id: 6, a: 1 };
    const vnode = result[0].slots.edit(scopeFor("a", row, 1));
    expect(vnode.props.popperClass).toBe("vxe-table--ignore-clear my-popper");
  });

  it("弹出面板类（ElCascader/ElColorPicker）自动追加 ignore-clear popperClass", () => {
    const { result } = run([
      {
        field: "region",
        editRender: {
          name: "ElCascader",
          props: {
            options: [
              { value: "zj", label: "浙江", children: [{ value: "hz", label: "杭州" }] },
            ],
          },
        },
      },
      { field: "color", editRender: { name: "ElColorPicker" } },
    ]);
    const row = { id: 7, region: ["zj", "hz"], color: "#409EFF" };
    const cascaderVnode = result[0].slots.edit(scopeFor("region", row, row.region));
    expect(cascaderVnode.props.popperClass).toBe("vxe-table--ignore-clear");
    // options 透传给 ElCascader
    expect(Array.isArray(cascaderVnode.props.options)).toBe(true);
    const colorVnode = result[1].slots.edit(scopeFor("color", row, "#409EFF"));
    expect(colorVnode.props.popperClass).toBe("vxe-table--ignore-clear");
  });

  it("ElTimePicker 自动注入兜底 valueFormat（EP 对非 ISO 时间字符串解析失败会导致面板崩溃）", () => {
    const { result } = run([
      { field: "t1", editRender: { name: "ElTimePicker" } },
      {
        field: "t2",
        editRender: { name: "ElTimePicker", props: { valueFormat: "HH:mm" } },
      },
    ]);
    const row = { id: 8, t1: "09:30:00", t2: "09:30" };
    // 未配置 valueFormat → 注入默认 "HH:mm:ss"
    const t1Vnode = result[0].slots.edit(scopeFor("t1", row, row.t1));
    expect(t1Vnode.props.valueFormat).toBe("HH:mm:ss");
    expect(t1Vnode.props.modelValue).toBe("09:30:00");
    // 用户显式配置 valueFormat → 用户配置优先，默认值不覆盖
    const t2Vnode = result[1].slots.edit(scopeFor("t2", row, row.t2));
    expect(t2Vnode.props.valueFormat).toBe("HH:mm");
  });
});

describe("编辑选项归一化（字符串 / 对象 / 自定义字段 / 多选）", () => {
  const scopeFor = (field, row, table = {}) => ({
    row,
    column: { field },
    cellValue: row ? row[field] : undefined,
    $rowIndex: 0,
    $columnIndex: 0,
    $table: table,
  });
  const editOptionsOf = (col, field, row) =>
    col.slots.edit(scopeFor(field, row)).children.default();

  it("ElSelect：字符串数组选项 label = value，非编辑态按值回显", () => {
    const { result } = run(
      [{ field: "dept", title: "部门", editRender: { name: "ElSelect" } }],
      { editOptions: { dept: ["研发部", "产品部", "设计部"] } },
    );
    const col = result[0];
    const vnode = col.slots.edit(scopeFor("dept", { id: 1, dept: "产品部" }));
    expect(vnode.type.name || vnode.type.__name).toBe("ElSelect");
    const children = vnode.children.default();
    expect(children).toHaveLength(3);
    expect(children.map((c) => c.props.label)).toEqual([
      "研发部",
      "产品部",
      "设计部",
    ]);
    expect(children.map((c) => c.props.value)).toEqual([
      "研发部",
      "产品部",
      "设计部",
    ]);
    // 非编辑态 label 回退
    const fallback = col.slots.default(
      scopeFor("dept", { id: 1, dept: "产品部" }),
    );
    expect(fallback.children).toBe("产品部");
  });

  it("ElRadio / ElRadioButton / ElCheckbox / ElCheckboxButton：字符串选项生成对应子项", () => {
    const names = ["ElRadio", "ElRadioButton", "ElCheckbox", "ElCheckboxButton"];
    const { result } = run(
      names.map((name, i) => ({ field: `f${i}`, editRender: { name } })),
      {
        editOptions: {
          f0: ["甲", "乙"],
          f1: ["甲", "乙"],
          f2: ["甲", "乙"],
          f3: ["甲", "乙"],
        },
      },
    );
    result.forEach((col, i) => {
      const vnode = col.slots.edit(scopeFor(`f${i}`, { [`f${i}`]: "乙" }));
      const children = vnode.children.default();
      expect(children).toHaveLength(2);
      expect(children[0].type.name || children[0].type.__name).toBe(names[i]);
      expect(children[1].props.label).toBe("乙");
      expect(children[1].props.value).toBe("乙");
      expect(children[1].children.default()).toBe("乙");
    });
  });

  it("数字 / 布尔选项保留原始类型，混合数组忽略空项", () => {
    const { result } = run(
      [{ field: "level", editRender: { name: "ElSelect" } }],
      {
        editOptions: {
          level: [
            0,
            1,
            "自动",
            null,
            undefined,
            { label: "禁用", value: false, disabled: true },
          ],
        },
      },
    );
    const children = editOptionsOf(result[0], "level", { level: 0 });
    expect(children.map((c) => c.props.value)).toEqual([0, 1, "自动", false]);
    expect(children[0].props.label).toBe(0);
    expect(children[3].props.disabled).toBe(true);
  });

  it("自定义字段映射：表级 editOptionKeys 与列级 editRender.fieldNames（列级优先）", () => {
    const { result } = run(
      [
        { field: "role", editRender: { name: "ElSelect" } },
        {
          field: "status",
          editRender: {
            name: "ElRadio",
            fieldNames: { label: "title", value: "id" },
          },
        },
      ],
      {
        editOptions: {
          role: [{ name: "管理员", code: "admin" }],
          status: [{ name: "启用", code: 1, title: "开启", id: 1 }],
        },
        editOptionKeys: { label: "name", value: "code" },
      },
    );
    const [roleCol, statusCol] = result;

    const roleChildren = editOptionsOf(roleCol, "role", { role: "admin" });
    expect(roleChildren[0].props).toMatchObject({
      label: "管理员",
      value: "admin",
    });
    expect(
      roleCol.slots.default(scopeFor("role", { role: "admin" })).children,
    ).toBe("管理员");

    // 列级 fieldNames 覆盖表级 editOptionKeys（Radio 子项 label 绑定的是值，展示文本在 children）
    const statusChildren = editOptionsOf(statusCol, "status", { status: 1 });
    expect(statusChildren[0].props.value).toBe(1);
    expect(statusChildren[0].children.default()).toBe("开启");
    expect(
      statusCol.slots.default(scopeFor("status", { status: 1 })).children,
    ).toBe("开启");
  });

  it("选项来源优先级：cellEditProps.options > editRender.options > props.options > editOptions", () => {
    const make = (over = {}) =>
      run(
        [
          {
            field: "dept",
            editRender: {
              name: "ElSelect",
              options: ["顶层选项"],
              props: { options: ["props 选项"] },
              ...over.editRender,
            },
          },
        ],
        {
          editOptions: { dept: ["editOptions 选项"] },
          cellEditProps: over.cellEditProps || {},
        },
      ).result[0];
    const valuesOf = (col) =>
      editOptionsOf(col, "dept", { dept: "x" }).map((c) => c.props.value);

    expect(valuesOf(make())).toEqual(["顶层选项"]);
    expect(valuesOf(make({ editRender: { options: undefined } }))).toEqual([
      "props 选项",
    ]);
    expect(
      valuesOf(
        make({
          editRender: { options: undefined },
          cellEditProps: { dept: { options: ["公共 props 选项"] } },
        }),
      ),
    ).toEqual(["公共 props 选项"]);
    expect(
      valuesOf(make({ editRender: { options: undefined, props: {} } })),
    ).toEqual(["editOptions 选项"]);

    // editRender.props.options 归一化后不再作为 prop 透传给 ElSelect
    const viaProps = make({ editRender: { options: undefined } });
    const vnode = viaProps.slots.edit(scopeFor("dept", { dept: "x" }));
    expect(vnode.props.options).toBeUndefined();
    expect(vnode.children.default()[0].props.label).toBe("props 选项");
  });

  it("嵌套 editRender.props.props.options 同样支持（选项类控件）", () => {
    const { result } = run(
      [
        {
          field: "dept",
          editRender: {
            name: "ElSelect",
            props: { props: { options: ["A", "B"] } },
          },
        },
      ],
      { editOptions: { dept: ["C"] } },
    );
    const vnode = result[0].slots.edit(scopeFor("dept", { dept: "A" }));
    expect(vnode.children.default().map((c) => c.props.value)).toEqual([
      "A",
      "B",
    ]);
    expect(vnode.props.options).toBeUndefined();
  });

  it("ElCascader 的 props.options 是树形组件配置：不消费、不做扁平归一化", () => {
    const options = [
      {
        value: "zj",
        label: "浙江",
        children: [{ value: "hz", label: "杭州" }],
      },
    ];
    const { result } = run([
      { field: "region", editRender: { name: "ElCascader", props: { options } } },
    ]);
    const vnode = result[0].slots.edit(
      scopeFor("region", { region: ["zj", "hz"] }),
    );
    expect(vnode.props.options).toBe(options);
    expect(vnode.children).toBeNull();
  });

  it("多选：数组值按选项映射 label；字符串值 / 对象值均支持", () => {
    const { result } = run(
      [
        {
          field: "tags",
          editRender: { name: "ElSelect", props: { multiple: true } },
        },
        {
          field: "skills",
          editRender: { name: "ElSelect", props: { multiple: true } },
        },
      ],
      {
        editOptions: {
          tags: ["前端", "后端", "测试"],
          skills: [
            { label: "研发部", value: { id: "dev" } },
            { label: "产品部", value: { id: "product" } },
          ],
        },
      },
    );
    const [tagsCol, skillsCol] = result;
    const tagsVnode = tagsCol.slots.edit(
      scopeFor("tags", { tags: ["前端", "测试"] }),
    );
    expect(tagsVnode.props.multiple).toBe(true);
    // 多选数组值回显：每个值映射为 label 的 span
    const tagsFallback = tagsCol.slots.default(
      scopeFor("tags", { tags: ["前端", "测试"] }),
    );
    expect(tagsFallback.children.map((c) => c.children)).toEqual([
      "前端",
      "测试",
    ]);

    // 对象值按内容深度比较（新对象引用也能命中选项）
    const skillsFallback = skillsCol.slots.default(
      scopeFor("skills", { skills: [{ id: "product" }, { id: "dev" }] }),
    );
    expect(skillsFallback.children.map((c) => c.children)).toEqual([
      "产品部",
      "研发部",
    ]);
    // 未命中选项的对象值不会误显示第一个选项，也不会显示 "[object Object]"
    const unknown = skillsCol.slots.default(
      scopeFor("skills", { skills: [{ id: "x" }] }),
    );
    expect(unknown.children[0].children).toBe('{"id":"x"}');
  });

  it("alwaysEdit 常驻 ElSelect / ElCheckbox 同样使用归一化后的字符串选项", () => {
    const { result } = run(
      [
        { field: "dept", editRender: { name: "ElSelect" }, alwaysEdit: true },
        { field: "tags", editRender: { name: "ElCheckbox" }, alwaysEdit: true },
      ],
      {
        editOptions: { dept: ["研发部", "产品部"], tags: ["A", "B"] },
      },
    );
    const deptVnode = result[0].slots.default(
      scopeFor("dept", { dept: "产品部" }),
    );
    expect(deptVnode.children.default().map((c) => c.props.value)).toEqual([
      "研发部",
      "产品部",
    ]);
    const tagsVnode = result[1].slots.default(scopeFor("tags", { tags: ["A"] }));
    expect(tagsVnode.type.name || tagsVnode.type.__name).toBe("ElCheckboxGroup");
    expect(tagsVnode.children.default().map((c) => c.props.value)).toEqual([
      "A",
      "B",
    ]);
  });

  it("option.props 透传给子项（与 FormPro 选项结构兼容），disabled 仍生效", () => {
    const { result } = run(
      [{ field: "dept", editRender: { name: "ElSelect" } }],
      {
        editOptions: {
          dept: [
            { label: "研发部", value: "dev", props: { disabled: true } },
            { label: "产品部", value: "product", disabled: true },
          ],
        },
      },
    );
    const children = editOptionsOf(result[0], "dept", {});
    expect(children[0].props.disabled).toBe(true);
    expect(children[1].props.disabled).toBe(true);
    // label / value 不允许被 props 覆盖
    expect(children[0].props.label).toBe("研发部");
    expect(children[0].props.value).toBe("dev");
  });
});

describe("常驻编辑器（alwaysEdit）", () => {
  const ALWAYS_EDIT_CLASS = "table-pro__col--always-edit";
  const scopeFor = (field, row, table = {}) => ({
    row,
    column: { field },
    $rowIndex: 0,
    $columnIndex: 0,
    $table: table,
  });

  it("对象式 editRender：接管为 slots.default，输入只记本地值（不逐键写回 row）", () => {
    const inputs = [];
    const commits = [];
    const localValues = new Map();
    const { result } = run([
      { field: "name", title: "姓名", editRender: { name: "ElInput" }, alwaysEdit: true },
    ], {
      onAlwaysEditInput: (p) => inputs.push(p),
      onAlwaysEditCommit: (p) => commits.push(p),
      getAlwaysEditValue: (row, field) => localValues.has(field) ? localValues.get(field) : row[field],
    });
    const col = result[0];
    expect(col.editRender).toBeUndefined();
    expect(col.editable).toBeUndefined();
    expect(col.slots.edit).toBeUndefined();
    expect(col.className).toBe(ALWAYS_EDIT_CLASS);

    const row = { id: 1, name: "v1" };
    const vnode = col.slots.default(scopeFor("name", row));
    expect(vnode.type.name || vnode.type.__name).toBe("ElInput");
    expect(vnode.props.modelValue).toBe("v1");
    // 不再挂载即弹出面板（常驻模式不做自动聚焦/弹层），但卸载时会落盘
    expect(vnode.props.onVnodeMounted).toBeUndefined();
    expect(typeof vnode.props.onVnodeUnmounted).toBe("function");
    expect(typeof vnode.props.onBlur).toBe("function");

    // 每次按键：只通知组件记本地值，row 保持不变（避免触发本地排序/过滤重算）
    vnode.props["onUpdate:modelValue"]("v2");
    expect(row.name).toBe("v1");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({ field: "name", value: "v2" });
    localValues.set("name", "v2");
    expect(col.slots.default(scopeFor("name", row)).props.modelValue).toBe("v2");

    // 失焦 → 落盘（写回由 tablePro 侧统一处理）
    vnode.props.onBlur();
    expect(commits).toHaveLength(1);
    expect(commits[0]).toMatchObject({ row, field: "name" });

    // 单元格卸载（虚拟滚动回收）→ 落盘
    vnode.props.onVnodeUnmounted();
    expect(commits).toHaveLength(2);
  });

  it("ElSelect 常驻：options 正常注入，且保留 ignore-clear popperClass", () => {
    const options = [{ label: "开发", value: "dev" }];
    const { result } = run(
      [{ field: "dept", editRender: { name: "ElSelect" }, alwaysEdit: true }],
      { editOptions: { dept: options } },
    );
    const vnode = result[0].slots.default(scopeFor("dept", { id: 2, dept: "dev" }));
    expect(vnode.props.popperClass).toBe("vxe-table--ignore-clear");
    expect(vnode.children.default().length).toBe(1);
  });

  it("函数式 / 字符串式 editRender 也可常驻", () => {
    const userEdit = (params) => h("input", { value: params.cellValue });
    const fnCol = run([{ field: "a", editRender: userEdit, alwaysEdit: true }]).result[0];
    expect(fnCol.editRender).toBeUndefined();
    expect(fnCol.className).toBe(ALWAYS_EDIT_CLASS);
    const fnVnode = fnCol.slots.default(scopeFor("a", { a: "x" }));
    expect(fnVnode.type).toBe("input");
    expect(fnVnode.props.value).toBe("x");

    const slotFn = () => null;
    const strCol = run([{ field: "e", editRender: "edit_e", alwaysEdit: true }], {
      slots: { edit_e: slotFn },
    }).result[0];
    // 字符串插槽会被包装为常驻渲染函数（内部调用外部具名插槽）
    expect(typeof strCol.slots.default).toBe("function");
    expect(strCol.slots.default(scopeFor("e", { e: "y" }))).toBeNull();
    expect(strCol.editRender).toBeUndefined();
    expect(strCol.className).toBe(ALWAYS_EDIT_CLASS);
  });

  it("不支持场景回退普通编辑：TextareaPopoverEdit / 显式 slots.default / 字符串插槽未命中", () => {
    const popover = run([
      { field: "remark", editRender: { name: "TextareaPopoverEdit" }, alwaysEdit: true },
    ]).result[0];
    expect(popover.editRender).toEqual({ name: "TextareaPopoverEdit" });
    expect(typeof popover.slots.edit).toBe("function");
    expect(popover.className).toContain("table-pro__col--textarea-look");
    expect(popover.showOverflow).toBe("tooltip");
    const multiline = "第一行\n第二行";
    expect(popover.slots.default(scopeFor("remark", { remark: multiline })).children).toBe(multiline);

    const explicit = run([
      {
        field: "a",
        editRender: { name: "ElInput" },
        alwaysEdit: true,
        slots: { default: () => null },
      },
    ]).result[0];
    expect(typeof explicit.slots.edit).toBe("function");

    const miss = run([{ field: "e", editRender: "edit_e", alwaysEdit: true }], {
      slots: {},
    }).result[0];
    expect(miss.slots.default).toBeUndefined();
    expect(miss.editRender).toBeUndefined();
  });

  it("render 与 alwaysEdit 同列：常驻编辑器优先接管 slots.default（覆盖 render）", () => {
    const renderFn = (params) => h("span", null, String(params.cellValue));
    const { result } = run([
      {
        field: "name",
        title: "姓名",
        render: renderFn,
        editRender: { name: "ElInput" },
        alwaysEdit: true,
      },
    ]);
    const col = result[0];
    expect(col.editRender).toBeUndefined();
    expect(col.className).toBe(ALWAYS_EDIT_CLASS);

    const row = { id: 1, name: "v1" };
    const vnode = col.slots.default(scopeFor("name", row, "v1"));
    // 不再是 render 的 span，而是 ElInput 编辑器
    expect(vnode.type.name || vnode.type.__name).toBe("ElInput");
    expect(vnode.props.modelValue).toBe("v1");
  });

  it("显式 slots.edit：复用为常驻渲染并移除编辑插槽（函数式 / 字符串式）", () => {
    const userEditSlot = (scope) => h("input", { value: scope.row.a });
    const fnCol = run([
      {
        field: "a",
        editRender: { name: "ElInput" },
        alwaysEdit: true,
        slots: { edit: userEditSlot },
      },
    ]).result[0];
    expect(fnCol.slots.edit).toBeUndefined();
    expect(fnCol.editRender).toBeUndefined();
    expect(fnCol.className).toBe(ALWAYS_EDIT_CLASS);
    const scope = scopeFor("a", { a: "x" }, "x");
    const vnode = fnCol.slots.default(scope);
    expect(vnode.type).toBe("input");
    expect(vnode.props.value).toBe("x");

    const slotFn = () => h("input");
    const strCol = run(
      [
        {
          field: "b",
          editRender: { name: "ElInput" },
          alwaysEdit: true,
          slots: { edit: "edit_b" },
        },
      ],
      { slots: { edit_b: slotFn } },
    ).result[0];
    // 字符串插槽同样被包装为函数，调用后渲染外部具名插槽内容
    expect(typeof strCol.slots.default).toBe("function");
    expect(strCol.slots.default(scopeFor("b", { b: "x" })).type).toBe("input");
    expect(strCol.slots.edit).toBeUndefined();
    expect(strCol.editRender).toBeUndefined();
  });

  it("仅配置 slots.edit（无 editRender）也能启用常驻渲染", () => {
    const userEditSlot = (scope) => h("input", { value: scope.row.d });
    const { result } = run([
      { field: "d", alwaysEdit: true, slots: { edit: userEditSlot } },
    ]);
    const col = result[0];
    expect(col.slots.edit).toBeUndefined();
    expect(col.editRender).toBeUndefined();
    expect(col.className).toBe(ALWAYS_EDIT_CLASS);
    const vnode = col.slots.default(scopeFor("d", { d: "v" }, "v"));
    expect(vnode.type).toBe("input");
    expect(vnode.props.value).toBe("v");
  });

  it("editable=false 时不渲染常驻编辑器（权限控制生效）", () => {
    const { result } = run(
      [{ field: "name", editRender: { name: "ElInput" }, alwaysEdit: true }],
      { editable: false },
    );
    const col = result[0];
    // 与普通对象式相同：editRender 保留（vxe 依赖它渲染编辑图标/激活），但组件不传 editConfig → 不可进入编辑态
    expect(col.className).toBeUndefined();
    expect(typeof col.slots.edit).toBe("undefined");
    // 对象式 label 回退仍生效（仅显示，不可编辑）
    const fallback = col.slots.default(scopeFor("name", { id: 1, name: "v1" }));
    expect(fallback.type).toBe("span");
  });
});

describe("hideColumn / 分组列", () => {
  it("hideColumn 叶子列被过滤", () => {
    const { result } = run([
      { field: "a", params: { hideColumn: true } },
      { field: "b" },
    ]);
    expect(result.map((c) => c.field)).toEqual(["b"]);
  });

  it("分组列递归：子列 hideColumn 过滤；全隐藏时父列一并过滤；父列支持 headerRender", () => {
    const headerFn = (p) => h("span", p.title);
    const { result } = run([
      {
        title: "组1",
        headerRender: headerFn,
        children: [
          { field: "a", params: { hideColumn: true } },
          { field: "b" },
        ],
      },
      { title: "组2", children: [{ field: "c", params: { hideColumn: true } }] },
    ]);
    expect(result).toHaveLength(1);
    const group = result[0];
    expect(group.title).toBe("组1");
    expect(group.children.map((c) => c.field)).toEqual(["b"]);
    expect(typeof group.slots.header).toBe("function");
  });

  it("hideColumn 配置不影响传入的原始列", () => {
    const raw = { field: "a", params: { hideColumn: true } };
    run([raw]);
    expect(raw.params.hideColumn).toBe(true);
  });
});

describe("操作列标记（params.isAction）", () => {
  it("params.isAction === true 的列注入 NO_ELLIPSIS_CLASS", () => {
    const { result } = run([
      { field: "action", title: "操作", params: { isAction: true } },
      { field: "name", title: "姓名" },
    ]);
    expect(result[0].className).toBe(NO_ELLIPSIS_CLASS);
    expect(result[1].className).toBeUndefined();
  });

  it("已有字符串 className 时追加而非覆盖", () => {
    const { result } = run([
      {
        field: "action",
        className: "my-col",
        params: { isAction: true },
      },
    ]);
    expect(result[0].className).toBe(`my-col ${NO_ELLIPSIS_CLASS}`);
  });

  it("已有函数式 className 时包一层，返回结果追加标记类", () => {
    const userFn = () => "fn-col";
    const { result } = run([
      { field: "action", className: userFn, params: { isAction: true } },
    ]);
    expect(typeof result[0].className).toBe("function");
    expect(result[0].className({})).toBe(`fn-col ${NO_ELLIPSIS_CLASS}`);
  });

  it("函数式 className 返回空时仅保留标记类", () => {
    const { result } = run([
      { field: "action", className: () => "", params: { isAction: true } },
    ]);
    expect(result[0].className({})).toBe(NO_ELLIPSIS_CLASS);
  });

  it("isAction 非 true 时不注入", () => {
    const { result } = run([
      { field: "action", params: { isAction: false } },
      { field: "op", params: {} },
    ]);
    expect(result[0].className).toBeUndefined();
    expect(result[1].className).toBeUndefined();
  });
});

describe("导出的列工具函数", () => {
  const cols = [
    { field: "top", children: [{ field: "a" }, { field: "b" }] },
    { field: "c", params: { defParamKey: "ck" } },
  ];

  it("findColumnByField 递归 children 查找", () => {
    expect(findColumnByField(cols, "a").field).toBe("a");
    expect(findColumnByField(cols, "nope")).toBeUndefined();
    expect(findColumnByField(cols, "")).toBeUndefined();
    expect(findColumnByField(null, "a")).toBeUndefined();
  });

  it("forEachLeafColumn 仅遍历叶子列且保持顺序", () => {
    const got = [];
    forEachLeafColumn(cols, (c) => got.push(c.field));
    expect(got).toEqual(["a", "b", "c"]);
  });

  it("resolveParamKey：defParamKey > field > fallback", () => {
    expect(resolveParamKey({ field: "x", params: { defParamKey: "xx" } })).toBe("xx");
    expect(resolveParamKey({ field: "x" })).toBe("x");
    expect(resolveParamKey(null, "fb")).toBe("fb");
  });
});

describe("表头前后缀（headerPrefix / headerSuffix / 提示）", () => {
  it("仅配置提示：映射为 titlePrefix / titleSuffix 的 content，不指定图标（走 vxe 默认问号图标）", () => {
    const { result } = run([
      {
        field: "a",
        title: "姓名",
        headerPrefixTip: "请输入真实姓名",
        headerSuffixTip: "后缀说明",
      },
    ]);
    expect(result[0].titlePrefix).toEqual({ content: "请输入真实姓名" });
    expect(result[0].titleSuffix).toEqual({ content: "后缀说明" });
    expect(result[0].titlePrefix.icon).toBeUndefined();
  });

  it("图标类名 + 提示：同时设置 icon 与 content", () => {
    const { result } = run([
      {
        field: "a",
        title: "账号",
        headerPrefix: "vxe-icon-info-circle-fill",
        headerPrefixTip: "账号全局唯一",
      },
    ]);
    expect(result[0].titlePrefix).toEqual({
      icon: "vxe-icon-info-circle-fill",
      content: "账号全局唯一",
    });
    expect(result[0].titleSuffix).toBeUndefined();
  });

  it("图标对象：保留 iconStatus 与用户自定义 content（提示不覆盖已有 content）", () => {
    const { result } = run([
      {
        field: "a",
        title: "邮箱",
        headerSuffix: {
          icon: "vxe-icon-warning-triangle-fill",
          iconStatus: "warning",
          content: "自定义内容",
        },
        headerSuffixTip: "提示文案",
      },
    ]);
    expect(result[0].titleSuffix).toEqual({
      icon: "vxe-icon-warning-triangle-fill",
      iconStatus: "warning",
      content: "自定义内容",
    });
  });

  it("未配置时不产生 titlePrefix / titleSuffix，且不修改原始列", () => {
    const raw = { field: "a", title: "姓名" };
    const { result } = run([raw]);
    expect(result[0].titlePrefix).toBeUndefined();
    expect(result[0].titleSuffix).toBeUndefined();
    expect(raw.titlePrefix).toBeUndefined();
  });

  it("分组表头父列同样支持前后缀与提示，子列不受影响", () => {
    const { result } = run([
      {
        title: "基本信息",
        headerPrefixTip: "分组说明",
        children: [{ field: "a", title: "姓名" }],
      },
    ]);
    expect(result[0].titlePrefix).toEqual({ content: "分组说明" });
    expect(result[0].children[0].titlePrefix).toBeUndefined();
  });

  it("前后缀图标计入自动列宽（每个 iconWidth=18），不影响原有标题测量", () => {
    const { result } = run([
      { field: "a", title: "用户名", headerPrefixTip: "前", headerSuffixTip: "后" },
    ]);
    // 标题 36 + 前后缀图标 2 * 18 + 内边距 12 = 84
    expect(result[0].minWidth).toBe(84);
  });

  it("自定义表头（headerRender）仍按原规则跳过自动列宽，装饰不影响该行为", () => {
    const { result } = run([
      {
        field: "a",
        title: "手机号",
        headerPrefixTip: "提示",
        headerRender: () => h("span", null, "📱 手机号"),
      },
    ]);
    expect(result[0].minWidth).toBe(120);
    expect(result[0].titlePrefix).toEqual({ content: "提示" });
  });

  it("提示支持函数：content 惰性求值，store 更新后读取到最新文案", () => {
    const tips = { name: "旧提示" };
    const { result } = run([
      { field: "a", title: "姓名", headerPrefixTip: () => tips.name },
    ]);
    expect(result[0].titlePrefix.content).toBe("旧提示");
    tips.name = "新提示（store / 接口更新）";
    expect(result[0].titlePrefix.content).toBe("新提示（store / 接口更新）");
  });

  it("提示支持 ref：赋值后无需重建列即可读取最新文案，图标配置保持", () => {
    const tipRef = ref("");
    const { result } = run([
      {
        field: "a",
        title: "账号",
        headerPrefix: "vxe-icon-info-circle-fill",
        headerPrefixTip: tipRef,
      },
    ]);
    expect(result[0].titlePrefix.content).toBe("");
    tipRef.value = "账号全局唯一";
    expect(result[0].titlePrefix.content).toBe("账号全局唯一");
    expect(result[0].titlePrefix.icon).toBe("vxe-icon-info-circle-fill");
  });

  it("分组父列同样支持动态提示（ref）", () => {
    const tipRef = ref("基础信息说明");
    const { result } = run([
      {
        title: "基本信息",
        headerPrefixTip: tipRef,
        children: [{ field: "a", title: "姓名" }],
      },
    ]);
    expect(result[0].titlePrefix.content).toBe("基础信息说明");
    tipRef.value = "更新后的分组说明";
    expect(result[0].titlePrefix.content).toBe("更新后的分组说明");
  });

  it("动态提示同样计入自动列宽（与文案内容无关）", () => {
    const { result } = run([
      { field: "a", title: "用户名信息", headerPrefixTip: () => "提示" },
    ]);
    // 标题 60 + 前缀图标 18 + 内边距 12 = 90
    expect(result[0].minWidth).toBe(90);
  });

  it("原生 titlePrefix 与 headerPrefix 合并时保留动态 content", () => {
    const tipRef = ref("原生 + 声明式");
    const { result } = run([
      {
        field: "a",
        title: "姓名",
        titlePrefix: { icon: "vxe-icon-user" },
        headerPrefixTip: tipRef,
      },
    ]);
    expect(result[0].titlePrefix.icon).toBe("vxe-icon-user");
    expect(result[0].titlePrefix.content).toBe("原生 + 声明式");
  });
});
