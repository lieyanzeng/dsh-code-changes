import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { apply } from '../index.js'

const API = '/api/dsh-code-changes'

function gitCli(cwd, args) {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'DSH Route Test',
      GIT_AUTHOR_EMAIL: 'route-test@example.invalid',
      GIT_COMMITTER_NAME: 'DSH Route Test',
      GIT_COMMITTER_EMAIL: 'route-test@example.invalid',
    },
  }).trim()
}

async function createRepo(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-code-changes-routes-'))
  t.after(async () => { await fs.rm(base, { recursive: true, force: true }) })
  const repo = path.join(base, 'repo')
  await fs.mkdir(repo)
  gitCli(repo, ['init', '-q', '-b', 'main'])
  gitCli(repo, ['config', 'user.name', 'DSH Route Test'])
  gitCli(repo, ['config', 'user.email', 'route-test@example.invalid'])
  gitCli(repo, ['config', 'commit.gpgsign', 'false'])
  gitCli(repo, ['config', 'core.autocrlf', 'false'])
  await fs.writeFile(path.join(repo, 'README.md'), 'first\n', 'utf8')
  gitCli(repo, ['add', '-A'])
  gitCli(repo, ['commit', '-q', '-m', 'Initial commit'])
  return { base, repo }
}

function createHost(repo, options = {}) {
  const routes = new Map()
  const workspace = { id: 'workspace-1', title: 'Route test', defaultEnvironmentId: 'environment-1' }
  const session = { id: 'session-1' }
  const ctx = {
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    webServer: {
      register(route) {
        assert.equal(route.kind, 'exact')
        assert.ok(route.path.startsWith(API))
        assert.equal(routes.has(route.path), false)
        routes.set(route.path, route.handler)
        return () => routes.delete(route.path)
      },
    },
    workspaceRegistry: {
      get(id) {
        return id === 'workspace-1' ? workspace : undefined
      },
      environments: {
        mainDirectory(id) {
          assert.equal(id, 'environment-1')
          return repo
        },
      },
      resolveBySession(sessionId) {
        return sessionId === 'session-1' ? workspace : undefined
      },
    },
    sessions: {
      get(sessionId) {
        return sessionId === 'session-1' ? session : undefined
      },
    },
    workingDirectory: {
      host(owner) {
        assert.equal(owner, session)
        return options.remoteHost ? { id: 'remote', cwd: '/remote/checkout' } : undefined
      },
      get(owner) {
        assert.equal(owner, session)
        return options.sessionDir ?? repo
      },
    },
  }
  apply(ctx)
  const call = (endpoint, options = {}) => new Promise((resolve, reject) => {
    const separator = endpoint.indexOf('?')
    const routeEndpoint = separator >= 0 ? endpoint.slice(0, separator) : endpoint
    const inlineQuery = separator >= 0 ? endpoint.slice(separator) : ''
    const handler = routes.get(`${API}${routeEndpoint}`)
    if (!handler) { reject(new Error(`missing route ${endpoint}`)); return }
    const method = options.method ?? 'GET'
    const body = options.body !== undefined ? JSON.stringify(options.body) : undefined
    const req = Readable.from(body === undefined ? [] : [Buffer.from(body, 'utf8')])
    req.method = method
    req.url = `${API}${routeEndpoint}${inlineQuery}${options.query ?? ''}`
    req.headers = {
      host: '127.0.0.1:49237',
      'sec-fetch-site': 'same-origin',
      accept: 'application/json',
      ...(options.headers ?? {}),
    }
    if (body !== undefined && !Object.keys(options.headers ?? {}).some(key => key.toLowerCase() === 'content-type')) {
      req.headers['content-type'] = 'application/json'
    }
    const res = {
      statusCode: 0,
      headers: {},
      setHeader(key, value) { this.headers[key.toLowerCase()] = String(value) },
      end(chunk) {
        let parsed
        const text = chunk === undefined ? '' : String(chunk)
        try { parsed = JSON.parse(text) } catch { parsed = undefined }
        resolve({ status: this.statusCode, headers: this.headers, body: parsed, text })
      },
    }
    try {
      handler(req, res)
    } catch (error) {
      reject(error)
    }
  })
  return { routes, call }
}

test('state, generate, commit, validation and error routes work end to end', async (t) => {
  const { repo } = await createRepo(t)
  const host = createHost(repo)

  let response = await host.call('/state?workspaceId=workspace-1')
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.value.status, 'ready')
  assert.equal(response.body.value.workspace.title, 'Route test')
  assert.equal(response.headers['cache-control'], 'no-store')

  response = await host.call('/state?workspaceId=missing')
  assert.equal(response.status, 404)
  assert.equal(response.body.error.code, 'WORKSPACE_NOT_FOUND')

  response = await host.call('/state?workspaceId=workspace-1', { headers: { 'sec-fetch-site': 'cross-site' } })
  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'FORBIDDEN')

  response = await host.call('/generate', { method: 'POST', body: {}, headers: { 'content-type': 'text/plain' } })
  assert.equal(response.status, 415)
  assert.equal(response.body.error.code, 'JSON_ONLY')

  response = await host.call('/state?workspaceId=workspace-1', { method: 'POST', body: {} })
  assert.equal(response.status, 405)
  assert.equal(response.body.error.code, 'METHOD_NOT_ALLOWED')

  response = await host.call('/generate', { method: 'POST', body: { workspaceId: 'workspace-1', includeUnstaged: true, locale: 'zh' } })
  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'NO_CHANGES')

  await fs.writeFile(path.join(repo, 'README.md'), 'changed\n', 'utf8')
  await fs.writeFile(path.join(repo, 'new.js'), 'export const fresh = true\n', 'utf8')

  response = await host.call('/generate', { method: 'POST', body: { workspaceId: 'workspace-1', includeUnstaged: true, locale: 'zh' } })
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  const generated = response.body.value.message
  assert.equal(generated.split('\n')[0], 'feat: 更新 2 个文件')
  assert.equal(response.body.value.type, 'feat')
  assert.match(generated, /new\.js/)

  response = await host.call('/diff?workspaceId=workspace-1&path=new.js')
  assert.equal(response.status, 200)
  assert.match(response.body.value.diff, /\+export const fresh/)

  response = await host.call('/commit', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, message: '', locale: 'zh' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.value.commit.subject, 'feat: 更新 2 个文件')
  assert.match(response.body.value.commit.hash, /^[0-9a-f]{7,}$/)
  assert.equal(response.body.value.state.changes.length, 0)
  assert.equal(gitCli(repo, ['log', '-1', '--format=%s']), 'feat: 更新 2 个文件')

  response = await host.call('/commit', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: false, message: 'Nothing staged', locale: 'en' },
  })
  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'NO_STAGED_CHANGES')
})

