<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import Mark from 'mark.js'

const props = defineProps({
  /** BaseMdEditor 实例，或实现 getPreviewElement/subscribePreviewRemount 的目标适配器 */
  target: {
    type: Object,
    default: null,
  },
  /** 输入搜索的防抖间隔（ms） */
  debounce: {
    type: Number,
    default: 180,
  },
  /** 搜索面板展开方向：left 保持右缘不动，right 保持左缘不动 */
  expandDirection: {
    type: String,
    default: 'left',
    validator: (value) => ['left', 'right'].includes(value),
  },
})

const query = defineModel({ type: String, default: '' })
const visible = defineModel('visible', { type: Boolean, default: false })

const HIT_CLASS = 'base-md-search-hit'
const ACTIVE_CLASS = 'base-md-search-hit--active'
const MARK_OPTIONS = {
  element: 'span',
  className: HIT_CLASS,
  exclude: [
    '.katex-mathml',
    '.katex-mathml *',
    '[rn-wrapper]',
    '[rn-wrapper] *',
    '[data-line-number]',
    '[data-line-number] *',
    '.base-md-search-ignore',
    '.base-md-search-ignore *',
  ],
}

const inputRef = ref()
const previewElement = shallowRef(null)
const hitGroups = shallowRef([])
const activeIndex = ref(-1)
const total = computed(() => hitGroups.value.length)
const current = computed(() => (total.value ? activeIndex.value + 1 : 0))

let searchTimer = 0
let operationId = 0
let unsubscribeRemount = null

const resolveTarget = () => props.target?.value || props.target
const resolvePreviewElement = () => {
  const target = resolveTarget()
  return typeof target?.getPreviewElement === 'function' ? target.getPreviewElement() : null
}

/** 仅清理本组件创建的 span，业务 ==mark== 生成的原生 mark 不受影响 */
const unmarkElement = (element, done = () => {}) => {
  if (!element) {
    done()
    return
  }
  new Mark(element).unmark({
    element: MARK_OPTIONS.element,
    className: HIT_CLASS,
    exclude: MARK_OPTIONS.exclude,
    done,
  })
}

const clearResults = () => {
  clearTimeout(searchTimer)
  searchTimer = 0
  operationId += 1
  hitGroups.value = []
  activeIndex.value = -1
  unmarkElement(previewElement.value)
}

const setPreviewElement = (nextElement) => {
  if (nextElement === previewElement.value) return
  operationId += 1
  unmarkElement(previewElement.value)
  hitGroups.value = []
  activeIndex.value = -1
  previewElement.value = nextElement
}

const bindTarget = () => {
  unsubscribeRemount?.()
  unsubscribeRemount = null
  setPreviewElement(resolvePreviewElement())
  const target = resolveTarget()
  if (typeof target?.subscribePreviewRemount === 'function') {
    unsubscribeRemount = target.subscribePreviewRemount(() => {
      setPreviewElement(resolvePreviewElement())
      if (visible.value) scheduleSearch()
    })
  }
}

const normalizeFragment = (text) => (text || '').replace(/\s+/g, ' ')

/** mark.js 跨元素命中会按 Text 节点拆成多个 span，这里恢复为逻辑命中组 */
const buildHitGroups = (fragments, keyword) => {
  const expectedLength = normalizeFragment(keyword).length
  if (!expectedLength) return []
  const groups = []
  let group = []
  let length = 0
  fragments.forEach((element) => {
    group.push(element)
    length += normalizeFragment(element.textContent).length
    if (length >= expectedLength) {
      groups.push(group)
      group = []
      length = 0
    }
  })
  if (group.length) groups.push(group)
  return groups
}

const updateActiveClass = () => {
  hitGroups.value.forEach((group, index) => {
    group.forEach((element) => {
      element.classList.toggle(ACTIVE_CLASS, index === activeIndex.value)
    })
  })
}

const scrollToActive = () => {
  const element = hitGroups.value[activeIndex.value]?.[0]
  element?.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'nearest' })
}

const navigate = (direction) => {
  if (!total.value) return
  activeIndex.value = (activeIndex.value + direction + total.value) % total.value
  updateActiveClass()
  scrollToActive()
}

const next = () => navigate(1)
const prev = () => navigate(-1)

