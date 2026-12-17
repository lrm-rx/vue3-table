import { describe, expect, it } from "vitest";
import {
  cloneGroup,
  cloneGroups,
  cloneLinks,
  normalizeTooltip,
  normalizeValueEntries,
  resolveItemLabel,
  resolveItemState,
  resolveItemTooltip,
  toRgba,
} from "../../src/components/activityFlow/utils";

describe("activityFlow utils 边界场景", () => {
  it("toRgba 支持大小写 hex、三位缩写，非法颜色原样返回", () => {
    expect(toRgba("#409EFF", 0.2)).toBe("rgba(64, 158, 255, 0.2)");
    expect(toRgba("#abc", 1)).toBe("rgba(170, 187, 204, 1)");
    expect(toRgba("#12345", 0.5)).toBe("#12345");
    expect(toRgba(undefined, 0.5)).toBeUndefined();
  });

  it("resolveItemState 对空值与未知状态给出安全默认值", () => {
    expect(resolveItemState(null)).toEqual({
      ratio: 0,
      color: "#409eff",
      fill: "rgba(64, 158, 255, 0.22)",
      caption: "",
    });
    const unknown = resolveItemState({ value: "not-exist" }, {});
    expect(unknown.ratio).toBe(0);
    expect(unknown.caption).toBe("");
  });

  it("resolveItemState 对象取值支持无 label 的百分比文案", () => {
    expect(resolveItemState({ value: { ratio: 40 } }).caption).toBe("40%");
    expect(resolveItemState({ value: { ratio: 40, label: "进行中" } }).caption).toBe("进行中");
  });

  it("对象取值中的字符串 ratio 会被转成数字，浮点百分比文案保留两位精度内", () => {
    expect(resolveItemState({ value: { ratio: "60" } }).ratio).toBe(60);
    expect(resolveItemState({ value: 23.456 }).caption).toBe("23.456%");
  });

  it("resolveItemState 对象内 label 优先于状态映射文案", () => {
    const state = resolveItemState(
      { value: { ratio: 100, label: "自定义完成" } },
      { completed: { label: "已完成", ratio: 100, color: "#67c23a" } },
    );
    expect(state.caption).toBe("自定义完成");
    expect(state.ratio).toBe(100);
  });

  it("normalizeTooltip 覆盖数字、布尔、空对象等边界", () => {
    expect(normalizeTooltip(0)).toEqual({ text: "0" });
    expect(normalizeTooltip(false)).toBeNull();
    expect(normalizeTooltip({})).toBeNull();
    expect(normalizeTooltip({ text: 0 })).toEqual({ text: "0" });
    expect(normalizeTooltip([null, undefined, ""])).toBeNull();
    expect(normalizeTooltip(["A", null, "B"])).toEqual({ text: "A\nB" });
  });

  it("resolveItemTooltip 支持条目关闭与回退分组", () => {
    expect(resolveItemTooltip({ tooltip: false }, { tooltip: "分组说明" })).toBeNull();
    expect(resolveItemTooltip({}, { tooltip: "分组说明" })).toBe("分组说明");
    expect(resolveItemTooltip({ tooltip: "条目说明" }, { tooltip: "分组说明" })).toBe("条目说明");
    expect(resolveItemTooltip({ id: "a" }, null)).toBeNull();
  });

  it("normalizeValueEntries 过滤非法项，不改动入参", () => {
    const input = [{ key: "a", value: 1 }, null, "x", [], { value: 2 }];
    expect(normalizeValueEntries(input)).toEqual([["a", 1]]);
    expect(input).toHaveLength(5);
    expect(normalizeValueEntries(123)).toEqual([]);
  });

  it("clone 系列函数返回新容器，条目与连线为浅拷贝，图标对象共享引用", () => {
    const icon = { name: "InfoFilled" };
    const groups = [{ id: "g", items: [{ id: "i", icon }] }];
    const links = [{ source: "a", target: "b" }];

    const clonedGroups = cloneGroups(groups);
    const clonedLinks = cloneLinks(links);
    const clonedGroup = cloneGroup(groups[0]);

    expect(clonedGroups).not.toBe(groups);
    expect(clonedGroups[0]).not.toBe(groups[0]);
    expect(clonedGroups[0].items[0]).not.toBe(groups[0].items[0]);
    expect(clonedGroups[0].items[0].icon).toBe(icon);
    expect(clonedGroup.items[0].icon).toBe(icon);
    expect(clonedLinks[0]).not.toBe(links[0]);
    expect(cloneGroups(undefined)).toEqual([]);
    expect(cloneLinks(null)).toEqual([]);
  });

  it("resolveItemLabel 无匹配字段时返回空字符串", () => {
    expect(resolveItemLabel({})).toBe("");
    expect(resolveItemLabel(null)).toBe("");
  });
});
