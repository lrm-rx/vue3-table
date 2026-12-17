// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { mountActivityFlow, stubResizeObserver } from "../helpers/activityFlow";

let wrapper;

const settle = async () => {
  await flushPromises();
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
};

beforeEach(() => {
  stubResizeObserver();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("ActivityFlow 事件契约", () => {
  it("item-click 携带 item / group / index / 原生事件，并同步 activeId", async () => {
    wrapper = mountActivityFlow();
    await settle();

    await wrapper.findAll(".af-item")[0].trigger("click");
    const payload = wrapper.emitted("item-click")[0][0];

    expect(payload.item.id).toBe("i1");
    expect(payload.group.id).toBe("g1");
    expect(payload.index).toBe(0);
    expect(payload.event.type).toBe("click");
    expect(wrapper.emitted("update:activeId")[0][0]).toBe("i1");
    expect(wrapper.emitted("change").some(([event]) => event.type === "active")).toBe(true);
  });

  it("条目键盘 Enter 与 Space 均触发 item-click", async () => {
    wrapper = mountActivityFlow();
    await settle();

    const item = wrapper.find(".af-item");
    await item.trigger("keydown.enter");
    await item.trigger("keydown.space");

    const events = wrapper.emitted("item-click");
    expect(events).toHaveLength(2);
    expect(events[0][0].event.type).toBe("keydown");
    expect(events[1][0].event.type).toBe("keydown");
  });

  it("group-click 携带 group 与原生事件", async () => {
    wrapper = mountActivityFlow();
    await settle();

    await wrapper.find(".af-group__header").trigger("click");
    const payload = wrapper.emitted("group-click")[0][0];

    expect(payload.group.id).toBe("g1");
    expect(payload.event.type).toBe("click");
  });

  it("分组右上角图标悬浮展示自身 tooltip", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          icon: { name: "InfoFilled", type: "tooltip", content: "分组图标说明" },
          items: [{ id: "i1", label: "条目", value: 10 }],
        },
      ],
      links: [],
    });
    await settle();

    await wrapper.find(".af-group__icon").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".af-tooltip__text")?.textContent).toBe("分组图标说明");
  });
});

describe("ActivityFlow 受控属性", () => {
  it("activeId 属性变化后高亮同步切换", async () => {
    wrapper = mountActivityFlow({ activeId: "i2" });
    await settle();

    expect(wrapper.findAll(".af-item")[1].classes()).toContain("is-active");

    await wrapper.setProps({ activeId: "i1" });
    await settle();

    expect(wrapper.findAll(".af-item")[0].classes()).toContain("is-active");
    expect(wrapper.findAll(".af-item")[1].classes()).not.toContain("is-active");
  });

  it("组件级 muted-color 写入根节点 CSS 变量", async () => {
    wrapper = mountActivityFlow({ mutedColor: "#d0d7e2" });
    await settle();

    expect(wrapper.find(".af").attributes("style")).toContain("--af-item-muted-bg: #d0d7e2");
  });

  it("条目级 showValue=false 可关闭单个条目文案", async () => {
    wrapper = mountActivityFlow({
      showValue: true,
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            { id: "i1", label: "显示", value: 30 },
            { id: "i2", label: "隐藏", value: 60, showValue: false },
          ],
        },
      ],
      links: [],
    });
    await settle();

    expect(wrapper.findAll(".af-item__value").map((node) => node.text())).toEqual(["30%"]);
  });

  it("statusMap 动态变化后文案与填充比例同步更新", async () => {
    const groups = [{ id: "g1", title: "分组", items: [{ id: "i1", label: "条目", value: "completed" }] }];
    wrapper = mountActivityFlow({
      showValue: true,
      groups,
      links: [],
      statusMap: { completed: { label: "已完成", ratio: 100, color: "#67c23a" } },
    });
    await settle();

    expect(wrapper.find(".af-item__value").text()).toBe("已完成");
    expect(wrapper.find(".af-item__fill").attributes("style")).toContain("scaleX(1)");

    await wrapper.setProps({
      statusMap: { completed: { label: "完成啦", ratio: 50, color: "#909399" } },
    });
    await settle();

    expect(wrapper.find(".af-item__value").text()).toBe("完成啦");
    expect(wrapper.find(".af-item__fill").attributes("style")).toContain("scaleX(0.5)");
  });

  it("外部替换 links 后连线数量同步更新", async () => {
    wrapper = mountActivityFlow();
    await settle();
    expect(wrapper.findAll(".af__edge")).toHaveLength(1);

    await wrapper.setProps({ links: [] });
    await settle();

    expect(wrapper.findAll(".af__edge")).toHaveLength(0);
  });

  it("refresh 可调用且不会破坏当前布局", async () => {
    wrapper = mountActivityFlow();
    await settle();

    const before = wrapper.find(".af__stage").attributes("style");
    expect(typeof wrapper.vm.refresh).toBe("function");
    wrapper.vm.refresh();
    await settle();

    expect(wrapper.find(".af__stage").attributes("style")).toBe(before);
  });
});

describe("ActivityFlow 实例查询接口", () => {
  it("getGroups / getLinks 返回当前数据，setGroupValues 返回生效条目数", async () => {
    wrapper = mountActivityFlow();
    await settle();

    const api = wrapper.vm;
    expect(api.getGroups()).toHaveLength(2);
    expect(api.getLinks()[0]).toMatchObject({ source: "g1", target: "g2" });

    expect(api.setGroupValues("g1", "completed")).toBe(2);
    await api.flush();
    expect(api.getGroups()[0].items.every((item) => item.value === "completed")).toBe(true);

    expect(api.setGroupValues("not-exist", "completed")).toBe(0);
    expect(api.getItem("not-exist")).toBeNull();
  });

  it("mutable 模式下 getGroups 直接反映 props 数据", async () => {
    const groups = [{ id: "g1", title: "分组", items: [{ id: "i1", label: "条目", value: 10 }] }];
    wrapper = mountActivityFlow({ groups, links: [], mutable: true });
    await settle();

    wrapper.vm.setItemValue("i1", 80);
    await settle();

    expect(groups[0].items[0].value).toBe(80);
    expect(wrapper.emitted("update:groups")).toBeUndefined();
  });
});
