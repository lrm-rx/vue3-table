<script setup lang="jsx">
/**
 * FormPro 内部：递归渲染单个「分组块」（匿名组或具名分组）及其子块。
 * 拆分为子组件，使 index.vue 模板保持简洁，同时 JSX 渲染逻辑独立可测。
 */
import {
  computed,
  ref,
  useSlots,
  getCurrentInstance,
  h,
  resolveComponent,
  mergeProps,
  isRef,
  toRaw,
  markRaw,
} from "vue";
import {
  ElRow,
  ElCol,
  ElFormItem,
  ElIcon,
  ElTooltip,
  ElTag,
} from "element-plus";
import {
  ArrowRight,
  ArrowDown,
  ArrowUp,
  QuestionFilled,
} from "@element-plus/icons-vue";
import {
  GRID_COLS,
  resolveVisibleEntries,
  resolveFieldOptions,
  resolveOptionFieldNames,
  normalizeFieldOption,
  isVirtualSelect,
  normalizeVirtualOptions,
  resolveDynamicControlState,
  resolveGroupTitleStyle,
  resolveVisualRowIndexes,
  collectTipRows,
} from "./utils.js";
import UploadPro from "./UploadPro.vue";

// FormPro 内置控件映射：itemRender.name 命中时直接使用随包组件，
// 无需在 main.js 全局注册（render 函数中 resolveComponent 无法命中
// unplugin-vue-components 的按需自动导入）。
const BUILTIN_ITEM_RENDERS = {
  uploadpro: UploadPro,
};

const DEFAULT_TITLE_TIP_ICON = markRaw(QuestionFilled);

const resolveItemRenderComponent = (name) => {
  const hit = BUILTIN_ITEM_RENDERS[String(name || "").toLowerCase()];
  return hit || resolveComponent(name);
};

const props = defineProps({
  block: { type: Object, required: true },
  // 当前树深度；旧扁平配置恒为 0，不增加嵌套修饰类或 data 属性
  depth: { type: Number, default: 0 },
  // 树形分组每层左缩进：数字按 px，字符串可带 rem 等单位
  groupIndent: { type: [Number, String], default: 16 },
  formData: { type: Object, required: true },
  onlyRequired: { type: Boolean, default: false },
  formRules: { type: Object, default: () => ({}) },
  formSpan: { type: Number, default: GRID_COLS },
  gutter: { type: [Number, Array], default: 0 },
  collapsed: { type: Boolean, default: false },
  // 分组是否可折叠（显示折叠/展开按钮）；不可折叠时分组恒展开且标题不可点击
  collapsible: { type: Boolean, default: true },
  // 表单级：标题是否带冒号（item.titleColon 可单独覆盖）
  titleColon: { type: Boolean, default: false },
  // 表单级：label 是否统一加粗（item.titleBold 可单独覆盖，项级优先级更高）
  titleBold: { type: Boolean, default: false },
  // 由父级传入的「字段 prop → 当前校验错误信息」映射，用于驱动 item.tip 填写提示的显隐
  fieldErrors: { type: Object, default: () => ({}) },
  // 表单级：无错误时始终显示 tip；默认 false 时由控件聚焦/点击触发并保持
  alwaysShowTip: { type: Boolean, default: false },
  // 由父级传入的「字段 prop → 已触发填写提示」映射（粘性，resetFields 时清空）
  revealedTipFields: { type: Object, default: () => ({}) },
  // 由父级传入的「字段 prop → el-form-item 实例」映射，渲染时回填，供父级暴露
  formItemRefs: { type: Object, default: () => ({}) },
  // 边框表格样式开关：开启后在行/列单元格上追加修饰类，由 index.vue 的样式绘制边框
  border: { type: Boolean, default: false },
  // 紧凑型表单开关：控制「间隔收紧列」的修饰类，并在校验失败时以 el-tooltip 展示错误提示
  // （tooltip 样式与自动隐藏由 index.vue 承担：样式类 form-pro__error-popper、errorTipVisible 显隐驱动）
  compact: { type: Boolean, default: false },
  // 紧凑模式：字段 prop → 校验错误 tooltip 是否可见（由 index.vue 的 validate 事件 + 定时器驱动）
  errorTipVisible: { type: Object, default: () => ({}) },
  // 单位槽宽（px）：由 index.vue 测量表单内最宽静态单位文本后下发。
  // >0 时，带单位的后缀固定为该宽度、不带单位的字段右侧渲染等宽占位符，
  // 使上下各 item 的控件右边缘对齐；0 表示表单内无静态单位后缀（原样式不变）。
  unitSlotWidth: { type: Number, default: 0 },
  // 由 FormPro 按树路径解析任意深度的分组状态
  getGroupCollapsed: { type: Function, default: null },
  getGroupCollapsible: { type: Function, default: null },
  getGroupAllCollapsed: { type: Function, default: null },
});

const emit = defineEmits([
  "update-field",
  "toggle-group",
  "toggle-all",
  "register-form-item-ref",
  "register-upload-ref",
  "reveal-tip",
]);
const slots = useSlots();
const currentInstance = getCurrentInstance();

// item 级折叠（vxe-form folding）：默认收起，collapseNode 按钮切换
const foldingCollapsed = ref(true);

