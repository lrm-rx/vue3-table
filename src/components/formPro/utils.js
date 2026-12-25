import { castArray, isFunction, isNumber, isPlainObject, set as lodashSet, isEqual } from "lodash-es";

/**
 * FormPro 配置处理纯函数（与渲染解耦，便于单测）。
 *
 * 配置模型（与 vxe-form 配置式表单对齐 + 扩展）：
 *
 *   // 表单级 props：
 *   //   modelValue / v-model : 表单数据对象
 *   //   items                : 配置数组（见下）
 *   //   span                 : 默认每项占位列数（24 栅格），默认 24
 *   //   gutter               : el-row 间距，默认 0
 *   //   onlyRequired         : 仅显示必填项，默认 false
 *   //   其余属性全部透传给 el-form（labelWidth / labelPosition / rules / inline / disabled ...）
 *
 *   // item 配置：
 *   {
 *     // —— 分组标记（出现后，后续 prop 项归入该分组，直到下一个分组或末尾）——
 *     group: true,            // 标记为分组头
 *     title: '基本信息',       // 分组标题
 *     fold: false,            // 是否默认折叠（true=收起）
 *     children: [],           // 可选：树形子配置；仅分组头上的数组生效，支持任意层级，
 *                              //   所有字段仍写入同一个平面 formData
 *     titleBold: true,        // 分组标题是否加粗：true→700，false→400，未设置→默认 600
 *     titleStyle: { color: '#409eff', fontSize: 15 },  // 分组标题自定义样式（颜色/字号等，
 *                                                      //   与标题加粗叠加；fontWeight 优先于此处布尔推导）
 *     // —— 普通表单项 ——
 *     prop: 'username',       // 字段名（v-model 键，对应 el-form-item 的 prop）
 *     label: '用户名',         // el-form-item label
 *     span: 12,               // 该项栅格占位（优先级 > 表单级 span）
 *     rules: [],              // el-form-item 校验规则（也可由 el-form rules 统一提供）
 *     tip: '请输入真实姓名',    // 填写/选择提示：位于「校验错误提示」同一位置（控件下方），
 *                              //   颜色为 success 主色调；只要字段未校验不通过就一直显示，
 *                              //   一旦校验失败则隐藏、让位给错误提示。传空串等同不配置。
 *     visible: true,          // 静态显隐
 *     visibleMethod: (data) => boolean,  // 动态显隐（data 为当前表单数据）
 *     hiddenValue: '',           // 隐藏时以此值提交（如 '' / null，用于让后端清空字段）；覆盖表单级 hiddenValue
 *     // 控件渲染三选一（优先级 render > slot > itemRender）：
 *     render: (ctx, h) => h(...),  // JSX 渲染函数；ctx = { value, prop, data, form }
 *     slot: 'username',             // 引用外部具名插槽 #username，props { value, prop, data, form }
 *     itemRender: {                 // 配置式渲染（element-plus 组件名 + props + options）
 *       name: 'ElInput',
 *       props: { placeholder: '请输入' },
 *       options: [{ label, value }],  // ElSelect/ElRadio/ElCheckbox 选项，支持三种形态：
 *                                    //   ① 静态数组；② (ctx)=>Option[] 函数（ctx.data 联动）；
 *                                    //   ③ 响应式 ref（后端异步数据到位自动重渲染）
 *       events: { change: () => {} },
 *     },
 *     // 控件前后缀（在控件的前/后渲染文本或元素，非 label 区域）：
 *     prefix: '￥',                  // 字符串 → 渲染为纯文本（如货币符号、单位前缀）
 *     suffix: '元',                  // 字符串 → 渲染为纯文本（如单位、量词后缀）
 *     // 也可传函数 (ctx, h) => VNode，ctx = { value, prop, data }，
 *     // 可读取当前字段值实现动态文本，如 suffix: (ctx) => `有 ${ctx.value} 个`
 *   }
 *
 *   // 插入项（无 prop，在表单项之间插入任意组件/元素，不包裹 el-form-item）：
 *   { slot: 'divider' }            // 引用外部具名插槽
 *   { render: (ctx, h) => h('div', '分隔') }  // JSX
 *   { span: 24 }  // 可带 span 控制占位宽度，默认 24（整行）
 *
 *   // 占位项（留白）：空对象 {} 即合法配置——无 prop/slot/render 时渲染为空 el-col，
 *   //   占据一个默认 span（columns 推导或表单级 span），用于两个 item 之间留白；
 *   //   { span: 8 } 可指定占位宽度。也受 visible / visibleMethod 控制（条件留白）。
 */

/** 24 栅格总数 */
export const GRID_COLS = 24;

/**
 * 判断一个 item 是否为分组头。
 */
export const isGroupItem = (item) => !!item && item.group === true;

/**
 * 判断一个 item 是否为树形分组。只有分组头上的 children 才表示子配置，
 * 普通字段或插入项上的同名业务属性不会被递归解析。
 */
export const isTreeGroupItem = (item) =>
  isGroupItem(item) && Array.isArray(item.children);

/**
 * 深度优先展开配置，保留分组头及所有字段 / 插入项的原始引用和声明顺序。
 * 旧扁平配置仅做浅拷贝；树形分组的 children 会递归展开。
 */
export const flattenFormItems = (items = []) => {
  const out = [];
  for (const item of items) {
    out.push(item);
    if (isTreeGroupItem(item)) out.push(...flattenFormItems(item.children));
  }
  return out;
};

/**
 * 判断一个 item 是否为「折叠触发节点」（vxe-form 的 collapseNode：渲染展开/收起按钮）。
 * 内部使用。
 */
const isCollapseNode = (item) => !!item && item.collapseNode === true;

/**
 * 判断一个 item 是否为「可折叠项」（vxe-form 的 folding：默认收起时隐藏）。
 * 内部使用。
 */
const isFoldingItem = (item) => !!item && item.folding === true;

/**
 * 判断一个 item 是否为「插入项」（无 prop 且非分组头，在表单项之间插入元素）。
 */
