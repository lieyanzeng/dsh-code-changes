/**
 * Git operations for the code-changes plugin.
 *
 * All commands use argument arrays (never a shell), take the repository from
 * a Host-owned workspace directory, and keep the browser out of path or ref
 * selection. Mutating operations are serialized by the caller.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const EMPTY_TREE = {
  sha1: '4b825dc642cb6eb9a060e54bf8d69288fbee4904',
  sha256: '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321',
}
const OUTPUT_LIMIT = 8 * 1024 * 1024
const DIFF_LIMIT = 600 * 1024
const STATUS_TIMEOUT = 15_000
const COMMIT_TIMEOUT = 60_000
const PUSH_TIMEOUT = 120_000

/** Stable error shape shared by the Git service, the routes, and their tests. */
export class GitError extends Error {
  /**
   * @param {string} code Stable client-facing code.
   * @param {string} message Human-readable detail.
   * @param {{ details?: Record<string, unknown>, stderr?: string, exitCode?: number | string | null }} [extra]
   */
  constructor(code, message, extra = {}) {
    super(message)
    this.name = 'GitError'
    this.code = code
    this.details = extra.details ?? {}
    if (extra.stderr !== undefined) this.stderr = extra.stderr
    if (extra.exitCode !== undefined) this.exitCode = extra.exitCode
  }
}

/** Remove credential-bearing URL fragments and bound Git diagnostics. */
export function sanitizeGitMessage(value) {
  let text = String(value ?? '').replace(/\r\n/g, '\n').trim()
  text = text.replace(/(\b(?:https?|ssh|git):\/\/)([^@\s/]+)@/gi, '$1***@')
  text = text.replace(/([?&](?:token|access_token|password|passwd|pwd)=)[^&\s]+/gi, '$1***')
  const lines = text.split('\n').map(line => line.trimEnd()).filter(Boolean)
  const cleaned = lines.join('\n')
  return cleaned.length > 1400 ? `${cleaned.slice(0, 1400)}…` : cleaned
}

function gitEnvironment() {
  const env = { ...process.env }
  env.GIT_TERMINAL_PROMPT = '0'
  // Askpass helpers must not block a UI action on an invisible prompt.
  delete env.SSH_ASKPASS
  delete env.GIT_ASKPASS
  return env
}

/**
 * Execute one git process and return its exit status instead of rejecting on
 * ordinary Git failures such as "not a repository" or a missing upstream.
 * Spawn-level failures (Git absent or a timeout) throw immediately.
 */
function runRaw(cwd, args, options = {}) {
  const timeout = options.timeout ?? STATUS_TIMEOUT
  const maxBuffer = options.maxBuffer ?? OUTPUT_LIMIT
  const argv = ['--no-pager', '--literal-pathspecs', '-c', 'core.quotepath=false', '-C', cwd, ...args]
  return new Promise((resolve, reject) => {
    execFile('git', argv, {
      cwd,
      env: gitEnvironment(),
      windowsHide: true,
      timeout,
      maxBuffer,
      encoding: options.encoding ?? 'utf8',
    }, (error, stdout, stderr) => {
      if (error && error.code === 'ENOENT') {
        reject(new GitError('GIT_NOT_FOUND', 'Git was not found. Install Git and make it available to DSH.'))
        return
      }
      if (error && error.killed) {
        reject(new GitError('GIT_TIMEOUT', `Git did not finish within ${Math.round(timeout / 1000)} seconds.`))
        return
      }
      resolve({
        ok: error === null,
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: typeof stdout === 'string' ? stdout : stdout?.toString?.(options.encoding ?? 'utf8') ?? '',
        stderr: typeof stderr === 'string' ? stderr : stderr?.toString?.('utf8') ?? '',
      })
    })
  })
}

function requireOk(result, action) {
  if (result.ok) return result.stdout
  const detail = sanitizeGitMessage(result.stderr || result.stdout)
  throw new GitError('GIT_FAILED', detail || `${action} failed.`, {
    stderr: detail,
    exitCode: result.code,
  })
}

function countTextLines(text) {
  if (text.length === 0) return 0
  let lines = 0
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) lines += 1
  }
  return text.charCodeAt(text.length - 1) === 10 ? lines : lines + 1
}

