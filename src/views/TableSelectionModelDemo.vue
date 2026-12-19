<script setup>
/**
 * TablePro 单选 / 多选 v-model 示例
 *
 * - v-model:selected-rows：多选绑定值
 *     · selection-value-mode="row"（默认）：选中行对象数组
 *     · selection-value-mode="key"：选中行唯一标识数组（键名取 selectionKey，缺省 rowConfig.keyField，再缺省 id）
 * - v-model:selected-row：单选绑定值（key 模式下为单个标识，默认 row 模式为行对象）
 *
 * 演示重点：
 *   1. 分页（切换页码 / 页大小）后按绑定值自动回填选中；
 *   2. checkbox-config.reserve 开启时跨页勾选累积，绑定值始终等于完整选中集合；
 *   3. 虚拟滚动表格按绑定值回填（含未渲染行），并提供滚动定位按钮；
 *   4. 父级预置 / 清空绑定值后表格选中态同步。
 */
import { computed, ref } from "vue";
import TablePro from "@/components/tablePro/index.vue";

const makeRows = (count, prefix) =>
  Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `${prefix}-${i + 1}` }));

// ========== 多选 + 分页（key 模式，reserve 跨页保留）==========
const pageRows = ref(makeRows(12, "员工"));
const pageColumns = [
  { type: "checkbox", width: 50 },
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "姓名", minWidth: 160 },
];
// 预置选中 3 号（第 2 页）与 5 号（第 3 页），用于演示跨页回填
const checkedIds = ref([3, 5]);
const pageRef = ref();

const presetPageSelection = () => {
  checkedIds.value = [3, 5, 11];
};
const clearPageSelection = () => {
  pageRef.value?.clearSelection?.();
};
const pageSelectedText = computed(() => JSON.stringify(checkedIds.value));

// ========== 单选 + 分页（key 模式）==========
const radioRows = ref(makeRows(6, "候选人"));
const radioColumns = [
  { type: "radio", width: 50 },
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "姓名", minWidth: 160 },
];
const radioId = ref(5);

// ========== 多选（row 模式，无分页）==========
const rowModeRows = ref(makeRows(5, "候选"));
const rowModeColumns = [
  { type: "checkbox", width: 50 },
  { field: "name", title: "名称", minWidth: 160 },
];
const selectedRows = ref([]);
// row 模式下绑定值就是行对象数组本身
const selectedRowsText = computed(() => JSON.stringify(selectedRows.value));

// ========== 单选（row 模式，无分页）==========
const rowModeRadioRows = ref(makeRows(5, "候选人"));
const rowModeRadioColumns = [
  { type: "radio", width: 50 },
  { field: "name", title: "名称", minWidth: 160 },
];
const selectedRowObject = ref(null);
const selectedRowObjectText = computed(() => JSON.stringify(selectedRowObject.value));
const presetRowModeRadio = () => {
  selectedRowObject.value = rowModeRadioRows.value[2];
};
const clearRowModeRadio = () => {
  selectedRowObject.value = null;
};

// ========== 虚拟滚动（key 模式）==========
const virtualRows = ref(
  Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, name: `记录-${i + 1}` })),
);
const virtualColumns = [
  { type: "checkbox", width: 50 },
  { type: "seq", width: 70, title: "序号" },
  { field: "name", title: "名称", minWidth: 160 },
];
const virtualIds = ref([600]);
const virtualRef = ref();

// 通用滚动定位：在指定表格实例中滚动到某一行
const scrollToRowIn = (tableRef, id) => {
  const row = virtualRows.value.find((item) => item.id === id);
  if (row) tableRef.value?.scrollToRow?.(row);
};
const scrollToRowId = (id) => scrollToRowIn(virtualRef, id);
const presetVirtualSelection = () => {
  virtualIds.value = [600, 800];
};
const clearVirtualSelection = () => {
  virtualRef.value?.clearSelection?.();
};
const virtualSelectedText = computed(() => JSON.stringify(virtualIds.value));

