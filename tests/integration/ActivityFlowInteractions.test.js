// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, nextTick } from "vue";
import { flushPromises } from "@vue/test-utils";
import { mountActivityFlow, stubResizeObserver } from "../helpers/activityFlow";

let wrapper;

beforeEach(() => {
  stubResizeObserver();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  delete window.__afXss;
});

const settle = async () => {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
};

const groupWith = (item, groupExtra = {}) => [
  { id: "g1", title: "分组", items: [item], ...groupExtra },
];

describe("ActivityFlow tooltip", () => {
  it("分组标题悬浮展示分组 tooltip", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({ id: "i1", label: "条目", value: 10 }, { tooltip: "分组级说明" }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-group__header").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".af-tooltip__text")?.textContent).toBe("分组级说明");
  });

  it("tooltip 插槽优先于条目自身配置", async () => {
    wrapper = mountActivityFlow(
      {
        groups: groupWith({ id: "i1", label: "条目", value: 10, tooltip: "不会显示" }),
        links: [],
      },
      {
        slots: {
          tooltip: ({ item }) => h("div", { class: "slot-tip" }, `插槽：${item.label}`),
        },
      },
    );
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".slot-tip")?.textContent).toBe("插槽：条目");
    expect(document.body.querySelector(".af-tooltip__text")).toBeNull();
  });

  it("没有 tooltip 配置且没有插槽时不创建弹层", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({ id: "i1", label: "条目", value: 10 }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".af-tooltip__text")).toBeNull();
  });

  it("html tooltip 经过清洗后渲染，脚本与内联事件被移除", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        tooltip: {
          html: '<b class="rich-tip">富文本</b><script>window.__afXss = 1</script>'
            + '<img class="rich-img" src="x" onerror="window.__afXss = 2" />',
        },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".rich-tip")?.textContent).toBe("富文本");
    expect(document.body.querySelector(".af-tooltip__html script")).toBeNull();
    expect(document.body.querySelector(".rich-img")?.getAttribute("onerror")).toBeNull();
    expect(window.__afXss).toBeUndefined();
  });

  it("图标 tooltip 优先展示图标自身说明", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        tooltip: "条目说明",
        icon: { name: "InfoFilled", type: "tooltip", content: "图标说明" },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".af-tooltip__text")?.textContent).toBe("图标说明");
  });

  it("图标无自身说明时悬浮图标回退展示条目 tooltip（支持换行）", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 40,
        tooltip: "状态：未完成\n进度：40%\n负责人：张三",
        icon: { name: "InfoFilled", type: "dialog", content: "点击查看详情" },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("mouseenter");
    await settle();

    const text = document.body.querySelector(".af-tooltip__text")?.textContent || "";
    expect(text).toContain("状态：未完成");
    expect(text).toContain("进度：40%");
    expect(text).toContain("负责人：张三");
  });

  it("条目 tooltip 为 false 时即使分组配置了 tooltip 也不展示", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          tooltip: "分组说明",
          items: [{ id: "i1", label: "条目", value: 10, tooltip: false }],
        },
      ],
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item").trigger("mouseenter");
    await settle();

    expect(document.body.querySelector(".af-tooltip__text")).toBeNull();
  });
});

describe("ActivityFlow icon 交互", () => {
  it("popover 类型点击后打开弹层并展示内容", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        icon: { name: "InfoFilled", type: "popover", content: "预算尚差两万元" },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("click");
    await settle();

    expect(wrapper.emitted("icon-click")).toHaveLength(1);
    expect(document.body.textContent).toContain("预算尚差两万元");
  });

  it("dialog 类型点击后打开对话框，标题与内容正确", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        icon: {
          name: "WarningFilled",
          type: "dialog",
          title: "预算提醒",
          content: "请确认预算调整",
        },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("click");
    await settle();

    const dialog = document.body.querySelector(".el-dialog");
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("预算提醒");
    expect(dialog.textContent).toContain("请确认预算调整");
  });

  it("disabled 图标不抛事件且不可聚焦", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        icon: { name: "InfoFilled", disabled: true, type: "dialog", content: "x" },
      }),
      links: [],
    });
    await flushPromises();

    const icon = wrapper.find(".af-item__icon");
    expect(icon.classes()).toContain("is-disabled");
    expect(icon.attributes("tabindex")).toBe("-1");
    await icon.trigger("click");
    expect(wrapper.emitted("icon-click")).toBeUndefined();
  });

  it("stopPropagation 为 false 时点击图标同时触发条目点击", async () => {
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        icon: { name: "InfoFilled", type: "dialog", content: "x", stopPropagation: false },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("click");
    expect(wrapper.emitted("icon-click")).toHaveLength(1);
    expect(wrapper.emitted("item-click")).toHaveLength(1);
  });

  it("图标支持 onClick 回调与键盘触发", async () => {
    const onClick = vi.fn();
    wrapper = mountActivityFlow({
      groups: groupWith({
        id: "i1",
        label: "条目",
        value: 10,
        icon: { name: "InfoFilled", onClick },
      }),
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-item__icon").trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("icon-click")).toHaveLength(1);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].item.label).toBe("条目");
  });

  it("条目支持键盘 Enter 触发点击", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    await wrapper.findAll(".af-item")[0].trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("item-click")).toHaveLength(1);
    expect(wrapper.emitted("update:activeId")?.[0]).toEqual(["i1"]);
  });

  it("组件级 clickable=false 时条目不派发点击且不可聚焦", async () => {
    wrapper = mountActivityFlow({ clickable: false });
    await flushPromises();

    const item = wrapper.findAll(".af-item")[0];
    expect(item.classes()).toContain("is-static");
    expect(item.attributes("role")).toBeUndefined();
    expect(item.attributes("tabindex")).toBeUndefined();
    expect(item.attributes("aria-pressed")).toBeUndefined();

    await item.trigger("click");
    await item.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("item-click")).toBeUndefined();
    expect(wrapper.emitted("update:activeId")).toBeUndefined();
  });

  it("条目级 clickable 优先于组件级配置", async () => {
    wrapper = mountActivityFlow({
      clickable: false,
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            { id: "i1", label: "静态条目", value: 10 },
            { id: "i2", label: "可点条目", value: 10, clickable: true },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    const [staticItem, clickItem] = wrapper.findAll(".af-item");
    expect(staticItem.classes()).toContain("is-static");
    expect(clickItem.classes()).not.toContain("is-static");
    expect(clickItem.attributes("role")).toBe("button");
    expect(clickItem.attributes("tabindex")).toBe("0");

    await clickItem.trigger("click");
    expect(wrapper.emitted("item-click")).toHaveLength(1);
    expect(wrapper.emitted("update:activeId")?.[0]).toEqual(["i2"]);
  });

  it("分组右上角图标点击抛 icon-click 且不触发条目点击", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          icon: { name: "InfoFilled", type: "dialog", title: "分组说明", content: "分组内容" },
          items: [{ id: "i1", label: "条目" }],
        },
      ],
      links: [],
    });
    await flushPromises();

    await wrapper.find(".af-group__icon").trigger("click");
    await settle();

    expect(wrapper.emitted("icon-click")).toHaveLength(1);
    expect(wrapper.emitted("icon-click")[0][0].group.title).toBe("分组");
    expect(wrapper.emitted("item-click")).toBeUndefined();
    expect(document.body.querySelector(".el-dialog")?.textContent).toContain("分组内容");
  });
});
