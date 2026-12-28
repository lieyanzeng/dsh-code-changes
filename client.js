/**
 * Client half of the code-changes plugin.
 *
 * Registers a Session-scoped "Changes" tab in the right sidebar, its live
 * title, a guide card, and a compact conversation-header opener. All repository
 * access goes through the same-origin Host routes; this module never touches
 * the filesystem. React arrives from the host module table and every visible
 * string goes through the plugin's own locale namespace.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-code-changes',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const {
      useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
    } = React

    const NS = 'dshCodeChanges'
    const API = '/api/dsh-code-changes'
    const POLL_MS = 5000

    const zh = {
      'lang.code': 'zh',
      'nav.title': '变更',
      'guide.title': '变更',
      'guide.description': '查看并提交当前会话工作区的代码变更',
      'page.title': '变更',
      'page.localChanges': '本地变更',
      'page.workspacePicker': '选择工作区',
      'page.refresh': '刷新',
      'page.refreshing': '正在刷新代码变更',
      'page.commitAction': '提交或推送',
      'page.loadingWorkspace': '正在载入工作区…',
      'page.loadingChanges': '正在读取代码变更…',
      'page.noWorkspaceTitle': '还没有工作区',
      'page.noWorkspaceHint': '在侧栏添加一个工作区后，即可查看其中的代码变更。',
      'page.notRepoTitle': '当前工作区不是 Git 仓库',
      'page.notRepoHint': '请在 Git 仓库中打开此面板，即可查看和提交本地变更。',
      'page.unavailableTitle': '无法读取工作区',
      'page.unavailableHint': '请检查工作区目录是否仍然存在且可访问。',
      'page.cleanTitle': '工作区很干净',
      'page.cleanHint': '没有未提交的更改，可以继续编码。',
      'page.errorTitle': '无法读取代码变更',
      'page.retry': '重试',
      'page.filesTitle': '变更',
      'page.fileCount': '{count} 个文件',
      'page.searchPlaceholder': '搜索文件',
      'page.searchClear': '清除搜索',
      'page.noMatches': '没有匹配的文件',
      'page.noChanges': '没有本地变更',
      'page.selectFileTitle': '选择一个变更文件',
      'page.selectFileHint': '在右侧列表中选择文件以查看差异。',
      'page.noDiffTitle': '没有文本差异',
      'page.noDiffHint': '此更改没有可显示的文本内容。',
      'page.binaryTitle': '二进制文件',
      'page.binaryHint': '无法以文本形式显示此文件的差异。',
      'page.diffLoading': '正在读取差异…',
      'page.diffErrorTitle': '无法显示差异',
      'page.truncated': '差异过长，仅显示前一部分。',
      'page.folded': '+ {count} 行未修改',
      'page.filesLabel': '变更文件',
      'page.tracking': '跟踪 {upstream}',
      'page.filesCollapse': '收起文件列表',
      'page.filesExpand': '展开文件列表',
      'page.detached': '游离 HEAD',
      'status.modified': '已修改',
      'status.added': '已新增',
      'status.deleted': '已删除',
      'status.renamed': '已重命名',
      'status.untracked': '未跟踪',
      'status.conflicted': '有冲突',
      'status.staged': '已暂存',
      'status.unstaged': '未暂存',
      'dialog.title': '提交或推送',
      'dialog.close': '关闭',
      'dialog.detached': '游离 HEAD',
      'dialog.messageLabel': '提交信息',
      'dialog.messagePlaceholder': '提交信息（留空将自动生成）...',
      'dialog.generate': '生成提交信息',
      'dialog.generating': '生成中…',
      'dialog.includeUnstaged': '包含未暂存的更改',
      'dialog.includeHint': '将提交工作区中的全部更改，包括未跟踪文件。',
      'dialog.stagedOnlyHint': '仅提交已暂存的更改。',
      'dialog.noStagedHint': '当前没有已暂存的更改。请勾选“包含未暂存的更改”，或先暂存文件。',
      'dialog.commit': '提交',
      'dialog.committing': '提交中…',
      'dialog.commitPush': '提交并推送',
      'dialog.commitPushing': '提交并推送中…',
      'dialog.push': '推送',
      'dialog.pushing': '推送中…',
      'dialog.setUpstreamHint': '首次推送将自动设置上游分支',
      'dialog.noRemoteHint': '尚未配置远程仓库',
      'dialog.pushUnavailable': '没有可推送的提交',
      'dialog.detachedHint': '游离 HEAD 状态下可提交，但不能推送',
      'dialog.multiRemoteHint': '当前分支尚未设置上游分支',
      'dialog.ahead': '领先远程 {count} 个提交',
      'dialog.noUpstream': '尚未设置上游分支',
      'dialog.generated': '已生成提交信息，可继续编辑。',
      'dialog.commitDone': '已提交 {hash}：{subject}',
      'dialog.commitPushDone': '已提交并推送 {hash}：{subject}',
      'dialog.pushDone': '已推送到 {remote}。',
      'dialog.commitPushPartial': '已提交 {hash}，但推送失败：{message}',
      'dialog.generationFailed': '无法生成提交信息：{message}',
      'dialog.dismiss': '关闭提示',
      'dialog.working': '正在处理…',
      'error.BAD_REQUEST': '请求无效，请重试。',
      'error.FORBIDDEN': '此请求未被允许。',
      'error.METHOD_NOT_ALLOWED': '请求方式不受支持。',
      'error.JSON_ONLY': '请求格式无效。',
      'error.TOO_LARGE': '提交信息过长，请缩短后重试。',
      'error.WORKSPACE_NOT_FOUND': '找不到工作区。它可能已被删除。',
      'error.WORKSPACE_UNAVAILABLE': '工作区目录不可用，请检查目录是否存在且可访问。',
      'error.SESSION_NOT_FOUND': '找不到当前会话的工作区。请重新打开会话后再试。',
      'error.UNSUPPORTED_HOST': '仅支持本地工作区中的 Git 仓库。',
      'error.GIT_NOT_FOUND': '未找到 Git。请确认已安装 Git 并可从 DSH 访问。',
      'error.GIT_TIMEOUT': 'Git 操作超时，请稍后重试。',
      'error.NOT_REPO': '当前工作区不是 Git 仓库。',
      'error.FILE_NOT_FOUND': '该文件已不再处于变更列表中。',
      'error.NO_CHANGES': '当前没有可提交的更改。',
      'error.NO_STAGED_CHANGES': '当前没有已暂存的更改。',
      'error.EMPTY_MESSAGE': '请输入或生成提交信息。',
      'error.MESSAGE_TOO_LONG': '提交信息过长，最多 8000 个字符。',
      'error.DETACHED_HEAD': '当前处于游离 HEAD，请先切换到分支。',
      'error.NO_REMOTE': '尚未配置 Git 远程仓库。',
      'error.NO_UPSTREAM': '当前分支没有上游分支，无法自动推送。',
      'error.NO_COMMITS': '还没有提交记录，无法推送。',
      'error.GIT_FAILED': 'Git 操作失败：{message}',
      'error.COMMIT_FAILED': '提交失败：{message}',
      'error.PUSH_FAILED': '推送失败：{message}',
      'error.INTERNAL_ERROR': '服务暂时无法完成操作，请稍后重试。',
      'error.NETWORK': '无法连接到 DSH，请确认应用仍在运行。',
      'error.BAD_RESPONSE': 'DSH 返回了无法识别的响应。',
      'error.UNKNOWN': '操作失败：{message}',
      'error.INVALID_TYPE': '提交类型不受支持，请重新选择。',
      'dialog.typeLabel': '提交类型',
      'picker.search': '搜索类型',
      'picker.noMatches': '没有匹配的类型',
      'type.feat.label': '添加功能',
      'type.feat.description': '引入新特性',
      'type.fix.label': '错误修复',
      'type.fix.description': '修复 Bug',
      'type.docs.label': '文档变更',
      'type.docs.description': '添加或者更新文档',
      'type.style.label': '格式调整',
      'type.style.description': '不会影响代码含义的更改（空格，格式，缺少分号等）',
      'type.refactor.label': '代码重构',
      'type.refactor.description': '既不是修复 Bug 也不是添加特性的代码更改',
      'type.perf.label': '性能优化',
      'type.perf.description': '更改代码以提高性能',
      'type.test.label': '更新测试',
      'type.test.description': '添加或者更新测试',
      'type.build.label': '依赖调整',
      'type.build.description': '影响构建系统或外部依赖项的更改（示例作用域: gulp, broccoli, npm）',
      'type.ci.label': '脚本变更',
      'type.ci.description': '对 CI 配置文件和脚本的更改（示例作用域: Travis, Circle, BrowserStack, SauceLabs）',
      'type.chore.label': '杂务处理',
      'type.chore.description': '其他不会修改源文件或者测试文件的更改',
      'type.revert.label': '恢复版本',
      'type.revert.description': '恢复到上一个版本',
    }

    const en = {
      'lang.code': 'en',
      'nav.title': 'Changes',
      'guide.title': 'Changes',
      'guide.description': 'Review and commit code changes in this session workspace',
      'page.title': 'Changes',
      'page.localChanges': 'Local changes',
      'page.workspacePicker': 'Select workspace',
      'page.refresh': 'Refresh',
      'page.refreshing': 'Refreshing code changes',
      'page.commitAction': 'Commit or push',
      'page.loadingWorkspace': 'Loading workspaces…',
      'page.loadingChanges': 'Loading code changes…',
      'page.noWorkspaceTitle': 'No workspace yet',
      'page.noWorkspaceHint': 'Add a workspace from the sidebar to view its code changes here.',
      'page.notRepoTitle': 'This workspace is not a Git repository',
      'page.notRepoHint': 'Open this panel in a Git repository to view and commit local changes.',
      'page.unavailableTitle': 'Workspace unavailable',
      'page.unavailableHint': 'Check that the workspace directory still exists and is accessible.',
      'page.cleanTitle': 'Working tree is clean',
      'page.cleanHint': 'There are no uncommitted changes. Keep coding.',
      'page.errorTitle': 'Could not load code changes',
      'page.retry': 'Retry',
      'page.filesTitle': 'Changes',
      'page.fileCount': '{count} files',
      'page.searchPlaceholder': 'Search files',
      'page.searchClear': 'Clear search',
      'page.noMatches': 'No matching files',
      'page.noChanges': 'No local changes',
      'page.selectFileTitle': 'Select a changed file',
      'page.selectFileHint': 'Choose a file from the list to view its diff.',
      'page.noDiffTitle': 'No text diff',
      'page.noDiffHint': 'This change has no text content to display.',
      'page.binaryTitle': 'Binary file',
      'page.binaryHint': 'This file\u2019s changes cannot be displayed as text.',
      'page.diffLoading': 'Loading diff…',
      'page.diffErrorTitle': 'Could not display the diff',
      'page.truncated': 'This diff is large; only the first part is shown.',
      'page.folded': '+ {count} unchanged lines',
      'page.filesLabel': 'Changed files',
      'page.tracking': 'Tracking {upstream}',
      'page.filesCollapse': 'Collapse file list',
      'page.filesExpand': 'Expand file list',
      'page.detached': 'Detached HEAD',
      'status.modified': 'Modified',
      'status.added': 'Added',
      'status.deleted': 'Deleted',
      'status.renamed': 'Renamed',
      'status.untracked': 'Untracked',
      'status.conflicted': 'Conflicted',
      'status.staged': 'Staged',
      'status.unstaged': 'Unstaged',
      'dialog.title': 'Commit or push',
      'dialog.close': 'Close',
      'dialog.detached': 'Detached HEAD',
      'dialog.messageLabel': 'Commit message',
      'dialog.messagePlaceholder': 'Commit message (left blank to generate automatically)...',
      'dialog.generate': 'Generate message',
      'dialog.generating': 'Generating…',
      'dialog.includeUnstaged': 'Include unstaged changes',
      'dialog.includeHint': 'Commits every local change, including untracked files.',
      'dialog.stagedOnlyHint': 'Commits staged changes only.',
      'dialog.noStagedHint': 'There are no staged changes. Include unstaged changes or stage files first.',
      'dialog.commit': 'Commit',
      'dialog.committing': 'Committing…',
      'dialog.commitPush': 'Commit and push',
      'dialog.commitPushing': 'Committing and pushing…',
      'dialog.push': 'Push',
      'dialog.pushing': 'Pushing…',
      'dialog.setUpstreamHint': 'The first push will set the upstream branch',
      'dialog.noRemoteHint': 'No Git remote is configured',
      'dialog.pushUnavailable': 'No commit is available to push',
      'dialog.detachedHint': 'You can commit while detached, but not push',
      'dialog.multiRemoteHint': 'This branch has no upstream branch',
      'dialog.ahead': '{count} commit(s) ahead of the remote',
      'dialog.noUpstream': 'No upstream branch is set',
      'dialog.generated': 'Commit message generated. You can edit it.',
      'dialog.commitDone': 'Committed {hash}: {subject}',
      'dialog.commitPushDone': 'Committed and pushed {hash}: {subject}',
      'dialog.pushDone': 'Pushed to {remote}.',
      'dialog.commitPushPartial': 'Committed {hash}, but push failed: {message}',
      'dialog.generationFailed': 'Could not generate a commit message: {message}',
      'dialog.dismiss': 'Dismiss notification',
      'dialog.working': 'Working…',
      'error.BAD_REQUEST': 'The request was not valid. Try again.',
      'error.FORBIDDEN': 'The request was not allowed.',
      'error.METHOD_NOT_ALLOWED': 'The request method is not supported.',
      'error.JSON_ONLY': 'The request format was not valid.',
      'error.TOO_LARGE': 'The request is too large.',
      'error.WORKSPACE_NOT_FOUND': 'The workspace could not be found. It may have been removed.',
      'error.WORKSPACE_UNAVAILABLE': 'The workspace directory is unavailable. Check that it exists and is accessible.',
      'error.SESSION_NOT_FOUND': 'The workspace for this session could not be found. Reopen the session and try again.',
      'error.UNSUPPORTED_HOST': 'Only Git repositories in local workspaces are supported.',
      'error.GIT_NOT_FOUND': 'Git was not found. Make sure it is installed and available to DSH.',
      'error.GIT_TIMEOUT': 'The Git operation timed out. Try again shortly.',
      'error.NOT_REPO': 'This workspace is not a Git repository.',
      'error.FILE_NOT_FOUND': 'That file is no longer in the change list.',
      'error.NO_CHANGES': 'There are no changes to commit.',
      'error.NO_STAGED_CHANGES': 'There are no staged changes to commit.',
      'error.EMPTY_MESSAGE': 'Enter or generate a commit message.',
      'error.MESSAGE_TOO_LONG': 'The commit message is too long (maximum 8000 characters).',
      'error.DETACHED_HEAD': 'HEAD is detached. Check out a branch first.',
      'error.NO_REMOTE': 'No Git remote is configured.',
      'error.NO_UPSTREAM': 'This branch has no upstream, so it cannot be pushed automatically.',
      'error.NO_COMMITS': 'There are no commits to push yet.',
      'error.GIT_FAILED': 'Git could not complete the operation: {message}',
      'error.COMMIT_FAILED': 'Commit failed: {message}',
      'error.PUSH_FAILED': 'Push failed: {message}',
      'error.INTERNAL_ERROR': 'The service could not complete the operation. Try again shortly.',
      'error.NETWORK': 'Could not reach DSH. Make sure the app is still running.',
      'error.BAD_RESPONSE': 'DSH returned a response the plugin could not understand.',
      'error.UNKNOWN': 'The operation failed: {message}',
      'error.INVALID_TYPE': 'That commit type is not supported. Pick another one.',
      'dialog.typeLabel': 'Commit type',
      'picker.search': 'Search types',
      'picker.noMatches': 'No matching types',
      'type.feat.label': 'New feature',
      'type.feat.description': 'Introduces a new capability',
      'type.fix.label': 'Bug fix',
      'type.fix.description': 'Fixes a bug',
      'type.docs.label': 'Documentation',
      'type.docs.description': 'Adds or updates documentation',
      'type.style.label': 'Formatting',
      'type.style.description': 'Changes that do not affect the meaning of the code (spaces, formatting, missing semicolons)',
      'type.refactor.label': 'Refactoring',
      'type.refactor.description': 'A code change that neither fixes a bug nor adds a feature',
      'type.perf.label': 'Performance',
      'type.perf.description': 'A code change that improves performance',
      'type.test.label': 'Tests',
      'type.test.description': 'Adds or updates tests',
      'type.build.label': 'Build system',
      'type.build.description': 'Changes affecting the build system or external dependencies (example scopes: gulp, broccoli, npm)',
      'type.ci.label': 'CI scripts',
      'type.ci.description': 'Changes to CI configuration files and scripts (example scopes: Travis, Circle, BrowserStack, SauceLabs)',
      'type.chore.label': 'Chores',
      'type.chore.description': 'Other changes that do not modify source or test files',
      'type.revert.label': 'Revert',
      'type.revert.description': 'Reverts a previous commit',
    }

    const CSS = `
.cc-page {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding-top: var(--dsh-frame-top-clearance, 0px);
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 20px;
  text-align: left;
}
.cc-page, .cc-page * { box-sizing: border-box; }
.cc-page button, .cc-page input, .cc-page select, .cc-page textarea { font-family: inherit; }
.cc-page button { -webkit-tap-highlight-color: transparent; }
.cc-stats { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; line-height: 20px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cc-add { color: var(--dsw-alias-state-success-primary); }
.cc-del { color: var(--dsw-alias-state-error-primary); }
.cc-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease;
}
.cc-icon-button:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); color: var(--dsw-alias-label-primary); }
.cc-icon-button:focus-visible, .cc-retry:focus-visible,
.cc-search-clear:focus-visible, .cc-file-row:focus-visible, .cc-diff-filebar:focus-visible,
.cc-dialog-close:focus-visible, .cc-gen-button:focus-visible, .cc-action-button:focus-visible,
.cc-toast-close:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.cc-icon-button:disabled, .cc-gen-button:disabled, .cc-action-button:disabled { cursor: default; opacity: 0.45; }
.cc-files-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 12px 14px 8px; }
.cc-files-title { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; line-height: 20px; }
.cc-files-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; line-height: 18px; }
.cc-search { flex: none; display: flex; align-items: center; gap: 7px; height: 34px; margin: 0 10px 8px; padding: 0 9px; border: 1px solid transparent; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); transition: border-color 110ms ease, background-color 110ms ease; }
.cc-search:focus-within { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); background: var(--dsw-alias-bg-base); }
.cc-search > svg { flex: none; }
.cc-search input { flex: 1; min-width: 0; height: 30px; padding: 0; border: 0; outline: 0; background: transparent; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }
.cc-search input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.82; }
.cc-search-clear { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.cc-search-clear:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); color: var(--dsw-alias-label-primary); }
.cc-file-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 6px 10px; }
.cc-file-row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 6px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; text-align: left; cursor: pointer; }
.cc-file-row:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); }
.cc-file-row[data-selected="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.cc-file-status { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 17px; height: 17px; border-radius: 5px; background: color-mix(in srgb, currentColor 13%, transparent); font-size: 10px; font-weight: 700; line-height: 1; }
.cc-file-status[data-status="added"], .cc-file-status[data-status="untracked"] { color: var(--dsw-alias-state-success-primary); }
.cc-file-status[data-status="deleted"] { color: var(--dsw-alias-state-error-primary); }
.cc-file-status[data-status="modified"], .cc-file-status[data-status="renamed"] { color: var(--dsw-alias-state-warn-primary); }
.cc-file-status[data-status="conflicted"] { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 18%, transparent); }
.cc-file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc-file-dir { color: var(--dsw-alias-label-secondary); }
.cc-file-name { color: var(--dsw-alias-label-primary); font-weight: 500; }
.cc-file-deltas { flex: none; display: inline-flex; gap: 4px; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
.cc-file-empty { padding: 18px 12px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; text-align: center; }
.cc-diff-view { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.cc-diff-filebar { flex: none; display: flex; align-items: center; gap: 7px; width: 100%; min-height: 40px; padding: 8px 14px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 20px; text-align: left; cursor: pointer; }
.cc-diff-filebar:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent); }
.cc-diff-filebar-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.cc-diff-filebar-old { color: var(--dsw-alias-label-secondary); font-weight: 400; }
.cc-diff-filebar-stats { flex: none; display: inline-flex; gap: 5px; font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
.cc-diff-filebar-spacer { flex: 1; }
.cc-diff-filebar .cc-chevron { flex: none; color: var(--dsw-alias-label-secondary); transition: transform 110ms ease; }
.cc-diff-filebar[data-collapsed="true"] .cc-chevron { transform: rotate(-90deg); }
.cc-diff-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.cc-diff-code { min-width: max-content; padding-bottom: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size: var(--dsh-code-font-size, 12.5px); line-height: 21px; }
.cc-line { display: grid; grid-template-columns: 48px 48px 22px minmax(max-content, 1fr); width: max-content; min-width: 100%; }
.cc-line-add { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, var(--dsw-alias-bg-base)); }
.cc-line-del { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, var(--dsw-alias-bg-base)); }
.cc-ln { padding: 0 9px 0 0; text-align: right; color: var(--dsw-alias-label-secondary); opacity: 0.74; user-select: none; font-variant-numeric: tabular-nums; }
.cc-line-add .cc-ln { color: var(--dsw-alias-state-success-primary); opacity: 0.9; }
.cc-line-del .cc-ln { color: var(--dsw-alias-state-error-primary); opacity: 0.9; }
.cc-marker { text-align: center; color: var(--dsw-alias-label-secondary); user-select: none; font-weight: 600; }
.cc-line-add .cc-marker { color: var(--dsw-alias-state-success-primary); }
.cc-line-del .cc-marker { color: var(--dsw-alias-state-error-primary); }
.cc-code { padding-right: 20px; color: var(--dsw-alias-label-primary); white-space: pre; tab-size: 2; }
.cc-code-inline-del { border-radius: 2px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 25%, transparent); }
.cc-code-inline-add { border-radius: 2px; background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 27%, transparent); }
.cc-gap { display: flex; align-items: center; height: 26px; padding: 0 12px; border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 55%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-secondary); font-family: inherit; font-size: 11.5px; line-height: 18px; }
.cc-diff-notice { margin: 10px 14px; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); color: var(--dsw-alias-state-warn-primary); font-size: 12px; line-height: 18px; }
.cc-center { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 28px 24px; }
.cc-center-inner { display: flex; flex-direction: column; align-items: center; max-width: 440px; text-align: center; }
.cc-center-icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-bottom: 13px; border-radius: 13px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); color: var(--dsw-alias-label-secondary); }
.cc-center-icon[data-tone="error"] { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent); color: var(--dsw-alias-state-error-primary); }
.cc-center-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 600; line-height: 22px; }
.cc-center-hint { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 19px; }
.cc-center-path { margin: 9px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; overflow-wrap: anywhere; }
.cc-retry { display: inline-flex; align-items: center; justify-content: center; height: 31px; margin-top: 14px; padding: 0 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 500; cursor: pointer; }
.cc-retry:hover { background: var(--dsw-alias-bg-layer-2); }
.cc-spinner { display: inline-block; flex: none; width: 13px; height: 13px; border: 1.6px solid color-mix(in srgb, currentColor 25%, transparent); border-top-color: currentColor; border-radius: 50%; animation: cc-spin 700ms linear infinite; }
.cc-spinner-large { width: 22px; height: 22px; border-width: 2px; }
.cc-loading-row { display: inline-flex; align-items: center; gap: 9px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.cc-refresh-glyph { position: relative; display: inline-flex; align-items: center; justify-content: center; }
.cc-refresh-glyph .cc-spinner { position: absolute; }
.cc-refresh-glyph[data-busy="true"] > svg { visibility: hidden; }
.cc-modal-root, .cc-toast {
  /* The dialog and toast render through a portal to document.body, so they
     carry their own palette: prefer the host alias tokens (inline on body);
     where one is unavailable, light-dark() follows the root color-scheme the
     theme presenter keeps in sync on every theme switch. */
  --cc-bg-overlay: var(--dsw-alias-bg-overlay, light-dark(#ffffff, #242a36));
  --cc-bg-base: var(--dsw-alias-bg-base, light-dark(#ffffff, #1b212b));
  --cc-bg-layer-2: var(--dsw-alias-bg-layer-2, light-dark(#eef1f6, #2f3644));
  --cc-border-l1: var(--dsw-alias-border-l1, light-dark(#e3e8ef, #3a4150));
  --cc-border-l2: var(--dsw-alias-border-l2, light-dark(#c9d1dc, #4d5668));
  --cc-label: var(--dsw-alias-label-primary, light-dark(#1b222c, #e8edf4));
  --cc-label-2: var(--dsw-alias-label-secondary, light-dark(#5e6876, #9ba5b5));
  --cc-brand: var(--dsw-alias-brand-primary, light-dark(#3b82d0, #6aa8e8));
  --cc-on-brand: var(--dsw-alias-label-primary-foreground, light-dark(#ffffff, #0f141b));
  --cc-success: var(--dsw-alias-state-success-primary, light-dark(#2d9b74, #58c39b));
  --cc-error: var(--dsw-alias-state-error-primary, light-dark(#d05b5b, #e38585));
  --cc-warn: var(--dsw-alias-state-warn-primary, light-dark(#c9901f, #daaa4b));
  --cc-mask: var(--dsw-alias-bg-mask-1, light-dark(rgb(17 24 33 / 0.28), rgb(6 9 14 / 0.6)));
  --cc-mask-blur: var(--dsw-mask-blur, blur(3px));
  --cc-elevation: var(--dsw-elevation-prominent, 0 24px 70px light-dark(rgb(15 23 42 / 0.24), rgb(0 0 0 / 0.55)), 0 2px 8px light-dark(rgb(15 23 42 / 0.08), rgb(0 0 0 / 0.35)));
  --cc-radius-panel: var(--dsw-radius-panel, 20px);
  color: var(--cc-label);
}
.cc-toast { position: fixed; left: 50%; bottom: 26px; z-index: 1500; display: flex; align-items: flex-start; gap: 9px; width: max-content; max-width: min(620px, calc(100vw - 32px)); padding: 11px 12px 11px 13px; border: 1px solid var(--cc-border-l1); border-radius: 12px; background: var(--cc-bg-overlay); font-family: inherit; font-size: 12.5px; line-height: 19px; box-shadow: 0 12px 32px light-dark(rgb(15 23 42 / 0.16), rgb(0 0 0 / 0.45)), 0 1px 3px light-dark(rgb(15 23 42 / 0.08), rgb(0 0 0 / 0.3)); transform: translateX(-50%); }
.cc-toast[data-kind="success"] > svg { color: var(--cc-success); }
.cc-toast[data-kind="error"] > svg { color: var(--cc-error); }
.cc-toast > svg { flex: none; margin-top: 2px; }
.cc-toast-text { min-width: 0; overflow-wrap: anywhere; }
.cc-toast-close { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 23px; height: 23px; margin: -2px -3px -2px 2px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--cc-label-2); cursor: pointer; }
.cc-toast-close:hover { background: color-mix(in srgb, var(--cc-label) 8%, transparent); color: var(--cc-label); }
.cc-modal-root { position: fixed; inset: 0; z-index: 1400; display: flex; align-items: center; justify-content: center; padding: calc(var(--dsh-frame-overlay-top, 12px) + 12px) 16px 24px; font-family: inherit; }
.cc-modal-root, .cc-modal-root *, .cc-toast, .cc-toast * { box-sizing: border-box; }
.cc-modal-root button, .cc-modal-root input, .cc-modal-root textarea, .cc-toast button { font-family: inherit; }
.cc-modal-mask { position: absolute; inset: 0; backdrop-filter: var(--cc-mask-blur); animation: cc-fade-in 120ms ease-out; }
.cc-modal-mask::after { content: ''; position: absolute; inset: 0; background: var(--cc-mask); }
.cc-modal { position: relative; display: flex; flex-direction: column; width: min(620px, calc(100vw - 28px)); max-height: calc(100dvh - 30px); overflow-y: auto; padding: 23px 24px 18px; border: 1px solid var(--cc-border-l1); border-radius: var(--cc-radius-panel); background: var(--cc-bg-layer-2); color: var(--cc-label); font-size: 13px; line-height: 20px; box-shadow: var(--cc-elevation); animation: cc-modal-in 140ms ease-out; }
.cc-modal:focus { outline: none; }
.cc-dialog-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.cc-dialog-title { margin: 0; color: var(--cc-label); font-size: 20px; font-weight: 600; line-height: 28px; letter-spacing: -0.01em; }
.cc-dialog-close { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px; margin: -3px -5px 0 0; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--cc-label-2); cursor: pointer; }
.cc-dialog-close:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-label) 7%, transparent); color: var(--cc-label); }
.cc-dialog-close:disabled { cursor: default; opacity: 0.45; }
.cc-branch-row { display: flex; align-items: center; gap: 8px; min-height: 26px; margin-top: 11px; color: var(--cc-label-2); }
.cc-branch-row > svg { flex: none; }
.cc-branch-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cc-label-2); font-size: 13.5px; font-weight: 500; line-height: 20px; }
.cc-branch-row .cc-stats { margin-left: auto; }
.cc-type-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 13px 2px 7px; }
.cc-type-trigger { display: inline-flex; align-items: center; gap: 6px; max-width: 62%; height: 28px; padding: 0 8px 0 9px; border: 1px solid var(--cc-border-l1); border-radius: 8px; background: var(--cc-bg-base); color: var(--cc-label); font-size: 12.5px; font-weight: 500; line-height: 18px; cursor: pointer; transition: border-color 110ms ease, box-shadow 110ms ease; }
.cc-type-trigger:hover:not(:disabled) { border-color: color-mix(in srgb, var(--cc-brand) 45%, var(--cc-border-l1)); }
.cc-type-trigger:focus-visible { outline: 2px solid var(--cc-brand); outline-offset: 2px; }
.cc-type-trigger[aria-expanded="true"] { border-color: color-mix(in srgb, var(--cc-brand) 55%, var(--cc-border-l1)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--cc-brand) 14%, transparent); }
.cc-type-trigger:disabled { cursor: default; opacity: 0.45; }
.cc-type-trigger .cc-type-id { flex: none; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; font-weight: 600; color: var(--cc-brand); }
.cc-type-trigger .cc-type-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc-type-trigger .cc-type-chevron { flex: none; color: var(--cc-label-2); transition: transform 120ms ease; }
.cc-type-trigger[aria-expanded="true"] .cc-type-chevron { transform: rotate(180deg); }
.cc-type-panel { position: fixed; z-index: 1500; display: flex; flex-direction: column; max-height: min(340px, calc(100dvh - 24px)); overflow: hidden; border: 1px solid var(--cc-border-l1); border-radius: 12px; background: var(--cc-bg-overlay); font-family: inherit; font-size: 12.5px; line-height: 19px; box-shadow: 0 12px 32px light-dark(rgb(15 23 42 / 0.16), rgb(0 0 0 / 0.45)), 0 1px 3px light-dark(rgb(15 23 42 / 0.08), rgb(0 0 0 / 0.3)); animation: cc-fade-in 110ms ease-out; }
.cc-type-panel, .cc-type-panel * { box-sizing: border-box; }
.cc-type-panel button, .cc-type-panel input { font-family: inherit; }
.cc-type-search { display: flex; align-items: center; gap: 7px; flex: none; height: 34px; margin: 8px 8px 6px; padding: 0 9px; border: 1px solid transparent; border-radius: 8px; background: var(--cc-bg-base); color: var(--cc-label-2); transition: border-color 110ms ease; }
.cc-type-search:focus-within { border-color: color-mix(in srgb, var(--cc-brand) 55%, transparent); }
.cc-type-search > svg { flex: none; }
.cc-type-search input { flex: 1; min-width: 0; height: 30px; padding: 0; border: 0; outline: 0; background: transparent; color: var(--cc-label); font-size: 12.5px; line-height: 19px; }
.cc-type-search input::placeholder { color: var(--cc-label-2); opacity: 0.85; }
.cc-type-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 6px 7px; overscroll-behavior: contain; }
.cc-type-option { display: flex; flex-direction: column; gap: 1px; width: 100%; padding: 7px 9px; border: 0; border-radius: 8px; background: transparent; color: var(--cc-label); text-align: left; cursor: pointer; }
.cc-type-option:hover, .cc-type-option[data-active="true"] { background: color-mix(in srgb, var(--cc-label) 7%, transparent); }
.cc-type-option[aria-selected="true"] { background: color-mix(in srgb, var(--cc-brand) 12%, transparent); }
.cc-type-option:focus-visible { outline: 2px solid var(--cc-brand); outline-offset: -2px; }
.cc-type-line1 { display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.cc-type-option .cc-type-id { flex: none; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; font-weight: 600; color: var(--cc-label); }
.cc-type-option .cc-type-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cc-label-2); font-size: 12px; }
.cc-type-desc { color: var(--cc-label-2); font-size: 12px; line-height: 18px; }
.cc-type-empty { padding: 14px 12px; color: var(--cc-label-2); text-align: center; }
.cc-message-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 15px 2px 6px; }
.cc-message-label { color: var(--cc-label-2); font-size: 12px; font-weight: 500; }
.cc-gen-button { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 7px; border: 0; border-radius: 7px; background: transparent; color: var(--cc-label-2); font-size: 12px; font-weight: 500; cursor: pointer; }
.cc-gen-button:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-label) 6%, transparent); color: var(--cc-label); }
.cc-message-input { display: block; width: 100%; min-height: 110px; resize: vertical; padding: 12px 14px; border: 1px solid var(--cc-border-l1); border-radius: 12px; outline: 0; background: var(--cc-bg-base); color: var(--cc-label); font-size: 13.5px; line-height: 21px; transition: border-color 110ms ease, box-shadow 110ms ease; }
.cc-message-input::placeholder { color: var(--cc-label-2); opacity: 0.86; }
.cc-message-input:focus { border-color: color-mix(in srgb, var(--cc-brand) 62%, var(--cc-border-l1)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--cc-brand) 14%, transparent); }
.cc-message-input:disabled { opacity: 0.7; }
.cc-message-info { min-height: 17px; margin: 5px 2px 0; color: var(--cc-label-2); font-size: 11.5px; line-height: 17px; }
.cc-check-row { display: flex; align-items: flex-start; gap: 9px; width: fit-content; margin-top: 9px; color: var(--cc-label); font-size: 13px; line-height: 20px; cursor: pointer; }
.cc-check-row[data-disabled="true"] { cursor: default; opacity: 0.58; }
.cc-checkbox { position: relative; display: inline-flex; flex: none; width: 17px; height: 17px; margin-top: 1px; }
.cc-checkbox input { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
.cc-checkbox-box { display: inline-flex; align-items: center; justify-content: center; width: 17px; height: 17px; border: 1.5px solid var(--cc-border-l2); border-radius: 50%; background: transparent; color: var(--cc-on-brand); transition: background-color 100ms ease, border-color 100ms ease; }
.cc-checkbox input:checked + .cc-checkbox-box { border-color: var(--cc-brand); background: var(--cc-brand); }
.cc-checkbox input:focus-visible + .cc-checkbox-box { outline: 2px solid var(--cc-brand); outline-offset: 2px; }
.cc-checkbox-glyph { opacity: 0; }
.cc-checkbox input:checked + .cc-checkbox-box .cc-checkbox-glyph { opacity: 1; }
.cc-check-hint { margin: 2px 0 0 26px; color: var(--cc-label-2); font-size: 12px; line-height: 18px; }
.cc-check-hint[data-warn="true"] { color: var(--cc-warn); }
.cc-dialog-actions { display: flex; flex-direction: column; gap: 3px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--cc-border-l1); }
.cc-action-button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 46px; padding: 0 14px; border: 0; border-radius: 10px; background: transparent; color: var(--cc-label); font-size: 14px; font-weight: 500; line-height: 21px; text-align: left; cursor: pointer; transition: background-color 110ms ease; }
.cc-action-button:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-label) 7%, transparent); }
.cc-action-button[data-primary="true"] { background: color-mix(in srgb, var(--cc-label) 5%, transparent); }
.cc-action-button[data-primary="true"]:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-label) 8%, transparent); }
.cc-action-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; color: var(--cc-label); }
.cc-action-label { flex: none; }
.cc-action-meta { display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; flex: 1; min-width: 0; color: var(--cc-label-2); font-size: 11.5px; font-weight: 400; line-height: 18px; text-align: right; overflow-wrap: anywhere; }
.cc-action-kbd { display: inline-flex; align-items: center; height: 21px; padding: 0 6px; border: 1px solid var(--cc-border-l1); border-radius: 5px; background: var(--cc-bg-base); color: var(--cc-label-2); font-family: inherit; font-size: 10.5px; line-height: 18px; }
.cc-dialog-error { display: flex; align-items: flex-start; gap: 7px; margin-top: 11px; padding: 9px 11px; border-radius: 9px; background: color-mix(in srgb, var(--cc-error) 10%, transparent); color: var(--cc-error); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.cc-dialog-error > svg { flex: none; margin-top: 2px; }
.cc-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@keyframes cc-spin { to { transform: rotate(360deg); } }
@keyframes cc-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cc-modal-in { from { opacity: 0; transform: translateY(4px) scale(0.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
@media (max-width: 560px) {
  .cc-modal { padding: 18px 16px 14px; border-radius: 16px; }
  .cc-dialog-title { font-size: 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .cc-spinner { animation-duration: 1400ms; }
  .cc-modal, .cc-modal-mask { animation: none; }
  .cc-page * { transition: none !important; }
}

/* ---------- right-sidebar presentation ---------- */
.cc-page {
  container-type: inline-size;
  flex: 1 1 auto;
  min-width: 0;
  padding-top: 0;
}
.cc-pane-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, var(--dsw-alias-bg-base)) 0%, var(--dsw-alias-bg-base) 100%);
}
.cc-pane-head-main {
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  gap: 9px;
  min-width: 0;
}
.cc-branch-tile {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
}
.cc-pane-title {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.cc-pane-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.cc-pane-branch {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 600;
  line-height: 19px;
}
.cc-upstream-pill {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 16px;
}
.cc-pane-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 17px;
  white-space: nowrap;
}
.cc-pane-repo {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}
.cc-pane-dot {
  flex: none;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.45;
}
.cc-pane-stats {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.cc-pane-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.cc-pane-actions .cc-icon-button { width: 30px; height: 30px; border-radius: 9px; }
.cc-commit-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 0;
  border-radius: 9px;
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 110ms ease, opacity 110ms ease, transform 110ms ease;
}
.cc-commit-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 84%, var(--dsw-alias-bg-base));
}
.cc-commit-button:active:not(:disabled) { transform: translateY(0.5px); }
.cc-commit-button:disabled { cursor: default; opacity: 0.4; }
.cc-commit-button:focus-visible, .cc-files-toggle:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.cc-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 10px;
  overflow: hidden;
}
.cc-body-single { display: flex; }
.cc-main {
  order: 1;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-base);
}
.cc-files {
  order: 0;
  flex: none;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 52%, var(--dsw-alias-bg-base));
}
.cc-files-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 11px 6px;
}
.cc-files-title {
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 600;
  line-height: 19px;
  letter-spacing: 0.01em;
}
.cc-files-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 19px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 18px;
}
.cc-files-toggle {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.cc-files-toggle:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: var(--dsw-alias-label-primary);
}
.cc-files-toggle .cc-chevron { transition: transform 120ms ease; }
.cc-files-toggle[aria-expanded="false"] .cc-chevron { transform: rotate(-90deg); }
.cc-files .cc-search {
  flex: none;
  height: 31px;
  margin: 0 9px 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-base);
}
.cc-files .cc-search input { height: 28px; font-size: 12px; }
.cc-files .cc-file-list {
  flex: none;
  min-height: 0;
  display: flex;
  flex-direction: row;
  gap: 6px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0 9px 9px;
  scrollbar-width: thin;
}
.cc-files .cc-file-row {
  flex: 0 0 auto;
  width: auto;
  max-width: 250px;
  min-height: 31px;
  padding: 4px 9px 4px 7px;
  gap: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-base);
}
.cc-files .cc-file-row:hover { background: var(--dsw-alias-bg-layer-1); }
.cc-files .cc-file-row[data-selected="true"] {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 50%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-base));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
}
.cc-files .cc-file-path { max-width: 172px; font-size: 12px; }
.cc-files .cc-file-name { font-weight: 500; }
.cc-files .cc-file-deltas { font-size: 10.5px; }
.cc-files .cc-file-empty { flex: 1 1 auto; padding: 4px 2px 6px; text-align: left; font-size: 11.5px; }
.cc-files[data-collapsed="true"] .cc-search,
.cc-files[data-collapsed="true"] .cc-file-list { display: none; }
.cc-diff-view { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.cc-diff-filebar {
  min-height: 38px;
  padding: 7px 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, var(--dsw-alias-bg-base));
  font-size: 12px;
}
.cc-diff-filebar:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-layer-1));
}
.cc-diff-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.cc-diff-code { padding-bottom: 12px; font-size: var(--dsh-code-font-size, 12px); line-height: 20px; }
.cc-line { grid-template-columns: 44px 44px 20px minmax(max-content, 1fr); }
.cc-ln { padding-right: 7px; font-size: 11px; }
.cc-code { padding-right: 16px; }
.cc-gap { height: 25px; padding: 0 10px; font-size: 11px; }
.cc-center { padding: 24px 18px; }
.cc-center-icon {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
}
.cc-center-icon[data-tone="error"] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary);
  box-shadow: none;
}
.cc-center-title { font-size: 14px; }
.cc-center-hint { font-size: 12px; line-height: 19px; }
.cc-retry { height: 30px; border-radius: 9px; }
.cc-toast { bottom: 22px; }

