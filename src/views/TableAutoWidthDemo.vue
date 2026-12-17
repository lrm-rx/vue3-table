<script setup>
/**
 * 自动列宽专项测试页（本轮改动）
 *
 * 覆盖场景：
 *  1. 默认自动列宽：列多且未配置 width / minWidth，表头不挤压、可横向滚动
 *  2. 优先级：列 width / minWidth > columnMinWidth > 自动计算
 *  3. autoColumnWidth=false：回退 defaultColumnConfig.minWidth（120）
 *  4. autoColumnWidth 对象微调：minWidth / maxWidth / padding
 *  5. 表头图标预算：排序 / 过滤 / 编辑 / 必填星号均不挤压标题
 *  6. 自定义表头（headerRender 函数 / 具名插槽）：无法按 title 测量，保留默认宽度
 *  7. 分组表头 + checkbox / seq / 操作列：特殊列与子列互不影响
 *  8. 拖拽调小 + 个性化持久化：自动列宽可拖小于自动值，刷新后保持
 *  9. 表头换行开关与自动列宽共存
 */
import { ref } from "vue";
import { ElMessage } from "element-plus";
import TablePro from "@/components/tablePro/index.vue";

// ========== 测试数据 ==========
const departments = ["研发部", "产品部", "设计部", "运营部"];
const roles = ["管理员", "开发者", "访客"];

const makeRows = () =>
  Array.from({ length: 18 }, (_, i) => {
    const row = {
      id: i + 1,
      name: `用户${i + 1}`,
      account: `user_${i + 1}`,
      email: `user${i + 1}@example.com`,
      phone: `138${String(10000000 + i)}`,
      department: departments[i % departments.length],
      role: roles[i % roles.length],
      status: i % 2 ? "启用" : "停用",
      age: 22 + (i % 20),
      score: (i * 7) % 100,
      createTime: `2026-01-${String((i % 28) + 1).padStart(2, "0")} 10:30:00`,
      address: `北京市朝阳区某某街道${i + 1}号`,
      remark: `这是第 ${i + 1} 行的备注内容`,
      action: "查看",
    };
    for (let n = 1; n <= 12; n += 1) {
      row[`ext${n}`] = `扩展数据 ${n}-${i + 1}`;
    }
    return row;
  });

const rows = ref(makeRows());

// ========== 场景一：默认自动列宽（列多且未配置宽度）==========
const autoColumns = [
  { field: "name", title: "姓名", sortable: true, editRender: { name: "ElInput" } },
  {
    field: "account",
    title: "账号",
    sortable: true,
    filterType: "FilterInput",
    editRender: { name: "ElInput" },
  },
  { field: "email", title: "邮箱邮箱邮箱邮箱", sortable: true, filterType: "FilterInput" },
  {
    field: "phone",
    title: "手机号",
    sortable: true,
    filterType: "FilterInput",
    editRender: { name: "ElInput" },
  },
  { field: "department", title: "所属部门", filterType: "FilterInput" },
  { field: "role", title: "角色" },
  { field: "status", title: "状态", filterType: "FilterInput" },
  { field: "age", title: "年龄", sortable: true },
  { field: "score", title: "综合评分" },
  { field: "createTime", title: "创建时间", sortable: true, filterType: "FilterInput" },
  { field: "address", title: "详细居住地址", sortable: true },
  { field: "remark", title: "备注备注备注备注备注备注" },
  ...Array.from({ length: 12 }, (_, i) => ({
    field: `ext${i + 1}`,
    title: ["紧急联系人", `扩展字段${i + 1}`, "负责业务线名称", "数据来源渠道"][i % 4],
    sortable: i % 3 === 0,
  })),
];

// 场景二：表级统一最小列宽覆盖自动计算
// 场景三：关闭自动计算后回退 defaultColumnConfig.minWidth，并演示显式宽度最高优先级
const priorityColumns = [
  { field: "name", title: "姓名", width: 90 },
  { field: "account", title: "账号", minWidth: 200 },
  { field: "email", title: "邮箱" },
  { field: "phone", title: "手机号" },
  { field: "department", title: "所属部门" },
  { field: "role", title: "角色" },
  { field: "status", title: "状态" },
  { field: "age", title: "年龄" },
];

