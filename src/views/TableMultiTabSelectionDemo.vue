<script setup>
/**
 * TablePro 多页签收集勾选数据示例
 *
 * 场景一：TablePro 直接用于页面，页签切换也在当前组件，每个页签各自维护 v-model:selected-rows；
 * 场景二：TablePro 作为子组件封装（TableProTabPanel），页签状态与收集逻辑在父组件，
 *         子组件通过 :selected-rows / @update:selected-rows 透传，清空走 ref 暴露的 clearSelection。
 * 两者最终都收集为 { 页签: [唯一标识...] }。
 *
 * 关键点：
 *   1. 切页签时同时切换 data 与该页签的绑定值（本例用 computed 完成）；
 *   2. 不要所有页签共用同一个绑定值，否则组件会按该值回填同主键行，导致数据串页签；
 *   3. 收集结果过滤掉空页签，得到 { "New York": [1,2] } 而不是 { "New York": [1,2], "Washington": [] }。
 */
import { computed, reactive, ref } from "vue";
import TablePro from "@/components/tablePro/index.vue";
import TableProTabPanel from "./components/TableProTabPanel.vue";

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

// ========== 场景二：TablePro 作为子组件，页签状态在父组件 ==========
const activeTabParent = ref(TABS[0]);
const parentTabSelections = reactive(
  TABS.reduce((acc, tab) => {
    acc[tab] = [];
    return acc;
  }, {}),
);
const panelRef = ref();

const parentCurrentRows = computed(() => tabRows[activeTabParent.value] || []);
const parentCurrentSelection = computed(
  () => parentTabSelections[activeTabParent.value] || [],
);

// 子组件上抛的选中值写回「当前页签」
const onParentSelectionChange = (value) => {
  parentTabSelections[activeTabParent.value] = Array.isArray(value) ? value : [];
};

const clearParentActiveTab = () => {
  panelRef.value?.clearSelection?.();
};
const resetParentTabs = () => {
  TABS.forEach((tab) => {
    parentTabSelections[tab] = [];
  });
};

const parentCollected = computed(() =>
  Object.fromEntries(
    Object.entries(parentTabSelections).filter(
      ([, value]) => value && value.length,
    ),
  ),
);
const parentCollectedText = computed(() =>
  JSON.stringify(parentCollected.value),
);
const parentTabSelectionsText = computed(() =>
  JSON.stringify(parentTabSelections),
);
</script>

<template>
  <div style="padding: 0 20px 24px">
    <el-alert
      type="info"
      :closable="false"
      style="margin-bottom: 12px"
      title="多页签收集勾选数据：场景一为 TablePro 直接用于页面；场景二为 TablePro 封装在子组件、页签状态在父组件。两者都按页签收集为 { 页签: [标识...] }，切回时自动恢复。"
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

    <!-- ========== 场景二：TablePro 作为子组件，页签切换在父组件 ========== -->
    <el-card
      shadow="never"
      header="TablePro 作为子组件 + 父组件切换页签（props / emit 透传）"
    >
      <el-radio-group v-model="activeTabParent" size="large" fill="#409eff">
        <el-radio-button
          v-for="tab in TABS"
          :key="tab"
          :value="tab"
          :label="tab"
        />
      </el-radio-group>

      <TableProTabPanel
        ref="panelRef"
        :columns="columns"
        :data="parentCurrentRows"
        :selected-rows="parentCurrentSelection"
        style="margin-top: 12px"
        @update:selected-rows="onParentSelectionChange"
      />

      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">
            当前页签 {{ activeTabParent }} 的选中值（父组件）：
          </span>
          <code>{{ JSON.stringify(parentCurrentSelection) }}</code>
          <el-button size="small" @click="clearParentActiveTab">
            通过子组件 ref 清空当前页签
          </el-button>
          <el-button size="small" @click="resetParentTabs">
            重置全部页签
          </el-button>
        </div>
        <div class="demo-panel__item">
          <span class="demo-panel__label">收集结果（仅非空页签）：</span>
          <code>{{ parentCollectedText }}</code>
        </div>
        <div class="demo-panel__item">
          <span class="demo-panel__label">各页签原始状态：</span>
          <code>{{ parentTabSelectionsText }}</code>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          父组件持有页签状态与各页签选中值，子组件只做 :selected-rows 下发与
          @update:selected-rows 上抛，清空通过 ref 调用子组件暴露的 clearSelection；
          子组件实例在页签切换时保持不变，只更新 props。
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
