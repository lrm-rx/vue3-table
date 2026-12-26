// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  resolveFilterStorageConfig,
  parseFilterSnapshot,
  createFilterStorageAdapter,
} from "../../src/components/tablePro/utils/filterStorage.js";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDb.js";

const lsKey = (key) => `table-pro:filters:${key}`;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("resolveFilterStorageConfig（filterStorage prop 归一化）", () => {
  it("null / undefined / false 关闭；true → localStorage", () => {
    expect(resolveFilterStorageConfig(null, "t")).toBeNull();
    expect(resolveFilterStorageConfig(undefined, "t")).toBeNull();
    expect(resolveFilterStorageConfig(false, "t")).toBeNull();
    const cfg = resolveFilterStorageConfig(true, "t1");
    expect(cfg).toMatchObject({
      mode: "localStorage",
      key: "t1",
      version: 1,
      ttl: 0,
      debounce: 300,
      loadTimeout: 1500,
    });
    expect(resolveFilterStorageConfig(true, "")).toMatchObject({ key: "default" });
  });

  it("显式 key 优先于 tableId；支持版本 / ttl / debounce / 存储子配置", () => {
    const cfg = resolveFilterStorageConfig(
      {
        mode: "api",
        key: "my-key",
        version: 3,
        ttl: 5000,
        debounce: 0,
        loadTimeout: 800,
        api: { loadUrl: "/load" },
        indexedDB: { dbName: "my-db" },
      },
      "table-id",
    );
    expect(cfg).toMatchObject({
      mode: "api",
      key: "my-key",
      version: 3,
      ttl: 5000,
      debounce: 0,
      loadTimeout: 800,
      api: { loadUrl: "/load" },
      indexedDB: { dbName: "my-db" },
    });
  });

  it("非法版本 / 数值回退默认；mode 缺省可自动推断", () => {
    const fallback = resolveFilterStorageConfig(
      { version: 0, ttl: -1, debounce: "abc", loadTimeout: -5 },
      "t",
    );
    expect(fallback).toMatchObject({
      version: 1,
      ttl: 0,
      debounce: 300,
      loadTimeout: 1500,
    });

    const custom = resolveFilterStorageConfig({ load: async () => null }, "t");
    expect(custom.mode).toBe("custom");

    const api = resolveFilterStorageConfig({ api: { loadUrl: "/x" } }, "t");
    expect(api.mode).toBe("api");

    const unknown = resolveFilterStorageConfig({ mode: "sessionStorage" }, "t");
    expect(unknown.mode).toBe("localStorage");
  });
});

describe("parseFilterSnapshot（快照校验）", () => {
  const cfg = { version: 2, ttl: 0 };
  const snapshot = {
    version: 2,
    filters: { role: ["admin"], name: "张三" },
    updatedAt: Date.now(),
  };

  it("版本一致且 filters 为对象 → 返回克隆", () => {
    const state = parseFilterSnapshot(snapshot, cfg);
    expect(state).toEqual({ role: ["admin"], name: "张三" });
    expect(state.role).not.toBe(snapshot.filters.role);
  });

  it("版本不一致 / filters 非对象 / 非对象入参 → null", () => {
    expect(parseFilterSnapshot({ ...snapshot, version: 1 }, cfg)).toBeNull();
    expect(parseFilterSnapshot({ ...snapshot, filters: [] }, cfg)).toBeNull();
    expect(parseFilterSnapshot({ ...snapshot, filters: null }, cfg)).toBeNull();
    expect(parseFilterSnapshot(null, cfg)).toBeNull();
    expect(parseFilterSnapshot("x", cfg)).toBeNull();
  });

  it("ttl：过期或缺少 updatedAt → null；未过期 → 返回", () => {
    const ttlCfg = { version: 2, ttl: 1000 };
    expect(
      parseFilterSnapshot({ ...snapshot, updatedAt: Date.now() - 500 }, ttlCfg),
    ).toEqual(snapshot.filters);
    expect(
      parseFilterSnapshot({ ...snapshot, updatedAt: Date.now() - 5000 }, ttlCfg),
    ).toBeNull();
    expect(
      parseFilterSnapshot({ ...snapshot, updatedAt: undefined }, ttlCfg),
    ).toBeNull();
  });
});

