<script setup>
/**
 * TablePro 基于 vxe-grid 二次封装的通用表格组件（详细使用说明见 README.md）。
 * 工具栏所需的 vxe-pc-ui 组件在 main.js 中按需引入，分页与加载遮罩使用 element-plus。
 */
import {
  ref,
  reactive,
  readonly,
  computed,
  shallowRef,
  useSlots,
  useAttrs,
  provide,
  nextTick,
  onMounted,
  onBeforeUnmount,
  watch,
  toHandlerKey,
  camelize,
  mergeProps,
} from "vue";
import { cloneDeep, isEqual, isPlainObject } from "lodash-es";
import { nanoid } from "nanoid";
// 注册表头过滤渲染器（高阶复用），作为模块副作用执行一次
import "./renderers/renderers.js";
import { FILTER_DEFAULTS, isFilterActive } from "./filters/filter-config.js";
// 事件与插槽透传清单（vxe-grid 透传事件 + TablePro 自身事件 + grid 具名插槽）
import {
  FORWARD_GRID_EVENTS,
  TABLE_PRO_EVENTS,
  GRID_PASSTHROUGH_SLOT_NAMES,
  TOOLBAR_SUBSLOT_MAP,
} from "./utils/events.js";
import { useTable } from "@/hooks/useTable";
import { useSelection } from "@/hooks/useSelection";
// 抽离的分页组件
import Pagination from "./pagination/Pagination.vue";
// 本地过滤 + 排序（localFilterSort=true 时对当前数据生效，与是否传 requestApi 无关）
import {
  applyLocalFilterSort,
  extractCheckboxOptions,
  bumpCheckboxOptionsCache,
} from "./utils/localFilterSort.js";
// 远程过滤选项分页结果归一化（数组 / {list|rows|records,total} 等）
import { normalizeRemoteFilterResult } from "./utils/remoteFilterOptions.js";
// 内置 IndexedDB 列配置读写（customStoreMode="indexedDB" 时使用，不支持的环境静默降级）
import { idbGetConfig, idbSetConfig } from "./utils/indexedDb.js";
// 接口列配置读写（customStoreMode="api" 时使用：声明式地址 + 响应归一化）
import { createApiStoreHandlers } from "./utils/remoteConfig.js";
// 列配置构建（mergedColumns 纯逻辑：render/headerRender/editRender/filterType 简写注入等）
import {
  buildColumns,
  findColumnByField,
  forEachLeafColumn,
  resolveParamKey,
} from "./utils/columns.js";
// 列配置运行时补丁（实例方法 updateColumnConfig：单个 / 批量，支持分组嵌套）
import { applyColumnPatches } from "./utils/columnPatch.js";
// 列宽自动计算：拖拽下限放行（自动列宽只作默认宽度，允许用户再调小）
import { resolveColumnDragMinWidth } from "./utils/columnWidth.js";
// 过滤/排序状态 → 请求参数（纯函数）
import { filterStateToParams, sortStateToParams } from "./utils/params.js";
// 过滤面板草稿快照 + 默认过滤值构建（纯函数）
import {
  buildFilterDataFromDefault,
  saveFilterSnapshot,
  restoreFilterSnapshot,
  updateFilterSnapshot,
  clearFilterSnapshot,
  getColumnDefaultData,
} from "./utils/filterState.js";
// 规范过滤模型 + 过滤条件持久化（v-model:filters / filterStorage）
import {
  collectFilterState,
  collectFilterFieldTypes,
  cloneFilterState,
  normalizeFilterState,
  isSameFilterState,
} from "./utils/filterModel.js";
import { createFilterStorageAdapter } from "./utils/filterStorage.js";
// 过滤 popover 二次定位 + 滚动跟随
import { useFilterPanelPosition } from "./composables/useFilterPanelPosition.js";
// 多行省略填充行高（被 showOverflow:false 列撑高的行内，其余省略列按行高多行 + 省略号）
import { useMultilineEllipsis } from "./composables/useMultilineEllipsis.js";
import { MULTILINE_ELLIPSIS_OVERFLOW_CLASS } from "./utils/rowHeightEllipsis.js";

// 关闭自动 inheritAttrs（避免父组件传入的未声明属性落到根 div），
// 改由下方 gridProps 显式将这些属性透传到 <vxe-grid>；class / style 仍绑定到根元素 .table-pro
defineOptions({ name: "TablePro", inheritAttrs: false });

const props = defineProps({
  // 列配置（vxe-grid columns）
  columns: { type: Array, default: () => [] },
  // 表格数据（静态数据模式使用；远程模式由 useTable 接管）
  data: { type: Array, default: () => [] },
  // 表格高度
  height: { type: [String, Number], default: "auto" },
  // 斑马纹
  stripe: { type: Boolean, default: true },
  // 边框
  border: { type: [Boolean, String], default: true },
  // 圆角
  round: { type: Boolean, default: false },
  // 表格 id（用于列状态记忆隔离，开启 customStorage 时必填且唯一）
  tableId: { type: String, default: "" },
  // 行 / 选择 / 排序 / 树 / 展开配置
  rowConfig: { type: Object, default: () => ({ keyField: "id" }) },
  checkboxConfig: { type: Object, default: () => ({}) },
  radioConfig: { type: Object, default: () => ({}) },
  // 收集复选数据所使用的 key：未传时回退到 rowConfig.keyField（与 vxe-grid 行主键一致）
  selectionKey: { type: String, default: "" },
  // ========== 单选 / 多选 v-model 取值格式 ==========
  // 控制 v-model:selected-rows（多选）与 v-model:selected-row（单选）中值的格式：
  //   row（默认）：行数据对象（多选为行对象数组，单选为单个行对象）
  //   key：行唯一标识（多选为标识数组，单选为单个标识），键名取 selectionKey，
  //        未传时回退 rowConfig.keyField（与 vxe-grid 行主键一致）
  selectionValueMode: {
    type: String,
    default: "row",
    validator: (v) => ["row", "key"].includes(v),
  },
  sortConfig: {
    type: Object,
    default: () => ({ remote: true, multiple: false, trigger: "button" }),
  },
  // ========== 排序参数 key 自定义配置 ==========
  // 远程排序时控制发送到后端的参数 key 与格式（详细参数说明见 README）
  sortParamConfig: { type: Object, default: () => ({}) },
  // 过滤配置：remote=true（外部根据 filter-confirm 自行过滤），transfer=true 避免面板越界
  filterConfig: {
    type: Object,
    default: () => ({ remote: true, transfer: true }),
  },
  // ========== 本地过滤 + 排序开关（与是否传 requestApi 无关，独立布尔控制）==========
  // true（开启）：后端不参与列过滤/排序 —— 组件对当前数据全量本地过滤 + 排序后再渲染，
  //   FilterCheckbox 面板打开时也不会调用 requestFilterAPI（回退列配置的静态 options）；
  // false（关闭，默认）：后端参与 —— 过滤/排序参数随 requestApi 远程检索，
  //   FilterCheckbox 选项优先由 requestFilterAPI 远程提供；未传时可回退 customFilterMethods，均未传则回退静态 options。
  localFilterSort: { type: Boolean, default: false },
  // 树表格配置：仅显式传入时启用（默认 null 走平铺模式）。
  // 注意不能默认 {}：vxe 收到非空 treeConfig 即进入树模式，getTableData().fullData
  // 会固定读树快照 tableFullTreeData（仅 loadData 重建），实例方法 insert 插入的
  // 临时行不会出现在 fullData 中，多选/单选的行映射也会走树分支导致选中记录取不回。
  treeConfig: { type: Object, default: null },
  expandConfig: { type: Object, default: () => ({}) },
  columnConfig: { type: Object, default: () => ({}) },
  // 单元格编辑配置（vxe editConfig）：keepSource=true 保留源数据用于编辑对比脏数据
  editConfig: {
    type: Object,
    default: () => ({
      trigger: "click",
      mode: "cell",
      showStatus: true,
      keepSource: true,
    }),
  },
  // 全局可编辑开关（权限控制）：false 时所有列均不可编辑
  //   - 不设置 col.editable → 表头不显示编辑图标
  //   - 不传 editConfig → 点击单元格不会进入编辑态（即使组件配置了 editRender）
  //   - 对象式 editRender 的 slots.default label 回退仍生效（仅显示，不可编辑）
  editable: { type: Boolean, default: false },
  // 工具栏开关
  showToolbar: { type: Boolean, default: true },
  // 内置刷新按钮（vxe-grid 工具栏）
  showRefresh: { type: Boolean, default: true },
  // 内置列个性化设置按钮（vxe-grid 工具栏：含列拖拽排序 / 固定左/右 / 显示隐藏）
  showColumnSetting: { type: Boolean, default: true },
  // 导出按钮（element-plus，直接调用 vxe-grid exportData 导出 CSV）
  showExport: { type: Boolean, default: true },
  // 工具栏右侧搜索框（element-plus）
  showSearch: { type: Boolean, default: true },
  // 工具栏右侧密度切换（element-plus）
  showDensity: { type: Boolean, default: true },
  // 是否记忆列状态到 localStorage
  customStorage: { type: Boolean, default: false },
  // 额外传入的 toolbarConfig（与内部默认合并）
  toolbarConfig: { type: Object, default: () => ({}) },
  // 额外传入的 customConfig（与内部默认合并）
  customConfig: { type: Object, default: () => ({}) },
  // 额外传入的 columnDragConfig（与内部默认合并；默认 isPeerDrag 支持面板内同级拖拽排序，含分组子列）
  columnDragConfig: { type: Object, default: () => ({}) },
  // ========== 列个性化配置落库（防抖，自定义兜底）==========
  // 常规场景直接用内置模式（见 customStoreMode / customApiConfig），无需本方法。
  // 列设置变更（拖拽排序 / 显隐 / 固定 / 列宽等）的保存方法，参数与 vxe customConfig.updateStore 一致：
  //   { $table, id, type, storeData }
  // 传入后组件内部合并连续变更（见 customSaveDebounce），并在面板关闭、组件卸载时立即 flush。
  // 也可继续通过 customConfig.updateStore 传入；两者同时存在时优先 customSaveMethod。
  customSaveMethod: { type: Function, default: null },
  // 列设置保存防抖毫秒（默认 500；0 表示不防抖，每次变更立即调用）
  customSaveDebounce: { type: Number, default: 500 },
  // ========== 列个性化配置预取（自定义兜底）==========
  // 常规场景直接用下方内置模式（customStoreMode / customApiConfig），此处仅在需要完全自定义时使用。
  // 表格首次渲染前先加载列配置快照（IndexedDB 或接口均可），加载完成后再挂载表格，
  // 并在浏览器首次绘制前套用，因此不会出现「默认列 → 已存配置」的闪动：
  //   async ({ id }) => storeData | null
  // 返回 null / 超时 / 抛错 → 按默认列渲染。支持后期改为接口取数据，组件侧无需改动。
  // 与 customStorage 的关系：配置本方法后 localStorage 不再作为配置来源（挂载前清掉本表缓存桶）。
  customLoadMethod: { type: Function, default: null },
  // 预取超时毫秒（默认 1000；超时按默认列渲染，迟到的结果不再套用）
  customLoadTimeout: { type: Number, default: 1000 },
  // ========== 列配置存储来源开关 ==========
  // localStorage（默认）：沿用 vxe 内置 localStorage 记忆，行为与旧版一致；
  // indexedDB：组件内置 IndexedDB 读写 + 渲染前预取，无需再传 customLoadMethod / customSaveMethod；
  // api：按 customApiConfig 声明式访问接口（读地址 / 写地址 / 字段映射），组件内置预取与落库；
  // custom：由父级 customLoadMethod / customSaveMethod 提供存储（接口或其他实现）。
  // 优先级：customLoadMethod > 显式 customStoreMode > customApiConfig.loadUrl 自动识别。
  customStoreMode: {
    type: String,
    default: "localStorage",
    validator: (v) => ["localStorage", "indexedDB", "api", "custom"].includes(v),
  },
  // 内置 IndexedDB 模式下的库配置（均可省略，默认库 table-pro / 仓库 column-config / 主键 id）
  // 形如：{ dbName: "my-app", storeName: "column-config", keyPath: "id", version: 1 }
  customIndexedDbConfig: { type: Object, default: () => ({}) },
  // 内置接口模式配置（声明式，省去外部 load / save 包装方法）：
  // {
  //   loadUrl, saveUrl,                    // 读 / 写地址（缺省则不预取 / 不落库）
  //   loadMethod: "get", saveMethod: "post",
  //   params,                              // 读取附加参数（与 id 合并）
  //   requestOptions,                      // 透传请求器 options（headers 等）
  //   normalize: (res, { id }) => storeData | null,   // 自定义响应归一化
  //   serialize: ({ id, type, storeData }) => body,   // 自定义保存请求体
  //   request,                             // 自定义请求器：axios 实例 / { get, post, put }，默认 @/utils/request
  // }
  // 落库失败（接口 reject 或保存方法抛错）不会中断页面，统一抛 custom-store-error 事件：
  //   @custom-store-error="{ error, params }"
  customApiConfig: { type: Object, default: () => ({}) },
  // 是否需要分页组件（默认 true ）
  pagination: { type: Boolean, default: true },
  pagerConfig: {
    type: Object,
    default: () => ({ currentPage: 1, pageSize: 10, total: 0 }),
  },
  // v-model:pager-config 原地同步模式（兼容 reactive 承载，语义同 FormPro mutableModel）：
  // 开启后分页变更原地合并写入 props.pagerConfig、不 emit update:pagerConfig——
  // v-model 编译的 pagerConfig = $event 赋值对 reactive 代理会抛错，故该模式下父级
  // 改用 :pager-config + mutable-pager-config（勿写 v-model:pager-config）
  mutablePagerConfig: { type: Boolean, default: false },
  // 分页切换前置拦截（透传内部分页组件，见 Pagination.vue）：
  // 返回 false 或 Promise reject（含 resolve 为 false）时阻止切换页码/分页大小并回滚 UI
  beforePageChange: { type: Function, default: null },

  // ========== 远程数据模式相关 props ==========
  // 请求表格数据的 api（传入即进入远程模式，由 useTable 接管数据与分页）
  requestApi: { type: Function, default: null },
  // 是否自动执行请求 api（默认 true，挂载后自动发起首次请求）
  requestAuto: { type: Boolean, default: true },
  // 表格 api 请求错误监听
  requestError: { type: Function, default: null },
  // 返回数据的回调函数，可以对数据进行处理
  dataCallback: { type: Function, default: null },
  // 过滤选项远程接口（FilterCheckbox 列在面板打开时自动拉取）
  // 接收组合参数 { field, filters }，返回选项数组（Promise）
  requestFilterAPI: { type: Function, default: null },
  // 自定义过滤选项方法（仅当未传 requestFilterAPI 时生效；当前用于 FilterCheckbox）
  // 支持：函数 (params) => options | Promise<options>；
  // 对象：{ [field]: fn, FilterCheckbox: fn, checkbox: fn, default: fn }（按 field → 类型 → default 优先级）
  customFilterMethods: { type: [Function, Object], default: null },
  // 过滤选项远程接口返回数据的回调函数，可以对数据进行处理
  filterDataCallback: { type: Function, default: null },
  // 过滤选项 label/value 自定义键名，默认 { label: "label", value: "value" }
  filterOptionKeys: {
    type: Object,
    default: () => ({ label: "label", value: "value" }),
  },

  // ========== 默认参数（初始化时应用并同步到表格 UI）==========
  // 形如：{ pageNum, pageSize, sortField, sortOrder, filters: { [field]: ... } }
  initParam: { type: Object, default: () => ({}) },
  // ========== 规范过滤状态（v-model:filters）==========
  // 形如：{ role: ['admin'], name: '张三', age: [18, 60] }
  // 值为规范值（FilterInput → string；FilterCheckbox → 数组；日期/数字区间 → [start, end]）；
  // 只包含已生效字段，未出现 / 空值的字段视为不生效。
  // 表头过滤变化会 emit('update:filters', 完整状态)；外部更新该 prop 会同步表头过滤并触发查询。
  filters: { type: Object, default: null },
  // ========== 过滤条件持久化（浏览器缓存 / IndexedDB / 数据库接口）==========
  // false / null（默认）关闭；true 等价于 { mode: 'localStorage' }。
  // 形如：
  // {
  //   mode: 'localStorage' | 'indexedDB' | 'api' | 'custom',
  //   key: 'user-list-filters',       // 默认回退 tableId（都没有时 'default'）
  //   version: 1, ttl: 0, debounce: 300, loadTimeout: 1500,
  //   indexedDB: { dbName, storeName, keyPath, version },
  //   api: { loadUrl, saveUrl, loadMethod, saveMethod, params, requestOptions, normalize, serialize, request },
  //   load: ({ key, version }) => Promise<filters | snapshot | null>,
  //   save: ({ key, version, filters, updatedAt }) => Promise<void>,
  // }
  // 加载发生在首次数据请求之前；有缓存时按缓存过滤条件发起首次请求。
  filterStorage: { type: [Boolean, Object], default: null },

  // ========== 列公共配置（减少 columns 中重复配置）==========
  // 对所有数据列自动合并，列自身配置优先级更高。内置默认 { minWidth:120 }
  // 注：showOverflow 不在此默认注入，改由 table 级 show-overflow 统一控制（支持动态切换换行），
  //     列若显式配置 showOverflow 则优先级更高。
  defaultColumnConfig: {
    type: Object,
    default: () => ({ minWidth: 120 }),
  },

  // ========== 列宽自动计算 ==========
  // 列很多且未配置 width / minWidth 时，列宽会被挤压导致标题难以阅读。
  // true（默认）：按表头标题实测宽度 + 排序/过滤/编辑图标与内边距预算，
  //   为未显式配置宽度的列计算最小列宽；已配置 width / minWidth 的列完全不受影响。
  // false：关闭自动计算，回退到 defaultColumnConfig.minWidth 等原有行为。
  // 也可传对象微调：{ minWidth: 80, maxWidth: 320, padding: 24, fontSize: 14, iconWidth: 22 }
  autoColumnWidth: { type: [Boolean, Object], default: true },
  // tablePro 级统一最小列宽：未配置 width / minWidth 的列统一使用该值，
  // 优先级高于自动计算（设置后这些列不再逐个自动计算）；支持数字或 '120px' / '10%'。
  // 优先级：列自身 width / minWidth > columnMinWidth > 自动计算
  columnMinWidth: { type: [Number, String], default: null },

  // ========== 表头标题过长换行（与 wrapText 命名/语义对齐）==========
  // 开启后所有列表头标题过长时换行完整显示；
  // 关闭（默认）单行截断显示省略号，并通过原生 title 属性悬停显示完整标题
  // （vxe table 级 showHeaderOverflow='title'）。列级 showHeaderOverflow 显式配置优先级更高
  headerWrap: { type: Boolean, default: false },

  // ========== 多行省略填充行高 ==========
  // 开启后：被 showOverflow:false 列（多个块级元素的复杂 JSX / 合并单元格）撑高的行，
  // 同一行内处于省略模式的纯文本 / 行内内容单元格按目标 td 实际高度自动换成多行，
  // 仍放不下时在末尾显示省略号。复杂 JSX 省略单元格保持现有单行省略，不参与填充。
  // 仅在 wrapText=false 时生效（全局换行模式下已有完整换行逻辑）。
  multilineEllipsis: { type: Boolean, default: false },

  // ========== 单元格编辑：预置选项数组 ==========
  // 按列 field 索引，用于 ElSelect/ElSelectV2/ElRadio/ElCheckbox 等需要 options 的编辑控件
  // 选项项可以是标量（字符串 / 数字 / 布尔等，label 与 value 均取原值），也可以是对象
  // （{ label, value, disabled?, props? }）；对象字段名不是 label/value 时，可配合
  // 表级 editOptionKeys 或列级 editRender.fieldNames 做字段映射
  editOptions: { type: Object, default: () => ({}) },
  // 编辑选项对象字段名映射（表级兜底；列级 editRender.fieldNames 优先级更高）
  // 形如：{ label: 'name', value: 'code' }，未配置的字段回退标准 label / value / disabled
  editOptionKeys: {
    type: Object,
    default: () => ({ label: "label", value: "value" }),
  },

  // ========== 单元格编辑：各列编辑控件的额外公共 props（按 field 索引）==========
  cellEditProps: { type: Object, default: () => ({}) },

  // ========== 单元格编辑校验规则（透传 vxe-grid editRules）==========
  // 形如：{ remark: [{ required: true, message: '请输入备注', trigger: 'change' }] }
  // 配合暴露的 validate / fullValidate / clearValidate 方法在提交时触发
  editRules: { type: Object, default: () => ({}) },
});

// ========== 变更跟踪（defineModel:cellChanged，可 v-model 也可 ref 直读）==========
// 监听 vxe-grid 自带的三类本地操作（单元格编辑 / 新增行 / 移除行），
// 是否存在未保存变更；脏状态时父组件可显示保存/取消按钮
// （保存成功后调用暴露的 markSaved，取消时调用 revertChanges 还原基线）
// 即时性：单元格处于编辑态时，每次输入/选择与原值不一致即立刻翻为 true，
// 改回原值立刻翻回 false —— 不等待失焦 / edit-closed / 下拉面板关闭
// （编辑中按单值 O(1) 比对；edit-closed 提交后才交由 vxe getRecordset 全表 diff 接管）
// defineModel：父组件可继续 v-model:cellChanged 双向绑定；不绑定时内部状态自维护，
// 且经 defineExpose 暴露只读值，父组件可直接 ref.cellChanged 读取（无需声明本地变量）
const cellChangedModel = defineModel("cellChanged", { type: Boolean, default: false });

// 声明组件 emits：vxe-grid 透传事件 + TablePro 自身事件
const emit = defineEmits([...FORWARD_GRID_EVENTS, ...TABLE_PRO_EVENTS]);

const slots = useSlots();
const attrs = useAttrs();
const gridRef = ref();
const rootRef = ref(null);

// ========== 单元格文本换行切换 ==========
// true：所有单元格允许文本换行（white-space: normal）；false：默认省略+悬浮提示
const wrapText = ref(false);
const toggleWrapText = () => {
  wrapText.value = !wrapText.value;
};
const multilineEllipsisActive = computed(
  () => props.multilineEllipsis && !wrapText.value,
);
useMultilineEllipsis({ rootRef, active: multilineEllipsisActive });

