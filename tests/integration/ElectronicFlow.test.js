// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import ElectronicFlow from "../../src/components/electronicFlow/index.vue";
import { STATUS_COLORS, STATUS_EMPHASIS_COLORS } from "../../src/components/electronicFlow/layout";

const nodes = [
  { id: "done", name: "已完成节点", status: "completed", handler: "张三" },
  { id: "doing", name: "进行中节点", status: "processing", handler: "李四" },
  { id: "waiting", name: "未流转节点", status: "pending" },
];

const edges = [
  { source: "done", target: "doing" },
  { source: "doing", target: "waiting" },
];

const branchNodes = [
  { id: "root", name: "开始", status: "completed" },
  { id: "a", name: "分支 A", status: "processing" },
  { id: "b", name: "主分支 B", status: "pending" },
  { id: "merge", name: "合并", status: "pending" },
];

const branchEdges = [
  { source: "root", target: "a" },
  { source: "root", target: "b", main: true },
  { source: "a", target: "merge" },
  { source: "b", target: "merge" },
];

let wrapper;

function mountFlow(props = {}) {
  wrapper = mount(ElectronicFlow, {
    attachTo: document.body,
    props: {
      nodes,
      edges,
      activeNodeId: "done",
      ...props,
    },
  });
  return wrapper;
}

function getCircles() {
  return wrapper.findAll("circle.electronic-flow__circle");
}

