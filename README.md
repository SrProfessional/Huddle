# Huddle: Decision-led development for teams coding with AI

[![Website](https://img.shields.io/badge/website-srprofessional.github.io%2FHuddle-4336d8)](https://srprofessional.github.io/Huddle/)

Huddle is a plugin for Claude Code and OpenAI Codex and a decision-led team workflow for AI coding. One person, the
Coach, hands out tasks as Issues. Each Player runs the Issue (`/huddle-play <n>` in Claude Code, `$huddle-play <n>` in
Codex) in a session. The session works on its own branch, stops to ask when a decision is not its to make, opens a pull
request (a merge request on GitLab) and waits for the review on its own.

The Coach and each Player may use either tool, at the same time: the sessions talk only through GitHub or GitLab. It
works with GitHub and GitLab, including self-managed GitLab. **Website:** <https://srprofessional.github.io/Huddle/>.

> **Status:** this checkout is Huddle 1.0.17. See the [latest published release](https://github.com/SrProfessional/Huddle/releases/latest)
> for the downloadable version and the [changelog](CHANGELOG.md) for changes. The design is in [docs/design.md](docs/design.md).

**Docs:** [the method](docs/decision-led-development.md) · [roles](docs/roles.md) · [first day](docs/first-day.md) · [team guide](docs/team-guide.md) ·
[GitLab notes](docs/gitlab.md)

> Our job is no longer typing code. It is making good decisions. The AI writes, tests and asks; the person decides.

**PDF guides:** [the full guide](docs/pdf/huddle-guide.pdf) (cycle, roles, labels, rules and the first day) and [the first day](docs/pdf/huddle-first-day.pdf) alone, to send to a new Player. Rebuild them with `node docs/pdf/build.mjs` (see the file).

## Why Huddle

AI coding tools made writing code cheap. They did not make teams faster on their own. When every developer prompts the
AI in their own way, every session understands the project differently. Tasks collide in the same files. Mistakes show up
late, in review or in production. And the one thing the AI cannot bring, knowledge of the business, the users and the
priorities, gets answered in a rush.

Huddle helps creators focus on decisions about their work while sessions handle implementation, testing, and follow-through.
Sessions carry out authorized steps and bring choices that need the creator back as concrete questions.

| Without a method | With Huddle |
|---|---|
| Most of the time goes into writing code by hand, or into writing a new prompt for every task. | The person's time goes into deciding and reviewing. |
| Each person explains the project to the AI in their own way. | Every session reads the same context and the same rules. |
| Tasks collide in the same files. | Each task has its own files, so two people do not collide. |
| Mistakes show up late, in review or in production. | Tests and review catch mistakes before merging. |

## Install

Copy this prompt. Paste it into Claude Code or Codex, opened in your project.

```text
Install Huddle (https://github.com/SrProfessional/Huddle) in this project for me. Do every step yourself and talk to me in my language. Ask me only what you cannot find out, one question at a time.

1. Check git, Node 22 or newer, and gh (GitHub) or glab (GitLab). Tell me what is missing, then install it.
2. If gh or glab is not signed in, start its browser sign-in and tell me what to click. Never ask me for a token or a password.
3. Install the plugin for the tool you are:
   Claude Code: claude plugin marketplace add SrProfessional/Huddle, then claude plugin install huddle@huddle
   Codex: codex plugin marketplace add SrProfessional/Huddle, then codex plugin add huddle@huddle
4. If the default branch already has huddle.json, I am joining a team: skip this step. If not, read the huddle-setup skill in the installed plugin and follow it on a new branch, then open the pull request.
5. Run the plugin's huddle doctor and fix what you can.
6. Finish by telling me only what is left for me to do, and what to type to start. In Codex, include how to trust Huddle's startup hook.

Before step 6, or if a step fails or a command is missing, read https://srprofessional.github.io/Huddle/install.md
```

Everyone does this once, on their own computer: the same prompt sets up a new project or joins a team that already uses
Huddle. The AI leaves you only two things: signing in to GitHub or GitLab in your browser, and trusting Huddle's startup hook in Codex, once
and again after each Huddle update ([the steps](docs/team-guide.md#trust-huddles-startup-hook-in-codex)). It
says what it will install before it installs it, and never asks for a token or a password.
[site/install.md](site/install.md) has the details written for the AI: each system, each tool, GitLab and what to do when a step fails.

<details>
<summary><strong>Install by hand</strong></summary>

You need Node 22 or newer, `git`, and one of these, signed in:

- **GitHub:** the [`gh`](https://cli.github.com) CLI, with `gh auth login`.
- **GitLab:** the [`glab`](https://gitlab.com/gitlab-org/cli) CLI, with `glab auth login`
  (add `--hostname gitlab.example.com` for a self-managed server).

**In Claude Code**, in a terminal, then type `/reload-plugins` in the open session (or restart Claude Code):

```text
claude plugin marketplace add SrProfessional/Huddle
claude plugin install huddle@huddle
```

Inside the Claude Code CLI, `/plugin marketplace add SrProfessional/Huddle` and `/plugin install huddle@huddle` do the same. The
VS Code extension puts no `claude` command in the terminal: type `/plugins`, add the marketplace
`SrProfessional/Huddle` in the **Marketplaces** tab, and install `huddle` from the **Plugins** tab with **Install for this project**
(not «Install for you»), once per clone.

**In Codex**, in a terminal in the repo ([on a Mac, get the tools first](docs/team-guide.md#set-up-huddle-on-a-mac-with-codex)):

```text
codex plugin marketplace add SrProfessional/Huddle
codex plugin add huddle@huddle
```

Then [trust Huddle's startup hook](docs/team-guide.md#trust-huddles-startup-hook-in-codex). The Codex chat in VS Code has no `/hooks`: do it in
terminal Codex, which uses the same configuration. The [team guide](docs/team-guide.md#a-mixed-team-claude-code-and-codex) also helps with
a `codex` command that is not found. Codex's sandbox has no network, so approve it when Codex asks to run `git push`, `gh`,
`glab` or `huddle`.

**Set up the repo**, once, with `/huddle-setup` (`$huddle-setup` in Codex): see the quickstarts for [GitHub](#quickstart-for-github) and
[GitLab](#quickstart-for-gitlab). `huddle doctor` checks the result. To update later, see [Updating Huddle](docs/team-guide.md#updating-huddle).

</details>

### In OpenAI Codex (Players and the Coach)

Anyone may work in [OpenAI Codex](https://developers.openai.com/codex) instead of Claude Code, with the same Issues, the same rules (Huddle
writes them into `AGENTS.md` too) and the same `huddle` command. The Coach can work in Codex too: the watch, the reviews and the releases.
The skills start with `$` there: `$huddle-play <n>`, `$huddle-watch`. In Codex, `$huddle-play` works on several Issues in parallel,
up to [your limit](#how-many-at-once) (one subagent per Issue), and the Coach's watch reviews independent PRs in parallel.

Design Issues and the review of a design PR stay in Claude Code (they need Claude Design). Not yet tried live in Codex: `/huddle-bug`,
`/huddle-areas`, `/huddle-team`, several Issues in parallel, and GitLab.

On macOS, the two install commands ran live in Codex, and a Player's watch woke its chat through
[one special connection](docs/team-guide.md#verified-macos-desktop-connection). The whole way from an empty Mac to a first Issue has no record yet.

**One watch per repo per machine**, whatever the tool. Huddle keeps its watch marks in `~/.huddle` on that machine: a second session
reports where the watch is running, and asks «Take over?» if its owner goes quiet while it reviews. If you use two
computers as Coach, keep the watch on one at a time. Run `$huddle-watch off` in Codex (or `/huddle-watch off` in Claude
Code) on the first computer before starting the watch on the other. Players may work on both computers.

### The settings snippet is a helper

`/huddle-setup` also writes this into the project's `.claude/settings.json`. It enables the plugin for the project and,
in the CLI, registers the marketplace silently, only after the trust dialog of that folder itself. It installs nothing: when a
parent folder is already trusted there is no dialog and the marketplace key is not used, and it is not documented for the VS Code
extension. Every person still installs Huddle once.

```json
{
  "extraKnownMarketplaces": {
    "huddle": {
      "source": { "source": "github", "repo": "SrProfessional/Huddle" }
    }
  },
  "enabledPlugins": {
    "huddle@huddle": true
  }
}
```

In this guide `huddle <command>` is the CLI. Inside a session, the skills run it for you. Outside a session, run it from
the plugin's folder, for example `node <plugin folder>/bin/huddle <command>`. Huddle has no runtime dependencies, so there is nothing to
`npm install`.

To work on Huddle itself, clone it and load your clone instead of the marketplace copy:

```sh
git clone https://github.com/SrProfessional/Huddle.git
claude --plugin-dir ./Huddle
```

## How many at once

One number of yours, `huddle limit`, says how many Issues may run at the same time on your computer, in each repo, and, apart, how many
reviews. It counts work, not its size: a large Issue counts one, like a small one. Huddle recommends a number for your computer.

- **To change it, ask:** «use 8 at once», or «no limit». By hand: `huddle limit 8`, `huddle limit none`, or `huddle limit reset` for the recommended one.
- **A high number** can make the computer slow, and each Issue uses disk. With less than 5 GB free, Huddle starts nothing new until there is room.
- **Claude Code and Codex have a cap of their own.** When you choose a number above it, Huddle raises it to match.

The [team guide](docs/team-guide.md#how-many-issues-at-once) has the details.

## Quickstart for GitHub

The [install prompt](#install) does steps 1 to 5 for you. By hand they take about five minutes, in the repo you want to run with Huddle. You are the Coach.

1. Open Claude Code in the repo with the plugin loaded (see [Install](#install)) and create a branch:
   `git switch -c huddle-setup`.
2. Run `/huddle-setup`. It asks for the platform (`github`), the host (empty for github.com), the project (`owner/repo`),
   the login of the Coach, the logins of the Players, the staging branch if there is one, and the team's language.
3. It writes `huddle.json`, the Issue and PR templates, the Huddle block of `CLAUDE.md` and `AGENTS.md`, and the lines that turn Huddle on in
   `.claude/settings.json` and `.codex/config.toml`. There is no cloud labels job: the sessions keep the labels right.
4. Run `huddle doctor`. No line should start with ✖, and each line says what to do. If a label is missing, run `huddle labels` once.
5. Commit, push and open a PR with the setup files. Merge it: you are the only one who merges.
6. Write the first task with `/huddle-issue`. The Player opens Claude Code in their clone and runs `/huddle-play <n>`
   with the Issue number.

Next: [the first day](docs/first-day.md).

## Quickstart for GitLab

The [install prompt](#install) does this for you too. By hand, follow the steps above, with these differences:

- `/huddle-setup` gets `gitlab`, the host (empty for gitlab.com, or for example `gitlab.example.com`) and the project
  path (groups allowed, such as `team/app`). The templates go to `.gitlab/`.
- You open a merge request instead of a pull request.
- There is no schedule and no token to set up: the sessions keep the labels right. Only a project that wrote a `labels_job` other than
  `sessions` in `huddle.json` by hand needs [a schedule](docs/gitlab.md#the-schedule) and the masked, protected CI variable `HUDDLE_TOKEN`.

Everything about GitLab and self-managed servers: [docs/gitlab.md](docs/gitlab.md).

## The cycle

From an idea to merged code, step by step:

1. **The Coach plans and splits the work.** They define what gets built, write the spec and split it into tasks that
   do not step on each other: each one touches different files.
2. **The Coach creates the Issue with its prompt ready.** Each task is an Issue with the exact prompt for the session,
   the only files it may touch, and the tests that must pass.
3. **The Player starts it with `/huddle-play <n>`.** There is no need to explain the project: `CLAUDE.md` (`AGENTS.md` in Codex) and the
   Issue already give the session its context.
4. **The Player answers the AI's questions and decides.** This is where the value is. The session asks what the Issue
   does not settle: what to do in an unusual case, what text the user sees, what to prioritize. Each answer is a
   decision, and the quality of the result depends on it.
5. **The session writes the test, the code and opens the pull request.** First the failing test, then the code that makes
   it pass. The pull request is open for review from the start, not a hidden draft, and lists the tests it ran with their real results and the
   exact version they ran on. The session ends with a message that starts
   with «✅ Issue #N finished»: the link, what was not done and your next step. If you do not see that message, the session
   is not over.
6. **CI filters.** The automatic tests run on every pull request. If something fails, it does not reach review.
7. **The Coach reviews, merges and defines what comes next.** The review trusts the Player's recorded test run and repeats tests only when
   something changed since. Anything that touches production (the real database,
   deployments, keys) is done only by the Coach.

When a session cannot go on without a decision, it does not guess. It pushes what is done, writes the question on the
Issue with the options and a recommendation, and stops. The Coach answers in their own session, and the Player's session continues on the
same branch. A team can also set a time after which the recommended option is taken: see
[When the session cannot go on](docs/team-guide.md#when-the-session-cannot-go-on).

## Who does what

**Coach** (a single person, not the AI; they lead the work with the help of their own Claude Code session)

- Decides what gets built and in what order.
- Writes the specs and creates the Issues with their prompt.
- Reviews and merges pull requests. The only one who merges into the default branch.
- The only one who touches production and secrets.

**Player**

- Takes an Issue and works on its own branch.
- Answers the session's questions with judgment.
- Reviews what the AI did before opening the pull request.
- If something does not fit the Issue, asks the Coach instead of improvising.
- Works only with local, disposable test data.

## What each Issue brings

The Issue template makes every task arrive complete, so anyone's session starts the same way, no matter who takes it.

| Part | What it says |
|---|---|
| Goal | What we want to achieve and why, in a few lines. |
| Depends on | The Issues that must be merged first. |
| Prompt for Claude Code | What the session does, in Claude Code or Codex: the steps, the branch and how to open the pull request. |
| Allowed files | The only files the session may touch. If it needs another one, it asks first. |
| Contract or spec | The document that rules over the code. |
| Tests | What must pass before opening the pull request, with its counts. |

A **Design Issue** (its own template and the `design` label) lets a designer do the same from a Claude Code session: the design
is made with Claude Design, polished only in the chat, and saved in `design/<n>-<slug>/` with a PR when they say «ready»
(see [Design tasks](docs/team-guide.md#design-tasks)).

## Why working this way is better

**The decision is the work.** The AI is fast at writing and testing, but it does not know the business, the users or the
priorities. When it asks, the person brings what the AI does not know. A good answer saves hours; a rushed answer is paid
for later.

**A ready prompt removes variation.** If each person writes their own request, each session understands something
different. With the prompt written by the Coach, they all start with the same goal, the same limits and the same
tests.

**Clear limits, fewer collisions.** The list of allowed files lets several people move forward at once without stepping
on each other, and tells the AI where to stay.

**Production in a single pair of hands.** Nobody on the team needs keys or access to the real database. A mistake in one
session cannot touch what customers use.

## What is not negotiable

- **Never push to the default branch.** One task is one Issue, one branch and one pull request. Only the Coach
  merges.
- **Only the allowed files.** If another one is needed, ask first.
- **Test first.** Write the failing test, then the code. The pull request says which tests were run and with what result.
- **No production and no secrets.** If a permission or a key is missing, stop and tell. Do not look for another way.
- **Nothing is dropped silently.** Everything the Issue asks for ends up done, or noted under «What was NOT done» with the
  reason.
- **Chat in your language; the repository is in English.** You talk to Claude Code or Codex in the language you prefer. Commit
  messages, pull requests, Issues, code comments and documents are in English.

## Commands

| Command | Who | What it does |
|---|---|---|
| `/huddle-setup` | Coach | Installs Huddle in a repo for the first time. |
| `/huddle-update` | Coach | One command to update Huddle in a project: updates the plugin, refreshes the block and the templates in a worktree and branch of its own, asks only the questions a new release added, opens the PR, and ends with `/reload-plugins` (see [Updating Huddle](docs/team-guide.md#updating-huddle)). |
| `/huddle-issue` | Coach | Writes a new Issue from the template. |
| `/huddle-bug` | Coach | Turns a bug description, or a raw report labeled `needs triage`, into a ready Bug Issue: investigates without changing anything, checks duplicates, sets the severity. |
| `/huddle-play` | Player | With no number: works on several of your assigned Issues at once, each in a background subagent with a clean context, as many as your `huddle limit` allows (`huddle next`), and starts the next one when room frees. Keep the session open. A Claude Code session and a Codex chat can both run it on one repo: each has its own watch, an Issue that requires a harness reaches only that one, any other goes to the one running longest, and the limit is shared. |
| `/huddle-play <n>` | Player | Works on Issue `n`. An Issue with no branch is started; an Issue already started is continued after the Coach answered (a review or a decision): it takes the pending request and follows it, so you never copy the prompt by hand. |
| `/huddle-review` | Coach | Reviews a PR or MR, then asks for changes or merges. |
| `/huddle-decide` | Coach | Answers a «needs decision» question. |
| `/huddle-pending` (`$huddle-pending` in Codex) | Coach or Both | Summarizes pending decisions and steps, then asks them one at a time with their Issue, area, held work and reason. You can also ask «what is pending?», «¿qué pendientes hay?» or «qué decisiones faltan». |
| `/huddle-unstick [<issue>]` (`$huddle-unstick` in Codex) | Coach or Both | Emergency fix for stuck Issues: runs `huddle unstick`, applies the safe fixes (`--fix`), then asks each finding that needs your word as a multiple choice (recommended fix first, what each option changes and what stays blocked) and applies the chosen ones one by one (`--apply`). It never merges, closes an Issue, edits a PR/MR or deletes a branch or work. |
| `/huddle-release` | Coach | With a staging branch: releases staging to production. Lists what is in staging, asks about each Issue without the «tested in staging» mark, runs the project's own clean check, opens the PR/MR from staging into the default branch and merges it (a merge commit) only on the Coach's word in the same chat. |
| `/huddle-watch [interval\|always\|status\|off]` | Coach | Checks every few minutes (default 5) what waits for the Coach and runs `/huddle-review` on each PR/MR that waits. Turning it on is the order to review and merge. It never answers decisions or triages bugs. It stops with `off` or when Claude Code closes. It is turned on by hand in each session, because turning it on is the order to merge. It waits in the background like a Player's session (`huddle queue --wait`), so it uses no Claude tokens while nothing waits, and wakes the session only when something waits. Without it, the Coach's session start says what waits. `/huddle-watch always` keeps it on: it starts again in each of the Coach's sessions of that repo on that machine, until `off`. Several PRs/MRs are reviewed at once, each in a background subagent, up to your `huddle limit`; merges stay one at a time, each checked again against the updated base. |
| `/huddle-test` (`$huddle-test` in Codex) | Coach | With a staging branch: the `/huddle-test` skill guides the Coach through testing what is in staging, one Issue at a time, in an order it explains (what others depend on first, what a person sees or touches before internal changes, other tools last). It gives plain steps with «You should see:» and «If you see something else:», runs what it can itself, and marks an Issue «tested in staging» only when the Coach says it passed. |
| `/huddle-dashboard` (`$huddle-dashboard` in Codex), which runs the `dashboard [--no-open]` command of the CLI | Anyone | Writes a private dashboard of this repo to `.huddle/dashboard/index.html` and opens it in the browser: Issues closed, tokens and what they would cost by API against the plans, cost per Issue and per effort point, pace (Issues closed per day, time from start to merge, review rounds), progress by area, who does what now and the releases, with a 7 days / 30 days / all filter. It stays on your machine; `.huddle/` is ignored by git. |
| `/huddle-team` | Coach | Adds or removes a Player through a PR/MR and prints the message for the new person. |
| `/huddle-areas` | Coach | Helps define the project's areas (milestones): proposes them, puts Issues in them, estimates what is missing and checks them later. |
| `huddle labels [--dry-run]` | Coach, CI | Assigns ready Issues and keeps the status labels up to date. With `assign_areas` in `huddle.json` (milestone titles, `no area` for Issues with no milestone) it assigns only ready Issues of those areas, so the watch can stay on while only some areas get work. |
| `huddle labels --issue <n> [--started \| --needs-decision] [--dry-run]` | Coach, Players | The same for one Issue (and, when it is closed, the Issues that wait for it); only the Coach assigns. `--started` adds `in progress` and `--needs-decision` adds `needs decision` in the same run, so the old status comes off at once. |
| `huddle labels` (model labels) | Coach, Players | An Issue with a `## Required model` section (one `- <model name>` per line, several meaning any one is fine; `- None` or no section for any model) gets one read-only label `model: <name>` per line, and a `model: …` label that no line asks for is taken off at the next pass. `huddle next` shows «needs model: A \| B». The Issue templates carry the optional section and `/huddle-issue` asks which AI model the Issue needs and writes the answer under `## Required model`. |
| `huddle labels` (harness labels) | Coach, Players | An Issue with a `## Required harness` section (one `- <harness name>` per line, several meaning any one is fine; `- None` or no section for any harness) gets one read-only label `harness: <name>` per line, and a `harness: …` label that no line asks for is taken off at the next pass. `huddle next` shows «needs harness: Claude Code \| Codex». The Issue templates carry the optional section and `/huddle-issue` asks which harness the Issue needs and writes the answer under `## Required harness`. |
| `huddle assign <issue> [<login>]` | Coach, Planners | Gives a ready Issue to a Player of `assignees` right away, with no Coach approval; with no login, to the one with the fewest open Issues. An explicit assignment ignores `assign_areas`. Refuses with one line when the Issue is closed, assigned, paused, waiting for a decision or triage, or not ready, or the Player is at `max_open_per_person`. |
| `huddle wait <n>` | Session | Waits in the background for the Coach's request on Issue `n`. |
| `huddle take <n>` | Session | Marks the pending request 👀 and prints its prompt. |
| `huddle pending [n]` | Anyone | Lists pending Coach requests for the Player. The Coach uses `/huddle-pending` for decisions and steps. |
| `huddle progress [--json]` | Anyone | Shows how far each area (milestone) has come, as a percentage, and the total. |
| `huddle areas [list \| set \| assign \| check]` | Coach | The mechanics behind `/huddle-areas`: lists the areas, creates or updates a milestone, puts an Issue in an area, and reports what needs fixing. Every write prints its change first and has `--dry-run` (see [Define the areas](docs/team-guide.md#define-the-areas-with-huddle-areas)). |
| `huddle team [add <login> [--anyway] \| remove <login>]` | Coach | Lists the team with ✔/✖ for «exists» and «can be assigned», or adds or removes an assignee in `huddle.json` (see [Add or remove someone](docs/team-guide.md#add-or-remove-someone)). |
| `huddle clean [--dry-run] [--no-fetch]` | Anyone, the hook | Removes the folders (worktrees) of finished Issues, of Claude Code and Codex, and this repo's old temporary folders. A folder goes right after its PR/MR is merged when nothing in it would be lost, else after 24 hours untouched; a few stay for the next Issues. Starts by itself when a session opens (see [Old worktrees clean themselves](docs/team-guide.md#old-worktrees-clean-themselves)). |
| `huddle worktree <branch>` | Session, `/huddle-play` | Gives an Issue its folder: one that a finished Issue left, or a new one, and says which. |
| `huddle packages [<folder>]` | Session, `/huddle-play` | Fills a new folder with the npm packages that another folder of the repo already has, without using the disk again (macOS with APFS, Linux with Btrfs or XFS). Where it cannot, it says so and the session installs them. |
| `huddle land <pr> [--check]` | Coach, `/huddle-review` | With a staging branch (`staging_branch` in `huddle.json`): after a PR/MR is merged into staging, closes the Issues its body names (`Closes #N`) as completed; `--check` only looks. Safe to run twice; it never reopens an Issue. |
| `huddle tested <issue>` | Coach, `/huddle-release` | With a staging branch: after an Issue landed in staging (closed, its PR merged there), posts the comment `✅ Tested in staging` on it and adds the label `tested in staging`. The comment is the evidence, the label only shows it; a mark older than the Issue's last staging merge is invalid. |
| `huddle release [--json]` | Anyone, `/huddle-release` | With a staging branch: lists what is in staging and not yet released (merged PRs whose merge commit is not in the default branch) with their Issues, which of them are tested, and two warnings (commits that belong to no listed Issue; the default branch ahead of staging). Read-only. |
| `huddle release open [--untested <n> --reason "<why>"]` | Coach, `/huddle-release` | Opens the PR/MR from staging into the default branch. It refuses while a staged Issue is untested or the default branch is ahead of staging; `--untested` with a reason lets one named Issue through and writes the reason in the body. The body names Issues as plain `#N`, never with a closing keyword. |
| `huddle queue [--json] [--reviewing <pr>,<pr>]` | Coach, `/huddle-watch` | Lists what waits for the Coach: a PR/MR to review, a `needs decision` question nobody answered, a `needs triage` report. It also gives your limit and the room left for reviews; `--reviewing` names the PRs/MRs whose review runs now. Read-only: it writes no label, comment or file. |
| `huddle effort <n>` / `huddle effort --suggest <file>` | Coach | The effort of an Issue (1 small, 2 medium, 3 large; 2 when it has none), or a suggestion for a draft from its files, tests, migrations and folders, with a warning when it should be split. Read-only. |
| `huddle models <issue> [--session "<model>"]` | Player, `/huddle-play` | The AI models an Issue requires. With `--session` it exits 0 when the session's model is one of them (or the Issue requires none) and 1 with one line when it is not; `/huddle-play` runs it first and stops on a wrong model. Names match ignoring case, spaces, hyphens, dots and a leading «claude». Read-only. |
| `huddle harness <issue> [--session "<name>"]` | Player, `/huddle-play` | The coding harnesses an Issue requires. It detects the harness running it (Claude Code or Codex; `--session` overrides it) and exits 0 when it is one of them (or the Issue requires none) and 1 with one line when it is not; `/huddle-play` runs it next to the model check and stops in the wrong harness. Read-only. |
| `huddle unstick [<issue>] [--json]` | Coach | Read-only diagnosis of stuck open Issues: one finding per Issue (or for the one named) with the cause in plain words, the fix and whether the fix is safe (reversible, inside Huddle's own state) or needs the Coach's word. Seven findings: `labels`, `stale-decision`, `dead-dependency`, `circle`, `empty-start`, `gone-holder`, `bad-assignee`. It changes nothing; another login is refused. `huddle next` points to it when its flow is stalled. |
| `huddle unstick [<issue>] --fix` | Coach | Applies only the findings marked safe (`labels`, `stale-decision`, `empty-start`) and prints what it did. Each fix leaves one «🔧 Unstuck by the Coach» comment on the Issue and runs `huddle labels --issue <n>`; a fix that is no longer needed changes nothing and says so. |
| `huddle unstick <issue> --apply <finding>[=<value>]` | Coach | Applies one finding that needs the Coach's word, and only that one: `dead-dependency` (removes the entry from «Depends on», or `=<n>` replaces it with Issue `n`), `circle` (pauses the Issue it names), `gone-holder` (releases the claim of the session that no longer answers; no branch or commit is touched). `bad-assignee` (takes off the assignee that is not in `assignees`, or `=<login>` gives the Issue to that login, which must be in `assignees`). An unknown id is refused. It never merges, closes an Issue, edits a PR/MR or deletes a branch or work. |
| `huddle next [--json]` | Player | Which of your assigned Issues start now and which wait, by your `huddle limit` (work in review uses no room; two Issues that share a file never run at once). When something waits only for room, or for `max_open_per_person`, it says so. Read-only. |
| `huddle status [--json]` | Coach, Player | Whether the watch and the review waits are alive on this machine: each one's last check, from the heartbeat it leaves every round (stale when it is older than twice its interval plus a minute: its session is closed or stopped). No network, no login. `huddle doctor` shows the same lines. |
| huddle `resume [--json] [--at <time>] [--scheduled <job>] [--clear]` and `resume --statusline` | Coach, Player | Keeps the next reset time of your Claude Code usage limit on this machine and says what the session schedules: one one-shot resume at reset + 1 minute, so a Coach's watch or a Player's `/huddle-play` picks up again by itself after the limit runs out, with no message from you. The skills run it and create the job (Claude Code only; Codex does not resume by itself). With no reset time known it says so and schedules nothing; it never guesses one. `huddle status` and `huddle doctor` show «resume scheduled at <time> (limit resets at <time>)». No network, no login. With `huddle resume --statusline` it is a status line command (Issue #455): it reads Claude Code's status line JSON on stdin, records `rate_limits.five_hour.resets_at` and prints «Huddle · limit resets <time> · resume <time>», reading no credential and never failing. It is opt-in (Issues #455, #457): `/huddle-update` and `/huddle-setup` ask once, as a multiple choice, whether to turn it on for this machine; only after you choose does `huddle update --accept status-line` write the `statusLine` setting to `.claude/settings.local.json`, of the main checkout, which is per machine and git-ignored (through `.git/info/exclude` when needed, so no tracked file changes), never to the committed `.claude/settings.json` (the command holds this machine's own path). An existing status line is chained, never replaced, and a no is remembered on this machine. To remove it, delete the `statusLine` key from `.claude/settings.local.json`. |
| `huddle limit [<n>\|none\|reset]` | Coach, Player | How many Issues may run at once on this computer, in each repo, and, apart, how many reviews: see [How many at once](#how-many-at-once). Alone it shows the number in use and the recommended one, with the reason. `huddle capacity` is its older name. |
| `huddle limit --anyway [off]` | Coach, Player | Lets new work start for 24 hours with the disk almost full; `off` cancels it. |
| `huddle pause <n> [--reason "<why>"]`, `huddle pause <n> --off` | Coach | Pauses an Issue, which gives its room and its files back, or takes it up again. |
| `huddle conflicts [--apply]` | Coach | Lists the open Issues that share a file, and settles their order once (see [Planned file conflicts](docs/team-guide.md#planned-file-conflicts)). |
| `huddle role [coach\|player\|both]`, `huddle language [<language>]`, `huddle machine [<name>]` | Anyone | Your role, your chat language and the name of this computer. |
| `huddle plan <tool>=<plan>`, `huddle prices`, `huddle usage [--team]` | Anyone | Your subscription, the API prices in use, and the tokens spent (see [What the dashboard shares](docs/team-guide.md#what-the-dashboard-shares)). |
| `huddle update [--check] [--dry-run] [--json] [--answer key=value...]` | Coach | The mechanics behind `/huddle-update`: refreshes the repo's files and `setup_version` with no login and no network. With a question the repo has not answered it changes nothing and exits 3; `--check` and `--dry-run` write nothing. |
| `huddle notice [--json]` | Anyone, the skills | Says the «newer Huddle» notice when a newer release exists and the skills have not shown it in 24 hours (its own stamp, apart from the hook's). `/huddle-play` and `/huddle-update` begin with it, so it shows in VS Code too. Read-only, no login, always exit 0. |
| `huddle hook` | Claude Code, Codex | Runs when a session starts and says if a request is pending, and the progress in one line. |
| `huddle doctor` | Anyone | Checks `huddle.json`, the login, the Coach, the labels, whether each assignee can be assigned and whether each login of the optional `planners` list (people who plan the work without being the Coach; written by hand in `huddle.json`, empty by default) is a collaborator. |

## What the plugin adds

The method works with plain Issues and a good `CLAUDE.md`. The plugin takes the manual steps away:

It also includes five focused base skills, adapted from MIT-licensed Superpowers: `/huddle-tdd`, `/huddle-debug`,
`/huddle-verify`, `/huddle-answer-review`, and the Coach-only `/huddle-brainstorm`. They preserve Huddle's Issue,
worktree, evidence, and review rules; see [the attribution](skills/THIRD-PARTY.md).

- Status labels that move on their own: ready, assigned, in progress, waits for you, in review, blocked, paused, needs decision, and
  changes requested from Coach. The board shows `paused` when the Coach pauses an Issue and restores its usual status when work resumes,
  and `waits for you` instead of `in progress` while the Issue waits for steps only the person can do.
- A dependency check before a session starts: if an Issue it depends on is not merged yet, the session does not begin.
- Progress by area: milestones are the areas, and `huddle progress`, a pinned «Huddle progress» Issue and one line when a
  session opens show each area's percentage and the total (see the [team guide](docs/team-guide.md#progress)).
  `/huddle-areas` helps the Coach define the areas, whatever their number.
- Skills to set a project up, start an Issue, write a new Issue, review a pull request and ask for a decision.
- A session that waits for the review on its own and picks up the Coach's requested changes as soon as they arrive. It waits with a
  small Node process on the Player's own computer that asks GitHub or GitLab every two minutes, with the Player's own login: it
  uses no Claude tokens and no GitHub Actions or CI minutes, and wakes the session only when a request arrives. It needs the session
  open and the computer on.
- The same commands on GitHub, on gitlab.com and on a company's own GitLab server.

## Development

Node 22 or newer. Huddle has no runtime dependencies, and the tests use only Node's own test runner:

```sh
npm test
```

The tests never call a real GitHub or GitLab.

## License

The plugin is under [MIT](LICENSE). The specification of the method, [Decision-Led Development](docs/decision-led-development.md),
is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
