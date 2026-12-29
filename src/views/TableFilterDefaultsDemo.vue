<script setup>
/**
 * 过滤默认值配置示例：
 * 1. initParam.filters 给表头默认值，v-model:filters 初始为空时由组件回填
 * 2. v-model:filters 非空值优先于 initParam.filters
 * 3. 列配置自身 filters 的默认 data/checked（initParam.filters={} 不会清掉）
 * 4. initParam.filters={} 且无其它来源时不会勾选/赋值
 */
import { ref } from "vue";
import TablePro from "@/components/tablePro/index.vue";

const ROLE_OPTIONS = [
  { label: "管理员", value: "管理员" },
  { label: "编辑", value: "编辑" },
  { label: "访客", value: "访客" },
  { label: "开发者", value: "开发者" },
];
const ROLES = ROLE_OPTIONS.map((item) => item.value);

const rows = Array.from({ length: 16 }, (_, i) => ({
  id: i + 1,
  name: `员工${String(i + 1).padStart(2, "0")}`,
  role: ROLES[i % ROLES.length],
}));

const makeColumns = (withColumnDefault = false) => [
  { field: "name", title: "姓名", filterType: "FilterInput", minWidth: 110 },
  {
    field: "role",
    title: "角色",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: ROLE_OPTIONS } },
    ...(withColumnDefault
      ? {
          filters: [
            {
              data: { values: ["管理员", "访客"], search: "" },
              checked: true,
            },
          ],
        }
      : {}),
  },
];

const baseColumns = makeColumns();
const columnDefaultColumns = makeColumns(true);
const defaultFilters = { role: ["管理员", "编辑"] };
const emptyFilters = {};

// 每个场景使用独立的 v-model，展示互不影响的初始优先级
const initParamModel = ref({});
const vModelPriority = ref({ role: ["访客"] });
const columnDefaultModel = ref({});
const emptyInitModel = ref({});
</script>

<template>
  <div class="filter-defaults">
    <el-card shadow="never" class="filter-defaults-intro">
      <div class="filter-defaults-lead">
        <strong>过滤默认值配置示例</strong>
        <p>
          初始优先级：有效 <code>filterStorage</code> 缓存 &gt; 非空
          <code>v-model:filters</code> &gt; <code>initParam.filters</code>
          &gt; 列自身默认过滤配置。以下四个表格使用独立的过滤模型，便于对比最终写入结果。
        </p>
      </div>
    </el-card>

    <div class="filter-defaults-grid">
      <el-card shadow="never" class="filter-default-card">
        <template #header>
          <div class="filter-default-title">① initParam.filters 提供默认值</div>
        </template>
        <p class="filter-default-desc">
          <code>v-model:filters</code> 初始为空对象，<code>initParam.filters</code>
          传入“管理员 / 编辑”。组件初始化后会把默认值写入表头，并通过
          <code>update:filters</code> 回填到 v-model。
        </p>
        <div class="filter-default-state">
          <span>当前 v-model:filters：</span>
          <code class="filter-default-model">{{ JSON.stringify(initParamModel) }}</code>
        </div>
        <TablePro
          v-model:filters="initParamModel"
          :columns="baseColumns"
          :data="rows"
          :init-param="{ filters: defaultFilters }"
          :local-filter-sort="true"
          :pagination="false"
          :show-toolbar="false"
          :auto-column-width="false"
          height="220"
        />
      </el-card>

      <el-card shadow="never" class="filter-default-card">
        <template #header>
          <div class="filter-default-title">② v-model:filters 优先于 initParam</div>
        </template>
        <p class="filter-default-desc">
          这里 <code>initParam.filters</code> 仍为“管理员 / 编辑”，但
          <code>v-model:filters</code> 初始为非空的“访客”。v-model 优先，表头与模型保持“访客”。
        </p>
        <div class="filter-default-state">
          <span>当前 v-model:filters：</span>
          <code class="filter-default-model">{{ JSON.stringify(vModelPriority) }}</code>
        </div>
        <TablePro
          v-model:filters="vModelPriority"
          :columns="baseColumns"
          :data="rows"
          :init-param="{ filters: defaultFilters }"
          :local-filter-sort="true"
          :pagination="false"
          :show-toolbar="false"
          :auto-column-width="false"
          height="220"
        />
      </el-card>

      <el-card shadow="never" class="filter-default-card">
        <template #header>
          <div class="filter-default-title">③ 列配置自身提供默认过滤</div>
        </template>
        <p class="filter-default-desc">
          <code>initParam.filters</code> 传入空对象，但列配置自带
          <code>filters[0].data.values = ["管理员", "访客"]</code> 且
          <code>checked: true</code>。空 initParam 不会清掉列默认值，就绪后回填模型。
        </p>
        <div class="filter-default-state">
          <span>当前 v-model:filters：</span>
          <code class="filter-default-model">{{ JSON.stringify(columnDefaultModel) }}</code>
        </div>
        <TablePro
          v-model:filters="columnDefaultModel"
          :columns="columnDefaultColumns"
          :data="rows"
          :init-param="{ filters: emptyFilters }"
          :local-filter-sort="true"
          :pagination="false"
          :show-toolbar="false"
          :auto-column-width="false"
          height="220"
        />
      </el-card>

      <el-card shadow="never" class="filter-default-card">
        <template #header>
          <div class="filter-default-title">④ 空 initParam.filters 本身不产生默认值</div>
        </template>
        <p class="filter-default-desc">
          既没有非空 <code>v-model:filters</code>，也没有列级默认过滤时，
          <code>initParam.filters = {}</code> 不会给任何表头过滤列赋值或勾选，模型保持空对象。
        </p>
        <div class="filter-default-state">
          <span>当前 v-model:filters：</span>
          <code class="filter-default-model">{{ JSON.stringify(emptyInitModel) }}</code>
        </div>
        <TablePro
          v-model:filters="emptyInitModel"
          :columns="baseColumns"
          :data="rows"
          :init-param="{ filters: emptyFilters }"
          :local-filter-sort="true"
          :pagination="false"
          :show-toolbar="false"
          :auto-column-width="false"
          height="220"
        />
      </el-card>
    </div>
  </div>
</template>

<style scoped>
.filter-defaults {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.filter-defaults-intro :deep(.el-card__body) {
  padding: 16px;
}

.filter-defaults-lead {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 1.7;
  color: #606266;
}

.filter-defaults-lead strong {
  font-size: 15px;
  color: #303133;
}

.filter-defaults-lead p {
  margin: 0;
}

.filter-defaults-lead code,
.filter-default-desc code,
.filter-default-state code {
  color: #409eff;
  word-break: break-all;
}

.filter-defaults-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.filter-default-card {
  min-width: 0;
}

.filter-default-title {
  font-weight: 600;
}

.filter-default-desc {
  min-height: 66px;
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.7;
  color: #606266;
}

.filter-default-state {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-height: 22px;
  margin-bottom: 10px;
  font-size: 13px;
  color: #606266;
}

@media (max-width: 1100px) {
  .filter-defaults-grid {
    grid-template-columns: 1fr;
  }
}
</style>
