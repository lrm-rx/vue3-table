<script setup>
import { computed, inject } from "vue";
import ContentRenderer from "./ContentRenderer";
import FlowItem from "./FlowItem.vue";
import { hasGroupTitle } from "./layout";
import { resolveIcon } from "./icons";
import { ACTIVITY_FLOW_KEY } from "./utils";

const props = defineProps({
  node: { type: Object, required: true },
});

const ctx = inject(ACTIVITY_FLOW_KEY);
const group = computed(() => props.node.group);
const hasTitle = computed(() => hasGroupTitle(group.value));
const titleRender = computed(() =>
  (typeof group.value.title === "function" ? group.value.title : null));
const titleCtx = computed(() => ({ group: group.value, item: null, index: null }));
const basePayload = computed(() => ({ group: group.value, item: null, index: null }));
const icon = computed(() => resolveIcon(group.value.icon));
const iconPayload = computed(() => ({ ...basePayload.value, icon: icon.value }));
const isActive = computed(() => {
  const active = ctx.activeId.value;
  return (group.value.items || []).some((item) =>
    item.active === true || (active !== null && active !== undefined && item.id === active));
});
const nodeStyle = computed(() => ({
  transform: `translate(${props.node.x}px, ${props.node.y}px)`,
  width: `${props.node.width}px`,
  height: `${props.node.height}px`,
}));
const iconLabel = computed(() =>
  (icon.value?.ariaLabel || (typeof icon.value?.tooltip === "string" && icon.value.tooltip) || "查看说明"));

const handleGroupClick = (event) => ctx.handlers.groupClick(event, basePayload.value);
const handleTitleEnter = (event) => ctx.handlers.groupEnter(event, basePayload.value);
const handleLeave = () => ctx.handlers.hideHover();
const handleIconEnter = (event) => ctx.handlers.iconEnter(event, iconPayload.value);
const handleIconClick = (event) => ctx.handlers.iconClick(event, iconPayload.value);
</script>

<template>
  <div
    class="af-group"
    :class="{ 'is-active': isActive }"
    :style="nodeStyle"
    :data-group-id="group.id"
    @click="handleGroupClick"
  >
    <div
      class="af-group__header"
      :class="{ 'is-empty': !hasTitle }"
      @mouseenter="handleTitleEnter"
      @mouseleave="handleLeave"
      @focus="handleTitleEnter"
      @blur="handleLeave"
    >
      <span v-if="hasTitle" class="af-group__title" :class="{ 'is-render': Boolean(titleRender) }">
        <ContentRenderer v-if="titleRender" :render="titleRender" :ctx="titleCtx" />
        <template v-else>{{ group.title }}</template>
      </span>
      <span
        v-if="icon"
        class="af-group__icon"
        :class="{ 'is-disabled': icon.disabled, 'is-outside': !hasTitle }"
        role="button"
        :tabindex="icon.disabled ? -1 : 0"
        :aria-label="iconLabel"
        @click="handleIconClick"
        @keydown.enter.prevent="handleIconClick"
        @keydown.space.prevent="handleIconClick"
        @mouseenter.stop="handleIconEnter"
        @focus.stop="handleIconEnter"
        @mouseleave.stop="handleLeave"
        @blur.stop="handleLeave"
      >
        <ContentRenderer v-if="icon.render" :render="icon.render" :ctx="iconPayload" />
        <el-icon v-else-if="icon.component || icon.name" :size="ctx.props.iconSize">
          <component :is="icon.component || icon.name" />
        </el-icon>
      </span>
    </div>

    <div class="af-group__body">
      <FlowItem
        v-for="(item, index) in group.items"
        :key="item.id ?? index"
        :item="item"
        :group="group"
        :index="index"
        :is-last="index === (group.items || []).length - 1"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.af-group {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  display: flex;
  box-sizing: border-box;
  flex-direction: column;
  padding: var(--af-group-padding);
  border: 1px solid var(--af-group-border);
  border-radius: 6px;
  background: var(--af-group-bg);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &.is-active {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px rgb(64 158 255 / 12%);
  }
}

.af-group__header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: var(--af-title-height);
  margin-bottom: var(--af-title-gap);
}

// 无标题时不占布局高度；图标移到矩形外侧右上角，避免压住第一条目的图标
.af-group__header.is-empty {
  height: 0;
  margin-bottom: 0;
  overflow: visible;
}

.af-group__icon.is-outside {
  position: absolute;
  top: -9px;
  right: -9px;
  z-index: 3;
  padding: 2px;
  border-radius: 50%;
  background: var(--af-group-bg);
  box-shadow: 0 0 0 1px var(--af-group-border);
}

.af-group__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--af-group-title);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;

  // JSX 标题：横向排布，内容可换行省略
  &.is-render {
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.af-group__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  color: var(--af-item-muted);
  cursor: pointer;
  outline: none;
  transition: color 0.2s ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-primary);
  }

  &.is-disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
}

.af-group__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
</style>
