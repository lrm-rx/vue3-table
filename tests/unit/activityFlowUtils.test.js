import { describe, expect, it } from "vitest";
import {
  DEFAULT_STATUS_MAP,
  normalizeTooltip,
  normalizeValueEntries,
  resolveItemLabel,
  resolveItemState,
  toRgba,
} from "../../src/components/activityFlow/utils";

describe("activityFlow utils", () => {
  it("数值进度：原样作为 ratio 并生成百分比文案", () => {
    const state = resolveItemState({ value: 23 });
    expect(state.ratio).toBe(23);
    expect(state.caption).toBe("23%");
    expect(state.fill).toBe("rgba(64, 158, 255, 0.22)");
  });

  it("状态枚举：按默认 statusMap 映射为 0% / 100% 与状态文案", () => {
    const completed = resolveItemState({ value: "completed" });
    expect(completed.ratio).toBe(100);
    expect(completed.caption).toBe("已完成");
    expect(completed.color).toBe(DEFAULT_STATUS_MAP.completed.color);

    const unsubmitted = resolveItemState({ value: "unsubmitted" });
    expect(unsubmitted.ratio).toBe(0);
    expect(unsubmitted.caption).toBe("未提交");
  });

  it("自定义 statusMap 支持中间比例与自定义颜色", () => {
    const state = resolveItemState(
      { value: "doing" },
      { doing: { label: "进行中", ratio: 40, color: "#f00" } },
    );
    expect(state.ratio).toBe(40);
    expect(state.caption).toBe("进行中");
    expect(state.color).toBe("#f00");
    expect(state.fill).toBe("rgba(255, 0, 0, 0.22)");
  });

  it("对象取值：ratio 越界会被收敛到 0 ~ 100，颜色与文案优先取对象内配置", () => {
    const state = resolveItemState({ value: { ratio: 180, label: "超量", color: "#67c23a" } });
    expect(state.ratio).toBe(100);
    expect(state.caption).toBe("超量");
    expect(resolveItemState({ value: { ratio: -20 } }).ratio).toBe(0);
    expect(resolveItemState({ value: "unknown" }).ratio).toBe(0);
    expect(resolveItemState({ value: "unknown" }).caption).toBe("");
  });

  it("条目级 color 覆盖状态色", () => {
    const state = resolveItemState({ value: "completed", color: "#123456" });
    expect(state.color).toBe("#123456");
  });

  it("tooltip 支持字符串换行、函数、数组与 html 对象", () => {
    expect(normalizeTooltip("当前进行：23%\n负责人：张三")).toEqual({
      text: "当前进行：23%\n负责人：张三",
    });
    expect(normalizeTooltip(["第一行", "第二行"])).toEqual({ text: "第一行\n第二行" });
    const render = () => "vnode";
    expect(normalizeTooltip(render)).toEqual({ render });
    expect(normalizeTooltip({ html: "<b>23%</b>" })).toEqual({ html: "<b>23%</b>" });
    expect(normalizeTooltip("")).toBeNull();
    expect(normalizeTooltip(null)).toBeNull();
    expect(normalizeTooltip([])).toBeNull();
  });

  it("批量改值入参支持数组、对象与 Record", () => {
    expect(normalizeValueEntries([["a", 1], { key: "b", value: 2 }])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(normalizeValueEntries({ a: 1, b: 2 })).toEqual([["a", 1], ["b", 2]]);
    expect(normalizeValueEntries(null)).toEqual([]);
  });

  it("颜色转换与标签回退", () => {
    expect(toRgba("#fff", 0.5)).toBe("rgba(255, 255, 255, 0.5)");
    expect(toRgba("rgb(1, 2, 3)", 0.5)).toBe("rgb(1, 2, 3)");
    expect(resolveItemLabel({ name: "名称" })).toBe("名称");
    expect(resolveItemLabel({ title: "标题" })).toBe("标题");
    expect(resolveItemLabel({ label: "标签", name: "名称" })).toBe("标签");
  });
});