// ========== 单选/多选数据收集（useSelection）==========
// 收集 checkbox-change / radio-change 事件抛出的选中行，按 selectionKey 提取 id
// selectionKey 未传时回退到 rowConfig.keyField（响应式：随 prop 变化更新）
const effectiveSelectionKey = computed(
  () => props.selectionKey || props.rowConfig?.keyField || "id",
);
const {
  // 多选
  isSelected,
  selectedList,
  selectedListIds,
  selectionChange,
  // 单选
  selectedRow,
  selectedId,
  isRadioSelected,
  radioChange,
  // 通用
  clearSelection,
} = useSelection(effectiveSelectionKey);

// ========== 单选 / 多选 v-model 绑定 ==========
// v-model:selected-rows —— 多选选中值；v-model:selected-row —— 单选选中值。
// 取值格式由 selectionValueMode 统一控制（row 行数据 / key 唯一标识）。
// 双向语义：用户勾选即时抛出；父级外部改写（首屏预置、重置、数据后到时恢复）回填表格选中态。
const selectedRowsModel = defineModel("selectedRows", {
  type: Array,
  default: () => [],
});
const selectedRowModel = defineModel("selectedRow", { default: null });

// 供插槽直接消费的绑定值（row 模式为行对象 / key 模式为唯一标识），保持与 v-model 同源
const selectedRowsValue = computed(() => selectedRowsModel.value);
const selectedRowValue = computed(() => selectedRowModel.value);

// 选中值 → 行主键：行对象按 effectiveSelectionKey 取键，key 模式（基础类型）原样返回
const resolveSelectionKey = (value) =>
  isPlainObject(value) ? value[effectiveSelectionKey.value] : value;

// 行 → 绑定值：key 模式取唯一标识，row 模式取行对象本身
const toSelectionValue = (row) => {
  if (row === null || row === undefined) return null;
  return props.selectionValueMode === "key" ? resolveSelectionKey(row) : row;
};

// 绑定值等价判定：行对象按键比对（父级克隆行对象后回写不会重复回填引发选中闪动）
const isSameSelectionValue = (a, b) =>
  a === b ||
  (isPlainObject(a) &&
    isPlainObject(b) &&
    resolveSelectionKey(a) === resolveSelectionKey(b));

// 绑定值数组等价判定（顺序敏感，与组件抛出的顺序保持一致）
const isSameSelectionValues = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
  return (
    a.length === b.length &&
    a.every((item, i) => isSameSelectionValue(item, b[i]))
  );
};

// 最近一次由组件内部抛出的绑定值快照：父级 v-model 同值回写时跳过，避免重复回填
let lastPushedSelectedRows = null;
let lastPushedSelectedRow = null;

// 多选：用户勾选 → 绑定值（row 模式为行数组，key 模式为标识数组）
const syncSelectedRowsModel = (rows) => {
  const next = (Array.isArray(rows) ? rows : []).map(toSelectionValue);
  lastPushedSelectedRows = next;
  selectedRowsModel.value = next;
};

// 单选：用户选中 → 绑定值
const syncSelectedRowModel = (row) => {
  const next = toSelectionValue(row || null);
  lastPushedSelectedRow = next;
  selectedRowModel.value = next;
};

// 事件参数归一化：vxe-grid 已把 records / reserves 解析为数组，原生 vxe 为取值函数
const toRowList = (value) => {
  const list = typeof value === "function" ? value() : value;
  return Array.isArray(list) ? list : [];
};

// 合并当前页选中记录与跨页保留记录（checkboxConfig.reserve 下两者分离），按行主键去重
const mergeReservedRows = (records, reserves) => {
  const list = toRowList(records);
  const extra = toRowList(reserves);
  if (!extra.length) return list;
  const seen = new Set();
  const merged = [];
  [...list, ...extra].forEach((row) => {
    if (!row) return;
    const key = resolveSelectionKey(row);
    const id = key === undefined || key === null ? row : key;
    if (seen.has(id)) return;
    seen.add(id);
    merged.push(row);
  });
  return merged;
};

// 清空选中并同步绑定值（已经为空时不重复 emit）
const clearSelectionWithModel = () => {
  // useSelection 只维护内部收集状态，不感知 vxe 选中行：需同步清空表格勾选 / 单选
  // （否则绑定值归空后，同值快照去重会跳过回填，出现「模型已清空、复选框仍勾选」）
  gridRef.value?.clearCheckboxRow?.();
  gridRef.value?.clearRadioRow?.();
  clearSelection();
  if ((selectedRowsModel.value?.length || 0) > 0) syncSelectedRowsModel([]);
  const rowValue = selectedRowModel.value;
  if (rowValue !== null && rowValue !== undefined && rowValue !== "") {
    syncSelectedRowModel(null);
  }
};

// ========== 单元格编辑上下文 ==========
// 给 mergedColumns 内部使用，同时 provide 供 inject 扩展
const editContextRef = {
  onCellEditChange: (params) => emit("cell-edit-change", params),
};
const getEditContext_ = () => editContextRef;
provide("tableProEditContext", {
  editOptions: computed(() => props.editOptions || {}),
  editOptionKeys: computed(() => props.editOptionKeys || {}),
  cellEditProps: computed(() => props.cellEditProps || {}),
  onCellEditChange: editContextRef.onCellEditChange,
});

// ========== 单元格编辑态本地值管理 ==========
// 进入编辑时复制原始值到 editLocalState[key]，退出编辑（edit-closed）时统一提交，
// 避免 slots 函数内创建 ref/watch 副作用导致 vxe 状态机混乱
const editLocalState = reactive({});
let _rowAutoIdSeq = 0;
const ROW_ID_KEY = Symbol("__tblRowId");
const resolveStableRowId = (row) => {
  if (row.id != null) return `id:${row.id}`
  if (row[ROW_ID_KEY] != null) return `auto:${row[ROW_ID_KEY]}`
  return null
}
const resolveEditStateKey = (row, field) => {
  if (!row) return `__no_row__:${String(field)}`
  // 优先用稳定 ID，无则自动分配
  const stableId = resolveStableRowId(row)
  const prefix = stableId != null
    ? stableId
    : `auto:${(row[ROW_ID_KEY] = ++_rowAutoIdSeq)}`
  return `${prefix}:${String(field)}`
}

// ========== 编辑中即时脏态会话 ==========
// 目标：编辑期间（尚未 edit-closed）cellChanged 也能随每次输入/选择即时翻转，
// 不必等失焦或下拉面板关闭。
// 性能：每次按键只做「单值 vs 进入时原值」的 isEqual 比对（O(1)），
// 绝不调用 getRecordset（那是全表 rows×fields 的深 diff，只允许在提交/增删/换数据时跑）。
// 容器刻意用普通 Map/Set（热路径无响应式代理开销），仅暴露一个 editingDirty 布尔 ref。
const editingWatchers = new Map(); // stateKey → watcher stop 句柄
const editingDirtyKeys = new Set(); // 当前值 ≠ 原值的会话 key
const editingDirty = ref(false); // 是否存在编辑中的脏会话（与 recordset 脏态取或）

// 原值快照：引用类型深拷贝隔离，防止编辑器原地突变污染比对基准
const snapshotEditOriginal = (v) =>
  v !== null && typeof v === "object" ? cloneDeep(v) : v;

// 单元格值等价判定：与 vxe 脏态判定（table.js eqCellValue）保持同一套语义，
// 否则会出现「vxe 修改标记已消失、cellChanged 却仍为 true」的不一致。
// 关键差异：'' / null / undefined 三者相等（如 ElInput/ElSelect 的 clear 图标
// 会把 null 清成 '' 或 undefined），字符串与数字按字符串比较，其余深比较。
const isEmptyCellValue = (v) => v === "" || v === null || v === undefined;
const isSameCellValue = (a, b) => {
  if (isEmptyCellValue(a) && isEmptyCellValue(b)) return true;
  if (typeof a === "string" || typeof a === "number") return `${a}` === `${b}`;
  return isEqual(a, b);
};

// 注册单字段即时脏态 watcher（点击编辑态与常驻编辑器共用）：
// 输入当下与「登记时的原值快照」比对，当拍翻转 editingDirty → cellChanged，
// 并主动触发 trigger=change 的规则校验。
// 去重守卫与快照取样时机由调用方负责：
//   - 常驻编辑器：editingWatchers 已有同 key 时跳过（重复渲染只登记一次）；
//   - 点击编辑态：重复激活时先 teardownEditSession 再注册。
// 注意 originalSnapshot 必须由调用方在激活/首次渲染那一刻取，避免读到已修改的值。
const watchEditDirty = (key, source, deep, row, column, originalSnapshot) => {
  const stop = watch(
    source,
    (cur) => {
      if (!isSameCellValue(cur, originalSnapshot)) editingDirtyKeys.add(key);
      else editingDirtyKeys.delete(key);
      const hasDirty = editingDirtyKeys.size > 0;
      if (hasDirty !== editingDirty.value) {
        editingDirty.value = hasDirty;
        // applyChanged 定义在下方变更跟踪区（运行期调用，无 TDZ 问题）
        applyChanged();
      }
      // 编辑值变化即触发 trigger=change 的规则校验（用编辑中的当前值；
      // 对象式编辑器此刻 row[field] 尚未写回，vxe 原生链路读不到该值）
      triggerCellRuleValidate("change", row, column, cur);
    },
    { flush: "sync", deep },
  );
  editingWatchers.set(key, stop);
};

// 仅重算布尔值、不发事件（供 onEditClosed 在提交前后静默拆除会话，
// 避免「先 false 后 true」的闪烁 emit；提交完成后由 recomputeChanged 统一裁决）
const refreshEditingDirtySilent = () => {
  editingDirty.value = editingDirtyKeys.size > 0;
};

// 拆除单个编辑会话：停 watcher（必须在 delete editLocalState 之前，
// 否则 source 变为 undefined 会让 sync watcher 再误触发一次）
// silent=true 仅用于 onEditClosed：提交尚未完成、recordset 尚未接管，
// 此刻 applyChanged 会先发 false 再发 true 造成闪烁，故交由提交后的 recomputeChanged 统一裁决
const teardownEditSession = (key, silent = false) => {
  const stop = editingWatchers.get(key);
  if (stop) {
    stop();
    editingWatchers.delete(key);
  }
  editingDirtyKeys.delete(key);
  if (silent) {
    refreshEditingDirtySilent();
  } else {
    // 重复激活（漏收 closed）等安全网路径：拆除后立即重新裁决，避免残留脏标记
    applyChanged();
  }
};
// 拆除全部会话（数据被外部替换 / 保存 / 取消时，编辑态随之销毁）
const clearEditSessions = () => {
  editingWatchers.forEach((stop) => stop());
  editingWatchers.clear();
  editingDirtyKeys.clear();
  refreshEditingDirtySilent();
};

// ========== 单元格校验 trigger 主动触发（change / blur）==========
// 背景：对象式 editRender 的 v-model 绑 editLocalState（编辑期间 row[field] 不更新），
// 插槽式编辑器也不经过 vxe 的 updateStatus —— vxe 原生 trigger 链路
//（updateStatus→'change' / 关单元格→checkValidate('blur') 读 row 旧值）拿不到编辑中的
// 当前值，导致 editRules 里定义的 trigger 不生效（如：非必填但值必须为数字的自定义校验）。
// 修复：在「编辑值变化」与「编辑关闭」两个时机，用当前值主动调用 vxe 校验内部方法，
// 语义与 vxe 内置编辑器一致（hasCellRules 负责匹配 trigger，无 trigger 的规则均触发）。
// 取 vxe-table 内部实例（grid 未代理 hasCellRules/validCellRules/showValidTooltip 等校验内部方法）
const getVxTable = () => gridRef.value?.getRefMaps?.().refTable?.value || null;
const canTriggerCellRuleValidate = ($table, type, row, column) => {
  if (!$table) return false;
  if (!props.editRules) return false;
  if (!row) return false;
  if (!column || !column.field) return false;
  if (typeof $table.hasCellRules !== "function") return false;
  if (typeof $table.validCellRules !== "function") return false;
  return $table.hasCellRules(type, row, column);
};
const triggerCellRuleValidate = (type, row, column, value) => {
  const $table = getVxTable();
  if (!canTriggerCellRuleValidate($table, type, row, column)) return;
  $table
    .validCellRules(type, row, column, value)
    .then(() => {
      $table.clearValidate?.(row, column);
    })
    .catch(({ rule } = {}) => {
      if (!rule || typeof $table.showValidTooltip !== "function") return;
      const cell = $table.getCellElement?.(row, column);
      // 单元格已卸载（切页/虚拟滚动回收）时无法定位，跳过提示
      if (cell) $table.showValidTooltip({ rule, row, column, cell });
    });
};

// 进入编辑态：用 row[field] 初始化本地值 + 注册即时脏态 watcher
// 自动弹出由 utils/columns.js 中 buildObjectEditSlotFn 的 onVnodeMounted 钩子处理（更可靠）
// 同时开启弹出面板保护：编辑期间点击 Element Plus popper（含插槽式编辑器内部的弹层）
// 不触发 vxe 清除编辑态（详见下方「弹出面板编辑保护」注释）
const onEditActivated = (params) => {
  const row = params && params.row
  const field = params && params.column && params.column.field
  if (!row || !field) return
  startPopupClearGuard()
  const key = resolveEditStateKey(row, field)
  const original = row[field]
  editLocalState[key] = original
  // 异常情况下同 key 重复激活（漏收 closed）：先拆旧会话再注册
  teardownEditSession(key)
  const originalSnapshot = snapshotEditOriginal(original)
  // 对象式 editRender 的 v-model 绑 editLocalState[key]；
  // 函数式/字符串式（customEditFields）由用户插槽直接绑 row[field]
  const isCustomEdit = !!(customEditFields.value && customEditFields.value[field])
  // 注意：vxe edit-activated 事件参数里的 row 是 internalData 中的原始对象（非响应式），
  // 而用户编辑器（插槽作用域里的 row）是同一 target 的响应式代理。
  // 直接用原始对象做 watch source 读不到依赖、永不触发；
  // reactive(row) 命中 Vue 的 proxy 缓存，拿到渲染期同一个代理，修改才能被感知。
  const rowProxy = isCustomEdit ? reactive(row) : null
  // flush:sync → 输入事件当拍翻转，不等 nextTick；自定义插槽监听单字段用 deep 兜底原地突变
  watchEditDirty(
    key,
    isCustomEdit ? () => rowProxy[field] : () => editLocalState[key],
    isCustomEdit,
    row,
    params.column,
    originalSnapshot,
  )
}
// 退出编辑态：写回 row + 发射 cell-edit-change + 清理本地态
// 分流：对象式 editLocalState 存新值 → 写回 row；
//   函数式/字符串式用户已直接绑 row[field] → 不覆盖 row，以 row[field] 为新值发射
const onEditClosed = (params) => {
  // 无论参数是否完整都先关闭弹出面板保护（start/stop 幂等，早退路径也不会泄漏监听）
  stopPopupClearGuard()
  const row = params && params.row
  const col = params && params.column
  const field = col && col.field
  const key = resolveEditStateKey(row, field)
  try {
    // 静默拆除即时脏态会话（不发事件）；提交完成后由末尾 recomputeChanged 统一裁决，
    // 此时 vxe recordset 成为唯一事实来源，避免编辑态与 recordset 交接瞬间的闪烁 emit
    teardownEditSession(key, true)
    if (!(key in editLocalState)) return

    const isCustomEdit = !!(customEditFields.value && customEditFields.value[field])
    let newValue, oldValue

    if (isCustomEdit) {
      // 函数式/字符串式：row[field] 已是新值，editLocalState 是旧值快照，不覆盖 row
      newValue = row[field]
      oldValue = editLocalState[key]
    } else {
      // 对象式：editLocalState 是新值，row[field] 是旧值
      newValue = editLocalState[key]
      oldValue = row[field]
      // 注：直接赋值 row[field]，不调用 $table.setCellValue，避免触发 vxe 重新进入编辑态
      try {
        row[field] = newValue
      } catch (e) { /* noop */ }
    }

    try { delete editLocalState[key] } catch (e) { editLocalState[key] = undefined }

    // 仅值变化才发射 cell-edit-change
    if (newValue !== oldValue) {
      // 行数据被原地修改：使本地 FilterCheckbox 选项提取缓存失效，
      // 下次打开面板能提取到编辑后的新值
      bumpCheckboxOptionsCache();
      const ctx = getEditContext_();
      if (typeof ctx.onCellEditChange === 'function') {
        ctx.onCellEditChange({
          row,
          column: col,
          field,
          value: newValue,
          cellValue: oldValue,
        })
      }
    }
    // 编辑关闭即触发 trigger=blur 的规则校验（用已写回的新值；
    // 同时纠正 vxe 原生 checkValidate('blur') 在写回前读 row 旧值造成的误报）
    triggerCellRuleValidate("blur", row, col, newValue);
  } finally {
    // 任何路径（含异常）都以 recordset 为唯一事实来源重新裁决，
    // 保证「修改标记消失」时 cellChanged 同步归 false
    recomputeChanged();
  }
}

// ========== 弹出面板编辑保护（插槽式/函数式 editRender 的弹出组件 + 过滤面板内弹层）==========
// 背景：对象式 editRender（ElSelect/ElDatePicker/ElTimePicker 等）由 columns.js 自动注入
// popperClass=vxe-table--ignore-clear；但以下两类弹出面板没有该保护：
//   1. 字符串式（editRender: 'edit_xxx' 引用插槽）与函数式 editRender —— 编辑控件由外部
//      模板渲染，其内部的 ElSelect/ElDatePicker 等弹出面板 teleport 到 body，不带该类；
//   2. 表头过滤面板内的弹层（如 FilterDateRange 的 el-date-picker 下拉面板）。
// 危害：真实用户点击面板（如选择下拉选项）时，mousedown 先触发 vxe 全局清除逻辑：
//   · 编辑态 → handleClearEdit 经 setTimeout 调度，编辑器先于 click 卸载，选择丢失
//     （自动化快速点击时 click 侥幸先于定时器执行，人手点击必现「无法选择数据」）；
//   · 过滤面板 → 误关整个过滤面板，草稿丢失。
// 方案：编辑态/过滤面板打开期间，在 window 捕获阶段监听 mousedown，为事件目标所在的
// Element Plus popper 根元素（.el-popper，覆盖 select/date/time/cascader/color-picker/
// popover/dropdown 等）补加 vxe-table--ignore-clear —— 与 vxe 自带筛选/自定义列面板
// 同一机制；vxe 的 mousedown 监听挂在 window 冒泡阶段，捕获阶段必然先于其执行。
const POPUP_CLEAR_GUARD_CLASS = "vxe-table--ignore-clear";
const onPopupClearGuardMousedown = (e) => {
  const target = e.target;
  if (!(target instanceof Element)) return;
  const popperEl = target.closest(".el-popper");
  if (!popperEl || popperEl.classList.contains(POPUP_CLEAR_GUARD_CLASS)) return;
  popperEl.classList.add(POPUP_CLEAR_GUARD_CLASS);
  // 同一次事件派发内 vxe 的冒泡处理器已能读到该类；下一拍移除，避免残留影响
  // vxe 对后续「点击面板外部关闭过滤面板/编辑态」的判定
  setTimeout(() => {
    popperEl.classList.remove(POPUP_CLEAR_GUARD_CLASS);
  }, 0);
};
let popupClearGuardActive = false;
const startPopupClearGuard = () => {
  if (popupClearGuardActive) return;
  popupClearGuardActive = true;
  window.addEventListener("mousedown", onPopupClearGuardMousedown, true);
};
const stopPopupClearGuard = () => {
  if (!popupClearGuardActive) return;
  popupClearGuardActive = false;
  window.removeEventListener("mousedown", onPopupClearGuardMousedown, true);
};
onBeforeUnmount(stopPopupClearGuard);

