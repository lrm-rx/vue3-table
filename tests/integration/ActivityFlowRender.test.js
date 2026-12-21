// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";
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
});

const singleGroup = (items) => [{ id: "g1", title: "分组", items }];

describe("ActivityFlow 展示配置", () => {
  it("bar 形态与 showValue 显示百分比 / 状态文案", async () => {
    wrapper = mountActivityFlow({
      variant: "bar",
      showValue: true,
      groups: singleGroup([
        { id: "i1", label: "进度", value: 23 },
        { id: "i2", label: "状态", value: "completed" },
      ]),
      links: [],
    });
    await flushPromises();

    const items = wrapper.findAll(".af-item");
    expect(items[0].classes()).toContain("af-item--bar");
    expect(wrapper.findAll(".af-item__value").map((node) => node.text())).toEqual(["23%", "已完成"]);
  });

  it("showValue 统一控制百分比与状态文案", async () => {
    const groups = [
      {
        id: "g1",
        title: "分组",
        items: [
          { id: "i1", label: "百分比条目", value: 45 },
          { id: "i2", label: "状态条目", value: "completed" },
        ],
      },
    ];

    wrapper = mountActivityFlow({ groups, links: [], showValue: true });
    await flushPromises();
    expect(wrapper.findAll(".af-item__value").map((node) => node.text())).toEqual(["45%", "已完成"]);
    wrapper.unmount();

    wrapper = mountActivityFlow({ groups, links: [], showValue: false });
    await flushPromises();
    expect(wrapper.findAll(".af-item__value")).toHaveLength(0);
  });

  it("条目级 showValue 覆盖组件级开关", async () => {
    wrapper = mountActivityFlow({
      showValue: false,
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            { id: "i1", label: "百分比", value: 30, showValue: true },
            { id: "i2", label: "状态", value: "submitted" },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    expect(wrapper.findAll(".af-item__value").map((node) => node.text())).toEqual(["30%"]);
  });

  it("muted 条目使用灰色背景、不渲染进度填充，文案与状态信息保留", async () => {
    wrapper = mountActivityFlow({
      showValue: true,
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            { id: "i1", label: "普通条目", value: 60 },
            { id: "i2", label: "灰底条目", value: 20, muted: true },
            { id: "i3", label: "自定义灰底", value: 20, muted: true, mutedColor: "rgb(240, 242, 245)" },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    const items = wrapper.findAll(".af-item");
    expect(items[0].find(".af-item__fill").exists()).toBe(true);
    expect(items[1].classes()).toContain("is-muted");
    expect(items[1].find(".af-item__fill").exists()).toBe(false);
    expect(items[1].text()).toContain("20%");
    expect(items[2].attributes("style")).toContain("background: rgb(240, 242, 245)");
    expect(items[2].find(".af-item__fill").exists()).toBe(false);
  });

  it("条目 backgroundColor 优先级最高，覆盖 muted 灰底与 mutedColor", async () => {
    wrapper = mountActivityFlow({
      mutedColor: "#d0d7e2",
      groups: [
        {
          id: "g1",
          title: "分组",
          items: [
            { id: "i1", label: "自定义背景", value: 20, backgroundColor: "rgb(248, 220, 220)" },
            {
              id: "i2",
              label: "自定义覆盖灰底",
              value: 20,
              muted: true,
              mutedColor: "rgb(240, 242, 245)",
              backgroundColor: "rgb(220, 240, 220)",
            },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    const items = wrapper.findAll(".af-item");
    expect(items[0].attributes("style")).toContain("background: rgb(248, 220, 220)");
    expect(items[1].attributes("style")).toContain("background: rgb(220, 240, 220)");
    expect(items[1].attributes("style")).not.toContain("240, 242, 245");
  });

  it("分组与条目支持 className 与自定义 style", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          title: "分组",
          className: "my-group",
          style: { borderColor: "rgb(1, 2, 3)" },
          items: [
            {
              id: "i1",
              label: "条目",
              value: 30,
              className: "my-item",
              backgroundColor: "#ffffff",
              style: { background: "rgb(9, 9, 9)" },
            },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    const group = wrapper.find(".af-group");
    expect(group.classes()).toContain("my-group");
    expect(group.attributes("style")).toContain("border-color: rgb(1, 2, 3)");
    // 布局定位内联样式仍然保留
    expect(group.attributes("style")).toContain("translate");

    const item = wrapper.find(".af-item");
    expect(item.classes()).toContain("my-item");
    // item.style 最后合并，优先级高于 backgroundColor
    expect(item.attributes("style")).toContain("background: rgb(9, 9, 9)");
  });

  it("muted 条目在细进度条形态下同样不绘制进度线", async () => {
    wrapper = mountActivityFlow({
      variant: "bar",
      showValue: true,
      groups: [{ id: "g1", title: "分组", items: [{ id: "i1", label: "灰底", value: 20, muted: true }] }],
      links: [],
    });
    await flushPromises();

    expect(wrapper.find(".af-item").classes()).toContain("is-muted");
    expect(wrapper.find(".af-item__fill").exists()).toBe(false);
    expect(wrapper.find(".af-item__value").text()).toBe("20%");
  });

  it("自定义 statusMap 支持中间比例与自定义颜色", async () => {
    wrapper = mountActivityFlow({
      statusMap: { doing: { label: "进行中", ratio: 40, color: "#ff0000" } },
      groups: singleGroup([{ id: "i1", label: "进行中", value: "doing" }]),
      links: [],
    });
    await flushPromises();

    const fill = wrapper.find(".af-item__fill");
    expect(fill.attributes("style")).toContain("scaleX(0.4)");
    expect(fill.attributes("style")).toContain("rgba(255, 0, 0, 0.22)");
  });

  it("activeId 与 item.active 均可触发条目/分组高亮", async () => {
    wrapper = mountActivityFlow({
      activeId: "i2",
      groups: [
        {
          id: "g1",
          title: "分组一",
          items: [{ id: "i1", label: "A" }, { id: "i2", label: "B" }],
        },
        {
          id: "g2",
          title: "分组二",
          items: [{ id: "i3", label: "C", active: true }],
        },
      ],
      links: [],
    });
    await flushPromises();

    const items = wrapper.findAll(".af-item");
    expect(items[1].classes()).toContain("is-active");
    expect(items[2].classes()).toContain("is-active");
    expect(items[0].classes()).not.toContain("is-active");

    const groups = wrapper.findAll(".af-group");
    expect(groups[0].classes()).toContain("is-active");
    expect(groups[1].classes()).toContain("is-active");
  });

  it("maxHeight 转换为画布 max-height 样式", async () => {
    wrapper = mountActivityFlow({ maxHeight: 260 });
    await flushPromises();

    const style = wrapper.find(".af__canvas").attributes("style");
    expect(style).toContain("max-height: 260px");
    expect(style).toContain("overflow-y: auto");
  });

  it("空数据展示默认文案，可通过 empty 插槽覆盖", async () => {
    wrapper = mountActivityFlow({ groups: [], links: [] });
    await flushPromises();
    expect(wrapper.find(".af__state").text()).toBe("暂无数据");
    wrapper.unmount();

    wrapper = mountActivityFlow(
      { groups: [], links: [] },
      { slots: { empty: () => h("span", { class: "af-empty-slot" }, "无流程") } },
    );
    await flushPromises();
    expect(wrapper.find(".af-empty-slot").text()).toBe("无流程");
  });

  it("手动 x / y 覆盖自动定位", async () => {
    wrapper = mountActivityFlow({
      groups: [
        { id: "g1", title: "A", items: [{ id: "i1", label: "1" }], x: 500, y: 120 },
        { id: "g2", title: "B", items: [{ id: "i2", label: "2" }] },
      ],
      links: [],
    });
    await flushPromises();

    const first = wrapper.findAll(".af-group")[0];
    expect(first.attributes("style")).toContain("translate(500px, 120px)");
  });

  it("内部小箭头数量等于每组条目数 - 1", async () => {
    wrapper = mountActivityFlow({
      groups: [
        { id: "g1", title: "A", items: [{ id: "i1", label: "1" }, { id: "i2", label: "2" }] },
        { id: "g2", title: "B", items: [{ id: "i3", label: "3" }] },
      ],
      links: [],
    });
    await flushPromises();

    expect(wrapper.findAll(".af-item__connector")).toHaveLength(1);
  });

  it("分组与条目图标支持 name 字符串、component 与 render 函数", async () => {
    const CustomIcon = { render: () => h("svg", { class: "custom-svg" }) };
    wrapper = mountActivityFlow({
      iconSize: 18,
      groups: [
        {
          id: "g1",
          title: "A",
          icon: { name: "InfoFilled", type: "tooltip", content: "分组说明" },
          items: [
            { id: "i1", label: "组件图标", icon: { component: CustomIcon } },
            { id: "i2", label: "渲染图标", icon: { render: () => h("i", { class: "render-icon" }) } },
          ],
        },
      ],
      links: [],
    });
    await flushPromises();

    expect(wrapper.find(".af-group__icon svg").exists()).toBe(true);
    expect(wrapper.find(".custom-svg").exists()).toBe(true);
    expect(wrapper.find(".render-icon").exists()).toBe(true);
    expect(wrapper.find(".af-item__icon .el-icon").attributes("style")).toContain("18px");
    expect(wrapper.findAll(".af-item")[0].classes()).toContain("has-icon");
  });
});

describe("ActivityFlow 分组标题", () => {
  it("无标题 / 空标题不渲染标题文本且不占用标题高度", async () => {
    wrapper = mountActivityFlow({
      groups: [
        { id: "g1", items: [{ id: "i1", label: "无标题" }] },
        { id: "g2", title: "   ", items: [{ id: "i2", label: "空白标题" }] },
      ],
      links: [],
    });
    await flushPromises();

    expect(wrapper.findAll(".af-group__title")).toHaveLength(0);
    expect(wrapper.findAll(".af-group__header.is-empty")).toHaveLength(2);
    wrapper.findAll(".af-group").forEach((group) => {
      expect(group.attributes("style")).toContain("height: 58px");
    });
  });

  it("有标题时分组的标题高度与无标题分组不同", async () => {
    wrapper = mountActivityFlow({
      groups: [
        { id: "g1", items: [{ id: "i1", label: "无标题" }] },
        { id: "g2", title: "有标题", items: [{ id: "i2", label: "有标题" }] },
      ],
      links: [],
    });
    await flushPromises();

    const groups = wrapper.findAll(".af-group");
    expect(groups[0].attributes("style")).toContain("height: 58px");
    expect(groups[1].attributes("style")).toContain("height: 88px");
    expect(groups[1].find(".af-group__title").text()).toBe("有标题");
  });

  it("标题支持 render 函数（JSX / h）", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          title: ({ group }) => h("span", { class: "title-jsx" }, `${group.id}-JSX`),
          items: [{ id: "i1", label: "条目" }],
        },
      ],
      links: [],
    });
    await flushPromises();

    expect(wrapper.find(".title-jsx").text()).toBe("g1-JSX");
    expect(wrapper.find(".af-group__title").classes()).toContain("is-render");
    expect(wrapper.find(".af-group__header").classes()).not.toContain("is-empty");
  });

  it("无标题但配置图标时，图标位于矩形外侧右上角", async () => {
    wrapper = mountActivityFlow({
      groups: [
        {
          id: "g1",
          icon: { name: "InfoFilled", type: "tooltip", content: "分组说明" },
          items: [{ id: "i1", label: "条目" }],
        },
        {
          id: "g2",
          title: "有标题",
          icon: { name: "InfoFilled", type: "tooltip", content: "分组说明" },
          items: [{ id: "i2", label: "条目" }],
        },
      ],
      links: [],
    });
    await flushPromises();

    const headers = wrapper.findAll(".af-group__header");
    expect(headers[0].classes()).toContain("is-empty");
    const outsideIcon = headers[0].find(".af-group__icon");
    expect(outsideIcon.classes()).toContain("is-outside");
    expect(headers[1].find(".af-group__icon").classes()).not.toContain("is-outside");
    expect(outsideIcon.find("svg").exists()).toBe(true);
  });
});
