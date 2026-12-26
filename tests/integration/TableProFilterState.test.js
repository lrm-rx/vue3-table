// @vitest-environment jsdom
/**
 * TablePro 规范过滤模型（v-model:filters / setFilterState）与 filterStorage
 * （localStorage / IndexedDB / api）集成测试：真实 vxe-grid + 真实 Element Plus。
 */
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import { reactive, nextTick } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";
import { createFilterStorageAdapter } from "../../src/components/tablePro/utils/filterStorage.js";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDb.js";

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const settle = async (ms = 60) => {
  await flushPromises();
  await nextTick();
  if (ms) await wait(ms);
  await flushPromises();
  await nextTick();
};

const waitUntil = async (fn, timeout = 2500) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await fn()) return true;
    await settle(40);
  }
  throw new Error("waitUntil timeout");
};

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
});

const wrappers = [];

const mountPro = async (props = {}, { settleMs = 100 } = {}) => {
  const wrapper = mount(TablePro, {
    attachTo: document.body,
    props: {
      pagination: false,
      showToolbar: false,
      autoColumnWidth: false,
      height: 320,
      ...props,
    },
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  if (settleMs) await settle(settleMs);
  return wrapper;
};

const makeRemoteApi = (rows = [{ id: 1, name: "张三", role: "admin" }]) =>
  vi.fn(async () => ({ list: rows, total: rows.length }));

const FILTER_COLUMNS = [
  { field: "name", title: "姓名", filterType: "FilterInput" },
  { field: "role", title: "角色", filterType: "FilterCheckbox" },
  { field: "age", title: "年龄", filterType: "FilterNumberRange" },
];

const snapshot = (filters, over = {}) => ({
  version: 1,
  filters,
  updatedAt: Date.now(),
  ...over,
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  while (wrappers.length) {
    const wrapper = wrappers.pop();
    try {
      wrapper.unmount();
    } catch {
      /* ignore */
    }
  }
  document.body.innerHTML = "";
  await flushPromises();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TablePro 规范过滤模型（v-model:filters / setFilterState）", () => {
  it("initParam.filters 初始默认值 → getFilterState / update:filters / 首屏请求参数一致", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      initParam: { filters: { name: "张", role: ["admin"], age: [18, 60] } },
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({
      name: "张",
      role: ["admin"],
      age: [18, 60],
    });
    expect(wrapper.vm.getFilterState()).toEqual({
      name: "张",
      role: ["admin"],
      age: [18, 60],
    });
    const updates = wrapper.emitted("update:filters") || [];
    expect(updates.at(-1)[0]).toEqual({
      name: "张",
      role: ["admin"],
      age: [18, 60],
    });
    const active = wrapper.vm
      .getFilterSortState()
      .filters.filter((f) => f.active)
      .map((f) => f.field);
    expect(active).toEqual(["name", "role", "age"]);
  });

  it("setFilterState：表单 → 表头过滤，触发一次新请求、同步表头 checked 与 v-model；同值不重复请求，force 可重查", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
    });
    expect(api).toHaveBeenCalledTimes(1);

    expect(wrapper.vm.setFilterState({ name: "张", role: ["admin"] })).toBe(true);
    await settle(80);
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls.at(-1)[0]).toMatchObject({
      pageNum: 1,
      name: "张",
      role: ["admin"],
    });
    expect(api.mock.calls.at(-1)[0].age).toBeUndefined();
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({
      name: "张",
      role: ["admin"],
    });
    const active = wrapper.vm
      .getFilterSortState()
      .filters.filter((f) => f.active)
      .map((f) => f.field);
    expect(active.sort()).toEqual(["name", "role"]);

    // 相同状态：不重复请求、不重复 emit
    const emitCount = wrapper.emitted("update:filters").length;
    expect(wrapper.vm.setFilterState({ name: "张", role: ["admin"] })).toBe(false);
    await settle(60);
    expect(api).toHaveBeenCalledTimes(2);
    expect(wrapper.emitted("update:filters").length).toBe(emitCount);

    // force：同值也重新查询
    expect(
      wrapper.vm.setFilterState({ name: "张", role: ["admin"] }, { force: true }),
    ).toBe(true);
    await settle(80);
    expect(api).toHaveBeenCalledTimes(3);

    // 清空：searchParam 中旧过滤 key 同步删除
    expect(wrapper.vm.setFilterState({})).toBe(true);
    await settle(80);
    const cleared = api.mock.calls.at(-1)[0];
    expect(cleared.name).toBeUndefined();
    expect(cleared.role).toBeUndefined();
    expect(cleared.age).toBeUndefined();
    expect(wrapper.vm.getFilterState()).toEqual({});
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({});

    // 仅新字段：不残留上次的 key
    wrapper.vm.setFilterState({ name: "李" });
    await settle(80);
    const onlyName = api.mock.calls.at(-1)[0];
    expect(onlyName.name).toBe("李");
    expect(onlyName.role).toBeUndefined();
  });

  it("v-model:filters 深度监听：父级改字段 / push / 删除 key → 自动写表头并重新查询，无重复请求", async () => {
    const model = reactive({});
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      filters: model,
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(wrapper.vm.getFilterState()).toEqual({});

    model.role = ["admin"];
    await settle(80);
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls.at(-1)[0].role).toEqual(["admin"]);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });

    model.role.push("editor");
    await settle(80);
    expect(api).toHaveBeenCalledTimes(3);
    expect(api.mock.calls.at(-1)[0].role).toEqual(["admin", "editor"]);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin", "editor"] });

    model.name = "张";
    await settle(80);
    expect(api.mock.calls.length).toBe(4);
    expect(api.mock.calls.at(-1)[0]).toMatchObject({
      name: "张",
      role: ["admin", "editor"],
    });

    delete model.role;
    await settle(80);
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张" });
    expect(api.mock.calls.at(-1)[0].role).toBeUndefined();

    // filters 置为 null 视为清空（初始化后的 prop 变化）
    await wrapper.setProps({ filters: null });
    await settle(80);
    expect(wrapper.vm.getFilterState()).toEqual({});
    expect(api.mock.calls.at(-1)[0].name).toBeUndefined();
  });

  it("v-model:filters 初始 prop 非空（无缓存）：按该 prop 过滤并回显，父级 v-model 回写一致", async () => {
    const api = makeRemoteApi();
    let current = { role: ["viewer"] };
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      filters: current,
      "onUpdate:filters": (v) => {
        current = v;
        wrapper.setProps({ filters: v });
      },
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].role).toEqual(["viewer"]);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["viewer"] });
  });

  it("v-model:filters 初始为 {}：initParam.filters 默认值经 update:filters 回填父级模型", async () => {
    let current = {};
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      initParam: { filters: { role: ["admin"] } },
      filters: current,
      "onUpdate:filters": (v) => {
        current = v;
      },
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].role).toEqual(["admin"]);
    expect(Array.isArray(current.role)).toBe(true);
    expect(current.role[0]).toBe("admin");
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
  });
});