export const isInsertItem = (item) =>
  !!item && !isGroupItem(item) && item.prop === undefined;

/**
 * 判断一个 item 是否为「字段项」（带 prop 的普通表单项）。
 */
export const isFieldItem = (item) =>
  !!item && !isGroupItem(item) && item.prop !== undefined;

/**
 * 判定字段项是否必填：其 rules（含 el-form 统一 rules[prop]）中存在 required:true。
 */
export const isItemRequired = (item, formRules = {}) => {
  if (!item || item.prop === undefined) return false;
  const rules = [
    ...(Array.isArray(item.rules) ? item.rules : []),
    ...(Array.isArray(formRules[item.prop]) ? formRules[item.prop] : []),
  ];
  return rules.some((r) => r && r.required === true);
};

/**
 * 判定字段项当前是否可见：
 *   visible === false  → 隐藏
 *   visibleMethod(data) === false → 隐藏
 *   onlyRequired && 非必填 → 隐藏
 *   分组折叠 → 分组内所有项隐藏（由渲染层处理，此处只看单 item）
 */
export const isItemVisible = (item, { data, onlyRequired, formRules } = {}) => {
  if (!item) return false;
  if (item.visible === false) return false;
  if (typeof item.visibleMethod === "function" && item.visibleMethod(data) === false)
    return false;
  if (onlyRequired && isFieldItem(item) && !isItemRequired(item, formRules))
    return false;
  return true;
};

/**
 * 仅判定字段项是否因「可见性配置」（visible / visibleMethod）被隐藏。
 * 与 isItemVisible 的区别：不考虑 onlyRequired，也不考虑分组折叠。
 * 用于「提交时移除隐藏项的值」——onlyRequired 隐藏的项需要保留其值。
 */
export const isHiddenByVisibility = (item, data = {}) => {
  if (!isFieldItem(item)) return false;
  if (item.visible === false) return true;
  if (typeof item.visibleMethod === "function" && item.visibleMethod(data) === false)
    return true;
  return false;
};

/**
 * 收集所有「因可见性隐藏且需要在提交时改写值」的字段及其改写值。
 *
 * @param {Array}  items        表单配置数组
 * @param {Object} data         当前表单数据（用于 visibleMethod 判定）
 * @param {*}      hiddenValue  表单级改写值（item.hiddenValue 可单独覆盖）
 * @returns {Map<string, *>} 「需改写值的字段 prop → 改写值」映射
 *
 * 规则：
 *  - 仅统计 isHiddenByVisibility 为 true 的字段（visible / visibleMethod 隐藏）；
 *  - onlyRequired 导致的隐藏不计入（其值保留）；
 *  - 每项改写值：item.hiddenValue 显式指定（!== undefined）时优先，否则跟随表单级 hiddenValue；
 *  - 最终改写值为 undefined 表示「不改写」（隐藏字段按原值提交），不进入映射。
 */
export const collectHiddenValueOverrides = (
  items = [],
  data = {},
  hiddenValue = undefined,
) => {
  const map = new Map();
  for (const item of flattenFormItems(items)) {
    if (isGroupItem(item)) continue;
    if (!isHiddenByVisibility(item, data)) continue;
    const value = item.hiddenValue !== undefined ? item.hiddenValue : hiddenValue;
    if (value !== undefined) map.set(item.prop, value);
  }
  return map;
};

/**
 * 收集配置中所有「字段项」的 prop（去重，保持出现顺序）。
 * 用于自动补全初始值、统一处理等场景。
 */
export const collectFieldProps = (items = []) => {
  const set = new Set();
  for (const item of flattenFormItems(items)) {
    if (isFieldItem(item)) set.add(item.prop);
  }
  return [...set];
};

/**
 * 解析 itemRender.options：支持「静态数组 / 函数」两种形态，
 * 统一返回选项数组（非法形态兜底为空数组）。
 *
 * 设计目的——解决选择类组件的 options 赋值痛点：
 *   1. 静态数组：options: [{ label, value }]（原有能力，原样兼容）
 *   2. 函数（级联联动）：options: (ctx) => Option[]
 *      —— ctx = { data, value, prop }，data 为当前表单数据，
 *         据此可实现「A 字段变化 → B 字段选项联动」。
 *   3. 后端异步数据：由调用方把接口结果写入响应式 ref，再以
 *      options: () => someRef.value 或直接传 ref 的形式提供；
 *      因解析发生在 render 期间，读取 ref 会被 Vue 追踪依赖，
 *      数据到位后自动重渲染，无需手动刷新。
 *
 * 注意：函数若返回 Promise / 非数组（如尚未加载完成），此处按空数组处理，
 *       渲染不会报错；异步数据请用 ref 承载，不要让 options 直接返回 Promise。
 *
 * @param {Array|Function} options  选项配置
 * @param {Object} ctx              渲染上下文 { data, value, prop }
 * @returns {Array} 选项数组
 */
export const resolveFieldOptions = (options, ctx = {}) => {
  if (typeof options === "function") {
    const resolved = options(ctx);
    return Array.isArray(resolved) ? resolved : [];
  }
  if (Array.isArray(options)) return options;
  return [];
};

/** 选项默认字段名（标准 { label, value } 结构） */
const DEFAULT_OPTION_FIELDS = { label: "label", value: "value" };

/**
 * 解析 itemRender.fieldNames：自定义选项的 label / value 字段名。
 * 接口返回的数据字段常不是 label / value（如 { name, id }），映射后可直接作为选项渲染：
 *   itemRender: { name: 'ElSelect', fieldNames: { label: 'name', value: 'id' } }
 * 静态 / 函数 / ref / optionsSource 拉取的选项走同一渲染路径，映射一并生效。
 * 未配置（或某项字段名为空）时回退默认 'label' / 'value'。
 *
 * @param {Object} fieldNames { label?: string, value?: string }
 * @returns {{ label: string, value: string }} 归一化后的字段名
 */