async function flushRender() {
  await nextTick();
  await nextTick();
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ElectronicFlow 节点切换", () => {
  it("使用无箭头直连线，未流转节点不可聚焦且没有点击行为", async () => {
    mountFlow();
    const circles = getCircles();
    const waiting = circles[2];

    expect(wrapper.findAll("marker")).toHaveLength(0);
    expect(wrapper.findAll("path.electronic-flow__edge")).toHaveLength(2);
    expect(wrapper.find(".electronic-flow__node-name").attributes("y")).toBe("-16");
    expect(wrapper.find(".electronic-flow__node-time").attributes("y")).toBe("24");
    expect(waiting.classes()).not.toContain("is-clickable");
    expect(waiting.attributes("tabindex")).toBeUndefined();
    expect(waiting.attributes("aria-disabled")).toBe("true");
    expect(circles[0].classes()).toContain("is-clickable");

    await waiting.trigger("click");
    await waiting.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("click")).toBeUndefined();
    expect(wrapper.emitted("change")).toBeUndefined();
  });

  it("beforeChange 返回 false 时触发 click，但不切换且不触发 change", async () => {
    const beforeChange = vi.fn(() => false);
    mountFlow({ beforeChange });

    await getCircles()[1].trigger("click");

    expect(wrapper.emitted("click")).toHaveLength(1);
    expect(wrapper.emitted("click")[0][0].id).toBe("doing");
    expect(beforeChange).toHaveBeenCalledOnce();
    expect(wrapper.emitted("change")).toBeUndefined();
    expect(wrapper.emitted("update:activeNodeId")).toBeUndefined();
    expect(wrapper.find(".electronic-flow__node.is-active text").text()).toBe("已完成节点");
  });

  it("beforeChange 返回 true 时更新当前节点并触发 change", async () => {
    const beforeChange = vi.fn(() => true);
    mountFlow({ beforeChange });

    await getCircles()[1].trigger("click");
    await nextTick();

    expect(wrapper.emitted("update:activeNodeId")).toEqual([["doing"]]);
    expect(wrapper.emitted("change")).toHaveLength(1);
    expect(wrapper.emitted("change")[0][0].id).toBe("doing");
    expect(wrapper.emitted("change")[0][1].id).toBe("done");
    expect(wrapper.find(".electronic-flow__node.is-active text").text()).toBe("进行中节点");

    await getCircles()[1].trigger("click");
    expect(wrapper.emitted("click")).toHaveLength(2);
    expect(wrapper.emitted("change")).toHaveLength(1);
    expect(beforeChange).toHaveBeenCalledOnce();
  });

  it("支持通过 Enter 键切换可交互节点", async () => {
    mountFlow({ beforeChange: () => true });

    await getCircles()[1].trigger("keydown", { key: "Enter" });
    await nextTick();

    expect(wrapper.emitted("click")).toHaveLength(1);
    expect(wrapper.emitted("change")[0][0].id).toBe("doing");
  });

  it("分支配置更新后重新渲染外部汇接、节点直连和节点直角线", async () => {
    mountFlow({
      nodes: branchNodes,
      edges: branchEdges,
      activeNodeId: "root",
    });
    const getFirstPath = () => wrapper.find("path.electronic-flow__edge").attributes("d");

    expect(getFirstPath()).toContain(" H ");

    await wrapper.setProps({ branchFromNode: true, branchLineType: "direct" });
    await nextTick();
    expect(wrapper.find('[data-branch-id="root"]').attributes("transform")).toBe("translate(28, 0)");
    expect(getFirstPath()).toContain(" L ");
    expect(getFirstPath()).not.toContain(" H ");

    await wrapper.setProps({ branchLineType: "orthogonal" });
    await nextTick();
    expect(getFirstPath()).toContain(" H ");
    expect(getFirstPath()).toContain(" V ");
  });

  it("多分支默认展开，折叠后仅保留主分支并可重新展开", async () => {
    mountFlow({ nodes: branchNodes, edges: branchEdges });
    const getToggle = () => wrapper.find('[data-branch-id="root"]');

    expect(getCircles()).toHaveLength(4);
    expect(getToggle().attributes("aria-expanded")).toBe("true");
    expect(getToggle().attributes("transform")).toBe("translate(172.8, 0)");
    expect(getToggle().find(".electronic-flow__branch-toggle-icon").attributes("d")).toBe("M -3.5 0 H 3.5");

    await getToggle().trigger("click");
    await nextTick();

    expect(getCircles()).toHaveLength(3);
    expect(getCircles().some((circle) => circle.attributes("aria-label").startsWith("分支 A"))).toBe(false);
    expect(getCircles().some((circle) => circle.attributes("aria-label").startsWith("主分支 B"))).toBe(true);
    expect(getToggle().attributes("aria-expanded")).toBe("false");
    expect(getToggle().find(".electronic-flow__branch-toggle-icon").attributes("d")).toBe("M -3.5 0 H 3.5 M 0 -3.5 V 3.5");
    expect(wrapper.emitted("branch-toggle")[0][0].id).toBe("root");
    expect(wrapper.emitted("branch-toggle")[0][1]).toBe(false);
    expect(wrapper.emitted("click")).toBeUndefined();

    await getToggle().trigger("click");
    await nextTick();
    expect(getCircles()).toHaveLength(4);
    expect(wrapper.emitted("branch-toggle")[1][1]).toBe(true);
  });

  it("defaultBranchExpanded 为 false 时默认仅显示主分支", () => {
    mountFlow({
      nodes: branchNodes,
      edges: branchEdges,
      defaultBranchExpanded: false,
    });

    expect(getCircles()).toHaveLength(3);
    expect(wrapper.find('[data-branch-id="root"]').attributes("aria-expanded")).toBe("false");
    expect(wrapper.find('[data-branch-id="root"] .electronic-flow__branch-toggle-icon').attributes("d")).toBe("M -3.5 0 H 3.5 M 0 -3.5 V 3.5");
  });
});

