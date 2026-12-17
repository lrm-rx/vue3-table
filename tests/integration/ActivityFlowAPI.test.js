// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { flushPromises } from "@vue/test-utils";
import {
  createGroups,
  createLinks,
  mountActivityFlow,
  stubResizeObserver,
} from "../helpers/activityFlow";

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

const labels = () => wrapper.findAll(".af-item__label").map((node) => node.text());
const groupStyle = () => wrapper.findAll(".af-group").map((node) => node.attributes("style"));

describe("ActivityFlow 数据接口", () => {
  it("getItem 支持 id / { groupId, itemId } / [groupId, index] 三种定位", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    expect(wrapper.vm.getItem("i1").label).toBe("方案评审");
    expect(wrapper.vm.getItem({ groupId: "g2", itemId: "i3" }).label).toBe("签到核销");
    expect(wrapper.vm.getItem(["g1", 1]).label).toBe("预算申请");
    expect(wrapper.vm.getItem("missing")).toBeNull();
  });

  it("未知 key 不抛错、不触发 emit", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    expect(wrapper.vm.setItemValue("missing", 10)).toBe(false);
    expect(wrapper.vm.patchItem("missing", { label: "x" })).toBe(false);
    await flushPromises();
    expect(wrapper.emitted("update:groups")).toBeUndefined();
  });

  it("patchItem / patchItems 修改展示属性且不改变布局", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();
    const before = groupStyle();

    wrapper.vm.patchItem("i1", { label: "方案评审（改）", color: "#123456" });
    wrapper.vm.patchItems([
      { key: "i2", patch: { showValue: true } },
      { key: "missing", patch: { label: "忽略" } },
      null,
    ]);
    await flushPromises();

    expect(labels()[0]).toBe("方案评审（改）");
    expect(wrapper.findAll(".af-item__value").map((node) => node.text())).toContain("已完成");
    expect(groupStyle()).toEqual(before);
    expect(wrapper.emitted("update:groups")).toHaveLength(1);
  });

  it("addItems 支持指定插入位置，缺省 id 自动生成", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    const created = wrapper.vm.addItems("g1", [{ label: "置顶条目" }], 0);
    await flushPromises();

    expect(created).toHaveLength(1);
    expect(created[0]).toMatch(/^g1__af_\d+$/);
    expect(labels()[0]).toBe("置顶条目");
    expect(wrapper.vm.getGroups()[0].items).toHaveLength(3);
  });

  it("addItems 缺省 index 追加到末尾，未知分组返回空数组", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    wrapper.vm.addItems("g2", [{ id: "i4", label: "追加" }]);
    await flushPromises();
    expect(labels().at(-1)).toBe("追加");
    expect(wrapper.vm.addItems("missing", [{ label: "x" }])).toEqual([]);
  });

  it("removeItems 支持批量与重复 key 去重计数", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    expect(wrapper.vm.removeItems(["i1", "i1"])).toBe(1);
    await flushPromises();
    expect(labels()).not.toContain("方案评审");
    expect(wrapper.findAll(".af-item")).toHaveLength(2);
  });

  it("moveItem 调整条目顺序", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    expect(wrapper.vm.moveItem("i2", 0)).toBe(true);
    await flushPromises();
    expect(labels().slice(0, 2)).toEqual(["预算申请", "方案评审"]);
    expect(wrapper.vm.moveItem("missing", 0)).toBe(false);
  });

  it("updateGroup 修改标题等分组属性", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    wrapper.vm.updateGroup("g2", { title: "现场执行（已调整）" });
    await flushPromises();
    expect(wrapper.text()).toContain("现场执行（已调整）");
    expect(wrapper.vm.updateGroup("missing", { title: "x" })).toBe(false);
  });

  it("updateLinks 重算连线并抛 update:links", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();
    expect(wrapper.findAll(".af__edge")).toHaveLength(1);

    wrapper.vm.updateLinks([]);
    await flushPromises();
    expect(wrapper.findAll(".af__edge")).toHaveLength(0);
    expect(wrapper.emitted("update:links")).toHaveLength(1);

    wrapper.vm.updateLinks([{ source: "g1", target: "g2", dashed: true }]);
    await flushPromises();
    expect(wrapper.findAll(".af__edge")).toHaveLength(1);
    expect(wrapper.find(".af__edge").classes()).toContain("is-dashed");
  });

  it("addGroups / removeGroups 增删分组", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    wrapper.vm.addGroups([{ id: "g3", title: "复盘归档" }]);
    await flushPromises();
    expect(wrapper.findAll(".af-group")).toHaveLength(3);

    wrapper.vm.removeGroups("g3");
    await flushPromises();
    expect(wrapper.findAll(".af-group")).toHaveLength(2);
  });

  it("batch 内多次变更合并为一次 emit 并返回 Promise", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    const result = wrapper.vm.batch((api) => {
      api.addItems("g1", [{ id: "i4", label: "新增" }]);
      api.removeItems(["i2"]);
      api.updateGroup("g2", { title: "批量标题" });
    });

    expect(result).toBeInstanceOf(Promise);
    await result;
    await flushPromises();

    expect(wrapper.emitted("update:groups")).toHaveLength(1);
    expect(labels()).toContain("新增");
    expect(wrapper.text()).toContain("批量标题");
  });

  it("高频改值合并为一次 emit，布局与 DOM 节点复用", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();
    const groupElement = wrapper.find(".af-group").element;
    const stageStyle = wrapper.find(".af__stage").attributes("style");

    for (let index = 0; index < 200; index += 1) {
      wrapper.vm.setItemValue("i1", index % 100);
    }
    await flushPromises();

    expect(wrapper.emitted("update:groups")).toHaveLength(1);
    expect(wrapper.vm.getItem("i1").value).toBe(99);
    expect(wrapper.find(".af-group").element).toBe(groupElement);
    expect(wrapper.find(".af__stage").attributes("style")).toBe(stageStyle);
  });

  it("update 后会抛 change 事件并携带最新数据", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    wrapper.vm.setItemValue("i1", 66);
    await flushPromises();

    const changes = wrapper.emitted("change") || [];
    const last = changes.at(-1)[0];
    expect(last.groups.find((group) => group.id === "g1").items.find((item) => item.id === "i1").value)
      .toBe(66);
    expect(last.links).toHaveLength(1);
  });

  it("flush 立即落盘，updateItemsWhere 条件批量生效", async () => {
    wrapper = mountActivityFlow();
    await flushPromises();

    wrapper.vm.setItemValue("i1", 5);
    await wrapper.vm.flush();
    expect(wrapper.emitted("update:groups")).toHaveLength(1);

    const count = wrapper.vm.updateItemsWhere(
      "g2",
      (item) => item.value === "unsubmitted",
      { value: "submitted" },
    );
    await flushPromises();
    expect(count).toBe(1);
    expect(wrapper.vm.getItem("i3").value).toBe("submitted");
  });

  it("mutable 模式下分组与连线原地更新且不抛 update 事件", async () => {
    const groups = reactive(createGroups());
    const links = reactive(createLinks());
    wrapper = mountActivityFlow({ groups, links, mutable: true });
    await flushPromises();

    wrapper.vm.setItemValue("i1", 88);
    wrapper.vm.updateLinks([]);
    await flushPromises();

    expect(groups[0].items[0].value).toBe(88);
    expect(links).toHaveLength(0);
    expect(wrapper.emitted("update:groups")).toBeUndefined();
    expect(wrapper.emitted("update:links")).toBeUndefined();
  });

  it("受控模式回灌不会覆盖未提交的内部值", async () => {
    const groups = createGroups();
    wrapper = mountActivityFlow({ groups });
    await flushPromises();

    wrapper.vm.setItemValue("i1", 42);
    await flushPromises();

    // 父级未接 v-model 时，旧 props 引用变化不应把内部值重置
    await wrapper.setProps({ links: [...createLinks()] });
    await flushPromises();

    expect(wrapper.vm.getItem("i1").value).toBe(42);
  });
});