// ========== 变更跟踪（v-model:cellChanged）==========
// 监听 vxe-grid 自带的三类本地操作并对外双向绑定「是否存在未保存变更」：
//   · 单元格编辑中：编辑会话即时比对（单值 isEqual，O(1)），输入/选择当下即翻转，
//     改回原值当下归净 —— 不等待 edit-closed；
//   · 单元格编辑提交后：经 getRecordset().updateRecords 感知（keepSource 全表深 diff，
//     改回原值会自动从差异中消失）；
//   · 新增/移除行：暴露的 insertRow/insertRowAt/removeRows 封装（vxe 的 insert/remove 为方法调用
//     无事件，必须经封装才能感知；直接调 gridRef 插槽方法不纳入跟踪）；
//   · 数据被外部替换（翻页/过滤/刷新/重新请求）：vxe loadData 会重置插入/删除/修改三态，
//     同步拆除编辑会话、重置变更标记并以新数据为基线。
// 最终脏态 = recordset 脏态（全表深 diff 的缓存结果） || 编辑中脏态（单值比对）。
// 基线快照：干净状态下对全量行数据深拷贝；取消（revertChanges）时 loadData 还原，
//   行位置与行内值完全还原；保存（markSaved）时以当前数据为新基线。
const internalChanged = ref(false);
const baselineRows = ref(null);
// 最近一次 getRecordset 全表 diff 的缓存结果（仅在提交/增删/换数据时刷新，热路径不重算）
const recordChanged = ref(false);
// 临时行净增量（insertRecords - removeRecords）：vxe 的 insert/insertAt/remove 只写入
// 内部临时存储，远程 total 与静态 data.length 都不含它们，导致分页器总数不随增删变化；
// 在 recomputeChanged 时同步该增量并叠加到分页 total，数据重载/保存/取消后自动归零
const tempRowDelta = ref(0);
// 临时行归属页登记：pageNum → [{ row, anchorId }]
// 翻页/切页大小/刷新/过滤都会触发数据替换，vxe loadData 会清空 insertRowMaps；
// 这里在新增时记下「所在页码 + 其后一行的主键」，数据装载完成后按锚点原样重插，
// 使未保存的新增行在回到该页时仍在原位置（离开该页不显示，total 始终含全部临时行）
const tempRowsByPage = new Map();
const tempRowKeyField = () => props.rowConfig?.keyField || "id";
const countTempRows = () => {
  let count = 0;
  tempRowsByPage.forEach((list) => {
    count += list.length;
  });
  return count;
};
// 当前页码（远程取 useTable 分页；静态取本地分页）
const getPagerPageNum = () => {
  if (isRemoteMode.value) return Number(tableHook.pageable.value?.pageNum) || 1;
  return Number(localPager.value?.currentPage) || 1;
};
// 登记新增行：锚点取其当前后一行的主键（重插时插到锚点之前，保持相对顺序）
// 存 vxe 实际持有的行对象（reactive 代理）而非入参原始对象，
// 这样用户在该行上的编辑值会随重插保留，移除时按对象/主键都能对上
const registerTempRow = (row) => {
  const full = gridRef.value?.getTableData?.()?.fullData || [];
  const keyField = tempRowKeyField();
  const rowKey = keyField ? row?.[keyField] : null;
  // vxe 内部持有的是 reactive 代理，入参原始对象与 fullData 中的引用不相等，
  // 故先按引用、再按主键定位，确保锚点能取到
  let pos = full.indexOf(row);
  if (pos < 0 && rowKey != null) {
    pos = full.findIndex((r) => r && r[keyField] === rowKey);
  }
  const rowInTable = pos >= 0 ? full[pos] : row;
  const next = pos >= 0 ? full[pos + 1] : null;
  const pageNum = getPagerPageNum();
  const list = tempRowsByPage.get(pageNum) || [];
  list.push({
    row: rowInTable,
    key: keyField ? rowInTable?.[keyField] : null,
    keyField,
    anchorId: next && keyField ? next[keyField] : null,
  });
  tempRowsByPage.set(pageNum, list);
};
// 注销新增行（走 removeRows 时同步，避免重插后“复活”）
const unregisterTempRows = (rows) => {
  const removed = (Array.isArray(rows) ? rows : [rows]).filter(Boolean);
  if (!removed.length) return;
  const isRemoved = (item) =>
    removed.some(
      (r) =>
        r === item.row ||
        (item.key != null && item.keyField && r[item.keyField] === item.key),
    );
  tempRowsByPage.forEach((list, pageNum) => {
    const kept = list.filter((item) => !isRemoved(item));
    if (kept.length) tempRowsByPage.set(pageNum, kept);
    else tempRowsByPage.delete(pageNum);
  });
};
// 数据装载完成后恢复「当前页」的临时新增行：锚点存在 → 插到锚点前；否则追加到末尾
const restoreTempRows = () => {
  const grid = gridRef.value;
  if (!grid?.insertAt || !tempRowsByPage.size) return;
  const list = tempRowsByPage.get(getPagerPageNum());
  if (!list || !list.length) return;
  const keyField = tempRowKeyField();
  const rowByKey = new Map();
  if (keyField) {
    (grid.getTableData?.()?.fullData || []).forEach((row) => {
      if (row && row[keyField] != null) rowByKey.set(row[keyField], row);
    });
  }
  list.forEach((item) => {
    const { row, anchorId } = item;
    const anchor = anchorId != null ? rowByKey.get(anchorId) : null;
    grid.insertAt(row, anchor || -1);
    // 标记此行来自数据重载后的重插；远程保存收尾时不能把它误当成服务端新数据
    item.restored = true;
    // 逐个登记，支持「后插的行以前一条临时行为锚点」的链式顺序
    const key = keyField ? row?.[keyField] : null;
    if (key != null) rowByKey.set(key, row);
  });
};
// 常驻编辑器（列 alwaysEdit）输入中的临时脏态：输入当下置真，防抖后交回 recordset 裁决
// （与 editingDirty 同理：避免每次按键都跑全表深 diff，同时保证 cellChanged 即时翻转）
const alwaysEditDirty = ref(false);

// 变更摘要：当前页删改记录 + 所有页登记的临时新增行（供父组件展示/收集）
const getChangeState = () => {
  const rs = gridRef.value?.getRecordset?.() || {};
  const insertRecords = [...(rs.insertRecords || [])];
  const removeRecords = rs.removeRecords || [];
  const updateRecords = rs.updateRecords || [];
  // loadData 只保留当前页的 recordset，需合并其他页登记的临时行，
  // 否则切到无临时行的页后 cellChanged 会被错误归净，保存也会漏掉其他页新增行。
  const keyField = tempRowKeyField();
  const trackedRows = [...tempRowsByPage.values()].flat().map((item) => item.row);
  trackedRows.forEach((row) => {
    const key = keyField ? row?.[keyField] : null;
    const exists = insertRecords.some(
      (item) =>
        item === row || (key != null && keyField && item?.[keyField] === key),
    );
    if (!exists) insertRecords.push(row);
  });
  return {
    changed: !!(insertRecords.length || removeRecords.length || updateRecords.length),
    insertRecords,
    removeRecords,
    updateRecords,
  };
};

// 深拷贝当前全量行数据作为基线（lodash-es cloneDeep 处理嵌套对象/数组）
const refreshBaseline = () => {
  const fullData = gridRef.value?.getTableData?.()?.fullData;
  baselineRows.value = fullData && fullData.length ? cloneDeep(fullData) : [];
};

// 按内部状态翻转沿去重：不能用 cellChangedModel.value 比对 —— 父级绑定 v-model 时
// 属于受控模式，prop 回写是异步的；同一拍内 true→false 连翻（改回原值）时 model
// 仍停留在旧值，用 model 值去重会把「归净」事件吞掉。
const emitChanged = (val) => {
  if (val === internalChanged.value) return;
  internalChanged.value = val;
  cellChangedModel.value = val;
};

// 汇总裁决：recordset 脏态 || 编辑中脏态 || 常驻编辑输入中脏态；
// 仅在翻转沿发事件（脏→净时刷新基线）
const applyChanged = () => {
  const editingPart = editingDirty.value;
  const changed = recordChanged.value || editingPart || alwaysEditDirty.value;
  if (changed === internalChanged.value) return;
  // 脏→净（如手动改回原值）：以当前干净数据重新快照基线
  if (!changed) refreshBaseline();
  emitChanged(changed);
};

// 依据 vxe getRecordset 重算脏状态（编辑提交/写回/新增/移除后调用；全表深 diff，非热路径）
// 常驻编辑的临时脏态随之收敛：无未写回输入且 recordset 无差异 → 自动归净
const recomputeChanged = () => {
  if (!gridRef.value?.getRecordset) return;
  clearAlwaysEditRecomputeTimer();
  // 仍有未写回的常驻输入 → 继续视为脏（写回后会再次调度裁决）
  alwaysEditDirty.value = alwaysEditValues.size > 0;
  const rs = getChangeState();
  recordChanged.value = rs.changed;
  // 增量按「全量登记数」计算：切页后本页临时行会被重插，但其他页的临时行也应计入 total
  tempRowDelta.value = countTempRows() - rs.removeRecords.length;
  applyChanged();
};

// ========== 常驻编辑器（列 alwaysEdit）：本地输入 + 防抖写回 ==========
// 性能目标：输入只更新本地值，不逐键写回 row[field]
//   · 避免每次按键都修改行数据 → 不触发「读行值」的本地过滤/排序等全量重算；
//   · 停止输入 300ms 或失焦/卸载时再写回 row，并在写回时统一做脏标记与事件发射。
// 本地值容器用 reactive Map：仅常驻单元格读取，保证输入即时回显且不污染行数据；
// 单元格卸载（虚拟滚动回收/切页）会触发 commit，避免防抖窗口内丢输入。
const ALWAYS_EDIT_WRITE_DELAY = 300;
const ALWAYS_EDIT_RECOMPUTE_DELAY = 300;
// key → { row, column, field, value }；key 与编辑态一致（真实 id / 自动 id + 字段）
const alwaysEditValues = reactive(new Map());
const alwaysEditTimers = new Map();
let alwaysEditRecomputeTimer = null;

// 单元格展示值：有未写回的本地输入用本地值，否则用行数据
const getAlwaysEditValue = (row, field) => {
  if (!row || field == null) return undefined;
  const entry = alwaysEditValues.get(resolveEditStateKey(row, field));
  return entry ? entry.value : row[field];
};

const clearAlwaysEditRecomputeTimer = () => {
  if (alwaysEditRecomputeTimer) {
    clearTimeout(alwaysEditRecomputeTimer);
    alwaysEditRecomputeTimer = null;
  }
};
// 写回 row 后调度一次 recordset 全表 diff（防抖：连续写回只跑最后一次）
const scheduleAlwaysEditRecompute = () => {
  clearAlwaysEditRecomputeTimer();
  alwaysEditRecomputeTimer = setTimeout(() => {
    alwaysEditRecomputeTimer = null;
    recomputeChanged();
  }, ALWAYS_EDIT_RECOMPUTE_DELAY);
};

// 写回单个单元格：本地值 → row[field]（值真的变化才发 cell-edit-change），
// 随后仍置 alwaysEditDirty 并调度 diff（是否已归净由 recordset 裁决）
const flushAlwaysEditValue = (key) => {
  const timer = alwaysEditTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    alwaysEditTimers.delete(key);
  }
  const entry = alwaysEditValues.get(key);
  if (!entry) return;
  alwaysEditValues.delete(key);
  const { row, column, field, value } = entry;
  if (!row || field == null) return;
  const oldValue = row[field];
  if (value !== oldValue) {
    try { row[field] = value } catch (e) { /* noop */ }
    // 行数据被原地修改：使本地 FilterCheckbox 选项提取缓存失效
    bumpCheckboxOptionsCache();
    emit("cell-edit-change", { row, column, field, value, cellValue: oldValue });
  }
  scheduleAlwaysEditRecompute();
};

// 强制写回全部未落地的输入（父组件保存前可主动调用，见 defineExpose.flushAlwaysEdit）
const flushAlwaysEdit = () => {
  Array.from(alwaysEditValues.keys()).forEach((key) => flushAlwaysEditValue(key));
};

// 丢弃未写回输入并停表（数据被外部替换 / 取消回滚时，行数据才是事实来源）
const resetAlwaysEditValues = () => {
  clearAlwaysEditRecomputeTimer();
  alwaysEditTimers.forEach((timer) => clearTimeout(timer));
  alwaysEditTimers.clear();
  alwaysEditValues.clear();
  alwaysEditDirty.value = false;
};

// 输入（每次按键）：只更新本地值 + 置脏；防抖写回 row
const onAlwaysEditInput = ({ row, column, field, value }) => {
  if (!row || field == null) return;
  const key = resolveEditStateKey(row, field);
  alwaysEditValues.set(key, { row, column, field, value });
  if (!alwaysEditDirty.value) {
    alwaysEditDirty.value = true;
    applyChanged();
  }
  const timer = alwaysEditTimers.get(key);
  if (timer) clearTimeout(timer);
  alwaysEditTimers.set(
    key,
    setTimeout(() => flushAlwaysEditValue(key), ALWAYS_EDIT_WRITE_DELAY),
  );
  // 常驻编辑器不参与 vxe 编辑态（无 actived），vxe 原生 trigger 链路完全不会触发，
  // 这里用输入中的当前值主动触发 trigger=change 的规则校验
  triggerCellRuleValidate("change", row, column, value);
};

// 失焦 / 单元格卸载：立即写回（不等防抖）
const onAlwaysEditCommit = ({ row, column, field }) => {
  if (!row || field == null) return;
  flushAlwaysEditValue(resolveEditStateKey(row, field));
  // 失焦写回后触发 trigger=blur 的规则校验（常驻编辑器无 vxe 编辑态，需主动触发）
  triggerCellRuleValidate("blur", row, column, row[field]);
};

// ========== 常驻编辑器（函数式/字符串式 editRender）的即时脏态 ==========
// 这两种形式的编辑器由用户自行绑定 row[field]，不经过 onAlwaysEditInput，
// 没有任何脏态信号。这里在单元格首次渲染时按 row+field 登记一次响应式监听：
// 输入当下（flush:sync）与「登记时的值」比对，翻转 editingDirty → cellChanged，
// 与点击编辑的即时翻转行为保持一致。
// 以 session key 去重（重复渲染只登记一次）；数据替换 / 保存时由 clearEditSessions 清除，
// 单元格重新渲染后以当时数据为新基准重新登记。
const registerAlwaysEditRawWatch = ({ row, column, field }) => {
  if (!row || field == null) return;
  const key = resolveEditStateKey(row, field);
  if (editingWatchers.has(key)) return;
  const originalSnapshot = snapshotEditOriginal(row[field]);
  // 与编辑态同理：行对象可能来自 vxe 内部（非响应式），reactive(row) 命中 proxy 缓存
  // 拿到渲染期同一个代理，用户写 row[field] 才能被感知
  const rowProxy = reactive(row);
  watchEditDirty(
    key,
    () => rowProxy[field],
    true,
    row,
    column,
    originalSnapshot,
  );
};

onBeforeUnmount(() => {
  // 卸载前尽量落盘，避免用户最后一次输入丢失
  flushAlwaysEdit();
  resetAlwaysEditValues();
});

// 变更状态复位公共收尾：清空变更标记与临时行登记 → 装载数据 → 关闭标记 → 重建基线
const resetChangeTracking = async (data) => {
  recordChanged.value = false;
  tempRowDelta.value = 0;
  tempRowsByPage.clear();
  await gridRef.value?.loadData?.(data);
  emitChanged(false);
  await nextTick();
  refreshBaseline();
};

// 保存成功后调用：以当前数据为新基线并清除变更标记
//（loadData 重建 keepSource 源数据并清空插入/删除标记，行对象引用保持不变）
const markSaved = async () => {
  // loadData 会销毁编辑态：同步拆除编辑会话，避免残留脏标记
  clearEditSessions();
  // 常驻编辑：先落盘再重置，保证纳入新基线的是最新输入
  flushAlwaysEdit();
  resetAlwaysEditValues();
  // 保存即落地：临时新增行纳入基线，不再随数据重载重插
  const fullData = gridRef.value?.getTableData?.()?.fullData;
  let nextData = fullData ? fullData.slice(0) : [];
  if (isRemoteMode.value && tempRowsByPage.size) {
    // 若保存流程已经先刷新过接口数据，renderData watcher 会把旧临时行重插回来。
    // 这些行不是本次接口返回的数据，不能再随 markSaved 并入新基线，否则旧 row_xxx
    // 会与已落库的正式行并存，直到下一次整页刷新才消失。
    const restoredRows = [...tempRowsByPage.values()]
      .flat()
      .filter((item) => item.restored);
    nextData = nextData.filter(
      (candidate) =>
        !restoredRows.some(
          (item) =>
            candidate === item.row ||
            (item.key != null &&
              item.keyField &&
              candidate?.[item.keyField] === item.key),
        ),
    );
  }
  await resetChangeTracking(nextData);
};

// 取消：还原到最近一次干净基线（编辑值/新增行/移除行的位置与内容全部还原）
const revertChanges = async () => {
  if (!baselineRows.value || !internalChanged.value) return false;
  clearEditSessions();
  // 取消即放弃未写回输入与临时新增行：以基线数据为准，回载后不再重插
  resetAlwaysEditValues();
  await resetChangeTracking(cloneDeep(baselineRows.value));
  return true;
};

// 父组件主动写 cellChanged=false（v-model 回写）视为保存语义：以当前数据为新基线
// 内部 emitChanged 写入也会触发本 watcher，但 internalChanged 先于 model 更新，
// val === internalChanged 时被跳过，仅父组件外部写入才分流 markSaved / recompute
watch(cellChangedModel, (val) => {
  if (val === internalChanged.value) return;
  if (!val) markSaved();
  else recomputeChanged();
});

// ========== 新增/移除行封装（vxe 自带操作的包装，调用后自动同步变更状态）==========
const afterChangeOp = async (res) => {
  // 等 vxe 完成内部 insert/remove recordset 更新及表格渲染后再读取，避免旧脏态残留。
  await res;
  await nextTick();
  recomputeChanged();
  return res;
};
// 临时添加行主键补齐：vxe 按行主键（rowConfig.keyField，默认 id）记录勾选/单选状态，
// 临时行不带主键值时 rowid 为空 —— 勾选图标可点亮，但选中记录写入空键，
// getCheckboxRecords / checkbox-change 事件的 records 取不回该行
// （radio 路径 vxe 会自动补 row_xxx，checkbox 路径不会）。插入前为缺主键的行
// 补一个 "row_" + nanoid 的临时 id，保证临时行也能通过单选/多选正常取到行数据。
const ensureTempRowKey = (record) => {
  if (!record || typeof record !== "object") return record;
  const keyField = props.rowConfig?.keyField;
  // 未显式配置 keyField 时 vxe 使用内部自动行 id，无需补键
  if (!keyField) return record;
  const val = record[keyField];
  if (val === null || val === undefined || val === "") {
    record[keyField] = `row_${nanoid()}`;
  }
  return record;
};
// 顶部插入一行（record 缺省为空行，可携带初始值；缺主键时自动补临时 id）
const insertRow = (record = {}) => {
  const row = ensureTempRowKey(record);
  const res = gridRef.value?.insert?.(row);
  registerTempRow(row);
  return afterChangeOp(res);
};
// 指定位置插入（target 为行对象/行id；records 支持单行或数组，缺主键时自动补临时 id）
const insertRowAt = (records, target) => {
  const normalized = Array.isArray(records)
    ? records.map((r) => ensureTempRowKey(r))
    : ensureTempRowKey(records);
  const res = gridRef.value?.insertAt?.(normalized, target);
  (Array.isArray(normalized) ? normalized : [normalized]).forEach(
    registerTempRow,
  );
  return afterChangeOp(res);
};
// 移除行（数组或单行）
const removeRows = (rows) => {
  unregisterTempRows(rows);
  return afterChangeOp(gridRef.value?.remove?.(rows));
};

// FilterCheckbox 列的重新拉取计数器：面板每次打开 bump 一次，强制重新 fetch 避免数据串列
const filterRefetchCounter = reactive({});
const bumpFilterRefetchCounter = (field) => {
  if (!field) return;
  filterRefetchCounter[field] = (filterRefetchCounter[field] || 0) + 1;
};

// ========== 过滤面板草稿快照 ==========
// vxe-grid 面板关闭时可能自动设置 opt.checked=true，导致未确认草稿被标记为已激活
// 快照机制：打开→保存；确认→清除；重置→更新基线；关闭且未确认→恢复
// 快照读写逻辑见 utils/filterState.js（纯函数，以 pendingFilterSnapshots 为 store）
const pendingFilterSnapshots = reactive({});

const currentDensity = ref("small");

// ========== 远程数据模式：集成 useTable hook ==========
const isRemoteMode = computed(() => typeof props.requestApi === "function");

// 包装 requestApi / dataCallback / requestError 为函数形式读取最新 props，
// 兼容 useTable 内部 `let { data } = await api(...)` 解构约定（包一层 { data: result }）
const tableHook = useTable(
  async (params) => {
    if (typeof props.requestApi !== "function") {
      return { data: { list: [], total: 0 } };
    }
    const result = await props.requestApi(params);
    return { data: result };
  },
  {},
  props.pagination,
  (...args) =>
    typeof props.dataCallback === "function"
      ? props.dataCallback(...args)
      : args[0],
  (...args) =>
    typeof props.requestError === "function" && props.requestError(...args),
);

// ========== 列配置运行时补丁（实例方法 updateColumnConfig）==========
// 单个 / 批量修改列配置：按 field、path（从根到目标列的 title / field 序列）或
// title（分组父列）定位，递归 children 命中深层列。补丁与原列配置一起参与 buildColumns，
// 未命中列不做任何拷贝；columnPatches 用 shallowRef，仅在调用方法时替换数组触发重建。
const columnPatches = shallowRef([]);
const rawColumns = computed(() => applyColumnPatches(props.columns, columnPatches.value));

// 构建 field → paramKey 映射（vxe-grid getColumns() 不保留自定义 params 属性，需从原始列配置查找）
// 复用于 getFilterSortState / collectCheckboxFilterParams，避免重复遍历
const buildFieldToParamKeyMap = () => {
  const m = new Map();
  forEachLeafColumn(rawColumns.value || [], (col) => {
    if (col.field) m.set(col.field, resolveParamKey(col));
  });
  return m;
};

// initParam.filters 仅作为初始化默认值：先快照，再作为列默认过滤种子。
// 不能直接读 props.initParam，否则父级每次重渲染传入新字面量对象都会让 mergedColumns
// 失效并重新注入默认过滤，导致已清空 / 已从缓存恢复的状态被覆盖回表头。
const initialFilterDefaults = cloneDeep(props.initParam?.filters || {});
let columnFilterSeed = initialFilterDefaults;

// ========== 合并列配置（逻辑见 utils/columns.js）==========
// 列转换纯函数封装在 buildColumns：render/headerRender/editRender/filterType 简写
// 等均在构建期展开；hideColumn 列在此过滤。响应式输入（props/插槽/编辑态）每次
// recompute 时作为 config 传入，依赖追踪与原先在 computed 内直接读 props 等价。
const mergedColumns = computed(() =>
  buildColumns({
    columns: rawColumns.value,
    defaultColumnConfig: props.defaultColumnConfig,
    // 列重建时沿用最近一次生效的过滤状态作为默认注入源，避免非过滤相关的列更新
    // 把用户已经清空 / 修改的条件重置回初始默认值。该变量刻意不做成响应式，避免循环重建列。
    initParam: { filters: columnFilterSeed },
    slots,
    editable: props.editable,
    editOptions: props.editOptions,
    editOptionKeys: props.editOptionKeys,
    cellEditProps: props.cellEditProps,
    editLocalState,
    resolveEditStateKey,
    getAlwaysEditValue,
    onAlwaysEditInput,
    onAlwaysEditCommit,
    registerAlwaysEditRawWatch,
    emit,
    autoColumnWidth: props.autoColumnWidth,
    columnMinWidth: props.columnMinWidth,
    // 必填规则用于在自动列宽中预留表头必填星号宽度（关闭编辑时不渲染星号）
    editRules: props.editable === false ? null : props.editRules,
  }),
);

