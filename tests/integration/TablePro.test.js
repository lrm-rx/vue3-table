// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { reactive, h, nextTick } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import TablePro from "../../src/components/tablePro/index.vue";
import Pagination from "../../src/components/tablePro/pagination/Pagination.vue";
import { createVxeGridStub, ElPaginationStub } from "../helpers/stubs.js";

// vxe-grid / vxe-button 在真实环境由 main.js 全局注册，测试中注册桩
const mountTablePro = async (props = {}, grid = {}) => {
  const g = createVxeGridStub();
  if (grid.columns !== undefined) g.mock.columns = grid.columns;
  if (grid.sorts !== undefined) g.mock.sorts = grid.sorts;
  if (grid.fullData !== undefined) g.mock.fullData = grid.fullData;
  if (grid.recordset !== undefined) g.mock.recordset = grid.recordset;
  const wrapper = mount(TablePro, {
    props,
    global: {
      stubs: {
        "vxe-grid": g.stub,
        // 工具栏 toolSuffix 内使用；hasColumnFilter 为 true 时会渲染，注册占位避免警告
        "vxe-button": true,
        "el-pagination": ElPaginationStub,
      },
    },
  });
  await flushPromises();
  return { wrapper, grid: g };
};

const gridAttrs = (wrapper) => wrapper.findComponent({ name: "VxeGridStub" }).vm.$attrs;

// 本地过滤/排序由用户触发时会先亮 loading，再延后一个宏任务计算（便于展示加载态）。
// flushPromises 走 setImmediate，等不到该定时器，需按轮等待「宏任务 + loading 收起」
const flushLocalFilterSort = async (wrapper) => {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flushPromises();
    if (!gridAttrs(wrapper).loading) break;
  }
};

const makeRows = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `name-${i}`,
    age: i,
    dept: "dev",
  }));

const STATIC_COLUMNS = [
  { type: "seq", width: 60, title: "序号" },
  { field: "name", title: "姓名", sortable: true, filterType: "FilterInput" },
  { field: "age", title: "年龄", sortable: true },
  { field: "dept", title: "部门", editRender: { name: "ElSelect" } },
  { field: "secret", title: "隐藏", params: { hideColumn: true } },
];