export const resolveOptionFieldNames = (fieldNames) => {
  if (!isPlainObject(fieldNames)) return DEFAULT_OPTION_FIELDS;
  return {
    label: fieldNames.label || DEFAULT_OPTION_FIELDS.label,
    value: fieldNames.value || DEFAULT_OPTION_FIELDS.value,
  };
};

/**
 * 归一化单个选项为 { label, value, props }，供渲染层统一消费：
 *   - 标量（字符串 / 数字等）→ label = value = 原值（options: ['甲', '乙'] 直接可用）；
 *   - 对象 → 按 fieldNames 取 label / value，目标字段缺失时回退标准字段名；
 *     props 原样透传给 el-option / el-radio / el-checkbox（如 disabled）。
 * null / undefined 返回 null（渲染层忽略该选项）。
 *
 * @param {*}      option     原始选项（标量或对象）
 * @param {Object} [fieldNames] resolveOptionFieldNames 的返回值（已归一化的字段名）
 * @returns {{ label: *, value: *, props: Object|undefined } | null}
 */
export const normalizeFieldOption = (
  option,
  fieldNames = DEFAULT_OPTION_FIELDS,
) => {
  if (option === null || option === undefined) return null;
  if (typeof option !== "object") {
    return { label: option, value: option, props: undefined };
  }
  return {
    label: option[fieldNames.label] ?? option.label,
    value: option[fieldNames.value] ?? option.value,
    props: option.props,
  };
};

/** 虚拟滚动下拉（ElSelectV2）名称判定：ElSelectV2 / el-select-v2 等 */
export const isVirtualSelect = (name) => /select-?v2/i.test(String(name ?? ""));

// 虚拟滚动选项归一化缓存：原始数组 → { signature, length, list }。
// 大列表（虚拟滚动的典型场景）每次 render 都重新拷贝对象代价高，命中缓存时 O(1)；
// 字段名映射变化（signature）或数组长度变化（原地增删）时重新归一化。
const virtualOptionsCache = new WeakMap();

/**
 * 单趟归一化为虚拟滚动下拉要求的「对象数组」（ElSelectV2 只接受对象选项）：
 *   - 默认字段名 + 对象选项：整体复用原数组（零拷贝，不产生新对象）；
 *   - 自定义字段名：复制选项并补齐 label / value（保留 disabled 等其它字段）；
 *   - 标量（字符串 / 数字）：转为 { label: v, value: v }；
 *   - null / undefined 项剔除。
 */
const buildVirtualOptions = (options, labelKey, valueKey) => {
  const defaultKeys = labelKey === "label" && valueKey === "value";
  const out = new Array(options.length);
  let changed = false;
  for (let i = 0; i < options.length; i++) {
    const raw = options[i];
    if (defaultKeys && raw !== null && typeof raw === "object") {
      out[i] = raw; // 默认字段名 + 对象：原样复用
      continue;
    }
    changed = true;
    if (raw === null || raw === undefined) {
      out[i] = null;
    } else if (typeof raw === "object") {
      out[i] = {
        ...raw,
        label: raw[labelKey] ?? raw.label,
        value: raw[valueKey] ?? raw.value,
      };
    } else {
      out[i] = { label: raw, value: raw };
    }
  }
  return changed ? out.filter(Boolean) : options;
};

/**
 * 校验缓存的归一化结果是否仍与当前数组内容一致：
 * O(n) 只读比较（不产生新对象、不复制数组），逐项读取自定义字段，
 * 因此原地修改某个选项的 label / value 也能被识别（并建立响应式依赖）。
 */
const isVirtualOptionsFresh = (options, labelKey, valueKey, cached) => {
  const list = cached.list;
  if (list.length !== options.length) return false;
  for (let i = 0; i < options.length; i++) {
    const raw = options[i];
    const item = list[i];
    if (item === raw) continue; // 同一引用（零拷贝项）：天然同步
    if (raw === null || raw === undefined || !item) return false;
    if (typeof raw !== "object") {
      if (item.label !== raw || item.value !== raw) return false;
      continue;
    }
    if (
      (raw[labelKey] ?? raw.label) !== item.label ||
      (raw[valueKey] ?? raw.value) !== item.value
    ) {
      return false;
    }
  }
  return true;
};

/**
 * 归一化选项数组为 ElSelectV2 可直接使用的对象数组（带缓存）。
 * 默认配置（对象选项 + 标准 label/value）下原样返回入参数组，零拷贝、零额外开销；
 * 仅自定义字段名或标量选项时才复制（归一化结果按数组引用缓存）。
 *
 * @param {Array}  options     resolveFieldOptions 的结果
 * @param {Object} [fieldNames] itemRender.fieldNames
 * @returns {Array} 归一化后的选项数组（默认配置下即原数组引用）
 */
export const normalizeVirtualOptions = (options, fieldNames) => {
  if (!Array.isArray(options) || options.length === 0) return [];
  const { label: labelKey, value: valueKey } =
    resolveOptionFieldNames(fieldNames);
  const signature = `${labelKey}|${valueKey}`;
  const cached = virtualOptionsCache.get(options);
  if (cached && cached.signature === signature) {
    // 零拷贝结果即入参数组本身，永远与源同步；映射结果需逐项校验是否被原地修改
    if (
      cached.zeroCopy ||
      isVirtualOptionsFresh(options, labelKey, valueKey, cached)
    ) {
      return cached.list;
    }
  }
  const list = buildVirtualOptions(options, labelKey, valueKey);
  virtualOptionsCache.set(options, {
    signature,
    zeroCopy: list === options,
    list,
  });
  return list;
};

/**
 * 根据字段项的控件类型推导一个「合理的空默认值」，避免用户逐个声明 ""。
 * 推导规则（基于 itemRender.name，忽略大小写）：
 *   - Switch        → false
 *   - CheckboxGroup → []
 *   - Upload / UploadPro（el-upload 系列）→ []
 *   - 其余（Input/Select/Radio/DatePicker/InputNumber…）→ ""
 * 若 item 显式声明了 defaultValue，则优先使用它（作为该项的固定默认值）。
 */