/**
 * 实例方法：修改列配置（单个 / 批量，支持深层嵌套分组列）
 * 补丁按调用顺序叠加，同一列多次传入时后者覆盖前者；列配置重建后表格自动重载列。
 * @param {Object|Object[]} patch 单个补丁或补丁数组：
 *   - field   按叶子列字段定位；
 *   - path    按从根到目标列的 title / field 序列定位（分组列更精确，如 ["基本信息", "姓名"]）；
 *   - title   按分组父列标题定位；
 *   - 其余字段为要修改的配置，普通对象深合并（params / slots / headerPrefix 等），
 *     数组与函数整体替换，值为 undefined 时删除该配置项。
 * @returns {number} 本次应用的补丁条数（无效补丁不计入）
 */
const updateColumnConfig = (patch) => {
  const list = (Array.isArray(patch) ? patch : [patch]).filter(
    (item) => item && typeof item === "object",
  );
  if (!list.length) return 0;
  columnPatches.value = columnPatches.value.concat(list);
  return list.length;
};

// 常驻编辑器列（alwaysEdit）已移除 editRender，vxe 的 keepFields 只收录带
// editRender/cellRender 的字段，若不补充，写回后 getRecordset() 无法识别修改
//（cellChanged 会在重算时被错误置回 false）。通过 editDirtyConfig.extraFields 显式纳入。
const alwaysEditFields = computed(() => {
  const fields = [];
  forEachLeafColumn(mergedColumns.value, (col) => {
    if (col && col.alwaysEdit === true && col.field && !fields.includes(col.field)) {
      fields.push(col.field);
    }
  });
  return fields;
});

// ========== 函数式/字符串式 editRender 标记 ==========
// 这两种形式直接绑 row[field]，onEditClosed 不能再用 editLocalState 覆盖（会回滚 + cell-edit-change 参数颠倒）
// 从原始列配置收集这类列（mergedColumns 已删除 editRender）供 onEditClosed 分流
const customEditFields = computed(() => {
  const m = {}
  const visit = (cols) => {
    ;(cols || []).forEach((col) => {
      if (!col || typeof col !== 'object') return
      const er = col.editRender
      if ((typeof er === 'function' || typeof er === 'string') && col.field) {
        m[col.field] = true
      }
      if (Array.isArray(col.children) && col.children.length) {
        visit(col.children)
      }
    })
  }
  visit(rawColumns.value || [])
  return m
})

// ========== 表头过滤 & 排序状态收集（渲染器高阶复用）==========
// 关键：active 用 opt.checked（仅「确认」后生效），非 isFilterActive(data)（避免草稿被收集）
// 注：必须定义在 localProcessedData 之前 —— 静态模式本地过滤/排序的 computed 与
//     watch getter 会在 setup 阶段立即执行，const 箭头函数声明顺序不能形成 TDZ
const getFilterSortState = () => {
  const $table = gridRef.value;
  if (!$table) return { filters: [], sorts: [] };
  const cols = $table.getColumns ? $table.getColumns() : [];
  // vxe-grid getColumns() 不保留自定义 params 扩展属性，
  // 需从原始列配置按 field 查找。forEachLeafColumn 递归 children
  const fieldToParamKey = buildFieldToParamKeyMap();
  const fieldToRenderProps = new Map();
  forEachLeafColumn(rawColumns.value || [], (col) => {
    if (col.field && col.filterRender && col.filterRender.props) {
      fieldToRenderProps.set(col.field, col.filterRender.props);
    }
  });
  const filters = [];
  cols.forEach((col) => {
    const fName = col.filterRender && col.filterRender.name;
    if (!fName || !FILTER_DEFAULTS[fName]) return;
    const paramKey = fieldToParamKey.get(col.field) || col.field;
    (col.filters || []).forEach((opt) => {
      filters.push({
        field: col.field,
        paramKey,
        title: col.title,
        type: fName,
        data: opt.data,
        // 透传 filterRender.props，供 filterStateToParams 读取区间类的 emptyValue 等
        props: fieldToRenderProps.get(col.field),
        active: opt.checked,
      });
    });
  });
  const sorts = ($table.getSortColumns ? $table.getSortColumns() : []).map(
    (s) => ({ field: s.field, property: s.property, order: s.order }),
  );
  return { filters, sorts };
};

// ========== 规范过滤模型（v-model:filters）+ 程序化设置 + 持久化 ==========
// 规范模型：{ [field]: value }，只含已生效字段；与 vxe 列 filters[].data 的互转见 filterModel.js
const filterFieldTypes = computed(() => collectFilterFieldTypes(mergedColumns.value));
const getFilterState = () => collectFilterState(getFilterSortState().filters);
const filterStorageAdapter = createFilterStorageAdapter(props.filterStorage, props.tableId);
const filterBootstrapPending = ref(!!filterStorageAdapter || props.filters != null);
let filterModelReady = false;
let filterModelDisposed = false;
let lastFilterModelState = null;
let pendingFilterAction = null;
let pendingSearchRequest = false;

// 就绪前的过滤变更先排队（只保留最后一次）；就绪后由内部统一应用并触发一次查询
const queuePendingFilterAction = (state, source, force = false) => {
  const prevForce = pendingFilterAction ? pendingFilterAction.force : false;
  pendingFilterAction = {
    state: cloneFilterState(state),
    source,
    force: !!(force || prevForce),
  };
};

// 将规范过滤状态写入 vxe 列（仅写每列首个 filter 项；其余附加项置为未激活）。
// state 中未出现的字段按空过滤处理（replace 语义）。
const writeFilterStateToColumns = (state) => {
  const $table = gridRef.value;
  if (!$table || typeof $table.getColumns !== "function") return false;
  const next = state || {};
  $table.getColumns().forEach((col) => {
    const fName = col.filterRender && col.filterRender.name;
    if (!col.field || !fName || !FILTER_DEFAULTS[fName]) return;
    const opts = col.filters || [];
    if (!opts.length) return;
    const rawValue = Object.prototype.hasOwnProperty.call(next, col.field)
      ? next[col.field]
      : null;
    const data = buildFilterDataFromDefault(fName, rawValue == null ? null : rawValue);
    if (!data) return;
    opts[0].data = data;
    opts[0].checked = isFilterActive(fName, data);
    for (let i = 1; i < opts.length; i += 1) opts[i].checked = false;
  });
  columnFilterSeed = cloneDeep(next);
  return true;
};

// 同步规范过滤模型给外部（v-model:filters 更新）；状态未变时不重复 emit
const emitFilterModel = (state) => {
  const next = cloneFilterState(state);
  columnFilterSeed = cloneDeep(next);
  if (lastFilterModelState && isSameFilterState(next, lastFilterModelState)) return false;
  lastFilterModelState = next;
  emit("update:filters", cloneFilterState(next));
  return true;
};

// 首次挂载时把当前（默认）状态同步给 model 监听方，避免与父级已有同值状态重复 emit
const seedInitialFilterModel = (state) => {
  if (props.filters != null) {
    const normalizedProp = normalizeFilterState(props.filters, filterFieldTypes.value);
    if (isSameFilterState(state, normalizedProp)) {
      lastFilterModelState = cloneFilterState(state);
      return;
    }
  }
  emitFilterModel(state);
};

// ========== 过滤条件持久化（防抖队列保存，失败抛 filter-storage-error） ==========
const reportFilterStorageError = (action, error) => {
  const key = filterStorageAdapter ? filterStorageAdapter.config.key : "";
  emit("filter-storage-error", { action, error, key });
};

let filterPersistTimer = null;
let filterPersistPending = null;
let filterPersistBusy = false;

const persistFilterState = async () => {
  if (!filterStorageAdapter || filterPersistBusy) return;
  filterPersistBusy = true;
  try {
    while (filterPersistPending) {
      const next = filterPersistPending;
      filterPersistPending = null;
      try {
        await filterStorageAdapter.save(next);
      } catch (error) {
        reportFilterStorageError("save", error);
      }
    }
  } finally {
    filterPersistBusy = false;
  }
};

const flushFilterStatePersist = () => {
  if (filterPersistTimer) {
    clearTimeout(filterPersistTimer);
    filterPersistTimer = null;
  }
  if (!filterPersistPending) return;
  persistFilterState();
};

const scheduleFilterStatePersist = (state) => {
  if (!filterStorageAdapter) return;
  filterPersistPending = cloneFilterState(state);
  if (filterPersistTimer) clearTimeout(filterPersistTimer);
  const delay = filterStorageAdapter.config.debounce;
  if (delay <= 0) {
    flushFilterStatePersist();
    return;
  }
  filterPersistTimer = setTimeout(flushFilterStatePersist, delay);
};

// 表头确认 / 重置 / 工具栏重置后：同步 v-model:filters 并安排保存
const syncFilterModelFromPayload = (payload) => {
  const state = collectFilterState(payload ? payload.filters : null);
  emitFilterModel(state);
  scheduleFilterStatePersist(state);
};

// 程序化应用规范过滤状态（v-model 变更 / setFilterState）：写回表头 → 查询 → 通知 → 保存
const applyCanonicalFilterState = (state, options = {}) => {
  const target = cloneFilterState(state);
  if (!options.force && isSameFilterState(getFilterState(), target)) return false;
  // 程序化改过滤条件前关闭已打开的过滤面板并丢弃未确认草稿，避免关闭时回滚旧状态
  Object.keys(pendingFilterSnapshots).forEach((key) => delete pendingFilterSnapshots[key]);
  const $table = gridRef.value;
  if ($table && typeof $table.closeFilter === "function") $table.closeFilter();
  if (!writeFilterStateToColumns(target)) return false;
  const payload = getFilterSortState();
  applyFilterStateAndSearch(payload);
  nextTick(() => syncFilterHeaderClass());
  emitFilterModel(target);
  scheduleFilterStatePersist(target);
  return true;
};

const setFilterState = (state, options = {}) => {
  const normalized = normalizeFilterState(state, filterFieldTypes.value);
  if (!filterModelReady) {
    queuePendingFilterAction(normalized, "method", !!options.force);
    return true;
  }
  return applyCanonicalFilterState(normalized, options);
};

// 实例 search 支持可选参数：普通字段合并进 searchParam；filters 走规范过滤模型（高亮表头）
const runSearch = (params) => {
  if (params == null || typeof params !== "object" || Array.isArray(params)) {
    if (!filterModelReady) {
      pendingSearchRequest = true;
      return undefined;
    }
    return tableHook.search();
  }
  const hasFilters = Object.prototype.hasOwnProperty.call(params, "filters");
  const { filters: filterState, ...queryParams } = params;
  if (Object.keys(queryParams).length) {
    Object.assign(tableHook.searchParam.value, queryParams);
  }
  if (hasFilters) {
    if (!filterModelReady) pendingSearchRequest = true;
    // 显式调用 search 一定触发查询：即使过滤状态一致也 force
    setFilterState(filterState == null ? {} : filterState, { force: true });
    // 本地过滤排序模式下 setFilterState 只触发本地重算；search 语义还需要拉取远程当前页
    if (filterModelReady && props.localFilterSort && isRemoteMode.value) {
      tableHook.search();
    }
    return undefined;
  }
  if (!filterModelReady) {
    pendingSearchRequest = true;
    return undefined;
  }
  return tableHook.search();
};

// 外部 v-model:filters 变化 → 替换表头过滤并触发查询（与内部状态相同则跳过）
const handleFilterModelPropChange = (next) => {
  // null / undefined 视作清空（仅在已初始化后的 prop 变化中生效；初始 null 表示未受控）
  const normalized = normalizeFilterState(next == null ? {} : next, filterFieldTypes.value);
  if (!filterModelReady) {
    // 就绪前父级先改变 filters：排队，加载完成后以最新 prop 为准并触发查询
    queuePendingFilterAction(normalized, "prop");
    return;
  }
  // 由父级驱动的变化：先把 last 对齐，避免把规范化结果再回写父级（防止改写父级多余字段）
  lastFilterModelState = cloneFilterState(normalized);
  if (isSameFilterState(getFilterState(), normalized)) return;
  applyCanonicalFilterState(normalized);
};

watch(() => props.filters, handleFilterModelPropChange, { deep: true });

// 挂载前加载缓存：卡在首次数据请求之前（有缓存则首屏请求直接携带缓存过滤条件）
const loadInitialFilterState = async () => {
  if (!filterStorageAdapter) return null;
  try {
    const loaded = await filterStorageAdapter.load();
    if (filterModelDisposed) return null;
    return loaded;
  } catch (error) {
    reportFilterStorageError("load", error);
    return null;
  }
};

// 列配置异步预取期间表格尚未挂载：先等预取完成，再等 vxe-grid 内部列初始化
const waitForCustomStoreReady = () => {
  if (customStoreReady.value) return Promise.resolve(true);
  return new Promise((resolve) => {
    const stop = watch(customStoreReady, (ready) => {
      if (!ready) return;
      stop();
      resolve(true);
    });
  });
};

const waitForFilterColumns = async () => {
  await waitForCustomStoreReady();
  if (filterModelDisposed) return false;
  // vxe-grid 在挂载后的第 2 个 nextTick 才完成内部列初始化；
  // 预取完成到表格挂载之间也可能经过多个微任务，留出足够轮次等待列出现
  for (let i = 0; i < 30; i += 1) {
    await nextTick();
    if (filterModelDisposed) return false;
    const cols = gridRef.value?.getColumns?.();
    if (Array.isArray(cols) && cols.length > 0) return true;
  }
  return false;
};

// 就绪前收到的 setFilterState / v-model 改动：在列真正可用后统一应用并触发一次查询
const applyPendingFilterAction = () => {
  if (pendingFilterAction === null) return false;
  const pending = pendingFilterAction;
  pendingFilterAction = null;
  // 父级驱动的改动不重复回写 update:filters；方法驱动的改动正常 emit 最新规范状态
  if (pending.source === "prop") {
    lastFilterModelState = cloneFilterState(pending.state);
  }
  return applyCanonicalFilterState(pending.state, { force: pending.force });
};

const flushPendingSearchRequest = () => {
  if (!pendingSearchRequest) return false;
  pendingSearchRequest = false;
  if (isRemoteMode.value) {
    tableHook.search();
    return true;
  }
  if (props.localFilterSort) {
    bumpLocalFilterSort();
    return true;
  }
  return false;
};

const seedFilterModelWhenReady = async () => {
  await waitForFilterColumns();
  if (filterModelDisposed) return;
  filterModelReady = true;
  if (applyPendingFilterAction()) {
    // 非本地模式下的 applyCanonical 已经完成本次查询；本地模式则还需补一次显式 search 请求
    if (props.localFilterSort && pendingSearchRequest) {
      flushPendingSearchRequest();
    }
    pendingSearchRequest = false;
    return;
  }
  seedInitialFilterModel(getFilterState());
  flushPendingSearchRequest();
};

const resolveInitialFilterState = async () => {
  const types = filterFieldTypes.value;
  const hasPropState = props.filters != null && Object.keys(props.filters).length > 0;
  let state = getFilterState();
  if (hasPropState) state = normalizeFilterState(props.filters, types);
  const saved = await loadInitialFilterState();
  if (saved !== null && saved !== undefined) {
    return normalizeFilterState(saved, types);
  }
  return state;
};

const bootstrapFilterStateModel = async () => {
  // 等待列配置预取与 vxe-grid 内部列初始化（首屏默认过滤值此时才可被收集）
  await waitForFilterColumns();
  let state = await resolveInitialFilterState();
  if (filterModelDisposed) return;
  // 等待期间父级可能已修改 filters 或调用 setFilterState：最新操作优先于旧缓存
  let shouldSearchAfterPending = false;
  if (pendingFilterAction !== null) {
    const pending = pendingFilterAction;
    pendingFilterAction = null;
    // 与就绪后调用 setFilterState 的语义保持一致：同值需显式 force 才重查
    shouldSearchAfterPending =
      pending.force || !isSameFilterState(state, pending.state);
    state = pending.state;
  }
  writeFilterStateToColumns(state);
  const payload = getFilterSortState();
  // 先只同步查询参数，不在这里发起请求（由下方统一发起首次请求）
  applyFilterStateAndSearch(payload, { search: false });
  nextTick(() => syncFilterHeaderClass());
  filterModelReady = true;
  seedInitialFilterModel(state);
  if (props.localFilterSort) bumpLocalFilterSort({ immediate: true });
  if (
    isRemoteMode.value &&
    (props.requestAuto || shouldSearchAfterPending || pendingSearchRequest)
  ) {
    tableHook.updatedTotalParam();
    tableHook.getTableList();
  }
  pendingSearchRequest = false;
  filterBootstrapPending.value = false;
};

onBeforeUnmount(() => {
  filterModelDisposed = true;
  flushFilterStatePersist();
});

// ========== 本地过滤 + 排序（由 localFilterSort 布尔开关控制，与 requestApi 无关）==========
// localFilterSort=true（开启）时后端不参与：列过滤（filterType）与列排序的确认动作
// 不产生请求，由组件对当前数据（静态模式为 props.data，远程模式为当前页接口数据）
// 本地过滤 + 排序后再传给 vxe-grid。
// 多字段排序是否启用由 sortConfig.multiple 决定（vxe 控制单/多列状态，本地按状态透传）；
// sortConfig.remote=false 时排序交给 vxe 原生处理，本地仅做过滤。
//
// 注意：过滤/排序状态必须在「事件上下文」中收集（bumpLocalFilterSort），
// 不能在 computed/watcher 内直接调用 getFilterSortState() —— vxe 的 getSortColumns
// 内部读取其 props 派生的 computeSortOpts，而 gridProps 每次重算都会生成新的
// sortConfig 对象，computed 内读取会形成
// 「gridProps → vxe computeSortOpts → localProcessedData → renderData → gridProps」
// 的响应式循环（Maximum recursive updates exceeded）。
const localFilterSortState = ref({ filters: [], sorts: [] });
// 本地过滤/排序是同步全量计算（大数据量下可达数十毫秒），用户触发时给表格加 loading：
// 先亮 loading 并让出渲染帧，再在下一个宏任务中执行计算，避免点击后界面无任何反馈直接卡住
const localFilterSortLoading = ref(false);
let localFilterSortSeq = 0;
// 让出一个宏任务：先让 loading 遮罩完成绘制，再开始全量过滤/排序
const waitMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));
/**
 * 收集最新过滤/排序状态并驱动本地重算
 * @param {Object} [opts] immediate=true 时同步应用且不显示 loading
 *   （用于挂载/默认值初始化：此时并非用户操作，同步应用可避免首屏数据闪动）
 */
const bumpLocalFilterSort = async (opts = {}) => {
  // 事件上下文（非响应式）中收集最新过滤/排序状态，驱动 localProcessedData 重算
  const next = getFilterSortState();
  // 开关关闭（后端参与）或同步应用：不显示 loading
  if (!props.localFilterSort || opts.immediate) {
    // 作废可能仍在等待的延迟计算，避免旧状态覆盖本次同步结果
    localFilterSortSeq += 1;
    localFilterSortLoading.value = false;
    localFilterSortState.value = next;
    return;
  }
  // 连续触发（如多列排序逐列 sort-change）只保留最后一轮，避免旧状态覆盖新状态
  localFilterSortSeq += 1;
  const seq = localFilterSortSeq;
  localFilterSortLoading.value = true;
  await nextTick();
  await waitMacrotask();
  if (seq !== localFilterSortSeq) return;
  localFilterSortState.value = next;
  // 计算与表格渲染在 nextTick 内完成后收起 loading
  await nextTick();
  if (seq === localFilterSortSeq) localFilterSortLoading.value = false;
};
// 本地处理的数据源：静态数据模式取 props.data，远程数据模式取接口返回的当前页数据
const localSourceData = computed(() =>
  isRemoteMode.value ? tableHook.tableData.value || [] : props.data || [],
);
const localProcessedData = computed(() => {
  const all = localSourceData.value;
  // 开关关闭（后端参与）：不做本地过滤/排序，原样返回数据源
  if (!props.localFilterSort) return all;
  const { filters, sorts } = localFilterSortState.value;
  const localSorts =
    props.sortConfig && props.sortConfig.remote === false ? [] : sorts;
  return applyLocalFilterSort(all, filters, localSorts);
});
// localFilterSort 运行时动态开启：立即收集一次当前过滤/排序状态驱动本地重算
watch(
  () => props.localFilterSort,
  (enabled) => {
    if (enabled) bumpLocalFilterSort({ immediate: true });
  },
);

// ========== 静态模式前端分页 ==========
// 本地分页状态来自 props.pagerConfig；total 由 localProcessedData.length 自动计算
const localPager = ref({
  currentPage: props.pagerConfig?.currentPage ?? 1,
  pageSize: props.pagerConfig?.pageSize ?? 10,
  pageSizes: props.pagerConfig?.pageSizes,
});

// 父组件 pagerConfig 变化时同步到 localPager（仅静态模式 + pagination=true）
watch(
  () => props.pagerConfig,
  (newPager) => {
    if (isRemoteMode.value || !props.pagination || !newPager) return;
    if (newPager.currentPage != null)
      localPager.value.currentPage = newPager.currentPage;
    if (newPager.pageSize != null)
      localPager.value.pageSize = newPager.pageSize;
    if (newPager.pageSizes) localPager.value.pageSizes = newPager.pageSizes;
  },
  { deep: true },
);

// 数据长度变化时夹紧 currentPage（避免停留在不存在的页码；含本地过滤后总数变化）
watch(
  () => localProcessedData.value.length,
  (len) => {
    if (isRemoteMode.value || !props.pagination) return;
    const size = localPager.value.pageSize || 10;
    const maxPage = Math.max(1, Math.ceil(len / size));
    if (localPager.value.currentPage > maxPage) {
      localPager.value.currentPage = maxPage;
    }
  },
);

// 实际渲染数据：
//   · 远程数据 + 后端过滤排序（开关关闭）→ useTable 接口数据；
//   · 远程数据 + 本地过滤排序（开关开启）→ 对接口当前页数据本地处理（分页仍由后端负责）；
//   · 静态数据 → localProcessedData（开关开启时本地过滤+排序，关闭时即原始 data），再按分页切片
const renderData = computed(() => {
  if (isRemoteMode.value) {
    return props.localFilterSort
      ? localProcessedData.value
      : tableHook.tableData.value;
  }
  const all = localProcessedData.value;
  if (!props.pagination) return all;
  const size = localPager.value.pageSize || 10;
  const page = localPager.value.currentPage || 1;
  const start = (page - 1) * size;
  return all.slice(start, start + size);
});

