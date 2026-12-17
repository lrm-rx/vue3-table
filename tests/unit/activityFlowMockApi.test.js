import { describe, expect, it } from "vitest";
import { STATUS_MAP, collectTasks } from "../../src/views/activityFlowAdapter";
import { fetchActivityFlow, pollActivityFlow } from "../../src/views/activityFlowMockApi";

const flat = (snapshot) => snapshot.stages.flatMap((stage) => stage.tasks);

describe("activityFlow 模拟接口", () => {
  it("fetchActivityFlow 返回完整快照，且返回值为副本", async () => {
    const first = await fetchActivityFlow();
    expect(first.stages).toHaveLength(5);
    expect(flat(first)).toHaveLength(11);
    expect(first.links.length).toBeGreaterThan(0);
    expect(collectTasks(first)).toHaveLength(11);

    const task = flat(first).find((item) => item.taskCode === "PROMO_ONLINE");
    task.taskName = "被外部修改";
    task.progress = -1;

    const second = await fetchActivityFlow();
    expect(flat(second).find((item) => item.taskCode === "PROMO_ONLINE")).toMatchObject({
      taskName: "线上投放",
      progress: 23,
    });
  });

  it("pollActivityFlow 推进任务并保持字段合法", async () => {
    const before = await fetchActivityFlow();
    const after = await pollActivityFlow();

    expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));
    expect(after.stages).toHaveLength(5);
    expect(after.links).toEqual(before.links);

    flat(after).forEach((task) => {
      expect(Object.keys(STATUS_MAP)).toContain(task.status);
      expect(task.progress).toBeGreaterThanOrEqual(0);
      expect(task.progress).toBeLessThanOrEqual(100);
      expect(typeof task.taskCode).toBe("string");
      expect(typeof task.taskName).toBe("string");
    });
  });
});
