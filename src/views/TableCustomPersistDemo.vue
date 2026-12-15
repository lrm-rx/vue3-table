<script setup lang="jsx">
/**
 * 列个性化设置 · 落库与恢复示例
 *
 * 示例一（上方表格）：接口预取 + 手动恢复
 *   保存：customSaveMethod 接收 vxe updateStore 参数（{ $table, id, type, storeData }），
 *        组件内部默认 500ms 防抖；本页写入 localStorage 模拟接口。
 *   预取：customLoadMethod 模拟 1500ms 接口读取，等待期间渲染骨架屏，
 *        配置就绪后才挂载表格，首帧即为已存列。
 *   手动恢复：接口返回 storeData 后，等 vxe-grid ready，调用 gridRef.setCustomStoreData(storeData)。
 *
 * 示例二（下方表格）：IndexedDB + 渲染前预取（customLoadMethod）
 *   读写：loadIdbConfig / saveIdbConfig 分别对接 IndexedDB，后期换成接口只改这两个函数。
 *   预取：表格在配置就绪后才挂载，套用发生在首次绘制前，因此刷新页面看不到列配置闪动。
 */
import { ref, watch } from "vue";
import { ElTag, ElMessage } from "element-plus";
import TablePro from "@/components/tablePro/index.vue";

const STORAGE_KEY = "tablePro-custom-persist-demo";
// 模拟接口耗时：1500ms，便于观察骨架屏与「等待后一次性渲染」
const API_DELAY = 1500;
const proRef = ref(null);
const gridReady = ref(false);
const savedStore = ref(null);
const loading = ref(false);

// ========== 模拟接口：读取 ==========
const fetchCustomConfigApi = async () => {
  await new Promise((resolve) => setTimeout(resolve, API_DELAY));
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
};

// ========== 模拟接口：保存（TablePro 已做防抖，这里只模拟网络延迟）==========
const saveCustomConfigApi = async ({ id, type, storeData }) => {
  await new Promise((resolve) => setTimeout(resolve, 200));
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ tableId: id, type, storeData, savedAt: Date.now() }),
  );
  savedStore.value = storeData;
  ElMessage.success("列配置已保存到模拟接口");
};

// ========== 预取：表格挂载前读取接口，等待期间由组件渲染骨架屏 ==========
const loadCustomConfig = async () => {
  const data = await fetchCustomConfigApi();
  savedStore.value = data?.storeData || null;
  return data?.storeData || null;
};

// ========== 恢复：必须等表格 ready 后调用 ==========
const applyStoreData = async (storeData) => {
  if (!storeData || !gridReady.value) return;
  // vxe-grid 原生方法：先重置自定义状态，再按 storeData 恢复列顺序 / 显隐 / 固定 / 列宽
  await proRef.value?.gridRef?.setCustomStoreData(storeData);
  savedStore.value = storeData;
};

const loadFromApi = async () => {
  loading.value = true;
  try {
    const data = await fetchCustomConfigApi();
    if (data?.storeData) {
      await applyStoreData(data.storeData);
      ElMessage.success("已从模拟接口恢复列配置");
    } else {
      savedStore.value = null;
      ElMessage.info("模拟接口暂无已保存配置，当前为默认列");
    }
  } finally {
    loading.value = false;
  }
};

const onGridReady = () => {
  // 预取模式下列配置已在挂载前套用，这里只记录 ready 供「从接口加载」手动恢复使用
  gridReady.value = true;
};

const resetAndSaveDefault = async () => {
  // resetCustom(true) 会恢复默认列，并通过 customSaveMethod 把默认配置同步保存
  await proRef.value?.gridRef?.resetCustom(true);
  ElMessage.info("已重置为默认列，默认配置将同步保存");
};

// ========== 示例二：IndexedDB 读写（后期换成接口只需替换这两个函数）==========
const IDB_NAME = "tablePro-demo";
const IDB_STORE = "column-config";
const idbTableId = "customPersistIdbDemo";
const idbRef = ref(null);
const idbHasConfig = ref(false);
// 模拟接口延迟：持久化到 localStorage，刷新后仍生效，便于观察骨架屏与「无列闪动」
const SLOW_KEY = "tablePro-demo-slow";
const simulateSlow = ref(localStorage.getItem(SLOW_KEY) === "1");
watch(simulateSlow, (v) => localStorage.setItem(SLOW_KEY, v ? "1" : "0"));