// 场景四：对象微调（长标题会被 maxWidth 截断，悬停显示完整标题）
const tuningColumns = [
  { field: "name", title: "姓名", sortable: true },
  { field: "remark", title: "这是一段很长很长很长的备注标题", sortable: true },
  { field: "address", title: "详细居住地址信息", filterType: "FilterInput" },
  { field: "ext1", title: "紧急联系人" },
  { field: "ext2", title: "负责业务线名称" },
  { field: "createTime", title: "创建时间", sortable: true },
];

// 场景五：图标 / 必填星号 / 自定义表头
const iconColumns = [
  {
    field: "name",
    title: "姓名",
    sortable: true,
    filterType: "FilterInput",
    editRender: { name: "ElInput" },
  },
  {
    field: "phone",
    title: "手机号",
    sortable: true,
    filterType: "FilterInput",
    headerRender: (params, h) => h("span", null, `📱 ${params.title}`),
  },
  {
    field: "email",
    title: "邮箱",
    headerRender: "header_extra",
  },
  {
    field: "createTime",
    title: "创建时间",
    sortable: true,
    filterType: "FilterInput",
  },
];
const iconRules = ref({
  name: [{ required: true, message: "请输入姓名", trigger: "change" }],
  createTime: [{ required: true, message: "请选择创建时间", trigger: "change" }],
});

// 场景六：分组表头 + 特殊列
const groupedColumns = [
  { type: "checkbox", width: 50 },
  { type: "seq", title: "序号", width: 60 },
  {
    title: "基本信息",
    children: [
      { field: "name", title: "姓名", sortable: true },
      { field: "age", title: "年龄" },
    ],
  },
  {
    title: "联系方式",
    children: [
      { field: "phone", title: "手机号", sortable: true, filterType: "FilterInput" },
      { field: "address", title: "详细居住地址" },
    ],
  },
  { field: "remark", title: "备注" },
  { field: "action", title: "操作", params: { isAction: true } },
];

// 场景七：拖拽调小 + localStorage 个性化持久化
const persistRef = ref(null);
const persistColumns = [
  { field: "name", title: "姓名", sortable: true },
  { field: "account", title: "账号", filterType: "FilterInput" },
  { field: "email", title: "邮箱" },
  { field: "phone", title: "手机号" },
  { field: "department", title: "所属部门" },
  { field: "createTime", title: "创建时间", sortable: true },
  { field: "remark", title: "备注" },
  { field: "action", title: "操作", params: { isAction: true } },
];

const resetPersistColumns = () => {
  persistRef.value?.gridRef?.resetCustom?.();
  ElMessage.success("已重置该表的个性化列配置（含列宽）");
};

// 场景八：表头换行开关
// 注意：必须使用「宽度小于标题」的列（显式 width）才能看到换行差异；
// 自动列宽会按标题把列撑开，开/关表头换行都不会产生视觉变化。
const headerWrapEnabled = ref(false);
const wrapColumns = [
  { field: "name", title: "用户姓名", width: 50, sortable: true },
  { field: "email", title: "电子邮箱地址", width: 60, sortable: true },
  { field: "phone", title: "联系电话号码", width: 60 },
  { field: "address", title: "详细居住地址信息", width: 90 },
  { field: "remark", title: "备注说明信息", width: 60, filterType: "FilterInput" },
];
</script>

