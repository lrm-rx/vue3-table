import { describe, it, expect } from "vitest";
import {
  AUTO_COLUMN_WIDTH_DEFAULTS,
  AUTO_COLUMN_WIDTH_FLAG,
  computeAutoColumnWidth,
  estimateTextWidth,
  markAutoColumnWidth,
  measureTextWidth,
  normalizeAutoColumnWidthConfig,
  resolveColumnDragMinWidth,
} from "../../src/components/tablePro/utils/columnWidth.js";

describe("normalizeAutoColumnWidthConfig", () => {
  it("false / 空值表示关闭，返回 null", () => {
    expect(normalizeAutoColumnWidthConfig(false)).toBeNull();
    expect(normalizeAutoColumnWidthConfig(null)).toBeNull();
    expect(normalizeAutoColumnWidthConfig(undefined)).toBeNull();
  });

  it("true 使用默认参数，对象在默认参数上覆盖", () => {
    expect(normalizeAutoColumnWidthConfig(true)).toMatchObject(
      AUTO_COLUMN_WIDTH_DEFAULTS,
    );
    expect(normalizeAutoColumnWidthConfig({ maxWidth: 400 })).toMatchObject({
      ...AUTO_COLUMN_WIDTH_DEFAULTS,
      maxWidth: 400,
    });
  });
});

describe("文本宽度测量（node 环境回退字符估算）", () => {
  it("中文按 1em 估算，ASCII 按约 0.55em 估算", () => {
    expect(estimateTextWidth("姓名", 14)).toBe(28);
    expect(estimateTextWidth("AB", 14)).toBe(16);
    expect(estimateTextWidth("", 14)).toBe(0);
    expect(estimateTextWidth(null, 14)).toBe(0);
  });

  it("measureTextWidth 无 DOM 时自动回退估算", () => {
    expect(measureTextWidth("姓名", { fontSize: 14 })).toBe(28);
    expect(measureTextWidth("", { fontSize: 14 })).toBe(0);
  });
});

describe("computeAutoColumnWidth", () => {
  const cfg = normalizeAutoColumnWidthConfig(true);

  it("短标题取下限，长标题按标题宽度放大", () => {
    expect(computeAutoColumnWidth({ title: "姓名" }, cfg)).toBe(
      AUTO_COLUMN_WIDTH_DEFAULTS.minWidth,
    );
    // 10 个中文 * 12 + 默认内边距 12
    expect(computeAutoColumnWidth({ title: "这是一个很长的列标题" }, cfg)).toBe(132);
  });

  it("sortable / filters / editRender 分别预留图标宽度", () => {
    expect(
      computeAutoColumnWidth(
        { title: "姓名", sortable: true, filters: [{ data: {} }], editRender: { name: "ElInput" } },
        cfg,
      ),
    ).toBe(87);
  });

  it("结果受 maxWidth 上限约束，且上限不低于下限", () => {
    expect(computeAutoColumnWidth({ title: "超长".repeat(100) }, cfg)).toBe(
      AUTO_COLUMN_WIDTH_DEFAULTS.maxWidth,
    );
    const cfg2 = normalizeAutoColumnWidthConfig({ minWidth: 200, maxWidth: 100 });
    expect(computeAutoColumnWidth({ title: "姓名" }, cfg2)).toBe(200);
  });

  it("无标题列（自定义表头）按图标 + 内边距计算并保底 minWidth", () => {
    expect(computeAutoColumnWidth({}, cfg)).toBe(
      AUTO_COLUMN_WIDTH_DEFAULTS.minWidth,
    );
    expect(
      computeAutoColumnWidth({ sortable: true, filters: [{}] }, cfg),
    ).toBe(AUTO_COLUMN_WIDTH_DEFAULTS.minWidth);
  });
});

describe("拖拽下限：自动列宽可继续调小", () => {
  it("markAutoColumnWidth 在 params 上打标记且不修改原 params", () => {
    const params = { isAction: true };
    const col = { field: "a", params };
    markAutoColumnWidth(col);
    expect(col.params[AUTO_COLUMN_WIDTH_FLAG]).toBe(true);
    expect(col.params.isAction).toBe(true);
    expect(params[AUTO_COLUMN_WIDTH_FLAG]).toBeUndefined();
    expect(() => markAutoColumnWidth(null)).not.toThrow();
  });

  it("未标记列返回 auto，交回 vxe 原生下限逻辑", () => {
    expect(resolveColumnDragMinWidth({ params: {} }, true)).toBe("auto");
    expect(resolveColumnDragMinWidth({}, true)).toBe("auto");
    expect(resolveColumnDragMinWidth(null, true)).toBe("auto");
  });

  it("标记列使用较小拖拽下限，并支持对象配置覆盖", () => {
    const column = { params: { [AUTO_COLUMN_WIDTH_FLAG]: true } };
    expect(resolveColumnDragMinWidth(column, true)).toBe(
      AUTO_COLUMN_WIDTH_DEFAULTS.resizableMinWidth,
    );
    expect(resolveColumnDragMinWidth(column, { resizableMinWidth: 60 })).toBe(60);
    // columnMinWidth 场景（autoColumnWidth 关闭）同样放行
    expect(resolveColumnDragMinWidth(column, false)).toBe(
      AUTO_COLUMN_WIDTH_DEFAULTS.resizableMinWidth,
    );
  });
});