test('generate and commit honor the requested convention type', async (t) => {
  const { repo } = await createRepo(t)
  const host = createHost(repo)
  await fs.writeFile(path.join(repo, 'README.md'), 'docs change\n', 'utf8')
  await fs.mkdir(path.join(repo, 'src'), { recursive: true })
  await fs.writeFile(path.join(repo, 'src', 'feat.js'), 'export const feat = true\n', 'utf8')

  let response = await host.call('/generate', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, locale: 'en', type: 'fix' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.body.value.type, 'fix')
  assert.ok(response.body.value.message.startsWith('fix: '))

  response = await host.call('/generate', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, locale: 'en', type: 'nope' },
  })
  assert.equal(response.status, 422)
  assert.equal(response.body.error.code, 'INVALID_TYPE')

  response = await host.call('/generate', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, locale: 'en', type: 'auto' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.body.value.type, 'feat')
  assert.ok(response.body.value.message.startsWith('feat: '))

  response = await host.call('/commit', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, message: '', locale: 'en', type: 'docs' },
  })
  assert.equal(response.status, 200)
  assert.ok(response.body.value.commit.subject.startsWith('docs: '))
  assert.ok(gitCli(repo, ['log', '-1', '--format=%s']).startsWith('docs: '))
})

test('session-scoped requests follow the live Session directory and reject remote hosts', async (t) => {
  const { base, repo } = await createRepo(t)
  const sessionDir = path.join(base, 'session-checkout')
  await fs.cp(repo, sessionDir, { recursive: true })
  const host = createHost(repo, { sessionDir })

  await fs.writeFile(path.join(repo, 'README.md'), 'workspace checkout\n', 'utf8')
  await fs.writeFile(path.join(sessionDir, 'README.md'), 'session checkout\n', 'utf8')

  let response = await host.call('/state?sessionId=session-1')
  assert.equal(response.status, 200)
  assert.equal(response.body.value.workspace.path, sessionDir)
  assert.equal(response.body.value.workspace.title, 'Route test')
  assert.equal(response.body.value.changes.length, 1)

  response = await host.call('/state?workspaceId=workspace-1')
  assert.equal(response.status, 200)
  assert.equal(response.body.value.workspace.path, repo)

  response = await host.call('/state?sessionId=missing-session')
  assert.equal(response.status, 404)
  assert.equal(response.body.error.code, 'SESSION_NOT_FOUND')

  const remoteHost = createHost(repo, { sessionDir, remoteHost: true })
  response = await remoteHost.call('/state?sessionId=session-1')
  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'UNSUPPORTED_HOST')
})

test('commit and push returns a partial-failure receipt, then push succeeds', async (t) => {
  const { base, repo } = await createRepo(t)
  const remote = path.join(base, 'remote.git')
  await fs.mkdir(remote)
  gitCli(remote, ['init', '-q', '--bare', '-b', 'main'])
  gitCli(repo, ['remote', 'add', 'origin', remote])
  gitCli(repo, ['push', '-q', '-u', 'origin', 'main'])
  const host = createHost(repo)

  await fs.writeFile(path.join(repo, 'README.md'), 'local commit that cannot push yet\n', 'utf8')
  gitCli(repo, ['remote', 'set-url', 'origin', path.join(base, 'missing.git')])

  let response = await host.call('/commit-push', {
    method: 'POST',
    body: { workspaceId: 'workspace-1', includeUnstaged: true, message: 'Route partial commit', locale: 'en' },
  })
  assert.equal(response.status, 502)
  assert.equal(response.body.ok, false)
  assert.equal(response.body.error.code, 'PUSH_FAILED')
  assert.equal(response.body.error.details.committed, true)
  assert.equal(response.body.error.details.commit.subject, 'Route partial commit')
  assert.match(response.body.error.details.commit.hash, /^[0-9a-f]{7,}$/)
  assert.ok(response.body.error.details.pushMessage.length > 0)
  assert.ok(response.body.error.details.state)
  assert.equal(response.body.error.details.state.changes.length, 0)
  assert.equal(response.body.error.details.state.workspace.id, 'workspace-1')
  assert.equal(gitCli(repo, ['log', '-1', '--format=%s']), 'Route partial commit')

  response = await host.call('/state?workspaceId=workspace-1')
  assert.equal(response.body.value.changes.length, 0)
  assert.equal(response.body.value.repo.ahead, 1)

  gitCli(repo, ['remote', 'set-url', 'origin', remote])
  response = await host.call('/push', { method: 'POST', body: { workspaceId: 'workspace-1' } })
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.value.state.repo.upstream, 'origin/main')
  assert.equal(response.body.value.state.repo.ahead, 0)
})
