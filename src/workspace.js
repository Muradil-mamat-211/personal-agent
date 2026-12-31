import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { id } from './contracts.js';
export const hash = (data) => createHash('sha256').update(data).digest('hex');
const limit = 64 * 1024 * 1024;
function realFile(root, rel) {
  assert(!path.isAbsolute(rel) && !rel.includes('\\'));
  assert(fs.lstatSync(root).isDirectory());
  let p = root;
  for (const part of rel.split('/')) {
    assert(part && part !== '.' && part !== '..');
    p = path.join(p, part);
    assert(!fs.lstatSync(p).isSymbolicLink(), '禁止符号链接 ' + rel);
  }
  const s = fs.statSync(p);
  assert(s.isFile() && s.nlink === 1 && s.size <= limit, '文件异常或超过 64 MiB ' + rel);
  return p;
}
function copy(file, base, rel, mode) {
  const dest = path.join(base, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(dest, mode);
}
// A worker's inputs/ is managed by the harness and delivered separately.
// A sealed review copy must have exactly the same tree, including deletions.
function tree(root, dest, mode) {
  assert(fs.lstatSync(root).isDirectory(), '无效的项目目录');
  const digest = createHash('sha256');
  let total = 0,
    count = 0;
  function scan(dir) {
    if (dest) fs.mkdirSync(path.join(dest, dir), { recursive: true });
    for (const name of fs.readdirSync(path.join(root, dir)).sort()) {
      const rel = path.join(dir, name);
      if (mode !== 'sealed') {
        if (mode === 'worker' && rel === 'inputs') continue;
        if (
          /^(\.git|\.pa|node_modules|\.env.*|\.ssh|\.aws|\.pi|\.claude|\.codex|\.venv|.*\.(key|pem))$/i.test(
            name
          )
        )
          continue;
      }
      const stat = fs.lstatSync(path.join(root, rel));
      if (stat.isDirectory()) {
        if (mode !== 'source') digest.update(JSON.stringify(['dir', rel]));
        scan(rel);
        continue;
      }
      const f = realFile(root, rel);
      total += stat.size;
      assert(total <= 256 * 1024 * 1024 && ++count <= 15000, '请缩小项目快照');
      const executable = !!(stat.mode & 0o100);
      if (dest) copy(f, dest, rel, (mode === 'source' ? 0o600 : 0o400) | (executable ? 0o100 : 0));
      if (mode !== 'source') {
        const file = dest ? path.join(dest, rel) : f;
        digest.update(JSON.stringify([rel, executable, hash(fs.readFileSync(file))]));
      }
    }
  }
  scan('');
  return digest.digest('hex');
}
export function snapshot(src, base) {
  if (!src) return;
  const root = fs.realpathSync(src);
  assert(!base.startsWith(root + path.sep) && root !== '/', '输入不能包含状态目录');
  tree(root, base, 'source');
}
function checkRepository(cwd, manifest) {
  if (!manifest?.repositorySha256) return;
  assert(fs.lstatSync(cwd).isDirectory());
  const repo = path.join(cwd, 'repository');
  assert.equal(tree(repo, null, 'sealed'), manifest.repositorySha256, '本次验收的代码仓库已变动');
  checkCopy(cwd, 'repository', manifest);
}
export function publish(dir, task, attempt, upstreams, includeRepository = false, sourceRoot) {
  const src = sourceRoot ?? path.join(dir, 'work', id.parse(task.id));
  const repositorySha256 = includeRepository ? tree(src, null, 'worker') : undefined;
  const store = path.join(dir, 'artifacts', task.id);
  fs.mkdirSync(store, { recursive: true });
  const stage = fs.mkdtempSync(path.join(store, '.tmp-'));
  const files = [];
  for (const name of task.outputs) {
    const f = realFile(src, name);
    copy(f, stage, name, 0o400);
    files.push({ name, sha256: hash(fs.readFileSync(path.join(stage, name))) });
  }
  const version = hash(
    JSON.stringify([
      task.id,
      attempt,
      upstreams,
      files,
      ...(includeRepository ? [repositorySha256] : []),
    ])
  );
  const dest = path.join(store, version);
  if (!fs.existsSync(dest)) fs.renameSync(stage, dest);
  else fs.rmSync(stage, { recursive: true });
  const manifest = {
    task: task.id,
    attempt,
    version,
    upstreams,
    files,
    ...(includeRepository ? { repositorySha256 } : {}),
  };
  verify(dir, manifest);
  return manifest;
}
export function verify(dir, m, dest) {
  assert(m && /^[0-9a-f]{64}$/.test(m.version));
  const expected = hash(
    JSON.stringify([
      m.task,
      m.attempt,
      m.upstreams,
      m.files,
      ...(m.repositorySha256 ? [m.repositorySha256] : []),
    ])
  );
  assert.equal(expected, m.version, '清单摘要与归档版本不匹配，需重新发布并复验');
  const store = path.join(dir, 'artifacts', id.parse(m.task), m.version);
  for (const f of m.files) {
    const src = realFile(store, f.name);
    assert.equal(hash(fs.readFileSync(src)), f.sha256, '已验收文件变动 ' + f.name);
    if (dest) copy(src, dest, f.name, 0o400);
  }
}
// Jobs retain their individual work directories. Only the native ACP process sees
// the common parent as its cwd, including when loading a saved session.
export function sessionCwd(m, j) {
  const root = j.role === 'worker' && m?.tasks?.[j.target]?.sessionRoot;
  if (!root) return j.cwd;
  const parent = path.dirname(j.cwd);
  assert.equal(path.basename(parent), id.parse(root));
  assert.equal(path.basename(j.cwd), id.parse(j.target));
  return parent;
}
export function workerWorkspace(dir, task, root, inputs) {
  if (!root) return workspace(dir, 'work', task, inputs);
  const kind = path.join('chains', id.parse(root));
  for (const name of ['chains', kind]) {
    const folder = path.join(dir, name);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder);
    assert(fs.lstatSync(folder).isDirectory(), '会话目录无效');
  }
  return workspace(dir, kind, task, inputs);
}
export function workspace(dir, kind, name, inputs = {}, candidate, sourceRoot) {
  if (kind === 'reviews') {
    assert(/-[1-9][0-9]*$/.test(name));
    id.parse(name.replace(/-[1-9][0-9]*$/, ''));
  } else id.parse(name);
  const cwd = path.join(dir, kind, name);
  if (fs.existsSync(cwd)) {
    assert(fs.lstatSync(cwd).isDirectory());
    checkRepository(cwd, candidate);
    for (const [k, m] of Object.entries(inputs)) checkCopy(cwd, 'inputs/' + k, m);
    return cwd;
  }
  fs.mkdirSync(path.dirname(cwd), { recursive: true });
  const tmp = cwd + '.' + randomUUID();
  fs.mkdirSync(tmp);
  if (candidate?.repositorySha256) {
    try {
      const src = sourceRoot ?? path.join(dir, 'work', id.parse(candidate.task));
      const digest = tree(src, path.join(tmp, 'repository'), 'worker');
      assert.equal(digest, candidate.repositorySha256, '复制项目时 Worker 改动了文件');
      checkCopy(tmp, 'repository', candidate);
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw e;
    }
  } else if (fs.existsSync(path.join(dir, 'source'))) snapshot(path.join(dir, 'source'), tmp);
  assert(
    !fs.existsSync(path.join(tmp, 'inputs')) && !fs.existsSync(path.join(tmp, 'candidate')),
    '快照顶部保留 inputs 和 candidate 目录'
  );
  for (const [k, m] of Object.entries(inputs))
    verify(dir, m, path.join(tmp, 'inputs', id.parse(k)));
  if (candidate) verify(dir, candidate, path.join(tmp, 'candidate'));
  fs.renameSync(tmp, cwd);
  return cwd;
}
// All turns of one verifier can consult the same approved plan after compaction.
export function reviewPlan(root, plan, create = false) {
  const name = 'final-plan.json';
  const data = JSON.stringify(plan, null, 2) + '\n';
  assert(fs.lstatSync(root).isDirectory());
  const file = path.join(root, name);
  if (create && !fs.existsSync(file)) fs.writeFileSync(file, data, { flag: 'wx', mode: 0o400 });
  assert(hash(fs.readFileSync(realFile(root, name))) === hash(data), '验收计划快照已变化');
  return { file: name, sha256: hash(data) };
}

