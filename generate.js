/**
 * Deterministic, offline commit-message generation from the actual change set.
 *
 * Messages follow the Conventional Commits vocabulary: the subject is
 * `<type>: <summary>` where type is one of feat / fix / docs / style /
 * refactor / perf / test / build / ci / chore / revert. The type is detected
 * from the changed file paths and can be overridden by the caller. No diff
 * content leaves the machine and no model request is made. The result is
 * intentionally conservative: it describes what changed without inventing an
 * issue number, a scope, or a breaking-change claim it cannot verify.
 */

/** The commit types of the convention, in display order. */
export const CONVENTIONAL_TYPES = Object.freeze([
  'feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert',
])

const TYPE_SET = new Set(CONVENTIONAL_TYPES)

const LABELS = {
  zh: {
    add: '新增', remove: '删除', update: '更新',
    added: '新增', untracked: '新增', modified: '修改', deleted: '删除', renamed: '重命名', conflicted: '冲突',
    separator: '：',
    files: count => `${count} 个文件`,
    stats: (additions, deletions, count) => `变更统计：+${additions} 行 / -${deletions} 行，共 ${count} 个文件。`,
    more: count => `- 另有 ${count} 个文件未列出`,
  },
  en: {
    add: 'Add', remove: 'Remove', update: 'Update',
    added: 'Added', untracked: 'Added', modified: 'Modified', deleted: 'Deleted', renamed: 'Renamed', conflicted: 'Conflicted',
    separator: ': ',
    files: count => `${count} files`,
    stats: (additions, deletions, count) => `Change summary: +${additions} / -${deletions} lines across ${count} file${count === 1 ? '' : 's'}.`,
    more: count => `- ${count} more file${count === 1 ? '' : 's'} not listed`,
  },
}

function baseName(file) {
  const parts = String(file).split('/')
  return parts[parts.length - 1] || file
}

function languageOf(locale) {
  return typeof locale === 'string' && /^zh(?:[-_]|$)/i.test(locale.trim()) ? 'zh' : 'en'
}

// --- path classifiers shared (as rules) with the client-side picker preview ---

const DOC_PATH = /(^|\/)(docs?|documentation)(\/|$)/i
const DOC_SUFFIX = /\.(md|mdx|rst|txt|adoc)$/i
const TEST_PATH = /(^|\/)(tests?|__tests__|e2e|spec)(\/|$)/i
const TEST_SUFFIX = /\.(test|spec)\.[cm]?[jt]sx?$/i
const CI_PATH = /(^|\/)\.github\/workflows\//i
const CI_FILE = /(^|\/)(\.gitlab-ci\.yml|\.travis\.yml|\.drone\.yml|azure-pipelines\.yml|Jenkinsfile|\.circleci\/.+)$/i
const BUILD_PATH = /(^|\/)(makefile|cmakelists\.txt|meson\.build|cargo\.toml|cargo\.lock|go\.mod|go\.sum|gemfile|gemfile\.lock|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|requirements.*\.txt|pyproject\.toml|poetry\.lock|composer\.(json|lock))$/i
const BUILD_NAME = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|bun\.lock|tsconfig\.json|tsconfig\..*\.json|jsconfig\.json|vite\.config\.[cm]?[jt]s|vitest\.config\.[cm]?[jt]s|webpack\.config\.[cm]?[jt]s|rollup\.config\.[cm]?[jt]s|babel\.config\.[cm]?[jt]s|\.babelrc|\.babelrc\.json|jest\.config\.[cm]?[jt]s|deno\.json|deno\.lock|gradle\.properties)$/i

function pathOf(file) {
  return String(file?.path ?? '').replace(/\\/g, '/')
}

function isDocFile(file) {
  const p = pathOf(file)
  return DOC_PATH.test(p) || DOC_SUFFIX.test(p)
}

function isTestFile(file) {
  const p = pathOf(file)
  return TEST_PATH.test(p) || TEST_SUFFIX.test(p)
}

function isCiFile(file) {
  const p = pathOf(file)
  return CI_PATH.test(p) || CI_FILE.test(p)
}

function isBuildFile(file) {
  const p = pathOf(file)
  const name = p.slice(p.lastIndexOf('/') + 1)
  return BUILD_PATH.test(p) || BUILD_NAME.test(name)
}

/**
 * Suggest one convention type for the selection. A category applies only when
 * every selected file belongs to it; otherwise new source files suggest feat
 * and everything else falls back to refactor.
 * @param {Array<{ path: string, status?: string }>} files Selected changes.
 * @returns {string} One of CONVENTIONAL_TYPES.
 */
export function detectCommitType(files) {
  if (!Array.isArray(files) || files.length === 0) return 'chore'
  const every = predicate => files.every(predicate)
  if (every(isCiFile)) return 'ci'
  if (every(isBuildFile)) return 'build'
  if (every(isDocFile)) return 'docs'
  if (every(isTestFile)) return 'test'
  if (files.some(file => file.status === 'added' || file.status === 'untracked')) return 'feat'
  return 'refactor'
}

/**
 * Validate and resolve the requested type. `undefined`, an empty string, or
 * 'auto' detects from the selection; anything else must be a convention id.
 */
function resolveType(type, files) {
  if (type === undefined || type === null || type === '' || type === 'auto') {
    return detectCommitType(files)
  }
  const candidate = String(type)
  if (!TYPE_SET.has(candidate)) throw new Error(`Unknown commit type: ${candidate}`)
  return candidate
}

/**
 * Build a commit message for one concrete selection of changed files.
 * @param {{ files: Array<{ path: string, oldPath?: string, status: string }>, additions: number, deletions: number, locale?: string, type?: string }} input
 * @returns {string} `<type>: <subject>`, a blank line, and a compact body.
 */
export function buildCommitMessage({ files, additions, deletions, locale, type }) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('No changed files were selected for the commit message.')
  }
  const lang = languageOf(locale)
  const labels = LABELS[lang]
  const resolvedType = resolveType(type, files)
  const allAdd = files.every(file => file.status === 'added' || file.status === 'untracked')
  const allDelete = files.every(file => file.status === 'deleted')
  const verb = allAdd ? labels.add : allDelete ? labels.remove : labels.update
  const target = files.length === 1 ? baseName(files[0].path) : labels.files(files.length)
  const subject = `${resolvedType}: ${verb} ${target}`
  const listed = files.slice(0, 12).map(file => {
    const label = labels[file.status] ?? labels.modified
    const name = file.status === 'renamed' && file.oldPath ? `${file.oldPath} → ${file.path}` : file.path
    return `- ${label}${labels.separator}${name}`
  })
  if (files.length > 12) listed.push(labels.more(files.length - 12))
  const add = Math.max(0, Number(additions) || 0)
  const del = Math.max(0, Number(deletions) || 0)
  return [subject, '', labels.stats(add, del, files.length), '', ...listed].join('\n')
}

export { languageOf }
