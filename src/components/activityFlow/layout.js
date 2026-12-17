// activityFlow 布局：矩形分组分层布局 + 全直角连线（H / V 折线，可圆角）。
const DEFAULT_WIDTH = 960;
const STAGE_PADDING = 40;
const MIN_STAGE_WIDTH = 320;
const MIN_STAGE_HEIGHT = 140;
const HORIZONTAL_SIDES = new Set(["left", "right"]);

const toNumber = (value, fallback) =>
  (Number.isFinite(value) ? value : fallback);

const toSize = (value, fallback) => (toNumber(value, 0) > 0 ? value : fallback);

const normalizeConfig = (config = {}) => ({
  fit: config.fit || "scroll",
  wrapBreakpoint: toNumber(config.wrapBreakpoint, 720),
  wrapGap: toNumber(config.wrapGap, 40),
  groupWidth: toNumber(config.groupWidth, 240),
  itemHeight: toNumber(config.itemHeight, 32),
  itemGap: toNumber(config.itemGap, 10),
  groupPadding: toNumber(config.groupPadding, 12),
  groupTitleHeight: toNumber(config.groupTitleHeight, 22),
  titleGap: toNumber(config.titleGap, 8),
  rowGap: toNumber(config.rowGap, 32),
  minColumnGap: toNumber(config.minColumnGap, 96),
  minGroupHeight: toNumber(config.minGroupHeight, 0),
  cornerRadius: toNumber(config.cornerRadius, 6),
  arrowGap: toNumber(config.arrowGap, 2),
});

/** 分组标题是否存在：空字符串 / null / false 视为无标题，render 函数视为有标题。 */
export const hasGroupTitle = (group) => {
  const title = group?.title;
  if (typeof title === "function") return true;
  if (title === null || title === undefined || title === false) return false;
  return String(title).trim() !== "";
};

/** 分组尺寸由条目数量推算，不依赖 DOM 测量，保证布局可预测、可测试。 */
export const measureGroup = (group, rawConfig = {}) => {
  const config = normalizeConfig(rawConfig);
  const itemCount = Array.isArray(group.items) ? group.items.length : 0;
  const contentHeight = itemCount
    ? itemCount * config.itemHeight + (itemCount - 1) * config.itemGap
    : 0;
  const titleHeight = hasGroupTitle(group)
    ? config.groupTitleHeight + config.titleGap
    : 0;
  // 分组使用 border-box，上下各 1px 边框会占用内容高度，需计入避免最后一条被裁切
  const borderHeight = 2;
  const naturalHeight = config.groupPadding * 2 + borderHeight + titleHeight + contentHeight;

  return {
    width: toSize(group.width, config.groupWidth),
    height: toSize(group.height, Math.max(naturalHeight, config.minGroupHeight)),
  };
};

const createRankMap = (groups, links) => {
  const ids = new Set(groups.map((group) => group.id));
  const incoming = new Map(groups.map((group) => [group.id, 0]));
  const outgoing = new Map(groups.map((group) => [group.id, []]));

  (Array.isArray(links) ? links : []).forEach((link) => {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) return;
    outgoing.get(link.source).push(link.target);
    incoming.set(link.target, (incoming.get(link.target) || 0) + 1);
  });

  const ranks = new Map(groups.map((group) => [group.id, 0]));
  const queue = groups
    .filter((group) => incoming.get(group.id) === 0)
    .map((group) => group.id);

  for (let index = 0; index < queue.length; index += 1) {
    const sourceId = queue[index];
    outgoing.get(sourceId).forEach((targetId) => {
      ranks.set(targetId, Math.max(ranks.get(targetId) ?? 0, (ranks.get(sourceId) ?? 0) + 1));
      incoming.set(targetId, (incoming.get(targetId) || 0) - 1);
      if (incoming.get(targetId) === 0) queue.push(targetId);
    });
  }

  return ranks;
};

const resolveRank = (group, ranks) => {
  if (Number.isInteger(group.column) && group.column >= 0) return group.column;
  return ranks.get(group.id) ?? 0;
};

const resolveRow = (node) =>
  (Number.isFinite(node.group.row) ? node.group.row : node.order);