describe("TablePro 静态模式（本地数据 + 分页 + 列转换）", () => {
  it("列转换结果传入 vxe-grid：简写注入、hideColumn 过滤、排序分页切片", async () => {
    const rows = makeRows(25);
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
    });
    const attrs = gridAttrs(wrapper);

    // 1) hideColumn 的列被移除，共 4 列
    expect(attrs.columns).toHaveLength(4);
    expect(attrs.columns.map((c) => c.field || c.type)).toEqual([
      "seq",
      "name",
      "age",
      "dept",
    ]);
    // 2) filterType 简写被注入 filterRender + filters
    const nameCol = attrs.columns.find((c) => c.field === "name");
    expect(nameCol.filterRender).toEqual({ name: "FilterInput" });
    expect(nameCol.filters).toEqual([{ data: { value: "" } }]);
    // 3) 特殊列 seq 不套公共列配置
    const seqCol = attrs.columns[0];
    expect(seqCol.minWidth).toBeUndefined();

    // 4) data 按默认 pageSize=10 切片
    expect(attrs.data).toHaveLength(10);
    expect(attrs.data.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    // 5) 分页组件拿到当前分页信息（total = 本地过滤后总数）
    const pager = wrapper.findComponent(Pagination);
    expect(pager.props("pagerConfig")).toMatchObject({
      currentPage: 1,
      pageSize: 10,
      total: 25,
    });

    // 原始 props.columns 不被污染
    expect(propsNotMutated(wrapper.props("columns"))).toBe(true);
  });

  it("翻页后 data 切片更新并抛出 page-change / update:pagerConfig", async () => {
    const rows = makeRows(25);
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
    });
    const elPager = wrapper.findComponent(ElPaginationStub);
    elPager.vm.$emit("current-change", 2);
    await flushPromises();

    const attrs = gridAttrs(wrapper);
    expect(attrs.data.map((r) => r.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
    expect(wrapper.emitted("update:pagerConfig")).toHaveLength(1);
    expect(wrapper.emitted("update:pagerConfig")[0][0]).toMatchObject({
      currentPage: 2,
      pageSize: 10,
    });
    expect(wrapper.emitted("page-change")[0][0]).toMatchObject({
      currentPage: 2,
      pageSize: 10,
      total: 25,
    });
  });

  it("mutablePagerConfig：翻页原地合并写入父级对象，不 emit update:pagerConfig", async () => {
    const rows = makeRows(25);
    const pagerConfig = reactive({ currentPage: 1, pageSize: 10, total: 0 });
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
      pagerConfig,
      mutablePagerConfig: true,
    });
    wrapper.findComponent(ElPaginationStub).vm.$emit("current-change", 2);
    await flushPromises();

    // 同一 reactive 对象被原地合并（引用不变）
    expect(pagerConfig.currentPage).toBe(2);
    expect(pagerConfig.pageSize).toBe(10);
    // 不 emit：父级无需（也不能用 v-model:pager-config）接收
    expect(wrapper.emitted("update:pagerConfig")).toBeFalsy();
    // page-change 事件仍正常抛出，且切片正确更新
    expect(wrapper.emitted("page-change")[0][0]).toMatchObject({
      currentPage: 2,
      pageSize: 10,
    });
    expect(gridAttrs(wrapper).data.map((r) => r.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
  });

  it("mutablePagerConfig：修改 pageSize 同样原地写入且不 emit", async () => {
    const rows = makeRows(25);
    const pagerConfig = reactive({ currentPage: 1, pageSize: 10, total: 0 });
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
      pagerConfig,
      mutablePagerConfig: true,
    });
    wrapper.findComponent(ElPaginationStub).vm.$emit("size-change", 5);
    await flushPromises();

    // 原地合并：pageSize 写入同一 reactive 对象，不 emit
    expect(pagerConfig.pageSize).toBe(5);
    expect(wrapper.emitted("update:pagerConfig")).toBeFalsy();
    // 切片按新 pageSize 更新为前 5 条
    expect(gridAttrs(wrapper).data.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("数据长度变化时 currentPage 被夹紧（最后一页越界回退）", async () => {
    const rows = makeRows(25);
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
    });
    // 跳到最后一页（第 3 页）
    wrapper.findComponent(ElPaginationStub).vm.$emit("current-change", 3);
    await flushPromises();
    // 数据收缩到 5 条 → 最大页 1，currentPage 应回退
    await wrapper.setProps({ data: makeRows(5) });
    await flushPromises();
    const pager = wrapper.findComponent(Pagination);
    expect(pager.props("pagerConfig").currentPage).toBe(1);
    expect(gridAttrs(wrapper).data).toHaveLength(5);
  });

  it("静态排序：vxe sort-change 触发本地排序并切片", async () => {
    const rows = makeRows(25);
    // 本地排序由 localFilterSort 显式开关控制（默认 false：静态模式交给 vxe 原生排序）
    const { wrapper, grid } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
      localFilterSort: true,
    });
    // 模拟 vxe 已按 age desc 排序
    grid.mock.sorts = [{ field: "age", order: "desc" }];
    const attrs = gridAttrs(wrapper);
    attrs.onSortChange({});
    await flushLocalFilterSort(wrapper);

    const data = gridAttrs(wrapper).data;
    expect(data).toHaveLength(10);
    expect(data[0].id).toBe(25); // 25,24,...16
    expect(data[9].id).toBe(16);
    // 事件转发给外部
    expect(wrapper.emitted("sort-change")).toHaveLength(1);
  });

  it("localFilterSort=true：静态分页下排序后重置回第一页", async () => {
    const rows = makeRows(25);
    const { wrapper, grid } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
      localFilterSort: true,
    });

    // 先翻到第 2 页
    wrapper.findComponent(ElPaginationStub).vm.$emit("current-change", 2);
    await flushPromises();
    expect(gridAttrs(wrapper).data.map((r) => r.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);

    grid.mock.sorts = [{ field: "age", order: "desc" }];
    gridAttrs(wrapper).onSortChange({});
    await flushLocalFilterSort(wrapper);

    // 排序改变顺序后回到第 1 页，展示全量排序结果的前 10 条
    expect(wrapper.findComponent(Pagination).props("pagerConfig").currentPage).toBe(
      1,
    );
    expect(gridAttrs(wrapper).data.map((r) => r.id)).toEqual([
      25, 24, 23, 22, 21, 20, 19, 18, 17, 16,
    ]);
  });

  it("localFilterSort=true：本地排序计算期间表格显示 loading，计算完成后收起", async () => {
    const { wrapper, grid } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(25),
      pagination: true,
      localFilterSort: true,
    });
    expect(gridAttrs(wrapper).loading).toBeFalsy();

    grid.mock.sorts = [{ field: "age", order: "desc" }];
    gridAttrs(wrapper).onSortChange({});
    await nextTick();
    // 计算尚未开始，表格已进入加载态
    expect(gridAttrs(wrapper).loading).toBe(true);

    await flushLocalFilterSort(wrapper);
    expect(gridAttrs(wrapper).loading).toBe(false);
  });

  it("localFilterSort=true：点号路径字段参与本地排序，路径中断视为空值排最后", async () => {
    const cities = ["shenzhen", "beijing", "shanghai", "hangzhou"];
    const rows = makeRows(4).map((r) => ({
      ...r,
      profile: { contact: { city: cities[r.id - 1] } },
    }));
    // 第 5 行路径中断（profile 缺失），应作为空值排在最后
    rows.push({ ...makeRows(5)[4], profile: null });
    const { wrapper, grid } = await mountTablePro({
      columns: [
        { type: "seq", width: 60, title: "序号" },
        { field: "profile.contact.city", title: "城市", sortable: true },
      ],
      data: rows,
      localFilterSort: true,
    });

    grid.mock.sorts = [{ field: "profile.contact.city", order: "asc" }];
    gridAttrs(wrapper).onSortChange({});
    await flushLocalFilterSort(wrapper);

    expect(gridAttrs(wrapper).data.map((r) => r.id)).toEqual([2, 4, 3, 1, 5]);
  });

  it("sortConfig 默认传 chronological=true（多列优先点击顺序），可显式覆盖", async () => {
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
      localFilterSort: true,
    });
    expect(gridAttrs(wrapper).sortConfig).toMatchObject({
      remote: true,
      chronological: true,
    });

    // 用户显式配置优先（退化为列声明顺序）
    const { wrapper: custom } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
      localFilterSort: true,
      sortConfig: { chronological: false },
    });
    expect(gridAttrs(custom).sortConfig.chronological).toBe(false);
  });

  it("localFilterSort 默认 false：静态模式 sort-change 不做本地排序（交由 vxe 原生）", async () => {
    const rows = makeRows(25);
    const { wrapper, grid } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: true,
    });
    grid.mock.sorts = [{ field: "age", order: "desc" }];
    const attrs = gridAttrs(wrapper);
    attrs.onSortChange({});
    await flushPromises();

    // 组件层不重排：当前页切片保持原顺序（真实环境由 vxe 对当前页原生排序）
    const data = gridAttrs(wrapper).data;
    expect(data.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // sort-change 事件照常转发
    expect(wrapper.emitted("sort-change")).toHaveLength(1);
  });

  it("localFilterSort=true：工具栏隐藏「刷新」按钮；显式 toolbarConfig.refresh 可覆盖", async () => {
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
      localFilterSort: true,
    });
    expect(gridAttrs(wrapper).toolbarConfig.refresh).toBe(false);

    // 用户显式配置优先
    const { wrapper: w2 } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
      localFilterSort: true,
      toolbarConfig: { refresh: true },
    });
    expect(gridAttrs(w2).toolbarConfig.refresh).toBe(true);

    // 默认（false）保持显示
    const { wrapper: w3 } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
    });
    expect(gridAttrs(w3).toolbarConfig.refresh).toBe(true);
  });

  it("透传事件：调用 grid 的 onCellClick 会 emit cell-click", async () => {
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(3),
    });
    const attrs = gridAttrs(wrapper);
    expect(typeof attrs.onCellClick).toBe("function");
    attrs.onCellClick({ row: { id: 1 } });
    expect(wrapper.emitted("cell-click")).toHaveLength(1);
    expect(wrapper.emitted("cell-click")[0][0]).toEqual({ row: { id: 1 } });
  });

  it("未开启分页时 data 不切片", async () => {
    const rows = makeRows(3);
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: false,
    });
    expect(gridAttrs(wrapper).data).toHaveLength(3);
    expect(wrapper.findComponent(Pagination).exists()).toBe(false);
  });

  it("数据刷新（data 变化）时清除 vxe 校验态，避免旧错误残留在新数据上", async () => {
    const rows = makeRows(5);
    const { wrapper, grid } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: rows,
      pagination: false,
    });
    const before = grid.mock.calls.clearValidate;
    await wrapper.setProps({ data: makeRows(3) });
    await flushPromises();
    expect(grid.mock.calls.clearValidate).toBeGreaterThan(before);
  });

  it("editOptions 支持字符串数组 / editOptionKeys 字段映射，并随 props 变化重建列", async () => {
    const rows = [
      { id: 1, dept: "产品部", role: "admin", tags: ["前端", "测试"] },
    ];
    const { wrapper } = await mountTablePro({
      columns: [
        { field: "dept", title: "部门", editRender: { name: "ElSelect" } },
        { field: "role", title: "角色", editRender: { name: "ElRadio" } },
        { field: "tags", title: "技能", editRender: { name: "ElCheckbox" } },
      ],
      data: rows,
      pagination: false,
      editable: true,
      editOptions: {
        dept: ["研发部", "产品部"],
        role: [{ name: "管理员", code: "admin" }],
        tags: ["前端", "测试"],
      },
      editOptionKeys: { label: "name", value: "code" },
    });
    const attrs = gridAttrs(wrapper);
    const colOf = (field) => attrs.columns.find((c) => c.field === field);

    // 字符串数组选项生成子项
    const deptCol = colOf("dept");
    const scopeOf = (col) => ({
      row: rows[0],
      cellValue: rows[0][col.field],
      column: col,
      $table: {},
      $rowIndex: 0,
      $columnIndex: 0,
    });
    const deptEdit = deptCol.slots.edit(scopeOf(deptCol));
    expect(deptEdit.children.default().map((c) => c.props.value)).toEqual([
      "研发部",
      "产品部",
    ]);

    // 自定义字段映射 + 非编辑态 label 回退
    const roleCol = colOf("role");
    expect(
      roleCol.slots.default({
        row: rows[0],
        column: roleCol,
        $table: {},
      }).children,
    ).toBe("管理员");
    // 多选数组值回显
    const tagsCol = colOf("tags");
    expect(
      tagsCol.slots
        .default({ row: rows[0], column: tagsCol, $table: {} })
        .children.map((c) => c.children),
    ).toEqual(["前端", "测试"]);

    // 异步替换 editOptions 后，列配置按新选项重建
    await wrapper.setProps({ editOptions: { dept: ["新部门"] } });
    await flushPromises();
    const nextDeptCol = gridAttrs(wrapper).columns.find(
      (c) => c.field === "dept",
    );
    expect(
      nextDeptCol.slots
        .edit(scopeOf(nextDeptCol))
        .children.default()
        .map((c) => c.props.value),
    ).toEqual(["新部门"]);
  });
});

describe("TablePro 远程模式（requestApi）", () => {
  const makeColumns = () => [
    {
      field: "role",
      title: "角色",
      filterType: "FilterCheckbox",
      params: { defParamKey: "roleList" },
    },
    { field: "age", title: "年龄", sortable: true },
  ];

  it("initParam.filters 对 filterType 简写列生效：首屏请求携带默认过滤参数", async () => {
    const api = vi.fn(async (params) => ({
      list: [
        { id: 1, role: "admin", age: 30 },
        { id: 2, role: "admin", age: 20 },
      ],
      total: 2,
    }));
    const { wrapper } = await mountTablePro({
      columns: makeColumns(),
      requestApi: api,
      requestAuto: true,
      pagination: true,
      initParam: { filters: { role: ["admin"] } },
    });

    // 首屏请求参数包含默认过滤 roleList=['admin']（回归：filterType 简写列默认值丢失问题）
    const first = api.mock.calls[0][0];
    expect(first.roleList).toEqual(["admin"]);
    expect(first.pageNum).toBe(1);
    expect(first.pageSize).toBe(10);

    // 表格数据渲染（pageable.total=2 透传分页组件）
    expect(gridAttrs(wrapper).data).toHaveLength(2);
    expect(wrapper.findComponent(Pagination).props("pagerConfig")).toMatchObject({
      currentPage: 1,
      pageSize: 10,
      total: 2,
    });
  });

  it("远程排序：sort-change 后重新请求并携带排序 + 保留过滤参数", async () => {
    const api = vi.fn(async () => ({
      list: [{ id: 1, role: "admin", age: 30 }],
      total: 1,
    }));
    const { wrapper, grid } = await mountTablePro({
      columns: makeColumns(),
      requestApi: api,
      requestAuto: true,
      pagination: true,
      initParam: { filters: { role: ["admin"] } },
    });

    grid.mock.sorts = [{ field: "age", order: "desc" }];
    const attrs = gridAttrs(wrapper);
    attrs.onSortChange({});
    await flushPromises();

    expect(api).toHaveBeenCalledTimes(2);
    const second = api.mock.calls[1][0];
    expect(second).toMatchObject({
      roleList: ["admin"], // 过滤参数保留
      sortField: "age",
      sortOrder: "desc",
      pageNum: 1, // 排序后回到第一页
    });
  });

  it("暴露常用方法 / 状态（defineExpose）", async () => {
    const api = vi.fn(async () => ({ list: [{ id: 1, role: "admin", age: 1 }], total: 1 }));
    const { wrapper } = await mountTablePro({
      columns: makeColumns(),
      requestApi: api,
      requestAuto: false,
      pagination: true,
    });
    const vm = wrapper.vm;
    expect(typeof vm.getTableList).toBe("function");
    expect(typeof vm.search).toBe("function");
    expect(typeof vm.reset).toBe("function");
    expect(typeof vm.getFilterParams).toBe("function");
    expect(typeof vm.validate).toBe("function");
    expect(Array.isArray(vm.tableData)).toBe(true);
  });

  it("远程重新请求（getTableList）后清除 vxe 校验态，避免旧错误残留", async () => {
    const api = vi.fn(async () => ({
      list: [{ id: 1, role: "admin", age: 30 }],
      total: 1,
    }));
    const { wrapper, grid } = await mountTablePro({
      columns: makeColumns(),
      requestApi: api,
      requestAuto: true,
      pagination: true,
    });
    const before = grid.mock.calls.clearValidate;
    await wrapper.vm.getTableList();
    await flushPromises();
    expect(grid.mock.calls.clearValidate).toBeGreaterThan(before);
  });
});