export const deriveDefaultValue = (item) => {
  if (item && item.defaultValue !== undefined) return item.defaultValue;
  const name = String(item?.itemRender?.name || "").toLowerCase();
  if (name.includes("switch")) return false;
  if (name.includes("checkbox")) return [];
  if (name.includes("upload")) return [];
  return "";
};

/**
 * 基于 items 配置生成「完整初始值对象」：
 * 每个字段项都有值（显式 defaultValue 或按控件类型推导的空默认值），
 * 再用 overrides（用户传入的 modelValue）覆盖——用户只写有意义的非空默认值即可。
 *
 * @param {Array} items      表单配置
 * @param {Object} overrides 用户提供的初始值（优先级最高，已存在的键不被默认值覆盖）
 * @returns {Object} 补全后的初始值对象（新对象，不修改入参）
 */
export const buildInitialData = (items = [], overrides = {}) => {
  const base = {};
  for (const item of flattenFormItems(items)) {
    if (!isFieldItem(item)) continue;
    base[item.prop] = deriveDefaultValue(item);
  }
  return { ...base, ...(overrides || {}) };
};

/**
 * 解析分组标题的内联样式：
 *   - titleStyle：自定义任意样式（颜色/字号等），原样展开；
 *   - titleBold：true → fontWeight 700，false → 400，未设置 → 不加内联字重
 *     （继承 CSS 默认 600）；
 *   - titleStyle.fontWeight 显式指定时优先于 titleBold 的布尔推导。
 * 纯函数：不修改入参，返回新样式对象。
 *
 * @param {Object} groupItem 分组头配置（{ title, titleBold, titleStyle, ... }）
 * @returns {Object} 内联样式对象
 */
export const resolveGroupTitleStyle = (groupItem = {}) => {
  const style = { ...(groupItem.titleStyle || {}) };
  if (style.fontWeight == null) {
    if (groupItem.titleBold === true) style.fontWeight = 700;
    else if (groupItem.titleBold === false) style.fontWeight = 400;
  }
  return style;
};

/**
 * 解析 item 的栅格占位：item.span 优先，否则回退表单级 span（默认 24）。
 * 越界值钳制到 [1, 24]。
 */
export const resolveSpan = (item, formSpan = GRID_COLS) => {
  const raw = item?.span != null ? item.span : formSpan;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > GRID_COLS) return GRID_COLS;
  return Math.round(n);
};

/**
 * 将扁平 items 配置切分为「分组块」。
 * 返回结构：[{ group: groupItem|null, items: fieldOrInsertItems[] }]
 * 分组头之前的项归入匿名组（group: null）。
 */
export const splitIntoGroups = (items = []) => {
  const blocks = [];
  let current = { group: null, items: [] };
  for (const item of items) {
    if (isGroupItem(item)) {
      blocks.push(current);
      current = { group: item, items: [] };
    } else {
      current.items.push(item);
    }
  }
  blocks.push(current);
  // 丢弃完全空的匿名组
  return blocks.filter((b) => b.group || b.items.length > 0);
};

/**
 * 将配置归一化为可递归渲染的分组块树。
 *
 * 旧扁平配置仍走 splitIntoGroups，返回结构与原来完全一致；只有当前层级出现
 * group:true 且 children:Array 时才启用树形解析。树形分组是自闭合节点，
 * 其后续同级普通项进入匿名块，不会被并入该分组；同层未声明 children 的
 * 分组头仍保留旧语义（收集到下一个分组头之前的普通项）。
 *
 * 每个树形块带稳定的层级 path / depth；children 中的匿名块用于保留字段与
 * 子分组的交错声明顺序，所有块均保留原始 item 引用。
 */
export const normalizeFormTree = (items = []) => {
  if (!items.some(isTreeGroupItem)) return splitIntoGroups(items);

  const normalizeLevel = (list, prefix = "", depth = 0) => {
    const blocks = [];
    let current = null;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const path = `${prefix}${i}`;
      if (isTreeGroupItem(item)) {
        current = null;
        blocks.push({
          group: item,
          items: [],
          children: normalizeLevel(item.children, `${path}.`, depth + 1),
          path,
          depth,
        });
        continue;
      }
      if (isGroupItem(item)) {
        current = { group: item, items: [], children: [], path, depth };
        blocks.push(current);
        continue;
      }
      if (!current) {
        current = { group: null, items: [], children: [], path, depth };
        blocks.push(current);
      }
      current.items.push(item);
    }
    return blocks.filter((b) => b.group || b.items.length > 0 || b.children.length > 0);
  };

  return normalizeLevel(items);
};

/** 深度优先展开归一化块树，供折叠状态等按树路径统一处理。 */
export const flattenFormBlocks = (blocks = []) => {
  const out = [];
  for (const block of blocks) {
    out.push(block);
    if (block.children?.length) out.push(...flattenFormBlocks(block.children));
  }
  return out;
};

/**
 * 计算（在给定数据下）某分组块内「实际可见」的有序条目列表，
 * 直接用于渲染：隐藏项被排除，后续项自然前移（el-col 流式布局自动回流）。
 *
 * 返回的每个条目带解析后的 span，供渲染层直接使用。
 * kind：field（字段项）/ insert（插入项）/ collapseNode（折叠触发节点）/
 *       break（item.newline 产生的换行占位条目，span 恒为整行、渲染为零高度 el-col）。
 */
