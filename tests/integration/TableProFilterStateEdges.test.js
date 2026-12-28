// @vitest-environment jsdom
/**
 * 规范过滤模型 / filterStorage 的边界集成测试：
 * - 父级 v-model 模型带额外字段时不被回写覆盖
 * - setFilterState 规范化输入、剔除空值/未知字段且不修改入参
 * - 程序化设置过滤时关闭已打开的面板并丢弃未确认草稿
 * - ttl 过期缓存回退默认值
 * - 慢保存期间的新变化：串行落库、只保留最后一次待保存状态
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

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async (ms = 60) => {
  await flushPromises();
  await nextTick();
  if (ms) await wait(ms);
  await flushPromises();
  await nextTick();
};
const waitUntil = async (fn, timeout = 3000) => {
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
const FILTER_COLUMNS = [
  { field: "name", title: "姓名", filterType: "FilterInput" },
  { field: "role", title: "角色", filterType: "FilterCheckbox" },
  { field: "age", title: "年龄", filterType: "FilterNumberRange" },
];
const makeRemoteApi = (rows = [{ id: 1, name: "张三", role: "admin" }]) =>
  vi.fn(async () => ({ list: rows, total: rows.length }));

const mountProRaw = (props = {}) => {
  const wrapper = mount(TablePro, {
    attachTo: document.body,
    props: {
      pagination: true,
      showToolbar: false,
      autoColumnWidth: false,
      height: 320,
      columns: FILTER_COLUMNS,
      ...props,
    },
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  return wrapper;
};

const mountPro = async (props = {}) => {
  const wrapper = mountProRaw(props);
  await settle(100);
  return wrapper;
};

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

describe("TablePro 规范过滤模型边界", () => {
  it("v-model 模型带入非过滤 / 嵌套字段：保留父级字段且不被规范化结果回写覆盖", async () => {
    const model = reactive({
      role: ["admin"],
      unrelated: "keep",
      nested: { level: 2 },
    });
    const api = makeRemoteApi();
    const wrapper = await mountPro({ requestApi: api, filters: model });

    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].role).toEqual(["admin"]);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
    // 初始 prop 与规范化状态一致：不应回写父级（也不因父级多余字段而 emit 覆盖它们）
    expect(wrapper.emitted("update:filters")).toBeUndefined();

    model.role.push("editor");
    await settle(80);
    expect(api.mock.calls.at(-1)[0].role).toEqual(["admin", "editor"]);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin", "editor"] });
    expect(model.unrelated).toBe("keep");
    expect(model.nested).toEqual({ level: 2 });
    expect(wrapper.emitted("update:filters")).toBeUndefined();
  });

});

describe("TablePro 规范过滤模型边界（输入规范化）", () => {
  it("setFilterState 规范化输入：trim、剔除空值/未知字段、不修改原对象，并同步规范模型", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({ requestApi: api });
    const input = {
      name: "  张  ",
      role: ["admin", "", null],
      age: [null, ""],
      unknownField: "drop-me",
    };

    expect(wrapper.vm.setFilterState(input)).toBe(true);
    await settle(80);
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    expect(api.mock.calls.at(-1)[0]).toMatchObject({ name: "张", role: ["admin"] });
    const params = api.mock.calls.at(-1)[0];
    expect(params.age).toBeUndefined();
    expect(params.unknownField).toBeUndefined();
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({
      name: "张",
      role: ["admin"],
    });

    // 不修改调用方入参（数组拷贝）
    expect(input.name).toBe("  张  ");
    expect(input.role).toEqual(["admin", "", null]);
    expect(input.age).toEqual([null, ""]);

    // 清空再设为非空字段
    expect(wrapper.vm.setFilterState({})).toBe(true);
    await settle(80);
    expect(wrapper.vm.getFilterState()).toEqual({});
    expect(api.mock.calls.at(-1)[0].name).toBeUndefined();

    // 只保留 setFilterState，不再导出同义别名 applyFilterState
    expect(wrapper.vm.applyFilterState).toBeUndefined();
  });

  it("已打开表头过滤面板的未确认草稿：setFilterState 时关闭面板并丢弃草稿，不回滚旧状态", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({ requestApi: api });
    expect(api).toHaveBeenCalledTimes(1);

    const filterBtn = document.querySelector(".vxe-cell--filter .vxe-filter--btn");
    expect(filterBtn).toBeTruthy();
    filterBtn.click();
    await waitUntil(() => !!document.querySelector(".vxe-table--filter-wrapper input"));
    const panelInput = document.querySelector(".vxe-table--filter-wrapper input");
    panelInput.value = "草稿";
    panelInput.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(60);

    expect(wrapper.vm.setFilterState({ role: ["admin"] })).toBe(true);
    await settle(100);

    // 草稿没有生效；新状态生效（面板关闭时不能把旧快照恢复回来）
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
    expect(api.mock.calls.at(-1)[0]).toMatchObject({ role: ["admin"] });
    expect(api.mock.calls.at(-1)[0].name).toBeUndefined();
    expect(document.querySelector(".vxe-table--filter-wrapper.is--active")).toBeNull();

    // 重新打开姓名过滤面板：输入框应回到未过滤的空值，草稿已被丢弃
    const filterBtnAgain = document.querySelector(
      ".vxe-cell--filter .vxe-filter--btn",
    );
    filterBtnAgain.click();
    await waitUntil(() => !!document.querySelector(".vxe-table--filter-wrapper input"));
    const reopenedInput = document.querySelector(".vxe-table--filter-wrapper input");
    expect(reopenedInput.value).toBe("");
  });

  it("filterStorage ttl：超过 ttl 的缓存视为无缓存，回退 initParam.filters 默认值且不报错", async () => {
    localStorage.setItem(
      "table-pro:filters:ttl-key",
      JSON.stringify({
        version: 1,
        filters: { name: "过期缓存" },
        updatedAt: Date.now() - 60_000,
      }),
    );
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "ttl-key", ttl: 1000 },
    });

    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].name).toBe("默认");
    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });
    expect(wrapper.emitted("filter-storage-error")).toBeUndefined();
  });

});

describe("TablePro 规范过滤模型边界（草稿与缓存）", () => {
  it("慢保存串行队列：保存进行中产生多次变化时只保留最后一次待保存状态，不并发写", async () => {
    const resolvers = [];
    const save = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      filterStorage: {
        mode: "custom",
        key: "slow-save",
        load: () => null,
        save,
        debounce: 0,
      },
    });

    wrapper.vm.setFilterState({ name: "第一" });
    await settle(30);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].filters).toEqual({ name: "第一" });

    // 首个保存尚未结束：两次变化只保留最后状态，等前一个 save 完成后再写
    wrapper.vm.setFilterState({ name: "第二" });
    await settle(20);
    wrapper.vm.setFilterState({ name: "第三" });
    await settle(30);
    expect(save).toHaveBeenCalledTimes(1);

    resolvers[0]();
    await settle(30);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].filters).toEqual({ name: "第三" });

    resolvers[1]();
    await settle(30);
    expect(save).toHaveBeenCalledTimes(2);
    expect(wrapper.vm.getFilterState()).toEqual({ name: "第三" });
  });

  it("对外 clearFilter()：清空过滤后规范模型 / 查询参数 / update:filters / 持久化同步", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      filterStorage: { mode: "localStorage", key: "clear-filter-sync", debounce: 0 },
    });
    wrapper.vm.setFilterState({ role: ["admin"] });
    await settle(100);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
    const before = api.mock.calls.length;

    await wrapper.vm.clearFilter();
    await waitUntil(
      () =>
        Object.keys(wrapper.vm.getFilterState()).length === 0 &&
        api.mock.calls.length === before + 1,
    );
    await settle(80);

    const params = api.mock.calls.at(-1)[0];
    expect(params.role).toBeUndefined();
    expect(params.name).toBeUndefined();
    expect(wrapper.vm.getFilterParams().params).toEqual({});
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({});
    const saved = JSON.parse(
      localStorage.getItem("table-pro:filters:clear-filter-sync"),
    );
    expect(saved.filters).toEqual({});
  });

});

describe("TablePro 规范过滤模型边界（保存队列与清空）", () => {
  it("对外 resetAllFilter()：恢复默认并同步规范模型 / 查询 / update:filters / 持久化", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "reset-all-sync", debounce: 0 },
    });
    wrapper.vm.setFilterState({ role: ["admin"] });
    await settle(100);
    expect(wrapper.vm.getFilterState()).toEqual({ role: ["admin"] });
    const before = api.mock.calls.length;

    const payload = wrapper.vm.resetAllFilter();
    expect(Array.isArray(payload.filters)).toBe(true);
    await waitUntil(
      () =>
        wrapper.vm.getFilterState().name === "默认" &&
        api.mock.calls.length === before + 1,
    );
    await settle(80);

    expect(wrapper.vm.getFilterState()).toEqual({ name: "默认" });
    expect(api.mock.calls.at(-1)[0]).toMatchObject({ name: "默认" });
    expect(api.mock.calls.at(-1)[0].role).toBeUndefined();
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({ name: "默认" });
    const saved = JSON.parse(localStorage.getItem("table-pro:filters:reset-all-sync"));
    expect(saved.filters).toEqual({ name: "默认" });
  });

  it("对外 resetColumnFilter({ field })：只重置该列为默认值并同步模型 / 查询 / 持久化", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      initParam: { filters: { name: "默认" } },
      filterStorage: { mode: "localStorage", key: "reset-column-sync", debounce: 0 },
    });
    wrapper.vm.setFilterState({ name: "新值", role: ["admin"] });
    await settle(100);
    expect(wrapper.vm.getFilterState()).toEqual({
      name: "新值",
      role: ["admin"],
    });
    const before = api.mock.calls.length;

    wrapper.vm.resetColumnFilter({ field: "name" });
    await waitUntil(
      () =>
        wrapper.vm.getFilterState().name === "默认" &&
        api.mock.calls.length === before + 1,
    );
    await settle(80);

    expect(wrapper.vm.getFilterState()).toEqual({
      name: "默认",
      role: ["admin"],
    });
    expect(api.mock.calls.at(-1)[0]).toMatchObject({
      name: "默认",
      role: ["admin"],
    });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({
      name: "默认",
      role: ["admin"],
    });
    const saved = JSON.parse(
      localStorage.getItem("table-pro:filters:reset-column-sync"),
    );
    expect(saved.filters).toEqual({ name: "默认", role: ["admin"] });
  });

});

describe("TablePro 规范过滤模型边界（重置）", () => {
  it("异步缓存加载期间父级先修改 filters：最新 prop 优先，不被迟到的旧缓存覆盖，首次请求使用最新条件", async () => {
    let resolveLoad;
    const load = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const model = reactive({});
    const save = vi.fn(async () => {});
    const api = makeRemoteApi();
    const wrapper = await mountPro({
      requestApi: api,
      filters: model,
      filterStorage: {
        mode: "custom",
        key: "pending-prop",
        load,
        save,
        loadTimeout: 2000,
      },
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(api).not.toHaveBeenCalled();

    // 缓存加载尚未返回：父级（用户）先改过滤条件
    model.name = "用户先输入";
    await settle(30);
    expect(api).not.toHaveBeenCalled();

    // 迟到的旧缓存返回：应被期间的用户变化覆盖，仅发起一次带最新条件的请求
    resolveLoad({ role: ["admin"] });
    await settle(100);
    expect(wrapper.vm.getFilterState()).toEqual({ name: "用户先输入" });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({ name: "用户先输入" });
    expect(api.mock.calls[0][0].role).toBeUndefined();
  });

  it("requestAuto=false：挂载不自动请求；调用 setFilterState 后按新条件请求，表头高亮且面板回显", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({ requestApi: api, requestAuto: false });
    expect(api).not.toHaveBeenCalled();
    expect(wrapper.vm.getFilterState()).toEqual({});

    expect(wrapper.vm.setFilterState({ name: "张", role: ["admin"] })).toBe(true);
    await settle(100);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({ name: "张", role: ["admin"] });
    const active = wrapper.vm
      .getFilterSortState()
      .filters.filter((item) => item.active)
      .map((item) => item.field)
      .sort();
    expect(active).toEqual(["name", "role"]);

    const filterBtn = document.querySelector(".vxe-cell--filter .vxe-filter--btn");
    expect(filterBtn).toBeTruthy();
    filterBtn.click();
    await waitUntil(() => !!document.querySelector(".vxe-table--filter-wrapper input"));
    expect(document.querySelector(".vxe-table--filter-wrapper input").value).toBe("张");
  });

});

describe("TablePro 规范过滤模型边界（异步缓存与首屏请求）", () => {
  it("setFilterState 在列就绪前调用：内部排队，就绪后应用最新状态并只请求一次（requestAuto=false）", async () => {
    const api = makeRemoteApi();
    const wrapper = mountProRaw({ requestApi: api, requestAuto: false });
    expect(wrapper.vm.setFilterState({ name: "先输入" })).toBe(true);
    expect(wrapper.vm.setFilterState({ name: "张", role: ["admin"] })).toBe(true);
    expect(api).not.toHaveBeenCalled();

    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "张",
    );
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({ name: "张", role: ["admin"] });
    expect(wrapper.emitted("update:filters").at(-1)[0]).toEqual({
      name: "张",
      role: ["admin"],
    });
  });

  it("customLoadMethod 预取期间调用 setFilterState：内部等待预取和列就绪后应用并请求", async () => {
    let resolveLoader;
    const loader = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoader = resolve;
        }),
    );
    const api = makeRemoteApi();
    const wrapper = mountProRaw({
      requestApi: api,
      requestAuto: false,
      tableId: "early-preload-filters",
      customLoadMethod: loader,
      customLoadTimeout: 2000,
    });
    expect(wrapper.vm.customStoreReady).toBe(false);
    expect(wrapper.vm.setFilterState({ name: "张", role: ["admin"] })).toBe(true);
    await settle(40);
    expect(api).not.toHaveBeenCalled();

    resolveLoader(null);
    await waitUntil(
      () =>
        wrapper.vm.customStoreReady === true &&
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "张",
    );
    expect(api.mock.calls[0][0]).toMatchObject({ name: "张", role: ["admin"] });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    expect(api).toHaveBeenCalledTimes(1);
  });

});

describe("TablePro 规范过滤模型边界（就绪前排队）", () => {
  it("customLoadMethod 异步预取 + 初始 filters + requestAuto：预取/列就绪后才首次请求并携带过滤", async () => {
    let resolveLoader;
    const loader = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoader = resolve;
        }),
    );
    const api = makeRemoteApi();
    const wrapper = mountProRaw({
      requestApi: api,
      filters: { name: "张", role: ["admin"] },
      tableId: "preload-initial-filters",
      customLoadMethod: loader,
      customLoadTimeout: 2000,
    });
    await settle(40);
    expect(api).not.toHaveBeenCalled();

    resolveLoader(null);
    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "张",
    );
    expect(api.mock.calls[0][0]).toMatchObject({ name: "张", role: ["admin"] });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("filterStorage 异步加载期间调用 setFilterState：方法状态覆盖迟到缓存，就绪后请求一次（requestAuto=false）", async () => {
    let resolveLoad;
    const load = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const save = vi.fn(async () => {});
    const api = makeRemoteApi();
    const wrapper = mountProRaw({
      requestApi: api,
      requestAuto: false,
      filterStorage: {
        mode: "custom",
        key: "pending-method",
        load,
        save,
        loadTimeout: 2000,
      },
    });
    expect(wrapper.vm.setFilterState({ name: "方法输入" })).toBe(true);
    await waitUntil(() => load.mock.calls.length === 1);
    expect(api).not.toHaveBeenCalled();

    resolveLoad({ role: ["admin"] });
    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "方法输入",
    );
    expect(wrapper.vm.getFilterState()).toEqual({ name: "方法输入" });
    expect(api.mock.calls[0][0]).toMatchObject({ name: "方法输入" });
    expect(api.mock.calls[0][0].role).toBeUndefined();
    expect(api).toHaveBeenCalledTimes(1);
  });

});

describe("TablePro 规范过滤模型边界（预取与异步加载）", () => {
  it("search(params) 就绪后：普通查询参数合并、filters 同步表头高亮并携带过滤参数", async () => {
    const api = makeRemoteApi();
    const wrapper = await mountPro({ requestApi: api, requestAuto: false });
    expect(api).not.toHaveBeenCalled();

    wrapper.vm.search({ keyword: "关键字", tenantId: 7 });
    await waitUntil(() => api.mock.calls.length === 1);
    expect(api.mock.calls[0][0]).toMatchObject({ keyword: "关键字", tenantId: 7 });

    wrapper.vm.search({
      keyword: "第二",
      filters: { name: "张", role: ["admin"] },
    });
    await waitUntil(
      () =>
        api.mock.calls.length === 2 &&
        wrapper.vm.getFilterState().name === "张",
    );
    expect(api.mock.calls[1][0]).toMatchObject({
      keyword: "第二",
      tenantId: 7,
      name: "张",
      role: ["admin"],
    });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });
    const filterBtn = document.querySelector(".vxe-cell--filter .vxe-filter--btn");
    filterBtn.click();
    await waitUntil(() => !!document.querySelector(".vxe-table--filter-wrapper input"));
    expect(document.querySelector(".vxe-table--filter-wrapper input").value).toBe("张");

    // 不带 filters 的 search(params) 不改变已有过滤条件；普通参数按合并语义保留
    wrapper.vm.search({ keyword: "第三" });
    await waitUntil(() => api.mock.calls.length === 3);
    expect(api.mock.calls[2][0]).toMatchObject({
      keyword: "第三",
      tenantId: 7,
      name: "张",
      role: ["admin"],
    });
    expect(wrapper.vm.getFilterState()).toEqual({ name: "张", role: ["admin"] });

    // 无参 search() 保持原 useTable.search 行为
    wrapper.vm.search();
    await waitUntil(() => api.mock.calls.length === 4);
  });

  it("search(params) 就绪前调用（含 filters）：内部排队就绪后应用过滤并只请求一次", async () => {
    const api = makeRemoteApi();
    const wrapper = mountProRaw({ requestApi: api, requestAuto: false });
    wrapper.vm.search({
      keyword: "早期",
      filters: { name: "张", role: ["admin"] },
    });
    expect(api).not.toHaveBeenCalled();

    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "张",
    );
    expect(api.mock.calls[0][0]).toMatchObject({
      keyword: "早期",
      name: "张",
      role: ["admin"],
    });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("search(params) 仅普通参数且就绪前调用：等待内部就绪后请求一次", async () => {
    const api = makeRemoteApi();
    const wrapper = mountProRaw({ requestApi: api, requestAuto: false });
    wrapper.vm.search({ keyword: "仅参数", tenantId: 9 });
    expect(api).not.toHaveBeenCalled();

    await waitUntil(() => api.mock.calls.length === 1);
    expect(api.mock.calls[0][0]).toMatchObject({
      keyword: "仅参数",
      tenantId: 9,
    });
    expect(api).toHaveBeenCalledTimes(1);
  });
});
