---
name: huddle-setup
description: Use when a team wants to put Huddle in a repo for the first time, or to refresh its CLAUDE.md block and templates after updating the plugin.
---

# huddle-setup

Installs Huddle in the repo you are in. Run it from the repo root, on a branch that is not the default branch.

**In OpenAI Codex** (Issue #225): instead of `claude plugin …`, run `codex plugin marketplace upgrade huddle` and `codex plugin add huddle@huddle`; instead of `/reload-plugins`, open a new Codex chat; make the worktree with `git worktree add` instead of `EnterWorktree`; run `gh`, `glab` and `git push` with network access (approve it when Codex asks). A first install in Codex: `codex plugin marketplace add SrProfessional/Huddle`, then `codex plugin add huddle@huddle`; with the marketplace already added: `codex plugin marketplace upgrade huddle`, then `codex plugin add huddle@huddle` (the VS Code extension's own `codex` when it is not on the PATH: the team guide, «A mixed team»); then trust the hook once in terminal Codex (`codex --no-daemon`, `/hooks`) and open a new Codex chat.

## Look at `huddle.json` first

Before asking anything, look for `huddle.json` in the repo root and read it. A repo that already has a valid one is set up: to bring it to a newer Huddle, use `/huddle-update` (it also asks any question a new release added).

- **It exists and is valid, and you are not its Coach:** run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor`. If the login is not `coach`,
  stop and change nothing, with one plain message: «This project already uses Huddle; its Coach is <login>. You do not need
  /huddle-setup: type /reload-plugins and work with /huddle-play <n>.»
- **It exists and is valid** (a refresh by the Coach, for example after updating the plugin): **ask nothing**. Everything the questions would ask is already in the file. Go straight to «Do» and run `node "${CLAUDE_PLUGIN_ROOT}/lib/setup/cli.mjs"` with no flags: it reuses the file's answers, replaces the block of `CLAUDE.md` and of `AGENTS.md` (the same block, for OpenAI Codex) and refreshes the templates. In your report say what changed: the block (updated or not), the templates written, and the templates **kept** because the project edited them (the report's `skipped`), with the one-line way to get the current one.
- **It does not exist, or it is invalid or incomplete**: ask **only** for what is missing. Run the CLI once with no flags: for a missing file it fails naming each missing field (`"platform" is required`), and for an invalid one it names the field. Ask only the questions below that match those fields, and keep what the file already says.
- **No file here:** first run `git fetch origin` and look for it on the remote's default branch: `git show origin/HEAD:huddle.json`
  (else `origin/main`, else `origin/master`). If it is there, stop and change nothing: «This project is already set up on <platform>; its
  Coach is <login>. Update your copy first (git pull on <default branch>).» If the fetch fails, say so in one line and go on.
- **No file anywhere** is a first install: ask all five.

## Ask (one message, in the Player's language; only on a first install, or for the fields that are missing)

1. **Platform:** `github` or `gitlab`.
2. **Host:** empty for github.com / gitlab.com; otherwise the server name (GitHub Enterprise, self-managed GitLab).
3. **Project:** `owner/repo` on GitHub, the project path (groups allowed) on GitLab. Offer the one from `git remote get-url origin`.
4. **Coach:** the login of the one person who hands out Issues, answers decisions, reviews and merges, for example `SrProfessional`. Offer the login of the Player running the setup: `gh api user --jq .login` on GitHub, `glab api user` (the `username` field) on GitLab. If that command fails, ask without an offer.
5. **Team:** the logins of the Players who get Issues, separated by commas, for example `SrProfessional, Santiago123`. Optional: max open Issues per person (empty = no limit), default branch.
6. **Staging branch:** «Does the project have a staging (or QA) branch where changes are tested before they go to <default branch>? Give its name, or none.» Pass the answer as `--staging-branch <name>` (`none` is stored as `""`). If `huddle.json` already has the key, keep it and do not ask again. With it set, Issue branches start from staging, their PRs/MRs target it, and `/huddle-release` takes staging to the default branch (docs/design.md §21).
7. **Language:** «In which language should the sessions chat with the team (for example es or en)? Each person can still choose their own with `huddle language`.» Offer the language the person is writing in. Pass it as `--language <code>` (empty: each person's machine language). If `huddle.json` already has the key, keep it and do not ask again. The repo itself stays in English.

Do not ask how the labels are kept: the sessions keep them right and the board repairs itself when a session opens, so setup writes no
cloud labels job and uses no CI minutes. A `labels_job` already in `huddle.json` is kept as it is.

Never ask for a token. If `gh`/`glab` is not logged in to that host, tell the Player to log in themselves and stop.

## Do

1. Run, in the repo root (leave out the flags for answers that were left empty; with a valid `huddle.json` give no flags at all):
   `node "${CLAUDE_PLUGIN_ROOT}/lib/setup/cli.mjs" --platform <p> --host <h> --project <x> --coach <login> --assignees a,b --staging-branch <name|none>`
2. It writes `huddle.json` and the Issue and PR/MR templates of that platform, and inserts the Huddle block
   in `CLAUDE.md` and in `AGENTS.md` (OpenAI Codex reads that one). It also writes `.codex/config.toml`, which declares Huddle for OpenAI Codex in this repo (Issue #215), and `.claude/settings.json` with the marketplace and the enabled plugin (`extraKnownMarketplaces.huddle` and
   `enabledPlugins["huddle@huddle"]`): it creates the file, or merges those two keys and keeps every other key. Run again later and it replaces only that block; the project's own text and edited templates stay.
   If the project already runs the labels job under another file name (any workflow, or `.gitlab-ci.yml` and the files it includes, that runs the labels command), setup keeps it and adds no second one; its notes name that file and say when it pins an older Huddle (`HUDDLE_REF`). Updating that pin is a PR the Coach's session opens.
   That file is only a helper: it enables the plugin for the project and, in the CLI, registers the marketplace silently after the folder's own trust dialog. It does not install Huddle for anyone.
3. Read the JSON report. Show the Player `written`, `skipped` and every line of `notes`, except the one for new Players, with the install prompt (step 5) (on GitLab, only when `huddle.json`
   has a `labels_job` other than `sessions` written by hand, the notes name a pipeline schedule and its cron: the Coach's session creates or updates it with `glab api` (`/projects/:id/pipeline_schedules`), or gives the «🙋 Only you» steps if it cannot, and the `HUDDLE_TOKEN` variable, a secret that only the
   person can create: give them the «🙋 Only you» steps of docs/gitlab.md, «The HUDDLE_TOKEN step»).
3b. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" update --json`: each entry of `offers` (Issue #457: today Huddle's status line, which records the usage-limit reset time) is asked once as a multiple choice with `AskUserQuestion` (its `ask`, the recommended option first) and nothing is written before the choice. On a yes run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" update --accept <id>`: it writes the main checkout's per-machine, git-ignored `.claude/settings.local.json` (never the committed `.claude/settings.json`). On a no run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" update --decline <id>`: remembered on this machine. An existing status line is chained, never replaced.
3c. **How many subagents at once (Issue #572).** Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" limit --ask --json`. In Codex run both commands (this one and that of the choice) outside the sandbox (approve it when Codex asks: they write in the home folder). When it has `notRecorded`, do what it says first; ask the person only once all the same. When its `question` is `null` a number was already chosen on this machine: ask nothing. Otherwise ask it once as a multiple choice (`AskUserQuestion` in Claude Code; in Codex `request_user_input`, else `request_user_input_async`; a numbered list otherwise) with its `ask` and its `options`, the recommended one first with its `why`; «Other» is any number. Then run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" <command>` with the `command` of the choice (`limit <n>` for another number), the recommended one too, so it is saved and not asked again, and say what its output says changed. It never holds up the setup: until the answer the recommended number is used, and nothing goes in the repo.
4. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor` and show the result. If it reports a missing label, run
   `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels` (the Coach's login only). If it shows `codex hook` with ⚠, give the person its steps as «🙋 Only you» steps: only they
   can trust Huddle's startup hook, in Codex. Never write that trust yourself, and never look for a way around it.
5. Give the Coach **one message** to send to every Player, who uses it once on their computer: the one in step 6 of `${CLAUDE_PLUGIN_ROOT}/skills/huddle-team/SKILL.md`
   (read it there). Translate and fill in the lines around the install prompt as that step says, and keep the prompt word for word. It works in Claude Code and in Codex, also
   with only the VS Code extension. Add no commands and no `/plugins` steps: the message links to them. Say to
   send it only after the setup's PR/MR is merged: before that the prompt finds no `huddle.json` on the default branch and would set the project up again.
6. Tell the Player, in one line: the areas of the project are its milestones, and each area's percentage counts the
   Issues still to write, which the Coach states on a line of the milestone description, for example `Huddle remaining: 4`
   (see `huddle progress`).
7. Tell the Player to review and commit the files in a branch and PR/MR. Do not commit to the default branch.

## Who does each step

Before you hand a step to the person, check whether you can do it yourself with the tools and logins you have (`gh`, `glab`,
and the repo's own tools). If you can, do it and report what you did. Only a step that needs something you cannot have goes to them: a second
person's account, a payment, a secret, a phone or another device, a legal or business decision, a paid action they must
approve, or a permission that was denied. Write that step as numbered «🙋 Only you» steps for someone with no technical
background (docs/design.md §13): one action per step, a copy block for what is pasted, «You should see:» and «If you see
something else:». Your closing message says what you did yourself, and its next step is either a step you will take or those
🙋 steps. If a permission is denied or a credential is missing, stop and ask; never look for another way.