const groupByRank = (nodes) => {
  const maxRank = nodes.reduce((max, node) => Math.max(max, node.rank), 0);
  const columns = Array.from({ length: maxRank + 1 }, () => []);
  nodes.forEach((node) => columns[node.rank].push(node));
  columns.forEach((column) =>
    column.sort((a, b) => resolveRow(a) - resolveRow(b) || a.order - b.order));
  return columns;
};

const measureColumn = (column, config) => ({
  width: column.reduce((max, node) => Math.max(max, node.size.width), 0),
  height: column.reduce((sum, node) => sum + node.size.height, 0)
    + config.rowGap * Math.max(column.length - 1, 0),
});

const resolveColumnGap = (metrics, width, config) => {
  if (metrics.length < 2) return 0;
  if (config.fit === "scale") return config.minColumnGap;
  const totalWidth = metrics.reduce((sum, item) => sum + item.width, 0);
  const free = width - STAGE_PADDING * 2 - totalWidth;
  return Math.max(config.minColumnGap, free / (metrics.length - 1));
};

const placeColumns = (columns, metrics, stageHeight, columnGap, config) => {
  const positioned = [];
  let cursorX = STAGE_PADDING;

  columns.forEach((column, columnIndex) => {
    const metric = metrics[columnIndex];
    const contentHeight = metric.height;
    let cursorY = STAGE_PADDING
      + Math.max((stageHeight - STAGE_PADDING * 2 - contentHeight) / 2, 0);

    column.forEach((node) => {
      positioned.push({
        id: node.group.id,
        group: node.group,
        rank: columnIndex,
        x: Number.isFinite(node.group.x)
          ? node.group.x
          : cursorX + (metric.width - node.size.width) / 2,
        y: Number.isFinite(node.group.y) ? node.group.y : cursorY,
        width: node.size.width,
        height: node.size.height,
      });
      cursorY += node.size.height + config.rowGap;
    });

    cursorX += metric.width + columnGap;
  });

  return positioned;
};

const getBounds = (positioned, stageWidth, stageHeight) => ({
  width: Math.max(
    stageWidth,
    positioned.reduce((max, node) => Math.max(max, node.x + node.width), 0) + STAGE_PADDING,
  ),
  height: Math.max(
    stageHeight,
    positioned.reduce((max, node) => Math.max(max, node.y + node.height), 0) + STAGE_PADDING,
  ),
});

const anchorPoint = (node, side) => {
  if (side === "left") return { x: node.x, y: node.y + node.height / 2 };
  if (side === "right") return { x: node.x + node.width, y: node.y + node.height / 2 };
  if (side === "top") return { x: node.x + node.width / 2, y: node.y };
  return { x: node.x + node.width / 2, y: node.y + node.height };
};

const resolveSides = (source, target, link, wrapped) => {
  if (link.from && link.to) return { from: link.from, to: link.to };
  if (wrapped) return { from: link.from || "bottom", to: link.to || "top" };

  const sourceRight = source.x + source.width;
  const targetRight = target.x + target.width;
  if (target.x >= sourceRight) return { from: "right", to: "left" };
  if (targetRight <= source.x) return { from: "left", to: "right" };
  if (target.y >= source.y + source.height) return { from: "bottom", to: "top" };
  if (source.y >= target.y + target.height) return { from: "top", to: "bottom" };
  return { from: "right", to: "left" };
};

/**
 * 直角走线：同水平 / 同垂直走单段直线，其余一律 H-V-H 或 V-H-V，
 * 绝不产生斜线段；混合进出方向产生 L 形单拐角路径。
 */
export const buildOrthogonalPoints = (source, target, sides) => {
  const start = anchorPoint(source, sides.from);
  const end = anchorPoint(target, sides.to);
  const horizontalOut = HORIZONTAL_SIDES.has(sides.from);
  const horizontalIn = HORIZONTAL_SIDES.has(sides.to);

  if (horizontalOut && horizontalIn) {
    if (Math.abs(start.y - end.y) < 0.5) return [start, end];
    const midX = (start.x + end.x) / 2;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }
  if (!horizontalOut && !horizontalIn) {
    if (Math.abs(start.x - end.x) < 0.5) return [start, end];
    const midY = (start.y + end.y) / 2;
    return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
  }
  if (horizontalOut) return [start, { x: end.x, y: start.y }, end];
  return [start, { x: start.x, y: end.y }, end];
};

