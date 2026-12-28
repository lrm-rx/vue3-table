// @vitest-environment jsdom
/**
 * vxe-grid 插槽透传：顶层 / 表格级具名插槽、empty 覆盖与兜底、工具栏子插槽映射。
 */
import { describe, it, expect } from "vitest";
import { h } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";

const COLUMNS = [
  { field: "name", title: "姓名" },
  { field: "role", title: "角色" },
];

// vxe-grid 顶层 / 表格级插槽（camelCase 与 kebab-case 别名均需透传）
const GRID_SLOT_NAMES = [
  "form",
  "toolbar",
  "top",
  "left",
  "right",
  "bottom",
  "loading",
  "tooltip",
  "rowDragIcon",
  "row-drag-icon",
  "columnDragIcon",
  "column-drag-icon",
  "headerTooltip",
  "header-tooltip",
  "footerTooltip",
  "footer-tooltip",
  "asideLeft",
  "aside-left",
  "asideRight",
  "aside-right",
];

const mountTablePro = async ({
  props = {},
  slots = {},
  renderAllSlots = true,
} = {}) => {
  const g = createVxeGridStub({ renderAllSlots });
  const wrapper = mount(TablePro, {
    props: {
      columns: COLUMNS,
      data: [],
      pagination: false,
      showToolbar: true,
      ...props,
    },
    slots,
    global: {
      stubs: {
        "vxe-grid": g.stub,
        "vxe-button": true,
        "el-pagination": ElPaginationStub,
      },
    },
  });
  await flushPromises();
  return { wrapper, grid: g };
};

const gridAttrs = (wrapper) =>
  wrapper.findComponent({ name: "VxeGridStub" }).vm.$attrs;

const gridSlots = (wrapper) =>
  wrapper.findComponent({ name: "VxeGridStub" }).vm.$slots;

describe("vxe-grid 顶层 / 表格级插槽透传", () => {
  it("父级提供的全部顶层插槽（含 camel/kebab 别名）都转发给 vxe-grid 并保留 scope", async () => {
    const slots = {};
    GRID_SLOT_NAMES.forEach((name) => {
      slots[name] = (scope) =>
        h("span", { class: "slot-probe" }, `${name}|${scope.$grid}|${scope.$gantt}`);
    });
    const { wrapper } = await mountTablePro({ slots });

    for (const name of GRID_SLOT_NAMES) {
      const el = wrapper.find(`.vxe-grid-slot[data-slot="${name}"] .slot-probe`);
      expect(el.exists(), `slot ${name} should be forwarded`).toBe(true);
      expect(el.text()).toBe(`${name}|stub-grid|stub-gantt`);
    }
    wrapper.unmount();
  });

  it("父级未提供时不创建顶层透传插槽，空态仍使用内置兜底", async () => {
    const { wrapper } = await mountTablePro();

    const forwarded = Object.keys(gridSlots(wrapper)).filter((name) =>
      GRID_SLOT_NAMES.includes(name),
    );
    expect(forwarded).toEqual([]);

    // 未提供工具栏子插槽时不额外创建（按钮 / 内置 toolSuffix 始终存在）
    expect(gridSlots(wrapper).toolbarButtonPrefix).toBeUndefined();
    expect(gridSlots(wrapper).toolbarButtonSuffix).toBeUndefined();
    expect(gridSlots(wrapper).toolbarTools).toBeUndefined();
    expect(gridSlots(wrapper).toolbarToolPrefix).toBeUndefined();
    expect(gridSlots(wrapper).toolbarButtons).toBeTruthy();
    expect(gridSlots(wrapper).toolbarToolSuffix).toBeTruthy();

    expect(wrapper.find(".table-pro__empty").text()).toContain("暂无数据");
    wrapper.unmount();
  });

  it("父级 #empty 可覆盖内置空态，并收到 vxe-grid 传入的 scope", async () => {
    const { wrapper } = await mountTablePro({
      slots: {
        empty: (scope) =>
          h("div", { class: "custom-empty" }, `自定义空态|${scope.$grid}`),
      },
    });

    expect(wrapper.find(".custom-empty").text()).toBe("自定义空态|stub-grid");
    expect(wrapper.find(".table-pro__empty").exists()).toBe(false);
    wrapper.unmount();
  });
});

describe("工具栏子插槽透传与映射", () => {
  it("toolbarButtonPrefix / toolbarButtonSuffix / toolbarTools / toolbarToolPrefix 自动映射到 toolbarConfig.slots", async () => {
    const slots = {
      toolbarButtonPrefix: () => h("span", { class: "tb-prefix" }, "前缀"),
      toolbarButtonSuffix: () => h("span", { class: "tb-suffix" }, "后缀"),
      toolbarTools: () => h("span", { class: "tb-tools" }, "工具"),
      toolbarToolPrefix: () => h("span", { class: "tb-tool-prefix" }, "工具前缀"),
    };
    const { wrapper } = await mountTablePro({ slots });

    expect(gridAttrs(wrapper).toolbarConfig.slots).toMatchObject({
      buttons: "toolbarButtons",
      buttonPrefix: "toolbarButtonPrefix",
      buttonSuffix: "toolbarButtonSuffix",
      tools: "toolbarTools",
      toolPrefix: "toolbarToolPrefix",
      toolSuffix: "toolbarToolSuffix",
    });

    expect(wrapper.find(".tb-prefix").text()).toBe("前缀");
    expect(wrapper.find(".tb-suffix").text()).toBe("后缀");
    expect(wrapper.find(".tb-tools").text()).toBe("工具");
    expect(wrapper.find(".tb-tool-prefix").text()).toBe("工具前缀");
    wrapper.unmount();
  });

  it("toolbarConfig.slots 显式配置优先，字符串引用的自定义插槽名同样透传", async () => {
    const slots = {
      toolbarButtonPrefix: () => h("span", { class: "default-prefix" }, "默认映射"),
      toolbarToolPrefix: () => h("span", { class: "default-tool-prefix" }, "默认映射"),
      myButtonPrefix: () => h("span", { class: "my-button-prefix" }, "自定义按钮前缀"),
      myToolPrefix: () => h("span", { class: "my-tool-prefix" }, "自定义工具前缀"),
    };
    const { wrapper } = await mountTablePro({
      props: {
        toolbarConfig: {
          slots: {
            buttonPrefix: "myButtonPrefix",
            toolPrefix: "myToolPrefix",
          },
        },
      },
      slots,
    });

    expect(gridAttrs(wrapper).toolbarConfig.slots).toMatchObject({
      buttonPrefix: "myButtonPrefix",
      toolPrefix: "myToolPrefix",
      buttons: "toolbarButtons",
      toolSuffix: "toolbarToolSuffix",
    });
    // 字符串引用的自定义插槽名同样转发给 vxe-grid
    expect(gridSlots(wrapper).myButtonPrefix).toBeTruthy();
    expect(gridSlots(wrapper).myToolPrefix).toBeTruthy();
    expect(wrapper.find(".my-button-prefix").text()).toBe("自定义按钮前缀");
    expect(wrapper.find(".my-tool-prefix").text()).toBe("自定义工具前缀");
    wrapper.unmount();
  });
});
