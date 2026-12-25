import { describe, it, expect } from "vitest";
import { buildColumns } from "../../src/components/tablePro/utils/columns.js";

/**
 * ElSelectV2 接入单元测试：复用同一套编辑选项归一化，
 * 以 options prop 传入归一化后的 { label, value } 对象数组（无子节点）。
 */

const scopeFor = (field, row) => ({
  row,
  column: { field },
  cellValue: row ? row[field] : undefined,
  $rowIndex: 0,
  $columnIndex: 0,
  $table: {},
});

const build = (columns, extra = {}) => {
  const editLocalState = {};
  const result = buildColumns({
    columns,
    defaultColumnConfig: {},
    initParam: {},
    slots: {},
    editable: true,
    editOptions: {},
    editOptionKeys: {},
    cellEditProps: {},
    editLocalState,
    resolveEditStateKey: (row, field) => `${row && row.id}:${field}`,
    emit: () => {},
    autoColumnWidth: false,
    columnMinWidth: null,
    editRules: null,
    ...extra,
  });
  return { cols: result, editLocalState };
};

const nameOf = (vnode) => vnode.type.name || vnode.type.__name;

const v2Column = (editRenderExtra = {}) => ({
  field: "f",
  title: "字段",
  editRender: { name: "ElSelectV2", ...editRenderExtra },
});

const renderEdit = (col, row = { id: 1, f: "甲" }) =>
  col.slots.edit(scopeFor("f", row));