// 每个嵌套分组相对父级缩进一次；DOM 层层嵌套后自然形成 16、32、48px 的累计层次
const groupIndentStyle = computed(() => {
  if (props.depth <= 0) return undefined;
  const indent =
    typeof props.groupIndent === "number"
      ? `${props.groupIndent}px`
      : props.groupIndent;
  return { paddingLeft: indent };
});

const entries = computed(() =>
  resolveVisibleEntries(props.block.items, {
    data: props.formData,
    onlyRequired: props.onlyRequired,
    formRules: props.formRules,
    formSpan: props.formSpan,
    foldingCollapsed: foldingCollapsed.value,
  }),
);

// v-model 修饰符（item.modelModifiers）：配置式渲染无法使用模板 v-model.trim，
// 在统一回写入口等效应用——trim：去除首尾空白；number：尽力转数字（语义同 Vue
// looseToNumber：可解析则转、否则保留原字符串）。仅作用于字符串值；
// lazy 不支持（组件场景请改用 itemRender.events.change 自行监听）
const applyModelModifiers = (v, mods) => {
  if (!mods || typeof v !== "string") return v;
  let val = v;
  if (mods.trim) val = val.trim();
  if (mods.number) {
    const n = Number.parseFloat(val);
    val = Number.isNaN(n) ? val : n;
  }
  return val;
};

const setField = (field, v, item) => {
  emit("update-field", field, applyModelModifiers(v, item?.modelModifiers));
};

// —— 紧凑模式（compact）：可视行划分 ——
// el-row 内所有 el-col 流式换行，DOM 上没有「行」结构；按累计 span ≤ 24 还原可视行，
// 用于「行内任一项配置了 tip → 整行保持默认间隔」的判定（见 index.vue 样式注释）。
const entryRowIndexes = computed(() =>
  resolveVisualRowIndexes(entries.value, GRID_COLS),
);
const tipRows = computed(() =>
  collectTipRows(entries.value, entryRowIndexes.value),
);
// 无 tip 字段时不挂行级捕获监听，避免无需求的表单承担每次聚焦/点击的事件代理开销。
const hasTipFields = computed(() => tipRows.value.size > 0);

const createFieldContext = (item) => ({
  value: props.formData[item.prop],
  prop: item.prop,
  data: props.formData,
  formData: props.formData,
  item,
});

const renderFieldControl = (item, ctx) => {
  if (typeof item.render === "function") return item.render(ctx, h);
  const slotName = item.slot || item.prop;
  if (slots[slotName]) return slots[slotName](ctx);
  const ir = item.itemRender;
  if (ir && ir.name) return renderByItemRender(ir, item, ctx);
  return <span>{ctx.value ?? ""}</span>;
};

const pickOptionComponent = (name) => {
  const n = String(name).toLowerCase();
  if (n.includes("select")) return resolveComponent("el-option");
  if (n.includes("radio")) return resolveComponent("el-radio");
  if (n.includes("checkbox")) return resolveComponent("el-checkbox");
  return null;
};

const renderItemOptions = (ir, ctx) => {
  // 支持静态数组、函数(ctx) 和响应式 ref；render 期间读取以追踪联动依赖。
  const rawOptions = isRef(ir.options) ? ir.options.value : ir.options;
  const optionsList = resolveFieldOptions(rawOptions, ctx);
  if (!optionsList.length) return [];
  const optComp = pickOptionComponent(ir.name);
  if (!optComp) return [];
  const isOptionTag = /select/i.test(ir.name);
  // 选项字段名映射（itemRender.fieldNames）只解析一次，避免逐项重复归一化配置；
  // 字符串等标量选项与自定义字段名对象都在同一趟 map 内归一化，不额外拷贝数组。
  const fieldNames = resolveOptionFieldNames(ir.fieldNames);
  return optionsList.map((raw, index) => {
    const opt = normalizeFieldOption(raw, fieldNames);
    if (!opt) return null;
    // el-option 使用 value 作为值；radio/checkbox 保留 label 兼容旧版本。
    const optProps = isOptionTag
      ? { value: opt.value, label: opt.label }
      : { label: opt.value, value: opt.value };
    return h(
      optComp,
      { key: opt.value ?? index, ...optProps, ...opt.props },
      () => (isOptionTag ? undefined : opt.label),
    );
  });
};

// placeholder 函数仅在渲染期求值：读取的 formData 字段会被 Vue 追踪，依赖变化自动重渲染。
// 只处理 placeholder；其余 props 保持原样透传，避免误调用普通函数类型的 prop。
const resolveItemRenderPlaceholder = (placeholder, ctx) => {
  if (typeof placeholder !== "function") return placeholder;
  const value = placeholder(ctx);
  return value == null ? "" : String(value);
};