const openDB = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const runIdb = async (mode, handler) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, mode);
    const req = handler(tx.objectStore(IDB_STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
};

const idbGet = (id) => runIdb("readonly", (store) => store.get(id));
const idbPut = (record) => runIdb("readwrite", (store) => store.put(record));
const idbClear = () => runIdb("readwrite", (store) => store.clear());

// 预取：表格渲染前调用，返回 storeData 后组件内部在首次绘制前套用（无列闪动）
const loadIdbConfig = async ({ id }) => {
  // 模拟接口耗时：勾选后刷新页面可看到骨架屏，并验证「等待后一次性渲染」无跳变
  if (simulateSlow.value) await new Promise((resolve) => setTimeout(resolve, API_DELAY));
  const record = await idbGet(id);
  idbHasConfig.value = !!record?.storeData;
  return record?.storeData || null;
};

const saveIdbConfig = async ({ id, type, storeData }) => {
  await idbPut({ id, type, storeData, savedAt: Date.now() });
  idbHasConfig.value = true;
  ElMessage.success("列配置已写入 IndexedDB");
};

const reloadIdbConfig = async () => {
  await idbRef.value?.reloadCustomStore();
  ElMessage.success(idbHasConfig.value ? "已从 IndexedDB 重新加载" : "IndexedDB 暂无配置");
};

const resetIdbDefault = async () => {
  await idbRef.value?.gridRef?.resetCustom(true);
  ElMessage.info("已重置为默认列，默认配置将同步写入 IndexedDB");
};

const clearIdbConfig = async () => {
  await idbClear();
  idbHasConfig.value = false;
  ElMessage.info("IndexedDB 配置已清空，刷新页面将渲染默认列");
};

// ========== 静态数据 ==========
const genData = (count = 28) => {
  const list = [];
  for (let i = 1; i <= count; i++) {
    list.push({
      id: i,
      name: `用户${String(i).padStart(3, "0")}`,
      age: 20 + (i % 30),
      gender: i % 2,
      department: i % 3 === 0 ? "研发部" : i % 3 === 1 ? "产品部" : "设计部",
      phone: `138${String(10000000 + i).slice(-8)}`,
      salary: 8000 + i * 100,
      status: i % 2,
      address: `北京市朝阳区某某街道${i}号`,
    });
  }
  return list;
};
const tableData = ref(genData());

// ========== 列配置（含分组列，用于验证子列顺序也能恢复）==========
const columns = [
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "姓名", width: 120, sortable: true },
  {
    // 分组列需设置唯一 field：开启 storage / updateStore 时 vxe 以 field 作为列状态键
    field: "basicInfo",
    title: "基本信息",
    children: [
      { field: "age", title: "年龄", width: 100, sortable: true },
      {
        field: "gender",
        title: "性别",
        width: 90,
        render: (params, h) => (
          <ElTag type={params.cellValue ? "success" : "primary"} size="small" effect="light">
            {params.cellValue ? "女" : "男"}
          </ElTag>
        ),
      },
    ],
  },
  { field: "department", title: "部门", width: 120, sortable: true },
  {
    field: "contactInfo",
    title: "联系方式",
    children: [
      { field: "phone", title: "手机号", width: 140 },
      { field: "address", title: "地址", minWidth: 200 },
    ],
  },
  { field: "salary", title: "薪资", width: 110, sortable: true },
  {
    field: "status",
    title: "状态",
    width: 90,
    render: (params, h) => (
      <ElTag type={params.cellValue ? "success" : "info"} size="small" effect="light">
        {params.cellValue ? "在职" : "离职"}
      </ElTag>
    ),
  },
];
</script>

