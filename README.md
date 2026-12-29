# vue3-vxe-table

基于 **vxe-grid v4** 二次封装的高级表格组件 `TablePro`，集成远程/静态数据模式、表头过滤、列排序、单元格编辑、单/多选、工具栏、列个性化设置等常用能力，并对配置做了大量简化。

> **⚠️ 重要提示：`render` 返回多个块级元素时，如何让行高自动适应？**
>
> **不需要开启全局“文本换行”，也不需要显示工具栏换行按钮。只要给使用 `render` 的列配置 `showOverflow: false` 即可。**
>
> ```js
> {
>   field: "detail",
>   title: "详情",
>   showOverflow: false, // ← 关键：这一列关闭省略，自动参与行高计算
>   render: (params, h) => h("div", [/* 多个块级元素 */]),
> }
> ```
>
> 此时 `:toolbar-config="{ wrapToggle: false }"`（不显示换行按钮）仍然可以完整显示块级内容，整行会随内容自动撑高。完整说明与注意事项见下方 [render 块级元素行高自适应](#render-块级元素行高自适应)。

## 技术栈

- Vue 3 + Vite + JSX（`@vitejs/plugin-vue-jsx`）
- vxe-table `~4.20.12` + vxe-pc-ui `~4.17.1`
- Element Plus（编辑控件、分页、加载遮罩）
- Sass（modern API）

## 目录结构

```
src/
├─ components/tablePro/
│  ├─ index.vue              # TablePro 主组件
│  ├─ editors/               # 自定义编辑控件
│  │  └─ TextareaPopoverEdit.vue   # 文本域 Popover 编辑（含清除/取消/确定 + ESC 取消 + 蒙版拦截）
│  ├─ filters/               # 表头过滤
│  │  ├─ FilterPanel.vue           # 过滤面板（共用，4 种过滤器仅 name 不同）
│  │  ├─ FilterInput.vue
│  │  ├─ FilterCheckbox.vue
│  │  ├─ FilterDateRange.vue
│  │  ├─ FilterNumberRange.vue
│  │  └─ filter-config.js          # 过滤默认值与激活判断
│  ├─ pagination/
│  │  └─ Pagination.vue            # 分页组件
│  ├─ renderers/
│  │  └─ renderers.js              # 表头过滤渲染器注册
│  └─ utils/
│     └─ events.js                 # 事件清单（透传 + 自身事件）
├─ hooks/
│  ├─ useTable.js            # 远程数据请求封装
│  └─ useSelection.js        # 单选/多选收集（支持响应式 keyField）
└─ api/                      # 示例接口
```

## 核心特性

- **配置简化**：列里写 `filterType: 'FilterInput'` 即自动注入完整过滤配置；公共列配置（`showOverflow` / `minWidth`）已内置默认值
- **JSX 渲染**：列 `render: (params, h) => VNode` 即可自定义只读单元格，无需在 template 写具名插槽
- **render 块级内容自动行高**：`render` 列配置 `showOverflow: false` 即可自动撑高，**不依赖 `toolbarConfig.wrapToggle` 或全局 `wrapText`**；详见下方「render 块级元素行高自适应」
- **可编辑单元格**：`editRender` 支持对象式 / 函数式 / 字符串插槽式三种配置，自动对接 Element Plus 控件
- **远程 + 静态双模式**：传 `requestApi` 进入远程模式（内置 `useTable`），否则使用 `data` 静态模式
- **表头过滤 4 种**：FilterInput / FilterCheckbox / FilterDateRange / FilterNumberRange，支持远程选项接口
- **远程排序参数可定制**：`sortParamConfig` 控制排序参数 key 名与格式（含合并模式 `orderBy=field desc`）
- **vxe-grid 原生能力透传**：列拖拽排序、固定左/右、显示隐藏、缩放、查找替换、右键菜单等
- **虚拟滚动默认启用**：数据列（不含复选/单选/序号/展开/操作列）> 26 列时自动启用横向虚拟滚动；行数 > 200 时自动启用纵向虚拟滚动；两个条件独立判断，同时满足则同时启用。可通过 `:virtual-x-config` / `:virtual-y-config` 显式覆盖
- **自定义编辑控件 TextareaPopoverEdit**：内置文本域 Popover 编辑器，点击单元格弹出多行输入面板，支持清除/取消/确定三按钮（link 样式）、ESC 取消、外部点击不关闭（蒙版拦截）
- **选择 key 可定制**：`selectionKey` prop 控制多选/单选收集数据时使用的字段名，未传时回退到 `rowConfig.keyField`

---

## 快速开始

### 静态数据模式

```vue
<script setup>
import { ref } from "vue";

const columns = ref([
  { type: "seq", width: 60, title: "序号" },
  { field: "username", title: "姓名" },
  { field: "age", title: "年龄" },
]);

const data = ref([
  { id: 1, username: "张三", age: 20 },
  { id: 2, username: "李四", age: 25 },
]);
</script>

<template>
  <TablePro :columns="columns" :data="data" height="auto" />
</template>
```

> 静态模式下表头过滤与列排序均在本地完成（无后端参与），详见 [表头过滤 → 静态模式本地过滤](#静态模式本地过滤requestapi-未传时) 与 [排序 → 静态模式本地排序](#静态模式本地排序)。

### 远程数据模式

```vue
<script setup>
import { ref } from "vue";
import { getUserListApi } from "@/api";

const columns = ref([
  { field: "username", title: "姓名", sortable: true, filterType: "FilterInput" },
]);

const initParam = ref({
  pageNum: 1,
  pageSize: 20,
  sortField: "createTime",
  sortOrder: "desc",
});

const onDataCallback = (data) => {
  // 对返回数据二次处理
  return data;
};

const onRequestError = (err) => console.error(err);
</script>

<template>
  <TablePro
    :columns="columns"
    :request-api="getUserListApi"
    :request-auto="true"
    :data-callback="onDataCallback"
    :request-error="onRequestError"
    :init-param="initParam"
    height="auto"
  />
</template>
```

---

## 列配置（columns）

`columns` 是 vxe-grid 原生 `columns` 的超集，TablePro 在原基础上扩展了 4 个简写字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `field` | string | 数据字段名 |
| `title` | string | 列标题 |
| `type` | `'seq' \| 'checkbox' \| 'radio' \| 'expand'` | 特殊列类型 |
| `width` / `minWidth` | number | 列宽（显式配置后不再参与自动列宽计算，优先级最高） |
| `fixed` | `'left' \| 'right'` | 固定列 |
| `sortable` | boolean | 是否可排序 |
| `align` / `headerAlign` | `'left' \| 'center' \| 'right'` | 对齐方式 |
| `children` | array | 父分组列的子列（多级表头） |
| **`filterType`** | `'FilterInput' \| 'FilterCheckbox' \| 'FilterDateRange' \| 'FilterNumberRange'` | **TablePro 扩展**：自动注入完整过滤配置 |
| **`defParamKey`** | string | **TablePro 扩展**：自定义该列过滤参数的 key 名（默认为 `field`） |
| **`render`** | `(params, h) => VNode` \| `string` | **TablePro 扩展**：只读单元格 JSX 渲染，或字符串引用外部具名插槽；**返回多个块级元素时给该列加 `showOverflow: false` 实现自动行高（见下方醒目说明）** |
| **`headerRender`** | `(params, h) => VNode` \| `string` | **TablePro 扩展**：表头 JSX 渲染，或字符串引用外部具名插槽 |
| **`headerPrefix` / `headerSuffix`** | `string` \| `object` | **TablePro 扩展**：表头标题前后缀图标（图标类名或 `{ icon, iconStatus, content }`），映射到 vxe 原生 `titlePrefix` / `titleSuffix` |
| **`headerPrefixTip` / `headerSuffixTip`** | `string` \| `() => string` \| `Ref<string>` | **TablePro 扩展**：前后缀图标的悬停提示；仅配置提示时使用默认问号图标（QuestionFilled 语义）；函数 / ref 形式在悬停时取值，适合提示来自状态管理或接口 |
| **`editRender`** | `object` \| `function` \| `string` | **TablePro 扩展**：可编辑单元格配置（详见下文） |
| **`alwaysEdit`** | boolean | **TablePro 扩展**：常驻编辑器开关（配合 `editRender`），为 `true` 时该列始终显示输入类组件（详见下文） |
| **`params.isAction`** | `true` | **TablePro 扩展**：标记为操作列，该列排除「插槽/JSX 内容超宽省略」裁剪，按钮等操作内容完整显示 |
| `filterRender` | object | vxe 原生过滤渲染器配置（一般由 `filterType` 自动注入，需自定义时手写） |
| `filters` | array | vxe 原生过滤配置（一般由 `filterType` 自动注入） |
| `slots` | object | vxe 原生列 slots（`default` / `header` / `edit`） |

### render 块级元素行高自适应

> **⚠️ 重点：只给 `render` 列加 `showOverflow: false` 就够了。**
>
> - **不需要**把全局 `wrapText` 设为 `true`
> - **不需要** `toolbarConfig.wrapToggle: true`，工具栏换行按钮可以不显示
> - **不需要**改组件代码或调用 `toggleWrapText()`

`render` 返回多个块级元素（例如多个 `div`、卡片、列表项）时，如果列仍处于默认的省略模式，vxe 会把行高固定为单行高度，内容不会把整行撑开。给这一列显式关闭 `showOverflow` 即可启用 vxe 的自动行高：

```js
const columns = [
  {
    field: "detail",
    title: "详情",
    minWidth: 320,
    showOverflow: false, // ← 关键：关闭该列省略，参与 vxe 自动行高
    render: (params, h) =>
      h(
        "div",
        { style: "display:block" },
        params.row.items.map((item) => h("div", item.text)),
      ),
  },
];
```

```vue
<TablePro
  :columns="columns"
  :data="rows"
  :toolbar-config="{ wrapToggle: false }"
/>
```

实测（默认 `wrapText=false`、`toolbarConfig.wrapToggle=false`）：同一列分别返回 3 / 5 / 9 个块级子元素时，行高从固定的 `40px` 自动增长为约 `99px / 157px / 273px`。其他列继续保持单行省略 + tooltip。

使用条件和注意事项：

1. `showOverflow: false` 配在**使用 `render` 的那一列**；有多列 render 块级内容时，每列都配。
2. 不要同时配置 `rowConfig.height` 固定行高。
3. `render` 返回的根元素和内部块级元素不要写死 `height` / `max-height` / `overflow: hidden`，使用正常块级流布局即可。
4. 块级内容在首次渲染后**异步追加 / 展开**时，vxe 已经计算过行高，需要重新触发计算（例如 `tableRef.value?.gridRef?.recalculate?.()`，或让数据重新下发）。
5. `showOverflow: false` 只影响该列的裁剪和行高参与；如果希望整张表所有列都换行，才使用工具栏的全局 `wrapText`（`toolbarConfig.wrapToggle: true` + 点击按钮，或调用 `toggleWrapText()`）。

### 多行省略填充行高（multilineEllipsis）

当某一行被 `showOverflow: false` 的列（多个块级元素的复杂 JSX、合并单元格）撑高时，其他处于省略模式的列默认仍是单行 + 省略号。开启 `multiline-ellipsis` 后，同一行内这些省略单元格会按**目标 `td` 的实际可用高度**自动显示多行，仍放不下时在末尾显示省略号：

```vue
<TablePro
  :columns="columns"
  :data="rows"
  multiline-ellipsis
/>
```

行为说明：

- 只处理处于省略模式（`showOverflow` 非 `false`）且内容为**纯文本 / 行内元素**的单元格；
- `showOverflow: false` 的列继续作为行高来源，自然撑高、不裁剪、不加省略号；
- 未配置 `showOverflow: false` 的复杂 JSX 列（多个块级元素、flex/grid、el-tag / el-button、svg 等）保持现有**单行省略**，不参与多行填充；
- 仅在 `wrapText=false` 时生效；开启全局换行（工具栏换行按钮）后由现有 `.is--wrap-text` 逻辑接管，本功能自动停用，切回后重新计算。工具栏换行按钮本身不受影响；
- 悬停提示沿用列级 `showOverflow` 配置：`'tooltip'` 走 vxe tooltip（已扩展纵向截断判定），`'title'` 走原生 title，`'ellipsis'` 不显示提示；
- 覆盖固定列、虚拟滚动与合并单元格：只扫描当前渲染/可见行，按 `td` 实际高度计算，观察器仅在功能开启时注册。默认关闭，关闭时无运行时开销。

### 表头前后缀图标与提示（headerPrefix / headerSuffix）

对齐 formPro 的 `titlePrefix` / `titleSuffix` 用法，声明式配置表头标题两侧的图标与悬停提示：

```js
const columns = [
  // 仅提示：使用默认问号图标（QuestionFilled 语义）
  { field: "name", title: "姓名", headerPrefixTip: "请输入真实姓名" },
  // 自定义图标 + 提示
  {
    field: "account",
    title: "登录账号",
    headerPrefix: "vxe-icon-info-circle-fill",
    headerPrefixTip: "登录账号全局唯一",
  },
  // 后缀图标 + 提示（图标对象可带 iconStatus 主题色）
  {
    field: "email",
    title: "电子邮箱地址",
    headerSuffix: { icon: "vxe-icon-warning-triangle-fill", iconStatus: "warning" },
    headerSuffixTip: "邮箱用于接收通知，请谨慎修改",
  },
  // 分组表头父列同样支持
  {
    title: "基本信息",
    headerPrefixTip: "分组说明",
    children: [
      { field: "department", title: "所属部门" },
      { field: "role", title: "角色" },
    ],
  },
];
```

- 实现上映射到 vxe 原生 `titlePrefix` / `titleSuffix`，tooltip 由 vxe 表头提示机制处理，不额外创建组件实例；
- 前后缀图标计入自动列宽预算（每个按 `iconWidth` 预留），不会挤压标题；
- 使用 `headerRender` 自定义表头的列仍按原规则跳过自动列宽。

### 动态提示（来自状态管理 / 接口）

提示文案常常不在列配置里写死，而是来自 Pinia / Vuex 或接口返回。`headerPrefixTip` / `headerSuffixTip`
支持函数与 `ref` / `computed`：内部把 `content` 定义为 getter，vxe 在**悬停瞬间**才读取，因此数据更新后
再次悬停即为最新文案，**不需要重建列**（列对象上的 `icon` / `iconStatus` 保持静态）。

```js
const headerTipState = reactive({ name: "请输入真实姓名" });
const remoteAccountTip = ref("");            // 接口返回后赋值即可

const columns = [
  { field: "name", title: "姓名", headerPrefixTip: () => headerTipState.name },
  { field: "account", title: "登录账号", headerPrefixTip: remoteAccountTip },
];

// 接口拉取完成后直接赋值，无需改动 columns
const loadTip = async () => {
  remoteAccountTip.value = await fetchAccountTip(); // 返回提示字符串
};
```

- 接口返回前可返回占位文案（如 `"加载中…"`），返回后再次悬停自动展示最新内容；
- 列配置保持静态数组即可，不会因为提示变化触发列重建（列多时避免额外开销）；
- 若提示整体依赖接口首屏数据且希望「数据到位后再渲染」，用 `computed` 生成 columns 同样可行。

### 公共列配置（defaultColumnConfig）

对所有列自动合并（列自身配置优先级更高），内置默认值：

```js
{ showOverflow: "tooltip", minWidth: 120 }
```

可通过 `:default-column-config` 覆盖或扩展。

### 自动列宽（autoColumnWidth）

列很多且未配置 `width` / `minWidth` 时，列宽会被挤压导致标题难以阅读。TablePro 默认开启自动列宽：
按表头标题实测宽度 + 排序 / 过滤 / 编辑图标与内边距预算，计算每列的最小列宽（只影响未显式配置宽度的列）。

优先级：**列 `width` / `minWidth` > `columnMinWidth` > 自动计算**。

```html
<!-- 默认开启：未配置宽度的列按表头自动计算，无需额外配置 -->
<TablePro :columns="columns" :data="data" />

<!-- 关闭自动计算：回退到 defaultColumnConfig.minWidth 等原有行为 -->
<TablePro :columns="columns" :auto-column-width="false" />

<!-- 表级统一最小列宽：未配置宽度的列统一 140，不再逐个自动计算 -->
<TablePro :columns="columns" :column-min-width="140" />

<!-- 微调自动计算参数 -->
<TablePro
  :columns="columns"
  :auto-column-width="{ minWidth: 90, maxWidth: 360, padding: 28, fontSize: 14 }"
/>
```

`autoColumnWidth` 传对象时可配置：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `minWidth` | number | `80` | 自动计算结果下限 |
| `maxWidth` | number | `320` | 自动计算结果上限（超长标题截断，悬停展示完整内容） |
| `padding` | number | `12` | 单元格左右内边距 + 边框预算（vxe small 尺寸左右各 6px） |
| `fontSize` | number | `12` | 表头字号（TablePro 默认 size=small，表格字号 12px） |
| `fontWeight` | number | `700` | 表头字重（与 vxe 表头默认一致，保证测量准确） |
| `iconWidth` | number | `18` | 每个普通表头图标（排序 / 过滤 / 编辑 / 前后缀图标）预留宽度 |
| `requiredIconWidth` | number | `10` | 必填星号预留宽度（列配置 `rules` 或表格 `editRules` 命中 required 时计入） |
| `resizableMinWidth` | number | `40` | 自动列宽列的拖拽下限，允许用户继续调小 |
| `fontFamily` | string | Element Plus 默认字体栈 | 文本测量字体 |

> 自动列宽（默认开启）下，`defaultColumnConfig.minWidth` 不再作为兜底，避免固定值覆盖自动计算值；
> 需要表级统一宽度时请使用 `columnMinWidth`。自动列宽仅测量表头标题，不采样数据内容，
> 因此列宽不会随数据长短抖动；无 `title` 或使用 `headerRender` / `slots.header` 自定义表头的列，
> 因渲染内容无法用 `title` 准确测量，沿用 `defaultColumnConfig.minWidth`。

> 自动列宽只是**默认宽度**：用户拖拽列宽时可继续调小（下限 `resizableMinWidth`），
> 调小后的宽度会按个性化列配置写入浏览器缓存，并在后续渲染中优先于自动计算值；
> 显式配置了 `width` / `minWidth` 的列不受影响，仍按 vxe 原生拖拽下限逻辑处理。

---

## 单元格编辑（editRender）

支持三种形式，**优先级：用户显式 `slots.edit` > `editRender`**：

### 1. 对象式（推荐）

通过 `name` 映射到 Element Plus 组件，自动管理本地编辑态 + 选项回退：

```js
{
  field: "username",
  editRender: { name: "ElInput" },            // 简单输入框
}
{
  field: "department",
  editRender: { name: "ElSelect" },            // 下拉（选项从 editOptions 注入）
}
{
  field: "status",
  editRender: {
    name: "ElSwitch",
    props: {                                   // Element Plus 组件 props
      activeValue: 1,
      inactiveValue: 0,
      inlinePrompt: true,
    },
  },
}
```

支持的 `name`：

| name | 组件 | 需 options |
| --- | --- | --- |
| `ElInput` / `ElInputNumber` | 输入框 / 数字输入框 | 否 |
| `ElSelect` | 下拉选择 | 是 |
| `ElSelectV2` | 虚拟滚动下拉（选项经 `options` prop 传入，复用同一套选项归一化） | 是 |
| `ElRadio` / `ElRadioButton` | 单选 / 按钮单选 | 是 |
| `ElCheckbox` / `ElCheckboxButton` | 多选 / 按钮多选 | 是 |
| `ElDatePicker` / `ElTimePicker` | 日期 / 时间选择 | 否 |
| `ElSwitch` / `ElRate` | 开关 / 评分 | 否 |
| `TextareaPopoverEdit` | 文本域 Popover 编辑（内置自定义） | 否 |

### 2. 函数式 JSX（完全自定义）

```js
{
  field: "phone",
  editRender: (params, h) => {
    const { row, field } = params;
    return (
      <ElInput
        modelValue={row[field]}
        onUpdate:modelValue={(v) => { row[field] = v; }}
        placeholder="请输入手机号"
        clearable
      />
    );
  },
}
```

`params` 标准化字段：`row / column / field / cellValue / rowIndex / columnIndex / $table`。函数式下编辑态值需用户自行管理（如直接 `v-model` 绑 `row[field]`），退出编辑由 vxe `edit-closed` 统一提交。

### 3. 字符串式（引用外部具名插槽）

```js
{
  field: "email",
  editRender: "edit_email",    // 引用 <template #edit_email>
}
```

```vue
<template #edit_email="{ row }">
  <el-input v-model="row.email" placeholder="请输入邮箱" clearable />
</template>
```

### 编辑选项与公共 props

- `:edit-options="{ [field]: Option[] }"`：`ElSelect` / `ElSelectV2` / Radio / Checkbox 等需要 options 的控件选项数组（推荐单独传递，不污染 columns）。数组项支持以下写法（可混合使用，`null` / `undefined` 项自动忽略）：
  - **字符串 / 数字 / 布尔等标量**：`{ department: ["研发部", "产品部"] }` → `label` 与 `value` 均取原值
  - **标准对象**：`{ role: [{ label: "管理员", value: "admin", disabled: false }] }`；`label` 缺省回退 `value`，`value` 缺省回退 `label`；`disabled` 与 `props`（透传给子项组件，如 `props: { disabled: true }`）均支持
  - **自定义字段对象**：`{ role: [{ name: "管理员", code: "admin" }] }`，配合列级 `editRender.fieldNames: { label: "name", value: "code" }`，或表级 `:edit-option-keys="{ label: 'name', value: 'code' }"` 做字段映射（列级优先，未配置的字段回退标准 `label` / `value` / `disabled`）
  - 编辑控件也可以从 `editRender.options`、`editRender.props.options`、`editRender.props.props.options`、`:cell-edit-props="{ [field]: { options } }"` 取同一格式的选项数组，优先级：`cellEditProps[field].options` > `editRender.options` > `editRender.props.props.options` > `editRender.props.options` > `editOptions[field]`
- **多选**：`ElSelect` / `ElSelectV2` 开启 `props.multiple`，或使用 `ElCheckbox` / `ElCheckboxButton` 时，单元格值为数组（如 `["前端", "测试"]`），非编辑态自动按选项回显 label；数组中的值可以是字符串 / 数字，也可以是对象（对象值按内容深度比较，`ElSelect` / `ElSelectV2` 的对象值需按 Element Plus 要求配置 `valueKey`）
- `ElRadio` / `ElRadioButton` 的选项值仍遵循 Element Plus 的类型限制（String / Number / Boolean）；需要对象值时可使用 `ElSelect`（配 `valueKey`）或 `ElCheckbox` / `ElCheckboxButton`
- **`ElSelectV2`**：与 `ElSelect` 共用同一套选项归一化（字符串 / 数字 / 布尔 / 对象 / 自定义字段映射完全一致）。`ElSelectV2` 只能通过 `options` prop 接收对象数组、不支持子节点，因此接入层会把归一化后的 `{ label, value }` 数组经 `props.options` 传入，并同步把字段映射覆盖为标准 `label` / `value` / `disabled`；原生写法 `editRender.props.options` + `editRender.props.props`（EP 字段映射）同样可用。支持多选、对象值（配 `valueKey`）、`alwaysEdit`、非编辑态 label 回退与弹出面板保护；与 `ElSelect` 一样仅支持扁平选项数组，分组选项（嵌套 `options` / `children`）暂不递归归一化
- 上述选项归一化对 `alwaysEdit` 常驻编辑器同样生效；表格渲染相关控件（`ElSelect` / `ElSelectV2` / `ElRadio` / `ElRadioButton` / `ElCheckbox` / `ElCheckboxButton`）共用同一套归一化逻辑；`ElCascader` 的 `editRender.props.options` 是树形级联配置，仍原样透传、不做扁平归一化
- 选项归一化按「原数组引用 + 字段映射签名」缓存（标准对象数组零拷贝复用），`ElSelectV2` 大数据量列表反复渲染时不会重复拷贝整份选项
- `:cell-edit-props="{ [field]: { placeholder, size, disabled, clearable, ... } }"`：各列编辑控件的额外公共 props（优先级最高）

### 编辑完成事件

```vue
<TablePro @cell-edit-change="onCellEditChange" />
```

```js
const onCellEditChange = ({ row, column, field, value, cellValue }) => {
  // value: 新值；cellValue: 旧值
};
```

### 常驻编辑器（列 `alwaysEdit`）

默认编辑需要点击单元格进入编辑态；若希望某一列**始终显示为输入类组件**（如始终可输入、无需点击切换），在该列上配置 `alwaysEdit: true`：

```js
{
  field: "remark",
  editRender: { name: "ElInput" },
  alwaysEdit: true,
}
```

- 编辑器直接渲染在单元格内（不再经过 vxe 编辑态），输入即时回显
- **防抖写回**：输入先只更新组件本地值，停止输入 300ms 或**失焦/单元格卸载**时才写回 `row[field]`，避免逐键改动行数据触发本地排序/过滤等全量重算；保存前如需强制写回可调用组件暴露的 `flushAlwaysEdit()`（`getFullData()` 内部也会先自动落盘）
- 支持对象式 / 函数式 / 字符串式 `editRender`，也支持仅配置 `slots.edit`；`TextareaPopoverEdit` 依赖编辑态生命周期，不支持常驻（函数式/字符串式/自定义插槽由用户自行绑定值，组件不做防抖）。此类无法常驻的列会呈现输入框外观作为提示，点击仍走普通编辑流程
- 列若额外显式配置 `slots.default`，以显式配置为准（不接管）；列若显式配置 `slots.edit`，则复用该插槽作为常驻渲染
- 需与普通编辑一样开启 `:editable="true"`（组件默认 `false`）；`:editable="false"` 时不渲染常驻编辑器（权限控制生效）
- 变更跟踪：对象式编辑器的输入由组件接管，输入时 `cellChanged` 即时翻为 `true`（防抖 300ms 后由 recordset 归并，改回原值自动归净），写回 `row` 时发射 `cell-edit-change`；函数式/字符串式/自定义插槽直接改 `row`，组件通过响应式监听同样能即时反映脏态
- 常驻列不参与 vxe 编辑态校验（`editRules` 的单元格校验仅对点击编辑生效）

### 权限控制：全局禁用编辑（`editable` prop）

通过 `:editable="false"` 全局关闭单元格编辑能力（典型用于无编辑权限的用户）：

```vue
<TablePro :columns="columns" :editable="hasEditPermission" />
```

`editable=false` 时组件行为：

- **表头不显示编辑图标**：不设置 `col.editable`，vxe-grid 不会渲染编辑态标识
- **点击单元格不进入编辑态**：不传 `editConfig` 给 vxe-grid，即使列配置了 `editRender` 也不会触发编辑（不会渲染禁用态的输入控件，符合"不可见即不可编辑"的权限要求）
- **对象式 `editRender` 的 label 回退仍生效**：`slots.default` 仍按 `editOptions` 显示 label 文本（仅显示，不可编辑）
- **函数式 / 字符串式 `editRender`**：完全不构建 `slots.edit`，`editRender` 仍会被删除以避免 vxe 校验警告
- **`editOptions` / `cellEditProps`**：可正常传递（用于 label 回退显示），不会触发编辑

### 内置自定义编辑器：TextareaPopoverEdit

点击单元格弹出 Popover 文本域面板，适合长文本编辑（备注、描述等）。内置三按钮 + ESC + 蒙版机制：

```js
{
  field: "remark",
  title: "备注",
  minWidth: 200,
  editRender: { name: "TextareaPopoverEdit" },
}
```

**交互行为**：

- 点击单元格 → 弹出 Popover（含列标题 + 文本域 + 三按钮）
- **清除**（link）：清空文本域内容，**不关闭** Popover（可继续输入）
- **取消**（link）：关闭 Popover，不保存修改（不触发 `cell-edit-change`）
- **确定**（link）：关闭 Popover 并保存修改（触发 `cell-edit-change`）
- **ESC 键**：等同「取消」
- **点击外部（蒙版区域）**：不关闭 Popover（透明蒙版带 `vxe-table--ignore-clear` 类拦截 vxe 清除编辑态，仅可通过三按钮或 ESC 关闭）
- 三个按钮均为 link 样式（无边框），顺序：清除 | 取消 | 确定
- Popover 自动避让边界（右放不下显示在左、下放不下显示在上）

**三按钮事件**（携带 `{ row, column, field, value }`）：

```vue
<TablePro
  @textarea-clear="onClear"
  @textarea-cancel="onCancel"
  @textarea-confirm="onConfirm"
/>
```

```js
const onClear = ({ row, field, value }) => { /* 清除按钮：value 为清空后的值（""）*/ };
const onCancel = ({ row, field, value }) => { /* 取消按钮：value 为未保存的当前输入值 */ };
const onConfirm = ({ row, field, value }) => { /* 确定按钮：value 为已保存的新值 */ };
```

---

## 表头过滤（filterType）

列上配置 `filterType` 即自动注入完整过滤配置（`filters` + `filterRender`），无需手写：

| filterType | 面板组件 | data 结构 | 参数 key |
| --- | --- | --- | --- |
| `FilterInput` | 输入框 | `{ value: '' }` | `[field]: '关键字'` |
| `FilterCheckbox` | 多选 + 搜索 | `{ values: [], search: '' }` | `[field]: ['v1', 'v2']` |
| `FilterDateRange` | 日期区间 | `{ values: [start, end] }` | `[startField, endField]` 或 `[field]` 数组 |
| `FilterNumberRange` | 数字区间 | `{ values: [min, max] }` | 同上，`paramMode` 控制呈现 |

### 自定义参数 key

```js
{ field: "role", defParamKey: "roleList", filterType: "FilterCheckbox" }
// 提交参数：{ roleList: ['admin', 'developer'] }
```

### 日期/数字区间参数模式（filterRender.props.paramMode）

| paramMode | 参数呈现 |
| --- | --- |
| `'array'`（默认） | `age: [min, max]` |
| `'split'` | `ageMin: min, ageMax: max` |
| `'both'` | 两种都传 |

日期区间可通过 `filterRender.props.startKey` / `endKey` 自定义字段名（默认 `[field]Start` / `[field]End`）。

### 远程过滤选项

```vue
<TablePro
  :request-filter-api="(params) => getFilterOptionsApi(params)"
  :filter-data-callback="(data) => data"
  :filter-option-keys="{ label: 'name', value: 'code' }"
/>
```

`requestFilterAPI` 接收 `{ field, filters }`，返回 Promise<选项数组>。FilterCheckbox 列打开过滤面板时自动拉取（每次打开都会重新拉取）。`filters` 为**其他** FilterCheckbox 列已确认的勾选值（级联过滤），**不含当前列自身**——选项源按「除自身外」的 facet 语义返回，确保确认过滤后重开面板仍能看到完整选项集合（已选项呈勾选状态）。

#### 自定义过滤选项方法（customFilterMethods）

**未传 `requestFilterAPI` 时**，可以通过 `customFilterMethods` 为 `FilterCheckbox` 面板提供复选选项数据；如果同时传了 `requestFilterAPI`，以 `requestFilterAPI` 为准，`customFilterMethods` 不生效。

直接传函数（适用于所有 FilterCheckbox 列）：

```vue
<TablePro
  :custom-filter-methods="loadCheckboxOptions"
/>
```

```js
const loadCheckboxOptions = async (params) => {
  // params = { field, filters }；分页模式下还会带 keyword / pageNum / pageSize
  return await getCheckboxOptions(params);
};
```

也可以传方法表，按 `field` → `FilterCheckbox` / `checkbox` → `default` 的顺序取第一个可用方法：

```vue
<TablePro
  :custom-filter-methods="{
    role: ({ field, filters }) => getRoleOptions({ field, filters }),
    checkbox: (params) => getDefaultCheckboxOptions(params),
    default: (params) => getFallbackOptions(params),
  }"
/>
```

- 调用参数与 `requestFilterAPI` 完全一致：普通模式 `{ field, filters }`；列配置 `filterRender.props.paged: true` 时追加 `{ keyword, pageNum, pageSize }`。
- 返回结构与 `requestFilterAPI` 一致：选项数组，或分页响应 `{ list / rows / records, total }`。
- 返回数据仍会经过 `filterDataCallback` 与 `filterOptionKeys`（label / value 映射）。
- 仅在 FilterCheckbox 面板打开（或分页搜索）时拉取；`localFilterSort=true` 时与 `requestFilterAPI` 一样不调用，保持静态 options / 本地提取语义。
- 如果对象方法表只配置了某个 `field`（如 `{ role: fn }`），其他 FilterCheckbox 列不会被视为远程模式。

#### 大数据量：分页触底加载 + 搜索联想（按列开启）

列配置 `filterRender.props` 传入 `paged: true` 即对该列启用（仅远程模式生效；`localFilterSort=true` 时不调用接口）：

```js
{
  field: "role",
  title: "角色",
  filterType: "FilterCheckbox",
  filterRender: {
    name: "FilterCheckbox",
    props: {
      paged: true,        // 开启后端分页 + 联想搜索
      pageSize: 20,       // 每页条数，默认 20
      searchDebounce: 300 // 搜索防抖毫秒，默认 300；bottomDistance 可配触底阈值，默认 60px
    },
  },
}
```

- 请求参数：`{ field, filters, keyword, pageNum, pageSize }`（`filters` 同样不含当前列自身）；面板打开拉第 1 页（`keyword: ''`），列表滚到底部自动请求下一页并追加（按 value 去重），直到取满 `total`。
- 搜索框输入走**后端联想**：防抖后以 `{ keyword, pageNum: 1, pageSize }` 重新请求首页（不在前端只过滤已加载页）；快速输入/重开面板时过期响应自动丢弃（请求序号竞态防护）。
- 返回结构（任选其一，`total` 缺省按当前页条数兜底）：`{ list, total }` / `{ rows, total }` / `{ records, total }` / `{ data: [...], total }` / `{ data: { rows, total } }`。
- **渐进兼容**：后端尚未分页时仍可直接返回数组，组件自动按单页处理（不再触底加载）；未配置 `paged` 的列行为与旧版完全一致（一次拉全量 + 前端搜索过滤）。
- 已勾选值独立于已加载选项保存：翻页、联想搜索、面板重开均不丢失；分页模式下吸顶「全选」作用于当前已加载的全部选项（含虚拟窗口外节点）。配合定高虚拟滚动，任意页数下列表 DOM 节点数恒定（约 20~40 个）。

### 过滤相关方法/事件

- 暴露方法：`getFilterParams()`、`getFilterSortState()`、`getFilterState()`、`setFilterState(filters, { force? })`、`resetAllFilter()`（重置全部并同步规范模型 / 查询 / 持久化）、`clearFilter()`（清空并同步规范模型 / 查询 / 持久化）、`resetColumnFilter({ field })`
- 事件：`@filter-confirm`、`@filter-reset`、`@filter-reset-all`、`@reset-filter`、`@update:filters`、`@filter-storage-error`

### 规范过滤模型（v-model:filters / 表单联动）

在原有 `initParam.filters` 默认过滤 / 表头过滤之上，新增与 vxe 内部 `filters[].data` 解耦的「规范过滤模型」，用于**表单 ↔ 表头过滤双向联动**，也可让图表统计复用同一份过滤状态：

```js
// 形如：{ [field]: value }，只包含当前已生效的字段
{
  name: "张",                         // FilterInput → string（trim）
  role: ["admin", "editor"],         // FilterCheckbox → array
  age: [18, 60],                     // FilterNumberRange → [min, max]
  createTime: ["2024-01-01", null],  // FilterDateRange → [start, end]，null 表示该端为空
}
```

```vue
<TablePro
  ref="tableRef"
  v-model:filters="filters"
  :columns="columns"
  :init-param="{ filters: defaultFilters }"
/>
```

```js
// 表单 → 表头：按中文标题映射（表单 label 与列 title 相同，字段名可以不同）
const applyFormToTable = () => {
  filters.value = {
    name: form.keyword?.trim() || undefined, // 空值 / 未出现的字段视为不生效
    role: form.roleList || [],
    age: [form.ageMin ?? null, form.ageMax ?? null],
  };
};
// 表头 → 表单：v-model 或 @update:filters 均可
watch(filters, (next) => {
  form.keyword = next.name ?? "";
  form.roleList = next.role ?? [];
  form.ageMin = next.age?.[0] ?? null;
  form.ageMax = next.age?.[1] ?? null;
}, { deep: true });
```

- 表头确认 / 重置 / 工具栏重置后：`emit('update:filters', 最新完整状态)`（仅生效字段，数组已拷贝）；原有 `filter-confirm` / `filter-reset` / `filter-reset-all` / `reset-filter` 事件与 payload 保持不变。
- 父级修改 `filters`（v-model / prop 深度变化，含数组 `push`、字段新增 / 删除）会写回表头过滤 `data / checked`，同步 `searchParam`，并触发远程重新请求或 `localFilterSort` 本地重算；状态相同不会重复请求。
- `getFilterState()` 读取当前规范状态；`setFilterState(state, { force?: boolean })` 程序化设置并查询；`force: true` 时相同状态也会重新查询。状态为**完整替换**：未出现的字段按不生效（清空）处理；非过滤列字段 / 空值会被忽略。若调用时列配置预取或 vxe 列尚未就绪，状态会先在组件内部排队（只保留最后一次调用），等就绪后再统一应用并触发一次查询，父级无需自行 `nextTick` 或判断实例时机。
- `search(params?)`：可选参数版实例查询。不传参等价原 `search()`；传对象时，普通字段合并进 `searchParam`（可承载任意业务查询参数，未传的旧字段保留），可选的 `filters` 字段按规范过滤模型写回表头并高亮，然后强制发起一次查询（例如 `search({ keyword: 'abc', filters: { name: '张' } })`）。就绪前调用会排队到内部就绪后执行一次；分页 / 排序仍通过 `pageable`、排序交互或 `initParam` 管理。
- 初始优先级：**有效 `filterStorage` 缓存 > 非空 `filters` prop > `initParam.filters` 默认值**。`filters` 为 `{}` 时仍使用 `initParam.filters` 默认值，并把默认状态通过 `update:filters` 同步给父级；`filters` 非空时视为完整初始状态。
- `initParam.filters` 只作为**初始化默认过滤种子**（组件内快照）：父级每次重渲染传入新的 `initParam` 字面量对象，不会重新把默认过滤注入表头，也不会覆盖已清空 / 已从 `filterStorage` 恢复的状态。运行时修改过滤请使用 `v-model:filters` / `setFilterState`；需要恢复默认值请调用 `resetAllFilter` / `resetColumnFilter`。
- 默认过滤的几种配置方式（`initParam.filters` 回填、`v-model:filters` 优先、列自身 `filters` 默认值、空 `initParam.filters` 行为）见 [TableFilterDefaultsDemo.vue](src/views/TableFilterDefaultsDemo.vue)（路由 `/table-filter-defaults`）。
- 中文标题映射由父页面维护（TablePro 不依赖 FormPro）：用 `columns[].title` 与 `formItems[].label` 建立 `title → 表单字段` 映射，再把表单值转换为上述规范值即可。重复标题 / 空标题 / 自定义表头（`headerRender` / `slots.header`）建议显式指定映射。

### 过滤条件持久化（filterStorage）

`filterStorage` 让 TablePro 在首次数据请求前恢复上次的过滤条件，并在过滤条件变化后自动保存：

```vue
<TablePro
  v-model:filters="filters"
  :filter-storage="{
    mode: 'localStorage',       // localStorage | indexedDB | api | custom
    key: 'user-list-filters',   // 默认回退 tableId（都没有时 'default'）；建议按页面 + 用户区分
    version: 1,                 // 结构版本；不一致的缓存会被忽略
    ttl: 0,                     // 过期毫秒，0 表示永久
    debounce: 300,              // 保存防抖毫秒
    loadTimeout: 1500,          // 异步恢复超时毫秒，超时回退默认过滤
  }"
/>
```

- `false` / `null`（默认）关闭；`true` 等价 `{ mode: 'localStorage' }`。与原有列设置 `customStorage` 完全独立，互不影响。
- 存储快照：`{ version, filters, updatedAt }`。加载时 version 不一致、超过 ttl、数据损坏或不存在 → 视为无缓存，回退初始默认值；**空对象 `{}` 是有效缓存**（保留用户“清空过滤”的结果，不会回退默认值）。
- 恢复发生在**首次数据请求之前**：localStorage 同步读取；indexedDB / api 异步等待（`loadTimeout` 超时或失败回退默认值）。有缓存时首屏第一次请求就带缓存过滤条件，不会先发一次无过滤请求；等待异步缓存期间不发起首屏请求。
- 保存时机：表头确认 / 重置、工具栏重置、`setFilterState`、v-model 变更应用过滤后；按 `debounce` 合并保存（只保留最后一次），未确认的表头草稿不保存；组件卸载 / 切换页面时 flush 最后一次修改。
- 保存 / 加载失败 → 发 `filter-storage-error` 事件 `{ action: 'load' | 'save', error, key }`，不影响正常查询。
- `filterStorage` / `tableId` 的配置在组件初始化时解析；运行期需要切换 mode / key 请重新挂载组件（综合示例使用 `:key="storageMode"`）。异步缓存加载期间若父级先修改了 `filters`，以最新的 `filters` 为准，不会被迟到的旧缓存覆盖。
- 内置来源：
  - **localStorage**：key 前缀 `table-pro:filters:` + key。
  - **indexedDB**：可配 `indexedDB: { dbName, storeName, keyPath, version }`；默认 `table-pro-filters` / `filter-state` / `id` / `1`。
  - **api（数据库经接口）**：`api: { loadUrl, saveUrl, loadMethod, saveMethod, params, requestOptions, normalize, serialize, request }`。读取默认 `GET loadUrl`，参数 `{ key, id: key, version, ...params }`，响应支持 `{ version, filters, updatedAt }` 快照或 `{ data: { filters } }` 包络；保存默认 `POST saveUrl`，请求体 `{ key, version, filters, updatedAt, ...params }`；`normalize(res, { key })` 可返回快照或直接过滤状态，`serialize({ key, version, filters, updatedAt })` 可自定义请求体；`request` 可传 axios 实例 / 请求适配器（默认项目 `@/utils/request`）。
  - **custom**：`{ mode: 'custom', load: async ({ key, version }) => filters | snapshot | null, save: async ({ key, version, filters, updatedAt }) => void }`。

### 过滤 / 查询 API 易混淆点

- `setFilterState(state, { force? })` 只处理**规范过滤模型**（`{ field: value }`，按表头过滤列配置识别字段）。未出现在 `state` 的过滤字段按清空处理；非过滤字段（如 `aa: 'xx'`）、非法值和空值会被丢弃，不会合并进 `searchParam`，也不支持 `search` 的 `{ filters: {...} }` 包装。
- `search(params?)` 是通用查询入口：不传参等价原 `search()`；传对象时，`filters` 字段按规范过滤模型写回表头并高亮（`FilterInput` 显示文本、`FilterCheckbox` 勾选对应值），其余字段（如 `aa`）合并进 `searchParam` 随请求发送。不传 `filters` 时保留当前过滤条件。分页 / 排序不从 `search(params)` 解析，仍通过 `pageable`、排序交互或 `initParam` 管理。
- 同值语义：传入过滤状态与当前状态完全一致时，`setFilterState` 默认返回 `false` 且不重复请求；显式写 `setFilterState({ role: ['admin'] }, { force: false })` 与省略 options 等价——状态有变化才应用并查询，同值时跳过。`{ force: true }` 才会同值重查。`search({ filters: ... })` 内部强制触发一次查询。
- 无过滤配置 / 空状态：列上没有过滤配置，或归一化后过滤状态为 `{}` 且与当前一致时，普通 `setFilterState` 不会请求；需要加载普通列表数据时请用 `requestAuto=true` 或 `search()` / `search(params)`。
- 就绪等待：列配置异步预取（`customLoadMethod`）或 vxe 列尚未初始化时，`setFilterState` 与 `search` 都会在组件内部排队（过滤状态只保留最后一次，普通查询参数合并保留），就绪后统一应用并只请求一次，父级无需自行 `nextTick` / 判断实例时机。
- `requestAuto=false` 只关闭自动首屏请求，不阻止显式调用 `setFilterState` / `search`；仅传入初始 `filters` prop 且不调用实例方法 / 不产生后续变更时不会自动请求。
- `applyFilterState` 这个 `setFilterState` 的同义别名已删除，只保留 `setFilterState`。

### 静态模式本地过滤（requestApi 未传时）

未传 `requestApi`（静态数据模式）时无后端参与，组件会对传入 vxe-grid 的 `data` **全量数据**在本地执行过滤后再下发：

- `FilterInput`：字段值包含关键字（忽略大小写）；关键字为空时放行全部
- `FilterCheckbox`：字段值命中任一选中值（String 宽松比较，兼容数字/字符串混合类型）；未选中任何值时放行全部
- `FilterDateRange`：`[start, end]` 日期区间；仅一端有值时只约束该端；纯日期字符串（`YYYY-MM-DD`，无时间部分）的端点按**整天**处理（start 当天 00:00 起 / end 当天末尾止）；无法解析为日期的字段值视为不匹配
- `FilterNumberRange`：`[min, max]` 数值区间；仅一端有值时只约束该端；空值 / 非数值字段值视为不匹配（避免 `Number(null)=0` 误判）
- 同列多个已确认过滤选项之间为「或」，不同列之间为「且」；过滤后分页 `total` 自动同步为过滤结果行数
- 静态模式下 `FilterCheckbox` 的选项来源：优先取 `filterRender.props.options`（与远程模式不同：不会调用 `requestFilterAPI`）；未配置 options 时自动从全量数据**提取去重值，并在 label 前缀该取值的行数**（如 `(7)产品部`）——计数按「应用其他列过滤后」的剩余行统计，与面板数据口径一致，数字/字符串同值按 String 归并累加

```vue
<TablePro
  :columns="columns"
  :data="data"
  :pagination="true"
  :pager-config="{ pageSizes: [10, 20, 50] }"
  :init-param="{ sortField: 'createTime', sortOrder: 'desc' }"
  height="auto"
  style="height: 480px"
/>
```

> 实现位于 [src/components/tablePro/utils/localFilterSort.js](src/components/tablePro/utils/localFilterSort.js)，由 `localProcessedData` computed 驱动；过滤/排序状态在「确认」「重置」等事件上下文中收集，避免 computed 直接读取 vxe 内部状态造成响应式循环。

---

## 排序（sortConfig）

默认配置：`{ remote: true, multiple: false, trigger: 'button', chronological: true }`。

### 静态模式本地排序

未传 `requestApi` 时，组件对全量数据本地排序：

- **多字段排序优先级**：按 vxe `getSortColumns()` 返回顺序依次比较；组件默认向 vxe 传入 `chronological: true`，因此该顺序即用户点击列头的先后顺序（需要按列声明顺序时显式传 `sortConfig.chronological: false`）；是否允许多字段排序由 `sortConfig.multiple` 决定
- **比较规则优先级**：两端均可转为数字 → 按数值比较；否则均可解析为日期 → 按时间戳比较；否则按字符串比较
- **空值处理**：空值（`null` / `undefined` / `''`）**恒排在最后**，不随 `asc` / `desc` 翻转
- **稳定排序**：使用 `Array.prototype.sort`（现代引擎稳定排序），比较相等的行保持原顺序
- **与过滤的组合**：先执行过滤、后对过滤结果排序（`localProcessedData` 单次 computed 完成）
- **分页与排序**：静态分页下排序后自动重置到第一页（远程模式由 `search()` 重置），避免停留在旧页码看到排序结果的中间片段
- **`sortConfig.remote: false`** 时排序交给 vxe 原生处理，本地仅做过滤
- **与 `initParam` 默认排序的关系**：清除用户新增的排序后，`initParam` 预设的默认排序（如 `sortField: 'createTime', sortOrder: 'desc'`）会重新生效
- 排序激活态（`.sort--active`）由 vxe 管理，多字段排序时多列可同时显示激活态

### 远程排序参数定制（sortParamConfig）

```js
// 默认（非合并模式）
:sort-param-config="{}"
// 单字段：params.sortField='createTime'  params.sortOrder='desc'
// 多字段：params.sortField='a,b'         params.sortOrder='asc,desc'

// 合并模式
:sort-param-config="{
  combined: true,
  combinedKey: 'orderBy',
  combinedSeparator: ' ',          // 字段与方向之间
  combinedMultiSeparator: ','     // 多字段项之间
}"
// 单字段：params.orderBy='createTime desc'
// 多字段：params.orderBy='createTime desc,username asc'
```

### 默认排序（initParam）

```js
const initParam = ref({
  sortField: "createTime",
  sortOrder: "desc",
});
```

---

## 选择（单选 / 多选）

列配置 `{ type: 'checkbox' }` 或 `{ type: 'radio' }` 即可启用。`rowConfig.keyField` 默认为 `'id'`，用于行唯一标识。

### 选择 key 定制（selectionKey）

`selectedListIds` / `selectedId` 默认按 `rowConfig.keyField` 提取。若需按其他字段收集（如业务主键是 `account` 而非 `id`），通过 `selectionKey` 覆盖：

```vue
<!-- 默认：按 rowConfig.keyField（"id"）收集 -->
<TablePro :columns="columns" />

<!-- 自定义：按 account 字段收集 -->
<TablePro :columns="columns" selection-key="account" />
```

优先级：`selectionKey` > `rowConfig.keyField` > `'id'`。响应式：prop 变化后 `selectedListIds` / `selectedId` 自动重新计算。

通过 `ref` 暴露的 `useSelection` 收集结果：

```js
const tableProRef = ref();

// 多选
tableProRef.value.selectedList;        // 选中行数组
tableProRef.value.selectedListIds;    // 选中 id 数组（按 selectionKey 或 rowConfig.keyField 提取）
tableProRef.value.isSelected;         // 当前是否有选中行（boolean）
tableProRef.value.clearSelection();   // 清空选择

// 单选
tableProRef.value.selectedRow;        // 选中行
tableProRef.value.selectedId;         // 选中 id
```

事件：`@checkbox-change`、`@checkbox-all`、`@radio-change`。

---

## 工具栏

| prop | 默认 | 说明 |
| --- | --- | --- |
| `showToolbar` | `true` | 是否显示工具栏 |
| `showRefresh` | `true` | 内置刷新按钮 |
| `showColumnSetting` | `true` | 列个性化设置按钮（拖拽排序 / 固定 / 显示隐藏） |
| `showExport` | `true` | 导出 CSV 按钮 |
| `showSearch` | `true` | 工具栏右侧搜索框 |
| `showDensity` | `true` | 密度切换 |
| `showResetFilter` | `true` | 重置所有过滤条件按钮 |
| `customStorage` | `false` | 是否记忆列状态到 localStorage（需配合 `tableId`） |
| `toolbarConfig` | `{}` | 额外 vxe toolbar 配置（与默认合并） |
| `customConfig` | `{}` | 额外 vxe custom 配置 |
| `columnDragConfig` | `{}` | 额外 vxe columnDragConfig（默认已开 `isPeerDrag`，配合内置 `customConfig.immediate` 支持面板内同级拖拽排序，含分组子列） |
| `customSaveMethod` | `null` | 列设置保存方法（防抖落库），参数 `{ $table, id, type, storeData }` |
| `customSaveDebounce` | `500` | 保存防抖毫秒；`0` 表示每次变更立即保存 |
| `customLoadMethod` | `null` | 列配置预取方法 `async ({ id }) => storeData \| null`（IndexedDB / 接口），配置就绪后才挂载表格，避免列闪动 |
| `customLoadTimeout` | `1000` | 预取超时毫秒；超时按默认列渲染，迟到结果不再套用 |
| `customStoreMode` | `'localStorage'` | 列配置存储来源：`localStorage`（vxe 内置记忆）/ `indexedDB`（组件内置读写 + 预取）/ `api`（按 `customApiConfig` 请求接口）/ `custom`（父级 load/save 方法） |
| `customIndexedDbConfig` | `{}` | 内置 IndexedDB 模式的库配置 `{ dbName, storeName, keyPath, version }`，默认 `table-pro` / `column-config` / `id` / `1` |
| `customApiConfig` | `{}` | 内置接口模式配置 `{ loadUrl, saveUrl, loadMethod, saveMethod, params, requestOptions, normalize, serialize, request }` |

事件：`@refresh`、`@export`、`@search`、`@density-change`、`@toolbar-button-click`、`@custom-store-error`（列配置落库失败，携带 `{ error, params }`）。

### 列设置落库（防抖保存）

列设置面板默认 `immediate: true`，拖拽排序 / 显隐 / 固定等改动会实时预览。若需要把列配置保存到数据库，通过 `customSaveMethod` 传入保存方法，组件内部会自动合并连续变更（默认 500ms），避免每次拖拽都发一次请求。

> 存储后端是 IndexedDB 或常规 REST 接口时，优先用内置模式（`customStoreMode="indexedDB"` / `custom-store-mode="api"` + `customApiConfig`），无需手写下面的保存方法，详见「列配置预取」一节。

```vue
<TablePro
  :columns="columns"
  table-id="userTable"
  :custom-save-method="saveColumnConfig"
  :custom-save-debounce="500"
/>
```

```js
const saveColumnConfig = async ({ id, type, storeData }) => {
  // storeData 与 vxe getCustomStoreData() 一致：
  // { sortData, visibleData, fixedData, resizableData, ... }
  await api.saveColumnConfig({ tableId: id, type, storeData });
};
```

- 防抖窗口内只保留最后一次变更（`storeData` 是全量快照）。
- 列设置面板关闭（`custom-close`）和组件卸载时会立即 flush，避免最后一次改动丢失。
- 若已通过 `customConfig.updateStore` 传入保存方法，同样会被防抖包装；与 `customSaveMethod` 同时存在时优先 `customSaveMethod`。
- `customSaveDebounce=0` 可关闭防抖，恢复每次变更立即调用。
- 使用 `customSaveMethod` 时必须传 `tableId`（vxe `updateStore` 参数的 `id` 来源）。
- 开启 `customStorage` 或 `customSaveMethod` 时，分组列（含 `children`）也必须设置唯一 `field`，vxe 以其作为列状态键，否则会告警并可能导致状态错乱。
- 从接口恢复时使用 vxe-grid 原生的 `setCustomStoreData`，且必须在表格 `ready` 之后调用：

```js
const tableProRef = ref();

const restoreColumnConfig = async () => {
  const { storeData } = await api.getColumnConfig({ tableId: "userTable" });
  // 恢复列顺序 / 显隐 / 固定 / 列宽（含分组子列顺序）
  await tableProRef.value?.gridRef?.setCustomStoreData(storeData);
};
```

```vue
<TablePro ref="tableProRef" table-id="userTable" @ready="restoreColumnConfig" />
```

完整示例见 [src/views/TableCustomPersistDemo.vue](src/views/TableCustomPersistDemo.vue)。

### 列配置预取（IndexedDB / 接口，避免列闪动）

`customStorage` 走 vxe 内置的 localStorage，同步读取所以不会闪；但配置量大或需要换成 IndexedDB / 后端接口时，异步加载会出现「先渲染默认列 → 再跳成已存配置」。组件内置模式把这层时序收进内部（`customLoadMethod` 是自定义兜底，时序完全一致）：

1. 表格首次渲染前就发起配置加载（父级的列表请求可与之并行）；
2. 加载完成前不挂载表格，用骨架屏承接等待（可通过 `#customLoading` 插槽自定义）；
3. 加载完成后挂载表格，通过 vxe 的 `restoreStore` 钩子在**列初始化阶段**套用快照——首帧即为已存配置，不存在「默认列 → 已存配置」的跳变；
4. 超时（`customLoadTimeout`，默认 1000ms）或抛错时按默认列渲染，不会卡住表格；
5. 需要重新拉取时调用 `reloadCustomStore()`，此时表格已初始化，改用 `setCustomStoreData` 直接套用。

内置模式只需一个属性即可完成（见下方「内置存储模式」「接口模式」）；需要完全自定义时再手写方法（见「自定义实现」）。

#### 内置存储模式（`customStoreMode`）

`customStoreMode` 决定读取来源与写入目标，默认 `localStorage`，行为与旧版一致：

```vue
<!-- IndexedDB：读写与预取时序都在组件内部 -->
<TablePro table-id="userTable" custom-store-mode="indexedDB" :columns="columns" :data="tableData" />
```

| 取值 | 读取来源 | 写入目标 |
| --- | --- | --- |
| `localStorage`（默认） | vxe 内置 localStorage（`customStorage` 开启时） | vxe 内置 localStorage |
| `indexedDB` | 组件内置 IndexedDB（渲染前预取，`restoreStore` 套用） | 组件内置 IndexedDB（防抖写回） |
| `api` | 组件按 `customApiConfig` 请求接口（渲染前预取） | 组件按 `customApiConfig` 提交接口（防抖） |
| `custom` | 父级 `customLoadMethod` | 父级 `customSaveMethod` / `customConfig.updateStore` |

- 优先级：显式 `customLoadMethod` > 显式 `customStoreMode` > `customApiConfig.loadUrl` 自动识别为 `api`；`customSaveMethod` 始终优先于内置读写。
- IndexedDB 默认库 `table-pro` / 仓库 `column-config`（主键 `id`），首次使用自动建库；接入已有库时传 `:custom-indexed-db-config="{ dbName: 'my-app', storeName: 'column-config' }"`。
- 记录结构为 `{ id: tableId, type, storeData, savedAt }`，与 `reloadCustomStore()` 兼容；环境不支持 `indexedDB`（SSR / 隐私模式）时静默降级为默认列，不会阻塞或报错。

#### 接口模式（声明式 `customApiConfig`）

只描述地址与字段映射，请求发送、响应归一化、防抖落库、关闭 / 卸载 flush 全部由组件完成：

```vue
<TablePro
  table-id="userTable"
  custom-store-mode="api"
  :custom-api-config="{
    loadUrl: '/table/column-config',
    saveUrl: '/table/column-config',
    params: { scope: 'user-table' },
  }"
  :columns="columns"
  :data="tableData"
/>
```

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `loadUrl` | - | 读取地址；缺省则不预取 |
| `saveUrl` | - | 保存地址；缺省则不落库 |
| `loadMethod` / `saveMethod` | `get` / `post` | 请求方法（读取支持 `get` / `post`，保存支持 `post` / `put`） |
| `params` | `{}` | 读取附加参数，与 `{ id: tableId }` 合并 |
| `requestOptions` | - | 透传请求器 options（headers 等） |
| `normalize` | 内置 | `(res, { id }) => storeData \| null`，默认兼容 `{ storeData }` / `{ data: { storeData } }` / 直接返回快照 |
| `serialize` | 内置 | `({ id, type, storeData }) => body`，默认请求体为 `{ id, type, storeData }` |
| `request` | `@/utils/request` | 自定义请求器：可直接传 axios 实例（自动识别，GET 以 `{ params }` 传参）或 `{ get, post, put }` 适配器 |

返回 `null` / 空响应 / 请求失败 / 超时，一律按默认列渲染，不会卡住表格；落库仍走 `customSaveDebounce` 防抖。保存失败（接口 reject 或方法抛错）不会产生未处理拒绝，统一抛 `@custom-store-error` 事件：

```vue
<TablePro @custom-store-error="({ error, params }) => ElMessage.error('列配置保存失败')" />
```

#### 自定义实现（`customLoadMethod` / `customSaveMethod`）

内置模式覆盖不了时（配置需加密、走 GraphQL、多种存储组合等）再回退到手写方法：

```vue
<TablePro
  table-id="userTable"
  :columns="columns"
  :data="tableData"
  :custom-load-method="loadColumnConfig"
  :custom-save-method="saveColumnConfig"
  :custom-load-timeout="1000"
/>
```

```js
// 读：IndexedDB / 接口均可，只需返回 storeData
const loadColumnConfig = async ({ id }) => {
  const record = await idbGet("column-config", id);
  return record?.storeData || null;
};

// 写：沿用 customSaveMethod（已内置防抖与关闭 / 卸载 flush）
const saveColumnConfig = async ({ id, type, storeData }) => {
  await idbPut("column-config", { id, type, storeData });
};

// 需要重新拉取时（切换用户 / 恢复默认后）调用实例方法
await tableProRef.value?.reloadCustomStore();
```

#### 自定义存储示例：原生 IndexedDB

不依赖额外库，用原生 `indexedDB` 即可（真实项目可换成封装库，或用 axios 请求后端）：

```js
const DB_NAME = "my-app";
const DB_STORE = "column-config";

const openDB = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const runIdb = async (mode, handler) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const req = handler(tx.objectStore(DB_STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
};

// 读：返回 storeData 即完成恢复；返回 null 表示无已存配置（按默认列渲染）
const loadColumnConfig = async ({ id }) => {
  const record = await runIdb("readonly", (store) => store.get(id));
  return record?.storeData || null;
};

// 写：{ $table, id, type, storeData } 由组件防抖后传入
const saveColumnConfig = async ({ id, type, storeData }) => {
  await runIdb("readwrite", (store) =>
    store.put({ id, type, storeData, savedAt: Date.now() }),
  );
};
```

后期换存储后端时，优先改用内置模式（`customStoreMode="indexedDB"` / `customStoreMode="api"`），这类手写适配层可以整段删除；只有内置模式覆盖不了时才保留自定义写法。

#### 与「ready 后手动恢复」写法的区别

| 写法 | 时机 | 是否闪动 |
| --- | --- | --- |
| 内置模式 / `customLoadMethod`（推荐） | 配置就绪后才挂载表格，`restoreStore` 在列初始化阶段套用 | 无（首帧即已存配置） |
| `@ready="restore"` + `gridRef.setCustomStoreData()` | 表格先渲染默认列，ready 后再套用 | 有，能明显看到列跳变 |

注意不要在 `@ready` 或 `onMounted` 里提前调用 `setCustomStoreData()`：vxe 的列初始化尚未完成时调用会把列状态清空，随后被初始化覆盖，表现为「配置没生效」。

#### 注意事项

- 与 `customStorage` 的关系：配置了 `customLoadMethod` 后，恢复只走预取结果（vxe `restoreStore` 钩子），localStorage 里已有的数据不参与恢复。组件会把 vxe 的 `storage` 置为开启（vxe 仅在 `storage` 为真时才会调用 `restoreStore`），因此**未提供 `customSaveMethod` 时，列变更仍会写入 localStorage** 作为本地兜底。
- 只做预取、不做落库也可以（不传 `customSaveMethod`），此时外部存储不会被写入。
- `customLoadMethod` 与 `customSaveMethod` 都依赖 `tableId`；使用时应保证每个表格 `tableId` 唯一（也可按用户 / 版本拼接，如 `userTable@u1@v2`，实现配置隔离与版本升级）。
- 预取等待只在首屏发生一次；表格进入交互后没有任何额外开销（后续变更仍走 `customSaveDebounce` 防抖）。
- 超时 / 抛错一律回退默认列，不会出现「表格不渲染」；如需更长的接口等待时间，调大 `customLoadTimeout`。
- 多表格页面建议在页面层并行发起配置请求（或批量拉取一次），避免串行叠加等待。
- 分组列（含 `children`）必须设置唯一 `field`，与 `customStorage` 的要求一致（vxe 以 `field` 作为列状态键）。
- `customStoreMode="indexedDB"` 模式下无需 `customStorage`，写回只走 IndexedDB（vxe 不会写入 localStorage）；同时传入 `customLoadMethod` 时按 `custom` 处理。
- `customStoreMode="api"` 模式下请求默认走 `@/utils/request`（带 baseURL / token / 错误提示），也可直接传 axios 实例（自动识别 GET 参数与响应解包）；只需覆盖 `normalize` / `serialize` 适配字段差异。
- 完整示例见 [src/views/TableCustomPersistDemo.vue](src/views/TableCustomPersistDemo.vue)（接口模式 + 内置 IndexedDB 模式；接口 mock 见 [src/mock/modules/tableConfig.js](src/mock/modules/tableConfig.js)）。

---

## 插槽

### vxe-grid 顶层 / 表格级插槽透传

以下 vxe-grid 具名插槽在 TablePro 中**原样透传**（作用域 `scope` 也原样转发）；父级传入后即可直接使用 vxe-grid 对应插槽能力：

| 插槽 | vxe-grid 用途 |
| --- | --- |
| `form` | 顶部表单区域（传入后替代 `formConfig` 渲染） |
| `toolbar` | 顶部工具栏区域（传入后替代内置 `toolbarConfig` 工具栏） |
| `top` / `bottom` | 表格上方 / 下方区域 |
| `left` / `right` | 表格左侧 / 右侧区域 |
| `asideLeft` / `aside-left` | 布局侧栏（左） |
| `asideRight` / `aside-right` | 布局侧栏（右） |
| `loading` | 表格加载态插槽 |
| `tooltip` | 表格 tooltip 插槽 |
| `rowDragIcon` / `row-drag-icon` | 行拖拽图标 |
| `columnDragIcon` / `column-drag-icon` | 列拖拽图标 |
| `headerTooltip` / `header-tooltip` | 表头 tooltip |
| `footerTooltip` / `footer-tooltip` | 表尾 tooltip |
| `empty` | 空态；传入时覆盖 TablePro 内置空态，未传入时仍渲染内置「暂无数据 / 返回第 N 页」内容 |
| `pager` | 已由 TablePro 内置分页组件使用（开启 `pagination` 时渲染），不对外重复透传 |

```vue
<TablePro :columns="columns" :data="rows">
  <template #top>
    <div class="table-top-tip">顶部说明</div>
  </template>

  <template #bottom>
    <div class="table-bottom-summary">底部汇总</div>
  </template>

  <template #empty>
    <el-empty description="还没有数据" />
  </template>
</TablePro>
```

- 只有父级实际传入的插槽才会转发给 vxe-grid；未传入时不会创建同名插槽，vxe-grid 默认行为保持不变。
- camelCase 与 kebab-case 别名（如 `rowDragIcon` / `row-drag-icon`）都支持，按父级传入的名称原样转发。
- `empty` 是唯一带内部兜底的插槽：父级不传时仍保留 TablePro 的内置空态，包括「当前页暂无数据，未保存新增行在第 N 页」与返回按钮。

### 工具栏插槽

| 插槽 | 对应 `toolbarConfig.slots` | 说明 |
| --- | --- | --- |
| `toolbarButtons` | `buttons` | 按钮区；scope 额外附带 `isSelected` / `selectedList` / `selectedRow` / 选中绑定值 / `clearSelection` 等选中上下文 |
| `toolbarToolSuffix` | `toolSuffix` | 工具栏右侧自定义内容；之后仍会渲染内置「重置过滤」「文本换行」按钮 |
| `toolbarButtonPrefix` | `buttonPrefix` | 按钮区前缀（父级传入时自动映射） |
| `toolbarButtonSuffix` | `buttonSuffix` | 按钮区后缀（父级传入时自动映射） |
| `toolbarTools` | `tools` | 右侧工具按钮区（父级传入时自动映射） |
| `toolbarToolPrefix` | `toolPrefix` | 工具区前缀（父级传入时自动映射） |

```vue
<template #toolbarButtons="{ selectedList, clearSelection }">
  <el-button type="primary">批量操作</el-button>
</template>

<template #toolbarToolSuffix>
  <!-- 工具栏右侧自定义内容 -->
</template>

<template #toolbarButtonPrefix>
  <!-- 按钮区前缀 -->
</template>

<template #toolbarButtonSuffix>
  <!-- 按钮区后缀 -->
</template>

<template #toolbarTools>
  <!-- 右侧工具按钮区 -->
</template>

<template #toolbarToolPrefix>
  <!-- 工具区前缀 -->
</template>
```

`toolbarButtons` / `toolbarToolSuffix` 始终存在，其余 4 个子插槽仅在父级提供时自动映射，子插槽的 `scope`（`{ buttons, tools, $grid, $gantt, $table }`，按钮/工具区按位置携带对应字段）原样转发。

> 命名说明：上表 6 个 `toolbarXxx` 是 TablePro 的对外插槽名，**不是 vxe-grid 原生插槽名**。组件内部通过 `toolbarConfig.slots` 将它们映射给 vxe-grid；其中 `toolbarButtons` / `toolbarToolSuffix` 是带扩展逻辑的包装插槽（分别注入选中上下文、在末尾追加内置「换行 / 重置过滤」按钮），其余 4 个为纯透传。

`toolbarConfig.slots` 中显式配置的映射优先，例如把工具区改为自定义插槽名：

```vue
<TablePro :toolbar-config="{ slots: { tools: 'myTools' } }">
  <template #myTools>
    <el-button>自定义工具</el-button>
  </template>
</TablePro>
```

边界说明：

- `buttons` 始终由 TablePro 接管为 `toolbarButtons`（自定义按钮请使用 `#toolbarButtons` 插槽）；其余 `toolbarConfig.slots` 中字符串引用的父级具名插槽也会一并透传。
- 默认情况下 `toolSuffix` 指向 `toolbarToolSuffix` 包装插槽。若父级显式配置 `toolbarConfig.slots.toolSuffix`，则按其配置接管整个右侧尾部，`#toolbarToolSuffix` 包装插槽不再参与渲染，内置「换行 / 重置过滤」按钮也不会渲染，需要由父级自行提供该区域内容。
- 使用 `#toolbar` 插槽整体替换工具栏时，TablePro 内置工具栏（含以上子插槽映射与内置按钮）都不生效。

### 单元格 / 表头插槽（具名）

约定前缀：`cell_` / `edit_` / `header_`，自动透传到对应列：

```vue
<TablePro :columns="columns">
  <!-- 对应 columns[i].render: 'cell_phone' 或列 field 为 phone -->
  <template #cell_phone="{ row }">
    <el-tag>{{ row.phone }}</el-tag>
  </template>

  <!-- 对应 columns[i].editRender: 'edit_email' -->
  <template #edit_email="{ row }">
    <el-input v-model="row.email" />
  </template>

  <!-- 对应 columns[i].headerRender: 'header_phone' -->
  <template #header_phone="{ column }">
    <span style="color: var(--el-color-primary)">{{ column.title }}</span>
  </template>
</TablePro>
```

也可在列配置中直接写 `render: 'cell_role'`（字符串引用外部具名插槽名）。

### 列配置预取骨架屏（`customLoading`）

配置 `customLoadMethod` 后，配置加载完成前表格不挂载，此时渲染骨架屏，可通过 `#customLoading` 替换默认骨架：

```vue
<TablePro :columns="columns" :data="rows" :custom-load-method="loadColumnConfig">
  <template #customLoading>
    <el-skeleton :rows="6" animated />
  </template>
</TablePro>
```

不传该插槽时使用内置的 8 行流光骨架（高度随表格容器自适应）。

---

## 暴露方法（defineExpose）

通过 `ref` 调用：

| 方法 | 说明 |
| --- | --- |
| `gridRef` | vxe-grid 实例（直接调用 vxe 原生方法） |
| `getFullData()` | 获取当前已装载数据，并保证 alwaysEdit 输入已落盘；静态本地分页时仅包含当前页 |
| `getAllData()` | 静态模式返回本地过滤/排序后的完整正式数据、排除当前已删除正式行，并合并所有页登记的临时新增行；远程模式仅返回当前已加载页 |
| `trimCellValues(rows)` | 纯函数：传入新增/编辑行合并后的数组，递归去除普通对象及数组内字符串的首尾空格并返回新数组；不修改原数据，不读取或改变 Grid 状态，非数组入参返回 `[]` |
| `insertRow(record)` / `insertRowAt(records, target)` | 新增临时行并登记所属页，跨页或数据重载后按原位置恢复 |
| `removeRows(rows)` | 移除行并同步注销临时行登记 |
| `getChangeState()` | 获取 `{ changed, insertRecords, removeRecords, updateRecords }`，其中临时新增行包含所有已登记页面 |
| `markSaved()` | 保存成功后调用：清空临时行登记及变更状态，以当前数据重建干净基线 |
| `revertChanges()` | 取消变更：还原最近一次干净基线并丢弃临时新增行 |
| `flushAlwaysEdit()` | 强制写回常驻编辑器尚未落盘的输入 |
| `cellChanged` | 只读变更状态，等价于 `v-model:cellChanged` |
| `reloadCustomStore()` | 配合 `customLoadMethod` / `customStoreMode`：重新预取列配置并套用（切换用户 / 恢复默认后调用） |
| `updateColumnConfig(patch)` | 运行时修改列配置：支持单个补丁或批量数组，按 `field` / `path` / `title` 定位，递归命中分组子列（详见下文） |
| `customStoreReady` | 只读状态：列配置是否已就绪（`false` 时表格尚未挂载、显示骨架屏） |
| `getCheckboxRecords()` | 多选选中行 |
| `getRadioRecord()` | 单选选中行 |
| `setCheckboxRow(rows, checked)` | 设置多选 |
| `clearCheckboxRow()` / `clearRadioRow()` | 清空选择 |
| `clearSelection()` | 清空单选 + 多选 |
| `scrollTo(x, y)` / `scrollToRow(row)` / `scrollToColumn(col)` | 滚动定位 |
| `clearSort()` / `clearFilter()` | 清空排序 / 过滤 |
| `exportData(opts)` | 导出 |
| `resetAllFilter()` / `resetColumnFilter({ field })` | 重置过滤 |
| `getFilterParams()` | 当前过滤扁平参数（不含排序） |
| `getFilterSortState()` | 当前「过滤 + 排序」组合状态 |
| `currentPager` | 当前分页配置（computed） |
| `getTableList()` / `search(params?)` / `reset()` | 远程模式数据请求（useTable）；`search` 可选传入普通查询参数与 `filters`（详见「规范过滤模型」） |
| `tableData` / `pageable` / `searchParam` | 远程模式响应式状态 |

### 运行时修改列配置（updateColumnConfig）

无需改动父级 `columns`，可直接通过实例方法修改已渲染的列配置，支持单个 / 批量，并能按 `path` 深入分组子列：

```js
// 单个：按 field 修改
tableProRef.value.updateColumnConfig({
  field: "name",
  title: "姓名（必填）",
  width: 140,
  headerPrefixTip: "来自实例方法的提示",
});

// 批量：数组按顺序叠加，同一列后者覆盖前者
tableProRef.value.updateColumnConfig([
  { field: "remark", title: "备注（批量）", width: 220 },
  { field: "name", width: 120 },
]);

// 深层：path 用从根到目标列的 title / field 序列定位分组子列
tableProRef.value.updateColumnConfig({
  path: ["基本信息", "角色"],
  width: 130,
  headerSuffixTip: "path 定位分组子列",
});

// 分组父列：既无 path 也无 field 时按 title 定位
tableProRef.value.updateColumnConfig({ title: "基本信息", headerPrefixTip: "分组说明" });

// 删除某项配置：值传 undefined
tableProRef.value.updateColumnConfig({ field: "name", headerPrefixTip: undefined });
```

- 返回本次应用的补丁条数（无效补丁不计入）；补丁与 `props.columns` 一起参与列构建，列重载后即时生效；
- 普通对象**深合并**（`params` / `slots` / `headerPrefix` 等只覆盖声明的键），数组与函数整体替换；
- 不修改父级 `columns` 与原始列对象：只在命中分支上拷贝，未命中列引用不变；
- 补丁按调用顺序累积，同一列多次修改以后一次为准；父级 `columns` 更新后补丁仍叠加在其上。

### 临时新增行与静态分页保存

静态本地分页下，`getFullData()` 只能读取当前已装载页。保存所有正式数据及其他页的临时新增行时，应先调用 `getAllData()`，再执行 `markSaved()`，最后将全量数据写回父组件的 `data`：

```js
const onSave = async () => {
  // 1. 必须在 markSaved 前读取，此时包含所有页的临时新增行
  const fullData = tableProRef.value
    .getAllData()
    .map((row) => ({ ...row }));

  // 2. 清空临时行登记、vxe 变更记录及 cellChanged，并重建干净基线
  await tableProRef.value.markSaved();

  // 3. 将新增行转换为正式数据，避免换页或刷新后丢失
  data.value = fullData;
};
```

注意事项：

- **保存会清空临时状态，不会删除新增行数据**。上述流程将新增行合并进 `data`，使其成为正式数据；若要放弃新增及其他变更，应使用 `revertChanges()`。
- 不要先替换 `data` 再调用 `markSaved()`，否则数据重载时可能先恢复旧临时行。仅修改一个未通过 `v-model:cellChanged` 绑定的布尔值也不会执行保存收尾，建议显式调用并等待 `markSaved()`。
- 临时行跨页登记只对组件暴露的 `insertRow()`、`insertRowAt()`、`removeRows()` 生效；直接调用 `gridRef.insert()`、`gridRef.insertAt()` 或 `gridRef.remove()` 不会维护该登记。
- 远程模式的 `getAllData()` 不代表服务端全量数据，只能返回当前已加载页；未加载页仍需通过远程接口获取。

#### 二次确认后临时行无法删除的定位步骤

[TableTempRowPaginationDemo.vue](src/views/TableTempRowPaginationDemo.vue) 的远程表格删除操作已加入 `[远程删除]` 调试日志，可按以下步骤定位：

1. 打开浏览器控制台，新增一条临时行并勾选，然后点击「删除勾选行」。
2. 查看 **确认前选中行**：确认删除前已经取得正确的行数据及主键；此处使用行数据快照，避免控制台中的引用对象随后被修改而干扰判断。
3. 点击「确认删除」，查看 **确认后状态**：
   - `selectedRows` 为空：弹窗等待期间数据刷新或选区被清空，检查 `useTable` 请求、分页、过滤及数据监听逻辑。
   - `rowExists` 包含 `false`：确认前保存的行引用已不在 Grid 当前数据中，检查 `loadData`、深拷贝和临时行恢复逻辑。
   - `rowKeys` 包含空值，或确认前后主键变化：检查临时行主键生成、`rowConfig.keyField` 及接口数据转换；临时行必须具有稳定且唯一的行键。
4. 查看 **实际删除结果**：
   - `count` 为 `0`：vxe 没有匹配到删除行，结合 `rowExists` 和 `rowKeys` 检查行引用或行键。
   - `count` 正常但行随后重新出现：删除后临时行登记可能未正确注销，检查 `removeRows()` 是否经过组件封装，以及 `unregisterTempRows`、`restoreTempRows` 的执行情况。
5. 点击「取消」或关闭弹窗时不应执行删除，也不应出现「实际删除结果」日志。

迁移组件时，若只有加入二次确认后出现问题，应重点比较迁移项目的 `useTable`、`renderData` 数据替换时机、临时行主键处理及 `removeRows()` 实现。`removeRows()` 和 `clearCheckboxRow()` 均返回 Promise 时，应按顺序 `await`，避免后续操作提前执行。定位完成后可移除演示中的调试日志。

完整示例见 [src/views/TableTempRowPaginationDemo.vue](src/views/TableTempRowPaginationDemo.vue)。

---

## Props 速查

| prop | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `columns` | Array | `[]` | 列配置 |
| `data` | Array | `[]` | 静态数据 |
| `height` | String \| Number | `'auto'` | 表格高度 |
| `stripe` | Boolean | `true` | 斑马纹 |
| `border` | Boolean \| String | `true` | 边框 |
| `round` | Boolean | `false` | 圆角 |
| `tableId` | String | `''` | 列状态记忆隔离（开启 customStorage 必填） |
| `rowConfig` | Object | `{ keyField: 'id' }` | 行配置 |
| `checkboxConfig` / `radioConfig` | Object | `{}` | 多选 / 单选配置 |
| `selectionKey` | String | `''` | 收集复选数据所使用的 key；未传时回退到 `rowConfig.keyField`（响应式） |
| `sortConfig` | Object | `{ remote: true, multiple: false, trigger: 'button' }` | 排序配置 |
| `sortParamConfig` | Object | `{}` | 排序参数 key 定制 |
| `filterConfig` | Object | `{ remote: true, transfer: true }` | 过滤配置 |
| `treeConfig` / `expandConfig` / `columnConfig` | Object | `{}` | 树 / 展开 / 列配置 |
| `editConfig` | Object | `{ trigger: 'click', mode: 'cell', showStatus: true, keepSource: true }` | 编辑配置 |
| `editable` | Boolean | `true` | 全局可编辑开关（权限控制），`false` 时所有列不可编辑：表头无编辑图标、点击不进入编辑态（详见下文） |
| `pagination` | Boolean | `true` | 是否显示分页 |
| `pagerConfig` | Object | `{ currentPage: 1, pageSize: 10, total: 0 }` | 分页配置（v-model:pagerConfig） |
| `defaultColumnConfig` | Object | `{ showOverflow: 'tooltip', minWidth: 120 }` | 公共列配置 |
| `autoColumnWidth` | Boolean \| Object | `true` | 自动列宽：未配置 `width` / `minWidth` 的列按表头标题计算最小列宽；可传对象微调（见「自动列宽」） |
| `columnMinWidth` | Number \| String | `null` | 表级统一最小列宽（未配置宽度的列统一使用），优先级高于自动计算；支持 `120` / `'120px'` / `'10%'` |
| `multilineEllipsis` | Boolean | `false` | 被 `showOverflow:false` 列撑高的行内，省略模式的纯文本 / 行内单元格按行高显示多行 + 省略号；复杂 JSX 省略列保持单行，`wrapText=true` 时自动停用 |
| `editOptions` | Object | `{}` | 编辑控件选项数组（按 field 索引；项支持字符串等标量、`{label, value}` 对象及自定义字段对象） |
| `editOptionKeys` | Object | `{ label: 'label', value: 'value' }` | 编辑选项对象字段名映射（表级兜底；列级 `editRender.fieldNames` 优先） |
| `cellEditProps` | Object | `{}` | 编辑控件公共 props |
| `requestApi` | Function | `null` | 远程数据接口（传入即进入远程模式） |
| `requestAuto` | Boolean | `true` | 挂载后是否自动请求 |
| `dataCallback` | Function | `null` | 返回数据二次处理 |
| `requestError` | Function | `null` | 请求错误监听 |
| `requestFilterAPI` | Function | `null` | 过滤选项远程接口 |
| `customFilterMethods` | Function \| Object | `null` | 未传 `requestFilterAPI` 时的 FilterCheckbox 选项数据源：函数 `(params) => options \| Promise<options>`，或 `{ [field], FilterCheckbox, checkbox, default }` 方法表（按此优先级匹配）；参数 / 返回结构 / 分页与回调映射同 `requestFilterAPI` |
| `filterDataCallback` | Function | `null` | 过滤选项数据回调 |
| `filterOptionKeys` | Object | `{ label: 'label', value: 'value' }` | 过滤选项 label/value 键名 |
| `initParam` | Object | `{}` | 默认参数（pageNum / pageSize / sortField / sortOrder / filters） |
| `filters` | Object | `null` | 规范过滤模型（`v-model:filters`）；按 field 索引，只含已生效字段，值类型见「规范过滤模型」 |
| `filterStorage` | Boolean \| Object | `null` | 过滤条件持久化：`false` 关闭；`true` = localStorage；对象可配 `mode: localStorage / indexedDB / api / custom`、`key / version / ttl / debounce / loadTimeout`、`indexedDB`、`api`、`load / save` |
| `showToolbar` / `showRefresh` / `showColumnSetting` / `showExport` / `showSearch` / `showDensity` / `showResetFilter` | Boolean | `true` | 工具栏开关 |
| `customStorage` | Boolean | `false` | 列状态记忆 |
| `customSaveMethod` | Function | `null` | 列设置落库方法，参数 `{ $table, id, type, storeData }`；内置防抖与关闭 / 卸载 flush |
| `customSaveDebounce` | Number | `500` | 列设置保存防抖毫秒，`0` 表示不防抖 |
| `customLoadMethod` | Function | `null` | 列配置预取 `async ({ id }) => storeData \| null`；就绪后才挂载表格，首帧即已存配置（无列闪动） |
| `customLoadTimeout` | Number | `1000` | 预取超时毫秒，超时 / 异常回退默认列 |
| `customStoreMode` | String | `'localStorage'` | 存储来源：`localStorage` / `indexedDB`（组件内置读写 + 预取）/ `api`（内置接口读写）/ `custom`（父级 load/save 方法） |
| `customIndexedDbConfig` | Object | `{}` | 内置 IndexedDB 库配置 `{ dbName, storeName, keyPath, version }` |
| `customApiConfig` | Object | `{}` | 内置接口模式配置 `{ loadUrl, saveUrl, loadMethod, saveMethod, params, requestOptions, normalize, serialize, request }` |
| `toolbarConfig` / `customConfig` | Object | `{}` | 额外 vxe 配置；`toolbarConfig.slots` 可映射工具栏子插槽（见「插槽」章节） |
| `virtualXConfig` / `virtualYConfig` | Object | `null` | 横向 / 纵向虚拟滚动配置。未传时按阈值自动启用：数据列 > 26 启用横向、行数 > 200 启用纵向（数据列不计复选/单选/序号/展开/操作列）；传入则覆盖默认，如 `{ enabled: false }` 强制关闭 |

---

## 事件

### TablePro 自身事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `refresh` | `{ filters, sorts, ... }` | 工具栏刷新 |
| `export` | - | 导出按钮 |
| `search` | keyword | 工具栏搜索 |
| `density-change` | size | 密度切换 |
| `toolbar-button-click` | `{ code, ... }` | 工具栏自定义按钮 |
| `update:pagerConfig` | newPager | 分页 v-model 同步 |
| `page-change` | newPager | 分页变化 |
| `sort-change` | payload | 排序变化 |
| `checkbox-change` / `checkbox-all` / `radio-change` | `{ row, ... }` | 选择变化 |
| `cell-click` / `cell-dblclick` / `row-click` / `row-dblclick` | `{ row, column, ... }` | 单元格 / 行交互 |
| `filter-confirm` / `filter-reset` / `filter-reset-all` / `reset-filter` | payload | 过滤确认 / 重置 |
| `update:filters` | filters | 规范过滤模型变化（表头确认 / 重置 / `setFilterState` / 缓存恢复）；支持 `v-model:filters` |
| `filter-storage-error` | `{ action, error, key }` | 过滤条件持久化加载 / 保存失败（`action: 'load' \| 'save'`） |
| `cell-edit-change` | `{ row, column, field, value, cellValue }` | 单元格编辑完成 |
| `textarea-clear` / `textarea-cancel` / `textarea-confirm` | `{ row, column, field, value }` | TextareaPopoverEdit 三按钮事件（详见上文） |

### vxe-grid 透传事件

包括但不限于：`ready`、`data-rendered`、`scroll`、`filter-change`、`filter-visible`、`edit-activated`、`edit-closed`、`cell-area-*`、`custom-*`、`fnr-*` 等全部 vxe-grid 原生事件（父组件可按同名监听）。

---

## 完整示例

参见 [src/App.vue](src/App.vue)，演示了 filterType 简化、render JSX 渲染、editRender 三种形式（含 TextareaPopoverEdit 自定义编辑器）、editOptions/cellEditProps、远程模式、远程过滤选项、initParam 默认参数、cell-edit-change 事件、textarea-clear/cancel/confirm 三按钮事件等全部能力。

表单搜索 ↔ 表头过滤双向联动 + 图表统计 + 过滤条件浏览器缓存（`filterStorage`）的完整示例见 [src/views/TableFilterLinkDemo.vue](src/views/TableFilterLinkDemo.vue)（路由 `/table-filter-link`）。

覆盖全部场景的综合示例见 [src/views/TableFilterLinkFullDemo.vue](src/views/TableFilterLinkFullDemo.vue)（路由 `/table-filter-link-full`）：四种过滤类型、远程 `requestApi`、默认过滤值、表单 ↔ 表头 ↔ 图表双向联动、`localStorage` / `indexedDB` / `api`（数据库接口模拟）三种持久化方案切换与刷新恢复；并演示 `setFilterState` 同值不强制不请求 vs `force: true` 重查、`search({ filters, aa })` 的普通参数合并与过滤字段回显、重挂后立即 `search` / `setFilterState` 的内部就绪等待，页面底部还有「本次修改 / 常见疑问说明」。

过滤默认值的配置方式与优先级对比见 [src/views/TableFilterDefaultsDemo.vue](src/views/TableFilterDefaultsDemo.vue)（路由 `/table-filter-defaults`）。