// 虚拟滚动下拉（ElSelectV2）的选项只能通过 props.options 传入，不接收 el-option 子节点。
// 配置了 itemRender.options 时归一化后接管（含空数组）；未配置时沿用原生 options，并兜底空数组。
const applyVirtualSelectProps = (ir, ctx, bindProps) => {
  const rawOptions = isRef(ir.options) ? ir.options.value : ir.options;
  if (rawOptions == null) {
    bindProps.options = ir.props?.options ?? [];
    return;
  }
  const list = resolveFieldOptions(rawOptions, ctx);
  const normalized = normalizeVirtualOptions(list, ir.fieldNames);
  bindProps.options = normalized;
  if (normalized === list) return;
  // 归一化返回新数组（自定义 fieldNames 或标量选项）时，覆盖原生映射中的 label/value，
  // 同时保留其余映射（如 disabled），避免两套映射冲突导致选项显示空白。
  bindProps.props = {
    ...(ir.props?.props || {}),
    label: "label",
    value: "value",
  };
};

const renderByItemRender = (ir, item, ctx) => {
  const comp = resolveItemRenderComponent(ir.name);
  // 内部 v-model 绑定放在 ir.props 之后，确保用户在 itemRender.props 中误写
  // modelValue / onUpdate:modelValue 不会破坏组件的双向同步。
  const bindProps = {
    ...ir.props,
    modelValue: ctx.value,
    "onUpdate:modelValue": (v) => setField(item.prop, v, item),
  };
  if (typeof ir.props?.placeholder === "function") {
    bindProps.placeholder = resolveItemRenderPlaceholder(
      ir.props.placeholder,
      ctx,
    );
  }
  // 内置 UploadPro：向父级上报组件实例（el=null 时清理），
  // 供 FormPro 统一登记并暴露 uploadRefs / getUpload(prop) 及上传实例方法代理
  if (comp === UploadPro) {
    bindProps.ref = (el) => emit("register-upload-ref", item.prop, el);
  }
  // 动态禁用 / 只读：item.disabledWhen / item.readonlyWhen 依据当前表单数据求值（ctx 同 options 函数形态），
  // 与静态 itemRender.props.disabled / readonly 为「或」关系（静态 true 恒生效，动态侧只追加不覆盖）。
  // 求值发生在 render 期间，依赖字段变化时自动重渲染（与函数形态 options 同理）。
  const dynState = resolveDynamicControlState(item, ctx);
  if (dynState.disabled) bindProps.disabled = true;
  if (dynState.readonly) bindProps.readonly = true;
  const virtualSelect = isVirtualSelect(ir.name);
  if (virtualSelect) applyVirtualSelectProps(ir, ctx, bindProps);
  const children = virtualSelect ? [] : renderItemOptions(ir, ctx);
  let node = h(comp, bindProps, children.length ? () => children : undefined);
  if (ir.events && typeof ir.events === "object") {
    const ev = {};
    for (const [k, fn] of Object.entries(ir.events)) {
      ev[`on${k.charAt(0).toUpperCase()}${k.slice(1)}`] = fn;
    }
    node = h(node.type, mergeProps(node.props || {}, ev), node.children);
  }
  return node;
};

// —— 标题渲染：冒号 / 加粗 / 溢出隐藏 / 前后缀图标（对齐 vxe-form title* 能力）——
const withTip = (node, tip) =>
  tip ? h(ElTooltip, { content: tip }, () => node) : node;

const renderTitleIcon = (icon) => {
  if (icon == null) return null;
  // 传入图标组件（如 @element-plus/icons-vue）→ 用 ElIcon 包裹；否则原样渲染
  // toRaw 防御：调用方若把组件对象塞进 reactive/ref，此处剥离响应式代理，避免
  // "Vue received a Component that was made a reactive object" 性能警告。
  const comp =
    typeof icon === "function" || (icon && typeof icon === "object")
      ? toRaw(icon)
      : icon;
  const inner =
    typeof comp === "function" || (comp && typeof comp === "object")
      ? h(comp)
      : comp;
  return h(ElIcon, { class: "form-pro__title-icon" }, () => inner);
};

const buildLabel = (item) => {
  const colon = item.titleColon != null ? item.titleColon : props.titleColon;
  // label 加粗：项级 titleBold 显式设置时优先（true/false 均生效），否则跟随表单级 titleBold
  const bold = item.titleBold != null ? !!item.titleBold : props.titleBold;
  const ellipsis =
    item.titleOverflow === "ellipsis" || item.titleOverflow === true;
  const prefixNode = withTip(
    renderTitleIcon(
      item.titlePrefix ??
        (item.titlePrefixTip ? DEFAULT_TITLE_TIP_ICON : null),
    ),
    item.titlePrefixTip,
  );
  const suffixNode = withTip(
    renderTitleIcon(
      item.titleSuffix ??
        (item.titleSuffixTip ? DEFAULT_TITLE_TIP_ICON : null),
    ),
    item.titleSuffixTip,
  );
  const contentStyle = {};
  if (bold) contentStyle.fontWeight = 700;
  if (ellipsis) {
    Object.assign(contentStyle, {
      display: "inline-block",
      maxWidth: item.titleWidth ? `${item.titleWidth}px` : "100%",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
      verticalAlign: "middle",
    });
  }
  const children = [
    prefixNode
      ? h("span", { class: "form-pro__title-prefix" }, [prefixNode])
      : null,
    h(
      "span",
      { class: "form-pro__title-content", style: contentStyle },
      item.label,
    ),
    suffixNode
      ? h("span", { class: "form-pro__title-suffix" }, [suffixNode])
      : null,
    colon ? h("span", { class: "form-pro__title-colon" }, ":") : null,
  ].filter(Boolean);
  return h("span", { class: "form-pro__title" }, children);
};