/** Count LF-delimited lines and detect NUL bytes without loading whole files. */
async function inspectWorkingFile(file) {
  let handle
  try {
    handle = await fs.open(file, 'r')
    const buffer = Buffer.allocUnsafe(64 * 1024)
    let lines = 0
    let bytes = 0
    let last = -1
    let binary = false
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      for (let i = 0; i < bytesRead; i += 1) {
        const byte = buffer[i]
        if (byte === 0) binary = true
        if (byte === 10) lines += 1
        last = byte
      }
      bytes += bytesRead
    }
    if (bytes > 0 && last !== 10) lines += 1
    return { binary, lines, bytes }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { binary: false, lines: 0, bytes: 0, missing: true }
    throw error
  } finally {
    await handle?.close().catch(() => {})
  }
}

/**
 * Parse `git status --porcelain=v1 -z` including reversed rename fields.
 * @returns {Array<{ path: string, oldPath?: string, x: string, y: string, conflict: boolean, staged: boolean, unstaged: boolean }>}
 */
export function parsePorcelainZ(output) {
  const tokens = output.split('\0')
  const entries = []
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    index += 1
    if (token.length < 4) continue
    const x = token[0]
    const y = token[1]
    if (x === '!' && y === '!') continue
    const file = token.slice(3)
    const renamed = x === 'R' || x === 'C' || y === 'R' || y === 'C'
    const oldPath = renamed ? (tokens[index] ?? '') : undefined
    if (renamed) index += 1
    const untracked = x === '?' && y === '?'
    const conflict = x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')
    entries.push({
      path: file,
      ...(oldPath ? { oldPath } : {}),
      x,
      y,
      conflict,
      staged: !untracked && x !== ' ' && x !== '?',
      unstaged: untracked || (y !== ' ' && y !== '?'),
    })
  }
  return entries
}

/**
 * Parse `git diff --numstat -z`, including rename records whose pathname is an
 * empty field followed by old and new pathnames.
 * @returns {Map<string, { additions: number, deletions: number, binary: boolean }>}
 */
export function parseNumstatZ(output) {
  const tokens = output.split('\0')
  const result = new Map()
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    index += 1
    if (token === '') continue
    const first = token.indexOf('\t')
    const second = token.indexOf('\t', first + 1)
    if (first < 0 || second < 0) continue
    const rawAdditions = token.slice(0, first)
    const rawDeletions = token.slice(first + 1, second)
    let file = token.slice(second + 1)
    if (file === '') {
      // With -z and rename detection the old path comes first, then the new path.
      index += 1
      file = tokens[index] ?? ''
      index += 1
    }
    if (file === '') continue
    const binary = rawAdditions === '-' || rawDeletions === '-'
    result.set(file, {
      additions: binary ? 0 : Number(rawAdditions),
      deletions: binary ? 0 : Number(rawDeletions),
      binary,
    })
  }
  return result
}

function countStat(map) {
  let additions = 0
  let deletions = 0
  let binary = 0
  for (const item of map.values()) {
    additions += item.additions
    deletions += item.deletions
    if (item.binary) binary += 1
  }
  return { additions, deletions, binary }
}

function statusKind(entry) {
  if (entry.conflict) return 'conflicted'
  if (entry.x === '?' && entry.y === '?') return 'untracked'
  if (entry.x === 'R' || entry.y === 'R' || entry.x === 'C') return 'renamed'
  if (entry.x === 'A' || entry.y === 'A') return 'added'
  if (entry.x === 'D' || entry.y === 'D') return 'deleted'
  return 'modified'
}

