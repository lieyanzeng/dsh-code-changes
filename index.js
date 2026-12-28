/**
 * Host half of the code-changes plugin.
 *
 * Five same-origin routes expose local change inspection and the explicit
 * commit/push actions. The browser sends only a Session or Workspace id and a
 * file path returned by this plugin; the Host resolves the directory and runs
 * Git without a shell. No credentials or arbitrary filesystem paths cross the API.
 */

import { GitError, GitService } from './git.js'
import { buildCommitMessage, CONVENTIONAL_TYPES, detectCommitType } from './generate.js'

const API = '/api/dsh-code-changes'
const BODY_LIMIT = 16 * 1024

/** Host services used by the routes. */
export const inject = ['webServer', 'workspaceRegistry', 'sessions', 'workingDirectory']

function sameOriginRequest(req) {
  const headers = req?.headers ?? {}
  const site = headers['sec-fetch-site']
  if (typeof site === 'string' && site !== '') return site === 'same-origin' || site === 'none'
  const origin = headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  try {
    return new URL(origin).host === String(headers.host ?? '')
  } catch {
    return false
  }
}

function jsonRequest(req) {
  return /^application\/json\s*(?:;|$)/i.test(String(req?.headers?.['content-type'] ?? ''))
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'no-referrer')
  res.setHeader('content-length', Buffer.byteLength(body))
  res.end(body)
}

function fail(code, message, details) {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(details && Object.keys(details).length > 0 ? { details } : {}),
    },
  }
}

async function readJsonBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > BODY_LIMIT) {
      const error = new Error('request body is too large')
      error.code = 'TOO_LARGE'
      throw error
    }
    chunks.push(buffer)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      const error = new Error('JSON body must be an object')
      error.code = 'INVALID_JSON'
      throw error
    }
    return value
  } catch (error) {
    if (error.code === 'INVALID_JSON') throw error
    const invalid = new Error('JSON body is malformed')
    invalid.code = 'INVALID_JSON'
    throw invalid
  }
}

const STATUS_BY_CODE = {
  BAD_REQUEST: 400,
  INVALID_JSON: 400,
  FORBIDDEN: 403,
  WORKSPACE_NOT_FOUND: 404,
  SESSION_NOT_FOUND: 404,
  FILE_NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  NOT_REPO: 409,
  NO_CHANGES: 409,
  NO_STAGED_CHANGES: 409,
  WORKSPACE_UNAVAILABLE: 409,
  UNSUPPORTED_HOST: 409,
  DETACHED_HEAD: 409,
  NO_REMOTE: 409,
  NO_UPSTREAM: 409,
  NO_COMMITS: 409,
  EMPTY_MESSAGE: 422,
  MESSAGE_TOO_LONG: 422,
  INVALID_TYPE: 422,
  TOO_LARGE: 413,
  JSON_ONLY: 415,
  GIT_NOT_FOUND: 503,
  GIT_TIMEOUT: 504,
  GIT_FAILED: 502,
  COMMIT_FAILED: 502,
  PUSH_FAILED: 502,
}

function workspaceTarget(ctx, workspace) {
  let dir
  try {
    dir = ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
  } catch {
    throw new GitError('WORKSPACE_UNAVAILABLE', 'The workspace directory is unavailable.')
  }
  if (typeof dir !== 'string' || dir.length === 0) {
    throw new GitError('WORKSPACE_UNAVAILABLE', 'The workspace directory is unavailable.')
  }
  return {
    dir,
    info: { id: workspace.id, title: workspace.title, path: dir },
  }
}

function resolveWorkspace(ctx, workspaceId) {
  if (typeof workspaceId !== 'string' || workspaceId.length === 0 || workspaceId.length > 256) {
    throw new GitError('BAD_REQUEST', 'workspaceId is required.')
  }
  const workspace = ctx.workspaceRegistry.get(workspaceId)
  if (workspace === undefined) throw new GitError('WORKSPACE_NOT_FOUND', 'The workspace no longer exists.')
  return workspaceTarget(ctx, workspace)
}