export const resolveVisibleEntries = (
  blockItems = [],
  { data, onlyRequired, formRules, formSpan, foldingCollapsed = true } = {},
) => {
  const out = [];
  for (const item of blockItems) {
    // 折叠触发节点：始终可见，单独标记（不受 onlyRequired / 显隐影响）
    // 默认占位为整行 24（不随 columns 推导），可由 item.span 单独覆盖
    if (isCollapseNode(item)) {
      out.push({ kind: "collapseNode", item, span: resolveSpan(item, GRID_COLS) });
      continue;
    }
    // 可折叠项：处于收起状态时直接隐藏
    if (isFoldingItem(item) && foldingCollapsed) continue;
    // 插入项：始终可见（不受 onlyRequired 影响），除非显式 visible:false / visibleMethod 隐藏
    if (isInsertItem(item)) {
      if (item.visible === false) continue;
      if (
        typeof item.visibleMethod === "function" &&
        item.visibleMethod(data) === false
      )
        continue;
      out.push({ kind: "insert", item, span: resolveSpan(item, formSpan) });
      continue;
    }
    // 字段项
    if (isItemVisible(item, { data, onlyRequired, formRules })) {
      // item.newline：本项另起一行。采用「整行零高度占位条目」强制 flex 换行，
      // 本项 span（占位宽度）保持不变，仅改变其在可视行中的起始位置。
      if (item.newline) out.push({ kind: "break", item, span: GRID_COLS });
      out.push({
        kind: "field",
        item,
        span: resolveSpan(item, formSpan),
        required: isItemRequired(item, formRules),
      });
    }
  }
  return out;
};

// ===================== 紧凑型表单（compact）可视行划分 =====================

/**
 * 将有序条目按「累计栅格 ≤ gridCols」划分为可视行（与 el-row 的 flex-wrap 换行规则一致）：
 * 逐项累加 span，一旦累加超过栅格总数即另起新行。
 * 入参 entries 应为 resolveVisibleEntries 的输出（隐藏项已被过滤、span 已解析钳制），
 * 因此条件显隐回流 / columns 调整后行划分自动重算。
 *
 * @param {Array}  entries  有序条目数组（每项带解析后的 span）
 * @param {Number} gridCols 栅格总数（默认 24）
 * @returns {Number[]} 与 entries 等长的行号数组（0 起）
 */
export const resolveVisualRowIndexes = (entries = [], gridCols = GRID_COLS) => {
  const rows = [];
  let sum = 0;
  let row = 0;
  for (const entry of entries) {
    const span = Number(entry?.span) || gridCols;
    if (sum > 0 && sum + span > gridCols) {
      row += 1;
      sum = 0;
    }
    rows.push(row);
    sum += span;
  }
  return rows;
};

/**
 * 收集「含 tip 字段项」的可视行集合。
 * compact 模式下：任一项配置了 tip（非空），其所在整行的各项都保持组件默认间隔——
 * tip 文案悬浮于控件下方（绝对定位），需要原生间隔容纳，且保证同行各项水平对齐。
 *
 * @param {Array}    entries    resolveVisibleEntries 输出的有序条目
 * @param {Number[]} rowIndexes resolveVisualRowIndexes 输出的行号数组（与 entries 对齐）
 * @returns {Set<Number>} 含 tip 的行号集合
 */
export const collectTipRows = (entries = [], rowIndexes = []) => {
  const set = new Set();
  entries.forEach((entry, i) => {
    if (
      entry?.kind === "field" &&
      entry.item?.tip != null &&
      entry.item.tip !== ""
    ) {
      set.add(rowIndexes[i]);
    }
  });
  return set;
};

// ===================== 声明式联动（optionsSource / disabledWhen / readonlyWhen） =====================
// 以下为联动机制的纯决策函数，与组件状态（loading、防抖计时器、防竞态 token）解耦，便于单测；
// index.vue / FormBlock.vue 负责执行决策结果。

/**
 * 解析 optionsSource.deps 为「依赖值快照」数组：
 *   - 数组形态：deps: ['resourceGroup'] → 按字段名从 data 取值 [data.resourceGroup]
 *   - 函数形态：deps: (data) => [data.a, data.b] → 直接调用（自定义依赖表达式）
 *   - 函数返回非数组时包装为单元素数组；deps 未配置返回 []
 * 返回的快照用于逐项 isEqual 比对，任一变化即重新拉取。
 */
export const resolveOptionsSourceDeps = (deps, data = {}) => {
  const raw =
    typeof deps === "function" ? deps(data) : (deps || []).map((p) => data[p]);
  return Array.isArray(raw) ? raw : [raw];
};

/**
 * optionsSource 单次触发的执行策略（纯函数）：
 *   - 首次触发（挂载 immediate 登记）：不清值、不防抖，立即拉取
 *   - 非首次（依赖变化）：clearValue !== false 时清空本字段值；debounce > 0 时走防抖
 * @param {Object}  src      item.optionsSource 配置
 * @param {Boolean} isFirst  是否首次触发
 * @returns {{ clearValue: Boolean, delay: Number }} delay 为防抖毫秒（0 = 立即执行）
 */
export const resolveOptionsSourceTrigger = (src = {}, isFirst = false) => {
  if (isFirst) return { clearValue: false, delay: 0 };
  return {
    clearValue: src.clearValue !== false,
    delay: src.debounce > 0 ? src.debounce : 0,
  };
};

/**
 * optionsSource 的 when 守卫求值：未配置 when 恒可拉取；
 * 配置后返回 false 表示「不满足条件」——调用方清空 options、不发请求。
 */
export const shouldFetchOptions = (src = {}, data = {}) =>
  typeof src.when === "function" ? !!src.when(data) : true;

/**
 * 求值 item 的动态禁用 / 只读状态（disabledWhen / readonlyWhen）。
 * 未配置对应函数时为 false；函数返回值做真值转换。
 * 与静态 itemRender.props.disabled / readonly 的「或」关系由调用方合并（此处只报动态侧）。
 *
 * @param {Object} item 字段项配置
 * @param {Object} ctx  { value, prop, data } 渲染上下文
 * @returns {{ disabled: Boolean, readonly: Boolean }}
 */
export const resolveDynamicControlState = (item, ctx = {}) => ({
  disabled:
    typeof item?.disabledWhen === "function" ? !!item.disabledWhen(ctx) : false,
  readonly:
    typeof item?.readonlyWhen === "function" ? !!item.readonlyWhen(ctx) : false,
});

// ===================== 父子数据同步（三方合并） =====================

