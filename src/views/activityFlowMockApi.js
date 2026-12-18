/** 模拟后端接口：返回 stage / task 结构，字段与组件配置无关。 */
const createSnapshot = () => ({
  stages: [
    {
      code: "START",
      name: "发起申请",
      tasks: [
        {
          taskCode: "START_APPLY",
          taskName: "发起申请",
          status: "DONE",
          progress: 100,
          ownerName: "张三",
          deadline: "2026-12-01",
        },
      ],
    },
    {
      code: "PLAN",
      name: "策划准备",
      tasks: [
        {
          taskCode: "PLAN_REVIEW",
          taskName: "方案评审",
          status: "DONE",
          progress: 100,
          ownerName: "李四",
          deadline: "2026-12-02",
        },
        {
          taskCode: "PLAN_BUDGET",
          taskName: "预算申请",
          status: "DOING",
          progress: 30,
          ownerName: "王五",
          deadline: "2026-12-05",
          warn: true,
          remark: "预算尚差 2 万元，请联系财务补充材料",
        },
        {
          taskCode: "PLAN_MATERIAL",
          taskName: "物料准备",
          status: "DOING",
          progress: 65,
          ownerName: "赵六",
          deadline: "2026-12-10",
          bgColor: "#eef5ff",
        },
        {
          taskCode: "PLAN_SCHEDULE",
          taskName: "人员排班",
          status: "NOT_SUBMIT",
          progress: 0,
          ownerName: "李四",
          deadline: "2026-12-12",
          focus: false,
        },
      ],
    },
    {
      code: "PROMO",
      name: "宣传推广",
      tasks: [
        {
          taskCode: "PROMO_ONLINE",
          taskName: "线上投放",
          status: "DOING",
          progress: 23,
          ownerName: "张三",
          deadline: "2026-12-15",
        },
        {
          taskCode: "PROMO_POSTER",
          taskName: "线下海报",
          status: "SUBMITTED",
          progress: 100,
          ownerName: "赵六",
          deadline: "2026-12-16",
        },
      ],
    },
    {
      code: "EXEC",
      name: "现场执行",
      tasks: [
        {
          taskCode: "EXEC_CHECKIN",
          taskName: "签到核销",
          status: "DOING",
          progress: 40,
          ownerName: "王五",
          deadline: "2026-12-20",
        },
        {
          taskCode: "EXEC_RECORD",
          taskName: "现场记录",
          status: "NOT_SUBMIT",
          progress: 0,
          ownerName: "张三",
          deadline: "2026-12-20",
        },
      ],
    },
    {
      code: "SUMMARY",
      name: "复盘归档",
      tasks: [
        {
          taskCode: "SUMMARY_DATA",
          taskName: "数据汇总",
          status: "NOT_SUBMIT",
          progress: 0,
          ownerName: "赵六",
          deadline: "2026-12-22",
        },
        {
          taskCode: "SUMMARY_DOC",
          taskName: "经验沉淀",
          status: "NOT_SUBMIT",
          progress: 0,
          ownerName: "李四",
          deadline: "2026-12-24",
        },
      ],
    },
  ],
  links: [
    { source: "START", target: "PLAN" },
    { source: "PLAN", target: "PROMO" },
    { source: "PLAN", target: "EXEC" },
    { source: "PROMO", target: "EXEC" },
    { source: "EXEC", target: "SUMMARY" },
  ],
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

let snapshot = createSnapshot();

const advanceTask = (task) => {
  const step = randomInt(5, 20);
  if (task.status === "NOT_SUBMIT") {
    task.status = "SUBMITTED";
    task.progress = 100;
    return;
  }
  if (task.status === "SUBMITTED") {
    task.status = "DOING";
    task.progress = Math.max(task.progress ?? 0, step);
    return;
  }
  if (task.status !== "DOING") return;
  task.progress = Math.min(100, (task.progress ?? 0) + step);
  if (task.progress >= 100) {
    task.progress = 100;
    task.status = "DONE";
  }
};

const advanceSnapshot = () => {
  const tasks = snapshot.stages.flatMap((stage) => stage.tasks || []);
  const candidates = tasks.filter((task) => task.status !== "DONE" && task.status !== "REJECTED");
  if (!candidates.length) {
    snapshot = createSnapshot();
    return;
  }
  const picked = new Set();
  const count = Math.min(candidates.length, randomInt(1, 2));
  while (picked.size < count) {
    picked.add(candidates[randomInt(0, candidates.length - 1)]);
  }
  picked.forEach(advanceTask);
};

const respond = (payload, delay) => new Promise((resolve) => {
  setTimeout(() => resolve(clone(payload)), delay);
});

/** 首次加载：返回当前快照，不改动数据。 */
export const fetchActivityFlow = () => respond(snapshot, 260);

/** 轮询：推进 1～2 个任务后返回全量快照。 */
export const pollActivityFlow = () => {
  advanceSnapshot();
  return respond(snapshot, 200);
};