<template>
  <div style="padding: 0 20px 20px">
    <el-card style="margin-bottom: 16px">
      <template #header>
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="font-weight: 600; font-size: 15px">列个性化 · 接口落库与恢复</span>
          <div style="display: flex; gap: 12px; align-items: center">
            <el-tag :type="savedStore ? 'success' : 'info'" size="small">
              {{ savedStore ? "模拟接口已保存配置" : "暂无配置" }}
            </el-tag>
            <el-button size="small" :loading="loading" @click="loadFromApi">
              从接口加载
            </el-button>
            <el-button size="small" @click="resetAndSaveDefault">重置并保存默认</el-button>
          </div>
        </div>
      </template>
      <div style="font-size: 13px; color: #606266; line-height: 1.8">
        <p style="margin: 0 0 4px">
          <b>保存：</b>打开工具栏「列个性化设置」，拖拽排序 / 勾选显隐 / 固定列 / 调整列宽后，
          组件内部会防抖合并连续变更，再调用 <code>customSaveMethod</code> 写入模拟接口。
        </p>
        <p style="margin: 0 0 4px">
          <b>预取：</b><code>customLoadMethod</code> 模拟 1500ms 接口读取，等待期间显示骨架屏，
          配置就绪后才挂载表格，因此刷新页面看不到列配置闪动。
        </p>
        <p style="margin: 0 0 4px">
          <b>手动恢复：</b>点击「从接口加载」，接口返回 <code>storeData</code> 后调用
          <code>gridRef.setCustomStoreData(storeData)</code>，列顺序、显隐、固定、列宽以及分组子列顺序都会恢复。
        </p>
        <p style="margin: 0">
          <b>刷新验证：</b>保存后刷新页面，先看到 1.5s 骨架屏，随后一次性渲染为已存配置。
        </p>
      </div>
    </el-card>

    <TablePro
      ref="proRef"
      table-id="customPersistDemo"
      :columns="columns"
      :data="tableData"
      :custom-load-method="loadCustomConfig"
      :custom-load-timeout="3000"
      :custom-save-method="saveCustomConfigApi"
      :custom-save-debounce="500"
      :pager-config="{ pageSizes: [10, 20, 50] }"
      height="auto"
      style="height: 560px"
      @ready="onGridReady"
    />

    <el-card style="margin: 16px 0">
      <template #header>
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="font-weight: 600; font-size: 15px">
            列个性化 · IndexedDB 预取（customLoadMethod，无列闪动）
          </span>
          <div style="display: flex; gap: 12px; align-items: center">
            <el-switch v-model="simulateSlow" size="small" active-text="模拟接口延迟 1500ms" />
            <el-tag :type="idbHasConfig ? 'success' : 'info'" size="small">
              {{ idbHasConfig ? "IndexedDB 已保存配置" : "暂无配置" }}
            </el-tag>
            <el-button size="small" @click="reloadIdbConfig">重新加载配置</el-button>
            <el-button size="small" @click="resetIdbDefault">重置并保存默认</el-button>
            <el-button size="small" @click="clearIdbConfig">清空 IndexedDB</el-button>
          </div>
        </div>
      </template>
      <div style="font-size: 13px; color: #606266; line-height: 1.8">
        <p style="margin: 0 0 4px">
          <b>预取：</b><code>customLoadMethod</code> 在表格首次渲染前读取 IndexedDB，
          配置就绪后才挂载表格，并在浏览器首次绘制前套用，因此保存后刷新页面看不到列配置跳变。
        </p>
        <p style="margin: 0 0 4px">
          <b>骨架屏：</b>打开「模拟接口延迟 1500ms」后刷新页面，等待期间显示骨架屏（
          <code>#customLoading</code> 插槽可自定义），加载完成后一次性渲染为已存配置。
        </p>
        <p style="margin: 0">
          <b>后期换接口：</b>只需把 <code>loadIdbConfig</code> / <code>saveIdbConfig</code>
          换成请求后端（返回值仍为 <code>storeData</code>），组件与页面其余代码无需改动。
        </p>
      </div>
    </el-card>

    <TablePro
      ref="idbRef"
      :table-id="idbTableId"
      :columns="columns"
      :data="tableData"
      :custom-load-method="loadIdbConfig"
      :custom-save-method="saveIdbConfig"
      :custom-save-debounce="500"
      :custom-load-timeout="3000"
      :pager-config="{ pageSizes: [10, 20, 50] }"
      height="auto"
      style="height: 560px"
    />
  </div>
</template>
