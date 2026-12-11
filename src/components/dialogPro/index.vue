<script setup>
import { computed, nextTick, readonly, ref, useAttrs, watch } from 'vue'
import { ElButton, ElDialog, dialogEmits } from 'element-plus'

defineOptions({ name: 'DialogPro', inheritAttrs: false })

const props = defineProps({
  ...ElDialog.props,
  closeOnClickModal: {
    type: Boolean,
    default: false,
  },
  draggable: {
    type: Boolean,
    default: true,
  },
  destroyOnClose: {
    type: Boolean,
    default: true,
  },
  // 默认页脚按钮文案与对齐方式
  cancelText: {
    type: String,
    default: '取消',
  },
  confirmText: {
    type: String,
    default: '确定',
  },
  footerAlign: {
    type: String,
    default: 'center',
    validator: (value) => ['left', 'center', 'right'].includes(value),
  },
  showFooter: {
    type: Boolean,
    default: true,
  },
  // 按钮属性完整透传给 ElButton，可覆盖 size/type 等默认值
  cancelButtonProps: {
    type: Object,
    default: () => ({}),
  },
  confirmButtonProps: {
    type: Object,
    default: () => ({}),
  },
  confirmLoading: {
    type: Boolean,
    default: false,
  },
  showFullscreen: {
    type: Boolean,
    default: true,
  },
})

const emit = defineEmits([
  ...Object.keys(dialogEmits),
  'confirm',
  'cancel',
  'update:fullscreen',
  'fullscreen-change',
])

const attrs = useAttrs()
const dialogRef = ref()
const fullscreenState = ref(props.fullscreen)
const nativePropNames = Object.keys(ElDialog.props)

// 使用稳定监听器透传当前及后续版本的原生事件，避免父级重复绑定。
const toListenerName = (name) => `on${name.charAt(0).toUpperCase()}${name.slice(1)}`
const nativeListeners = Object.fromEntries(
  Object.keys(dialogEmits).map((name) => [
    toListenerName(name),
    (...args) => emit(name, ...args),
  ]),
)

// 仅转发 ElDialog 原生属性，扩展属性不会落到对话框 DOM 上。
const dialogBindings = computed(() => {
  const bindings = { ...attrs, ...nativeListeners }
  nativePropNames.forEach((name) => {
    bindings[name] = props[name]
  })
  bindings.fullscreen = fullscreenState.value
  return bindings
})

const visible = computed(() => Boolean(dialogRef.value?.visible))
const dialogContentRef = computed(() => dialogRef.value?.dialogContentRef)
const fullscreenIcon = computed(() =>
  fullscreenState.value ? 'vxe-icon-minimize' : 'vxe-icon-fullscreen',
)
const fullscreenLabel = computed(() =>
  fullscreenState.value ? '退出全屏' : '切换到全屏',
)
const headingTag = computed(() => {
  const level = Number.parseInt(props.headerAriaLevel, 10) || 2
  return `h${Math.min(Math.max(level, 1), 6)}`
})

const resetPosition = () => dialogRef.value?.resetPosition()
const handleClose = () => dialogRef.value?.handleClose()
const open = () => emit('update:modelValue', true)

const setFullscreen = async (value) => {
  const nextValue = Boolean(value)
  if (nextValue === fullscreenState.value) return
  fullscreenState.value = nextValue
  emit('update:fullscreen', nextValue)
  emit('fullscreen-change', nextValue)
  // 清除拖拽位移，避免切换全屏后保留旧的 transform 偏移。
  await nextTick()
  resetPosition()
}

const toggleFullscreen = () => setFullscreen(!fullscreenState.value)

const handleCancel = (event) => {
  emit('cancel', event)
  handleClose()
}

const handleConfirm = (event) => emit('confirm', event)

watch(
  () => props.fullscreen,
  (value) => {
    fullscreenState.value = value
  },
)

defineExpose({
  dialogRef,
  visible,
  dialogContentRef,
  fullscreen: readonly(fullscreenState),
  resetPosition,
  handleClose,
  open,
  close: handleClose,
  setFullscreen,
  toggleFullscreen,
})
</script>

