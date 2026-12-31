// Runs the full production coordinator against scripted ACP processes.
// No access to accounts or the user's memory library.
import { openStore } from '../src/store.js';
import { Team } from '../src/contracts.js';
import { create, report } from '../src/pipeline.js';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const file = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const team = Team.parse(JSON.parse(fs.readFileSync(file('config/duo/team.json'))));
for (const agent of Object.values(team.agents))
  agent.command = [process.execPath, file('tests/fake-acp.js')];
const dir = fs.mkdtempSync('/tmp/pa-demo-');
const s = openStore(dir);
const plan = JSON.parse(fs.readFileSync(file('examples/plan.json')));
create(s, { team, request: plan.goal, mode: 'demo', seconds: 90 });
const child = spawn(process.execPath, [file('src/host.js'), dir], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PA_TEST_FINAL_FAIL: '1',
    PA_TEST_MISSING_CHECK: '1',
    PA_MEMORY: dir + '/memory',
  },
});
const [code] = await once(child, 'exit');
try {
  assert.equal(code, 0);
  const m = s.state();
  assert.equal(m.phase, 'DONE', JSON.stringify(m.error));
  assert.equal(m.tasks.report.repairs.length, 1);
  assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='memory_saved'").n, 0);
  console.log(report(m), dir);
} finally {
  s.db.close();
}
