<script setup lang="jsx">
/**
 * 多行省略填充行高演示页：
 * 1. 基础场景：showOverflow:false 的复杂 JSX 撑高行，其他省略列多行 + 省略号，固定列 / 复杂 JSX 省略列 / 换行按钮
 * 2. 虚拟滚动场景：300 行自动启用纵向虚拟滚动 + 固定列
 * 3. 合并单元格场景：spanMethod rowspan=2 的详情列撑高行，其他列按实际 td 高度填充
 */
import { ref } from "vue";
import { ElTag, ElButton } from "element-plus";
import TablePro from "@/components/tablePro/index.vue";

const LONG_TEXT =
  "这是一段较长的地址信息，用来验证多行省略填充行高：北京市朝阳区某某街道某某小区某某号楼某某单元，附近有地铁站、商场和学校，内容足够长时应当换成多行并在放不下时以省略号结尾。";

const makeRows = (count) =>
  Array.from({ length: count }, (_, index) => {
    const seq = index + 1;
    return {
      id: seq,
      name: `用户-${seq}`,
      code: `CODE-${String(seq).padStart(4, "0")}-${"ABCDEFGHIJ".repeat(6)}`,
      address: `第 ${seq} 条：${LONG_TEXT}`,
      remark: `备注 ${seq}：${LONG_TEXT} ${LONG_TEXT}`,
      tags: ["标签一", "标签二", "标签三", "标签四"],
      blockCount: (index % 6) + 1,
    };
  });

const renderTags = ({ row }, h) =>
  h(
    "div",
    { style: { display: "flex", gap: "4px", whiteSpace: "nowrap" } },
    row.tags.map((tag) =>
      h(
        ElTag,
        { type: "info", size: "small", style: { flexShrink: 0 } },
        { default: () => tag },
      ),
    ),
  );

const renderDetail = ({ row }, h) =>
  h(
    "div",
    { class: "demo-detail" },
    Array.from({ length: row.blockCount }, (_, index) =>
      h(
        "div",
        {
          class: "demo-detail__item",
          style: {
            padding: "4px 0",
            borderBottom: "1px dashed #eee",
          },
        },
        `详情块 ${index + 1}：多块级元素让行高自然撑开，其他列按可用行高显示多行。`,
      ),
    ),
  );

const basicColumns = [
  { field: "id", title: "ID", width: 70, fixed: "left" },
  { field: "name", title: "姓名", width: 110 },
  {
    field: "code",
    title: "编码（原生 title 提示）",
    width: 190,
    showOverflow: "title",
  },
  { field: "address", title: "地址（省略列 → 多行）", minWidth: 240 },
  { field: "remark", title: "备注（省略列 → 多行）", minWidth: 240 },
  {
    field: "tags",
    title: "标签（复杂 JSX 保持单行）",
    width: 210,
    render: renderTags,
  },
  {
    field: "detail",
    title: "详情（showOverflow:false 撑高行）",
    minWidth: 340,
    showOverflow: false,
    render: renderDetail,
  },
  {
    field: "action",
    title: "操作",
    width: 130,
    fixed: "right",
    params: { isAction: true },
    render: (_params, h) =>
      h("div", { style: { display: "flex", gap: "6px" } }, [
        h(ElButton, { type: "primary", link: true }, { default: () => "查看" }),
        h(ElButton, { type: "danger", link: true }, { default: () => "删除" }),
      ]),
  },
];

const basicRows = ref(makeRows(8));

const virtualColumns = [
  { field: "id", title: "ID", width: 70, fixed: "left" },
  { field: "name", title: "姓名", width: 110 },
  { field: "address", title: "地址（省略列 → 多行）", minWidth: 260 },
  { field: "remark", title: "备注（省略列 → 多行）", minWidth: 260 },
  {
    field: "detail",
    title: "详情（撑高行）",
    minWidth: 320,
    showOverflow: false,
    render: renderDetail,
  },
];
const virtualRows = ref(makeRows(300));

const mergedColumns = [
  { field: "id", title: "ID", width: 70 },
  { field: "name", title: "姓名", width: 110 },
  { field: "address", title: "地址（省略列 → 多行）", minWidth: 260 },
  {
    field: "detail",
    title: "合并详情（rowspan=2，撑高行）",
    minWidth: 320,
    showOverflow: false,
    render: renderDetail,
  },
  { field: "remark", title: "备注（省略列 → 多行）", minWidth: 260 },
];
const mergedRows = ref(makeRows(4));
// 合并单元格（rowspan=2）的内容足够高，用于验证跨行撑高后其他列按行高填充
mergedRows.value[0].blockCount = 6;
const spanMethod = ({ rowIndex, column }) => {
  if (column.field === "detail") {
    if (rowIndex === 0) return { rowspan: 2, colspan: 1 };
    if (rowIndex === 1) return { rowspan: 0, colspan: 0 };
  }
  return { rowspan: 1, colspan: 1 };
};
</script>

<template>
  <div class="multiline-ellipsis-demo">
    <h2>多行省略填充行高（multilineEllipsis）</h2>
    <p>
      详情列配置 <code>showOverflow: false</code> 并使用多个块级元素撑高行；地址/备注列保持省略模式，
      启用 <code>multiline-ellipsis</code> 后按当前行高显示多行 + 省略号。标签列是复杂 JSX，保持单行省略；
      操作列不参与填充。工具栏保留换行切换按钮。
    </p>

    <h3>1. 基础场景：固定列 + 复杂 JSX 省略列 + 换行按钮</h3>
    <TablePro
      :columns="basicColumns"
      :data="basicRows"
      :toolbar-config="{ wrapToggle: true }"
      height="520"
      multiline-ellipsis
    />

    <h3>2. 虚拟滚动 + 固定列（300 行）</h3>
    <TablePro
      :columns="virtualColumns"
      :data="virtualRows"
      height="360"
      :pagination="false"
      :toolbar-config="{ wrapToggle: true }"
      :virtual-y-config="{ enabled: true, gt: 50 }"
      multiline-ellipsis
    />

    <h3>3. 合并单元格（spanMethod rowspan=2）</h3>
    <TablePro
      :columns="mergedColumns"
      :data="mergedRows"
      :span-method="spanMethod"
      :pagination="false"
      height="360"
      multiline-ellipsis
    />
  </div>
</template>

<style scoped lang="scss">
.multiline-ellipsis-demo {
  padding: 16px;

  h2 {
    margin: 0 0 8px;
  }

  h3 {
    margin: 24px 0 8px;
  }

  p {
    margin: 0 0 16px;
    color: #606266;
    line-height: 1.6;
  }

  :deep(.vxe-table) {
    margin-bottom: 8px;
  }
}
</style>
