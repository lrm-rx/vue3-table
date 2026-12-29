<script setup>
/**
 * TablePro 过滤联动「全场景」示例（/table-filter-link-full）
 *
 * 覆盖：
 *   1. 上面表单搜索（FormPro）↔ 下面 TablePro 表头过滤 双向联动
 *   2. 表单 label 与表头 title 中文名一致、字段名不同（通过 title 映射 + 值结构转换）
 *   3. 四种过滤类型：FilterInput / FilterCheckbox / FilterNumberRange / FilterDateRange
 *   4. 初始默认过滤值（initParam.filters）+ 表单默认值
 *   5. 远程模式 requestApi：每次过滤条件变化重新查询（请求参数实时展示）
 *   6. 中间 ECharts 图表随表单 / 表头过滤条件实时统计
 *   7. 过滤条件持久化三种方案：localStorage / IndexedDB / 数据库（api 接口模拟）
 *      · 通过 :key 切换模式，各自使用独立存储 key
 *      · 首次进入若已有缓存：在首次数据请求前恢复（请求参数即带缓存条件）
 *      · 刷新页面验证：表单 + 表头过滤 + 图表 + 表格全部按缓存恢复
 *   8. setFilterState({force:true}) 强制重查；重置默认条件；清空全部条件
 *   9. 同值不传 force 不重复请求 vs force 重查；setFilterState 只认过滤字段（aa 等普通参数会被忽略）
 *  10. search(params?)：filters 写表头高亮，普通参数（如 aa）合并进 searchParam
 *  11. 重挂后立即 search：组件内部等待预取 / 列就绪后应用过滤并请求，父级无需 nextTick
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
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
const pad2 = (value) => String(value).padStart(2, "0");

// 演示数据源（模拟后端数据库中的数据）
const rows = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1,
  name: `员工${pad2(i + 1)}`,
  dept: DEPARTMENTS[i % DEPARTMENTS.length],
  role: ROLES[i % ROLES.length],
  status: i % 5 === 0 ? 0 : 1,
  age: 22 + ((i * 7) % 25),
  joinDate: `2024-${pad2((i % 12) + 1)}-${pad2((i % 27) + 1)}`,
  city: CITIES[i % CITIES.length],
}));

// ========== TablePro 列配置（中文标题 = 表单 label）==========
const columns = ref([
  { field: "name", title: "姓名", filterType: "FilterInput", minWidth: 110 },
  {
    field: "dept",
    title: "部门",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: optionList(DEPARTMENTS) } },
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
  { field: "age", title: "年龄", filterType: "FilterNumberRange", minWidth: 120 },
  { field: "joinDate", title: "入职日期", filterType: "FilterDateRange", minWidth: 170 },
  {
    field: "city",
    title: "城市",
    filterType: "FilterCheckbox",
    filterRender: { name: "FilterCheckbox", props: { options: optionList(CITIES) } },
  },
]);

// ========== 中文标题 → 表格字段映射（表单字段名可以完全不同）==========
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
const toRangeFilter = (value) => {
  if (!Array.isArray(value) || value.length < 2) return undefined;
  const first = value[0] === "" || value[0] === undefined ? null : value[0];
  const second = value[1] === "" || value[1] === undefined ? null : value[1];
  if (first === null && second === null) return undefined;
  return [first, second];
};
const fromText = (value) => (value == null ? "" : String(value));
const fromList = (value) => (Array.isArray(value) ? [...value] : []);
const fromAge = (value) => {
  if (!Array.isArray(value)) return null;
  return value[0] === undefined ? null : value[0];
};
const fromRange = (value) => {
  if (!Array.isArray(value)) return null;
  return [value[0] ?? null, value[1] ?? null];
};

// title → 表单字段的转换器：字段名映射 + 值结构转换（单值年龄 ↔ [min, max] 等）
const filterLinks = [
  { title: "姓名", formProp: "keyword", toFilter: trimText, fromFilter: fromText },
  { title: "部门", formProp: "deptList", toFilter: toListFilter, fromFilter: fromList },
  { title: "角色", formProp: "roleList", toFilter: toListFilter, fromFilter: fromList },
  { title: "状态", formProp: "statusList", toFilter: toListFilter, fromFilter: fromList },
  { title: "年龄", formProp: "ageMin", toFilter: toAgeFilter, fromFilter: fromAge },
  { title: "入职日期", formProp: "joinDateRange", toFilter: toRangeFilter, fromFilter: fromRange },
  { title: "城市", formProp: "cityList", toFilter: toListFilter, fromFilter: fromList },
];

const defaultFilters = { role: ["管理员", "编辑", "开发者"] };
const tableInitParam = { filters: defaultFilters, pageSize: 8 };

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
const tableFilters = ref({ role: [...defaultFilters.role] });
const tableRef = ref(null);

const formItems = ref([
  {
    prop: "keyword",
    label: "姓名",
    itemRender: { name: "ElInput", props: { placeholder: "姓名关键字", clearable: true } },
  },
  { prop: "deptList", label: "部门", itemRender: { name: "ElCheckboxGroup", options: optionList(DEPARTMENTS) } },
  { prop: "roleList", label: "角色", itemRender: { name: "ElCheckboxGroup", options: optionList(ROLES) } },
  { prop: "statusList", label: "状态", itemRender: { name: "ElCheckboxGroup", options: STATUS_OPTIONS } },
  {
    prop: "ageMin",
    label: "年龄",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, max: 120, controlsPosition: "right", placeholder: "最小年龄" },
    },
  },
  {
    prop: "joinDateRange",
    label: "入职日期",
    itemRender: {
      name: "ElDatePicker",
      props: {
        type: "daterange",
        valueFormat: "YYYY-MM-DD",
        rangeSeparator: "至",
        startPlaceholder: "开始日期",
        endPlaceholder: "结束日期",
      },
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

// ========== 表单 ↔ 表头过滤 双向联动 ==========
// 表单 → 表头：v-model:filters
watch(
  formData,
  (form) => {
    const next = buildFiltersFromForm(form);
    if (isSameFilterState(next, tableFilters.value)) return;
    tableFilters.value = next;
  },
  { deep: true },
);

// 表头过滤 / 缓存恢复 → 表单
watch(
  tableFilters,
  (filters) => {
    const nextForm = buildFormFromFilters(filters || {});
    if (isEqual(nextForm, formData.value)) return;
    formData.value = nextForm;
  },
  { deep: true },
);

// ========== 存储模式：localStorage / IndexedDB / 数据库（API 模拟）==========
const STORAGE_MODES = [
  { value: "localStorage", label: "浏览器缓存 localStorage" },
  { value: "indexedDB", label: "IndexedDB" },
  { value: "api", label: "数据库（API 模拟）" },
];
const route = useRoute();
const router = useRouter();
const normalizeMode = (mode) => {
  if (STORAGE_MODES.some((item) => item.value === mode)) return mode;
  return "localStorage";
};
const storageMode = ref(normalizeMode(route.query.mode));

// 用 localStorage 模拟「服务端数据库」：供 api 模式通过 loadUrl / saveUrl 读写
const MOCK_DB_PREFIX = "table-filter-link-full-db:";
const mockDbRequest = {
  get: async (url, query) => {
    let raw = null;
    try {
      raw = localStorage.getItem(MOCK_DB_PREFIX + query.key);
    } catch {
      raw = null;
    }
    return { data: raw ? JSON.parse(raw) : null };
  },
  post: async (url, body) => {
    localStorage.setItem(MOCK_DB_PREFIX + body.key, JSON.stringify(body));
    return { data: true };
  },
  put: async (url, body) => {
    localStorage.setItem(MOCK_DB_PREFIX + body.key, JSON.stringify(body));
    return { data: true };
  },
};

const storageKey = computed(() => `table-filter-link-full-${storageMode.value}`);
const filterStorageConfig = computed(() => {
  const key = storageKey.value;
  if (storageMode.value === "indexedDB") {
    return {
      mode: "indexedDB",
      key,
      debounce: 200,
      indexedDB: {
        dbName: "table-filter-link-full-demo",
        storeName: "filter-state",
        version: 1,
      },
    };
  }
  if (storageMode.value === "api") {
    return {
      mode: "api",
      key,
      debounce: 200,
      api: {
        loadUrl: "/mock-api/filter-state",
        saveUrl: "/mock-api/filter-state",
        request: mockDbRequest,
      },
    };
  }
  return { mode: "localStorage", key, debounce: 200 };
});

// ========== 请求日志（展示首屏/过滤变化时 requestApi 实际收到的参数）==========
const requestLog = ref([]);
const requestCount = ref(0);
const businessParam = ref("xx");
const tableMountSeq = ref(0);
const actionHint = ref("");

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
  if (Array.isArray(filters.joinDate)) {
    const start = filters.joinDate[0];
    const end = filters.joinDate[1];
    if (start && row.joinDate < String(start)) return false;
    if (end && row.joinDate > String(end)) return false;
  }
  return true;
};

const hasRangeValues = (range) => {
  if (!Array.isArray(range)) return false;
  return range.some((value) => value !== null && value !== undefined && value !== "");
};

// 模拟后端接口：入参来自 TablePro 的 searchParam（按字段名传），按条件过滤 + 分页
const fakeRequestApi = async (params) => {
  requestCount.value += 1;
  requestLog.value.unshift({ seq: requestCount.value, params: { ...params } });
  if (requestLog.value.length > 6) requestLog.value.length = 6;

  const filters = {};
  if (params.name) filters.name = params.name;
  if (Array.isArray(params.dept) && params.dept.length) filters.dept = params.dept;
  if (Array.isArray(params.role) && params.role.length) filters.role = params.role;
  if (Array.isArray(params.status) && params.status.length) filters.status = params.status;
  if (Array.isArray(params.city) && params.city.length) filters.city = params.city;
  if (hasRangeValues(params.age)) filters.age = params.age;
  if (hasRangeValues(params.joinDate)) filters.joinDate = params.joinDate;

  const filtered = rows.filter((row) => matchesCanonicalFilters(row, filters));
  const pageNum = Number(params.pageNum) || 1;
  const pageSize = Number(params.pageSize) || 8;
  const start = (pageNum - 1) * pageSize;
  return { list: filtered.slice(start, start + pageSize), total: filtered.length };
};

// ========== 操作按钮 ==========
const handleSearch = () => {
  // 表单值已实时同步到 tableFilters；force 表示相同条件也重新查询
  tableRef.value?.setFilterState(buildFiltersFromForm(formData.value), { force: true });
  ElMessage.success("已触发重新查询（force）");
};

const handleApplyCurrentFilters = () => {
  // 显式写 force: false 与省略 options 等价：状态有变化才查询，同值返回 false 且不请求
  const applied = tableRef.value?.setFilterState(
    buildFiltersFromForm(formData.value),
    { force: false },
  );
  actionHint.value = applied
    ? "条件有变化：setFilterState 已应用并触发一次查询"
    : "条件与当前一致：setFilterState 返回 false，请求次数不变；需要重查请用“搜索（强制重查）”";
  if (applied) ElMessage.success(actionHint.value);
  else ElMessage.info(actionHint.value);
};

const handleSearchWithParams = () => {
  tableRef.value?.search({
    filters: buildFiltersFromForm(formData.value),
    aa: businessParam.value || undefined,
  });
  actionHint.value =
    "search({ filters, aa })：filters 写回表头并高亮；aa 作为普通查询参数进入 searchParam";
};

const handleSearchOnlyParam = () => {
  tableRef.value?.search({ aa: businessParam.value || undefined });
  actionHint.value =
    "search({ aa })：不改动表头过滤；当前过滤条件保留，aa 只作为普通查询参数发送";
};

const handleEarlySearch = async () => {
  tableMountSeq.value += 1;
  await nextTick();
  tableRef.value?.search({
    filters: buildFiltersFromForm(formData.value),
    aa: businessParam.value || undefined,
  });
  actionHint.value =
    "已重新挂载并在列就绪前立即调用 search({ filters, aa })：组件内部会等待列配置预取和 vxe 列就绪，再应用过滤并只请求一次";
};

const handleResetDefaults = () => {
  const nextForm = buildFormFromFilters(defaultFilters);
  formData.value = nextForm;
  const nextFilters = buildFiltersFromForm(nextForm);
  tableFilters.value = nextFilters;
  nextTick(() => tableRef.value?.setFilterState(nextFilters, { force: true }));
};

const handleClearAll = () => {
  formData.value = buildFormFromFilters({});
  tableFilters.value = {};
  nextTick(() => tableRef.value?.setFilterState({}, { force: true }));
};

const handleReload = () => {
  window.location.reload();
};

watch(storageMode, (mode) => {
  requestLog.value = [];
  requestCount.value = 0;
  router.replace({ path: route.path, query: { ...route.query, mode } });
});

// ========== 中间 ECharts 图表：与表格使用同一套规范过滤条件 ==========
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
  <div class="filter-link-full">
    <el-card shadow="never" class="full-card">
      <template #header>
        <div class="full-title">
          ① 表单搜索（label 与表头 title 中文名一致，字段名不同）
          <span class="full-tip">表单 ↔ 表头过滤双向实时联动 · 初始默认过滤值</span>
        </div>
      </template>
      <FormPro v-model="formData" :items="formItems" :columns="3" label-width="82px" />
      <div class="full-actions">
        <el-button type="primary" @click="handleSearch">搜索（强制重查）</el-button>
        <el-button @click="handleApplyCurrentFilters">应用条件（不强制）</el-button>
        <el-button @click="handleSearchWithParams">search({ filters, aa })</el-button>
        <el-button @click="handleSearchOnlyParam">search({ aa }) 仅普通参数</el-button>
        <el-button @click="handleResetDefaults">重置默认条件</el-button>
        <el-button @click="handleClearAll">清空全部条件</el-button>
        <el-button @click="handleEarlySearch">重挂并立即 search（内部等待）</el-button>
        <el-button @click="handleReload">刷新页面（验证缓存恢复）</el-button>
      </div>
      <div class="full-param-row">
        <span class="full-label">普通查询参数 aa：</span>
        <el-input
          v-model="businessParam"
          size="small"
          placeholder="如 xx"
          style="width: 160px"
        />
        <span class="full-hint">{{ actionHint }}</span>
      </div>
      <div class="full-mode-row">
        <span class="full-label">过滤条件存储方案：</span>
        <el-radio-group v-model="storageMode" size="small">
          <el-radio-button
            v-for="item in STORAGE_MODES"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </el-radio-button>
        </el-radio-group>
        <span class="full-key">{{ storageKey }}</span>
      </div>
      <div class="full-state">
        <div>
          <span class="full-label">v-model:filters（规范过滤模型）：</span>
          <code>{{ JSON.stringify(tableFilters) }}</code>
        </div>
        <div>
          <span class="full-label">最近一次 requestApi 参数：</span>
          <code>{{ JSON.stringify(requestLog[0]?.params || {}) }}</code>
        </div>
        <div class="full-count">请求次数：{{ requestCount }}</div>
      </div>
    </el-card>

    <el-card shadow="never" class="full-card">
      <template #header>
        <div class="full-title">
          ② 图表统计（随过滤条件实时联动）
          <span class="full-tip">命中 {{ chartData.total }} 人</span>
        </div>
      </template>
      <div ref="chartEl" class="full-chart"></div>
    </el-card>

    <el-card shadow="never" class="full-card">
      <template #header>
        <div class="full-title">
          ③ TablePro 表格（远程 requestApi + 表头四种过滤类型）
          <span class="full-tip">
            filterStorage: {{ storageMode }} · 首次请求前恢复缓存
          </span>
        </div>
      </template>
      <TablePro
        :key="`${storageMode}:${tableMountSeq}`"
        ref="tableRef"
        v-model:filters="tableFilters"
        :columns="columns"
        :request-api="fakeRequestApi"
        :pagination="true"
        :pager-config="{ pageSize: 8, pageSizes: [8, 16, 30] }"
        :init-param="tableInitParam"
        :filter-storage="filterStorageConfig"
        :show-toolbar="true"
        height="auto"
        style="height: 460px"
      />
    </el-card>

    <el-card shadow="never" class="full-card">
      <template #header>
        <div class="full-title">④ 本次修改 / 常见疑问说明</div>
      </template>
      <ul class="full-notes">
        <li>
          <code>setFilterState(state, { force? })</code>
          只处理表头规范过滤模型：按列配置的 <code>filterType</code> /
          <code>filterRender</code> 写回表头并高亮；未出现的字段视为清空。<code>aa</code>
          这类非过滤字段会被忽略，不会合并进
          <code>searchParam</code>。
        </li>
        <li>
          <code>search(params?)</code>：不传参保持原 <code>search()</code> 行为。传对象时，
          <code>filters</code> 字段（规范过滤模型）会写回表头——<code>FilterInput</code>
          显示文本、<code>FilterCheckbox</code> 勾选对应选项；其余字段如 <code>aa</code>
          只合并进 <code>searchParam</code> 随请求发送，不写表头。不传
          <code>filters</code> 时保留当前过滤条件。分页 / 排序仍通过
          <code>pageable</code>、排序交互或 <code>initParam</code> 管理。
        </li>
        <li>
          <code>force</code>：传入状态与当前过滤状态完全一致时，不传
          <code>force</code> 的 <code>setFilterState</code> 返回 <code>false</code>
          且不重复请求；显式写 <code>{ force: false }</code> 与省略等价。<code>{ force: true }</code>
          用于同值重查。可点击「应用条件（不强制）」与「搜索（强制重查）」对比请求次数。
        </li>
        <li>
          就绪等待：列配置异步预取（<code>customLoadMethod</code>）或 vxe 列尚未初始化时，
          <code>setFilterState</code> / <code>search</code> 会在组件内部排队（只保留最后一次过滤状态），
          就绪后统一应用并只请求一次，父级无需自行 <code>nextTick</code>。可点击「重挂并立即
          search（内部等待）」验证。<code>requestAuto=false</code>
          只关闭自动首屏请求，显式调用 <code>search</code> / <code>setFilterState</code>
          仍会触发查询；仅传初始 <code>filters</code> prop 且无后续操作时不会自动请求。
        </li>
        <li>
          旧的 <code>applyFilterState</code> 别名已删除，只保留
          <code>setFilterState</code>。列没有过滤配置、或规范化后为空且与当前状态一致时，普通
          <code>setFilterState</code> 不会请求；需要普通列表查询请使用
          <code>requestAuto=true</code> 或 <code>search()</code> / <code>search(params)</code>。
        </li>
      </ul>
    </el-card>
  </div>
</template>

<style scoped>
.filter-link-full {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.full-card :deep(.el-card__header) {
  padding: 10px 16px;
}
.full-title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  font-weight: 600;
}
.full-tip {
  font-size: 12px;
  font-weight: 400;
  color: #909399;
}
.full-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.full-param-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 12px;
}
.full-hint {
  color: #e6a23c;
}
.full-notes {
  margin: 0;
  padding-left: 20px;
  font-size: 13px;
  line-height: 1.9;
  color: #606266;
}
.full-notes code {
  color: #409eff;
  word-break: break-all;
}
.full-mode-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed #ebeef5;
  font-size: 13px;
}
.full-key {
  font-family: monospace;
  font-size: 12px;
  color: #409eff;
}
.full-state {
  margin-top: 10px;
  padding: 8px 10px;
  background: #f5f7fa;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.8;
}
.full-state code {
  color: #409eff;
  word-break: break-all;
}
.full-label {
  color: #606266;
}
.full-count {
  color: #909399;
}
.full-chart {
  width: 100%;
  height: 220px;
}
</style>