const round = (value) => Math.round(value * 100) / 100;

const segmentLength = (from, to) => Math.hypot(to.x - from.x, to.y - from.y);

const moveTowards = (from, to, distance) => {
  const length = segmentLength(from, to);
  if (!length) return { x: from.x, y: from.y };
  const ratio = distance / length;
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
};

const dedupePoints = (points) => points.filter((point, index) => {
  if (index === 0) return true;
  const prev = points[index - 1];
  return Math.abs(point.x - prev.x) > 0.5 || Math.abs(point.y - prev.y) > 0.5;
});

const addArrowGap = (points, gap) => {
  if (!gap || points.length < 2) return points;
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  if (segmentLength(prev, last) <= gap) return points;
  return [...points.slice(0, -1), moveTowards(last, prev, gap)];
};

const createPolyline = (points) =>
  points.map((point, index) => `${index === 0 ? "M" : "L"} ${round(point.x)} ${round(point.y)}`).join(" ");

export const createOrthogonalPath = (rawPoints, radius = 0) => {
  const points = dedupePoints(rawPoints);
  if (points.length < 2) return "";
  if (points.length === 2 || !radius) return createPolyline(points);

  const commands = [`M ${round(points[0].x)} ${round(points[0].y)}`];
  for (let index = 1; index < points.length - 1; index += 1) {
    const prev = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    const limit = Math.min(segmentLength(prev, current), segmentLength(current, next)) / 2;
    const size = Math.min(radius, limit);
    const enter = moveTowards(current, prev, size);
    const exit = moveTowards(current, next, size);
    commands.push(`L ${round(enter.x)} ${round(enter.y)}`);
    commands.push(`Q ${round(current.x)} ${round(current.y)} ${round(exit.x)} ${round(exit.y)}`);
  }
  commands.push(`L ${round(points[points.length - 1].x)} ${round(points[points.length - 1].y)}`);
  return commands.join(" ");
};

const createColumnBounds = (positioned) => {
  const bounds = new Map();
  positioned.forEach((node) => {
    const current = bounds.get(node.rank);
    const top = node.y;
    const bottom = node.y + node.height;
    if (!current) {
      bounds.set(node.rank, { top, bottom });
      return;
    }
    bounds.set(node.rank, {
      top: Math.min(current.top, top),
      bottom: Math.max(current.bottom, bottom),
    });
  });
  return bounds;
};

/** 跨层连线在中间列的上方或下方绕行，避免竖线穿过中间分组。 */
const buildLongEdgePoints = (source, target, sides, start, end, context) => {
  const { columnBounds, config, columnGap } = context;
  if (!HORIZONTAL_SIDES.has(sides.from) || !HORIZONTAL_SIDES.has(sides.to)) return null;
  if (!columnBounds || target.rank - source.rank <= 1) return null;

  const bounds = [...columnBounds.entries()]
    .filter(([rank]) => rank > source.rank && rank < target.rank)
    .map(([, value]) => value);
  if (!bounds.length) return null;

  const clearance = Math.max(config.rowGap / 2, 12);
  const top = Math.min(...bounds.map((item) => item.top)) - clearance;
  const bottom = Math.max(...bounds.map((item) => item.bottom)) + clearance;
  const desired = (start.y + end.y) / 2;
  const routeY = Math.abs(top - desired) <= Math.abs(bottom - desired) ? top : bottom;
  const departX = source.x + source.width + columnGap / 2;
  const arriveX = target.x - columnGap / 2;
  if (departX >= arriveX) return null;

  return [
    start,
    { x: departX, y: start.y },
    { x: departX, y: routeY },
    { x: arriveX, y: routeY },
    { x: arriveX, y: end.y },
    end,
  ];
};