describe("ElSelectV2 接入：选项复用同一套归一化", () => {
  it("标量 / 对象 / 混合选项 → 归一化为 props.options，无子节点", () => {
    const { cols } = build([v2Column()], {
      editOptions: {
        f: [
          "甲",
          0,
          false,
          { label: "乙", value: "b" },
          null,
          undefined,
          { value: "c" },
        ],
      },
    });
    const vnode = renderEdit(cols[0]);
    expect(nameOf(vnode)).toBe("ElSelectV2");
    expect(vnode.children).toBeNull();
    expect(vnode.props.options).toEqual([
      { label: "甲", value: "甲" },
      { label: 0, value: 0 },
      { label: false, value: false },
      { label: "乙", value: "b" },
      { label: "c", value: "c" },
    ]);
    // 归一化后固定标准字段名：EP 字段映射同步覆盖为 label / value / disabled
    expect(vnode.props.props).toEqual({
      label: "label",
      value: "value",
      disabled: "disabled",
    });
    // 与 ElSelect 一致：自动展开 + 弹出面板 ignore-clear 保护
    expect(typeof vnode.props.onVnodeMounted).toBe("function");
    expect(vnode.props.popperClass).toBe("vxe-table--ignore-clear");
  });

  it("editOptionKeys / 列级 fieldNames 映射生效，且 EP props 多出的配置保留", () => {
    const { cols } = build(
      [
        v2Column({
          fieldNames: { label: "title", value: "id" },
          props: { placeholder: "请选择", props: { options: "children" } },
        }),
      ],
      {
        editOptionKeys: { label: "name", value: "code" },
        editOptions: {
          f: [{ name: "旧甲", code: "old", title: "新甲", id: "a" }],
        },
      },
    );
    const vnode = renderEdit(cols[0]);
    expect(vnode.props.options[0]).toMatchObject({
      label: "新甲",
      value: "a",
    });
    expect(vnode.props.props).toMatchObject({
      label: "label",
      value: "value",
      disabled: "disabled",
      // 字段映射里其它键（如分组子选项键）原样保留
      options: "children",
    });
    expect(vnode.props.placeholder).toBe("请选择");
  });

  it("表级 editOptionKeys 与项级 disabled 字段映射生效", () => {
    const { cols } = build([v2Column()], {
      editOptionKeys: { label: "name", value: "code", disabled: "off" },
      editOptions: {
        f: [
          { name: "甲", code: "a", off: true },
          { name: "乙", code: "b", off: false },
        ],
      },
    });
    const options = renderEdit(cols[0]).props.options;
    expect(options[0]).toMatchObject({ label: "甲", value: "a", disabled: true });
    expect(options[1]).toMatchObject({ label: "乙", value: "b", disabled: false });
  });

  it("选项来源优先级：cellEditProps.options > editRender.options > props.options > editOptions", () => {
    const make = (over = {}) =>
      build(
        [
          v2Column({
            options: ["顶层选项"],
            props: { options: ["props 选项"], placeholder: "请选择" },
            ...over.editRenderExtra,
          }),
        ],
        {
          editOptions: { f: ["editOptions 选项"] },
          cellEditProps: over.cellEditProps || {},
        },
      ).cols[0];

    const valuesOf = (col) =>
      renderEdit(col).props.options.map((o) => o.value);

    expect(valuesOf(make())).toEqual(["顶层选项"]);
    expect(
      valuesOf(make({ editRenderExtra: { options: undefined } })),
    ).toEqual(["props 选项"]);
    expect(
      valuesOf(
        make({
          editRenderExtra: { options: undefined },
          cellEditProps: { f: { options: ["公共 props 选项"] } },
        }),
      ),
    ).toEqual(["公共 props 选项"]);
    expect(
      valuesOf(
        make({
          editRenderExtra: { options: undefined, props: { placeholder: "请选择" } },
        }),
      ),
    ).toEqual(["editOptions 选项"]);
  });

  it("editRender.props.options 直接给字符串 / 数字 / 布尔数组也能归一化（原生仅支持对象）", () => {
    const { cols } = build([
      v2Column({ props: { options: ["甲", 0, false, null, "乙"] } }),
    ]);
    expect(renderEdit(cols[0]).props.options).toEqual([
      { label: "甲", value: "甲" },
      { label: 0, value: 0 },
      { label: false, value: false },
      { label: "乙", value: "乙" },
    ]);
  });

  it("空数组也是有效来源：高优先级空数组不会被低优先级选项覆盖", () => {
    const { cols } = build([v2Column()], {
      editOptions: { f: ["editOptions"] },
      cellEditProps: { f: { options: [] } },
    });
    expect(renderEdit(cols[0]).props.options).toEqual([]);

    const { cols: topLevel } = build([v2Column({ options: [] })], {
      editOptions: { f: ["editOptions"] },
    });
    expect(renderEdit(topLevel[0]).props.options).toEqual([]);
  });

  it("cellEditProps[field].props 可作为 ElSelectV2 字段映射", () => {
    const { cols } = build(
      [v2Column({ props: { options: [{ name: "甲", code: "a" }] } })],
      {
        cellEditProps: { f: { props: { label: "name", value: "code" } } },
      },
    );
    const vnode = renderEdit(cols[0]);
    expect(vnode.props.options[0]).toMatchObject({ label: "甲", value: "a" });
    expect(vnode.props.props.label).toBe("label");
    expect(vnode.props.props.value).toBe("value");
  });

  it("原生写法：editRender.props.options + editRender.props.props 字段映射，归一化后仍可正常工作", () => {
    const { cols } = build(
      [
        v2Column({
          props: {
            options: [
              { name: "甲", code: "a", off: false },
              { name: "乙", code: "b", off: true },
            ],
            props: { label: "name", value: "code", disabled: "off" },
          },
        }),
      ],
      { editOptions: { f: ["不应使用"] } },
    );
    const vnode = renderEdit(cols[0]);
    expect(vnode.props.options).toEqual([
      { name: "甲", code: "a", off: false, label: "甲", value: "a", disabled: false },
      { name: "乙", code: "b", off: true, label: "乙", value: "b", disabled: true },
    ]);
    // EP 字段映射被归一化为标准键，避免与 fieldNames 归一化结果冲突
    expect(vnode.props.props).toEqual({
      label: "label",
      value: "value",
      disabled: "disabled",
    });
    // mergeEditCompProps 展开的 EP 字段映射同名字段不应残留为组件 props
    expect(vnode.props.label).toBeUndefined();
    expect(vnode.props.value).toBeUndefined();
    expect(vnode.props.disabled).toBeUndefined();
  });

  it("EP 字段映射的 disabled 字符串不污染组件 disabled；直接设置的布尔 disabled 仍保留", () => {
    const mapping = { label: "name", value: "code", disabled: "off" };
    const rawOptions = [{ name: "甲", code: "a", off: false }];

    const { cols: plain } = build(
      [v2Column({ props: { options: rawOptions, props: mapping } })],
    );
    expect(renderEdit(plain[0]).props.disabled).toBeUndefined();

    const { cols: forced } = build(
      [
        v2Column({
          props: { disabled: true, options: rawOptions, props: mapping },
        }),
      ],
    );
    expect(renderEdit(forced[0]).props.disabled).toBe(true);

    const { cols: forcedFalse } = build(
      [
        v2Column({
          props: { disabled: false, options: rawOptions, props: mapping },
        }),
      ],
    );
    expect(renderEdit(forcedFalse[0]).props.disabled).toBe(false);
  });

  it("多选：multiple 与数组 modelValue 原样保留", () => {
    const { cols } = build(
      [v2Column({ props: { multiple: true, collapseTags: true } })],
      { editOptions: { f: ["甲", "乙", "丙"] } },
    );
    const vnode = renderEdit(cols[0], { id: 1, f: ["甲"] });
    expect(vnode.props.multiple).toBe(true);
    expect(vnode.props.collapseTags).toBe(true);
    expect(vnode.props.modelValue).toEqual(["甲"]);
    expect(vnode.props.options.map((o) => o.value)).toEqual(["甲", "乙", "丙"]);
    expect(vnode.props.popperClass).toBe("vxe-table--ignore-clear");
  });

  it("用户 popperClass 与 ignore-clear 合并", () => {
    const { cols } = build([v2Column({ props: { popperClass: "my-popper" } })], {
      editOptions: { f: ["甲"] },
    });
    expect(renderEdit(cols[0]).props.popperClass).toBe(
      "vxe-table--ignore-clear my-popper",
    );
  });

  it("非编辑态 label 回退：字符串选项 / 自定义映射 / 多选数组 / 对象值", () => {
    const { cols: stringCols } = build([v2Column()], {
      editOptions: { f: ["甲", "乙"] },
    });
    const stringCol = stringCols[0];
    expect(
      stringCol.slots.default(scopeFor("f", { id: 1, f: "乙" })).children,
    ).toBe("乙");

    const { cols: mappedCols } = build([v2Column()], {
      editOptionKeys: { label: "name", value: "code" },
      editOptions: {
        f: [
          { name: "管理员", code: "admin" },
          { name: "访客", code: "viewer" },
        ],
      },
    });
    expect(
      mappedCols[0].slots.default(scopeFor("f", { id: 1, f: "viewer" })).children,
    ).toBe("访客");

    const { cols: multiCols } = build(
      [v2Column({ props: { multiple: true } })],
      { editOptions: { f: ["甲", "乙"] } },
    );
    const multiFallback = multiCols[0].slots.default(
      scopeFor("f", { id: 1, f: ["甲", "乙"] }),
    );
    expect(multiFallback.children.map((c) => c.children)).toEqual(["甲", "乙"]);

    const { cols: objectCols } = build([v2Column()], {
      editOptions: {
        f: [
          { label: "研发部", value: { id: "dev" } },
          { label: "产品部", value: { id: "product" } },
        ],
      },
    });
    expect(
      objectCols[0].slots.default(
        scopeFor("f", { id: 1, f: { id: "product" } }),
      ).children,
    ).toBe("产品部");
  });

  it("alwaysEdit 常驻：slots.default 渲染 ElSelectV2（归一化 options + 写回钩子）", () => {
    const { cols } = build([{ ...v2Column({ props: { placeholder: "请选择" } }), alwaysEdit: true }], {
      editOptions: { f: ["甲", "乙"] },
    });
    const col = cols[0];
    expect(col.editRender).toBeUndefined();
    expect(col.className).toContain("table-pro__col--always-edit");
    const vnode = col.slots.default(scopeFor("f", { id: 1, f: "甲" }));
    expect(nameOf(vnode)).toBe("ElSelectV2");
    expect(vnode.props.options.map((o) => o.value)).toEqual(["甲", "乙"]);
    expect(vnode.props.popperClass).toBe("vxe-table--ignore-clear");
    expect(typeof vnode.props.onBlur).toBe("function");
    expect(typeof vnode.props.onVnodeUnmounted).toBe("function");
  });

  it("editable=false：不生成编辑插槽，label 回退仍生效", () => {
    const { cols } = build([v2Column()], {
      editable: false,
      editOptions: { f: ["甲", "乙"] },
    });
    const col = cols[0];
    expect(col.editable).toBeUndefined();
    expect(col.slots.edit).toBeUndefined();
    expect(
      col.slots.default(scopeFor("f", { id: 1, f: "乙" })).children,
    ).toBe("乙");
  });
});

