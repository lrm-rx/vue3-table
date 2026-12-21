<script setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  useSlots,
  watch,
} from "vue";
import DOMPurify from "dompurify";
import ActivityGroup from "./FlowGroup.vue";
import ContentRenderer from "./ContentRenderer";
import { createActivityLayout } from "./layout";
import { createActivityStore } from "./store";
import { ACTIVITY_FLOW_KEY, DEFAULT_STATUS_MAP, normalizeTooltip, resolveItemState, resolveItemTooltip } from "./utils";

const props = defineProps({
  groups: { type: Array, default: () => [] },
  links: { type: Array, default: () => [] },
  groupWidth: { type: Number, default: 240 },
  itemHeight: { type: Number, default: 32 },
  itemGap: { type: Number, default: 10 },
  groupPadding: { type: Number, default: 12 },
  groupTitleHeight: { type: Number, default: 22 },
  titleGap: { type: Number, default: 8 },
  rowGap: { type: Number, default: 32 },
  minColumnGap: { type: Number, default: 96 },
  minGroupHeight: { type: Number, default: 0 },
  cornerRadius: { type: Number, default: 6 },
  fit: {
    type: String,
    default: "scroll",
    validator: (value) => ["scroll", "scale", "wrap"].includes(value),
  },
  wrapBreakpoint: { type: Number, default: 720 },
  wrapGap: { type: Number, default: 40 },
  variant: {
    type: String,
    default: "fill",
    validator: (value) => ["fill", "bar"].includes(value),
  },
  showValue: { type: Boolean, default: false },
  clickable: { type: Boolean, default: true },
  mutedColor: { type: String, default: "" },
  statusMap: { type: Object, default: () => ({}) },
  activeId: { type: [String, Number], default: null },
  mutable: { type: Boolean, default: false },
  maxHeight: { type: [Number, String], default: null },
  emptyText: { type: String, default: "暂无数据" },
  iconSize: { type: Number, default: 14 },
});

const emit = defineEmits([
  "update:groups",
  "update:links",
  "update:activeId",
  "item-click",
  "group-click",
  "icon-click",
  "change",
]);

const slots = useSlots();
const rootRef = ref();
const canvasRef = ref();
const availableWidth = ref(0);
const activeId = ref(props.activeId ?? null);
const arrowId = `af-arrow-${Math.random().toString(36).slice(2, 8)}`;

const store = createActivityStore({ props, emit });
const { api } = store;
const statusMap = computed(() => ({ ...DEFAULT_STATUS_MAP, ...props.statusMap }));
const activeIdRef = computed(() => activeId.value);

const layout = computed(() => createActivityLayout(
  store.workingGroups.value,
  store.workingLinks.value,
  availableWidth.value,
  {
    fit: props.fit,
    wrapBreakpoint: props.wrapBreakpoint,
    wrapGap: props.wrapGap,
    groupWidth: props.groupWidth,
    itemHeight: props.itemHeight,
    itemGap: props.itemGap,
    groupPadding: props.groupPadding,
    groupTitleHeight: props.groupTitleHeight,
    titleGap: props.titleGap,
    rowGap: props.rowGap,
    minColumnGap: props.minColumnGap,
    minGroupHeight: props.minGroupHeight,
    cornerRadius: props.cornerRadius,
  },
));

const scale = computed(() => layout.value.scale || 1);
const rootStyle = computed(() => ({
  "--af-item-height": `${props.itemHeight}px`,
  "--af-item-gap": `${props.itemGap}px`,
  "--af-title-height": `${props.groupTitleHeight}px`,
  "--af-title-gap": `${props.titleGap}px`,
  "--af-group-padding": `${props.groupPadding}px`,
  ...(props.mutedColor ? { "--af-item-muted-bg": props.mutedColor } : {}),
}));
const canvasStyle = computed(() => {
  if (props.maxHeight === null || props.maxHeight === undefined || props.maxHeight === "") return {};
  const maxHeight = typeof props.maxHeight === "number" ? `${props.maxHeight}px` : props.maxHeight;
  return { maxHeight, overflowY: "auto" };
});
const scalerStyle = computed(() => ({
  width: `${layout.value.width * scale.value}px`,
  height: `${layout.value.height * scale.value}px`,
}));
const stageStyle = computed(() => ({
  width: `${layout.value.width}px`,
  height: `${layout.value.height}px`,
  transform: scale.value === 1 ? "none" : `scale(${scale.value})`,
  transformOrigin: "top left",
}));

const hover = reactive({ visible: false, style: {}, tooltip: null, ctx: {} });
const popover = reactive({ visible: false, style: {}, tooltip: null, ctx: {} });
const dialog = reactive({ visible: false, title: "", tooltip: null, ctx: {} });

const sanitizeHtml = (html) => DOMPurify.sanitize(String(html ?? ""), { USE_PROFILES: { html: true } });

const anchorStyle = (target) => {
  const root = rootRef.value;
  if (!root || !target) return { left: "0px", top: "0px" };
  const rootRect = root.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  return {
    left: `${rect.left - rootRect.left + rect.width / 2}px`,
    top: `${rect.top - rootRect.top}px`,
  };
};

