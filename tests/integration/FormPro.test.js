// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { ref, reactive, h, nextTick } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import zhCn from "element-plus/dist/locale/zh-cn";
import FormPro from "../../src/components/formPro/index.vue";
import FormBlock from "../../src/components/formPro/FormBlock.vue";

const globalConfig = {
  plugins: [[ElementPlus, { locale: zhCn }]],
  components: Object.fromEntries(Object.entries(ElementPlusIconsVue)),
};

const mountFormPro = (props = {}, opts = {}) =>
  mount(FormPro, { props, global: globalConfig, ...opts });

// tip 显隐用例共用助手：通过内部标记定位字段项，并从 ElForm 的 validate 事件缝驱动错误态。
const tipItem = (wrapper, prop) =>
  wrapper
    .findAll("[data-form-pro-tip-prop]")
    .find((item) => item.attributes("data-form-pro-tip-prop") === prop);
const hasTip = (wrapper, prop) => {
  const item = tipItem(wrapper, prop);
  return !!item && item.find(".form-pro__field-tip").exists();
};
const fail = (wrapper, prop, msg) =>
  wrapper
    .findComponent({ name: "ElForm" })
    .vm.$emit("validate", prop, false, msg || `${prop} 必填`);
const pass = (wrapper, prop) =>
  wrapper.findComponent({ name: "ElForm" }).vm.$emit("validate", prop, true, "");