/**
 * v-model 三方合并：把父级传入值合并进子级当前数据，返回合并后的「一致状态」新对象。
 *
 * 背景：同一 tick 内可能同时存在「子级待发出的 emit」（如 setField 刚改了字段）
 * 与「父级直接写入 modelValue」（如 change 事件里清空另一字段）两股修改。
 * 以 base（最近一次父子达成一致的快照）为基准，逐键判定
 * 「父级改了 / 子级改了 / 都改了 / 都没改」，避免任一侧修改被另一侧静默覆盖
 * （父级写入丢失、必须 nextTick 才能生效的 bug 即源于此）。
 *
 * 合并规则：
 *  ① incoming 中存在的键：
 *     - 父级改了（与 base 深比较不一致）→ 取父级值（含「都改」冲突，父级显式写入优先）；
 *     - 父级没改 → 保留子级值（子级改了保留新值，都没改两侧本相等）；
 *     - 特例 childDeleted：子级刚删除该键（removeItems）而父级快照尚未收敛（emit 在途），
 *       incoming 里的旧值是「残留」而非「父级新增」——跳过，不 resurrect 已删键；
 *     - 父级没改且子级本就没有该键：跳过——写入 undefined 键会把 base
 *       污染为「键存在但值为 undefined」，后续无法识别真实的父级新增。
 *  ② 子级有而 incoming 缺失的键：保留子级值。
 *     不应因父级快照缺少该键就把内部已有的字段值重置为默认值（会丢失用户输入）。
 *  ③ autoFillDefaults：items 声明但两侧都缺失的字段补 deriveDefaultValue。
 *
 * 纯函数：不修改任何入参，返回新对象；base 的更新与写回 reactive 数据由调用方负责。
 *
 * @param {Object}  opts.current          子级当前数据（formData）
 * @param {Object}  opts.incoming         父级传入值（modelValue，null/undefined 按 {} 处理）
 * @param {Object}  opts.base             最近一次双向同步达成一致的快照
 * @param {Array}   opts.items            items 配置（autoFillDefaults 时推导默认值用）
 * @param {Boolean} opts.autoFillDefaults 是否补全缺失字段默认值
 * @returns {Object} 合并后的新对象
 */
export const mergeModelValue = ({
  current = {},
  incoming,
  base = {},
  items = [],
  autoFillDefaults = false,
} = {}) => {
  const parent = { ...(incoming || {}) };
  const merged = {};
  for (const k of Object.keys(parent)) {
    const parentChanged = !isEqual(parent[k], base[k]);
    const childDeleted = current[k] === undefined && base[k] !== undefined;
    if (childDeleted) continue;
    if (!parentChanged && current[k] === undefined) continue;
    merged[k] = parentChanged ? parent[k] : current[k];
  }
  for (const k of Object.keys(current)) {
    if (!(k in parent) && current[k] !== undefined) merged[k] = current[k];
  }
  if (autoFillDefaults) {
    for (const item of flattenFormItems(items)) {
      if (!isFieldItem(item)) continue;
      if (merged[item.prop] === undefined)
        merged[item.prop] = deriveDefaultValue(item);
    }
  }
  return merged;
};

// ===================== 运行时 items 增删改（动态配置） =====================
// 典型联动场景：
//   ① 某字段未填写时，禁用 / 隐藏其他字段 → updateItems 写 disabled / visible；
//   ② 下拉 options 依赖另一字段、经接口（耗时不确定）获取 → 请求返回后
//      updateItems 写 'itemRender.options'。
// 三个方法均「原地修改」items 数组（保持引用，父级 ref 自动响应），
// 单/批量统一入口，O(n) 单次遍历完成，避免逐项 find 的 O(n·k) 开销。

// 把单个选择器加入匹配集合：
// - 对象 { prop?, label? }：已给的字段之间为「与」关系（两者组合可精确定位）
// - 基本类型：若全表存在同值 prop 则按 prop 匹配（兼容原语义），否则按 label 匹配
// - 函数：原样加入谓词（可定位无 prop 的分组头 / 插入项）
const addItemSelector = (selector, groups, allProps) => {
  if (selector == null) {
    groups.propSet.add(selector);
    return;
  }
  if (isFunction(selector)) {
    groups.predicates.push(selector);
    return;
  }
  if (!isPlainObject(selector)) {
    (allProps.has(selector) ? groups.propSet : groups.labelSet).add(selector);
    return;
  }
  const hasProp = selector.prop !== undefined;
  const hasLabel = selector.label !== undefined;
  if (hasProp && hasLabel) groups.pairs.push([selector.prop, selector.label]);
  else if (hasProp) groups.propSet.add(selector.prop);
  else if (hasLabel) groups.labelSet.add(selector.label);
};

/**
 * 把「目标选择器」编译为 item 谓词（flatItems 为当前配置的扁平项）：
 *   string|number               → prop 优先；全表无此 prop 时按 label 匹配
 *   { prop?, label? }            → 按给定字段精确匹配；prop+label 组合同时满足
 *   Array                       → 批量选择器数组（可混合 prop / label / 对象）
 *   Function                    → 原样作为谓词 (item) => boolean
 * 重复 label 会命中所有同 label 项；需要唯一命中时使用 prop、label 组合或谓词。
 */
const createItemMatcher = (target, flatItems = []) => {
  if (isFunction(target)) return target;
  const selectors = castArray(target);
  const propSet = new Set();
  const labelSet = new Set();
  const pairs = [];
  const predicates = [];
  const groups = { propSet, labelSet, pairs, predicates };
  const needsPropLookup = selectors.some(
    (selector) =>
      selector != null && !isFunction(selector) && !isPlainObject(selector),
  );
  const allProps = new Set();
  if (needsPropLookup) {
    for (const item of flatItems) allProps.add(item?.prop);
  }
  for (const selector of selectors) {
    addItemSelector(selector, groups, allProps);
  }
  return (item) => {
    if (item == null) return false;
    if (propSet.has(item.prop) || labelSet.has(item.label)) return true;
    for (const [prop, label] of pairs) {
      if (item.prop === prop && item.label === label) return true;
    }
    return predicates.some((predicate) => predicate(item));
  };
};

/**
 * 建立 prop → 索引 的一次性映射（O(n)），定位锚点时避免反复 indexOf。
 * 无 prop 的项（分组头 / 插入项）不入表，需用谓词选择器定位。
 */