describe("TablePro filterStorage：localStorage / IndexedDB / api（数据库）", () => {
  const STORAGE_KEY = "table-pro:filters:list-filters";

  it("localStorage 缓存：首屏首次请求直接带缓存条件（不先发默认请求），修改后自动保存，二次进入恢复", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(snapshot({ name: "缓存", role: ["admin"] })),
    );
    const api = makeRemoteApi();
    const props = {
      pagination: true,
      columns: FILTER_COLUMNS,
      initParam: { filters: { name: "默认", age: [18, 60] } },
      filterStorage: { mode: "localStorage", key: "list-filters", debounce: 0 },
    };
    const wrapper = await mountPro({ ...props, requestApi: api });
    // 有缓存时替换 initParam 默认值（而非叠加），且只发起一次请求
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({ name: "缓存", role: ["admin"] });
    expect(api.mock.calls[0][0].age).toBeUndefined();
    expect(wrapper.vm.getFilterState()).toEqual({ name: "缓存", role: ["admin"] });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({
      name: "缓存",
      role: ["admin"],
    });

    // 修改过滤条件 → 防抖 debounce=0 立即保存到 localStorage
    wrapper.vm.setFilterState({ name: "李" });
    await settle(100);
    expect(api.mock.calls.at(-1)[0]).toMatchObject({ name: "李" });
    expect(api.mock.calls.at(-1)[0].role).toBeUndefined();
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(raw.version).toBe(1);
    expect(raw.filters).toEqual({ name: "李" });
    expect(typeof raw.updatedAt).toBe("number");

    // 二次进入（重新挂载）恢复缓存条件
    wrapper.unmount();
    const api2 = makeRemoteApi();
    const wrapper2 = await mountPro({ ...props, requestApi: api2 });
    expect(api2).toHaveBeenCalledTimes(1);
    expect(api2.mock.calls[0][0]).toMatchObject({ name: "李" });
    expect(api2.mock.calls[0][0].role).toBeUndefined();
    expect(wrapper2.vm.getFilterState()).toEqual({ name: "李" });
  });

  it("localStorage 缓存版本不匹配 / 损坏数据 → 回退 initParam 默认值", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(snapshot({ name: "旧版本" }, { version: 1 })),
    );
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "list-filters", version: 2 },
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].name).toBe("默认");
    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });

    localStorage.setItem("table-pro:filters:broken", "{bad-json");
    const api2 = makeRemoteApi();
    await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api2,
      initParam: { filters: { name: "默认2" } },
      filterStorage: { mode: "localStorage", key: "broken" },
    });
    expect(api2.mock.calls[0][0].name).toBe("默认2");
  });

  it("localStorage 无缓存时使用 initParam 默认值；reset 到空对象保存为有效空缓存", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "no-cache", debounce: 0 },
    });
    expect(api.mock.calls[0][0].name).toBe("默认");
    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });

    wrapper.vm.setFilterState({});
    await settle(100);
    const raw = JSON.parse(localStorage.getItem("table-pro:filters:no-cache"));
    expect(raw.filters).toEqual({});
    // 空缓存是有效缓存：再次进入不应恢复 initParam 默认值
    const api2 = makeRemoteApi();
    const wrapper2 = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api2,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "no-cache" },
    });
    expect(api2.mock.calls[0][0].name).toBeUndefined();
    expect(wrapper2.vm.getFilterState()).toEqual({});
  });

  it("IndexedDB 缓存：await 恢复完成前不发请求，恢复后首屏请求带缓存；修改后写回", async () => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
    const idbConfig = {
      mode: "indexedDB",
      key: "idb-filters",
      indexedDB: { dbName: "test-filter-state-db" },
      debounce: 0,
    };
    const seed = createFilterStorageAdapter(idbConfig, "");
    await seed.save({ name: "索引", role: ["editor"] });

    const api = makeRemoteApi();
    const wrapper = mount(TablePro, {
      attachTo: document.body,
      props: {
        pagination: true,
        showToolbar: false,
        autoColumnWidth: false,
        height: 320,
        columns: FILTER_COLUMNS,
        requestApi: api,
        filterStorage: idbConfig,
      },
      global: { plugins: [ElementPlus, { install: setupVxeUI }] },
    });
    wrappers.push(wrapper);
    // 仅 microtask 后（IndexedDB 异步未完成）：不应先发一次无过滤请求
    await flushPromises();
    expect(api).not.toHaveBeenCalled();

    await waitUntil(() => api.mock.calls.length === 1);
    expect(api.mock.calls[0][0]).toMatchObject({ name: "索引", role: ["editor"] });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "索引", role: ["editor"] });

    wrapper.vm.setFilterState({ name: "新索引" });
    await settle(80);
    expect(api.mock.calls.at(-1)[0].name).toBe("新索引");
    await waitUntil(async () => {
      const loaded = await seed.load();
      return loaded && loaded.name === "新索引";
    });
    expect(await seed.load()).toEqual({ name: "新索引" });
  });

  it("api（数据库经接口）：load 恢复首屏条件、save 写回；load/save 失败抛 filter-storage-error 并继续", async () => {
    const transport = {
      get: vi.fn(async () => ({
        data: snapshot({ role: ["admin"] }),
      })),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
    };
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      filterStorage: {
        mode: "api",
        key: "api-filters",
        debounce: 0,
        api: {
          loadUrl: "/filters/load",
          saveUrl: "/filters/save",
          request: transport,
        },
      },
    });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].role).toEqual(["admin"]);
    expect(transport.get).toHaveBeenCalledWith(
      "/filters/load",
      { key: "api-filters", id: "api-filters", version: 1 },
      undefined,
    );

    wrapper.vm.setFilterState({ name: "API" });
    await settle(100);
    expect(api.mock.calls.at(-1)[0].name).toBe("API");
    const [url, body] = transport.post.mock.calls.at(-1);
    expect(url).toBe("/filters/save");
    expect(body).toMatchObject({
      key: "api-filters",
      version: 1,
      filters: { name: "API" },
    });

    // 加载失败：发 filter-storage-error(action=load)，回退默认值并继续首屏请求
    const loadError = new Error("load failed");
    const failTransport = {
      get: vi.fn(async () => {
        throw loadError;
      }),
      post: vi.fn(async () => {
        throw new Error("save failed");
      }),
      put: vi.fn(async () => ({})),
    };
    const api2 = makeRemoteApi();
    const wrapper2 = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api2,
      initParam: { filters: { name: "默认" } },
      filterStorage: {
        mode: "api",
        key: "api-fail",
        debounce: 0,
        api: { loadUrl: "/load", saveUrl: "/save", request: failTransport },
      },
    });
    expect(api2).toHaveBeenCalledTimes(1);
    expect(api2.mock.calls[0][0].name).toBe("默认");
    const errors = wrapper2.emitted("filter-storage-error") || [];
    expect(errors.some((e) => e[0].action === "load" && e[0].error === loadError)).toBe(
      true,
    );

    wrapper2.vm.setFilterState({ name: "新" });
    await settle(100);
    expect(api2.mock.calls.at(-1)[0].name).toBe("新");
    const errorsAfter = wrapper2.emitted("filter-storage-error") || [];
    expect(errorsAfter.some((e) => e[0].action === "save")).toBe(true);
  });

  it("自定义 load/save（custom）：load 超时回退默认值；防抖期间合并保存，卸载 flush 最后一次", async () => {
    const load = vi.fn(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ name: "很慢" }), 200);
        }),
    );
    const save = vi.fn(async () => {});
    const api = makeRemoteApi();
    const wrapper = await mountPro(
      {
        pagination: true,
        columns: FILTER_COLUMNS,
        requestApi: api,
        initParam: { filters: { name: "默认" } },
        filterStorage: {
          mode: "custom",
          key: "custom-key",
          load,
          save,
          loadTimeout: 20,
          debounce: 30,
        },
      },
      { settleMs: 160 },
    );
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].name).toBe("默认");
    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });

    wrapper.vm.setFilterState({ name: "第一" });
    wrapper.vm.setFilterState({ name: "第二" });
    await settle(80);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({
      key: "custom-key",
      version: 1,
      filters: { name: "第二" },
    });

    // debounce 窗口内的最后一次修改：卸载时 flush 保存
    save.mockClear();
    wrapper.vm.setFilterState({ name: "卸载前" });
    wrapper.unmount();
    await settle(20);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].filters).toEqual({ name: "卸载前" });
  });
});

