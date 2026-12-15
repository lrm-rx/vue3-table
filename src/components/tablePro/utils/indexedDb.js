/**
 * 列配置 IndexedDB 读写适配层（TablePro customStoreMode="indexedDB" 内置存储使用）
 *
 * 默认库：table-pro / 对象仓库：column-config / 主键：id，记录形如
 *   { id: tableId, type, storeData, savedAt }
 * 可通过 customIndexedDbConfig 覆盖 dbName / storeName / keyPath / version。
 *
 * 环境不支持 indexedDB（服务端渲染、隐私模式、jsdom 等）时全部方法静默降级：
 * 读返回 null、写返回 false，不抛错，组件按默认列渲染。
 */

const DEFAULT_DB_NAME = "table-pro";
const DEFAULT_STORE_NAME = "column-config";
const DEFAULT_KEY_PATH = "id";
const DEFAULT_VERSION = 1;

// 归一化库配置：外部只需传关心的字段
export const resolveIdbConfig = (config = {}) => {
  const version = Number(config?.version);
  return {
    dbName: config?.dbName || DEFAULT_DB_NAME,
    storeName: config?.storeName || DEFAULT_STORE_NAME,
    keyPath: config?.keyPath || DEFAULT_KEY_PATH,
    version: Number.isInteger(version) && version > 0 ? version : DEFAULT_VERSION,
  };
};

export const isIdbAvailable = () => typeof indexedDB !== "undefined" && !!indexedDB;

// 打开（必要时创建）数据库；失败 / 不支持时 resolve null，调用方按「无配置」处理
export const openDb = (config) =>
  new Promise((resolve) => {
    if (!isIdbAvailable()) {
      resolve(null);
      return;
    }
    const { dbName, storeName, keyPath, version } = resolveIdbConfig(config);
    let request;
    try {
      request = indexedDB.open(dbName, version);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath });
      }
    };
    request.onsuccess = () => resolve(request.result);
    // 版本被其他标签页占用 / 打开失败：降级为「无配置」
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });

// 在单个事务内执行一次操作：成功 { ok: true, result }，不支持 / 异常 / 失败 { ok: false }
const runStore = async (config, mode, handler) => {
  const db = await openDb(config);
  if (!db) return { ok: false, result: null };
  const { storeName } = resolveIdbConfig(config);
  return new Promise((resolve) => {
    let request;
    try {
      const tx = db.transaction(storeName, mode);
      request = handler(tx.objectStore(storeName));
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

// 读取列配置快照；无记录 / 不支持 / 失败均返回 null
export const idbGetConfig = async (id, config) => {
  if (!id) return null;
  const { ok, result } = await runStore(config, "readonly", (store) => store.get(id));
  return ok ? (result && result.storeData) || null : null;
};

// 写入列配置快照；返回是否写入成功
export const idbSetConfig = async ({ id, type, storeData }, config) => {
  if (!id) return false;
  const { ok } = await runStore(config, "readwrite", (store) =>
    store.put({ id, type, storeData, savedAt: Date.now() }),
  );
  return ok;
};

// 删除列配置快照（恢复默认 / 清理缓存时使用）；返回是否删除成功
export const idbDeleteConfig = async (id, config) => {
  if (!id) return false;
  const { ok } = await runStore(config, "readwrite", (store) => store.delete(id));
  return ok;
};
