/**
 * 列配置远端（接口）读写适配层 —— TablePro customStoreMode="api" 内置使用
 *
 * 目标：把「接口预取 + 落库」的样板代码收进组件，页面只需描述接口地址与字段，
 * 不必再手写 loadCustomMethod / customSaveMethod 两个包一层的方法。
 *
 * 默认约定：
 *   - 读取：GET { loadUrl }?id={tableId}&...params，响应兼容
 *     { storeData } / { data: { storeData } } / 直接返回 storeData 三种形态
 *   - 保存：POST { saveUrl }，请求体 { id, type, storeData }
 *   - 请求器默认复用项目 @/utils/request（带 baseURL / token / 错误提示），
 *     可通过 config.request 替换为自定义 { get, post, put }
 */

import { request as httpRequest } from "@/utils/request";

// vxe 列配置快照的常见键：任一存在即视为 storeData 本体
const SNAPSHOT_KEYS = ["sortData", "visibleData", "fixedData", "resizableData", "customData"];

const isSnapshot = (value) =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  SNAPSHOT_KEYS.some((key) => key in value);

// 响应归一化：三种常见包络 → storeData | null（无已存配置）
export const pickStoreData = (res) => {
  if (!res || typeof res !== "object") return null;
  if (isSnapshot(res.storeData)) return res.storeData;
  const inner = res.data && typeof res.data === "object" ? res.data : null;
  if (inner) {
    if (isSnapshot(inner.storeData)) return inner.storeData;
    if (isSnapshot(inner)) return inner;
  }
  return isSnapshot(res) ? res : null;
};

/**
 * 根据声明式配置生成内置读写方法
 * @param {Object} config customApiConfig
 * @param {string} config.loadUrl 读取地址（缺省则不预取）
 * @param {string} config.saveUrl 保存地址（缺省则不落库）
 * @param {string} [config.loadMethod='get'] 读取方法：get / post
 * @param {string} [config.saveMethod='post'] 保存方法：post / put
 * @param {Object} [config.params] 读取附加参数（与 id 合并）
 * @param {Object} [config.requestOptions] 透传给请求器的 options（如 headers）
 * @param {Function} [config.normalize] 自定义响应归一化 (res, { id }) => storeData | null
 * @param {Function} [config.serialize] 自定义保存请求体 ({ id, type, storeData }) => body
 * @param {Object} [config.request] 自定义请求器 { get, post, put }，默认 @/utils/request
 * @returns {{ load: Function|null, save: Function|null }}
 */
export const createApiStoreHandlers = (config) => {
  const {
    loadUrl,
    saveUrl,
    loadMethod = "get",
    saveMethod = "post",
    params,
    requestOptions,
    normalize,
    serialize,
    request = httpRequest,
  } = config || {};

  const load = loadUrl
    ? async ({ id } = {}) => {
        const query = { id, ...(params || {}) };
        const res =
          String(loadMethod).toLowerCase() === "post"
            ? await request.post(loadUrl, query, requestOptions)
            : await request.get(loadUrl, query, requestOptions);
        return normalize ? normalize(res, { id }) : pickStoreData(res);
      }
    : null;

  const save = saveUrl
    ? async ({ id, type, storeData }) => {
        const payload = serialize
          ? serialize({ id, type, storeData })
          : { id, type, storeData };
        return String(saveMethod).toLowerCase() === "put"
          ? request.put(saveUrl, payload, requestOptions)
          : request.post(saveUrl, payload, requestOptions);
      }
    : null;

  return { load, save };
};