const buildPropIndex = (items) => {
  const map = new Map();
  for (let i = 0; i < items.length; i++) {
    const prop = items[i]?.prop;
    if (prop !== undefined && !map.has(prop)) map.set(prop, i);
  }
  return map;
};

/**
 * 解析新增位置为数组索引（与 addItems 拆平，保持各函数嵌套层级浅）。
 * 'end'（默认）追加末尾 | 'start' 开头 | number 指定索引（越界钳制）
 * | { before: prop } / { after: prop } 锚点定位，锚点不存在回退末尾。
 */
const resolveInsertIndex = (items, position) => {
  if (position === "start") return 0;
  if (isNumber(position)) return Math.min(Math.max(position, 0), items.length);
  if (isPlainObject(position)) {
    const { before, after } = position;
    const anchor = before !== undefined ? before : after;
    const at = buildPropIndex(items).get(anchor);
    if (at === undefined) return items.length;
    return after !== undefined ? at + 1 : at;
  }
  return items.length;
};

/**
 * 新增配置项（单个或批量），原地 splice 进 items。
 *
 * @param {Array}          items    配置数组（原地修改并返回）
 * @param {Object|Array}   entries  单个 item 或 item 数组（null/undefined 项自动过滤）
 * @param {string|number|Object} [position='end'] 插入位置，见 resolveInsertIndex；
 *   before / after 的值支持 createItemMatcher 选择器（prop / label / { prop, label } / 谓词）
 * @returns {Array} 同一个 items 引用
 *
 * @example
 * addItems(items, { prop: 'phone', label: '电话', itemRender: { name: 'ElInput' } }, { after: 'email' })
 * addItems(items, [itemA, itemB], { before: 'address' })
 * addItems(items, item, { after: '邮箱' }) // 无同值 prop 时按 label
 * addItems(items, item, { before: { prop: 'name', label: '姓名' } })
 */
export const addItems = (items, entries, position = "end") => {
  if (!Array.isArray(items)) return items;
  const list = castArray(entries).filter((it) => it != null);
  if (!list.length) return items;

  // before / after 使用与 updateItems 相同的选择器，深度优先查找首个锚点，
  // 并插入锚点所在的同级 children；start / end / number 仍只操作顶层。
  if (isPlainObject(position) && ("before" in position || "after" in position)) {
    const after = position.after !== undefined;
    const anchor = position.before !== undefined ? position.before : position.after;
    const match = createItemMatcher(anchor, flattenFormItems(items));
    const insertAtAnchor = (level) => {
      for (let i = 0; i < level.length; i++) {
        const item = level[i];
        if (match(item)) {
          level.splice(after ? i + 1 : i, 0, ...list);
          return true;
        }
        if (isTreeGroupItem(item) && insertAtAnchor(item.children)) return true;
      }
      return false;
    };
    if (insertAtAnchor(items)) return items;
  }

  items.splice(resolveInsertIndex(items, position), 0, ...list);
  return items;
};

/**
 * 删除配置项（单个或批量），原地修改。
 *
 * @param {Array}                 items   配置数组（原地修改）
 * @param {string|number|Object|Array|Function} target 目标选择器，见 createItemMatcher
 * @returns {Array} 实际被删除的项（按原顺序）；无命中返回 []
 *
 * @example
 * removeItems(items, 'phone')
 * removeItems(items, ['phone', 'address'])
 * removeItems(items, (it) => it.temporary === true)
 */
export const removeItems = (items, target) => {
  if (!Array.isArray(items) || target == null) return [];
  const match = isFunction(target)
    ? target
    : createItemMatcher(target, flattenFormItems(items));
  const removed = [];
  const removeFromLevel = (level) => {
    for (let i = 0; i < level.length; i++) {
      const item = level[i];
      if (match(item)) {
        level.splice(i, 1);
        i -= 1;
        // 删除分组时一并返回全部后代，调用方据此清理所有后代字段值。
        removed.push(...flattenFormItems([item]));
      } else if (isTreeGroupItem(item)) {
        removeFromLevel(item.children);
      }
    }
  };
  removeFromLevel(items);
  return removed;
};

/**
 * 应用单个补丁：顶层键整体赋值（options 等数组整体替换，不按 lodash.merge 做索引合并）；
 * 键含 "." 时按路径深设（lodash set），便于只改嵌套属性而不影响兄弟字段。
 */
const applyItemPatch = (item, patch) => {
  if (!isPlainObject(patch)) return;
  for (const [key, value] of Object.entries(patch)) {
    if (key.includes(".")) lodashSet(item, key, value);
    else item[key] = value;
  }
};

/**
 * 更新配置项（单个或批量），原地修改。
 *
 * @param {Array}                 items  配置数组（原地修改）
 * @param {string|number|Object|Array|Function} target 目标选择器，见 createItemMatcher
 * @param {Object|Function}      patch  补丁对象，或 (item) => 补丁对象 的生成函数：
 *   - 顶层键整体赋值：{ visible: false }、{ titleBold: true }
 *   - 点路径深设：{ 'itemRender.props.disabled': true }、
 *                 { 'itemRender.options': newOptions }（数组整体替换）
 * @returns {Array} 命中并被更新的项数组（引用即 items 内原对象）
 *
 * @example
 * updateItems(items, 'email', { 'itemRender.props.disabled': true })
 * updateItems(items, ['zip', 'address'], { visible: false })
 * updateItems(items, 'city', { 'itemRender.options': await fetchCities(province) })
 */
export const updateItems = (items, target, patch) => {
  if (!Array.isArray(items) || target == null || patch == null) return [];
  const flatItems = flattenFormItems(items);
  const match = createItemMatcher(target, flatItems);
  const touched = [];
  for (const item of flatItems) {
    if (!match(item)) continue;
    applyItemPatch(item, isFunction(patch) ? patch(item) : patch);
    touched.push(item);
  }
  return touched;
};