@container (min-width: 760px) {
  .cc-body { flex-direction: row; gap: 0; padding: 0; }
  .cc-main { order: 1; border: 0; border-radius: 0; }
  .cc-files {
    order: 2;
    flex: none;
    width: 248px;
    border: 0;
    border-left: 1px solid var(--dsw-alias-border-l1);
    border-radius: 0;
    background: transparent;
  }
  .cc-files-head { padding: 12px 13px 8px; }
  .cc-files-toggle { display: none; }
  .cc-files[data-collapsed="true"] .cc-search { display: flex; }
  .cc-files[data-collapsed="true"] .cc-file-list { display: block; }
  .cc-files .cc-search { margin: 0 10px 8px; height: 34px; }
  .cc-files .cc-search input { height: 30px; font-size: 13px; }
  .cc-files .cc-file-list {
    display: block;
    flex: 1 1 auto;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 0 6px 10px;
  }
  .cc-files .cc-file-row {
    display: flex;
    width: 100%;
    max-width: none;
    min-height: 36px;
    padding: 6px 8px;
    gap: 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
  }
  .cc-files .cc-file-row:hover {
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
  }
  .cc-files .cc-file-row[data-selected="true"] {
    background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent);
    box-shadow: none;
  }
  .cc-files .cc-file-path { max-width: none; font-size: 13px; }
  .cc-files .cc-file-deltas { font-size: 11px; }
}
@container (max-width: 380px) {
  .cc-pane-head { gap: 7px; padding: 8px 10px; }
  .cc-pane-actions { gap: 4px; }
  .cc-commit-button { padding: 0 9px; }
  .cc-pane-repo, .cc-pane-dot, .cc-upstream-pill { display: none; }
  .cc-body { gap: 6px; padding: 8px; }
}
`

    const HEADER_CSS = `
