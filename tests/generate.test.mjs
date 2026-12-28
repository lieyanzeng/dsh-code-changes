import test from 'node:test'
import assert from 'node:assert/strict'

import { buildCommitMessage, CONVENTIONAL_TYPES, detectCommitType, languageOf } from '../generate.js'

test('detectCommitType classifies selections from changed paths', () => {
  assert.equal(detectCommitType([{ path: 'src/new-panel.js', status: 'untracked' }]), 'feat')
  assert.equal(detectCommitType([
    { path: 'src/app.js', status: 'modified' },
    { path: 'src/util.js', status: 'modified' },
  ]), 'refactor')
  assert.equal(detectCommitType([{ path: 'docs/guide.md', status: 'modified' }]), 'docs')
  assert.equal(detectCommitType([
    { path: 'README.md', status: 'modified' },
    { path: 'docs/api.txt', status: 'added' },
  ]), 'docs')
  assert.equal(detectCommitType([
    { path: 'tests/app.test.js', status: 'modified' },
    { path: 'src/app.spec.tsx', status: 'added' },
  ]), 'test')
  assert.equal(detectCommitType([{ path: '.github/workflows/ci.yml', status: 'modified' }]), 'ci')
  assert.equal(detectCommitType([{ path: '.gitlab-ci.yml', status: 'modified' }]), 'ci')
  assert.equal(detectCommitType([
    { path: 'package.json', status: 'modified' },
    { path: 'pnpm-lock.yaml', status: 'modified' },
  ]), 'build')
  assert.equal(detectCommitType([{ path: 'vite.config.ts', status: 'modified' }]), 'build')
  assert.equal(detectCommitType([]), 'chore')
  // A mixed selection falls through the all-file categories.
  assert.equal(detectCommitType([
    { path: 'docs/x.md', status: 'modified' },
    { path: 'src/y.js', status: 'modified' },
  ]), 'refactor')
})

test('subjects follow the convention with the detected type', () => {
  const files = [
    { path: 'pages/order/plan.js', status: 'modified' },
    { path: 'src/new-panel.js', status: 'untracked' },
  ]
  const zh = buildCommitMessage({ files, additions: 12, deletions: 3, locale: 'zh-CN' })
  assert.equal(zh.split('\n')[0], 'feat: 更新 2 个文件')
  assert.match(zh, /变更统计：\+12 行 \/ -3 行，共 2 个文件。/)
  assert.match(zh, /- 修改：pages\/order\/plan\.js/)
  assert.match(zh, /- 新增：src\/new-panel\.js/)

  const en = buildCommitMessage({ files, additions: 12, deletions: 3, locale: 'en-US' })
  assert.equal(en.split('\n')[0], 'feat: Update 2 files')
  assert.match(en, /Change summary: \+12 \/ -3 lines across 2 files\./)
  assert.match(en, /- Modified: pages\/order\/plan\.js/)
  assert.match(en, /- Added: src\/new-panel\.js/)
  assert.equal(languageOf('zh-Hans'), 'zh')
  assert.equal(languageOf('fr'), 'en')
  assert.deepEqual(CONVENTIONAL_TYPES, ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'])
})

test('explicit types override detection and unknown types are refused', () => {
  const files = [{ path: 'src/plan.js', status: 'modified' }]
  const zh = buildCommitMessage({ files, additions: 2, deletions: 1, locale: 'zh', type: 'fix' })
  assert.equal(zh.split('\n')[0], 'fix: 更新 plan.js')
  const en = buildCommitMessage({ files, additions: 2, deletions: 1, locale: 'en', type: 'docs' })
  assert.equal(en.split('\n')[0], 'docs: Update plan.js')
  assert.ok(buildCommitMessage({ files, additions: 1, deletions: 0, locale: 'en', type: 'auto' }).startsWith('refactor: '))
  assert.throws(
    () => buildCommitMessage({ files, additions: 1, deletions: 0, locale: 'en', type: 'nope' }),
    /Unknown commit type/,
  )
})

test('single-file and all-added/all-deleted messages use a specific verb', () => {
  const added = buildCommitMessage({
    files: [{ path: 'src/a.js', status: 'added' }],
    additions: 7, deletions: 0, locale: 'en',
  })
  assert.equal(added.split('\n')[0], 'feat: Add a.js')
  const deleted = buildCommitMessage({
    files: [{ path: 'old/a.js', status: 'deleted' }, { path: 'old/b.js', status: 'deleted' }],
    additions: 0, deletions: 20, locale: 'zh',
  })
  assert.equal(deleted.split('\n')[0], 'refactor: 删除 2 个文件')
})

test('messages list at most twelve files and report the remainder', () => {
  const files = Array.from({ length: 15 }, (_, index) => ({
    path: `src/file-${index}.js`, status: 'modified',
  }))
  const en = buildCommitMessage({ files, additions: 30, deletions: 15, locale: 'en' })
  assert.equal(en.split('\n')[0], 'refactor: Update 15 files')
  assert.match(en, /- 3 more files not listed/)
  const zh = buildCommitMessage({ files, additions: 30, deletions: 15, locale: 'zh' })
  assert.match(zh, /- 另有 3 个文件未列出/)
  assert.equal(zh.split('\n').filter(line => line.startsWith('- ') && !line.startsWith('- 另有')).length, 12)
})

test('renames mention both paths and empty selections are rejected', () => {
  const message = buildCommitMessage({
    files: [{ path: 'src/new.js', oldPath: 'src/old.js', status: 'renamed' }],
    additions: 0, deletions: 0, locale: 'en',
  })
  assert.equal(message.split('\n')[0], 'refactor: Update new.js')
  assert.match(message, /- Renamed: src\/old\.js → src\/new\.js/)
  assert.throws(() => buildCommitMessage({ files: [], additions: 0, deletions: 0, locale: 'en' }))
})