/** 是否为二进制文件（File 继承自 Blob，一并覆盖） */
const isBlobLike = (v) => typeof Blob !== "undefined" && v instanceof Blob;

/** 取出文件二进制：File/Blob 自身，或 UploadPro 绑定值里的 { raw: File } 文件项 */
const resolveBlob = (v) => {
  if (isBlobLike(v)) return v;
  if (isPlainObject(v) && isBlobLike(v.raw)) return v.raw;
  return null;
};

/** 标量 → FormData 文本值（Date 走 ISO，布尔走 true/false） */
const toFieldText = (v) => {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
};

const appendObjectEntries = (fd, prefix, obj, arrayFormat) => {
  for (const [k, v] of Object.entries(obj)) {
    appendField(fd, prefix ? `${prefix}[${k}]` : k, v, arrayFormat);
  }
};

/** 递归追加单个字段：文件走二进制，数组 / 嵌套对象展开为键路径 */
const appendField = (fd, key, value, arrayFormat) => {
  // undefined / null 视为「不传该字段」，与 axios / qs 默认行为一致
  if (value === undefined || value === null) return;

  // 文件必须原样 append 二进制（File / Blob），不能 String() / JSON.stringify，
  // 否则会变成 "[object File]" / "{}" 而丢内容；带 raw 的上传项取 raw
  const blob = resolveBlob(value);
  if (blob) {
    fd.append(key, blob);
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (item === undefined || item === null) return;
      const itemBlob = resolveBlob(item);
      if (itemBlob) {
        // 多文件：默认同名重复键（FastAPI / Spring 的 List 直接可收），
        // bracket 风格为 files[]，供 PHP / Laravel 等使用
        fd.append(arrayFormat === "bracket" ? `${key}[]` : key, itemBlob);
      } else if (isPlainObject(item)) {
        // 对象数组按下标展开：items[0][name]，避免多项互相覆盖
        appendObjectEntries(fd, `${key}[${index}]`, item, arrayFormat);
      } else {
        fd.append(arrayFormat === "bracket" ? `${key}[]` : key, toFieldText(item));
      }
    });
    return;
  }

  if (isPlainObject(value)) {
    appendObjectEntries(fd, key, value, arrayFormat);
    return;
  }

  fd.append(key, toFieldText(value));
};

/**
 * 对象 → FormData（multipart/form-data 提交，如 axios / fetch 上传文件）。
 *
 * 规则：
 * - `File` / `Blob`（含 UploadPro 绑定值里的 `{ raw: File }` 文件项）**始终以二进制
 *   append**，绝不字符串化；项上的 name / url 等元数据不再展开（文件本身即数据）；
 * - 嵌套对象展开为 `user[address][city]`；对象数组为 `items[0][name]`；
 * - 数组（标量 / 文件）默认重复同名键 `files=a&files=b`，
 *   `arrayFormat: 'bracket'` 时改为 `files[]=a&files[]=b`；
 * - `Date` → ISO 字符串；`boolean` → `'true'` / `'false'`；`undefined` / `null` 跳过
 *   （不产生该键）；空数组同样不产生键。
 *
 * @param {Object} source 待转换对象（通常为表单数据）
 * @param {Object} [options]
 * @param {'repeat'|'bracket'} [options.arrayFormat='repeat'] 数组键格式
 * @returns {FormData}
 *
 * @example
 * const fd = objectToFormData({ name: "张三", avatar: file, tags: ["a", "b"] });
 * fd.getAll("tags"); // ["a", "b"]
 */
export const objectToFormData = (source, options = {}) => {
  const fd = new FormData();
  if (!isPlainObject(source)) return fd;
  const arrayFormat = options.arrayFormat === "bracket" ? "bracket" : "repeat";
  appendObjectEntries(fd, "", source, arrayFormat);
  return fd;
};

/**
 * 纯函数：批量替换数据对象中指定字段的值（默认 null），返回处理后的数据。
 * 不修改入参；无任何实际变更时原样返回入参（同引用，避免无谓的下游 watch / diff）。
 *
 * @param {Object} data 待处理数据对象（如 getSubmitData() 的结果，或任意对象）
 * @param {string|string[]|Object} fields 字段名 / 字段数组 / { 字段: 替换值 } 映射
 *   （多字段替换为不同值时用映射形式，此时第三个参数被忽略）
 * @param {*} [value=null] 替换值；也可为函数 (oldValue, field) => newValue，
 *   用于条件替换——如仅把空字符串改为 null 而保留其他已填值
 * @returns {Object} 处理后的数据：有变更时为浅拷贝新对象，无变更时返回原对象
 *
 * 仅替换 data 中已存在的键，不存在的字段一律忽略（不会新增键），
 * 避免字段名拼写错误产生「孤儿值」混入提交数据。
 *
 * @example
 * setFieldsValue(data, "a");                        // a → null
 * setFieldsValue(data, ["a", "b"], 0);              // a、b → 0
 * setFieldsValue(data, { a: 0, b: 0, c: "null" });  // 多字段不同值
 * setFieldsValue(data, ["a", "b"], (v) => (v === "" ? null : v)); // 仅空字符串 → null
 */
export const setFieldsValue = (data, fields, value = null) => {
  if (!data || typeof data !== "object" || fields == null) return data;
  // 归一化为 { 字段: 替换值 } 映射，后续单趟处理
  const patch =
    typeof fields === "object" && !Array.isArray(fields)
      ? fields
      : Object.fromEntries(
          (Array.isArray(fields) ? fields : [fields]).map((f) => [f, value]),
        );
  let result = null; // 惰性浅拷贝：首个真实变更出现时才创建新对象
  for (const [field, replacement] of Object.entries(patch)) {
    // 仅替换已有键（hasOwn 而非 in：排除原型链上的同名属性）；不存在的字段忽略
    if (!Object.hasOwn(data, field)) continue;
    const prev = data[field];
    const next =
      typeof replacement === "function" ? replacement(prev, field) : replacement;
    if (prev === next) continue; // 同值跳过：不产生变更
    if (!result) result = { ...data };
    result[field] = next;
  }
  return result ?? data;
};