describe("ElectronicFlow 状态与节点渲染", () => {
  it("圆点、名称和时间同步使用四种状态色，未知状态按未流转处理", async () => {
    const statusNodes = [
      { id: "completed", name: "完成", status: "completed", time: "09:00" },
      { id: "processing", name: "进行", status: "processing", time: "10:00" },
      { id: "rejected", name: "驳回", status: "rejected", time: "11:00" },
      { id: "pending", name: "等待", status: "pending" },
      { id: "unknown", name: "未知", status: "invalid" },
    ];
    mountFlow({
      nodes: statusNodes,
      edges: statusNodes.slice(1).map((node, index) => ({
        source: statusNodes[index].id,
        target: node.id,
      })),
      activeNodeId: null,
    });
    const groups = wrapper.findAll(".electronic-flow__node");

    expect(groups).toHaveLength(5);
    ["completed", "processing", "rejected", "pending"].forEach((status, index) => {
      const color = STATUS_COLORS[status];
      expect(groups[index].find("circle").attributes("fill")).toBe(color);
      expect(groups[index].find(".electronic-flow__node-name").attributes("fill")).toBe(color);
      expect(groups[index].find(".electronic-flow__node-time").attributes("fill")).toBe(color);
    });
    expect(groups[3].find(".electronic-flow__node-time").text()).toBe("--");
    expect(groups[4].find("circle").attributes("fill")).toBe(STATUS_COLORS.pending);
    expect(groups[4].find("circle").attributes("aria-label")).toBe("未知，未流转");

    await groups[4].find("circle").trigger("click");
    expect(wrapper.emitted("click")).toBeUndefined();
  });

  it("名称与时间字号支持自定义并在变化时重新渲染", async () => {
    mountFlow({ nameFontSize: 16, timeFontSize: 13 });

    expect(wrapper.find(".electronic-flow__node-name").element.style.fontSize).toBe("16px");
    expect(wrapper.find(".electronic-flow__node-time").element.style.fontSize).toBe("13px");

    await wrapper.setProps({ nameFontSize: "0.9rem", timeFontSize: 11 });
    await flushRender();

    expect(wrapper.find(".electronic-flow__node-name").element.style.fontSize).toBe("0.9rem");
    expect(wrapper.find(".electronic-flow__node-time").element.style.fontSize).toBe("11px");
  });

  it("名称与时间默认字号分别为 14px 与 12px", () => {
    mountFlow();

    expect(wrapper.find(".electronic-flow__node-name").element.style.fontSize).toBe("14px");
    expect(wrapper.find(".electronic-flow__node-time").element.style.fontSize).toBe("12px");
  });

  it("激活节点圆点更大更深，文字与圆点同步使用强调色", () => {
    mountFlow();
    const activeGroup = wrapper.find(".electronic-flow__node.is-active");
    const activeCircle = activeGroup.find("circle");

    expect(activeCircle.attributes("r")).toBe("12");
    expect(activeCircle.attributes("fill")).toBe(STATUS_EMPHASIS_COLORS.completed);
    expect(activeCircle.attributes("stroke")).toBe("#fff");
    expect(activeCircle.attributes("stroke-width")).toBe("1");
    expect(activeGroup.find(".electronic-flow__node-name").attributes("fill"))
      .toBe(STATUS_EMPHASIS_COLORS.completed);
    expect(activeGroup.find(".electronic-flow__node-time").attributes("fill"))
      .toBe(STATUS_EMPHASIS_COLORS.completed);

    const normalGroup = wrapper.findAll(".electronic-flow__node")[1];
    expect(normalGroup.find("circle").attributes("r")).toBe("10");
    expect(normalGroup.find("circle").attributes("fill")).toBe(STATUS_COLORS.processing);
    expect(normalGroup.find("circle").attributes("stroke-width")).toBe("3");
    expect(normalGroup.find(".electronic-flow__node-name").attributes("fill"))
      .toBe(STATUS_COLORS.processing);
  });

  it("切换激活节点后强调色随状态迁移，原节点恢复常规样式", async () => {
    mountFlow({ beforeChange: () => true });

    await getCircles()[1].trigger("click");
    await flushRender();

    const activeGroup = wrapper.find(".electronic-flow__node.is-active");
    expect(activeGroup.find("circle").attributes("fill")).toBe(STATUS_EMPHASIS_COLORS.processing);
    expect(activeGroup.find("circle").attributes("r")).toBe("12");

    const previousGroup = wrapper.findAll(".electronic-flow__node")[0];
    expect(previousGroup.find("circle").attributes("fill")).toBe(STATUS_COLORS.completed);
    expect(previousGroup.find("circle").attributes("r")).toBe("10");
    expect(previousGroup.find(".electronic-flow__node-name").attributes("fill"))
      .toBe(STATUS_COLORS.completed);
  });

  it("四种状态的强调色与基础色不同且互相可区分", () => {
    Object.keys(STATUS_COLORS).forEach((status) => {
      expect(STATUS_EMPHASIS_COLORS[status]).toBeTruthy();
      expect(STATUS_EMPHASIS_COLORS[status]).not.toBe(STATUS_COLORS[status]);
    });
    expect(new Set(Object.values(STATUS_EMPHASIS_COLORS)).size).toBe(4);
  });

  it("外部更新 activeNodeId 只更新选中样式，不重复触发 change", async () => {
    mountFlow();

    await wrapper.setProps({ activeNodeId: "doing" });
    await flushRender();

    expect(wrapper.find(".electronic-flow__node.is-active text").text()).toBe("进行中节点");
    expect(wrapper.emitted("change")).toBeUndefined();
    expect(wrapper.emitted("update:activeNodeId")).toBeUndefined();
  });

  it("支持通过空格键切换可交互节点", async () => {
    mountFlow({ beforeChange: () => true });

    await getCircles()[1].trigger("keydown", { key: " " });
    await flushRender();

    expect(wrapper.emitted("change")[0][0].id).toBe("doing");
  });
});