const createEdges = (positioned, links, config, wrapped, columnGap) => {
  const nodeMap = new Map(positioned.map((node) => [node.id, node]));
  const columnBounds = wrapped ? null : createColumnBounds(positioned);

  return (Array.isArray(links) ? links : []).reduce((edges, link, index) => {
    const source = nodeMap.get(link.source);
    const target = nodeMap.get(link.target);
    if (!source || !target || link.source === link.target) return edges;

    const sides = resolveSides(source, target, link, wrapped);
    const start = anchorPoint(source, sides.from);
    const end = anchorPoint(target, sides.to);
    const longPoints = buildLongEdgePoints(source, target, sides, start, end, {
      columnBounds,
      config,
      columnGap,
    });
    const points = longPoints || buildOrthogonalPoints(source, target, sides);

    edges.push({
      id: link.id ?? `${link.source}->${link.target}#${index}`,
      source: link.source,
      target: link.target,
      path: createOrthogonalPath(addArrowGap(points, config.arrowGap), config.cornerRadius),
      color: link.color || "",
      dashed: Boolean(link.dashed),
    });
    return edges;
  }, []);
};

const createWrappedLayout = (nodes, links, width, config) => {
  const sorted = [...nodes].sort((a, b) => a.rank - b.rank || a.order - b.order);
  const contentWidth = sorted.reduce((max, node) => Math.max(max, node.size.width), 0);
  const stageWidth = Math.max(width, contentWidth + STAGE_PADDING * 2, MIN_STAGE_WIDTH);
  let cursorY = STAGE_PADDING;

  const positioned = sorted.map((node) => {
    const item = {
      id: node.group.id,
      group: node.group,
      x: Number.isFinite(node.group.x) ? node.group.x : (stageWidth - node.size.width) / 2,
      y: Number.isFinite(node.group.y) ? node.group.y : cursorY,
      width: node.size.width,
      height: node.size.height,
    };
    cursorY += node.size.height + config.wrapGap;
    return item;
  });

  return {
    groups: positioned,
    edges: createEdges(positioned, links, config, true, 0),
    width: stageWidth,
    height: Math.max(cursorY - config.wrapGap + STAGE_PADDING, MIN_STAGE_HEIGHT),
    scale: 1,
    wrapped: true,
  };
};

/**
 * 主入口：返回分组位置、连线路径、画布尺寸与缩放比例。
 * 只读取结构字段（id / items.length / 尺寸 / 坐标 / 连线），数值变化不会触发重排。
 */
export const createActivityLayout = (
  groups = [],
  links = [],
  availableWidth = 0,
  rawConfig = {},
) => {
  const config = normalizeConfig(rawConfig);
  if (!Array.isArray(groups) || !groups.length) {
    return { groups: [], edges: [], width: 0, height: 0, scale: 1, wrapped: false };
  }

  const width = toNumber(availableWidth, 0) > 0 ? availableWidth : DEFAULT_WIDTH;
  const ranks = createRankMap(groups, links);
  const nodes = groups.map((group, order) => ({
    group,
    order,
    rank: resolveRank(group, ranks),
    size: measureGroup(group, config),
  }));

  const wrapped = config.fit === "wrap"
    && toNumber(availableWidth, 0) > 0
    && availableWidth < config.wrapBreakpoint;
  if (wrapped) return createWrappedLayout(nodes, links, width, config);

  const columns = groupByRank(nodes);
  const metrics = columns.map((column) => measureColumn(column, config));
  const columnGap = resolveColumnGap(metrics, width, config);
  const naturalWidth = STAGE_PADDING * 2
    + metrics.reduce((sum, item) => sum + item.width, 0)
    + columnGap * Math.max(metrics.length - 1, 0);
  const stageWidth = config.fit === "scale" ? naturalWidth : Math.max(width, naturalWidth);
  const stageHeight = Math.max(
    ...metrics.map((item) => item.height),
    MIN_STAGE_HEIGHT,
  ) + STAGE_PADDING * 2;
  const positioned = placeColumns(columns, metrics, stageHeight, columnGap, config);
  const bounds = getBounds(positioned, stageWidth, stageHeight);

  return {
    groups: positioned,
    edges: createEdges(positioned, links, config, false, columnGap),
    width: bounds.width,
    height: bounds.height,
    scale: config.fit === "scale" ? Math.min(1, width / bounds.width) : 1,
    wrapped: false,
  };
};
