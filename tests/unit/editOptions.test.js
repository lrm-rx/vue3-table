import { describe, it, expect } from "vitest";
import {
  normalizeEditOption,
  normalizeEditOptions,
  resolveEditOptionKeys,
  isSameEditOptionValue,
  formatEditOptionValue,
  DEFAULT_EDIT_OPTION_KEYS,
} from "../../src/components/tablePro/utils/editOptions.js";

describe("resolveEditOptionKeys（字段映射合并）", () => {
  it("默认映射为 label / value / disabled", () => {
    expect(resolveEditOptionKeys()).toEqual(DEFAULT_EDIT_OPTION_KEYS);
    expect(resolveEditOptionKeys(null, undefined, "x")).toEqual(
      DEFAULT_EDIT_OPTION_KEYS,
    );
  });

  it("多来源按低 → 高优先级叠加；未配置的一侧保持低优先级值", () => {
    const keys = resolveEditOptionKeys(
      { label: "name", value: "code" },
      { value: "id" },
      { label: "text" },
    );
    expect(keys).toEqual({ label: "text", value: "id", disabled: "disabled" });
  });

  it("忽略非字符串键名（如 Element Plus props 里的布尔 / 对象配置）", () => {
    const keys = resolveEditOptionKeys(
      { label: "name", value: "code" },
      { label: true, value: { a: 1 }, disabled: false },
    );
    expect(keys).toEqual({
      label: "name",
      value: "code",
      disabled: "disabled",
    });
  });

  it("空字符串键名视为未配置，回退低优先级 / 默认值", () => {
    const keys = resolveEditOptionKeys(
      { label: "", value: "code" },
      { label: "name", value: "" },
    );
    expect(keys.label).toBe("name");
    expect(keys.value).toBe("code");
  });
});

describe("normalizeEditOptions（数组归一化）", () => {
  it("字符串 / 数字 / 布尔标量：label 与 value 均取原值并保留原始类型", () => {
    expect(normalizeEditOptions(["研发部", "产品部", 0, 1, false, true])).toEqual(
      [
        { label: "研发部", value: "研发部" },
        { label: "产品部", value: "产品部" },
        { label: 0, value: 0 },
        { label: 1, value: 1 },
        { label: false, value: false },
        { label: true, value: true },
      ],
    );
  });

  it("标准对象原样复用（不拷贝、保留 disabled / props 等字段）", () => {
    const raw = [{ label: "研发部", value: "dev", disabled: true }];
    const list = normalizeEditOptions(raw);
    expect(list).toHaveLength(1);
    expect(list[0]).toBe(raw[0]);
  });

  it("对象一侧缺失时互相回退（label → value / value → label）", () => {
    expect(
      normalizeEditOptions([{ label: "启用" }, { value: "dev" }]),
    ).toEqual([
      { label: "启用", value: "启用" },
      { label: "dev", value: "dev" },
    ]);
  });

  it("对象字段名缺失时回退标准 label / value（fieldNames 只覆盖已配置的一侧）", () => {
    const list = normalizeEditOptions(
      [
        { name: "管理员", code: "admin" },
        { label: "访客", value: "viewer" },
      ],
      { label: "name", value: "code" },
    );
    expect(list).toEqual([
      { name: "管理员", code: "admin", label: "管理员", value: "admin" },
      { label: "访客", value: "viewer" },
    ]);
  });

  it("支持自定义 disabled 字段与 props 透传字段", () => {
    const list = normalizeEditOptions(
      [{ name: "禁用项", code: "off", off: true, props: { border: true } }],
      { label: "name", value: "code", disabled: "off" },
    );
    expect(list[0]).toMatchObject({
      label: "禁用项",
      value: "off",
      disabled: true,
      props: { border: true },
    });
  });

  it("falsy 值（0 / false / 空字符串）与 nullish 一侧回退处理正确", () => {
    expect(normalizeEditOptions([{ label: 0, value: 0 }])[0]).toEqual({
      label: 0,
      value: 0,
    });
    expect(normalizeEditOptions([{ label: false, value: false }])[0]).toEqual({
      label: false,
      value: false,
    });
    expect(normalizeEditOptions([{ label: "", value: "" }])[0]).toEqual({
      label: "",
      value: "",
    });
    // null / undefined 一侧按缺省处理，回退另一侧（不保留 null 作为显示文本）
    expect(normalizeEditOptions([{ label: null, value: "x" }])[0]).toMatchObject({
      label: "x",
      value: "x",
    });
    expect(normalizeEditOptions([{ label: "A", value: null }])[0]).toMatchObject({
      label: "A",
      value: "A",
    });
    expect(
      normalizeEditOptions([{ label: "A", value: undefined }])[0],
    ).toMatchObject({ label: "A", value: "A" });
    // label / value 均为空字符串是合法值，不应被当作缺省丢弃
    expect(normalizeEditOptions([{ label: "", value: "" }])).toHaveLength(1);
  });

  it("不修改原始选项对象 / 数组（自定义字段映射只产生归一化副本）", () => {
    const rawObjects = [{ name: "甲", code: "a" }];
    const rawArray = rawObjects.slice();
    const list = normalizeEditOptions(rawArray, { label: "name", value: "code" });
    expect(list).toHaveLength(1);
    expect(list[0]).not.toBe(rawObjects[0]);
    expect(rawObjects[0]).toEqual({ name: "甲", code: "a" });
    expect(rawArray).toEqual([{ name: "甲", code: "a" }]);
    expect(rawArray).not.toBe(list);
  });

  it("重复值 / 重复对象项均保留（顺序与数量不变）", () => {
    const list = normalizeEditOptions([
      "甲",
      "甲",
      { label: "同", value: "x" },
      { label: "同2", value: "x" },
    ]);
    expect(list.map((o) => o.value)).toEqual(["甲", "甲", "x", "x"]);
    expect(list.map((o) => o.label)).toEqual(["甲", "甲", "同", "同2"]);
  });

  it("混合数组：忽略 null / undefined / 无法识别的对象，且不修改原数组", () => {
    const raw = [
      "研发部",
      null,
      { label: "产品部", value: "product" },
      undefined,
      { a: 1 },
      "运营部",
    ];
    const list = normalizeEditOptions(raw);
    expect(list.map((o) => o.value)).toEqual(["研发部", "product", "运营部"]);
    expect(raw).toHaveLength(6);
    expect(raw[0]).toBe("研发部");
  });

  it("非数组输入安全兜底为空数组", () => {
    expect(normalizeEditOptions(null)).toEqual([]);
    expect(normalizeEditOptions(undefined)).toEqual([]);
    expect(normalizeEditOptions({ label: "A", value: "a" })).toEqual([]);
  });

  it("normalizeEditOption 单项接口：标量 / 对象 / 空值", () => {
    expect(normalizeEditOption("A")).toEqual({ label: "A", value: "A" });
    expect(normalizeEditOption(null)).toBeNull();
    expect(normalizeEditOption(undefined)).toBeNull();
    expect(normalizeEditOption({ label: "A", value: "a" })).toEqual({
      label: "A",
      value: "a",
    });
  });
});

