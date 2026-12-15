/**
 * 极简内存版 IndexedDB（仅覆盖 TablePro 列配置适配层用到的 API）：
 * open（含 onupgradeneeded）/ transaction / objectStore / get / put / delete /
 * tx.oncomplete / db.close。所有回调异步触发，与真实 IndexedDB 时序一致，
 * 避免适配层被同步结果误导。
 */
export const createFakeIndexedDB = () => {
  const databases = new Map();
  // 模拟结构化克隆：写入与读取都返回副本，防止测试侧改引用影响「库」内数据
  const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

  const createStore = (dataMap) => ({
    get: (key) => {
      const request = {};
      setTimeout(() => {
        request.result = clone(dataMap.get(key));
        request.onsuccess?.();
      }, 0);
      return request;
    },
    put: (record) => {
      const request = {};
      setTimeout(() => {
        dataMap.set(record.id, clone(record));
        request.result = record.id;
        request.onsuccess?.();
      }, 0);
      return request;
    },
    delete: (key) => {
      const request = {};
      setTimeout(() => {
        dataMap.delete(key);
        request.onsuccess?.();
      }, 0);
      return request;
    },
  });

  const createDb = (entry) => ({
    objectStoreNames: { contains: (name) => entry.stores.has(name) },
    createObjectStore: (name) => {
      entry.stores.set(name, new Map());
      return { name };
    },
    transaction: (name) => {
      const tx = { oncomplete: null };
      setTimeout(() => tx.oncomplete?.(), 0);
      return { objectStore: () => createStore(entry.stores.get(name)) };
    },
    close: () => {
      entry.closed = true;
    },
  });

  return {
    // 便于断言数据落在了哪个库 / 仓库
    databases,
    open: (name) => {
      const request = {};
      setTimeout(() => {
        let entry = databases.get(name);
        const created = !entry;
        if (!entry) {
          entry = { stores: new Map(), closed: false };
          databases.set(name, entry);
        }
        request.result = createDb(entry);
        if (created) request.onupgradeneeded?.();
        request.onsuccess?.();
      }, 0);
      return request;
    },
  };
};
