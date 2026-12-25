<script setup lang="jsx">
/**
 * FormPro 配置式表单演示：覆盖分组 / 列数 / 条件显隐 / 插入项 / JSX / itemRender / 插槽 等特性。
 */
import { ref, computed, onMounted } from "vue";
import {
  ElMessage,
  ElButton,
  ElTag,
  ElDivider,
  ElTooltip,
  ElIcon,
} from "element-plus";
import { InfoFilled, QuestionFilled } from "@element-plus/icons-vue";
import FormPro from "@/components/formPro/index.vue";
import FormGroupToggle from "@/components/formPro/FormGroupToggle.vue";

// 表格示例数据（插入到表单项之间）
const tableData = ref([
  { name: "李四", dept: "研发部", role: "前端", status: "在职" },
  { name: "王五", dept: "产品部", role: "产品经理", status: "在职" },
  { name: "赵六", dept: "设计部", role: "UI 设计师", status: "离职" },
]);

// 表单数据：只需声明「有意义的非空默认值」；
// 其余字段（空字符串等）由 FormPro 按 items 配置自动补全（autoFillDefaults，默认开启）。
// 控件类型推导：Switch→false、CheckboxGroup→[]、其余→""；也可在 item.defaultValue 指定固定默认值。
const formData = ref({
  name: "张三",
  age: 28,
  price: 99.5,
  count: 10,
  gender: "male",
  enabled: true,
  type: "personal",
  role: "admin",
  hobbies: ["read"],
  level: "p6",
  skill: "vue",
  permissions: ["read", "write"],
});

// 运行时可切换的列数（演示 columns 动态生效）
const columns = ref(3);
// 「只显示必填」开关
const onlyRequired = ref(false);
// 「始终显示填写提示」开关：关闭时由字段控件首次聚焦/点击触发并保持
const alwaysShowTip = ref(false);
// 「隐藏字段提交值」选择（hiddenValue）：隐藏字段提交时改写为指定值，便于后端清空字段
// keep → 不改写（按原值提交）；empty → 空字符串；null → null；zero → 数字 0
const hiddenValueType = ref("keep");
const hiddenValue = computed(() =>
  hiddenValueType.value === "empty"
    ? ""
    : hiddenValueType.value === "null"
      ? null
      : hiddenValueType.value === "zero"
        ? 0
        : undefined,
);

// 原生事件演示：记录最近一次 itemRender.events 触发的原生事件（focus/blur），在工具栏展示
const lastNativeEvent = ref("");
const logNativeEvent = (eventName, label) => {
  const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  lastNativeEvent.value = `${eventName}（${label}） ${time}`;
};

// 校验规则（el-form 统一 rules，也可在 item.rules 单独配置）
// 覆盖多种控件类型，用于充分测试 tip 与校验错误提示的切换。
// 注：邮箱的规则配置在 item 级（见下方 email 项的 rules 字段），
// 供「必填切换」按钮演示 updateItems 点路径修改 rules 中的规则属性。
const rules = {
  name: [{ required: true, message: "请输入姓名", trigger: "blur" }],
  level: [{ required: true, message: "请选择职级", trigger: "change" }],
  zip: [
    { pattern: /^\d{6}$/, message: "邮编必须为 6 位数字", trigger: "blur" },
  ],
};

// —— 演示：选择类组件 options 的多种赋值方式 ——
// ①【后端接口异步返回】：把结果写入响应式 ref，itemRender.options 直接传该 ref
//    （组件内 isRef 自动解包）。数据到位后因 render 期读取被 Vue 追踪，自动重渲染。
// ②【级联联动】：options 写成函数，接收 ctx = { data, value, prop }，
//    依据当前表单数据返回对应选项；依赖字段变化时自动重渲染。
// ③【选项 props 透传】：选项对象支持 { label, value, props }，props 透传给 el-option 等（如 disabled）。
// ④【编辑回填】：异步 options 到位后，已有默认值会自动匹配回显选中态。
const levelOptions = ref([]);
// 模拟后端接口：500ms 后返回职级列表（真实场景替换为 axios 请求）
// 注：P8 带 props.disabled，演示「选项 props 透传」
const fetchLevels = () =>
  new Promise((resolve) => {
    setTimeout(() => {
      resolve([
        { label: "P5（初级）", value: "p5" },
        { label: "P6（中级）", value: "p6" },
        { label: "P7（高级）", value: "p7" },
        { label: "P8（专家）", value: "p8", props: { disabled: true } },
      ]);
    }, 500);
  });

// 模拟技能列表：异步加载，用于演示「ref 异步 + filterable 可搜索 + 编辑回填」
const skillOptions = ref([]);

