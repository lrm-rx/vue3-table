<script setup>
/**
 * 表单搜索 ↔ TablePro 表头过滤 双向联动示例：
 *   · 表单 label 与表格列 title 使用相同中文名称，但字段名不同（通过 title 映射）
 *   · 表单/表头过滤变化互相联动，并同时驱动中间 ECharts 图表与表格查询
 *   · 过滤条件经 filterStorage 持久化到 localStorage，下次进入自动恢复
 *   · 规范过滤模型（v-model:filters）使用 field → 规范值，详见 tablePro README
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { isEqual } from "lodash-es";
import * as echarts from "echarts";
import FormPro from "@/components/formPro/index.vue";
import TablePro from "@/components/tablePro/index.vue";
import { isSameFilterState } from "@/components/tablePro/utils/filterModel.js";

const DEPARTMENTS = ["研发部", "产品部", "设计部", "运营部"];
const ROLES = ["管理员", "编辑", "访客", "开发者"];
const CITIES = ["杭州", "上海", "北京", "深圳"];
const STATUS_OPTIONS = [
  { label: "启用", value: 1 },
  { label: "禁用", value: 0 },
];

const optionList = (values) => values.map((value) => ({ label: value, value }));

// 演示数据（静态数据 + localFilterSort：无需接口即可完整体验联动）
const rows = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1,
  name: `员工${String(i + 1).padStart(2, "0")}`,
  dept: DEPARTMENTS[i % DEPARTMENTS.length],
  role: ROLES[i % ROLES.length],
  status: i % 3 === 0 ? 0 : 1,
  age: 22 + ((i * 7) % 25),
  city: CITIES[i % CITIES.length],
}));

const columns = ref([
  { field: "name", title: "姓名", filterType: "FilterInput", minWidth: 110 },
  {
    field: "dept",
    title: "部门",
    filterType: "FilterCheckbox",
    filterRender: {
      name: "FilterCheckbox",
      props: { options: optionList(DEPARTMENTS) },
    },
  },
  {
    field: "role",
    title: "角色",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: optionList(ROLES) } },
  },
  {
    field: "status",
    title: "状态",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: STATUS_OPTIONS } },
  },
  { field: "age", title: "年龄", filterType: "FilterNumberRange", minWidth: 100 },
  {
    field: "city",
    title: "城市",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: optionList(CITIES) } },
  },
]);

// 表单字段名与表格字段名不同，靠 title（中文名称）建立映射
const fieldByTitle = {};
columns.value.forEach((col) => {
  fieldByTitle[col.title] = col.field;
});

const trimText = (value) => {
  const text = value == null ? "" : String(value).trim();
  return text || undefined;
};
const toListFilter = (value) => {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  return [...value];
};
const toAgeFilter = (value) => {
  if (value === null || value === undefined || value === "") return undefined;
  return [Number(value), null];
};
const fromText = (value) => (value == null ? "" : String(value));
const fromList = (value) => (Array.isArray(value) ? [...value] : []);
const fromAge = (value) => {
  if (!Array.isArray(value)) return null;
  return value[0] === undefined ? null : value[0];
};

// title → 表单字段的转换器：字段名不同、值结构不同（如年龄单值 ↔ 区间）都在这里适配
const filterLinks = [
  { title: "姓名", formProp: "keyword", toFilter: trimText, fromFilter: fromText },
  { title: "部门", formProp: "deptList", toFilter: toListFilter, fromFilter: fromList },
  { title: "角色", formProp: "roleList", toFilter: toListFilter, fromFilter: fromList },
  { title: "状态", formProp: "statusList", toFilter: toListFilter, fromFilter: fromList },
  { title: "年龄", formProp: "ageMin", toFilter: toAgeFilter, fromFilter: fromAge },
  { title: "城市", formProp: "cityList", toFilter: toListFilter, fromFilter: fromList },
];

const defaultFilters = { role: ["管理员", "开发者"] };

const buildFormFromFilters = (filters) => {
  const form = {};
  filterLinks.forEach((link) => {
    const field = fieldByTitle[link.title];
    const value = field ? (filters || {})[field] : undefined;
    form[link.formProp] = link.fromFilter(value);
  });
  return form;
};

const buildFiltersFromForm = (form) => {
  const filters = {};
  filterLinks.forEach((link) => {
    const field = fieldByTitle[link.title];
    if (!field) return;
    const value = link.toFilter(form[link.formProp]);
    if (value !== undefined) filters[field] = value;
  });
  return filters;
};

const formData = ref(buildFormFromFilters(defaultFilters));
const tableFilters = ref({ ...defaultFilters });
const tableRef = ref(null);

const formItems = ref([
  {
    prop: "keyword",
    label: "姓名",
    itemRender: { name: "ElInput", props: { placeholder: "姓名关键字", clearable: true } },
  },
  {
    prop: "deptList",
    label: "部门",
    itemRender: { name: "ElCheckboxGroup", options: optionList(DEPARTMENTS) },
  },
  {
    prop: "roleList",
    label: "角色",
    itemRender: { name: "ElCheckboxGroup", options: optionList(ROLES) },
  },
  {
    prop: "statusList",
    label: "状态",
    itemRender: { name: "ElCheckboxGroup", options: STATUS_OPTIONS },
  },
  {
    prop: "ageMin",
    label: "年龄",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, max: 120, controlsPosition: "right", placeholder: "最小年龄" },
    },
  },
  {
    prop: "cityList",
    label: "城市",
    itemRender: {
      name: "ElSelect",
      options: optionList(CITIES),
      props: { multiple: true, collapseTags: true, placeholder: "请选择城市" },
    },
  },
]);

// 表单 → 表头过滤（Value 结构由 filterLinks 转换）
watch(
  formData,
  (form) => {
    const next = buildFiltersFromForm(form);
    if (isSameFilterState(next, tableFilters.value)) return;
    tableFilters.value = next;
  },
  { deep: true },
);

// 表头过滤 / 缓存恢复 → 表单（v-model:filters 的 update 事件）
watch(
  tableFilters,
  (filters) => {
    const nextForm = buildFormFromFilters(filters || {});
    if (isEqual(nextForm, formData.value)) return;
    formData.value = nextForm;
  },
  { deep: true },
);

const handleSearch = () => {
  // 表单值已通过 v-model 实时同步；此处演示强制重新查询（相同条件也刷新）
  tableRef.value?.setFilterState(buildFiltersFromForm(formData.value), { force: true });
};

const handleReset = () => {
  formData.value = buildFormFromFilters(defaultFilters);
  tableFilters.value = buildFiltersFromForm(formData.value);
};

// ========== 图表统计：使用与 TablePro 相同的规范过滤条件筛选全量数据 ==========
const listMatches = (selected, value) => {
  if (!Array.isArray(selected) || selected.length === 0) return true;
  return selected.some((item) => String(item) === String(value));
};

const matchesCanonicalFilters = (row, filters) => {
  if (filters.name) {
    const keyword = String(filters.name).toLowerCase();
    if (!String(row.name).toLowerCase().includes(keyword)) return false;
  }
  if (!listMatches(filters.dept, row.dept)) return false;
  if (!listMatches(filters.role, row.role)) return false;
  if (!listMatches(filters.status, row.status)) return false;
  if (!listMatches(filters.city, row.city)) return false;
  if (Array.isArray(filters.age)) {
    const min = filters.age[0];
    const max = filters.age[1];
    if (min !== null && min !== undefined && row.age < Number(min)) return false;
    if (max !== null && max !== undefined && row.age > Number(max)) return false;
  }
  return true;
};

const filteredRows = computed(() =>
  rows.filter((row) => matchesCanonicalFilters(row, tableFilters.value || {})),
);

const chartData = computed(() => {
  const counts = {};
  DEPARTMENTS.forEach((dept) => {
    counts[dept] = 0;
  });
  filteredRows.value.forEach((row) => {
    counts[row.dept] += 1;
  });
  return {
    categories: [...DEPARTMENTS],
    values: DEPARTMENTS.map((dept) => counts[dept]),
    total: filteredRows.value.length,
  };
});

const chartEl = ref(null);
let chart = null;

const renderChart = () => {
  if (!chartEl.value) return;
  if (!chart) chart = echarts.init(chartEl.value);
  chart.setOption({
    animationDuration: 300,
    tooltip: { trigger: "axis" },
    grid: { left: 40, right: 20, top: 20, bottom: 28 },
    xAxis: { type: "category", data: chartData.value.categories },
    yAxis: { type: "value", minInterval: 1 },
    series: [
      {
        name: "人数",
        type: "bar",
        barMaxWidth: 40,
        itemStyle: { color: "#409eff", borderRadius: [4, 4, 0, 0] },
        data: chartData.value.values,
      },
    ],
  });
};

const resizeChart = () => chart?.resize();

watch(chartData, () => nextTick(renderChart), { deep: true });

onMounted(() => {
  nextTick(renderChart);
  window.addEventListener("resize", resizeChart);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", resizeChart);
  if (chart) chart.dispose();
  chart = null;
});
</script>

<template>
  <div class="filter-link-demo">
    <el-card shadow="never" class="demo-card">
      <template #header>
        <div class="demo-title">① 表单搜索（label 与表头 title 中文名一致，字段名不同）</div>
      </template>
      <FormPro
        v-model="formData"
        :items="formItems"
        :columns="3"
        label-width="62px"
      />
      <div class="demo-actions">
        <el-button type="primary" @click="handleSearch">搜索</el-button>
        <el-button @click="handleReset">重置</el-button>
        <span class="demo-hint">
          修改表单或表头过滤都会实时联动；条件自动保存到 localStorage，刷新页面后恢复
        </span>
      </div>
    </el-card>

    <el-card shadow="never" class="demo-card">
      <template #header>
        <div class="demo-title">
          ② 图表统计（随过滤条件联动）
          <span class="demo-total">命中 {{ chartData.total }} 人</span>
        </div>
      </template>
      <div ref="chartEl" class="demo-chart"></div>
    </el-card>

    <el-card shadow="never" class="demo-card">
      <template #header>
        <div class="demo-title">
          ③ TablePro 表格（v-model:filters + filterStorage）
          <code class="demo-filters">{{ JSON.stringify(tableFilters) }}</code>
        </div>
      </template>
      <TablePro
        ref="tableRef"
        v-model:filters="tableFilters"
        :columns="columns"
        :data="rows"
        :local-filter-sort="true"
        :pagination="true"
        :pager-config="{ pageSize: 8 }"
        :init-param="{ filters: defaultFilters }"
        :filter-storage="{ mode: 'localStorage', key: 'table-filter-link-demo', debounce: 200 }"
        :show-toolbar="true"
        height="auto"
        style="height: 440px"
      />
    </el-card>
  </div>
</template>

<style scoped>
.filter-link-demo {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.demo-card :deep(.el-card__header) {
  padding: 10px 16px;
}
.demo-title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  font-weight: 600;
}
.demo-total {
  font-size: 13px;
  font-weight: 400;
  color: #606266;
}
.demo-filters {
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 400;
  color: #409eff;
  background: #ecf5ff;
  border-radius: 4px;
}
.demo-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.demo-hint {
  font-size: 12px;
  color: #909399;
}
.demo-chart {
  width: 100%;
  height: 220px;
}
</style>
