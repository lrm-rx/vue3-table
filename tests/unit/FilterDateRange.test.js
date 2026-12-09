// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { defineComponent, nextTick } from "vue";
import FilterDateRange from "../../src/components/tablePro/filters/FilterDateRange.vue";

// 以受控 stub 替换 el-date-picker：聚焦验证 FilterDateRange 的事件绑定与弹层修正，
// 与 Element Plus 内部实现（emits 声明 / attrs 透传 / popper 挂载）解耦
const DatePickerStub = defineComponent({
  name: "ElDatePicker",
  props: {
    modelValue: { type: Array, default: () => [] },
    popperStyle: { type: Object, default: () => ({}) },
    popperClass: { type: String, default: "" },
  },
  emits: ["focus", "visible-change", "update:modelValue"],
  template: "<div class='date-picker-stub' />",
});

const makeOption = () => ({ data: { values: [null, null] } });

// 在过滤浮层宿主内补充 footer / editor 元素并 mock 布局（jsdom 无真实布局），
// 模拟实测几何：footer.bottom=425.2、editor.bottom=381.6 → gap=43.6 → 下移 48px
const addPanelLayout = (host) => {
  const footer = document.createElement("div");
  footer.className = "filter-panel__footer";
  const editor = document.createElement("div");
  editor.className = "el-date-editor";
  host.append(editor, footer);
  footer.getBoundingClientRect = () => ({ bottom: 425.2 });
  editor.getBoundingClientRect = () => ({ bottom: 381.6 });
};

// 挂载到指定容器内，模拟「过滤浮层内」与「独立使用」两种场景
const mountIn = (host) => {
  document.body.appendChild(host);
  return mount(FilterDateRange, {
    props: { option: makeOption(), renderOpts: {} },
    global: { components: { "el-date-picker": DatePickerStub } },
    attachTo: host,
  });
};

describe("FilterDateRange 弹层遮挡修正", () => {
  it("弹层 z-index 提升为过滤浮层 +1，下移量经 CSS 变量写入（仅下方弹出生效），visible-change 重读", async () => {
    const host = document.createElement("div");
    host.className = "vxe-table--filter-wrapper is--active";
    host.style.zIndex = "3000";
    addPanelLayout(host);
    const wrapper = mountIn(host);
    const picker = wrapper.findComponent(DatePickerStub);
    expect(picker.props("popperStyle")).toEqual({});
    expect(picker.props("popperClass")).toBe("filter-date-range-popper");

    picker.vm.$emit("focus");
    await nextTick();
    // 下移量 = ceil(footer.bottom - editor.bottom) + 4 = ceil(43.6) + 4 = 48，
    // 以 CSS 变量写入 popper 内联样式，由全局 margin-top 规则按 bottom 方向应用
    expect(picker.props("popperStyle")).toEqual({
      zIndex: 3001,
      "--filter-date-range-gap": "48px",
    });

    // 浮层 z-index 随打开次数递增，再次打开时按最新值重读
    host.style.zIndex = "3500";
    picker.vm.$emit("visible-change", true);
    await nextTick();
    expect(picker.props("popperStyle")).toEqual({
      zIndex: 3501,
      "--filter-date-range-gap": "48px",
    });

    // visible-change 关闭（false）不重读、不改变已设置的值
    host.style.zIndex = "3999";
    picker.vm.$emit("visible-change", false);
    await nextTick();
    expect(picker.props("popperStyle")).toEqual({
      zIndex: 3501,
      "--filter-date-range-gap": "48px",
    });
    wrapper.unmount();
    host.remove();
  });

  it("独立使用（页面无激活过滤浮层）时不干预弹层层级与位置", async () => {
    const host = document.createElement("div");
    const wrapper = mountIn(host);
    const picker = wrapper.findComponent(DatePickerStub);
    picker.vm.$emit("focus");
    picker.vm.$emit("visible-change", true);
    await nextTick();
    expect(picker.props("popperStyle")).toEqual({});
    wrapper.unmount();
    host.remove();
  });

  it("浮层 z-index 为空/auto 或缺少 footer、editor 元素时安全跳过", async () => {
    const host = document.createElement("div");
    host.className = "vxe-table--filter-wrapper is--active";
    // 未设置 z-index（jsdom computed 为 ''）且无 footer/editor 元素
    const wrapper = mountIn(host);
    const picker = wrapper.findComponent(DatePickerStub);
    picker.vm.$emit("focus");
    await nextTick();
    expect(picker.props("popperStyle")).toEqual({});
    wrapper.unmount();
    host.remove();
  });
});