// ========== 绑定值 → 表格选中态（父级外部写入回填）==========
// 多组行按主键合并去重：临时新增行只存在于表格实例内，不在本地全量数据中
const mergeRowsByKey = (rowsList) => {
  const seen = new Set();
  const merged = [];
  rowsList.forEach((rows) =>
    (rows || []).forEach((row) => {
      const key = resolveSelectionKey(row);
      if (key !== undefined && key !== null) {
        if (seen.has(key)) return;
        seen.add(key);
      }
      merged.push(row);
    }),
  );
  return merged;
};

// 选中回填的候选行集合：
//   静态模式取本地全量（含其它页，配合 checkboxConfig.reserve 可跨页保留）在前，
//   再追加表格独有行（临时新增行只存在于表格实例内），按主键去重后同键以本地行为准；
//   远程模式仅当前已加载页；表格实例未就绪时回退渲染数据
const getSelectionRows = () => {
  const gridRows = gridRef.value?.getFullData?.() || [];
  const localRows = isRemoteMode.value ? [] : localProcessedData.value || [];
  const rows = mergeRowsByKey([localRows, gridRows]);
  return rows.length ? rows : renderData.value || [];
};

// 表格当前选中记录（含 reserve 跨页保留行），用于同步 useSelection 内部状态
const getCheckedRowsWithReserve = (grid) =>
  mergeReservedRows(
    grid?.getCheckboxRecords?.(),
    grid?.getCheckboxReserveRecords?.(),
  );

// 行主键索引：一次 O(n) 建表，回填选中时按 key O(1) 命中，避免逐值遍历全表
const buildLoadedRowKeyMap = (rows) => {
  const map = new Map();
  (rows || []).forEach((row) => {
    const key = resolveSelectionKey(row);
    if (key !== undefined && key !== null) map.set(key, row);
  });
  return map;
};

// 绑定值 → 当前页行（按 key 匹配 + 去重，保持绑定值顺序）
const pickSelectedRows = (values, keyMap) => {
  const seen = new Set();
  const rows = [];
  (Array.isArray(values) ? values : []).forEach((value) => {
    const key = resolveSelectionKey(value);
    if (key === undefined || key === null || seen.has(key)) return;
    const row = keyMap.get(key);
    if (!row) return;
    seen.add(key);
    rows.push(row);
  });
  return rows;
};

// 绑定值 → 多选选中态
//   restore=true（数据装载后恢复）：仅按键补勾，不整体清空 —— 保留 checkboxConfig.reserve
//     的跨页已选行；绑定值为空时直接跳过，不打断原有选中
//   其余（父级外部改写）：以绑定值为准整体覆盖（含清空）
// setCheckboxRow 不派发 checkbox-change，需主动同步 useSelection 内部状态
const applySelectedRowsFromModel = (restore = false) => {
  const values = Array.isArray(selectedRowsModel.value)
    ? selectedRowsModel.value
    : [];
  if (restore && !values.length) return;
  const grid = gridRef.value;
  if (!grid) return;
  const rows = pickSelectedRows(values, buildLoadedRowKeyMap(getSelectionRows()));
  if (restore) {
    if (rows.length) grid.setCheckboxRow?.(rows, true);
    // 以 vxe 记录为准（reserve 时包含其它页保留行），避免内部收集状态与表格不一致
    selectionChange(getCheckedRowsWithReserve(grid));
  } else {
    grid.clearCheckboxRow?.();
    if (rows.length) grid.setCheckboxRow?.(rows, true);
    selectionChange(rows);
  }
  // 表格选中态已与绑定值对齐，刷新同值快照：后续父级清空（[]）才能与当前值区分开
  lastPushedSelectedRows = values;
};

// 绑定值 → 单选选中态
const applySelectedRowFromModel = (restore = false) => {
  const value = selectedRowModel.value;
  const isEmpty = value === null || value === undefined || value === "";
  const grid = gridRef.value;
  if (!grid) return;
  if (isEmpty) {
    // 恢复场景（数据装载）不做清空，避免打断用户重载期间的操作
    if (restore) return;
    grid.clearRadioRow?.();
    radioChange(null);
    lastPushedSelectedRow = value;
    return;
  }
  const key = resolveSelectionKey(value);
  const row =
    key === undefined || key === null
      ? null
      : buildLoadedRowKeyMap(getSelectionRows()).get(key) || null;
  if (!row) {
    // 恢复场景目标行可能不在当前页，保留现有选中不做清空
    if (restore) return;
    grid.clearRadioRow?.();
    radioChange(null);
    lastPushedSelectedRow = value;
    return;
  }
  grid.setRadioRow?.(row);
  radioChange(row);
  // 刷新同值快照：初始预置 / 外部改写后，父级再把值清为 null 时不会被误判为同值而跳过
  lastPushedSelectedRow = value;
};

// 绑定值 → 表格选中态（restore=true：数据装载 / 实例就绪后按非空绑定值恢复选中）
const applySelectionFromModels = (restore = false) => {
  applySelectedRowsFromModel(restore);
  applySelectedRowFromModel(restore);
};

// 数据刷新时清空选中：vxe-grid reserve:false 会清除选中 UI，同步清空对外暴露的选中数据
// 同时清除校验状态：vxe 的 validErrorMaps 按 rowid:colid 保存，远程重新请求/本地过滤排序/
// 翻页导致数据替换后旧错误不会自动清除，会残留在已合法（甚至已不存在）的单元格上
// 变更跟踪：数据被外部替换时 vxe loadData 重置插入/删除/修改三态 → 重算脏状态并刷新基线快照
watch(
  renderData,
  () => {
    clearSelection();
    gridRef.value?.clearValidate?.();
    // nextTick 等 vxe-grid 完成新数据装载后再取 fullData（否则拿到的是旧数据）
    nextTick(() => {
      if (!gridRef.value?.getRecordset) return;
      // 数据替换会销毁所有编辑态：拆除编辑会话，丢弃常驻编辑未写回输入，
      // 由 recordset 单独裁决（新数据才是事实来源）
      clearEditSessions();
      resetAlwaysEditValues();
      // 基线取数据源本身（此时尚未重插临时行），取消时不会把新增行当成基础数据
      refreshBaseline();
      // 数据装载完成后恢复「当前页」的临时新增行（翻页/切页大小/刷新/过滤后不丢失）
      restoreTempRows();
      // 按绑定值恢复选中（远程模式数据后到、跨页返回时也能正确回填）
      applySelectionFromModels(true);
      recomputeChanged();
    });
  },
  { immediate: true },
);

// ========== 绑定值外部写入监听 ==========
// 仅处理父级对绑定值的外部改写（用户勾选已在事件回调中即时抛出）：
// 与最近一次抛出值相同（v-model 同值回写）时跳过，避免重复 clear + set 引起选中闪动与多余开销。
watch(selectedRowsModel, (val) => {
  if (isSameSelectionValues(val, lastPushedSelectedRows)) return;
  applySelectedRowsFromModel();
});
watch(selectedRowModel, (val) => {
  if (isSameSelectionValue(val, lastPushedSelectedRow)) return;
  applySelectedRowFromModel();
});
// 表格实例就绪（列配置预取完成、骨架屏消失）后补一次按绑定值恢复选中。
// nextTick 等 vxe 完成挂载期数据装载，否则回填时行尚未就绪
watch(gridRef, () => nextTick(() => applySelectionFromModels(true)), {
  flush: "post",
});

// 实际分页配置：远程用 useTable.pageable；静态+分页用 localPager（total 同步 data.length）；否则原样
// 两种模式的 total 都叠加临时行净增量（insertAt/remove 的临时数据不入后端 total / props.data）
const currentPager = computed(() => {
  if (isRemoteMode.value) {
    const pg = tableHook.pageable.value || {};
    return {
      currentPage: pg.pageNum || 1,
      pageSize: pg.pageSize || 10,
      total: Math.max(0, (pg.total || 0) + tempRowDelta.value),
      pageSizes: props.pagerConfig?.pageSizes || [10, 20, 50, 100],
    };
  }
  if (props.pagination) {
    return {
      currentPage: localPager.value.currentPage,
      pageSize: localPager.value.pageSize,
      // total 基于本地过滤+排序后的数据（过滤后总数随之变化）+ 临时行净增量
      total: Math.max(0, localProcessedData.value.length + tempRowDelta.value),
      pageSizes: localPager.value.pageSizes || [10, 20, 50, 100],
    };
  }
  return props.pagerConfig;
});

// 当前页为空时，提示最近的未保存临时行所属页；不自动跳页，由用户点击返回。
const emptyTempPage = computed(() => {
  if (!props.pagination || renderData.value?.length) return null;
  const currentPage = Number(currentPager.value?.currentPage) || 1;
  const pages = [...tempRowsByPage.keys()].filter(
    (pageNum) => pageNum !== currentPage && tempRowsByPage.get(pageNum)?.length,
  );
  if (!pages.length) return null;
  pages.sort(
    (a, b) => Math.abs(a - currentPage) - Math.abs(b - currentPage) || a - b,
  );
  return pages[0];
});
const emptyText = computed(() =>
  emptyTempPage.value
    ? `当前页暂无数据，未保存新增行在第 ${emptyTempPage.value} 页`
    : "暂无数据",
);

// ========== 默认参数同步 ==========
// 把 initParam 默认值同步到 useTable 与 vxe-grid UI（分页/排序/过滤），首屏请求前调用
// 按步骤拆分（步骤1~4），保持原有逻辑不变

// 解析 initParam 排序参数：sortField/sortOrder 字符串 → 字段数组 + 顺序数组
const parseInitSort = (ip) => {
  const sortFields = ip.sortField
    ? String(ip.sortField)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const sortOrders = ip.sortField
    ? String(ip.sortOrder || "")
        .split(",")
        .map((s) => s.trim())
    : [];
  return { sortFields, sortOrders };
};

// 1) 分页默认值 → tableHook.pageable
const applyInitPager = (ip) => {
  if (!props.pagination || !tableHook.pageable.value) return;
  if (ip.pageNum != null)
    tableHook.pageable.value.pageNum = Number(ip.pageNum) || 1;
  if (ip.pageSize != null)
    tableHook.pageable.value.pageSize = Number(ip.pageSize) || 10;
};

// 2) 排序默认值 → 写入 searchParam（复用 sortStateToParams，遵循 sortParamConfig）
const applyInitSortDefault = (sortFields, sortOrders) => {
  if (!sortFields.length) return;
  const sp = tableHook.searchParam.value;
  const initSorts = sortFields.map((f, i) => ({
    field: f,
    order: sortOrders[i] || "asc",
  }));
  const { params: sortParams, paramKeys } = sortStateToParams(
    initSorts,
    props.sortParamConfig,
  );
  Object.keys(sortParams).forEach((k) => {
    sp[k] = sortParams[k];
  });
  paramKeys.forEach((k) => lastSortParamKeys.add(k));
};

// 3) 列过滤默认值 → 写入 searchParam（基于 initParam.filters 构造 fakeFilters，再走 filterStateToParams）
const applyInitFiltersDefault = (ip) => {
  if (!ip.filters || typeof ip.filters !== "object") return;
  const sp = tableHook.searchParam.value;
  const fakeFilters = [];
  Object.keys(ip.filters).forEach((field) => {
    // 从 mergedColumns 查找列：原始 props.columns 中 filterType 简写列尚未注入
    // filterRender，直接按 field 查找会漏掉它们的默认过滤参数（首屏请求缺失）
    const col = findColumnByField(mergedColumns.value || [], field);
    const fName = col && col.filterRender && col.filterRender.name;
    if (!fName || !FILTER_DEFAULTS[fName]) return;
    const defaultVal = ip.filters[field];
    const data = buildFilterDataFromDefault(fName, defaultVal);
    if (!data) return;
    fakeFilters.push({
      field,
      // paramKey 默认取 field，可通过列 params.defParamKey 自定义
      paramKey: resolveParamKey(col, field),
      title: (col && col.title) || field,
      type: fName,
      data,
      // 透传 filterRender.props，供 filterStateToParams 读取区间类的 emptyValue 等
      props: col && col.filterRender ? col.filterRender.props : undefined,
      active: isFilterActive(fName, data),
    });
  });
  const { params: filterParams, paramKeys } = filterStateToParams(fakeFilters);
  Object.keys(filterParams).forEach((k) => {
    sp[k] = filterParams[k];
  });
  paramKeys.forEach((k) => lastFilterParamKeys.add(k));
};

// 4) nextTick 中同步 vxe-grid UI 状态（sort 图标 + 过滤图标高亮）
const applyInitVxeUIState = (sortFields, sortOrders) => {
  nextTick(() => {
    try {
      const $table = gridRef.value;
      if (!$table) return;
      // 4a) 同步排序 UI（让 sort 图标高亮）
      if (sortFields.length && $table.sort) {
        sortFields.forEach((f, i) => {
          const order = sortOrders[i] || "asc";
          try {
            $table.sort(f, order);
          } catch (e) {
            /* ignore */
          }
        });
      }
      // 4b) 列过滤 UI 已由 mergedColumns 注入默认 data+checked，仅需手动同步图标高亮
      //     （部分 vxe 版本不自动加 is--filter-active）
      syncFilterHeaderClass();
    } finally {
      // 4c) UI 同步完成，解除 guard（必须解除，避免后续 sort-change 被永久跳过）
      isApplyingDefaults.value = false;
    }
    // 4d) 本地过滤排序开关开启：默认过滤/排序已同步到 vxe UI 状态，触发本地重算
    // （开关关闭时数据由后端过滤排序，无需处理）
    if (props.localFilterSort && !filterBootstrapPending.value) {
      bumpLocalFilterSort({ immediate: true });
      // vxe 可能在自身的 nextTick 中才完成 filter checked 状态的最终应用，
      // 此处 nextTick 收集到的可能仍是 checked=false 的中间态。
      // 延迟一拍（宏任务）确保收集到最终的激活状态，避免首屏本地过滤
      // 与用户首次交互后的结果不一致（如默认过滤首屏未生效、交互后才生效）。
      setTimeout(() => bumpLocalFilterSort({ immediate: true }), 0);
    }
  });
};

// applyInitParam 总入口：按步骤调用各步骤函数
const applyInitParam = () => {
  const ip = props.initParam || {};
  const hasInit = Object.keys(ip).length > 0;
  if (!hasInit) return;

  // 标记正在应用默认值，防止 vxe sort() 触发 sort-change → 重复请求
  isApplyingDefaults.value = true;

  const { sortFields, sortOrders } = parseInitSort(ip);

  // 1) 分页默认值
  applyInitPager(ip);
  // 2) 排序默认值 → 写入 searchParam
  applyInitSortDefault(sortFields, sortOrders);
  // 3) 列过滤默认值 → 写入 searchParam
  applyInitFiltersDefault(ip);
  // 4) nextTick 中同步 vxe-grid UI 状态
  applyInitVxeUIState(sortFields, sortOrders);
};

// 防止 applyInitParam 中的 vxe sort() 触发 sort-change → 重复请求
const isApplyingDefaults = ref(false);

// 挂载后自动发起首次请求（仅远程模式且 requestAuto=true）
onMounted(() => {
  applyInitParam();
  // 包装 $table.showValidTooltip：统一接管「编辑态即时校验 + 提交兜底」两条浮层路径的左缘对齐
  patchShowValidTooltip();
  // 新的过滤模型 / 持久化启用：等缓存加载完成后再发起首次请求（有缓存则首屏即带缓存条件）
  if (filterBootstrapPending.value) {
    bootstrapFilterStateModel();
    return;
  }
  // 本地过滤排序开关开启：挂载完成后收集一次过滤/排序状态（覆盖 initParam 默认值与
  // sortConfig.defaultSort 等 vxe 挂载期应用的状态）；挂载阶段同步应用，不闪 loading
  if (props.localFilterSort) bumpLocalFilterSort({ immediate: true });
  if (isRemoteMode.value && props.requestAuto) {
    // 注：updatedTotalParam 把 searchParam（含默认 filter/sort）同步到 totalParam，
    // 否则 getTableList 只发 pageParam 会丢失 filter/sort 默认值
    tableHook.updatedTotalParam();
    tableHook.getTableList();
  }
  // 把默认过滤状态同步给 v-model:filters 监听方（等待 vxe 列初始化完成后再读取；
  // 与父级已有状态相同则跳过）
  seedFilterModelWhenReady();
  // 注：变更跟踪的基线初始化由 watch(renderData, { immediate: true }) 的首次回调
  // 覆盖（其 nextTick 在挂载完成后执行、gridRef 已就绪），此处无需重复
});

// requestApi 变化时（外部动态切换数据源）重新拉取数据
watch(
  () => props.requestApi,
  (api, oldApi) => {
    if (api !== oldApi && isRemoteMode.value && props.requestAuto) {
      if (tableHook.pageable.value) tableHook.pageable.value.pageNum = 1;
      tableHook.getTableList();
    }
  },
);

// ========== 过滤 popover 二次定位 + 滚动跟随 ==========
// vxe transfer=true 下面板 clamp 时 viewport/document 坐标混用，水平滚动时首尾列
// 弹窗会超出视口；且面板 absolute 定位到 body 后不随外层滚动容器滚动，需
// 「基准快照 + delta 增量」方式跟随。实现已抽离至 composables/useFilterPanelPosition.js
// （仅依赖 gridRef，内部注册 window / body wrapper 滚动监听）。
const { openFilterPanel, closeFilterPanel } = useFilterPanelPosition(gridRef);

// ========== 过滤面板 visible 处理 ==========
// 面板打开：恢复其他列草稿 + 保存当前列快照 + bump 计数器 + 二次定位面板
const handleFilterPanelOpen = (column) => {
  // 0) 恢复其他列的未确认快照（切换列时清除草稿，与 vxe-table 过滤逻辑一致）
  const $table = gridRef.value;
  if ($table && $table.getColumns) {
    $table.getColumns().forEach((col) => {
      if (col.id !== column.id && pendingFilterSnapshots[col.id]) {
        restoreFilterSnapshot(pendingFilterSnapshots, col);
      }
    });
  }
  // 1) 保存当前列快照（用于关闭未确认时恢复）
  saveFilterSnapshot(pendingFilterSnapshots, column);
  // 2) bump 计数器强制 FilterCheckbox 重新拉取（避免复用串列 / 级联数据陈旧）
  const field = column.field;
  if (field) bumpFilterRefetchCounter(field);
  // 3) 记录当前打开的列并二次 clamp 面板位置（滚动跟随由 composable 内部接管）
  openFilterPanel(column);
};

// 面板关闭：若快照仍存在（未点击确定），恢复到打开前状态
const handleFilterPanelClose = (column) => {
  // 停止滚动跟随追踪（面板已关闭，不再需要重定位）
  closeFilterPanel();
  if (!pendingFilterSnapshots[column.id]) return;
  // nextTick + setTimeout 确保 vxe 内部设置 opt.checked 之后再恢复（优先级最后）
  nextTick(() => {
    setTimeout(() => {
      restoreFilterSnapshot(pendingFilterSnapshots, column);
      syncFilterHeaderClass();
    }, 0);
  });
};

// 过滤面板打开后聚焦面板内第一个输入框/文本域：
// 覆盖 FilterInput / FilterCheckbox 搜索框 / FilterDateRange / FilterNumberRange，
// 用户打开面板即可直接输入，无需再点一次输入框。
// 注意：filterConfig.transfer=true 时面板被 Teleport 到 body，必须 document 级查询；
// vxe 给可见面板加 is--active 类，用它定位当前面板。
const focusFirstFilterInput = (column) => {
  const findPanel = () => {
    const active = Array.from(
      document.querySelectorAll(".vxe-table--filter-wrapper.is--active"),
    );
    if (!active.length) return null;
    if (active.length === 1) return active[0];
    // 多个 grid 同时打开过滤面板时，取离当前列头最近的面板
    const colId = column && column.id;
    const rootEl = gridRef.value?.getEl?.();
    const th = colId && rootEl ? rootEl.querySelector(`th[colid="${colId}"]`) : null;
    if (!th) return active[0];
    const tr = th.getBoundingClientRect();
    let best = active[0];
    let bestDist = Infinity;
    for (const w of active) {
      const r = w.getBoundingClientRect();
      const d = Math.abs(r.top - tr.top) + Math.abs(r.left - tr.left);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }
    return best;
  };
  const tryFocus = () => {
    const panel = findPanel();
    const input = panel?.querySelector?.("input, textarea");
    if (input && typeof input.focus === "function") {
      input.focus();
      return true;
    }
    return false;
  };
  nextTick(() => {
    // 面板内容随 Vue 渲染挂载，首帧可能尚未就绪 → 延迟一拍重试
    if (!tryFocus()) setTimeout(tryFocus, 0);
  });
};

const onFilterVisible = (payload) => {
  if (!payload || !payload.column) return;
  const column = payload.column;
  if (payload.visible) {
    // 过滤面板打开期间开启弹出面板保护：面板内弹层（如 FilterDateRange 的
    // el-date-picker 下拉）被点击时不触发 vxe 误关整个过滤面板
    startPopupClearGuard();
    handleFilterPanelOpen(column);
    // 等面板内容挂载完成后聚焦首个输入框
    focusFirstFilterInput(column);
  } else {
    stopPopupClearGuard();
    handleFilterPanelClose(column);
  }
};

// 上一次过滤写入的 key，下次应用时用来清掉已失效的过滤参数（不影响外部 searchParam）
const lastFilterParamKeys = new Set();

// 手动同步列头过滤图标高亮 class（部分 vxe 版本不自动加 is--filter-active）
// 关键：用 opt.checked（仅「确认」后高亮），非 isFilterActive(data)（避免草稿导致高亮）
const FILTER_ACTIVE_CLASS = "is--filter-active";
const syncFilterHeaderClass = () => {
  const $table = gridRef.value;
  if (!$table || !$table.getColumns) return;
  const cols = $table.getColumns();
  cols.forEach((col) => {
    const fName = col.filterRender && col.filterRender.name;
    if (!fName || !FILTER_DEFAULTS[fName]) return;
    const isActive = (col.filters || []).some((opt) => opt.checked);
    // col.id 是 vxe 内部列标识（如 "col_17"，已含前缀），直接作为 class 选择器
    const colId = col.id;
    const headerCol = colId
      ? document.querySelector(`.vxe-header--column.${colId}`)
      : null;
    if (headerCol) {
      if (isActive) headerCol.classList.add(FILTER_ACTIVE_CLASS);
      else headerCol.classList.remove(FILTER_ACTIVE_CLASS);
    }
  });
};

