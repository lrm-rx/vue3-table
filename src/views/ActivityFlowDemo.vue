<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import ActivityFlow from "@/components/activityFlow/index.vue";
import { STATUS_MAP, collectTasks, toFlowGroups, toFlowLinks, toTaskValue } from "./activityFlowAdapter";
import { layoutExamples } from "./activityFlowExamples";
import { fetchActivityFlow, pollActivityFlow } from "./activityFlowMockApi";

const flowRef = ref();
const fit = ref("scroll");
const variant = ref("fill");
const showValue = ref(true);
const loading = ref(true);
const polling = ref(true);
const log = ref("正在加载模拟接口数据…");

const groups = ref([]);
const links = ref([]);
let pollTimer = null;

const statusLegend = Object.entries(STATUS_MAP).map(([key, item]) => ({
  key,
  label: item.label,
  color: item.color,
}));

/** 全量快照用于首次加载；轮询走值级 / 项级增量更新，不触发重新布局。 */
const applySnapshot = async (snapshot, incremental) => {
  if (!incremental) {
    groups.value = toFlowGroups(snapshot);
    links.value = toFlowLinks(snapshot);
    return;
  }
  const tasks = collectTasks(snapshot);
  await flowRef.value?.batch((api) => {
    tasks.forEach((task) => {
      api.setItemValue(task.taskCode, toTaskValue(task));
      api.patchItem(task.taskCode, { raw: task });
    });
  });
  log.value = `轮询更新：${tasks.length} 个条目（值级 / 项级，未重新布局）`;
};

const loadInitial = async () => {
  loading.value = true;
  applySnapshot(await fetchActivityFlow(), false);
  loading.value = false;
  log.value = "已加载模拟接口数据（每 4s 自动轮询）";
};

const pollOnce = async () => {
  if (loading.value) return;
  applySnapshot(await pollActivityFlow(), true);
};

const stopPolling = () => {
  if (!pollTimer) return;
  window.clearInterval(pollTimer);
  pollTimer = null;
};

const startPolling = () => {
  stopPolling();
  pollTimer = window.setInterval(pollOnce, 4000);
};

const handlePollingChange = (value) => {
  log.value = value ? "已开启自动轮询（4s）" : "已暂停自动轮询";
  if (value) startPolling();
  else stopPolling();
};

const setValue = () => {
  const value = Math.floor(Math.random() * 101);
  flowRef.value?.setItemValue("PROMO_ONLINE", value);
  log.value = `单条修改：PROMO_ONLINE → ${value}%（下次轮询会以接口数据覆盖）`;
};

const batchValue = async () => {
  flowRef.value?.setItemValues([
    { key: "PLAN_BUDGET", value: "DONE" },
    { key: "EXEC_CHECKIN", value: 80 },
    { key: "SUMMARY_DATA", value: "SUBMITTED" },
  ]);
  await flowRef.value?.flush();
  log.value = "批量修改：3 个条目（一次 emit）";
};

const finishGroup = () => {
  const count = flowRef.value?.setGroupValues("PLAN", "DONE") || 0;
  log.value = `整组修改：策划准备 ${count} 个条目 → 已完成`;
};

const addItem = () => {
  flowRef.value?.addItems("EXEC", [
    { id: `EXEC_EXTRA_${Date.now()}`, label: "临时环节", value: 0, tooltip: "通过 addItems 动态追加" },
  ]);
  log.value = "结构变更：现场执行新增 1 个条目";
};

const handleChange = (payload) => {
  // active 变更由 item-click 日志展示，避免覆盖点击提示
  if (payload.type === "active") return;
  log.value = "change 事件：数据更新";
};

const handleIconClick = (payload) => {
  log.value = `icon-click：${payload.item?.label || payload.group?.title}`;
};

const stringifyPayload = (value) => JSON.stringify(value, (key, current) =>
  (typeof current === "function" ? "[Function]" : current));

const handleItemClick = (payload) => {
  const { item, group, index, event } = payload;
  // 原生事件无法 JSON 序列化，这里仅保留关键字段；item 全量展示，group 省略 items
  const detail = {
    item,
    group: { id: group?.id, title: group?.title, column: group?.column, row: group?.row },
    index,
    event: {
      type: event?.type,
      key: event?.key ?? null,
      clientX: event?.clientX ?? null,
      clientY: event?.clientY ?? null,
    },
  };
  const text = stringifyPayload(detail);
  log.value = `item-click：${item?.label || item?.id}`;
  ElMessage.info({ message: text, duration: 6000, showClose: true });
};

onMounted(async () => {
  await loadInitial();
  if (polling.value) startPolling();
});

onBeforeUnmount(stopPolling);
</script>