// ========== 变更跟踪（v-model:cellChanged）==========
describe("TablePro 变更跟踪（v-model:cellChanged）", () => {
  // 挂载并模拟 v-model 双向同步（监听 update:cellChanged 并回写 prop）
  const mountTracking = async (rows) => {
    let changed = false;
    const { wrapper, grid } = await mountTablePro(
      {
        columns: STATIC_COLUMNS,
        data: rows,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    return { wrapper, grid, getChanged: () => changed };
  };

  it("insertRow/removeRows 后同步 update:cellChanged（新增后再移除自动归净）", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);

    // 桩不自动维护 recordset，测试手动驱动（真实环境由 vxe getRecordset 计算）
    grid.mock.recordset = {
      insertRecords: [{ id: "new-1" }],
      removeRecords: [],
      updateRecords: [],
    };
    wrapper.vm.insertRow({ id: "new-1" });
    await flushPromises();
    expect(grid.mock.calls.insert).toHaveLength(1);
    expect(getChanged()).toBe(true);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(true);

    // 新增行再被移除 → 变更归净（脏→净时重新快照基线）
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [],
      updateRecords: [],
    };
    wrapper.vm.removeRows([grid.mock.fullData[0]]);
    await flushPromises();
    expect(getChanged()).toBe(false);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(false);
  });

  it("removeRows 等待 vxe 删除完成后再重算，避免 cellChanged 残留", async () => {
    const rows = makeRows(1);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const inserted = { id: "new-1" };
    grid.mock.recordset = {
      insertRecords: [inserted],
      removeRecords: [],
      updateRecords: [],
    };
    wrapper.vm.insertRow(inserted);
    await flushPromises();
    expect(getChanged()).toBe(true);

    let finishRemove;
    const gridVm = wrapper.findComponent({ name: "VxeGridStub" }).vm;
    vi.spyOn(gridVm.$.exposed, "remove").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRemove = () => {
            grid.mock.recordset = {
              insertRecords: [],
              removeRecords: [],
              updateRecords: [],
            };
            resolve({ rows: [inserted] });
          };
        }),
    );
    const removing = wrapper.vm.removeRows(inserted);
    await flushPromises();
    finishRemove();
    await removing;
    await flushPromises();

    expect(getChanged()).toBe(false);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(false);
  });

  it("删除临时行后仍存在编辑记录时，cellChanged 保持 true", async () => {
    const rows = makeRows(1);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const inserted = { id: "new-1" };
    grid.mock.recordset = {
      insertRecords: [inserted],
      removeRecords: [],
      updateRecords: [rows[0]],
    };
    wrapper.vm.insertRow(inserted);
    await flushPromises();

    let finishRemove;
    const gridVm = wrapper.findComponent({ name: "VxeGridStub" }).vm;
    vi.spyOn(gridVm.$.exposed, "remove").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRemove = () => {
            grid.mock.recordset = {
              insertRecords: [],
              removeRecords: [],
              updateRecords: [rows[0]],
            };
            resolve({ rows: [inserted] });
          };
        }),
    );
    const removing = wrapper.vm.removeRows(inserted);
    await flushPromises();
    finishRemove();
    await removing;
    await flushPromises();

    expect(wrapper.vm.getChangeState().updateRecords).toEqual([rows[0]]);
    expect(getChanged()).toBe(true);
  });

  it("edit-closed 提交后重算变更状态", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);
    // 内部 handler 与转发 handler 被 Vue 合并为数组，逐个调用
    const callHandler = (name, params) => {
      const fn = attrs[name];
      if (Array.isArray(fn)) fn.forEach((f) => f(params));
      else fn?.(params);
    };
    const row = rows[0];
    callHandler("onEditActivated", { row, column: { field: "name" } });
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [],
      updateRecords: [row],
    };
    callHandler("onEditClosed", { row, column: { field: "name" } });
    await flushPromises();
    expect(getChanged()).toBe(true);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(true);
  });

  it("revertChanges：loadData 还原基线快照并复位变更状态", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    grid.mock.recordset = {
      insertRecords: [{ id: "new-1" }],
      removeRecords: [],
      updateRecords: [],
    };
    wrapper.vm.insertRow({ id: "new-1" });
    await flushPromises();
    expect(getChanged()).toBe(true);

    const ok = await wrapper.vm.revertChanges();
    await flushPromises();
    expect(ok).toBe(true);
    expect(getChanged()).toBe(false);
    // loadData 收到基线深拷贝：内容为挂载时的干净数据，且不是原数组引用
    expect(grid.mock.calls.loadData).toHaveLength(1);
    const restored = grid.mock.calls.loadData[0];
    expect(restored.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(restored).not.toBe(rows);
  });

  it("markSaved：以当前数据为新基线并复位变更状态", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [rows[0]],
      updateRecords: [],
    };
    wrapper.vm.removeRows([rows[0]]);
    await flushPromises();
    expect(getChanged()).toBe(true);

    // 保存：vxe loadData 重建源数据后 recordset 归净
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [],
      updateRecords: [],
    };
    await wrapper.vm.markSaved();
    await flushPromises();
    expect(getChanged()).toBe(false);
    expect(grid.mock.calls.loadData).toHaveLength(1);
    // loadData 收到当前行数据副本（同内容、不同数组引用，行对象引用保持）；
    // rows[0] 已被移除，当前数据只剩后两行
    expect(grid.mock.calls.loadData[0]).toEqual([rows[1], rows[2]]);
    expect(grid.mock.calls.loadData[0]).not.toBe(rows);
  });

  // 内部 handler 与转发 handler 被 Vue 合并为数组，逐个调用
  const callAttrsHandler = (attrs, name, params) => {
    const fn = attrs[name];
    if (Array.isArray(fn)) fn.forEach((f) => f(params));
    else fn?.(params);
  };

  it("对象式编辑器：输入当下立即标记脏，改回原值当下归净（无需 edit-closed/失焦）", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);
    const row = rows[0];
    const deptCol = attrs.columns.find((c) => c.field === "dept");
    expect(deptCol.slots.edit).toEqual(expect.any(Function));

    // 激活 dept（ElSelect 对象式编辑）
    callAttrsHandler(attrs, "onEditActivated", { row, column: { field: "dept" } });
    // 渲染编辑 vnode（等价 vxe 编辑态渲染），直接取 v-model 回调模拟下拉选择
    const vnode = deptCol.slots.edit({
      row,
      cellValue: "dev",
      column: deptCol,
      $table: {},
      $rowIndex: 0,
      $columnIndex: 3,
    });
    const setModelValue = vnode.props["onUpdate:modelValue"];
    expect(setModelValue).toEqual(expect.any(Function));

    // 选择新值：同步翻转 true（未调 onEditClosed、未失焦、面板未关闭）
    setModelValue("hr");
    expect(getChanged()).toBe(true);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(true);

    // 改回原值：同步归净 false（编辑中即可取消按钮隐藏）
    setModelValue("dev");
    expect(getChanged()).toBe(false);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(false);

    // 再次改值后关闭编辑态：交由 recordset 接管（updateRecords 命中 → 保持脏）
    setModelValue("hr");
    expect(getChanged()).toBe(true);
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [],
      updateRecords: [row],
    };
    callAttrsHandler(attrs, "onEditClosed", { row, column: { field: "dept" } });
    await flushPromises();
    expect(getChanged()).toBe(true);
    // 对象式在 edit-closed 统一写回 row
    expect(row.dept).toBe("hr");
  });

  it("对象式编辑器：数组值改回相同内容（不同引用）即归净（深度比对，非引用比对）", async () => {
    const rows = [{ id: 1, tags: ["a"] }, { id: 2, tags: [] }];
    let changed = false;
    const { wrapper, grid } = await mountTablePro(
      {
        columns: [
          { field: "id", title: "ID" },
          {
            field: "tags",
            title: "标签",
            editRender: {
              name: "ElCheckbox",
              options: [
                { label: "A", value: "a" },
                { label: "B", value: "b" },
              ],
            },
          },
        ],
        data: rows,
        pagination: false,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    const attrs = gridAttrs(wrapper);
    const row = rows[0];
    const tagsCol = attrs.columns.find((c) => c.field === "tags");
    callAttrsHandler(attrs, "onEditActivated", { row, column: { field: "tags" } });
    const vnode = tagsCol.slots.edit({
      row,
      cellValue: ["a"],
      column: tagsCol,
      $table: {},
      $rowIndex: 0,
      $columnIndex: 1,
    });
    const setModelValue = vnode.props["onUpdate:modelValue"];

    setModelValue(["b"]);
    expect(changed).toBe(true);
    // 新数组引用但内容与原值深度一致 → 归净
    setModelValue(["a"]);
    expect(changed).toBe(false);
  });

  it("函数式编辑器：用户插槽直接改 row[field] 也即时标记/归净", async () => {
    const rows = reactive([
      { id: 1, name: "name-0" },
      { id: 2, name: "name-1" },
    ]);
    let changed = false;
    const { wrapper, grid } = await mountTablePro(
      {
        columns: [
          { field: "id", title: "ID" },
          {
            field: "name",
            title: "姓名",
            // 函数式 editRender：用户自行把 v-model 绑到 row[field]
            editRender: (params) => h("input", { value: params.cellValue }),
          },
        ],
        data: rows,
        pagination: false,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    const attrs = gridAttrs(wrapper);
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "name" },
    });

    // 直接修改行数据（模拟用户输入）：同步翻转，无需 edit-closed
    rows[0].name = "changed";
    expect(changed).toBe(true);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(true);

    // 改回原值：同步归净
    rows[0].name = "name-0";
    expect(changed).toBe(false);
    expect(wrapper.emitted("update:cellChanged").at(-1)[0]).toBe(false);

    // 关闭后由 recordset 接管：改动 + 关闭（无 recordset 差异）→ 仍为净
    rows[0].name = "changed";
    expect(changed).toBe(true);
    grid.mock.recordset = {
      insertRecords: [],
      removeRecords: [],
      updateRecords: [],
    };
    callAttrsHandler(attrs, "onEditClosed", {
      row: rows[0],
      column: { field: "name" },
    });
    await flushPromises();
    expect(changed).toBe(false);
  });

  // 渲染某可编辑列的编辑 vnode 并返回 v-model 写值函数（等价 vxe 编辑态渲染 + 用户输入）
  const renderEditSetter = (wrapper, field, scope = {}) => {
    const attrs0 = gridAttrs(wrapper);
    const col = attrs0.columns.find((c) => c.field === field);
    const vnode = col.slots.edit({
      row: scope.row,
      cellValue: scope.cellValue,
      column: col,
      $table: {},
      $rowIndex: scope.$rowIndex ?? 0,
      $columnIndex: scope.$columnIndex ?? 0,
    });
    return vnode.props["onUpdate:modelValue"];
  };

  const emptyRecordset = () => ({
    insertRecords: [],
    removeRecords: [],
    updateRecords: [],
  });

  it("连续接力编辑两个单元格：旧会话 watcher 已拆除，互不串扰", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    // 单元格 A：编辑 → 脏 → 关闭（recordset 无差异）→ 净
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("hr");
    expect(getChanged()).toBe(true);
    grid.mock.recordset = emptyRecordset();
    callAttrsHandler(attrs, "onEditClosed", {
      row: rows[0],
      column: { field: "dept" },
    });
    await flushPromises();
    expect(getChanged()).toBe(false);

    // 单元格 B（第二行 dept，不同 stateKey）：新会话独立工作；
    // A 的 watcher 已停（其 editLocalState key 已删除，残留 watcher 会读到 undefined 误报，
    // 整个序列保持预期翻转即证明旧 watcher 已拆除）
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[1],
      column: { field: "dept" },
    });
    const setB = renderEditSetter(wrapper, "dept", {
      row: rows[1],
      cellValue: "dev",
    });
    setB("hr");
    expect(getChanged()).toBe(true);
    setB("dev");
    expect(getChanged()).toBe(false);

    grid.mock.recordset = emptyRecordset();
    callAttrsHandler(attrs, "onEditClosed", {
      row: rows[1],
      column: { field: "dept" },
    });
    await flushPromises();
    expect(getChanged()).toBe(false);
  });

  it("OR 语义：编辑中插入行保持脏；编辑值还原但插入未撤销仍脏；插入撤销后归净", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    // 编辑中 → 脏
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("hr");
    expect(getChanged()).toBe(true);

    // 编辑未提交时插入行（recordset 出现 insertRecords）→ 仍为脏（不产生额外翻转事件）
    grid.mock.recordset = {
      insertRecords: [{ id: "new-1" }],
      removeRecords: [],
      updateRecords: [],
    };
    wrapper.vm.insertRow({ id: "new-1" });
    await flushPromises();
    expect(getChanged()).toBe(true);

    // 编辑值改回原值（编辑源归净），但插入行仍在 → 合并脏态保持 true
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("dev");
    expect(getChanged()).toBe(true);

    // 通过公开 removeRows 撤销插入，同步注销跨页登记并清空 recordset → 归净
    grid.mock.recordset = emptyRecordset();
    wrapper.vm.removeRows({ id: "new-1" });
    callAttrsHandler(attrs, "onEditClosed", {
      row: rows[0],
      column: { field: "dept" },
    });
    await flushPromises();
    expect(getChanged()).toBe(false);
  });

  it("编辑中 markSaved：拆除会话并复位；之后再次编辑以当前值为新基线", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("hr");
    expect(getChanged()).toBe(true);

    // 编辑未关闭直接保存：会话被拆除、cellChanged 复位（编辑控件的本地草稿随之失效，
    // 行数据保持原值 dev）
    grid.mock.recordset = emptyRecordset();
    await wrapper.vm.markSaved();
    await flushPromises();
    expect(getChanged()).toBe(false);
    expect(grid.mock.calls.loadData.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].dept).toBe("dev");

    // 再次激活同一单元格：新会话以当前值 dev 为原值，改成 hr 才脏，dev→dev 不脏
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    const setAgain = renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    });
    setAgain("dev");
    expect(getChanged()).toBe(false);
    setAgain("hr");
    expect(getChanged()).toBe(true);
  });

  it("编辑中 revertChanges：会话拆除、状态复位，残留本地草稿变化不再产生事件", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    const setVal = renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    });
    setVal("hr");
    expect(getChanged()).toBe(true);

    // 即将还原：记录此刻事件数
    const lenBeforeRevert =
      wrapper.emitted("update:cellChanged")?.length ?? 0;
    const ok = await wrapper.vm.revertChanges();
    await flushPromises();
    expect(ok).toBe(true);
    expect(getChanged()).toBe(false);
    // revert 仅产生一次 false 沿
    const afterRevert = wrapper.emitted("update:cellChanged") || [];
    expect(afterRevert.length).toBe(lenBeforeRevert + 1);
    expect(afterRevert.at(-1)[0]).toBe(false);

    // watcher 已停：再写草稿值不翻转状态、不发事件
    setVal("hr-again");
    expect(getChanged()).toBe(false);
    const emitsAfter = wrapper.emitted("update:cellChanged") || [];
    expect(emitsAfter.length).toBe(lenBeforeRevert + 1);
  });

  it("编辑中数据被外部替换（data prop 变化）：会话自动拆除，脏态复位", async () => {
    const rows = makeRows(3);
    let changed = false;
    const { wrapper } = await mountTablePro(
      {
        columns: STATIC_COLUMNS,
        data: rows,
        pagination: false,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    const attrs = gridAttrs(wrapper);

    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("hr");
    expect(changed).toBe(true);

    // 外部替换数据（翻页/刷新场景）：renderData watcher 在 nextTick 清会话 + 重算
    const nextRows = makeRows(2).map((r, i) => ({
      ...r,
      id: 100 + i,
      dept: "finance",
    }));
    wrapper.setProps({ data: nextRows });
    await flushPromises();
    expect(changed).toBe(false);
  });

  it("同一单元格重复激活（漏收 closed 安全网）：不残留脏标记、不重复计数", async () => {
    const rows = makeRows(3);
    const { wrapper, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    // 第一次激活并改脏
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    })("hr");
    expect(getChanged()).toBe(true);

    // 未收到 closed 又激活同一单元格：旧会话被拆（行尚未提交，原值仍为 dev）→ 归净，
    // 新会话以 dev 为原值
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    await flushPromises();
    expect(getChanged()).toBe(false);

    // 新会话：等于原值不脏，不同才脏
    const setVal = renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    });
    setVal("dev");
    expect(getChanged()).toBe(false);
    setVal("finance");
    expect(getChanged()).toBe(true);
    // 每次翻转只发一次事件（无 watcher 重复触发）
    const trueEmits = (wrapper.emitted("update:cellChanged") || []).filter(
      (e) => e[0] === true,
    );
    const falseEmits = (wrapper.emitted("update:cellChanged") || []).filter(
      (e) => e[0] === false,
    );
    expect(trueEmits.length).toBe(2);
    expect(falseEmits.length).toBe(1);
  });

  it("嵌套对象值：按内容深度比对，快照隔离不受原对象后续突变影响", async () => {
    const rows = reactive([{ id: 1, profile: { role: "dev", level: 2 } }]);
    let changed = false;
    const { wrapper } = await mountTablePro(
      {
        columns: [
          {
            field: "profile",
            title: "档案",
            editRender: { name: "ElInput" }, // 仅借用对象式 v-model 通道
          },
        ],
        data: rows,
        pagination: false,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    const attrs = gridAttrs(wrapper);
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "profile" },
    });
    const setVal = renderEditSetter(wrapper, "profile", {
      row: rows[0],
      cellValue: rows[0].profile,
    });

    // 内容相同、引用不同 → 不脏
    setVal({ role: "dev", level: 2 });
    expect(changed).toBe(false);
    // 嵌套字段变化 → 脏
    setVal({ role: "dev", level: 3 });
    expect(changed).toBe(true);
    // 恢复内容 → 净
    setVal({ role: "dev", level: 2 });
    expect(changed).toBe(false);
  });

  it("数值比较与 vxe 一致：0→1 脏；字符串 '0' 与数字 0 视为同值", async () => {
    const rows = [{ id: 1, age: 0 }];
    let changed = false;
    const { wrapper } = await mountTablePro(
      {
        columns: [
          { field: "id", title: "ID" },
          { field: "age", title: "年龄", editRender: { name: "ElInputNumber" } },
        ],
        data: rows,
        pagination: false,
        editable: true,
        cellChanged: false,
        "onUpdate:cellChanged": (v) => {
          changed = v;
          wrapper.setProps({ cellChanged: v });
        },
      },
      { fullData: rows },
    );
    const attrs = gridAttrs(wrapper);
    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "age" },
    });
    const setAge = renderEditSetter(wrapper, "age", {
      row: rows[0],
      cellValue: 0,
    });
    setAge(1);
    expect(changed).toBe(true);
    setAge(0);
    expect(changed).toBe(false);
    // 与 vxe 脏态判定 eqCellValue 对齐（字符串/数字按字符串比较），
    // 保证编辑中的即时翻转与修改标记不会出现「标记消失但 cellChanged 仍为 true」
    setAge("0");
    expect(changed).toBe(false);
  });

  it("edit-closed 无对应激活态（异常序列）：不抛错并重算", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    grid.mock.recordset = emptyRecordset();
    expect(() =>
      callAttrsHandler(attrs, "onEditClosed", {
        row: rows[0],
        column: { field: "age" },
      }),
    ).not.toThrow();
    await flushPromises();
    expect(getChanged()).toBe(false);
  });

  it("改回原值后关闭：不产生 cell-edit-change 事件（值未变化）", async () => {
    const rows = makeRows(3);
    const { wrapper, grid, getChanged } = await mountTracking(rows);
    const attrs = gridAttrs(wrapper);

    callAttrsHandler(attrs, "onEditActivated", {
      row: rows[0],
      column: { field: "dept" },
    });
    const setVal = renderEditSetter(wrapper, "dept", {
      row: rows[0],
      cellValue: "dev",
    });
    setVal("hr");
    expect(getChanged()).toBe(true);
    setVal("dev");
    expect(getChanged()).toBe(false);

    const before = wrapper.emitted("cell-edit-change")?.length ?? 0;
    grid.mock.recordset = emptyRecordset();
    callAttrsHandler(attrs, "onEditClosed", {
      row: rows[0],
      column: { field: "dept" },
    });
    await flushPromises();
    const after = wrapper.emitted("cell-edit-change")?.length ?? 0;
    expect(after).toBe(before);
    expect(rows[0].dept).toBe("dev");
  });
});

