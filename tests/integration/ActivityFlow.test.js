// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, nextTick, reactive } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import ActivityFlow from "../../src/components/activityFlow/index.vue";

const globalConfig = {
  plugins: [ElementPlus],
  components: { ...ElementPlusIconsVue },
};

const createGroups = () => [
  {
    id: "g1",
    title: "策划准备",
    items: [
      { id: "i1", label: "方案评审", value: 23 },
      { id: "i2", label: "预算申请", value: "completed" },
    ],
  },
  {
    id: "g2",
    title: "现场执行",
    items: [
      {
        id: "i3",
        label: "签到核销",
        value: "unsubmitted",
        icon: { name: "InfoFilled", type: "tooltip", content: "签到说明" },
      },
    ],
  },
];

const createLinks = () => [{ source: "g1", target: "g2" }];

let observers = [];
let wrapper;

class ResizeObserverMock {
  constructor(callback) {
    this.callback = callback;
    observers.push(this);
  }

  observe() {}

  unobserve() {}

  disconnect() {}

  fire(width) {
    this.callback([{ contentRect: { width } }]);
  }
}

const mountFlow = (props = {}) => {
  wrapper = mount(ActivityFlow, {
    attachTo: document.body,
    global: globalConfig,
    props: {
      groups: createGroups(),
      links: createLinks(),
      ...props,
    },
  });
  return wrapper;
};

const fillStyleAt = (index) =>
  wrapper.findAll(".af-item__fill")[index].attributes("style") || "";

beforeEach(() => {
  observers = [];
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ActivityFlow 渲染", () => {
  it("渲染分组、条目、进度填充与状态映射", async () => {
    mountFlow();
    await flushPromises();

    expect(wrapper.findAll(".af-group")).toHaveLength(2);
    expect(wrapper.findAll(".af-item")).toHaveLength(3);
    expect(wrapper.text()).toContain("策划准备");
    expect(wrapper.text()).toContain("方案评审");
    expect(fillStyleAt(0)).toContain("scaleX(0.23)");
    expect(fillStyleAt(1)).toContain("scaleX(1)");
    expect(fillStyleAt(2)).toContain("scaleX(0)");
    // 连线只用直角折线
    expect(wrapper.findAll(".af__edge").length).toBe(1);
  });

  it("条目点击抛事件并同步高亮，重复点击不重复抛", async () => {
    mountFlow();
    await flushPromises();

    const items = wrapper.findAll(".af-item");
    await items[1].trigger("click");
    expect(wrapper.emitted("item-click")).toHaveLength(1);
    expect(wrapper.emitted("update:activeId")?.[0]).toEqual(["i2"]);
    expect(wrapper.emitted("change")?.[0]?.[0]).toMatchObject({ type: "active", id: "i2" });

    await items[1].trigger("click");
    expect(wrapper.emitted("item-click")).toHaveLength(2);
    expect(wrapper.emitted("update:activeId")).toHaveLength(1);
  });

  it("icon 点击抛 icon-click，且不冒泡触发条目点击", async () => {
    mountFlow();
    await flushPromises();

    const icon = wrapper.find(".af-item__icon");
    await icon.trigger("click");
    expect(wrapper.emitted("icon-click")).toHaveLength(1);
    expect(wrapper.emitted("icon-click")[0][0].item.label).toBe("签到核销");
    expect(wrapper.emitted("item-click")).toBeUndefined();
    expect(wrapper.emitted("update:activeId")).toBeUndefined();
  });

  it("字符串 tooltip 支持多行，鼠标悬浮后渲染到弹层", async () => {
    mountFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            {
              id: "i1",
              label: "条目",
              value: 23,
              tooltip: "当前进行：23%\n负责人：张三",
            },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await flushPromises();

    const tip = document.body.querySelector(".af-tooltip__text");
    expect(tip?.textContent).toContain("当前进行：23%");
    expect(tip?.textContent).toContain("负责人：张三");
  });

  it("tooltip 支持 render 函数（JSX / h）", async () => {
    mountFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            {
              id: "i1",
              label: "条目",
              value: 45,
              tooltip: ({ state }) => h("div", { class: "af-jsx-tip" }, `进行：${state.ratio}%`),
            },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await flushPromises();

    const tip = document.body.querySelector(".af-jsx-tip");
    expect(tip?.textContent).toBe("进行：45%");
  });
});