function resolveLiveSession(ctx, sessionId) {
  if (typeof ctx.sessions?.get !== 'function' || typeof ctx.workingDirectory?.get !== 'function') return undefined
  const session = ctx.sessions.get(sessionId)
  if (session === undefined || session === null) return undefined
  if (typeof ctx.workingDirectory.host === 'function' && ctx.workingDirectory.host(session) !== undefined) {
    throw new GitError('UNSUPPORTED_HOST', 'This Session uses a non-local execution host.')
  }
  let dir
  try {
    dir = ctx.workingDirectory.get(session)
  } catch {
    dir = undefined
  }
  if (typeof dir !== 'string' || dir.length === 0) {
    throw new GitError('WORKSPACE_UNAVAILABLE', 'The Session working directory is unavailable.')
  }
  let workspace
  try {
    workspace = ctx.workspaceRegistry.resolveBySession?.(sessionId)
  } catch {
    workspace = undefined
  }
  return {
    dir,
    info: { id: workspace?.id ?? null, title: workspace?.title ?? '', path: dir },
  }
}

/**
 * Resolve the directory for one request. A session-scoped tab prefers the live
 * Session's working directory (including worktrees), then its Workspace's main
 * directory while the Session is retained but not live.
 */
function resolveTarget(ctx, input = {}) {
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId : ''
  if (sessionId !== '') {
    if (sessionId.length > 256) throw new GitError('BAD_REQUEST', 'sessionId is invalid.')
    const live = resolveLiveSession(ctx, sessionId)
    if (live !== undefined) return live
    if (typeof input.workspaceId === 'string' && input.workspaceId !== '') {
      return resolveWorkspace(ctx, input.workspaceId)
    }
    let workspace
    try {
      workspace = ctx.workspaceRegistry.resolveBySession?.(sessionId)
    } catch {
      workspace = undefined
    }
    if (workspace !== undefined && workspace !== null) return workspaceTarget(ctx, workspace)
    throw new GitError('SESSION_NOT_FOUND', 'The Session is not live and has no available workspace.')
  }
  return resolveWorkspace(ctx, input.workspaceId)
}

function withWorkspace(state, workspaceInfo) {
  return { ...state, workspace: workspaceInfo }
}

function normalizeCommitType(requested, files) {
  if (requested === undefined || requested === null || requested === '' || requested === 'auto') {
    return detectCommitType(files)
  }
  const type = String(requested)
  if (!CONVENTIONAL_TYPES.includes(type)) {
    throw new GitError('INVALID_TYPE', `Unknown commit type: ${type.slice(0, 48)}`)
  }
  return type
}

function selectedCommit(state, includeUnstaged, locale, requestedType) {
  const files = includeUnstaged ? state.changes : state.changes.filter(change => change.staged)
  if (files.length === 0) {
    throw new GitError(
      includeUnstaged ? 'NO_CHANGES' : 'NO_STAGED_CHANGES',
      includeUnstaged ? 'There are no local changes to commit.' : 'There are no staged changes to commit.',
    )
  }
  const type = normalizeCommitType(requestedType, files)
  const message = buildCommitMessage({
    files,
    additions: includeUnstaged ? state.stats.additions : state.stats.stagedAdditions,
    deletions: includeUnstaged ? state.stats.deletions : state.stats.stagedDeletions,
    locale,
    type,
  })
  return { message, type }
}

/**
 * Register the package's same-origin routes.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host plugin context.
 * @param {{ git?: GitService }} [options] Test seam for the Git implementation.
 */
