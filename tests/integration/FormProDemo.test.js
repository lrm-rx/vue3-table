// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import FormProDemo from "../../src/views/FormProDemo.vue";

// 端到端回归：挂载真实 FormProDemo 页，验证原生事件演示链路
// （items 配置 → itemRender.events → ElInput emits → 工具栏展示）
describe("FormProDemo 页面级：原生事件演示", () => {
  it("type=企业 后，公司名称 focus/blur 触发 events 回调并更新展示", async () => {
    const wrapper = mount(FormProDemo, {
      global: {
        plugins: [[ElementPlus, { locale: zhCn }]],
        components: { ...ElementPlusIconsVue },
        mocks: { $message: { success: vi.fn(), error: vi.fn() } },
      },
    });
    await flushPromises();
    expect(wrapper.find('input[placeholder="请输入姓名"]').exists()).toBe(true);
    // 切换 type 为 企业（直接驱动表单内「类型」ElSelect）
    const typeSelect = wrapper
      .findAllComponents({ name: "ElSelect" })
      .find((s) => s.props("placeholder") === "请选择类型");
    expect(typeSelect).toBeTruthy();
    typeSelect.vm.$emit("update:modelValue", "company");
    await flushPromises();
    expect(
      wrapper.find('input[placeholder="请输入姓名（企业联系人）"]').exists(),
    ).toBe(true);
    // 找到公司名称输入框，触发原生 focus/blur
    const companyInput = wrapper.find('input[placeholder="请输入公司名称"]');
    expect(companyInput.exists()).toBe(true);
    await companyInput.trigger("focus");
    await flushPromises();
    await companyInput.trigger("blur");
    await flushPromises();
    expect(wrapper.html()).toContain("blur（公司名称）");
  });

  it("alwaysShowTip 开关：默认仅项级 true 显示，开启后继承项显示、项级 false 仍隐藏", async () => {
    const wrapper = mount(FormProDemo, {
      global: {
        plugins: [[ElementPlus, { locale: zhCn }]],
        components: { ...ElementPlusIconsVue },
        mocks: { $message: { success: vi.fn(), error: vi.fn() } },
      },
    });
    await flushPromises();
    const tipOf = (prop) =>
      wrapper.find(
        `[data-form-pro-tip-prop="${prop}"] .form-pro__field-tip`,
      );
    // 姓名项配置 alwaysShowTip:true，表单级默认 false 时仍显示。
    expect(tipOf("name").exists()).toBe(true);
    expect(tipOf("age").exists()).toBe(false);
    expect(tipOf("email").exists()).toBe(false);
    const toggle = wrapper
      .findAllComponents({ name: "ElSwitch" })
      .find((item) => item.classes().includes("always-show-tip-switch"));
    expect(toggle).toBeTruthy();

    toggle.vm.$emit("update:modelValue", true);
    await flushPromises();
    // 开启表单级后，继承项显示；邮箱项配置 false，仍保持按需显示。
    expect(tipOf("name").exists()).toBe(true);
    expect(tipOf("age").exists()).toBe(true);
    expect(tipOf("email").exists()).toBe(false);

    toggle.vm.$emit("update:modelValue", false);
    await flushPromises();
    expect(tipOf("name").exists()).toBe(true);
    expect(tipOf("age").exists()).toBe(false);
    expect(tipOf("email").exists()).toBe(false);
    wrapper.unmount();
  });
});