<template>
  <div class="af-demo">
    <el-card shadow="never" class="af-demo__panel">
      <template #header>
        <div class="af-demo__header">
          <div>
            <div class="af-demo__title">活动开展图 ActivityFlow</div>
            <div class="af-demo__subtitle">
              模拟接口返回 → 适配函数 → 轮询增量更新 · 进度 / 状态 / 图标说明 · 全直角连线 · 自适应
            </div>
            <div class="af-demo__subtitle">
              下方示例依次覆盖：同列交错、跨层长边绕行、分支汇合、手动坐标、窄容器 wrap、条目自定义背景、自定义样式（style / className）。
            </div>
          </div>
          <div class="af-demo__controls">
            <el-radio-group v-model="fit" size="small" aria-label="自适应模式">
              <el-radio-button value="scroll">scroll</el-radio-button>
              <el-radio-button value="scale">scale</el-radio-button>
              <el-radio-button value="wrap">wrap</el-radio-button>
            </el-radio-group>
            <el-radio-group v-model="variant" size="small" aria-label="展示形态">
              <el-radio-button value="fill">填充</el-radio-button>
              <el-radio-button value="bar">细进度条</el-radio-button>
            </el-radio-group>
            <el-checkbox v-model="showValue" size="small">百分比 / 状态文案</el-checkbox>
          </div>
        </div>
      </template>

      <el-alert
        title="数据来自模拟接口，每 4s 轮询一次，仅用 setItemValue / patchItem 做增量更新，不重排布局；手动改值会在下次轮询被接口数据覆盖。悬停条目看接口字段（JSX tooltip），点击条目看 item-click 参数。条目 item.backgroundColor 可自定义背景且优先级最高（接口 bgColor 字段驱动），大模块边框统一配色，不随激活态变化。"
        type="info"
        :closable="false"
        show-icon
        class="af-demo__description"
      />

      <div class="af-demo__toolbar">
        <el-button size="small" @click="pollOnce">刷新一次</el-button>
        <el-switch v-model="polling" size="small" active-text="自动轮询" @change="handlePollingChange" />
        <el-button size="small" @click="setValue">单条改值</el-button>
        <el-button size="small" @click="batchValue">批量改值</el-button>
        <el-button size="small" @click="finishGroup">整组完成</el-button>
        <el-button size="small" @click="addItem">新增条目</el-button>
        <span class="af-demo__log">{{ log }}</span>
      </div>

      <div
        v-loading="loading"
        element-loading-text="模拟接口加载中"
        class="af-demo__flow-box"
        :class="{ 'is-wrap': fit === 'wrap' }"
      >
        <ActivityFlow
          ref="flowRef"
          v-model:groups="groups"
          v-model:links="links"
          :fit="fit"
          :variant="variant"
          :show-value="showValue"
          :status-map="STATUS_MAP"
          :wrap-breakpoint="640"
          active-id="PLAN_BUDGET"
          @change="handleChange"
          @item-click="handleItemClick"
          @icon-click="handleIconClick"
        />
      </div>

      <div class="af-demo__legend">
        <span v-for="item in statusLegend" :key="item.key" class="af-demo__legend-item">
          <i class="af-demo__legend-dot" :style="{ background: item.color }" />
          {{ item.label }}
        </span>
        <span class="af-demo__legend-tip">
          状态码经 STATUS_MAP 映射为文案 / 比例 / 颜色，接口字段变化只改适配层。
        </span>
      </div>
    </el-card>

    <el-card
      v-for="example in layoutExamples"
      :key="example.id"
      shadow="never"
      class="af-demo__panel af-demo__example"
    >
      <template #header>
        <div>
          <div class="af-demo__title">{{ example.title }}</div>
          <div class="af-demo__subtitle">{{ example.description }}</div>
        </div>
      </template>
      <div class="af-demo__static-box" :class="{ 'is-narrow': example.narrow }">
        <ActivityFlow
          :groups="example.groups"
          :links="example.links"
          :fit="example.fit || 'scroll'"
          :variant="variant"
          :show-value="showValue"
          :wrap-breakpoint="640"
        />
      </div>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.af-demo {
  padding: 16px;
}

.af-demo__panel + .af-demo__panel {
  margin-top: 16px;
}

.af-demo__static-box {
  box-sizing: border-box;
  padding: 8px;
  overflow: auto;
  border: 1px dashed #dcdfe6;
  border-radius: 6px;

  &.is-narrow {
    width: 460px;
    max-width: 100%;
  }
}

.af-demo__header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.af-demo__title {
  font-size: 16px;
  font-weight: 600;
}

.af-demo__subtitle {
  margin-top: 4px;
  color: #909399;
  font-size: 12px;
}

.af-demo__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.af-demo__description {
  margin-bottom: 12px;
}

.af-demo__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 12px;
}

.af-demo__log {
  color: #606266;
  font-size: 12px;
}

.af-demo__flow-box {
  box-sizing: border-box;
  width: 100%;
  min-width: 320px;
  max-width: 100%;
  padding: 8px;
  overflow: auto;
  border: 1px dashed #dcdfe6;
  border-radius: 6px;
  resize: horizontal;

  // wrap 模式仅在容器宽度小于断点时生效，演示时自动收窄容器
  &.is-wrap {
    width: 480px;
  }
}

.af-demo__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  margin-top: 12px;
  color: #606266;
  font-size: 12px;
}

.af-demo__legend-item {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.af-demo__legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #909399;
}

.af-demo__legend-tip {
  color: #a8abb2;
}
</style>

<style lang="scss">
// 自定义 className 示例：类名由演示页提供，需作用于组件内部元素，故使用非 scoped 样式
.af-demo-group-strong {
  border-color: #b3d8ff !important;
  background: #f5f9ff !important;
  box-shadow: 0 2px 8px rgb(64 158 255 / 12%);
}

.af-demo-item-tag {
  border-style: dashed !important;
  background: #ecf5ff !important;
  font-weight: 600;
}
</style>
