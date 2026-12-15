// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";

const COLUMNS = [
  { field: "name", title: "姓名" },
  { field: "age", title: "年龄" },
];

const STORE_DATA = {
  visibleData: { age: false },
  sortData: ["name"],
};

const mountTable = (props = {}) => {
  const g = createVxeGridStub();
  const wrapper = mount(TablePro, {
    props: {
      columns: COLUMNS,
      data: [{ id: 1, name: "a", age: 1 }],
      pagination: false,
      tableId: "prefetchTable",
      ...props,
    },
    global: {
      stubs: {
        "vxe-grid": g.stub,
        "vxe-button": true,
        "el-pagination": ElPaginationStub,
      },
    },
  });
  return { wrapper, grid: g };
};

const gridAttrs = (wrapper) => wrapper.findComponent({ name: "VxeGridStub" }).vm.$attrs;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe("TablePro 列配置预取（customLoadMethod）", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("未配置 customLoadMethod：立即渲染表格，无骨架屏、无 restoreStore", async () => {
    const { wrapper, grid } = mountTable();
    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    await flushPromises();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
    expect(gridAttrs(wrapper).customConfig.restoreStore).toBeUndefined();
    expect(wrapper.vm.customStoreReady).toBe(true);
  });

  it("配置就绪前渲染骨架屏，就绪后由 restoreStore 在列初始化阶段提供快照", async () => {
    const load = vi.fn(() => Promise.resolve(STORE_DATA));
    const { wrapper, grid } = mountTable({ customLoadMethod: load });

    // 首次渲染：骨架屏，表格尚未挂载
    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(true);
    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(false);

    await flushPromises();

    expect(load).toHaveBeenCalledWith({ id: "prefetchTable" });
    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    // vxe 在列初始化阶段调用 restoreStore，拿到即已存快照（无需事后 setCustomStoreData）
    const attrs = gridAttrs(wrapper);
    expect(typeof attrs.customConfig.restoreStore).toBe("function");
    expect(attrs.customConfig.restoreStore({ $table: null, id: "prefetchTable" })).toEqual(STORE_DATA);
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
  });

  it("加载超时按默认列渲染，restoreStore 不返回快照，迟到的结果不再生效", async () => {
    const load = vi.fn(() => wait(80).then(() => STORE_DATA));
    const { wrapper, grid } = mountTable({ customLoadMethod: load, customLoadTimeout: 10 });

    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(true);
    await wait(40);
    await flushPromises();

    // 超时后表格可用，且未套用配置
    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();

    // 迟到结果被丢弃
    await wait(80);
    await flushPromises();
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
  });

  it("加载抛错时回退默认列，不阻塞表格渲染", async () => {
    const load = vi.fn(() => Promise.reject(new Error("api down")));
    const { wrapper, grid } = mountTable({ customLoadMethod: load });
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
  });

  it("返回 null（无已存配置）时也渲染表格，不恢复配置", async () => {
    const load = vi.fn(() => Promise.resolve(null));
    const { wrapper, grid } = mountTable({ customLoadMethod: load });
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
  });

  it("预取模式开启 storage 并注入 restoreStore；保存方法存在时一并挂 updateStore", async () => {
    const onlyLoad = mountTable({ customLoadMethod: () => Promise.resolve(null) });
    await flushPromises();
    const onlyLoadAttrs = gridAttrs(onlyLoad.wrapper).customConfig;
    expect(onlyLoadAttrs.storage).toBe(true);
    expect(typeof onlyLoadAttrs.restoreStore).toBe("function");
    expect(onlyLoadAttrs.updateStore).toBeUndefined();

    const save = vi.fn();
    const withSave = mountTable({
      customLoadMethod: () => Promise.resolve(null),
      customSaveMethod: save,
    });
    await flushPromises();
    const attrs = gridAttrs(withSave.wrapper).customConfig;
    expect(attrs.storage).toBe(true);
    expect(typeof attrs.updateStore).toBe("function");
    expect(typeof attrs.restoreStore).toBe("function");
  });

  it("reloadCustomStore 重新预取并通过 setCustomStoreData 套用最新配置", async () => {
    const next = { visibleData: { name: false } };
    const load = vi
      .fn()
      .mockResolvedValueOnce(STORE_DATA)
      .mockResolvedValueOnce(next);
    const { wrapper, grid } = mountTable({ customLoadMethod: load });
    await flushPromises();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);

    await wrapper.vm.reloadCustomStore();
    await flushPromises();

    expect(load).toHaveBeenCalledTimes(2);
    expect(grid.mock.calls.setCustomStoreData).toEqual([next]);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(next);
  });

  it("卸载后迟到的预取结果不会生效", async () => {
    const load = vi.fn(() => wait(30).then(() => STORE_DATA));
    const { wrapper, grid } = mountTable({ customLoadMethod: load });
    wrapper.unmount();
    await wait(50);
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);
  });
});

