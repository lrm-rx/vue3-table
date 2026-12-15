import { describe, it, expect, vi } from "vitest";
import {
  pickStoreData,
  createApiStoreHandlers,
} from "../../src/components/tablePro/utils/remoteConfig.js";

const STORE_DATA = { visibleData: { age: false }, sortData: ["name"] };

describe("列配置接口适配层", () => {
  describe("pickStoreData 响应归一化", () => {
    it("兼容 { storeData } 包络", () => {
      expect(pickStoreData({ storeData: STORE_DATA })).toEqual(STORE_DATA);
    });

    it("兼容 { data: { storeData } } 包络", () => {
      expect(pickStoreData({ data: { storeData: STORE_DATA } })).toEqual(STORE_DATA);
    });

    it("兼容 { data: 快照 } 与直接返回快照", () => {
      expect(pickStoreData({ data: STORE_DATA })).toEqual(STORE_DATA);
      expect(pickStoreData(STORE_DATA)).toEqual(STORE_DATA);
    });

    it("兼容 axios 原始响应（多层 data 解包）", () => {
      // axios 实例返回 { data: 响应体 }，业务包络再套一层 data
      expect(pickStoreData({ data: { code: 200, data: { storeData: STORE_DATA } } })).toEqual(
        STORE_DATA,
      );
      expect(pickStoreData({ data: { code: 0, data: STORE_DATA } })).toEqual(STORE_DATA);
    });

    it("无已存配置 / 空响应返回 null", () => {
      expect(pickStoreData(null)).toBeNull();
      expect(pickStoreData(undefined)).toBeNull();
      expect(pickStoreData({})).toBeNull();
      expect(pickStoreData({ storeData: null })).toBeNull();
      expect(pickStoreData([1, 2])).toBeNull();
      expect(pickStoreData("text")).toBeNull();
    });
  });

  describe("createApiStoreHandlers", () => {
    const createTransport = () => ({
      get: vi.fn(async () => ({ storeData: STORE_DATA })),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
    });

    it("声明 loadUrl 时生成读取方法：GET 携带 id 与附加参数", async () => {
      const request = createTransport();
      const { load, save } = createApiStoreHandlers({
        loadUrl: "/cfg",
        params: { scope: "demo" },
        request,
      });

      expect(save).toBeNull();
      expect(await load({ id: "t1" })).toEqual(STORE_DATA);
      expect(request.get).toHaveBeenCalledWith("/cfg", { id: "t1", scope: "demo" }, undefined);
    });

    it("loadMethod=post 时用请求体提交", async () => {
      const request = createTransport();
      const { load } = createApiStoreHandlers({ loadUrl: "/cfg", loadMethod: "post", request });
      await load({ id: "t1" });
      expect(request.post).toHaveBeenCalledWith("/cfg", { id: "t1" }, undefined);
    });

    it("声明 saveUrl 时生成保存方法：默认 POST { id, type, storeData }", async () => {
      const request = createTransport();
      const { load, save } = createApiStoreHandlers({ saveUrl: "/cfg", request });

      expect(load).toBeNull();
      await save({ id: "t1", type: "body", storeData: STORE_DATA });
      expect(request.post).toHaveBeenCalledWith(
        "/cfg",
        { id: "t1", type: "body", storeData: STORE_DATA },
        undefined,
      );
    });

    it("saveMethod=put 与 requestOptions 透传", async () => {
      const request = createTransport();
      const { save } = createApiStoreHandlers({
        saveUrl: "/cfg",
        saveMethod: "put",
        requestOptions: { headers: { "X-Token": "t" } },
        request,
      });
      await save({ id: "t1", storeData: STORE_DATA });
      expect(request.put).toHaveBeenCalledWith(
        "/cfg",
        { id: "t1", storeData: STORE_DATA },
        { headers: { "X-Token": "t" } },
      );
    });

    it("normalize / serialize 可覆盖默认映射", async () => {
      const request = {
        get: vi.fn(async () => ({ payload: { cols: STORE_DATA } })),
        post: vi.fn(async () => ({})),
        put: vi.fn(async () => ({})),
      };
      const { load, save } = createApiStoreHandlers({
        loadUrl: "/cfg",
        saveUrl: "/cfg",
        normalize: (res) => res.payload.cols,
        serialize: ({ id, storeData }) => ({ tableId: id, config: storeData }),
        request,
      });

      expect(await load({ id: "t1" })).toEqual(STORE_DATA);
      await save({ id: "t1", type: "body", storeData: STORE_DATA });
      expect(request.post).toHaveBeenCalledWith(
        "/cfg",
        { tableId: "t1", config: STORE_DATA },
        undefined,
      );
    });

    it("未配置地址时读写能力均为 null", () => {
      expect(createApiStoreHandlers()).toEqual({ load: null, save: null });
      expect(createApiStoreHandlers({})).toEqual({ load: null, save: null });
    });

    it("直接传 axios 实例：GET 以 { params } 传参，响应自动解包", async () => {
      // axios 实例特征：带 defaults / interceptors
      const axiosInstance = {
        defaults: {},
        interceptors: {},
        get: vi.fn(async () => ({ data: { code: 200, data: { storeData: STORE_DATA } } })),
        post: vi.fn(async () => ({ data: { code: 200 } })),
        put: vi.fn(async () => ({ data: { code: 200 } })),
      };
      const { load, save } = createApiStoreHandlers({
        loadUrl: "/cfg",
        saveUrl: "/cfg",
        params: { scope: "demo" },
        requestOptions: { headers: { "X-Token": "t" } },
        request: axiosInstance,
      });

      expect(await load({ id: "t1" })).toEqual(STORE_DATA);
      expect(axiosInstance.get).toHaveBeenCalledWith("/cfg", {
        params: { id: "t1", scope: "demo" },
        headers: { "X-Token": "t" },
      });

      await save({ id: "t1", type: "body", storeData: STORE_DATA });
      expect(axiosInstance.post).toHaveBeenCalledWith(
        "/cfg",
        { id: "t1", type: "body", storeData: STORE_DATA },
        { headers: { "X-Token": "t" } },
      );
    });
  });
});
