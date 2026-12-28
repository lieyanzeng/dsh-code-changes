import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function loadClientHelpers() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let definition
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(value) { definition = value },
      },
    },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(definition)
  assert.equal(definition.id, '@local/dsh-code-changes')
  const ReactStub = {
    createElement() {}, useState() {}, useEffect() {}, useCallback() {},
    useId() {}, useMemo() {}, useRef() {},
  }
  const exported = definition.factory((id) => {
    if (id === 'react') return ReactStub
    throw new Error(`unexpected client import: ${id}`)
  })
  assert.deepEqual(Array.from(exported.inject), ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'])
  return { ...exported._test, __exported: exported }
}

const helpers = loadClientHelpers()

test('parseDiff numbers lines, pairs removed/added lines, and keeps all content', () => {
  const diff = [
    'diff --git a/plan.js b/plan.js',
    'index 1111111..2222222 100644',
    '--- a/plan.js',
    '+++ b/plan.js',
    '@@ -138,4 +138,5 @@ const plan = () => {',
    ' context one',
    '-const label = "选项名"',
    '+const label = "选项文案"',
    '+const enabled = true',
    ' context two',
    ' context three',
    '',
  ].join('\n')
  const hunks = helpers.parseDiff(diff)
  assert.equal(hunks.length, 1)
  assert.equal(hunks[0].oldStart, 138)
  assert.equal(hunks[0].oldLines, 4)
  assert.equal(hunks[0].newLines, 5)
  assert.equal(hunks[0].lines.map(line => line.oldNum).join(','), '138,139,,,140,141')
  assert.equal(hunks[0].lines.map(line => line.newNum).join(','), '138,,139,140,141,142')
  const deleted = hunks[0].lines[1]
  const added = hunks[0].lines[2]
  assert.equal(deleted.segments.map(segment => segment.text).join(''), deleted.content)
  assert.equal(added.segments.map(segment => segment.text).join(''), added.content)
  assert.ok(deleted.segments.some(segment => segment.changed && segment.text.includes('名')))
  assert.ok(added.segments.some(segment => segment.changed && segment.text.includes('文案')))
  assert.equal(hunks[0].lines[3].segments, undefined, 'unpaired addition has no inline highlight')
})

test('parseDiff survives new files, empty hunks, and CRLF input', () => {
  const added = helpers.parseDiff('@@ -0,0 +1,2 @@\r\n+first\r\n+second\r\n')
  assert.equal(added[0].oldStart, 0)
  assert.equal(added[0].oldLines, 0)
  assert.equal(added[0].lines.length, 2)
  assert.equal(added[0].lines[1].newNum, 2)
  assert.equal(helpers.parseDiff('diff --git a/empty b/empty\nnew file mode 100644\n').length, 0)
})

test('folded-context counts cover normal, insertion, and trailing hunks', () => {
  assert.equal(helpers.omittedBeforeHunk({ oldStart: 138, oldLines: 7 }, null), 137)
  assert.equal(helpers.omittedBeforeHunk({ oldStart: 150, oldLines: 2 }, { oldStart: 138, oldLines: 7 }), 5)
  assert.equal(helpers.omittedBeforeHunk({ oldStart: 13, oldLines: 1 }, { oldStart: 10, oldLines: 2 }), 1)
  assert.equal(helpers.omittedBeforeHunk({ oldStart: 10, oldLines: 0 }, null), 10)
  assert.equal(helpers.omittedAfterHunks([{ oldStart: 138, oldLines: 7 }, { oldStart: 150, oldLines: 2 }], 157), 6)
  assert.equal(helpers.omittedAfterHunks([{ oldStart: 10, oldLines: 0 }], 10), 0)
  assert.equal(helpers.omittedAfterHunks([{ oldStart: 1, oldLines: 1 }], null), null)
})

test('wordDiff preserves both strings and falls back safely for long lines', () => {
  const pairs = [
    ['const option = "选项名"', 'const option = "选项文案"'],
    ['a very long line ' + 'x'.repeat(5000), 'a very long line ' + 'y'.repeat(5000)],
    ['', 'new content'],
    ['unchanged', 'unchanged'],
  ]
  for (const [before, after] of pairs) {
    const result = helpers.wordDiff(before, after)
    assert.equal(result.old.map(segment => segment.text).join(''), before)
    assert.equal(result.new.map(segment => segment.text).join(''), after)
  }
  const changed = helpers.wordDiff('const a = 1', 'const b = 2')
  assert.ok(changed.old.some(segment => segment.changed))
  assert.ok(changed.new.some(segment => segment.changed))
})

test('friendlyError localizes known codes and includes bounded Git detail', () => {
  const translations = new Proxy({}, {
    get(_target, key) {
      if (String(key) === 'error.GIT_FAILED') return `git failed: {message}`
      return String(key)
    },
  })
  const t = (key, params) => {
    const template = translations[key]
    return params ? template.replace(/\{(\w+)\}/g, (_match, name) => String(params[name])) : template
  }
  assert.equal(helpers.friendlyError({ code: 'GIT_FAILED', message: 'fatal: bad thing' }, t), 'git failed: fatal: bad thing')
  assert.equal(helpers.friendlyError({ code: 'FORBIDDEN', message: '' }, t), 'error.FORBIDDEN')
  assert.ok(helpers.friendlyError({ code: 'UNKNOWN', message: 'x'.repeat(900) }, t).length < 560)
})

