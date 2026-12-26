import { describe, it, expect } from "vitest";
import {
  filterDataToValue,
  filterValueToData,
  normalizeFilterState,
  collectFilterState,
  collectFilterFieldTypes,
  cloneFilterState,
  isSameFilterState,
  isFilterType,
} from "../../src/components/tablePro/utils/filterModel.js";

describe("filterDataToValue（vxe 过滤 data → 规范值）", () => {
  it("FilterInput：trim 后空值视为未激活，0 保留为 '0'", () => {
    expect(filterDataToValue("FilterInput", { value: "  研发部 " })).toBe("研发部");
    expect(filterDataToValue("FilterInput", { value: "" })).toBeUndefined();
    expect(filterDataToValue("FilterInput", { value: "   " })).toBeUndefined();
    expect(filterDataToValue("FilterInput", { value: null })).toBeUndefined();
    expect(filterDataToValue("FilterInput", { value: 0 })).toBe("0");
    expect(filterDataToValue("FilterInput", null)).toBeUndefined();
  });

  it("FilterCheckbox：过滤空值并拷贝数组，保留 0 / false", () => {
    const data = { values: ["a", "", null, undefined, 0, false] };
    const value = filterDataToValue("FilterCheckbox", data);
    expect(value).toEqual(["a", 0, false]);
    expect(value).not.toBe(data.values);
    expect(filterDataToValue("FilterCheckbox", { values: [] })).toBeUndefined();
    expect(filterDataToValue("FilterCheckbox", { values: [null, ""] })).toBeUndefined();
    expect(filterDataToValue("FilterCheckbox", {})).toBeUndefined();
  });

  it("FilterDateRange / FilterNumberRange：两端归一化为 [start, end]，全空为 undefined", () => {
    expect(filterDataToValue("FilterDateRange", { values: ["2024-01-01", ""] })).toEqual([
      "2024-01-01",
      null,
    ]);
    expect(filterDataToValue("FilterNumberRange", { values: [0, 120] })).toEqual([0, 120]);
    expect(filterDataToValue("FilterNumberRange", { values: [null, undefined] })).toBeUndefined();
    expect(filterDataToValue("FilterDateRange", { values: ["", ""] })).toBeUndefined();
    expect(filterDataToValue("FilterDateRange", {})).toBeUndefined();
  });

  it("未知类型 / 非对象 data 安全返回 undefined", () => {
    expect(filterDataToValue("Unknown", { value: "x" })).toBeUndefined();
    expect(filterDataToValue("FilterInput", "not-object")).toBeUndefined();
  });
});

describe("filterValueToData / isFilterType", () => {
  it("规范值 → vxe data，可往返还原", () => {
    const input = filterValueToData("FilterInput", " 研发部 ");
    expect(input).toEqual({ value: " 研发部 " });
    expect(filterDataToValue("FilterInput", input)).toBe("研发部");

    const checkbox = filterValueToData("FilterCheckbox", ["a", "b"]);
    expect(checkbox).toEqual({ values: ["a", "b"], search: "" });
    expect(filterDataToValue("FilterCheckbox", checkbox)).toEqual(["a", "b"]);

    const range = filterValueToData("FilterNumberRange", [18, null]);
    expect(range).toEqual({ values: [18, null] });
    expect(filterDataToValue("FilterNumberRange", range)).toEqual([18, null]);
  });

  it("空值 / null / undefined → 空过滤结构", () => {
    expect(filterValueToData("FilterInput", null)).toEqual({ value: "" });
    expect(filterValueToData("FilterCheckbox", undefined)).toEqual({
      values: [],
      search: "",
    });
    expect(filterValueToData("FilterDateRange", null)).toEqual({
      values: [null, null],
    });
  });

  it("isFilterType / 未知类型返回 null", () => {
    expect(isFilterType("FilterCheckbox")).toBe(true);
    expect(isFilterType("FilterCustom")).toBe(false);
    expect(isFilterType(null)).toBe(false);
    expect(filterValueToData("FilterCustom", "x")).toBeNull();
  });
});

