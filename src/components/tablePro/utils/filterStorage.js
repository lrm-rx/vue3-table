/**
 * TablePro 表头过滤条件持久化适配层（filterStorage prop）。
 *
 * 支持四种来源：
 *   · localStorage（默认）：同步浏览器缓存，key 带 table-pro:filters: 前缀
 *   · indexedDB：异步读取，首次请求前等待恢复（超时/失败回退默认过滤）
 *   · api：通过接口存取数据库（loadUrl / saveUrl，可选 normalize / serialize / request）
 *   · custom：由父级 load / save 函数完全接管
 *
 * 存储快照统一为 { version, filters, updatedAt }：
 *   · version 与当前配置不一致、或超过 ttl → 视为无缓存
 *   · filters 为规范过滤状态模型（见 filterModel.js）
 */
import { cloneDeep, isPlainObject } from "lodash-es";
import { request as httpRequest } from "@/utils/request";
import { openDb } from "./indexedDb.js";

export const FILTER_STORAGE_MODES = [
  "localStorage",
  "indexedDB",
  "api",
  "custom",
];

const LS_PREFIX = "table-pro:filters:";
const DEFAULT_VERSION = 1;
const DEFAULT_DEBOUNCE = 300;
const DEFAULT_LOAD_TIMEOUT = 1500;
const DEFAULT_FILTER_IDB = {
  dbName: "table-pro-filters",
  storeName: "filter-state",
  keyPath: "id",
  version: 1,
};
const MAX_UNWRAP_DEPTH = 3;

const toNumber = (value, fallback, min = 0) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? n : fallback;
};

const toVersion = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_VERSION;
};

const resolveMode = (raw) => {
  if (FILTER_STORAGE_MODES.includes(raw.mode)) return raw.mode;
  const hasCustom = typeof raw.load === "function" || typeof raw.save === "function";
  if (hasCustom) return "custom";
  if (raw.api && raw.api.loadUrl) return "api";
  return "localStorage";
};

/** 归一化 filterStorage prop（支持 true / 配置对象；false / null 表示关闭） */
export const resolveFilterStorageConfig = (input, tableId) => {
  if (input === null || input === undefined || input === false) return null;
  let raw = {};
  if (isPlainObject(input)) raw = input;
  return {
    mode: resolveMode(raw),
    key: raw.key || tableId || "default",
    version: toVersion(raw.version),
    ttl: toNumber(raw.ttl, 0),
    debounce: toNumber(raw.debounce, DEFAULT_DEBOUNCE),
    loadTimeout: toNumber(raw.loadTimeout, DEFAULT_LOAD_TIMEOUT),
    indexedDB: isPlainObject(raw.indexedDB) ? { ...raw.indexedDB } : {},
    api: isPlainObject(raw.api) ? { ...raw.api } : {},
    load: typeof raw.load === "function" ? raw.load : null,
    save: typeof raw.save === "function" ? raw.save : null,
  };
};

const createSnapshot = (config, filters) => ({
  version: config.version,
  filters: cloneDeep(filters || {}),
  updatedAt: Date.now(),
});

/** 校验存储快照（版本 / ttl / filters 形状），返回过滤状态或 null */
export const parseFilterSnapshot = (raw, config) => {
  if (!isPlainObject(raw) || raw.version !== config.version) return null;
  if (!isPlainObject(raw.filters)) return null;
  if (config.ttl > 0) {
    const updatedAt = Number(raw.updatedAt);
    const expired = !Number.isFinite(updatedAt) || Date.now() - updatedAt > config.ttl;
    if (expired) return null;
  }
  return cloneDeep(raw.filters);
};

// 自定义 load / normalize 结果兼容：快照信封（含 filters）或直接返回过滤状态对象
const readCustomFilters = (raw, config) => {
  if (!isPlainObject(raw)) return null;
  if (isPlainObject(raw.filters)) return parseFilterSnapshot(raw, config);
  return cloneDeep(raw);
};

const findFilterSnapshot = (value, depth = 0) => {
  if (!isPlainObject(value) || depth > MAX_UNWRAP_DEPTH) return null;
  if (isPlainObject(value.filters)) return value;
  if (isPlainObject(value.data)) return findFilterSnapshot(value.data, depth + 1);
  return null;
};

// ========== localStorage ==========
const getLocalStore = () => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

const loadLocalFilters = (config) => {
  const store = getLocalStore();
  if (!store) return null;
  let text = null;
  try {
    text = store.getItem(LS_PREFIX + config.key);
  } catch {
    return null;
  }
  if (!text) return null;
  try {
    return parseFilterSnapshot(JSON.parse(text), config);
  } catch {
    return null;
  }
};

const saveLocalFilters = (config, filters) => {
  const store = getLocalStore();
  if (!store) return false;
  const snapshot = createSnapshot(config, filters);
  store.setItem(LS_PREFIX + config.key, JSON.stringify(snapshot));
  return true;
};