test('apply registers a right-sidebar tab, live title, guide entry, and compact header opener', () => {
  const exported = helpers.__exported
  const definitions = []
  const registrations = []
  const opened = []
  const ctx = {
    locale: {
      bind: () => (key => key),
      register: () => () => {},
    },
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    sidebarRightTabs: {
      register(definition) {
        definitions.push(definition)
        return () => {}
      },
    },
    sidebarRight: {
      openTabIn(sessionId, kind) {
        opened.push(['in', sessionId, kind])
        return 'tab-from-session'
      },
      openTab(kind) {
        opened.push(['global', kind])
      },
    },
    slots: {
      inject(_name, callback) {
        return callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  exported.apply(ctx)
  assert.equal(definitions.length, 1)
  assert.equal(definitions[0].id, '@local/dsh-code-changes')
  assert.equal(definitions[0].kind, 'code-changes')
  assert.equal(typeof definitions[0].title, 'function')
  assert.equal(definitions[0].guide.length, 1)
  assert.equal(definitions[0].guide[0].id, 'changes')
  assert.equal(definitions[0].guide[0].order, 15)
  assert.equal(typeof definitions[0].guide[0].icon, 'function')

  const names = registrations.map(entry => entry.options.name)
  assert.ok(names.includes('sidebar.right.pane.tab'))
  assert.ok(names.includes('sidebar.right.pane.tab.title'))
  assert.ok(names.includes('conversation.session.header.actions'))
  assert.equal(names.includes('main'), false)
  assert.equal(names.includes('sidebar.panellist'), false)
  const body = registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab')
  assert.equal(body.options.key, '@local/dsh-code-changes')
  const opener = registrations.find(entry => entry.options.name === 'conversation.session.header.actions')
  assert.equal(opener.options.id, 'code-changes-opener')
  opener.options.inject('session-42').openChanges()
  assert.deepEqual(opened, [['in', 'session-42', 'code-changes']])
})

test('zh/en dictionaries are complete and cover every literal UI key', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const zh = helpers.dictionaries.zh
  const en = helpers.dictionaries.en
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())

  const placeholders = value => [...String(value).matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
  for (const key of Object.keys(zh)) {
    assert.deepEqual(placeholders(zh[key]), placeholders(en[key]), `placeholder mismatch for ${key}`)
  }
  const used = new Set([...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1]))
  for (const key of used) {
    assert.ok(Object.hasOwn(zh, key), `missing zh key: ${key}`)
    assert.ok(Object.hasOwn(en, key), `missing en key: ${key}`)
  }
  for (const status of ['modified', 'added', 'deleted', 'renamed', 'untracked', 'conflicted']) {
    assert.ok(Object.hasOwn(zh, `status.${status}`))
    assert.ok(Object.hasOwn(en, `status.${status}`))
  }
  assert.deepEqual(Array.from(helpers.CONVENTIONAL_IDS), ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'])
  for (const id of helpers.CONVENTIONAL_IDS) {
    assert.ok(Object.hasOwn(zh, `type.${id}.label`), `missing zh type label: ${id}`)
    assert.ok(Object.hasOwn(zh, `type.${id}.description`), `missing zh type description: ${id}`)
    assert.ok(Object.hasOwn(en, `type.${id}.label`), `missing en type label: ${id}`)
    assert.ok(Object.hasOwn(en, `type.${id}.description`), `missing en type description: ${id}`)
  }
})

test('client mirrors type detection and swaps conventional prefixes', () => {
  assert.equal(helpers.detectCommitType([{ path: 'docs/a.md', status: 'modified' }]), 'docs')
  assert.equal(helpers.detectCommitType([{ path: '.github/workflows/ci.yml', status: 'modified' }]), 'ci')
  assert.equal(helpers.detectCommitType([{ path: 'package.json', status: 'modified' }]), 'build')
  assert.equal(helpers.detectCommitType([{ path: 'tests/a.test.js', status: 'modified' }]), 'test')
  assert.equal(helpers.detectCommitType([{ path: 'src/a.js', status: 'untracked' }]), 'feat')
  assert.equal(helpers.detectCommitType([{ path: 'src/a.js', status: 'modified' }]), 'refactor')

  const original = 'feat: 更新 plan.js\n\n- 修改: plan.js'
  assert.equal(helpers.applyTypePrefix(original, 'fix'), 'fix: 更新 plan.js\n\n- 修改: plan.js')
  assert.equal(helpers.applyTypePrefix('feat(ui): add panel', 'refactor'), 'refactor: add panel')
  assert.equal(helpers.applyTypePrefix(original, 'bogus'), original)
  assert.equal(helpers.applyTypePrefix('', 'feat'), '')
})