describe("TablePro 文本换行切换", () => {
  it("默认省略模式：showOverflow=tooltip，根节点无 is--wrap-text", async () => {
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
    });
    expect(gridAttrs(wrapper).showOverflow).toBe("tooltip");
    expect(wrapper.classes()).not.toContain("is--wrap-text");
  });

  it("toggleWrapText 后：showOverflow=false 且根节点添加 is--wrap-text（覆盖插槽/JSX 内容）", async () => {
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      toolbarConfig: { wrapToggle: true },
    });
    wrapper.vm.toggleWrapText();
    await flushPromises();
    expect(wrapper.vm.wrapText).toBe(true);
    expect(gridAttrs(wrapper).showOverflow).toBe(false);
    expect(wrapper.classes()).toContain("is--wrap-text");
  });
});

describe("TablePro 列设置防抖落库", () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  it("customSaveMethod：连续变更合并为一次，保留最后一次 storeData", async () => {
    const save = vi.fn();
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      customSaveMethod: save,
      customSaveDebounce: 20,
    });
    const attrs = gridAttrs(wrapper);
    expect(typeof attrs.customConfig.updateStore).toBe("function");
    // 有保存方法时必须开启 storage，否则 vxe 不会回调 updateStore
    expect(attrs.customConfig.storage).toBe(true);

    attrs.customConfig.updateStore({
      type: "update:sort",
      storeData: { sortData: ["name"] },
    });
    attrs.customConfig.updateStore({
      type: "update:visible",
      storeData: { visibleData: { age: false } },
    });
    expect(save).not.toHaveBeenCalled();

    await wait(50);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].type).toBe("update:visible");
    expect(save.mock.calls[0][0].storeData).toEqual({
      visibleData: { age: false },
    });
  });

  it("面板关闭与组件卸载时立即 flush 未提交的变更", async () => {
    const save = vi.fn();
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      customSaveMethod: save,
      customSaveDebounce: 10000,
    });
    const attrs = gridAttrs(wrapper);

    attrs.customConfig.updateStore({ type: "update:sort", storeData: {} });
    expect(save).not.toHaveBeenCalled();
    attrs.onCustomClose();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].type).toBe("update:sort");

    attrs.customConfig.updateStore({ type: "update:fixed", storeData: {} });
    wrapper.unmount();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].type).toBe("update:fixed");
  });

  it("customSaveDebounce=0 立即保存；未传保存方法时不注入 updateStore", async () => {
    const save = vi.fn();
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      customSaveMethod: save,
      customSaveDebounce: 0,
    });
    gridAttrs(wrapper).customConfig.updateStore({
      type: "update:visible",
      storeData: {},
    });
    expect(save).toHaveBeenCalledTimes(1);

    const { wrapper: plain } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
    });
    const plainAttrs = gridAttrs(plain);
    expect(plainAttrs.customConfig.updateStore).toBeUndefined();
    expect(plainAttrs.customConfig.storage).toBe(false);
  });

  it("customConfig.updateStore 也会被防抖包装，且 customSaveMethod 优先", async () => {
    const configSave = vi.fn();
    const methodSave = vi.fn();
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      customConfig: { updateStore: configSave },
      customSaveMethod: methodSave,
      customSaveDebounce: 20,
    });
    const updateStore = gridAttrs(wrapper).customConfig.updateStore;
    expect(updateStore).not.toBe(configSave);
    expect(updateStore).not.toBe(methodSave);

    updateStore({ type: "update:sort", storeData: {} });
    await wait(50);
    expect(methodSave).toHaveBeenCalledTimes(1);
    expect(configSave).not.toHaveBeenCalled();
  });
});

