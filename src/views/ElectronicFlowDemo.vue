<script setup>
import { computed, ref } from "vue";
import ElectronicFlow from "@/components/electronicFlow/index.vue";
import { STATUS_COLORS } from "@/components/electronicFlow/layout";

const showHandler = ref(true);
const allowChange = ref(true);
const branchFromNode = ref(false);
const branchLineType = ref("direct");
const activeNodeId = ref("submit");
const lastClick = ref("暂无");
const lastChange = ref("发起申请（初始节点）");
const lastBranchToggle = ref("暂无");

const nodes = [
  {
    id: "submit",
    name: "发起申请",
    time: "2026-11-28 09:00",
    handler: "张三",
    status: "completed",
  },
  {
    id: "department",
    name: "部门负责人审批",
    time: "2026-11-28 09:26",
    handler: "李四",
    status: "completed",
  },
  {
    id: "finance",
    name: "财务审批",
    time: "2026-11-28 10:30",
    handler: "王五",
    status: "processing",
  },
  {
    id: "hr",
    name: "人事会签",
    status: "pending",
  },
  {
    id: "compliance",
    name: "合规复核",
    time: "2026-11-28 10:18",
    handler: "赵六",
    status: "rejected",
  },
  {
    id: "manager",
    name: "分管负责人审批",
    status: "pending",
  },
  {
    id: "archive",
    name: "流程归档",
    status: "pending",
  },
];

const edges = [
  { source: "submit", target: "department" },
  { source: "department", target: "finance" },
  { source: "department", target: "hr", main: true },
  { source: "department", target: "compliance" },
  { source: "finance", target: "manager" },
  { source: "hr", target: "manager" },
  { source: "compliance", target: "manager" },
  { source: "manager", target: "archive" },
];

const layoutExamples = [
  {
    id: "sequence",
    title: "普通顺序流程",
    description: "没有分支时，所有节点保持在同一水平主线上。",
    activeNodeId: "sequence-start",
    nodes: [
      { id: "sequence-start", name: "提交申请", status: "completed" },
      { id: "sequence-review", name: "部门审批", status: "processing" },
      { id: "sequence-manager", name: "负责人审批", status: "pending" },
      { id: "sequence-end", name: "流程归档", status: "pending" },
    ],
    edges: [
      { source: "sequence-start", target: "sequence-review" },
      { source: "sequence-review", target: "sequence-manager" },
      { source: "sequence-manager", target: "sequence-end" },
    ],
  },
  {
    id: "single-branch",
    title: "单子分支水平对称",
    description: "主分支 offsetX: 32，子分支 offsetX: -32，围绕层级中心左右对称。",
    activeNodeId: "single-start",
    nodes: [
      { id: "single-start", name: "提交申请", status: "completed" },
      { id: "single-main", name: "主分支", status: "processing", offsetX: 32 },
      { id: "single-child", name: "子分支", status: "pending", offsetX: -32 },
      { id: "single-merge", name: "汇合节点", status: "pending" },
    ],
    edges: [
      { source: "single-start", target: "single-main", main: true },
      { source: "single-start", target: "single-child" },
      { source: "single-main", target: "single-merge" },
      { source: "single-child", target: "single-merge" },
    ],
  },
  {
    id: "staggered",
    title: "同层多分支受控错位",
    description: "三个同层节点分别设置 offsetX: -32 / 0 / 32，不再位于同一垂直线上。",
    activeNodeId: "staggered-start",
    nodes: [
      { id: "staggered-start", name: "分支起点", status: "completed" },
      { id: "staggered-a", name: "分支 A", status: "processing", offsetX: -32 },
      { id: "staggered-b", name: "主分支 B", status: "pending", offsetX: 0 },
      { id: "staggered-c", name: "分支 C", status: "rejected", offsetX: 32 },
      { id: "staggered-merge", name: "汇合节点", status: "pending" },
    ],
    edges: [
      { source: "staggered-start", target: "staggered-a" },
      { source: "staggered-start", target: "staggered-b", main: true },
      { source: "staggered-start", target: "staggered-c" },
      { source: "staggered-a", target: "staggered-merge" },
      { source: "staggered-b", target: "staggered-merge" },
      { source: "staggered-c", target: "staggered-merge" },
    ],
  },
  {
    id: "cross-level",
    title: "跨层分支与错位",
    description: "同层节点错位显示，跨层长线自动从中间节点上方或下方绕行。",
    activeNodeId: "cross-start",
    wide: true,
    nodes: [
      { id: "cross-start", name: "分支起点", status: "completed" },
      { id: "cross-a", name: "短分支 A", status: "processing", offsetX: -28 },
      { id: "cross-b", name: "主分支 B", status: "pending", offsetX: 28 },
      { id: "cross-c", name: "后续节点 C", status: "pending" },
      { id: "cross-merge", name: "跨层汇合", status: "pending" },
    ],
    edges: [
      { source: "cross-start", target: "cross-a" },
      { source: "cross-start", target: "cross-b", main: true },
      { source: "cross-start", target: "cross-merge" },
      { source: "cross-b", target: "cross-c" },
      { source: "cross-a", target: "cross-merge" },
      { source: "cross-c", target: "cross-merge" },
    ],
  },
];