/** 立即按当前关键词和最新预览 DOM 重搜 */
const refresh = () => {
  clearTimeout(searchTimer)
  searchTimer = 0
  const root = resolvePreviewElement()
  setPreviewElement(root)
  const id = ++operationId
  const keyword = query.value
  hitGroups.value = []
  activeIndex.value = -1

  unmarkElement(root, () => {
    if (id !== operationId || !visible.value || !root || !keyword.trim()) return
    const fragments = []
    new Mark(root).mark(keyword, {
      ...MARK_OPTIONS,
      acrossElements: true,
      separateWordSearch: false,
      caseSensitive: false,
      diacritics: false,
      wildcards: 'disabled',
      each: (element) => fragments.push(element),
      done: () => {
        if (id !== operationId || root !== previewElement.value || keyword !== query.value) return
        hitGroups.value = buildHitGroups(fragments, keyword)
        if (total.value) {
          activeIndex.value = 0
          updateActiveClass()
          scrollToActive()
        }
      },
    })
  })
}

const scheduleSearch = () => {
  clearTimeout(searchTimer)
  searchTimer = 0
  if (!visible.value) return
  if (!query.value.trim()) {
    refresh()
    return
  }
  searchTimer = setTimeout(refresh, Math.max(0, props.debounce))
}

const focus = async () => {
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
}

const open = () => {
  if (visible.value) {
    focus()
    return
  }
  visible.value = true
}

const close = () => {
  if (!visible.value) return
  visible.value = false
}

const handleKeydown = (event) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key === 'Enter' && event.target === inputRef.value) {
    event.preventDefault()
    if (event.shiftKey) prev()
    else next()
  }
}

watch(query, () => {
  if (visible.value) scheduleSearch()
})

watch(
  visible,
  async (value) => {
    if (value) {
      bindTarget()
      await focus()
      refresh()
    } else {
      query.value = ''
      clearResults()
    }
  },
  { flush: 'post' },
)

watch(
  () => props.target,
  () => {
    bindTarget()
    if (visible.value) scheduleSearch()
  },
  { flush: 'post' },
)

onMounted(() => {
  bindTarget()
  if (visible.value) refresh()
})

onBeforeUnmount(() => {
  clearResults()
  unsubscribeRemount?.()
  unsubscribeRemount = null
  previewElement.value = null
})

defineExpose({ open, close, focus, refresh, next, prev })
</script>