describe("常驻编辑器（列 alwaysEdit）", () => {
  const EDIT_ALWAYS_COLUMNS = [
    { field: "name", title: "姓名" },
    { field: "remark", title: "备注", editRender: { name: "ElInput" }, alwaysEdit: true },
  ];

  it("传入 vxe-grid 的列不再挂编辑态：编辑器常驻默认单元格插槽", async () => {
    const { wrapper } = await mountTablePro({
      columns: EDIT_ALWAYS_COLUMNS,
      data: makeRows(3),
      editable: true,
    });
    const attrs = gridAttrs(wrapper);
    const col = attrs.columns.find((c) => c.field === "remark");
    expect(col.editRender).toBeUndefined();
    expect(col.editable).toBeUndefined();
    expect(col.className).toContain("table-pro__col--always-edit");

    const row = attrs.data[1];
    const renderCell = () =>
      col.slots.default({ row, column: col, $rowIndex: 1, $columnIndex: 1, $table: {} });
    expect(renderCell().props.modelValue).toBeUndefined();

    // 输入只更新本地值：row 不变、单元格外显即时更新
    renderCell().props["onUpdate:modelValue"]("说明");
    expect(row.remark).toBeUndefined();
    expect(renderCell().props.modelValue).toBe("说明");

    // 失焦落盘
    renderCell().props.onBlur();
    expect(row.remark).toBe("说明");
    expect(renderCell().props.modelValue).toBe("说明");

    // 暴露的 flushAlwaysEdit 可强制落盘（保存前主动调用）
    renderCell().props["onUpdate:modelValue"]("补充");
    expect(row.remark).toBe("说明");
    wrapper.vm.flushAlwaysEdit();
    expect(row.remark).toBe("补充");

    wrapper.unmount();
  });

  it("输入即时翻转 cellChanged；写回时才发射 cell-edit-change（参数等价编辑提交）", async () => {
    const { wrapper } = await mountTablePro({
      columns: EDIT_ALWAYS_COLUMNS,
      data: makeRows(3),
      editable: true,
    });
    const attrs = gridAttrs(wrapper);
    const col = attrs.columns.find((c) => c.field === "remark");
    const row = attrs.data[0];
    const vnode = col.slots.default({ row, column: col, $rowIndex: 0, $columnIndex: 1, $table: {} });
    // 输入当下：cellChanged 即时翻转，但 row 尚未写回、cell-edit-change 未发射
    vnode.props["onUpdate:modelValue"]("第一条备注");
    expect(row.remark).toBeUndefined();
    expect(wrapper.emitted("update:cellChanged")).toEqual([[true]]);
    expect(wrapper.emitted("cell-edit-change")).toBeUndefined();

    // 失焦写回：row 落地 + cell-edit-change（value 新值 / cellValue 旧值）
    vnode.props.onBlur();
    expect(row.remark).toBe("第一条备注");
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(1);
    expect(wrapper.emitted("cell-edit-change")[0][0]).toMatchObject({
      row,
      field: "remark",
      value: "第一条备注",
      cellValue: undefined,
    });

    wrapper.unmount();
  });
});

