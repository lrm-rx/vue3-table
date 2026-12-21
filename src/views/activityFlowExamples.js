// 静态示例：覆盖同列交错、跨层长边、分支汇合、手动坐标、窄容器 wrap 等典型布局
export const layoutExamples = [
  {
    id: "staggered",
    title: "同列交错（复现草图）",
    description: "宣传推广与现场执行用 column / row 固定在同一列上下堆叠，形成纵横交错的模块分布。",
    groups: [
      { id: "ex1-start", items: [{ id: "ex1-s1", label: "发起申请", value: 100 }] },
      {
        id: "ex1-plan",
        title: "策划准备",
        items: [
          { id: "ex1-p1", label: "方案评审", value: "completed" },
          { id: "ex1-p2", label: "预算申请", value: "processing" },
          { id: "ex1-p3", label: "物料准备", value: 65 },
          { id: "ex1-p4", label: "人员排班", value: "unsubmitted", muted: true, mutedColor: "#d9e1ec" },
        ],
      },
      {
        id: "ex1-promo",
        title: "宣传推广",
        column: 2,
        row: 0,
        items: [
          {
            id: "ex1-pr1",
            label: "线上投放",
            value: 23,
            tooltip: "当前进行：23%\n渠道：公众号 / 短视频\n负责人：李四",
          },
          { id: "ex1-pr2", label: "线下海报", value: "submitted" },
        ],
      },
      {
        id: "ex1-exec",
        title: "现场执行",
        column: 2,
        row: 1,
        items: [
          { id: "ex1-e1", label: "签到核销", value: "processing" },
          { id: "ex1-e2", label: "现场记录", value: 0 },
        ],
      },
      {
        id: "ex1-summary",
        title: "复盘归档",
        column: 3,
        items: [
          { id: "ex1-m1", label: "数据汇总", value: "unsubmitted" },
          { id: "ex1-m2", label: "经验沉淀", value: "unsubmitted" },
        ],
      },
    ],
    links: [
      { source: "ex1-start", target: "ex1-plan" },
      { source: "ex1-plan", target: "ex1-promo" },
      { source: "ex1-plan", target: "ex1-exec" },
      { source: "ex1-promo", target: "ex1-exec" },
      { source: "ex1-exec", target: "ex1-summary" },
    ],
  },
  {
    id: "long-edge",
    title: "跨层长边绕行",
    description: "“发起申请”跳过中间两列直达“审批发布”，长边自动从中间列上方或下方绕行，不穿过分组。",
    groups: [
      { id: "ex2-start", items: [{ id: "ex2-s1", label: "发起申请", value: 100 }] },
      {
        id: "ex2-check",
        title: "资格校验",
        items: [
          { id: "ex2-c1", label: "材料初审", value: "completed" },
          { id: "ex2-c2", label: "资质核验", value: 80 },
        ],
      },
      {
        id: "ex2-review",
        title: "部门评审",
        items: [
          { id: "ex2-r1", label: "主管评审", value: "completed" },
          { id: "ex2-r2", label: "财务评审", value: "processing" },
        ],
      },
      {
        id: "ex2-approve",
        title: "审批发布",
        items: [
          { id: "ex2-a1", label: "领导审批", value: "unsubmitted" },
          { id: "ex2-a2", label: "结果公示", value: "unsubmitted" },
          { id: "ex2-a3", label: "通知发放", value: "unsubmitted" },
        ],
      },
      { id: "ex2-done", title: "完成归档", items: [{ id: "ex2-d1", label: "归档", value: "unsubmitted" }] },
    ],
    links: [
      { source: "ex2-start", target: "ex2-check" },
      { source: "ex2-start", target: "ex2-review" },
      { source: "ex2-check", target: "ex2-approve" },
      { source: "ex2-review", target: "ex2-approve" },
      { source: "ex2-start", target: "ex2-approve", dashed: true, color: "#e6a23c" },
      { source: "ex2-approve", target: "ex2-done" },
    ],
  },
  {
    id: "merge",
    title: "多分支并行 / 汇合",
    description: "同一节点分发到三条并行分支，再汇合到复盘节点，全部分支保持直角连线。",
    groups: [
      { id: "ex3-start", title: "活动立项", items: [{ id: "ex3-s1", label: "立项审批", value: "completed" }] },
      {
        id: "ex3-a",
        title: "宣传组",
        items: [
          { id: "ex3-a1", label: "文案策划", value: "completed" },
          { id: "ex3-a2", label: "渠道投放", value: 45 },
        ],
      },
      {
        id: "ex3-b",
        title: "物料组",
        items: [
          { id: "ex3-b1", label: "设计打样", value: 70 },
          { id: "ex3-b2", label: "批量制作", value: "unsubmitted" },
        ],
      },
      {
        id: "ex3-c",
        title: "场务组",
        items: [
          { id: "ex3-c1", label: "场地确认", value: "completed" },
          { id: "ex3-c2", label: "设备调试", value: "processing" },
        ],
      },
      {
        id: "ex3-merge",
        title: "复盘归档",
        items: [
          { id: "ex3-m1", label: "数据复盘", value: "unsubmitted" },
          { id: "ex3-m2", label: "资料归档", value: "unsubmitted" },
        ],
      },
    ],
    links: [
      { source: "ex3-start", target: "ex3-a" },
      { source: "ex3-start", target: "ex3-b" },
      { source: "ex3-start", target: "ex3-c" },
      { source: "ex3-a", target: "ex3-merge" },
      { source: "ex3-b", target: "ex3-merge" },
      { source: "ex3-c", target: "ex3-merge" },
    ],
  },
  {
    id: "manual",
    title: "手动坐标 + 自定义尺寸",
    description: "通过 x / y / width / height 手动摆放分组，适合非规则排版；连线锚点依旧自动计算。",
    groups: [
      {
        id: "ex4-a",
        title: "需求收集",
        x: 40,
        y: 80,
        width: 220,
        height: 120,
        items: [{ id: "ex4-a1", label: "需求调研", value: "completed" }],
      },
      {
        id: "ex4-b",
        title: "方案设计",
        x: 360,
        y: 40,
        width: 260,
        height: 150,
        items: [
          { id: "ex4-b1", label: "视觉设计", value: 60 },
          { id: "ex4-b2", label: "交互评审", value: "processing" },
        ],
      },
      {
        id: "ex4-c",
        title: "资源准备",
        x: 360,
        y: 240,
        width: 260,
        height: 130,
        items: [
          { id: "ex4-c1", label: "预算确认", value: "completed" },
          { id: "ex4-c2", label: "供应商对接", value: "unsubmitted" },
        ],
      },
      {
        id: "ex4-d",
        title: "上线交付",
        x: 720,
        y: 140,
        width: 220,
        height: 160,
        items: [
          { id: "ex4-d1", label: "灰度发布", value: 30 },
          { id: "ex4-d2", label: "全量上线", value: "unsubmitted" },
        ],
      },
    ],
    links: [
      { source: "ex4-a", target: "ex4-b" },
      { source: "ex4-a", target: "ex4-c" },
      { source: "ex4-b", target: "ex4-d" },
      { source: "ex4-c", target: "ex4-d" },
    ],
  },
  {
    id: "wrap",
    title: "窄容器 wrap 纵向降级",
    description: "容器仅 460px（小于 640px 断点）时自动纵向堆叠，连线转为纵向直角。",
    narrow: true,
    fit: "wrap",
    groups: [
      { id: "ex5-a", title: "需求评审", items: [{ id: "ex5-a1", label: "需求确认", value: "completed" }] },
      {
        id: "ex5-b",
        title: "开发联调",
        items: [
          { id: "ex5-b1", label: "接口开发", value: 75 },
          { id: "ex5-b2", label: "联调验证", value: "processing" },
        ],
      },
      {
        id: "ex5-c",
        title: "上线验收",
        items: [
          { id: "ex5-c1", label: "验收测试", value: "unsubmitted" },
          { id: "ex5-c2", label: "正式上线", value: "unsubmitted" },
        ],
      },
    ],
    links: [
      { source: "ex5-a", target: "ex5-b" },
      { source: "ex5-b", target: "ex5-c" },
    ],
  },
  {
    id: "custom-bg",
    title: "条目自定义背景",
    description: "item.backgroundColor 优先级最高：覆盖默认底色、muted 灰底与 mutedColor，支持任意 CSS 背景值（含渐变）；大模块边框统一配色，不随激活态变化。",
    groups: [
      {
        id: "ex6-start",
        title: "默认底色",
        items: [
          { id: "ex6-s1", label: "默认白底", value: "completed" },
          { id: "ex6-s2", label: "灰底（muted）", value: "unsubmitted", muted: true, mutedColor: "#d9e1ec" },
        ],
      },
      {
        id: "ex6-custom",
        title: "自定义背景",
        items: [
          { id: "ex6-c1", label: "浅蓝底", value: 100, backgroundColor: "#e8f3ff" },
          { id: "ex6-c2", label: "浅橙底", value: 45, backgroundColor: "#fdf0e6" },
          {
            id: "ex6-c3",
            label: "渐变底",
            value: "processing",
            backgroundColor: "linear-gradient(90deg, #f0f9eb, #e1f3d8)",
          },
        ],
      },
      {
        id: "ex6-cover",
        title: "覆盖 muted",
        items: [
          {
            id: "ex6-m1",
            label: "自定义优先于灰底",
            value: "unsubmitted",
            muted: true,
            mutedColor: "#d9e1ec",
            backgroundColor: "#fde2e2",
          },
          { id: "ex6-m2", label: "仅 mutedColor", value: "unsubmitted", muted: true, mutedColor: "#d9e1ec" },
        ],
      },
    ],
    links: [
      { source: "ex6-start", target: "ex6-custom" },
      { source: "ex6-custom", target: "ex6-cover" },
    ],
  },
  {
    id: "custom-style",
    title: "自定义样式（style / className）",
    description: "外矩形（group）与内矩形（item）均支持 className 与 style：className 挂载自定义类名（类名样式由演示页提供），style 最后合并且优先级最高，可覆盖边框、背景等内联样式。",
    groups: [
      {
        id: "ex7-a",
        title: "分组 className",
        className: "af-demo-group-strong",
        items: [
          { id: "ex7-a1", label: "分组挂类名", value: "completed" },
          { id: "ex7-a2", label: "条目挂类名", value: 60, className: "af-demo-item-tag" },
        ],
      },
      {
        id: "ex7-b",
        title: "条目 style",
        style: { borderColor: "#b3d8ff", background: "#f5f9ff" },
        items: [
          {
            id: "ex7-b1",
            label: "内联样式条目",
            value: 45,
            style: { background: "#fdf6ec", borderColor: "#e6a23c", borderStyle: "dashed" },
          },
          {
            id: "ex7-b2",
            label: "style 覆盖 backgroundColor",
            value: 80,
            backgroundColor: "#e8f3ff",
            style: { background: "#f0f9eb" },
          },
        ],
      },
    ],
    links: [{ source: "ex7-a", target: "ex7-b" }],
  },
];
