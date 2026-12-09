<script setup>
/**
 * 日期区间过滤
 * - 选中值映射到 data.values（数组 [start, end]，与 FilterCheckbox 的 data.values 属性 key 保持一致）
 * - 默认 value-format 为 YYYY-MM-DD（字符串，便于直接做字符串比较），可通过列 props 覆盖
 * - 任一端无值时存 null（最终请求参数的占位值由 filterRender.props.emptyValue 配置，默认 null）
 */
import { computed, ref } from 'vue'

const props = defineProps({
  option: { type: Object, required: true },
  renderOpts: { type: Object, default: () => ({}) },
})

const range = computed({
  get: () => {
    const v = props.option.data?.values
    if (!Array.isArray(v)) return []
    const a = v[0]
    const b = v[1]
    return a || b ? [a ?? '', b ?? ''] : []
  },
  set: (v) => {
    if (v == null) {
      props.option.data.values = [null, null]
    } else {
      props.option.data.values = [
        v[0] != null && v[0] !== '' ? v[0] : null,
        v[1] != null && v[1] !== '' ? v[1] : null,
      ]
    }
  },
})

// 透传给 el-date-picker 的 props：剥离内部使用的 emptyValue 配置项
const attrs = computed(() => {
  const { emptyValue: _ev, ...rest } = props.renderOpts?.props || {}
  return rest
})

// ========== 弹层遮挡修正 ==========
// 实测过滤浮层 z-index 仅 15（vxe filter 浮层不走全局 3000 基数），el 弹层
// 默认 2000+ 高于面板：向下弹出时恰好覆盖面板底部「重置/确定」按钮区；
// 表格嵌入 el-dialog 等容器时又可能反过来被面板遮挡。因此打开前：
//   1. 弹层 z-index = 激活过滤浮层实际 z-index + 1，保证弹层不被面板遮盖；
//   2. 弹层下移跳过 footer，使按钮区始终露出。下移量为 gap + 4px 附加值：
//      margin 方案下弹层顶边 = footer 底边 + el 默认弹层间距(约 12px) + 附加值，
//      附加值 4 对应总间距约 16px（实测 8px 偏紧、28px 偏远后的折中）。
// 下移通过 popper-style 写入 CSS 变量 + 全局 margin-top 规则实现，且用
// [data-popper-placement^='bottom'] 限定仅下方弹出生效 —— el 的 offset prop
// 是全局间距，翻转/左/右方向也会被应用，故不采用；margin-top 不干扰 popper
// 内联 transform 定位，也不会触发重定位。
// vxe 过滤浮层全局同一时刻仅一个激活（.is--active），直接按激活态查询即可，
// 无需组件自身 DOM（ElDatePicker 根为 Fragment/Teleport 时 $el 非 DOM 元素）；
// 独立使用（页面无激活过滤浮层）时不干预，保持 el 默认层级与位置。
const popperStyle = ref({})

const adjustPopper = () => {
  const floating = document.querySelector('.vxe-table--filter-wrapper.is--active')
  if (!floating) return
  const style = {}
  const raw = window.getComputedStyle(floating).zIndex
  const z = Number(raw)
  // 'auto' 转 NaN 自然跳过；jsdom 下未设置时 raw 为 ''，Number('') 为 0 需显式排除
  if (raw && Number.isFinite(z)) style.zIndex = z + 1
  const footer = floating.querySelector('.filter-panel__footer')
  const editor = floating.querySelector('.el-date-editor')
  const gap =
    footer && editor
      ? footer.getBoundingClientRect().bottom - editor.getBoundingClientRect().bottom
      : 0
  // 下移跳过按钮区：CSS 变量 = gap + 4，弹层顶边 ≈ footer 底边 + 16（含 el 默认间距）
  if (gap > 0) style['--filter-date-range-gap'] = `${Math.ceil(gap) + 4}px`
  popperStyle.value = style
}
</script>

<template>
  <el-date-picker
    v-model="range"
    type="daterange"
    value-format="YYYY-MM-DD"
    range-separator="至"
    start-placeholder="开始日期"
    end-placeholder="结束日期"
    style="width: 100%"
    v-bind="attrs"
    :popper-style="popperStyle"
    popper-class="filter-date-range-popper"
    @focus="adjustPopper"
    @visible-change="(visible) => visible && adjustPopper()"
  />
</template>

<!-- 弹层 teleport 到 body，scoped 样式无法命中，此处为全局规则。
     仅下方弹出（data-popper-placement 以 bottom 开头）时按 CSS 变量下移，
     上/左/右方向不匹配选择器、保持原位；独立使用无变量时回落 0px 无影响。 -->
<style lang="scss">
.filter-date-range-popper[data-popper-placement^='bottom'] {
  margin-top: var(--filter-date-range-gap, 0px);
}
</style>