// The final review sees frozen files from every branch, even when a
// transitive dependency was not republished by its consumer.
export function reviewInputs(m, t) {
  const keys =
    m.reviewPolicy === 'selective' && t.id === m.plan.final
      ? m.plan.tasks.map((x) => x.id).filter((k) => k !== t.id)
      : t.needs;
  return Object.fromEntries(keys.map((k) => [k, m.tasks[k].manifest]));
}
export function checkReviewContext(m, target, root, body) {
  if (!m.goalReview) return;
  const t = m.plan.tasks.find((t) => t.id === target);
  assert(t && body.task?.id === target, '验收任务不匹配');
  assert.deepEqual(body.finalPlan, reviewPlan(root, m.plan));
  assert.deepEqual(body.task, t);
  assert.equal(body.request, m.request);
  assert.equal(body.final, m.plan.final === target);
  assert.deepEqual(body.constraints, m.plan.constraints);
  assert.deepEqual(body.checks, body.final ? [...t.checks, ...m.plan.acceptance] : t.checks);
  const manifest = m.tasks[target].manifest;
  assert.deepEqual(body.candidate, manifest);
  assert.equal(body.repairDir, m.tasks[target].repairDir, '修复目录不符');
  if (body.repairDir) {
    assert(body.final && m.finalRepair && /^repair-[a-zA-Z0-9]{6}$/.test(body.repairDir));
    assert(fs.lstatSync(path.join(root, body.repairDir)).isDirectory(), '修复副本不可用');
  }
  assert.equal(body.reviewDir, target + '-' + manifest.attempt);
  assert.equal(
    body.repositoryPath,
    manifest.repositorySha256 ? body.reviewDir + '/repository' : undefined
  );
  checkRepository(path.join(root, body.reviewDir), manifest);
  assert.deepEqual(body.inputs, reviewInputs(m, t));
  if (m.reviewPolicy === 'selective' && body.final) {
    for (const [k, manifest] of Object.entries(body.inputs)) {
      assert.equal(m.tasks[k].state, 'PASSED');
      checkCopy(path.join(root, body.reviewDir), 'inputs/' + k, manifest);
    }
  }
}

export function checkCopy(root, prefix, m) {
  for (const f of m.files)
    assert.equal(
      hash(fs.readFileSync(realFile(root, prefix + '/' + f.name))),
      f.sha256,
      '输入发生改变'
    );
}