const fetchSkills = () =>
  new Promise((resolve) => {
    setTimeout(() => {
      resolve([
        { label: "Vue", value: "vue" },
        { label: "React", value: "react" },
        { label: "TypeScript", value: "ts" },
        { label: "Vite", value: "vite" },
        { label: "Node.js", value: "node" },
        { label: "Webpack", value: "webpack" },
      ]);
    }, 600);
  });

// 并行加载所有异步选项；到位后自动渲染，已有默认值自动回显
onMounted(async () => {
  const [levels, skills] = await Promise.all([fetchLevels(), fetchSkills()]);
  levelOptions.value = levels;
  skillOptions.value = skills;
});

// 虚拟滚动下拉（ElSelectV2）示例数据：1000 条，接口字段为 name / id（配合 fieldNames 映射）
const virtualCityOptions = Array.from({ length: 1000 }, (_, i) => ({
  name: `城市 ${i + 1}`,
  id: `city-${i + 1}`,
}));

// 级联联动数据一：省份 → 城市
const cityMap = {
  广东: [
    { label: "广州", value: "gz" },
    { label: "深圳", value: "sz" },
    { label: "东莞", value: "dg" },
  ],
  浙江: [
    { label: "杭州", value: "hz" },
    { label: "宁波", value: "nb" },
  ],
  江苏: [
    { label: "南京", value: "nj" },
    { label: "苏州", value: "suzhou" },
  ],
};

// 级联联动数据二：角色 → 权限（演示 ElCheckboxGroup 的函数形态 options）
const permissionMap = {
  admin: [
    { label: "读取", value: "read" },
    { label: "写入", value: "write" },
    { label: "删除", value: "delete" },
    { label: "管理", value: "admin" },
  ],
  viewer: [
    { label: "读取", value: "read" },
    { label: "导出", value: "export" },
  ],
};

// —— 演示：实例方法 updateItems 写入「耗时不确定」的异步 options ——
// 资源组 → 资源列表：模拟后端接口，返回耗时 300~1200ms 随机
const fetchResources = (group) =>
  new Promise((resolve) => {
    setTimeout(() => {
      resolve([
        { label: `${group} 组-资源 1`, value: `${group}-r1` },
        { label: `${group} 组-资源 2`, value: `${group}-r2` },
        { label: `${group} 组-资源 3`, value: `${group}-r3` },
      ]);
    }, 300 + Math.random() * 900);
  });

// 选择资源组后：先清空已选资源并把 resource 置为 loading，
// 接口返回后通过 formRef.updateItems 写入 options（无需响应式 ref 中转）。
// 防竞态：返回时若用户已切换分组，丢弃过期结果。
const onResourceGroupChange = async (group) => {
  formData.value.resource = "";
  formRef.value?.updateItems("resource", {
    "itemRender.props.loading": true,
    "itemRender.props.placeholder": "资源加载中…",
    "itemRender.options": [],
  });
  const list = await fetchResources(group);
  if (formData.value.resourceGroup !== group) return;
  formRef.value?.updateItems("resource", {
    "itemRender.props.loading": false,
    "itemRender.props.placeholder": "请选择资源",
    "itemRender.options": list,
  });
};

// —— 演示：运行时 addItems / removeItems 的动态字段配置 ——
const emergencyItem = {
  prop: "emergency",
  label: "紧急联系人",
  tip: "由 addItems 动态插入（after=birthday），默认值自动补全",
  itemRender: { name: "ElInput", props: { placeholder: "请输入紧急联系人" } },
};
const batchDynamicItems = [
  {
    prop: "favColor",
    label: "偏好颜色",
    tip: "批量 addItems 一次插入两项",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择偏好颜色" },
      options: [
        { label: "红色", value: "red" },
        { label: "蓝色", value: "blue" },
        { label: "绿色", value: "green" },
      ],
    },
  },
  {
    prop: "notify",
    label: "短信通知",
    itemRender: { name: "ElSwitch" },
  },
];
const DYNAMIC_PROPS = ["emergency", "favColor", "notify"];