// —— 控件前后缀（prefix / suffix）：在 el-form-item 内容区、控件的前后渲染文本/元素 ——
// 支持两种形态：
//   ① 字符串 → 渲染为纯文本（如 "￥"、"个"、"元"）
//   ② 函数 (ctx, h) => VNode → 自定义渲染，ctx = { value, prop, data, formData, item }，
//      可读取当前字段值与表单数据，实现「有 xxx 个」等动态文本。
// 应用场景：输入框前加货币符号、后加单位；或展示与当前值联动的描述文本。
const resolveFieldAffix = (val, ctx) => {
  if (val == null || val === "") return null;
  if (typeof val === "function") return val(ctx, h);
  return h("span", { class: "form-pro__field-affix-text" }, String(val));
};

const renderFieldContent = (item) => {
  const ctx = createFieldContext(item);
  const control = renderFieldControl(item, ctx);
  const prefixNode = resolveFieldAffix(item.prefix, ctx);
  const suffixNode = resolveFieldAffix(item.suffix, ctx);
  // 静态字符串后缀即「单位」：参与表单级单位槽宽测量（类名供 index.vue 查询），
  // 并在样式上固定为统一槽宽；函数形态后缀为动态描述文本，不参与对齐。
  const isUnitSuffix = typeof item.suffix === "string" && item.suffix !== "";
  // 无后缀且表单存在单位时，在右侧渲染等宽占位符，使控件右边缘与带单位的 item 对齐
  const reserveSlot = !suffixNode && props.unitSlotWidth > 0;
  // 无前后缀且无需预留时直接返回控件，保持原有 DOM 结构不变（零侵入）
  if (!prefixNode && !suffixNode && !reserveSlot) return control;
  let suffixContent = null;
  if (suffixNode) {
    suffixContent = h(
      "span",
      {
        class: [
          "form-pro__field-suffix",
          isUnitSuffix && "form-pro__field-suffix--unit",
        ],
      },
      [suffixNode],
    );
  } else if (reserveSlot) {
    suffixContent = h("span", {
      class: "form-pro__field-suffix form-pro__field-suffix--reserve",
      "aria-hidden": "true",
    });
  }
  const children = [
    prefixNode
      ? h("span", { class: "form-pro__field-prefix" }, [prefixNode])
      : null,
    h("div", { class: "form-pro__field-control" }, [control]),
    suffixContent,
  ].filter(Boolean);
  return h("div", { class: "form-pro__field-control-wrap" }, children);
};

// —— 紧凑模式：校验错误 tooltip ——
// compact 下原生 .el-form-item__error 由样式隐藏（见 index.vue），错误信息改用 el-tooltip
// 锚定在控件容器（.el-form-item__content）右上角（placement="top-end"）展示：
//   - 受控模式：只传 visible 布尔值、不传 onUpdate:visible → trigger 交互（hover/click/
//     点击外部）全部失效，显隐完全由父级 errorTipVisible 驱动（validate 事件触发，
//     errorTipDuration 秒后自动隐藏）；
//   - zIndex 按「所在层」动态计算：表单位于 el-dialog 内时取该 dialog 遮罩层
//     （.el-overlay）的 z-index + 1 —— 无论该 dialog 的 z-index 多大 tooltip 都浮在其
//     内容之上；而后续打开的嵌套 dialog 会由 EP 分配更高的 z-index，tooltip 允许被其
//     遮挡（只需覆盖所在层，不越层）。不在 dialog 内时退化为 32 位整型最大值；
//   - 仅控制 tooltip 显隐，el-form-item 的 is-error 校验状态不受影响——tooltip 隐藏后
//     控件的错误样式（如红色边框）保持不变。
const MAX_Z_INDEX = 2147483647;

const resolveErrorTipZIndex = (prop) => {
  const inst = props.formItemRefs?.[prop];
  // formItemRefs 存的是 el-form-item 组件实例，$el 为其根元素
  const el = inst?.$el ?? inst;
  // 沿 DOM 向上找所在 el-dialog 的遮罩层（tooltip teleport 到 body，与其平级比较 z-index）
  const overlay = el?.closest?.(".el-overlay");
  if (overlay) {
    const z = parseInt(overlay.style?.zIndex, 10);
    if (Number.isFinite(z)) return z + 1;
  }
  return MAX_Z_INDEX;
};

// 锚点解析：取 el-form-item 的控件容器（.el-form-item__content）而非 item 根元素。
// label-position="top" 时 label 位于控件上方，若锚定整个 item，tooltip 会落在 label
// 之上、与控件之间隔着 label 高度与下外边距，观感偏远；锚定控件容器后 tooltip 紧贴
// 控件顶部，与 label 位置（top/left/right）无关。ElPopperTrigger 经 unrefElement 解包，
// DOM 元素原样返回、组件实例取 $el，两种入参均可。
const resolveErrorTipAnchor = (prop) => {
  const inst = props.formItemRefs?.[prop];
  const el = inst?.$el ?? inst;
  return el?.querySelector?.(".el-form-item__content") ?? el;
};

