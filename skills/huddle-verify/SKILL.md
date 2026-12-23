---
name: huddle-verify
description: Use immediately before claiming work is complete, fixed, or passing, and before a commit or PR/MR.
---

# Huddle verification before completion

Evidence comes before a completion claim.

1. Identify the exact command that proves each Issue requirement, including its named test command.
2. Run those commands now, in the Issue worktree; do not reuse an old result or infer success from a diff.
3. Read the complete output and verify the exit status, pass/fail counts, and warnings.
4. Compare the result with the Issue's contract and list anything not completed under **What was NOT done**.
5. Report only the real counts from the fresh run in the commit, PR/MR, or `Ready for review again` comment.

A focused test passing does not replace the full required suite. If a command fails, investigate with `huddle-debug`; do not say it passes. Before a PR/MR, also follow `huddle-play` to fetch and merge the current base, then rerun verification.

**In OpenAI Codex:** use the Huddle command named by the session start and approve network access for platform commands when Codex asks. This skill never merges; only the Coach merges an approved PR/MR.

For scratch files (including PR bodies, downloads or test logs), get a repository-owned folder with `huddle clean --temp-dir`. Keep the returned path, and remove only that folder with `huddle clean --remove-temp-dir <path>` after use. Remove a temporary Git worktree with `git worktree remove` without force before disposing of its scratch folder. (§16)

## Test runs leave nothing behind (Issue #566)

Run a project's tests with the system's temporary folder pointing at a folder of the run's own, which goes when the run ends, also when it failed or was stopped. From the checkout under test, in one command (keep the parentheses; it gives back the tests' own exit status):

```bash
T="$(node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" clean --temp-dir --tests)" && (trap 'node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" clean --remove-temp-dir "$T"' EXIT; trap 'exit 130' HUP INT TERM; TMPDIR="$T" TMP="$T" TEMP="$T" <the test command>)
```

- `--tests` is only for this: everything inside is a leftover of the tests, the Git repos they made included. Never keep work, a clone or a worktree there; scratch files use `--temp-dir` alone.
- If the run was killed before it could remove the folder, run `clean --remove-temp-dir <path>` yourself.
- When the project's tests cannot work there (for example a socket path that gets too long: macOS allows 104 bytes), run them as before and say so once. A test that fails only there is not a failure of the change.

## Who does each step

Do every authorized step yourself. Use numbered 🙋 Only you steps for actions that require the person, following docs/design.md §13.
If a permission is denied, stop and never look for another way. In the closing message, report what you did and name the next step.