// ========== IndexedDB ==========
const resolveFilterIdbConfig = (config) => {
  const c = config.indexedDB || {};
  return {
    dbName: c.dbName || DEFAULT_FILTER_IDB.dbName,
    storeName: c.storeName || DEFAULT_FILTER_IDB.storeName,
    keyPath: c.keyPath || DEFAULT_FILTER_IDB.keyPath,
    version: toVersion(c.version),
  };
};

const runFilterStore = async (config, mode, handler) => {
  const idbConfig = resolveFilterIdbConfig(config);
  const db = await openDb(idbConfig);
  if (!db) return { ok: false, result: null };
  return new Promise((resolve) => {
    let request;
    try {
      const tx = db.transaction(idbConfig.storeName, mode);
      request = handler(tx.objectStore(idbConfig.storeName));
      tx.oncomplete = () => db.close?.();
    } catch {
      db.close?.();
      resolve({ ok: false, result: null });
      return;
    }
    request.onsuccess = () => resolve({ ok: true, result: request.result });
    request.onerror = () => resolve({ ok: false, result: null });
  });
};

const loadIdbFilters = async (config) => {
  const { ok, result } = await runFilterStore(config, "readonly", (store) =>
    store.get(config.key),
  );
  if (!ok || !result) return null;
  return parseFilterSnapshot(result.snapshot, config);
};

const saveIdbFilters = async (config, filters) => {
  if (!config.key) return false;
  const snapshot = createSnapshot(config, filters);
  const { ok } = await runFilterStore(config, "readwrite", (store) =>
    store.put({ id: config.key, snapshot }),
  );
  return ok;
};

// ========== api（数据库经接口）==========
const isAxiosInstance = (request) =>
  !!(request && request.defaults && request.interceptors);

const getViaRequest = (request, url, query, options) => {
  if (isAxiosInstance(request)) {
    return request.get(url, { params: query, ...(options || {}) });
  }
  return request.get(url, query, options);
};

const createApiFilterHandlers = (config) => {
  const api = config.api || {};
  const request = api.request || httpRequest;
  const load = async () => {
    if (!api.loadUrl) return null;
    const query = {
      key: config.key,
      id: config.key,
      version: config.version,
      ...(api.params || {}),
    };
    const isPost = String(api.loadMethod || "get").toLowerCase() === "post";
    const res = isPost
      ? await request.post(api.loadUrl, query, api.requestOptions)
      : await getViaRequest(request, api.loadUrl, query, api.requestOptions);
    if (typeof api.normalize === "function") {
      return readCustomFilters(api.normalize(res, { key: config.key }), config);
    }
    const snapshot = findFilterSnapshot(res);
    return snapshot ? parseFilterSnapshot(snapshot, config) : null;
  };
  const save = async (filters) => {
    if (!api.saveUrl) return false;
    const snapshot = createSnapshot(config, filters);
    const payload =
      typeof api.serialize === "function"
        ? api.serialize({ key: config.key, ...snapshot })
        : { key: config.key, ...snapshot, ...(api.params || {}) };
    if (String(api.saveMethod || "post").toLowerCase() === "put") {
      await request.put(api.saveUrl, payload, api.requestOptions);
    } else {
      await request.post(api.saveUrl, payload, api.requestOptions);
    }
    return true;
  };
  return { load, save };
};

// ========== custom ==========
const createCustomHandlers = (config) => ({
  load: async () => {
    if (!config.load) return null;
    const raw = await config.load({ key: config.key, version: config.version });
    return readCustomFilters(raw, config);
  },
  save: async (filters) => {
    if (!config.save) return false;
    const snapshot = createSnapshot(config, filters);
    await config.save({ key: config.key, ...snapshot });
    return true;
  },
});

const withTimeout = async (promiseFactory, timeoutMs) => {
  if (!(timeoutMs > 0)) return promiseFactory();
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve().then(promiseFactory),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const resolveHandlers = (config) => {
  if (config.mode === "indexedDB") {
    return {
      load: () => loadIdbFilters(config),
      save: (filters) => saveIdbFilters(config, filters),
    };
  }
  if (config.mode === "api") return createApiFilterHandlers(config);
  if (config.mode === "custom") return createCustomHandlers(config);
  return {
    load: () => loadLocalFilters(config),
    save: (filters) => saveLocalFilters(config, filters),
  };
};

/**
 * 生成过滤器存储适配器：
 *   adapter.config → 归一化后的配置（key / version / ttl / debounce / loadTimeout）
 *   adapter.load() → Promise<filters|null>
 *   adapter.save(filters) → Promise<boolean>
 */
export const createFilterStorageAdapter = (input, tableId) => {
  const config = resolveFilterStorageConfig(input, tableId);
  if (!config) return null;
  const handlers = resolveHandlers(config);
  return {
    config,
    load: () => withTimeout(handlers.load, config.loadTimeout),
    save: async (filters) => handlers.save(filters),
  };
};