describe("ElSelectV2 接入：渲染期响应性与缓存复用", () => {
  it("重复渲染同一列返回缓存 options；push / 字段修改 / 整体替换后同步更新", () => {
    const ctx = {
      editOptions: {
        f: [
          { name: "甲", code: "a" },
          { name: "乙", code: "b" },
        ],
      },
      editOptionKeys: { label: "name", value: "code" },
    };
    const { cols } = build([v2Column()], ctx);
    const col = cols[0];
    const optionsOf = () => renderEdit(col).props.options;

    const first = optionsOf();
    const second = optionsOf();
    // 未变化时返回同一缓存数组（ElSelectV2 大列表避免重复归一化）
    expect(second).toBe(first);
    expect(second.map((o) => o.label)).toEqual(["甲", "乙"]);

    // 原地修改选项字段
    ctx.editOptions.f[0].name = "甲甲";
    const afterFieldChange = optionsOf();
    expect(afterFieldChange.map((o) => o.label)).toEqual(["甲甲", "乙"]);

    // 原地 push
    ctx.editOptions.f.push({ name: "丙", code: "c" });
    const afterPush = optionsOf();
    expect(afterPush.map((o) => o.value)).toEqual(["a", "b", "c"]);

    // 整体替换
    ctx.editOptions.f = ["新选项"];
    const afterReplace = optionsOf();
    expect(afterReplace).toEqual([{ label: "新选项", value: "新选项" }]);
  });

  it("切换字段映射后缓存互不串用", () => {
    const ctx = {
      editOptions: { f: [{ name: "甲", code: "a", label: "L", value: "V" }] },
      editOptionKeys: {},
    };
    const { cols } = build([v2Column()], ctx);
    const col = cols[0];
    const defaultOptions = renderEdit(col).props.options;
    expect(defaultOptions[0]).toMatchObject({ label: "L", value: "V" });

    ctx.editOptionKeys.label = "name";
    ctx.editOptionKeys.value = "code";
    expect(renderEdit(col).props.options[0]).toMatchObject({
      label: "甲",
      value: "a",
    });
  });

  it("不影响原有 ElSelect（仍渲染 ElOption 子节点）与 ElCascader props.options", () => {
    const { cols } = build(
      [
        { field: "a", editRender: { name: "ElSelect" } },
        {
          field: "b",
          editRender: {
            name: "ElCascader",
            props: { options: [{ value: "zj", label: "浙江" }] },
          },
        },
      ],
      { editOptions: { a: ["甲", "乙"] } },
    );
    const selectVnode = cols[0].slots.edit(scopeFor("a", { id: 1, a: "甲" }));
    expect(nameOf(selectVnode)).toBe("ElSelect");
    expect(selectVnode.children.default()).toHaveLength(2);
    const cascader = cols[1].slots.edit(scopeFor("b", { id: 1, b: ["zj"] }));
    expect(cascader.props.options).toEqual([{ value: "zj", label: "浙江" }]);
  });
});