// 表单配置：覆盖分组 / span / 条件显隐 / 插入项 / JSX / itemRender
const items = ref([
  // —— 分组 1：基本信息（默认展开）——
  // 标题与按钮之间的扩展区用 render（JSX）渲染一个提示图标
  {
    group: true,
    title: "基本信息",
    render: () => (
      <>
        <ElTooltip
          content="带 * 号为必填项，请确保填写完整后再提交"
          placement="top"
        >
          <ElIcon
            style={{
              color: "var(--el-color-info)",
              cursor: "help",
              fontSize: "14px",
            }}
          >
            <InfoFilled />
          </ElIcon>
        </ElTooltip>
        <span>111</span>
      </>
    ),
  },
  {
    prop: "name",
    label: "姓名",
    titleBold: true,
    // 项级 labelWidth：优先级高于 el-form 的 labelWidth（本页表单级为 100px）
    labelWidth: "140px",
    titlePrefixTip: "请输入真实姓名",
    tip: "请输入 2-20 位字符的真实姓名（modelModifiers.trim：回写自动去首尾空格）",
    // 项级 alwaysShowTip=true：优先级高于表单级，工具栏开关关闭时仍始终显示
    alwaysShowTip: true,
    // v-model 修饰符：配置式渲染无法写 v-model.trim，用 modelModifiers 声明
    modelModifiers: { trim: true },
    itemRender: {
      name: "ElInput",
      props: {
        clearable: true,
        // 函数型 placeholder：读取 v-model 表单数据与当前项配置，依赖变化自动更新
        placeholder: (ctx) => {
          if (ctx.formData.type === "company") {
            return `请输入${ctx.item.label}（企业联系人）`;
          }
          return `请输入${ctx.item.label}`;
        },
      },
    },
  },
  {
    prop: "age",
    label: "年龄",
    titleSuffixTip: "请输入真实年龄",
    tip: "取值范围 0-150，将用于年龄分布统计",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, max: 150, controlsPosition: "right" },
    },
  },
  // —— 演示：控件前后缀 prefix / suffix ——
  // ① 静态文本：控件前加货币符号、后加单位
  {
    prop: "price",
    label: "价格",
    prefix: "￥",
    suffix: "元",
    tip: "prefix/suffix 在控件前后渲染（非 label 区域）",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, precision: 2, controlsPosition: "right" },
    },
  },
  // ② 动态文本：suffix 为函数，读取当前值渲染「当前输入：N 个」，值变化自动重渲染
  {
    prop: "count",
    label: "数量",
    suffix: (ctx) => (
      <span style={{ color: "var(--el-text-color-secondary)" }}>
        当前输入：{ctx.value ?? 0} 个
      </span>
    ),
    tip: "函数形态可读取 ctx.value 实现与当前值联动的动态文本",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, controlsPosition: "right" },
    },
  },
  {
    prop: "gender",
    label: "性别",
    tip: "fieldNames 对单选同样生效：接口字段 text/code 映射为 label/value",
    itemRender: {
      name: "ElRadioGroup",
      fieldNames: { label: "text", value: "code" },
      options: [
        { text: "男", code: "male" },
        { text: "女", code: "female" },
      ],
    },
  },
  // 插入项：在表单项之间插入一个 el-table（slot 方式，引用外部 #userTable 具名插槽）
  {
    span: 24,
    slot: "userTable",
  },
  {
    prop: "birthday",
    label: "出生日期",
    tip: "格式 YYYY-MM-DD，用于计算年龄与星座",
    itemRender: {
      name: "ElDatePicker",
      props: {
        type: "date",
        placeholder: "选择日期",
        valueFormat: "YYYY-MM-DD",
      },
    },
  },
  {
    prop: "enabled",
    label: "是否启用",
    // 另起一行：本项从新的一可视行开始，span（占位宽度）保持不变
    newline: true,
    tip: "newline: true —— 本项另起一行，仍只占 1/3 行宽（span 不变）",
    itemRender: { name: "ElSwitch" },
  },
  // 插入项：在表单项之间插入自定义内容（render = JSX）
  {
    span: 24,
    render: () => (
      <ElDivider contentPosition="left">
        <ElTag type="info" size="small">
          以下为动态字段：当「类型=企业」时显示公司名称
        </ElTag>
      </ElDivider>
    ),
  },
  {
    prop: "type",
    label: "类型",
    tip: "选择「企业」后将展开公司名称填写项（选项字段名非 label/value，用 fieldNames 映射）",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择类型" },
      // 接口返回的字段名不是 label/value 时，用 fieldNames 声明映射（远程 options 同样生效）
      fieldNames: { label: "text", value: "code" },
      options: [
        { text: "个人", code: "personal" },
        { text: "企业", code: "company" },
      ],
    },
  },
  // 条件显隐：仅 type==='company' 时显示，隐藏时后续「邮箱」自动前移回流
  // 未配置项级 hiddenValue → 隐藏时跟随「表单级 hiddenValue」（工具栏可切换 ""/null/0）
  {
    prop: "company",
    label: "公司名称",
    tip: "需与营业执照上的名称完全一致",
    visibleMethod: (data) => data.type === "company",
    itemRender: {
      name: "ElInput",
      props: { placeholder: "请输入公司名称" },
      // 原生事件演示：focus/blur 为 ElInput emits 事件，回调接收 emit 原始参数
      events: {
        focus: () => logNativeEvent("focus", "公司名称"),
        blur: () => logNativeEvent("blur", "公司名称"),
      },
    },
  },
  // 项级 hiddenValue 示例：项级（null）优先级高于表单级——无论工具栏选什么，
  // 该字段隐藏时恒提交 null；重新显示时内部保留的原始输入会原样恢复
  {
    prop: "creditCode",
    label: "信用代码",
    tip: "项级 hiddenValue=null：隐藏时恒提交 null（不随表单级切换）",
    visibleMethod: (data) => data.type === "company",
    hiddenValue: null,
    itemRender: {
      name: "ElInput",
      props: { placeholder: "请输入统一社会信用代码" },
      events: {
        focus: () => logNativeEvent("focus", "信用代码"),
        blur: () => logNativeEvent("blur", "信用代码"),
      },
    },
  },
  {
    prop: "email",
    label: "邮箱",
    // item 级 rules：配合「必填切换」按钮，演示 updateItems 点路径修改
    // rules 中某条规则的属性（rules[0].required），红星与校验实时同步
    rules: [
      { required: true, message: "请输入邮箱", trigger: "blur" },
      { type: "email", message: "邮箱格式不正确，请输入正确的邮箱格式，如：user@example.com，user@example.cn等，邮箱格式不正确，请输入正确的邮箱格式，如：user@example.com，user@example.cn等，邮箱格式不正确，请输入正确的邮箱格式，如：user@example.com，user@example.cn等，邮箱格式不正确，请输入正确的邮箱格式，如：user@example.com，user@example.cn等", trigger: ["blur", "change"] },
    ],
    // 长 tip 演示：空间不足时单行省略为 …，鼠标悬浮可通过原生 title 查看完整提示文本
    tip: "请输入可正常接收邮件的有效邮箱地址，该邮箱将用于接收账户激活链接、密码重置邮件以及各类系统重要通知，请务必填写准确并保持可正常访问",
    // 项级 alwaysShowTip=false：优先级高于表单级，工具栏开关开启时也需先聚焦/点击才显示
    alwaysShowTip: false,
    itemRender: { name: "ElInput", props: { placeholder: "请输入邮箱" } },
  },
  // 折叠表单：folding 项默认收起，由 collapseNode 控制展开/收起
  {
    prop: "address",
    label: "地址",
    folding: true,
    tip: "请填写详细收货地址（省市区+街道门牌号）",
    itemRender: { name: "ElInput", props: { placeholder: "请输入地址" } },
  },
  {
    prop: "zip",
    label: "邮编",
    folding: true,
    tip: "6 位数字邮政编码",
    itemRender: { name: "ElInput", props: { placeholder: "请输入邮编" } },
  },
  // 折叠触发节点：span 控制占位宽度，不设置时默认 24（整行）
  { collapseNode: true, span: 2 },

  // —— 分组 2：更多信息（默认折叠）——
  // 标题与按钮之间的扩展区用具名插槽渲染提示（slot: 'moreInfoTip'）
  { group: true, title: "更多信息", fold: true, slot: "moreInfoTip" },
  // JSX 渲染控件：用 render 函数自定义展示
  {
    prop: "role",
    label: "角色",
    tip: "admin 拥有全部权限，viewer 仅可查看",
    render: (ctx) => (
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <ElTag type={ctx.value === "admin" ? "danger" : "success"}>
          当前：{ctx.value}
        </ElTag>
        <ElButton
          size="small"
          onClick={() => {
            const next = ctx.value === "admin" ? "viewer" : "admin";
            ctx.data.role = next;
            // 级联清理：切换角色后，移除不在新权限选项中的值，避免残留失效值
            const valid = new Set((permissionMap[next] || []).map((o) => o.value));
            ctx.data.permissions = (ctx.data.permissions || []).filter((v) =>
              valid.has(v)
            );
          }}
        >
          切换
        </ElButton>
      </div>
    ),
  },
  // 级联联动示例二：角色 → 权限。ElCheckboxGroup 的 options 为函数，依据 data.role 返回；
  // 切换角色（上方「切换」按钮）时已级联清理失效值。
  {
    prop: "permissions",
    label: "权限",
    tip: "选项随「角色」动态变化（ElCheckboxGroup 函数形态 options）",
    itemRender: {
      name: "ElCheckboxGroup",
      options: (ctx) => permissionMap[ctx.data.role] || [],
    },
  },
  {
    prop: "hobbies",
    label: "爱好",
    tip: "fieldNames 对多选同样生效：接口字段 title/id 映射为 label/value；最多选择 3 项",
    itemRender: {
      name: "ElCheckboxGroup",
      fieldNames: { label: "title", value: "id" },
      options: [
        { title: "阅读", id: "read" },
        { title: "运动", id: "sport" },
        { title: "音乐", id: "music" },
        { title: "旅行", id: "travel" },
      ],
    },
  },
  // 级联联动示例：省份 → 城市。城市 options 为函数，依据 data.province 返回；
  // 切换省份时通过 events.change 清空已选城市，避免残留失效值。
  {
    prop: "province",
    label: "省份",
    tip: "选项为纯字符串数组（label 与 value 同值）；选择后城市选项联动更新",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择省份" },
      // options 支持字符串数组：每项即 label = value
      options: ["广东", "浙江", "江苏"],
      events: { change: () => (formData.value.city = "") },
    },
  },
  {
    prop: "city",
    label: "城市",
    tip: "选项随「省份」动态变化（函数形态 options）",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择城市" },
      // 函数形态：ctx.data 为当前表单数据，据此联动
      options: (ctx) => cityMap[ctx.data.province] || [],
    },
  },
  // 异步 options 联动：资源组 change → 接口（耗时随机）→ updateItems 写入 resource 选项
  {
    prop: "resourceGroup",
    label: "资源组",
    tip: "选择后调用接口，返回后用实例方法 updateItems 写入「资源」选项",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择资源组", clearable: true },
      options: [
        { label: "A 组", value: "A" },
        { label: "B 组", value: "B" },
      ],
      events: { change: onResourceGroupChange },
    },
  },
  {
    prop: "resource",
    label: "资源",
    tip: "初始无选项，options 由接口异步写入（含 loading 态与防竞态）",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "先选择资源组", loading: false },
      options: [],
    },
  },
  // 后端异步示例：options 直接传响应式 ref（levelOptions），
  // onMounted 模拟接口返回后自动渲染，无需手动刷新；默认值 p6 演示「编辑回填」，
  // P8 带 props.disabled 演示「选项 props 透传」。
  {
    prop: "level",
    label: "职级",
    tip: "异步加载（ref）+ 编辑回填（默认 p6）；P8 为禁用项（props 透传）",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择职级" },
      options: levelOptions,
    },
  },
  // 异步 + 可搜索示例：options 为 ref（异步），props.filterable 开启本地搜索；
  // 默认值 vue 演示编辑回填。
  {
    prop: "skill",
    label: "技能",
    tip: "异步加载 + 可搜索（filterable）；默认值 vue 演示编辑回填",
    itemRender: {
      name: "ElSelect",
      props: { placeholder: "请选择技能", filterable: true, clearable: true },
      options: skillOptions,
    },
  },
  // 虚拟滚动下拉（ElSelectV2）：选项只能通过 props.options（对象数组）传入，
  // 此处用 itemRender.options 声明，FormPro 归一化后自动写入 props.options；
  // 接口字段为 name / id，通过 fieldNames 映射为 label / value。
  {
    prop: "cityV2",
    label: "城市（虚拟滚动）",
    tip: "ElSelectV2 虚拟滚动（1000 条选项不卡）；fieldNames 映射 name/id，optionsSource 同样生效",
    itemRender: {
      name: "ElSelectV2",
      fieldNames: { label: "name", value: "id" },
      props: { placeholder: "请选择城市", filterable: true, clearable: true },
      options: virtualCityOptions,
    },
  },
  // 虚拟滚动 + 多选：多选需显式 defaultValue: []（否则 autoFillDefaults 按文本控件推导为 ""）
  {
    prop: "cityV2Multi",
    label: "常驻城市（多选）",
    tip: "ElSelectV2 多选 + 虚拟滚动：defaultValue: [] 提供空数组，fieldNames 映射与单选一致",
    defaultValue: [],
    itemRender: {
      name: "ElSelectV2",
      fieldNames: { label: "name", value: "id" },
      props: {
        placeholder: "可多选城市",
        multiple: true,
        filterable: true,
        clearable: true,
      },
      options: virtualCityOptions,
    },
  },
  // 插槽式控件：引用外部 #remark 具名插槽
  { prop: "remark", label: "备注", span: 24, tip: "选填，最多 200 字", slot: "remark" },

  // —— 分组 3：单位后缀自动对齐（零配置）——
  // 表单内存在「静态字符串后缀」（如 元 / 万元）时，FormPro 自动测量最宽单位文本作为统一槽宽：
  //   · 带单位字段：单位后缀固定为该槽宽；
  //   · 不带单位字段：控件右侧渲染等宽占位符。
  // 同一列中上下各 item 的控件右边缘因此对齐（垂直方向整齐）。
  // 下列字段 span=24（各占整行）便于直接观察；函数形态后缀（动态描述文本）不参与对齐。
  { group: true, title: "单位自动对齐" },
  {
    prop: "unitPrice",
    label: "单价",
    span: 24,
    prefix: "￥",
    suffix: "元",
    defaultValue: 0,
    tip: "带单位（元）：单位后缀固定为统一槽宽",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, precision: 2, controlsPosition: "right" },
    },
  },
  {
    prop: "unitIncome",
    label: "年收入",
    span: 24,
    suffix: "万元",
    defaultValue: 0,
    tip: "带单位（万元）：单位文本更长，槽宽取表单内最宽的单位文本",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, controlsPosition: "right" },
    },
  },
  {
    prop: "unitWeight",
    label: "重量",
    span: 24,
    defaultValue: 0,
    tip: "不带单位：右侧自动预留等宽占位符，控件右边缘与上方带单位字段对齐",
    itemRender: {
      name: "ElInputNumber",
      props: { min: 0, controlsPosition: "right" },
    },
  },
  {
    prop: "unitNote",
    label: "规格说明",
    span: 24,
    tip: "不带单位：输入框右边缘同样与带单位字段对齐",
    itemRender: { name: "ElInput", props: { placeholder: "请输入规格说明" } },
  },
]);

