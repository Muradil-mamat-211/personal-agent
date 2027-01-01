![Personal Agent · Multi-agent orchestration](docs/assets/cover.svg)

<div align="center">

[简体中文](README.md) · **English**　|　[Offline demo](#demo) · [Workflow](#workflow) · [Recovery](#recovery) · [Source guide](#code)

</div>

**Personal Agent** coordinates long-running tasks across multiple agents. Give it a goal and acceptance criteria. It builds a dependency graph, assigns work to available agents, and checks the final deliverable in a separate session. You can follow progress, add instructions, and resume interrupted work.

Connect **Codex, Claude Code and Antigravity** over ACP. The active agents depend on the team configuration.

![Personal Agent new task screen with agents, model selection and task input](docs/assets/new-task.png)

<a id="demo"></a>
## Run the offline demo

Use Linux and Node.js 22.19 or newer. Once dependencies are installed, the demo runs against local scripted agents without model credentials.

```bash
git clone https://github.com/Muradil-mamat-211/personal-agent.git
cd personal-agent
npm ci
./pa demo
```

The demo converts **100 and 250 fen into yuan** and produces a report. One worker converts the amounts while another documents the unit conversion. The report waits for both inputs to pass their checks.

```mermaid
flowchart LR
  P[Approved plan] --> A[Convert amounts]
  P --> B[Explain units]
  A -->|values.csv| C[Compile report]
  B -->|units.md| C
  C --> V{Independent review}
  V -->|Repair needed| R[Fix a copy and retest]
  R --> V
  V -->|Pass| D[Deliver 3.50 yuan]
```

The demo exercises missing evidence and a final repair. Watch for `WAITING`, `VERIFYING` and `PASSED`, then open `REPORT.md` in the printed output directory. This tests orchestration mechanics. It does not measure real model performance.

<details>
<summary>Inspect assignments, run tests or open the dashboard</summary>

```bash
./pa preview examples/plan.json examples/choices.json
npm test
./pa web
```

Open the [local dashboard](http://127.0.0.1:3000) in read-only mode. Live runs require configured CLIs, accounts and permissions, and may incur charges. Review the [team configuration](config/duo/team.json), check adapter connections with `./pa duo doctor`, then use `./pa duo web --live` to enable execution.

Provide only files the task needs. Separate working directories do not provide OS-level sandboxing.

</details>

<a id="workflow"></a>
## From a goal to a deliverable

| Stage | Roles | What happens |
| --- | --- | --- |
| Plan | Planner → Critic → Refiner | The planner identifies dependencies. The critic checks six error categories. The original planning session revises the plan. |
| Assign | Controller | Filter by capabilities, then weigh capacity, session reuse and handoff costs. |
| Execute | Worker | Work in a dedicated directory, self-check and submit artifacts with evidence. Independent tasks can run in parallel. Related tasks can share context. |
| Verify | Verifier | Check the final version against the goal and acceptance criteria in a separate session. Record the verdict and evidence. |

**Roles are separate from model choices.** The [duo profile](config/duo/team.json) uses Antigravity for planning and Codex for critique and verification. The [Claude profile](config/claude/team.json) enables Claude Code and Codex. See the [assignment rules](skills/agent-orchestration/SKILL.md) for worker selection.

<a id="recovery"></a>
## What needs to run again?

Suppose the verifier finds an incorrect conversion after the report is ready. The controller can reopen the conversion task, invalidate the dependent report and rebuild that branch in fresh directories. **The unit explanation remains valid.** Earlier versions remain available for inspection. [See the regression test](tests/autonomy.test.js).

| Situation | Response |
| --- | --- |
| Evidence is incomplete | Request additional evidence or verify the same version again. |
| A process stops | Reconcile pending operations with persisted state. Pause if a previous external write has an unknown outcome. |
| A new task needs prior context | Retrieve project history from the latest 25 accepted task descriptions and a topic index of older work. Read details on demand. |

<a id="code"></a>
## Source guide

| Area | Entry points |
| --- | --- |
| Planning and scheduling | [Critic prompt](prompts/apb-critic.md) · [Pipeline](src/pipeline.js) · [Dependencies](src/contracts.js) |
| Sessions and job state | [ACP](src/acp.js) · [Manager](src/manager.js) · [SQLite store](src/store.js) |
| Repairs and retries | [Decisions](src/autonomy.js) · [Recovery](src/recovery.js) · [Versions](src/workspace.js) |
| Task memory | [Archive](src/archive.js) · [Topic index](src/topics.js) · [Retrieval](src/library.js) |
| Interfaces | [Web dashboard](web/) · [VS Code extension](vscode-extension/) |
