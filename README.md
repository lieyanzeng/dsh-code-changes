# Code changes

Review and commit the current DeepSeek Harness Session workspace's Git changes from the right sidebar.

## What it does

- Adds a **Changes** tab to the right sidebar for the current Session, plus a compact **Changes** button in the conversation header and a card in the right-sidebar guide. The tab stays bound to its Session and follows that Session's working directory, including worktrees.
- Lists every local change: modified, added, deleted, renamed, untracked and conflicted files, with per-file `+/-` counts.
- Adapts to the sidebar width:
  - In a narrow pane, changed files appear as compact selectable chips above the diff.
  - In a wide pane, a searchable file rail sits beside the diff.
  - The file-list header can collapse the list in a narrow pane to give the diff more room.
- Shows a line-by-line diff for the selected file, with old/new line numbers, inline word highlights, folded unchanged context, binary handling, rename awareness, and truncation for very large diffs.
- Opens a commit/push dialog that can:
  - commit staged changes only, or commit all local changes including untracked files;
  - commit and push the current branch;
  - push the current branch (sets an upstream on the first push).
- Generates an editable commit message offline from the real change set, following the Conventional Commits vocabulary (`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`). A searchable type picker in the dialog shows each type with its localized description; the plugin preselects a type from the changed paths (all docs → `docs`, all tests → `test`, CI configs → `ci`, build files → `build`, new source files → `feat`, otherwise `refactor`), and switching the type re-prefixes the subject while keeping your edits. Leaving the message blank at commit time generates one automatically with the selected type.
- Shows clear success and partial-failure notices, including "committed but push failed" with the commit hash and subject.

## Use

1. Open a Session.
2. Click **变更 / Changes** next to the Session title, or expand the right sidebar and pick **变更 / Changes** from its guide.
3. Select a changed file to inspect its diff.
4. Click the commit button in the panel header to open **提交或推送 / Commit or push**.

The panel refreshes when the window regains focus and polls periodically while visible. Use the refresh button after external Git changes when you do not want to wait.

## Requirements and limits

- The Session workspace must be on the local machine and inside a Git repository. Remote execution hosts are not supported.
- Uses the installed `git` executable and the credentials configured for it; the plugin never stores or transmits credentials.
- Commit-message generation is deterministic and local: no model request is made and no diff content leaves the machine.
- Same-origin API only; the browser sends a Session id and a file path returned by the plugin, never a filesystem path.
- The first push of a branch sets its upstream. A repository with several remotes and no upstream must set the upstream first.

## Install

1. In DeepSeek Harness, open **Plugins**.
2. Choose **Add plugin** and select this package directory.
3. Enable the **Code changes** row if it is not enabled already.