// 同步参数到 searchParam：清掉上轮失效 key、写入本轮 key、更新 key 集合
// 复用于 applyFilterStateAndSearch / applySortStateAndSearch / handleToolbarRefresh
const syncParamsToSearchParam = (params, paramKeys, lastKeys) => {
  const sp = tableHook.searchParam.value;
  // 1) 清掉上一轮写入但本轮已失效的 key
  lastKeys.forEach((k) => {
    if (!paramKeys.has(k)) {
      delete sp[k];
    }
  });
  // 2) 写入本轮生效的 key
  Object.keys(params).forEach((k) => {
    sp[k] = params[k];
  });
  // 3) 同步本轮 key 集合
  lastKeys.clear();
  paramKeys.forEach((k) => lastKeys.add(k));
};

// 列过滤联动：localFilterSort=true 本地过滤；否则后端参与走 requestApi 远程检索
// （未传 requestApi 时仅抛 filter-confirm 事件由外部自行处理）
const applyFilterStateAndSearch = (filterSortPayload, options = {}) => {
  // 始终先记录最新过滤 key（切换开关/数据源后参数状态仍能保持正确）
  const { params: filterParams, paramKeys } = filterStateToParams(
    filterSortPayload?.filters || [],
  );
  const shouldSearch = options.search !== false;

  if (props.localFilterSort) {
    // 本地模式：后端不参与，bump 触发 localProcessedData 重新收集过滤状态并本地过滤
    if (shouldSearch) bumpLocalFilterSort();
    return;
  }

  // 开关关闭但未传 requestApi：无后端可请求，仅抛事件，外部自行过滤
  if (!isRemoteMode.value) return;

  // 1~3) 同步过滤参数到 searchParam（清失效 key + 写本轮 key + 更新 key 集合）
  syncParamsToSearchParam(filterParams, paramKeys, lastFilterParamKeys);

  // 4) useTable.search：pageNum 重置为 1 → 更新 totalParam → getTableList
  if (shouldSearch) tableHook.search();
};

// 获取当前表头过滤的扁平参数对象 { params, paramKeys }（不含排序），供外部读取
const getFilterParams = () => {
  const { filters } = getFilterSortState();
  return filterStateToParams(filters);
};

// 上一轮排序写入的 key（随 sortParamConfig 动态变化），与过滤 key 集合互不重叠
const lastSortParamKeys = new Set();

// 列排序联动：localFilterSort=true 本地排序；否则后端参与走 requestApi 远程排序
const applySortStateAndSearch = (sorts) => {
  const { params: sortParams, paramKeys } = sortStateToParams(sorts);
  if (props.localFilterSort) {
    // 本地模式：后端不参与，bump 触发 localProcessedData 重新收集排序状态并本地排序
    // 排序改变结果顺序，静态分页重置到第一页（与下方远程 search() 语义一致）；
    // 远程模式（传 requestApi）本地只排当前页，不在此翻页，避免触发额外请求
    if (!isRemoteMode.value && props.pagination) {
      localPager.value.currentPage = 1;
    }
    bumpLocalFilterSort();
    return;
  }

  // 开关关闭但未传 requestApi：无后端可请求（sortConfig.remote=false 时由 vxe 原生排序）
  if (!isRemoteMode.value) return;

  // 1~3) 同步排序参数到 searchParam（清失效 key + 写本轮 key + 更新 key 集合）
  syncParamsToSearchParam(sortParams, paramKeys, lastSortParamKeys);

  // 4) 排序变化通常意味着结果顺序完全改变，重置到第一页
  tableHook.search();
};

// vxe-grid @sort-change：远程模式联动 useTable，始终抛出 sort-change 事件
const onSortChange = (payload) => {
  // 多列排序时 vxe 逐列触发，统一通过 getSortColumns() 拿当前所有已排序列
  const $table = gridRef.value;
  const sorts = $table && $table.getSortColumns ? $table.getSortColumns() : [];
  // 初始化期间 vxe sort() 也会触发 sort-change，跳过联动避免重复请求
  if (!isApplyingDefaults.value) {
    applySortStateAndSearch(sorts);
  }
  emit("sort-change", payload);
};

// 重置单列过滤 data：恢复到 initParam.filters 默认值，无则回退 FILTER_DEFAULTS
// 复用于 resetColumnFilter（单列）与 resetAllFilter（遍历所有列）
const resetColumnFiltersData = (col) => {
  const fName = col.filterRender && col.filterRender.name;
  if (!fName || !FILTER_DEFAULTS[fName]) return;
  const defaultData = getColumnDefaultData(col.field, fName, props.initParam);
  (col.filters || []).forEach((opt) => {
    if (defaultData) {
      if (opt.data) Object.assign(opt.data, defaultData);
      else opt.data = { ...defaultData };
    } else {
      const fac = FILTER_DEFAULTS[fName];
      if (opt.data) Object.assign(opt.data, fac());
      else opt.data = fac();
    }
    // checked 基于 data 是否有值
    opt.checked = isFilterActive(fName, opt.data);
  });
};

// 解析面板上下文里的列对象；对外也支持文档约定的 { field } 形式
const resolveFilterResetColumn = (params) => {
  if (!params) return null;
  if (params.column) return params.column;
  if (!params.field) return null;
  const cols = gridRef.value?.getColumns?.() || [];
  return cols.find((col) => col && col.field === params.field) || null;
};

// 重置指定列的过滤条件：恢复到 initParam.filters 中的默认值（而非清空），无则回退 FILTER_DEFAULTS
const resetColumnFilter = (params) => {
  const col = resolveFilterResetColumn(params);
  if (!col) return;
  resetColumnFiltersData(col);
};

// 重置所有列的过滤条件（恢复默认值，逻辑同上）
const resetAllFilter = () => {
  const $table = gridRef.value;
  if (!$table) return;
  const cols = $table.getColumns ? $table.getColumns() : [];
  cols.forEach((col) => resetColumnFiltersData(col));
};

// ========== 过滤选项远程拉取 ==========
// FilterCheckbox 面板打开时调用 requestFilterAPI 获取选项，按 filterOptionKeys 映射为 { label, value }
// requestFilterAPI 接收组合参数 { field, filters }（详细见 README）

// 收集 FilterCheckbox 列当前过滤值，形成组合参数（支持多列级联过滤）
// excludeField：排除指定列（拉取该列选项时传入自身 field）——
//   选项源需按「其他列」条件级联，不能携带自身列已确认的勾选值，
//   否则确认 A 后重开面板，后端按 { 自身列: ['A'] } 返回选项导致只剩 A
const collectCheckboxFilterParams = (excludeField) => {
  const $table = gridRef.value;
  if (!$table || !$table.getColumns) return {};
  const cols = $table.getColumns();
  // vxe-grid getColumns() 不保留自定义 params 扩展属性，从原始列配置查找
  const fieldToParamKey = buildFieldToParamKeyMap();
  const params = {};
  cols.forEach((col) => {
    if (excludeField && col.field === excludeField) return;
    const fName = col.filterRender && col.filterRender.name;
    if (fName !== "FilterCheckbox") return;
    const paramKey = fieldToParamKey.get(col.field) || col.field;
    if (!paramKey) return;
    // 仅收集 opt.checked=true（已确认）的过滤值，避免草稿传到远程接口（级联场景）
    const vals = (col.filters || []).flatMap((opt) => {
      if (!opt.checked) return [];
      const v = opt.data && opt.data.values;
      return Array.isArray(v) ? v.filter((x) => x != null && x !== "") : [];
    });
    // 仅非空数组才写入参数
    if (vals.length > 0) {
      params[paramKey] = vals;
    }
  });
  return params;
};

// ========== 本地模式：从全量数据提取 FilterCheckbox 选项 ==========
// localFilterSort=true 且列未配置静态 options（或为空数组）时，
// 从「前端分页前的全部数据」（localSourceData）中提取该列的去重值作为勾选项。
// 关键：提取时应用其他列「已确认」的过滤条件（列间级联仍然生效），
// 但排除当前列自身的过滤条件 —— 该列确认过滤后再次打开面板，
// 选项仍为过滤前的完整集合，不会出现「越筛越少、无法取消」的问题。
const getLocalCheckboxOptions = (field) => {
  if (!props.localFilterSort || !field) return [];
  const all = localSourceData.value || [];
  if (!all.length) return [];
  const { filters } = getFilterSortState();
  // 单趟融合提取 + 记忆化（实现见 localFilterSort.js）：
  // 内部自动排除 field 自身列过滤；重复打开面板且其他列条件/数据未变时命中缓存
  return extractCheckboxOptions(all, field, filters);
};

// 自定义过滤选项方法：未传 requestFilterAPI 时作为 FilterCheckbox 的回退数据源
// 支持函数直接作为 checkbox 方法，也支持按 field / 类型 / default 索引的对象方法表
const getCustomFilterMethod = (field) => {
  const methods = props.customFilterMethods;
  if (typeof methods === "function") return methods;
  if (!methods || typeof methods !== "object") return null;
  const candidates = [field, "FilterCheckbox", "checkbox", "default"];
  for (const key of candidates) {
    if (key != null && typeof methods[key] === "function") {
      return methods[key].bind(methods);
    }
  }
  return null;
};

const hasFilterOptionRequest = (field) =>
  typeof props.requestFilterAPI === "function" ||
  typeof getCustomFilterMethod(field) === "function";

// query 缺省（旧式全量调用）：请求方法收到 { field, filters }，返回映射后的选项数组。
// 数据源：优先 requestFilterAPI；未传时回退 customFilterMethods（仅 FilterCheckbox 使用）。
// query = { keyword, pageNum, pageSize }（分页/联想搜索调用）：额外透传分页与关键字参数，
//   返回 { options, total, paged }；后端若仍只返回数组则 paged=false（单页兜底，兼容渐进接入）。
const fetchFilterOptions = async (field, query = null) => {
  // 本地过滤排序模式：后端不参与，禁止调用 requestFilterAPI，
  // FilterCheckbox 自动回退到列配置 filterRender.props.options 静态选项；
  // 静态 options 也未配置时，由 FilterCheckbox 调 getLocalCheckboxOptions 从全量数据提取
  if (props.localFilterSort) return null;
  const optionRequest =
    typeof props.requestFilterAPI === "function"
      ? props.requestFilterAPI
      : getCustomFilterMethod(field);
  if (typeof optionRequest !== "function") return null;
  try {
    // 排除当前列自身的过滤：选项按「其他列」条件级联（与本地提取语义一致），
    // 自身已确认的勾选值不参与选项源过滤，确保确认后重开仍返回完整选项集合
    const filters = collectCheckboxFilterParams(field);
    const apiParams = { field, filters };
    const isPagedCall = !!(query && query.pageNum != null);
    if (isPagedCall) {
      apiParams.keyword = query.keyword ?? "";
      apiParams.pageNum = query.pageNum;
      apiParams.pageSize = query.pageSize;
    }
    let res = await optionRequest(apiParams);
    // filterDataCallback 对原始数据二次处理（提取 data / 重命名 / 过滤无效项等）
    if (typeof props.filterDataCallback === "function") {
      res = props.filterDataCallback(res);
    }
    const keys = props.filterOptionKeys || {};
    const labelKey = keys.label || "label";
    const valueKey = keys.value || "value";
    const mapRows = (rows) =>
      (Array.isArray(rows) ? rows : []).map((item) => ({
        label: item[labelKey],
        value: item[valueKey],
      }));

    if (!isPagedCall) {
      return mapRows(Array.isArray(res) ? res : []);
    }
    const { rows, total, paged } = normalizeRemoteFilterResult(res);
    return { options: mapRows(rows), total, paged };
  } catch (e) {
    return null;
  }
};

// 应用过滤状态并同步表头高亮 class：复用于 emitConfirm/emitReset/emitResetAll
const applyFilterAndSyncHeader = (payload) => {
  applyFilterStateAndSearch(payload);
  nextTick(() => syncFilterHeaderClass());
  // 同步规范过滤模型（v-model:filters）并按配置持久化
  syncFilterModelFromPayload(payload);
};

// 向过滤渲染器面板提供上下文（provide/inject 跨 vxe 的 Teleport 仍按组件树生效）
provide("tableProFilterContext", {
  gather: getFilterSortState,
  fetchFilterOptions,
  // 本地过滤排序模式下，未配置静态 options 时从分页前全量数据提取勾选项
  getLocalCheckboxOptions,
  // 是否启用远程/自定义过滤选项（FilterCheckbox 据此决定远程/静态模式）：
  // 本地过滤排序开关开启时恒为 false（不触发选项接口，回退静态 options）
  hasRemoteFilterAPI: (field) =>
    !props.localFilterSort && hasFilterOptionRequest(field),
  // 每列重新拉取计数器：面板打开 bump 一次，FilterCheckbox 监听后强制重新 fetch
  filterRefetchCounter,
  clearCurrent: resetColumnFilter,
  clearAll: resetAllFilter,
  emitConfirm: (params) => {
    // 清除快照（确认的改动保留，面板关闭时不再恢复）
    const col = params && params.column;
    if (col) clearFilterSnapshot(pendingFilterSnapshots, col);
    const payload = getFilterSortState();
    applyFilterAndSyncHeader(payload);
    emit("filter-confirm", payload);
  },
  emitReset: (params) => {
    const col = params && params.column;
    // 更新快照为重置后的状态（重置立即生效，后续关闭面板不再恢复到重置前）
    if (col) updateFilterSnapshot(pendingFilterSnapshots, col);
    const info = col ? { field: col.field, title: col.title } : {};
    const payload = { column: info, ...getFilterSortState() };
    applyFilterAndSyncHeader(payload);
    emit("filter-reset", payload);
    // 重置会改变面板内容（如清空输入值），vxe 可能重新定位面板 top。
    // 箭头空间偏移已通过 transform: translateY 施加，vxe 改写 top 不会丢失该偏移，
    // 这里重新 clamp 仅为保证面板仍在视口边界内。
    if (col) openFilterPanel(col);
  },
  emitResetAll: () => {
    const payload = getFilterSortState();
    applyFilterAndSyncHeader(payload);
    emit("filter-reset-all", payload);
  },
  closePanel: (params) =>
    params &&
    params.$table &&
    params.$table.closeFilter &&
    params.$table.closeFilter(),
});

// ========== 工具栏「刷新」按钮处理 ==========
// vxe-table 内置刷新按钮不触发 toolbar-button-click，而是调用 refreshOptions.queryMethod
const handleToolbarRefresh = () => {
  const state = getFilterSortState();
  emit("refresh", state);
  if (isRemoteMode.value) {
    // 重新同步过滤参数到 searchParam（确保默认值/用户修改值不丢失）
    const { params: filterParams, paramKeys } = filterStateToParams(
      state.filters,
    );
    syncParamsToSearchParam(filterParams, paramKeys, lastFilterParamKeys);
    // updatedTotalParam 把 searchParam（含过滤/排序）同步到 totalParam
    tableHook.updatedTotalParam();
    return tableHook.getTableList();
  }
  return Promise.resolve();
};

// ========== 工具栏按钮点击（toolbarConfig.buttons 自定义按钮）==========
const onToolbarButtonClick = ({ code, button }) => {
  emit("toolbar-button-click", { code, button });
};

// ========== 单选/多选事件：收集选中数据 + 同步 v-model + 透传事件 ==========
// records 为当前页选中记录；reserve 跨页保留行在 reserves 中，需合并为完整选中集合
const onCheckboxChange = (e) => {
  const records = mergeReservedRows(e?.records, e?.reserves);
  selectionChange(records);
  syncSelectedRowsModel(records);
  emit("checkbox-change", e);
};
const onCheckboxAll = (e) => {
  const records = mergeReservedRows(e?.records, e?.reserves);
  selectionChange(records);
  syncSelectedRowsModel(records);
  emit("checkbox-all", e);
};
const onRadioChange = (e) => {
  const row = e?.row || null;
  radioChange(row);
  syncSelectedRowModel(row);
  emit("radio-change", e);
};

// 对外单列重置：重置并应用（面板内部使用纯重置 resetColumnFilter，由 emitReset 统一应用一次）
const resetColumnFilterAndApply = (params) => {
  const col = resolveFilterResetColumn(params);
  if (!col) return;
  resetColumnFilter(params);
  applyFilterAndSyncHeader(getFilterSortState());
};

// 重置所有列过滤并应用：同步规范模型 / 查询参数 / 持久化（对外 resetAllFilter 与工具栏共用）
const resetAllFilterAndApply = () => {
  resetAllFilter();
  // 清除所有待恢复的快照（工具栏重置优先于面板草稿）
  Object.keys(pendingFilterSnapshots).forEach((k) => {
    delete pendingFilterSnapshots[k];
  });
  const payload = getFilterSortState();
  applyFilterAndSyncHeader(payload);
  return payload;
};

// 内置「重置过滤」工具按钮：清空所有列过滤条件并触发重置事件
const onResetAllFilter = () => {
  const payload = resetAllFilterAndApply();
  emit("filter-reset-all", payload);
  emit("reset-filter", payload);
};

// 是否存在列过滤配置（递归 children，让子列过滤也能触发「重置过滤」按钮显示）
const hasColumnFilter = computed(() => {
  let has = false
  const visit = (cols) => {
    ;(cols || []).forEach((col) => {
      if (!col || typeof col !== 'object') return
      if (col.filters && col.filters.length > 0 && col.filterRender) has = true
      if (Array.isArray(col.children) && col.children.length) visit(col.children)
    })
  }
  visit(mergedColumns.value || [])
  return has
})

// ========== 工具栏配置（vxe-grid 配置式）==========
// TablePro 已显式实现的插槽：通用透传时排除，避免动态模板重复定义同名插槽
const EXPLICIT_SLOT_NAMES = new Set([
  "customLoading",
  "empty",
  "pager",
  ...Object.values(TOOLBAR_SUBSLOT_MAP),
]);
// buttons / toolSuffix 两个包装插槽带扩展逻辑（选中上下文 / 内置按钮），
// 其余 4 个纯透传插槽由映射驱动，避免模板与映射表各维护一份插槽名
const TOOLBAR_PASSTHROUGH_KEYS = Object.keys(TOOLBAR_SUBSLOT_MAP).filter(
  (key) => key !== "buttons" && key !== "toolSuffix",
);
const toolbarPassthroughSlots = computed(() =>
  TOOLBAR_PASSTHROUGH_KEYS.map((key) => TOOLBAR_SUBSLOT_MAP[key]).filter(
    (name) => typeof slots?.[name] === "function",
  ),
);
const toolbarConfig = computed(() => {
  if (!props.showToolbar) return;
  const userCfg = props.toolbarConfig || {};
  const cfg = {
    custom: props.showColumnSetting ? true : null,
    zoom: true,
    // localFilterSort 为本地过滤/排序模式：数据不来自远端，「刷新」无意义，隐藏该按钮
    // （toolbarConfig.refresh 显式配置时以用户配置为准，见下方 ...userCfg 覆盖）
    refresh: props.localFilterSort ? false : true,
    refreshOptions: {
      icon: "vxe-icon-refresh",
      queryMethod: handleToolbarRefresh,
    },
    // 工具栏右侧工具区内置按钮开关
    resetFilter: true,      // 「重置过滤」按钮（默认显示）
    wrapToggle: false,      // 「文本换行」切换按钮（默认不显示）
    ...userCfg,
  };
  // 用户自定义按钮走 buttons，内置「重置过滤」走 toolSuffix 插槽（右侧工具区）
  cfg.buttons = [...(userCfg.buttons || [])];
  // 父级提供的内置工具栏子插槽默认映射；toolbarConfig.slots 显式配置优先。
  // 注意：toolSuffix 若被 userCfg.slots 显式覆盖，将绕过 toolbarToolSuffix 包装插槽，
  // 内置「换行 / 重置过滤」按钮不会渲染（保持既有边界行为，见 README）。
  const defaultSlots = {
    buttons: TOOLBAR_SUBSLOT_MAP.buttons,
    toolSuffix: TOOLBAR_SUBSLOT_MAP.toolSuffix,
  };
  TOOLBAR_PASSTHROUGH_KEYS.forEach((key) => {
    const slotName = TOOLBAR_SUBSLOT_MAP[key];
    if (typeof slots?.[slotName] === "function") defaultSlots[key] = slotName;
  });
  cfg.slots = {
    ...defaultSlots,
    ...(userCfg.slots || {}),
    buttons: TOOLBAR_SUBSLOT_MAP.buttons,
  };
  Object.keys(cfg).forEach((k) => cfg[k] == null && delete cfg[k]);
  return cfg;
});

// ========== 列个性化配置 ==========
// immediate: 拖拽排序实时生效（免点「确定」）；
// 配合 gridProps 的 columnDragConfig.isPeerDrag，分组列（level>=2）子列也能在面板内同级拖拽排序
//
// 存储来源四档（customStoreMode）：localStorage / indexedDB / api / custom，
// 显式传入 customLoadMethod 时按 custom 处理（兼容旧用法，老页面行为不变）。
const effectiveStoreMode = computed(() => {
  if (props.customLoadMethod) return "custom";
  const mode = props.customStoreMode;
  if (mode === "indexedDB" || mode === "api" || mode === "custom") return mode;
  // 未显式指定模式时，传了接口地址就自动按接口模式处理，省掉一个开关
  return props.customApiConfig?.loadUrl ? "api" : "localStorage";
});

// 内置 IndexedDB 读写：直接复用适配层，库名 / 仓库名可由 customIndexedDbConfig 覆盖
const idbLoadHandler = ({ id }) => idbGetConfig(id, props.customIndexedDbConfig);
const idbSaveHandler = ({ id, type, storeData }) =>
  idbSetConfig({ id, type, storeData }, props.customIndexedDbConfig);