/** Git implementation over one local workspace directory. */
export class GitService {
  /**
   * Read the complete local-change state for one workspace.
   * @param {string} workspaceDir Existing local workspace directory.
   */
  async inspect(workspaceDir) {
    if (!workspaceDir || typeof workspaceDir !== 'string') {
      throw new GitError('WORKSPACE_UNAVAILABLE', 'The workspace directory is unavailable.')
    }
    let dirStat
    try {
      dirStat = await fs.stat(workspaceDir)
    } catch {
      throw new GitError('WORKSPACE_UNAVAILABLE', 'The workspace directory is unavailable.')
    }
    if (!dirStat.isDirectory()) {
      throw new GitError('WORKSPACE_UNAVAILABLE', 'The workspace path is not a directory.')
    }

    const top = await runRaw(workspaceDir, ['rev-parse', '--show-toplevel'], { timeout: STATUS_TIMEOUT })
    if (!top.ok) {
      const detail = sanitizeGitMessage(top.stderr)
      if (/not a git repository/i.test(detail)) return this.notRepositoryState(workspaceDir)
      // A directory outside a repository exits non-zero with the same phrase on
      // all supported Git releases; anything else is a real failure.
      if (top.code === 128 && !detail) return this.notRepositoryState(workspaceDir)
      throw new GitError('GIT_FAILED', detail || 'Unable to read the Git repository.', {
        stderr: detail,
        exitCode: top.code,
      })
    }
    const root = path.resolve(top.stdout.trim())
    const statusResult = await runRaw(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
    requireOk(statusResult, 'git status')
    const entries = parsePorcelainZ(statusResult.stdout)

    const branchResult = await runRaw(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
    const branch = branchResult.ok && branchResult.stdout.trim() ? branchResult.stdout.trim() : null

    const headResult = await runRaw(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])
    const hasHead = headResult.ok && /^[0-9a-f]{40,64}$/i.test(headResult.stdout.trim())
    const headOid = hasHead ? headResult.stdout.trim() : null
    const headShort = hasHead ? headOid.slice(0, 7) : null

    let objectFormat = 'sha1'
    if (!hasHead) {
      const formatResult = await runRaw(root, ['rev-parse', '--show-object-format'])
      if (formatResult.ok && formatResult.stdout.trim() === 'sha256') objectFormat = 'sha256'
    }
    const baseOid = hasHead ? headOid : EMPTY_TREE[objectFormat]

    const upstreamResult = await runRaw(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'])
    const upstream = upstreamResult.ok && upstreamResult.stdout.trim() ? upstreamResult.stdout.trim() : null
    let ahead = 0
    let behind = 0
    if (hasHead && upstream) {
      const count = await runRaw(root, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])
      if (count.ok) {
        const match = /^(\d+)\s+(\d+)/.exec(count.stdout.trim())
        if (match) {
          ahead = Number(match[1])
          behind = Number(match[2])
        }
      }
    }
    const remotesResult = await runRaw(root, ['remote'])
    const remotes = remotesResult.ok
      ? remotesResult.stdout.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
      : []

    const [combinedResult, stagedResult, unstagedResult] = await Promise.all([
      runRaw(root, ['diff', '--numstat', '-z', baseOid]),
      runRaw(root, ['diff', '--cached', '--numstat', '-z']),
      runRaw(root, ['diff', '--numstat', '-z']),
    ])
    requireOk(combinedResult, 'git diff')
    requireOk(stagedResult, 'git diff --cached')
    requireOk(unstagedResult, 'git diff')
    const combinedStats = parseNumstatZ(combinedResult.stdout)
    const stagedStats = parseNumstatZ(stagedResult.stdout)
    const unstagedStats = parseNumstatZ(unstagedResult.stdout)

    const changes = []
    for (const entry of entries) {
      const kind = statusKind(entry)
      const absolute = path.join(root, entry.path)
      let working = null
      if (kind === 'untracked') {
        working = await inspectWorkingFile(absolute)
        if (working.binary) combinedStats.set(entry.path, { additions: 0, deletions: 0, binary: true })
        else combinedStats.set(entry.path, { additions: working.lines, deletions: 0, binary: false })
      }
      let fileInfo
      if (kind === 'untracked') {
        fileInfo = working ?? { binary: false, lines: 0, bytes: 0 }
        if (fileInfo.binary) unstagedStats.set(entry.path, { additions: 0, deletions: 0, binary: true })
        else unstagedStats.set(entry.path, { additions: fileInfo.lines, deletions: 0, binary: false })
      }
      const stat = combinedStats.get(entry.path) ?? { additions: 0, deletions: 0, binary: false }
      let mtimeMs = 0
      let size = 0
      try {
        const s = await fs.stat(absolute)
        mtimeMs = s.mtimeMs
        size = s.size
      } catch { /* deleted file */ }
      changes.push({
        path: entry.path,
        ...(entry.oldPath ? { oldPath: entry.oldPath } : {}),
        status: kind,
        staged: entry.staged,
        unstaged: entry.unstaged,
        additions: stat.additions,
        deletions: stat.deletions,
        binary: stat.binary,
        mtimeMs,
        size,
      })
    }
    changes.sort((a, b) => a.path.localeCompare(b.path))
    const fingerprintChanges = changes.map(change => {
      const entry = entries.find(candidate => candidate.path === change.path)
      return [
        change.path, change.status, change.staged, change.unstaged,
        change.additions, change.deletions, change.binary,
        entry?.x ?? '', entry?.y ?? '',
      ]
    })
    const fingerprintHash = createHash('sha1').update(JSON.stringify({ baseOid, branch, upstream, fingerprintChanges }))
    // Timestamps detect an in-place edit whose status and line counts did not
    // change; deleted files contribute a stable zero.
    for (const stat of await Promise.all(changes.map(async change => {
      try {
        const s = await fs.stat(path.join(root, change.path))
        return [change.path, s.mtimeMs, s.size]
      } catch {
        return [change.path, 0, 0]
      }
    }))) {
      fingerprintHash.update(JSON.stringify(stat))
    }
    for (const change of changes) {
      // Filesystem metadata feeds only the in-memory fingerprint above.
      delete change.mtimeMs
      delete change.size
    }
    const fingerprint = fingerprintHash.digest('hex')

    const stagedTotal = countStat(stagedStats)
    const unstagedTotal = countStat(unstagedStats)
    const combinedTotal = countStat(combinedStats)
    const stagedFiles = changes.filter(change => change.staged).length
    const unstagedFiles = changes.filter(change => change.unstaged).length

    return {
      status: 'ready',
      repo: {
        root,
        name: path.basename(root),
        branch,
        detached: branch === null,
        hasHead: hasHead === true,
        head: headShort,
        primaryOid: headOid,
        baseOid,
        upstream,
        ahead,
        behind,
        remotes,
      },
      changes,
      stats: {
        files: changes.length,
        additions: combinedTotal.additions,
        deletions: combinedTotal.deletions,
        binary: combinedTotal.binary,
        stagedFiles,
        stagedAdditions: stagedTotal.additions,
        stagedDeletions: stagedTotal.deletions,
        unstagedFiles,
        unstagedAdditions: unstagedTotal.additions,
        unstagedDeletions: unstagedTotal.deletions,
      },
      fingerprint,
      readAt: Date.now(),
    }
  }

  notRepositoryState(workspaceDir) {
    return {
      status: 'not-repo',
      repo: null,
      changes: [],
      stats: {
        files: 0, additions: 0, deletions: 0, binary: 0,
        stagedFiles: 0, stagedAdditions: 0, stagedDeletions: 0,
        unstagedFiles: 0, unstagedAdditions: 0, unstagedDeletions: 0,
      },
      fingerprint: createHash('sha1').update(`${workspaceDir}:not-repo`).digest('hex'),
      readAt: Date.now(),
    }
  }

  /**
   * Return the unified diff for one file in the current local-change state.
   * @param {string} workspaceDir Existing local workspace directory.
   * @param {string} wantedPath Repository-relative path returned by inspect().
   */
  async diff(workspaceDir, wantedPath) {
    if (typeof wantedPath !== 'string' || wantedPath.length === 0 || wantedPath.length > 4096) {
      throw new GitError('FILE_NOT_FOUND', 'Choose a changed file first.')
    }
    const state = await this.inspect(workspaceDir)
    if (state.status !== 'ready') throw new GitError('NOT_REPO', 'This workspace is not a Git repository.')
    const change = state.changes.find(candidate => candidate.path === wantedPath)
    if (!change) throw new GitError('FILE_NOT_FOUND', 'The file is no longer changed.')
    const root = state.repo.root
    const base = state.repo.baseOid
    const absolute = path.join(root, change.path)

    if (change.binary) {
      return {
        path: change.path,
        ...(change.oldPath ? { oldPath: change.oldPath } : {}),
        status: change.status,
        binary: true,
        diff: '',
        additions: change.additions,
        deletions: change.deletions,
        oldLineCount: null,
        newLineCount: null,
        truncated: false,
      }
    }

    let diffText = ''
    let oldLineCount = null
    let newLineCount = null
    if (change.status === 'untracked') {
      const working = await inspectWorkingFile(absolute)
      if (working.binary) {
        return {
          path: change.path, status: change.status, binary: true, diff: '',
          additions: 0, deletions: 0, oldLineCount: 0, newLineCount: null, truncated: false,
        }
      }
      let content = ''
      try { content = await fs.readFile(absolute, 'utf8') } catch { content = '' }
      oldLineCount = 0
      newLineCount = countTextLines(content)
      if (oldLineCount === newLineCount && newLineCount === 0) {
        diffText = `diff --git a/${change.path} b/${change.path}\nnew file mode 100644\n--- /dev/null\n+++ b/${change.path}\n`
      } else {
        const lines = content.split('\n')
        if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
        const body = lines.map(line => `+${line}`).join('\n')
        diffText = `diff --git a/${change.path} b/${change.path}\nnew file mode 100644\n--- /dev/null\n+++ b/${change.path}\n@@ -0,0 +1,${lines.length} @@\n${body}${lines.length > 0 ? '\n' : ''}`
      }
    } else {
      const pathArgs = change.oldPath ? [change.oldPath, change.path] : [change.path]
      const result = await runRaw(root, ['diff', '--no-color', '--no-ext-diff', '--unified=3', '--find-renames', base, '--', ...pathArgs])
      if (!result.ok) {
        throw new GitError('GIT_FAILED', sanitizeGitMessage(result.stderr) || 'Unable to read the file diff.', {
          stderr: sanitizeGitMessage(result.stderr),
          exitCode: result.code,
        })
      }
      diffText = result.stdout
      if (/^Binary files .* differ$/m.test(diffText)) {
        return {
          path: change.path, ...(change.oldPath ? { oldPath: change.oldPath } : {}),
          status: change.status, binary: true, diff: '', additions: change.additions, deletions: change.deletions,
          oldLineCount: null, newLineCount: null, truncated: false,
        }
      }
      const oldPath = change.oldPath ?? change.path
      if (change.status === 'added') oldLineCount = 0
      else {
        try {
          const blob = await runRaw(root, ['show', `${base}:${oldPath}`], { maxBuffer: 4 * 1024 * 1024 })
          if (blob.ok) oldLineCount = countTextLines(blob.stdout)
        } catch { /* line count is optional */ }
      }
      if (change.status === 'deleted') newLineCount = 0
      else {
        try {
          const working = await inspectWorkingFile(absolute)
          if (!working.missing) newLineCount = working.lines
        } catch { /* line count is optional */ }
      }
    }

    let truncated = false
    if (diffText.length > DIFF_LIMIT) {
      const cut = diffText.lastIndexOf('\n', DIFF_LIMIT)
      diffText = `${diffText.slice(0, cut > 0 ? cut : DIFF_LIMIT)}\n... (diff truncated)\n`
      truncated = true
    }
    return {
      path: change.path,
      ...(change.oldPath ? { oldPath: change.oldPath } : {}),
      status: change.status,
      binary: false,
      diff: diffText,
      additions: change.additions,
      deletions: change.deletions,
      oldLineCount,
      newLineCount,
      truncated,
    }
  }

  /** Validate and normalize a commit message before passing it as one Git argument. */
  static normalizeMessage(message) {
    if (typeof message !== 'string') throw new GitError('EMPTY_MESSAGE', 'Enter or generate a commit message.')
    const normalized = message.replace(/\r\n/g, '\n').trim()
    if (normalized.length === 0) throw new GitError('EMPTY_MESSAGE', 'Enter or generate a commit message.')
    if (normalized.length > 8000) throw new GitError('MESSAGE_TOO_LONG', 'The commit message is too long (maximum 8000 characters).')
    return normalized
  }

  /** Create one commit, staging all changes first when requested. */
  async commit(workspaceDir, { message, includeUnstaged = true } = {}) {
    const normalized = GitService.normalizeMessage(message)
    const before = await this.inspect(workspaceDir)
    if (before.status !== 'ready') throw new GitError('NOT_REPO', 'This workspace is not a Git repository.')
    const hasWork = includeUnstaged ? before.changes.length > 0 : before.stats.stagedFiles > 0
    if (!hasWork) {
      throw new GitError(
        includeUnstaged ? 'NO_CHANGES' : 'NO_STAGED_CHANGES',
        includeUnstaged ? 'There are no local changes to commit.' : 'There are no staged changes to commit.',
      )
    }
    const root = before.repo.root
    if (includeUnstaged) {
      const add = await runRaw(root, ['add', '-A', '--', '.'])
      if (!add.ok) {
        throw new GitError('COMMIT_FAILED', `Unable to stage changes: ${sanitizeGitMessage(add.stderr) || 'git add failed'}`, {
          stderr: sanitizeGitMessage(add.stderr), exitCode: add.code,
        })
      }
    }
    const result = await runRaw(root, ['commit', '-m', normalized], { timeout: COMMIT_TIMEOUT })
    if (!result.ok) {
      const detail = sanitizeGitMessage(result.stderr || result.stdout)
      if (/nothing (?:added )?to commit/i.test(detail)) {
        throw new GitError(includeUnstaged ? 'NO_CHANGES' : 'NO_STAGED_CHANGES', detail)
      }
      throw new GitError('COMMIT_FAILED', detail || 'Git could not create the commit.', {
        stderr: detail, exitCode: result.code,
      })
    }
    const hashResult = await runRaw(root, ['rev-parse', '--short', 'HEAD'])
    const subjectResult = await runRaw(root, ['show', '-s', '--format=%s', 'HEAD'])
    const commit = {
      hash: hashResult.ok ? hashResult.stdout.trim() : '',
      subject: subjectResult.ok ? subjectResult.stdout.trim() : normalized.split('\n')[0],
    }
    return { commit, state: await this.inspect(workspaceDir) }
  }

  /** Push the current branch, setting an upstream on its first push when possible. */
  async push(workspaceDir) {
    const before = await this.inspect(workspaceDir)
    if (before.status !== 'ready') throw new GitError('NOT_REPO', 'This workspace is not a Git repository.')
    if (!before.repo.hasHead) throw new GitError('NO_COMMITS', 'Create a commit before pushing.')
    if (before.repo.detached || !before.repo.branch) throw new GitError('DETACHED_HEAD', 'Check out a branch before pushing.')
    const root = before.repo.root
    let args
    if (before.repo.upstream) {
      args = ['push']
    } else if (before.repo.remotes.length === 0) {
      throw new GitError('NO_REMOTE', 'No Git remote is configured for this repository.')
    } else if (before.repo.remotes.length > 1) {
      throw new GitError('NO_UPSTREAM', 'The branch has no upstream and the repository has several remotes. Set an upstream branch first.')
    } else {
      args = ['push', '--set-upstream', before.repo.remotes[0], `HEAD:refs/heads/${before.repo.branch}`]
    }
    const result = await runRaw(root, args, { timeout: PUSH_TIMEOUT })
    if (!result.ok) {
      const detail = sanitizeGitMessage(result.stderr || result.stdout)
      throw new GitError('PUSH_FAILED', detail || 'Git could not push the branch.', {
        stderr: detail, exitCode: result.code,
      })
    }
    return { state: await this.inspect(workspaceDir) }
  }

  /** Commit, then push. A push failure reports the commit that already exists. */
  async commitAndPush(workspaceDir, options = {}) {
    const committed = await this.commit(workspaceDir, options)
    try {
      const pushed = await this.push(workspaceDir)
      return { commit: committed.commit, state: pushed.state }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      const failure = new GitError(
        'PUSH_FAILED',
        `Changes were committed as ${committed.commit.hash || 'HEAD'} (${committed.commit.subject}), but push failed: ${detail}`,
        { details: { committed: true, commit: committed.commit, pushMessage: detail }, stderr: error?.stderr },
      )
      throw failure
    }
  }
}
