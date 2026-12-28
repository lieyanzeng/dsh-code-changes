import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { GitError, GitService, parseNumstatZ, parsePorcelainZ } from '../git.js'

const git = new GitService()

function run(cwd, args) {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'DSH Test',
      GIT_AUTHOR_EMAIL: 'dsh-test@example.invalid',
      GIT_COMMITTER_NAME: 'DSH Test',
      GIT_COMMITTER_EMAIL: 'dsh-test@example.invalid',
    },
  }).trim()
}

async function write(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, content, 'utf8')
}

async function createRepo(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-code-changes-git-'))
  t.after(async () => { await fs.rm(base, { recursive: true, force: true }) })
  const repo = path.join(base, 'repo')
  await fs.mkdir(repo)
  run(repo, ['init', '-q', '-b', 'main'])
  run(repo, ['config', 'user.name', 'DSH Test'])
  run(repo, ['config', 'user.email', 'dsh-test@example.invalid'])
  run(repo, ['config', 'commit.gpgsign', 'false'])
  run(repo, ['config', 'core.autocrlf', 'false'])
  await write(path.join(repo, 'README.md'), 'line one\nline two\nline three\n')
  await write(path.join(repo, 'src', 'app.js'), 'export const answer = 41\n')
  run(repo, ['add', '-A'])
  run(repo, ['commit', '-q', '-m', 'Initial commit'])
  return { base, repo }
}

test('non-repository directories report not-repo instead of throwing', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-code-changes-plain-'))
  t.after(async () => { await fs.rm(dir, { recursive: true, force: true }) })
  const state = await git.inspect(dir)
  assert.equal(state.status, 'not-repo')
  assert.equal(state.changes.length, 0)
})

test('inspect, diff, selective commit, and all-changes commit against real Git', async (t) => {
  const { repo } = await createRepo(t)
  let state = await git.inspect(repo)
  assert.equal(state.status, 'ready')
  assert.equal(state.repo.branch, 'main')
  assert.equal(state.repo.hasHead, true)
  assert.deepEqual(state.changes, [])

  await write(path.join(repo, 'README.md'), 'line one\nline two changed\nline three\nline four\n')
  await write(path.join(repo, 'src', 'new.js'), 'export const fresh = true\n')
  run(repo, ['add', 'README.md'])
  // Add another unstaged edit so the same file exercises both status columns.
  await write(path.join(repo, 'README.md'), 'line one\nline two changed\nline three\nline four\nline five\n')
  state = await git.inspect(repo)
  assert.equal(state.stats.files, 2)
  assert.equal(state.stats.stagedFiles, 1)
  assert.equal(state.stats.unstagedFiles, 2)
  assert.equal(state.stats.stagedAdditions, 2)
  assert.equal(state.stats.stagedDeletions, 1)
  assert.equal(state.stats.additions, 4)
  assert.equal(state.stats.deletions, 1)

  const readme = state.changes.find(change => change.path === 'README.md')
  const added = state.changes.find(change => change.path === 'src/new.js')
  assert.deepEqual({ staged: readme.staged, unstaged: readme.unstaged, status: readme.status }, { staged: true, unstaged: true, status: 'modified' })
  assert.deepEqual({ staged: added.staged, unstaged: added.unstaged, status: added.status }, { staged: false, unstaged: true, status: 'untracked' })

  const readmeDiff = await git.diff(repo, 'README.md')
  assert.equal(readmeDiff.binary, false)
  assert.match(readmeDiff.diff, /-line two/)
  assert.match(readmeDiff.diff, /\+line two changed/)
  assert.equal(readmeDiff.oldLineCount, 3)
  assert.equal(readmeDiff.newLineCount, 5)

  const addedDiff = await git.diff(repo, 'src/new.js')
  assert.match(addedDiff.diff, /new file mode/)
  assert.match(addedDiff.diff, /\+export const fresh = true/)
  assert.equal(addedDiff.oldLineCount, 0)
  assert.equal(addedDiff.newLineCount, 1)

  const onlyStaged = await git.commit(repo, { message: 'Commit staged README', includeUnstaged: false })
  assert.match(onlyStaged.commit.hash, /^[0-9a-f]{7,}$/)
  assert.equal(onlyStaged.commit.subject, 'Commit staged README')
  assert.equal(onlyStaged.state.stats.files, 2)
  assert.equal(onlyStaged.state.stats.stagedFiles, 0)
  const remainingReadme = onlyStaged.state.changes.find(change => change.path === 'README.md')
  assert.deepEqual({ staged: remainingReadme.staged, unstaged: remainingReadme.unstaged, additions: remainingReadme.additions }, { staged: false, unstaged: true, additions: 1 })
  assert.equal(onlyStaged.state.changes.find(change => change.path === 'src/new.js').status, 'untracked')
  assert.equal(run(repo, ['show', 'HEAD:README.md']), 'line one\nline two changed\nline three\nline four')

  await assert.rejects(
    git.commit(repo, { message: 'Nothing staged', includeUnstaged: false }),
    error => error instanceof GitError && error.code === 'NO_STAGED_CHANGES',
  )

  const all = await git.commit(repo, { message: 'Commit the rest\n\nIncludes untracked files.', includeUnstaged: true })
  assert.equal(all.commit.subject, 'Commit the rest')
  assert.equal(all.state.changes.length, 0)
  assert.equal(run(repo, ['status', '--porcelain']), '')
})