// —— 树形嵌套分组示例：三层 children 共用一个 el-form，数据仍保持平面 ——
const nestedFormRef = ref();
const nestedGroupIndent = ref(16);
const nestedFormData = ref({
  employeeName: "张三",
  department: "研发部",
  phone: "13800000000",
  province: "浙江",
  city: "杭州",
});
const nestedItems = ref([
  {
    group: true,
    title: "员工档案",
    allToggle: true,
    children: [
      {
        prop: "employeeName",
        label: "姓名",
        itemRender: { name: "ElInput", props: { placeholder: "请输入姓名" } },
      },
      {
        prop: "department",
        label: "部门",
        itemRender: {
          name: "ElSelect",
          props: { placeholder: "请选择部门" },
          options: [
            { label: "研发部", value: "研发部" },
            { label: "产品部", value: "产品部" },
            { label: "设计部", value: "设计部" },
          ],
        },
      },
      {
        group: true,
        title: "联系信息",
        allToggle: true,
        children: [
          {
            prop: "phone",
            label: "手机号",
            itemRender: { name: "ElInput", props: { placeholder: "请输入手机号" } },
          },
          {
            prop: "email",
            label: "邮箱",
            itemRender: { name: "ElInput", props: { placeholder: "请输入邮箱" } },
          },
          {
            group: true,
            title: "地址信息",
            allToggle: true,
            children: [
              {
                prop: "province",
                label: "省份",
                itemRender: {
                  name: "ElSelect",
                  props: { placeholder: "请选择省份", clearable: true },
                  options: [
                    { label: "浙江", value: "浙江" },
                    { label: "江苏", value: "江苏" },
                    { label: "广东", value: "广东" },
                  ],
                },
              },
              {
                prop: "city",
                label: "城市",
                itemRender: { name: "ElInput", props: { placeholder: "请输入城市" } },
              },
              {
                prop: "address",
                label: "详细地址",
                span: 24,
                itemRender: {
                  name: "ElInput",
                  props: { type: "textarea", rows: 2, placeholder: "请输入详细地址" },
                },
              },
            ],
          },
        ],
      },
      {
        prop: "note",
        label: "备注",
        span: 24,
        tip: "该字段位于子分组之后，用于展示同级字段与子分组的声明顺序",
        itemRender: { name: "ElInput", props: { placeholder: "请输入备注" } },
      },
    ],
  },
]);
const expandNestedGroups = () => nestedFormRef.value?.expandAllGroups?.();
const collapseNestedGroups = () => nestedFormRef.value?.collapseAllGroups?.();