describe("FormPro 配置式表单", () => {
  it("el-form 属性透传：labelWidth / rules / disabled 到达 el-form", async () => {
    const rules = { name: [{ required: true }] };
    const wrapper = mountFormPro({
      modelValue: { name: "" },
      items: [],
      labelWidth: "100px",
      rules,
      disabled: true,
    });
    await flushPromises();
    const elForm = wrapper.findComponent({ name: "ElForm" });
    expect(elForm.exists()).toBe(true);
    expect(elForm.props("labelWidth")).toBe("100px");
    expect(elForm.props("disabled")).toBe(true);
    expect(elForm.props("rules")).toStrictEqual(rules);
    // 内部 model 绑定
    expect(elForm.props("model")).toEqual({ name: "" });
  });

  it("v-model 双向同步：字段变更向父组件回抛", async () => {
    const formData = ref({ name: "a", age: 1 });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template:
          '<FormPro v-model="formData" :items="[{ prop: \'name\', label: \'名称\', itemRender: { name: \'ElInput\' } }]" />',
      },
      { global: globalConfig },
    );
    await flushPromises();
    const input = wrapper.find("input");
    await input.setValue("hello");
    await flushPromises();
    // 父级 v-model 数据被更新（one-way：子组件 emit → 父级接收并写回）
    expect(formData.value.name).toBe("hello");
  });

  it("mutableModel 兼容 reactive 承载：原地合并写入，不 emit update:modelValue", async () => {
    const formData = reactive({ name: "张三" });
    const onUpdate = vi.fn();
    const wrapper = mountFormPro({
      modelValue: formData,
      mutableModel: true,
      "onUpdate:modelValue": onUpdate,
      items: [
        { prop: "name", label: "名称", itemRender: { name: "ElInput" } },
      ],
    });
    await flushPromises();
    await wrapper.find("input").setValue("李四");
    await flushPromises();
    // 原地写入：同一 reactive 代理被直接更新
    expect(formData.name).toBe("李四");
    // 不 emit：父级无需（也不能用 v-model）接收 update:modelValue
    expect(onUpdate).not.toHaveBeenCalled();
    // 父级原地直写仍能同步进内部控件（既有深 watch 路径不受影响）
    formData.name = "王五";
    await flushPromises();
    expect(wrapper.find("input").element.value).toBe("王五");
  });

  describe("trimFormValues 表单字符串修剪", () => {
    it("处理嵌套分组、隐藏项和点号 prop，同步 v-model 并跳过非字符串及表单项外数据", async () => {
      const formData = ref({
        name: "\u3000张 三\u00a0",
        "profile.remark": "\t  备注内容  \n",
        blank: " \t\n ",
        hidden: "  隐藏字段  ",
        age: 0,
        tags: ["  数组不递归处理  "],
        external: "  非表单项不处理  ",
      });
      const items = [
        {
          prop: "name",
          label: "姓名",
          itemRender: { name: "ElInput" },
        },
        {
          group: true,
          title: "资料",
          children: [
            {
              prop: "profile.remark",
              label: "备注",
              itemRender: { name: "ElInput" },
            },
            { prop: "blank", label: "空白" },
            { prop: "age", label: "年龄" },
            { prop: "tags", label: "标签" },
          ],
        },
        { prop: "hidden", label: "隐藏", visible: false },
      ];
      const formRef = ref();
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items, formRef }),
          template:
            '<FormPro ref="formRef" v-model="formData" :items="items" />',
        },
        { global: globalConfig },
      );
      await flushPromises();

      const result = formRef.value.trimFormValues();
      await flushPromises();
      expect(result).toEqual({
        name: "张 三",
        "profile.remark": "备注内容",
        blank: "",
        hidden: "隐藏字段",
        age: 0,
        tags: ["  数组不递归处理  "],
        external: "  非表单项不处理  ",
      });
      expect(formData.value).toEqual(result);
      expect(wrapper.find('input[type="text"]').element.value).toBe("张 三");
      expect(result).not.toBe(formData.value);
    });

    it("mutableModel 原地同步修剪结果，不触发 update:modelValue", async () => {
      const formData = reactive({ name: "  mutable  " });
      const onUpdate = vi.fn();
      const wrapper = mountFormPro({
        modelValue: formData,
        mutableModel: true,
        "onUpdate:modelValue": onUpdate,
        items: [
          { prop: "name", label: "名称", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();

      expect(wrapper.vm.trimFormValues()).toEqual({ name: "mutable" });
      await flushPromises();
      expect(formData.name).toBe("mutable");
      expect(onUpdate).not.toHaveBeenCalled();
      expect(wrapper.find("input").element.value).toBe("mutable");
      wrapper.unmount();
    });

    it("没有变化时不回抛，重复调用返回相同内容的新快照", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "clean" },
        items: [{ prop: "name", label: "名称" }],
      });
      await flushPromises();

      const first = wrapper.vm.trimFormValues();
      const second = wrapper.vm.trimFormValues();
      await flushPromises();
      expect(first).toEqual({ name: "clean" });
      expect(second).toEqual(first);
      expect(second).not.toBe(first);
      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
      wrapper.unmount();
    });

    it("运行时新增的表单项立即参与修剪，表单项外数据仍不处理", async () => {
      const wrapper = mountFormPro({
        modelValue: {
          first: "  初始项  ",
          later: "  动态项  ",
          external: "  外部数据  ",
        },
        items: [{ prop: "first", label: "初始项" }],
      });
      await flushPromises();

      wrapper.vm.addItems({ prop: "later", label: "动态项" });
      await flushPromises();
      const result = wrapper.vm.trimFormValues();
      await flushPromises();
      expect(result).toEqual({
        first: "初始项",
        later: "动态项",
        external: "  外部数据  ",
      });
      expect(wrapper.emitted("update:modelValue").at(-1)[0]).toEqual(result);
      wrapper.unmount();
    });

    it("隐藏项原始值被修剪，hiddenValue 提交规则及恢复显隐保持正确", async () => {
      const formData = ref({ shown: "  显示项  ", secret: "  隐藏项  " });
      const items = ref([
        { prop: "shown", label: "显示项" },
        {
          prop: "secret",
          label: "隐藏项",
          visible: false,
          hiddenValue: null,
        },
      ]);
      const formRef = ref();
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items, formRef }),
          template:
            '<FormPro ref="formRef" v-model="formData" :items="items" />',
        },
        { global: globalConfig },
      );
      await flushPromises();
      expect(formData.value.secret).toBeNull();

      const result = formRef.value.trimFormValues();
      await flushPromises();
      expect(result).toEqual({ shown: "显示项", secret: "隐藏项" });
      expect(formRef.value.getSubmitData()).toEqual({
        shown: "显示项",
        secret: null,
      });
      expect(formData.value).toEqual({ shown: "显示项", secret: null });

      items.value[1].visible = true;
      await flushPromises();
      expect(formData.value).toEqual({ shown: "显示项", secret: "隐藏项" });
      wrapper.unmount();
    });

    it("批量字段一次收敛，重复调用不重复回抛", async () => {
      const size = 300;
      const modelValue = Object.fromEntries(
        Array.from({ length: size }, (_, index) => [
          `field${index}`,
          `  value${index}  `,
        ]),
      );
      const expected = Object.fromEntries(
        Object.entries(modelValue).map(([key, value]) => [key, value.trim()]),
      );
      const items = Object.keys(modelValue).map((prop) => ({
        prop,
        visible: false,
      }));
      const wrapper = mountFormPro({ modelValue, items });
      await flushPromises();

      expect(wrapper.vm.trimFormValues()).toEqual(expected);
      await flushPromises();
      const emitCount = wrapper.emitted("update:modelValue")?.length || 0;
      expect(emitCount).toBe(1);
      expect(wrapper.vm.trimFormValues()).toEqual(expected);
      await flushPromises();
      expect(wrapper.emitted("update:modelValue")).toHaveLength(emitCount);
      wrapper.unmount();
    });
  });

  describe("setFieldsValue 批量字段替换（纯函数）", () => {
    it("实例暴露纯函数：处理传入数据返回新对象，不修改入参 / 内部 formData / 父级，不回抛", async () => {
      const formData = ref({ name: "张三", remark: "" });
      const formRef = ref();
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, formRef }),
          template:
            '<FormPro ref="formRef" v-model="formData" :items="[{ prop: \'name\', label: \'姓名\' }, { prop: \'remark\', label: \'备注\' }]" />',
        },
        { global: globalConfig },
      );
      await flushPromises();

      const source = { a: "", b: "已填", other: 1 };
      const result = formRef.value.setFieldsValue(source, ["a", "b"], (v) =>
        v === "" ? null : v,
      );
      expect(result).toEqual({ a: null, b: "已填", other: 1 });
      expect(result).not.toBe(source);
      expect(source).toEqual({ a: "", b: "已填", other: 1 }); // 入参不被修改
      // 不存在的字段忽略、无任何变更时原样返回入参引用
      expect(formRef.value.setFieldsValue(source, "notExist")).toBe(source);
      // 内部 formData 与父级 v-model 均不受影响，且无回抛
      expect(formRef.value.formData).toEqual({ name: "张三", remark: "" });
      // 即使直接传入内部 formData（reactive）也不会被修改
      const internal = formRef.value.formData;
      const processed = formRef.value.setFieldsValue(internal, "name", "改名");
      expect(processed.name).toBe("改名");
      expect(internal.name).toBe("张三");
      await flushPromises();
      expect(formData.value).toEqual({ name: "张三", remark: "" });
      expect(wrapper.emitted("update:modelValue")).toBeUndefined();
      wrapper.unmount();
    });

    it("组合 trimFormValues / getSubmitData：生成清洗后的提交数据，内部原始值与显隐恢复不受影响", async () => {
      const formData = ref({ name: "  张三  ", remark: "   ", secret: "秘密" });
      const items = ref([
        { prop: "name", label: "姓名" },
        { prop: "remark", label: "备注" },
        { prop: "secret", label: "隐藏项", visible: false, hiddenValue: null },
      ]);
      const formRef = ref();
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items, formRef }),
          template:
            '<FormPro ref="formRef" v-model="formData" :items="items" />',
        },
        { global: globalConfig },
      );
      await flushPromises();

      formRef.value.trimFormValues(); // 内部 remark "   " → ""
      await flushPromises(); // 修剪结果先收敛回父级（对齐 trimFormValues 套件时序）
      const finalData = formRef.value.setFieldsValue(
        formRef.value.getSubmitData(), // 提交视图：{ name: "张三", remark: "", secret: null }
        ["name", "remark"],
        (v) => (v === "" ? null : v),
      );
      expect(finalData).toEqual({ name: "张三", remark: null, secret: null });
      // 纯函数不改变内部数据：隐藏字段原始值保留，重新可见时原值恢复
      expect(formRef.value.formData.secret).toBe("秘密");
      items.value[2].visible = true; // secret 项（索引 2）恢复可见
      await flushPromises();
      expect(formData.value.secret).toBe("秘密");
      wrapper.unmount();
    });
  });

  it("24 栅格分列：item.span 优先级 > 表单级 span", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      span: 8,
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B", span: 16 },
      ],
    });
    await flushPromises();
    const cols = wrapper.findAllComponents({ name: "ElCol" });
    expect(cols.length).toBe(2);
    expect(cols[0].props("span")).toBe(8);
    expect(cols[1].props("span")).toBe(16);
  });

  it("columns 列数：推导默认 span = 24/列数（3→8，4→6），item.span 仍可覆盖", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      columns: 3,
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B" },
        { prop: "c", label: "C", span: 24 },
      ],
    });
    await flushPromises();
    const cols = wrapper.findAllComponents({ name: "ElCol" });
    expect(cols.map((c) => c.props("span"))).toEqual([8, 8, 24]);

    // 切换为 4 列 → 默认 span 变为 6
    await wrapper.setProps({ columns: 4 });
    await flushPromises();
    const cols2 = wrapper.findAllComponents({ name: "ElCol" });
    expect(cols2.map((c) => c.props("span"))).toEqual([6, 6, 24]);
  });

  it("条件显隐自动回流：隐藏项不渲染，后续项前移", async () => {
    const wrapper = mountFormPro({
      modelValue: { flag: false },
      items: [
        { prop: "a", label: "A", span: 12 },
        { prop: "b", label: "B", span: 12, visibleMethod: (d) => !!d.flag },
        { prop: "c", label: "C", span: 12 },
      ],
    });
    await flushPromises();
    let labels = wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
    expect(labels).toEqual(["A", "C"]);
    // 切换 flag → b 出现
    await wrapper.setProps({ modelValue: { flag: true } });
    await flushPromises();
    labels = wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
    expect(labels).toEqual(["A", "B", "C"]);
  });

  it("onlyRequired：仅显示 rules 含 required 的必填项", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      onlyRequired: false,
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B" },
      ],
      rules: { a: [{ required: true }] },
    });
    await flushPromises();
    expect(wrapper.findAllComponents({ name: "ElFormItem" }).length).toBe(2);
    await wrapper.setProps({ onlyRequired: true });
    await flushPromises();
    expect(wrapper.findAllComponents({ name: "ElFormItem" }).length).toBe(1);
    expect(wrapper.findComponent({ name: "ElFormItem" }).props("label")).toBe("A");
  });

  it("分组可展开/折叠：折叠后组内项不渲染", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "分组1", fold: true },
        { prop: "a", label: "A" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();
    const body = () => wrapper.find(".form-pro__group-body");
    // 默认折叠 → body 带 is-collapsed 类（内容通过 CSS grid 0fr 收起，不可见）
    expect(body().classes()).toContain("is-collapsed");
    const header = wrapper.find(".form-pro__group-header-main");
    expect(header.exists()).toBe(true);
    // 点击展开
    await header.trigger("click");
    await flushPromises();
    expect(body().classes()).not.toContain("is-collapsed");
    expect(wrapper.findAllComponents({ name: "ElFormItem" }).length).toBe(2);
  });

  it("重复分组标题：折叠状态互不影响（按 block 索引隔离）", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "G" },
        { prop: "a", label: "A" },
        { group: true, title: "G" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();
    // 两个分组各自渲染一个 header（v-for key 不碰撞）
    const headers = wrapper.findAll(".form-pro__group-header-main");
    expect(headers.length).toBe(2);
    const bodies = () => wrapper.findAll(".form-pro__group-body");
    // 默认都展开 → 无 is-collapsed
    expect(bodies().every((b) => !b.classes().includes("is-collapsed"))).toBe(true);
    // 折叠第一个分组：只影响第一个
    await headers[0].trigger("click");
    await flushPromises();
    expect(bodies()[0].classes()).toContain("is-collapsed");
    expect(bodies()[1].classes()).not.toContain("is-collapsed");
    // 第二个分组的项仍可见
    expect(bodies()[1].findAllComponents({ name: "ElFormItem" }).length).toBe(1);
  });

  it("JSX 渲染：item.render(ctx, h) 产出控件", async () => {
    const wrapper = mountFormPro({
      modelValue: { name: "jsx-val" },
      items: [
        {
          prop: "name",
          label: "名称",
          render: (ctx, h) => h("div", { class: "custom-jsx" }, `值=${ctx.value}`),
        },
      ],
    });
    await flushPromises();
    expect(wrapper.find(".custom-jsx").text()).toBe("值=jsx-val");
  });

  it("表单项间插入组件：无 field 项作为插入项渲染（slot / render）", async () => {
    const wrapper = mountFormPro(
      {
        modelValue: {},
        items: [
          { prop: "a", label: "A" },
          { slot: "myDivider" },
          { render: (ctx, h) => h("div", { class: "insert-render" }, "插入内容") },
          { prop: "b", label: "B" },
        ],
      },
      {
        slots: {
          myDivider: () => h("div", { class: "insert-slot" }, "分隔线"),
        },
      },
    );
    await flushPromises();
    expect(wrapper.find(".insert-slot").exists()).toBe(true);
    expect(wrapper.find(".insert-render").exists()).toBe(true);
    const labels = wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
    expect(labels).toEqual(["A", "B"]);
  });

  it("itemRender 配置式渲染：ElInput + options 类组件注入选项", async () => {
    const wrapper = mountFormPro({
      modelValue: { role: "admin" },
      items: [
        {
          prop: "role",
          label: "角色",
          itemRender: {
            name: "ElSelect",
            props: { clearable: true },
            options: [
              { label: "管理员", value: "admin" },
              { label: "访客", value: "guest" },
            ],
          },
        },
      ],
    });
    await flushPromises();
    const select = wrapper.findComponent({ name: "ElSelect" });
    expect(select.exists()).toBe(true);
    expect(select.props("modelValue")).toBe("admin");
    expect(select.props("clearable")).toBe(true);
    const options = wrapper.findAllComponents({ name: "ElOption" });
    expect(options.length).toBe(2);
    expect(options.map((o) => o.props("value"))).toEqual(["admin", "guest"]);
    expect(options.map((o) => o.props("label"))).toEqual(["管理员", "访客"]);
  });

  it("动态 placeholder：函数读取 ctx 中的配置与表单模型，并随依赖字段、当前值实时更新", async () => {
    const formData = ref({ type: "personal", name: "", age: 18 });
    const items = [
      { prop: "type", label: "类型", itemRender: { name: "ElInput" } },
      {
        prop: "name",
        label: "姓名",
        itemRender: {
          name: "ElInput",
          props: {
            clearable: true,
            placeholder: (ctx) => {
              if (ctx.formData.type === "company") {
                return ctx.value ? `姓名：${ctx.value}` : "姓名（企业）";
              }
              return `请输入${ctx.item.label}`;
            },
          },
        },
      },
    ];
    const captured = [];
    const resolvePlaceholder = items[1].itemRender.props.placeholder;
    items[1].itemRender.props.placeholder = (ctx) => {
      captured.push(ctx);
      return resolvePlaceholder(ctx);
    };
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData, items }),
        template: '<FormPro v-model="formData" :items="items" />',
      },
      { global: globalConfig },
    );
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe("请输入姓名");

    await wrapper.findAll("input")[0].setValue("company");
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe("姓名（企业）");

    await wrapper.findAll("input")[1].setValue("李四");
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe("姓名：李四");
    const ctx = captured.at(-1);
    expect(ctx.prop).toBe("name");
    expect(ctx.value).toBe("李四");
    expect(ctx.data).toBe(ctx.formData);
    expect(ctx.formData).toMatchObject({ type: "company", name: "李四", age: 18 });
    expect(ctx.item.label).toBe("姓名");
    expect(ctx.item.itemRender.props.clearable).toBe(true);
    expect(
      wrapper.findAllComponents({ name: "ElInput" })[1].props("placeholder"),
    ).toBe("姓名：李四");
  });

  it("动态 placeholder：兼容静态字符串、空值兜底和其他控件，并扩展 options 上下文", async () => {
    let optionCtx;
    const wrapper = mountFormPro({
      modelValue: {
        city: "",
        birthday: "",
        count: "",
        plain: "",
      },
      items: [
        {
          prop: "city",
          label: "城市",
          itemRender: {
            name: "ElSelect",
            props: {
              placeholder: (ctx) => `请选择${ctx.item.label}`,
            },
            options: (ctx) => {
              optionCtx = ctx;
              return ["广州", "深圳"];
            },
          },
        },
        {
          prop: "birthday",
          label: "生日",
          itemRender: {
            name: "ElDatePicker",
            props: { type: "date", placeholder: () => null },
          },
        },
        {
          prop: "count",
          label: "数量",
          itemRender: { name: "ElInput", props: { placeholder: () => 123 } },
        },
        {
          prop: "plain",
          label: "固定提示",
          itemRender: { name: "ElInput", props: { placeholder: "静态 placeholder" } },
        },
      ],
    });
    await flushPromises();
    expect(wrapper.findComponent({ name: "ElSelect" }).props("placeholder")).toBe(
      "请选择城市",
    );
    expect(wrapper.findComponent({ name: "ElDatePicker" }).props("placeholder")).toBe("");
    expect(wrapper.find('input[placeholder="123"]').exists()).toBe(true);
    expect(wrapper.find('input[placeholder="静态 placeholder"]').exists()).toBe(true);
    expect(optionCtx.formData).toBe(optionCtx.data);
    expect(optionCtx.item.prop).toBe("city");
    expect(optionCtx.formData.city).toBe("");
  });

  it("动态 placeholder：父级直接修改 v-model 与 resetFields 后自动刷新", async () => {
    const formData = ref({ type: "personal", name: "" });
    const items = [
      { prop: "type", label: "类型", itemRender: { name: "ElInput" } },
      {
        prop: "name",
        label: "姓名",
        itemRender: {
          name: "ElInput",
          props: {
            placeholder: (ctx) =>
              ctx.formData.type === "company"
                ? "企业联系人姓名"
                : "请输入姓名",
          },
        },
      },
    ];
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData, items }),
        template: '<FormPro v-model="formData" :items="items" />',
      },
      { global: globalConfig },
    );
    await flushPromises();
    await wrapper.findAll("input")[1].setValue("李四");
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe("请输入姓名");

    // 模拟父级（例如接口回填）直接替换 v-model，而非输入控件自身触发。
    formData.value.type = "company";
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe(
      "企业联系人姓名",
    );

    wrapper.findComponent(FormPro).vm.resetFields();
    await flushPromises();
    expect(wrapper.findAll("input")[1].attributes("placeholder")).toBe("请输入姓名");
    wrapper.unmount();
  });

  it("动态 placeholder：updateItems 可切换静态与函数配置，函数随依赖字段更新", async () => {
    const items = [
      {
        prop: "name",
        label: "姓名",
        itemRender: { name: "ElInput", props: { placeholder: "静态提示" } },
      },
      { prop: "source", label: "来源", itemRender: { name: "ElInput" } },
    ];
    const wrapper = mountFormPro({
      modelValue: { name: "", source: "A" },
      items,
    });
    await flushPromises();
    expect(wrapper.findAll("input")[0].attributes("placeholder")).toBe("静态提示");

    wrapper.vm.updateItems("name", {
      "itemRender.props.placeholder": (ctx) =>
        `${ctx.item.label}-${ctx.formData.source}`,
    });
    await flushPromises();
    expect(wrapper.findAll("input")[0].attributes("placeholder")).toBe("姓名-A");

    await wrapper.findAll("input")[1].setValue("B");
    await flushPromises();
    expect(wrapper.findAll("input")[0].attributes("placeholder")).toBe("姓名-B");

    wrapper.vm.updateItems("name", {
      "itemRender.props.placeholder": "再次静态",
    });
    await flushPromises();
    expect(wrapper.findAll("input")[0].attributes("placeholder")).toBe("再次静态");
    wrapper.unmount();
  });

  it("动态 placeholder：嵌套分组与 ElSelectV2 同样随 v-model 更新", async () => {
    const formData = ref({ kind: "a", city: "" });
    const items = [
      { prop: "kind", label: "类别", itemRender: { name: "ElInput" } },
      {
        group: true,
        title: "嵌套分组",
        children: [
          {
            prop: "city",
            label: "城市",
            itemRender: {
              name: "ElSelectV2",
              props: {
                placeholder: (ctx) => `${ctx.item.label}-${ctx.formData.kind}`,
              },
              options: [
                { label: "广州", value: "gz" },
                { label: "深圳", value: "sz" },
              ],
            },
          },
        ],
      },
    ];
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData, items }),
        template: '<FormPro v-model="formData" :items="items" />',
      },
      { global: globalConfig },
    );
    await flushPromises();
    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    expect(v2.exists()).toBe(true);
    expect(v2.props("placeholder")).toBe("城市-a");

    await wrapper.findAll("input")[0].setValue("b");
    await flushPromises();
    expect(v2.props("placeholder")).toBe("城市-b");
    wrapper.unmount();
  });

  it("选项归一化：字符串数组 + fieldNames 自定义字段名", async () => {
    const wrapper = mountFormPro({
      modelValue: { province: "广东", type: "company" },
      items: [
        {
          prop: "province",
          label: "省份",
          itemRender: { name: "ElSelect", options: ["广东", "浙江"] },
        },
        {
          prop: "type",
          label: "类型",
          itemRender: {
            name: "ElSelect",
            fieldNames: { label: "text", value: "code" },
            options: [
              { text: "个人", code: "personal" },
              { text: "企业", code: "company" },
            ],
          },
        },
      ],
    });
    await flushPromises();
    const selects = wrapper.findAllComponents({ name: "ElSelect" });
    const provinceOpts = selects[0].findAllComponents({ name: "ElOption" });
    expect(provinceOpts.map((o) => o.props("value"))).toEqual(["广东", "浙江"]);
    expect(provinceOpts.map((o) => o.props("label"))).toEqual(["广东", "浙江"]);
    const typeOpts = selects[1].findAllComponents({ name: "ElOption" });
    expect(typeOpts.map((o) => o.props("value"))).toEqual(["personal", "company"]);
    expect(typeOpts.map((o) => o.props("label"))).toEqual(["个人", "企业"]);
  });

  it("ElSelectV2：itemRender.options 归一化后写入 props.options（不渲染 el-option 子节点）", async () => {
    const wrapper = mountFormPro({
      modelValue: { city: "city-2" },
      items: [
        {
          prop: "city",
          label: "城市",
          itemRender: {
            name: "ElSelectV2",
            fieldNames: { label: "name", value: "id" },
            props: { placeholder: "请选择城市" },
            options: [
              { name: "城市 1", id: "city-1" },
              { name: "城市 2", id: "city-2" },
            ],
          },
        },
      ],
    });
    await flushPromises();
    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    expect(v2.exists()).toBe(true);
    expect(v2.props("placeholder")).toBe("请选择城市");
    expect(v2.props("options")).toEqual([
      { name: "城市 1", id: "city-1", label: "城市 1", value: "city-1" },
      { name: "城市 2", id: "city-2", label: "城市 2", value: "city-2" },
    ]);
    expect(wrapper.findAllComponents({ name: "ElOption" })).toHaveLength(0);
  });

  it("ElSelectV2 + optionsSource：初始兜底空数组（必填 prop），拉取后写入 props.options", async () => {
    const wrapper = mountFormPro({
      modelValue: { approver: "" },
      items: [
        {
          prop: "approver",
          label: "审批人",
          itemRender: {
            name: "ElSelectV2",
            fieldNames: { label: "name", value: "id" },
          },
          optionsSource: {
            fetch: async () => [{ name: "王主管", id: "wang" }],
          },
        },
      ],
    });
    // 拉取完成前：options 必填 prop 缺失会中断渲染，此处应兜底为空数组
    expect(wrapper.findComponent({ name: "ElSelectV2" }).props("options")).toEqual([]);
    await flushPromises();
    expect(wrapper.findComponent({ name: "ElSelectV2" }).props("options")).toEqual([
      { name: "王主管", id: "wang", label: "王主管", value: "wang" },
    ]);
  });

  it("ElSelectV2：fieldNames 优先于 itemRender.props.props 原生字段映射", async () => {
    const wrapper = mountFormPro({
      modelValue: { city: "" },
      items: [
        {
          prop: "city",
          label: "城市",
          itemRender: {
            name: "ElSelectV2",
            fieldNames: { label: "name", value: "id" },
            // 冲突配置：原生字段映射应被 fieldNames 覆盖（选项已被标准化为 label/value）
            props: { props: { label: "text", value: "code", disabled: "off" } },
            options: [{ name: "城市 1", id: "city-1" }],
          },
        },
      ],
    });
    await flushPromises();
    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    expect(v2.props("props")).toEqual({
      disabled: "off", // 其余原生映射保留
      label: "label",
      value: "value",
    });
    expect(v2.props("options")).toEqual([
      { name: "城市 1", id: "city-1", label: "城市 1", value: "city-1" },
    ]);
  });

  it("ElSelectV2：未配置 itemRender.options 时原样保留原生 props.options 与 props.props", async () => {
    const nativeOptions = [{ text: "城市 1", code: "city-1" }];
    const wrapper = mountFormPro({
      modelValue: { city: "" },
      items: [
        {
          prop: "city",
          label: "城市",
          itemRender: {
            name: "ElSelectV2",
            props: {
              options: nativeOptions,
              props: { label: "text", value: "code" },
            },
          },
        },
      ],
    });
    await flushPromises();
    const v2 = wrapper.findComponent({ name: "ElSelectV2" });
    expect(v2.props("options")).toEqual(nativeOptions);
    expect(v2.props("props")).toEqual({ label: "text", value: "code" });
  });

  it("item.labelWidth：优先级高于 el-form 的 labelWidth", async () => {
    const wrapper = mountFormPro({
      modelValue: { name: "", age: 1 },
      labelWidth: "100px",
      items: [
        {
          prop: "name",
          label: "姓名",
          labelWidth: "160px",
          itemRender: { name: "ElInput" },
        },
        { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
      ],
    });
    await flushPromises();
    const items = wrapper.findAllComponents({ name: "ElFormItem" });
    expect(items[0].props("labelWidth")).toBe("160px");
    // 未配置项级 labelWidth 时回退表单级
    expect(items[1].props("labelWidth")).toBeUndefined();
    const labels = wrapper.findAll(".el-form-item__label");
    expect(labels[0].attributes("style")).toContain("width: 160px");
    expect(labels[1].attributes("style")).toContain("width: 100px");
  });

  it("item.newline：本项另起一行，span 占位宽度保持不变", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "", c: "" },
      items: [
        { prop: "a", label: "A", span: 8, itemRender: { name: "ElInput" } },
        {
          prop: "b",
          label: "B",
          span: 8,
          newline: true,
          itemRender: { name: "ElInput" },
        },
        { prop: "c", label: "C", span: 8, itemRender: { name: "ElInput" } },
      ],
    });
    await flushPromises();
    // 换行占位列插在 b 之前，且为零高度整行占位
    const cols = wrapper.findAll(".el-row > .el-col");
    const breakIdx = cols.findIndex((c) => c.classes("form-pro__col--break"));
    expect(breakIdx).toBe(1);
    expect(cols[breakIdx].classes()).toContain("el-col-24");
    // b 的 span（宽度）未被改动
    expect(cols[breakIdx + 1].classes()).toContain("el-col-8");
    expect(
      wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("prop")),
    ).toEqual(["a", "b", "c"]);
  });

  it("Radio / Checkbox 选项使用 value 作为选中值并保留默认回显", async () => {
    const wrapper = mountFormPro({
      modelValue: { gender: "male", hobbies: ["read"] },
      items: [
        {
          prop: "gender",
          label: "性别",
          itemRender: {
            name: "ElRadioGroup",
            options: [
              { label: "男", value: "male" },
              { label: "女", value: "female" },
            ],
          },
        },
        {
          prop: "hobbies",
          label: "爱好",
          itemRender: {
            name: "ElCheckboxGroup",
            options: [
              { label: "阅读", value: "read" },
              { label: "运动", value: "sport" },
            ],
          },
        },
      ],
    });
    await flushPromises();
    const radios = wrapper.findAllComponents({ name: "ElRadio" });
    const checkboxes = wrapper.findAllComponents({ name: "ElCheckbox" });
    expect(radios.map((item) => item.props("value"))).toEqual([
      "male",
      "female",
    ]);
    expect(checkboxes.map((item) => item.props("value"))).toEqual([
      "read",
      "sport",
    ]);
    expect(radios.map((item) => item.text())).toEqual(["男", "女"]);
    expect(checkboxes.map((item) => item.text())).toEqual(["阅读", "运动"]);
    const radioInputs = wrapper.findAll('input[type="radio"]');
    const checkboxInputs = wrapper.findAll('input[type="checkbox"]');
    expect(radioInputs.map((item) => item.element.checked)).toEqual([
      true,
      false,
    ]);
    expect(checkboxInputs.map((item) => item.element.checked)).toEqual([
      true,
      false,
    ]);
  });

  it("fieldNames 对 Radio / Checkbox 同样生效（含选中值回显）", async () => {
    const wrapper = mountFormPro({
      modelValue: { gender: "male", hobbies: ["read"] },
      items: [
        {
          prop: "gender",
          label: "性别",
          itemRender: {
            name: "ElRadioGroup",
            fieldNames: { label: "text", value: "code" },
            options: [
              { text: "男", code: "male" },
              { text: "女", code: "female" },
            ],
          },
        },
        {
          prop: "hobbies",
          label: "爱好",
          itemRender: {
            name: "ElCheckboxGroup",
            fieldNames: { label: "title", value: "id" },
            options: [
              { title: "阅读", id: "read" },
              { title: "运动", id: "sport" },
            ],
          },
        },
      ],
    });
    await flushPromises();
    const radios = wrapper.findAllComponents({ name: "ElRadio" });
    const checkboxes = wrapper.findAllComponents({ name: "ElCheckbox" });
    expect(radios.map((item) => item.props("value"))).toEqual(["male", "female"]);
    expect(radios.map((item) => item.text())).toEqual(["男", "女"]);
    expect(checkboxes.map((item) => item.props("value"))).toEqual(["read", "sport"]);
    expect(checkboxes.map((item) => item.text())).toEqual(["阅读", "运动"]);
    expect(
      wrapper.findAll('input[type="radio"]').map((item) => item.element.checked),
    ).toEqual([true, false]);
  });

  it("暴露 el-form 实例方法：validate / resetFields / clearValidate", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [],
    });
    await flushPromises();
    const vm = wrapper.vm;
    expect(typeof vm.validate).toBe("function");
    expect(typeof vm.resetFields).toBe("function");
    expect(typeof vm.clearValidate).toBe("function");
    expect(typeof vm.scrollToField).toBe("function");
    expect(vm.formRef).toBeTruthy();
  });

  it("autoFillDefaults：未声明的字段自动补全默认值，用户值优先", async () => {
    const wrapper = mountFormPro({
      modelValue: { name: "张三" }, // 仅声明有意义的默认值
      items: [
        { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        { prop: "enabled", label: "启用", itemRender: { name: "ElSwitch" } },
        { prop: "hobbies", label: "爱好", itemRender: { name: "ElCheckboxGroup" } },
        { prop: "level", label: "职级", itemRender: { name: "ElSelect" }, defaultValue: "p6" },
      ],
    });
    await flushPromises();
    const data = wrapper.vm.formData;
    // 用户提供的值保留
    expect(data.name).toBe("张三");
    // 未声明的字段按控件类型自动补全
    expect(data.enabled).toBe(false);
    expect(data.hobbies).toEqual([]);
    expect(data.level).toBe("p6"); // item.defaultValue
    // 补全后的值应回抛给父级（v-model 同步）
    expect(wrapper.emitted("update:modelValue")).toBeTruthy();
  });

  it("autoFillDefaults=false：不自动补全，行为与原先一致", async () => {
    const wrapper = mountFormPro({
      modelValue: { name: "张三" },
      autoFillDefaults: false,
      items: [
        { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
      ],
    });
    await flushPromises();
    expect(wrapper.vm.formData.name).toBe("张三");
    expect(wrapper.vm.formData.age).toBeUndefined();
  });

  // —— 静默补全机制（suppressEmit）：items 变化触发的「补默认值」不向父级回抛，
  //    避免 watch(formData) → 改 items → 补默认值 → 回抛 → 再触发 watch 的回环 ——
  describe("静默补全机制", () => {
    const baseItems = [
      { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
    ];
    const addAge = (items) => [
      ...items,
      { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
    ];

    it("items 动态新增字段：内部补默认值，但不向父级回抛", async () => {
      const wrapper = mountFormPro({ modelValue: { name: "张三" }, items: baseItems });
      await flushPromises();
      const before = (wrapper.emitted("update:modelValue") || []).length;
      await wrapper.setProps({ items: addAge(baseItems) });
      await flushPromises();
      expect(wrapper.vm.formData.age).toBe(""); // 内部已补
      expect((wrapper.emitted("update:modelValue") || []).length).toBe(before); // 未回抛
    });

    it("补默认值后用户真实编辑：仍正常回抛（suppressEmit 已复位，不影响正常同步）", async () => {
      const wrapper = mountFormPro({ modelValue: { name: "张三" }, items: baseItems });
      await flushPromises();
      await wrapper.setProps({ items: addAge(baseItems) }); // 触发静默补全
      await flushPromises();
      const before = (wrapper.emitted("update:modelValue") || []).length;
      // 模拟用户真实编辑 age
      wrapper.vm.formData.age = "28";
      await flushPromises();
      const after = (wrapper.emitted("update:modelValue") || []).length;
      expect(after).toBeGreaterThan(before); // 真实编辑必须回抛
    });

    it("一次新增多个字段：全部静默补全，仍不回抛", async () => {
      const wrapper = mountFormPro({ modelValue: { name: "张三" }, items: baseItems });
      await flushPromises();
      const before = (wrapper.emitted("update:modelValue") || []).length;
      await wrapper.setProps({
        items: [
          ...baseItems,
          { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
          { prop: "enabled", label: "启用", itemRender: { name: "ElSwitch" } },
          { prop: "hobbies", label: "爱好", itemRender: { name: "ElCheckboxGroup" } },
        ],
      });
      await flushPromises();
      expect(wrapper.vm.formData.age).toBe("");
      expect(wrapper.vm.formData.enabled).toBe(false);
      expect(wrapper.vm.formData.hobbies).toEqual([]);
      expect((wrapper.emitted("update:modelValue") || []).length).toBe(before);
    });

    it("autoFillDefaults=false：不补默认值（formData 中无新字段）", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "张三" },
        items: baseItems,
        autoFillDefaults: false,
      });
      await flushPromises();
      await wrapper.setProps({ items: addAge(baseItems) });
      await flushPromises();
      expect(wrapper.vm.formData.age).toBeUndefined();
    });

    it("hiddenValue 场景下补默认值同样不回抛", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "张三" },
        items: baseItems,
        hiddenValue: "",
      });
      await flushPromises();
      const before = (wrapper.emitted("update:modelValue") || []).length;
      await wrapper.setProps({ items: addAge(baseItems) });
      await flushPromises();
      expect(wrapper.vm.formData.age).toBe("");
      expect((wrapper.emitted("update:modelValue") || []).length).toBe(before);
    });
  });

  // 回归：hiddenValue + 字段显隐切换时，隐藏字段已输入的值不应丢失
  it("hiddenValue 设置时隐藏字段内部值不被重置（保留用户输入）", async () => {
    const formData = ref({ type: "company", company: "ACME" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" hidden-value="" :items="items" />`,
        data() {
          return {
            items: [
              {
                prop: "type",
                label: "类型",
                itemRender: {
                  name: "ElSelect",
                  options: [
                    { label: "企业", value: "company" },
                    { label: "个人", value: "personal" },
                  ],
                },
              },
              {
                prop: "company",
                label: "公司",
                visibleMethod: (d) => d.type === "company",
                itemRender: { name: "ElInput" },
              },
            ],
          };
        },
      },
      { global: globalConfig },
    );
    await flushPromises();
    const fp = wrapper.findComponent({ name: "FormPro" });
    expect(fp.vm.formData.company).toBe("ACME");
    // 切到 personal → company 隐藏
    formData.value.type = "personal";
    await flushPromises();
    expect(fp.vm.formData.company).toBe("ACME"); // 内部值保留，未被重置为 ""
    expect(formData.value.company).toBe(""); // 父级 v-model 中隐藏字段被改写为 ""
    // 切回 company → 值应仍在（内部原值恢复回抛）
    formData.value.type = "company";
    await flushPromises();
    expect(fp.vm.formData.company).toBe("ACME");
    expect(formData.value.company).toBe("ACME");
  });

  it("暴露 el-form 全部实例 API（含 getField / fields / setInitialValues）", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "1" },
      items: [{ prop: "a", label: "A" }],
    });
    await flushPromises();
    const vm = wrapper.vm;
    expect(typeof vm.getField).toBe("function");
    expect(typeof vm.setInitialValues).toBe("function");
    expect(vm.fields).toBeDefined();
    const ctx = vm.getField("a");
    expect(ctx).toBeTruthy();
    expect(ctx.prop).toBe("a");
    expect(() => vm.setInitialValues({ a: "init" })).not.toThrow();
  });

  it("暴露每个 el-form-item 完整实例：formItemRefs / getFormItem(prop)", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "" },
      items: [
        { prop: "a", label: "A", itemRender: { name: "ElInput" } },
        { prop: "b", label: "B", itemRender: { name: "ElInput" } },
      ],
    });
    await flushPromises();
    const vm = wrapper.vm;
    // 映射中应包含两个字段的实例
    expect(vm.formItemRefs.a).toBeTruthy();
    expect(vm.formItemRefs.b).toBeTruthy();
    // getFormItem 按 prop 取实例
    const itemA = vm.getFormItem("a");
    expect(itemA).toBe(vm.formItemRefs.a);
    // 实例应具备 el-form-item 的全部 expose
    expect(typeof itemA.clearValidate).toBe("function");
    expect(typeof itemA.resetField).toBe("function");
    expect(typeof itemA.setInitialValue).toBe("function");
    expect(typeof itemA.validate).toBe("function");
    expect(itemA.validateState).toBeDefined();
    expect(itemA.validateMessage).toBeDefined();
    // 不存在的 prop 返回 undefined
    expect(vm.getFormItem("not-exist")).toBeUndefined();
  });

  it("el-form 事件透传：validate 事件（含自定义事件）经 attrs 到达 el-form", async () => {
    const onValidate = vi.fn();
    const onCustom = vi.fn();
    const wrapper = mountFormPro({
      modelValue: { a: "" },
      items: [{ prop: "a", label: "A" }],
      onValidate,
      onCustom,
    });
    await flushPromises();
    const elForm = wrapper.findComponent({ name: "ElForm" });
    // 触发 el-form 的 validate 事件应冒泡到父级传入的监听器
    elForm.vm.$emit("validate", "a", true, "");
    expect(onValidate).toHaveBeenCalledWith("a", true, "");
    // 自定义事件同样经 attrs 透传
    elForm.vm.$emit("custom", "payload");
    expect(onCustom).toHaveBeenCalledWith("payload");
  });

  it("标题冒号 titleColon：表单级开启 + 项级覆盖", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "" },
      titleColon: true,
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B", titleColon: false },
      ],
    });
    await flushPromises();
    const labels = wrapper.findAll(".form-pro__title");
    expect(labels[0].text()).toContain(":");
    expect(labels[1].text()).not.toContain(":");
  });

  it("标题加粗 titleBold：font-weight 生效", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "" },
      items: [{ prop: "a", label: "A", titleBold: true }],
    });
    await flushPromises();
    const content = wrapper.find(".form-pro__title-content");
    expect(content.attributes("style")).toContain("font-weight: 700");
  });

  it("表单级 title-bold：统一加粗全部 label", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "" },
      titleBold: true,
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();
    const contents = wrapper.findAll(".form-pro__title-content");
    expect(contents.length).toBe(2);
    contents.forEach((c) =>
      expect(c.attributes("style")).toContain("font-weight: 700"),
    );
  });

  it("项级 titleBold 优先级高于表单级：false 可覆盖表单级 true，true 可覆盖表单级 false", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "", c: "", d: "" },
      titleBold: true,
      items: [
        { prop: "a", label: "A", titleBold: false }, // 项级覆盖 → 不加粗
        { prop: "b", label: "B", titleBold: true }, // 项级覆盖 → 加粗
        { prop: "c", label: "C" }, // 跟随表单级 → 加粗
        { prop: "d", label: "D" },
      ],
    });
    await flushPromises();
    const contents = wrapper.findAll(".form-pro__title-content");
    expect(contents.length).toBe(4);
    expect(contents[0].attributes("style") || "").not.toContain("font-weight: 700");
    expect(contents[1].attributes("style")).toContain("font-weight: 700");
    expect(contents[2].attributes("style")).toContain("font-weight: 700");

    // 反向：表单级 false，项级 true 仍生效
    const wrapper2 = mountFormPro({
      modelValue: { d: "" },
      titleBold: false,
      items: [{ prop: "d", label: "D", titleBold: true }],
    });
    await flushPromises();
    expect(
      wrapper2.find(".form-pro__title-content").attributes("style"),
    ).toContain("font-weight: 700");
  });

  it("标题溢出隐藏 titleOverflow：ellipsis 样式生效", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "" },
      items: [{ prop: "a", label: "A", titleOverflow: "ellipsis" }],
    });
    await flushPromises();
    const content = wrapper.find(".form-pro__title-content");
    const style = content.attributes("style") || "";
    expect(style).toContain("text-overflow: ellipsis");
    expect(style).toContain("white-space: nowrap");
  });

  it("标题前/后缀图标 titlePrefix / titleSuffix 渲染", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "" },
      items: [
        {
          prop: "a",
          label: "A",
          titlePrefix: ElementPlusIconsVue.InfoFilled,
          titleSuffix: ElementPlusIconsVue.Warning,
          titlePrefixTip: "提示信息",
        },
      ],
    });
    await flushPromises();
    expect(wrapper.find(".form-pro__title-prefix").exists()).toBe(true);
    expect(wrapper.find(".form-pro__title-suffix").exists()).toBe(true);
    expect(wrapper.findAll(".form-pro__title-icon").length).toBe(2);
  });

  it("标题提示有值时默认渲染 QuestionFilled，显式图标仍可覆盖", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { prop: "a", label: "A", titlePrefixTip: "前缀提示" },
        { prop: "b", label: "B", titleSuffixTip: "后缀提示" },
        { prop: "c", label: "C", titlePrefixTip: "", titleSuffixTip: "" },
        {
          prop: "d",
          label: "D",
          titlePrefix: ElementPlusIconsVue.InfoFilled,
          titlePrefixTip: "自定义图标",
        },
      ],
    });
    await flushPromises();
    expect(
      wrapper.findAllComponents(ElementPlusIconsVue.QuestionFilled).length,
    ).toBe(2);
    expect(wrapper.findAllComponents(ElementPlusIconsVue.InfoFilled).length).toBe(1);
    expect(wrapper.findAll(".form-pro__title-icon").length).toBe(3);
  });

  it("折叠表单 folding + collapseNode：默认收起，点击展开/收起切换", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "", b: "", c: "" },
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B", folding: true },
        { prop: "c", label: "C", folding: true },
        { collapseNode: true, span: 24 },
      ],
    });
    await flushPromises();
    // 默认收起：仅 A 可见
    let labels = wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
    expect(labels).toEqual(["A"]);
    const btn = wrapper.find(".form-pro__collapse-btn");
    expect(btn.exists()).toBe(true);
    expect(btn.text()).toContain("展开");
    // 点击展开
    await btn.trigger("click");
    await flushPromises();
    labels = wrapper.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
    expect(labels).toEqual(["A", "B", "C"]);
    expect(wrapper.find(".form-pro__collapse-btn").text()).toContain("收起");
  });

  it("分组不渲染多余的单组「展开/收起」按钮：折叠由标题区点击承载", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "分组1" },
        { prop: "a", label: "A" },
      ],
    });
    await flushPromises();
    // 单组「展开/收起」按钮已移除（点击标题区即可折叠，按钮多余）
    expect(wrapper.find(".form-pro__group-toggle").exists()).toBe(false);
    // 标题区仍可点击切换折叠
    const header = wrapper.find(".form-pro__group-header-main");
    expect(header.exists()).toBe(true);
    const body = wrapper.find(".form-pro__group-body");
    expect(body.classes()).not.toContain("is-collapsed");
    await header.trigger("click");
    await flushPromises();
    expect(body.classes()).toContain("is-collapsed");
  });

  it("分组 collapsible:false：不显示折叠按钮且恒展开（忽略 fold）", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "分组1", fold: true, collapsible: false },
        { prop: "a", label: "A" },
      ],
    });
    await flushPromises();
    expect(wrapper.find(".form-pro__group-toggle").exists()).toBe(false);
    expect(wrapper.find(".form-pro__group-header.is-static").exists()).toBe(true);
    // 恒展开：组内项仍渲染
    expect(wrapper.findAllComponents({ name: "ElFormItem" }).length).toBe(1);
  });

  it("分组标题 titleStyle：颜色/字号等自定义样式内联生效", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "样式分组",
          titleStyle: { color: "rgb(64, 158, 255)", fontSize: "15px" },
        },
        { prop: "a", label: "A" },
      ],
    });
    await flushPromises();
    const title = wrapper.find(".form-pro__group-title");
    expect(title.exists()).toBe(true);
    const style = title.attributes("style") || "";
    expect(style).toContain("color: rgb(64, 158, 255)");
    expect(style).toContain("font-size: 15px");
  });

  it("分组标题 titleBold：true → 700，false → 400，未设置 → 无内联字重（继承 CSS 600）", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "G-bold", titleBold: true },
        { prop: "a", label: "A" },
        { group: true, title: "G-normal", titleBold: false },
        { prop: "b", label: "B" },
        { group: true, title: "G-default" },
        { prop: "c", label: "C" },
      ],
    });
    await flushPromises();
    const titles = wrapper.findAll(".form-pro__group-title");
    expect(titles.length).toBe(3);
    expect(titles[0].attributes("style")).toContain("font-weight: 700");
    expect(titles[1].attributes("style")).toContain("font-weight: 400");
    // 未设置 titleBold：无内联 font-weight（继承 CSS 默认 600）
    expect(titles[2].attributes("style") || "").not.toContain("font-weight");
  });

  it("占位项：空对象 {} 渲染为空 el-col（无 ElFormItem），占据默认 span；{ span } 指定宽度", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      columns: 3, // 默认 span = 8
      items: [
        { prop: "a", label: "A" },
        {}, // 占位：占一个默认 span(8)
        { prop: "b", label: "B" },
        { span: 16 }, // 占位：指定宽度 16
        { prop: "c", label: "C" },
      ],
    });
    await flushPromises();
    // 字段项正常渲染（占位项不产生 ElFormItem）
    const labels = wrapper
      .findAllComponents({ name: "ElFormItem" })
      .map((i) => i.props("label"));
    expect(labels).toEqual(["A", "B", "C"]);
    // el-col 共 5 个：3 字段 + 2 占位；占位 col 内部为空
    const cols = wrapper.findAllComponents({ name: "ElCol" });
    expect(cols.length).toBe(5);
    expect(cols.map((c) => c.props("span"))).toEqual([8, 8, 8, 16, 8]);
    expect(cols[1].findComponent({ name: "ElFormItem" }).exists()).toBe(false);
    expect(cols[3].findComponent({ name: "ElFormItem" }).exists()).toBe(false);
  });

  it("暴露分组动态折叠方法：toggleGroup / collapseAllGroups / expandAllGroups / setGroupCollapsed", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "G1" },
        { prop: "a", label: "A" },
        { group: true, title: "G2" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();
    const vm = wrapper.vm;
    const bodies = () => wrapper.findAll(".form-pro__group-body");
    const collapsedCount = () =>
      bodies().filter((b) => b.classes().includes("is-collapsed")).length;
    expect(typeof vm.toggleGroup).toBe("function");
    expect(typeof vm.setGroupCollapsed).toBe("function");
    expect(typeof vm.setGroupsCollapsed).toBe("function");
    expect(typeof vm.collapseAllGroups).toBe("function");
    expect(typeof vm.expandAllGroups).toBe("function");
    // 默认都展开 → 0 个折叠
    expect(collapsedCount()).toBe(0);
    // 收起全部
    vm.collapseAllGroups();
    await flushPromises();
    expect(collapsedCount()).toBe(2);
    // 展开全部
    vm.expandAllGroups();
    await flushPromises();
    expect(collapsedCount()).toBe(0);
    // 折叠单个分组
    vm.setGroupCollapsed("G1", true);
    await flushPromises();
    expect(collapsedCount()).toBe(1);
    expect(bodies()[0].classes()).toContain("is-collapsed");
    // 切换 G1 → 展开
    vm.toggleGroup("G1");
    await flushPromises();
    expect(collapsedCount()).toBe(0);
    // 批量折叠多个
    vm.setGroupsCollapsed(["G1", "G2"], true);
    await flushPromises();
    expect(collapsedCount()).toBe(2);
  });

  it("分组全折叠/展开：toggleAllGroups 切换所有分组，allGroupsCollapsed 同步", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "G1" },
        { prop: "a", label: "A" },
        { group: true, title: "G2" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();
    const collapsedCount = () =>
      wrapper
        .findAll(".form-pro__group-body")
        .filter((b) => b.classes().includes("is-collapsed")).length;
    expect(collapsedCount()).toBe(0);
    expect(wrapper.vm.allGroupsCollapsed).toBe(false);
    // 调用一次 → 全部折叠
    wrapper.vm.toggleAllGroups();
    await flushPromises();
    expect(collapsedCount()).toBe(2);
    expect(wrapper.vm.allGroupsCollapsed).toBe(true);
    // 再调用一次 → 全部展开
    wrapper.vm.toggleAllGroups();
    await flushPromises();
    expect(collapsedCount()).toBe(0);
    expect(wrapper.vm.allGroupsCollapsed).toBe(false);
  });

  it("分组标题扩展区 render：在标题之后渲染 JSX 内容", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "" },
      items: [
        {
          group: true,
          title: "G1",
          render: (ctx, h) => h("span", { class: "group-tip-render" }, "提示信息"),
        },
        { prop: "a", label: "A" },
      ],
    });
    await flushPromises();
    const extra = wrapper.find(".form-pro__group-header-extra");
    expect(extra.exists()).toBe(true);
    expect(extra.text()).toContain("提示信息");
    // 扩展区位于标题区之后（DOM 顺序）
    const header = wrapper.find(".form-pro__group-header");
    const children = [...header.element.children].map((el) => el.className);
    const mainIdx = children.findIndex((c) => c.includes("form-pro__group-header-main"));
    const extraIdx = children.findIndex((c) => c.includes("form-pro__group-header-extra"));
    expect(mainIdx).toBeGreaterThanOrEqual(0);
    expect(extraIdx).toBeGreaterThan(mainIdx);
  });

  it("分组标题扩展区 slot：用具名插槽渲染内容，且点击不触发分组折叠", async () => {
    const wrapper = mountFormPro(
      {
        modelValue: {},
        items: [
          { group: true, title: "G1", fold: true, slot: "g1Tip" },
          { prop: "a", label: "A" },
        ],
      },
      {
        slots: {
          g1Tip: () => h("span", { class: "group-tip-slot" }, "插槽提示"),
        },
      },
    );
    await flushPromises();
    const body = () => wrapper.find(".form-pro__group-body");
    // 默认折叠 → body 带 is-collapsed
    expect(body().classes()).toContain("is-collapsed");
    const extra = wrapper.find(".form-pro__group-header-extra");
    expect(extra.exists()).toBe(true);
    expect(extra.text()).toContain("插槽提示");
    // 点击扩展区不应触发分组折叠（仍为折叠态）
    await extra.trigger("click");
    await flushPromises();
    expect(body().classes()).toContain("is-collapsed");
    // 点击标题区才展开
    await wrapper.find(".form-pro__group-header-main").trigger("click");
    await flushPromises();
    expect(body().classes()).not.toContain("is-collapsed");
    expect(wrapper.findAllComponents({ name: "ElFormItem" }).length).toBe(1);
  });

  it("hiddenValue：v-model 回抛将 visible/visibleMethod 隐藏字段值改写为指定值", async () => {
    const formData = ref({ a: "1", b: "2", c: "3" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" hidden-value="" :items="[
          { prop: 'a', label: 'A', itemRender: { name: 'ElInput' } },
          { prop: 'b', label: 'B', visible: false },
          { prop: 'c', label: 'C', visibleMethod: (d) => d.a === 'show' }
        ]" />`,
      },
      { global: globalConfig },
    );
    await flushPromises();
    // b（visible:false）与 c（a≠show → 隐藏）的值应被改写为 ""
    expect(formData.value.b).toBe("");
    expect(formData.value.c).toBe("");
    expect(formData.value.a).toBe("1");
  });

  it("hiddenValue：onlyRequired 隐藏的字段值不受影响（保留）", async () => {
    const formData = ref({ a: "1", b: "2" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" hidden-value="" :only-required="true" :items="[
          { prop: 'a', label: 'A', rules: [{ required: true }] },
          { prop: 'b', label: 'B' }
        ]" />`,
      },
      { global: globalConfig },
    );
    await flushPromises();
    // b 因 onlyRequired 被隐藏，但其值应保留（hiddenValue 不涉及 onlyRequired）
    expect(formData.value.b).toBe("2");
    expect(formData.value.a).toBe("1");
  });

  it("hiddenValue：item.hiddenValue 项级覆盖表单级（优先级更高）", async () => {
    const formData = ref({ a: "1", b: "2", c: "3", d: "4" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" hidden-value="" :items="[
          { prop: 'a', label: 'A', itemRender: { name: 'ElInput' } },
          { prop: 'b', label: 'B', visible: false },
          { prop: 'c', label: 'C', visible: false, hiddenValue: null },
          { prop: 'd', label: 'D', visible: false, hiddenValue: 0 }
        ]" />`,
      },
      { global: globalConfig },
    );
    await flushPromises();
    // b 跟随表单级改写为 ""；c 按项级改写为 null；d 按项级改写为 0
    expect(formData.value.b).toBe("");
    expect(formData.value.c).toBe(null);
    expect(formData.value.d).toBe(0);
    expect(formData.value.a).toBe("1");
  });

  it("hiddenValue：表单级为 0 时隐藏字段提交值改写为 0（假值不误判为未设置）", async () => {
    const formData = ref({ a: "1", b: "2" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" :hidden-value="0" :items="[
          { prop: 'a', label: 'A', itemRender: { name: 'ElInput' } },
          { prop: 'b', label: 'B', visible: false }
        ]" />`,
      },
      { global: globalConfig },
    );
    await flushPromises();
    expect(formData.value.b).toBe(0); // v-model 提交视图
    const fp = wrapper.findComponent({ name: "FormPro" });
    expect(fp.vm.getSubmitData()).toEqual({ a: "1", b: 0 }); // getSubmitData 提交数据
    expect(fp.vm.formData.b).toBe("2"); // 内部保留原始输入
  });

  it("mutableModel + hiddenValue：隐藏字段值在父级 reactive 对象中原地改写", async () => {
    const formData = reactive({ a: "1", b: "2" });
    const wrapper = mountFormPro({
      modelValue: formData,
      mutableModel: true,
      hiddenValue: "",
      items: [
        { prop: "a", label: "A", itemRender: { name: "ElInput" } },
        { prop: "b", label: "B", visible: false },
      ],
    });
    await flushPromises();
    // hiddenValueOverrides 初始化回抛走 pushModelValue 原地路径：b 被改写为 ""、a 保留
    expect(formData.b).toBe("");
    expect(formData.a).toBe("1");
    expect(wrapper.emitted("update:modelValue")).toBeFalsy();
  });
});