describe("TablePro 骨架屏：行数按容器高度自适应", () => {
  class MockResizeObserver {
    static instances = [];

    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      MockResizeObserver.instances.push(this);
    }

    observe(target) {
      this.target = target;
    }

    disconnect() {
      this.disconnected = true;
    }

    trigger() {
      this.callback([{ target: this.target }], this);
    }
  }

  let mockHeight = 0;
  const originalDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "clientHeight",
  );

  beforeEach(() => {
    MockResizeObserver.instances = [];
    globalThis.ResizeObserver = MockResizeObserver;
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => mockHeight,
    });
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(HTMLElement.prototype, "clientHeight", originalDescriptor);
    } else {
      delete HTMLElement.prototype.clientHeight;
    }
    delete globalThis.ResizeObserver;
    mockHeight = 0;
  });

  it("按容器高度计算行数：511px → 10 行", async () => {
    mockHeight = 511;
    const { wrapper } = mountTable({ customLoadMethod: () => new Promise(() => {}) });
    await flushPromises();

    expect(wrapper.findAll(".table-pro__custom-loading-row")).toHaveLength(10);
  });

  it("容器高度变化后重新计算行数：851px → 17 行", async () => {
    mockHeight = 511;
    const { wrapper } = mountTable({ customLoadMethod: () => new Promise(() => {}) });
    await flushPromises();
    expect(wrapper.findAll(".table-pro__custom-loading-row")).toHaveLength(10);

    mockHeight = 851;
    MockResizeObserver.instances[0].trigger();
    await flushPromises();

    expect(wrapper.findAll(".table-pro__custom-loading-row")).toHaveLength(17);
  });

  it("高度过小时行数兜底为最小值 3 行", async () => {
    mockHeight = 120;
    const { wrapper } = mountTable({ customLoadMethod: () => new Promise(() => {}) });
    await flushPromises();

    expect(wrapper.findAll(".table-pro__custom-loading-row")).toHaveLength(3);
  });

  it("无布局信息（clientHeight 为 0）时保持默认 8 行", async () => {
    mockHeight = 0;
    const { wrapper } = mountTable({ customLoadMethod: () => new Promise(() => {}) });
    await flushPromises();

    expect(wrapper.findAll(".table-pro__custom-loading-row")).toHaveLength(8);
  });

  it("骨架消失后立即断开 ResizeObserver", async () => {
    let resolveLoad = null;
    const load = () => new Promise((resolve) => (resolveLoad = resolve));
    mockHeight = 511;
    const { wrapper } = mountTable({ customLoadMethod: load });
    await flushPromises();

    const observer = MockResizeObserver.instances[0];
    expect(observer.disconnected).toBe(false);

    resolveLoad(null);
    await flushPromises();

    expect(observer.disconnected).toBe(true);
    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    expect(wrapper.find(".table-pro__custom-loading-row").exists()).toBe(false);
  });
});