const formRef = ref();
const onSubmit = async () => {
  try {
    await formRef.value?.validate();
    // 提交时取 getSubmitData()：已按 hiddenValue 规则改写隐藏字段值
    const submitData = formRef.value?.getSubmitData?.() ?? formData.value;
    ElMessage.success("校验通过，提交数据：" + JSON.stringify(submitData));
  } catch (err) {
    ElMessage.error("校验未通过");
  }
};
const onReset = () => {
  formRef.value?.resetFields();
  ElMessage.info("已重置");
};
// 调用 FormPro 暴露的分组动态折叠方法
const expandAllGroups = () => formRef.value?.expandAllGroups?.();
const collapseAllGroups = () => formRef.value?.collapseAllGroups?.();
const toggleBasicGroup = () => formRef.value?.toggleGroup?.("基本信息");

// —— 运行时增删改 items 演示（绑定在 FormPro 实例上的方法）——
const hasItem = (prop) => items.value.some((it) => it.prop === prop);

// 单个新增：插到「出生日期」之后；重复点击幂等提示
const addEmergency = () => {
  if (hasItem("emergency")) {
    ElMessage.warning("「紧急联系人」已存在");
    return;
  }
  formRef.value?.addItems(emergencyItem, { after: "birthday" });
  ElMessage.success("已插入「紧急联系人」");
};
// 批量新增：一次插入两项（锚点不存在时自动追加到末尾）
const addBatchItems = () => {
  const missing = batchDynamicItems.filter((it) => !hasItem(it.prop));
  if (!missing.length) {
    ElMessage.warning("批量字段已存在");
    return;
  }
  formRef.value?.addItems(missing, { after: "emergency" });
  ElMessage.success(`批量插入 ${missing.length} 项，新增字段默认值已自动补全`);
};
// 批量删除：prop 数组；被删字段的 formData 值同步清理
const removeDynamicItems = () => {
  const removed = formRef.value?.removeItems(DYNAMIC_PROPS) || [];
  ElMessage.info(removed.length ? `已删除 ${removed.length} 个动态项及其数据` : "没有可删除的动态项");
};
// 改：禁用/启用「邮箱」——点路径更新 itemRender.props.disabled
const emailDisabled = ref(false);
const toggleEmailDisabled = () => {
  emailDisabled.value = !emailDisabled.value;
  formRef.value?.updateItems("email", {
    "itemRender.props.disabled": emailDisabled.value,
  });
  ElMessage.info(emailDisabled.value ? "邮箱已禁用（未填写时联动）" : "邮箱已启用");
};
// 改：显示/隐藏「邮编」——更新 visible，隐藏后布局自动回流
const zipHidden = ref(false);
const toggleZipVisible = () => {
  zipHidden.value = !zipHidden.value;
  formRef.value?.updateItems("zip", { visible: !zipHidden.value });
};
// 改：rules 联动——点路径修改 email 项 rules[0] 的 required 属性，切换必填。
// 无需触碰表单级 rules；红星（isItemRequired）与 el-form-item 校验实时同步。
// （向 rules 追加新规则则用函数补丁整体替换，见 README §13 场景一）
const emailRequired = ref(true);
const toggleEmailRequired = () => {
  emailRequired.value = !emailRequired.value;
  formRef.value?.updateItems("email", {
    "rules[0].required": emailRequired.value,
  });
  ElMessage.info(
    emailRequired.value
      ? "邮箱已设为必填（rules[0].required = true）"
      : "邮箱已设为选填（rules[0].required = false，红星与必填校验已同步移除）",
  );
};
</script>

