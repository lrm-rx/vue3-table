// vxe-pc-ui 与 vxe-table 按需引入注册
// 统一在此文件管理，便于 main.js 维护

// VxeUI 是 @vxe-ui/core 的全局单例（vxe-pc-ui 只是再导出同一个实例），
// vxe-table 内部也从这个包取 VxeUI，这里直接从 core 引入以体现其归属
import { VxeUI } from '@vxe-ui/core'

// vxe-pc-ui：仅注册 vxe-table 内部通过 VxeUI.getComponent 取用的必需组件
// - VxeButton：vxe-toolbar 与列设置面板（panel.js）的按钮全部由它渲染
// - VxeTooltip：表格 showOverflow="tooltip" 与校验浮层的提示
// 未注册（本项目未启用，保持与精简前一致的行为）：
// - 导入 / 导出面板：VxeModal、VxeSelect、VxeInput、VxeCheckbox
// - customConfig.mode 改为 'modal' / 'drawer'：VxeModal / VxeDrawer
// - 列设置面板的列宽 / 固定 / 对齐：VxeNumberInput、VxeRadioGroup
// 后续若要启用上述能力，必须同时做两件事：
// 1) 在 setupVxeUI 中 app.use 对应组件；
// 2) 补引对应样式
//    vxe-pc-ui/lib/{modal,drawer,select,input,checkbox,number-input,radio-group}/style/style.css
// 否则 vxe 会打印 vxe.error.reqComp，且对应 UI 不会渲染
import { VxeButton, VxeTooltip } from 'vxe-pc-ui'

// vxe-pc-ui 样式按需引入（不再全量引入 lib/style.css，约 422KB）
// 主题变量必须保留：VxeUI 初始化时会执行 setTheme()，在 <html> 上设置
// data-vxe-ui-theme="light"，因此这里引入 theme/light.scss（其内部已 @use theme/base.scss
// 提供 :root 基础变量），否则组件样式中的 var(--vxe-ui-*) 会全部失效
import 'vxe-pc-ui/styles/base.scss'
import 'vxe-pc-ui/styles/theme/light.scss'
// 图标字体必须保留：vxe-table 自身样式不含任何 vxe-icon-* 定义，
// 表格排序/勾选/漏斗、工具栏与对话框图标全部来自这份 css
import 'vxe-pc-ui/lib/icon/style/style.css'
// 仅引入已注册组件对应的样式
import 'vxe-pc-ui/lib/button/style/style.css'
import 'vxe-pc-ui/lib/tooltip/style/style.css'

// vxe-table：只注册 VxeGrid 即可
// vxe-grid 内部直接 import 了 table 与 toolbar 组件（grid/src/grid.js），且各组件模块
// 加载时会自行调用 VxeUI.component 注册到内部组件表，不依赖 app.use；
// 项目模板也只使用 <vxe-grid>，未使用 <vxe-table> / <vxe-column> / <vxe-toolbar> 标签
import { VxeGrid } from 'vxe-table'
import 'vxe-table/lib/style.css'

export function setupVxeUI(app) {
  // 全局 zIndex 基数：vxe 浮层（校验提示/下拉/弹窗等）zIndex 取自 dom-zindex
  // 计数器（默认基数 999，tooltip ~1012），低于 element-plus 弹层（初始 2000+
  // 递增）—— 与 el-dialog 混用时 vxe 校验浮层会被遮罩遮挡；基数提升至 3000
  // 保证 vxe 浮层始终浮在 element-plus 弹层之上
  VxeUI.setConfig({ zIndex: 3000 })

  // 注册 vxe-pc-ui 必需组件（按需）
  app.use(VxeButton)
  app.use(VxeTooltip)

  // 注册 vxe-table 组件（按需）
  app.use(VxeGrid)
}
