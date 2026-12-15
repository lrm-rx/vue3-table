import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  resolveIdbConfig,
  isIdbAvailable,
  openDb,
  idbGetConfig,
  idbSetConfig,
  idbDeleteConfig,
} from "../../src/components/tablePro/utils/indexedDb.js";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDb.js";

describe("列配置 IndexedDB 适配层", () => {
  beforeEach(() => {
    globalThis.indexedDB = createFakeIndexedDB();
  });

  afterEach(() => {
    delete globalThis.indexedDB;
  });

  it("库配置默认值：table-pro / column-config / keyPath=id / version=1", () => {
    expect(resolveIdbConfig()).toEqual({
      dbName: "table-pro",
      storeName: "column-config",
      keyPath: "id",
      version: 1,
    });
  });

  it("库配置可被覆盖，非法 version 回退默认值", () => {
    expect(
      resolveIdbConfig({ dbName: "my-app", storeName: "cols", keyPath: "tableId", version: 3 }),
    ).toEqual({ dbName: "my-app", storeName: "cols", keyPath: "tableId", version: 3 });
    expect(resolveIdbConfig({ version: 0 }).version).toBe(1);
    expect(resolveIdbConfig({ version: "abc" }).version).toBe(1);
  });

  it("openDb 自动创建对象仓库", async () => {
    const db = await openDb({ dbName: "auto-db" });
    expect(db).not.toBeNull();
    expect(db.objectStoreNames.contains("column-config")).toBe(true);
  });

  it("写入后可读回 storeData，删除后读回 null", async () => {
    await idbSetConfig({ id: "t1", type: "body", storeData: { visibleData: { age: false } } });

    expect(await idbGetConfig("t1")).toEqual({ visibleData: { age: false } });

    expect(await idbDeleteConfig("t1")).toBe(true);
    expect(await idbGetConfig("t1")).toBeNull();
  });

  it("自定义库名 / 仓库名的读写互不干扰", async () => {
    await idbSetConfig({ id: "t1", storeData: { a: 1 } }, { dbName: "db2", storeName: "cols" });
    expect(await idbGetConfig("t1", { dbName: "db2", storeName: "cols" })).toEqual({ a: 1 });
    // 默认库中没有同 id 记录
    expect(await idbGetConfig("t1")).toBeNull();
    expect(globalThis.indexedDB.databases.has("db2")).toBe(true);
  });

  it("缺省 id 时直接返回空结果，不触发读写", async () => {
    expect(await idbGetConfig("")).toBeNull();
    expect(await idbSetConfig({ id: "", storeData: {} })).toBe(false);
    expect(await idbDeleteConfig()).toBe(false);
  });

  it("环境不支持 indexedDB 时静默降级：open 返回 null，读写返回空 / false", async () => {
    delete globalThis.indexedDB;
    expect(isIdbAvailable()).toBe(false);
    expect(await openDb()).toBeNull();
    expect(await idbGetConfig("t1")).toBeNull();
    expect(await idbSetConfig({ id: "t1", storeData: {} })).toBe(false);
    expect(await idbDeleteConfig("t1")).toBe(false);
  });
});
