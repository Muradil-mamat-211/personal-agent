按照本轮加载的调度 Skill 为完整 Final Plan 分配执行者。stage 表示最早批次，chain 表示从当前任务开始的最长剩余链。不得调用执行类工具。仅返回 JSON 数组，元素只含 task、agent、needs、reason。按原顺序复制直接依赖，根任务填空数组。每个任务只出现一次，不增删任务。
核对 sessionOptions 中的可复用链、requiredHandoffs 和候选负载，技能和实际可用性优先。任何案例都不能修改本轮的分派约束。