describe("localStorage 适配器", () => {
  it("save → load 往返；key 相互隔离；快照含 version / updatedAt", async () => {
    const adapter = createFilterStorageAdapter(
      { mode: "localStorage", key: "list-a", version: 1, debounce: 0 },
      "",
    );
    const state = { name: "张三", role: ["admin"], age: [18, 60] };
    await expect(adapter.save(state)).resolves.toBe(true);

    const raw = JSON.parse(localStorage.getItem(lsKey("list-a")));
    expect(raw).toMatchObject({ version: 1, filters: state });
    expect(typeof raw.updatedAt).toBe("number");

    const loaded = await adapter.load();
    expect(loaded).toEqual(state);
    expect(loaded.role).not.toBe(state.role);

    const other = createFilterStorageAdapter(
      { mode: "localStorage", key: "list-b" },
      "",
    );
    expect(await other.load()).toBeNull();
  });

  it("版本不一致 / 损坏 JSON / 无数据 → null", async () => {
    const adapter = createFilterStorageAdapter(
      { mode: "localStorage", key: "k", version: 2 },
      "",
    );
    await adapter.save({ name: "v2" });
    const v1 = createFilterStorageAdapter(
      { mode: "localStorage", key: "k", version: 1 },
      "",
    );
    expect(await v1.load()).toBeNull();

    localStorage.setItem(lsKey("broken"), "{not-json");
    const broken = createFilterStorageAdapter(
      { mode: "localStorage", key: "broken" },
      "",
    );
    expect(await broken.load()).toBeNull();
  });

  it("ttl 过期 → load 返回 null", async () => {
    localStorage.setItem(
      lsKey("old"),
      JSON.stringify({
        version: 1,
        filters: { name: "x" },
        updatedAt: Date.now() - 10000,
      }),
    );
    const adapter = createFilterStorageAdapter(
      { mode: "localStorage", key: "old", ttl: 1000 },
      "",
    );
    expect(await adapter.load()).toBeNull();
  });

  it("localStorage 不可用 / setItem 抛错：load 返回 null，save 抛错交由组件兜底", async () => {
    vi.stubGlobal("localStorage", undefined);
    const adapter = createFilterStorageAdapter(
      { mode: "localStorage", key: "no-ls" },
      "",
    );
    expect(await adapter.load()).toBeNull();
    expect(await adapter.save({ name: "x" })).toBe(false);
    vi.unstubAllGlobals();

    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });
    const quota = createFilterStorageAdapter(
      { mode: "localStorage", key: "quota" },
      "",
    );
    await expect(quota.save({ name: "x" })).rejects.toThrow("QuotaExceededError");
    spy.mockRestore();
  });
});

describe("IndexedDB 适配器", () => {
  it("save → load 往返（独立 key / 新适配器可读）", async () => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
    const adapter = createFilterStorageAdapter(
      {
        mode: "indexedDB",
        key: "table-a",
        indexedDB: { dbName: "test-filter-db" },
      },
      "",
    );
    const state = { role: ["admin"], age: [18, null] };
    await expect(adapter.save(state)).resolves.toBe(true);
    expect(await adapter.load()).toEqual(state);

    const again = createFilterStorageAdapter(
      {
        mode: "indexedDB",
        key: "table-a",
        indexedDB: { dbName: "test-filter-db" },
      },
      "",
    );
    expect(await again.load()).toEqual(state);

    const other = createFilterStorageAdapter(
      {
        mode: "indexedDB",
        key: "table-b",
        indexedDB: { dbName: "test-filter-db" },
      },
      "",
    );
    expect(await other.load()).toBeNull();
  });

  it("version 不一致 → null；indexedDB 不存在时安全降级", async () => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
    const v1 = createFilterStorageAdapter(
      { mode: "indexedDB", key: "ver", version: 1, indexedDB: { dbName: "db-ver" } },
      "",
    );
    await v1.save({ name: "v1" });
    const v2 = createFilterStorageAdapter(
      { mode: "indexedDB", key: "ver", version: 2, indexedDB: { dbName: "db-ver" } },
      "",
    );
    expect(await v2.load()).toBeNull();

    vi.stubGlobal("indexedDB", undefined);
    const noIdb = createFilterStorageAdapter(
      { mode: "indexedDB", key: "no-idb" },
      "",
    );
    expect(await noIdb.load()).toBeNull();
    expect(await noIdb.save({ name: "x" })).toBe(false);
  });
});

