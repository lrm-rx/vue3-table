// icon 配置归一化：支持字符串（全局注册的 Element Plus 图标名）、组件、render 函数。
import { markRaw, toRaw } from "vue";

const DEFAULT_TYPE = "tooltip";

export const resolveIcon = (icon) => {
  if (!icon) return null;
  if (typeof icon === "string") return { name: icon, type: DEFAULT_TYPE };
  if (typeof icon === "function") return { render: icon, type: DEFAULT_TYPE };
  if (typeof icon !== "object") return null;

  const resolved = { ...icon, type: icon.type || DEFAULT_TYPE };
  if (icon.component) {
    // 组件对象若被响应式代理包裹会触发 Vue 警告，这里统一取原始对象并标记 raw。
    resolved.component = markRaw(toRaw(icon.component));
  }
  return resolved;
};
