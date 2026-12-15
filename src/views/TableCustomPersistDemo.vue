<script setup lang="jsx">
/**
 * 列个性化设置 · 落库与恢复示例（读写全部交给组件内置模式）
 *
 * 示例一（上方表格）：接口模式 custom-store-mode="api"
 *   只需用 customApiConfig 描述读 / 写地址，组件内部完成预取时序与防抖落库，
 *   页面不再需要 customLoadMethod / customSaveMethod 这类包装方法。
 *   接口由 src/mock/modules/tableConfig.js 提供（GET 延迟 800ms，便于观察骨架屏）。
 *
 * 示例二（下方表格）：内置 IndexedDB 模式 custom-store-mode="indexedDB"
 *   连地址都不用配，组件直接读写 IndexedDB（默认库 table-pro / 仓库 column-config）。
 *
 * 两者共同点：配置就绪后才挂载表格，并在首次绘制前套用，刷新页面看不到列配置闪动。
 */
import { ref } from "vue";
import { ElTag, ElMessage } from "element-plus";
import TablePro from "@/components/tablePro/index.vue";

// ========== 示例一：接口模式（声明式配置，方法都在组件内部）==========
const apiRef = ref(null);
const apiConfig = {
  loadUrl: "/table/column-config",
  saveUrl: "/table/column-config",
  params: { scope: "table-custom-persist-demo" },
};

const reloadApiConfig = async () => {
  await apiRef.value?.reloadCustomStore();
  ElMessage.success("已从接口重新加载列配置");
};

const resetApiDefault = async () => {
  // resetCustom(true) 恢复默认列，并通过内置更新接口把默认配置同步保存
  await apiRef.value?.gridRef?.resetCustom(true);
  ElMessage.info("已重置为默认列，默认配置将同步保存到接口");
};

// ========== 示例二：内置 IndexedDB 模式（无需任何读写配置）==========
const idbRef = ref(null);

const reloadIdbConfig = async () => {
  await idbRef.value?.reloadCustomStore();
  ElMessage.success("已重新加载 IndexedDB 配置");
};

const resetIdbDefault = async () => {
  await idbRef.value?.gridRef?.resetCustom(true);
  ElMessage.info("已重置为默认列，默认配置将同步写入 IndexedDB");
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
          <span style="font-weight: 600; font-size: 15px">
            列个性化 · 接口模式（custom-store-mode="api"）
          </span>
          <div style="display: flex; gap: 12px; align-items: center">
            <el-button size="small" @click="reloadApiConfig">重新加载配置</el-button>
            <el-button size="small" @click="resetApiDefault">重置并保存默认</el-button>
          </div>
        </div>
      </template>
      <div style="font-size: 13px; color: #606266; line-height: 1.8">
        <p style="margin: 0 0 4px">
          <b>零包装：</b><code>customApiConfig</code> 只描述读写地址，组件内部完成接口调用、
          响应归一化（兼容 <code>{ storeData }</code> / <code>{ data: { storeData } }</code> / 直出快照）、
          防抖落库与卸载 flush，页面不再需要手写 load / save 方法。
        </p>
        <p style="margin: 0 0 4px">
          <b>预取：</b>表格挂载前请求 <code>loadUrl</code>（mock 延迟 800ms），等待期间显示骨架屏，
          配置就绪后才挂载并在首次绘制前套用，因此刷新页面看不到列配置闪动。
        </p>
        <p style="margin: 0">
          <b>刷新验证：</b>调整列顺序 / 显隐 / 列宽后刷新页面，先看到骨架屏，随后一次性渲染为已存配置。
        </p>
      </div>
    </el-card>

    <TablePro
      ref="apiRef"
      table-id="customPersistApiDemo"
      custom-store-mode="api"
      :custom-api-config="apiConfig"
      :columns="columns"
      :data="tableData"
      :custom-save-debounce="500"
      :custom-load-timeout="3000"
      :pager-config="{ pageSizes: [10, 20, 50] }"
      height="auto"
      style="height: 560px"
    />

    <el-card style="margin: 16px 0">
      <template #header>
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="font-weight: 600; font-size: 15px">
            列个性化 · 内置 IndexedDB（custom-store-mode="indexedDB"）
          </span>
          <div style="display: flex; gap: 12px; align-items: center">
            <el-button size="small" @click="reloadIdbConfig">重新加载配置</el-button>
            <el-button size="small" @click="resetIdbDefault">重置并保存默认</el-button>
          </div>
        </div>
      </template>
      <div style="font-size: 13px; color: #606266; line-height: 1.8">
        <p style="margin: 0 0 4px">
          <b>零配置：</b>只需 <code>custom-store-mode="indexedDB"</code>，读写与预取时序全部在组件内部，
          页面既不需要地址也不需要 <code>customLoadMethod</code> / <code>customSaveMethod</code>。
        </p>
        <p style="margin: 0 0 4px">
          <b>默认库：</b><code>table-pro</code> / <code>column-config</code>（主键 <code>id</code>），
          自动建库；接入已有库时传
          <code>:custom-indexed-db-config="{ dbName: 'my-app', storeName: 'column-config' }"</code>。
        </p>
        <p style="margin: 0">
          <b>验证：</b>调整列顺序 / 显隐 / 列宽后刷新页面，首帧即为已存配置，且不会写入 localStorage。
        </p>
      </div>
    </el-card>

    <TablePro
      ref="idbRef"
      table-id="customPersistBuiltinIdb"
      custom-store-mode="indexedDB"
      :columns="columns"
      :data="tableData"
      :pager-config="{ pageSizes: [10, 20, 50] }"
      height="auto"
      style="height: 560px"
    />
  </div>
</template>