const renderErrorTip = (item) => {
  if (!props.compact) return null;
  const message = props.fieldErrors?.[item.prop];
  if (!message) return null;
  return h(ElTooltip, {
    visible: !!(props.errorTipVisible && props.errorTipVisible[item.prop]),
    virtualTriggering: true,
    // 锚定控件容器右上角（top-end），使 tooltip 紧贴控件而非整个 item
    virtualRef: resolveErrorTipAnchor(item.prop),
    placement: "top-end",
    effect: "dark",
    content: message,
    popperClass: "form-pro__error-popper",
    zIndex: resolveErrorTipZIndex(item.prop),
    showAfter: 0,
    hideAfter: 0,
  });
};

// —— 填写提示触发：仅限字段控件根节点上的聚焦或点击 ——
// 通过当前行的捕获事件统一代理，不为每种控件单独绑定；label、前后缀、tip/错误文案及
// 内容区空白不属于触发范围。选择弹层被 teleport 后无需再次触发：首次操作已记录粘性状态。
const isTipControlTarget = (target, contentEl) => {
  if (!contentEl.contains(target)) return false;
  let node = target;
  while (node.parentElement && node.parentElement !== contentEl) {
    node = node.parentElement;
  }
  if (node.parentElement !== contentEl) return false;
  if (node.matches(".form-pro__field-tip, .el-form-item__error")) return false;
  if (!node.matches(".form-pro__field-control-wrap")) return true;
  const control = node.querySelector(":scope > .form-pro__field-control");
  return !!control && control.contains(target);
};

const revealTipFromEvent = (event) => {
  const target = event.target;
  const rowEl = event.currentTarget;
  if (!(target instanceof Element) || !(rowEl instanceof Element)) return;
  const itemEl = target.closest("[data-form-pro-tip-prop]");
  // 只处理当前行自己的字段项；嵌套分组/嵌套表单的值由各自的 FormBlock 处理。
  if (!itemEl || itemEl.closest(".form-pro__row") !== rowEl) return;
  const prop = itemEl.getAttribute("data-form-pro-tip-prop");
  if (prop == null || prop === "" || props.revealedTipFields[prop]) return;
  const contentEl = itemEl.querySelector(":scope > .el-form-item__content");
  if (!contentEl || !isTipControlTarget(target, contentEl)) return;
  emit("reveal-tip", prop);
};

const renderFieldEntry = (entry, idx) => {
  const { item, span, required } = entry;
  // 填写/选择提示 tip：位于校验错误提示同一位置（控件下方），颜色为 success 主色调。
  // 无校验错误时：有效 alwaysShowTip 为真则恒显，否则需已由控件聚焦/点击触发并保持。
  // item.alwaysShowTip 优先于表单级 alwaysShowTip；未配置时继承表单级。
  // 一旦校验不通过则隐藏 tip，让位给 el-form-item 的错误提示。
  const tip = item.tip;
  const hasTip = tip != null && tip !== "";
  const hasError = !!(props.fieldErrors && props.fieldErrors[item.prop]);
  const alwaysShowTip = item.alwaysShowTip ?? props.alwaysShowTip;
  const showTip =
    hasTip &&
    !hasError &&
    (alwaysShowTip || !!props.revealedTipFields[item.prop]);
  const formItem = h(
    ElFormItem,
    {
      // 通过事件把该 el-form-item 的完整实例回填到根组件，
      // 供 FormPro 暴露 getFormItem(prop) / formItemRefs。
      ref: (el) => emit("register-form-item-ref", item.prop, el),
      label: item.label,
      prop: item.prop,
      required,
      rules: item.rules,
      // 项级 label 宽度：el-form-item 的 label-width 优先级高于 el-form 的 labelWidth
      // （未配置时为 undefined，自动回退表单级）；itemProps.labelWidth 仍可覆盖
      labelWidth: item.labelWidth,
      ...item.itemProps,
      // 内部标记：行级事件代理据此映射到字段；未配置 tip 的项不参与。
      "data-form-pro-tip-prop": hasTip ? String(item.prop) : undefined,
    },
    {
      label: () => buildLabel(item),
      default: () => {
        const nodes = [renderFieldContent(item)];
        if (showTip) {
          nodes.push(
            h("div", { class: "form-pro__field-tip", title: tip }, tip),
          );
        }
        return nodes;
      },
    },
  );
  // 紧凑模式：所在可视行不含 tip 项 → 间隔收紧（6px，样式见 index.vue）；
  // 行内任一项配置了 tip → 整行保持默认间隔（含 tip 行的 col 不加修饰类）
  const rowIdx = entryRowIndexes.value[idx] ?? 0;
  const colClass = {
    "form-pro__col--tight": props.compact && !tipRows.value.has(rowIdx),
    "form-pro__col--tip-wrap": props.compact && hasTip,
  };
  const errorTipNode = renderErrorTip(item);
  return h(ElCol, { span, class: colClass }, () =>
    errorTipNode ? [formItem, errorTipNode] : formItem,
  );
};

