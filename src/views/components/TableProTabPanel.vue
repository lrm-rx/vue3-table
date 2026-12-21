<script setup>
/**
 * 演示用子组件：内部封装 TablePro，选中值以 props / emit 与父组件双向同步。
 *
 * 父组件负责页签切换与「每个页签的选中值」存储；
 * 本组件只做一层透传：:selected-rows 进、@update:selected-rows 出，
 * 并通过 defineExpose 暴露 clearSelection 供父组件按页签清理。
 */
import { ref } from "vue";
import TablePro from "@/components/tablePro/index.vue";

defineProps({
  columns: { type: Array, default: () => [] },
  data: { type: Array, default: () => [] },
  selectedRows: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:selectedRows"]);

const tableRef = ref();
const onSelectionChange = (value) => {
  emit("update:selectedRows", value);
};
const clearSelection = () => {
  tableRef.value?.clearSelection?.();
};

defineExpose({ clearSelection });
</script>

<template>
  <TablePro
    ref="tableRef"
    :columns="columns"
    :data="data"
    :pagination="false"
    :show-toolbar="false"
    :show-search="false"
    :show-density="false"
    :show-export="false"
    selection-value-mode="key"
    height="260px"
    :selected-rows="selectedRows"
    @update:selected-rows="onSelectionChange"
  />
</template>
