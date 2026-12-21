<script setup>
import { computed, inject } from "vue";
import ContentRenderer from "./ContentRenderer";
import { resolveIcon } from "./icons";
import { ACTIVITY_FLOW_KEY, resolveItemLabel, resolveItemState } from "./utils";

const props = defineProps({
  item: { type: Object, required: true },
  group: { type: Object, default: null },
  index: { type: Number, default: 0 },
  isLast: { type: Boolean, default: false },
});

const ctx = inject(ACTIVITY_FLOW_KEY);
const basePayload = computed(() => ({ item: props.item, group: props.group, index: props.index }));
const icon = computed(() => resolveIcon(props.item.icon));
const state = computed(() => resolveItemState(props.item, ctx.statusMap.value));
const label = computed(() => resolveItemLabel(props.item));
const showValue = computed(() => props.item.showValue ?? ctx.props.showValue);
const showCaption = computed(() => showValue.value && Boolean(state.value.caption));
const isActive = computed(() => {
  const active = ctx.activeId.value;
  if (active !== null && active !== undefined && props.item.id === active) return true;
  return props.item.active === true;
});
const iconPayload = computed(() => ({ ...basePayload.value, icon: icon.value, state: state.value }));
const fillStyle = computed(() => ({
  background: state.value.fill,
  transform: `scaleX(${state.value.ratio / 100})`,
}));
const isMuted = computed(() => Boolean(props.item.muted));
// 条目可点击：条目级 clickable 优先于组件级，默认 true
const clickable = computed(() => props.item.clickable ?? ctx.props.clickable);
const itemStyle = computed(() => {
  const { muted, mutedColor, backgroundColor } = props.item;
  return {
    "--af-item-color": isMuted.value ? "var(--af-item-muted)" : state.value.color,
    // 自定义背景优先级最高：覆盖默认底色、muted 灰底与组件级 mutedColor
    // item.style 最后合并，可进一步覆盖上述所有内联样式
    ...(backgroundColor
      ? { background: backgroundColor }
      : (muted && mutedColor ? { background: mutedColor } : {})),
  };
});
const iconLabel = computed(() =>
  (icon.value?.ariaLabel || (typeof icon.value?.tooltip === "string" && icon.value.tooltip) || "查看说明"));

const handleClick = (event) => {
  if (!clickable.value) return;
  ctx.handlers.itemClick(event, basePayload.value);
};
const handleKeydown = (event) => {
  if (!clickable.value) return;
  event.preventDefault();
  ctx.handlers.itemClick(event, basePayload.value);
};
const handleEnter = (event) => ctx.handlers.itemEnter(event, basePayload.value);
const handleLeave = () => ctx.handlers.hideHover();
const handleIconEnter = (event) => ctx.handlers.iconEnter(event, iconPayload.value);
const handleIconClick = (event) => ctx.handlers.iconClick(event, iconPayload.value);
</script>

<template>
  <div class="af-item-wrap">
    <div
      class="af-item"
      :class="[
        `af-item--${ctx.props.variant}`,
        props.item.className,
        {
          'is-active': isActive,
          'has-icon': Boolean(icon),
          'is-muted': isMuted,
          'is-static': !clickable,
        },
      ]"
      :style="[itemStyle, props.item.style]"
      :role="clickable ? 'button' : null"
      :tabindex="clickable ? 0 : null"
      :aria-label="label"
      :aria-pressed="clickable ? (isActive ? 'true' : 'false') : null"
      @click="handleClick"
      @keydown.enter="handleKeydown"
      @keydown.space="handleKeydown"
      @mouseenter="handleEnter"
      @focus="handleEnter"
      @mouseleave="handleLeave"
      @blur="handleLeave"
    >
      <span v-if="!isMuted" class="af-item__fill" :style="fillStyle" aria-hidden="true" />
      <span class="af-item__label">{{ label }}</span>
      <span v-if="showCaption" class="af-item__value">{{ state.caption }}</span>
      <span
        v-if="icon"
        class="af-item__icon"
        :class="{ 'is-disabled': icon.disabled }"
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
    <span v-if="!isLast" class="af-item__connector" aria-hidden="true" />
  </div>
</template>

<style lang="scss" scoped>
.af-item-wrap {
  position: relative;
  flex: none;
  height: var(--af-item-height);

  & + & {
    margin-top: var(--af-item-gap);
  }
}

.af-item {
  position: relative;
  display: flex;
  box-sizing: border-box;
  align-items: center;
  gap: 6px;
  height: 100%;
  padding: 0 8px;
  overflow: hidden;
  border: 1px solid var(--af-item-border);
  border-radius: 4px;
  background: var(--af-item-bg);
  color: var(--af-item-text);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &:hover,
  &:focus-visible {
    border-color: var(--af-item-color, var(--el-color-primary));
    outline: none;
  }

  &.is-active {
    border-color: var(--af-item-color, var(--el-color-primary));
    box-shadow: inset 0 0 0 1px var(--af-item-color, var(--el-color-primary));
  }

  &.has-icon {
    padding-right: 22px;
  }

  // 不可点击：光标保持默认，不呈现可点击暗示
  &.is-static {
    cursor: default;
  }

  // 非重点关注：纯灰色背景，不绘制进度填充，文案照常保留
  &.is-muted {
    background: var(--af-item-muted-bg);
  }
}

.af-item__fill {
  position: absolute;
  inset: 0;
  z-index: 0;
  transform-origin: left center;
  transition: transform 0.3s ease;
  pointer-events: none;
}

.af-item__label {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.af-item__value {
  position: relative;
  z-index: 1;
  flex: none;
  font-size: 11px;
  color: var(--af-item-muted);
}

.af-item__icon {
  position: absolute;
  top: 4px;
  right: 5px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--af-item-muted);
  cursor: pointer;
  outline: none;
  transition: color 0.2s ease;

  &:hover,
  &:focus-visible {
    color: var(--af-item-color, var(--el-color-primary));
  }

  &.is-disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
}

.af-item__connector {
  position: absolute;
  top: 100%;
  left: 50%;
  width: 1px;
  height: var(--af-item-gap);
  background: var(--af-link-color);

  &::after {
    position: absolute;
    bottom: 0;
    left: 50%;
    width: 0;
    height: 0;
    border-top: 5px solid var(--af-link-color);
    border-right: 4px solid transparent;
    border-left: 4px solid transparent;
    content: "";
    transform: translateX(-50%);
  }
}

// 细进度条形态：填充退化为底部 4px 进度线
.af-item--bar .af-item__fill {
  top: auto;
  bottom: 0;
  height: 4px;
  border-radius: 0 0 3px 3px;
}
</style>