describe("常驻编辑器（alwaysEdit）防抖写回", () => {
  const ALWAYS_COLUMNS = [
    { field: "name", title: "姓名", editRender: { name: "ElInput" }, alwaysEdit: true },
    { field: "age", title: "年龄", editRender: { name: "ElInputNumber" }, alwaysEdit: true },
  ];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const mountAlways = (rows, grid, extra = {}) =>
    mountTablePro(
      {
        columns: ALWAYS_COLUMNS,
        data: rows,
        pagination: false,
        showToolbar: false,
        editable: true,
        ...extra,
      },
      grid,
    );

  const cellOf = (wrapper, field, index = 0) => {
    const attrs = gridAttrs(wrapper);
    const col = attrs.columns.find((c) => c.field === field);
    const row = attrs.data[index];
    const render = () =>
      col.slots.default({ row, column: col, $rowIndex: index, $columnIndex: 1, $table: {} });
    return { col, row, render };
  };

  it("alwaysEdit 字段注入 editDirtyConfig.extraFields（vxe keepFields 不含已移除的 editRender）", async () => {
    const { wrapper } = await mountAlways(makeRows(2));
    const attrs = gridAttrs(wrapper);
    expect(attrs.editDirtyConfig).toMatchObject({ extraFields: ["name", "age"] });
    // 未配置 alwaysEdit 时不应无端注入
    const { wrapper: plain } = await mountTablePro({
      columns: [{ field: "name" }],
      data: makeRows(2),
      pagination: false,
      showToolbar: false,
    });
    expect(gridAttrs(plain).editDirtyConfig).toEqual({});
  });

  it("用户配置 editDirtyConfig.includeFields（白名单）时并入 alwaysEdit 字段", async () => {
    const { wrapper } = await mountAlways(makeRows(2), {}, {
      editDirtyConfig: { includeFields: ["name"] },
    });
    const attrs = gridAttrs(wrapper);
    // vxe 中 includeFields 优先于 extraFields，必须并入白名单才能跟踪 alwaysEdit 字段
    expect(attrs.editDirtyConfig).toEqual({ includeFields: ["name", "age"] });
  });

  it("防抖写回：输入期间不动 row，停止输入后合并写回一次", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows);
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("A");
    await wait(120);
    render().props["onUpdate:modelValue"]("AB");
    await wait(120);
    // 距最后一次输入 240ms：仍在防抖窗口内
    expect(row.name).toBe("name-0");
    expect(wrapper.emitted("cell-edit-change")).toBeUndefined();

    await wait(240);
    expect(row.name).toBe("AB");
    const events = wrapper.emitted("cell-edit-change");
    expect(events).toHaveLength(1);
    expect(events[0][0]).toMatchObject({
      row,
      field: "name",
      value: "AB",
      cellValue: "name-0",
    });
    expect(wrapper.emitted("update:cellChanged")).toEqual([[true]]);
    wrapper.unmount();
  });

  it("失焦立即写回，且不会重复发射", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows);
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("B");
    render().props.onBlur();
    expect(row.name).toBe("B");
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(1);

    // 防抖计时器已被清除：不会再写回/再发射
    await wait(400);
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(1);
    wrapper.unmount();
  });

  it("改回原值：不发射 cell-edit-change，脏态最终归净", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows);
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("tmp");
    render().props["onUpdate:modelValue"]("name-0");
    await wait(400);
    expect(row.name).toBe("name-0");
    expect(wrapper.emitted("cell-edit-change")).toBeUndefined();

    // recordset 无差异 → 二次裁决后归净
    await wait(400);
    expect(wrapper.emitted("update:cellChanged")).toEqual([[true], [false]]);
    wrapper.unmount();
  });

  it("多单元格互相独立，flushAlwaysEdit 可一次全部落盘", async () => {
    const rows = makeRows(3);
    const { wrapper } = await mountAlways(rows);
    const a = cellOf(wrapper, "name", 0);
    const b = cellOf(wrapper, "age", 1);

    a.render().props["onUpdate:modelValue"]("N0");
    b.render().props["onUpdate:modelValue"](9);
    expect(rows[0].name).toBe("name-0");
    expect(rows[1].age).toBe(1);

    wrapper.vm.flushAlwaysEdit();
    expect(rows[0].name).toBe("N0");
    expect(rows[1].age).toBe(9);
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(2);
    wrapper.unmount();
  });

  it("getFullData 读取前自动落盘", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows, { fullData: rows });
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("G");
    expect(row.name).toBe("name-0");
    const data = wrapper.vm.getFullData();
    expect(row.name).toBe("G");
    expect(data[0].name).toBe("G");
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(1);
    wrapper.unmount();
  });

  it("markSaved：先落盘再重置，新基线包含最后一次输入", async () => {
    const rows = makeRows(2);
    const { wrapper, grid } = await mountAlways(rows, { fullData: rows });
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("S");
    await wrapper.vm.markSaved();
    expect(row.name).toBe("S");
    // loadData 桩记录的即 loadData(data) 的入参本身
    const loaded = grid.mock.calls.loadData.at(-1);
    expect(loaded[0].name).toBe("S");
    expect(wrapper.emitted("update:cellChanged").at(-1)).toEqual([false]);
    wrapper.unmount();
  });

  it("数据被外部替换：丢弃未写回的本地输入", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows);
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("stale");
    await wrapper.setProps({ data: makeRows(2) });
    await wait(400);
    expect(row.name).toBe("name-0");
    expect(wrapper.emitted("cell-edit-change")).toBeUndefined();
    wrapper.unmount();
  });

  it("revertChanges：丢弃未写回输入并还原基线", async () => {
    const rows = makeRows(2);
    const { wrapper, grid } = await mountAlways(rows, { fullData: rows });
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("R");
    const reverted = await wrapper.vm.revertChanges();
    expect(reverted).toBe(true);
    expect(row.name).toBe("name-0");
    expect(wrapper.emitted("cell-edit-change")).toBeUndefined();
    expect(grid.mock.calls.loadData).toHaveLength(1);
    wrapper.unmount();
  });

  it("组件卸载：未写回的输入会落盘，不丢最后一次输入", async () => {
    const rows = makeRows(2);
    const { wrapper } = await mountAlways(rows);
    const { row, render } = cellOf(wrapper, "name", 0);

    render().props["onUpdate:modelValue"]("U");
    wrapper.unmount();
    expect(row.name).toBe("U");
    expect(wrapper.emitted("cell-edit-change")).toHaveLength(1);
  });
});

