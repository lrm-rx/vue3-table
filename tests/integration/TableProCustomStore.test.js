// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDb.js";
import { idbGetConfig, idbSetConfig } from "../../src/components/tablePro/utils/indexedDb.js";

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

describe("TablePro 列配置存储来源（customStoreMode）", () => {
  beforeEach(() => {
    localStorage.clear();
    globalThis.indexedDB = createFakeIndexedDB();
  });

  afterEach(() => {
    delete globalThis.indexedDB;
  });

  it("默认 localStorage 模式：不预取、无骨架，行为与旧版一致", () => {
    const { wrapper } = mountTable();

    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    const attrs = gridAttrs(wrapper).customConfig;
    expect(attrs.storage).toBe(false);
    expect(attrs.restoreStore).toBeUndefined();
    expect(attrs.updateStore).toBeUndefined();
  });

  it("customStorage 开启时仍走 vxe 内置 localStorage（无预取）", () => {
    const { wrapper } = mountTable({ customStorage: true });

    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    expect(gridAttrs(wrapper).customConfig.storage).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore).toBeUndefined();
  });

  it("indexedDB 模式：无需传 load/save，渲染前预取并由 restoreStore 套用", async () => {
    await idbSetConfig({ id: "prefetchTable", type: "body", storeData: STORE_DATA });

    const { wrapper } = mountTable({ customStoreMode: "indexedDB" });

    // 预取期间不挂载表格
    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(true);
    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(false);

    await wait(40);
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    const attrs = gridAttrs(wrapper).customConfig;
    expect(attrs.storage).toBe(true);
    expect(attrs.restoreStore({ id: "prefetchTable" })).toEqual(STORE_DATA);
  });

  it("indexedDB 模式无已存记录：按默认列渲染", async () => {
    const { wrapper } = mountTable({ customStoreMode: "indexedDB" });
    await wait(40);
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
  });

  it("indexedDB 模式：列配置变更经防抖写回 IndexedDB", async () => {
    const { wrapper } = mountTable({ customStoreMode: "indexedDB", customSaveDebounce: 0 });
    await wait(40);
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({
      $table: null,
      id: "prefetchTable",
      type: "body",
      storeData: STORE_DATA,
    });
    await wait(40);

    expect(await idbGetConfig("prefetchTable")).toEqual(STORE_DATA);
  });

  it("customIndexedDbConfig 可覆盖库名与仓库名", async () => {
    const config = { dbName: "custom-db", storeName: "custom-store" };
    const { wrapper } = mountTable({
      customStoreMode: "indexedDB",
      customIndexedDbConfig: config,
      customSaveDebounce: 0,
    });
    await wait(40);
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    await wait(40);

    expect(await idbGetConfig("prefetchTable", config)).toEqual(STORE_DATA);
    expect(globalThis.indexedDB.databases.has("custom-db")).toBe(true);
    expect(await idbGetConfig("prefetchTable")).toBeNull();
  });

  it("显式 customLoadMethod 优先于 customStoreMode", async () => {
    const load = vi.fn(() => Promise.resolve(STORE_DATA));
    const { wrapper } = mountTable({ customStoreMode: "indexedDB", customLoadMethod: load });
    await flushPromises();

    expect(load).toHaveBeenCalledWith({ id: "prefetchTable" });
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("环境不支持 indexedDB 时降级为默认列，不阻塞表格", async () => {
    delete globalThis.indexedDB;
    const { wrapper } = mountTable({ customStoreMode: "indexedDB" });
    await wait(20);
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
  });

  it("显式 indexedDB 模式优先于 customApiConfig 自动识别", async () => {
    await idbSetConfig({ id: "prefetchTable", type: "body", storeData: STORE_DATA });
    const request = {
      get: vi.fn(async () => ({ storeData: { visibleData: { name: false } } })),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
    };
    const { wrapper } = mountTable({
      customStoreMode: "indexedDB",
      customApiConfig: { loadUrl: "/cfg", request },
    });
    await wait(40);
    await flushPromises();

    expect(request.get).not.toHaveBeenCalled();
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("indexedDB 模式 reloadCustomStore 重新读取并套用最新配置", async () => {
    await idbSetConfig({ id: "prefetchTable", type: "body", storeData: STORE_DATA });
    const { wrapper, grid } = mountTable({ customStoreMode: "indexedDB" });
    await wait(40);
    await flushPromises();

    const next = { visibleData: { name: false } };
    await idbSetConfig({ id: "prefetchTable", type: "body", storeData: next });
    await wrapper.vm.reloadCustomStore();
    await flushPromises();

    expect(grid.mock.calls.setCustomStoreData).toEqual([next]);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(next);
  });

  it("indexedDB 模式：卸载时 flush 防抖窗口内未提交的变更", async () => {
    const { wrapper } = mountTable({ customStoreMode: "indexedDB", customSaveDebounce: 100 });
    await wait(40);
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({
      id: "prefetchTable",
      type: "body",
      storeData: STORE_DATA,
    });
    // 防抖未到期即卸载，应由 onBeforeUnmount 的 flush 写入
    wrapper.unmount();
    await wait(60);

    expect(await idbGetConfig("prefetchTable")).toEqual(STORE_DATA);
  });

  it("回归：仅传 customSaveMethod 时仍为 localStorage 模式（不预取）", () => {
    const save = vi.fn();
    const { wrapper } = mountTable({ customSaveMethod: save });

    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(false);
    const attrs = gridAttrs(wrapper).customConfig;
    expect(attrs.storage).toBe(true);
    expect(typeof attrs.updateStore).toBe("function");
    expect(attrs.restoreStore).toBeUndefined();
  });

  it("回归：customStorage + customSaveMethod 组合行为不变", () => {
    const { wrapper } = mountTable({ customStorage: true, customSaveMethod: vi.fn() });
    const attrs = gridAttrs(wrapper).customConfig;

    expect(attrs.storage).toBe(true);
    expect(typeof attrs.updateStore).toBe("function");
    expect(attrs.restoreStore).toBeUndefined();
  });
});

describe("TablePro 列配置接口模式（customStoreMode=api）", () => {
  const createTransport = (loadRes = { storeData: STORE_DATA }) => ({
    get: vi.fn(async () => loadRes),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => ({})),
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it("声明式配置：预取期间骨架屏，restoreStore 返回归一化后的快照", async () => {
    const request = createTransport({ data: { storeData: STORE_DATA } });
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", saveUrl: "/cfg", params: { scope: "demo" }, request },
    });

    expect(wrapper.find(".table-pro__custom-loading").exists()).toBe(true);
    await flushPromises();

    expect(request.get).toHaveBeenCalledWith(
      "/cfg",
      { id: "prefetchTable", scope: "demo" },
      undefined,
    );
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("未显式指定模式时，传 loadUrl 自动按接口模式预取", async () => {
    const request = createTransport();
    const { wrapper } = mountTable({ customApiConfig: { loadUrl: "/cfg", request } });
    await flushPromises();

    expect(request.get).toHaveBeenCalled();
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("列配置变更经防抖写回接口（默认 POST { id, type, storeData }）", async () => {
    const request = createTransport(null);
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", saveUrl: "/cfg", request },
      customSaveDebounce: 0,
    });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({
      id: "prefetchTable",
      type: "body",
      storeData: STORE_DATA,
    });
    await flushPromises();

    expect(request.post).toHaveBeenCalledWith(
      "/cfg",
      { id: "prefetchTable", type: "body", storeData: STORE_DATA },
      undefined,
    );
  });

  it("接口抛错时回退默认列，不阻塞表格渲染", async () => {
    const request = {
      get: vi.fn(async () => {
        throw new Error("500");
      }),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
    };
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", request },
    });
    await flushPromises();

    expect(wrapper.find(".vxe-grid-stub").exists()).toBe(true);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toBeUndefined();
  });

  it("只配 loadUrl（未配 saveUrl）时不接管落库", async () => {
    const request = createTransport(null);
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", request },
    });
    await flushPromises();

    expect(gridAttrs(wrapper).customConfig.updateStore).toBeUndefined();
  });

  it("显式 customLoadMethod 仍优先于接口模式配置", async () => {
    const load = vi.fn(() => Promise.resolve(STORE_DATA));
    const request = createTransport();
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customLoadMethod: load,
      customApiConfig: { loadUrl: "/cfg", request },
    });
    await flushPromises();

    expect(load).toHaveBeenCalled();
    expect(request.get).not.toHaveBeenCalled();
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("接口模式 reloadCustomStore 重新请求并套用最新配置", async () => {
    const next = { visibleData: { name: false } };
    const request = {
      get: vi
        .fn()
        .mockResolvedValueOnce({ storeData: STORE_DATA })
        .mockResolvedValueOnce({ storeData: next }),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
    };
    const { wrapper, grid } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", request },
    });
    await flushPromises();
    expect(grid.mock.calls.setCustomStoreData).toHaveLength(0);

    await wrapper.vm.reloadCustomStore();
    await flushPromises();

    expect(request.get).toHaveBeenCalledTimes(2);
    expect(grid.mock.calls.setCustomStoreData).toEqual([next]);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(next);
  });

  it("接口模式透传 loadMethod / normalize 配置", async () => {
    const request = {
      get: vi.fn(),
      post: vi.fn(async () => ({ payload: { cols: STORE_DATA } })),
      put: vi.fn(),
    };
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: {
        loadUrl: "/cfg",
        loadMethod: "post",
        normalize: (res) => res.payload.cols,
        request,
      },
    });
    await flushPromises();

    expect(request.get).not.toHaveBeenCalled();
    expect(request.post).toHaveBeenCalledWith("/cfg", { id: "prefetchTable" }, undefined);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("接口模式下 customSaveMethod 优先于内置提交", async () => {
    const save = vi.fn();
    const request = createTransport(null);
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", saveUrl: "/cfg", request },
      customSaveMethod: save,
      customSaveDebounce: 0,
    });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    await flushPromises();

    expect(save).toHaveBeenCalledWith({ id: "prefetchTable", storeData: STORE_DATA });
    expect(request.post).not.toHaveBeenCalled();
  });
});

