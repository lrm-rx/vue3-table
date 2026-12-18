// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import {
  STATUS_MAP,
  collectTasks,
  renderTaskTip,
  toFlowGroups,
  toFlowLinks,
  toTaskValue,
} from "../../src/views/activityFlowAdapter";

const createSnapshot = () => ({
  stages: [
    {
      code: "PLAN",
      name: "策划准备",
      tasks: [
        { taskCode: "PLAN_REVIEW", taskName: "方案评审", status: "DONE", progress: 100, ownerName: "李四", bgColor: "#eef5ff" },
        {
          taskCode: "PLAN_BUDGET",
          taskName: "预算申请",
          status: "DOING",
          progress: 30,
          ownerName: "王五",
          deadline: "2026-12-05",
          warn: true,
          remark: "预算不足",
        },
        { taskCode: "PLAN_SCHEDULE", taskName: "人员排班", status: "NOT_SUBMIT", progress: 0, focus: false },
      ],
    },
  ],
  links: [{ source: "PLAN", target: "EXEC" }],
});

describe("activityFlow 适配层", () => {
  it("STATUS_MAP 每项都包含文案 / 比例 / 颜色", () => {
    Object.values(STATUS_MAP).forEach((preset) => {
      expect(typeof preset.label).toBe("string");
      expect(preset.ratio).toBeGreaterThanOrEqual(0);
      expect(preset.ratio).toBeLessThanOrEqual(100);
      expect(preset.color).toMatch(/^#/);
    });
  });

  it("toTaskValue 组合状态文案与接口进度", () => {
    const tasks = createSnapshot().stages[0].tasks;
    expect(toTaskValue(tasks[1])).toEqual({ ratio: 30, label: "未完成", color: "#e6a23c" });
    expect(toTaskValue(tasks[0])).toEqual({ ratio: 100, label: "已完成", color: "#67c23a" });
    expect(toTaskValue({ status: "UNKNOWN", progress: 42 })).toBe(42);
    expect(toTaskValue({ status: "NOT_SUBMIT" })).toMatchObject({ ratio: 0, label: "未提交" });
  });

  it("toFlowGroups 映射分组、value、muted、raw 与函数式 tooltip", () => {
    const groups = toFlowGroups(createSnapshot());
    expect(groups).toHaveLength(1);

    const group = groups[0];
    expect(group).toMatchObject({ id: "PLAN", title: "策划准备" });
    expect(group.items).toHaveLength(3);

    const [review, budget, schedule] = group.items;
    expect(review).toMatchObject({ id: "PLAN_REVIEW", label: "方案评审" });
    expect(review.value).toEqual({ ratio: 100, label: "已完成", color: "#67c23a" });
    expect(review.tooltip).toBeTypeOf("function");
    expect(review.icon).toBeUndefined();
    expect(review.backgroundColor).toBe("#eef5ff");

    expect(budget.raw.ownerName).toBe("王五");
    expect(budget.icon).toMatchObject({ type: "dialog", title: "风险提醒" });
    expect(budget.icon.render).toBeTypeOf("function");

    expect(schedule.muted).toBe(true);
    expect(schedule.backgroundColor).toBeUndefined();
  });

  it("toFlowLinks 与 collectTasks 按接口结构提取数据", () => {
    const snapshot = createSnapshot();
    expect(toFlowLinks(snapshot)).toEqual([{ source: "PLAN", target: "EXEC" }]);
    expect(collectTasks(snapshot)).toHaveLength(3);
    expect(collectTasks(null)).toEqual([]);
    expect(toFlowGroups(null)).toEqual([]);
    expect(toFlowLinks(null)).toEqual([]);
  });

  it("renderTaskTip 读取 raw 字段并渲染 JSX", () => {
    const [review, budget] = toFlowGroups(createSnapshot())[0].items;
    const state = { ratio: 30, caption: "未完成", color: "#e6a23c" };
    const wrapper = mount({
      render: () => renderTaskTip({ item: budget, state, group: { title: "策划准备" } }),
    });

    expect(wrapper.text()).toContain("预算申请");
    expect(wrapper.text()).toContain("当前状态：未完成");
    expect(wrapper.text()).toContain("负责人：王五");
    expect(wrapper.text()).toContain("截止时间：2026-12-05");
    expect(wrapper.text()).toContain("备注：预算不足");

    const reviewState = { ratio: 100, caption: "已完成" };
    const plain = mount({ render: () => renderTaskTip({ item: review, state: reviewState, group: null }) });
    expect(plain.text()).toContain("所属阶段：—");
    expect(plain.text()).not.toContain("备注");
  });
});