describe("ElectronicFlow 处理人提示", () => {
  it("鼠标悬浮、移动、离开和滚动时正确显示及隐藏提示", async () => {
    mountFlow();
    const circle = getCircles()[0];

    await circle.trigger("mouseenter", { clientX: 80, clientY: 90 });
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(true);
    expect(wrapper.find(".electronic-flow__tooltip-name").text()).toBe("已完成节点");
    expect(wrapper.find(".electronic-flow__tooltip").text()).toContain("处理人：张三");

    await circle.trigger("mousemove", { clientX: 100, clientY: 110 });
    await wrapper.find(".electronic-flow__canvas").trigger("scroll");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);

    await circle.trigger("mouseenter", { clientX: 80, clientY: 90 });
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(true);
    await circle.trigger("mouseleave");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);
  });

  it("键盘聚焦可显示提示，缺少处理人时显示未记录，失焦后关闭", async () => {
    mountFlow({
      nodes: nodes.map((node) => node.id === "done" ? { ...node, handler: undefined } : node),
    });
    const circle = getCircles()[0];

    await circle.trigger("focus");
    expect(wrapper.find(".electronic-flow__tooltip").text()).toContain("处理人：未记录");
    await circle.trigger("blur");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);
  });

  it("showHandler 可动态控制提示，未流转节点始终不显示处理人", async () => {
    mountFlow({ showHandler: false });

    await getCircles()[0].trigger("mouseenter");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);

    await wrapper.setProps({ showHandler: true });
    await flushRender();
    await getCircles()[2].trigger("mouseenter");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);
    await getCircles()[0].trigger("mouseenter");
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(true);

    await wrapper.setProps({ showHandler: false });
    await flushRender();
    expect(wrapper.find(".electronic-flow__tooltip").exists()).toBe(false);
  });
});

describe("ElectronicFlow 分支键盘与默认状态", () => {
  it("分支按钮支持 Enter 折叠和空格展开", async () => {
    mountFlow({ nodes: branchNodes, edges: branchEdges });

    await wrapper.find('[data-branch-id="root"]').trigger("keydown", { key: "Enter" });
    await flushRender();
    expect(getCircles()).toHaveLength(3);

    await wrapper.find('[data-branch-id="root"]').trigger("keydown", { key: " " });
    await flushRender();
    expect(getCircles()).toHaveLength(4);
    expect(wrapper.emitted("branch-toggle").map((args) => args[1])).toEqual([false, true]);
  });

  it("defaultBranchExpanded 动态变化时更新未手动操作的分支", async () => {
    mountFlow({ nodes: branchNodes, edges: branchEdges });

    await wrapper.setProps({ defaultBranchExpanded: false });
    await flushRender();
    expect(getCircles()).toHaveLength(3);

    await wrapper.setProps({ defaultBranchExpanded: true });
    await flushRender();
    expect(getCircles()).toHaveLength(4);
  });
});

