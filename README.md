![Personal Agent · 多智能体长程任务协作系统](docs/assets/cover.svg)

<div align="center">

**简体中文** · [English](README.en.md)　｜　[离线演示](#demo) · [协作流程](#workflow) · [故障恢复](#recovery) · [源码导读](#code)

</div>

**Personal Agent** 是一个面向长程任务的多智能体协作系统。你给出目标和验收标准，系统拆解任务，按依赖关系调度多个 Agent，并在独立会话中验收最终交付物。你可以随时查看进度、补充要求，或在中断后继续任务。

支持通过 ACP 接入 **Codex、Claude Code 和 Antigravity**。实际启用的组合由团队配置决定。

![Personal Agent 新任务页面，展示智能体、模型选择和任务输入区](docs/assets/new-task.png)

<a id="demo"></a>
## 先跑一次离线演示

在 Linux 上使用 Node.js 22.19 或更高版本。安装依赖后，演示使用本地模拟的 Agent，无需模型账号。

```bash
git clone https://github.com/Muradil-mamat-211/personal-agent.git
cd personal-agent
npm ci
./pa demo
```

示例任务是把 **100 分和 250 分换算成元，交付一份可复核的报告**。金额换算和单位说明可并行处理，汇总任务需要等待两份上游结果都通过检查。

```mermaid
flowchart LR
  P[计划定稿] --> A[金额换算]
  P --> B[单位说明]
  A -->|values.csv| C[汇总报告]
  B -->|units.md| C
  C --> V{独立验收}
  V -->|需修复| R[修复副本并复测]
  R --> V
  V -->|通过| D[交付 3.50 元]
```

演示会触发补证和最终修复。观察终端中的 `WAITING`、`VERIFYING` 和 `PASSED`，最后查看输出目录下的 `REPORT.md`。这个例子演示的是调度和验收机制，无法衡量真实模型的任务成功率。

<details>
<summary>查看候选执行者、运行测试或启动工作台</summary>

```bash
./pa preview examples/plan.json examples/choices.json
npm test
./pa web
```

在浏览器打开 [本地工作台](http://127.0.0.1:3000)。默认以只读模式启动。真实执行需配置对应的 CLI、账号和权限，会使用模型额度。先检查 [团队配置](config/duo/team.json)，再运行 `./pa duo doctor` 检查适配器连接。确认后可用 `./pa duo web --live` 启动执行模式。

请只提供任务需要的文件。每个任务都有单独的工作目录，但目录隔离不能替代操作系统沙箱。

</details>

<a id="workflow"></a>
## 一个目标如何变成交付物

| 阶段 | 角色 | 决策与产出 |
| --- | --- | --- |
| 规划 | Planner → Critic → Refiner | 拆解目标并声明依赖。Critic 逐项检查六类错误，原规划会话结合反馈修订计划。 |
| 分配 | Controller | 先按能力筛选候选者，再权衡并发容量、上下文复用与跨 Agent 交接成本。 |
| 执行 | Worker | 在独立工作目录执行并自检，提交产物与证据。无依赖的分支可以并行，关联任务可复用同一会话。 |
| 验收 | Verifier | 在独立会话中对照原始目标和验收条件核查最终版本，记录结论与证据。 |

**角色与模型分开配置。** [双 Agent 配置](config/duo/team.json)使用 Antigravity 规划、Codex 审查和验收。[另一套配置](config/claude/team.json)启用 Claude Code 与 Codex。执行者的选择还取决于[调度规则](skills/agent-orchestration/SKILL.md)。

<a id="recovery"></a>
## 上游改了，哪些任务需要重跑？

假设汇总报告已经生成，验收时才发现金额换算出错。系统可以重新打开换算任务，使依赖旧金额的报告失效，在新目录重新执行这条分支。**已经通过的单位说明仍然有效**，旧版本也保留供追溯。[查看对应测试](tests/autonomy.test.js)

| 情况 | 系统如何处理 |
| --- | --- |
| 缺少验收证据 | 可要求补证或复核同一版本，避免直接重做整个任务。 |
| 执行进程中断 | 根据持久化状态核对在途操作。外部写入结果不明时暂停，避免重复提交。 |
| 后续任务需要历史经验 | 按项目归档已验收任务，提供最近 25 项任务的描述和更早的主题索引，按需读取细节。 |

<a id="code"></a>
## 源码导读

| 想了解的问题 | 从这里开始 |
| --- | --- |
| 计划如何审查，任务何时可执行？ | [审查提示词](prompts/apb-critic.md) · [计划与调度](src/pipeline.js) · [依赖校验](src/contracts.js) |
| 如何管理会话与作业状态？ | [ACP](src/acp.js) · [Manager](src/manager.js) · [SQLite 存储](src/store.js) |
| 如何返工、恢复与复验？ | [决策逻辑](src/autonomy.js) · [恢复](src/recovery.js) · [版本管理](src/workspace.js) |
| 如何复用已验收的经验？ | [任务归档](src/archive.js) · [主题索引](src/topics.js) · [检索](src/library.js) |
| 如何查看任务？ | [Web 工作台](web/) · [VS Code 扩展](vscode-extension/) |
