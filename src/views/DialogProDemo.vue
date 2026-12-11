<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Bell } from '@element-plus/icons-vue'
import DialogPro from '@/components/dialogPro/index.vue'

const basicVisible = ref(false)
const customVisible = ref(false)
const asyncVisible = ref(false)
const longVisible = ref(false)
const basicRef = ref()
const fullscreen = ref(false)
const footerAlign = ref('center')
const cancelText = ref('取消')
const confirmText = ref('确定')
const asyncLoading = ref(false)
const logs = ref([])

const asyncCancelProps = computed(() => ({ disabled: asyncLoading.value }))

const record = (message) => {
  const time = new Date().toLocaleTimeString()
  logs.value = [`${time}  ${message}`, ...logs.value].slice(0, 6)
}

const openBasic = () => {
  basicVisible.value = true
}

const confirmBasic = () => {
  record('confirm：默认确定按钮')
  basicVisible.value = false
  ElMessage.success('已确认')
}

const cancelBasic = () => {
  record('cancel：默认取消按钮（随后自动关闭）')
}

const changeFullscreen = (value) => {
  record(`fullscreen-change：${value ? '进入全屏' : '退出全屏'}`)
}

const confirmAsync = async () => {
  if (asyncLoading.value) return
  asyncLoading.value = true
  try {
    await new Promise((resolve) => setTimeout(resolve, 800))
    record('异步确认完成')
    asyncVisible.value = false
    ElMessage.success('异步操作完成')
  } finally {
    asyncLoading.value = false
  }
}
</script>

<template>
  <div class="dialog-demo">
    <el-card shadow="never">
      <template #header>
        <div class="dialog-demo__heading">
          <span>DialogPro 对话框</span>
          <el-tag size="small" type="info">基于 ElDialog</el-tag>
        </div>
      </template>

      <el-alert type="info" :closable="false" show-icon>
        <template #title>
          默认禁止点击遮罩关闭、开启拖拽与关闭时销毁内容；标题竖线、全屏切换及双按钮页脚开箱即用。
        </template>
      </el-alert>

      <section class="dialog-demo__section">
        <h3>默认能力与可配置页脚</h3>
        <el-form label-width="92px" class="dialog-demo__config">
          <el-form-item label="按钮位置">
            <el-radio-group v-model="footerAlign">
              <el-radio-button value="left">左对齐</el-radio-button>
              <el-radio-button value="center">居中</el-radio-button>
              <el-radio-button value="right">右对齐</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="按钮文案">
            <el-input v-model="cancelText" class="dialog-demo__text-input" />
            <el-input v-model="confirmText" class="dialog-demo__text-input" />
          </el-form-item>
          <el-form-item label="打开方式">
            <el-button type="primary" @click="openBasic">打开对话框</el-button>
            <el-button @click="basicRef?.open()">实例 open()</el-button>
            <el-button @click="basicRef?.toggleFullscreen()">实例切换全屏</el-button>
            <el-button @click="basicRef?.resetPosition()">重置拖拽位置</el-button>
          </el-form-item>
        </el-form>
        <p class="dialog-demo__state">当前 v-model:fullscreen：{{ fullscreen }}</p>
      </section>

      <section class="dialog-demo__section">
        <h3>扩展场景</h3>
        <el-button @click="customVisible = true">自定义 header / footer 插槽</el-button>
        <el-button :loading="asyncLoading" @click="asyncVisible = true">异步确认与 loading</el-button>
        <el-button @click="longVisible = true">长内容滚动</el-button>
      </section>

      <section class="dialog-demo__section">
        <h3>事件记录</h3>
        <el-empty v-if="!logs.length" description="暂无事件" :image-size="56" />
        <ol v-else class="dialog-demo__logs">
          <li v-for="item in logs" :key="item">{{ item }}</li>
        </ol>
      </section>
    </el-card>

    <DialogPro
      ref="basicRef"
      v-model="basicVisible"
      v-model:fullscreen="fullscreen"
      title="用户信息"
      width="560px"
      :cancel-text="cancelText"
      :confirm-text="confirmText"
      :footer-align="footerAlign"
      @confirm="confirmBasic"
      @cancel="cancelBasic"
      @fullscreen-change="changeFullscreen"
      @opened="record('opened：原生事件透传')"
    >
      <template #header-actions>
        <el-tag size="small" effect="plain">头部操作插槽</el-tag>
      </template>
      <el-form label-width="72px">
        <el-form-item label="姓名">
          <el-input placeholder="请输入姓名" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input type="textarea" :rows="4" placeholder="关闭后再次打开，输入内容会因 destroy-on-close 而重置" />
        </el-form-item>
      </el-form>
    </DialogPro>

    <DialogPro
      v-model="customVisible"
      width="520px"
      footer-align="right"
      :close-on-click-modal="true"
      :draggable="false"
      :destroy-on-close="false"
    >
      <template #header="{ titleId, titleClass }">
        <span :id="titleId" :class="titleClass">原生 header 插槽仍可使用</span>
      </template>
      <template #header-actions="{ fullscreen: isFullscreen }">
        <el-button text :icon="Bell" aria-label="消息" />
        <el-tag size="small">{{ isFullscreen ? '全屏中' : '窗口中' }}</el-tag>
      </template>
      <p>此示例显式覆盖默认配置：允许遮罩关闭、禁止拖拽、关闭时保留内容。</p>
      <p>页脚由插槽完全接管，并右对齐。</p>
      <template #footer="{ close }">
        <el-button size="small" type="primary" @click="close">自定义关闭按钮</el-button>
      </template>
    </DialogPro>

    <DialogPro
      v-model="asyncVisible"
      title="异步提交"
      width="480px"
      confirm-text="提交"
      :confirm-loading="asyncLoading"
      :cancel-button-props="asyncCancelProps"
      :show-fullscreen="false"
      @confirm="confirmAsync"
      @cancel="record('异步对话框取消')"
    >
      点击提交后确定按钮进入 loading，期间取消按钮禁用，完成后自动关闭。
    </DialogPro>

    <DialogPro
      v-model="longVisible"
      title="长内容：头部与页脚固定"
      width="560px"
      @confirm="longVisible = false"
    >
      <p v-for="n in 40" :key="n" class="dialog-demo__long-line">
        第 {{ n }} 行长内容。正文高度超出可视区时仅正文滚动，标题和底部按钮始终可见。
      </p>
    </DialogPro>
  </div>
</template>

<style scoped lang="scss">
.dialog-demo {
  max-width: 960px;
  margin: 0 auto;

  &__heading {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 600;
  }

  &__section {
    padding-top: 20px;

    h3 {
      margin: 0 0 14px;
      font-size: 15px;
      color: var(--el-text-color-primary);
    }
  }

  &__config {
    max-width: 760px;
  }

  &__text-input {
    width: 160px;
    margin-right: 12px;
  }

  &__state {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }

  &__logs {
    margin: 0;
    padding-left: 22px;
    color: var(--el-text-color-regular);
    line-height: 2;
    font-size: 13px;
  }

  &__long-line {
    margin: 0 0 18px;
    line-height: 1.8;
  }
}
</style>
