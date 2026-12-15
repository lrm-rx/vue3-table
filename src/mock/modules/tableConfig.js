// 列个性化配置接口（TablePro customStoreMode="api" 示例）
// 内存存储：开发服务器进程内有效，刷新页面仍保留，重启 dev server 后清空
const configStore = new Map()

export default [
  {
    url: '/mock-api/table/column-config',
    method: 'get',
    // 模拟接口延迟：便于观察组件预取骨架屏
    timeout: 800,
    response: ({ query }) => {
      const id = query?.id
      const record = configStore.get(id)
      return {
        code: 200,
        message: 'ok',
        data: { storeData: record?.storeData || null, savedAt: record?.savedAt || null },
      }
    },
  },
  {
    url: '/mock-api/table/column-config',
    method: 'post',
    response: ({ body }) => {
      const { id, type, storeData } = body || {}
      if (!id) {
        return { code: 400, message: '缺少 tableId', data: null }
      }
      configStore.set(id, { id, type, storeData, savedAt: Date.now() })
      return { code: 200, message: '保存成功', data: { id } }
    },
  },
]