describe("FormPro modelModifiers（v-model 修饰符）", () => {
  it("trim：回写时去除首尾空白", async () => {
    const formData = ref({ name: "" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" :items="[
          { prop: 'name', label: '名称', modelModifiers: { trim: true }, itemRender: { name: 'ElInput' } }
        ]" />`,
      },
      { global: globalConfig },
    );
    await wrapper.find("input").setValue("  张三  ");
    await flushPromises();
    expect(formData.value.name).toBe("张三");
  });

  it("number：可解析转数字，不可解析保留原字符串（looseToNumber 语义）", async () => {
    const formData = ref({ price: "" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" :items="[
          { prop: 'price', label: '价格', modelModifiers: { number: true }, itemRender: { name: 'ElInput' } }
        ]" />`,
      },
      { global: globalConfig },
    );
    await wrapper.find("input").setValue("12.5");
    await flushPromises();
    expect(formData.value.price).toBe(12.5);
    await wrapper.find("input").setValue("abc");
    await flushPromises();
    expect(formData.value.price).toBe("abc");
  });

  it("trim + number 组合：先 trim 再转数字", async () => {
    const formData = ref({ age: "" });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" :items="[
          { prop: 'age', label: '年龄', modelModifiers: { trim: true, number: true }, itemRender: { name: 'ElInput' } }
        ]" />`,
      },
      { global: globalConfig },
    );
    await wrapper.find("input").setValue("  42  ");
    await flushPromises();
    expect(formData.value.age).toBe(42);
  });

  it("未配置修饰符的字段原样回写；非字符串值直接透传", async () => {
    const formData = ref({ name: "", count: 0 });
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData }),
        template: `<FormPro v-model="formData" :items="[
          { prop: 'name', label: '名称', itemRender: { name: 'ElInput' } },
          { prop: 'count', label: '数量', modelModifiers: { trim: true }, itemRender: { name: 'ElInputNumber' } }
        ]" />`,
      },
      { global: globalConfig },
    );
    // 无修饰符：保留空格
    await wrapper.find("input").setValue("  张三  ");
    await flushPromises();
    expect(formData.value.name).toBe("  张三  ");
    // 数字控件 emit 的是 number，trim 不影响非字符串
    wrapper.findComponent({ name: "ElInputNumber" }).vm.$emit("update:modelValue", 7);
    await flushPromises();
    expect(formData.value.count).toBe(7);
  });
});

