import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { workspace, verify, publish, snapshot } from '../src/workspace.js';
function setup(t) {
  const dir = fs.mkdtempSync(tmpdir() + '/pa-files-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('source copy, version pinning, isolated consumers and tamper detection', (t) => {
  const dir = setup(t);
  fs.mkdirSync(dir + '/source');
  fs.writeFileSync(dir + '/source/code', 'original');
  const a = workspace(dir, 'work', 'a'),
    b = workspace(dir, 'work', 'b');
  fs.writeFileSync(a + '/code', 'passed');
  assert.equal(fs.readFileSync(b + '/code', 'utf8'), 'original');
  const m = publish(dir, { id: 'a', outputs: ['code'] }, 1, []);
  fs.writeFileSync(a + '/code', 'later');
  const c = workspace(dir, 'work', 'c', { a: m });
  assert.equal(fs.readFileSync(c + '/inputs/a/code', 'utf8'), 'passed');
  fs.chmodSync(c + '/inputs/a/code', 0o600);
  fs.writeFileSync(c + '/inputs/a/code', 'bad');
  assert.throws(() => workspace(dir, 'work', 'c', { a: m }));
  verify(dir, m);
  const store = dir + '/artifacts/a/' + m.version + '/code';
  fs.chmodSync(store, 0o600);
  fs.writeFileSync(store, 'bad');
  assert.throws(() => verify(dir, m));
});
test('missing, hardlinked or symlinked deliverables rejected', (t) => {
  const dir = setup(t),
    a = workspace(dir, 'work', 'a'),
    attempt = () => publish(dir, { id: 'a', outputs: ['x'] }, 1, []);
  assert.throws(attempt);
  fs.symlinkSync('/etc/hosts', a + '/x');
  assert.throws(attempt);
  fs.unlinkSync(a + '/x');
  fs.writeFileSync(a + '/data', 'z');
  fs.linkSync(a + '/data', a + '/x');
  assert.throws(attempt);
  assert.throws(() => snapshot(a, dir + '/source'));
});

test('review paths accept a full-length task id plus attempt and reject traversal', (t) => {
  const dir = setup(t);
  const name = 'X'.repeat(41) + '-2';
  assert.equal(workspace(dir, 'reviews', name), dir + '/reviews/' + name);
  assert.throws(() => workspace(dir, 'reviews', '../x-2'));
});

test('review workspace freezes modified project, filtered files, deletions, and undeclared edits', (t) => {
  const dir = setup(t),
    task = { id: 'api', outputs: ['entry.js'] };
  fs.mkdirSync(dir + '/source');
  fs.writeFileSync(dir + '/source/old.js', 'obsolete');
  fs.writeFileSync(dir + '/source/util.js', 'before');
  const work = workspace(dir, 'work', task.id);
  fs.unlinkSync(work + '/old.js');
  fs.writeFileSync(work + '/entry.js', 'import "./util.js"');
  fs.writeFileSync(work + '/util.js', 'modified');
  fs.writeFileSync(work + '/check.sh', 'echo ok', { mode: 0o700 });
  fs.writeFileSync(work + '/.env', 'private');
  for (const k of ['.git', 'node_modules', 'inputs']) {
    fs.mkdirSync(work + '/' + k);
    fs.writeFileSync(work + '/' + k + '/skip', 'data');
  }
  const first = publish(dir, task, 1, [], true);
  const review = workspace(dir, 'reviews', 'api-1', {}, first);
  const repo = review + '/repository';
  assert.deepEqual(fs.readdirSync(repo).sort(), ['check.sh', 'entry.js', 'util.js']);
  assert.equal(fs.readFileSync(repo + '/util.js', 'utf8'), 'modified');
  assert.equal(fs.statSync(repo + '/check.sh').mode & 0o777, 0o500);
  assert.equal(fs.statSync(repo + '/util.js').mode & 0o777, 0o400);
  fs.writeFileSync(work + '/util.js', 'after handoff');
  const second = publish(dir, task, 1, [], true);
  assert.notEqual(first.version, second.version);
  assert.equal(fs.readFileSync(repo + '/util.js', 'utf8'), 'modified');
  assert.throws(() => workspace(dir, 'reviews', 'api-1', {}, second), /仓库已变动/);
  fs.writeFileSync(repo + '/another', 'tampered');
  assert.throws(() => workspace(dir, 'reviews', 'api-1', {}, first), /仓库已变动/);
});
test('a worker cannot smuggle undeclared links into a review copy', (t) => {
  const dir = setup(t),
    root = workspace(dir, 'work', 'a');
  fs.writeFileSync(root + '/declared', 'ok');
  fs.symlinkSync('/etc/hosts', root + '/other');
  assert.throws(() => publish(dir, { id: 'a', outputs: ['declared'] }, 1, [], true), /符号链接/);
});