const renderCollapseNode = (entry) => {
  const { item, span } = entry;
  const collapsed = foldingCollapsed.value;
  const toggle = () => {
    foldingCollapsed.value = !collapsed;
  };
  // 默认展开/收起按钮；支持 item.render / item.slot 自定义
  let content;
  if (typeof item.render === "function") {
    content = item.render({ collapsed, toggle, data: props.formData }, h);
  } else if (item.slot && slots[item.slot]) {
    content = slots[item.slot]({ collapsed, toggle, data: props.formData });
  } else {
    content = h(
      "span",
      {
        class: "form-pro__collapse-btn",
        onClick: toggle,
      },
      () => [
        collapsed ? "展开" : "收起",
        h(ElIcon, { class: "form-pro__collapse-arrow" }, () =>
          h(collapsed ? ArrowDown : ArrowUp),
        ),
      ],
    );
  }
  const wrap = h(
    "div",
    {
      style: { textAlign: item.align || "right" },
    },
    [content],
  );
  // span 控制占位宽度；未设置时默认 24（整行），由 utils 解析保证。
  return h(ElCol, { span }, () => wrap);
};

const renderInsertEntry = (entry) => {
  const { item, span } = entry;
  let content = null;
  if (typeof item.render === "function") {
    content = item.render({ data: props.formData }, h);
  } else if (item.slot && slots[item.slot]) {
    content = slots[item.slot]({ data: props.formData });
  }
  // 始终用 el-col 包裹：保证 span=24 时内容（如表格）能撑满整行宽度
  return <ElCol span={span}>{content}</ElCol>;
};

// 换行占位条目（item.newline）：整行、零高度的空 el-col，仅用于把后续 el-col
// 挤到下一可视行；不改变任何 item 的 span（占位宽度），也不产生可见间距。
const renderBreakEntry = () => (
  <ElCol span={GRID_COLS} class="form-pro__col--break" />
);

// —— 分组展开/折叠过渡动画 ——
// 采用 CSS grid-template-rows: 0fr → 1fr 技巧实现高度平滑过渡：
//   - 折叠时 grid-template-rows: 0fr，内容行高度收为 0；展开时 1fr，撑满内容高度
//   - overflow:hidden 裁剪溢出内容，避免折叠过程中内容溢出
//   - 过渡属性 grid-template-rows 现代浏览器均支持，无需 JS 测量 scrollHeight，
//     也不依赖 transitionend 事件，比 JS 钩子方案更稳定可靠。
// 展开/折叠时长统一由 CSS 变量 --form-pro-group-duration 控制（默认 300ms）。
// （动画由 CSS 实现，render 中始终渲染 body，仅切换 is-collapsed 类）

const renderNestedBlock = (block) => {
  const group = block.group;
  const collapsible = group
    ? (props.getGroupCollapsible?.(group) ?? true)
    : true;
  const collapsed = group
    ? collapsible && (props.getGroupCollapsed?.(group) ?? !!group.fold)
    : false;
  return h(
    currentInstance.type,
    {
      key: block.path,
      block,
      depth: block.depth ?? props.depth + 1,
      groupIndent: props.groupIndent,
      formData: props.formData,
      onlyRequired: props.onlyRequired,
      formRules: props.formRules,
      formSpan: props.formSpan,
      gutter: props.gutter,
      titleColon: props.titleColon,
      titleBold: props.titleBold,
      fieldErrors: props.fieldErrors,
      alwaysShowTip: props.alwaysShowTip,
      revealedTipFields: props.revealedTipFields,
      border: props.border,
      compact: props.compact,
      unitSlotWidth: props.unitSlotWidth,
      errorTipVisible: props.errorTipVisible,
      collapsible,
      collapsed,
      formItemRefs: props.formItemRefs,
      getGroupCollapsed: props.getGroupCollapsed,
      getGroupCollapsible: props.getGroupCollapsible,
      getGroupAllCollapsed: props.getGroupAllCollapsed,
      onUpdateField: (field, value) => emit("update-field", field, value),
      onToggleGroup: (target) => emit("toggle-group", target),
      onToggleAll: (target) => emit("toggle-all", target),
      onRegisterFormItemRef: (prop, el) =>
        emit("register-form-item-ref", prop, el),
      onRegisterUploadRef: (prop, el) => emit("register-upload-ref", prop, el),
      onRevealTip: (prop) => emit("reveal-tip", prop),
    },
    slots,
  );
};

const renderGroupExtension = (group) => {
  const ctx = { group, collapsed: props.collapsed, data: props.formData };
  if (typeof group.render === "function") return group.render(ctx, h);
  if (group.slot && slots[group.slot]) return slots[group.slot](ctx);
  return null;
};