describe("TablePro filterStorage + localFilterSort 静态数据", () => {
  it("有缓存时首屏本地数据即按缓存过滤；setFilterState 触发本地重算", async () => {
    localStorage.setItem(
      "table-pro:filters:local-list",
      JSON.stringify(snapshot({ role: ["admin"] })),
    );
    const rows = [
      { id: 1, name: "张三", role: "admin" },
      { id: 2, name: "李四", role: "viewer" },
      { id: 3, name: "王五", role: "admin" },
    ];
    const wrapper = await mountPro({
      columns: FILTER_COLUMNS,
      data: rows,
      localFilterSort: true,
      filterStorage: { mode: "localStorage", key: "local-list" },
      pagination: false,
    });
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
    await waitUntil(() => {
      const text = document.body.textContent || "";
      return text.includes("张三") && text.includes("王五") && !text.includes("李四");
    });

    wrapper.vm.setFilterState({ name: "李四" });
    await waitUntil(() => {
      const text = document.body.textContent || "";
      return text.includes("李四") && !text.includes("张三");
    });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "李四" });
  });
});

describe("真实表头过滤 UI ↔ 规范过滤模型（表头 → 表单方向）", () => {
  it("表头 FilterInput 面板输入并点击确定 → update:filters / 查询参数 / 持久化同步", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      filterStorage: {
        mode: "localStorage",
        key: "header-confirm",
        debounce: 0,
      },
    });
    expect(api).toHaveBeenCalledTimes(1);

    const filterBtn = document.querySelector(".vxe-cell--filter .vxe-filter--btn");
    expect(filterBtn).toBeTruthy();
    filterBtn.click();
    await settle(80);

    const input = document.querySelector(".vxe-table--filter-wrapper input");
    expect(input).toBeTruthy();
    input.value = "张";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(40);
    const confirmBtn = [
      ...document.querySelectorAll(".vxe-table--filter-wrapper button"),
    ].find((btn) => (btn.textContent || "").trim() === "确定");
    expect(confirmBtn).toBeTruthy();
    confirmBtn.click();
    await settle(120);

    expect(wrapper.vm.getFilterState()).toEqual({ name: "张" });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({ name: "张" });
    expect(api.mock.calls.at(-1)[0].name).toBe("张");
    const raw = JSON.parse(localStorage.getItem("table-pro:filters:header-confirm"));
    expect(raw.filters).toEqual({ name: "张" });
  });

  it("工具栏重置过滤 → 回到 initParam 默认值，update:filters / 请求 / 缓存同步", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      pagination: true,
      showToolbar: true,
      columns: FILTER_COLUMNS,
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: {
        mode: "localStorage",
        key: "toolbar-reset",
        debounce: 0,
      },
    });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });

    wrapper.vm.setFilterState({ role: ["admin"] });
    await settle(80);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });

    const resetBtn = document.querySelector(".table-pro__reset-filter-btn");
    expect(resetBtn).toBeTruthy();
    resetBtn.click();
    await settle(120);

    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({ name: "默认" });
    expect(api.mock.calls.at(-1)[0]).toMatchObject({ name: "默认" });
    expect(api.mock.calls.at(-1)[0].role).toBeUndefined();
    const raw = JSON.parse(localStorage.getItem("table-pro:filters:toolbar-reset"));
    expect(raw.filters).toEqual({ name: "默认" });
  });
});