describe("FormPro 配置式表单", () => {
  it("getSubmitData：暴露方法返回已改写隐藏值的提交数据", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "1", b: "2" },
      hiddenValue: "",
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B", visible: false },
      ],
    });
    await flushPromises();
    const vm = wrapper.vm;
    expect(typeof vm.getSubmitData).toBe("function");
    const submit = vm.getSubmitData();
    expect(submit).toEqual({ a: "1", b: "" });
    // 内部 formData 仍保留 b 原值（渲染层数据完整，仅提交视图改写）
    expect(vm.formData.b).toBe("2");
  });

  it("hiddenValue 未设置时：getSubmitData 与 v-model 均保留隐藏字段原值", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "1", b: "2" },
      items: [
        { prop: "a", label: "A" },
        { prop: "b", label: "B", visible: false },
      ],
    });
    await flushPromises();
    expect(wrapper.vm.getSubmitData()).toEqual({ a: "1", b: "2" });
  });

  it("toFormData：默认取提交数据，文件字段以二进制 append", async () => {
    const file = new File(["x"], "a.txt", { type: "text/plain" });
    const wrapper = mountFormPro({
      modelValue: { name: "张三", hidden: "x", attachments: [] },
      hiddenValue: "",
      items: [
        { prop: "name", label: "名称" },
        { prop: "hidden", label: "隐藏", visible: false },
        {
          prop: "attachments",
          label: "附件",
          itemRender: {
            name: "UploadPro",
            props: { listType: "text", autoUpload: false },
          },
        },
      ],
    });
    await flushPromises();
    const vm = wrapper.vm;
    // 走上传字段代理入队（等价的编程式选文件），模拟「页面上的待上传文件」
    vm.handleStart("attachments", file);
    await flushPromises();

    const fd = vm.toFormData();
    expect(fd).toBeInstanceOf(FormData);
    expect(fd.get("name")).toBe("张三");
    // hiddenValue 生效：隐藏字段以改写值 "" 进入 FormData
    expect(fd.get("hidden")).toBe("");
    const got = fd.get("attachments");
    expect(got).toBeInstanceOf(File);
    expect(got.name).toBe("a.txt");
    expect(got.size).toBe(1);

    // 显式传对象 + 数组格式选项
    const fd2 = vm.toFormData(
      { a: 1, b: [1, 2], empty: [] },
      { arrayFormat: "bracket" },
    );
    expect(fd2.get("a")).toBe("1");
    expect(fd2.getAll("b[]")).toEqual(["1", "2"]);
    expect(fd2.has("empty[]")).toBe(false);
  });

  // —— 上传实例 API（UploadPro 实例经 FormPro 按字段暴露）——
  // 覆盖：uploadRefs / getUpload / 代理方法（handleStart / pasteImages / getRawFiles /
  // submit / clearFiles / handleRemove / getRemovedFiles）的字段隔离与隐藏清理
  describe("上传实例 API（按字段）", () => {
    const uploadItems = (visible = {}) => [
      {
        prop: "attachments",
        label: "附件",
        visible: visible.attachments !== false,
        itemRender: {
          name: "UploadPro",
          props: { listType: "text", autoUpload: false },
        },
      },
      {
        prop: "photos",
        label: "照片",
        visible: visible.photos !== false,
        itemRender: {
          name: "UploadPro",
          props: { listType: "picture-card", autoUpload: false },
        },
      },
      { prop: "name", label: "名称", itemRender: { name: "ElInput" } },
    ];

    it("register-upload-ref：子组件仅上报实例，父组件负责登记和卸载清理", async () => {
      const wrapper = mountFormPro({
        modelValue: { attachments: [] },
        items: uploadItems({ photos: false }),
      });
      await flushPromises();
      const block = wrapper.findComponent(FormBlock);
      expect(block.exists()).toBe(true);
      // FormBlock 不再接收可变的 uploadRefs 映射，只通过事件上报实例
      expect(block.props("uploadRefs")).toBeUndefined();
      const events = () => block.emitted("register-upload-ref") || [];
      expect(
        events().some(([prop, instance]) => prop === "attachments" && instance),
      ).toBe(true);
      expect(events().every(([prop]) => prop === "attachments")).toBe(true);
      expect(wrapper.vm.getUpload("attachments")).toBeTruthy();

      const eventCount = events().length;
      await wrapper.setProps({
        items: uploadItems({ attachments: false, photos: false }),
      });
      await flushPromises();
      // 字段卸载时必须由函数 ref 上报 null，驱动父级删除对应实例
      expect(events().slice(eventCount)).toContainEqual(["attachments", null]);
      expect(wrapper.vm.getUpload("attachments")).toBeUndefined();
      expect(wrapper.vm.uploadRefs).not.toHaveProperty("attachments");
    });

    it("uploadRefs / getUpload：按字段取实例；非上传、未渲染字段为 undefined，隐藏后清空", async () => {
      const wrapper = mountFormPro({
        modelValue: { attachments: [], photos: [] },
        items: uploadItems(),
      });
      await flushPromises();
      const vm = wrapper.vm;

      const attachments = vm.getUpload("attachments");
      const photos = vm.getUpload("photos");
      expect(attachments).toBeTruthy();
      expect(photos).toBeTruthy();
      expect(attachments).not.toBe(photos);
      expect(typeof attachments.getRawFiles).toBe("function");
      // uploadRefs 只记录内置 UploadPro 字段
      expect(Object.keys(vm.uploadRefs).sort()).toEqual(["attachments", "photos"]);
      expect(vm.getUpload("name")).toBeUndefined();
      expect(vm.getUpload("missing")).toBeUndefined();

      // 隐藏字段：实例被卸载，代理方法静默降级
      await wrapper.setProps({
        items: uploadItems({ photos: false }),
      });
      await flushPromises();
      expect(vm.getUpload("photos")).toBeUndefined();
      expect(Object.keys(vm.uploadRefs)).toEqual(["attachments"]);
      expect(vm.getRawFiles("photos")).toEqual([]);
      expect(vm.getRemovedFiles("photos")).toEqual([]);
      expect(vm.submit("photos")).toBeUndefined();
      expect(vm.clearFiles("photos")).toBeUndefined();
      expect(vm.pasteImages("photos", [])).toBeUndefined();

      // 恢复显示后重新回填
      await wrapper.setProps({ items: uploadItems() });
      await flushPromises();
      expect(vm.getUpload("photos")).toBeTruthy();
      // 多实例同时存在
      expect(Object.keys(vm.uploadRefs).sort()).toEqual(["attachments", "photos"]);
    });

    it("handleStart / pasteImages / getRawFiles / clearFiles：多字段互不串数据", async () => {
      const wrapper = mountFormPro({
        modelValue: { attachments: [], photos: [] },
        items: uploadItems(),
      });
      await flushPromises();
      const vm = wrapper.vm;

      const doc = new File(["doc"], "a.txt", { type: "text/plain" });
      vm.handleStart("attachments", doc);
      await flushPromises();
      let raws = vm.getRawFiles("attachments");
      expect(raws).toHaveLength(1);
      expect(raws[0].name).toBe("a.txt");
      // 绑定值保留原始 File 引用（延迟上传取 raw 用）
      expect(raws[0].raw).toBe(doc);
      expect(vm.getRawFiles("photos")).toEqual([]);

      const png = new File(["img"], "b.png", { type: "image/png" });
      vm.pasteImages("photos", [png]);
      await flushPromises();
      expect(vm.getRawFiles("photos")).toHaveLength(1);
      expect(vm.getRawFiles("photos")[0].raw).toBe(png);

      // 清空只影响指定字段
      vm.clearFiles("attachments");
      await flushPromises();
      expect(vm.getRawFiles("attachments")).toEqual([]);
      expect(vm.getRawFiles("photos")).toHaveLength(1);
      // v-model 同步（FormPro 对外抛出）
      expect(wrapper.emitted("update:modelValue")).toBeTruthy();
    });

    it("submit：autoUpload=false 时由字段代理手动提交，并走传入的 httpRequest", async () => {
      const httpRequest = vi.fn((options) => {
        options.onSuccess?.({ url: "https://example.com/uploaded.txt" });
        return { abort: vi.fn() };
      });
      const wrapper = mountFormPro({
        modelValue: { attachments: [] },
        items: [
          {
            prop: "attachments",
            label: "附件",
            itemRender: {
              name: "UploadPro",
              props: { listType: "text", autoUpload: false, httpRequest },
            },
          },
        ],
      });
      await flushPromises();
      const vm = wrapper.vm;

      vm.handleStart(
        "attachments",
        new File(["x"], "x.txt", { type: "text/plain" }),
      );
      await flushPromises();
      // 未提交前不入上传队列
      expect(httpRequest).not.toHaveBeenCalled();
      expect(vm.getRawFiles("attachments")).toHaveLength(1);

      vm.submit("attachments");
      await flushPromises();
      expect(httpRequest).toHaveBeenCalledTimes(1);
      // abort 对不存在 / 未上传的文件安全无副作用
      expect(() => vm.abort("attachments")).not.toThrow();
      expect(() => vm.abort("attachments", { uid: -1 })).not.toThrow();
    });

    it("handleRemove / getRemovedFiles：按字段归档，移除后列表同步", async () => {
      const wrapper = mountFormPro({
        modelValue: { attachments: [], photos: [] },
        items: uploadItems(),
      });
      await flushPromises();
      const vm = wrapper.vm;
      const raw = new File(["x"], "remove-me.txt", { type: "text/plain" });
      vm.handleStart("attachments", raw);
      await flushPromises();
      expect(vm.getRawFiles("attachments")).toHaveLength(1);

      vm.handleRemove("attachments", raw);
      await flushPromises();
      expect(vm.getRawFiles("attachments")).toEqual([]);
      const removed = vm.getRemovedFiles("attachments");
      expect(removed).toHaveLength(1);
      expect(removed[0].name).toBe("remove-me.txt");
      expect(removed[0].raw).toBe(raw);
      // 归档按字段隔离
      expect(vm.getRemovedFiles("photos")).toEqual([]);
      expect(vm.getRemovedFiles("attachments", "name", true)).toEqual([
        "remove-me.txt",
      ]);
    });
  });

  // —— 边框表格样式（border）——
  // 修复背景：border 模式下 el-form 根节点追加 .form-pro--border 类，
  // 全部边框/单元格样式（含「错误提示不被裁切」的流式占位样式）均限定在该类作用域内。
  describe("边框表格样式 border", () => {
    it("默认（border=false）不渲染 .form-pro--border 根类", async () => {
      const wrapper = mountFormPro({
        modelValue: { a: "" },
        items: [{ prop: "a", label: "A" }],
      });
      await flushPromises();
      expect(wrapper.find(".form-pro--border").exists()).toBe(false);
    });

    it("border=true：el-form 根节点带 .form-pro--border 类", async () => {
      const wrapper = mountFormPro({
        modelValue: { a: "" },
        border: true,
        items: [{ prop: "a", label: "A" }],
      });
      await flushPromises();
      const elForm = wrapper.findComponent({ name: "ElForm" });
      expect(elForm.classes()).toContain("form-pro--border");
      // 切换为 false → 类移除（向后兼容，恢复原外观）
      await wrapper.setProps({ border: false });
      await flushPromises();
      expect(wrapper.find(".form-pro--border").exists()).toBe(false);
    });

    it("border 不泄漏到内部 el-form（已被 OWN_PROPS 剥离）", async () => {
      const wrapper = mountFormPro({
        modelValue: { a: "" },
        border: true,
        items: [{ prop: "a", label: "A" }],
      });
      await flushPromises();
      const elForm = wrapper.findComponent({ name: "ElForm" });
      // el-form 自身无 border 属性，避免被当作未知属性透传
      expect(elForm.props("border")).toBeUndefined();
    });

    it("边框模式下校验失败：错误提示仍完整渲染（回归：提示不被裁切/丢失）", async () => {
      // 说明：Element Plus 的字段校验在当前 jsdom 环境下状态会卡在 validating、
      // 不渲染 .el-form-item__error（裸 ElForm 亦如此，与 FormPro 无关），
      // 且组件 <style scoped> 不会注入 document.styleSheets。
      // 因此「错误提示不被裁切」的修复以「源码契约 + 结构契约」两层守护：
      //   ① 源码契约（本用例）：修复样式必须存在于 index.vue 的 .form-pro--border 作用域内；
      //   ② 结构契约（见下用例）：border 根类存在，确保该作用域样式确实命中渲染树。
      const { readFileSync } = await import("node:fs");
      const { resolve } = await import("node:path");
      const src = readFileSync(
        resolve(process.cwd(), "src/components/formPro/index.vue"),
        "utf-8",
      );
      // 修复核心：错误提示由绝对定位（溢出单元格被裁切）改为单元格内流式占位
      expect(src).toMatch(/\.form-pro--border[\s\S]*?\.el-form-item__error[\s\S]*?position:\s*relative/);
      // 填写提示 tip 同步改为流式占位，避免同样被裁切
      expect(src).toMatch(/\.form-pro--border[\s\S]*?\.form-pro__field-tip[\s\S]*?position:\s*relative/);
      // 容器 overflow:hidden（圆角裁剪）仍保留——修复是「让提示在单元格内占位」而非移除裁剪
      expect(src).toMatch(/\.form-pro--border[\s\S]*?overflow:\s*hidden/);
    });

    it("边框模式结构契约：根类 + 单元格内容区存在，作用域样式可命中渲染树", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        border: true,
        items: [
          { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      // 根类存在 → .form-pro--border 作用域样式生效
      expect(wrapper.find(".form-pro--border").exists()).toBe(true);
      // 表单项内容区存在 → 错误/提示占位样式的命中目标在渲染树中
      const content = wrapper.find(".el-form-item__content");
      expect(content.exists()).toBe(true);
      // 内容区从属于带边框根类（样式作用域命中链成立）
      expect(wrapper.find(".form-pro--border").element.contains(content.element)).toBe(true);
    });

    it("边框模式下 tip 填写提示仍渲染（同属单元格内占位，回归守护）", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        border: true,
        alwaysShowTip: true,
        items: [
          {
            prop: "name",
            label: "姓名",
            tip: "请输入真实姓名",
            itemRender: { name: "ElInput" },
          },
        ],
      });
      await flushPromises();
      const tip = wrapper.find(".form-pro__field-tip");
      expect(tip.exists()).toBe(true);
      expect(tip.text()).toContain("请输入真实姓名");
    });
  });

  // ===================== 填写提示 tip：按需显示与触发范围 =====================
    it("默认不显示；仅控件根节点点击/聚焦触发，label、前后缀、内容区空白不触发，且同字段只上报一次", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", price: "" },
        items: [
          {
            prop: "name",
            label: "姓名",
            tip: "姓名提示",
            itemRender: { name: "ElInput" },
          },
          {
            prop: "price",
            label: "价格",
            tip: "价格提示",
            prefix: "￥",
            suffix: "元",
            itemRender: { name: "ElInput" },
          },
          {
            prop: "plain",
            label: "无提示",
            itemRender: { name: "ElInput" },
          },
        ],
      });
      await flushPromises();
      expect(wrapper.findAll(".form-pro__field-tip")).toHaveLength(0);
      expect(
        wrapper
          .findAll("[data-form-pro-tip-prop]")
          .map((item) => item.attributes("data-form-pro-tip-prop")),
      ).toEqual(["name", "price"]);

      const nameItem = tipItem(wrapper, "name");
      const priceItem = tipItem(wrapper, "price");
      await nameItem.find(".el-form-item__label").trigger("pointerdown");
      await nameItem.find(".el-form-item__content").trigger("pointerdown");
      await priceItem.find(".form-pro__field-prefix").trigger("pointerdown");
      await priceItem.find(".form-pro__field-suffix").trigger("pointerdown");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      expect(hasTip(wrapper, "price")).toBe(false);

      const block = wrapper.findComponent(FormBlock);
      const nameInput = nameItem.find("input");
      await nameInput.trigger("pointerdown");
      await nextTick();
      expect(hasTip(wrapper, "name")).toBe(true);
      expect(block.emitted("reveal-tip")).toEqual([["name"]]);

      // 同字段后续再点击、聚焦，不重复 emit；失焦不隐藏。
      await nameInput.trigger("pointerdown");
      await nameInput.trigger("focusin");
      await nameInput.trigger("focusout");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      expect(block.emitted("reveal-tip")).toHaveLength(1);

      await priceItem.find(".form-pro__field-control input").trigger("pointerdown");
      await flushPromises();
      expect(hasTip(wrapper, "price")).toBe(true);
      expect(block.emitted("reveal-tip")).toEqual([["name"], ["price"]]);
      wrapper.unmount();
    });

    it("统一覆盖单选、复选、日期、下拉、自定义 render 与插槽控件", async () => {
      const wrapper = mountFormPro(
        {
          modelValue: { gender: "", hobbies: [], birthday: "", city: "" },
          items: [
            {
              prop: "gender",
              label: "性别",
              tip: "单选提示",
              itemRender: { name: "ElRadioGroup", options: ["男", "女"] },
            },
            {
              prop: "hobbies",
              label: "爱好",
              tip: "复选提示",
              itemRender: { name: "ElCheckboxGroup", options: ["阅读", "运动"] },
            },
            {
              prop: "birthday",
              label: "生日",
              tip: "日期提示",
              itemRender: { name: "ElDatePicker", props: { type: "date" } },
            },
            {
              prop: "city",
              label: "城市",
              tip: "下拉提示",
              itemRender: {
                name: "ElSelect",
                options: [{ label: "广州", value: "gz" }],
              },
            },
            {
              prop: "custom",
              label: "自定义",
              tip: "自定义提示",
              render: (ctx, h) =>
                h("button", { type: "button", class: "custom-tip-control" }, "自定义"),
            },
            { prop: "slotField", label: "插槽", tip: "插槽提示", slot: "tipSlot" },
          ],
        },
        {
          slots: {
            tipSlot: () => h("textarea", { class: "slot-tip-control" }),
          },
        },
      );
      await flushPromises();
      expect(wrapper.findAll(".form-pro__field-tip")).toHaveLength(0);

      // 键盘聚焦链路：原生 radio 的 focusin 冒泡到行级代理。
      await tipItem(wrapper, "gender")
        .find('input[type="radio"]')
        .trigger("focusin");
      await flushPromises();
      expect(hasTip(wrapper, "gender")).toBe(true);

      // 点击链路：各复合控件的根节点/内部可点击节点均可。
      await tipItem(wrapper, "hobbies").find(".el-checkbox").trigger("pointerdown");
      await tipItem(wrapper, "city").find(".el-select").trigger("pointerdown");
      await tipItem(wrapper, "custom").find(".custom-tip-control").trigger("pointerdown");
      await flushPromises();
      expect(hasTip(wrapper, "hobbies")).toBe(true);
      expect(hasTip(wrapper, "city")).toBe(true);
      expect(hasTip(wrapper, "custom")).toBe(true);

      await tipItem(wrapper, "birthday").find("input").trigger("focusin");
      await tipItem(wrapper, "slotField")
        .find(".slot-tip-control")
        .trigger("focusin");
      await flushPromises();
      expect(hasTip(wrapper, "birthday")).toBe(true);
      expect(hasTip(wrapper, "slotField")).toBe(true);
      wrapper.unmount();
    });

    it("alwaysShowTip 默认 false；开启后全部显示，关闭后仅保留已触发字段", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", gender: "" },
        items: [
          { prop: "name", label: "姓名", tip: "姓名提示", itemRender: { name: "ElInput" } },
          { prop: "gender", label: "性别", tip: "性别提示", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      expect(wrapper.props("alwaysShowTip")).toBe(false);
      expect(wrapper.findAll(".form-pro__field-tip")).toHaveLength(0);

      await tipItem(wrapper, "name").find("input").trigger("focusin");
      await wrapper.setProps({ alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      expect(hasTip(wrapper, "gender")).toBe(true);

      await wrapper.setProps({ alwaysShowTip: false });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      expect(hasTip(wrapper, "gender")).toBe(false);
      wrapper.unmount();
    });

    it("配置项 alwaysShowTip 优先于表单级：单项 true/false 双向覆盖，嵌套分组同样生效", async () => {
      const wrapper = mountFormPro({
        modelValue: {
          forcedOn: "",
          inherited: "",
          forcedOff: "",
          nullable: "",
          nestedForcedOn: "",
          nestedInherited: "",
        },
        items: [
          {
            prop: "forcedOn",
            label: "强制显示",
            tip: "强制显示提示",
            alwaysShowTip: true,
            itemRender: { name: "ElInput" },
          },
          {
            prop: "inherited",
            label: "继承表单级",
            tip: "继承提示",
            itemRender: { name: "ElInput" },
          },
          {
            prop: "forcedOff",
            label: "强制按需显示",
            tip: "强制按需提示",
            alwaysShowTip: false,
            itemRender: { name: "ElInput" },
          },
          {
            prop: "nullable",
            label: "空值继承",
            tip: "空值继承提示",
            alwaysShowTip: null,
            itemRender: { name: "ElInput" },
          },
          {
            group: true,
            title: "嵌套分组",
            children: [
              {
                prop: "nestedForcedOn",
                label: "嵌套强制显示",
                tip: "嵌套强制显示提示",
                alwaysShowTip: true,
                itemRender: { name: "ElInput" },
              },
              {
                prop: "nestedInherited",
                label: "嵌套继承",
                tip: "嵌套继承提示",
                itemRender: { name: "ElInput" },
              },
            ],
          },
        ],
      });
      await flushPromises();
      // 表单级 false：项级 true 强制显示，false / 继承项保持按需显示。
      expect(hasTip(wrapper, "forcedOn")).toBe(true);
      expect(hasTip(wrapper, "nestedForcedOn")).toBe(true);
      expect(hasTip(wrapper, "inherited")).toBe(false);
      expect(hasTip(wrapper, "forcedOff")).toBe(false);
      expect(hasTip(wrapper, "nullable")).toBe(false);
      expect(hasTip(wrapper, "nestedInherited")).toBe(false);

      // 表单级 true：项级 false 仍强制按需显示，其余继承项恢复始终显示。
      await wrapper.setProps({ alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "forcedOn")).toBe(true);
      expect(hasTip(wrapper, "inherited")).toBe(true);
      expect(hasTip(wrapper, "forcedOff")).toBe(false);
      expect(hasTip(wrapper, "nullable")).toBe(true);
      expect(hasTip(wrapper, "nestedForcedOn")).toBe(true);
      expect(hasTip(wrapper, "nestedInherited")).toBe(true);

      // 项级 false 的字段聚焦后按需显示；切回表单级 false 后已触发字段保持显示。
      await tipItem(wrapper, "forcedOff").find("input").trigger("focusin");
      await wrapper.setProps({ alwaysShowTip: false });
      await flushPromises();
      expect(hasTip(wrapper, "forcedOn")).toBe(true);
      expect(hasTip(wrapper, "nestedForcedOn")).toBe(true);
      expect(hasTip(wrapper, "forcedOff")).toBe(true);
      expect(hasTip(wrapper, "inherited")).toBe(false);
      expect(hasTip(wrapper, "nullable")).toBe(false);
      expect(hasTip(wrapper, "nestedInherited")).toBe(false);
      wrapper.unmount();
    });

    it("运行时 updateItems 修改配置项 alwaysShowTip 立即生效并覆盖表单级", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", age: "" },
        items: [
          { prop: "name", label: "姓名", tip: "姓名提示", alwaysShowTip: true, itemRender: { name: "ElInput" } },
          { prop: "age", label: "年龄", tip: "年龄提示", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      expect(hasTip(wrapper, "age")).toBe(false);

      wrapper.vm.updateItems("name", { alwaysShowTip: false });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      await wrapper.setProps({ alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      expect(hasTip(wrapper, "age")).toBe(true);

      wrapper.vm.updateItems("name", { alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      wrapper.unmount();
    });

    it("嵌套分组字段共享 alwaysShowTip 与交互触发状态", async () => {
      const wrapper = mountFormPro({
        modelValue: { outer: "", inner: "", untouched: "" },
        items: [
          {
            group: true,
            title: "外层",
            children: [
              { prop: "outer", label: "外层字段", tip: "外层提示", itemRender: { name: "ElInput" } },
              {
                group: true,
                title: "内层",
                children: [
                  { prop: "inner", label: "内层字段", tip: "内层提示", itemRender: { name: "ElInput" } },
                  { prop: "untouched", label: "未操作", tip: "未操作提示", itemRender: { name: "ElInput" } },
                ],
              },
            ],
          },
        ],
      });
      await flushPromises();
      expect(wrapper.findAll(".form-pro__field-tip")).toHaveLength(0);
      await tipItem(wrapper, "outer").find("input").trigger("focusin");
      await flushPromises();
      expect(hasTip(wrapper, "outer")).toBe(true);
      expect(hasTip(wrapper, "inner")).toBe(false);

      await tipItem(wrapper, "inner").find("input").trigger("pointerdown");
      await flushPromises();
      expect(hasTip(wrapper, "inner")).toBe(true);

      await wrapper.setProps({ alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "untouched")).toBe(true);
      await wrapper.setProps({ alwaysShowTip: false });
      await flushPromises();
      expect(hasTip(wrapper, "outer")).toBe(true);
      expect(hasTip(wrapper, "inner")).toBe(true);
      expect(hasTip(wrapper, "untouched")).toBe(false);
      wrapper.unmount();
    });

    it("校验错误优先隐藏 tip；错误消除恢复原显隐依据；resetFields 清空触发状态", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", age: "" },
        items: [
          { prop: "name", label: "姓名", tip: "姓名提示", itemRender: { name: "ElInput" } },
          { prop: "age", label: "年龄", tip: "年龄提示", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      await tipItem(wrapper, "name").find("input").trigger("focusin");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);

      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      pass(wrapper, "name");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);

      // 未触发过的字段即便经历校验失败/通过，也不能因清除错误而显示。
      fail(wrapper, "age");
      pass(wrapper, "age");
      await flushPromises();
      expect(hasTip(wrapper, "age")).toBe(false);

      fail(wrapper, "name");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      wrapper.vm.clearValidate("name");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);

      wrapper.vm.resetFields();
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      expect(hasTip(wrapper, "age")).toBe(false);

      // alwaysShowTip 开启时错误仍优先；重置后回到始终显示。
      await wrapper.setProps({ alwaysShowTip: true });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      fail(wrapper, "name");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      pass(wrapper, "name");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      wrapper.vm.resetFields();
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);
      wrapper.unmount();
    });

    it("移除 tip 配置时清理触发状态，重新配置后仍需重新聚焦/点击", async () => {
      const withTip = [
        { prop: "name", label: "姓名", tip: "姓名提示", itemRender: { name: "ElInput" } },
        { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
      ];
      const withoutTip = [
        { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        { prop: "age", label: "年龄", itemRender: { name: "ElInput" } },
      ];
      const wrapper = mountFormPro({ modelValue: { name: "", age: "" }, items: withTip });
      await flushPromises();
      await tipItem(wrapper, "name").find("input").trigger("focusin");
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(true);

      await wrapper.setProps({ items: withoutTip });
      await flushPromises();
      expect(tipItem(wrapper, "name")).toBeUndefined();
      await wrapper.setProps({ items: withTip });
      await flushPromises();
      expect(hasTip(wrapper, "name")).toBe(false);
      wrapper.unmount();
    });

  // ===================== 运行时动态配置：实例方法增删改 items =====================
  describe("运行时动态配置：addItems / removeItems / updateItems", () => {
    const dynamicItems = () => [
      { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
      { prop: "age", label: "年龄", itemRender: { name: "ElInputNumber" } },
      { prop: "enabled", label: "启用", itemRender: { name: "ElSwitch" } },
    ];
    const labels = (w) =>
      w.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));

    it("实例上暴露 addItems / removeItems / updateItems 三个方法", () => {
      const wrapper = mountFormPro({ modelValue: {}, items: dynamicItems() });
      expect(typeof wrapper.vm.addItems).toBe("function");
      expect(typeof wrapper.vm.removeItems).toBe("function");
      expect(typeof wrapper.vm.updateItems).toBe("function");
    });

    it("addItems：单个插入到锚点后立即渲染，formData 自动补全空默认值", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "张三" },
        items: dynamicItems(),
      });
      await flushPromises();
      wrapper.vm.addItems(
        { prop: "phone", label: "电话", itemRender: { name: "ElInput" } },
        { after: "name" },
      );
      await flushPromises();
      expect(labels(wrapper)).toEqual(["姓名", "电话", "年龄", "启用"]);
      // autoFillDefaults 立即补值，无需等 watcher
      expect(wrapper.vm.formData.phone).toBe("");
    });

    it("addItems：批量插入保持顺序；Switch 推导默认 false", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        items: dynamicItems(),
      });
      await flushPromises();
      wrapper.vm.addItems([
        { prop: "city", label: "城市", itemRender: { name: "ElInput" } },
        { prop: "notify", label: "通知", itemRender: { name: "ElSwitch" } },
      ]);
      await flushPromises();
      expect(labels(wrapper).slice(-2)).toEqual(["城市", "通知"]);
      expect(wrapper.vm.formData.city).toBe("");
      expect(wrapper.vm.formData.notify).toBe(false);
    });

    it("addItems：before/after 锚点支持 label、prop+label 与谓词", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        items: dynamicItems(),
      });
      await flushPromises();
      wrapper.vm.addItems(
        { prop: "byLabel", label: "按label", itemRender: { name: "ElInput" } },
        { after: "姓名" },
      );
      wrapper.vm.addItems(
        { prop: "byCombo", label: "组合", itemRender: { name: "ElInput" } },
        { before: { prop: "age", label: "年龄" } },
      );
      wrapper.vm.addItems(
        { prop: "byPredicate", label: "谓词", itemRender: { name: "ElInput" } },
        { before: (item) => item.prop === "enabled" },
      );
      await flushPromises();
      expect(labels(wrapper)).toEqual([
        "姓名",
        "按label",
        "组合",
        "年龄",
        "谓词",
        "启用",
      ]);
      expect(wrapper.vm.formData.byLabel).toBe("");
      expect(wrapper.vm.formData.byCombo).toBe("");
      expect(wrapper.vm.formData.byPredicate).toBe("");
    });

    it("removeItems：单个删除后 DOM 移除，formData 键同步清理", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "张三", age: 28 },
        items: dynamicItems(),
      });
      await flushPromises();
      expect("age" in wrapper.vm.formData).toBe(true);
      const removed = wrapper.vm.removeItems("age");
      expect(removed).toHaveLength(1);
      await flushPromises();
      expect(labels(wrapper)).toEqual(["姓名", "启用"]);
      expect("age" in wrapper.vm.formData).toBe(false);
    });

    it("removeItems：批量 prop 删除多项", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "x", age: 1, enabled: true },
        items: dynamicItems(),
      });
      await flushPromises();
      const removed = wrapper.vm.removeItems(["age", "enabled"]);
      expect(removed.map((i) => i.prop)).toEqual(["age", "enabled"]);
      await flushPromises();
      expect(labels(wrapper)).toEqual(["姓名"]);
      expect(wrapper.vm.formData).not.toHaveProperty("age");
      expect(wrapper.vm.formData).not.toHaveProperty("enabled");
    });

    it("updateItems：点路径禁用控件（itemRender.props.disabled）", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        items: dynamicItems(),
      });
      await flushPromises();
      const input = () => wrapper.findAll("input")[0];
      expect(input().attributes("disabled")).toBeUndefined();
      wrapper.vm.updateItems("name", { "itemRender.props.disabled": true });
      await flushPromises();
      expect(input().attributes("disabled")).toBeDefined();
      // 兄弟 props 不被点路径深设破坏
      const nameItem = wrapper.props("items")[0];
      expect(nameItem.itemRender.name).toBe("ElInput");
    });

    it("updateItems：visible=false 隐藏字段，后续项自动回流", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        items: dynamicItems(),
      });
      await flushPromises();
      wrapper.vm.updateItems("age", { visible: false });
      await flushPromises();
      expect(labels(wrapper)).toEqual(["姓名", "启用"]);
    });

    it("updateItems：批量点路径一次禁用多个控件，未命中项不受影响", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", phone: "", addr: "" },
        items: [
          { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
          { prop: "phone", label: "电话", itemRender: { name: "ElInput" } },
          { prop: "addr", label: "地址", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      const disabledCount = () =>
        wrapper
          .findAll("input")
          .filter((i) => i.attributes("disabled") !== undefined).length;
      expect(disabledCount()).toBe(0);
      wrapper.vm.updateItems(["name", "phone"], {
        "itemRender.props.disabled": true,
      });
      await flushPromises();
      expect(disabledCount()).toBe(2);
      // 批量恢复
      wrapper.vm.updateItems(["name", "phone"], {
        "itemRender.props.disabled": false,
      });
      await flushPromises();
      expect(disabledCount()).toBe(0);
    });

    it("updateItems：支持 label、prop+label 组合及混合数组选择器", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", phone: "", addr: "", alt: "" },
        items: [
          { prop: "name", label: "姓名", itemRender: { name: "ElInput", props: { placeholder: "姓名" } } },
          { prop: "phone", label: "联系电话", itemRender: { name: "ElInput", props: { placeholder: "联系电话" } } },
          { prop: "addr", label: "电话", itemRender: { name: "ElInput", props: { placeholder: "电话" } } },
          { prop: "alt", label: "备用", itemRender: { name: "ElInput", props: { placeholder: "备用" } } },
        ],
      });
      await flushPromises();
      const patch = { "itemRender.props.disabled": true };
      expect(wrapper.vm.updateItems("备用", patch).map((i) => i.prop)).toEqual(["alt"]);
      expect(
        wrapper.vm
          .updateItems({ prop: "addr", label: "电话" }, patch)
          .map((i) => i.prop),
      ).toEqual(["addr"]);
      expect(
        wrapper.vm
          .updateItems(["姓名", { prop: "phone", label: "联系电话" }], patch)
          .map((i) => i.prop),
      ).toEqual(["name", "phone"]);
      await flushPromises();
      const disabled = wrapper
        .findAll("input")
        .filter((input) => input.attributes("disabled") !== undefined);
      expect(disabled.map((input) => input.attributes("placeholder"))).toEqual([
        "姓名",
        "联系电话",
        "电话",
        "备用",
      ]);
    });

    it("updateItems：批量 visible=false 一次隐藏多项，恢复后顺序不变", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        items: dynamicItems(),
      });
      await flushPromises();
      wrapper.vm.updateItems(["name", "enabled"], { visible: false });
      await flushPromises();
      expect(labels(wrapper)).toEqual(["年龄"]);
      wrapper.vm.updateItems(["name", "enabled"], { visible: true });
      await flushPromises();
      expect(labels(wrapper)).toEqual(["姓名", "年龄", "启用"]);
    });

    it("updateItems：异步返回后整体替换 select 的 options（模拟接口耗时不确定）", async () => {
      const wrapper = mountFormPro({
        modelValue: { city: "" },
        items: [
          {
            prop: "city",
            label: "城市",
            itemRender: { name: "ElSelect", options: [] },
          },
        ],
      });
      await flushPromises();
      expect(wrapper.findAllComponents({ name: "ElOption" })).toHaveLength(0);
      // 模拟接口稍后返回：直接写入配置即可，无需 ref 中转
      const remoteOptions = [
        { label: "广州", value: "gz" },
        { label: "深圳", value: "sz" },
      ];
      wrapper.vm.updateItems("city", { "itemRender.options": remoteOptions });
      await flushPromises();
      const opts = wrapper.findAllComponents({ name: "ElOption" });
      expect(opts).toHaveLength(2);
      expect(opts[0].props("label")).toBe("广州");
    });
  });

  // ===================== itemRender.events 事件绑定 =====================
  describe("itemRender.events 事件绑定", () => {
    it("ElInput：blur / focus / input / change 均触发，回调接收组件 emit 原始参数", async () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      const onInput = vi.fn();
      const onChange = vi.fn();
      const formData = ref({ name: "" });
      const items = [
        {
          prop: "name",
          label: "姓名",
          itemRender: {
            name: "ElInput",
            events: { blur: onBlur, focus: onFocus, input: onInput, change: onChange },
          },
        },
      ];
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const input = wrapper.find("input");
      await input.trigger("focus");
      await input.setValue("abc");
      await input.trigger("blur");
      await flushPromises();
      expect(onFocus).toHaveBeenCalled();
      expect(onInput).toHaveBeenCalled();
      expect(onChange.mock.calls[0][0]).toBe("abc"); // emit 原始参数（值）
      expect(onBlur).toHaveBeenCalled();
      expect(onBlur.mock.calls[0][0]).toBeInstanceOf(FocusEvent); // blur 参数为原生 FocusEvent
    });

    it("ElSelect：focus / blur 触发；分组内字段事件同样生效", async () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      const onGroupBlur = vi.fn();
      const formData = ref({ city: "", name: "" });
      const items = [
        {
          prop: "city",
          label: "城市",
          itemRender: {
            name: "ElSelect",
            options: [{ label: "广州", value: "gz" }],
            events: { blur: onBlur, focus: onFocus },
          },
        },
        { group: true, title: "分组" },
        {
          prop: "name",
          label: "姓名",
          itemRender: { name: "ElInput", events: { blur: onGroupBlur } },
        },
      ];
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const select = wrapper.findComponent({ name: "ElSelect" });
      select.vm.$emit("focus");
      select.vm.$emit("blur");
      const input = wrapper.findComponent({ name: "ElInput" }).find("input");
      await input.trigger("focus");
      await input.trigger("blur");
      await flushPromises();
      expect(onFocus).toHaveBeenCalled();
      expect(onBlur).toHaveBeenCalled();
      expect(onGroupBlur).toHaveBeenCalled();
    });
  });

  // ===================== 同 tick 父子数据竞态（三方合并，父级免 nextTick） =====================
  describe("同 tick 父子数据竞态（三方合并）", () => {
    // 复现 FormProDemo 资源组联动场景：子级 setField 触发 change 的同一 tick 内，
    // 父级直接改 formData + updateItems——父级修改不应被子级待发出的 emit 覆盖。
    it("子级 change 事件内父级清空另一字段 + updateItems：父级修改不丢失（免 nextTick）", async () => {
      const formData = ref({ group: "A", resource: "A-r1" });
      const items = ref([
        {
          prop: "group",
          label: "资源组",
          itemRender: {
            name: "ElSelect",
            options: [
              { label: "A 组", value: "A" },
              { label: "B 组", value: "B" },
            ],
            events: {
              change: () => {
                formData.value.resource = "";
                fp.vm.updateItems("resource", {
                  "itemRender.props.loading": true,
                  "itemRender.options": [],
                });
              },
            },
          },
        },
        {
          prop: "resource",
          label: "资源",
          itemRender: {
            name: "ElSelect",
            options: [{ label: "A 组-资源 1", value: "A-r1" }],
          },
        },
      ]);
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro ref="fp" v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const fp = wrapper.findComponent({ name: "FormPro" });
      // 模拟用户选择「B 组」：子级 setField + change 事件同步触发（同一 tick）
      fp.vm.formData.group = "B";
      items.value[0].itemRender.events.change("B");
      await flushPromises();
      expect(formData.value.group).toBe("B");
      expect(formData.value.resource).toBe(""); // 修复前：被在途 emit 覆盖回 "A-r1"
      expect(fp.vm.formData.resource).toBe("");
      // updateItems 的改动同步生效（loading）
      expect(items.value[1].itemRender.props.loading).toBe(true);
      expect(items.value[1].itemRender.options).toEqual([]);
    });

    it("同 tick 子级改 x、父级改 y：两侧修改都保留（互不覆盖）", async () => {
      const formData = ref({ x: "x0", y: "y0" });
      const items = ref([
        { prop: "x", label: "X", itemRender: { name: "ElInput" } },
        { prop: "y", label: "Y", itemRender: { name: "ElInput" } },
      ]);
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro ref="fp" v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const fp = wrapper.findComponent({ name: "FormPro" });
      fp.vm.formData.x = "x1"; // 子级改 x（如用户输入）
      formData.value.y = "y1"; // 同 tick 父级改 y
      await flushPromises();
      expect(formData.value.x).toBe("x1"); // 子级修改不丢
      expect(formData.value.y).toBe("y1"); // 父级修改也不丢
      expect(fp.vm.formData).toMatchObject({ x: "x1", y: "y1" });
    });

    it("父级整体替换 modelValue：父级优先（常用于详情回填）", async () => {
      const formData = ref({ name: "old", age: 1 });
      const items = ref([
        { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        { prop: "age", label: "年龄", itemRender: { name: "ElInputNumber" } },
      ]);
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro ref="fp" v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const fp = wrapper.findComponent({ name: "FormPro" });
      formData.value = { name: "new", age: 30 };
      await flushPromises();
      expect(fp.vm.formData.name).toBe("new");
      expect(fp.vm.formData.age).toBe(30);
    });

    it("removeItems 删除字段后：已删键不被三方合并 resurrect", async () => {
      const formData = ref({ name: "张三", age: 28 });
      const items = ref([
        { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
        { prop: "age", label: "年龄", itemRender: { name: "ElInputNumber" } },
      ]);
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro ref="fp" v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      const fp = wrapper.findComponent({ name: "FormPro" });
      fp.vm.removeItems("age");
      await flushPromises();
      expect(fp.vm.formData).not.toHaveProperty("age");
      expect(formData.value).not.toHaveProperty("age");
      // 再改其他字段触发回抛，age 也不会复活
      fp.vm.formData.name = "李四";
      await flushPromises();
      expect(fp.vm.formData).not.toHaveProperty("age");
      expect(formData.value).not.toHaveProperty("age");
    });
  });

  // ===================== 动态禁用 / 只读：disabledWhen / readonlyWhen =====================
  describe("disabledWhen / readonlyWhen 动态禁用只读", () => {
    const linkageItems = () => [
      {
        prop: "contact",
        label: "联系人",
        itemRender: { name: "ElInput" },
      },
      {
        prop: "phone",
        label: "电话",
        disabledWhen: (ctx) => !ctx.data.contact,
        itemRender: { name: "ElInput" },
      },
      {
        prop: "note",
        label: "备注",
        readonlyWhen: (ctx) => !ctx.data.contact,
        itemRender: { name: "ElInput" },
      },
    ];
    const inputAt = (w, i) => w.findAll("input")[i];

    it("disabledWhen：依赖字段为空时禁用，填写后自动启用", async () => {
      const wrapper = mountFormPro({ modelValue: {}, items: linkageItems() });
      await flushPromises();
      expect(inputAt(wrapper, 1).attributes("disabled")).toBeDefined();
      // 填写联系人 → 自动启用（render 期求值，无需手动 updateItems）
      wrapper.vm.formData.contact = "张三";
      await flushPromises();
      expect(inputAt(wrapper, 1).attributes("disabled")).toBeUndefined();
      // 清空 → 重新禁用
      wrapper.vm.formData.contact = "";
      await flushPromises();
      expect(inputAt(wrapper, 1).attributes("disabled")).toBeDefined();
    });

    it("readonlyWhen：依赖字段为空时只读，填写后恢复可编辑", async () => {
      const wrapper = mountFormPro({ modelValue: {}, items: linkageItems() });
      await flushPromises();
      expect(inputAt(wrapper, 2).attributes("readonly")).toBeDefined();
      wrapper.vm.formData.contact = "张三";
      await flushPromises();
      expect(inputAt(wrapper, 2).attributes("readonly")).toBeUndefined();
    });

    it("静态 disabled=true 与 disabledWhen 为「或」关系：静态恒禁用", async () => {
      const wrapper = mountFormPro({
        modelValue: { contact: "张三" },
        items: [
          { prop: "contact", label: "联系人", itemRender: { name: "ElInput" } },
          {
            prop: "phone",
            label: "电话",
            disabledWhen: () => false,
            itemRender: { name: "ElInput", props: { disabled: true } },
          },
        ],
      });
      await flushPromises();
      expect(inputAt(wrapper, 1).attributes("disabled")).toBeDefined();
    });
  });

  // ===================== 声明式异步选项：optionsSource =====================
  describe("optionsSource 声明式异步选项", () => {
    // 取第 idx 个 ElSelect 的选项 label（页面内可能有多个 select）
    const optionLabels = (w, idx = 0) =>
      w
        .findAllComponents({ name: "ElSelect" })
        [idx].findAllComponents({ name: "ElOption" })
        .map((o) => o.props("label"));

    it("挂载即拉取一次（immediate）并写入 options", async () => {
      const fetch = vi.fn(async () => [
        { label: "甲", value: "a" },
        { label: "乙", value: "b" },
      ]);
      const wrapper = mountFormPro({
        modelValue: {},
        items: [
          {
            prop: "target",
            label: "目标",
            itemRender: { name: "ElSelect" },
            optionsSource: { deps: [], fetch },
          },
        ],
      });
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(optionLabels(wrapper)).toEqual(["甲", "乙"]);
      // 加载完成后 loading 复位
      expect(wrapper.props("items")[0].itemRender.props.loading).toBe(false);
    });

    it("依赖变化：先同步清空本字段值（联动父级），再 loading 拉取新选项", async () => {
      const formData = ref({ group: "A", resource: "A-r1" });
      let resolveFetch;
      const fetch = vi.fn(
        () => new Promise((r) => (resolveFetch = r)),
      );
      const items = ref([
        {
          prop: "group",
          label: "资源组",
          itemRender: {
            name: "ElSelect",
            options: [
              { label: "A 组", value: "A" },
              { label: "B 组", value: "B" },
            ],
          },
        },
        {
          prop: "resource",
          label: "资源",
          itemRender: { name: "ElSelect", options: [] },
          optionsSource: {
            deps: ["group"],
            fetch: (ctx) => fetch(ctx.deps[0]),
          },
        },
      ]);
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({ formData, items }),
          template: `<FormPro ref="fp" v-model="formData" :items="items" />`,
        },
        { global: globalConfig },
      );
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1); // 挂载首次
      resolveFetch([{ label: "A 组-资源 1", value: "A-r1" }]);
      await flushPromises();

      // 切换资源组 → 清值 + 重新拉取
      formData.value.group = "B";
      await flushPromises();
      expect(formData.value.resource).toBe(""); // 已同步清空（父级同样拿到空值）
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch).toHaveBeenLastCalledWith("B");
      expect(items.value[1].itemRender.props.loading).toBe(true); // 拉取中 loading

      resolveFetch([{ label: "B 组-资源 1", value: "B-r1" }]);
      await flushPromises();
      expect(optionLabels(wrapper, 1)).toEqual(["B 组-资源 1"]);
      expect(items.value[1].itemRender.props.loading).toBe(false);
    });

    it("防竞态：快速连续切换依赖，过期 fetch 结果被丢弃", async () => {
      const resolvers = [];
      const fetch = vi.fn(() => new Promise((r) => resolvers.push(r)));
      const items = ref([
        { prop: "group", label: "组", itemRender: { name: "ElInput" } },
        {
          prop: "resource",
          label: "资源",
          itemRender: { name: "ElSelect", options: [] },
          optionsSource: { deps: ["group"], fetch },
        },
      ]);
      const wrapper = mountFormPro({ modelValue: {}, items: items.value });
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);

      const fp = wrapper.vm;
      fp.formData.group = "A";
      await flushPromises();
      fp.formData.group = "B";
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(3);

      // 乱序返回：先返回 B（最新），再返回 A（过期）→ A 被丢弃
      resolvers[2]([{ label: "B 资源", value: "b" }]);
      await flushPromises();
      resolvers[1]([{ label: "A 资源", value: "a" }]);
      await flushPromises();
      expect(optionLabels(wrapper)).toEqual(["B 资源"]);
    });

    it("when 不满足：不发请求且清空 options；满足后恢复拉取", async () => {
      const fetch = vi.fn(async () => [{ label: "资源", value: "r" }]);
      const items = ref([
        { prop: "enabled", label: "启用", itemRender: { name: "ElSwitch" } },
        {
          prop: "resource",
          label: "资源",
          itemRender: { name: "ElSelect", options: [] },
          optionsSource: {
            deps: ["enabled"],
            when: (data) => data.enabled === true,
            fetch,
          },
        },
      ]);
      const wrapper = mountFormPro({ modelValue: {}, items: items.value });
      await flushPromises();
      // enabled 默认 false → 不请求
      expect(fetch).not.toHaveBeenCalled();
      expect(items.value[1].itemRender.options).toEqual([]);

      wrapper.vm.formData.enabled = true;
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(optionLabels(wrapper)).toEqual(["资源"]);
    });

    it("clearValue=false：依赖变化时保留本字段已选值", async () => {
      const fetch = vi.fn(async () => [{ label: "资源", value: "r" }]);
      const wrapper = mountFormPro({
        modelValue: { group: "A", resource: "keep" },
        items: [
          { prop: "group", label: "组", itemRender: { name: "ElInput" } },
          {
            prop: "resource",
            label: "资源",
            itemRender: { name: "ElSelect", options: [] },
            optionsSource: { deps: ["group"], fetch, clearValue: false },
          },
        ],
      });
      await flushPromises();
      wrapper.vm.formData.group = "B";
      await flushPromises();
      expect(wrapper.vm.formData.resource).toBe("keep");
    });

    it("debounce：窗口期内的连续变化合并为一次请求", async () => {
      const fetch = vi.fn(async () => [{ label: "资源", value: "r" }]);
      const wrapper = mountFormPro({
        modelValue: {},
        items: [
          { prop: "kw", label: "关键词", itemRender: { name: "ElInput" } },
          {
            prop: "resource",
            label: "资源",
            itemRender: { name: "ElSelect", options: [] },
            optionsSource: { deps: ["kw"], fetch, debounce: 30 },
          },
        ],
      });
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1); // 挂载首次
      // 防抖窗口内连续输入
      wrapper.vm.formData.kw = "a";
      await flushPromises();
      wrapper.vm.formData.kw = "ab";
      await flushPromises();
      wrapper.vm.formData.kw = "abc";
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1); // 窗口期内未触发
      await new Promise((r) => setTimeout(r, 60));
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(2); // 合并为一次
      expect(fetch.mock.calls[1][0].deps).toEqual(["abc"]);
    });
  });

  // ===================== 紧凑模式 compact =====================
  describe("紧凑模式 compact", () => {
    // jsdom 环境说明：Element Plus 的真实校验链路在本环境无法完成（validateState 卡在
    // validating、不渲染 .el-form-item__error，裸 ElForm 亦如此，与 FormPro 无关）。
    // 因此错误态统一从 @validate 事件 seam 驱动（$emit 到 ElForm）——这正是 FormPro
    // 消费校验结果的唯一入口；el-form-item 的 is-error 状态通过 getFormItem 暴露的
    // validateState / validateMessage 直接构造，与 EP onValidationFailed 的真实时序一致
    // （先置 error 态、再 emit validate(prop, false, message)）。
    const compactItems = () => [
      { prop: "name", label: "姓名", span: 8, itemRender: { name: "ElInput" } },
      { prop: "age", label: "年龄", span: 8, itemRender: { name: "ElInput" } },
      { prop: "city", label: "城市", span: 8, itemRender: { name: "ElInput" }, tip: "请选择常住城市" },
      { prop: "phone", label: "电话", span: 8, itemRender: { name: "ElInput" } },
    ];

    const fail = (wrapper, prop, msg) =>
      wrapper
        .findComponent({ name: "ElForm" })
        .vm.$emit("validate", prop, false, msg || `${prop} 必填`);
    const pass = (wrapper, prop) =>
      wrapper.findComponent({ name: "ElForm" }).vm.$emit("validate", prop, true, "");
    const popper = () => document.body.querySelector(".form-pro__error-popper");
    const popperVisible = () => {
      const el = popper();
      return !!el && el.style.display !== "none";
    };

    afterEach(() => {
      // 清理 teleport 到 body 的 popper 残留，避免跨用例串扰
      document.querySelectorAll(".form-pro__error-popper").forEach((el) => el.remove());
    });

    it("默认关闭：无 form-pro--compact 根类、无间隔收紧类、校验失败不渲染错误 tooltip", async () => {
      const wrapper = mountFormPro({ modelValue: {}, items: compactItems() });
      await flushPromises();
      expect(wrapper.find(".form-pro--compact").exists()).toBe(false);
      expect(wrapper.findAll(".form-pro__col--tight").length).toBe(0);
      expect(wrapper.findAll(".form-pro__col--tip-wrap").length).toBe(0);
      fail(wrapper, "name");
      await flushPromises();
      expect(popper()).toBeNull();
      wrapper.unmount();
    });

    it("compact：无 tip 行的项带 form-pro__col--tight；含 tip 行整行不加（含非 tip 邻项）", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        compact: true,
        items: compactItems(),
      });
      await flushPromises();
      expect(wrapper.find(".form-pro--compact").exists()).toBe(true);
      // 可视行划分：[姓名, 年龄, 城市](8+8+8=24) 为第 0 行（城市配 tip → 整行保持默认间隔），
      // [电话](8) 为第 1 行（无 tip → 收紧）
      const colOf = (label) =>
        wrapper
          .findAllComponents({ name: "ElCol" })
          .find((c) => c.text().includes(label));
      expect(colOf("姓名").classes()).not.toContain("form-pro__col--tight");
      expect(colOf("年龄").classes()).not.toContain("form-pro__col--tight");
      expect(colOf("城市").classes()).not.toContain("form-pro__col--tight");
      expect(colOf("电话").classes()).toContain("form-pro__col--tight");
      wrapper.unmount();
    });

    it("compact：仅含 tip 的字段列启用换行流式布局，非 compact 保持单行省略", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        compact: true,
        alwaysShowTip: true,
        items: compactItems(),
      });
      await flushPromises();
      const colOf = (label) =>
        wrapper
          .findAllComponents({ name: "ElCol" })
          .find(
            (c) =>
              c.findComponent({ name: "ElFormItem" }).props("label") === label,
          );
      expect(colOf("城市").classes()).toContain("form-pro__col--tip-wrap");
      expect(colOf("姓名").classes()).not.toContain("form-pro__col--tip-wrap");
      expect(colOf("电话").classes()).not.toContain("form-pro__col--tip-wrap");
      expect(colOf("城市").find(".form-pro__field-tip").exists()).toBe(true);

      // 非 compact：不启用换行布局类，基础样式的 nowrap + ellipsis 继续生效。
      await wrapper.setProps({ compact: false });
      await flushPromises();
      expect(wrapper.findAll(".form-pro__col--tip-wrap").length).toBe(0);
      expect(wrapper.find(".form-pro__field-tip").exists()).toBe(true);
      wrapper.unmount();

      // jsdom 不计算 scoped 样式，用源码契约守护 compact 覆盖样式与基础样式边界。
      const { readFileSync } = await import("node:fs");
      const { resolve } = await import("node:path");
      const indexSrc = readFileSync(
        resolve(process.cwd(), "src/components/formPro/index.vue"),
        "utf-8",
      );
      const blockSrc = readFileSync(
        resolve(process.cwd(), "src/components/formPro/FormBlock.vue"),
        "utf-8",
      );
      expect(indexSrc).toMatch(
        /\.form-pro--compact\s*\{[\s\S]*?\.form-pro__col--tip-wrap \.el-form-item__content\)\s*\{[\s\S]*?flex-wrap:\s*wrap/,
      );
      const tipCss = indexSrc.match(
        /\.form-pro--compact\s*\{[\s\S]*?\.form-pro__col--tip-wrap \.form-pro__field-tip\)\s*\{([\s\S]*?)\}/,
      )?.[1];
      expect(tipCss).toBeTruthy();
      expect(tipCss).toMatch(/position:\s*relative/);
      expect(tipCss).toMatch(/flex:\s*0 0 100%/);
      expect(tipCss).toMatch(/box-sizing:\s*border-box/);
      expect(tipCss).toMatch(/padding-right:\s*12px/);
      expect(tipCss).toMatch(/white-space:\s*normal/);
      expect(tipCss).toMatch(/overflow:\s*visible/);
      expect(tipCss).toMatch(/text-overflow:\s*clip/);
      expect(tipCss).toMatch(/overflow-wrap:\s*anywhere/);
      expect(blockSrc).toMatch(
        /:deep\(\.form-pro__field-tip\)\s*\{[\s\S]*?white-space:\s*nowrap;[\s\S]*?text-overflow:\s*ellipsis/,
      );
    });

    it("compact：条件显隐回流后行划分自动重算（tip 项隐藏 → 同行其余项转为收紧）", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        compact: true,
        items: [
          { prop: "a", label: "A", span: 12, itemRender: { name: "ElInput" } },
          { prop: "b", label: "B", span: 12, itemRender: { name: "ElInput" }, tip: "提示B" },
        ],
      });
      await flushPromises();
      const colA = () =>
        wrapper
          .findAllComponents({ name: "ElCol" })
          .find((c) => c.text().includes("A"));
      expect(colA().classes()).not.toContain("form-pro__col--tight"); // 同行 B 有 tip → 整行宽松
      wrapper.vm.updateItems("b", { visible: false });
      await flushPromises();
      expect(colA().classes()).toContain("form-pro__col--tight"); // B 隐藏 → A 独行无 tip → 收紧
      wrapper.unmount();
    });

    it("compact：校验失败 → el-tooltip 渲染于 item 右上角（top-end / 受控显隐 / 非 dialog 场景 zIndex 取 32 位最大值）", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        items: [{ prop: "name", label: "姓名", itemRender: { name: "ElInput" } }],
      });
      await flushPromises();
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      const tooltip = wrapper.findComponent({ name: "ElTooltip" });
      expect(tooltip.exists()).toBe(true);
      expect(tooltip.props("visible")).toBe(true); // 受控显隐（无 onUpdate 监听 → trigger 交互失效）
      expect(tooltip.props("virtualTriggering")).toBe(true);
      // 虚拟锚点即该字段的控件容器（.el-form-item__content）→ 气泡紧贴控件右上角，
      // 与 label 位置无关（label-position="top" 时不会被 label 高度顶远）
      const formItemEl = wrapper.vm.getFormItem("name").$el;
      expect(tooltip.props("virtualRef")).toBe(
        formItemEl.querySelector(".el-form-item__content"),
      );
      expect(tooltip.props("placement")).toBe("top-end");
      // teleport 至 body 层的 popper 实体
      const el = popper();
      expect(el).toBeTruthy();
      expect(el.textContent).toContain("姓名必填");
      // 不在 dialog 内：zIndex 退化为 32 位整型最大值
      expect(el.style.zIndex).toBe("2147483647");
      wrapper.unmount();
    });

    it("compact：位于 el-dialog 内时 tooltip zIndex = 该 dialog 遮罩层 z-index + 1（浮于本层、允许被嵌套层遮挡）", async () => {
      const wrapper = mount(
        {
          components: { FormPro },
          setup: () => ({
            visible: ref(true),
            formData: ref({ name: "" }),
            items: [
              { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
            ],
          }),
          template: `
            <el-dialog v-model="visible" title="宿主弹窗">
              <FormPro ref="fp" v-model="formData" :items="items" compact :error-tip-duration="0" />
            </el-dialog>`,
        },
        { global: globalConfig, attachTo: document.body },
      );
      await flushPromises();
      // dialog 遮罩层 z-index（EP z-index 管理器分配的内联值）
      const overlay = document.body.querySelector(".el-overlay");
      expect(overlay).toBeTruthy();
      const overlayZ = parseInt(overlay.style.zIndex, 10);
      expect(Number.isFinite(overlayZ)).toBe(true);

      const fp = wrapper.findComponent({ name: "FormPro" });
      fail(fp, "name", "姓名必填");
      await flushPromises();
      const el = popper();
      expect(el).toBeTruthy();
      // 关键契约：tooltip 只浮在「表单所在 dialog 层」之上 → overlayZ + 1；
      // 后续嵌套 dialog 会分到更高 z-index，tooltip 允许被其遮挡（不再取整型最大值）
      expect(parseInt(el.style.zIndex, 10)).toBe(overlayZ + 1);
      wrapper.unmount();
    });

    it("compact：tooltip 自动隐藏后 is-error 校验状态保留（红色边框不变）", async () => {
      // 假定时器：50ms 自动隐藏改为虚拟时间推进，避免并发满载时真实等待超过 50ms 导致假失败
      vi.useFakeTimers();
      try {
        const wrapper = mountFormPro({
          modelValue: { name: "" },
          compact: true,
          errorTipDuration: 0.05,
          items: [{ prop: "name", label: "姓名", itemRender: { name: "ElInput" } }],
        });
        // 假定时器下 flushPromises 会被冻结，统一用「推进 0ms + nextTick」
        // 冲刷渲染，并让 ElTooltip 的 showAfter / hideAfter=0 定时器执行
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        const fi = wrapper.vm.getFormItem("name");
        // 模拟 EP onValidationFailed 真实时序：先置 error 态（is-error 类即时生效），再 emit validate
        fi.validateState = "error";
        fi.validateMessage = "姓名必填";
        await nextTick();
        expect(wrapper.find(".el-form-item").classes()).toContain("is-error");
        fail(wrapper, "name", "姓名必填");
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        expect(popperVisible()).toBe(true);
        // 虚拟时间推进 60ms 越过 50ms 自动隐藏
        await vi.advanceTimersByTimeAsync(60);
        await nextTick();
        expect(popperVisible()).toBe(false);
        // 关键契约：隐藏仅收起气泡，校验状态不被清除 → 控件错误样式（红色边框）保持
        expect(wrapper.find(".el-form-item").classes()).toContain("is-error");
        expect(fi.validateState).toBe("error");
        expect(fi.validateMessage).toBe("姓名必填");
        wrapper.unmount();
      } finally {
        vi.clearAllTimers();
        vi.useRealTimers();
      }
    });

    it("compact：errorTipDuration 默认 3 秒；重新触发校验失败会重置计时", async () => {
      // 默认值契约（不真等 3s）
      const defaultWrapper = mountFormPro({
        modelValue: {},
        compact: true,
        items: compactItems(),
      });
      expect(defaultWrapper.props("errorTipDuration")).toBe(3);
      defaultWrapper.unmount();

      // 计时重置：首次失败后 40ms（<100ms）再次触发失败 → 计时重置
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        errorTipDuration: 0.1, // 100ms
        items: [{ prop: "name", label: "姓名", itemRender: { name: "ElInput" } }],
      });
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      await new Promise((r) => setTimeout(r, 40));
      fail(wrapper, "name", "姓名必填"); // 40ms < 100ms 重新触发 → 计时重置
      await new Promise((r) => setTimeout(r, 40));
      await flushPromises();
      expect(popperVisible()).toBe(true); // 距首次失败 80ms，未到重置后的 100ms → 仍在展示
      await new Promise((r) => setTimeout(r, 120));
      await flushPromises();
      expect(popperVisible()).toBe(false);
      wrapper.unmount();
    });

    it("compact：字段恢复通过 → tooltip 立即隐藏；clearValidate 亦收敛", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        errorTipDuration: 0, // <=0：不自动隐藏，显隐完全由校验状态驱动
        items: [{ prop: "name", label: "姓名", itemRender: { name: "ElInput" } }],
      });
      await flushPromises();
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(popperVisible()).toBe(true);
      pass(wrapper, "name");
      await flushPromises();
      expect(popperVisible()).toBe(false); // 恢复通过立即隐藏
      // 再次失败后 clearValidate 全清
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(popperVisible()).toBe(true);
      wrapper.vm.clearValidate();
      await flushPromises();
      expect(popperVisible()).toBe(false);
      wrapper.unmount();
    });

    it("compact：resetFields 收敛 tooltip 且 tip 填写提示恢复显示（回归守护）", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        errorTipDuration: 0,
        alwaysShowTip: true,
        items: [
          {
            prop: "name",
            label: "姓名",
            tip: "请输入真实姓名",
            itemRender: { name: "ElInput" },
          },
        ],
      });
      await flushPromises();
      expect(wrapper.find(".form-pro__field-tip").exists()).toBe(true); // 无错误时 tip 显示
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(wrapper.find(".form-pro__field-tip").exists()).toBe(false); // 错误时 tip 让位
      expect(popperVisible()).toBe(true);
      wrapper.vm.resetFields();
      await flushPromises();
      expect(popperVisible()).toBe(false); // tooltip 收敛
      expect(wrapper.find(".form-pro__field-tip").exists()).toBe(true); // tip 恢复（fieldErrors 同步清理）
      wrapper.unmount();
    });

    it("compact：tooltip 受控显隐——对触发元素的 hover/移出不改变气泡状态", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        errorTipDuration: 0,
        items: [{ prop: "name", label: "姓名", itemRender: { name: "ElInput" } }],
      });
      await flushPromises();
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(popperVisible()).toBe(true);
      await wrapper.find(".el-form-item").trigger("mouseleave");
      await flushPromises();
      expect(popperVisible()).toBe(true); // 受控模式：trigger 交互被忽略，不提前隐藏
      await wrapper.find(".el-form-item").trigger("mouseenter");
      await flushPromises();
      expect(popperVisible()).toBe(true);
      wrapper.unmount();
    });

    it("compact：多字段同时校验失败 → 各 item 独立展示错误 tooltip", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "", phone: "" },
        compact: true,
        errorTipDuration: 0,
        items: [
          { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
          { prop: "phone", label: "电话", itemRender: { name: "ElInput" } },
        ],
      });
      await flushPromises();
      fail(wrapper, "name", "姓名必填");
      fail(wrapper, "phone", "电话必填");
      await flushPromises();
      expect(document.body.querySelectorAll(".form-pro__error-popper").length).toBe(2);
      wrapper.unmount();
    });

    it("compact 动态关闭：错误 tooltip 随之移除、收紧类全部摘除，恢复常规渲染", async () => {
      const wrapper = mountFormPro({
        modelValue: { name: "" },
        compact: true,
        errorTipDuration: 0,
        items: compactItems(),
      });
      await flushPromises();
      fail(wrapper, "name", "姓名必填");
      await flushPromises();
      expect(wrapper.findAll(".form-pro__col--tight").length).toBeGreaterThan(0);
      expect(popperVisible()).toBe(true);
      await wrapper.setProps({ compact: false });
      await flushPromises();
      expect(wrapper.find(".form-pro--compact").exists()).toBe(false);
      expect(wrapper.findAll(".form-pro__col--tight").length).toBe(0);
      expect(wrapper.findAll(".form-pro__col--tip-wrap").length).toBe(0);
      expect(popper()).toBeNull();
      wrapper.unmount();
    });

    it("compact 与 border 组合：间隔收紧规则被 :not(.form-pro--border) 排除（源码契约，jsdom 无法计算样式）", async () => {
      const wrapper = mountFormPro({
        modelValue: {},
        compact: true,
        border: true,
        items: compactItems(),
      });
      await flushPromises();
      // 两根类共存（border 优先级更高的间隔规则由下方源码契约守护）
      expect(wrapper.find(".form-pro--border.form-pro--compact").exists()).toBe(true);
      expect(wrapper.findAll(".form-pro__col--tight").length).toBeGreaterThan(0);
      expect(wrapper.findAll(".form-pro__col--tip-wrap").length).toBe(1);
      wrapper.unmount();

      const { readFileSync } = await import("node:fs");
      const { resolve } = await import("node:path");
      const src = readFileSync(
        resolve(process.cwd(), "src/components/formPro/index.vue"),
        "utf-8",
      );
      // 间隔收紧必须限定在 :not(.form-pro--border) 内 → border 表格自身 margin-bottom: 0 不受影响
      expect(src).toMatch(
        /\.form-pro--compact:not\(\.form-pro--border\)[\s\S]*?\.form-pro__col--tight \.el-form-item[\s\S]*?margin-bottom:\s*6px/,
      );
      // label 距离减半（left/right：右内边距 12px→6px；top：下外边距 8px→4px）
      expect(src).toMatch(/\.form-pro--compact[\s\S]*?\.el-form-item__label[\s\S]*?padding-right:\s*6px/);
      expect(src).toMatch(
        /\.form-pro--compact[\s\S]*?\.el-form-item--label-top \.el-form-item__label[\s\S]*?margin-bottom:\s*4px/,
      );
      // 原生错误文案隐藏（is-error 状态不受影响 → 红色边框保持）
      expect(src).toMatch(/\.form-pro--compact[\s\S]*?\.el-form-item__error[\s\S]*?display:\s*none/);
      // 错误 tooltip 全局样式：error 主色调背景 / 白色文字 / 2px 内边距
      const gs = src.slice(src.indexOf(".el-popper.is-dark.form-pro__error-popper"));
      expect(gs).toMatch(/background:\s*var\(--el-color-error\)/);
      expect(gs).toMatch(/color:\s*#fff/);
      expect(gs).toMatch(/padding:\s*2px/);
    });
  });
});

