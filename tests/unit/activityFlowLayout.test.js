import { describe, expect, it } from "vitest";
import {
  buildOrthogonalPoints,
  createActivityLayout,
  createOrthogonalPath,
  measureGroup,
} from "../../src/components/activityFlow/layout";

const config = {
  groupWidth: 200,
  itemHeight: 32,
  itemGap: 10,
  groupPadding: 12,
  groupTitleHeight: 22,
  titleGap: 8,
  rowGap: 32,
  minColumnGap: 96,
  cornerRadius: 6,
};

const makeGroups = () => [
  { id: "start", title: "发起", items: [{ id: "s1", label: "发起" }] },
  {
    id: "plan",
    title: "策划",
    items: [
      { id: "p1", label: "方案" },
      { id: "p2", label: "预算" },
      { id: "p3", label: "物料" },
      { id: "p4", label: "排班" },
    ],
  },
  { id: "promo", title: "宣传", items: [{ id: "pr1", label: "线上" }, { id: "pr2", label: "线下" }] },
  { id: "execute", title: "执行", items: [{ id: "e1", label: "签到" }, { id: "e2", label: "记录" }] },
  { id: "summary", title: "复盘", items: [{ id: "m1", label: "汇总" }, { id: "m2", label: "沉淀" }] },
];

const makeLinks = () => [
  { source: "start", target: "plan" },
  { source: "plan", target: "promo" },
  { source: "plan", target: "execute" },
  { source: "promo", target: "execute" },
  { source: "execute", target: "summary" },
];

const parsePath = (d) => d
  .split(/(?=[MLQ])/)
  .map((segment) => segment.trim())
  .filter(Boolean)
  .map((segment) => {
    const [command, ...values] = segment.split(/\s+/);
    return { command, values: values.map(Number) };
  });

const assertAxisAligned = (d) => {
  let current = null;
  parsePath(d).forEach(({ command, values }) => {
    if (command === "M") {
      current = { x: values[0], y: values[1] };
      return;
    }
    if (command === "L") {
      const next = { x: values[0], y: values[1] };
      const aligned = Math.abs(next.x - current.x) < 0.01 || Math.abs(next.y - current.y) < 0.01;
      expect(aligned).toBe(true);
      current = next;
      return;
    }
    // Q 为圆角拐点：控制点就是原直角拐点，终点为圆弧结束点
    current = { x: values[2], y: values[3] };
  });
};

const getNode = (layout, id) => layout.groups.find((node) => node.id === id);

describe("activityFlow layout", () => {
  it("按连线分层：列序号递增，同列节点水平对齐", () => {
    const layout = createActivityLayout(makeGroups(), makeLinks(), 1200, config);
    const start = getNode(layout, "start");
    const plan = getNode(layout, "plan");
    const promo = getNode(layout, "promo");
    const execute = getNode(layout, "execute");
    const summary = getNode(layout, "summary");

    expect(start.x).toBeLessThan(plan.x);
    expect(plan.x).toBeLessThan(promo.x);
    expect(promo.x).toBeLessThan(execute.x);
    expect(execute.x).toBeLessThan(summary.x);
    expect(start.width).toBe(200);
    expect(plan.height).toBe(24 + 2 + 22 + 8 + 4 * 32 + 3 * 10);
    expect(measureGroup(makeGroups()[1], config).height).toBe(214);
  });

  it("所有连线均为直角：只含 M / L / Q，且 L 段水平或垂直", () => {
    const layout = createActivityLayout(makeGroups(), makeLinks(), 1200, config);
    expect(layout.edges).toHaveLength(makeLinks().length);
    layout.edges.forEach((edge) => {
      expect(edge.path).not.toMatch(/NaN|undefined/);
      assertAxisAligned(edge.path);
    });
  });

  it("同一水平线上的两列节点使用单段直线，不产生多余拐角", () => {
    const source = { x: 0, y: 0, width: 100, height: 50 };
    const target = { x: 300, y: 0, width: 100, height: 50 };
    const path = createOrthogonalPath(
      buildOrthogonalPoints(source, target, { from: "right", to: "left" }),
      0,
    );
    expect(path).toBe("M 100 25 L 300 25");
  });

  it("不同水平线时使用 H-V-H 直角折线，中间竖线位于两列中点", () => {
    const source = { x: 0, y: 0, width: 100, height: 50 };
    const target = { x: 300, y: 200, width: 100, height: 50 };
    const points = buildOrthogonalPoints(source, target, { from: "right", to: "left" });
    expect(points).toEqual([
      { x: 100, y: 25 },
      { x: 200, y: 25 },
      { x: 200, y: 225 },
      { x: 300, y: 225 },
    ]);
  });

  it("同列上下堆叠时使用下边中点 → 上边中点的竖直线", () => {
    const source = { x: 0, y: 0, width: 100, height: 50 };
    const target = { x: 0, y: 200, width: 100, height: 50 };
    const points = buildOrthogonalPoints(source, target, { from: "bottom", to: "top" });
    expect(points).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 200 },
    ]);
  });

  it("支持 column / row / x / y 手动定位覆盖自动布局", () => {
    const groups = makeGroups().map((group) => {
      if (group.id === "promo") return { ...group, column: 0, row: 1 };
      if (group.id === "summary") return { ...group, x: 900, y: 40 };
      return group;
    });
    const layout = createActivityLayout(groups, makeLinks(), 1200, config);
    const start = getNode(layout, "start");
    const promo = getNode(layout, "promo");
    const summary = getNode(layout, "summary");

    expect(promo.x).toBe(start.x);
    expect(promo.y).toBeGreaterThan(start.y);
    expect(summary.x).toBe(900);
    expect(summary.y).toBe(40);
  });

  it("wrap 模式在窄容器内改为纵向堆叠，连线仍为直角", () => {
    const layout = createActivityLayout(makeGroups(), makeLinks(), 500, {
      ...config,
      fit: "wrap",
      wrapBreakpoint: 720,
    });
    expect(layout.wrapped).toBe(true);
    const sorted = [...layout.groups].sort((a, b) => a.y - b.y);
    expect(new Set(sorted.map((node) => node.y)).size).toBe(sorted.length);
    expect(new Set(sorted.map((node) => node.x)).size).toBe(1);
    layout.edges.forEach((edge) => assertAxisAligned(edge.path));
  });

  it("scale 模式按容器宽度等比缩放，scroll 模式最小保持自然宽度", () => {
    const scaleLayout = createActivityLayout(makeGroups(), makeLinks(), 600, {
      ...config,
      fit: "scale",
    });
    expect(scaleLayout.scale).toBeLessThan(1);
    expect(scaleLayout.width).toBeGreaterThan(600);

    const scrollLayout = createActivityLayout(makeGroups(), makeLinks(), 600, {
      ...config,
      fit: "scroll",
    });
    expect(scrollLayout.scale).toBe(1);
    expect(scrollLayout.width).toBeGreaterThanOrEqual(600);
  });

  it("空数据与无效连线安全返回", () => {
    expect(createActivityLayout([], [], 1000, config).groups).toEqual([]);
    const layout = createActivityLayout(
      [{ id: "a", title: "A", items: [] }],
      [{ source: "a", target: "missing" }],
      1000,
      config,
    );
    expect(layout.edges).toEqual([]);
    expect(layout.groups).toHaveLength(1);
  });
});