const renderGroupHeader = (group, canCollapse) => {
  const headerClass = canCollapse
    ? "form-pro__group-header"
    : "form-pro__group-header is-static";
  const toggle = () => emit("toggle-group", group);
  const groupExtra = renderGroupExtension(group);
  const allCollapsed = props.getGroupAllCollapsed?.(group) ?? false;
  const titleContent = (
    <>
      {canCollapse ? (
        <ElIcon class="form-pro__group-arrow">
          {props.collapsed ? <ArrowRight /> : <ArrowDown />}
        </ElIcon>
      ) : null}
      <span
        class="form-pro__group-title"
        style={resolveGroupTitleStyle(group)}
      >
        {group.title}
      </span>
      {slots[`group-${group.title}`]
        ? slots[`group-${group.title}`]({
            group,
            collapsed: props.collapsed,
          })
        : null}
    </>
  );
  const headerMain = canCollapse ? (
    <button
      type="button"
      class="form-pro__group-header-main"
      aria-expanded={!props.collapsed}
      onClick={toggle}
    >
      {titleContent}
    </button>
  ) : (
    <div class="form-pro__group-header-main">{titleContent}</div>
  );
  return (
    <div class={headerClass}>
      {headerMain}
      {/* 扩展区独立于可点击区，点击不会触发分组折叠。 */}
      {groupExtra ? (
        <span class="form-pro__group-header-extra">{groupExtra}</span>
      ) : null}
      {/* allToggle：树形分组切换当前子树；旧扁平配置保持切换整个表单 */}
      {canCollapse && group.allToggle ? (
        <button
          type="button"
          class="form-pro__group-toggle form-pro__group-toggle-all"
          onClick={() => emit("toggle-all", group)}
        >
          <ElTag type="primary" effect="plain" size="small">
            {allCollapsed ? "展开全部" : "折叠全部"}
          </ElTag>
        </button>
      ) : null}
    </div>
  );
};

const render = () => {
  const { group } = props.block;
  const colNodes = entries.value.map((e, idx) => {
    if (e.kind === "field") return renderFieldEntry(e, idx);
    if (e.kind === "collapseNode") return renderCollapseNode(e);
    if (e.kind === "break") return renderBreakEntry();
    return renderInsertEntry(e);
  });
  const row = (
    <ElRow
      gutter={props.gutter}
      class={{ "form-pro__row": true, "form-pro__row--border": props.border }}
      onPointerdownCapture={hasTipFields.value ? revealTipFromEvent : undefined}
      onFocusinCapture={hasTipFields.value ? revealTipFromEvent : undefined}
    >
      {colNodes}
    </ElRow>
  );
  const nestedNodes = (props.block.children || []).map(renderNestedBlock);
  const bodyContent = nestedNodes.length
    ? h("div", { class: "form-pro__group-content" }, [
        props.block.items.length ? row : null,
        ...nestedNodes,
      ])
    : row;
  if (!group) return row;
  const canCollapse = props.collapsible !== false;
  return (
    <div
      class={{
        "form-pro__group": true,
        "form-pro__group--nested": props.depth > 0,
      }}
      data-collapsed={props.collapsed}
      data-group-path={props.block.path}
      data-group-depth={props.block.path === undefined ? undefined : props.depth}
      style={groupIndentStyle.value}
    >
      {renderGroupHeader(group, canCollapse)}
      <div
        class={{
          "form-pro__group-body": true,
          "is-collapsed": !!props.collapsed,
        }}
      >
        {bodyContent}
      </div>
    </div>
  );
};

defineExpose({ entries });
</script>

<template>
  <component :is="render" />
</template>

