// @vitest-environment jsdom
/**
 * 真实 vxe-grid 的插槽透传与 pager 布局回归：
 * - form / top / left / right / bottom / asideLeft / asideRight / empty 实际渲染
 * - 工具栏子插槽与 toolbarConfig.slots 自定义映射实际生效
 * - 父级 #toolbar 替代内置工具栏
 * - 移除 .table-pro__body 后 vxe-grid 为根直接子元素，分页渲染在 grid 的 pager 插槽内
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { h } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";

const COLUMNS = [{ field: "name", title: "姓名" }];
const ROWS = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  name: `name-${i + 1}`,
}));

beforeAll(() => {
  if (!global.ResizeObserver) {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!global.requestAnimationFrame) {
    global.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    global.cancelAnimationFrame = (id) => clearTimeout(id);
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  if (!window.matchMedia) {
    window.matchMedia = () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    });
  }
});

const wrappers = [];

const settle = async (ms = 40) => {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, ms));
  await flushPromises();
};

const mountTable = async ({ props = {}, slots = {}, attrs = {} } = {}) => {
  const wrapper = mount(TablePro, {
    attachTo: document.body,
    props: {
      columns: COLUMNS,
      data: [],
      pagination: false,
      showToolbar: false,
      autoColumnWidth: false,
      height: 260,
      ...props,
    },
    attrs,
    slots,
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  await settle(60);
  return wrapper;
};

afterEach(async () => {
  while (wrappers.length) {
    try {
      wrappers.pop().unmount();
    } catch {
      /* ignore */
    }
  }
  document.body.innerHTML = "";
  await flushPromises();
  vi.restoreAllMocks();
});

describe("真实 vxe-grid 顶层插槽透传", () => {
  it("form / top / left / right / bottom / aside / empty 渲染到对应区域", async () => {
    const slots = {
      form: () => h("div", { class: "real-form" }, "form"),
      top: () => h("div", { class: "real-top" }, "top"),
      left: () => h("div", { class: "real-left" }, "left"),
      right: () => h("div", { class: "real-right" }, "right"),
      bottom: () => h("div", { class: "real-bottom" }, "bottom"),
      asideLeft: () => h("div", { class: "real-aside-left" }, "aside-left"),
      asideRight: () => h("div", { class: "real-aside-right" }, "aside-right"),
      empty: () => h("div", { class: "real-empty" }, "empty"),
    };
    const wrapper = await mountTable({ slots });

    expect(wrapper.find(".vxe-grid--form-wrapper .real-form").text()).toBe("form");
    expect(wrapper.find(".vxe-grid--top-wrapper .real-top").text()).toBe("top");
    expect(wrapper.find(".vxe-grid--left-wrapper .real-left").text()).toBe("left");
    expect(wrapper.find(".vxe-grid--right-wrapper .real-right").text()).toBe("right");
    expect(wrapper.find(".vxe-grid--bottom-wrapper .real-bottom").text()).toBe("bottom");
    expect(
      wrapper.find(".vxe-grid--layout-aside-left-wrapper .real-aside-left").text(),
    ).toBe("aside-left");
    expect(
      wrapper.find(".vxe-grid--layout-aside-right-wrapper .real-aside-right").text(),
    ).toBe("aside-right");
    expect(wrapper.find(".real-empty").text()).toBe("empty");
    expect(wrapper.find(".table-pro__empty").exists()).toBe(false);
  });

  it("loading 插槽透传并收到 loading 作用域", async () => {
    const wrapper = await mountTable({
      props: { loading: true, data: ROWS },
      slots: {
        loading: (scope) =>
          h("div", { class: "real-loading" }, scope.loading ? "loading-on" : "loading-off"),
      },
    });

    expect(wrapper.find(".real-loading").text()).toBe("loading-on");
  });
});

