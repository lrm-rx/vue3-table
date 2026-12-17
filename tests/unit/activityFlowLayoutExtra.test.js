import { describe, expect, it } from "vitest";
import {
  buildOrthogonalPoints,
  createActivityLayout,
  measureGroup,
} from "../../src/components/activityFlow/layout";

const base = {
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

const makeItem = (id) => ({ id, label: id });

const parsePath = (d) => d
  .split(/(?=[MLQ])/)
  .map((segment) => segment.trim())
  .filter(Boolean)
  .map((segment) => {
    const [command, ...values] = segment.split(/\s+/);
    return { command, values: values.map(Number) };
  });

const lastPoint = (d) => {
  const commands = parsePath(d);
  const last = commands[commands.length - 1];
  if (last.command === "Q") return { x: last.values[2], y: last.values[3] };
  return { x: last.values[0], y: last.values[1] };
};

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
    current = { x: values[2], y: values[3] };
  });
};

const getNode = (layout, id) => layout.groups.find((node) => node.id === id);

describe("activityFlow layout 边界场景", () => {
  it("无标题 / 空标题不占标题高度，render 函数标题计入高度", () => {
    const baseGroup = { id: "a", items: [] };
    expect(measureGroup(baseGroup, base).height).toBe(26);
    expect(measureGroup({ ...baseGroup, title: "" }, base).height).toBe(26);
    expect(measureGroup({ ...baseGroup, title: "   " }, base).height).toBe(26);
    expect(measureGroup({ ...baseGroup, title: null }, base).height).toBe(26);
    expect(measureGroup({ ...baseGroup, title: "标题" }, base).height).toBe(24 + 2 + 22 + 8);
    expect(measureGroup({ ...baseGroup, title: () => null }, base).height).toBe(24 + 2 + 22 + 8);
  });

  it("分组自定义宽高与 minGroupHeight 生效，非法尺寸回退默认值", () => {
    const group = { id: "a", items: [makeItem("1")], width: 320, height: 400 };
    expect(measureGroup(group, base)).toEqual({ width: 320, height: 400 });

    const invalid = { id: "b", items: [], width: 0, height: -10 };
    const size = measureGroup(invalid, { ...base, minGroupHeight: 180 });
    expect(size.width).toBe(200);
    expect(size.height).toBe(180);

    const fallback = measureGroup({ id: "c", items: [], width: Number.NaN }, base);
    expect(fallback.width).toBe(200);
    // 无标题时仅保留上下内边距与上下边框
    expect(fallback.height).toBe(26);
  });

  it("无连线时所有分组位于首列纵向堆叠，宽度不小于容器", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1"), makeItem("2")] },
      { id: "b", title: "B", items: [makeItem("3")] },
    ];
    const layout = createActivityLayout(groups, [], 900, base);
    const a = getNode(layout, "a");
    const b = getNode(layout, "b");

    expect(a.x).toBe(b.x);
    expect(b.y).toBeGreaterThan(a.y);
    expect(layout.width).toBeGreaterThanOrEqual(900);
    expect(layout.edges).toEqual([]);
  });

  it("水平对齐的两列只生成单段直线，并按 arrowGap 预留箭头间距", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")] },
      { id: "b", title: "B", items: [makeItem("2")] },
    ];
    const layout = createActivityLayout(groups, [{ source: "a", target: "b" }], 800, base);
    const a = getNode(layout, "a");
    const b = getNode(layout, "b");
    const path = layout.edges[0].path;
    const end = lastPoint(path);

    expect(a.y).toBe(b.y);
    expect(path.match(/L/g)).toHaveLength(1);
    expect(end.x).toBeCloseTo(b.x - 2, 1);
    expect(end.y).toBeCloseTo(b.y + b.height / 2, 1);
  });

  it("反向连线从源左侧出、目标右侧入，路径仍是水平/垂直段", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")], column: 0 },
      { id: "b", title: "B", items: [makeItem("2"), makeItem("3")], column: 1 },
    ];
    const layout = createActivityLayout(groups, [{ source: "b", target: "a" }], 800, base);
    const start = parsePath(layout.edges[0].path)[0];
    const b = getNode(layout, "b");

    expect(start.values[0]).toBeCloseTo(b.x, 1);
    parsePath(layout.edges[0].path).forEach(({ command, values }, index, commands) => {
      if (command !== "L") return;
      const prev = commands[index - 1];
      const prevPoint = prev.command === "Q"
        ? { x: prev.values[2], y: prev.values[3] }
        : { x: prev.values[0], y: prev.values[1] };
      expect(
        Math.abs(values[0] - prevPoint.x) < 0.01 || Math.abs(values[1] - prevPoint.y) < 0.01,
      ).toBe(true);
    });
  });

  it("cornerRadius 为 0 时输出纯折线（无 Q 圆角）", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1"), makeItem("2"), makeItem("3")] },
      { id: "b", title: "B", items: [makeItem("4")] },
    ];
    const layout = createActivityLayout(
      groups,
      [{ source: "a", target: "b" }],
      800,
      { ...base, cornerRadius: 0 },
    );
    expect(layout.edges[0].path).not.toContain("Q");
  });

  it("连线配置（id / dashed / color）透传，重复连线各自生成边", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")] },
      { id: "b", title: "B", items: [makeItem("2")] },
    ];
    const layout = createActivityLayout(
      groups,
      [
        { id: "edge-1", source: "a", target: "b", dashed: true, color: "#f56c6c" },
        { source: "a", target: "b" },
      ],
      800,
      base,
    );
    expect(layout.edges).toHaveLength(2);
    expect(layout.edges[0].id).toBe("edge-1");
    expect(layout.edges[0].dashed).toBe(true);
    expect(layout.edges[0].color).toBe("#f56c6c");
    expect(layout.edges[1].id).toBe("a->b#1");
  });

  it("自环与缺失端点的连线被忽略", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")] },
      { id: "b", title: "B", items: [makeItem("2")] },
    ];
    const layout = createActivityLayout(
      groups,
      [
        { source: "a", target: "a" },
        { source: "a", target: "missing" },
        { source: "missing", target: "b" },
      ],
      800,
      base,
    );
    expect(layout.edges).toEqual([]);
    expect(layout.groups).toHaveLength(2);
  });

  it("列间距不小于 minColumnGap，窄容器下保持自然宽度", () => {
    const groups = ["a", "b", "c"].map((id, index) => ({
      id,
      title: id,
      column: index,
      items: [makeItem(`${id}-1`)],
    }));
    const layout = createActivityLayout(groups, [], 200, base);
    const xs = layout.groups.map((node) => node.x).sort((x, y) => x - y);

    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(200 + 96);
    expect(layout.width).toBe(80 + 3 * 200 + 2 * 96);
  });

  it("scale 模式缩放比例等于容器宽度 / 自然宽度", () => {
    const groups = ["a", "b", "c"].map((id, index) => ({
      id,
      title: id,
      column: index,
      items: [makeItem(`${id}-1`)],
    }));
    const layout = createActivityLayout(groups, [], 300, { ...base, fit: "scale" });
    const naturalWidth = 80 + 3 * 200 + 2 * 96;

    expect(layout.width).toBe(naturalWidth);
    expect(layout.scale).toBeCloseTo(300 / naturalWidth, 4);
  });

  it("wrap 模式按分层 rank 排序，而不是数据数组顺序", () => {
    const groups = [
      { id: "third", title: "第三", items: [makeItem("3")] },
      { id: "first", title: "第一", items: [makeItem("1")] },
      { id: "second", title: "第二", items: [makeItem("2")] },
    ];
    const links = [
      { source: "first", target: "second" },
      { source: "second", target: "third" },
    ];
    const layout = createActivityLayout(groups, links, 400, { ...base, fit: "wrap" });
    const ordered = [...layout.groups].sort((a, b) => a.y - b.y).map((node) => node.id);

    expect(layout.wrapped).toBe(true);
    expect(ordered).toEqual(["first", "second", "third"]);
  });

  it("非法 column 值回退为自动分层结果", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")], column: -1 },
      { id: "b", title: "B", items: [makeItem("2")], column: 1.5 },
      { id: "c", title: "C", items: [makeItem("3")], column: "2" },
    ];
    const layout = createActivityLayout(
      groups,
      [
        { source: "a", target: "b" },
        { source: "b", target: "c" },
      ],
      1200,
      base,
    );
    expect(new Set(layout.groups.map((node) => node.x)).size).toBe(3);
  });

  it("同列多分组按 row 显式排序，未配置 row 保持声明顺序", () => {
    const groups = [
      { id: "first", title: "A", items: [makeItem("1")] },
      { id: "second", title: "B", items: [makeItem("2")], row: 2 },
      { id: "pinned", title: "C", items: [makeItem("3")], row: 1 },
    ];
    const layout = createActivityLayout(groups, [], 1200, base);
    const ordered = [...layout.groups].sort((a, b) => a.y - b.y).map((node) => node.id);

    expect(ordered).toEqual(["first", "pinned", "second"]);
  });

  it("跨层长边在中间列上方或下方绕行，不穿过中间分组", () => {
    const groups = [
      { id: "a", title: "A", items: [makeItem("1")] },
      { id: "b", title: "B", items: [makeItem("2"), makeItem("3")] },
      { id: "c", title: "C", items: [makeItem("4")] },
    ];
    const layout = createActivityLayout(
      groups,
      [
        { source: "a", target: "b" },
        { source: "b", target: "c" },
        { source: "a", target: "c" },
      ],
      900,
      { ...base, cornerRadius: 0 },
    );
    const longEdge = layout.edges.find((edge) => edge.source === "a" && edge.target === "c");
    const points = parsePath(longEdge.path).map(({ values }) => ({ x: values[0], y: values[1] }));
    const b = getNode(layout, "b");
    const routeY = points[2].y;

    expect(points).toHaveLength(6);
    expect(routeY < b.y || routeY > b.y + b.height).toBe(true);
    expect(points[1].x).toBeLessThan(b.x);
    expect(points[3].x).toBeGreaterThan(b.x + b.width);
    assertAxisAligned(longEdge.path);
  });

  it("buildOrthogonalPoints 混合方向生成单拐角 L 形路径", () => {
    const source = { x: 0, y: 0, width: 100, height: 40 };
    const target = { x: 300, y: 200, width: 100, height: 40 };
    const points = buildOrthogonalPoints(source, target, { from: "right", to: "top" });

    expect(points).toEqual([
      { x: 100, y: 20 },
      { x: 350, y: 20 },
      { x: 350, y: 200 },
    ]);
  });
});
