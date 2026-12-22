import { describe, it, expect } from "vitest";
import {
  applyColumnPatches,
  mergeColumnConfig,
} from "../../src/components/tablePro/utils/columnPatch.js";
import { buildColumns } from "../../src/components/tablePro/utils/columns.js";

const makeColumns = () => [
  { field: "name", title: "姓名", sortable: true, params: { isAction: false, remark: "原" } },
  {
    title: "基本信息",
    children: [
      { field: "department", title: "所属部门" },
      { field: "role", title: "角色" },
      {
        title: "权限",
        children: [{ field: "level", title: "级别" }],
      },
    ],
  },
  { field: "remark", title: "备注" },
];

describe("applyColumnPatches：单个 / 批量修改列配置", () => {
  it("未传补丁或补丁为空时返回原数组引用（零开销）", () => {
    const columns = makeColumns();
    expect(applyColumnPatches(columns, [])).toBe(columns);
    expect(applyColumnPatches(columns, null)).toBe(columns);
    expect(applyColumnPatches(columns, [null, 1, "x"])).toBe(columns);
  });

  it("按 field 单列修改：命中列浅拷贝，未命中列与原对象全等", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [{ field: "remark", width: 160 }]);
    expect(result).not.toBe(columns);
    expect(result[2]).not.toBe(columns[2]);
    expect(result[2]).toMatchObject({ field: "remark", title: "备注", width: 160 });
    expect(result[0]).toBe(columns[0]);
    expect(result[1]).toBe(columns[1]);
    // 原始列不被修改
    expect(columns[2].width).toBeUndefined();
  });

  it("深合并普通对象（params 保留未声明的原有键）", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { field: "name", params: { isAction: true } },
    ]);
    expect(result[0].params).toEqual({ isAction: true, remark: "原" });
    expect(columns[0].params).toEqual({ isAction: false, remark: "原" });
  });

  it("path 定位分组子列（title 序列 / field 片段均可）", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { path: ["基本信息", "所属部门"], width: 140 },
      { path: ["基本信息", "role"], headerPrefixTip: "角色说明" },
    ]);
    const group = result[1];
    expect(group).not.toBe(columns[1]);
    expect(group.children[0]).toMatchObject({ field: "department", width: 140 });
    expect(group.children[1]).toMatchObject({ field: "role", headerPrefixTip: "角色说明" });
    // 未命中的子列与原对象全等
    expect(group.children[2]).toBe(columns[1].children[2]);
  });

  it("深层嵌套（三级）：path 精确定位到孙子列", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { path: ["基本信息", "权限", "级别"], title: "权限级别", width: 120 },
    ]);
    const level = result[1].children[2].children[0];
    expect(level).toMatchObject({ field: "level", title: "权限级别", width: 120 });
    expect(result[0]).toBe(columns[0]);
  });

  it("按 title 定位分组父列（不误伤同名子列以外的列）", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { title: "基本信息", headerPrefixTip: "分组说明" },
    ]);
    expect(result[1].headerPrefixTip).toBe("分组说明");
    expect(result[1].children[0].headerPrefixTip).toBeUndefined();
  });

  it("批量补丁按顺序叠加：同一列后者覆盖前者，不同列各自生效", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { field: "name", title: "姓名A", width: 100 },
      { field: "remark", width: 90 },
      { field: "name", title: "姓名B" },
    ]);
    expect(result[0]).toMatchObject({ title: "姓名B", width: 100 });
    expect(result[2]).toMatchObject({ width: 90 });
  });

  it("数组与函数整体替换，值为 undefined 时删除配置项", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { field: "name", sortable: false, slots: { default: "slot_name" } },
      { field: "remark", width: undefined },
    ]);
    expect(result[0].sortable).toBe(false);
    expect(result[0].slots).toEqual({ default: "slot_name" });
    expect(result[2].width).toBeUndefined();
  });

  it("批量修改分组表头：父列与子列可一次传入", () => {
    const columns = makeColumns();
    const result = applyColumnPatches(columns, [
      { path: ["基本信息"], title: "基础信息" },
      { path: ["基础信息", "角色"], width: 110 },
    ]);
    expect(result[1].title).toBe("基础信息");
    // 第二条按新标题路径定位（同一批次内按顺序生效）
    expect(result[1].children[1].width).toBe(110);
  });
});

describe("mergeColumnConfig：深合并规则", () => {
  it("普通对象逐层合并，数组整体替换", () => {
    const merged = mergeColumnConfig(
      { params: { a: 1, b: { c: 2, d: 3 } }, children: [{ field: "x" }] },
      { params: { b: { d: 4 } }, children: [{ field: "y" }] },
    );
    expect(merged.params).toEqual({ a: 1, b: { c: 2, d: 4 } });
    expect(merged.children).toEqual([{ field: "y" }]);
  });
});

describe("补丁与 buildColumns 联动（自动列宽按补丁后的标题重算）", () => {
  const makeCtx = (columns) => ({
    columns,
    defaultColumnConfig: { showOverflow: "tooltip", minWidth: 120 },
    initParam: {},
    slots: {},
    editable: true,
    editOptions: {},
    cellEditProps: {},
    editLocalState: {},
    resolveEditStateKey: (row, field) => `id:${row && row.id}:${String(field)}`,
    emit: () => {},
    autoColumnWidth: true,
    columnMinWidth: null,
    editRules: null,
  });

  it("补丁新增提示 / 改标题后，标题与图标预算生效", () => {
    const columns = [{ field: "a", title: "姓名" }];
    const patched = applyColumnPatches(columns, [
      { field: "a", title: "用户名信息", headerPrefixTip: "提示" },
    ]);
    const result = buildColumns(makeCtx(patched));
    expect(result[0].title).toBe("用户名信息");
    expect(result[0].titlePrefix.content).toBe("提示");
    // 标题 60 + 前缀图标 18 + 内边距 12 = 90
    expect(result[0].minWidth).toBe(90);
  });
});
