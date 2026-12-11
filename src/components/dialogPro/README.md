# DialogPro 对话框

基于 Element Plus `ElDialog` 的二次封装，完整保留原生属性、事件、插槽和实例方法，并默认提供标题装饰、全屏切换及双按钮页脚。

- 组件文件：`src/components/dialogPro/index.vue`
- 组件名：`DialogPro`
- 完整交互示例：[DialogProDemo.vue](../../views/DialogProDemo.vue)
- Element Plus 原生文档：[Dialog 对话框](https://element-plus.org/zh-CN/component/dialog.html)

## 1. 基本用法

```vue
<script setup>
import { ref } from 'vue'
import DialogPro from '@/components/dialogPro/index.vue'

const visible = ref(false)

const handleConfirm = () => {
  // 执行保存等业务逻辑
  visible.value = false
}
</script>

<template>
  <el-button type="primary" @click="visible = true">打开对话框</el-button>

  <DialogPro
    v-model="visible"
    title="编辑用户"
    width="560px"
    @confirm="handleConfirm"
  >
    <el-form label-width="80px">
      <el-form-item label="姓名">
        <el-input placeholder="请输入姓名" />
      </el-form-item>
    </el-form>
  </DialogPro>
</template>
```

默认页脚包含“取消”和“确定”两个 small 尺寸按钮：

- 点击“取消”：先触发 `cancel`，再走原生关闭流程，并遵守 `before-close`。
- 点击“确定”：只触发 `confirm`，**不会自动关闭**，由业务代码决定何时关闭。

## 2. Props

### 2.1 原生属性默认值调整

除下列属性外，其余 `ElDialog` 属性及默认值均保持不变。

| Prop | 类型 | DialogPro 默认值 | Element Plus 默认值 | 说明 |
|---|---|---:|---:|---|
| `modelValue` | Boolean | `false` | `false` | 是否显示，支持 `v-model` |
| `closeOnClickModal` | Boolean | `false` | `true` | 是否允许点击遮罩关闭 |
| `draggable` | Boolean | `true` | `false` | 是否可通过头部拖拽 |
| `destroyOnClose` | Boolean | `true` | `false` | 关闭后是否销毁内部内容 |
| `fullscreen` | Boolean | `false` | `false` | 是否全屏；扩展支持 `v-model:fullscreen` |

常用的原生属性均可直接使用：

```vue
<DialogPro
  v-model="visible"
  title="原生属性透传"
  width="720px"
  top="8vh"
  align-center
  :close-on-press-escape="false"
  :show-close="true"
  :before-close="beforeClose"
  header-class="business-header"
  body-class="business-body"
  footer-class="business-footer"
  @closed="handleClosed"
>
  正文内容
</DialogPro>
```

`width`、`top`、`modal`、`append-to-body`、`append-to`、`lock-scroll`、`open-delay`、`close-delay`、`close-icon`、`center`、`overflow`、`z-index`、`transition`、`before-close` 等全部原生属性均可使用，详见 Element Plus 官方文档。

### 2.2 扩展属性

| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `cancelText` | String | `'取消'` | 默认取消按钮文案 |
| `confirmText` | String | `'确定'` | 默认确定按钮文案 |
| `footerAlign` | `'left' \| 'center' \| 'right'` | `'center'` | 页脚内容对齐方式 |
| `showFooter` | Boolean | `true` | 是否显示页脚；设为 `false` 时不渲染整个页脚 |
| `cancelButtonProps` | Object | `{}` | 透传给取消按钮的全部 `ElButton` 属性 |
| `confirmButtonProps` | Object | `{}` | 透传给确定按钮的全部 `ElButton` 属性 |
| `confirmLoading` | Boolean | `false` | 默认确定按钮是否显示加载状态 |
| `showFullscreen` | Boolean | `true` | 是否显示头部全屏切换按钮 |

### 2.3 自定义默认按钮

```vue
<DialogPro
  v-model="visible"
  title="删除确认"
  cancel-text="返回"
  confirm-text="确认删除"
  footer-align="right"
  :cancel-button-props="{ size: 'default', plain: true }"
  :confirm-button-props="{ type: 'danger', disabled: !checked }"
  @confirm="handleConfirm"
>
  删除后数据不可恢复，请谨慎操作。
</DialogPro>
```

`cancelButtonProps` 和 `confirmButtonProps` 可覆盖默认按钮的 `size`、`type`、`disabled`、`plain`、`loading` 等配置。默认确定按钮的 `type` 为 `primary`，两个按钮的 `size` 均为 `small`。

## 3. Events

### 3.1 扩展事件

| 事件 | 回调参数 | 说明 |
|---|---|---|
| `confirm` | `(event: MouseEvent)` | 点击默认确定按钮，或调用页脚作用域中的 `confirm` 时触发 |
| `cancel` | `(event: MouseEvent)` | 点击默认取消按钮，或调用页脚作用域中的 `cancel` 时触发 |
| `update:fullscreen` | `(value: boolean)` | 全屏状态变化时触发，用于 `v-model:fullscreen` |
| `fullscreen-change` | `(value: boolean)` | 通过按钮或实例方法改变全屏状态时触发；值未变化时不重复触发 |

### 3.2 原生事件

以下 `ElDialog` 事件全部保留并转发：

| 事件 | 说明 |
|---|---|
| `update:modelValue` | 对话框显示状态变化 |
| `open` | 打开动画开始时触发 |
| `opened` | 打开动画结束后触发 |
| `close` | 关闭动画开始时触发 |
| `closed` | 关闭动画结束后触发 |
| `open-auto-focus` | 打开后自动聚焦时触发 |
| `close-auto-focus` | 关闭后恢复聚焦时触发 |

```vue
<DialogPro
  v-model="visible"
  title="事件示例"
  @confirm="handleConfirm"
  @cancel="handleCancel"
  @fullscreen-change="handleFullscreenChange"
  @opened="handleOpened"
  @closed="handleClosed"
/>
```

## 4. Slots

| 插槽 | 作用域参数 | 说明 |
|---|---|---|
| `default` | 无 | 对话框正文 |
| `header` | `{ close, titleId, titleClass }` | 自定义标题区域，保留原生作用域参数 |
| `title` | 无 | 原生旧版标题插槽；同时提供时优先于 `header` |
| `header-actions` | `{ fullscreen, toggleFullscreen }` | 全屏按钮左侧的扩展操作区，无默认内容 |
| `footer` | `{ confirm, cancel, close }` | 自定义页脚，提供后完全替换默认双按钮 |

### 4.1 头部操作区

```vue
<DialogPro v-model="visible" title="订单详情">
  <template #header-actions="{ fullscreen }">
    <el-tag size="small">{{ fullscreen ? '全屏中' : '窗口中' }}</el-tag>
    <el-button text @click="handleRefresh">刷新</el-button>
  </template>

  正文内容
</DialogPro>
```

头部从左到右依次为：标题、空白区域、`header-actions`、全屏按钮、原生关闭按钮。

### 4.2 自定义 header 与 footer

```vue
<DialogPro v-model="visible" width="520px" footer-align="right">
  <template #header="{ titleId, titleClass }">
    <span :id="titleId" :class="titleClass">自定义标题</span>
  </template>

  <template #header-actions>
    <el-button text @click="handleRefresh">刷新</el-button>
  </template>

  <p>完全自定义的正文与页脚。</p>

  <template #footer="{ close }">
    <el-button size="small" @click="close">返回</el-button>
    <el-button size="small" type="primary" @click="handleSave">保存</el-button>
  </template>
</DialogPro>
```

页脚作用域方法的区别：

- `confirm`：触发组件 `confirm` 事件，不自动关闭。
- `cancel`：触发组件 `cancel` 事件，然后执行原生关闭流程。
- `close`：直接执行原生关闭流程，不触发 `cancel`，同样遵守 `before-close`。

### 4.3 隐藏页脚或全屏按钮

```vue
<DialogPro v-model="visible" title="只读内容" :show-footer="false">
  仅展示正文，不渲染页脚。
</DialogPro>

<DialogPro v-model="visible" title="固定窗口" :show-fullscreen="false">
  保留默认页脚，但不显示全屏切换按钮。
</DialogPro>
```

## 5. 全屏状态

### 5.1 非受控使用

不传 `fullscreen` 时，用户可直接通过头部按钮进入或退出全屏。

```vue
<DialogPro v-model="visible" title="非受控全屏">
  正文内容
</DialogPro>
```

### 5.2 双向绑定

需要在父组件读取或控制全屏状态时，使用 `v-model:fullscreen`：

```vue
<script setup>
import { ref } from 'vue'

const visible = ref(false)
const fullscreen = ref(false)
</script>

<template>
  <DialogPro
    v-model="visible"
    v-model:fullscreen="fullscreen"
    title="受控全屏"
    @fullscreen-change="(value) => console.log(value)"
  >
    正文内容
  </DialogPro>
</template>
```

切换全屏后组件会清除旧的拖拽位移，避免窗口保留切换前的 `transform` 偏移。

## 6. 异步确认

默认确定按钮不会自动关闭，因此可直接配合异步请求和 `confirm-loading` 使用：

```vue
<script setup>
import { computed, ref } from 'vue'
import DialogPro from '@/components/dialogPro/index.vue'

const visible = ref(false)
const submitting = ref(false)
const cancelButtonProps = computed(() => ({ disabled: submitting.value }))

const submitForm = async () => {
  // 替换为真实请求
  await new Promise((resolve) => setTimeout(resolve, 600))
}

const handleConfirm = async () => {
  if (submitting.value) return
  submitting.value = true
  try {
    await submitForm()
    visible.value = false
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <DialogPro
    v-model="visible"
    title="异步提交"
    confirm-text="提交"
    :confirm-loading="submitting"
    :cancel-button-props="cancelButtonProps"
    @confirm="handleConfirm"
  >
    提交期间确定按钮显示 loading，取消按钮禁用。
  </DialogPro>
</template>
```

## 7. 实例 API

通过模板 `ref` 获取组件实例：

```vue
<script setup>
import { ref } from 'vue'
import DialogPro from '@/components/dialogPro/index.vue'

const dialogRef = ref()
const visible = ref(false)
</script>

<template>
  <el-button @click="dialogRef?.open()">打开</el-button>
  <el-button @click="dialogRef?.toggleFullscreen()">切换全屏</el-button>
  <el-button @click="dialogRef?.resetPosition()">重置位置</el-button>

  <DialogPro ref="dialogRef" v-model="visible" title="实例方法">
    正文内容
  </DialogPro>
</template>
```

| 实例成员 | 类型 | 说明 |
|---|---|---|
| `dialogRef` | ElDialog 实例 | 内部原生对话框实例 |
| `dialogContentRef` | Object | 原生对话框内容实例 |
| `visible` | Boolean | 当前实际可见状态，只读 |
| `fullscreen` | Boolean | 当前全屏状态，只读 |
| `resetPosition()` | `() => void` | 原生方法，清除拖拽位置 |
| `handleClose()` | `() => void` | 原生关闭方法，遵守 `before-close` |
| `open()` | `() => void` | 触发 `update:modelValue(true)`，需配合 `v-model` 或对应事件监听 |
| `close()` | `() => void` | `handleClose` 的语义化别名 |
| `setFullscreen(value)` | `(value: boolean) => Promise<void>` | 设置全屏状态，相同时不重复触发事件 |
| `toggleFullscreen()` | `() => Promise<void>` | 切换全屏状态 |

## 8. 注意事项

1. `open()` 不会绕过 Vue 的受控数据流直接修改父级变量，应配合 `v-model` 使用。
2. `confirm` 和 `cancel` 不会绕过 `before-close`；其中只有 `cancel` 会发起关闭，`confirm` 的关闭时机由业务代码控制。
3. `destroy-on-close` 默认开启，关闭后正文中的输入状态会被销毁；需要保留临时输入时可设置为 `false`。
4. 全屏状态下原生拖拽会自动停用，退出全屏后恢复。
5. 未声明的普通属性、`class` 和 `style` 会继续传递给内部 `ElDialog`；扩展 Props 不会落到对话框 DOM 上。
6. 自定义 `header` 或 `title` 插槽时，标题左侧的 `#487fff` 竖线仍由组件统一提供。
7. `footer-align` 同时作用于默认页脚和自定义 `footer` 插槽内容。
8. 对话框采用纵向 flex 布局并限制最大高度，头部和页脚固定可见；正文过高时由 `.el-dialog__body` 独立滚动，不会将页脚撑出可视区。该行为同时适用于普通、垂直居中及全屏模式。