.cc-header-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  height: 28px;
  padding: 0 9px 0 7px;
  border: 0;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease;
}
.cc-header-trigger:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}
.cc-header-trigger:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.cc-header-trigger > svg { flex: none; color: var(--dsw-alias-brand-primary); }
.cc-header-trigger-label {
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (prefers-reduced-motion: reduce) {
  .cc-header-trigger { transition: none; }
}
`

    // ---------- icons ----------

    function svgIcon(size, children, extra = {}) {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        ...extra,
      }, ...children)
    }

    function ChangesIcon({ size = 16, ...rest }) {
      return svgIcon(size, [
        h('circle', { key: 'commit', cx: 12, cy: 12, r: 3.2 }),
        h('path', { key: 'left', d: 'M3 12h5.8' }),
        h('path', { key: 'right', d: 'M15.2 12H21' }),
      ], rest)
    }
    function FolderIcon({ size = 16 }) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5v-9Z' }),
      ])
    }
    function ChevronDownIcon({ size = 13, className }) {
      return svgIcon(size, [h('path', { key: 'line', d: 'M5.5 9l6.5 6.5L18.5 9' })], { className })
    }
    function RefreshIcon({ size = 16 }) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M20 7v5h-5' }),
        h('path', { key: 'b', d: 'M4 17v-5h5' }),
        h('path', { key: 'c', d: 'M6.1 8.1A7.1 7.1 0 0 1 18.8 9' }),
        h('path', { key: 'd', d: 'M17.9 15.9A7.1 7.1 0 0 1 5.2 15' }),
      ])
    }
    function BranchIcon({ size = 16 }) {
      return svgIcon(size, [
        h('path', { key: 'trunk', d: 'M6 5v11' }),
        h('circle', { key: 'top', cx: 6, cy: 5, r: 2.1 }),
        h('circle', { key: 'base', cx: 6, cy: 18, r: 2.1 }),
        h('circle', { key: 'tip', cx: 17, cy: 8, r: 2.1 }),
        h('path', { key: 'merge', d: 'M17 10.1c0 4-3 5.8-7.2 5.8H9' }),
      ])
    }
    function CommitIcon({ size = 18 }) {
      return svgIcon(size, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 3.2 }),
        h('path', { key: 'l', d: 'M3 12h5.8' }),
        h('path', { key: 'r', d: 'M15.2 12H21' }),
      ])
    }
    function UploadIcon({ size = 18 }) {
      return svgIcon(size, [
        h('path', { key: 'stem', d: 'M12 15V4' }),
        h('path', { key: 'head', d: 'M7.5 8.5 12 4l4.5 4.5' }),
        h('path', { key: 'tray', d: 'M5 15v2.5A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V15' }),
      ])
    }
    function SearchIcon({ size = 15 }) {
      return svgIcon(size, [
        h('circle', { key: 'lens', cx: 10.7, cy: 10.7, r: 6.1 }),
        h('path', { key: 'handle', d: 'M15.2 15.2 20 20' }),
      ])
    }
    function CloseIcon({ size = 14 }) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M6.5 6.5l11 11' }),
        h('path', { key: 'b', d: 'M17.5 6.5l-11 11' }),
      ])
    }
    function AlertIcon({ size = 14 }) {
      return svgIcon(size, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'stem', d: 'M12 7.5v5.2' }),
        h('path', { key: 'dot', d: 'M12 16.2v.2' }),
      ])
    }
    function SparkleIcon({ size = 14 }) {
      return svgIcon(size, [
        h('path', { key: 'big', d: 'M11 3.5l1.5 4.4a3.7 3.7 0 0 0 2.3 2.3l4.4 1.5-4.4 1.5a3.7 3.7 0 0 0-2.3 2.3L11 19.9l-1.5-4.4a3.7 3.7 0 0 0-2.3-2.3l-4.4-1.5 4.4-1.5a3.7 3.7 0 0 0 2.3-2.3L11 3.5Z' }),
        h('path', { key: 'small', d: 'M18.5 4.2v2.6M17.2 5.5h2.6' }),
      ])
    }
    function CheckIcon({ size = 12 }) {
      return svgIcon(size, [h('path', { key: 'check', d: 'M4.5 12.5l4.7 4.7L19.5 6.8' })], { strokeWidth: 2.4 })
    }
    function SuccessIcon({ size = 15 }) {
      return svgIcon(size, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'check', d: 'M7.7 12.3l2.9 2.9 5.7-6' }),
      ])
    }
    function GitIcon({ size = 22 }) {
      return svgIcon(size, [
        h('circle', { key: 'a', cx: 7, cy: 5.5, r: 2.2 }),
        h('circle', { key: 'b', cx: 7, cy: 18.5, r: 2.2 }),
        h('circle', { key: 'c', cx: 17.5, cy: 9, r: 2.2 }),
        h('path', { key: 'stem', d: 'M7 7.7v8.6' }),
        h('path', { key: 'branch', d: 'M17.5 11.2c0 4.1-3.1 6-7.5 6H9' }),
      ])
    }
    function FileDiffIcon({ size = 22 }) {
      return svgIcon(size, [
        h('path', { key: 'file', d: 'M6.5 3.5h7l4 4v13h-11z' }),
        h('path', { key: 'fold', d: 'M13.5 3.5v4h4' }),
        h('path', { key: 'plus', d: 'M9.3 12.2h2.4M10.5 11v2.4' }),
        h('path', { key: 'minus', d: 'M13 16h2' }),
      ])
    }

    // ---------- data helpers ----------

    const KNOWN_ERRORS = new Set(Object.keys(zh)
      .filter(key => key.startsWith('error.'))
      .map(key => key.slice(6)))

    function apiError(code, message, details) {
      const error = new Error(message || code)
      error.code = code
      if (details !== undefined) error.details = details
      return error
    }

    function normalizeError(error) {
      if (error && typeof error === 'object' && typeof error.code === 'string') {
        return {
          code: error.code,
          message: typeof error.message === 'string' ? error.message : '',
          details: error.details && typeof error.details === 'object' ? error.details : {},
        }
      }
      return {
        code: error && error.name === 'AbortError' ? 'ABORTED' : 'UNKNOWN',
        message: error instanceof Error ? error.message : String(error ?? ''),
        details: {},
      }
    }

    function shortDetail(value, limit = 480) {
      const text = String(value ?? '').replace(/\s+/g, ' ').trim()
      return text.length > limit ? `${text.slice(0, limit)}…` : text
    }

    function friendlyError(error, t) {
      const normalized = normalizeError(error)
      if (normalized.code === 'ABORTED') return ''
      const code = KNOWN_ERRORS.has(normalized.code) ? normalized.code : 'UNKNOWN'
      if (code === 'GIT_FAILED' || code === 'COMMIT_FAILED' || code === 'PUSH_FAILED' || code === 'UNKNOWN') {
        return t(`error.${code}`, { message: shortDetail(normalized.message) || code })
      }
      return t(`error.${code}`)
    }

    // ---------- Conventional Commits vocabulary ----------

    /** The commit types of the convention, in picker display order. */
    const CONVENTIONAL_IDS = Object.freeze([
      'feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert',
    ])
    const CONVENTIONAL_ID_SET = new Set(CONVENTIONAL_IDS)

    const DOC_PATH = /(^|\/)(docs?|documentation)(\/|$)/i
    const DOC_SUFFIX = /\.(md|mdx|rst|txt|adoc)$/i
    const TEST_PATH = /(^|\/)(tests?|__tests__|e2e|spec)(\/|$)/i
    const TEST_SUFFIX = /\.(test|spec)\.[cm]?[jt]sx?$/i
    const CI_PATH = /(^|\/)\.github\/workflows\//i
    const CI_FILE = /(^|\/)(\.gitlab-ci\.yml|\.travis\.yml|\.drone\.yml|azure-pipelines\.yml|Jenkinsfile|\.circleci\/.+)$/i
    const BUILD_PATH = /(^|\/)(makefile|cmakelists\.txt|meson\.build|cargo\.toml|cargo\.lock|go\.mod|go\.sum|gemfile|gemfile\.lock|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|requirements.*\.txt|pyproject\.toml|poetry\.lock|composer\.(json|lock))$/i
    const BUILD_NAME = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|bun\.lock|tsconfig\.json|tsconfig\..*\.json|jsconfig\.json|vite\.config\.[cm]?[jt]s|vitest\.config\.[cm]?[jt]s|webpack\.config\.[cm]?[jt]s|rollup\.config\.[cm]?[jt]s|babel\.config\.[cm]?[jt]s|\.babelrc|\.babelrc\.json|jest\.config\.[cm]?[jt]s|deno\.json|deno\.lock|gradle\.properties)$/i

    function classifyPath(file) {
      const p = String(file?.path ?? '').replace(/\\/g, '/')
      const name = p.slice(p.lastIndexOf('/') + 1)
      return {
        doc: DOC_PATH.test(p) || DOC_SUFFIX.test(p),
        test: TEST_PATH.test(p) || TEST_SUFFIX.test(p),
        ci: CI_PATH.test(p) || CI_FILE.test(p),
        build: BUILD_PATH.test(p) || BUILD_NAME.test(name),
      }
    }

    /** Mirror of the Host's suggestion: a category applies only when every selected file matches it. */
    function detectCommitType(files) {
      if (!Array.isArray(files) || files.length === 0) return 'chore'
      const every = predicate => files.every(predicate)
      if (every(file => classifyPath(file).ci)) return 'ci'
      if (every(file => classifyPath(file).build)) return 'build'
      if (every(file => classifyPath(file).doc)) return 'docs'
      if (every(file => classifyPath(file).test)) return 'test'
      if (files.some(file => file.status === 'added' || file.status === 'untracked')) return 'feat'
      return 'refactor'
    }

    /**
     * Swap the conventional prefix of a message's subject line, keeping any
     * user-edited subject text and the whole body intact.
     */
    function applyTypePrefix(message, type) {
      const source = String(message ?? '')
      if (!CONVENTIONAL_ID_SET.has(type)) return source
      const stripped = source.replace(
        new RegExp(`^(?:${CONVENTIONAL_IDS.join('|')})(?:\\([^)]*\\))?:[ \\t]*`),
        '',
      )
      if (stripped.trim() === '') return ''
      const lines = stripped.split('\n')
      lines[0] = `${type}: ${lines[0]}`
      return lines.join('\n')
    }

    async function apiRequest(endpoint, options = {}) {
      let url = `${API}${endpoint}`
      const queryParams = { ...(options.params || {}) }
      if (options.sessionId) queryParams.sessionId = options.sessionId
      const search = new URLSearchParams()
      for (const [key, value] of Object.entries(queryParams)) {
        if (value !== undefined && value !== null) search.set(key, String(value))
      }
      const query = search.toString()
      if (query) url += `?${query}`
      const init = {
        method: options.method ?? 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      }
      if (options.body !== undefined) {
        init.headers['content-type'] = 'application/json'
        const body = options.sessionId
          ? { sessionId: options.sessionId, ...options.body }
          : options.body
        init.body = JSON.stringify(body)
      }
      if (options.signal !== undefined) init.signal = options.signal
      let response
      try {
        response = await fetch(url, init)
      } catch (error) {
        if (error && error.name === 'AbortError') throw error
        throw apiError('NETWORK', error instanceof Error ? error.message : String(error))
      }
      let payload
      try {
        payload = await response.json()
      } catch {
        throw apiError('BAD_RESPONSE', `HTTP ${response.status}`)
      }
      if (payload && payload.ok === true) return payload.value
      const failure = payload && payload.error
      throw apiError(
        failure && typeof failure.code === 'string' ? failure.code : 'UNKNOWN',
        failure && typeof failure.message === 'string' ? failure.message : `HTTP ${response.status}`,
        failure && failure.details && typeof failure.details === 'object' ? failure.details : undefined,
      )
    }

    // ---------- diff parsing and inline word diff ----------

    function tokenizeLine(text) {
      return text.match(/\s+|[A-Za-z0-9_$]+|[\u3400-\u9fff]|./gu) || []
    }

    function mergeSegments(segments) {
      const merged = []
      for (const segment of segments) {
        if (segment.text === '') continue
        const last = merged[merged.length - 1]
        if (last && last.changed === segment.changed) last.text += segment.text
        else merged.push({ text: segment.text, changed: segment.changed })
      }
      return merged
    }

    function prefixSuffixSegments(oldText, newText) {
      let start = 0
      const min = Math.min(oldText.length, newText.length)
      while (start < min && oldText.charCodeAt(start) === newText.charCodeAt(start)) start += 1
      let endOld = oldText.length
      let endNew = newText.length
      while (endOld > start && endNew > start && oldText.charCodeAt(endOld - 1) === newText.charCodeAt(endNew - 1)) {
        endOld -= 1
        endNew -= 1
      }
      return {
        old: mergeSegments([
          { text: oldText.slice(0, start), changed: false },
          { text: oldText.slice(start, endOld), changed: true },
          { text: oldText.slice(endOld), changed: false },
        ]),
        new: mergeSegments([
          { text: newText.slice(0, start), changed: false },
          { text: newText.slice(start, endNew), changed: true },
          { text: newText.slice(endNew), changed: false },
        ]),
      }
    }

    /** Token-level LCS for paired removed/added lines, with a bounded fallback. */
    function wordDiff(oldText, newText) {
      if (oldText === newText) {
        return {
          old: oldText === '' ? [] : [{ text: oldText, changed: false }],
          new: newText === '' ? [] : [{ text: newText, changed: false }],
        }
      }
      const a = tokenizeLine(oldText)
      const b = tokenizeLine(newText)
      if (a.length === 0 || b.length === 0 || a.length > 900 || b.length > 900 || a.length * b.length > 65000) {
        return prefixSuffixSegments(oldText, newText)
      }
      const rows = a.length
      const cols = b.length
      const table = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1))
      for (let i = rows - 1; i >= 0; i -= 1) {
        const row = table[i]
        const next = table[i + 1]
        for (let j = cols - 1; j >= 0; j -= 1) {
          row[j] = a[i] === b[j] ? next[j + 1] + 1 : Math.max(next[j], row[j + 1])
        }
      }
      const oldSegments = []
      const newSegments = []
      let i = 0
      let j = 0
      while (i < rows && j < cols) {
        if (a[i] === b[j]) {
          oldSegments.push({ text: a[i], changed: false })
          newSegments.push({ text: b[j], changed: false })
          i += 1
          j += 1
        } else if (table[i + 1][j] >= table[i][j + 1]) {
          oldSegments.push({ text: a[i], changed: true })
          i += 1
        } else {
          newSegments.push({ text: b[j], changed: true })
          j += 1
        }
      }
      while (i < rows) { oldSegments.push({ text: a[i], changed: true }); i += 1 }
      while (j < cols) { newSegments.push({ text: b[j], changed: true }); j += 1 }
      return { old: mergeSegments(oldSegments), new: mergeSegments(newSegments) }
    }

    /** Parse one file's unified diff and attach inline diff segments to paired lines. */
    function parseDiff(diffText) {
      const lines = String(diffText ?? '').replace(/\r\n/g, '\n').split('\n')
      const hunks = []
      let current = null
      let oldLine = 0
      let newLine = 0
      const headerPattern = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/
      for (const line of lines) {
        if (line.startsWith('@@ ')) {
          const match = headerPattern.exec(line)
          if (!match) continue
          if (current) hunks.push(current)
          current = {
            oldStart: Number(match[1]),
            oldLines: match[2] === undefined ? 1 : Number(match[2]),
            newStart: Number(match[3]),
            newLines: match[4] === undefined ? 1 : Number(match[4]),
            header: match[5].trim(),
            lines: [],
          }
          oldLine = current.oldStart
          newLine = current.newStart
          continue
        }
        if (!current) continue
        if (line.startsWith('\\ No newline at end of file')) {
          if (current.lines.length > 0) current.lines[current.lines.length - 1].noNewline = true
          continue
        }
        if (line.startsWith('+')) {
          current.lines.push({ kind: 'add', oldNum: null, newNum: newLine, content: line.slice(1) })
          newLine += 1
        } else if (line.startsWith('-')) {
          current.lines.push({ kind: 'del', oldNum: oldLine, newNum: null, content: line.slice(1) })
          oldLine += 1
        } else if (line.startsWith(' ')) {
          current.lines.push({ kind: 'context', oldNum: oldLine, newNum: newLine, content: line.slice(1) })
          oldLine += 1
          newLine += 1
        }
      }
      if (current) hunks.push(current)

      for (const hunk of hunks) {
        let index = 0
        while (index < hunk.lines.length) {
          if (hunk.lines[index].kind !== 'del') {
            index += 1
            continue
          }
          let delEnd = index
          while (delEnd < hunk.lines.length && hunk.lines[delEnd].kind === 'del') delEnd += 1
          let addEnd = delEnd
          while (addEnd < hunk.lines.length && hunk.lines[addEnd].kind === 'add') addEnd += 1
          const pairs = Math.min(delEnd - index, addEnd - delEnd)
          for (let offset = 0; offset < pairs; offset += 1) {
            const before = hunk.lines[index + offset]
            const after = hunk.lines[delEnd + offset]
            const segments = wordDiff(before.content, after.content)
            before.segments = segments.old
            after.segments = segments.new
          }
          index = addEnd > delEnd ? addEnd : delEnd
        }
      }
      return hunks
    }

    function omittedBeforeHunk(hunk, previous) {
      if (!previous) return hunk.oldLines === 0 ? Math.max(0, hunk.oldStart) : Math.max(0, hunk.oldStart - 1)
      const previousEnd = previous.oldStart + previous.oldLines - 1
      if (hunk.oldLines === 0) return Math.max(0, hunk.oldStart - previousEnd)
      return Math.max(0, hunk.oldStart - previousEnd - 1)
    }

    function omittedAfterHunks(hunks, oldLineCount) {
      if (oldLineCount === null || oldLineCount === undefined || hunks.length === 0) return null
      const last = hunks[hunks.length - 1]
      const lastEnd = last.oldLines === 0 ? last.oldStart : last.oldStart + last.oldLines - 1
      return Math.max(0, oldLineCount - lastEnd)
    }

    // ---------- dialog ----------

    function CommitDialog(props) {
      const {
        t, state, message, onMessageChange, includeUnstaged, onIncludeChange,
        busy, error, info, onClose, onAction, commitType, onTypeChange, Portal,
      } = props
      const dialogRef = useRef(null)
      const textareaRef = useRef(null)
      const typeTriggerRef = useRef(null)
      const typePanelRef = useRef(null)
      const typeSearchRef = useRef(null)
      const titleId = useId()
      const [pickerOpen, setPickerOpen] = useState(false)
      const [pickerQuery, setPickerQuery] = useState('')
      const [pickerActive, setPickerActive] = useState(0)
      const [pickerPos, setPickerPos] = useState({ top: 0, left: 0, width: 320 })
      const repo = state.repo
      const stats = state.stats
      const workFiles = includeUnstaged ? stats.files : stats.stagedFiles
      const workAdditions = includeUnstaged ? stats.additions : stats.stagedAdditions
      const workDeletions = includeUnstaged ? stats.deletions : stats.stagedDeletions
      const hasWork = workFiles > 0
      const hasRemote = Array.isArray(repo.remotes) && repo.remotes.length > 0
      const canPush = repo.hasHead && !repo.detached
      const pushBlocked = !canPush || !hasRemote
      const anyBusy = busy !== null
      const generating = busy === 'generate'

      useEffect(() => {
        const previousActive = document.activeElement
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        const frame = requestAnimationFrame(() => { textareaRef.current?.focus() })
        return () => {
          cancelAnimationFrame(frame)
          document.body.style.overflow = previousOverflow
          if (previousActive instanceof HTMLElement && previousActive.isConnected) {
            requestAnimationFrame(() => { previousActive.focus() })
          }
        }
      }, [])

      const filteredTypes = useMemo(() => {
        const needle = pickerQuery.trim().toLowerCase()
        if (!needle) return CONVENTIONAL_IDS
        return CONVENTIONAL_IDS.filter(id => {
          const haystack = `${id} ${t(`type.${id}.label`)} ${t(`type.${id}.description`)}`.toLowerCase()
          return haystack.includes(needle)
        })
      }, [pickerQuery, t])
      const pickerActiveSafe = filteredTypes.length === 0
        ? -1
        : Math.min(Math.max(pickerActive, 0), filteredTypes.length - 1)

      const closePicker = useCallback((refocus = true) => {
        setPickerOpen(false)
        if (refocus) requestAnimationFrame(() => { typeTriggerRef.current?.focus() })
      }, [])

      const openPicker = useCallback(() => {
        setPickerQuery('')
        setPickerActive(Math.max(0, CONVENTIONAL_IDS.indexOf(commitType)))
        setPickerOpen(true)
      }, [commitType])

      const pickType = useCallback((id) => {
        onTypeChange(id)
        closePicker(true)
      }, [onTypeChange, closePicker])

      useLayoutEffect(() => {
        if (!pickerOpen) return undefined
        const trigger = typeTriggerRef.current
        const panel = typePanelRef.current
        if (!trigger || !panel) return undefined
        typeSearchRef.current?.focus()
        const rect = trigger.getBoundingClientRect()
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight
        const margin = 12
        const gap = 6
        const width = Math.min(480, Math.max(rect.width, 320), viewportWidth - margin * 2)
        const height = panel.offsetHeight || 340
        let left = rect.left
        if (left + width > viewportWidth - margin) left = viewportWidth - margin - width
        left = Math.max(margin, left)
        let top = rect.bottom + gap
        if (top + height > viewportHeight - margin) {
          const above = rect.top - gap - height
          top = above >= margin ? above : Math.max(margin, viewportHeight - margin - height)
        }
        setPickerPos(previous => (
          Math.abs(previous.top - top) < 0.5 && Math.abs(previous.left - left) < 0.5 && Math.abs(previous.width - width) < 0.5
            ? previous
            : { top, left, width }
        ))
        return undefined
      }, [pickerOpen])

      useEffect(() => {
        if (!pickerOpen) return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (typePanelRef.current?.contains(target)) return
          if (typeTriggerRef.current?.contains(target)) return
          closePicker(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        return () => { document.removeEventListener('pointerdown', onPointerDown, true) }
      }, [pickerOpen, closePicker])

      useEffect(() => {
        if (!pickerOpen || pickerActiveSafe < 0) return
        document.getElementById(`cc-type-option-${pickerActiveSafe}`)?.scrollIntoView({ block: 'nearest' })
      }, [pickerOpen, pickerActiveSafe])

      const handleTypeSearchKeyDown = (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (filteredTypes.length === 0) return
          event.preventDefault()
          event.stopPropagation()
          setPickerActive(previous => {
            if (event.key === 'ArrowDown') return previous < 0 ? 0 : (previous + 1) % filteredTypes.length
            return previous <= 0 ? filteredTypes.length - 1 : previous - 1
          })
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          event.stopPropagation()
          const id = filteredTypes[pickerActiveSafe]
          if (id) pickType(id)
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closePicker(true)
          return
        }
        if (event.key === 'Tab') closePicker(false)
      }

      const handleDialogKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (!anyBusy) onClose()
          return
        }
        if (event.key === 'Tab') {
          const root = dialogRef.current
          if (!root) return
          const focusable = Array.from(root.querySelectorAll('button:not(:disabled), textarea:not(:disabled), input:not(:disabled)'))
            .filter(element => element.getClientRects().length > 0)
          if (focusable.length === 0) return
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey) {
            if (active === first || !root.contains(active)) { event.preventDefault(); last.focus() }
          } else if (active === last || !root.contains(active)) {
            event.preventDefault(); first.focus()
          }
          return
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          if (!anyBusy && hasWork) onAction('commit')
        }
      }

      const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘↵' : 'Ctrl+Enter'

      let checkHint = t('dialog.includeHint')
      let checkHintWarn = false
      if (!includeUnstaged) {
        checkHint = stats.stagedFiles > 0 ? t('dialog.stagedOnlyHint') : t('dialog.noStagedHint')
        checkHintWarn = stats.stagedFiles === 0
      }

      let pushHint = ''
      if (!repo.hasHead) pushHint = t('dialog.pushUnavailable')
      else if (repo.detached) pushHint = t('dialog.detachedHint')
      else if (!hasRemote) pushHint = t('dialog.noRemoteHint')
      else if (!repo.upstream) {
        pushHint = repo.remotes.length === 1 ? t('dialog.setUpstreamHint') : t('dialog.multiRemoteHint')
      } else if (repo.ahead > 0) pushHint = t('dialog.ahead', { count: repo.ahead })
      else pushHint = repo.upstream

      const typePanel = pickerOpen ? h(Portal, null,
        h('div', {
          ref: typePanelRef,
          className: 'cc-type-panel',
          style: { top: `${pickerPos.top}px`, left: `${pickerPos.left}px`, width: `${pickerPos.width}px` },
        },
        h('div', { className: 'cc-type-search' },
          h(SearchIcon, { size: 14 }),
          h('input', {
            ref: typeSearchRef,
            type: 'search',
            value: pickerQuery,
            placeholder: t('picker.search'),
            'aria-label': t('picker.search'),
            spellCheck: false,
            autoComplete: 'off',
            onChange: event => {
              setPickerQuery(event.currentTarget.value)
              setPickerActive(0)
            },
            onKeyDown: handleTypeSearchKeyDown,
          })
        ),
        h('div', {
          className: 'cc-type-list',
          role: 'listbox',
          'aria-label': t('dialog.typeLabel'),
          'aria-activedescendant': pickerActiveSafe >= 0 ? `cc-type-option-${pickerActiveSafe}` : undefined,
        },
        filteredTypes.length === 0
          ? h('div', { className: 'cc-type-empty', role: 'status' }, t('picker.noMatches'))
          : filteredTypes.map((id, index) => h('button', {
              key: id,
              type: 'button',
              role: 'option',
              id: `cc-type-option-${index}`,
              className: 'cc-type-option',
              'aria-selected': id === commitType ? 'true' : 'false',
              'data-active': index === pickerActiveSafe ? 'true' : undefined,
              onClick: () => pickType(id),
            },
            h('span', { className: 'cc-type-line1' },
              h('span', { className: 'cc-type-id' }, id),
              h('span', { className: 'cc-type-label' }, t(`type.${id}.label`))
            ),
            h('span', { className: 'cc-type-desc' }, t(`type.${id}.description`))
          ))
        )
      )) : null

      return h(React.Fragment, null,
        h('div', { className: 'cc-modal-root', role: 'presentation' },
        h('div', {
          className: 'cc-modal-mask',
          'aria-hidden': 'true',
          onMouseDown: () => { if (!anyBusy) onClose() },
        }),
        h('div', {
          ref: dialogRef,
          className: 'cc-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-busy': anyBusy || undefined,
          tabIndex: -1,
          onKeyDown: handleDialogKeyDown,
        },
        h('div', { className: 'cc-dialog-header' },
          h('h2', { id: titleId, className: 'cc-dialog-title' }, t('dialog.title')),
          h('button', {
            type: 'button',
            className: 'cc-dialog-close',
            'aria-label': t('dialog.close'),
            title: t('dialog.close'),
            disabled: anyBusy,
            onClick: onClose,
          }, h(CloseIcon, { size: 16 }))
        ),
        h('div', { className: 'cc-branch-row' },
          h(BranchIcon, { size: 16 }),
          h('span', { className: 'cc-branch-name' }, repo.branch || t('dialog.detached')),
          h('span', { className: 'cc-stats' },
            h('span', { className: 'cc-add' }, `+${workAdditions}`),
            h('span', { className: 'cc-del' }, `-${workDeletions}`)
          )
        ),
        h('div', { className: 'cc-type-head' },
          h('span', { className: 'cc-message-label' }, t('dialog.typeLabel')),
          h('button', {
            ref: typeTriggerRef,
            type: 'button',
            className: 'cc-type-trigger',
            'aria-haspopup': 'listbox',
            'aria-expanded': pickerOpen ? 'true' : 'false',
            disabled: anyBusy,
            title: t(`type.${commitType}.description`),
            onClick: () => { if (pickerOpen) closePicker(true); else openPicker() },
          },
          h('span', { className: 'cc-type-id' }, commitType),
          h('span', { className: 'cc-type-label' }, t(`type.${commitType}.label`)),
          h(ChevronDownIcon, { size: 12, className: 'cc-type-chevron' })
          )
        ),
        h('div', { className: 'cc-message-head' },
          h('label', { className: 'cc-message-label', htmlFor: 'cc-message-input' }, t('dialog.messageLabel')),
          h('button', {
            type: 'button',
            className: 'cc-gen-button',
            disabled: anyBusy || !hasWork,
            title: !hasWork ? (includeUnstaged ? t('error.NO_CHANGES') : t('error.NO_STAGED_CHANGES')) : t('dialog.generate'),
            onClick: () => onAction('generate'),
          }, generating ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : h(SparkleIcon, { size: 14 }),
          generating ? t('dialog.generating') : t('dialog.generate'))
        ),
        h('textarea', {
          ref: textareaRef,
          id: 'cc-message-input',
          className: 'cc-message-input',
          value: message,
          placeholder: t('dialog.messagePlaceholder'),
          'aria-label': t('dialog.messageLabel'),
          disabled: anyBusy,
          spellCheck: false,
          autoComplete: 'off',
          maxLength: 8000,
          onChange: event => onMessageChange(event.currentTarget.value),
          onKeyDown: event => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              if (!anyBusy && hasWork) onAction('commit')
            }
          },
        }),
        h('div', { className: 'cc-message-info', 'aria-live': 'polite' }, info || ''),
        h('label', { className: 'cc-check-row', 'data-disabled': anyBusy ? 'true' : undefined },
          h('span', { className: 'cc-checkbox' },
            h('input', {
              type: 'checkbox',
              checked: includeUnstaged,
              disabled: anyBusy,
              onChange: event => onIncludeChange(event.currentTarget.checked),
            }),
            h('span', { className: 'cc-checkbox-box' }, h(CheckIcon, { size: 12, className: 'cc-checkbox-glyph' }))
          ),
          h('span', null, t('dialog.includeUnstaged'))
        ),
        h('div', { className: 'cc-check-hint', 'data-warn': checkHintWarn ? 'true' : undefined }, checkHint),
        (error || (generating && info)) ? null : null,
        error ? h('div', { className: 'cc-dialog-error', role: 'alert' },
          h(AlertIcon, { size: 13 }),
          h('span', null, error)
        ) : null,
        h('div', { className: 'cc-dialog-actions' },
          h('button', {
            type: 'button',
            className: 'cc-action-button',
            'data-primary': 'true',
            disabled: anyBusy || !hasWork,
            onClick: () => onAction('commit'),
          },
          h('span', { className: 'cc-action-icon' }, busy === 'commit' ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : h(CommitIcon, { size: 18 })),
          h('span', { className: 'cc-action-label' }, busy === 'commit' ? t('dialog.committing') : t('dialog.commit')),
          h('span', { className: 'cc-action-meta' }, busy === 'commit' ? null : h('kbd', { className: 'cc-action-kbd' }, shortcut))
          ),
          h('button', {
            type: 'button',
            className: 'cc-action-button',
            disabled: anyBusy || !hasWork || pushBlocked,
            title: pushBlocked ? pushHint : undefined,
            onClick: () => onAction('commitPush'),
          },
          h('span', { className: 'cc-action-icon' }, busy === 'commitPush' ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : h(UploadIcon, { size: 18 })),
          h('span', { className: 'cc-action-label' }, busy === 'commitPush' ? t('dialog.commitPushing') : t('dialog.commitPush')),
          h('span', { className: 'cc-action-meta' }, pushBlocked ? pushHint : (repo.upstream ? repo.upstream : t('dialog.setUpstreamHint')))
          ),
          h('button', {
            type: 'button',
            className: 'cc-action-button',
            disabled: anyBusy || pushBlocked,
            title: pushBlocked ? pushHint : (repo.remotes.length > 1 && !repo.upstream ? t('dialog.multiRemoteHint') : undefined),
            onClick: () => onAction('push'),
          },
          h('span', { className: 'cc-action-icon' }, busy === 'push' ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : h(UploadIcon, { size: 18 })),
          h('span', { className: 'cc-action-label' }, busy === 'push' ? t('dialog.pushing') : t('dialog.push')),
          h('span', { className: 'cc-action-meta' }, pushHint)
          )
        )
        )
        ),
        typePanel
      )
    }

    // ---------- page ----------

    function ChangesPage(props) {
      const { t, sessionId, useDocumentPortal } = props
      const Portal = useDocumentPortal()

      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(false)
      const [loadError, setLoadError] = useState(null)
      const [selectedPath, setSelectedPath] = useState(null)
      const [collapsed, setCollapsed] = useState(false)
      const [filesCollapsed, setFilesCollapsed] = useState(false)
      const [search, setSearch] = useState('')
      const [refreshing, setRefreshing] = useState(false)
      const [diffData, setDiffData] = useState(null)
      const [diffLoading, setDiffLoading] = useState(false)
      const [diffError, setDiffError] = useState(null)
      const [diffRetry, setDiffRetry] = useState(0)
      const [notice, setNotice] = useState(null)
      const [dialogOpen, setDialogOpen] = useState(false)
      const [message, setMessage] = useState('')
      const [includeUnstaged, setIncludeUnstaged] = useState(true)
      const [commitType, setCommitType] = useState('feat')
      const [modalBusy, setModalBusy] = useState(null)
      const [modalError, setModalError] = useState(null)
      const [modalInfo, setModalInfo] = useState('')

      const loadSeq = useRef(0)
      const stateRef = useRef(null)
      const dialogOpenRef = useRef(false)
      const modalBusyRef = useRef(null)
      const modalActionRef = useRef(false)
      useEffect(() => { dialogOpenRef.current = dialogOpen }, [dialogOpen])
      useEffect(() => { modalBusyRef.current = modalBusy }, [modalBusy])
      useEffect(() => {
        if (!notice) return undefined
        const timer = window.setTimeout(() => setNotice(null), notice.kind === 'error' ? 9000 : 6000)
        return () => window.clearTimeout(timer)
      }, [notice])

      const applyState = useCallback((next) => {
        loadSeq.current += 1
        stateRef.current = next
        setState(next)
        setLoadError(null)
        setSelectedPath(previous => (
          previous && next && Array.isArray(next.changes) && next.changes.some(change => change.path === previous)
            ? previous
            : (next?.changes?.[0]?.path ?? null)
        ))
      }, [])

      const loadState = useCallback(async ({ silent = false, notify = false } = {}) => {
        if (!sessionId) return
        const sequence = ++loadSeq.current
        if (!silent) { setLoading(true); setLoadError(null) }
        try {
          const next = await apiRequest('/state', { sessionId })
          if (sequence !== loadSeq.current) return
          stateRef.current = next
          setState(next)
          setLoadError(null)
          setSelectedPath(previous => (
            previous && next.changes.some(change => change.path === previous)
              ? previous
              : (next.changes[0]?.path ?? null)
          ))
        } catch (error) {
          if (sequence !== loadSeq.current || (error && error.name === 'AbortError')) return
          const normalized = normalizeError(error)
          if (!silent) {
            setLoadError(normalized)
          } else if (notify) {
            setNotice({ kind: 'error', text: friendlyError(normalized, t) })
          }
        } finally {
          if (sequence === loadSeq.current) setLoading(false)
        }
      }, [sessionId, t])

      useEffect(() => {
        if (!sessionId) {
          loadSeq.current += 1
          stateRef.current = null
          setState(null)
          setLoading(false)
          setLoadError(null)
          setSelectedPath(null)
          setDiffData(null)
          setDiffError(null)
          setDialogOpen(false)
          return undefined
        }
        loadSeq.current += 1
        stateRef.current = null
        setState(null)
        setLoadError(null)
        setSelectedPath(null)
        setSearch('')
        setCollapsed(false)
        setFilesCollapsed(false)
        setDiffData(null)
        setDiffError(null)
        setNotice(null)
        setDialogOpen(false)
        setModalBusy(null)
        setMessage('')
        setModalError(null)
        setModalInfo('')
        void loadState({ silent: false })

        let disposed = false
        const refreshIfIdle = () => {
          if (disposed) return
          if (document.visibilityState !== 'visible') return
          if (dialogOpenRef.current || modalBusyRef.current !== null) return
          void loadState({ silent: true })
        }
        const timer = window.setInterval(refreshIfIdle, POLL_MS)
        window.addEventListener('focus', refreshIfIdle)
        return () => {
          disposed = true
          window.clearInterval(timer)
          window.removeEventListener('focus', refreshIfIdle)
        }
      }, [sessionId, loadState])

      const selectedChange = state?.status === 'ready'
        ? state.changes.find(change => change.path === selectedPath) || null
        : null
      const selectedExists = selectedChange !== null
      const fingerprint = state?.fingerprint || ''

      useEffect(() => {
        if (!sessionId || !selectedPath || !selectedExists) {
          setDiffData(null)
          setDiffError(null)
          setDiffLoading(false)
          return undefined
        }
        const controller = new AbortController()
        setDiffLoading(true)
        setDiffError(null)
        setDiffData(previous => (previous && previous.path === selectedPath ? previous : null))
        apiRequest('/diff', {
          sessionId,
          params: { path: selectedPath },
          signal: controller.signal,
        }).then((value) => {
          if (controller.signal.aborted) return
          setDiffData(value)
          setDiffLoading(false)
        }).catch((error) => {
          if (controller.signal.aborted || (error && error.name === 'AbortError')) return
          setDiffError(normalizeError(error))
          setDiffLoading(false)
        })
        return () => { controller.abort() }
      }, [sessionId, selectedPath, selectedExists, fingerprint, diffRetry])

      const refreshNow = async () => {
        if (refreshing || loading || !sessionId) return
        setRefreshing(true)
        await loadState({ silent: true, notify: true })
        setRefreshing(false)
      }

      const openDialog = () => {
        if (!state || state.status !== 'ready') return
        setNotice(null)
        setMessage('')
        setIncludeUnstaged(true)
        setCommitType(detectCommitType(state.changes))
        setModalError(null)
        setModalInfo('')
        setModalBusy(null)
        setDialogOpen(true)
      }

      const handleTypeChange = (next) => {
        setCommitType(next)
        setMessage(previous => applyTypePrefix(previous, next))
        if (modalError) setModalError(null)
        if (modalInfo) setModalInfo('')
      }

      const closeDialog = () => {
        if (modalBusy !== null) return
        setDialogOpen(false)
        setModalError(null)
        setModalInfo('')
      }

      const handleMessageChange = (value) => {
        setMessage(value)
        if (modalError) setModalError(null)
        if (modalInfo) setModalInfo('')
      }

      const handleIncludeChange = (value) => {
        setIncludeUnstaged(value)
        if (modalError) setModalError(null)
        if (modalInfo) setModalInfo('')
      }

      const runDialogAction = async (kind) => {
        if (modalActionRef.current || modalBusy !== null || !sessionId || !state) return
        modalActionRef.current = true
        setModalError(null)
        setModalInfo('')
        if (kind === 'generate') {
          setModalBusy('generate')
          try {
            const result = await apiRequest('/generate', {
              method: 'POST',
              sessionId,
              body: { includeUnstaged, type: commitType, locale: t('lang.code') },
            })
            setMessage(result.message)
            setModalInfo(t('dialog.generated'))
          } catch (error) {
            setModalError(t('dialog.generationFailed', { message: friendlyError(error, t) }))
          } finally {
            modalActionRef.current = false
            setModalBusy(null)
          }
          return
        }

        setModalBusy(kind)
        try {
          if (kind === 'commit' || kind === 'commitPush') {
            const result = await apiRequest(kind === 'commit' ? '/commit' : '/commit-push', {
              method: 'POST',
              sessionId,
              body: { includeUnstaged, type: commitType, message, locale: t('lang.code') },
            })
            applyState(result.state)
            setDialogOpen(false)
            setMessage('')
            setModalInfo('')
            const commit = result.commit || {}
            setNotice({
              kind: 'success',
              text: kind === 'commit'
                ? t('dialog.commitDone', { hash: commit.hash || '', subject: commit.subject || '' })
                : t('dialog.commitPushDone', { hash: commit.hash || '', subject: commit.subject || '' }),
            })
            return
          }
          if (kind === 'push') {
            const result = await apiRequest('/push', {
              method: 'POST',
              sessionId,
              body: {},
            })
            applyState(result.state)
            setDialogOpen(false)
            setModalInfo('')
            setNotice({
              kind: 'success',
              text: t('dialog.pushDone', { remote: result.state?.repo?.upstream || t('dialog.push') }),
            })
            return
          }
        } catch (error) {
          const normalized = normalizeError(error)
          if (kind === 'commitPush' && normalized.code === 'PUSH_FAILED'
            && normalized.details && normalized.details.committed) {
            const commit = normalized.details.commit || {}
            const pushMessage = normalized.details.pushMessage || normalized.message
            setDialogOpen(false)
            setNotice({
              kind: 'error',
              text: t('dialog.commitPushPartial', {
                hash: commit.hash || 'HEAD',
                message: shortDetail(pushMessage),
              }),
            })
            if (normalized.details.state) {
              applyState(normalized.details.state)
            } else {
              try {
                const next = await apiRequest('/state', { sessionId })
                applyState(next)
              } catch { /* the partial-failure notice already carries the important result */ }
            }
            return
          }
          setModalError(kind === 'generate'
            ? t('dialog.generationFailed', { message: friendlyError(error, t) })
            : friendlyError(error, t))
        } finally {
          modalActionRef.current = false
          setModalBusy(null)
        }
      }

      const repo = state?.status === 'ready' ? state.repo : null
      const changes = state?.status === 'ready' ? state.changes : []
      const stats = state?.status === 'ready' ? state.stats : null

      const visibleFiles = useMemo(() => {
        const needle = search.trim().toLowerCase()
        if (!needle) return changes
        return changes.filter(change => change.path.toLowerCase().includes(needle)
          || (change.oldPath && change.oldPath.toLowerCase().includes(needle)))
      }, [changes, search])

      let body
      if (!state && loading) {
        body = h('div', { className: 'cc-body cc-body-single' },
          h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon' }, h('span', { className: 'cc-spinner cc-spinner-large', 'aria-hidden': 'true' })),
              h('p', { className: 'cc-center-title' }, t('page.loadingChanges'))
            )
          )
        )
      } else if (!state && loadError) {
        const unavailable = loadError.code === 'WORKSPACE_UNAVAILABLE'
        body = h('div', { className: 'cc-body cc-body-single' },
          h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon', 'data-tone': 'error' }, h(AlertIcon, { size: 22 })),
              h('p', { className: 'cc-center-title' }, unavailable ? t('page.unavailableTitle') : t('page.errorTitle')),
              h('p', { className: 'cc-center-hint' }, unavailable ? t('page.unavailableHint') : friendlyError(loadError, t)),
              h('button', { type: 'button', className: 'cc-retry', onClick: () => { void refreshNow() } }, t('page.retry'))
            )
          )
        )
      } else if (state && state.status === 'not-repo') {
        body = h('div', { className: 'cc-body cc-body-single' },
          h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon' }, h(GitIcon, { size: 23 })),
              h('p', { className: 'cc-center-title' }, t('page.notRepoTitle')),
              h('p', { className: 'cc-center-hint' }, t('page.notRepoHint')),
              state.workspace?.path ? h('p', { className: 'cc-center-path' }, state.workspace.path) : null
            )
          )
        )
      } else if (state && state.status === 'ready' && changes.length === 0) {
        body = h('div', { className: 'cc-body cc-body-single' },
          h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon' }, h(SuccessIcon, { size: 23 })),
              h('p', { className: 'cc-center-title' }, t('page.cleanTitle')),
              h('p', { className: 'cc-center-hint' }, t('page.cleanHint'))
            )
          )
        )
      } else if (state && state.status === 'ready') {
        const selectedBase = selectedPath ? selectedPath.slice(selectedPath.lastIndexOf('/') + 1) : ''
        const selectedDir = selectedPath ? selectedPath.slice(0, selectedPath.lastIndexOf('/') + 1) : ''
        let mainContent
        if (!selectedChange) {
          mainContent = h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon' }, h(FileDiffIcon, { size: 23 })),
              h('p', { className: 'cc-center-title' }, t('page.selectFileTitle')),
              h('p', { className: 'cc-center-hint' }, t('page.selectFileHint'))
            )
          )
        } else {
          const currentDiff = diffData && diffData.path === selectedPath ? diffData : null
          const hunks = currentDiff && !currentDiff.binary ? parseDiff(currentDiff.diff) : []
          let diffBody
          if (diffLoading && !currentDiff) {
            diffBody = h('div', { className: 'cc-center' },
              h('div', { className: 'cc-center-inner' },
                h('span', { className: 'cc-loading-row' },
                  h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }),
                  t('page.diffLoading')
                )
              )
            )
          } else if (diffError) {
            diffBody = h('div', { className: 'cc-center' },
              h('div', { className: 'cc-center-inner' },
                h('span', { className: 'cc-center-icon', 'data-tone': 'error' }, h(AlertIcon, { size: 22 })),
                h('p', { className: 'cc-center-title' }, t('page.diffErrorTitle')),
                h('p', { className: 'cc-center-hint' }, friendlyError(diffError, t)),
                h('button', {
                  type: 'button',
                  className: 'cc-retry',
                  onClick: () => { setDiffRetry(value => value + 1) },
                }, t('page.retry'))
              )
            )
          } else if (!currentDiff) {
            diffBody = null
          } else if (currentDiff.binary) {
            diffBody = h('div', { className: 'cc-center' },
              h('div', { className: 'cc-center-inner' },
                h('span', { className: 'cc-center-icon' }, h(FileDiffIcon, { size: 23 })),
                h('p', { className: 'cc-center-title' }, t('page.binaryTitle')),
                h('p', { className: 'cc-center-hint' }, t('page.binaryHint'))
              )
            )
          } else if (hunks.length === 0) {
            diffBody = h('div', { className: 'cc-center' },
              h('div', { className: 'cc-center-inner' },
                h('span', { className: 'cc-center-icon' }, h(FileDiffIcon, { size: 23 })),
                h('p', { className: 'cc-center-title' }, t('page.noDiffTitle')),
                h('p', { className: 'cc-center-hint' }, t('page.noDiffHint'))
              )
            )
          } else {
            const oldTotal = currentDiff.oldLineCount
            const afterHunks = omittedAfterHunks(hunks, oldTotal)
            const lines = []
            let key = 0
            for (let hunkIndex = 0; hunkIndex < hunks.length; hunkIndex += 1) {
              const hunk = hunks[hunkIndex]
              const before = omittedBeforeHunk(hunk, hunkIndex > 0 ? hunks[hunkIndex - 1] : null)
              if (before > 0) {
                lines.push(h('div', { key: `gap-${key++}`, className: 'cc-gap' }, t('page.folded', { count: before })))
              }
              for (const line of hunk.lines) {
                const kindClass = line.kind === 'add' ? ' cc-line-add' : line.kind === 'del' ? ' cc-line-del' : ''
                const marker = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '
                const codeChildren = Array.isArray(line.segments)
                  ? line.segments.map((segment, segmentIndex) => h('span', {
                      key: segmentIndex,
                      className: segment.changed
                        ? (line.kind === 'add' ? 'cc-code-inline-add' : 'cc-code-inline-del')
                        : undefined,
                    }, segment.text))
                  : [line.content]
                lines.push(h('div', { key: `line-${key++}`, className: `cc-line${kindClass}` },
                  h('span', { className: 'cc-ln' }, line.oldNum === null ? '' : line.oldNum),
                  h('span', { className: 'cc-ln' }, line.newNum === null ? '' : line.newNum),
                  h('span', { className: 'cc-marker' }, marker),
                  h('span', { className: 'cc-code' }, ...codeChildren)
                ))
              }
            }
            if (afterHunks !== null && afterHunks > 0) {
              lines.push(h('div', { key: `gap-${key++}`, className: 'cc-gap' }, t('page.folded', { count: afterHunks })))
            }
            diffBody = h(React.Fragment, null,
              currentDiff.truncated ? h('div', { className: 'cc-diff-notice', role: 'status' }, t('page.truncated')) : null,
              h('div', { className: 'cc-diff-scroll', tabIndex: 0, 'aria-label': selectedPath },
                h('div', { className: 'cc-diff-code' }, ...lines)
              )
            )
          }

          mainContent = h('div', { className: 'cc-diff-view' },
            h('button', {
              type: 'button',
              className: 'cc-diff-filebar',
              'data-collapsed': collapsed ? 'true' : undefined,
              'aria-expanded': collapsed ? 'false' : 'true',
              'aria-label': selectedPath,
              onClick: () => { setCollapsed(value => !value) },
            },
            h(ChevronDownIcon, { size: 13, className: 'cc-chevron' }),
            h('span', { className: 'cc-diff-filebar-path' },
              h('span', { className: 'cc-file-dir' }, selectedDir),
              selectedBase
            ),
            selectedChange.oldPath ? h('span', { className: 'cc-diff-filebar-old' }, `← ${selectedChange.oldPath}`) : null,
            h('span', { className: 'cc-diff-filebar-spacer' }),
            diffLoading ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : null,
            h('span', { className: 'cc-diff-filebar-stats' },
              h('span', { className: 'cc-add' }, `+${selectedChange.additions}`),
              h('span', { className: 'cc-del' }, `-${selectedChange.deletions}`)
            )
            ),
            collapsed ? null : diffBody
          )
        }

        const fileRows = visibleFiles.map((change) => {
          const slash = change.path.lastIndexOf('/')
          const directory = slash >= 0 ? change.path.slice(0, slash + 1) : ''
          const base = slash >= 0 ? change.path.slice(slash + 1) : change.path
          const statusLetter = change.status === 'added' ? 'A'
            : change.status === 'deleted' ? 'D'
              : change.status === 'renamed' ? 'R'
                : change.status === 'untracked' ? 'U'
                  : change.status === 'conflicted' ? '!' : 'M'
          const flags = `${change.staged ? t('status.staged') : ''}${change.staged && change.unstaged ? ' · ' : ''}${change.unstaged ? t('status.unstaged') : ''}`
          const label = `${t(`status.${change.status}`)} · ${change.path}${flags ? ` · ${flags}` : ''} · +${change.additions} -${change.deletions}`
          return h('button', {
            key: change.path,
            type: 'button',
            className: 'cc-file-row',
            'aria-current': change.path === selectedPath ? 'true' : undefined,
            'aria-label': label,
            title: change.path,
            'data-selected': change.path === selectedPath ? 'true' : undefined,
            onClick: () => {
              setSelectedPath(change.path)
              setCollapsed(false)
              setDiffError(null)
              setDiffData(previous => (previous && previous.path === change.path ? previous : null))
            },
          },
          h('span', { className: 'cc-file-status', 'data-status': change.status, 'aria-hidden': 'true' }, statusLetter),
          h('span', { className: 'cc-file-path' },
            directory ? h('span', { className: 'cc-file-dir' }, directory) : null,
            h('span', { className: 'cc-file-name' }, base)
          ),
          h('span', { className: 'cc-file-deltas', 'aria-hidden': 'true' },
            change.additions > 0 ? h('span', { className: 'cc-add' }, `+${change.additions}`) : null,
            change.deletions > 0 ? h('span', { className: 'cc-del' }, `-${change.deletions}`) : null
          )
          )
        })

        const fileSidebar = h('aside', {
          className: 'cc-files',
          'aria-label': t('page.filesLabel'),
          'data-collapsed': filesCollapsed ? 'true' : undefined,
        },
          h('div', { className: 'cc-files-head' },
            h('span', { className: 'cc-files-title' }, t('page.filesTitle')),
            h('span', { className: 'cc-files-count' }, String(changes.length)),
            h('button', {
              type: 'button',
              className: 'cc-files-toggle',
              'aria-label': t(filesCollapsed ? 'page.filesExpand' : 'page.filesCollapse'),
              title: t(filesCollapsed ? 'page.filesExpand' : 'page.filesCollapse'),
              'aria-expanded': filesCollapsed ? 'false' : 'true',
              onClick: () => setFilesCollapsed(value => !value),
            }, h(ChevronDownIcon, { size: 13, className: 'cc-chevron' }))
          ),
          h('div', { className: 'cc-search' },
            h(SearchIcon, { size: 15 }),
            h('input', {
              type: 'search',
              value: search,
              placeholder: t('page.searchPlaceholder'),
              'aria-label': t('page.searchPlaceholder'),
              spellCheck: false,
              autoComplete: 'off',
              onChange: event => setSearch(event.currentTarget.value),
            }),
            search.length > 0 ? h('button', {
              type: 'button',
              className: 'cc-search-clear',
              'aria-label': t('page.searchClear'),
              title: t('page.searchClear'),
              onClick: () => setSearch(''),
            }, h(CloseIcon, { size: 13 })) : null
          ),
          h('div', { className: 'cc-file-list', role: 'group', 'aria-label': t('page.filesLabel') },
            fileRows.length > 0
              ? fileRows
              : h('div', { className: 'cc-file-empty', role: 'status' }, search.trim() ? t('page.noMatches') : t('page.noChanges'))
          )
        )

        body = h('div', { className: 'cc-body' },
          h('section', { className: 'cc-main', 'aria-label': t('page.title') }, mainContent),
          fileSidebar
        )
      } else {
        body = h('div', { className: 'cc-body cc-body-single' },
          h('div', { className: 'cc-center' },
            h('div', { className: 'cc-center-inner' },
              h('span', { className: 'cc-center-icon' }, h('span', { className: 'cc-spinner cc-spinner-large', 'aria-hidden': 'true' })),
              h('p', { className: 'cc-center-title' }, t('page.loadingChanges'))
            )
          )
        )
      }

      const paneHead = state?.status === 'ready' && repo ? h('div', { className: 'cc-pane-head' },
        h('div', { className: 'cc-pane-head-main' },
          h('span', { className: 'cc-branch-tile', 'aria-hidden': 'true' }, h(BranchIcon, { size: 17 })),
          h('div', { className: 'cc-pane-title' },
            h('div', { className: 'cc-pane-title-row' },
              h('span', { className: 'cc-pane-branch', title: repo.branch || t('page.detached') },
                repo.branch || t('page.detached')),
              repo.upstream ? h('span', {
                className: 'cc-upstream-pill',
                title: t('page.tracking', { upstream: repo.upstream }),
              }, repo.upstream) : null
            ),
            h('div', { className: 'cc-pane-meta' },
              h('span', { className: 'cc-pane-repo', title: repo.root }, repo.name || state.workspace?.title || ''),
              repo.name || state.workspace?.title ? h('span', { className: 'cc-pane-dot', 'aria-hidden': 'true' }) : null,
              stats ? h('span', {
                className: 'cc-pane-stats',
                'aria-label': `+${stats.additions} -${stats.deletions}`,
              },
              h('span', { className: 'cc-add' }, `+${stats.additions}`),
              h('span', { className: 'cc-del' }, `-${stats.deletions}`)
              ) : null
            )
          )
        ),
        h('div', { className: 'cc-pane-actions' },
          h('button', {
            type: 'button',
            className: 'cc-icon-button',
            'aria-label': t('page.refresh'),
            title: t('page.refresh'),
            disabled: !sessionId || refreshing || loading,
            onClick: () => { void refreshNow() },
          }, h('span', { className: 'cc-refresh-glyph', 'data-busy': refreshing ? 'true' : undefined },
            h(RefreshIcon, { size: 16 }),
            refreshing ? h('span', { className: 'cc-spinner', 'aria-hidden': 'true' }) : null
          )),
          h('button', {
            type: 'button',
            className: 'cc-commit-button',
            title: t('page.commitAction'),
            disabled: !state || state.status !== 'ready',
            onClick: openDialog,
          }, h(CommitIcon, { size: 15 }), h('span', null, t('dialog.commit')))
        )
      ) : null

      const dialog = dialogOpen && state?.status === 'ready' ? h(CommitDialog, {
        key: sessionId,
        t,
        state,
        message,
        onMessageChange: handleMessageChange,
        includeUnstaged,
        onIncludeChange: handleIncludeChange,
        commitType,
        onTypeChange: handleTypeChange,
        Portal,
        busy: modalBusy,
        error: modalError,
        info: modalInfo,
        onClose: closeDialog,
        onAction: runDialogAction,
      }) : null

      const toast = notice ? h('div', {
        className: 'cc-toast',
        'data-kind': notice.kind,
        role: notice.kind === 'error' ? 'alert' : 'status',
      },
      notice.kind === 'error' ? h(AlertIcon, { size: 15 }) : h(SuccessIcon, { size: 15 }),
      h('span', { className: 'cc-toast-text' }, notice.text),
      h('button', {
        type: 'button',
        className: 'cc-toast-close',
        'aria-label': t('dialog.dismiss'),
        title: t('dialog.dismiss'),
        onClick: () => setNotice(null),
      }, h(CloseIcon, { size: 13 }))
      ) : null

      const page = h('div', { className: 'cc-page', 'aria-busy': (loading || refreshing) || undefined },
        h('style', null, CSS),
        paneHead,
        body
      )

      if (!Portal) return page
      return h(React.Fragment, null, page, h(Portal, null, toast, dialog))
    }

    const TAB_ID = '@local/dsh-code-changes'
    const TAB_KIND = 'code-changes'

    function ChangesTabTitle({ t }) {
      return h(React.Fragment, null,
        h(ChangesIcon, { size: 16 }),
        h('span', null, t('page.title'))
      )
    }

    function ChangesHeaderTrigger({ t, openChanges }) {
      return h(React.Fragment, null,
        h('style', null, HEADER_CSS),
        h('button', {
          type: 'button',
          className: 'cc-header-trigger',
          title: t('guide.description'),
          'aria-label': t('guide.description'),
          onClick: openChanges,
        },
        h(ChangesIcon, { size: 15 }),
        h('span', { className: 'cc-header-trigger-label' }, t('nav.title'))
        )
      )
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-code-changes: dictionaries')
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: () => t('page.title'),
          guide: [{
            id: 'changes',
            order: 15,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: ChangesIcon,
          }],
        }), 'dsh-code-changes: tab type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, ChangesPage)), 'dsh-code-changes: tab body')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: TAB_ID,
          locale: NS,
        }, ChangesTabTitle)), 'dsh-code-changes: tab title')
        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'code-changes-opener',
          order: 5,
          locale: NS,
          inject: (sessionId) => ({
            openChanges: () => {
              const opened = typeof ctx.sidebarRight.openTabIn === 'function'
                ? ctx.sidebarRight.openTabIn(sessionId, TAB_KIND)
                : undefined
              if (opened === undefined) ctx.sidebarRight.openTab(TAB_KIND)
            },
          }),
        }, ChangesHeaderTrigger)), 'dsh-code-changes: header opener')
      },
      // Kept for focused unit tests without going through the browser slot runtime.
      _test: {
        parseDiff, wordDiff, omittedBeforeHunk, omittedAfterHunks, friendlyError,
        dictionaries: { zh, en },
        detectCommitType, applyTypePrefix, CONVENTIONAL_IDS,
      },
    }
  },
})