const statusLegend = [
  { label: "未流转", color: STATUS_COLORS.pending },
  { label: "已完成", color: STATUS_COLORS.completed },
  { label: "进行中", color: STATUS_COLORS.processing },
  { label: "已驳回", color: STATUS_COLORS.rejected },
];

const activeNode = computed(
  () => nodes.find((node) => node.id === activeNodeId.value) || nodes[0],
);

function beforeNodeChange() {
  return allowChange.value;
}

function handleNodeClick(node) {
  lastClick.value = `${node.name}（${allowChange.value ? "允许切换" : "已拦截"}）`;
}

function handleNodeChange(node, previousNode) {
  lastChange.value = `${previousNode?.name || "无"} → ${node.name}`;
}

function handleBranchToggle(node, expanded) {
  lastBranchToggle.value = `${node.name}：${expanded ? "展开" : "折叠"}`;
}
</script>

<template>
  <div class="flow-demo">
    <el-card shadow="never" class="flow-demo__panel">
      <template #header>
        <div class="flow-demo__header">
          <div>
            <div class="flow-demo__title">电子流程图 ElectronicFlow</div>
            <div class="flow-demo__subtitle">D3.js 分层布局 · 支持多分支、合并与展开/折叠</div>
          </div>
          <div class="flow-demo__controls">
            <el-switch
              v-model="showHandler"
              active-text="悬浮显示处理人"
            />
            <el-switch
              v-model="allowChange"
              active-text="允许切换"
            />
          </div>
        </div>
      </template>

      <el-alert
        title="分支默认展开，点击分岔线交叉点上的 − / + 可折叠或展开子分支；折叠后仅保留人事会签主分支和公共后续节点。"
        type="info"
        :closable="false"
        show-icon
        class="flow-demo__description"
      />

      <div class="flow-demo__branch-config">
        <el-switch
          v-model="branchFromNode"
          active-text="从节点出发/合并"
        />
        <el-radio-group
          v-model="branchLineType"
          :disabled="!branchFromNode"
          size="small"
          aria-label="分支线型"
        >
          <el-radio-button value="direct">直连</el-radio-button>
          <el-radio-button value="orthogonal">直角线</el-radio-button>
        </el-radio-group>
        <span class="flow-demo__branch-mode">
          {{ branchFromNode
            ? (branchLineType === "direct" ? "当前：从节点圆周直连" : "当前：从节点以直角线连接")
            : "当前：在节点外公共点分岔/汇合"
          }}
        </span>
      </div>

      <div class="flow-demo__legend" aria-label="流程状态图例">
        <span v-for="item in statusLegend" :key="item.label" class="flow-demo__legend-item">
          <i class="flow-demo__legend-dot" :style="{ backgroundColor: item.color }" />
          <span :style="{ color: item.color }">{{ item.label }}</span>
        </span>
      </div>

      <div class="flow-demo__chart">
        <ElectronicFlow
          v-model:active-node-id="activeNodeId"
          :nodes="nodes"
          :edges="edges"
          :show-handler="showHandler"
          :branch-from-node="branchFromNode"
          :branch-line-type="branchLineType"
          :before-change="beforeNodeChange"
          @click="handleNodeClick"
          @change="handleNodeChange"
          @branch-toggle="handleBranchToggle"
        />
      </div>

      <section :key="activeNode.id" class="flow-demo__node-page">
        <div class="flow-demo__node-page-label">当前节点页面</div>
        <h3>{{ activeNode.name }}</h3>
        <p>此处可根据节点 id 渲染对应的业务页面或动态组件。</p>
      </section>

      <div class="flow-demo__events">
        <span>最近点击：{{ lastClick }}</span>
        <span>最近 change：{{ lastChange }}</span>
        <span>最近分支操作：{{ lastBranchToggle }}</span>
      </div>

      <div class="flow-demo__footer">
        调整浏览器宽度或折叠侧边栏可查看自适应效果；示例按容器宽度等比缩放，不出现水平滚动条。
      </div>
    </el-card>

    <el-card shadow="never" class="flow-demo__panel flow-demo__examples-panel">
      <template #header>
        <div>
          <div class="flow-demo__title">更多布局示例</div>
          <div class="flow-demo__subtitle">固定 offsetX 偏移 · 布局稳定且支持折叠恢复</div>
        </div>
      </template>

      <div class="flow-demo__example-grid">
        <section
          v-for="example in layoutExamples"
          :key="example.id"
          class="flow-demo__example"
          :class="{ 'flow-demo__example--wide': example.wide }"
        >
          <div class="flow-demo__example-title">{{ example.title }}</div>
          <p class="flow-demo__example-description">{{ example.description }}</p>
          <div class="flow-demo__example-chart">
            <ElectronicFlow
              :nodes="example.nodes"
              :edges="example.edges"
              :active-node-id="example.activeNodeId"
              :show-handler="false"
            />
          </div>
        </section>
      </div>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.flow-demo {
  width: 100%;
  min-width: 0;

  &__panel {
    width: 100%;
    max-width: 1400px;
    margin: 0 auto;
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  &__controls {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  &__title {
    color: #303133;
    font-size: 16px;
    font-weight: 600;
  }

  &__subtitle {
    margin-top: 4px;
    color: #909399;
    font-size: 12px;
  }

  &__description {
    margin-bottom: 16px;
  }

  &__branch-config {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 16px;
    margin-bottom: 14px;
    padding: 10px 12px;
    border: 1px solid #ebeef5;
    border-radius: 4px;
    background: #fff;
  }

  &__branch-mode {
    color: #909399;
    font-size: 12px;
  }

  &__legend {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    padding: 0 4px 12px;
    font-size: 13px;
  }

  &__legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  &__legend-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  &__chart {
    padding: 2px 0;
    border: 1px solid #ebeef5;
    border-radius: 6px;
    background: #fcfdff;
  }

  &__examples-panel {
    margin-top: 16px;
  }

  &__example-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  &__example {
    min-width: 0;
    padding: 16px;
    border: 1px solid #ebeef5;
    border-radius: 6px;
    background: #fff;
  }

  &__example--wide {
    grid-column: 1 / -1;
  }

  &__example-title {
    color: #303133;
    font-size: 15px;
    font-weight: 600;
  }

  &__example-description {
    margin: 6px 0 0;
    color: #909399;
    font-size: 12px;
    line-height: 1.6;
  }

  &__example-chart {
    margin-top: 12px;
    padding: 4px 0;
    border-radius: 4px;
    background: #fcfdff;
  }

  :deep(.electronic-flow__canvas) {
    overflow-x: hidden;
    scrollbar-gutter: auto;
  }

  :deep(.electronic-flow__svg) {
    width: 100%;
    height: auto;
    max-width: 100%;
  }

  &__node-page {
    margin-top: 16px;
    padding: 16px 20px;
    border-left: 3px solid #409eff;
    border-radius: 4px;
    background: #fff;

    h3 {
      margin: 6px 0;
      color: #303133;
      font-size: 17px;
    }

    p {
      margin: 0;
      color: #909399;
      font-size: 13px;
    }
  }

  &__node-page-label {
    color: #409eff;
    font-size: 12px;
    font-weight: 600;
  }

  &__events {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin-top: 12px;
    color: #606266;
    font-size: 12px;
  }

  &__footer {
    margin-top: 12px;
    color: #909399;
    font-size: 12px;
    line-height: 1.6;
  }
}

@media (max-width: 900px) {
  .flow-demo__example-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .flow-demo__header {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
