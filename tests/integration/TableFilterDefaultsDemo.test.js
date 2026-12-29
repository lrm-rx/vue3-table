// @vitest-environment jsdom
/**
 * 过滤默认值配置示例验证：
 * - initParam.filters 默认值回填
 * - v-model:filters 优先于 initParam.filters
 * - 列级 filters 默认值生效
 * - 空 initParam.filters 不产生默认值
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ElementPlus from "element-plus";
import TableFilterDefaultsDemo from "../../src/views/TableFilterDefaultsDemo.vue";
import TablePro from "../../src/components/tablePro/index.vue";
import { setupVxeUI } from "../../src/plugins/vxe-ui.js";

const EXPECTED_STATES = [
  { role: ["管理员", "编辑"] },
  { role: ["访客"] },
  { role: ["管理员", "访客"] },
  {},
];
const EXPECTED_ROW_COUNTS = [8, 4, 8, 16];

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const settle = async (ms = 60) => {
  await flushPromises();
  await wait(ms);
  await flushPromises();
};

const waitUntil = async (fn, timeout = 5000) => {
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

const wrappers = [];

const mountDemo = async () => {
  const wrapper = mount(TableFilterDefaultsDemo, {
    attachTo: document.body,
    global: {
      plugins: [ElementPlus, { install: setupVxeUI }],
    },
  });
  wrappers.push(wrapper);
  await settle(100);
  return wrapper;
};

const tableStates = (wrapper) =>
  wrapper.findAllComponents(TablePro).map((table) => table.vm.getFilterState());

const isExpectedStates = (wrapper) => {
  const states = tableStates(wrapper);
  return (
    states.length === EXPECTED_STATES.length &&
    states.every(
      (state, i) => JSON.stringify(state) === JSON.stringify(EXPECTED_STATES[i]),
    )
  );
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

describe("过滤默认值配置示例", () => {
  it("四个场景的组件过滤状态与 v-model 显示一致", async () => {
    const wrapper = await mountDemo();
    await waitUntil(() => isExpectedStates(wrapper));

    expect(tableStates(wrapper)).toEqual(EXPECTED_STATES);
    const models = wrapper
      .findAll(".filter-default-model")
      .map((item) => JSON.parse(item.text()));
    expect(models).toEqual(EXPECTED_STATES);
  });

  it("各场景的默认过滤实际作用于本地数据", async () => {
    const wrapper = await mountDemo();
    await waitUntil(() => isExpectedStates(wrapper));
    await waitUntil(() => {
      const counts = wrapper
        .findAll(".filter-default-card")
        .map((card) => card.findAll(".vxe-body--row").length);
      return JSON.stringify(counts) === JSON.stringify(EXPECTED_ROW_COUNTS);
    });

    const cards = wrapper.findAll(".filter-default-card");
    expect(
      cards.map((card) => card.findAll(".vxe-body--row").length),
    ).toEqual(EXPECTED_ROW_COUNTS);
  });
});
