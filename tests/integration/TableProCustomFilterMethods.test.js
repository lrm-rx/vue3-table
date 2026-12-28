// @vitest-environment jsdom
/**
 * customFilterMethods：未传 requestFilterAPI 时的 FilterCheckbox 选项回退数据源。
 * 覆盖函数 / 字段映射 / 类型映射 / default 回退、requestFilterAPI 优先级、分页参数透传、
 * filterDataCallback + filterOptionKeys 复用，以及 localFilterSort 禁用。
 */
import { describe, it, expect, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";

const COLUMNS = [
  { field: "role", title: "角色", filterType: "FilterCheckbox" },
  { field: "dept", title: "部门", filterType: "FilterCheckbox" },
];

const mountTablePro = async (props = {}) => {
  const g = createVxeGridStub();
  const wrapper = mount(TablePro, {
    props: { columns: COLUMNS, data: [], pagination: true, ...props },
    global: {
      stubs: {
        "vxe-grid": g.stub,
        "vxe-button": true,
        "el-pagination": ElPaginationStub,
      },
    },
  });
  await flushPromises();
  const tp = wrapper.findComponent({ name: "VxeGridStub" });
  const tableProVm = tp.vm.$.parent;
  const ctx = tableProVm.provides.tableProFilterContext;
  return { wrapper, grid: g, ctx };
};

describe("customFilterMethods 自定义过滤选项", () => {
  it("函数形式：未传 requestFilterAPI 时拉取 FilterCheckbox 选项，并复用 filterDataCallback / filterOptionKeys", async () => {
    const rawRows = [
      { name: "管理员", code: "admin" },
      { name: "访客", code: "viewer" },
    ];
    const customFilterMethods = vi.fn(async () => rawRows);
    const filterDataCallback = vi.fn((rows) => rows);
    const { ctx } = await mountTablePro({
      customFilterMethods,
      filterDataCallback,
      filterOptionKeys: { label: "name", value: "code" },
    });

    expect(ctx.hasRemoteFilterAPI("role")).toBe(true);
    const options = await ctx.fetchFilterOptions("role");
    expect(customFilterMethods).toHaveBeenCalledWith({ field: "role", filters: {} });
    expect(filterDataCallback).toHaveBeenCalledWith(rawRows);
    expect(options).toEqual([
      { label: "管理员", value: "admin" },
      { label: "访客", value: "viewer" },
    ]);
  });

  it("对象形式：field 方法优先，其次 FilterCheckbox / checkbox / default", async () => {
    const fieldMethod = vi.fn(async () => [{ label: "字段级", value: "field" }]);
    const typeMethod = vi.fn(async () => [{ label: "类型级", value: "type" }]);
    const checkboxMethod = vi.fn(async () => [{ label: "小写类型", value: "checkbox" }]);
    const defaultMethod = vi.fn(async () => [{ label: "默认", value: "default" }]);
    const methods = {
      role: fieldMethod,
      FilterCheckbox: typeMethod,
      checkbox: checkboxMethod,
      default: defaultMethod,
    };
    const { ctx } = await mountTablePro({ customFilterMethods: methods });
    expect(ctx.hasRemoteFilterAPI("role")).toBe(true);
    expect(ctx.hasRemoteFilterAPI("dept")).toBe(true);

    expect(await ctx.fetchFilterOptions("role")).toEqual([
      { label: "字段级", value: "field" },
    ]);
    expect(fieldMethod).toHaveBeenCalledTimes(1);
    expect(typeMethod).not.toHaveBeenCalled();

    expect(await ctx.fetchFilterOptions("dept")).toEqual([
      { label: "类型级", value: "type" },
    ]);
    expect(typeMethod).toHaveBeenCalledTimes(1);
    expect(checkboxMethod).not.toHaveBeenCalled();
    expect(defaultMethod).not.toHaveBeenCalled();
  });

  it("对象形式：仅配置单列方法时，不影响其他 FilterCheckbox 列是否走远程选项", async () => {
    const roleMethod = vi.fn(async () => [{ label: "角色", value: "r" }]);
    const { ctx } = await mountTablePro({
      customFilterMethods: { role: roleMethod },
    });
    expect(ctx.hasRemoteFilterAPI("role")).toBe(true);
    expect(ctx.hasRemoteFilterAPI("dept")).toBe(false);
    expect(await ctx.fetchFilterOptions("dept")).toBeNull();
    expect(roleMethod).not.toHaveBeenCalled();
    expect(await ctx.fetchFilterOptions("role")).toEqual([
      { label: "角色", value: "r" },
    ]);
  });
});

describe("customFilterMethods 自定义过滤选项（回退与优先级）", () => {
  it("checkbox / default 回退顺序生效", async () => {
    const checkboxMethod = vi.fn(async () => [{ label: "checkbox", value: "c" }]);
    const defaultMethod = vi.fn(async () => [{ label: "default", value: "d" }]);
    const first = await mountTablePro({
      customFilterMethods: { checkbox: checkboxMethod, default: defaultMethod },
    });
    expect(await first.ctx.fetchFilterOptions("role")).toEqual([
      { label: "checkbox", value: "c" },
    ]);
    expect(checkboxMethod).toHaveBeenCalledTimes(1);
    expect(defaultMethod).not.toHaveBeenCalled();

    const defaultOnly = await mountTablePro({
      customFilterMethods: { default: defaultMethod },
    });
    expect(await defaultOnly.ctx.fetchFilterOptions("dept")).toEqual([
      { label: "default", value: "d" },
    ]);
  });

  it("requestFilterAPI 优先：两者同时传入时不会调用 customFilterMethods", async () => {
    const requestFilterAPI = vi.fn(async () => [{ label: "request", value: "r" }]);
    const customFilterMethods = vi.fn(async () => [
      { label: "custom", value: "c" },
    ]);
    const { ctx } = await mountTablePro({
      requestFilterAPI,
      customFilterMethods,
    });
    expect(await ctx.fetchFilterOptions("role")).toEqual([
      { label: "request", value: "r" },
    ]);
    expect(requestFilterAPI).toHaveBeenCalledTimes(1);
    expect(customFilterMethods).not.toHaveBeenCalled();
  });

  it("分页/联想查询：透传 keyword/pageNum/pageSize，并归一化 { list, total } 返回", async () => {
    const customFilterMethods = vi.fn(async () => ({
      list: [{ label: "一", value: 1 }],
      total: 12,
    }));
    const { ctx } = await mountTablePro({ customFilterMethods });
    const res = await ctx.fetchFilterOptions("role", {
      keyword: "k",
      pageNum: 2,
      pageSize: 5,
    });
    expect(customFilterMethods).toHaveBeenCalledWith({
      field: "role",
      filters: {},
      keyword: "k",
      pageNum: 2,
      pageSize: 5,
    });
    expect(res).toEqual({
      options: [{ label: "一", value: 1 }],
      total: 12,
      paged: true,
    });
  });

  it("localFilterSort=true 时不走自定义方法（保持本地提取/静态 options 语义）", async () => {
    const customFilterMethods = vi.fn(async () => [{ label: "远程", value: "r" }]);
    const { ctx } = await mountTablePro({
      localFilterSort: true,
      customFilterMethods,
      data: [{ id: 1, role: "A" }, { id: 2, role: "B" }],
    });
    expect(ctx.hasRemoteFilterAPI("role")).toBe(false);
    expect(await ctx.fetchFilterOptions("role")).toBeNull();
    expect(customFilterMethods).not.toHaveBeenCalled();
    expect(ctx.getLocalCheckboxOptions("role").map((o) => o.value)).toEqual([
      "A",
      "B",
    ]);
  });
});

describe("customFilterMethods 自定义过滤选项（分页回调与 this）", () => {
  it("分页模式下 filterDataCallback 与 filterOptionKeys 仍然生效", async () => {
    const customFilterMethods = vi.fn(async () => ({
      rows: [{ title: "甲", id: 1 }],
      total: 3,
    }));
    const filterDataCallback = vi.fn((res) => ({
      ...res,
      rows: res.rows.map((row) => ({ ...row })),
    }));
    const { ctx } = await mountTablePro({
      customFilterMethods,
      filterDataCallback,
      filterOptionKeys: { label: "title", value: "id" },
    });

    const res = await ctx.fetchFilterOptions("role", {
      keyword: "k",
      pageNum: 2,
      pageSize: 5,
    });
    expect(filterDataCallback).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      options: [{ label: "甲", value: 1 }],
      total: 3,
      paged: true,
    });
  });

  it("对象方法表按 field 调用时保留方法表作为 this", async () => {
    const methods = {
      prefix: "P",
      role() {
        return Promise.resolve([
          { label: `${this.prefix}-角色`, value: "role" },
        ]);
      },
    };
    const { ctx } = await mountTablePro({ customFilterMethods: methods });

    expect(await ctx.fetchFilterOptions("role")).toEqual([
      { label: "P-角色", value: "role" },
    ]);
  });
});