describe("ActivityFlow 数据更新", () => {
  it("单条 / 批量改值只触发一次 update:groups，且不改变布局", async () => {
    mountFlow();
    await flushPromises();
    const before = wrapper.findAll(".af-group").map((node) => node.attributes("style"));

    wrapper.vm.setItemValue("i1", 80);
    wrapper.vm.setItemValue("i2", 10);
    await flushPromises();

    expect(wrapper.emitted("update:groups")).toHaveLength(1);
    const payload = wrapper.emitted("update:groups")[0][0];
    expect(payload[0].items[0].value).toBe(80);
    expect(fillStyleAt(0)).toContain("scaleX(0.8)");

    const after = wrapper.findAll(".af-group").map((node) => node.attributes("style"));
    expect(after).toEqual(before);
  });

  it("批量改值支持数组与 Record 两种入参", async () => {
    mountFlow();
    await flushPromises();

    wrapper.vm.setItemValues([{ key: "i1", value: 30 }, ["i3", "completed"]]);
    await flushPromises();
    expect(wrapper.vm.getItem("i1").value).toBe(30);
    expect(wrapper.vm.getItem("i3").value).toBe("completed");

    wrapper.vm.setItemValues({ i1: 60 });
    await flushPromises();
    expect(wrapper.vm.getItem("i1").value).toBe(60);
  });

  it("整组改值与条件批量改值", async () => {
    mountFlow();
    await flushPromises();

    expect(wrapper.vm.setGroupValues("g1", "completed")).toBe(2);
    await flushPromises();
    expect(wrapper.vm.getGroups()[0].items.every((item) => item.value === "completed")).toBe(true);

    const count = wrapper.vm.updateItemsWhere(
      "g2",
      (item) => item.value === "unsubmitted",
      { value: "submitted" },
    );
    await flushPromises();
    expect(count).toBe(1);
    expect(wrapper.vm.getItem("i3").value).toBe("submitted");
  });

  it("结构变更：新增 / 删除条目与分组同步渲染", async () => {
    mountFlow();
    await flushPromises();

    wrapper.vm.addItems("g1", [{ id: "i4", label: "新增条目", value: 0 }], 1);
    await flushPromises();
    expect(wrapper.findAll(".af-item")).toHaveLength(4);

    wrapper.vm.removeItems(["i4"]);
    await flushPromises();
    expect(wrapper.findAll(".af-item")).toHaveLength(3);

    wrapper.vm.addGroups([{ id: "g3", title: "复盘归档", items: [{ id: "i5", label: "汇总" }] }]);
    await flushPromises();
    expect(wrapper.findAll(".af-group")).toHaveLength(3);

    wrapper.vm.removeGroups(["g3"]);
    await flushPromises();
    expect(wrapper.findAll(".af-group")).toHaveLength(2);
  });

  it("batch 事务内多次结构调整只 emit 一次", async () => {
    mountFlow();
    await flushPromises();
    const before = wrapper.emitted("update:groups")?.length || 0;

    await wrapper.vm.batch((api) => {
      api.addItems("g1", [{ id: "i4", label: "A", value: 0 }]);
      api.removeItems(["i2"]);
      api.updateGroup("g2", { title: "现场执行（调整）" });
    });
    await flushPromises();

    const emitted = wrapper.emitted("update:groups") || [];
    expect(emitted.length - before).toBe(1);
    expect(wrapper.text()).toContain("现场执行（调整）");
  });

  it("mutable 模式直接写回 props，不抛 update:groups", async () => {
    const groups = reactive(createGroups());
    mountFlow({ groups, mutable: true });
    await flushPromises();

    wrapper.vm.setItemValue("i1", 50);
    await flushPromises();

    expect(wrapper.emitted("update:groups")).toBeUndefined();
    expect(groups[0].items[0].value).toBe(50);
    expect(fillStyleAt(0)).toContain("scaleX(0.5)");
  });
});

describe("ActivityFlow 自适应", () => {
  it("scroll 模式：容器变宽后重新布局且画布宽度跟随", async () => {
    mountFlow();
    await flushPromises();
    const initialWidth = wrapper.find(".af__stage").attributes("style");

    observers[0].fire(1600);
    await flushPromises();

    const nextWidth = wrapper.find(".af__stage").attributes("style");
    expect(nextWidth).not.toBe(initialWidth);
    expect(wrapper.find(".af__canvas").classes()).not.toContain("af__canvas--wrapped");
  });

  it("wrap 模式：窄容器降级为纵向堆叠", async () => {
    mountFlow({ fit: "wrap", wrapBreakpoint: 720 });
    await flushPromises();

    observers[0].fire(480);
    await flushPromises();

    expect(wrapper.find(".af__canvas").classes()).toContain("af__canvas--wrapped");
  });

  it("scale 模式：窄容器整体等比缩放", async () => {
    mountFlow({ fit: "scale" });
    await flushPromises();

    observers[0].fire(420);
    await flushPromises();

    expect(wrapper.find(".af__stage").attributes("style")).toContain("scale(");
  });
});