describe("api（数据库经接口）适配器", () => {
  const createTransport = (loadRes) => ({
    get: vi.fn(async () => loadRes),
    post: vi.fn(async () => loadRes),
    put: vi.fn(async () => ({})),
  });
  const snapshot = () => ({
    version: 1,
    filters: { role: ["admin"] },
    updatedAt: Date.now(),
  });

  it("load：GET 携带 key / id / version / 附加 params，解析 { data: { filters } }", async () => {
    const request = createTransport({ data: snapshot() });
    const adapter = createFilterStorageAdapter(
      {
        mode: "api",
        key: "list",
        api: {
          loadUrl: "/filters/load",
          request,
          params: { userId: "u1" },
        },
      },
      "",
    );
    expect(await adapter.load()).toEqual({ role: ["admin"] });
    expect(request.get).toHaveBeenCalledWith(
      "/filters/load",
      { key: "list", id: "list", version: 1, userId: "u1" },
      undefined,
    );
  });

  it("loadMethod=post；响应直接返回快照 / 无匹配 → null", async () => {
    const request = createTransport(snapshot());
    const adapter = createFilterStorageAdapter(
      {
        mode: "api",
        key: "k",
        api: { loadUrl: "/load", loadMethod: "post", request },
      },
      "",
    );
    expect(await adapter.load()).toEqual({ role: ["admin"] });
    expect(request.post).toHaveBeenCalled();

    const empty = createFilterStorageAdapter(
      {
        mode: "api",
        key: "k",
        api: { loadUrl: "/load", request: createTransport({ data: {} }) },
      },
      "",
    );
    expect(await empty.load()).toBeNull();
  });

  it("save：默认 POST，body 含 key / version / filters / updatedAt / params；可切 PUT + serialize", async () => {
    const request = createTransport(null);
    const adapter = createFilterStorageAdapter(
      {
        mode: "api",
        key: "k",
        api: {
          saveUrl: "/save",
          request,
          params: { userId: "u1" },
        },
      },
      "",
    );
    await expect(adapter.save({ name: "张三" })).resolves.toBe(true);
    const [url, body, options] = request.post.mock.calls[0];
    expect(url).toBe("/save");
    expect(options).toBeUndefined();
    expect(body).toMatchObject({
      key: "k",
      version: 1,
      filters: { name: "张三" },
      userId: "u1",
    });
    expect(typeof body.updatedAt).toBe("number");

    const putRequest = createTransport(null);
    const custom = createFilterStorageAdapter(
      {
        mode: "api",
        key: "k2",
        api: {
          saveUrl: "/save",
          saveMethod: "put",
          request: putRequest,
          serialize: ({ key, filters }) => ({ id: key, value: { ...filters } }),
        },
      },
      "",
    );
    await custom.save({ role: ["admin"] });
    expect(putRequest.put).toHaveBeenCalledWith(
      "/save",
      { id: "k2", value: { role: ["admin"] } },
      undefined,
    );
  });

  it("normalize 自定义响应（支持直接返回过滤状态）；缺少 loadUrl / saveUrl 时安全返回", async () => {
    const request = createTransport({ custom: true });
    const adapter = createFilterStorageAdapter(
      {
        mode: "api",
        key: "k",
        api: {
          loadUrl: "/load",
          request,
          normalize: (res) => ({ role: res.custom ? ["admin"] : [] }),
        },
      },
      "",
    );
    expect(await adapter.load()).toEqual({ role: ["admin"] });

    const partial = createFilterStorageAdapter(
      { mode: "api", key: "k", api: { request } },
      "",
    );
    expect(await partial.load()).toBeNull();
    expect(await partial.save({ name: "x" })).toBe(false);
  });
});

describe("custom / 超时", () => {
  it("custom load：支持快照与直接过滤状态；save 收到 { key, version, filters, updatedAt }", async () => {
    const save = vi.fn(async () => {});
    const load = vi.fn(async () => ({
      version: 1,
      filters: { name: "张三" },
      updatedAt: Date.now(),
    }));
    const adapter = createFilterStorageAdapter(
      { mode: "custom", key: "k", version: 1, load, save },
      "",
    );
    expect(load).not.toHaveBeenCalled();
    expect(await adapter.load()).toEqual({ name: "张三" });

    const direct = createFilterStorageAdapter(
      { mode: "custom", key: "k", load: async () => ({ role: ["admin"] }) },
      "",
    );
    expect(await direct.load()).toEqual({ role: ["admin"] });

    await adapter.save({ role: ["admin"] });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "k",
        version: 1,
        filters: { role: ["admin"] },
        updatedAt: expect.any(Number),
      }),
    );
  });

  it("custom 缺少 load / save → null / false", async () => {
    const adapter = createFilterStorageAdapter(
      { mode: "custom", key: "k" },
      "",
    );
    expect(await adapter.load()).toBeNull();
    expect(await adapter.save({ name: "x" })).toBe(false);
  });

  it("load 超时（loadTimeout）→ 返回 null 不阻塞首屏", async () => {
    const adapter = createFilterStorageAdapter(
      {
        mode: "custom",
        key: "k",
        loadTimeout: 10,
        load: () => new Promise(() => {}),
      },
      "",
    );
    const started = Date.now();
    await expect(adapter.load()).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
