// @vitest-environment jsdom
import { it, expect } from "vitest";
import {
  addItems,
  removeItems,
  updateItems,
} from "../../src/components/formPro/utils.js";

const field = (prop, extra = {}) => ({ prop, label: prop, ...extra });

it("addItems：before/after 支持 label、显式 label，并保持 prop 优先", () => {
  const items = [
    field("alpha", { label: "锚点" }),
    field("target", { label: "不是锚点" }),
    field("other", { label: "target" }),
  ];
  addItems(items, field("byLabel"), { after: "锚点" });
  expect(items.map((i) => i.prop)).toEqual([
    "alpha",
    "byLabel",
    "target",
    "other",
  ]);

  // 全表存在 prop=target，字符串 target 优先命中 prop 项，不命中 other 的 label。
  addItems(items, field("byProp"), { before: "target" });
  expect(items.map((i) => i.prop)).toEqual([
    "alpha",
    "byLabel",
    "byProp",
    "target",
    "other",
  ]);

  addItems(items, field("byExplicitLabel"), { after: { label: "target" } });
  expect(items.at(-1).prop).toBe("byExplicitLabel");
  addItems(items, field("missing"), { after: { label: "不存在" } });
  expect(items.at(-1).prop).toBe("missing");
});

it("addItems：before/after 的组合锚点与谓词支持嵌套分组", () => {
  const items = [
    {
      group: true,
      title: "g",
      children: [
        field("dup", { label: "A" }),
        field("dup", { label: "B" }),
      ],
    },
    field("dup", { label: "C" }),
  ];
  addItems(items, field("combo"), { after: { prop: "dup", label: "B" } });
  expect(items[0].children.map((i) => i.prop)).toEqual([
    "dup",
    "dup",
    "combo",
  ]);

  // 字符串 dup 全表按 prop 匹配，取深度优先的第一个（嵌套第一项 dup）。
  addItems(items, field("byProp"), { before: "dup" });
  expect(items[0].children.map((i) => i.prop)).toEqual([
    "byProp",
    "dup",
    "dup",
    "combo",
  ]);

  addItems(items, field("beforeGroup"), {
    before: (it) => it.group === true && it.title === "g",
  });
  expect(items[0].prop).toBe("beforeGroup");
  expect(items[1].group).toBe(true);
  expect(items[1].children[0].prop).toBe("byProp");
});

it("removeItems：支持 label、prop+label 组合与混合选择器", () => {
  const items = [
    field("a", { label: "甲" }),
    field("b", { label: "乙" }),
    field("c", { label: "乙" }),
    field("d", { label: "丁" }),
  ];
  expect(removeItems(items, "甲").map((i) => i.prop)).toEqual(["a"]);
  expect(removeItems(items, { prop: "c", label: "乙" }).map((i) => i.prop)).toEqual([
    "c",
  ]);
  expect(
    removeItems(items, [{ label: "乙" }, { prop: "d", label: "丁" }]).map(
      (i) => i.prop,
    ),
  ).toEqual(["b", "d"]);
  expect(items).toHaveLength(0);
});

it("updateItems：label 回退与 prop 优先，显式 label 可强制指定", () => {
  const items = [
    field("name", { label: "姓名" }),
    field("nickname", { label: "昵称" }),
    field("target", { label: "prop目标" }),
    field("other", { label: "target" }),
  ];
  const byLabel = updateItems(items, "姓名", { tip: "按 label" });
  expect(byLabel.map((i) => i.prop)).toEqual(["name"]);

  // 全表存在 prop=target，因此字符串 target 只按 prop 命中，不扩散到同值 label。
  const byProp = updateItems(items, "target", { tip: "按 prop" });
  expect(byProp.map((i) => i.prop)).toEqual(["target"]);
  expect(items.find((i) => i.prop === "other").tip).toBeUndefined();

  const explicitLabel = updateItems(items, { label: "target" }, { tip: "显式 label" });
  expect(explicitLabel.map((i) => i.prop)).toEqual(["other"]);
});

it("updateItems：prop+label 组合精确定位，批量数组可混合选择器", () => {
  const items = [
    field("shared", { label: "A" }),
    field("shared", { label: "B" }),
    field("other", { label: "A" }),
    field("name", { label: "姓名" }),
  ];
  const combo = updateItems(items, { prop: "shared", label: "A" }, { tip: "组合" });
  expect(combo.map((i) => i.label)).toEqual(["A"]);
  expect(items[0].tip).toBe("组合");
  expect(items[1].tip).toBeUndefined();
  expect(items[2].tip).toBeUndefined();

  const mixed = updateItems(
    items,
    ["姓名", { prop: "shared", label: "B" }, { prop: "other" }],
    { visible: false },
  );
  expect(mixed.map((i) => `${i.prop}:${i.label}`)).toEqual([
    "shared:B",
    "other:A",
    "name:姓名",
  ]);
  expect(items[0].visible).toBeUndefined();
  expect(updateItems(items, {}, { tip: "空选择器" })).toEqual([]);
});

it("updateItems：同 label 的多个项可被 label 选择器同时命中", () => {
  const items = [
    field("a", { label: "重复" }),
    field("b", { label: "重复" }),
    field("c", { label: "其他" }),
  ];
  const touched = updateItems(items, { label: "重复" }, { tip: "批量 label" });
  expect(touched.map((i) => i.prop)).toEqual(["a", "b"]);
  expect(items[2].tip).toBeUndefined();
});

it("原有 prop 批量、函数补丁与谓词写法保持兼容，未知 prop 不会误命中", () => {
  const items = [
    field("name", { label: "姓名" }),
    field("age", { label: "年龄" }),
    field("email", { label: "邮箱" }),
  ];
  const touched = updateItems(items, ["name", "missing"], { tip: "legacy" });
  expect(touched.map((i) => i.prop)).toEqual(["name"]);
  expect(items[0].tip).toBe("legacy");
  expect(items[1].tip).toBeUndefined();
  expect(items[2].tip).toBeUndefined();

  updateItems(
    items,
    (it) => it.prop === "age",
    (it) => ({ tip: `${it.label}-动态补丁` }),
  );
  expect(items[1].tip).toBe("年龄-动态补丁");
  expect(items[0].tip).toBe("legacy");
});

it("addItems：批量 entries 按 label 锚点顺序插入，组合不匹配时回退末尾", () => {
  const items = [
    field("first", { label: "甲" }),
    field("last", { label: "乙" }),
  ];
  addItems(items, [field("x"), field("y")], { after: "乙" });
  expect(items.map((i) => i.prop)).toEqual(["first", "last", "x", "y"]);
  addItems(items, field("z"), { after: { prop: "first", label: "不存在" } });
  expect(items.at(-1).prop).toBe("z");
});