describe("isSameEditOptionValue（选项值等价判定）", () => {
  it("原始值：=== 优先，并兼容数字 / 字符串混用（保持原有行为）", () => {
    expect(isSameEditOptionValue("dev", "dev")).toBe(true);
    expect(isSameEditOptionValue(1, "1")).toBe(true);
    expect(isSameEditOptionValue(0, "0")).toBe(true);
    expect(isSameEditOptionValue(false, "false")).toBe(true);
    expect(isSameEditOptionValue("dev", "product")).toBe(false);
  });

  it("对象值：按内容深度比较，不同引用但内容相同也算命中", () => {
    expect(isSameEditOptionValue({ id: "dev" }, { id: "dev" })).toBe(true);
    expect(
      isSameEditOptionValue({ id: "dev", tags: ["a"] }, { id: "dev", tags: ["a"] }),
    ).toBe(true);
    // 修复 String(obj) 恒等导致误命中第一个选项的问题
    expect(isSameEditOptionValue({ id: "dev" }, { id: "product" })).toBe(false);
  });

  it("对象与原始值不相等；null / undefined 不误命中", () => {
    expect(isSameEditOptionValue({ id: "dev" }, "dev")).toBe(false);
    expect(isSameEditOptionValue("dev", { id: "dev" })).toBe(false);
    expect(isSameEditOptionValue(null, undefined)).toBe(false);
    expect(isSameEditOptionValue(null, null)).toBe(true);
    expect(isSameEditOptionValue(null, "null")).toBe(false);
  });
});

describe("formatEditOptionValue（未命中选项时的展示文本）", () => {
  it("原始值 String 化；空值展示空字符串", () => {
    expect(formatEditOptionValue("dev")).toBe("dev");
    expect(formatEditOptionValue(0)).toBe("0");
    expect(formatEditOptionValue(false)).toBe("false");
    expect(formatEditOptionValue(null)).toBe("");
    expect(formatEditOptionValue(undefined)).toBe("");
  });

  it("对象优先取 label / name 等文本字段，避免 [object Object]", () => {
    expect(formatEditOptionValue({ label: "研发部", value: "dev" })).toBe(
      "研发部",
    );
    expect(formatEditOptionValue({ name: "产品部", id: "product" })).toBe(
      "产品部",
    );
    expect(formatEditOptionValue({ id: "x" })).toBe('{"id":"x"}');
  });

  it("数组逐个格式化后以逗号连接（保持原有数组展示）", () => {
    expect(formatEditOptionValue(["a", "b"])).toBe("a,b");
    expect(formatEditOptionValue([{ label: "研发部" }, { label: "产品部" }])).toBe(
      "研发部,产品部",
    );
  });

  it("循环引用对象不抛错（兜底 String）", () => {
    const circular = {};
    circular.self = circular;
    expect(formatEditOptionValue(circular)).toBe("[object Object]");
  });
});