// 虚拟滚动 row 模式：绑定值直接是行对象数组（复用同一份数据，验证未渲染行的对象回填）
const virtualRowModeRef = ref();
const virtualRowObjects = ref([virtualRows.value[599]]);
const virtualRowObjectsText = computed(() =>
  JSON.stringify(virtualRowObjects.value),
);
const presetVirtualRowObjects = () => {
  virtualRowObjects.value = [virtualRows.value[599], virtualRows.value[799]];
};
const clearVirtualRowObjects = () => {
  virtualRowModeRef.value?.clearSelection?.();
};
const scrollToRowModeRow = (id) => scrollToRowIn(virtualRowModeRef, id);

// ========== 虚拟滚动单选（key / row 两种形态）==========
const virtualSingleColumns = [
  { type: "radio", width: 50 },
  { type: "seq", width: 70, title: "序号" },
  { field: "name", title: "名称", minWidth: 160 },
];

// key 模式：绑定单个标识
const virtualRadioKeyRef = ref();
const virtualRadioKey = ref(120);
const presetVirtualRadioKey = () => {
  virtualRadioKey.value = 120;
};
const clearVirtualRadioKey = () => {
  virtualRadioKey.value = null;
};
const scrollToVirtualRadioKeyRow = (id) => scrollToRowIn(virtualRadioKeyRef, id);

// row 模式：绑定行对象
const virtualRadioRowRef = ref();
const virtualRadioRow = ref(virtualRows.value[119]);
const virtualRadioRowText = computed(() => JSON.stringify(virtualRadioRow.value));
const presetVirtualRadioRow = () => {
  virtualRadioRow.value = virtualRows.value[119];
};
const clearVirtualRadioRow = () => {
  virtualRadioRow.value = null;
};
const scrollToVirtualRadioRow = (id) => scrollToRowIn(virtualRadioRowRef, id);

// ========== 临时新增行（insertRow）+ 选中绑定 ==========
const tempRowRows = ref(makeRows(3, "初始行"));
const tempRowColumns = [
  { type: "checkbox", width: 50 },
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "姓名", minWidth: 160 },
];
const tempRowRef = ref();
const tempRowIds = ref([]);
let tempRowSeq = 0;
const addTempRow = () => {
  tempRowSeq += 1;
  tempRowRef.value?.insertRow?.({ name: `临时行-${tempRowSeq}` });
};
const clearTempRowSelection = () => {
  tempRowRef.value?.clearSelection?.();
};
</script>