// 内置接口读写：由 customApiConfig 声明式生成，缺 loadUrl / saveUrl 时对应能力为 null
const apiStoreHandlers = computed(() => createApiStoreHandlers(props.customApiConfig));

// 读取来源：indexedDB / api 走内置适配层，custom 走父级方法，localStorage 不预取
const customLoadHandler = computed(() => {
  if (effectiveStoreMode.value === "indexedDB") return idbLoadHandler;
  if (effectiveStoreMode.value === "api") return apiStoreHandlers.value.load;
  return effectiveStoreMode.value === "custom" ? props.customLoadMethod : null;
});

// 落库：vxe 在列配置变更后会回调 customConfig.updateStore（仅 storage 为真时触发），
// 这里把回调统一接管为防抖调用，避免连续拖拽 / 勾选产生多次接口请求。
// 优先级：customSaveMethod > customConfig.updateStore > 内置接口 > 内置 IndexedDB。
const customSaveHandler = computed(() => {
  const external = props.customSaveMethod || props.customConfig?.updateStore;
  if (external) return external;
  if (effectiveStoreMode.value === "api") return apiStoreHandlers.value.save;
  return effectiveStoreMode.value === "indexedDB" ? idbSaveHandler : null;
});

let customSaveTimer = null;
let pendingCustomSaveParams = null;

// 落库失败兜底：内置接口 / 父级保存方法可能 reject，统一捕获后抛 custom-store-error，
// 避免 unhandled rejection（IndexedDB 适配层自身不 reject，写失败返回 false）
const reportCustomSaveError = (error, params) => {
  emit("custom-store-error", { error, params });
};

const runCustomSave = (handler, params) => {
  try {
    const result = handler(params);
    if (result && typeof result.then === "function") {
      result.catch((error) => reportCustomSaveError(error, params));
    }
  } catch (error) {
    reportCustomSaveError(error, params);
  }
};

// 立即执行防抖窗口内尚未提交的保存（面板关闭 / 组件卸载时调用，避免最后一次变更丢失）
const flushCustomSave = () => {
  if (customSaveTimer) {
    clearTimeout(customSaveTimer);
    customSaveTimer = null;
  }
  if (!pendingCustomSaveParams) return;
  const params = pendingCustomSaveParams;
  pendingCustomSaveParams = null;
  const handler = customSaveHandler.value;
  if (handler) runCustomSave(handler, params);
};

const handleCustomSave = (params) => {
  const handler = customSaveHandler.value;
  if (!handler) return;
  const delay = Number(props.customSaveDebounce) || 0;
  if (delay <= 0) {
    runCustomSave(handler, params);
    return;
  }
  // 只保留最后一次变更（storeData 为全量快照，无需逐次累积）
  pendingCustomSaveParams = params;
  if (customSaveTimer) clearTimeout(customSaveTimer);
  customSaveTimer = setTimeout(flushCustomSave, delay);
};

onBeforeUnmount(flushCustomSave);

// ========== 列配置预取（内置 IndexedDB / 父级接口）==========
// vxe 内置 storage 只能同步读 localStorage，异步来源无法在首帧前恢复，会先渲染默认列再跳变。
// 这里改为「配置就绪后才挂载表格 + 通过 vxe 的 restoreStore 钩子在列初始化阶段套用」：
// 列初始化时直接拿到已取到的快照，首帧即为已存配置，不存在列闪动。
const customStoreReady = ref(!customLoadHandler.value);
const CUSTOM_STORE_TIMEOUT = Symbol("custom-store-timeout");
let customStoreData = null;
let customStoreSeq = 0;
let tableProDisposed = false;

// vxe 在列初始化阶段调用（早于首次绘制）：返回预取到的快照即可完成恢复，无可见跳变
const restoreCustomStore = () => customStoreData || undefined;

// 预取列配置：与父级列表请求并行发起；超时 / 异常回退默认列
const loadCustomStore = async () => {
  const loader = customLoadHandler.value;
  if (!loader || tableProDisposed) return;
  const seq = ++customStoreSeq;
  const timeoutMs = Number(props.customLoadTimeout) || 0;
  let timer = null;
  const tasks = [Promise.resolve().then(() => loader({ id: props.tableId }))];
  if (timeoutMs > 0) {
    tasks.push(
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(CUSTOM_STORE_TIMEOUT), timeoutMs);
      }),
    );
  }
  let data = null;
  try {
    const result = await Promise.race(tasks);
    data = result === CUSTOM_STORE_TIMEOUT ? null : result;
  } catch {
    data = null;
  } finally {
    if (timer) clearTimeout(timer);
  }
  // 已卸载或已被更晚的一次预取覆盖：丢弃本次结果
  if (seq !== customStoreSeq || tableProDisposed) return false;
  customStoreData = data;
  customStoreReady.value = true;
  return true;
};

// 重新加载列配置（切换用户 / 恢复默认后调用）：表格已初始化，直接套用最新快照
const reloadCustomStore = async () => {
  if (!customLoadHandler.value) return;
  const done = await loadCustomStore();
  if (!done || !customStoreData) return;
  await nextTick();
  gridRef.value?.setCustomStoreData?.(customStoreData);
};

if (customLoadHandler.value) loadCustomStore();

onBeforeUnmount(() => {
  tableProDisposed = true;
});

// ========== 骨架屏行数：按容器高度动态计算 ==========
// 行高按 44px + 1px 分隔线估算，容器变高时补行、变矮时减行，
// 避免固定条数在高度较大的表格里被拉伸得过胖。
const CUSTOM_LOADING_ROW_STEP = 45;
const CUSTOM_LOADING_HEADER = 44;
const CUSTOM_LOADING_PADDING = 14;
const CUSTOM_LOADING_MIN_ROWS = 3;
const CUSTOM_LOADING_MAX_ROWS = 20;
const customLoadingRef = ref(null);
const customLoadingRowCount = ref(8);
let customLoadingObserver = null;

const measureCustomLoadingRows = () => {
  const height = customLoadingRef.value?.clientHeight || 0;
  if (!height) return;
  const count = Math.floor(
    (height - CUSTOM_LOADING_PADDING - CUSTOM_LOADING_HEADER) / CUSTOM_LOADING_ROW_STEP,
  );
  customLoadingRowCount.value = Math.min(
    CUSTOM_LOADING_MAX_ROWS,
    Math.max(CUSTOM_LOADING_MIN_ROWS, count),
  );
};

onMounted(() => {
  const el = customLoadingRef.value;
  if (!el) return;
  measureCustomLoadingRows();
  if (typeof ResizeObserver === "undefined") return;
  customLoadingObserver = new ResizeObserver(measureCustomLoadingRows);
  customLoadingObserver.observe(el);
});

onBeforeUnmount(() => {
  customLoadingObserver?.disconnect();
  customLoadingObserver = null;
});

// 骨架消失（表格已挂载）后骨架 DOM 不会复用，及时断开观察器，避免长期持有已移除节点
watch(customStoreReady, (ready) => {
  if (!ready) return;
  customLoadingObserver?.disconnect();
  customLoadingObserver = null;
});

const customConfig = computed(() => {
  const { updateStore: _updateStore, ...userConfig } = props.customConfig || {};
  // 预取模式：vxe 的 restoreStore 只在 storage 为真时才会被调用，
  // 因此这里强制开启 storage，用 restoreStore 把异步预取的快照交给 vxe 在列初始化阶段套用
  const prefetch = !!customLoadHandler.value;
  // 落库优先父级方法（customSaveMethod / customConfig.updateStore），否则用内置接口 / IndexedDB 写回
  const saveHandler = customSaveHandler.value;
  return {
    mode: "popover", // 'modal' | 'drawer' | 'popover'
    allowVisible: true,
    immediate: true,
    allowSort: true,
    showSortDragButton: true,
    storage: prefetch ? true : props.customStorage, // 记忆到 localStorage
    ...userConfig,
    // 预取模式下由外部存储作为配置来源（storage 读到的 localStorage 数据不参与恢复）
    ...(prefetch ? { restoreStore: restoreCustomStore } : {}),
    // vxe 仅在 storage 为真时才回调 updateStore；有保存方法时强制开启（updateStore 优先，不会写 localStorage）
    ...(saveHandler ? { storage: true, updateStore: handleCustomSave } : {}),
  };
});

// ========== 外部插槽透传 ==========
// 取并集：(1) 列配置 render/headerRender 字符串引用的插槽；(2) 外部 cell_/edit_/header_ 前缀插槽（详细见 README）
const passthroughSlotNames = computed(() => {
  const nameSet = new Set()

  // (1) 从列配置中收集字符串引用的 slot 名（递归 children）
  const visitCol = (cols) => {
    ;(cols || []).forEach((col) => {
      if (!col || typeof col !== 'object') return
      const collectFrom = (val) => {
        if (typeof val === 'string' && val && slots && typeof slots[val] === 'function') {
          nameSet.add(val)
        }
      }
      collectFrom(col.render)
      collectFrom(col.headerRender)
      // 兼容 vxe 原生 slots.default/header 字符串引用
      if (col.slots && typeof col.slots === 'object') {
        collectFrom(col.slots.default)
        collectFrom(col.slots.header)
        collectFrom(col.slots.edit)
      }
      if (Array.isArray(col.children) && col.children.length) visitCol(col.children)
    })
  }
  visitCol(mergedColumns.value || [])

  // (2) 宽松透传 cell_/edit_/header_ 前缀的外部具名插槽
  if (slots && typeof slots === 'object') {
    Object.keys(slots).forEach((n) => {
      if (n.startsWith('cell_') || n.startsWith('edit_') || n.startsWith('header_')) {
        nameSet.add(n)
      }
    })
  }

  // (3) toolbarConfig.slots 中字符串引用的父级插槽（配置式工具栏子插槽自定义名称）
  const toolbarSlots = props.toolbarConfig?.slots
  if (toolbarSlots && typeof toolbarSlots === 'object') {
    Object.values(toolbarSlots).forEach((n) => {
      if (typeof n !== 'string' || !n || EXPLICIT_SLOT_NAMES.has(n)) return
      if (typeof slots?.[n] === 'function') nameSet.add(n)
    })
  }

  return Array.from(nameSet)
})

// vxe-grid 顶层 / 表格级具名插槽透传：仅转发父级真实提供的插槽，alias 各自独立转发。
// 已被列插槽透传收集的名字不重复转发，避免动态模板重复定义同名插槽。
const gridPassthroughSlotNames = computed(() => {
  const used = new Set(passthroughSlotNames.value)
  return GRID_PASSTHROUGH_SLOT_NAMES.filter(
    (name) => typeof slots?.[name] === 'function' && !used.has(name),
  )
})

// ========== vxe-grid 原生事件透传 ==========
// FORWARD_GRID_EVENTS 中每个事件名 → onXxx 监听器，vxe-grid 触发时按同名 emit 抛给父组件
// 关键：必须先 camelize 再 toHandlerKey，否则 'filter-visible' 会生成 'onFilter-visible'（带连字符），
// Vue 的 emit 在查找处理函数时会优先匹配带连字符的形式，从而覆盖模板内显式绑定的 camelCase
// 处理函数（@filter-visible="onFilterVisible" → props.onFilterVisible），
// 导致本地 handler 不被调用。先 camelize 得到 'onFilterVisible' 后，
// Vue 编译器对 v-bind + @event 的 mergeProps 会将两个同 key 的 onXxx 合并为数组，两者都触发。
const gridListeners = computed(() => {
  const obj = {};
  FORWARD_GRID_EVENTS.forEach((name) => {
    obj[toHandlerKey(camelize(name))] = (e) => {
      // 面板关闭时立即落库防抖窗口内尚未提交的列配置
      if (name === "custom-close") flushCustomSave();
      emit(name, e);
    };
  });
  return obj;
});

// ========== vxe-grid 显式事件绑定（内部处理 + 转发）==========
// 用 v-bind 批量绑定替代模板里一行行 @xxx="..."，逻辑完全等价：
//   · 内部 handler 已 emit 转发的事件（toolbar-button-click/sort-change/checkbox-*/radio-change）→ 处理业务 + emit
//   · 仅 inline 转发的事件（cell-click/dblclick/row-click/dblclick）→ 直接 emit
//   · 仅内部处理的事件（filter-visible/edit-activated/edit-closed）→ 处理业务，转发由 gridListeners 负责
// 关键：key 必须是 onXxx 形式（camelCase + on 前缀），不能用 kebab-case
//   · v-on="obj" 对动态对象变量不会自动 camelize key（kebab-case 不会被识别为事件处理器）
//   · 用 v-bind 传递 onXxx 形式的 key，Vue 编译器把两个 v-bind 编译为 mergeProps
//   · 与 gridListeners 的同名 onXxx（forwarding 函数）合并为数组，两者都触发
const gridEventHandlers = {
  onToolbarButtonClick,
  onSortChange,
  onCheckboxChange,
  onCheckboxAll,
  onRadioChange,
  onCellClick: (e) => emit("cell-click", e),
  onCellDblclick: (e) => emit("cell-dblclick", e),
  onRowClick: (e) => emit("row-click", e),
  onRowDblclick: (e) => emit("row-dblclick", e),
  onFilterVisible,
  onEditActivated,
  onEditClosed,
};
// ========== vxe-grid 属性 ==========
// 展开 attrs 实现 vxe-grid 原生属性透传（class/style 排除，绑定到根元素 .table-pro）
// 合并 gridListeners（事件透传），显式声明的 props 写在后面优先级更高
//
// 常驻编辑器字段补充进 dirty 对比字段（alwaysEdit 列无 editRender，vxe 默认不收录）。
// vxe 中 includeFields（白名单）优先于 extraFields，用户配置白名单时并入白名单。
const resolveEditDirtyConfig = (user) => {
  const cfg = user || {};
  const alwaysFields = alwaysEditFields.value;
  if (!alwaysFields.length) return cfg;
  if (Array.isArray(cfg.includeFields) && cfg.includeFields.length) {
    return {
      ...cfg,
      includeFields: Array.from(
        new Set([...cfg.includeFields, ...alwaysFields]),
      ),
    };
  }
  return {
    ...cfg,
    extraFields: Array.from(new Set([...(cfg.extraFields || []), ...alwaysFields])),
  };
};

// 校验提示配置合成：vxe 全局默认 message='inline'，在「无固定高度 + 单行数据 +
// max-height 限制」场景内联错误提示渲染在最后一行单元格下方，会被表体 overflow
// 裁剪而不可见；用户未显式设置 message 时补 'default' 智能模式 —— 有固定高度或
// 多行时仍走内联（与 inline 表现一致），无高度 + 单行时自动改用 teleport 到 body
// 的浮层提示（配合下方 showFallbackValidTip 兜底弹出，不受容器裁剪）。
const resolveValidConfig = (user) => {
  const cfg = user || {};
  return { ...cfg, message: cfg.message || "default" };
};

// render/插槽的省略可能发生在 wrapper 的子元素上，而 vxe 原生只检测 wrapper。
// 子元素确实以省略号截断时返回完整文本，让原生 Tooltip 继续负责展示与定位。
const getTooltipCellText = (params, wrapper) => {
  const text =
    params.column?.type === "html" ? wrapper.innerText : wrapper.textContent;
  return String(text ?? "").trim() || false;
};

const resolveTooltipConfig = (user) => {
  const cfg = user || {};
  const userContentMethod = cfg.contentMethod;
  return {
    ...cfg,
    contentMethod: (params) => {
      const customContent = userContentMethod?.(params);
      if (customContent != null) return customContent;
      const cell = params.cell;
      const wrapper = cell?.querySelector?.(".vxe-cell--wrapper");
      if (!wrapper || wrapper.scrollWidth > wrapper.clientWidth) {
        return customContent;
      }
      // 多行省略填充导致的纵向截断：返回完整文本，让 vxe Tooltip 继续负责展示与定位
      if (cell?.classList?.contains(MULTILINE_ELLIPSIS_OVERFLOW_CLASS)) {
        return getTooltipCellText(params, wrapper);
      }
      const hasNestedEllipsis = Array.from(wrapper.querySelectorAll("*")).some(
        (el) => {
          if (!el.textContent?.trim() || el.scrollWidth <= el.clientWidth) {
            return false;
          }
          const view = el.ownerDocument?.defaultView;
          return view?.getComputedStyle(el).textOverflow === "ellipsis";
        },
      );
      if (!hasNestedEllipsis) return customContent;
      return getTooltipCellText(params, wrapper);
    },
  };
};

const gridProps = computed(() => {
  // 剥离 class/style（绑定到根元素 .table-pro）
  // 剥离 virtualXConfig/virtualYConfig（camelCase + kebab-case）及已废弃的 scrollX/scrollY，
  // 统一由下方逻辑接管，避免 restAttrs 残留导致重复传参
  const {
    class: _class,
    style: _style,
    virtualXConfig: userVirtualXCamel,
    "virtual-x-config": userVirtualXKebab,
    virtualYConfig: userVirtualYCamel,
    "virtual-y-config": userVirtualYKebab,
    editDirtyConfig: userEditDirtyCamel,
    "edit-dirty-config": userEditDirtyKebab,
    validConfig: userValidConfigCamel,
    "valid-config": userValidConfigKebab,
    tooltipConfig: userTooltipConfigCamel,
    "tooltip-config": userTooltipConfigKebab,
    scrollX: userScrollXC,
    "scroll-x": userScrollXK,
    scrollY: userScrollYC,
    "scroll-y": userScrollYK,
    resizableConfig: userResizableCamel,
    "resizable-config": userResizableKebab,
    ...restAttrs
  } = attrs;
  // 用户显式传入的虚拟滚动配置优先级最高（同时兼容新版 virtualXConfig 与已废弃 scrollX）
  const finalVirtualX =
    userVirtualXCamel ?? userVirtualXKebab ?? userScrollXC ?? userScrollXK;
  const finalVirtualY =
    userVirtualYCamel ?? userVirtualYKebab ?? userScrollYC ?? userScrollYK;
  return mergeProps(
    {
      ...restAttrs,
      id: props.tableId || undefined,
      border: props.border,
      stripe: props.stripe,
      round: props.round,
      height: props.height,
      size: currentDensity.value,
      rowConfig: { isHover: true, ...props.rowConfig },
      checkboxConfig: props.checkboxConfig,
      radioConfig: props.radioConfig,
      // 注：keepSource 是 vxe-table 根级 prop（非 editConfig 属性），必须放根级
      // 才能缓存源数据快照让 isUpdateByRow 判断 dirty + td 加 col--dirty 类
      keepSource: true,
      // editable=false（权限控制）：不传 editConfig，vxe 不会进入编辑态、不显示编辑图标
      ...(props.editable === false
        ? {}
        : {
            editConfig: {
              trigger: "click",
              mode: "cell",
              showStatus: true,
              ...props.editConfig,
            },
          }),
      // 常驻编辑器字段补充进 dirty 对比字段（alwaysEdit 列无 editRender，vxe 默认不收录）
      editDirtyConfig: resolveEditDirtyConfig(
        userEditDirtyCamel || userEditDirtyKebab,
      ),
      // chronological: 多列排序按点击先后决定主次（vxe 缺省为列声明顺序），
      // 同时保证 getSortColumns() 的返回顺序即本地排序的比较优先级
      sortConfig: { trigger: "button", chronological: true, ...props.sortConfig },
      filterConfig: { remote: true, ...props.filterConfig },
      // 仅显式传入时转发树配置（undefined 保持平铺模式，见 treeConfig prop 注释）
      treeConfig: props.treeConfig || undefined,
      expandConfig: props.expandConfig,
      columnConfig: { resizable: true, ...props.columnConfig },
      // 自动列宽只是默认宽度：拖拽调小时放行到较小下限（显式 minWidth 的列仍交给 vxe 原生逻辑），
      // 这样用户个性化调小后的列宽可以正常写入浏览器缓存并优先于自动值
      resizableConfig: {
        minWidth: ({ column }) => resolveColumnDragMinWidth(column, props.autoColumnWidth),
        ...(userResizableCamel ?? userResizableKebab),
      },
      showOverflow: wrapText.value ? false : "tooltip",
      tooltipConfig: resolveTooltipConfig(
        userTooltipConfigCamel || userTooltipConfigKebab,
      ),
      // 表头标题过长：headerWrap 关闭（默认）单行省略号 + 原生 title 悬停显示完整标题，开启则换行完整显示（列级配置可覆盖）
      showHeaderOverflow: props.headerWrap ? false : "title",
      columns: mergedColumns.value,
      data: renderData.value,
      // 本地过滤/排序计算期间展示表格 loading（用户自带的 loading 属性同时保留）
      loading: localFilterSortLoading.value || !!restAttrs.loading,
      // 校验规则透传到 vxe-grid，配合暴露的 validate / fullValidate 方法
      editRules: props.editRules,
      // 校验提示配置合成（用户未显式设置 message 时补 'default' 智能模式）
      validConfig: resolveValidConfig(userValidConfigCamel || userValidConfigKebab),
      toolbarConfig: toolbarConfig.value,
      customConfig: customConfig.value,
      // 面板列拖拽：isPeerDrag 允许同级拖动（含分组子列），需配合 customConfig.immediate
      columnDragConfig: { isPeerDrag: true, ...props.columnDragConfig },
      // 虚拟滚动：仅使用用户显式传入的配置
      ...(finalVirtualX ? { virtualXConfig: finalVirtualX } : {}),
      ...(finalVirtualY ? { virtualYConfig: finalVirtualY } : {}),
    },
    gridListeners.value,
    gridEventHandlers
  );
});

// ========== 分页（element-plus，抽离到 ./pagination/Pagination.vue）==========
// 子 Pagination 组件 change 事件统一入口（已 emit 最新 pagerConfig）
// 远程模式 → useTable；静态+分页 → 更新 localPager；始终透传 update:pagerConfig + page-change
const onPagerChange = (newPager) => {
  if (isRemoteMode.value) {
    // size 变化 → useTable 内部会重置 pageNum=1 并重新拉取
    if (newPager.pageSize !== currentPager.value.pageSize) {
      tableHook.handleSizeChange(newPager.pageSize);
    }
    // currentPage 变化 → useTable 仅切换页码拉取
    if (newPager.currentPage !== currentPager.value.currentPage) {
      tableHook.handleCurrentChange(newPager.currentPage);
    }
    emit("page-change", currentPager.value);
    return;
  }
  // 静态+分页：先更新 localPager（驱动 renderData 切片）
  if (props.pagination) {
    localPager.value = {
      ...localPager.value,
      currentPage: newPager.currentPage,
      pageSize: newPager.pageSize,
    };
  }
  // mutablePagerConfig：原地合并写入父级 pagerConfig、不 emit（兼容 reactive 承载）；
  // 写入触发 props.pagerConfig 深 watch 回同步 localPager（值相同，无害收敛）
  if (props.mutablePagerConfig && props.pagerConfig) {
    Object.assign(props.pagerConfig, newPager);
  } else {
    emit("update:pagerConfig", newPager);
  }
  emit("page-change", newPager);
};