describe("TablePro 列配置落库失败兜底（custom-store-error）", () => {
  it("保存方法 reject：抛事件并携带 error / params，不产生未处理拒绝", async () => {
    const error = new Error("save failed");
    const save = vi.fn(() => Promise.reject(error));
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 0 });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({
      id: "prefetchTable",
      type: "body",
      storeData: STORE_DATA,
    });
    await flushPromises();

    const events = wrapper.emitted("custom-store-error");
    expect(events).toHaveLength(1);
    expect(events[0][0].error).toBe(error);
    expect(events[0][0].params).toMatchObject({ id: "prefetchTable", type: "body" });
  });

  it("保存方法同步抛错：同样抛事件", () => {
    const error = new Error("sync boom");
    const save = vi.fn(() => {
      throw error;
    });
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 0 });

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });

    const events = wrapper.emitted("custom-store-error");
    expect(events).toHaveLength(1);
    expect(events[0][0].error).toBe(error);
  });

  it("接口模式内置提交失败：抛事件", async () => {
    const request = {
      get: vi.fn(async () => ({ storeData: null })),
      post: vi.fn(async () => {
        throw new Error("500");
      }),
      put: vi.fn(),
    };
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", saveUrl: "/cfg", request },
      customSaveDebounce: 0,
    });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    await flushPromises();

    expect(wrapper.emitted("custom-store-error")).toHaveLength(1);
  });

  it("防抖 flush 阶段保存失败：同样抛事件（延迟路径）", async () => {
    const save = vi.fn(() => Promise.reject(new Error("flush failed")));
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 20 });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    // 防抖未到期：尚未调用保存
    expect(save).not.toHaveBeenCalled();

    await wait(40);
    await flushPromises();

    expect(save).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted("custom-store-error")).toHaveLength(1);
  });

  it("接口模式支持直接传 axios 实例（GET 带 params、响应自动解包）", async () => {
    const axiosInstance = {
      defaults: {},
      interceptors: {},
      get: vi.fn(async () => ({ data: { code: 200, data: { storeData: STORE_DATA } } })),
      post: vi.fn(),
      put: vi.fn(),
    };
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: { loadUrl: "/cfg", request: axiosInstance },
    });
    await flushPromises();

    expect(axiosInstance.get).toHaveBeenCalledWith("/cfg", { params: { id: "prefetchTable" } });
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
  });

  it("防抖窗口内多次变更：只保存一次、只抛一次错误事件", async () => {
    const save = vi.fn(() => Promise.reject(new Error("boom")));
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 20 });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: { a: 1 } });
    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    await wait(40);
    await flushPromises();

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ id: "prefetchTable", storeData: STORE_DATA });
    expect(wrapper.emitted("custom-store-error")).toHaveLength(1);
  });

  it("保存成功（Promise resolve）不抛错误事件", async () => {
    const save = vi.fn(() => Promise.resolve());
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 0 });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    await flushPromises();

    expect(save).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted("custom-store-error")).toBeUndefined();
  });

  it("卸载时 flush 保存失败：不向外抛异常（不产生未处理拒绝）", async () => {
    const save = vi.fn(() => Promise.reject(new Error("unmount flush failed")));
    const { wrapper } = mountTable({ customSaveMethod: save, customSaveDebounce: 100 });
    await flushPromises();

    gridAttrs(wrapper).customConfig.updateStore({ id: "prefetchTable", storeData: STORE_DATA });
    // 卸载触发 flush，reject 已被组件内部捕获；若未捕获，vitest 会报未处理拒绝
    expect(() => wrapper.unmount()).not.toThrow();
    await wait(20);
    await flushPromises();

    expect(save).toHaveBeenCalledTimes(1);
  });

  it("axios 实例 + loadMethod=post + normalize 覆盖", async () => {
    const axiosInstance = {
      defaults: {},
      interceptors: {},
      get: vi.fn(),
      post: vi.fn(async () => ({ data: { payload: { cols: STORE_DATA } } })),
      put: vi.fn(),
    };
    const { wrapper } = mountTable({
      customStoreMode: "api",
      customApiConfig: {
        loadUrl: "/cfg",
        loadMethod: "post",
        normalize: (res) => res.data.payload.cols,
        request: axiosInstance,
      },
    });
    await flushPromises();

    expect(axiosInstance.get).not.toHaveBeenCalled();
    expect(axiosInstance.post).toHaveBeenCalledWith("/cfg", { id: "prefetchTable" }, undefined);
    expect(gridAttrs(wrapper).customConfig.restoreStore({})).toEqual(STORE_DATA);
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