<style lang="scss" scoped>
// FormBlock 的 DOM 全部由 render 函数（h()）动态生成，深层子节点不会带上 scoped 的 data-v 属性，
// 因此这些类必须用 :deep() 才能命中（依赖组件根节点携带的作用域属性做祖先匹配）。
:deep(.form-pro__title) {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}
:deep(.form-pro__title-prefix) {
  margin-right: 4px;
  display: inline-flex;
  align-items: center;
}
:deep(.form-pro__title-suffix) {
  margin-left: 4px;
  display: inline-flex;
  align-items: center;
}
:deep(.form-pro__title-icon) {
  display: inline-flex;
  align-items: center;
  cursor: help;
  color: var(--el-text-color-secondary);
}
:deep(.form-pro__title-colon) {
  margin-left: 2px;
  font-weight: normal;
}
// 控件前后缀容器：prefix + 控件 + suffix 横向排列、垂直居中。
// 控件槽位拉满前后缀之间的剩余空间，使「有/无前后缀」的 item 右边缘对齐（上下整齐）；
// suffix 随之位于内容区右端。仅在配置了 prefix / suffix 时渲染；无前后缀时 DOM 与原结构一致（零侵入）。
// （DOM 由 render 函数生成，需 :deep 命中）
:deep(.form-pro__field-control-wrap) {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}
:deep(.form-pro__field-prefix),
:deep(.form-pro__field-suffix) {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--el-text-color-regular);
  font-size: var(--el-font-size-base, 14px);
  line-height: 1;
  white-space: nowrap;
}
// 控件槽位：拉满剩余空间（flex:1 1 auto），与无前后缀 item 的控件右边缘对齐。
// min-width:0 允许内部控件在空间不足时正确收缩。
:deep(.form-pro__field-control) {
  flex: 1 1 auto;
  min-width: 0;
}
// el-input-number 默认固定 150px（EP 样式），与 el-input / el-select / el-date-editor 等
// 拉满内容区的控件混排时右边缘不对齐（上下 item 参差不齐）；此处统一拉满。
// 仅作用于 FormPro 直接渲染的控件根（内容区直接子级 / 前后缀槽位直接子级），
// 不影响用户自定义 render/slot 内部的嵌套控件。
:deep(.el-form-item__content > .el-input-number),
:deep(.form-pro__field-control > .el-input-number) {
  width: 100%;
}
// 前后缀纯文本节点（字符串形态）的样式占位
:deep(.form-pro__field-affix-text) {
  display: inline;
}
// 单位槽宽对齐：带单位的静态后缀固定为统一槽宽（文本左端对齐，不同长度单位不挤动控件），
// 不带单位的字段渲染同宽占位符——两类 item 的控件右边缘一致，垂直方向上下对齐。
// 槽宽由 index.vue 测量最宽单位文本后以 CSS 变量 --form-pro-unit-slot 下发；
// 变量缺失（表单内无静态单位后缀）时回退 auto，原样式不受影响。
:deep(.form-pro__field-suffix--unit),
:deep(.form-pro__field-suffix--reserve) {
  width: var(--form-pro-unit-slot, auto);
  justify-content: flex-start;
}
// 字段「填写/选择提示」：与 el-form-item 错误提示共用同一位置（控件正下方，绝对定位），
// 颜色为 success 主色调。仅在字段未校验失败时渲染；校验失败时由 el-form-item 错误提示占据该位置。
// （DOM 由 render 函数生成，需 :deep 命中；定位参照 .el-form-item__content 的 position:relative）
:deep(.form-pro__field-tip) {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  max-width: 100%;
  color: var(--el-color-success);
  font-size: 12px;
  line-height: 1.4;
  padding-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
// 校验错误提示（el-form 原生 .el-form-item__error）：空间不足时单行省略为 …，
// 完整文本通过 title 属性悬浮展示（title 由 index.vue 的校验事件注入）。
:deep(.el-form-item__error) {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
// 换行占位列（item.newline）：整行、零高度、无内边距/边框，仅用于强制后续 el-col
// 换到下一可视行；自身不占据垂直空间，不改变任何 item 的 span（宽度）。
// 边框模式（.form-pro--border）下不绘制网格线，见 index.vue。
:deep(.form-pro__col--break) {
  height: 0;
  padding: 0;
  overflow: hidden;
  pointer-events: none;
}

:deep(.form-pro__collapse-btn) {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  cursor: pointer;
  user-select: none;
  padding-left: 6px;
  font-size: var(--el-form-label-font-size, var(--el-font-size-base));
  line-height: var(--el-form-item-label-height, var(--el-component-size));
  height: var(--el-form-item-label-height, var(--el-component-size));
  color: var(--el-text-color-regular);

  &:hover {
    color: var(--el-color-primary);
  }
}
:deep(.form-pro__collapse-arrow) {
  font-size: 12px;
  transition: transform 0.2s;
}
// 分组样式：分组 DOM 同样由本组件 render 函数生成，需用 :deep() 命中
:deep(.form-pro__group) {
  margin-bottom: 12px;
}
:deep(.form-pro__group-header) {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 0;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
// 可点击区（箭头 + 标题）：承载折叠/展开点击；悬浮时文本与箭头颜色不变，仅保留手型提示可点击
:deep(.form-pro__group-header-main) {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  user-select: none;
}
:deep(button.form-pro__group-header-main),
:deep(button.form-pro__group-toggle) {
  appearance: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
// 不可折叠：无手型
:deep(.form-pro__group-header.is-static .form-pro__group-header-main) {
  cursor: default;
}
:deep(.form-pro__group-header-main:focus-visible),
:deep(.form-pro__group-toggle-all:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
// 分组标题前的折叠/展开图标：primary 主色调并视觉加粗。
// Element 箭头图标为填充型 SVG（无描边），通过叠加同色细描边实现加粗观感
:deep(.form-pro__group-arrow) {
  transition: transform 0.2s;
  font-size: 14px;
  color: var(--el-color-primary);

  svg {
    stroke: currentColor;
    stroke-width: 64;
  }
}
:deep(.form-pro__group-title) {
  font-size: 14px;
}
// 分组标题与右侧按钮之间的扩展区（提示信息等）：由 header flex 容器负责垂直居中与间距，
// 自身仅需 inline-flex 使内部元素（图标/文字）按一行排列
:deep(.form-pro__group-header-extra) {
  display: inline-flex;
  align-items: center;
}
// 分组头「展开全部 / 折叠全部」按钮靠右，扩展区位于标题与该按钮之间
:deep(.form-pro__group-toggle) {
  margin-left: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}
:deep(.form-pro__group-toggle-all) {
  margin-left: 6px;
}
:deep(.form-pro__group-body) {
  // 展开/折叠高度动画：用 grid-template-rows 0fr → 1fr 实现
  // （0fr 时内容行高度收为 0，1fr 时撑满内容自然高度）
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows var(--form-pro-group-duration, 300ms) ease,
    opacity var(--form-pro-group-duration, 300ms) ease,
    padding-top var(--form-pro-group-duration, 300ms) ease;
  overflow: hidden;
  padding-top: 4px;

  // 直接子元素（ElRow）需 min-height:0 + overflow:hidden，
  // grid 折叠技巧才能将内容裁剪到 0 高度
  > * {
    min-height: 0;
    overflow: hidden;
  }
}
// 折叠态：grid-template-rows 收为 0fr，配合 opacity 淡出与 padding-top 收起
:deep(.form-pro__group-body.is-collapsed) {
  grid-template-rows: 0fr;
  opacity: 0;
  padding-top: 0;
}
</style>
