// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import ActivityFlowDemo from "../../src/views/ActivityFlowDemo.vue";
import { stubResizeObserver } from "../helpers/activityFlow";

let wrapper;

const mountDemo = () => mount(ActivityFlowDemo, {
  attachTo: document.body,
  global: {
    plugins: [ElementPlus],
    components: { ...ElementPlusIconsVue },
  },
});

const flushAll = async (ms) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
};

beforeEach(() => {
  stubResizeObserver();
  vi.useFakeTimers();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ActivityFlowDemo 接口接入", () => {
  it("首屏加载模拟接口数据并渲染分组、状态与 muted 条目", async () => {
    wrapper = mountDemo();
    await flushAll(320);

    expect(wrapper.text()).toContain("策划准备");
    expect(wrapper.text()).toContain("人员排班");
    expect(wrapper.text()).toContain("已完成");
    expect(wrapper.find(".af-item.is-muted").exists()).toBe(true);
    expect(wrapper.find(".af-demo__log").text()).toContain("已加载模拟接口数据");
  });

  it("自动轮询更新、暂停后停止、刷新一次可手动触发", async () => {
    wrapper = mountDemo();
    await flushAll(320);
    expect(wrapper.find(".af-demo__log").text()).toContain("已加载模拟接口数据");

    await flushAll(4250);
    expect(wrapper.find(".af-demo__log").text()).toContain("轮询更新");

    await wrapper.find(".el-switch").trigger("click");
    await flushPromises();
    expect(wrapper.find(".af-demo__log").text()).toContain("已暂停自动轮询");

    const pausedLog = wrapper.find(".af-demo__log").text();
    await flushAll(9000);
    expect(wrapper.find(".af-demo__log").text()).toBe(pausedLog);

    const refreshButton = wrapper.findAll("button").find((button) => button.text() === "刷新一次");
    expect(refreshButton).toBeTruthy();
    await refreshButton.trigger("click");
    await flushAll(320);
    expect(wrapper.find(".af-demo__log").text()).toContain("轮询更新");
  });
});