const goToEmptyTempPage = () => {
  if (!emptyTempPage.value) return;
  onPagerChange({
    ...currentPager.value,
    currentPage: emptyTempPage.value,
  });
};

// ========== 校验失败提示兜底（height 为空 + 单行数据 + validConfig.autoPos=false 场景）==========
// gridProps 已将 validConfig.message 缺省补为 'default'（智能模式）：该场景下 vxe 内联
// 错误提示不渲染（body.js 要求 height 存在或数据 >1 行），原生应改走 tooltip 浮层提示，
// 但 validConfig.autoPos=false 会跳过该浮层 —— 校验失败的提示完全不可见。
// 此处兜底：命中上述场景时手动弹出首个错误的校验浮层
//（vxe 校验浮层挂载后即 teleport 到 body 定位，不受表格容器高度/overflow 裁剪影响）。

// 判定当前场景是否需要兜底弹浮层
const shouldShowFallbackTip = ($table, validOpts) => {
  // autoPos 未关闭（vxe 原生已弹浮层）或用户明确关闭错误提示时，不兜底
  if (validOpts.autoPos !== false || validOpts.showErrorMessage === false)
    return false;
  const msgMode = validOpts.message || "default";
  // inline 模式始终内联渲染，无需兜底
  if (msgMode === "inline") return false;
  // default 模式下「有固定高度或数据 >1 行」内联渲染正常，无需兜底
  if (msgMode === "default") {
    const rowCount = $table.getTableData?.().tableData?.length ?? 0;
    if (props.height || rowCount > 1) return false;
  }
  return true;
};

// 激活首个未通过单元格的编辑态并聚焦输入框，方便用户直接修改：
// - alwaysEdit 常驻编辑：单元格已是编辑器，直接聚焦输入框
// - 常规模式：setEditCell 激活编辑态，渲染完成后聚焦（vxe 若有 autofocus，重复聚焦同元素无害）
const focusFirstErrorCell = ($table, cell, firstErr) => {
  if (!props.editable) return;
  if (props.editConfig?.alwaysEdit) {
    cell.querySelector("input, textarea")?.focus();
    return;
  }
  Promise.resolve($table.setEditCell(firstErr.row, firstErr.column)).then(
    () => cell.querySelector("input, textarea")?.focus(),
    () => {},
  );
};

const showFallbackValidTip = (errMap) => {
  // 兜底确保 showValidTooltip 已被包装（onMounted 时机失败时在此重试，幂等）
  patchShowValidTooltip();
  if (!errMap || typeof errMap !== "object") return;
  const fields = Object.keys(errMap);
  if (!fields.length) return;
  const $table = getVxTable();
  if (!$table || typeof $table.showValidTooltip !== "function") return;
  const validOpts = $table.getComputeMaps?.().computeValidOpts?.value || {};
  if (!shouldShowFallbackTip($table, validOpts)) return;
  const firstErr = errMap[fields[0]]?.[0];
  if (!firstErr || !firstErr.row || !firstErr.column || !firstErr.rule) return;
  const cell = $table.getCellElement?.(firstErr.row, firstErr.column);
  if (!cell) return;
  // 先让单元格进入可视区（后续 focus 浏览器也会自动滚动，这里先就位）
  cell.scrollIntoView({ block: "nearest" });
  focusFirstErrorCell($table, cell, firstErr);
  $table.showValidTooltip({
    rule: firstErr.rule,
    row: firstErr.row,
    column: firstErr.column,
    cell,
  });
  // 浮层定位二次校正：居中 → 左缘对齐。注意 showValidTooltip 返回的 promise
  // resolve 时面板可能尚未懒挂载到 DOM（实测），一次性校正不可靠 ——
  // alignValidTipToCellLeft 内部用 MutationObserver 等面板可见后再校正。
  alignValidTipToCellLeft(cell);
  // 注：浮层 zIndex 无需在此处理 —— plugins/vxe-ui.js 已将 vxe 全局 zIndex
  // 基数提升至 3000（element-plus 弹层为 2000+），校验浮层在 el-dialog 内
  // 也不会被遮罩遮挡
};

// 将校验浮层从「水平居中于单元格」校正为「左缘对齐单元格左缘」。
// vxe tooltip 定位写死居中（updatePanelPlacement: left = 单元格中心x − 浮层宽/2），
// 校验提示的惯例是与单元格左缘对齐（同 element-plus 表单校验提示、vxe 内联校验提示），
// 居中在宽列短文案时视觉上悬浮在格子中间、与左侧文本脱节。
// 时序说明（实测）：vxe 校验浮层为懒渲染 + teleport 挂载，showValidTooltip 返回的
// promise resolve 时面板可能尚未出现在 DOM（offsetWidth=0），且面板可见后 vxe 还会
// 二次 updateTipStyle 覆盖定位。因此这里不用一次性校正，而是 MutationObserver 监听
// 2 秒：面板出现/被覆盖时都会重新校正（幂等），直到定位稳定。不用 rAF —— 标签页
// 不可见时 rAF 不触发，校正会静默丢失。
const alignValidTipToCellLeft = (cell) => {
  if (!cell) return;
  // 页面上可能同时存在多个表格的校验浮层，取当前可见的那个（隐藏的 offsetWidth 为 0）
  const doAlign = () => {
    const panels = document.querySelectorAll(
      ".vxe-tooltip--wrapper.vxe-table--valid-error",
    );
    let panel = null;
    for (const p of panels) {
      if (p.offsetWidth) {
        panel = p;
        break;
      }
    }
    if (!panel) return false;
    const panelRect = panel.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    let targetLeft = cellRect.left;
    // 两侧不溢出视口（与 vxe 原生 marginSize=18 一致）
    const margin = 18;
    const visibleWidth = document.body.clientWidth;
    if (targetLeft + panelRect.width + margin > visibleWidth) {
      targetLeft = Math.max(margin, visibleWidth - panelRect.width - margin);
    }
    targetLeft = Math.max(margin, targetLeft);
    // style.left 是文档坐标：按「面板当前视口位置 → 目标视口位置」差值平移（兼容滚动/缩放）
    const curLeft = Number.parseFloat(panel.style.left);
    if (Number.isFinite(curLeft)) {
      // 幂等：位置已正确时不写，避免自触发的 mutation 回调空转
      const newLeft = Math.round(curLeft + (targetLeft - panelRect.left));
      if (panel.style.left !== `${newLeft}px`) {
        panel.style.left = `${newLeft}px`;
      }
    }
    return true;
  };
  doAlign();
  // 面板尚未渲染成功时由观察器接管；即使已校正，也继续观察一小段时间，
  // 以便纠正 vxe 随后的二次定位覆盖（2s 后断开，校验浮层存活期很短）
  const mo = new MutationObserver(() => {
    doAlign();
  });
  mo.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style"],
  });
  setTimeout(() => mo.disconnect(), 2000);
};

// 统一接管校验浮层定位：vxe 有两条弹出路径——
// ① 编辑态即时校验（trigger: change/blur，vxe 校验 hook 内部直接 showValidTooltip）；
// ② fullValidate 提交兜底（showFallbackValidTip）。
// 左缘对齐校正只挂在②上时，①的浮层仍是 vxe 原生居中 —— 包装实例方法，两条路径统一校正。
let validTooltipPatched = false;
const patchShowValidTooltip = () => {
  if (validTooltipPatched) return true;
  const $table = getVxTable();
  if (!$table || typeof $table.showValidTooltip !== "function") return false;
  const raw = $table.showValidTooltip.bind($table);
  const wrapped = (params) => {
    const ret = raw(params);
    // rest 里可能不带 cell（编辑态路径只传 row/column/rule），按行列补取
    const cell =
      params?.cell || $table.getCellElement?.(params?.row, params?.column);
    alignValidTipToCellLeft(cell);
    return ret;
  };
  $table.showValidTooltip = wrapped;
  // 组件 public instance 的 proxy 对 setupState 可写；写入失败（只读代理）时保持未标记
  if ($table.showValidTooltip !== wrapped) {
    console.warn(
      "[TablePro] showValidTooltip 包装失败，编辑态校验浮层将保持 vxe 原生居中定位",
    );
    return false;
  }
  validTooltipPatched = true;
  return true;
};

// 统一校验入口：先关闭可能进行中的编辑态（对象式编辑器在 edit-closed 时才写回 row，
// 保证校验读到最新值），并让位一个宏任务 —— vxe 全局 mousedown 对「表外点击」会
// setTimeout 关闭编辑且在其结束后清空校验状态（autoClear），若点击的正是提交按钮，
// 该清空可能晚于校验结果落地导致错误提示被抹掉；让位后校验必然发生在清空之后
const runValidate = async (method, args) => {
  await gridRef.value?.clearEdit?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const errMap = await gridRef.value?.[method]?.(...args);
  showFallbackValidTip(errMap);
  return errMap;
};

// 静态模式返回全量本地数据及所有页临时行；远程模式仅包含当前已加载页。
const getAllData = () => {
  flushAlwaysEdit();
  if (isRemoteMode.value) return gridRef.value?.getFullData?.() || [];
  const removeRecords = gridRef.value?.getRecordset?.()?.removeRecords || [];
  const keyField = tempRowKeyField();
  const removedKeys = new Set(
    removeRecords
      .map((row) => (keyField ? row?.[keyField] : null))
      .filter((key) => key != null),
  );
  const allData = localProcessedData.value.filter((row) => {
    const key = keyField ? row?.[keyField] : null;
    return !removeRecords.includes(row) && (key == null || !removedKeys.has(key));
  });
  tempRowsByPage.forEach((list) => {
    list.forEach(({ row }) => allData.push(row));
  });
  return allData;
};

// 纯函数：递归修剪行内普通对象和数组中的字符串，不修改传入数据或 Grid 状态。
const trimCellValues = (rows) => {
  if (!Array.isArray(rows)) return [];
  const trimValue = (value) => {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value)) return value.map(trimValue);
    if (!isPlainObject(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, trimValue(item)]),
    );
  };
  return rows.map(trimValue);
};

// 纯函数：将行对象指定字段的空字符串（''）替换为指定值（默认 null），返回新数组。
// 支持两种调用形式，覆盖多字段替换为不同值的场景：
//   replaceCellValues(rows, 'a')                    // a 的 '' → null
//   replaceCellValues(rows, ['a', 'b'], 0)          // a、b 的 '' → 0
//   replaceCellValues(rows, { a: 0, b: 0, c: 'null', d: 'null' }) // 分组不同值
// 不修改原数组与行对象；未命中的行保留原引用，命中的行浅拷贝后再替换，减少对象分配。
const buildReplaceCellValueMap = (fields, value) => {
  if (isPlainObject(fields)) return new Map(Object.entries(fields));
  const keys = Array.isArray(fields) ? fields : [fields];
  const pairs = keys
    .filter((key) => typeof key === "string" && key)
    .map((key) => [key, value]);
  return new Map(pairs);
};
const replaceCellValues = (rows, fields, value = null) => {
  if (!Array.isArray(rows)) return [];
  const map = buildReplaceCellValueMap(fields, value);
  if (map.size === 0) return rows.slice();
  return rows.map((row) => {
    if (!isPlainObject(row)) return row;
    let next = null;
    map.forEach((replacement, key) => {
      if (row[key] !== "") return;
      if (!next) next = { ...row };
      next[key] = replacement;
    });
    return next || row;
  });
};

// ========== 暴露常用方法 ==========
defineExpose({
  gridRef,
  // 修改列配置（单个 / 批量，支持深层嵌套分组列），详见方法注释
  updateColumnConfig,
  // 重新加载列配置（配合 customLoadMethod / customStoreMode：切换用户 / 恢复默认后可主动刷新）
  reloadCustomStore,
  // 列配置是否已就绪（预取模式下为 false 时表格尚未挂载）
  customStoreReady: readonly(customStoreReady),
  // 变更状态只读暴露：父组件可直接 tableProRef.cellChanged 读取（等价于
  // v-model:cellChanged 的值），无需在父组件声明本地变量
  cellChanged: readonly(cellChangedModel),
  // 读取数据前先落盘常驻编辑的防抖输入，保证拿到的是最新值。
  // 命名对齐 vxe 原生 getFullData()（无参、返回全量数据数组），
  // 避免与 vxe 的 getData(rowIndex)（按索引取单行）语义冲突
  getFullData: () => {
    flushAlwaysEdit();
    return gridRef.value?.getFullData?.() || [];
  },
  // 静态模式：返回本地过滤/排序后的完整数据，排除当前已删除正式行，
  // 并合并所有页登记的未保存临时行；远程模式仍返回当前已加载页。
  getAllData,
  // 纯函数：传入新增/编辑行数组，返回修剪字符串首尾空格后的新数组。
  trimCellValues,
  // 纯函数：将指定字段的空字符串替换为指定值（默认 null），支持多字段不同值。
  replaceCellValues,
  // 强制写回常驻编辑器（alwaysEdit）尚未落地的输入（如父组件自定义保存流程前调用）
  flushAlwaysEdit,
  getCheckboxRecords: () => gridRef.value?.getCheckboxRecords?.() || [],
  getRadioRecord: () => gridRef.value?.getRadioRecord?.() || null,
  clearCheckboxRow: () => gridRef.value?.clearCheckboxRow?.(),
  setCheckboxRow: (rows, checked) =>
    gridRef.value?.setCheckboxRow?.(rows, checked),
  toggleCheckboxRow: (rows) => gridRef.value?.toggleCheckboxRow?.(rows),
  clearRadioRow: () => gridRef.value?.clearRadioRow?.(),
  // ========== 单选/多选数据收集（useSelection）==========
  isSelected,
  selectedList,
  selectedListIds,
  selectedRow,
  selectedId,
  isRadioSelected,
  // 清空选中：同时清空 v-model:selected-rows / v-model:selected-row 绑定值
  clearSelection: clearSelectionWithModel,
  // ========== 单选/多选 v-model 绑定值（row 模式行对象 / key 模式唯一标识）==========
  selectedRowsValue,
  selectedRowValue,
  scrollTo: (x, y) => gridRef.value?.scrollTo?.(x, y),
  scrollToRow: (row) => gridRef.value?.scrollToRow?.(row),
  scrollToColumn: (col) => gridRef.value?.scrollToColumn?.(col),
  // 单元格文本换行切换
  wrapText,
  toggleWrapText,
  // 本地过滤排序开启时，清空排序/过滤后 bump 触发本地重算（不经过 confirm/reset 流程）
  clearSort: () => {
    const r = gridRef.value?.clearSort?.();
    if (props.localFilterSort) bumpLocalFilterSort();
    return r;
  },
  clearFilter: () => {
    const $table = gridRef.value;
    if (!$table || typeof $table.clearFilter !== "function") return undefined;
    const result = $table.clearFilter();
    // clearFilter 完成后同步规范模型 / 查询参数并重新查询（本地模式 bump 本地重算）
    const syncAfterClear = () => {
      if (filterModelDisposed) return;
      applyFilterAndSyncHeader(getFilterSortState());
    };
    if (result && typeof result.then === "function") {
      result.then(syncAfterClear, () => {});
    } else {
      syncAfterClear();
    }
    return result;
  },
  exportData: (opts) => gridRef.value?.exportData?.(opts),
  resetAllFilter: resetAllFilterAndApply,
  resetColumnFilter: resetColumnFilterAndApply,
  getFilterSortState,
  // ========== 规范过滤模型（v-model:filters / 程序化设置）==========
  getFilterState,
  setFilterState,
  // ========== 表头过滤参数（对外可读）==========
  getFilterParams,
  lastFilterParamKeys,
  // ========== 分页参数（对外可读）==========
  currentPager,
  localPager,
  // ========== useTable 暴露（远程模式可用）==========
  getTableList: tableHook.getTableList,
  search: runSearch,
  reset: tableHook.reset,
  tableData: tableHook.tableData,
  pageable: tableHook.pageable,
  searchParam: tableHook.searchParam,
  // ========== 校验方法（透传 vxe-grid，配合 editRules 使用）==========
  // validate: 仅校验已编辑的单元格；fullValidate: 校验全表所有规则
  // 配合 validConfig.autoPos=false：校验不自动激活编辑态，避免 TextareaPopoverEdit 等弹层
  //       遮住校验错误语；提交后调用 scrollToRow 手动滚动到首个错误行
  // 校验失败后经 showFallbackValidTip 兜底：height 为空 + 单行 + autoPos=false 时
  // vxe 内联提示不渲染，此处手动弹出校验浮层保证提示可见
  validate: (...args) => runValidate("validate", args),
  fullValidate: (...args) => runValidate("fullValidate", args),
  clearValidate: (...args) => gridRef.value?.clearValidate?.(...args),
  // ========== 变更跟踪（v-model:cellChanged 配套方法）==========
  // insertRow/insertRowAt/removeRows：vxe 自带 insert/insertAt/remove 的封装，
  //   调用后自动同步 cellChanged；直接调 gridRef 的 insert/remove 不纳入跟踪
  insertRow,
  insertRowAt,
  removeRows,
  // 变更摘要：{ changed, insertRecords, removeRecords, updateRecords }
  getChangeState,
  // 保存成功后调用：以当前数据为新基线并清除变更标记（cellChanged → false）
  markSaved,
  // 取消：还原到最近一次干净基线（编辑/新增/移除全部还原，返回是否执行了还原）
  revertChanges,
});
</script>

<template>
  <div
    ref="rootRef"
    class="table-pro"
    :class="[
      attrs.class,
      {
        'is--wrap-text': wrapText,
        'is--header-wrap': props.headerWrap,
        'is--multiline-ellipsis': multilineEllipsisActive,
      },
    ]"
    :style="attrs.style"
  >
    <!-- 列配置预取中：用骨架屏承接等待，配置就绪后再挂载表格，避免列配置闪动 -->
    <div
      v-if="!customStoreReady"
      ref="customLoadingRef"
      class="table-pro__custom-loading"
    >
      <slot name="customLoading">
        <div class="table-pro__custom-loading-header">
          <span
            v-for="c in 4"
            :key="c"
            class="table-pro__custom-loading-cell"
          />
        </div>
        <div
          v-for="i in customLoadingRowCount"
          :key="i"
          class="table-pro__custom-loading-row"
        >
          <span
            v-for="c in 4"
            :key="c"
            class="table-pro__custom-loading-cell"
          />
        </div>
      </slot>
    </div>
    <vxe-grid
      v-else
      ref="gridRef"
      v-bind="gridProps"
    >
      <template #toolbarButtons="scope">
        <slot
          name="toolbarButtons"
          v-bind="{
            ...scope,
            // 单选/多选收集的数据（useSelection）
            isSelected,
            selectedList,
            selectedListIds,
            selectedRow,
            selectedId,
            isRadioSelected,
            // 单选/多选 v-model 绑定值（row 模式为行对象 / key 模式为唯一标识）
            selectedRowsValue,
            selectedRowValue,
            clearSelection: clearSelectionWithModel,
          }"
        />
      </template>
      <template #toolbarToolSuffix="scope">
        <slot name="toolbarToolSuffix" v-bind="scope" />
        <vxe-button
          v-if="toolbarConfig?.wrapToggle"
          circle
          :icon="wrapText ? 'vxe-icon-menu-unfold' : 'vxe-icon-menu-fold'"
          :title="wrapText ? '取消文本换行' : '文本换行'"
          class="table-pro__toggle-wrap-btn"
          @click="toggleWrapText"
        />
        <vxe-button
          v-if="toolbarConfig?.resetFilter && hasColumnFilter"
          circle
          icon="vxe-icon-funnel-clear"
          title="重置过滤"
          class="table-pro__reset-filter-btn"
          @click="onResetAllFilter"
        />
      </template>
      <!-- 4 个纯透传工具栏子插槽（按钮/工具区前后缀、工具区），由映射表动态生成 -->
      <template
        v-for="slotName in toolbarPassthroughSlots"
        :key="`toolbar-${slotName}`"
        #[slotName]="scope"
      >
        <slot :name="slotName" v-bind="scope" />
      </template>

      <template #empty="scope">
        <slot name="empty" v-bind="scope">
          <div class="table-pro__empty">
            <span>{{ emptyText }}</span>
            <button
              v-if="emptyTempPage"
              type="button"
              class="table-pro__empty-action"
              @click="goToEmptyTempPage"
            >
              返回第 {{ emptyTempPage }} 页
            </button>
          </div>
        </slot>
      </template>

      <!-- 外部 cell_xxx / edit_xxx / header_xxx 具名插槽透传（详细用法见 README） -->
      <template
        v-for="slotName in passthroughSlotNames"
        :key="slotName"
        #[slotName]="scope"
      >
        <slot :name="slotName" v-bind="scope" />
      </template>
      <!-- vxe-grid 顶层 / 表格级具名插槽透传（form、toolbar、top、left、right、bottom、loading、tooltip 等） -->
      <template
        v-for="slotName in gridPassthroughSlotNames"
        :key="`grid-${slotName}`"
        #[slotName]="scope"
      >
        <slot :name="slotName" v-bind="scope" />
      </template>
      <template v-if="pagination" #pager>
        <Pagination
          :pager-config="currentPager"
          :before-page-change="beforePageChange"
          @change="onPagerChange"
        />
      </template>
    </vxe-grid>
  </div>
</template>

<style scoped lang="scss" src="./index.scss"></style>

<!--
  全局样式（非 scoped）：vxe-table filter popover 在 transfer=true 时被 Teleport 到 body，
  scoped 样式无法选中，必须用独立的非 scoped <style> 块约束其宽度与溢出行为
-->
<style lang="scss" src="./index-global.scss"></style>
