// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick, Transition } from 'vue'
import Search from '../../src/components/mdEditor/Search.vue'

const mountedWrappers = []
let scrollIntoViewSpy

const createTarget = (html) => {
  let element = document.createElement('div')
  element.className = 'md-editor-preview'
  element.innerHTML = html
  document.body.appendChild(element)
  const listeners = new Set()
  const target = {
    getPreviewElement: () => element,
    subscribePreviewRemount: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    target,
    get element() {
      return element
    },
    update(nextHtml) {
      element.innerHTML = nextHtml
      listeners.forEach((listener) => listener())
    },
    replace(nextHtml) {
      const previous = element
      element = document.createElement('div')
      element.className = 'md-editor-preview'
      element.innerHTML = nextHtml
      previous.replaceWith(element)
      listeners.forEach((listener) => listener())
      return previous
    },
    notify() {
      listeners.forEach((listener) => listener())
    },
  }
}

const mountSearch = (target, props = {}) => {
  const wrapper = mount(Search, {
    props: { target, visible: true, ...props },
    attachTo: document.body,
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

const search = async (wrapper, keyword, elapsed = 180) => {
  await wrapper.find('input').setValue(keyword)
  if (elapsed) await vi.advanceTimersByTimeAsync(elapsed)
  await nextTick()
}

const hits = (element) => Array.from(element.querySelectorAll('span.base-md-search-hit'))
const activeHits = (element) =>
  Array.from(element.querySelectorAll('span.base-md-search-hit--active'))

describe('MdEditorSearch 独立正文搜索', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    scrollIntoViewSpy = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewSpy,
    })
  })

  afterEach(() => {
    mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    document.body.innerHTML = ''
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('输入防抖 180ms，连续输入只执行最后一次搜索', async () => {
    const preview = createTarget('<p>Hello Hello</p>')
    const wrapper = mountSearch(preview.target)
    const input = wrapper.find('input')

    await input.setValue('H')
    await vi.advanceTimersByTimeAsync(100)
    await input.setValue('Hello')
    await vi.advanceTimersByTimeAsync(179)
    expect(hits(preview.element)).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(1)
    expect(hits(preview.element)).toHaveLength(2)
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest',
    })
  })

  it('忽略大小写、按完整短语搜索，base64 图片属性不参与', async () => {
    const preview = createTarget(
      '<p>Hello world，hello WORLD，helloworld</p>' +
        '<img alt="Hello world" src="data:image/png;base64,SGVsbG8gd29ybGQ=">',
    )
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'hello world')

    expect(hits(preview.element)).toHaveLength(2)
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')
    expect(preview.element.querySelector('img').getAttribute('src')).toContain('SGVsbG8')
  })

  it('跨 strong/em 的短语只计一次，活动态和导航按逻辑命中组切换', async () => {
    const preview = createTarget('<p>你好<strong>世</strong><em>界</em>；再次你好世界</p>')
    const wrapper = mountSearch(preview.target)
    await search(wrapper, '你好世界')

    expect(hits(preview.element)).toHaveLength(4)
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')
    expect(activeHits(preview.element)).toHaveLength(3)
    expect(activeHits(preview.element).map((el) => el.textContent).join('')).toBe('你好世界')

    const fragments = hits(preview.element)
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.find('.base-md-search__count').text()).toBe('2 / 2')
    expect(activeHits(preview.element)).toHaveLength(1)
    expect(activeHits(preview.element)[0]).toBe(fragments[3])
    expect(hits(preview.element)).toEqual(fragments)

    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')

    await wrapper.find('input').trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(wrapper.find('.base-md-search__count').text()).toBe('2 / 2')
  })

  it('上下按钮循环导航，Esc 关闭并保留业务原生 mark', async () => {
    const preview = createTarget('<p><mark>foo</mark> foo foo</p>')
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'foo')

    await wrapper.find('[aria-label="上一个搜索结果"]').trigger('click')
    expect(wrapper.find('.base-md-search__count').text()).toBe('3 / 3')
    await wrapper.find('[aria-label="下一个搜索结果"]').trigger('click')
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 3')

    await wrapper.find('input').trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(hits(preview.element)).toHaveLength(0)
    expect(preview.element.querySelector('mark')).not.toBeNull()
    expect(preview.element.textContent).toBe('foo foo foo')
    expect(wrapper.find('input').element.value).toBe('')
    expect(wrapper.find('.base-md-search').classes()).toContain('base-md-search--collapsed')
  })

  it('清空输入立即清除结果，组件卸载也会清理高亮', async () => {
    const preview = createTarget('<p>foo foo</p>')
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'foo')
    expect(hits(preview.element)).toHaveLength(2)

    await wrapper.find('input').setValue('')
    await nextTick()
    expect(hits(preview.element)).toHaveLength(0)

    await search(wrapper, 'foo')
    expect(hits(preview.element)).toHaveLength(2)
    wrapper.unmount()
    mountedWrappers.splice(mountedWrappers.indexOf(wrapper), 1)
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('排除代码行号、深层 KaTeX MathML 和显式忽略区域，可见正文正常命中', async () => {
    const preview = createTarget(
      '<p>可见 foo</p>' +
        '<div class="katex-mathml"><math><semantics><mi>foo</mi></semantics></math></div>' +
        '<span class="katex-html">foo</span>' +
        '<span rn-wrapper="">foo</span>' +
        '<span data-line-number="1">foo</span>' +
        '<div class="base-md-search-ignore"><span>foo</span></div>',
    )
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'foo')

    expect(hits(preview.element)).toHaveLength(2)
    expect(preview.element.querySelector('.katex-mathml').textContent).toBe('foo')
    expect(preview.element.querySelector('[rn-wrapper]').textContent).toBe('foo')
  })

  it('remount 后刷新新内容，替换预览根后使用新 DOM', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'foo')
    expect(hits(preview.element)).toHaveLength(1)

    preview.update('<p>foo foo</p>')
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(2)

    const oldRoot = preview.replace('<p>foo foo foo</p>')
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(3)
    expect(hits(oldRoot)).toHaveLength(0)
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 3')
  })

  it('target 切换会清理旧目标，旧目标后续通知不再触发搜索', async () => {
    const first = createTarget('<p>foo</p>')
    const second = createTarget('<p>foo foo</p>')
    const wrapper = mountSearch(first.target)
    await search(wrapper, 'foo')
    expect(hits(first.element)).toHaveLength(1)

    await wrapper.setProps({ target: second.target })
    expect(hits(first.element)).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(second.element)).toHaveLength(2)

    first.update('<p>foo foo foo</p>')
    await vi.advanceTimersByTimeAsync(360)
    expect(hits(second.element)).toHaveLength(2)
    expect(hits(first.element)).toHaveLength(0)
  })

  it('关闭态显示紧凑搜索按钮，点击展开，输入后才显示上下导航', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { visible: false })
    const root = wrapper.find('.base-md-search')
    expect(root.classes()).toContain('base-md-search--collapsed')
    expect(wrapper.find('[aria-label="上一个搜索结果"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="下一个搜索结果"]').exists()).toBe(false)

    await wrapper.find('.base-md-search__trigger').trigger('click')
    await flushPromises()
    expect(root.classes()).not.toContain('base-md-search--collapsed')
    expect(document.activeElement).toBe(wrapper.find('input').element)
    expect(wrapper.find('[aria-label="上一个搜索结果"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="下一个搜索结果"]').exists()).toBe(false)

    await wrapper.find('input').setValue('foo')
    expect(wrapper.find('[aria-label="上一个搜索结果"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="下一个搜索结果"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(1)

    await wrapper.find('[aria-label="关闭搜索"]').trigger('click')
    await nextTick()
    expect(root.classes()).toContain('base-md-search--collapsed')
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('支持初始 v-model、外部更新关键词及输入事件回抛', async () => {
    const preview = createTarget('<p>foo bar</p>')
    let wrapper
    wrapper = mountSearch(preview.target, {
      modelValue: 'foo',
      'onUpdate:modelValue': (value) => wrapper.setProps({ modelValue: value }),
    })
    await nextTick()
    expect(hits(preview.element)).toHaveLength(1)
    expect(hits(preview.element)[0].textContent).toBe('foo')

    await wrapper.find('input').setValue('bar')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['bar'])
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(1)
    expect(hits(preview.element)[0].textContent).toBe('bar')

    await wrapper.setProps({ modelValue: 'foo' })
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(1)
    expect(hits(preview.element)[0].textContent).toBe('foo')
  })

  it('实例方法支持打开、手动刷新、导航、聚焦选词和关闭', async () => {
    const preview = createTarget('<p>foo</p>')
    let wrapper
    wrapper = mountSearch(preview.target, {
      visible: false,
      modelValue: 'foo',
      'onUpdate:visible': (value) => wrapper.setProps({ visible: value }),
      'onUpdate:modelValue': (value) => wrapper.setProps({ modelValue: value }),
    })

    wrapper.vm.open()
    await flushPromises()
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([true])
    expect(document.activeElement).toBe(wrapper.find('input').element)
    expect(wrapper.find('input').element.selectionStart).toBe(0)
    expect(wrapper.find('input').element.selectionEnd).toBe(3)
    expect(hits(preview.element)).toHaveLength(1)

    // 不派发 remount，手动 refresh 也应读取最新 DOM
    preview.element.innerHTML = '<p>foo foo</p>'
    wrapper.vm.refresh()
    expect(hits(preview.element)).toHaveLength(2)
    wrapper.vm.next()
    await nextTick()
    expect(wrapper.find('.base-md-search__count').text()).toBe('2 / 2')
    wrapper.vm.prev()
    await nextTick()
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')

    wrapper.vm.close()
    await nextTick()
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
    expect(wrapper.find('input').element.value).toBe('')
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('支持自定义 debounce，纯空白关键词立即清空且导航安全无操作', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { debounce: 50 })
    const input = wrapper.find('input')

    await input.setValue('foo')
    await vi.advanceTimersByTimeAsync(49)
    expect(hits(preview.element)).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(hits(preview.element)).toHaveLength(1)

    scrollIntoViewSpy.mockClear()
    await input.setValue('   ')
    await nextTick()
    expect(hits(preview.element)).toHaveLength(0)
    expect(wrapper.find('.base-md-search__count').text()).toBe('0 / 0')
    expect(wrapper.find('[aria-label="上一个搜索结果"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="下一个搜索结果"]').attributes('disabled')).toBeDefined()

    wrapper.vm.next()
    wrapper.vm.prev()
    expect(scrollIntoViewSpy).not.toHaveBeenCalled()
  })

  it('target 为空或预览未挂载时不报错并保持空结果', async () => {
    const wrapper = mountSearch(null)
    await search(wrapper, 'foo')
    expect(wrapper.find('.base-md-search__count').text()).toBe('0 / 0')

    await wrapper.setProps({ target: { getPreviewElement: () => null } })
    await vi.advanceTimersByTimeAsync(180)
    expect(wrapper.find('.base-md-search__count').text()).toBe('0 / 0')
    expect(scrollIntoViewSpy).not.toHaveBeenCalled()
  })

  it('不注册页面快捷键，Ctrl+F 和 Cmd+F 均交还浏览器处理', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { visible: false })
    const createEvent = (modifier) =>
      new KeyboardEvent('keydown', {
        key: 'f',
        ...modifier,
        bubbles: true,
        cancelable: true,
      })
    const ctrlEvent = createEvent({ ctrlKey: true })
    const cmdEvent = createEvent({ metaKey: true })

    document.dispatchEvent(ctrlEvent)
    document.dispatchEvent(cmdEvent)
    await nextTick()
    expect(ctrlEvent.defaultPrevented).toBe(false)
    expect(cmdEvent.defaultPrevented).toBe(false)
    expect(wrapper.find('.base-md-search').classes()).toContain('base-md-search--collapsed')
  })

  it('连续空白查询可跨多个行内标签匹配并正确分组', async () => {
    const preview = createTarget(
      '<p>foo <strong> </strong><em>bar</em></p><p>foo bar</p>',
    )
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'foo   bar')

    expect(hits(preview.element)).toHaveLength(4)
    expect(wrapper.find('.base-md-search__count').text()).toBe('1 / 2')
    expect(activeHits(preview.element)).toHaveLength(3)
    expect(activeHits(preview.element).map((el) => el.textContent).join('')).toBe('foo  bar')
  })

  it('空关键词隐藏计数和导航，输入后显示，清空后再次隐藏', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target)
    const input = wrapper.find('input')
    const count = wrapper.find('.base-md-search__count')

    expect(count.isVisible()).toBe(false)
    expect(wrapper.find('.base-md-search__actions').exists()).toBe(false)

    await input.setValue('foo')
    expect(count.isVisible()).toBe(true)
    expect(wrapper.find('.base-md-search__actions').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(180)
    expect(hits(preview.element)).toHaveLength(1)

    await input.setValue('')
    await nextTick()
    expect(count.isVisible()).toBe(false)
    expect(wrapper.find('.base-md-search__actions').exists()).toBe(false)
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('非空无结果时仍显示导航但保持禁用，键盘导航不会滚动', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target)
    await search(wrapper, 'missing')
    scrollIntoViewSpy.mockClear()

    const previous = wrapper.find('[aria-label="上一个搜索结果"]')
    const nextButton = wrapper.find('[aria-label="下一个搜索结果"]')
    expect(previous.isVisible()).toBe(true)
    expect(nextButton.isVisible()).toBe(true)
    expect(previous.attributes('disabled')).toBeDefined()
    expect(nextButton.attributes('disabled')).toBeDefined()
    expect(wrapper.find('.base-md-search__count').text()).toBe('0 / 0')

    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await wrapper.find('input').trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(wrapper.find('.base-md-search__count').text()).toBe('0 / 0')
    expect(scrollIntoViewSpy).not.toHaveBeenCalled()
  })

  it('待搜索时关闭会取消防抖，延迟到期后也不会产生高亮', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target)
    await wrapper.find('input').setValue('foo')
    await wrapper.find('[aria-label="关闭搜索"]').trigger('click')
    await nextTick()

    await vi.advanceTimersByTimeAsync(1000)
    expect(hits(preview.element)).toHaveLength(0)
    expect(wrapper.find('input').element.value).toBe('')
    expect(wrapper.find('.base-md-search').classes()).toContain('base-md-search--collapsed')
    expect(wrapper.find('.base-md-search__actions').exists()).toBe(false)
  })

  it('父级控制 visible 收起时清理，重新展开后保持空白初始状态', async () => {
    const preview = createTarget('<p>foo</p>')
    let wrapper
    wrapper = mountSearch(preview.target, {
      visible: true,
      modelValue: 'foo',
      'onUpdate:visible': (value) => wrapper.setProps({ visible: value }),
      'onUpdate:modelValue': (value) => wrapper.setProps({ modelValue: value }),
    })
    await nextTick()
    expect(hits(preview.element)).toHaveLength(1)

    await wrapper.setProps({ visible: false })
    await flushPromises()
    expect(wrapper.find('.base-md-search').classes()).toContain('base-md-search--collapsed')
    expect(wrapper.find('input').element.value).toBe('')
    expect(hits(preview.element)).toHaveLength(0)

    await wrapper.setProps({ visible: true })
    await flushPromises()
    expect(wrapper.find('.base-md-search').classes()).not.toContain('base-md-search--collapsed')
    expect(wrapper.find('.base-md-search__count').isVisible()).toBe(false)
    expect(wrapper.find('.base-md-search__actions').exists()).toBe(false)
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('默认向左展开，可通过 expandDirection 切换为向右展开', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { visible: false })
    const root = wrapper.find('.base-md-search')
    expect(root.classes()).toContain('base-md-search--expand-left')

    await wrapper.setProps({ expandDirection: 'right' })
    expect(root.classes()).toContain('base-md-search--expand-right')
    expect(root.classes()).not.toContain('base-md-search--expand-left')
  })

  it('展开和关闭动画期间保留触发按钮占位，关闭图标始终属于唯一面板', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { visible: false })
    const trigger = wrapper.find('.base-md-search__trigger')
    expect(trigger.attributes('aria-hidden')).toBe('false')
    expect(trigger.attributes('tabindex')).toBe('0')

    await trigger.trigger('click')
    await flushPromises()
    const panel = wrapper.find('.base-md-search__panel')
    const closeButton = wrapper.find('[aria-label="关闭搜索"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.attributes('aria-hidden')).toBe('true')
    expect(trigger.attributes('tabindex')).toBe('-1')
    expect(closeButton.element.parentElement).toBe(panel.element)

    await closeButton.trigger('click')
    await vi.advanceTimersByTimeAsync(90)
    expect(wrapper.findAll('.base-md-search__panel')).toHaveLength(1)
    expect(closeButton.element.parentElement).toBe(panel.element)

    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.find('.base-md-search').classes()).toContain('base-md-search--collapsed')
    expect(trigger.attributes('aria-hidden')).toBe('false')
    expect(trigger.attributes('tabindex')).toBe('0')
  })

  it('expandDirection 仅接受 left/right，快速反复切换不会复制面板或丢失方向', async () => {
    expect(Search.props.expandDirection.validator('left')).toBe(true)
    expect(Search.props.expandDirection.validator('right')).toBe(true)
    expect(Search.props.expandDirection.validator('top')).toBe(false)

    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, {
      visible: false,
      expandDirection: 'right',
    })
    const root = wrapper.find('.base-md-search')

    for (let index = 0; index < 3; index += 1) {
      await wrapper.find('.base-md-search__trigger').trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.base-md-search__panel')).toHaveLength(1)
      await wrapper.find('[aria-label="关闭搜索"]').trigger('click')
      await vi.advanceTimersByTimeAsync(200)
    }

    expect(wrapper.findAll('.base-md-search__trigger')).toHaveLength(1)
    expect(wrapper.findAll('.base-md-search__panel')).toHaveLength(1)
    expect(root.classes()).toContain('base-md-search--collapsed')
    expect(root.classes()).toContain('base-md-search--expand-right')
    expect(hits(preview.element)).toHaveLength(0)
  })

  it('搜索面板和条件导航均声明对应过渡', async () => {
    const preview = createTarget('<p>foo</p>')
    const wrapper = mountSearch(preview.target, { visible: false })
    const transitionNames = wrapper
      .findAllComponents(Transition)
      .map((transition) => transition.props('name'))

    expect(transitionNames.filter((name) => name === 'base-md-search-switch')).toHaveLength(1)
    expect(transitionNames).toContain('base-md-search-actions')

    await wrapper.find('.base-md-search__trigger').trigger('click')
    await flushPromises()
    expect(wrapper.find('.base-md-search__panel').isVisible()).toBe(true)
    expect(wrapper.find('.base-md-search__trigger').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.base-md-search__trigger').attributes('tabindex')).toBe('-1')
  })
})