<template>
  <div style="padding: 0 20px 24px">
    <el-alert
      type="info"
      :closable="false"
      style="margin-bottom: 12px"
      title="单选 / 多选 v-model：选中值由父级绑定，组件负责双向同步。key 模式绑定唯一标识（多选 [3,5]、单选 5），row 模式绑定行对象（多选 [{id,name}]、单选 {id,name}）。切换页码、页大小、虚拟滚动后均按绑定值自动回填；父级修改绑定值会立即覆盖表格选中态。"
    />

    <!-- ========== 多选 + 分页（key 模式）========== -->
    <el-card shadow="never" header="多选 + 分页（key 模式 + reserve 跨页保留）">
      <TablePro
        ref="pageRef"
        :columns="pageColumns"
        :data="pageRows"
        :pagination="true"
        :pager-config="{ currentPage: 1, pageSize: 2, total: 0 }"
        :checkbox-config="{ reserve: true }"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        selection-value-mode="key"
        height="240px"
        v-model:selected-rows="checkedIds"
      />
      <div class="demo-panel">
        <div class="demo-panel__title">v-model:selected-rows（key 模式）</div>
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 checkedIds：</span>
          <code>{{ pageSelectedText }}</code>
          <el-button size="small" type="primary" plain @click="presetPageSelection">
            父级预置选中（3 / 5 / 11）
          </el-button>
          <el-button size="small" @click="clearPageSelection">清空选中</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          预置值分布在第 2、3 页：切换页码时对应行会自动勾选；开启 reserve 后，
          在第 1 页勾选的行会保留在绑定值中。
        </div>
      </div>
    </el-card>

    <!-- ========== 单选 + 分页（key 模式）========== -->
    <el-card shadow="never" header="单选 + 分页（key 模式）">
      <TablePro
        :columns="radioColumns"
        :data="radioRows"
        :pagination="true"
        :pager-config="{ currentPage: 1, pageSize: 2, total: 0 }"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        selection-value-mode="key"
        height="200px"
        v-model:selected-row="radioId"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 radioId：</span>
          <code>{{ JSON.stringify(radioId) }}</code>
          <el-button size="small" type="primary" plain @click="radioId = 5">
            父级预置选中 5 号
          </el-button>
          <el-button size="small" @click="radioId = null">清空单选</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          5 号在第 3 页：点击页码 3 后单选框自动选中；值被清空时表格同步取消选中。
        </div>
      </div>
    </el-card>

    <!-- ========== 多选（row 模式）========== -->
    <el-card shadow="never" header="多选（row 模式：绑定值为行对象数组）">
      <TablePro
        :columns="rowModeColumns"
        :data="rowModeRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        height="240px"
        v-model:selected-rows="selectedRows"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 selectedRows（行对象数组）：</span>
          <code>{{ selectedRowsText }}</code>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          未设置 selection-value-mode 时使用 row 模式：勾选后绑定值是行对象数组，
          形如 [{"id":1,"name":"候选-1"}]；修改行字段后对象内容随之变化，但选中状态不受影响。
        </div>
      </div>
    </el-card>

    <!-- ========== 单选（row 模式）========== -->
    <el-card shadow="never" header="单选（row 模式：绑定值为行对象）">
      <TablePro
        :columns="rowModeRadioColumns"
        :data="rowModeRadioRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        height="240px"
        v-model:selected-row="selectedRowObject"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 selectedRow（行对象）：</span>
          <code>{{ selectedRowObjectText }}</code>
          <el-button size="small" type="primary" plain @click="presetRowModeRadio">
            父级预置选中 候选人-3
          </el-button>
          <el-button size="small" @click="clearRowModeRadio">清空单选</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          row 模式下单选绑定值是单个行对象，形如 {"id":3,"name":"候选人-3"}；
          未选中时为 null。
        </div>
      </div>
    </el-card>

    <!-- ========== 虚拟滚动（key 模式）========== -->
    <el-card shadow="never" header="虚拟滚动（key 模式，1000 行）">
      <TablePro
        ref="virtualRef"
        :columns="virtualColumns"
        :data="virtualRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        :virtual-y-config="{ enabled: true, gt: 20 }"
        selection-value-mode="key"
        height="320px"
        v-model:selected-rows="virtualIds"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 virtualIds：</span>
          <code>{{ virtualSelectedText }}</code>
          <el-button size="small" type="primary" plain @click="presetVirtualSelection">
            父级预置选中（600 / 800）
          </el-button>
          <el-button size="small" @click="clearVirtualSelection">清空选中</el-button>
          <el-button size="small" @click="scrollToRowId(600)">滚动到第 600 行</el-button>
          <el-button size="small" @click="scrollToRowId(800)">滚动到第 800 行</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          虚拟滚动只渲染可视行：绑定值中的行即使当前未渲染，滚动到对应位置后仍会显示为已勾选；
          点击可视行勾选会即时抛出新的绑定值。
        </div>
      </div>
    </el-card>

    <!-- ========== 虚拟滚动（row 模式）========== -->
    <el-card shadow="never" header="虚拟滚动（row 模式：绑定值为行对象数组，1000 行）">
      <TablePro
        ref="virtualRowModeRef"
        :columns="virtualColumns"
        :data="virtualRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        :virtual-y-config="{ enabled: true, gt: 20 }"
        height="320px"
        v-model:selected-rows="virtualRowObjects"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">
            绑定值 virtualRowObjects（行对象数组）：
          </span>
          <code>{{ virtualRowObjectsText }}</code>
          <el-button size="small" type="primary" plain @click="presetVirtualRowObjects">
            父级预置选中（600 / 800）
          </el-button>
          <el-button size="small" @click="clearVirtualRowObjects">清空选中</el-button>
          <el-button size="small" @click="scrollToRowModeRow(600)">滚动到第 600 行</el-button>
          <el-button size="small" @click="scrollToRowModeRow(800)">滚动到第 800 行</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          row 模式与 key 模式共用同一套回填逻辑，仅绑定值形态不同：这里绑定的是行对象本身，
          形如 [{"id":600,"name":"记录-600"}]，未渲染行滚动到可视区后同样显示为已勾选。
        </div>
      </div>
    </el-card>

    <!-- ========== 虚拟滚动单选（key / row 两种形态）========== -->
    <el-card shadow="never" header="虚拟滚动单选（key 模式 / row 模式，1000 行）">
      <div class="demo-subtitle">key 模式：绑定值为单个标识（id）</div>
      <TablePro
        ref="virtualRadioKeyRef"
        :columns="virtualSingleColumns"
        :data="virtualRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        :virtual-y-config="{ enabled: true, gt: 20 }"
        selection-value-mode="key"
        height="240px"
        v-model:selected-row="virtualRadioKey"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 virtualRadioKey：</span>
          <code>{{ JSON.stringify(virtualRadioKey) }}</code>
          <el-button size="small" type="primary" plain @click="presetVirtualRadioKey">
            父级预置选中 120 号
          </el-button>
          <el-button size="small" @click="clearVirtualRadioKey">清空单选</el-button>
          <el-button size="small" @click="scrollToVirtualRadioKeyRow(120)">
            滚动到第 120 行
          </el-button>
        </div>
      </div>

      <div class="demo-subtitle" style="margin-top: 16px">
        row 模式：绑定值为单个行对象
      </div>
      <TablePro
        ref="virtualRadioRowRef"
        :columns="virtualSingleColumns"
        :data="virtualRows"
        :pagination="false"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        :virtual-y-config="{ enabled: true, gt: 20 }"
        height="240px"
        v-model:selected-row="virtualRadioRow"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 virtualRadioRow（行对象）：</span>
          <code>{{ virtualRadioRowText }}</code>
          <el-button size="small" type="primary" plain @click="presetVirtualRadioRow">
            父级预置选中 120 号
          </el-button>
          <el-button size="small" @click="clearVirtualRadioRow">清空单选</el-button>
          <el-button size="small" @click="scrollToVirtualRadioRow(120)">
            滚动到第 120 行
          </el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          两种形态共用同一套回填逻辑：key 模式按标识匹配，row 模式按行对象中的 keyField 匹配；
          未选中时两种形态的绑定值均为 null。
        </div>
      </div>
    </el-card>

    <!-- ========== 临时新增行（insertRow）+ 选中绑定 ========== -->
    <el-card shadow="never" header="临时新增行（insertRow）+ 选中绑定（key 模式）">
      <TablePro
        ref="tempRowRef"
        :columns="tempRowColumns"
        :data="tempRowRows"
        :pagination="false"
        :row-config="{ keyField: 'id' }"
        :show-toolbar="false"
        :show-search="false"
        :show-density="false"
        :show-export="false"
        selection-value-mode="key"
        height="240px"
        v-model:selected-rows="tempRowIds"
      />
      <div class="demo-panel">
        <div class="demo-panel__item">
          <span class="demo-panel__label">绑定值 tempRowIds：</span>
          <code>{{ JSON.stringify(tempRowIds) }}</code>
          <el-button size="small" type="primary" plain @click="addTempRow">
            新增临时行
          </el-button>
          <el-button size="small" @click="clearTempRowSelection">清空选中</el-button>
        </div>
        <div class="demo-panel__item demo-panel__tip">
          insertRow 新增的临时行缺主键时组件会自动补齐（配置 rowConfig.keyField 后补 row_xxx）；
          勾选后绑定值即时包含该临时标识，父级回写同一标识、以及翻页 / 刷新重插临时行后均能恢复勾选。
        </div>
      </div>
    </el-card>
  </div>
</template>

<style scoped lang="scss">
.el-card + .el-card {
  margin-top: 16px;
}

.demo-subtitle {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular, #606266);
}

.demo-panel {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter, #e4e7ed);
  border-radius: 4px;
  background: var(--el-fill-color-lighter, #fafafa);

  &__title {
    margin-bottom: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary, #303133);
  }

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