<template>
  <div
    class="base-md-search"
    :class="[
      `base-md-search--expand-${props.expandDirection}`,
      { 'base-md-search--collapsed': !visible },
    ]"
    @keydown="handleKeydown"
  >
    <button
      class="base-md-search__trigger"
      type="button"
      aria-label="搜索正文"
      :aria-hidden="visible"
      :tabindex="visible ? -1 : 0"
      @click="open"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" />
      </svg>
      <span>搜索正文</span>
    </button>

    <Transition name="base-md-search-switch">
      <div v-show="visible" class="base-md-search__panel" role="search">
        <svg class="base-md-search__search-icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          ref="inputRef"
          v-model="query"
          class="base-md-search__input"
          type="text"
          placeholder="搜索正文"
          aria-label="搜索正文"
          autocomplete="off"
          spellcheck="false"
        />
        <span v-show="query" class="base-md-search__count" aria-live="polite">
          {{ current }} / {{ total }}
        </span>
        <Transition name="base-md-search-actions">
          <div v-if="query" class="base-md-search__actions">
            <button
              class="base-md-search__button"
              type="button"
              title="上一个（Shift+Enter）"
              aria-label="上一个搜索结果"
              :disabled="!total"
              @click="prev"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3 10 5-5 5 5" />
              </svg>
            </button>
            <button
              class="base-md-search__button"
              type="button"
              title="下一个（Enter）"
              aria-label="下一个搜索结果"
              :disabled="!total"
              @click="next"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3 6 5 5 5-5" />
              </svg>
            </button>
          </div>
        </Transition>
        <button
          class="base-md-search__button"
          type="button"
          title="关闭（Esc）"
          aria-label="关闭搜索"
          @click="close"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.base-md-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 32px;
  max-width: 100%;
  vertical-align: middle;
  color: var(--el-text-color-regular, #606266);

  &__trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    box-sizing: border-box;
    height: 100%;
    padding: 0 12px;
    border: 1px solid var(--el-border-color, #dcdfe6);
    border-radius: 16px;
    background: var(--el-bg-color, #fff);
    color: var(--el-text-color-regular, #606266);
    font-size: 13px;
    cursor: pointer;
    transition:
      color 0.16s ease,
      border-color 0.16s ease,
      background-color 0.16s ease,
      box-shadow 0.16s ease,
      opacity 0.14s ease;

    &:hover {
      border-color: var(--el-color-primary-light-5, #a0cfff);
      background: var(--el-color-primary-light-9, #ecf5ff);
      color: var(--el-color-primary, #409eff);
      box-shadow: 0 2px 8px rgb(64 158 255 / 12%);
    }

    svg {
      width: 16px;
      height: 16px;
    }
  }

  &__panel {
    position: absolute;
    top: 0;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    box-sizing: border-box;
    width: max-content;
    max-width: calc(100vw - 16px);
    height: 100%;
    overflow: hidden;
    clip-path: inset(0);
    padding: 2px 4px 2px 8px;
    border: 1px solid var(--el-border-color, #dcdfe6);
    border-radius: 16px;
    background: var(--el-bg-color, #fff);
    transition:
      border-color 0.16s ease,
      box-shadow 0.16s ease;

    &:focus-within {
      border-color: var(--el-color-primary, #409eff);
      box-shadow: 0 0 0 2px rgb(64 158 255 / 10%);
    }
  }

  &--expand-left &__panel {
    right: 0;
  }

  &--expand-right &__panel {
    left: 0;
  }

  &__search-icon {
    flex-shrink: 0;
    width: 15px;
    height: 15px;
    color: var(--el-text-color-secondary, #909399);
  }

  &__trigger svg,
  &__search-icon,
  &__button svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &__input {
    box-sizing: border-box;
    width: 160px;
    min-width: 64px;
    height: 24px;
    padding: 0 2px;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--el-text-color-primary, #303133);
    font-size: 13px;

    &::placeholder {
      color: var(--el-text-color-placeholder, #a8abb2);
    }
  }

  &__count {
    min-width: 40px;
    text-align: center;
    white-space: nowrap;
    color: var(--el-text-color-secondary, #909399);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  &__actions {
    display: inline-flex;
    flex: 0 0 18px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    width: 18px;
    height: 28px;
    overflow: hidden;
    white-space: nowrap;
  }

  &__actions &__button {
    width: 16px;
    height: 14px;
    border-radius: 4px;

    svg {
      width: 10px;
      height: 10px;
    }
  }

  &__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    cursor: pointer;
    transition:
      color 0.14s ease,
      background-color 0.14s ease,
      opacity 0.14s ease;

    &:hover:not(:disabled) {
      background: var(--el-color-primary-light-9, #ecf5ff);
      color: var(--el-color-primary, #409eff);
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.35;
    }

    svg {
      width: 14px;
      height: 14px;
    }
  }
}

.base-md-search:not(.base-md-search--collapsed) .base-md-search__trigger {
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
}

.base-md-search-switch-enter-active,
.base-md-search-switch-leave-active {
  transition:
    opacity 0.18s ease,
    clip-path 0.18s ease;
}

.base-md-search-switch-leave-active {
  pointer-events: none;
}

.base-md-search-switch-enter-from,
.base-md-search-switch-leave-to {
  opacity: 0;
}

.base-md-search--expand-left {
  .base-md-search-switch-enter-from,
  .base-md-search-switch-leave-to {
    clip-path: inset(0 0 0 100%);
  }
}

.base-md-search--expand-right {
  .base-md-search-switch-enter-from,
  .base-md-search-switch-leave-to {
    clip-path: inset(0 100% 0 0);
  }
}

.base-md-search-actions-enter-active,
.base-md-search-actions-leave-active {
  max-width: 18px;
  transition:
    max-width 0.18s ease,
    opacity 0.16s ease,
    transform 0.16s ease;
}

.base-md-search-actions-enter-from,
.base-md-search-actions-leave-to {
  max-width: 0;
  opacity: 0;
  transform: translateX(4px);
}

@media (prefers-reduced-motion: reduce) {
  .base-md-search-switch-enter-active,
  .base-md-search-switch-leave-active,
  .base-md-search-actions-enter-active,
  .base-md-search-actions-leave-active {
    transition: none;
  }
}
</style>

<style lang="scss">
// 高亮 DOM 位于外部 MdPreview 中，不能使用 scoped；专用 span 避免影响 ==mark== 业务高亮
.base-md-search-hit {
  padding: 0;
  background: #ffec5c;
  color: inherit;
  transition:
    background-color 0.12s ease,
    color 0.12s ease;
}

.base-md-search-hit--active {
  background: #ff9632;
  color: #fff;
}
</style>
