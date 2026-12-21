<script setup>
/**
 * TablePro 多页签收集勾选数据示例
 *
 * 场景：同一个 TablePro 实例不变，仅通过 el-radio-group（或 el-tabs）切换参数，
 * 每个页签各自维护 v-model:selected-rows，最终收集为 { 页签: [唯一标识...] }。
 *
 * 关键点：
 *   1. 切页签时同时切换 data 与该页签的绑定值（本例用 computed 完成）；
 *   2. 不要所有页签共用同一个绑定值，否则组件会按该值回填同主键行，导致数据串页签；
 *   3. 收集结果过滤掉空页签，得到 { "New York": [1,2] } 而不是 { "New York": [1,2], "Washington": [] }。
 */
import { computed, reactive, ref } from "vue";
import TablePro from "@/components/tablePro/index.vue";

const TABS = ["New York", "Washington", "Los Angeles", "Chicago"];

const makeRows = (start, count, prefix) =>
  Array.from({ length: count }, (_, i) => ({
    id: start + i,
    name: `${prefix}-${String(start + i).padStart(2, "0")}`,
  }));

// 每个页签对应一份接口数据（模拟切换参数后重新请求）
const tabRows = {
  "New York": makeRows(1, 6, "NY"),
  Washington: makeRows(7, 6, "WA"),
  "Los Angeles": makeRows(13, 6, "LA"),
  Chicago: makeRows(19, 6, "CHI"),
};

const columns = [
  { type: "checkbox", width: 50 },
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "名称", minWidth: 160 },
];

const activeTab = ref(TABS[0]);
// 每个页签各自一份绑定值
const tabSelections = reactive(
  TABS.reduce((acc, tab) => {
    acc[tab] = [];
    return acc;
  }, {}),
);

// 当前页签需要切换的两个输入：数据 + 绑定值（实例保持不变）
const currentRows = computed(() => tabRows[activeTab.value] || []);
const currentSelection = computed({
  get: () => tabSelections[activeTab.value] || [],
  set: (value) => {
    tabSelections[activeTab.value] = Array.isArray(value) ? value : [];
  },
});

// 收集结果：仅保留有选中值的页签
const collected = computed(() =>
  Object.fromEntries(
    Object.entries(tabSelections).filter(([, value]) => value && value.length),
  ),
);
const collectedText = computed(() => JSON.stringify(collected.value));
const tabSelectionsText = computed(() => JSON.stringify(tabSelections));

const clearActiveTab = () => {
  tabSelections[activeTab.value] = [];
};
const resetAllTabs = () => {
  TABS.forEach((tab) => {
    tabSelections[tab] = [];
  });
};
</script>

<template>
  <div style="padding: 0 20px 24px">
    <el-alert
      type="info"
      :closable="false"
      style="margin-bottom: 12px"
      title="同一 TablePro 实例 + 页签切换参数：每个页签各自维护绑定值，切页签时同时切换 data 与 v-model:selected-rows；勾选数据按页签收集为 { 页签: [标识...] }，切回时自动恢复。"
    />

    <el-card shadow="never" header="多页签收集勾选数据（el-radio-group + 同一实例）">
      <el-radio-group v-model="activeTab" size="large" fill="#409eff">
        <el-radio-button
          v-for="tab in TABS"
          :key="tab"
          :value="tab"
          :label="tab"
        />
      </el-radio-group>

      <TablePro
        :columns="columns"
        :data="currentRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        selection-value-mode="key"
        height="260px"
        style="margin-top: 12px"
        v-model:selected-rows="currentSelection"
      />

      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">
            当前页签 {{ activeTab }} 的绑定值：
          </span>
          <code>{{ JSON.stringify(currentSelection) }}</code>
          <el-button size="small" @click="clearActiveTab">清空当前页签</el-button>
          <el-button size="small" @click="resetAllTabs">重置全部页签</el-button>
        </div>
        <div class="demo-panel__item">
          <span class="demo-panel__label">收集结果（仅非空页签）：</span>
          <code>{{ collectedText }}</code>
        </div>
        <div class="demo-panel__item">
          <span class="demo-panel__label">各页签原始状态：</span>
          <code>{{ tabSelectionsText }}</code>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          切页签时请同时切换 data 与绑定值（本例通过 computed 完成）。若所有页签共用同一个绑定值，
          切到新页签后组件会按该值回填同主键行，导致新页签也带上上一个页签的勾选，
          最终收集结果出现 {"A":[1,2],"B":[1,2]} 这类串数据问题。
        </div>
      </div>
    </el-card>
  </div>
</template>

<style scoped lang="scss">
.demo-panel {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter, #e4e7ed);
  border-radius: 4px;
  background: var(--el-fill-color-lighter, #fafafa);

  &__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    line-height: 1.8;
    color: var(--el-text-color-regular, #606266);
  }

  &__label {
    color: var(--el-text-color-secondary, #909399);
  }

  &__tip {
    margin-top: 4px;
    color: var(--el-text-color-secondary, #909399);
  }

  code {
    padding: 0 4px;
    font-family: var(--el-font-family-mono, monospace);
    color: var(--el-color-primary, #409eff);
    word-break: break-all;
  }
}
</style>
