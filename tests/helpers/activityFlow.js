import { vi } from "vitest";
import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import ActivityFlow from "../../src/components/activityFlow/index.vue";

export const globalConfig = {
  plugins: [ElementPlus],
  components: { ...ElementPlusIconsVue },
};

export const createGroups = () => [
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

export const createLinks = () => [{ source: "g1", target: "g2" }];

/** jsdom 无 ResizeObserver，提供可手动触发宽度的桩。 */
export const stubResizeObserver = () => {
  const instances = [];

  class ResizeObserverMock {
    constructor(callback) {
      this.callback = callback;
      instances.push(this);
    }

    observe() {}

    unobserve() {}

    disconnect() {}

    fire(width) {
      this.callback([{ contentRect: { width } }]);
    }
  }

  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  return instances;
};

export const mountActivityFlow = (props = {}, options = {}) => mount(ActivityFlow, {
  attachTo: document.body,
  global: globalConfig,
  props: {
    groups: createGroups(),
    links: createLinks(),
    ...props,
  },
  ...options,
});
