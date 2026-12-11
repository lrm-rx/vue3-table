// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElButton } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import DialogPro from '../../src/components/dialogPro/index.vue'
import DialogProDemo from '../../src/views/DialogProDemo.vue'

const wrappers = []

const mountDemo = async () => {
  const wrapper = mount(DialogProDemo, {
    attachTo: document.body,
    global: {
      plugins: [[ElementPlus, { locale: zhCn }]],
      components: { ...ElementPlusIconsVue },
    },
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

const findButton = (wrapper, text) => {
  const button = wrapper.findAllComponents(ElButton).find((item) => item.text() === text)
  expect(button, `未找到按钮：${text}`).toBeTruthy()
  return button
}

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('DialogProDemo', () => {
  it('默认对话框可通过页面按钮打开、切换全屏并确认关闭', async () => {
    const wrapper = await mountDemo()
    const dialogs = wrapper.findAllComponents(DialogPro)

    await findButton(wrapper, '打开对话框').trigger('click')
    await flushPromises()
    expect(dialogs[0].props('modelValue')).toBe(true)
    expect(wrapper.find('.el-dialog__title').text()).toBe('用户信息')
    expect(wrapper.find('.dialog-pro__title-bar').exists()).toBe(true)

    await wrapper.find('.dialog-pro__icon-button').trigger('click')
    expect(dialogs[0].props('fullscreen')).toBe(true)
    expect(wrapper.text()).toContain('当前 v-model:fullscreen：true')

    const confirm = wrapper
      .find('.dialog-pro__footer')
      .findAllComponents(ElButton)
      .find((button) => button.text() === '确定')
    await confirm.trigger('click')
    await flushPromises()
    expect(dialogs[0].props('modelValue')).toBe(false)
    expect(wrapper.text()).toContain('confirm：默认确定按钮')
  })

  it('自定义 header/footer 插槽在演示页中正常工作', async () => {
    const wrapper = await mountDemo()
    const customDialog = wrapper.findAllComponents(DialogPro)[1]

    await findButton(wrapper, '自定义 header / footer 插槽').trigger('click')
    await flushPromises()
    expect(customDialog.props('modelValue')).toBe(true)
    expect(wrapper.find('.el-dialog__title').text()).toBe('原生 header 插槽仍可使用')
    expect(wrapper.find('.dialog-pro__footer').text()).toBe('自定义关闭按钮')

    await findButton(wrapper, '自定义关闭按钮').trigger('click')
    await flushPromises()
    expect(customDialog.vm.visible).toBe(false)
  })

  it('异步确认期间展示 loading 并禁用取消，完成后关闭', async () => {
    const wrapper = await mountDemo()
    const asyncDialog = wrapper.findAllComponents(DialogPro)[2]

    await findButton(wrapper, '异步确认与 loading').trigger('click')
    await flushPromises()
    vi.useFakeTimers()
    await findButton(wrapper, '提交').trigger('click')

    const cancel = wrapper
      .find('.dialog-pro__footer')
      .findAllComponents(ElButton)
      .find((button) => button.text() === '取消')
    const confirm = wrapper
      .find('.dialog-pro__footer')
      .findAllComponents(ElButton)
      .find((button) => button.text() === '提交')
    expect(confirm.props('loading')).toBe(true)
    expect(cancel.props('disabled')).toBe(true)

    await vi.advanceTimersByTimeAsync(800)
    await flushPromises()
    expect(asyncDialog.props('modelValue')).toBe(false)
    expect(wrapper.text()).toContain('异步确认完成')
  })
})
