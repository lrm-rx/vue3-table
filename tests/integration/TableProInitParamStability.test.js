// @vitest-environment jsdom
/**
 * initParam.filters 稳定性回归：
 * - 父级使用内联 :init-param="{ ... }" 时，重渲染不得把已清空/已修改的过滤状态重置为默认值
 * - 空缓存刷新后保持空过滤；角色缓存刷新后保持缓存值
 * - 列配置重建时保留当前过滤状态，不复活初始默认值
 * - 无缓存时 initParam.filters 仍作为初始默认值同步给 v-model:filters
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
import { defineComponent, ref } from "vue";
import { cloneDeep } from "lodash-es";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";

const FILTER_COLUMNS = [
  { field: "name", title: "姓名", filterType: "FilterInput" },
  { field: "role", title: "角色", filterType: "FilterCheckbox" },
];

const ROWS = [
  { id: 1, name: "张三", role: "admin" },
  { id: 2, name: "李四", role: "editor" },
  { id: 3, name: "王五", role: "viewer" },
];

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const settle = async (ms = 60) => {
  await flushPromises();
  await wait(ms);
  await flushPromises();
};

const waitUntil = async (fn, timeout = 4000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await fn()) return true;
    } catch {
      /* keep waiting */
    }
    await settle(40);
  }
  throw new Error("waitUntil timeout");
};

/**
 * 模拟真实页面：模板中的 initParam 是内联字面量，父级每次重渲染都会生成新对象。
 */
const InlineInitParamHost = defineComponent({
  name: "InlineInitParamHost",
  components: { TablePro },
  props: {
    columns: { type: Array, required: true },
    data: { type: Array, default: () => [] },
    defaults: { type: Object, default: () => ({}) },
    initialFilters: { type: Object, default: () => ({}) },
    storage: { type: Object, default: null },
  },
  setup(props) {
    const filters = ref(cloneDeep(props.initialFilters));
    const columnsRef = ref(cloneDeep(props.columns));
    const renderTick = ref(0);
    return { filters, columnsRef, renderTick };
  },
  template: `
    <div class="inline-init-host">
      <span class="inline-init-render-tick">{{ renderTick }}</span>
      <TablePro
        ref="tableRef"
        v-model:filters="filters"
        :columns="columnsRef"
        :data="data"
        :pagination="false"
        :show-toolbar="false"
        :auto-column-width="false"
        height="260"
        :init-param="{ filters: defaults, pageSize: 10 }"
        :filter-storage="storage"
      />
    </div>
  `,
});

const wrappers = [];