const hideHover = () => {
  hover.visible = false;
};

const showHover = (event, source, ctx) => {
  const tooltip = normalizeTooltip(source);
  if (!tooltip && !slots.tooltip) {
    hideHover();
    return;
  }
  hover.tooltip = tooltip;
  hover.ctx = ctx;
  hover.style = anchorStyle(event.currentTarget || event.target);
  hover.visible = true;
};

const itemEnter = (event, payload) => {
  if (payload.item?.tooltip === false) {
    hideHover();
    return;
  }
  showHover(event, resolveItemTooltip(payload.item, payload.group), {
    ...payload,
    state: resolveItemState(payload.item, statusMap.value),
  });
};

const groupEnter = (event, payload) => {
  showHover(event, payload.group?.tooltip, { ...payload });
};

const itemClick = (event, payload) => {
  emit("item-click", { ...payload, event });
  if (payload.item?.id === null || payload.item?.id === undefined) return;
  if (activeId.value === payload.item.id) return;
  activeId.value = payload.item.id;
  emit("update:activeId", payload.item.id);
  emit("change", { type: "active", id: payload.item.id });
};

const groupClick = (event, payload) => {
  emit("group-click", { ...payload, event });
};

const iconEnter = (event, payload) => {
  const icon = payload.icon;
  if (!icon || icon.disabled) return;
  if (payload.item?.tooltip === false) {
    hideHover();
    return;
  }
  const own = icon.tooltip !== undefined
    ? icon.tooltip
    : (icon.type === "tooltip" ? icon.content : null);
  // 图标没有自身说明时回退到条目 tooltip，保证悬浮到图标同样能看到状态等信息
  const source = own ?? resolveItemTooltip(payload.item, payload.group);
  const state = payload.item ? resolveItemState(payload.item, statusMap.value) : null;
  showHover(event, source, { ...payload, state });
};

const openIconPanel = (icon, payload, event) => {
  const content = icon.content !== undefined ? icon.content : icon.render;
  if (icon.type === "popover") {
    popover.tooltip = normalizeTooltip(content);
    popover.ctx = { ...payload, icon };
    popover.style = anchorStyle(event.currentTarget || event.target);
    popover.visible = true;
    return;
  }
  if (icon.type === "dialog") {
    dialog.tooltip = normalizeTooltip(content);
    dialog.ctx = { ...payload, icon };
    dialog.title = icon.title || "说明";
    dialog.visible = true;
  }
};

const iconClick = (event, payload) => {
  const icon = payload.icon;
  if (!icon || icon.disabled) return;
  if (icon.stopPropagation !== false) event.stopPropagation();
  emit("icon-click", { ...payload, event });
  if (typeof icon.onClick === "function") icon.onClick({ ...payload, event });
  openIconPanel(icon, payload, event);
};

const handleScroll = () => {
  hideHover();
  popover.visible = false;
};

const updateWidth = (width) => {
  const next = typeof width === "number" ? width : (rootRef.value?.clientWidth || 0);
  if (Math.abs(next - availableWidth.value) <= 1) return;
  availableWidth.value = next;
};

let resizeObserver;
const handleWindowResize = () => updateWidth();

const refresh = () => updateWidth();

watch(
  () => props.activeId,
  (value) => {
    activeId.value = value ?? null;
  },
);

onMounted(() => {
  updateWidth();
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver((entries) => {
      updateWidth(entries[0]?.contentRect.width);
    });
    resizeObserver.observe(rootRef.value);
  } else {
    window.addEventListener("resize", handleWindowResize);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  window.removeEventListener("resize", handleWindowResize);
});

provide(ACTIVITY_FLOW_KEY, {
  props,
  statusMap,
  activeId: activeIdRef,
  handlers: {
    itemEnter,
    itemClick,
    groupEnter,
    groupClick,
    iconEnter,
    iconClick,
    hideHover,
  },
});

defineExpose({ ...api, activeId, refresh });
</script>

