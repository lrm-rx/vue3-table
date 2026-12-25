import { describe, it, expect } from "vitest";
import { buildColumns } from "../../src/components/tablePro/utils/columns.js";

/**
 * 编辑选项归一化矩阵测试：
 *   控件（Select / Select multiple / Radio / RadioButton / Checkbox / CheckboxButton）
 *   × 选项形态（字符串 / 数字 / 布尔 / 标准对象 / 仅 label / 仅 value / 混合空项 / 自定义字段）
 *   × 编辑模式（普通编辑 / alwaysEdit 常驻 / 非编辑态 label 回退）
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

const childrenOf = (vnode) => vnode.children.default();

const CONTROLS = [
  { label: "ElSelect", editName: "ElSelect", group: "ElSelect", child: "ElOption", kind: "select" },
  {
    label: "ElSelect(multiple)",
    editName: "ElSelect",
    props: { multiple: true },
    group: "ElSelect",
    child: "ElOption",
    kind: "select",
    multiple: true,
  },
  { label: "ElRadio", editName: "ElRadio", group: "ElRadioGroup", child: "ElRadio", kind: "choice" },
  {
    label: "ElRadioButton",
    editName: "ElRadioButton",
    group: "ElRadioGroup",
    child: "ElRadioButton",
    kind: "choice",
  },
  { label: "ElCheckbox", editName: "ElCheckbox", group: "ElCheckboxGroup", child: "ElCheckbox", kind: "choice" },
  {
    label: "ElCheckboxButton",
    editName: "ElCheckboxButton",
    group: "ElCheckboxGroup",
    child: "ElCheckboxButton",
    kind: "choice",
  },
];

const FORMS = [
  {
    label: "字符串数组",
    options: ["甲", "乙", "丙"],
    expected: [
      { label: "甲", value: "甲" },
      { label: "乙", value: "乙" },
      { label: "丙", value: "丙" },
    ],
  },
  {
    label: "数字数组（含 0）",
    options: [0, 1, 2],
    expected: [
      { label: 0, value: 0 },
      { label: 1, value: 1 },
      { label: 2, value: 2 },
    ],
  },
  {
    label: "布尔数组",
    options: [false, true],
    expected: [
      { label: false, value: false },
      { label: true, value: true },
    ],
  },
  {
    label: "标准对象",
    options: [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ],
    expected: [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ],
  },
  {
    label: "仅 label 对象",
    options: [{ label: "甲" }, { label: "乙" }],
    expected: [
      { label: "甲", value: "甲" },
      { label: "乙", value: "乙" },
    ],
  },
  {
    label: "仅 value 对象",
    options: [{ value: "a" }, { value: "b" }],
    expected: [
      { label: "a", value: "a" },
      { label: "b", value: "b" },
    ],
  },
  {
    label: "混合数组 + 空项",
    options: ["甲", null, { label: "乙", value: "b" }, undefined, 0, false],
    expected: [
      { label: "甲", value: "甲" },
      { label: "乙", value: "b" },
      { label: 0, value: 0 },
      { label: false, value: false },
    ],
  },
  {
    label: "自定义字段（列级 editRender.fieldNames）",
    options: [
      { name: "甲", code: "a" },
      { name: "乙", code: "b" },
    ],
    fieldNames: { label: "name", value: "code" },
    expected: [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ],
  },
  {
    label: "自定义字段（表级 editOptionKeys）",
    options: [
      { name: "甲", code: "a" },
      { name: "乙", code: "b" },
    ],
    globalKeys: { label: "name", value: "code" },
    expected: [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ],
  },
];

const makeColumn = (control, form, extraEditRender = {}) => ({
  field: "f",
  title: "字段",
  editRender: {
    name: control.editName,
    ...(control.props ? { props: { ...control.props } } : {}),
    ...(form.fieldNames ? { fieldNames: form.fieldNames } : {}),
    ...extraEditRender,
  },
});

const assertChildren = (children, control, expected) => {
  expect(children).toHaveLength(expected.length);
  children.forEach((child, index) => {
    expect(nameOf(child)).toBe(control.child);
    expect(child.props.value).toEqual(expected[index].value);
    if (control.kind === "select") {
      expect(child.props.label).toEqual(expected[index].label);
    } else {
      // Radio / Checkbox 子项：label 绑定的就是选中值，展示文本由默认插槽提供
      expect(child.props.label).toEqual(expected[index].value);
    }
    expect(child.children.default()).toEqual(expected[index].label);
  });
};

describe("编辑选项矩阵：控件 × 选项形态（普通编辑模式）", () => {
  CONTROLS.forEach((control) => {
    FORMS.forEach((form) => {
      it(`${control.label} × ${form.label}`, () => {
        const { cols } = build([makeColumn(control, form)], {
          editOptions: { f: form.options },
          editOptionKeys: form.globalKeys || {},
        });
        const col = cols[0];
        const vnode = col.slots.edit(
          scopeFor("f", { id: 1, f: form.expected[0].value }),
        );
        expect(nameOf(vnode)).toBe(control.group);
        if (control.multiple) expect(vnode.props.multiple).toBe(true);
        const children = childrenOf(vnode);
        assertChildren(children, control, form.expected);
        // 选项值原样绑定（不丢数字 / 布尔 / 对象类型）
        children.forEach((child, index) => {
          expect(typeof child.props.value).toBe(
            typeof form.expected[index].value,
          );
        });
      });
    });
  });
});

describe("编辑选项矩阵：控件 × 选项形态（alwaysEdit 常驻编辑器）", () => {
  const ALWAYS_FORMS = [
    FORMS[0],
    FORMS[3],
    FORMS[6],
    FORMS[7],
    FORMS[8],
  ];
  CONTROLS.forEach((control) => {
    ALWAYS_FORMS.forEach((form) => {
      it(`${control.label} × ${form.label}`, () => {
        const { cols } = build(
          [{ ...makeColumn(control, form), alwaysEdit: true }],
          {
            editOptions: { f: form.options },
            editOptionKeys: form.globalKeys || {},
          },
        );
        const col = cols[0];
        expect(col.editRender).toBeUndefined();
        const vnode = col.slots.default(
          scopeFor("f", { id: 1, f: form.expected[0].value }),
        );
        expect(nameOf(vnode)).toBe(control.group);
        if (control.multiple) expect(vnode.props.multiple).toBe(true);
        assertChildren(childrenOf(vnode), control, form.expected);
      });
    });
  });
});

describe("编辑选项矩阵：label 回退（非编辑态 / 不可编辑态）", () => {
  const SINGLE_VALUE_CONTROLS = CONTROLS.filter(
    (control) => !control.multiple && control.editName !== "ElCheckbox" &&
      control.editName !== "ElCheckboxButton",
  );

  SINGLE_VALUE_CONTROLS.forEach((control) => {
    it(`${control.label}：单值按 label/value 映射回显（含数字 / 布尔）`, () => {
      const { cols } = build([makeColumn(control, FORMS[3])], {
        editOptions: { f: FORMS[3].options },
      });
      const col = cols[0];
      // 新对象 / 字符串数字宽松匹配
      expect(vnodeText(col.slots.default(scopeFor("f", { id: 1, f: "b" })))).toBe("乙");
      expect(
        vnodeText(col.slots.default(scopeFor("f", { id: 1, f: "b" }))),
      ).toBe("乙");

      const numeric = build([makeColumn(control, FORMS[1])], {
        editOptions: { f: [0, 1, 2] },
      });
      const numCol = numeric.cols[0];
      expect(vnodeText(numCol.slots.default(scopeFor("f", { id: 1, f: 0 })))).toBe("0");
      expect(vnodeText(numCol.slots.default(scopeFor("f", { id: 1, f: "1" })))).toBe("1");
      expect(vnodeText(numCol.slots.default(scopeFor("f", { id: 1, f: 9 })))).toBe("9");
    });

    it(`${control.label}：对象值按内容深度比较，未知对象不显示 [object Object]`, () => {
      const options = [
        { label: "研发部", value: { id: "dev" } },
        { label: "产品部", value: { id: "product" } },
      ];
      const { cols } = build([makeColumn(control, FORMS[3])], {
        editOptions: { f: options },
      });
      const col = cols[0];
      // 不同引用的同内容对象应命中选项 label
      expect(
        vnodeText(col.slots.default(scopeFor("f", { id: 1, f: { id: "product" } }))),
      ).toBe("产品部");
      expect(
        vnodeText(col.slots.default(scopeFor("f", { id: 1, f: { id: "dev" } }))),
      ).toBe("研发部");
      // 未命中：优先显示对象文本字段，其次 JSON，不显示第一个选项
      expect(
        vnodeText(col.slots.default(scopeFor("f", { id: 1, f: { id: "x" } }))),
      ).toBe('{"id":"x"}');
      expect(
        vnodeText(
          col.slots.default(scopeFor("f", { id: 1, f: { label: "外部部门" } })),
        ),
      ).toBe("外部部门");
    });
  });

  const MULTI_VALUE_CONTROLS = CONTROLS.filter(
    (control) =>
      control.multiple ||
      control.editName === "ElCheckbox" ||
      control.editName === "ElCheckboxButton",
  );
  MULTI_VALUE_CONTROLS.forEach((control) => {
    it(`${control.label}：数组值逐个映射 label（字符串值 / 对象值）`, () => {
      const { cols } = build([makeColumn(control, FORMS[0])], {
        editOptions: { f: ["前端", "后端", "测试"] },
      });
      const col = cols[0];
      const fallback = col.slots.default(
        scopeFor("f", { id: 1, f: ["前端", "测试"] }),
      );
      expect(fallback.type).toBe("span");
      expect(fallback.children).toHaveLength(2);
      expect(fallback.children.map((c) => c.children)).toEqual(["前端", "测试"]);

      const objectVals = build([makeColumn(control, FORMS[3])], {
        editOptions: {
          f: [
            { label: "研发部", value: { id: "dev" } },
            { label: "产品部", value: { id: "product" } },
          ],
        },
      });
      const objectCol = objectVals.cols[0];
      const objectFallback = objectCol.slots.default(
        scopeFor("f", {
          id: 1,
          f: [{ id: "product" }, { id: "dev" }],
        }),
      );
      expect(objectFallback.children.map((c) => c.children)).toEqual([
        "产品部",
        "研发部",
      ]);
    });

    it(`${control.label}：空数组 / null / undefined 回退不崩溃`, () => {
      const { cols } = build([makeColumn(control, FORMS[0])], {
        editOptions: { f: ["甲", "乙"] },
      });
      const col = cols[0];
      const empty = col.slots.default(scopeFor("f", { id: 1, f: [] }));
      expect(empty.type).toBe("span");
      expect(empty.children).toEqual([]);
      expect(vnodeText(col.slots.default(scopeFor("f", { id: 1, f: null })))).toBe("");
      expect(vnodeText(col.slots.default(scopeFor("f", { id: 1, f: undefined })))).toBe("");
    });
  });

  it("editable=false：不生成编辑插槽，label 回退仍按字符串选项显示", () => {
    const { cols } = build(
      [
        {
          field: "dept",
          editRender: { name: "ElSelect" },
        },
      ],
      { editable: false, editOptions: { dept: ["研发部", "产品部"] } },
    );
    const col = cols[0];
    expect(col.editable).toBeUndefined();
    expect(col.slots.edit).toBeUndefined();
    expect(vnodeText(col.slots.default(scopeFor("dept", { id: 1, dept: "产品部" })))).toBe("产品部");
  });

  it("值为数组的选项：优先整体匹配（区间 / 路径型选项）", () => {
    const { cols } = build(
      [{ field: "range", editRender: { name: "ElSelect" } }],
      {
        editOptions: {
          range: [
            { label: "低区间", value: [0, 10] },
            { label: "高区间", value: [10, 20] },
          ],
        },
      },
    );
    const fallback = cols[0].slots.default(
      scopeFor("range", { id: 1, range: [10, 20] }),
    );
    // 整体命中时直接显示 label，而不是把数组拆成两个值逐个查找
    expect(fallback.children).toBe("高区间");
  });

  it("未命中选项的标量值：字符串 / 数字原样展示", () => {
    const { cols } = build(
      [{ field: "dept", editRender: { name: "ElSelect" } }],
      { editOptions: { dept: ["甲"] } },
    );
    expect(vnodeText(cols[0].slots.default(scopeFor("dept", { id: 1, dept: "外部" })))).toBe("外部");
    expect(vnodeText(cols[0].slots.default(scopeFor("dept", { id: 1, dept: 123 })))).toBe("123");
  });
});

describe("编辑选项：控件专属字段映射与属性透传", () => {
  it("disabled / props（disabled / border）透传，且不可覆盖 label / value", () => {
    const { cols } = build(
      [{ field: "f", editRender: { name: "ElSelect" } }],
      {
        editOptions: {
          f: [
            {
              label: "甲",
              value: "a",
              disabled: true,
              props: { border: true, disabled: false, label: "非法覆盖", value: "bad" },
            },
            { label: "乙", value: "b", props: { disabled: true } },
          ],
        },
      },
    );
    const children = childrenOf(
      cols[0].slots.edit(scopeFor("f", { id: 1, f: "a" })),
    );
    // props.disabled 覆盖顶层 disabled（与 formPro 的 props 透传语义一致）
    expect(children[0].props.disabled).toBe(false);
    expect(children[0].props.border).toBe(true);
    // label / value 由选项本身决定
    expect(children[0].props.label).toBe("甲");
    expect(children[0].props.value).toBe("a");
    expect(children[1].props.disabled).toBe(true);
  });

  it("自定义 disabled 字段名（表级 editOptionKeys）映射到子项 disabled", () => {
    const { cols } = build(
      [{ field: "f", editRender: { name: "ElRadio" } }],
      {
        editOptionKeys: { label: "name", value: "code", disabled: "off" },
        editOptions: {
          f: [
            { name: "甲", code: "a", off: true },
            { name: "乙", code: "b", off: false },
          ],
        },
      },
    );
    const children = childrenOf(
      cols[0].slots.edit(scopeFor("f", { id: 1, f: "a" })),
    );
    expect(children[0].props.disabled).toBe(true);
    expect(children[1].props.disabled).toBe(false);
    expect(children[0].children.default()).toBe("甲");
  });

  it("Element Plus 原生 props 字段映射（RadioGroup 的 :props）作为列级映射生效", () => {
    const { cols } = build(
      [
        {
          field: "f",
          editRender: {
            name: "ElRadio",
            props: {
              // ElRadioGroup 的 :props（字段映射）
              props: { label: "name", value: "code" },
              // 选项数组通过 props.options 传入（原生 options 写法）
              options: [
                { name: "甲", code: "a" },
                { name: "乙", code: "b" },
              ],
            },
          },
        },
      ],
      { editOptionKeys: { label: "label", value: "value" } },
    );
    const vnode = cols[0].slots.edit(scopeFor("f", { id: 1, f: "a" }));
    const children = childrenOf(vnode);
    expect(children.map((c) => c.children.default())).toEqual(["甲", "乙"]);
    expect(children.map((c) => c.props.value)).toEqual(["a", "b"]);
    // options 已被归一化消费，不再作为 prop 传给 RadioGroup
    expect(vnode.props.options).toBeUndefined();
  });

  it("cellEditProps[field].props 的 Element Plus 字段映射同样生效", () => {
    const { cols } = build(
      [
        {
          field: "f",
          editRender: {
            name: "ElCheckbox",
            props: { options: [{ name: "甲", code: "a" }] },
          },
        },
      ],
      {
        cellEditProps: { f: { props: { label: "name", value: "code" } } },
      },
    );
    const vnode = cols[0].slots.edit(scopeFor("f", { id: 1, f: ["a"] }));
    const children = childrenOf(vnode);
    expect(children[0].props.value).toBe("a");
    expect(children[0].children.default()).toBe("甲");
  });

  it("字段映射部分合并：列级只覆盖 label 时，value 沿用表级 editOptionKeys", () => {
    const { cols } = build(
      [
        {
          field: "f",
          editRender: {
            name: "ElSelect",
            fieldNames: { label: "title" },
          },
        },
      ],
      {
        editOptionKeys: { label: "name", value: "code" },
        editOptions: {
          f: [{ title: "管理员", name: "x", code: "admin" }],
        },
      },
    );
    const children = childrenOf(
      cols[0].slots.edit(scopeFor("f", { id: 1, f: "admin" })),
    );
    expect(children[0].props.label).toBe("管理员");
    expect(children[0].props.value).toBe("admin");
  });

  it("列级 editRender.fieldNames 优先于 Element Plus props 映射与表级 editOptionKeys", () => {
    const { cols } = build(
      [
        {
          field: "f",
          editRender: {
            name: "ElRadio",
            fieldNames: { label: "title", value: "id" },
            props: {
              props: { label: "name", value: "code" },
              options: [{ name: "原生", code: "x", title: "列级", id: "1" }],
            },
          },
        },
      ],
      { editOptionKeys: { label: "globalLabel", value: "globalValue" } },
    );
    const children = childrenOf(
      cols[0].slots.edit(scopeFor("f", { id: 1, f: "1" })),
    );
    expect(children[0].props.value).toBe("1");
    expect(children[0].children.default()).toBe("列级");
  });

  it("ElSelect.props.multiple 与 cellEditProps.multiple 生效（多选选项完整）", () => {
    const { cols } = build(
      [{ field: "f", editRender: { name: "ElSelect" } }],
      {
        editOptions: { f: ["甲", "乙"] },
        cellEditProps: { f: { multiple: true, placeholder: "请选择" } },
      },
    );
    const vnode = cols[0].slots.edit(scopeFor("f", { id: 1, f: ["甲"] }));
    expect(vnode.props.multiple).toBe(true);
    expect(vnode.props.placeholder).toBe("请选择");
    expect(childrenOf(vnode)).toHaveLength(2);
  });
});

describe("编辑选项：渲染期响应性（槽函数每次调用重新归一化）", () => {
  it("替换 / 原地修改 editOptions 数组后再次渲染，新选项立即生效", () => {
    const ctx = {
      editOptions: { f: ["甲", "乙"] },
      editOptionKeys: {},
    };
    const { cols } = build(
      [{ field: "f", editRender: { name: "ElSelect" } }],
      ctx,
    );
    const col = cols[0];
    const values = () =>
      childrenOf(col.slots.edit(scopeFor("f", { id: 1, f: "甲" }))).map(
        (c) => c.props.value,
      );

    expect(values()).toEqual(["甲", "乙"]);
    // 原地 push
    ctx.editOptions.f.push("丙");
    expect(values()).toEqual(["甲", "乙", "丙"]);
    // 原地修改选项对象字段
    ctx.editOptions.f[0] = { label: "甲甲", value: "甲" };
    const labels = () =>
      childrenOf(col.slots.edit(scopeFor("f", { id: 1, f: "甲" }))).map(
        (c) => c.props.label,
      );
    expect(labels()[0]).toBe("甲甲");
    // 整体替换
    ctx.editOptions.f = ["新"];
    expect(values()).toEqual(["新"]);
  });

  it("editOptionKeys 在渲染期读取，变化后映射立即生效", () => {
    const ctx = {
      editOptions: { f: [{ name: "甲", code: "a" }] },
      editOptionKeys: {},
    };
    const { cols } = build(
      [{ field: "f", editRender: { name: "ElSelect" } }],
      ctx,
    );
    const col = cols[0];
    const children = () =>
      childrenOf(col.slots.edit(scopeFor("f", { id: 1, f: "a" })));
    // 默认映射无法识别 { name, code } → 无子项
    expect(children()).toHaveLength(0);
    // 原地补充映射字段（真实组件中 props.editOptionKeys 为响应式对象，渲染期读取）
    ctx.editOptionKeys.label = "name";
    ctx.editOptionKeys.value = "code";
    expect(children()).toHaveLength(1);
    expect(children()[0].props.label).toBe("甲");
    expect(children()[0].props.value).toBe("a");
  });

  it("选项数组为空 / 来源类型非法时不抛错（安全回退为空数组）", () => {
    const { cols } = build(
      [
        {
          field: "f",
          editRender: {
            name: "ElSelect",
            options: "不是数组",
            props: { options: { a: 1 } },
          },
        },
      ],
      {
        editOptions: { f: "也不是数组" },
        cellEditProps: { f: { options: 123 } },
      },
    );
    const vnode = cols[0].slots.edit(scopeFor("f", { id: 1, f: "x" }));
    expect(nameOf(vnode)).toBe("ElSelect");
    expect(childrenOf(vnode)).toEqual([]);
  });
});

// 递归拼接 vnode 文本（用于 label 回退展示断言）
function vnodeText(vnode) {
  if (vnode === null || vnode === undefined || typeof vnode === "boolean") return "";
  if (typeof vnode === "string" || typeof vnode === "number") return String(vnode);
  if (Array.isArray(vnode)) return vnode.map(vnodeText).join("");
  if (typeof vnode !== "object") return "";
  const { children } = vnode;
  if (children === null || children === undefined) return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(vnodeText).join("");
  if (typeof children === "object" && typeof children.default === "function") {
    return vnodeText(children.default());
  }
  return "";
}

describe("编辑选项矩阵：ElSelectV2 × 选项形态（复用同一套归一化）", () => {
  const makeV2Column = (form, multiple = false) => ({
    field: "f",
    title: "字段",
    editRender: {
      name: "ElSelectV2",
      ...(multiple ? { props: { multiple: true } } : {}),
      ...(form.fieldNames ? { fieldNames: form.fieldNames } : {}),
    },
  });

  FORMS.forEach((form) => {
    it(`ElSelectV2 × ${form.label}`, () => {
      const { cols } = build([makeV2Column(form)], {
        editOptions: { f: form.options },
        editOptionKeys: form.globalKeys || {},
      });
      const col = cols[0];
      const vnode = col.slots.edit(
        scopeFor("f", { id: 1, f: form.expected[0].value }),
      );
      expect(nameOf(vnode)).toBe("ElSelectV2");
      // ElSelectV2 不走子节点，统一经 options prop 传入
      expect(vnode.children).toBeNull();
      expect(
        vnode.props.options.map((o) => ({ label: o.label, value: o.value })),
      ).toEqual(form.expected);
      expect(vnode.props.props).toEqual({
        label: "label",
        value: "value",
        disabled: "disabled",
      });
      expect(typeof vnode.props.onVnodeMounted).toBe("function");
      // 非编辑态 label 回退与 ElSelect 一致
      const fallback = col.slots.default(
        scopeFor("f", { id: 1, f: form.expected[1].value }),
      );
      expect(vnodeText(fallback)).toBe(String(form.expected[1].label));
    });

    it(`ElSelectV2(multiple) × ${form.label}`, () => {
      const { cols } = build([makeV2Column(form, true)], {
        editOptions: { f: form.options },
        editOptionKeys: form.globalKeys || {},
      });
      const vnode = cols[0].slots.edit(
        scopeFor("f", { id: 1, f: form.expected[0].value }),
      );
      expect(nameOf(vnode)).toBe("ElSelectV2");
      expect(vnode.props.multiple).toBe(true);
      expect(
        vnode.props.options.map((o) => ({ label: o.label, value: o.value })),
      ).toEqual(form.expected);
    });
  });
});