describe("normalizeEditOptions 缓存（ElSelectV2 大列表性能）", () => {
  it("重复调用返回同一缓存数组；标准对象数组零拷贝复用原数组", () => {
    const strings = ["甲", "乙", "丙"];
    const first = normalizeEditOptions(strings);
    expect(normalizeEditOptions(strings)).toBe(first);
    expect(normalizeEditOptions(strings)).toBe(first);

    const objects = [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ];
    expect(normalizeEditOptions(objects)).toBe(objects);
    expect(normalizeEditOptions(objects)).toBe(objects);
  });

  it("原地 push / 替换项 / 修改字段时缓存失效并重新归一化", () => {
    const raw = [
      { name: "甲", code: "a" },
      { name: "乙", code: "b" },
    ];
    const keys = { label: "name", value: "code" };
    const first = normalizeEditOptions(raw, keys);
    expect(first.map((o) => o.label)).toEqual(["甲", "乙"]);
    expect(first[0]).not.toBe(raw[0]);

    raw[0].name = "甲甲";
    const afterField = normalizeEditOptions(raw, keys);
    expect(afterField).not.toBe(first);
    expect(afterField.map((o) => o.label)).toEqual(["甲甲", "乙"]);

    raw.push({ name: "丙", code: "c" });
    expect(normalizeEditOptions(raw, keys).map((o) => o.value)).toEqual([
      "a",
      "b",
      "c",
    ]);

    raw[1] = { name: "乙乙", code: "b2" };
    expect(normalizeEditOptions(raw, keys).map((o) => o.label)).toEqual([
      "甲甲",
      "乙乙",
      "丙",
    ]);
  });

  it("标量数组 push / 替换 / 排序后缓存失效", () => {
    const raw = ["甲", "乙"];
    const first = normalizeEditOptions(raw);
    expect(first.map((o) => o.value)).toEqual(["甲", "乙"]);
    raw.push("丙");
    expect(normalizeEditOptions(raw).map((o) => o.value)).toEqual([
      "甲",
      "乙",
      "丙",
    ]);
    raw[0] = "甲甲";
    expect(normalizeEditOptions(raw).map((o) => o.value)).toEqual([
      "甲甲",
      "乙",
      "丙",
    ]);
    raw.reverse();
    expect(normalizeEditOptions(raw).map((o) => o.value)).toEqual([
      "丙",
      "乙",
      "甲甲",
    ]);
  });

  it("不同字段映射签名缓存互不干扰", () => {
    const raw = [{ name: "甲", code: "a", label: "L", value: "V" }];
    const byDefault = normalizeEditOptions(raw);
    const byCustom = normalizeEditOptions(raw, { label: "name", value: "code" });
    expect(byDefault[0]).toMatchObject({ label: "L", value: "V" });
    expect(byCustom[0]).toMatchObject({ label: "甲", value: "a" });
    // 再次使用默认映射仍命中原缓存
    expect(normalizeEditOptions(raw)).toBe(byDefault);
    expect(normalizeEditOptions(raw, { label: "name", value: "code" })).toBe(
      byCustom,
    );
  });

  it("选项 props 引用变化时缓存失效；零拷贝数组原地改字段直接反映", () => {
    const raw = [{ name: "甲", code: "a", props: { disabled: true } }];
    const keys = { label: "name", value: "code" };
    const first = normalizeEditOptions(raw, keys);
    expect(first[0].props).toEqual({ disabled: true });
    raw[0].props = { disabled: false };
    const second = normalizeEditOptions(raw, keys);
    expect(second[0].props).toEqual({ disabled: false });
    expect(second).not.toBe(first);

    const standard = [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ];
    const copyRef = normalizeEditOptions(standard);
    expect(copyRef).toBe(standard);
    standard[0].label = "甲甲";
    expect(normalizeEditOptions(standard)[0].label).toBe("甲甲");
  });

  it("含空项的混合数组缓存校验使用原始下标映射，变更后可正确重建", () => {
    const raw = [
      null,
      "甲",
      { label: "乙", value: "b", disabled: true },
      undefined,
    ];
    const first = normalizeEditOptions(raw);
    expect(first.map((o) => o.value)).toEqual(["甲", "b"]);
    // 标准对象项直接复用（disabled 变更实时生效）
    raw[2].disabled = false;
    const second = normalizeEditOptions(raw);
    expect(second).toBe(first);
    expect(second[1].disabled).toBe(false);
    // 原始下标对应标量项被替换 → 失效重建
    raw[1] = "丙";
    const third = normalizeEditOptions(raw);
    expect(third.map((o) => o.value)).toEqual(["丙", "b"]);
    // 原为 null 的项新增合法值 → 失效重建
    raw[0] = "新增";
    expect(normalizeEditOptions(raw).map((o) => o.value)).toEqual([
      "新增",
      "丙",
      "b",
    ]);
  });
});