describe("单元格字符串首尾空格修剪", () => {
  it("接收新增/编辑行数组，返回完整的新数组且不修改原数据或 Grid", async () => {
    const columns = [{ field: "name", title: "姓名" }];
    const tableRows = [{ id: 99, name: "表格原行" }];
    const { wrapper, grid } = await mountTablePro(
      { columns, data: tableRows, pagination: false },
      { columns, fullData: tableRows },
    );
    const rows = [
      {
        id: 1,
        name: "  编辑行  ",
        profile: { remark: "  嵌套备注  " },
        tags: ["  标签一  ", { label: "  标签二  " }],
        extra: "  非列字段同样处理  ",
      },
      { id: 2, name: "  新增行  ", age: 0 },
    ];
    const original = JSON.parse(JSON.stringify(rows));
    const gridCalls = JSON.parse(JSON.stringify(grid.mock.calls));

    const result = wrapper.vm.trimCellValues(rows);
    expect(result).toEqual([
      {
        id: 1,
        name: "编辑行",
        profile: { remark: "嵌套备注" },
        tags: ["标签一", { label: "标签二" }],
        extra: "非列字段同样处理",
      },
      { id: 2, name: "新增行", age: 0 },
    ]);
    expect(rows).toEqual(original);
    expect(result).not.toBe(rows);
    expect(result[0]).not.toBe(rows[0]);
    expect(result[0].profile).not.toBe(rows[0].profile);
    expect(result[0].tags).not.toBe(rows[0].tags);
    expect(grid.mock.calls).toEqual(gridCalls);
    expect(tableRows[0].name).toBe("表格原行");
    wrapper.unmount();
  });

  it("处理 Unicode 空白并保留特殊原始值、Date、File 和类实例", async () => {
    class Meta {
      constructor() {
        this.label = "  类实例不递归处理  ";
      }
    }
    const date = new Date("2026-01-01T00:00:00.000Z");
    const file = new File(["content"], "test.txt", { type: "text/plain" });
    const meta = new Meta();
    const callback = () => "callback";
    const symbol = Symbol("key");
    const rows = [
      {
        name: "\t  张 三  \n",
        blank: " \t\n ",
        unicode: "\u3000内容\u00a0",
        age: 0,
        active: false,
        empty: null,
        missing: undefined,
        big: 123n,
        symbol,
        callback,
        date,
        file,
        meta,
        emptyObject: {},
        emptyArray: [],
      },
    ];
    const { wrapper } = await mountTablePro({
      columns: [{ field: "name" }],
      data: [],
      pagination: false,
    });

    const result = wrapper.vm.trimCellValues(rows);
    expect(result[0]).toMatchObject({
      name: "张 三",
      blank: "",
      unicode: "内容",
      age: 0,
      active: false,
      empty: null,
    });
    expect(result[0].missing).toBeUndefined();
    expect(result[0].big).toBe(123n);
    expect(result[0].symbol).toBe(symbol);
    expect(result[0].callback).toBe(callback);
    expect(result[0].date).toBe(date);
    expect(result[0].file).toBe(file);
    expect(result[0].meta).toBe(meta);
    expect(meta.label).toBe("  类实例不递归处理  ");
    expect(result[0].emptyObject).toEqual({});
    expect(result[0].emptyObject).not.toBe(rows[0].emptyObject);
    expect(result[0].emptyArray).toEqual([]);
    expect(result[0].emptyArray).not.toBe(rows[0].emptyArray);
    expect(rows[0].name).toBe("\t  张 三  \n");
    expect(rows[0].blank).toBe(" \t\n ");
    wrapper.unmount();
  });

  it("相同输入同步返回相同内容，非数组入参返回空数组", async () => {
    const rows = [{ id: 1, name: "  保持不变  " }];
    const { wrapper } = await mountTablePro({
      columns: [{ field: "name" }],
      data: [],
      pagination: false,
    });

    const first = wrapper.vm.trimCellValues(rows);
    const second = wrapper.vm.trimCellValues(rows);
    expect(first).toEqual([{ id: 1, name: "保持不变" }]);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);
    expect(rows[0].name).toBe("  保持不变  ");
    expect(wrapper.vm.trimCellValues()).toEqual([]);
    expect(wrapper.vm.trimCellValues(null)).toEqual([]);
    expect(wrapper.vm.trimCellValues({ name: "  非数组  " })).toEqual([]);
    wrapper.unmount();
  });

  it("500 条冻结行保持顺序且转换幂等，原数据与 Grid 调用均不变", async () => {
    const size = 500;
    const rows = Object.freeze(
      Array.from({ length: size }, (_, index) =>
        Object.freeze({
          id: index,
          name: `  name-${index}  `,
          profile: Object.freeze({ remark: `  remark-${index}  ` }),
          tags: Object.freeze([`  tag-${index}  `]),
        }),
      ),
    );
    const { wrapper, grid } = await mountTablePro({
      columns: [{ field: "name" }],
      data: [],
      pagination: false,
    });
    const gridCalls = JSON.parse(JSON.stringify(grid.mock.calls));

    const result = wrapper.vm.trimCellValues(rows);
    expect(result).toHaveLength(size);
    expect(
      result.every(
        (row, index) =>
          row.id === index &&
          row.name === `name-${index}` &&
          row.profile.remark === `remark-${index}` &&
          row.tags[0] === `tag-${index}`,
      ),
    ).toBe(true);
    expect(result.map((row) => row.id)).toEqual(rows.map((row) => row.id));
    expect(rows[0].name).toBe("  name-0  ");
    expect(rows[size - 1].profile.remark).toBe(`  remark-${size - 1}  `);
    expect(result[0]).not.toBe(rows[0]);
    expect(result[0].profile).not.toBe(rows[0].profile);
    expect(wrapper.vm.trimCellValues(result)).toEqual(result);
    expect(grid.mock.calls).toEqual(gridCalls);
    wrapper.unmount();
  });
});