test('renames and binary changes are classified and diffed', async (t) => {
  const { repo } = await createRepo(t)
  run(repo, ['mv', 'README.md', 'DOCS.md'])
  await fs.writeFile(path.join(repo, 'pixel.bin'), Buffer.from([0, 1, 2, 3, 0, 9]))
  const state = await git.inspect(repo)
  const renamed = state.changes.find(change => change.path === 'DOCS.md')
  assert.equal(renamed.status, 'renamed')
  assert.equal(renamed.oldPath, 'README.md')
  assert.equal(renamed.staged, true)
  const renamedDiff = await git.diff(repo, 'DOCS.md')
  assert.equal(renamedDiff.oldPath, 'README.md')
  assert.match(renamedDiff.diff, /rename to DOCS\.md/)

  const binary = state.changes.find(change => change.path === 'pixel.bin')
  assert.equal(binary.binary, true)
  assert.equal(binary.additions, 0)
  const binaryDiff = await git.diff(repo, 'pixel.bin')
  assert.equal(binaryDiff.binary, true)
  assert.equal(binaryDiff.diff, '')
})

test('push sets an upstream, and a partial commit/push failure reports the existing commit', async (t) => {
  const { base, repo } = await createRepo(t)
  const remote = path.join(base, 'remote.git')
  await fs.mkdir(remote)
  run(remote, ['init', '-q', '--bare', '-b', 'main'])
  run(repo, ['remote', 'add', 'origin', remote])

  const firstPush = await git.push(repo)
  assert.equal(firstPush.state.repo.upstream, 'origin/main')

  await write(path.join(repo, 'README.md'), 'changed before push\n')
  const feature = await git.commitAndPush(repo, { message: 'Exercise commit and push', includeUnstaged: true })
  assert.equal(feature.commit.subject, 'Exercise commit and push')
  assert.equal(feature.state.changes.length, 0)
  assert.equal(feature.state.repo.ahead, 0)
  const remoteHead = run(remote, ['rev-parse', 'HEAD'])
  assert.equal(remoteHead, run(repo, ['rev-parse', 'HEAD']))

  run(repo, ['remote', 'set-url', 'origin', path.join(base, 'missing-remote.git')])
  await write(path.join(repo, 'README.md'), 'committed but not pushed\n')
  await assert.rejects(
    git.commitAndPush(repo, { message: 'Local commit, failed push', includeUnstaged: true }),
    (error) => {
      assert.ok(error instanceof GitError)
      assert.equal(error.code, 'PUSH_FAILED')
      assert.equal(error.details.committed, true)
      assert.equal(error.details.commit.subject, 'Local commit, failed push')
      assert.equal(typeof error.details.pushMessage, 'string')
      assert.ok(error.details.pushMessage.length > 0)
      return true
    },
  )
  const after = await git.inspect(repo)
  assert.equal(after.changes.length, 0)
  assert.equal(run(repo, ['log', '-1', '--format=%s']), 'Local commit, failed push')

  run(repo, ['checkout', '-q', '-b', 'feature/test'])
  await write(path.join(repo, 'feature.txt'), 'feature\n')
  await git.commit(repo, { message: 'Feature commit', includeUnstaged: true })
  run(repo, ['remote', 'set-url', 'origin', remote])
  const firstFeaturePush = await git.push(repo)
  assert.equal(firstFeaturePush.state.repo.upstream, 'origin/feature/test')
})

test('porcelain and numstat parsers handle NUL-separated rename records', () => {
  const status = parsePorcelainZ('R  new name.txt\0old name.txt\0 M changed.txt\0?? untracked.txt\0')
  assert.deepEqual(status.map(entry => ({
    path: entry.path, oldPath: entry.oldPath, staged: entry.staged, unstaged: entry.unstaged,
  })), [
    { path: 'new name.txt', oldPath: 'old name.txt', staged: true, unstaged: false },
    { path: 'changed.txt', oldPath: undefined, staged: false, unstaged: true },
    { path: 'untracked.txt', oldPath: undefined, staged: false, unstaged: true },
  ])
  const stats = parseNumstatZ('3\t1\t\0old name.txt\0new name.txt\0-\t-\tpixel.bin\0')
  assert.deepEqual([...stats.entries()], [
    ['new name.txt', { additions: 3, deletions: 1, binary: false }],
    ['pixel.bin', { additions: 0, deletions: 0, binary: true }],
  ])
})