describe("ElectronicFlow 状态页与自适应", () => {
  it("支持空数据、重复节点、无效连线、循环错误及恢复", async () => {
    mountFlow({ nodes: [], edges: [], activeNodeId: null });
    expect(wrapper.find(".electronic-flow__state").text()).toBe("暂无流程数据");
    expect(getCircles()).toHaveLength(0);

    await wrapper.setProps({
      nodes: [{ id: "a", name: "A" }, { id: "a", name: "重复" }],
      edges: [],
    });
    await flushRender();
    expect(wrapper.find(".electronic-flow__state--error").text()).toContain("id 重复");

    await wrapper.setProps({
      nodes: [{ id: "a", name: "A" }],
      edges: [{ source: "a", target: "missing" }],
    });
    await flushRender();
    expect(wrapper.find(".electronic-flow__state--error").text()).toContain("不存在的节点");

    await wrapper.setProps({
      nodes: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
      edges: [
        { source: "a", target: "b" },
        { source: "b", target: "a" },
      ],
    });
    await flushRender();
    expect(wrapper.find(".electronic-flow__state--error").text()).toContain("不能形成循环");

    await wrapper.setProps({ nodes, edges, activeNodeId: "done" });
    await flushRender();
    expect(wrapper.find(".electronic-flow__state--error").exists()).toBe(false);
    expect(getCircles()).toHaveLength(3);
  });

  it("ResizeObserver 根据容器宽度重排，忽略微小变化并在卸载时断开", async () => {
    let observerCallback;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback) {
        observerCallback = callback;
      }
      observe(...args) {
        observe(...args);
      }
      disconnect(...args) {
        disconnect(...args);
      }
    });
    mountFlow();
    const canvas = wrapper.find(".electronic-flow__canvas").element;
    const setWidth = (width) => Object.defineProperty(canvas, "clientWidth", {
      configurable: true,
      value: width,
    });

    expect(observe).toHaveBeenCalledWith(canvas);
    setWidth(500);
    observerCallback([{ contentRect: { width: 500 } }]);
    await flushRender();
    expect(wrapper.find("svg").attributes("width")).toBe("552");

    setWidth(1200);
    observerCallback([{ contentRect: { width: 1200 } }]);
    await flushRender();
    expect(wrapper.find("svg").attributes("width")).toBe("1200");

    setWidth(1200.5);
    observerCallback([{ contentRect: { width: 1200.5 } }]);
    await flushRender();
    expect(wrapper.find("svg").attributes("width")).toBe("1200");

    wrapper.unmount();
    wrapper = null;
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("没有 ResizeObserver 时使用 window.resize，并在卸载时移除监听", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const addListener = vi.spyOn(window, "addEventListener");
    const removeListener = vi.spyOn(window, "removeEventListener");
    mountFlow();
    const registration = addListener.mock.calls.find(([type]) => type === "resize");
    expect(registration).toBeDefined();

    const canvas = wrapper.find(".electronic-flow__canvas").element;
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 600 });
    registration[1]();
    await flushRender();
    expect(wrapper.find("svg").attributes("width")).toBe("600");

    wrapper.unmount();
    wrapper = null;
    expect(removeListener).toHaveBeenCalledWith("resize", registration[1]);
  });

  it("暴露 refresh 方法供外部主动重新计算布局", async () => {
    mountFlow();
    const canvas = wrapper.find(".electronic-flow__canvas").element;
    Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 700 });

    wrapper.vm.refresh();
    await flushRender();

    expect(wrapper.find("svg").attributes("width")).toBe("700");
  });
});
