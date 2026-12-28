// @vitest-environment jsdom
/**
 * 过滤模型就绪前的排队组合边界：
 * - 就绪前同时存在 setFilterState 与 search({普通参数})：就绪后只请求一次，二者参数都生效
 * - 就绪前多次 search({ filters / 普通参数 })：只保留最后一次过滤 + 最后一次普通参数
 * - localFilterSort + requestApi：就绪前后 search({ filters }) 都只拉取一次远程当前页，
 *   过滤仍由本地完成（后端不参与过滤参数）
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";

const FILTER_COLUMNS = [
  { field: "name", title: "姓名", filterType: "FilterInput" },
  { field: "role", title: "角色", filterType: "FilterCheckbox" },
];

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const settle = async (ms = 60) => {
  await flushPromises();
  await wait(ms);
  await flushPromises();
};

const waitUntil = async (fn, timeout = 3000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await fn()) return true;
    await settle(40);
  }
  throw new Error("waitUntil timeout");
};

const wrappers = [];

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

beforeEach(() => {
  localStorage.clear();
});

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
  vi.unstubAllGlobals();
});

describe("过滤模型就绪前的排队组合", () => {
  it("setFilterState 与普通 search 参数同时排队：就绪后只请求一次且参数合并", async () => {
    let resolveLoad;
    const load = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const save = vi.fn(async () => {});
    const api = vi.fn(async () => ({
      list: [{ id: 1, name: "张三", role: "admin" }],
      total: 1,
    }));
    const wrapper = mountProRaw({
      requestApi: api,
      requestAuto: false,
      filterStorage: {
        mode: "custom",
        key: "pending-action-search",
        load,
        save,
        loadTimeout: 2000,
      },
    });

    expect(wrapper.vm.setFilterState({ name: "方法输入" })).toBe(true);
    wrapper.vm.search({ aa: "hello" });
    await waitUntil(() => load.mock.calls.length === 1);
    expect(api).not.toHaveBeenCalled();

    resolveLoad({ role: ["admin"] });
    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "方法输入",
    );

    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({
      name: "方法输入",
      aa: "hello",
    });
    expect(api.mock.calls[0][0].role).toBeUndefined();
  });
});

describe("过滤模型就绪前的查询与本地过滤", () => {
  it("就绪前多次 search：保留最后一次过滤条件和最后一次普通参数", async () => {
    let resolveLoader;
    const loader = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveLoader = resolve;
        }),
    );
    const api = vi.fn(async () => ({
      list: [{ id: 1, name: "张三", role: "admin" }],
      total: 1,
    }));
    const wrapper = mountProRaw({
      requestApi: api,
      requestAuto: false,
      customLoadMethod: loader,
      customLoadTimeout: 2000,
      tableId: "pending-multiple-search",
    });

    wrapper.vm.search({ filters: { name: "第一" }, aa: "one" });
    wrapper.vm.search({ filters: { name: "最终" } });
    wrapper.vm.search({ aa: "two" });
    expect(api).not.toHaveBeenCalled();

    await waitUntil(() => loader.mock.calls.length === 1);
    resolveLoader(null);
    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().name === "最终",
    );

    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toMatchObject({
      name: "最终",
      aa: "two",
    });
  });

  it("localFilterSort + requestApi：search(filters) 只拉取一次当前页，过滤在本地生效", async () => {
    const rows = [
      { id: 1, name: "张三", role: "admin" },
      { id: 2, name: "李四", role: "viewer" },
      { id: 3, name: "王五", role: "admin" },
    ];
    const api = vi.fn(async () => ({ list: rows, total: rows.length }));
    const wrapper = mountProRaw({
      requestApi: api,
      requestAuto: false,
      localFilterSort: true,
    });

    wrapper.vm.search({ filters: { role: ["admin"] } });
    expect(api).not.toHaveBeenCalled();

    await waitUntil(
      () =>
        api.mock.calls.length === 1 &&
        wrapper.vm.getFilterState().role?.length === 1,
    );
    await waitUntil(() => {
      const text = wrapper.text();
      return text.includes("张三") && text.includes("王五") && !text.includes("李四");
    });
    expect(api).toHaveBeenCalledTimes(1);

    // 就绪后再次 search(filters)：新增一次远程当前页请求，本地过滤随新条件更新
    wrapper.vm.search({ filters: { role: ["viewer"] } });
    await waitUntil(() => api.mock.calls.length === 2);
    await waitUntil(() => {
      const text = wrapper.text();
      return text.includes("李四") && !text.includes("张三") && !text.includes("王五");
    });
    expect(api).toHaveBeenCalledTimes(2);
  });
});