describe("normalizeFilterState（按列类型归一化外部状态）", () => {
  const types = {
    name: "FilterInput",
    role: "FilterCheckbox",
    age: "FilterNumberRange",
    createTime: "FilterDateRange",
  };

  it("按类型归一化：trim / 数组化 / 区间化，并剔除空值与未知字段", () => {
    const state = normalizeFilterState(
      {
        name: "  张三 ",
        role: "admin",
        age: { min: 18, max: 60 },
        createTime: { start: "2024-01-01", end: "" },
        unknown: "ignored",
      },
      types,
    );
    expect(state).toEqual({
      name: "张三",
      role: ["admin"],
      age: [18, 60],
      createTime: ["2024-01-01", null],
    });
  });

  it("空字符串 / 空数组 / 全空区间被丢弃；不修改原对象", () => {
    const raw = {
      name: "  ",
      role: [],
      age: [null, ""],
      createTime: null,
    };
    const snapshot = JSON.parse(JSON.stringify(raw));
    expect(normalizeFilterState(raw, types)).toEqual({});
    expect(raw).toEqual(snapshot);
  });

  it("非对象输入安全返回空对象", () => {
    expect(normalizeFilterState(null, types)).toEqual({});
    expect(normalizeFilterState(undefined, types)).toEqual({});
    expect(normalizeFilterState([], types)).toEqual({});
    expect(normalizeFilterState("x", types)).toEqual({});
    expect(normalizeFilterState({ name: "x" }, null)).toEqual({});
  });
});

describe("collectFilterState / collectFilterFieldTypes", () => {
  it("从 getFilterSortState 的详细过滤项收集 active 规范值（每字段取首个）", () => {
    const filters = [
      { field: "name", type: "FilterInput", data: { value: " 张三 " }, active: true },
      { field: "role", type: "FilterCheckbox", data: { values: ["admin", ""] }, active: true },
      { field: "age", type: "FilterNumberRange", data: { values: [18, 60] }, active: true },
      { field: "status", type: "FilterCheckbox", data: { values: [1] }, active: false },
      { field: "name", type: "FilterInput", data: { value: "second" }, active: true },
      { field: "empty", type: "FilterInput", data: { value: "" }, active: true },
      { type: "FilterInput", data: { value: "no-field" }, active: true },
    ];
    expect(collectFilterState(filters)).toEqual({
      name: "张三",
      role: ["admin"],
      age: [18, 60],
    });
    expect(collectFilterState(null)).toEqual({});
  });

  it("collectFilterFieldTypes：分组子列递归，仅收集已注册过滤类型的列", () => {
    const columns = [
      { field: "name", filterRender: { name: "FilterInput" } },
      { field: "plain" },
      {
        title: "分组",
        children: [
          { field: "role", filterRender: { name: "FilterCheckbox" } },
          { field: "future", filterRender: { name: "FilterUnknown" } },
        ],
      },
      { type: "seq" },
    ];
    expect(collectFilterFieldTypes(columns)).toEqual({
      name: "FilterInput",
      role: "FilterCheckbox",
    });
    expect(collectFilterFieldTypes(null)).toEqual({});
  });
});

describe("cloneFilterState / isSameFilterState", () => {
  it("clone 独立于原数组；isSame 深度比较", () => {
    const state = { role: ["admin"], name: "张三", age: [18, 60] };
    const clone = cloneFilterState(state);
    expect(clone).toEqual(state);
    expect(clone.role).not.toBe(state.role);
    clone.role.push("editor");
    expect(state.role).toEqual(["admin"]);

    expect(isSameFilterState(state, { role: ["admin"], name: "张三", age: [18, 60] })).toBe(true);
    expect(isSameFilterState(state, { role: ["editor"], name: "张三", age: [18, 60] })).toBe(false);
    expect(isSameFilterState(null, {})).toBe(true);
    expect(isSameFilterState(undefined, {})).toBe(true);
  });
});
