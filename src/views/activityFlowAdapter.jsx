/** 状态码 → 文案 / 比例 / 颜色，与接口字段解耦，后端调整状态时只改这一份映射。 */
export const STATUS_MAP = {
  NOT_SUBMIT: { label: "未提交", ratio: 0, color: "#909399" },
  SUBMITTED: { label: "已提交", ratio: 100, color: "#409eff" },
  DOING: { label: "未完成", ratio: 0, color: "#e6a23c" },
  DONE: { label: "已完成", ratio: 100, color: "#67c23a" },
  REJECTED: { label: "已驳回", ratio: 0, color: "#f56c6c" },
};

/** 接口任务 → 组件 value：同时保留状态文案与接口进度。 */
export const toTaskValue = (task) => {
  const preset = STATUS_MAP[task?.status];
  if (!preset) return task?.progress ?? 0;
  return {
    ratio: Number.isFinite(task.progress) ? task.progress : preset.ratio,
    label: preset.label,
    color: preset.color,
  };
};

/** JSX tooltip：每次悬浮实时读取 item.raw，接口数据更新后提示自动是新的。 */
export const renderTaskTip = ({ item, state, group }) => (
  <div style={{ lineHeight: "1.7", minWidth: "180px" }}>
    <div style={{ fontWeight: 600, marginBottom: "4px" }}>{item?.label}</div>
    <div>所属阶段：{group?.title || "—"}</div>
    <div>当前状态：{state?.caption || "—"}（{state?.ratio ?? 0}%）</div>
    <div>负责人：{item?.raw?.ownerName || "—"}</div>
    <div>截止时间：{item?.raw?.deadline || "—"}</div>
    {item?.raw?.remark ? <div>备注：{item.raw.remark}</div> : null}
  </div>
);

export const renderWarningIcon = () => (
  <span style={{ color: "#e6a23c", fontSize: "12px", fontWeight: 700 }}>!</span>
);

/** 接口返回 → 组件 groups；raw 保留原始任务，tooltip 使用函数式实时渲染。 */
export const toFlowGroups = (snapshot) => (snapshot?.stages || []).map((stage) => ({
  id: stage.code,
  title: stage.name,
  items: (stage.tasks || []).map((task) => ({
    id: task.taskCode,
    label: task.taskName,
    value: toTaskValue(task),
    muted: task.focus === false,
    raw: task,
    tooltip: renderTaskTip,
    // 接口颜色字段直接驱动条目背景，优先级高于默认底色与 muted 灰底
    ...(task.bgColor ? { backgroundColor: task.bgColor } : {}),
    ...(task.warn
      ? {
        icon: {
          render: renderWarningIcon,
          type: "dialog",
          title: "风险提醒",
          content: task.remark || "该环节存在风险，请关注",
        },
      }
      : {}),
  })),
}));

export const toFlowLinks = (snapshot) => (snapshot?.links || []).map((link) => ({
  source: link.source,
  target: link.target,
}));

export const collectTasks = (snapshot) =>
  (snapshot?.stages || []).flatMap((stage) => stage.tasks || []);