<template>
  <ElDialog ref="dialogRef" class="dialog-pro" v-bind="dialogBindings">
    <template #header="{ close, titleId, titleClass }">
      <div class="dialog-pro__header">
        <div class="dialog-pro__title">
          <span class="dialog-pro__title-bar" aria-hidden="true" />
          <div class="dialog-pro__title-content">
            <slot v-if="$slots.title" name="title" />
            <slot v-else name="header" :close="close" :title-id="titleId" :title-class="titleClass">
              <component
                :is="headingTag"
                :id="titleId"
                :class="[titleClass, 'dialog-pro__title-heading']"
              >
                {{ props.title }}
              </component>
            </slot>
          </div>
        </div>

        <div class="dialog-pro__actions" @mousedown.stop>
          <slot
            name="header-actions"
            :fullscreen="fullscreenState"
            :toggle-fullscreen="toggleFullscreen"
          />
          <button
            v-if="props.showFullscreen"
            class="dialog-pro__icon-button"
            type="button"
            :title="fullscreenLabel"
            :aria-label="fullscreenLabel"
            :aria-pressed="fullscreenState"
            @click="toggleFullscreen"
          >
            <i class="dialog-pro__fullscreen-icon" :class="fullscreenIcon" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>

    <slot />

    <template v-if="props.showFooter" #footer>
      <div class="dialog-pro__footer" :class="`dialog-pro__footer--${props.footerAlign}`">
        <slot name="footer" :confirm="handleConfirm" :cancel="handleCancel" :close="handleClose">
          <ElButton size="small" v-bind="props.cancelButtonProps" @click="handleCancel">
            {{ props.cancelText }}
          </ElButton>
          <ElButton
            size="small"
            type="primary"
            :loading="props.confirmLoading"
            v-bind="props.confirmButtonProps"
            @click="handleConfirm"
          >
            {{ props.confirmText }}
          </ElButton>
        </slot>
      </div>
    </template>
  </ElDialog>
</template>

<style lang="scss">
.dialog-pro {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - var(--el-dialog-margin-top, 15vh) - 50px);
  max-height: calc(100dvh - var(--el-dialog-margin-top, 15vh) - 50px);
  overflow: hidden;

  &.is-align-center {
    max-height: calc(100vh - 32px);
    max-height: calc(100dvh - 32px);
  }

  &.is-fullscreen {
    height: 100%;
    max-height: 100vh;
    max-height: 100dvh;
    overflow: hidden;
  }

  &__header {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-width: 0;
    min-height: 28px;
  }

  &__title {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 6px;
    min-width: 0;
    text-align: left;
  }

  &__title-bar {
    flex: 0 0 4px;
    width: 4px;
    height: 18px;
    background: #487fff;
    border-radius: 0;
  }

  &__title-content {
    min-width: 0;
    font-weight: 600;
  }

  &__title-heading {
    margin: 0;
    font-weight: inherit;
  }

  &__actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin-left: auto;
  }

  &__icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--el-color-info, #909399);
    cursor: pointer;
    transition:
      color 0.2s,
      background-color 0.2s;

    &:hover,
    &:focus-visible {
      background: var(--el-fill-color-light, #f5f7fa);
      color: var(--el-color-primary, #409eff);
      outline: none;
    }
  }

  &__fullscreen-icon {
    font-size: 16px;
    line-height: 1;
  }

  .el-dialog__header {
    flex: none;
    padding: 0 0 12px;
  }

  // 仅预留与关闭按钮等宽的空间，让全屏按钮紧邻关闭按钮。
  .el-dialog__header.show-close {
    padding-right: 32px;
  }

  .el-dialog__header > button {
    top: var(--el-dialog-padding-primary, 16px);
    right: var(--el-dialog-padding-primary, 16px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 4px;
    font-size: 16px;
    transition:
      color 0.2s,
      background-color 0.2s;

    &:hover {
      background: var(--el-fill-color-light, #f5f7fa);
    }
  }

  .el-dialog__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }

  .el-dialog__footer {
    flex: none;
    padding-top: 12px;
  }

  &__footer {
    &--left {
      text-align: left;
    }

    &--center {
      text-align: center;
    }

    &--right {
      text-align: right;
    }
  }
}
</style>