<template>
  <div class="auto-width-demo">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="自动列宽专项测试"
      description="优先级：列 width / minWidth > columnMinWidth > 自动计算。自动列宽只作默认宽度，拖拽可继续调小；显式配置宽度、特殊列、无 title / 自定义表头的列不受影响。"
    />

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景一：默认自动列宽（24 列均未配置宽度）</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：短标题列不小于 80px，长标题列按文字宽度放大（上限 320px），排序 / 过滤 / 编辑图标不与标题重叠，
        表头全部单行可读并出现水平滚动条。
      </p>
      <TablePro
        table-id="autoWidthScenario1"
        :columns="autoColumns"
        :data="rows"
        :pagination="false"
        :editable="true"
        height="auto"
        style="height: 460px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景二：columnMinWidth=160（tablePro 级统一最小列宽，覆盖自动计算）</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：「姓名」固定 90px、「账号」不小于 200px（列自身配置优先），其余未配置宽度的列统一为 160px。
      </p>
      <TablePro
        table-id="autoWidthScenario2"
        :columns="priorityColumns"
        :data="rows"
        :pagination="false"
        :column-min-width="160"
        height="auto"
        style="height: 380px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景三：autoColumnWidth=false + 显式宽度列（回退默认 120）</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：「姓名」固定 90px、「账号」不小于 200px，其余未配置宽度的列回退到
        defaultColumnConfig.minWidth = 120px。
      </p>
      <TablePro
        table-id="autoWidthScenario3"
        :columns="priorityColumns"
        :data="rows"
        :pagination="false"
        :auto-column-width="false"
        height="auto"
        style="height: 380px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景四：autoColumnWidth 对象微调（minWidth 90 / maxWidth 180 / padding 8）</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：普通列宽不小于 90px，长标题列最多 180px 并出现省略号，悬停可查看完整标题。
      </p>
      <TablePro
        table-id="autoWidthScenario4"
        :columns="tuningColumns"
        :data="rows"
        :pagination="false"
        :auto-column-width="{ minWidth: 90, maxWidth: 180, padding: 8 }"
        height="auto"
        style="height: 340px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景五：图标预算 + 必填星号 + 自定义表头</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：排序 / 过滤 / 编辑 / 必填星号都计入列宽，标题不被挤压；
        函数式表头（📱）与具名插槽表头不按 title 计算，保留默认 120px，同样不截断。
      </p>
      <TablePro
        table-id="autoWidthScenario5"
        :columns="iconColumns"
        :data="rows"
        :pagination="false"
        :editable="true"
        :edit-rules="iconRules"
        height="auto"
        style="height: 340px"
      >
        <template #header_extra="{ column }">
          <span style="color: var(--el-color-success)">✉️ {{ column.title }}</span>
        </template>
      </TablePro>
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景六：分组表头 + checkbox / seq / 操作列</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：checkbox、seq 保持原宽度；分组子列（姓名 / 年龄 / 手机号 / 地址）按表头自动计算；
        操作列完整显示，不被省略号裁剪。
      </p>
      <TablePro
        table-id="autoWidthScenario6"
        :columns="groupedColumns"
        :data="rows"
        :pagination="false"
        height="auto"
        style="height: 380px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景七：拖拽调小 + 个性化持久化（localStorage）</b>
      </template>
      <div class="auto-width-demo__tip">
        <p style="margin: 0 0 8px">
          预期：把任意列拖到比自动宽度更窄（下限 40px）后刷新页面，列宽仍然保持；
          「邮箱」等显式配置宽度的列不在此表内，保持原生拖拽下限逻辑。
        </p>
        <el-button size="small" type="warning" @click="resetPersistColumns">
          重置本表列配置
        </el-button>
      </div>
      <TablePro
        ref="persistRef"
        table-id="autoWidthPersistDemo"
        :columns="persistColumns"
        :data="rows"
        :pagination="false"
        :custom-storage="true"
        height="auto"
        style="height: 380px"
      />
    </el-card>

    <el-card class="auto-width-demo__card">
      <template #header>
        <b>场景八：表头换行开关与自动列宽共存</b>
      </template>
      <p class="auto-width-demo__tip">
        预期：关闭时表头单行省略（悬停显示完整标题），表头高度约 40px；
        开启后标题完整换行显示，表头高度随行数增加，列宽与图标位置保持正常。
        <br />
        说明：本场景列宽为显式配置（小于标题宽度），因此能看到明显换行差异；
        自动列宽会按标题把列撑开，开 / 关表头换行不会产生视觉变化。
      </p>
      <el-switch
        v-model="headerWrapEnabled"
        active-text="表头换行"
        style="margin-bottom: 8px"
      />
      <TablePro
        table-id="autoWidthScenario8"
        :columns="wrapColumns"
        :data="rows"
        :pagination="false"
        :header-wrap="headerWrapEnabled"
        height="auto"
        style="height: 340px"
      />
    </el-card>
  </div>
</template>

<style scoped>
.auto-width-demo {
  padding: 0 20px 20px;
}
.auto-width-demo__card {
  margin-top: 16px;
}
.auto-width-demo__tip {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.8;
  color: #606266;
}
</style>