describe("FormPro 树形嵌套分组", () => {
  const labels = (w) =>
    w.findAllComponents({ name: "ElFormItem" }).map((i) => i.props("label"));
  const groupAt = (w, path) => w.find(`[data-group-path="${path}"]`);
  const ownBody = (group) => group.findAll(".form-pro__group-body")[0];
  const ownHeader = (group) => group.findAll(".form-pro__group-header-main")[0];

  it("三层分组共用一个 el-form，字段保持平面并支持默认值、v-model 与校验", async () => {
    const formData = ref({ name: "张三", city: "" });
    const items = [
      {
        group: true,
        title: "根分组",
        children: [
          { prop: "name", label: "姓名", itemRender: { name: "ElInput" } },
          {
            group: true,
            title: "二级分组",
            children: [
              { prop: "enabled", label: "启用", itemRender: { name: "ElSwitch" } },
              {
                group: true,
                title: "三级分组",
                children: [
                  {
                    prop: "city",
                    label: "城市",
                    rules: [{ required: true, message: "请输入城市", trigger: "blur" }],
                    itemRender: { name: "ElInput" },
                  },
                ],
              },
            ],
          },
          { prop: "note", label: "备注", defaultValue: "默认备注", itemRender: { name: "ElInput" } },
        ],
      },
    ];
    const wrapper = mount(
      {
        components: { FormPro },
        setup: () => ({ formData, items }),
        template: '<FormPro ref="fp" v-model="formData" :items="items" />',
      },
      { global: globalConfig },
    );
    await flushPromises();
    const fp = wrapper.findComponent({ name: "FormPro" });
    expect(wrapper.findAllComponents({ name: "ElForm" })).toHaveLength(1);
    expect(labels(wrapper)).toEqual(["姓名", "启用", "城市", "备注"]);
    expect(groupAt(wrapper, "0").attributes("data-group-depth")).toBe("0");
    expect(groupAt(wrapper, "0.1").attributes("data-group-depth")).toBe("1");
    expect(groupAt(wrapper, "0.1.1").attributes("data-group-depth")).toBe("2");
    expect(fp.vm.formData).toMatchObject({
      name: "张三",
      city: "",
      enabled: false,
      note: "默认备注",
    });
    expect(fp.vm.getFormItem("city")).toBeTruthy();
    expect(fp.vm.formRef.fields.map((f) => f.prop)).toContain("city");
    // 当前 jsdom 下 async-validator 的失败链路会停在 validating（裸 ElForm 亦如此）。
    // 桩掉字段校验器，专注验证深层字段已注册、整表校验会调用它并透传失败结果。
    const cityField = fp.vm.formRef.getField("city");
    const cityValidation = vi
      .spyOn(cityField, "validate")
      .mockRejectedValue({ city: [{ message: "请输入城市" }] });
    await expect(fp.vm.validate()).rejects.toEqual({
      city: [{ message: "请输入城市" }],
    });
    expect(cityValidation).toHaveBeenCalledWith("");
    cityValidation.mockResolvedValue(true);

    const cityItem = wrapper
      .findAllComponents({ name: "ElFormItem" })
      .find((i) => i.props("label") === "城市");
    await cityItem.find("input").setValue("上海");
    await flushPromises();
    expect(formData.value.city).toBe("上海");
    expect(formData.value).not.toHaveProperty("children");
    expect(await fp.vm.validate()).toBe(true);
  });

  it("嵌套分组默认每层缩进 16px，支持动态修改且不影响旧扁平分组", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "一级",
          children: [
            {
              group: true,
              title: "二级",
              children: [
                {
                  group: true,
                  title: "三级",
                  children: [{ prop: "deep", label: "深层字段" }],
                },
              ],
            },
          ],
        },
      ],
    });
    await flushPromises();

    const nestedGroups = () => wrapper.findAll(".form-pro__group--nested");
    expect(nestedGroups().map((g) => g.attributes("data-group-depth"))).toEqual([
      "1",
      "2",
    ]);
    expect(nestedGroups().map((g) => g.element.style.paddingLeft)).toEqual([
      "16px",
      "16px",
    ]);
    expect(groupAt(wrapper, "0").element.style.paddingLeft).toBe("");

    await wrapper.setProps({ groupIndent: 24 });
    await flushPromises();
    expect(nestedGroups().map((g) => g.element.style.paddingLeft)).toEqual([
      "24px",
      "24px",
    ]);

    await wrapper.setProps({ groupIndent: "1.5rem" });
    await flushPromises();
    expect(nestedGroups().map((g) => g.element.style.paddingLeft)).toEqual([
      "1.5rem",
      "1.5rem",
    ]);

    await wrapper.setProps({ groupIndent: 0 });
    await flushPromises();
    expect(nestedGroups().map((g) => g.element.style.paddingLeft)).toEqual([
      "0px",
      "0px",
    ]);

    await wrapper.setProps({
      items: [{ group: true, title: "旧分组" }, { prop: "legacy", label: "旧字段" }],
    });
    await flushPromises();
    expect(wrapper.find(".form-pro__group--nested").exists()).toBe(false);
    expect(wrapper.find(".form-pro__group").element.style.paddingLeft).toBe("");
  });

  it("树形 allToggle 只切换当前分组子树，同级及其他顶层分组不受影响", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "根分组",
          allToggle: true,
          children: [
            {
              group: true,
              title: "左分组",
              allToggle: true,
              children: [
                {
                  group: true,
                  title: "左子分组",
                  children: [{ prop: "left", label: "左字段" }],
                },
              ],
            },
            {
              group: true,
              title: "右分组",
              allToggle: true,
              children: [{ prop: "right", label: "右字段" }],
            },
          ],
        },
        {
          group: true,
          title: "另一顶层",
          children: [{ prop: "other", label: "其他字段" }],
        },
      ],
    });
    await flushPromises();

    const root = () => groupAt(wrapper, "0");
    const left = () => groupAt(wrapper, "0.0");
    const grandchild = () => groupAt(wrapper, "0.0.0");
    const right = () => groupAt(wrapper, "0.1");
    const other = () => groupAt(wrapper, "1");
    const ownToggle = (group) =>
      group.findAll(".form-pro__group-toggle-all")[0];
    expect(wrapper.findAll(".form-pro__group-toggle-all").length).toBe(3);

    await ownToggle(left()).trigger("click");
    await flushPromises();
    expect(left().attributes("data-collapsed")).toBe("true");
    expect(grandchild().attributes("data-collapsed")).toBe("true");
    expect(root().attributes("data-collapsed")).toBe("false");
    expect(right().attributes("data-collapsed")).toBe("false");
    expect(other().attributes("data-collapsed")).toBe("false");
    expect(ownToggle(left()).text()).toContain("展开全部");
    expect(ownToggle(root()).text()).toContain("折叠全部");

    await ownToggle(left()).trigger("click");
    await flushPromises();
    expect(left().attributes("data-collapsed")).toBe("false");
    expect(grandchild().attributes("data-collapsed")).toBe("false");

    await ownToggle(right()).trigger("click");
    await flushPromises();
    expect(right().attributes("data-collapsed")).toBe("true");
    expect(left().attributes("data-collapsed")).toBe("false");
    await ownToggle(right()).trigger("click");
    await flushPromises();

    await ownToggle(root()).trigger("click");
    await flushPromises();
    for (const group of [root(), left(), grandchild(), right()]) {
      expect(group.attributes("data-collapsed")).toBe("true");
    }
    expect(other().attributes("data-collapsed")).toBe("false");
    expect(ownToggle(root()).text()).toContain("展开全部");

    await ownToggle(root()).trigger("click");
    await flushPromises();
    for (const group of [root(), left(), grandchild(), right()]) {
      expect(group.attributes("data-collapsed")).toBe("false");
    }
  });

  it("旧扁平 allToggle 保持切换整个表单的全部分组", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        { group: true, title: "G1", allToggle: true },
        { prop: "a", label: "A" },
        { group: true, title: "G2" },
        { prop: "b", label: "B" },
      ],
    });
    await flushPromises();

    const toggle = wrapper.find(".form-pro__group-toggle-all");
    const bodies = () => wrapper.findAll(".form-pro__group-body");
    expect(toggle.text()).toContain("折叠全部");
    await toggle.trigger("click");
    await flushPromises();
    expect(bodies().every((b) => b.classes().includes("is-collapsed"))).toBe(
      true,
    );
    expect(toggle.text()).toContain("展开全部");

    await toggle.trigger("click");
    await flushPromises();
    expect(bodies().every((b) => !b.classes().includes("is-collapsed"))).toBe(
      true,
    );
  });

  it("分组头与 allToggle 使用原生 button 并保留静态分组语义", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "根分组",
          allToggle: true,
          children: [
            {
              group: true,
              title: "子分组",
              children: [{ prop: "name", label: "姓名" }],
            },
          ],
        },
        { group: true, title: "静态分组", collapsible: false, children: [] },
      ],
    });
    await flushPromises();

    const header = wrapper.find(".form-pro__group-header-main");
    const body = () => wrapper.find(".form-pro__group-body");
    expect(header.element.tagName).toBe("BUTTON");
    expect(header.attributes("type")).toBe("button");
    expect(header.attributes("aria-expanded")).toBe("true");
    await header.trigger("click");
    await flushPromises();
    expect(body().classes()).toContain("is-collapsed");
    expect(header.attributes("aria-expanded")).toBe("false");
    await header.trigger("click");
    await flushPromises();
    expect(body().classes()).not.toContain("is-collapsed");

    const allToggle = wrapper.find(".form-pro__group-toggle-all");
    expect(allToggle.element.tagName).toBe("BUTTON");
    expect(allToggle.attributes("type")).toBe("button");
    await allToggle.trigger("click");
    await flushPromises();
    expect(
      wrapper
        .findAll(".form-pro__group-body")
        .slice(0, 2)
        .every((b) => b.classes().includes("is-collapsed")),
    ).toBe(true);
    await allToggle.trigger("click");
    await flushPromises();
    expect(body().classes()).not.toContain("is-collapsed");

    const staticHeader = wrapper.findAll(".form-pro__group-header-main").at(-1);
    expect(staticHeader.element.tagName).toBe("DIV");
    expect(staticHeader.attributes("role")).toBeUndefined();
    expect(staticHeader.attributes("tabindex")).toBeUndefined();
  });

  it("allToggle 兼容部分折叠、不可折叠分组、叶子分组及全局 API 联动", async () => {
    const wrapper = mountFormPro({
      modelValue: { staticField: "保留", leafField: "值" },
      items: [
        {
          group: true,
          title: "根分组",
          allToggle: true,
          children: [
            {
              group: true,
              title: "固定展开",
              collapsible: false,
              allToggle: true,
              fold: true,
              children: [{ prop: "staticField", label: "固定字段" }],
            },
            {
              group: true,
              title: "叶子分组",
              allToggle: true,
              fold: true,
              children: [{ prop: "leafField", label: "叶子字段" }],
            },
          ],
        },
      ],
    });
    await flushPromises();

    const root = () => groupAt(wrapper, "0");
    const staticGroup = () => groupAt(wrapper, "0.0");
    const leaf = () => groupAt(wrapper, "0.1");
    const rootToggle = () =>
      root().findAll(".form-pro__group-toggle-all")[0];
    const leafToggle = () =>
      leaf().findAll(".form-pro__group-toggle-all")[0];

    expect(wrapper.findAll(".form-pro__group-toggle-all").length).toBe(2);
    expect(staticGroup().find(".form-pro__group-toggle-all").exists()).toBe(
      false,
    );
    expect(root().attributes("data-collapsed")).toBe("false");
    expect(staticGroup().attributes("data-collapsed")).toBe("false");
    expect(leaf().attributes("data-collapsed")).toBe("true");
    expect(rootToggle().text()).toContain("折叠全部");
    expect(leafToggle().text()).toContain("展开全部");

    await rootToggle().trigger("click");
    await flushPromises();
    expect(root().attributes("data-collapsed")).toBe("true");
    expect(leaf().attributes("data-collapsed")).toBe("true");
    expect(staticGroup().attributes("data-collapsed")).toBe("false");
    expect(rootToggle().text()).toContain("展开全部");

    await rootToggle().trigger("click");
    await flushPromises();
    expect(root().attributes("data-collapsed")).toBe("false");
    expect(leaf().attributes("data-collapsed")).toBe("false");

    await leafToggle().trigger("click");
    await flushPromises();
    expect(leaf().attributes("data-collapsed")).toBe("true");
    expect(root().attributes("data-collapsed")).toBe("false");
    expect(wrapper.vm.allGroupsCollapsed).toBe(false);

    wrapper.vm.collapseAllGroups();
    await flushPromises();
    expect(wrapper.vm.allGroupsCollapsed).toBe(true);
    expect(rootToggle().text()).toContain("展开全部");
    expect(staticGroup().attributes("data-collapsed")).toBe("false");

    wrapper.vm.toggleAllGroups();
    await flushPromises();
    expect(wrapper.vm.allGroupsCollapsed).toBe(false);
    expect(root().attributes("data-collapsed")).toBe("false");
    expect(leaf().attributes("data-collapsed")).toBe("false");
    expect(staticGroup().attributes("data-collapsed")).toBe("false");
  });

  it("字段和子分组交错时保持顺序，并透传嵌套插槽、border 与 compact", async () => {
    const wrapper = mountFormPro(
      {
        modelValue: { a: "A值" },
        border: true,
        compact: true,
        alwaysShowTip: true,
        items: [
          {
            group: true,
            title: "根",
            slot: "rootExtra",
            children: [
              { prop: "a", label: "A", slot: "customA" },
              { slot: "nestedDivider" },
              {
                group: true,
                title: "子",
                slot: "childExtra",
                children: [
                  {
                    prop: "b",
                    label: "B",
                    tip: "B提示",
                    render: (ctx, h) => h("span", { class: "render-b" }, ctx.value),
                  },
                ],
              },
              { prop: "c", label: "C", itemRender: { name: "ElInput" } },
            ],
          },
        ],
      },
      {
        slots: {
          customA: ({ value }) => h("span", { class: "custom-a" }, value),
          nestedDivider: () => h("div", { class: "nested-divider" }, "嵌套分隔"),
          rootExtra: () => h("span", { class: "root-extra" }, "根扩展"),
          childExtra: () => h("span", { class: "child-extra" }, "子扩展"),
        },
      },
    );
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A", "B", "C"]);
    expect(wrapper.find(".custom-a").text()).toBe("A值");
    expect(wrapper.find(".nested-divider").text()).toBe("嵌套分隔");
    expect(wrapper.find(".root-extra").text()).toBe("根扩展");
    expect(wrapper.find(".child-extra").text()).toBe("子扩展");
    expect(wrapper.find(".form-pro--border.form-pro--compact").exists()).toBe(true);
    expect(wrapper.find(".form-pro__field-tip").text()).toBe("B提示");
    expect(wrapper.findAll(".form-pro__col--tight").length).toBeGreaterThan(0);
  });

  it("父子折叠互不改状态，父折叠不卸载字段也不触发 hiddenValue", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "A", b: "B", c: "C" },
      hiddenValue: "",
      items: [
        {
          group: true,
          title: "根",
          children: [
            { prop: "a", label: "A", itemRender: { name: "ElInput" } },
            {
              group: true,
              title: "子",
              fold: true,
              children: [
                { prop: "b", label: "B", itemRender: { name: "ElInput" } },
                {
                  group: true,
                  title: "孙",
                  children: [{ prop: "c", label: "C", itemRender: { name: "ElInput" } }],
                },
              ],
            },
          ],
        },
      ],
    });
    await flushPromises();
    const root = () => groupAt(wrapper, "0");
    const child = () => groupAt(wrapper, "0.1");
    const grand = () => groupAt(wrapper, "0.1.1");
    const submit = () => wrapper.vm.getSubmitData();
    const initialSubmit = submit();
    expect(ownBody(root()).classes()).not.toContain("is-collapsed");
    expect(ownBody(child()).classes()).toContain("is-collapsed");

    await ownHeader(root()).trigger("click");
    await flushPromises();
    expect(ownBody(root()).classes()).toContain("is-collapsed");
    expect(ownBody(child()).classes()).toContain("is-collapsed");
    expect(ownBody(grand()).classes()).not.toContain("is-collapsed");
    expect(labels(wrapper)).toEqual(["A", "B", "C"]);
    expect(submit()).toEqual(initialSubmit);

    await ownHeader(root()).trigger("click");
    await ownHeader(child()).trigger("click");
    await flushPromises();
    expect(ownBody(root()).classes()).not.toContain("is-collapsed");
    expect(ownBody(child()).classes()).not.toContain("is-collapsed");

    wrapper.vm.collapseAllGroups();
    await flushPromises();
    expect(wrapper.vm.allGroupsCollapsed).toBe(true);
    for (const path of ["0", "0.1", "0.1.1"]) {
      expect(ownBody(groupAt(wrapper, path)).classes()).toContain("is-collapsed");
    }
    wrapper.vm.expandAllGroups();
    await flushPromises();
    expect(wrapper.vm.allGroupsCollapsed).toBe(false);
    expect(wrapper.findAll(".form-pro__group-body.is-collapsed")).toHaveLength(0);
    expect(submit()).toEqual(initialSubmit);
  });

  it("父子重名分组按 DFS 首个标题操作，点击子分组不影响父分组", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "重名",
          children: [
            {
              group: true,
              title: "重名",
              children: [{ prop: "a", label: "A", itemRender: { name: "ElInput" } }],
            },
          ],
        },
      ],
    });
    await flushPromises();
    wrapper.vm.toggleGroup("重名");
    await flushPromises();
    expect(ownBody(groupAt(wrapper, "0")).classes()).toContain("is-collapsed");
    expect(ownBody(groupAt(wrapper, "0.0")).classes()).not.toContain("is-collapsed");

    wrapper.vm.expandAllGroups();
    await ownHeader(groupAt(wrapper, "0.0")).trigger("click");
    await flushPromises();
    expect(ownBody(groupAt(wrapper, "0")).classes()).not.toContain("is-collapsed");
    expect(ownBody(groupAt(wrapper, "0.0")).classes()).toContain("is-collapsed");
  });

  it("嵌套字段遵循 hiddenValue 与 onlyRequired，恢复可见后保留内部原值", async () => {
    const wrapper = mountFormPro({
      modelValue: { a: "A", b: "B", c: "C" },
      hiddenValue: "",
      onlyRequired: false,
      items: [
        {
          group: true,
          title: "根",
          children: [
            { prop: "a", label: "A", rules: [{ required: true }], itemRender: { name: "ElInput" } },
            {
              group: true,
              title: "子",
              children: [
                { prop: "b", label: "B", itemRender: { name: "ElInput" } },
                {
                  group: true,
                  title: "孙",
                  children: [
                    { prop: "c", label: "C", rules: [{ required: true }], visible: false, itemRender: { name: "ElInput" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    await flushPromises();
    expect(wrapper.vm.getSubmitData()).toMatchObject({ a: "A", b: "B", c: "" });
    await wrapper.setProps({ onlyRequired: true });
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A"]);
    expect(wrapper.vm.getSubmitData()).toMatchObject({ a: "A", b: "B", c: "" });

    wrapper.vm.updateItems("c", { visible: true });
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A", "C"]);
    expect(wrapper.vm.getSubmitData()).toMatchObject({ a: "A", b: "B", c: "C" });
  });

  it("嵌套 optionsSource 首次加载及依赖变化均生效", async () => {
    const fetch = vi.fn(async ({ deps }) => [{ label: `选项${deps[0]}`, value: deps[0] }]);
    const resource = {
      prop: "resource",
      label: "资源",
      itemRender: { name: "ElSelect", options: [] },
      optionsSource: { deps: ["kind"], fetch },
    };
    const wrapper = mountFormPro({
      modelValue: { kind: "A", resource: "A" },
      items: [
        {
          group: true,
          title: "根",
          children: [
            { prop: "kind", label: "类型", itemRender: { name: "ElInput" } },
            { group: true, title: "子", children: [resource] },
          ],
        },
      ],
    });
    await flushPromises();
    await flushPromises();
    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ deps: ["A"] }));
    expect(resource.itemRender.options).toEqual([{ label: "选项A", value: "A" }]);
    expect(resource.itemRender.props.loading).toBe(false);

    wrapper.vm.formData.kind = "B";
    await flushPromises();
    await flushPromises();
    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ deps: ["B"] }));
    expect(wrapper.vm.formData.resource).toBe("");
    expect(resource.itemRender.options).toEqual([{ label: "选项B", value: "B" }]);
  });

  it("动态增删改递归生效，删除分组会清理全部后代字段值", async () => {
    const items = [
      {
        group: true,
        title: "根",
        children: [
          { prop: "a", label: "A", itemRender: { name: "ElInput" } },
          {
            group: true,
            title: "子",
            children: [
              { prop: "b", label: "B", itemRender: { name: "ElInput" } },
              {
                group: true,
                title: "孙",
                children: [{ prop: "c", label: "C", itemRender: { name: "ElInput" } }],
              },
            ],
          },
        ],
      },
    ];
    const wrapper = mountFormPro({ modelValue: {}, items });
    await flushPromises();
    wrapper.vm.addItems({ prop: "x", label: "X", itemRender: { name: "ElInput" } }, { after: "a" });
    wrapper.vm.addItems({ prop: "y", label: "Y", itemRender: { name: "ElSwitch" } }, { before: "b" });
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A", "X", "Y", "B", "C"]);
    expect(wrapper.vm.formData.x).toBe("");
    expect(wrapper.vm.formData.y).toBe(false);

    wrapper.vm.updateItems("c", { visible: false });
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A", "X", "Y", "B"]);
    const removed = wrapper.vm.removeItems((i) => i.group === true && i.title === "子");
    expect(removed.map((i) => i.prop || i.title)).toEqual(["子", "y", "b", "孙", "c"]);
    await flushPromises();
    expect(labels(wrapper)).toEqual(["A", "X"]);
    expect(wrapper.vm.formData).not.toHaveProperty("y");
    expect(wrapper.vm.formData).not.toHaveProperty("b");
    expect(wrapper.vm.formData).not.toHaveProperty("c");
    expect(wrapper.vm.formData).toHaveProperty("a");
    expect(wrapper.vm.formData).toHaveProperty("x");
  });

  it("每个嵌套分组的 folding 状态独立", async () => {
    const wrapper = mountFormPro({
      modelValue: {},
      items: [
        {
          group: true,
          title: "根",
          children: [
            { prop: "rootFold", label: "根折叠项", folding: true, itemRender: { name: "ElInput" } },
            { collapseNode: true },
            {
              group: true,
              title: "子",
              children: [
                { prop: "childFold", label: "子折叠项", folding: true, itemRender: { name: "ElInput" } },
                { collapseNode: true },
              ],
            },
          ],
        },
      ],
    });
    await flushPromises();
    expect(labels(wrapper)).toEqual([]);
    const buttons = wrapper.findAll(".form-pro__collapse-btn");
    expect(buttons).toHaveLength(2);
    await buttons[1].trigger("click");
    await flushPromises();
    expect(labels(wrapper)).toEqual(["子折叠项"]);
    await wrapper.findAll(".form-pro__collapse-btn")[0].trigger("click");
    await flushPromises();
    expect(labels(wrapper)).toEqual(["根折叠项", "子折叠项"]);
  });
});