export function apply(ctx, options = {}) {
  const git = options.git ?? new GitService()
  const queues = new Map()

  const enqueue = (key, operation) => {
    const previous = queues.get(key) ?? Promise.resolve()
    const result = previous.catch(() => {}).then(operation)
    const guard = result.catch(() => {})
    queues.set(key, guard)
    void guard.finally(() => {
      if (queues.get(key) === guard) queues.delete(key)
    })
    return result
  }

  const requestGuard = (req, res, method) => {
    if (req.method !== method) {
      sendJson(res, 405, fail('METHOD_NOT_ALLOWED', `Use ${method}.`))
      return false
    }
    if (!sameOriginRequest(req)) {
      sendJson(res, 403, fail('FORBIDDEN', 'A same-origin request is required.'))
      return false
    }
    if (method === 'POST' && !jsonRequest(req)) {
      sendJson(res, 415, fail('JSON_ONLY', 'An application/json request is required.'))
      return false
    }
    return true
  }

  const execute = async (res, operation) => {
    try {
      sendJson(res, 200, { ok: true, value: await operation() })
    } catch (error) {
      if (error instanceof GitError) {
        const status = STATUS_BY_CODE[error.code] ?? 500
        sendJson(res, status, fail(error.code, error.message, error.details))
        return
      }
      // Keep an unexpected failure stable and free of stack traces or filesystem paths.
      console.error('[dsh-code-changes] unexpected failure:', error)
      sendJson(res, 500, fail('INTERNAL_ERROR', 'The code-changes service could not complete the request.'))
    }
  }

  const guarded = handler => (req, res) => {
    void handler(req, res).catch((error) => {
      if (!res.headersSent) {
        sendJson(res, 500, fail('INTERNAL_ERROR', 'The code-changes service could not complete the request.'))
      } else {
        res.end()
      }
    })
  }

  const register = (path, handler) => {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: `${API}${path}`,
      handler: guarded(handler),
    }))
  }

  register('/state', async (req, res) => {
    if (!requestGuard(req, res, 'GET')) return
    const url = new URL(req.url ?? '/', 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const workspaceId = url.searchParams.get('workspaceId') ?? ''
    await execute(res, async () => {
      const { dir, info } = resolveTarget(ctx, { sessionId, workspaceId })
      const state = await git.inspect(dir)
      return withWorkspace(state, info)
    })
  })

  register('/diff', async (req, res) => {
    if (!requestGuard(req, res, 'GET')) return
    const url = new URL(req.url ?? '/', 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const workspaceId = url.searchParams.get('workspaceId') ?? ''
    const file = url.searchParams.get('path') ?? ''
    await execute(res, async () => {
      const { dir } = resolveTarget(ctx, { sessionId, workspaceId })
      return await git.diff(dir, file)
    })
  })

  register('/generate', async (req, res) => {
    if (!requestGuard(req, res, 'POST')) return
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      sendJson(res, error.code === 'TOO_LARGE' ? 413 : 400, fail('BAD_REQUEST', error.message))
      return
    }
    await execute(res, async () => {
      const { dir, info } = resolveTarget(ctx, body)
      const includeUnstaged = body.includeUnstaged !== false
      const { message, type } = selectedCommit(await git.inspect(dir), includeUnstaged, body.locale, body.type)
      return { message, type, workspace: info }
    })
  })

  const readBody = async (req, res) => {
    if (!requestGuard(req, res, 'POST')) return undefined
    try {
      return await readJsonBody(req)
    } catch (error) {
      sendJson(res, error.code === 'TOO_LARGE' ? 413 : 400, fail('BAD_REQUEST', error.message))
      return undefined
    }
  }

  const actionMessage = async (dir, body, includeUnstaged) => {
    const provided = typeof body.message === 'string' ? body.message.trim() : ''
    if (provided !== '') return provided
    // Blank messages follow the same promise as the dialog: generate from the
    // exact selection that is about to be committed.
    return selectedCommit(await git.inspect(dir), includeUnstaged, body.locale, body.type).message
  }

  register('/commit', async (req, res) => {
    const body = await readBody(req, res)
    if (body === undefined) return
    await execute(res, async () => {
      const { dir, info } = resolveTarget(ctx, body)
      const includeUnstaged = body.includeUnstaged !== false
      return await enqueue(dir, async () => {
        const message = await actionMessage(dir, body, includeUnstaged)
        const result = await git.commit(dir, { message, includeUnstaged })
        return { commit: result.commit, state: withWorkspace(result.state, info) }
      })
    })
  })

  register('/push', async (req, res) => {
    const body = await readBody(req, res)
    if (body === undefined) return
    await execute(res, async () => {
      const { dir, info } = resolveTarget(ctx, body)
      return await enqueue(dir, async () => {
        const result = await git.push(dir)
        return { state: withWorkspace(result.state, info) }
      })
    })
  })

  register('/commit-push', async (req, res) => {
    const body = await readBody(req, res)
    if (body === undefined) return
    await execute(res, async () => {
      const { dir, info } = resolveTarget(ctx, body)
      const includeUnstaged = body.includeUnstaged !== false
      return await enqueue(dir, async () => {
        const message = await actionMessage(dir, body, includeUnstaged)
        try {
          const result = await git.commitAndPush(dir, { message, includeUnstaged })
          return { commit: result.commit, state: withWorkspace(result.state, info) }
        } catch (error) {
          // A partial failure has already committed. Include the resulting
          // state so the Client can update the panel even if its follow-up read fails.
          if (error instanceof GitError && error.code === 'PUSH_FAILED' && error.details?.committed) {
            try {
              error.details = { ...error.details, state: withWorkspace(await git.inspect(dir), info) }
            } catch { /* the receipt still carries the commit and push failure */ }
          }
          throw error
        }
      })
    })
  })
}