<template>
  <div ref="rootRef" class="af" :style="rootStyle">
    <div
      ref="canvasRef"
      v-show="layout.groups.length"
      class="af__canvas"
      :class="{ 'af__canvas--wrapped': layout.wrapped }"
      :style="canvasStyle"
      @scroll="handleScroll"
    >
      <div class="af__scaler" :style="scalerStyle">
        <div class="af__stage" :style="stageStyle">
          <svg
            class="af__links"
            :width="layout.width"
            :height="layout.height"
            :viewBox="`0 0 ${layout.width} ${layout.height}`"
            aria-hidden="true"
          >
            <defs>
              <marker
                :id="arrowId"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
                markerUnits="strokeWidth"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
              </marker>
            </defs>
            <path
              v-for="edge in layout.edges"
              :key="edge.id"
              class="af__edge"
              :class="{ 'is-dashed': edge.dashed }"
              :d="edge.path"
              :style="edge.color ? { stroke: edge.color } : null"
              :marker-end="`url(#${arrowId})`"
            />
          </svg>

          <ActivityGroup
            v-for="node in layout.groups"
            :key="node.id"
            :node="node"
          />
        </div>
      </div>
    </div>

    <div v-if="!layout.groups.length" class="af__state">
      <slot name="empty">{{ emptyText }}</slot>
    </div>

    <el-tooltip
      :visible="hover.visible"
      placement="top"
      :show-after="0"
      :hide-after="0"
      :enterable="false"
      popper-class="af-tooltip-popper"
      @update:visible="(value) => { if (!value) hideHover(); }"
    >
      <template #content>
        <slot
          v-if="slots.tooltip"
          name="tooltip"
          :item="hover.ctx.item"
          :group="hover.ctx.group"
          :index="hover.ctx.index"
          :state="hover.ctx.state"
        />
        <ContentRenderer
          v-else-if="hover.tooltip && hover.tooltip.render"
          :render="hover.tooltip.render"
          :ctx="hover.ctx"
        />
        <span
          v-else-if="hover.tooltip && hover.tooltip.html"
          class="af-tooltip__html"
          v-html="sanitizeHtml(hover.tooltip.html)"
        />
        <span v-else class="af-tooltip__text">{{ hover.tooltip ? hover.tooltip.text : "" }}</span>
      </template>
      <span class="af-anchor" :style="hover.style" aria-hidden="true" />
    </el-tooltip>

    <el-popover
      :visible="popover.visible"
      placement="bottom-start"
      :width="280"
      :show-after="0"
      :hide-after="0"
      popper-class="af-popover-popper"
      @update:visible="(value) => { popover.visible = value; }"
    >
      <template #reference>
        <span class="af-anchor" :style="popover.style" aria-hidden="true" />
      </template>
      <slot v-if="slots.iconContent" name="iconContent" v-bind="popover.ctx" />
      <ContentRenderer
        v-else-if="popover.tooltip && popover.tooltip.render"
        :render="popover.tooltip.render"
        :ctx="popover.ctx"
      />
      <span
        v-else-if="popover.tooltip && popover.tooltip.html"
        v-html="sanitizeHtml(popover.tooltip.html)"
      />
      <span v-else class="af-popover__text">{{ popover.tooltip ? popover.tooltip.text : "" }}</span>
    </el-popover>

    <el-dialog
      v-model="dialog.visible"
      :title="dialog.title"
      width="480px"
      append-to-body
      class="af-dialog"
    >
      <slot v-if="slots.iconContent" name="iconContent" v-bind="dialog.ctx" />
      <ContentRenderer
        v-else-if="dialog.tooltip && dialog.tooltip.render"
        :render="dialog.tooltip.render"
        :ctx="dialog.ctx"
      />
      <div
        v-else-if="dialog.tooltip && dialog.tooltip.html"
        v-html="sanitizeHtml(dialog.tooltip.html)"
      />
      <p v-else class="af-dialog__text">{{ dialog.tooltip ? dialog.tooltip.text : "" }}</p>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.af {
  --af-group-bg: #fff;
  --af-group-border: #dcdfe6;
  --af-group-title: #606266;
  --af-item-bg: #fff;
  --af-item-border: #e4e7ed;
  --af-item-text: #303133;
  --af-item-muted: #909399;
  --af-item-muted-bg: #e4e7ed;
  --af-link-color: #c0c4cc;

  position: relative;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  font-size: 12px;
}

.af__canvas {
  width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-gutter: stable;
}

.af__scaler {
  position: relative;
  margin: 0 auto;
}

.af__stage {
  position: relative;
}

.af__links {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  overflow: visible;
  pointer-events: none;
}

.af__edge {
  fill: none;
  stroke: var(--af-link-color);
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;

  &.is-dashed {
    stroke-dasharray: 5 4;
  }
}

.af-anchor {
  position: absolute;
  width: 1px;
  height: 1px;
  pointer-events: none;
}

.af__state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  color: var(--af-item-muted);
  font-size: 13px;
}
</style>

<style lang="scss">
// 弹层内容挂载到 body，需使用非 scoped 样式（类名均已加 af- 前缀隔离）
.af-tooltip-popper {
  max-width: 320px;

  .af-tooltip__text {
    white-space: pre-line;
    line-height: 1.6;
  }

  .af-tooltip__html {
    line-height: 1.6;
    word-break: break-word;
  }
}

.af-popover__text {
  white-space: pre-line;
  line-height: 1.6;
}

.af-dialog__text {
  margin: 0;
  white-space: pre-line;
  line-height: 1.6;
}

html.dark .af {
  --af-group-bg: #1d1e1f;
  --af-group-border: #414243;
  --af-group-title: #cfd3dc;
  --af-item-bg: #262727;
  --af-item-border: #414243;
  --af-item-text: #e5eaf3;
  --af-item-muted: #a3a6ad;
  --af-item-muted-bg: #3a3b3c;
  --af-link-color: #636466;
}
</style>