describe("真实 vxe-grid 工具栏与 pager 布局", () => {
  it("工具栏新增子插槽可用，自定义 slots 映射覆盖默认映射", async () => {
    const wrapper = await mountTable({
      props: {
        showToolbar: true,
        data: ROWS,
        toolbarConfig: { slots: { tools: "myTools" } },
      },
      slots: {
        toolbarButtonPrefix: (scope) =>
          h(
            "span",
            { class: "real-prefix" },
            Array.isArray(scope.buttons) ? "prefix-ok" : "prefix-bad",
          ),
        toolbarButtonSuffix: () => h("span", { class: "real-suffix" }, "suffix"),
        toolbarTools: () => h("span", { class: "real-tools" }, "should-not-render"),
        toolbarToolPrefix: (scope) =>
          h(
            "span",
            { class: "real-tool-prefix" },
            Array.isArray(scope.tools) ? "tool-prefix-ok" : "tool-prefix-bad",
          ),
        myTools: (scope) =>
          h(
            "span",
            { class: "real-my-tools" },
            Array.isArray(scope.tools) ? "my-tools-ok" : "my-tools-bad",
          ),
      },
    });

    expect(wrapper.find(".vxe-toolbar").exists()).toBe(true);
    expect(wrapper.find(".vxe-button--prefix-wrapper .real-prefix").text()).toBe(
      "prefix-ok",
    );
    expect(wrapper.find(".vxe-button--suffix-wrapper .real-suffix").text()).toBe(
      "suffix",
    );
    expect(wrapper.find(".vxe-tool--prefix-wrapper .real-tool-prefix").text()).toBe(
      "tool-prefix-ok",
    );
    expect(wrapper.find(".vxe-tool--item-wrapper .real-my-tools").text()).toBe(
      "my-tools-ok",
    );
    expect(wrapper.find(".real-tools").exists()).toBe(false);
  });

  it("显式覆盖 toolbarConfig.slots.toolSuffix 时接管右侧尾部，内置按钮不渲染", async () => {
    const wrapper = await mountTable({
      props: {
        showToolbar: true,
        data: ROWS,
        columns: [{ field: "name", title: "姓名", filterType: "FilterInput" }],
        toolbarConfig: {
          wrapToggle: true,
          slots: { toolSuffix: "mySuffix" },
        },
      },
      slots: {
        mySuffix: () =>
          h("span", { class: "real-custom-tool-suffix" }, "custom-tail"),
        toolbarToolSuffix: () =>
          h("span", { class: "real-toolbar-tool-suffix" }, "should-not-render"),
      },
    });

    expect(wrapper.find(".real-custom-tool-suffix").text()).toBe("custom-tail");
    expect(wrapper.find(".real-toolbar-tool-suffix").exists()).toBe(false);
    expect(wrapper.find(".table-pro__toggle-wrap-btn").exists()).toBe(false);
    expect(wrapper.find(".table-pro__reset-filter-btn").exists()).toBe(false);
  });

  it("父级 #toolbar 可替代内置工具栏", async () => {
    const wrapper = await mountTable({
      props: { showToolbar: true, data: ROWS },
      slots: {
        toolbar: () => h("div", { class: "real-toolbar" }, "custom-toolbar"),
      },
    });

    expect(wrapper.find(".vxe-grid--toolbar-wrapper .real-toolbar").text()).toBe(
      "custom-toolbar",
    );
    expect(wrapper.find(".vxe-toolbar").exists()).toBe(false);
  });

  it("grid 为根直接子元素，分页渲染在 grid 的 pager 插槽中且可翻页", async () => {
    const wrapper = await mountTable({
      props: {
        data: ROWS,
        pagination: true,
        pagerConfig: { currentPage: 1, pageSize: 10, total: 12 },
      },
    });

    expect(wrapper.find(".table-pro__body").exists()).toBe(false);
    expect(
      [...wrapper.element.children].some((el) =>
        el.classList.contains("vxe-grid"),
      ),
    ).toBe(true);

    const grid = wrapper.find(".vxe-grid");
    expect(grid.find(".vxe-grid--pager-wrapper").exists()).toBe(true);
    expect(
      grid.find(".vxe-grid--pager-wrapper .table-pro-pagination").exists(),
    ).toBe(true);

    const next = wrapper.find(".vxe-grid--pager-wrapper .btn-next");
    expect(next.exists()).toBe(true);
    await next.trigger("click");
    await settle(60);
    expect(wrapper.find(".el-pager li.is-active").text()).toBe("2");
  });
});

describe("TablePro 属性透传回归", () => {
  it("已声明的 customFilterMethods 不泄漏到 DOM，未声明属性仍透传到 vxe-grid", async () => {
    const wrapper = await mountTable({
      props: { customFilterMethods: { name: () => [] } },
      attrs: {
        "data-undeclared": "keep",
        customXxxMethods: "keep-too",
      },
    });

    expect(wrapper.find(".table-pro").attributes("customfiltermethods")).toBeUndefined();
    const grid = wrapper.find(".vxe-grid");
    expect(grid.attributes("customfiltermethods")).toBeUndefined();
    expect(grid.attributes("customxxxmethods")).toBe("keep-too");
    expect(grid.attributes("data-undeclared")).toBe("keep");
    expect(wrapper.find(".table-pro").attributes("customxxxmethods")).toBeUndefined();
  });
});