<template>
  <div style="max-width: 1080px; padding: 16px">
    <!-- 顶部控制区：运行时切换列数 / 只显示必填 / 操作按钮 -->
    <div
      style="
        margin-bottom: 12px;
        display: flex;
        gap: 16px;
        align-items: center;
        flex-wrap: wrap;
      "
    >
      <div style="display: flex; gap: 6px; align-items: center">
        <span style="font-size: 13px; color: #606266">表单列数：</span>
        <el-radio-group v-model="columns" size="small">
          <el-radio-button :value="1">1 列</el-radio-button>
          <el-radio-button :value="2">2 列</el-radio-button>
          <el-radio-button :value="3">3 列</el-radio-button>
          <el-radio-button :value="4">4 列</el-radio-button>
        </el-radio-group>
      </div>
      <el-switch v-model="onlyRequired" />
      <span style="font-size: 13px; color: #606266">
        仅显示必填项（onlyRequired）：当前 <b>{{ onlyRequired }}</b>
      </span>
      <el-switch v-model="alwaysShowTip" class="always-show-tip-switch" />
      <span style="font-size: 13px; color: #606266">
        表单级始终显示填写提示（alwaysShowTip，单项可覆盖）：当前
        <b>{{ alwaysShowTip }}</b>
      </span>
      <span style="font-size: 13px; color: #606266">隐藏字段提交值（hiddenValue）：</span>
      <el-radio-group v-model="hiddenValueType" size="small">
        <el-radio-button value="keep">不改写</el-radio-button>
        <el-radio-button value="empty">空字符串</el-radio-button>
        <el-radio-button value="null">null</el-radio-button>
        <el-radio-button value="zero">数字 0</el-radio-button>
      </el-radio-group>
      <span style="font-size: 13px; color: #606266">
        原生事件（type 选「企业」后聚焦/失焦输入框）：
        <b>{{ lastNativeEvent || "（暂无）" }}</b>
      </span>
      <el-button type="primary" @click="onSubmit">提交校验</el-button>
      <el-button @click="onReset">重置</el-button>
      <el-button @click="expandAllGroups">展开全部分组</el-button>
      <el-button @click="collapseAllGroups">收起全部分组</el-button>
      <el-button @click="toggleBasicGroup">切换「基本信息」</el-button>
      <el-divider direction="vertical" />
      <!-- 运行时增删改 items（实例方法 addItems / removeItems / updateItems） -->
      <el-button type="success" plain size="small" @click="addEmergency">
        动态插入「紧急联系人」
      </el-button>
      <el-button type="success" plain size="small" @click="addBatchItems">
        批量插入 2 项
      </el-button>
      <el-button type="danger" plain size="small" @click="removeDynamicItems">
        删除动态项
      </el-button>
      <el-button type="warning" plain size="small" @click="toggleEmailDisabled">
        {{ emailDisabled ? "启用" : "禁用" }}「邮箱」
      </el-button>
      <el-button type="warning" plain size="small" @click="toggleZipVisible">
        {{ zipHidden ? "显示" : "隐藏" }}「邮编」
      </el-button>
      <el-button type="warning" plain size="small" @click="toggleEmailRequired">
        {{ emailRequired ? "「邮箱」改为选填" : "「邮箱」设为必填" }}
      </el-button>
    </div>

    <FormPro
      ref="formRef"
      v-model="formData"
      :items="items"
      :columns="columns"
      :title-colon="true"
      :title-bold="true"
      :only-required="onlyRequired"
      :always-show-tip="alwaysShowTip"
      :hidden-value="hiddenValue"
      :rules="rules"
      label-width="100px"
      @validate="(prop, valid) => console.log('[validate]', prop, valid)"
    >
      <!-- 分组 2 标题扩展区：对应 group.slot = 'moreInfoTip' -->
      <template #moreInfoTip>
        <el-tooltip content="以下为选填信息，可根据需要补充" placement="top">
          <el-icon
            style="color: var(--el-color-info); cursor: help; font-size: 14px"
          >
            <QuestionFilled />
          </el-icon>
        </el-tooltip>
      </template>
      <!-- 插槽式控件：对应 item.slot = 'remark' -->
      <template #remark="{ value }">
        <el-input
          :model-value="value"
          type="textarea"
          :rows="3"
          placeholder="插槽渲染的备注输入框"
          @update:model-value="(v) => (formData.remark = v)"
        />
      </template>
      <!-- 插入的表格：对应 item.slot = 'userTable' -->
      <template #userTable>
        <div style="margin: 4px 0 12px">
          <el-table :data="tableData" border stripe size="small">
            <el-table-column type="index" label="#" width="50" />
            <el-table-column prop="name" label="姓名" />
            <el-table-column prop="dept" label="部门" />
            <el-table-column prop="role" label="岗位" />
            <el-table-column prop="status" label="状态" />
          </el-table>
        </div>
      </template>
    </FormPro>

    <!-- FormGroupToggle：与 FormPro 解耦的「折叠全部 / 展开全部」一键开关，
         仅绑定 form 实例（:form="formRef"）即可，父级零 JS 样板代码；
         fixed 固定于右下角，页面滚动时始终可见；分组头 allToggle 则只控制当前子树 -->
    <FormGroupToggle
      :form="formRef"
      effect="plain"
      style="position: fixed; right: 24px; bottom: 24px; z-index: 10"
    />

    <el-divider>实时数据</el-divider>
    <pre style="background: #f5f7fa; padding: 12px; border-radius: 4px">{{
      formData
    }}</pre>

    <el-divider>树形嵌套分组（children）</el-divider>
    <div
      style="
        margin-bottom: 12px;
        display: flex;
        gap: 12px;
        align-items: center;
        flex-wrap: wrap;
      "
    >
      <span style="font-size: 13px; color: #606266">
        三层分组共用一个 el-form，所有字段仍写入同一个平面 formData。
      </span>
      <span style="display: inline-flex; gap: 6px; align-items: center">
        <span style="font-size: 13px">层级距离(px)</span>
        <el-input-number
          v-model="nestedGroupIndent"
          :min="0"
          :max="64"
          size="small"
          style="width: 120px"
        />
      </span>
      <el-button size="small" @click="expandNestedGroups">展开全部层级</el-button>
      <el-button size="small" @click="collapseNestedGroups">收起全部层级</el-button>
    </div>
    <FormPro
      ref="nestedFormRef"
      v-model="nestedFormData"
      :items="nestedItems"
      :columns="2"
      :group-indent="nestedGroupIndent"
      :title-colon="true"
      label-width="100px"
    />
    <el-divider>嵌套表单的平面数据</el-divider>
    <pre style="background: #f5f7fa; padding: 12px; border-radius: 4px">{{
      nestedFormData
    }}</pre>
  </div>
</template>