describe("单元格指定字段空字符串替换", () => {
  it("单字段默认替换为 null，返回新数组且不修改原数据或 Grid", async () => {
    const columns = [{ field: "name", title: "姓名" }];
    const tableRows = [{ id: 99, name: "表格原行" }];
    const { wrapper, grid } = await mountTablePro(
      { columns, data: tableRows, pagination: false },
      { columns, fullData: tableRows },
    );
    const rows = [
      { id: 1, name: "", dept: "dev", extra: "" },
      { id: 2, name: "保留", dept: "" },
    ];
    const original = JSON.parse(JSON.stringify(rows));
    const gridCalls = JSON.parse(JSON.stringify(grid.mock.calls));

    const result = wrapper.vm.replaceCellValues(rows, "name");
    // 仅 name 字段的 '' 被替换，其余字段（含非列字段 extra）不动
    expect(result).toEqual([
      { id: 1, name: null, dept: "dev", extra: "" },
      { id: 2, name: "保留", dept: "" },
    ]);
    expect(rows).toEqual(original);
    expect(result).not.toBe(rows);
    expect(result[0]).not.toBe(rows[0]);
    // 未命中的行保留原引用，减少对象分配
    expect(result[1]).toBe(rows[1]);
    expect(grid.mock.calls).toEqual(gridCalls);
    expect(tableRows[0].name).toBe("表格原行");
    wrapper.unmount();
  });

  it("支持字段数组统一替换值与对象映射多字段不同值，重复调用结果一致", async () => {
    const { wrapper } = await mountTablePro({
      columns: [{ field: "a" }],
      data: [],
      pagination: false,
    });
    const rows = [
      { a: "", b: "x", c: "", d: 1 },
      { a: "keep", b: "", c: null, d: "" },
    ];

    // 字段数组 + 统一替换值 0
    const byList = wrapper.vm.replaceCellValues(rows, ["a", "b"], 0);
    expect(byList).toEqual([
      { a: 0, b: "x", c: "", d: 1 },
      { a: "keep", b: 0, c: null, d: "" },
    ]);

    // 对象映射：a、b → 0，c、d → 'null'；c 原为 null 不属于 '' 不替换
    const byMap = wrapper.vm.replaceCellValues(rows, {
      a: 0,
      b: 0,
      c: "null",
      d: "null",
    });
    expect(byMap).toEqual([
      { a: 0, b: "x", c: "null", d: 1 },
      { a: "keep", b: 0, c: null, d: "null" },
    ]);

    // 映射形式忽略第三个参数；显式 undefined 走默认值 null
    const mapOnly = wrapper.vm.replaceCellValues(rows, { a: 0 }, 999);
    expect(mapOnly[0]).toEqual({ a: 0, b: "x", c: "", d: 1 });
    expect(mapOnly[1]).toBe(rows[1]);
    expect(wrapper.vm.replaceCellValues(rows, "a", undefined)[0].a).toBeNull();

    // 相同输入重复调用返回相同内容的新数组，原数据始终不变
    const repeat = wrapper.vm.replaceCellValues(rows, {
      a: 0,
      b: 0,
      c: "null",
      d: "null",
    });
    expect(repeat).toEqual(byMap);
    expect(repeat).not.toBe(byMap);
    expect(rows[0].a).toBe("");
    expect(rows[1].d).toBe("");
    wrapper.unmount();
  });

  it("仅替换严格空字符串，保留其他原始值、假值替换值生效且不递归嵌套结构", async () => {
    const { wrapper } = await mountTablePro({
      columns: [{ field: "empty" }],
      data: [],
      pagination: false,
    });
    const replacement = { label: "对象替换值" };
    const rows = [
      {
        empty: "",
        toZero: "",
        toFalse: "",
        nullValue: null,
        zero: 0,
        no: false,
        text: "内容",
        nested: { empty: "" },
        list: [{ empty: "" }],
      },
    ];

    const result = wrapper.vm.replaceCellValues(rows, {
      empty: replacement,
      toZero: 0,
      toFalse: false,
      nullValue: "不应替换",
      zero: 9,
      no: true,
      text: "不应替换",
      missing: "不应补全",
    });
    // 替换值为对象时按引用写入；0 / false 等假值替换值正常生效
    expect(result[0].empty).toBe(replacement);
    expect(result[0].toZero).toBe(0);
    expect(result[0].toFalse).toBe(false);
    // null / 0 / false / 非空字符串均非 ''，保持不动；缺失字段不补全
    expect(result[0].nullValue).toBeNull();
    expect(result[0].zero).toBe(0);
    expect(result[0].no).toBe(false);
    expect(result[0].text).toBe("内容");
    expect("missing" in result[0]).toBe(false);
    // 嵌套对象与数组不递归处理，保留原引用
    expect(result[0].nested).toBe(rows[0].nested);
    expect(result[0].nested.empty).toBe("");
    expect(result[0].list).toBe(rows[0].list);
    expect(rows[0].empty).toBe("");
    wrapper.unmount();
  });

  it("非数组入参返回空数组，字段参数缺省或非法时返回等值新数组，非对象行原样保留", async () => {
    class Meta {
      constructor() {
        this.a = "";
      }
    }
    const { wrapper } = await mountTablePro({
      columns: [{ field: "a" }],
      data: [],
      pagination: false,
    });

    expect(wrapper.vm.replaceCellValues()).toEqual([]);
    expect(wrapper.vm.replaceCellValues(null)).toEqual([]);
    expect(wrapper.vm.replaceCellValues({ a: "" })).toEqual([]);
    expect(wrapper.vm.replaceCellValues("not-array", "a")).toEqual([]);
    expect(wrapper.vm.replaceCellValues([], "a")).toEqual([]);

    // fields 缺省 / null / 空数组 / 空对象 / 非法键被过滤后无映射：返回等值新数组且行引用不变
    const rows = [{ a: "" }, { a: "x" }];
    const noFields = [
      wrapper.vm.replaceCellValues(rows),
      wrapper.vm.replaceCellValues(rows, null),
      wrapper.vm.replaceCellValues(rows, []),
      wrapper.vm.replaceCellValues(rows, {}),
      wrapper.vm.replaceCellValues(rows, ["", 123, null]),
    ];
    noFields.forEach((res) => {
      expect(res).toEqual(rows);
      expect(res).not.toBe(rows);
      expect(res[0]).toBe(rows[0]);
      expect(res[1]).toBe(rows[1]);
    });

    // 行内原始值、数组、Date、类实例非普通对象，原样保留引用且不处理其属性
    const date = new Date("2026-01-01T00:00:00.000Z");
    const meta = new Meta();
    const mixed = [null, 7, "str", ["a"], date, meta, { a: "" }];
    const mixedResult = wrapper.vm.replaceCellValues(mixed, "a");
    expect(mixedResult[0]).toBeNull();
    expect(mixedResult[1]).toBe(7);
    expect(mixedResult[2]).toBe("str");
    expect(mixedResult[3]).toBe(mixed[3]);
    expect(mixedResult[4]).toBe(date);
    expect(mixedResult[5]).toBe(meta);
    expect(meta.a).toBe("");
    expect(mixedResult[6]).toEqual({ a: null });
    expect(mixedResult[6]).not.toBe(mixed[6]);
    wrapper.unmount();
  });

  it("500 条冻结行保持顺序且幂等，原数据与 Grid 调用均不变", async () => {
    const size = 500;
    const rows = Object.freeze(
      Array.from({ length: size }, (_, index) =>
        Object.freeze({
          id: index,
          a: index % 2 === 0 ? "" : `keep-${index}`,
          b: "",
        }),
      ),
    );
    const { wrapper, grid } = await mountTablePro({
      columns: [{ field: "a" }],
      data: [],
      pagination: false,
    });
    const gridCalls = JSON.parse(JSON.stringify(grid.mock.calls));

    const result = wrapper.vm.replaceCellValues(rows, { a: null, b: 0 });
    expect(result).toHaveLength(size);
    expect(
      result.every(
        (row, index) =>
          row.id === index &&
          row.a === (index % 2 === 0 ? null : `keep-${index}`) &&
          row.b === 0,
      ),
    ).toBe(true);
    expect(result.map((row) => row.id)).toEqual(rows.map((row) => row.id));
    expect(rows[0].a).toBe("");
    expect(rows[size - 1].b).toBe("");
    expect(result[0]).not.toBe(rows[0]);

    // 幂等：结果中已无 ''，再次替换返回等值内容且全部复用行引用
    const again = wrapper.vm.replaceCellValues(result, { a: null, b: 0 });
    expect(again).toEqual(result);
    again.forEach((row, index) => expect(row).toBe(result[index]));
    expect(grid.mock.calls).toEqual(gridCalls);
    wrapper.unmount();
  });
});

describe("render 内容溢出 Tooltip", () => {
  it("子元素省略且 wrapper 未溢出时提供完整文本，未省略时不强制显示", async () => {
    const { wrapper } = await mountTablePro({
      columns: [
        {
          field: "name",
          render: ({ cellValue }) => h("span", cellValue),
        },
      ],
      data: makeRows(1),
      pagination: false,
    });
    const { contentMethod } = gridAttrs(wrapper).tooltipConfig;
    const cell = document.createElement("td");
    const cellWrapper = document.createElement("div");
    const text = document.createElement("span");
    cellWrapper.className = "vxe-cell--wrapper";
    text.textContent = "完整的超长单元格文本";
    text.style.textOverflow = "ellipsis";
    cellWrapper.append(text);
    cell.append(cellWrapper);
    Object.defineProperties(cellWrapper, {
      clientWidth: { value: 100 },
      scrollWidth: { value: 100, configurable: true },
    });
    Object.defineProperties(text, {
      clientWidth: { value: 40 },
      scrollWidth: { value: 160, configurable: true },
    });
    const params = { cell, column: {}, row: {} };

    expect(contentMethod(params)).toBe("完整的超长单元格文本");

    Object.defineProperty(text, "scrollWidth", { value: 40 });
    expect(contentMethod(params)).toBeUndefined();

    Object.defineProperty(text, "scrollWidth", { value: 160 });
    Object.defineProperty(cellWrapper, "scrollWidth", { value: 120 });
    expect(contentMethod(params)).toBeUndefined();
  });

  it("用户自定义 contentMethod 与其他 tooltipConfig 配置保持优先", async () => {
    const userContentMethod = vi.fn(() => "自定义提示");
    const { wrapper } = await mountTablePro({
      columns: STATIC_COLUMNS,
      data: makeRows(1),
      pagination: false,
      tooltipConfig: { contentMethod: userContentMethod, theme: "dark" },
    });
    const tooltipConfig = gridAttrs(wrapper).tooltipConfig;
    const params = { cell: null, column: {}, row: {} };

    expect(tooltipConfig.theme).toBe("dark");
    expect(tooltipConfig.contentMethod(params)).toBe("自定义提示");
    expect(userContentMethod).toHaveBeenCalledWith(params);
  });
});

function propsNotMutated(cols) {
  return cols.every((c) => {
    if (c.slots !== undefined) return false;
    if (c.children && Array.isArray(c.children)) return propsNotMutated(c.children);
    return true;
  });
}
