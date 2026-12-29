// @vitest-environment jsdom
/**
 * 全场景示例页 TableFilterLinkFullDemo 的集成测试：
 * 真实 FormPro + 真实 TablePro（vxe-grid + Element Plus）+ 模拟 ECharts。
 * 覆盖：默认过滤、表单→表格/图表/requestApi、表头→表单、按钮、localStorage / IndexedDB / API 三种持久化与刷新恢复。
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
import { nextTick } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createRouter, createMemoryHistory } from "vue-router";
import TableFilterLinkFullDemo from "../../src/views/TableFilterLinkFullDemo.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";
import { createFilterStorageAdapter } from "../../src/components/tablePro/utils/filterStorage.js";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDb.js";

const chartMocks = vi.hoisted(() => ({ instances: [] }));
vi.mock("echarts", () => ({
  init: () => {
    const instance = {
      option: null,
      setOption(option) {
        instance.option = option;
      },
      resize() {},
      dispose() {},
    };
    chartMocks.instances.push(instance);
    return instance;
  },
}));

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async (ms = 60) => {
  await flushPromises();
  await nextTick();
  if (ms) await wait(ms);
  await flushPromises();
  await nextTick();
};
const waitUntil = async (fn, timeout = 4000) => {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      if (await fn()) return true;
    } catch (error) {
      lastError = error;
    }
    await settle(40);
  }
  const suffix = lastError ? ` (${lastError.message})` : "";
  throw new Error(`waitUntil timeout${suffix}`);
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

const makeRouter = async (initialPath = "/table-filter-link-full") => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/table-filter-link-full", component: { template: "<div />" } },
    ],
  });
  await router.push(initialPath);
  await router.isReady();
  return router;
};

const mountDemo = async (
  initialPath = "/table-filter-link-full",
  { settleMs = 80 } = {},
) => {
  const router = await makeRouter(initialPath);
  const wrapper = mount(TableFilterLinkFullDemo, {
    attachTo: document.body,
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }, router],
    },
  });
  wrappers.push(wrapper);
  if (settleMs) await settle(settleMs);
  return { wrapper, router };
};

const card = (wrapper, index) => wrapper.findAll(".full-card")[index];
const chartTip = (wrapper) => card(wrapper, 1).find(".full-tip").text();
const tableFilters = (wrapper) => JSON.parse(card(wrapper, 0).findAll(".full-state code")[0].text());
const lastParams = (wrapper) => JSON.parse(card(wrapper, 0).findAll(".full-state code")[1].text());
const requestCount = (wrapper) => {
  const text = card(wrapper, 0).find(".full-count").text();
  return Number(text.split("：")[1]);
};
const keywordInput = (wrapper) => wrapper.find('input[placeholder="姓名关键字"]');
const clickButton = async (wrapper, text) => {
  const button = wrapper.findAll("button").find((item) => item.text().trim() === text);
  expect(button, `button ${text}`).toBeTruthy();
  await button.trigger("click");
};
const clickMode = async (wrapper, text) => {
  const radio = wrapper
    .findAll(".full-mode-row .el-radio-button")
    .find((item) => item.text().includes(text));
  expect(radio, `mode radio ${text}`).toBeTruthy();
  await radio.trigger("click");
};
const readLocalSnapshot = (key) => {
  try {
    return JSON.parse(localStorage.getItem(`table-pro:filters:${key}`));
  } catch {
    return null;
  }
};
const waitDefaultReady = async (wrapper) => {
  await waitUntil(
    () =>
      wrapper.findAll(".table-pro .vxe-body--row").length > 0 &&
      requestCount(wrapper) >= 1 &&
      chartMocks.instances.length > 0,
  );
};

beforeEach(() => {
  localStorage.clear();
  chartMocks.instances.length = 0;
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

describe("TableFilterLinkFullDemo 全场景示例", () => {
  it("首屏：默认过滤 + FormPro / 图表 / TablePro 渲染 + 首次 requestApi 参数与 ECharts 数据", async () => {
    const { wrapper } = await mountDemo();
    await waitDefaultReady(wrapper);

    expect(wrapper.findComponent({ name: "FormPro" }).exists()).toBe(true);
    expect(wrapper.find(".table-pro").exists()).toBe(true);
    expect(keywordInput(wrapper).exists()).toBe(true);
    expect(chartTip(wrapper)).toContain("45");
    expect(requestCount(wrapper)).toBe(1);
    expect(tableFilters(wrapper)).toEqual({ role: ["管理员", "编辑", "开发者"] });
    expect(lastParams(wrapper)).toMatchObject({
      role: ["管理员", "编辑", "开发者"],
      pageNum: 1,
      pageSize: 8,
    });
    expect(wrapper.findAll(".table-pro .vxe-body--row").length).toBe(8);

    // ECharts option 也基于同一过滤条件：研发部 / 产品部 / 设计部 / 运营部
    const chart = chartMocks.instances.at(-1);
    expect(chart.option.series[0].data).toEqual([15, 15, 0, 15]);
    expect(chart.option.xAxis.data).toEqual(["研发部", "产品部", "设计部", "运营部"]);
  });

  it("表单输入 → v-model:filters / requestApi / 图表 / 表格 / localStorage 自动保存", async () => {
    const { wrapper } = await mountDemo();
    await waitDefaultReady(wrapper);

    await keywordInput(wrapper).setValue("员工01");
    await waitUntil(() => chartTip(wrapper).includes("1"));
    await settle(100);

    const filters = tableFilters(wrapper);
    expect(filters.name).toBe("员工01");
    expect(filters.role).toEqual(["管理员", "编辑", "开发者"]);
    expect(requestCount(wrapper)).toBe(2);
    expect(lastParams(wrapper)).toMatchObject({
      name: "员工01",
      role: ["管理员", "编辑", "开发者"],
    });
    expect(wrapper.findAll(".table-pro .vxe-body--row").length).toBe(1);
    expect(wrapper.find(".table-pro").text()).toContain("员工01");
    expect(chartMocks.instances.at(-1).option.series[0].data).toEqual([1, 0, 0, 0]);

    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && snapshot.filters.name === "员工01";
    });
    expect(readLocalSnapshot("table-filter-link-full-localStorage").version).toBe(1);
  });
});

describe("TableFilterLinkFullDemo 表单交互与缓存恢复", () => {
  it("重置默认 / 清空全部 / 强制重查按钮，以及真实表头过滤面板确认 → 表单/图表/缓存", async () => {
    const { wrapper } = await mountDemo();
    await waitDefaultReady(wrapper);

    await keywordInput(wrapper).setValue("员工01");
    await waitUntil(() => chartTip(wrapper).includes("1"));
    await settle(80);

    await clickButton(wrapper, "重置默认条件");
    await waitUntil(() => chartTip(wrapper).includes("45"));
    await settle(80);
    expect(keywordInput(wrapper).element.value).toBe("");
    expect(tableFilters(wrapper)).toEqual({ role: ["管理员", "编辑", "开发者"] });
    expect(lastParams(wrapper).name).toBeUndefined();

    await clickButton(wrapper, "清空全部条件");
    await waitUntil(() => chartTip(wrapper).includes("60"));
    await settle(80);
    expect(tableFilters(wrapper)).toEqual({});
    expect(lastParams(wrapper).role).toBeUndefined();
    expect(lastParams(wrapper).name).toBeUndefined();

    const beforeForce = requestCount(wrapper);
    await clickButton(wrapper, "搜索（强制重查）");
    await waitUntil(() => requestCount(wrapper) === beforeForce + 1);
    expect(tableFilters(wrapper)).toEqual({});

    // 打开真实 FilterInput 面板并确认 → 表头 → 表单/图表/requestApi/localStorage
    const opened = await (async () => {
      const btn = document.querySelector(
        ".filter-link-full .vxe-cell--filter .vxe-filter--btn",
      );
      if (!btn) return false;
      btn.click();
      return true;
    })();
    expect(opened).toBe(true);
    await waitUntil(() => !!document.querySelector(".vxe-table--filter-wrapper input"));
    const panelInput = document.querySelector(".vxe-table--filter-wrapper input");
    panelInput.value = "员工05";
    panelInput.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(60);
    const confirmBtn = [...document.querySelectorAll(".vxe-table--filter-wrapper button")].find(
      (btn) => btn.textContent.trim() === "确定",
    );
    expect(confirmBtn).toBeTruthy();
    confirmBtn.click();
    await waitUntil(() => keywordInput(wrapper).element.value === "员工05");
    await waitUntil(() => chartTip(wrapper).includes("1"));
    await settle(120);

    expect(tableFilters(wrapper)).toEqual({ name: "员工05" });
    expect(lastParams(wrapper)).toMatchObject({ name: "员工05" });
    expect(lastParams(wrapper).role).toBeUndefined();
    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && snapshot.filters.name === "员工05";
    });
  });

  it("localStorage 缓存：卸载重新挂载后首屏首次请求直接带缓存（表单/图表/表格恢复）", async () => {
    const first = await mountDemo();
    await waitDefaultReady(first.wrapper);
    await keywordInput(first.wrapper).setValue("员工01");
    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && snapshot.filters.name === "员工01";
    });
    first.wrapper.unmount();

    const second = await mountDemo();
    await waitUntil(
      () =>
        requestCount(second.wrapper) === 1 &&
        keywordInput(second.wrapper).element.value === "员工01" &&
        chartTip(second.wrapper).includes("1"),
    );
    expect(lastParams(second.wrapper)).toMatchObject({ name: "员工01" });
    expect(lastParams(second.wrapper).role).toEqual(["管理员", "编辑", "开发者"]);
    expect(second.wrapper.findAll(".table-pro .vxe-body--row").length).toBe(1);
    expect(chartMocks.instances.at(-1).option.series[0].data).toEqual([1, 0, 0, 0]);
  });
});

describe("TableFilterLinkFullDemo 存储模式", () => {
  it("IndexedDB 模式：切换后保存，重新挂载异步恢复，且不污染 localStorage 缓存", async () => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
    const first = await mountDemo();
    await waitDefaultReady(first.wrapper);

    await keywordInput(first.wrapper).setValue("员工01");
    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && snapshot.filters.name === "员工01";
    });

    await clickMode(first.wrapper, "IndexedDB");
    await waitUntil(
      () =>
        first.router.currentRoute.value.query.mode === "indexedDB" &&
        first.wrapper.find(".full-key").text().endsWith("indexedDB"),
    );
    await waitUntil(() => requestCount(first.wrapper) === 1);
    expect(lastParams(first.wrapper)).toMatchObject({ name: "员工01" });

    await keywordInput(first.wrapper).setValue("员工06");
    await waitUntil(
      () =>
        lastParams(first.wrapper).name === "员工06" &&
        chartTip(first.wrapper).includes("1"),
    );

    const idbConfig = {
      mode: "indexedDB",
      key: "table-filter-link-full-indexedDB",
      indexedDB: { dbName: "table-filter-link-full-demo", storeName: "filter-state", version: 1 },
    };
    const adapter = createFilterStorageAdapter(idbConfig, "");
    await waitUntil(async () => {
      const saved = await adapter.load();
      return saved && saved.name === "员工06";
    });
    expect(readLocalSnapshot("table-filter-link-full-localStorage").filters.name).toBe("员工01");

    first.wrapper.unmount();
    const second = await mountDemo("/table-filter-link-full?mode=indexedDB");
    await waitUntil(
      () =>
        requestCount(second.wrapper) === 1 &&
        keywordInput(second.wrapper).element.value === "员工06" &&
        chartTip(second.wrapper).includes("1"),
    );
    expect(lastParams(second.wrapper)).toMatchObject({ name: "员工06" });
    expect(second.router.currentRoute.value.query.mode).toBe("indexedDB");
  });
});

describe("TableFilterLinkFullDemo API 存储模式", () => {
  it("API（数据库接口模拟）模式：保存/恢复；切回 localStorage 时各自缓存独立且缓存优先", async () => {
    const first = await mountDemo();
    await waitDefaultReady(first.wrapper);
    await keywordInput(first.wrapper).setValue("员工01");
    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && snapshot.filters.name === "员工01";
    });

    await clickMode(first.wrapper, "数据库");
    await waitUntil(
      () =>
        first.router.currentRoute.value.query.mode === "api" &&
        first.wrapper.find(".full-key").text().endsWith("api"),
    );
    await waitUntil(() => requestCount(first.wrapper) === 1);

    await keywordInput(first.wrapper).setValue("员工04");
    await waitUntil(
      () =>
        lastParams(first.wrapper).name === "员工04" &&
        chartTip(first.wrapper).includes("1"),
    );
    await waitUntil(() => {
      let raw = null;
      try {
        raw = JSON.parse(
          localStorage.getItem("table-filter-link-full-db:table-filter-link-full-api"),
        );
      } catch {
        raw = null;
      }
      return raw && raw.filters.name === "员工04";
    });

    first.wrapper.unmount();
    const second = await mountDemo("/table-filter-link-full?mode=api");
    await waitUntil(
      () =>
        requestCount(second.wrapper) === 1 &&
        keywordInput(second.wrapper).element.value === "员工04" &&
        chartTip(second.wrapper).includes("1"),
    );
    expect(lastParams(second.wrapper)).toMatchObject({ name: "员工04" });
    expect(second.router.currentRoute.value.query.mode).toBe("api");

    // 切回 localStorage：各模式缓存独立；localStorage 缓存「员工01」优先于当前携带的「员工04」
    await clickMode(second.wrapper, "localStorage");
    await waitUntil(
      () =>
        second.router.currentRoute.value.query.mode === "localStorage" &&
        keywordInput(second.wrapper).element.value === "员工01",
    );
    await waitUntil(() => requestCount(second.wrapper) === 1);
    expect(lastParams(second.wrapper)).toMatchObject({ name: "员工01" });
    expect(readLocalSnapshot("table-filter-link-full-localStorage").filters.name).toBe("员工01");
  }, 20000);
});

describe("TableFilterLinkFullDemo 示例按钮", () => {
  it("示例按钮：不强制同值不请求、force 重查、search(params) 合并 aa 且 filters 写回表头", async () => {
    const { wrapper } = await mountDemo();
    await waitDefaultReady(wrapper);
    expect(requestCount(wrapper)).toBe(1);

    await clickButton(wrapper, "应用条件（不强制）");
    await settle(100);
    expect(requestCount(wrapper)).toBe(1);
    expect(wrapper.text()).toContain("条件与当前一致");

    await clickButton(wrapper, "搜索（强制重查）");
    await waitUntil(() => requestCount(wrapper) === 2);

    const aaInput = wrapper.find('input[placeholder="如 xx"]');
    expect(aaInput.exists()).toBe(true);
    await aaInput.setValue("yy");
    await clickButton(wrapper, "search({ filters, aa })");
    await waitUntil(() => requestCount(wrapper) === 3);
    expect(lastParams(wrapper)).toMatchObject({
      aa: "yy",
      role: ["管理员", "编辑", "开发者"],
    });
    expect(tableFilters(wrapper)).toEqual({
      role: ["管理员", "编辑", "开发者"],
    });
    expect(wrapper.text()).toContain("filters 写回表头并高亮");

    await clickButton(wrapper, "search({ aa }) 仅普通参数");
    await waitUntil(() => requestCount(wrapper) === 4);
    expect(lastParams(wrapper)).toMatchObject({
      aa: "yy",
      role: ["管理员", "编辑", "开发者"],
    });
    expect(tableFilters(wrapper)).toEqual({
      role: ["管理员", "编辑", "开发者"],
    });
  });

  it("示例按钮：重挂后立即 search 会由组件内部等待就绪，带 filters 与 aa 请求一次", async () => {
    const { wrapper } = await mountDemo();
    await waitDefaultReady(wrapper);
    expect(requestCount(wrapper)).toBe(1);

    await wrapper.find('input[placeholder="如 xx"]').setValue("early-aa");
    await clickButton(wrapper, "重挂并立即 search（内部等待）");
    await waitUntil(
      () =>
        requestCount(wrapper) === 2 &&
        lastParams(wrapper).aa === "early-aa",
    );
    expect(lastParams(wrapper)).toMatchObject({
      aa: "early-aa",
      role: ["管理员", "编辑", "开发者"],
    });
    expect(tableFilters(wrapper)).toEqual({
      role: ["管理员", "编辑", "开发者"],
    });
    await settle(150);
    expect(requestCount(wrapper)).toBe(2);
  });
});

describe("TableFilterLinkFullDemo 空缓存刷新", () => {
  it("清空全部条件后重新挂载：不复活默认角色，模型 / 表单 / 请求 / 图表一致为空过滤", async () => {
    const first = await mountDemo();
    await waitDefaultReady(first.wrapper);
    await clickButton(first.wrapper, "清空全部条件");
    await waitUntil(() => tableFilters(first.wrapper).role === undefined);
    await waitUntil(() => {
      const snapshot = readLocalSnapshot("table-filter-link-full-localStorage");
      return snapshot && Object.keys(snapshot.filters || {}).length === 0;
    });
    first.wrapper.unmount();

    const second = await mountDemo();
    await waitDefaultReady(second.wrapper);
    await settle(100);
    expect(tableFilters(second.wrapper)).toEqual({});
    expect(lastParams(second.wrapper).role).toBeUndefined();
    expect(chartTip(second.wrapper)).toContain("60");
    const checkedLabels = card(second.wrapper, 0)
      .findAll(".el-checkbox.is-checked")
      .map((item) => item.text().trim());
    expect(checkedLabels).not.toContain("管理员");
    expect(checkedLabels).not.toContain("编辑");
    expect(checkedLabels).not.toContain("开发者");
  });
});