const mountHost = async (props = {}) => {
  const wrapper = mount(InlineInitParamHost, {
    attachTo: document.body,
    props: {
      columns: FILTER_COLUMNS,
      data: ROWS,
      defaults: { role: ["admin"] },
      initialFilters: { role: ["admin"] },
      ...props,
    },
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  await settle(80);
  return wrapper;
};

const tableOf = (wrapper) => wrapper.findComponent(TablePro).vm;
const activeFields = (wrapper) =>
  tableOf(wrapper)
    .getFilterSortState()
    .filters.filter((item) => item.active)
    .map((item) => item.field)
    .sort();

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

describe("initParam 内联对象与父级重渲染", () => {
  it("清空过滤后父组件重渲染，不会重新注入默认过滤", async () => {
    const wrapper = await mountHost();
    const table = tableOf(wrapper);
    await waitUntil(() => table.getFilterState().role?.[0] === "admin");
    expect(wrapper.vm.filters).toEqual({ role: ["admin"] });

    expect(table.setFilterState({}, { force: true })).toBe(true);
    await settle(120);
    // 主动触发父级重渲染，验证内联 initParam 重新生成对象也不会回填默认值
    wrapper.vm.renderTick += 1;
    await settle(100);

    expect(wrapper.vm.filters).toEqual({});
    expect(table.getFilterState()).toEqual({});
    expect(activeFields(wrapper)).toEqual([]);
  });

  it("父级普通重渲染后，用户已修改的过滤状态不被初始默认值覆盖", async () => {
    const wrapper = await mountHost();
    const table = tableOf(wrapper);
    await waitUntil(() => table.getFilterState().role?.[0] === "admin");

    expect(table.setFilterState({ name: "张" }, { force: true })).toBe(true);
    await settle(120);
    expect(wrapper.vm.filters).toEqual({ name: "张" });
    expect(table.getFilterState()).toEqual({ name: "张" });

    wrapper.vm.renderTick += 1;
    await settle(100);
    expect(wrapper.vm.filters).toEqual({ name: "张" });
    expect(table.getFilterState()).toEqual({ name: "张" });
    expect(activeFields(wrapper)).toEqual(["name"]);
  });

  it("无缓存时 initParam.filters 仍作为初始默认值同步给 v-model:filters", async () => {
    const wrapper = await mountHost({ initialFilters: {} });
    const table = tableOf(wrapper);

    await waitUntil(() => table.getFilterState().role?.[0] === "admin");
    expect(wrapper.vm.filters).toEqual({ role: ["admin"] });
    expect(activeFields(wrapper)).toEqual(["role"]);
  });

  it("父级直接把 v-model:filters 置空后，表头与模型保持为空", async () => {
    const wrapper = await mountHost();
    const table = tableOf(wrapper);
    await waitUntil(() => table.getFilterState().role?.[0] === "admin");

    wrapper.vm.filters = {};
    await settle(100);
    wrapper.vm.renderTick += 1;
    await settle(100);

    expect(wrapper.vm.filters).toEqual({});
    expect(table.getFilterState()).toEqual({});
    expect(activeFields(wrapper)).toEqual([]);
  });

  it("内联 initParam 下调用 resetAllFilter 仍恢复默认过滤并同步 v-model", async () => {
    const wrapper = await mountHost();
    const table = tableOf(wrapper);
    await waitUntil(() => table.getFilterState().role?.[0] === "admin");

    expect(table.setFilterState({ name: "张" }, { force: true })).toBe(true);
    await settle(120);
    expect(table.getFilterState()).toEqual({ name: "张" });

    table.resetAllFilter();
    await settle(120);
    expect(wrapper.vm.filters).toEqual({ role: ["admin"] });
    expect(table.getFilterState()).toEqual({ role: ["admin"] });
    expect(activeFields(wrapper)).toEqual(["role"]);
  });
});

describe("initParam 与缓存恢复、列重建", () => {
  it("空缓存刷新后保持空过滤，父级重渲染不会复活默认值", async () => {
    localStorage.setItem(
      "table-pro:filters:inline-init-empty-cache",
      JSON.stringify({ version: 1, filters: {}, updatedAt: Date.now() }),
    );
    const wrapper = await mountHost({
      storage: {
        mode: "localStorage",
        key: "inline-init-empty-cache",
        debounce: 0,
      },
    });
    const table = tableOf(wrapper);

    await waitUntil(
      () =>
        Object.keys(wrapper.vm.filters || {}).length === 0 &&
        Object.keys(table.getFilterState()).length === 0,
    );
    wrapper.vm.renderTick += 1;
    await settle(100);

    expect(wrapper.vm.filters).toEqual({});
    expect(table.getFilterState()).toEqual({});
    expect(activeFields(wrapper)).toEqual([]);
  });

  it("角色缓存刷新后保持缓存值，不退回 initParam 默认值", async () => {
    localStorage.setItem(
      "table-pro:filters:inline-init-role-cache",
      JSON.stringify({
        version: 1,
        filters: { role: ["admin", "editor"] },
        updatedAt: Date.now(),
      }),
    );
    const wrapper = await mountHost({
      initialFilters: { role: ["viewer"] },
      storage: {
        mode: "localStorage",
        key: "inline-init-role-cache",
        debounce: 0,
      },
    });
    const table = tableOf(wrapper);

    await waitUntil(
      () =>
        wrapper.vm.filters.role?.length === 2 &&
        wrapper.vm.filters.role[0] === "admin" &&
        table.getFilterState().role?.length === 2,
    );
    wrapper.vm.renderTick += 1;
    await settle(100);

    expect(wrapper.vm.filters).toEqual({ role: ["admin", "editor"] });
    expect(table.getFilterState()).toEqual({ role: ["admin", "editor"] });
    expect(activeFields(wrapper)).toEqual(["role"]);
  });

  it("列配置变化时保留当前过滤状态，不重新注入默认值", async () => {
    const wrapper = await mountHost();
    const table = tableOf(wrapper);
    await waitUntil(() => table.getFilterState().role?.[0] === "admin");

    expect(table.setFilterState({ name: "张" }, { force: true })).toBe(true);
    await settle(120);
    expect(table.getFilterState()).toEqual({ name: "张" });

    wrapper.vm.columnsRef = wrapper.vm.columnsRef.map((column) => ({
      ...column,
      title: column.title === "姓名" ? "姓名（已修改）" : column.title,
    }));
    await settle(160);

    expect(wrapper.vm.filters).toEqual({ name: "张" });
    expect(table.getFilterState()).toEqual({ name: "张" });
    expect(activeFields(wrapper)).toEqual(["name"]);
  });
});
