// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import { ElButton, ElDialog } from 'element-plus'
import DialogPro from '../../src/components/dialogPro/index.vue'

const wrappers = []

const mountDialog = async ({ props = {}, slots = {}, attrs = {} } = {}) => {
  const wrapper = mount(DialogPro, {
    props: { modelValue: true, title: '测试标题', ...props },
    slots,
    attrs,
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

const getDialog = (wrapper) => wrapper.findComponent(ElDialog)
const getFooterButtons = (wrapper) =>
  wrapper.find('.dialog-pro__footer').findAllComponents(ElButton)

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('DialogPro', () => {
  it('应用要求的默认值并保留标题竖线与默认页脚', async () => {
    const wrapper = await mountDialog()
    const dialog = getDialog(wrapper)
    const buttons = getFooterButtons(wrapper)

    expect(dialog.props('closeOnClickModal')).toBe(false)
    expect(dialog.props('draggable')).toBe(true)
    expect(dialog.props('destroyOnClose')).toBe(true)
    expect(wrapper.find('.dialog-pro__title-bar').exists()).toBe(true)
    const title = wrapper.find('.el-dialog__title')
    expect(title.text()).toBe('测试标题')
    expect(title.element.tagName).toBe('H2')
    expect(title.attributes('role')).toBeUndefined()
    expect(title.attributes('aria-level')).toBeUndefined()
    expect(buttons).toHaveLength(2)
    expect(buttons.map((button) => button.text())).toEqual(['取消', '确定'])
    expect(buttons.every((button) => button.props('size') === 'small')).toBe(true)
    expect(buttons[1].props('type')).toBe('primary')
    expect(wrapper.find('.dialog-pro__footer--center').exists()).toBe(true)
  })

  it('根据 headerAriaLevel 渲染对应级别的语义化标题', async () => {
    const wrapper = await mountDialog({ props: { headerAriaLevel: '4' } })

    expect(wrapper.find('.el-dialog__title').element.tagName).toBe('H4')
    await wrapper.setProps({ headerAriaLevel: '8' })
    expect(wrapper.find('.el-dialog__title').element.tagName).toBe('H6')
  })

  it('允许覆盖默认值并透传原生物理属性与普通 attrs', async () => {
    const beforeClose = vi.fn()
    const wrapper = await mountDialog({
      props: {
        closeOnClickModal: true,
        draggable: false,
        destroyOnClose: false,
        width: 640,
        alignCenter: true,
        modal: false,
        beforeClose,
      },
      attrs: {
        class: 'business-dialog',
        'data-trace-id': 'dialog-1',
      },
    })
    const dialog = getDialog(wrapper)

    expect(dialog.props('closeOnClickModal')).toBe(true)
    expect(dialog.props('draggable')).toBe(false)
    expect(dialog.props('destroyOnClose')).toBe(false)
    expect(dialog.props('width')).toBe(640)
    expect(dialog.props('alignCenter')).toBe(true)
    expect(dialog.props('modal')).toBe(false)
    expect(dialog.props('beforeClose')).toBe(beforeClose)
    expect(wrapper.find('.el-dialog').classes()).toContain('business-dialog')
    expect(wrapper.find('.el-dialog').attributes('data-trace-id')).toBe('dialog-1')
  })

  it('转发 ElDialog 的全部原生事件', async () => {
    const wrapper = await mountDialog()
    const dialog = getDialog(wrapper)
    const events = ['open', 'opened', 'close', 'closed', 'openAutoFocus', 'closeAutoFocus']
    const initialCounts = events.map((name) => wrapper.emitted(name)?.length || 0)

    events.forEach((name) => dialog.vm.$emit(name))
    dialog.vm.$emit('update:modelValue', false)

    events.forEach((name, index) => {
      expect(wrapper.emitted(name)).toHaveLength(initialCounts[index] + 1)
    })
    expect(wrapper.emitted('update:modelValue')).toContainEqual([false])
  })

  it('保留 default/header/footer 插槽，自定义页脚完全替换默认按钮', async () => {
    const wrapper = await mountDialog({
      slots: {
        default: '<div class="business-body">正文</div>',
        header: '<span class="business-header">自定义标题</span>',
        footer: '<button class="business-footer">自定义页脚</button>',
        'header-actions': '<span class="business-action">头部操作</span>',
      },
    })

    expect(wrapper.find('.business-body').text()).toBe('正文')
    expect(wrapper.find('.business-header').text()).toBe('自定义标题')
    expect(wrapper.find('.business-action').text()).toBe('头部操作')
    expect(wrapper.find('.business-footer').exists()).toBe(true)
    expect(getFooterButtons(wrapper)).toHaveLength(0)
    expect(wrapper.find('.el-dialog__footer').exists()).toBe(true)
  })

  it('header 插槽收到原生 close/titleId/titleClass 参数', async () => {
    const wrapper = await mountDialog({
      slots: {
        header: ({ close, titleId, titleClass }) =>
          h(
            'button',
            { id: titleId, class: ['custom-heading', titleClass], onClick: close },
            '关闭',
          ),
      },
    })

    const heading = wrapper.find('.custom-heading')
    expect(heading.attributes('id')).toBeTruthy()
    expect(heading.classes()).toContain('el-dialog__title')
    await heading.trigger('click')
    await flushPromises()
    expect(wrapper.vm.visible).toBe(false)
  })

  it('与原生一致，title 插槽优先于 header 插槽', async () => {
    const wrapper = await mountDialog({
      slots: {
        title: '<span class="legacy-title">title 插槽</span>',
        header: '<span class="new-header">header 插槽</span>',
      },
    })

    expect(wrapper.find('.legacy-title').exists()).toBe(true)
    expect(wrapper.find('.new-header').exists()).toBe(false)
  })

  it('头部操作插槽、全屏按钮、原生关闭按钮按从左到右排列', async () => {
    const wrapper = await mountDialog({
      slots: { 'header-actions': '<span class="extra-action">操作</span>' },
    })
    const action = wrapper.find('.extra-action').element
    const fullscreen = wrapper.find('.dialog-pro__icon-button').element
    const close = wrapper.find('.el-dialog__headerbtn').element

    expect(action.compareDocumentPosition(fullscreen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(fullscreen.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('全屏按钮同步原生 fullscreen，并派发扩展事件', async () => {
    const wrapper = await mountDialog()
    const button = wrapper.find('.dialog-pro__icon-button')
    expect(button.find('.vxe-icon-fullscreen').exists()).toBe(true)

    await button.trigger('click')
    expect(getDialog(wrapper).props('fullscreen')).toBe(true)
    expect(wrapper.emitted('update:fullscreen')).toEqual([[true]])
    expect(wrapper.emitted('fullscreen-change')).toEqual([[true]])
    expect(button.attributes('aria-label')).toBe('退出全屏')
    expect(button.attributes('aria-pressed')).toBe('true')
    expect(button.find('.vxe-icon-minimize').exists()).toBe(true)
    expect(button.find('.vxe-icon-fullscreen').exists()).toBe(false)

    await button.trigger('click')
    expect(getDialog(wrapper).props('fullscreen')).toBe(false)
    expect(wrapper.emitted('update:fullscreen')?.at(-1)).toEqual([false])
  })

  it('外部 fullscreen 属性可控制状态且支持隐藏切换按钮', async () => {
    const wrapper = await mountDialog({ props: { fullscreen: true } })
    expect(getDialog(wrapper).props('fullscreen')).toBe(true)

    await wrapper.setProps({ fullscreen: false })
    expect(getDialog(wrapper).props('fullscreen')).toBe(false)
    expect(wrapper.emitted('update:fullscreen')).toBeUndefined()

    await wrapper.setProps({ showFullscreen: false })
    expect(wrapper.find('.dialog-pro__icon-button').exists()).toBe(false)
  })

  it('取消按钮先派发 cancel，再走原生关闭链路', async () => {
    const wrapper = await mountDialog()
    const [cancel, confirm] = getFooterButtons(wrapper)

    await confirm.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await cancel.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.vm.visible).toBe(false)
  })

  it('取消操作遵守 beforeClose，不绕过原生拦截', async () => {
    const beforeClose = vi.fn()
    const wrapper = await mountDialog({ props: { beforeClose } })

    await getFooterButtons(wrapper)[0].trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(beforeClose).toHaveBeenCalledOnce()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    beforeClose.mock.calls[0][0]()
    await flushPromises()
    expect(wrapper.vm.visible).toBe(false)
  })

  it('支持自定义按钮文案、位置、按钮属性和确认 loading', async () => {
    const wrapper = await mountDialog({
      props: {
        cancelText: '返回',
        confirmText: '保存',
        footerAlign: 'right',
        confirmLoading: true,
        cancelButtonProps: { size: 'large', type: 'danger' },
        confirmButtonProps: { size: 'default', plain: true },
      },
    })
    const [cancel, confirm] = getFooterButtons(wrapper)

    expect(cancel.text()).toBe('返回')
    expect(confirm.text()).toBe('保存')
    expect(cancel.props('size')).toBe('large')
    expect(cancel.props('type')).toBe('danger')
    expect(confirm.props('size')).toBe('default')
    expect(confirm.props('plain')).toBe(true)
    expect(confirm.props('loading')).toBe(true)
    expect(wrapper.find('.dialog-pro__footer--right').exists()).toBe(true)
  })

  it('showFooter=false 时不渲染页脚', async () => {
    const wrapper = await mountDialog({ props: { showFooter: false } })
    expect(wrapper.find('.el-dialog__footer').exists()).toBe(false)
  })

  it('暴露原生与扩展实例方法和只读状态', async () => {
    const wrapper = await mountDialog()
    const dialogElement = wrapper.find('.el-dialog').element

    expect(wrapper.vm.visible).toBe(true)
    expect(wrapper.vm.fullscreen).toBe(false)
    expect(wrapper.vm.dialogContentRef).toBeTruthy()
    dialogElement.style.transform = 'translate(12px, 8px)'
    wrapper.vm.resetPosition()
    expect(dialogElement.style.transform).toBe('')

    await wrapper.vm.setFullscreen(true)
    expect(wrapper.vm.fullscreen).toBe(true)
    expect(getDialog(wrapper).props('fullscreen')).toBe(true)

    wrapper.vm.open()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([true])
    wrapper.vm.close()
    await flushPromises()
    expect(wrapper.vm.visible).toBe(false)
  })

  it('modelValue 与原生 visible 暴露状态保持同步', async () => {
    const wrapper = await mountDialog({ props: { modelValue: false } })
    expect(wrapper.vm.visible).toBe(false)

    await wrapper.setProps({ modelValue: true })
    await flushPromises()
    expect(wrapper.vm.visible).toBe(true)
    await wrapper.setProps({ modelValue: false })
    await nextTick()
    expect(wrapper.vm.visible).toBe(false)
  })
})
