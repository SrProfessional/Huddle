# Huddle as an open-source Claude Code plugin: design

**Name:** Huddle: Decision-led development for teams coding with AI
**Status:** approved by the Coach (2026-11-05)
**Repo:** `SrProfessional/huddle`, public, MIT license, English only.

**The two roles (Issue #166, 2026-11-15).** The person who writes the Issues, answers the decisions, reviews and merges is the **Coach**;
the people who work on the Issues with a Claude Code session, code or design, are the **Players**. Until 0.8 they were called «AI
Manager» (which read as «an AI that manages») and «developer» (which left out the designers). In a huddle the coach calls the play and
the players run it, and the main command is already `/huddle-play`. The key `ai_manager` in `huddle.json` and the label «changes
requested from AI Manager» of older repos keep working (§6, §22); the released sections of the CHANGELOG keep the old names.

## 1. Goal

Huddle helps the creator focus on decisions while sessions handle implementation, testing, and follow-through. Each new Issue
names the creator benefit and an observable acceptance criterion in its Goal. A task can help indirectly by removing a manual
step or making a decision safer. When the benefit is unclear, the author clarifies the intended outcome before drafting the Issue.

Today Huddle lives inside SocialCortex, mixed with that project's rules. This work makes it a product that any team can
install in its own repo in a few minutes. It has to work with **GitHub** and with **GitLab**, both on gitlab.com and on a
company's own GitLab server.

SocialCortex becomes its first user. It must keep working the same way during the whole move.

## 2. Decisions already made (Santiago, 2026-11-05)

| Topic | Decision |
|---|---|
| Where | Public repo under `SrProfessional` |
| License | MIT |
| Language | English only (code, docs, templates) |
| Platforms | GitHub (github.com, plus GitHub Enterprise Server through `host`) and GitLab (gitlab.com and self-managed through `host`) |
| Name in text | «Huddle: Decision-led development for teams coding with AI». No em dash. |

## 3. What Huddle is

A team method for people who code with Claude Code. The idea behind it:

- One task = one Issue = one branch = one PR (MR on GitLab).
- Each Issue carries a «Prompt for Claude Code» block that the Player pastes into a new session.
- One person, the **Coach**, hands out Issues, answers decisions, reviews and merges. Only that person touches
  production and secrets.
- Every change to an Issue goes through a Huddle session (creating, editing, closing, reopening, merging); nobody does it by hand on the website (§22). The session
  runs `huddle labels` afterwards, and the next session that opens repairs the board if someone did.
- The Player's session never drops a requirement silently. If it cannot go on, it stops with a «❓ Decision for the
  Coach» comment.
- The status of each Issue lives in labels: `ready`, `assigned`, `in progress`, `waits for you`, `in review`, `blocked`, `paused`, `needs decision`,
  `changes requested from Coach`. The labels pass reconciles them from the Issue, its dependencies and the Coach's comments.
  `waits for you` takes the place of `in progress` while the Issue's step list (§13) waits for the person (Issue #538, §22).
  `needs decision` and `changes requested from Coach` are stop labels (Issue #85): while one is on, `in progress` and `in review` are off, and the
  usual status comes back once the request is taken or the question is answered.
- With a staging branch (§21) there is one more label, `tested in staging`. It is not a status label: it is not renamable, `closedCleanup` leaves it on closed Issues, the labels job
  only removes it from an **open** Issue, and `huddle land` removes it when it lands a PR. It shows a comment (the evidence); the gate never reads the label.
- After opening its PR, the session waits in the background for the Coach's review and continues on its own. When
  Claude Code is reopened, a hook says whether a request is pending.

## 4. Packaging: a Claude Code plugin

A plugin, not a plain skill: only a plugin can ship the SessionStart hook together with the skills.

```
huddle/
  .claude-plugin/plugin.json      name, version, description
  skills/
    huddle-setup/SKILL.md         installs Huddle in a repo (asks the platform, host, Coach, team)
    huddle-play/SKILL.md          a Player starts an Issue, or picks it up again after the Coach answered it
    huddle-issue/SKILL.md         the Coach writes a new Issue from the template
    huddle-review/SKILL.md        the Coach reviews a PR/MR and posts the request or merges
    huddle-decide/SKILL.md        the Coach answers a «needs decision»
    huddle-watch/SKILL.md         the Coach's session checks every few minutes what waits for it and reviews it
  hooks/hooks.json                SessionStart (startup|resume|clear) -> bin/huddle hook
  bin/huddle                      one CLI: labels | wait | take | pending | queue | hook | doctor (and progress, areas, team, clean, update, notice)
  lib/
    core/                         pure logic, no network (today: issue-status.mjs, review-requests.mjs)
    platform/
      index.mjs                   picks the adapter from huddle.json
      github.mjs                  adapter on `gh`
      gitlab.mjs                  adapter on `glab`
  templates/
    CLAUDE.huddle.md              the generic rules, inserted between markers
    github/                       ISSUE_TEMPLATE/task.md, pull_request_template.md, workflows/huddle-labels.yml
    gitlab/                       issue_templates/Task.md, merge_request_templates/Default.md, huddle-labels.gitlab-ci.yml
    docs/                         team guide, roles, first day (generic)
  test/                           unit tests + the shared adapter contract (§7)
  LICENSE  README.md  CHANGELOG.md
```

Node ≥ 22 and no runtime dependencies. The only tools it calls are `git` plus `gh` or `glab`, with one
narrow exception: on macOS, `huddle packages` starts `/usr/bin/osascript` to make copies that share the disk (§16, «The macOS exception»).

**Installing starts from one prompt (Issue #567).** A person copies one English prompt into Claude Code or Codex, opened in the project, and the AI does the rest: the tools, the
sign-in, the plugin, the setup or joining the team, and the doctor. It is the first thing in the README, the home page, Get started, the first-day guide, the «Installing Huddle» of the
team guide and both PDFs (Issue #573), and in the message for a new Player (§25). It is one text: the README has it, and tests compare every copy with it, word for word. The details for the AI are in
`site/install.md`, which the prompt names. The steps by hand stay closed or behind a link. Two things stay with the person, and every page says so: the sign-in in the browser, and
the trust of the startup hook in Codex, again after each update.

## 5. What moves out of SocialCortex, and what stays

| Moves to Huddle (generic) | Stays in SocialCortex |
|---|---|
| Rules 1-4, 6 (stop on a missing credential), 9, 10 and 11 of `CLAUDE.md` | What the product is, the folder map, the test commands |
| «Before starting a task», «When the Coach must decide», «The Coach role» | Migrations (rule 8), Node 24, Neon and production names |
| `scripts/huddle/*` and their 29 tests | Example data that teaches English (rule 7) |
| The Issue and PR templates, the labels workflow | `docs/equipo/migraciones.md`, `conocimiento.md` |
| The generic parts of `docs/equipo/README.md`, `roles.md`, `primer-dia.md` | The project's own notes in those files |

**How the rules get into a repo:** `huddle-setup` writes them into the repo's `CLAUDE.md` between
`<!-- huddle:start v1 -->` and `<!-- huddle:end -->`. An update replaces only that block, so the project's own text is never
touched. The block refers to `huddle.json` for names (the Coach, labels), never to SocialCortex.

**The same block in `AGENTS.md` (Issue #200).** OpenAI Codex reads `AGENTS.md`, not `CLAUDE.md`, so `huddle-setup` and `huddle-update`
write the same block, with the same markers, into both files at the repo root (the result says `claudeMd` and `agentsMd`: created, inserted
or updated). A repo set up before gets `AGENTS.md` on its next `/huddle-update`. Both files are built before anything is written, so a file
with half a marker stops setup with nothing changed and names that file. Codex reads at most 32 KiB of `AGENTS.md` text in all; the block is
about 7 KB, and a test keeps it under 16 KiB. Its heading says «Claude Code or Codex».

## 6. Configuration: `huddle.json` at the repo root

Replaces `docs/equipo/team.json`. No secrets ever go in it.

```json
{
  "$schema": "https://raw.githubusercontent.com/SrProfessional/huddle/main/huddle.schema.json",
  "platform": "gitlab",
  "host": "gitlab.example.com",
  "project": "team/app",
  "coach": "santiago",
  "assignees": ["ana", "luis"],
  "max_open_per_person": 2,
  "default_branch": "main",
  "staging_branch": "staging",
  "labels": { "changes": "changes requested from Coach" }
}
```

- `platform`: `github` or `gitlab`.
- `host`: empty means github.com or gitlab.com.
- `project`: `owner/repo` on GitHub, or the project path (groups allowed) on GitLab.
- `coach`: the login of the Coach. Required. Older repos have `ai_manager` (the name before Issue #166): it is still read, and when both are
  set they must name the same login. Setup writes `coach` on a new repo and leaves an existing `ai_manager` as it is. The code reads it
  in one place (`coachOf` in `lib/cli/config.mjs`), so a list of Coaches (one per area) can come later.
- `default_branch`: the branch Issues are merged into (default `main`).
- `language`: optional (Issue #209); the language the sessions chat in with the team, for example `es`. Absent or `""` means each
  person's machine language. A person's own choice wins: `huddle language <lang>` (a file of their own, `~/.huddle/language.json`, read by
  Claude Code and Codex alike) or Claude Code's `language` in `~/.claude/settings.json`. The order, first that is set: the person's, the
  team's, the machine's locale (`Intl`). The session-start hook names it in one line of context, in both tools; when the person writes in
  another language, the session answers in theirs. `huddle language` prints it and where it came from; `--clear` removes the person's own.
- `staging_branch`: optional; the branch where changes are tested before they go to the default branch. Absent or `""` means none
  (today's behaviour). Stored and validated only for now; see §21.
- `labels_job`: optional; how the cloud labels job runs: `sessions` (the default when absent), `hourly` or `events`. Never asked:
  only written by hand. See §23.
- `assign_areas`: optional (Issue #436); an array of milestone titles, matched ignoring case and surrounding spaces (Issue #443). Only ready Issues of these areas are assigned by
  themselves (by the watch, `huddle labels` and the session start); the others stay `ready`. An Issue with no milestone counts as `no area`: it is
  assigned only when the list holds that exact text. Absent or `[]` means every area. `huddle doctor` warns about each entry that matches no milestone, open or closed (from one milestone listing): «assign_areas: "Contnet" matches no milestone». See §22.
- `labels`: optional renames. The defaults are the nine labels of §3, including `paused` and `waits` (`waits for you`, Issue #538).
- `planners`: optional (Issue #464); an array of logins, empty by default, written by hand like `testers` (setup, `huddle team` and
  `huddle update` never write it). It names the **Planner**, the third role besides the Coach and the Player: a Planner creates and assigns
  Issues and has none of the Coach's other powers. The three roles: the Coach decides, reviews, merges, releases and holds production, settings
  and secrets; the Planner plans the work (this Issue only adds the list; the commands come later); the Player works the Issues. Code asks
  `isPlanner(config, login)` in `lib/cli/config.mjs`, true for the Coach and for a listed login (case ignored), false for anyone else.
  A login that is only a Planner is still refused by every Coach-only command (`land`, `tested`, `release open`, `pause`, `queue --wait`,
  `queue --always` and the full assignment of `labels`). `huddle doctor` prints a `planners` line naming each login and warns about one that
  is not a collaborator of the repo (a failed lookup is one warning, never a verdict). A repo with no `planners` behaves as before.

**On a branch with no `huddle.json` (Issue #179).** A branch made before Huddle was set up has no `huddle.json` (and no Huddle block in
`CLAUDE.md`), but the repo is set up on its default branch. The root is found inside the git repo only (`findRoot` stops at
`git rev-parse --show-toplevel`, so a worktree under `.claude/worktrees/` never takes the main checkout's file). With no file there, the
config is read from the default branch with git and no network: `git show <ref>:huddle.json`, where `<ref>` is what `origin/HEAD` points
to, else `origin/main`, else `origin/master` (`defaultBranchFile` in `lib/cli/config.mjs`). It is validated the same way, the commands
print one line on stderr («this branch has no huddle.json; using the one on origin/main»), and `huddle doctor` says which copy it read.
`huddle update` and setup write only a real file on the current branch: there they change nothing and say «this branch has no
huddle.json: update it from <ref> (git merge <ref>) or run /huddle-update from a branch made from it». The SessionStart hook says when
the branch has no Huddle block in `CLAUDE.md` but the default branch has one, and tells Claude to read it with `git show <ref>:CLAUDE.md`.
A repo whose default branch has no `huddle.json` either is still not set up.

`bin/huddle doctor` checks the setup: the file is valid, `gh`/`glab` is logged in to that host, the labels exist, and the
Coach can be found.

## 7. The platform adapter

All network access goes through one interface. The core never calls `gh` or `glab`.

| Operation | GitHub (`gh`) | GitLab (`glab api`, REST v4) |
|---|---|---|
| `listOpenIssues()` with body, assignees, labels | `gh issue list --json …` | `GET /projects/:id/issues?state=opened` (paged) |
| `issueState(n)` → `{open, merged}` | closed **and** the last `ClosedEvent` (GraphQL `timelineItems`) has a merged PR as `closer` (a hand close also gives `COMPLETED`) | closed **and** `GET /issues/:iid/closed_by` has a merged MR |
| `openReviews()` → PR/MR numbers, not drafts | `gh pr list` | `GET /merge_requests?state=opened`, `draft == false` |
| `reviewsClosing(n)` | `closedByPullRequestsReferences` | `GET /issues/:iid/closed_by` |
| `comments(n)` / `postComment` / `editComment` | issue comments API | notes API (`system == false` only) |
| `markTaken(commentId)` (👀) | reaction `eyes` | award emoji `eyes` on the note |
| `setLabels(n, add, remove)` / `ensureLabels()` | `gh issue edit`, `gh label create --force` | `PUT /issues/:iid` `add_labels`/`remove_labels`, `POST /labels` |
| `assign(n, user)` | `gh issue edit --add-assignee` | `PUT /issues/:iid` `assignee_ids` (looks the user up first) |
| `merge(review)` | `gh pr merge --merge` | `PUT /merge_requests/:iid/merge`, never removing the source branch |
| `me()` | `gh api user` | `GET /user` |
| `findIssuesByTitle(title)` → open Issues with that title, oldest first | REST `GET /repos/:o/:r/issues?state=open` (pull requests dropped) | `GET /projects/:id/issues?state=opened&search=…&in=title`, exact title kept |
| `closeIssue(n, { reason })` | `PATCH /issues/:n` `state=closed`, `state_reason` `not_planned` or `completed` | `PUT /issues/:iid` `state_event=close` |
| `setIssueMilestone(n, title\|null)` → `{ reopened }` | `PATCH /issues/:n` `milestone` | `PUT /issues/:iid` `milestone_id`, read back; a closed milestone is reopened, assigned and closed again |
| `branchExists(name)` → boolean | `gh api repos/:o/:r/branches/:name`; only «Not Found» is `false`, any other failure is thrown | `GET /repository/branches/:name`; only a 404 is `false`, any other failure is thrown |
| `reviewInfo(n)` → `{ number, merged, base, body }` (§21) | `gh pr view <n> --json number,state,baseRefName,body,mergedAt`; an unknown number is the `notFound` flag | `GET /merge_requests/:iid` (`state`, `target_branch`, `description`); a 404 is the `notFound` flag |
| `mergedReviews(base, { limit })` → `[{ number, base, body, mergedAt }]` (§21) | `gh pr list --state merged --base <base> --limit <limit>`, sorted by `mergedAt`, newest first | `GET /merge_requests?state=merged&target_branch=<base>&order_by=updated_at&sort=desc`, sorted by `merged_at` |
| with `staging_branch` set (§21): `reviews`, `reviewsClosing(n)`, `issueForBranch(branch)` | the open PRs into staging whose body closes the Issue (one `gh pr list --base <staging>` per run) join `closedByPullRequestsReferences`; `issueForBranch` also reads the body of a PR into staging | `GET /issues/:iid/related_merge_requests` replaces `closed_by` (same one call per Issue, same `memo`); an MR is kept when it targets staging or the default branch and its description closes the Issue; `issueForBranch` reads the description of an MR into staging |
| with `staging_branch` set (§21): `issueState(n)` and `listMilestones()` `merged` | today's rule **or** a merged PR whose base is staging and whose body closes the Issue (a second, aliased `CROSS_REFERENCED_EVENT` timeline in the same GraphQL query) | today's rule **or** a merged MR into staging whose description closes the Issue (the same `related_merge_requests` read) |
| `reviewMerge(n)` → `clean`, `conflicting` or `unknown` (Issue #195, §19); a failed read is `unknown`, never an error | `gh pr view <n> --json mergeable` (`MERGEABLE`, `CONFLICTING`, else unknown) | `GET /merge_requests/:iid`: `has_conflicts` or `detailed_merge_status` `conflict`; `mergeable` (or `merge_status` `can_be_merged`) is clean |
| every call | retried on 429 (and 5xx except a POST), at most 3 tries and 60 s (`lib/platform/retry.mjs`) | same |

**The staging rule.** With `staging_branch` unset (`""`), the table above is exact: the same calls with the same arguments, the same
results. With it set, an Issue is «merged» when it is closed **and** (today's rule **or** a merged PR/MR whose base is the staging
branch and whose body closes it). A PR into staging that only mentions `#N` does not count, nor does a PR into any other base, nor
an Issue closed by hand with no such PR. The link is read by the pure function `closesIn` (§21).

Things that work differently on GitLab, and what Huddle does about them:

1. **No «closed as completed».** A dependency counts as merged only when a merged MR closed it. An Issue closed by hand
   does not unblock anything, the same rule as on GitHub.
2. **The CI does not react to Issue events.** The labels job runs on a pipeline schedule (every 10 minutes) and on every MR
   pipeline. `huddle-setup` explains how to create the schedule. A webhook is optional and can come later.
3. **The job needs a token.** `CI_JOB_TOKEN` cannot edit Issues. The Coach creates a project access token with the
   `api` scope and stores it as a masked, protected CI variable `HUDDLE_TOKEN`. Huddle only reads the variable: setting it
   up is a step for the Coach, described in the guide.
4. **Self-approval** may be disabled on GitLab, as on GitHub. The Coach approves with a comment, then merges.
5. **Notes include system notes** («added label …»). The adapter drops them before the core sees them.
6. **The «Closes #N» link** works on both, but on GitLab only for MRs into the default branch. The MR template uses `Closes #N`. With a staging branch (§21) neither platform links a PR/MR into it, so `huddle land` closes the Issue.

**The shared contract test:** one suite of scenarios (pending request, request already taken, dependency merged or closed
by hand, draft review, renamed label…) runs against both adapters. Each adapter gets canned `gh`/`glab` responses, so the
suite never touches a real GitHub or GitLab. Before each release, a smoke test runs by hand on a sandbox repo on github.com
and a sandbox project on gitlab.com.

## 8. Security

- Only the Coach's comments count as requests (by login, from `huddle.json`), as today.
- Tokens are never read from or written to files. Huddle uses the login of `gh`/`glab`, or `HUDDLE_TOKEN` in CI.
- The hook fails silently and quickly (timeout 45 s; quiet when offline).
- The skills never merge, deploy or change settings unless the session belongs to the Coach.

## 9. Parts (one Issue each)

| # | Part | Depends on |
|---|---|---|
| H1 | Create the repo (README, LICENSE, plugin skeleton, CI with Node 22 and 24). Move the pure core and its 29 tests unchanged. | — |
| H2 | The adapter interface, `github.mjs`, and the shared contract test, with the GitHub fakes. | H1 |
| H3 | `gitlab.mjs`, with the GitLab fakes passing the same contract, and `host` for both platforms. | H2 |
| H4 | `bin/huddle` (labels, wait, take, pending, hook, doctor) on the adapter, `huddle.json` and its schema. | H2 |
| H5 | The templates: the CLAUDE.md block, the GitHub and GitLab Issue/PR/MR templates, the labels workflow and the GitLab CI job. | H4 |
| H6 | The skills (setup, start, issue, review, decide) and the hook. | H4, H5 |
| H7 | The public docs: what Huddle is, a 5-minute install, roles, the GitLab notes of §7. | H6 |
| H8 | Move SocialCortex onto the plugin: `huddle.json` replaces `team.json`, the generic block replaces the generic rules, and `scripts/huddle` is removed. | H6 |
| H9 | Smoke test on a sandbox github.com repo and a sandbox gitlab.com project, then release v0.1.0. | H3, H7 |

H3 and H5 can run in parallel with H4. H8 runs in the SocialCortex repo, and nothing else there changes until it starts.

## 10. Out of scope (for v0.1)

- Bitbucket, Azure DevOps, Gitea.
- A GitLab webhook receiver (the schedule is enough at first).
- A web dashboard of the queue.
- Translations of the docs.

## 11. Things for the Coach

- Create the public repo `SrProfessional/huddle`.
- Get a gitlab.com account for the sandbox project of H9.
- Put the project access token in place for that project (H9).

## 12. Progress

A team sees how far each part of its project has come, as a percentage, and the total. It works for any project on GitHub
or GitLab and asks nothing specific of one team. Decided by the Coach on 2026-11-06 (Issue #28).

**Areas are milestones.** A project has areas (for example «Social networks», «Content» and «Ads»); each Issue goes in one
milestone, on GitHub and on GitLab alike. The progress code only reads milestones. Creating and editing them, and putting Issues in them, is the job of `huddle areas`
(Issue #42), and only after the Coach's OK: the skill `/huddle-areas` proposes the areas, the estimates and the
classification, and the CLI prints every change before writing it.

**The Issues not written yet count.** The Coach keeps an estimate of the Issues still missing in each area, in the
milestone's description, on a line of its own:

```text
Huddle remaining: 4
```

- The line is matched on its own line, as `Huddle remaining:` and a whole number. The first such line wins.
- No line, or a line whose value is not a whole number (`four`, `-2`, `4 or 5`), means remaining 0, and the report says the
  estimate is missing for that area.

**Formulas.** For one area:

| Name | Meaning |
|---|---|
| `merged` | Issues that are closed and whose last close was a merged PR/MR (the same rule as `issueState`, §7) |
| `total` | `merged` plus the Issues of the milestone that are still open |
| `remaining` | the estimate of the description (0 when missing) |
| `percent` | `merged ÷ (total + remaining)`, rounded **down** to a whole number |

An Issue closed «not planned», or closed by hand (without a merged PR/MR), counts in neither `merged` nor `total`: it was
never going to be part of the work. An area with `total + remaining = 0` shows «—», never `NaN` or `0%`.

The **total** of the project is the sum of `merged` over the sum of `total + remaining` of all areas, rounded down, with
the same «—» rule. The areas that count are the **open milestones and the milestones closed in the last 90 days**, so a
finished area stays visible for a while and then leaves the percentage.

**No area.** Open Issues with no milestone are listed as «no area» with their count and are left out of every percentage.
The progress Issue itself is not counted.

**Three places.**

1. **A «Huddle progress» Issue.** The labels job creates it once and rewrites it after the labels, only when its text
   changes. A project with no milestones gets none. It is the open Issue whose body **starts with** the marker line `<!-- huddle:progress -->` **and** whose title is «Huddle progress»: neither
   alone is enough, so an Issue that quotes the marker is never touched (Issue #52). It is looked up through the platform's list
   of Issues, not its search (GitHub search indexes a new Issue late), and every run heals duplicates: the oldest stays, the
   others are closed with «Duplicate of #N». It has no
   «Depends on», so the labels logic ignores it. On GitHub it is pinned; GitLab has no pinned Issues, so it is only
   created. `"progress_issue": false` in `huddle.json` turns it off.
2. **`huddle progress`**, a table of areas with a text bar and the total. `--json` prints the data.
3. **One line when a session opens**, in the SessionStart hook's visible `systemMessage`, for example
   `Progress: Content 60% · Social networks 100% · Ads 0% · Total 53%`. It appears only when the project has milestones, it
   sits next to the pending-request line, and offline it stays silent.

**Best effort.** Progress never stops the labels. If a platform call for progress fails, the labels run has already updated
the labels and reports one line about the error.

**Adapter operations** (added to §7): `listMilestones({ since })` returns the open milestones and the ones closed since
`since`, each with its description and its Issues as `{ number, open, merged }`; `createIssue`, `updateIssue` and
`pinIssue` (a no-op on GitLab). On GitHub one GraphQL query per page reads the milestones with their Issues and the last
close of each; on GitLab the REST equivalents are used (the closing date of a milestone is its `updated_at`, which GitLab
does not expose otherwise; GitHub decides by `closedAt`). GitLab costs one `closed_by` call per closed Issue, at most 8 at a
time. The hook ends the process right after it prints, so a call still running cannot hold it past its timeout. Open Issues now also carry their `milestone`, so «no area» costs no extra call.
With a staging branch the milestone query reads 10 milestones per page (50 without one) with 100 Issues each and 100 references per Issue: GitHub refuses a query whose worst case (the `first:` values multiplied down a path) is over 500,000 nodes, and 50 x 100 x 100 plus the rest was 510,050; 10 x 100 x 100 is about 100,000, and the paging reaches the other milestones.

## 13. The session does every step it can

Asked by the Coach on 2026-11-08 (Issue #50). The Coach's own Claude Code session does every step it can, and
Huddle gives step-by-step instructions only for the steps that truly need the person.

**The rule.** A session using Coach, Player, or Both checks whether the next step belongs to the current goal and
whether it has the tools (such as `gh`, `glab` and git), permissions, and approval. If so, it does it itself and
reports what it did. That includes running smoke tests and filling their results, merging an approved PR/MR, and
tagging or publishing when the release workflow authorizes it. When a decision or authorization is needed, it
explains what remains and asks one concrete question in the person's language with a recommended option and at
least one alternative, using the multiple-choice workflow (§19). A relevant action outside the request can be
suggested as a next step. Skip suggestions when the goal is complete.

Prefer a blocking question tool. With an asynchronous selector, keep the turn active while the client supports it
until the person answers, explicitly defers, or interrupts. An unanswered question stays pending after any elapsed
time and carries no approval. Independent work may continue. If the selector cannot be preserved or the session is
interrupted, keep the question and choices as a numbered list in the chat and present the selector again on resumption
when available. Issue decisions retain the queue, recorded asks, and dependent-work holds in §19.

**What goes to the person.** Only a step that needs something the session cannot have:

- a second person's account;
- a payment;
- a secret (creating, copying or pasting a token);
- a phone or another device, or watching a new Claude Code window;
- a legal or business decision;
- a paid action the person must approve;
- a permission that was denied.

**The «🙋 Solo tú» format** (the label is «🙋 Only you» in English texts). Every human-only step is written as numbered
steps for someone with no technical background:

1. **One action per step.** Exactly where to go, and what to click.
2. **A copy block** (a text block) for anything that is typed or pasted, written exactly as it must be pasted.
3. **«You should see:»** what the person sees when it worked.
4. **«If you see something else:»** what to do then.
5. **No jargon without a one-line explanation.** The first time a word such as terminal, clone or token appears, its
   meaning follows in brackets.

An example, as it is written in a document:

````text
🙋 Only you
1. Open a terminal (the window where you type commands) in the sandbox folder.
2. Copy this line, paste it in the terminal and press Enter:
   ```text
   huddle doctor
   ```
You should see: a list where every line starts with ✔.
If you see something else: copy the whole list and send it to the Coach's session.
````

**Where it applies.** `/huddle-review` merges, tags and releases itself once its own session approved, and asks only for
the 🙋 steps. `/huddle-issue` marks the steps only a person can do with «🙋» and leaves every other step to the session.
The closing message of every skill says what the session did, and writes the next step as 🙋 steps when it is the person's.
The smoke test marks each step «Session» or «🙋 Only you», and `docs/team-guide.md` explains all of it.

**Never around a refusal.** If a permission is denied or a credential is missing, the session stops and asks, as always:
it never looks for another way.

**The steps of the person are data, not prose (Issue #338, part 1 of 2).** Asked by the Coach on 2026-11-24 after a real project ended a chat with «an Editor on
#101's branch, and then `huddle pause 101 --off`; an account and a tablet to reproduce #117, and then `huddle pause 117 --off`; and check in Staging that the Denied
counter is not 0»: three tasks in one message, a command the person was told to type, and nothing that kept it in front of them. Now a session that stops because only
the person can go on writes ONE comment on the Issue (`lib/core/steps.mjs`): a visible list «🙋 Step 1 of 3: …» (each step has one action, «You should see:» and «If you
see something else:») and a hidden marker `<!-- huddle-steps {json} -->` with the steps, the reason and the ending of the list, `resume` (the default) or `none`. The
JSON escapes `<`, `>` and `-`, so its text can never close the comment early or look like another marker; the name `huddle-steps` shares nothing with the pause markers
or the machine claim, and each reader matches only its own. A later list replaces the earlier one. **The writer refuses** a step with two actions («and then», «, then», «after that»,
a second sentence that starts with an action verb, a second numbered action; a plain «and <verb>» is one task and passes, and quoted names are never read) and a list of more than 20 steps or a text of more than 500 characters and a step that tells the person to type a `huddle` command or a `/huddle-…` one:
when a command is needed, the session runs it itself after the person confirms. Steps are for a person with no technical background, as the format above. **The skill that asks them (Issue #340, part 2 of 2).** `/huddle-steps` (`$huddle-steps` in Codex; Coach only, `huddle doctor` first) shows ONLY the current step of ONE Issue, asked with `AskUserQuestion` (§21, Issue #321: the recommended option first, «Other» automatic; `request_user_input` in Codex, else a numbered list ending «Other: tell me what you prefer») with four options: «Done», «I could not do it», «It failed (I will tell you what I saw)» and «Skip it» (its description says plainly that the Issue goes on without the step: a skipped last step resumes the Issue, as `huddle steps --skip` does; a failed one never does). The session records the answer itself with `huddle steps <n> --done`, `--failed --note` or `--skip --note` and never asks the person to type it, then shows the next step of the same Issue, then the next Issue, never two steps at once; it ends with what is closed, failed and skipped and the Issues that went back into play. `/huddle-play` and `/huddle-issue` tell a session that stops for the person to write the list with `stepsBody` instead of free prose, and the session never hands the person a command: it runs it itself after the person confirms.

**Posting a list with one command (Issue #344).** `huddle steps <n> --post <file> [--dry-run]` posts the list, so no session builds the comment by hand. The file is UTF-8 text: a first line `Reason: <why the person must act>`, an optional `After: resume` or `After: none` (default `resume`), and then one block per step, separated by a blank line, with the lines `Step: <one action>`, `See: <what the person should see>` and `Otherwise: <what to do if they see something else>`. The reader is forgiving about blank lines, CRLF line endings and the case of the keys, and strict about a line it does not know, a `See:` or `Otherwise:` before any `Step:`, a repeated key and a file with no `Step:`. It then builds the comment with `stepsBody`, so `checkStep` and the size limits are the only rules (they are not copied): when anything is refused, ONE clear line names the step and NOTHING is posted. `--dry-run` prints the comment and posts nothing. An Issue that is not open is refused in one line. The comment goes through the platform adapter, which sends the text on standard input and never inline, and `labels --issue <n>` runs after. Any login can post a list (a Player does it when it stops for the person); only the Coach closes steps. A later list on the same Issue replaces the earlier one (Issue #338). `/huddle-play`, `/huddle-issue` and `/huddle-steps` tell a session to write the file and post it with this command.

**The managed rule and the Coach's session start (Issue #345).** Every Huddle block tells sessions to post the steps with `huddle steps <n> --post <file>`. Write one action per step and have the Coach's session ask it with `/huddle-steps`. The block marker stays `v1`. `/huddle-update` offers a refresh when the managed text differs, even at the same setup version.

When the Coach opens a session, the hook shows how many current steps wait, one per open Issue assigned to the Coach. It names the first in `huddle steps` order, for example «Huddle: 2 steps wait for you, the first on #117: Open the Editor. Run /huddle-steps.» The hook uses Issue comments it already reads and the last known step from the shared folder for other Issues on this machine. Posting or closing a step updates that record, and `huddle labels`, `huddle queue` and `huddle steps` refresh it when they read the Issue. The hook makes no additional platform calls for steps and shows no step reminder when none waits or when a Player opens the session.

## 14. Bugs

Asked by the Coach on 2026-11-09 (Issue #55). A bug has its own Issue type, so it carries what a task does not have:
evidence, a probable cause and the failing test to write first.

**Two ways a bug comes in.**

- **From the Coach.** The Coach describes it in plain words, with a capture or a link if there is one, and runs
  `/huddle-bug`. The session investigates without changing anything: it reads the code, searches for the error text, reads
  the recent commits of that area, runs the area's tests and reproduces the bug when the repo's own tools can. Then it
  writes the Bug Issue, shows the draft and creates it after the Coach's OK.
- **From anyone else** (a Player, a tester, a client with access). On GitHub, the person uses the «Bug report» form; on
  GitLab, the Bug template with the `needs triage` label. A report with `needs triage` is never `ready` and never assigned.
  The Coach runs `/huddle-bug #N`: it rewrites the report into the full Bug Issue, keeps the reporter's text under
  «Original report» and removes `needs triage`.

**The Bug template.** A bug block first: What happens, What should happen, How to reproduce, Evidence, Severity, Probable
cause, The failing test to write first. Then every Task section, so the labels job and `/huddle-play` read it like a
task. Label: `bug`.

**Severity.** `blocking` (it stops a person or production), `normal` or `minor`, written under «Severity». The labels job
assigns a `blocking` Bug before every other ready Issue.

**Duplicates.** Before writing, `/huddle-bug` searches the open and recently closed Issues for the same symptom. When one
matches, it offers to add the new evidence there instead.

**Labels.** `bug` and `needs triage` are created by `huddle labels`. They are not status labels and are not renamable. GitHub
limits a label description to 100 characters, and a test checks every label Huddle creates against that limit.

## 15. Design tasks

Asked by the Coach on 2026-11-09 (Issue #58). A designer works a Huddle Issue from a Claude Code session, like a
Player, and makes the design with Claude Design inside that session.

**The Design template.** Every Task section, plus Screens, For whom, Visual guide, Content (real texts, never lorem ipsum)
and Deliverable. Its allowed files are always `design/<issue number>-<slug>/`: a Design Issue never changes code. Label:
`design`, created by `huddle labels`. The labels job treats a Design Issue exactly like a task.

**The flow.**

1. The designer pastes the Issue's prompt. The session creates the design as a Claude Design artifact, with the project's
   design system when one is set up (`/design-sync`, the Coach's step), or else the Issue's visual guide.
2. **The design is polished only through the chat.** The designer asks for every change in words and never edits the
   canvas by hand. If the session notices a change it did not make, it says so and asks whether to keep it.
3. On «ready» and a one-line confirmation, the session saves `README.md` (artifact link, screens, decisions, round),
   `design.html` and `screens/` (desktop and phone) in `design/<n>-<slug>/`, opens the PR and closes.
4. `/huddle-review` reviews a design PR without tests: screens, content, visual guide, contrast and phone width. Changes
   requested are a new round, kept as a new commit. **The repo is the design's history**, because Claude Design has no
   version history.
5. After the merge, `/huddle-review` offers the build Issue «Build <screen> from design #N», which depends on the design
   Issue and takes the `design/` folder as its spec.

## 16. Finished worktrees clean themselves

Asked by the Coach on 2026-11-11 (Issue #76). Every Issue's session works in its own worktree in `.claude/worktrees/`
(a Coach's review adds `rev-*` ones), and nothing removed them. In a project with dependencies each carries its own
`node_modules`, so they filled the disk silently. Huddle now removes the finished ones, on Windows, macOS and Linux.

**The command.** `huddle clean [--dry-run] [--no-fetch] [--quiet]`. It lists the worktrees with
`git worktree list --porcelain` and removes the ones that pass **every** check below. For each candidate it prints
`removed <path>` or `kept <path>: <reason>`. `--dry-run` reports candidates as `would remove` and changes nothing;
`--quiet` prints nothing (the hook). Worktree and temporary-folder cleanup only need Git and Node's file system APIs; the
platform is asked, best effort, only for «The worktree goes with the merge» below.

**What it removes.** A worktree is removed only when all of these hold; one failed check keeps it:

1. It is directly under the `.claude/worktrees/` of the main worktree, or of another registered worktree of the repo (Issue #577: a session
   inside one makes its own there; a branch with a slash is deeper, and counts when its path there is the name of its branch), or under `$CODEX_HOME/worktrees/` (default
   `~/.codex/worktrees/`, including Codex's nested repository checkout). The main worktree is the first entry of
   `git worktree list`. Only the current repository's register is used. A linked Codex checkout that changes
   its path within or outside that directory is kept.
2. It is not the main worktree, not the one the command runs in (`cwd` inside it), not locked and not bare. No other registered
   worktree of the repo is inside it (by real path) while that one's folder still exists: deleting the outer folder would delete
   the inner one with its uncommitted work, and neither `git status` nor `git worktree remove` sees it, because `.claude/worktrees/`
   is ignored. A session that makes a worktree by its relative path while still inside another one gets exactly that. When the inner one is
   finished it goes like any other, and the outer one in the next run.
3. It has no uncommitted work: `git status --porcelain` is empty. For Codex, ignored local files also keep a worktree,
   except an ignored root `node_modules` directory. In `.claude/worktrees/` ignored files (builds, caches, installed packages) keep
   nothing, except the ones of «Files found nowhere else» below.
4. Everything in it is merged: its HEAD commit is an ancestor of the default branch (`git merge-base --is-ancestor`). That
   covers branches and the detached `rev-*` worktrees. The base is `origin/<default_branch>` of `huddle.json`, then
   `origin/HEAD`, then `origin/master`; when none resolves, **nothing is removed**. With `staging_branch` set (§21) the base is `origin/<staging_branch>` and nothing else: an Issue's work is finished when it is merged into staging, and a fallback to the default branch would remove work that has not reached staging. A squash merge is not detected, so that
   worktree stays: the rule errs toward keeping.
5. It has not been touched for 24 hours (modification time of its HEAD reflog, `<git-dir>/logs/HEAD`). A branch just created
   from `main` is also an ancestor of `main` and clean; it must not go while a session starts on it.

**The worktree goes with the merge (Issue #566).** Checks 4 and 5 are replaced, so there is no 24-hour wait, when all of this holds:

- the worktree is on a branch (not detached, and not the default or staging branch), and the newest PR/MR from that branch merged
  into the base has **exactly the worktree's HEAD** as its head. So a new branch with no commit and a head that moved after the merge
  do not count, and a squash merge does. `clean` reads the 100 newest merged PRs/MRs in one call, only when a clean worktree
  could go this way, and then the head of each one that matches;
- checks 1 to 3 hold: nothing uncommitted or untracked. Ignored files do not count, except in a Codex worktree, where check 3 still
  keeps them, and except the files found nowhere else (below);
- **no live session works in it**: it is not locked, no running `huddle wait` waits for the Issue its PR/MR closes, and neither the worktree
  (its HEAD reflog) nor the Issue's worker mark (§24) shows a sign of work in the last 15 minutes (signs older than the computer's last start do not count). The session
  that worked the Issue (the one in the mark) does not wait those 15 minutes when it runs `clean` itself; `--quiet`, the hook, always does;
- its HEAD reflog is not newer than the merge (Issue #574): one that is belongs to an Issue taken up again, with nothing committed yet. This holds the folder for 24 hours after that touch.

A finished folder that the next Issue can reuse may stay a while: «An Issue takes the folder of a finished one» below.

In any other case, also when the platform cannot be read or with `--no-fetch`, the five checks above decide, the 24 hours included. The checks
run again right before each deletion, on a fresh list of all the worktrees. `git status` runs without git's optional index lock, so looking at a worktree never makes a
commit there fail. After the merge, the session that worked the Issue leaves the worktree and runs `clean` from the main checkout, and so does the
Coach's after `huddle land`.

**An Issue takes the folder of a finished one (Issue #574).** Asked by the Coach on 2026-12-22: each Issue made a folder of its own, 414 to 960 MB on his computer, most of it
installed packages with the same lock file. A session that starts an Issue runs `huddle worktree <branch>` and gets `.claude/worktrees/<branch>` of the main checkout with the branch
checked out: the folder of a finished Issue when there is one, or a new one (`git worktree add`). Two Issues at the same time still have a folder each. The first line says which («Folder:
reused …» or «Folder: new …»), with its path and where the branch starts; the second is the line of `huddle packages`. A branch that already has its folder changes nothing, and one that
exists, here or on origin, is checked out as it is and never moved.

*Which folder.* The most recently finished one that passes checks 1 to 3 and the ones of «The worktree goes with the merge», always the merged head: being an ancestor of the base (check
4) is not enough, whatever its age. So the platform must answer; without it, a new folder is made. On top of that, a folder is never reused when:

- it holds a file found nowhere else, or a tracked file with a name that is not valid UTF-8 (both below);
- any file is hidden from `git status`, also one with no edit: git would not show the next Issue's edit of it;
- git has something of its own there: a merge, rebase, cherry-pick, revert or bisect in progress, a configuration of that worktree, or submodules (git does not move those);
- it was touched after its merge (its HEAD reflog), however long ago: the Issue was taken up again;
- it is one of Codex's own, under `$CODEX_HOME/worktrees/`.

*How.* `git worktree move` gives the folder the name of the new branch, because the cost reports read the branch from the folder's name (`lib/usage/`): what the previous Issue spent stays under its
own path. A branch with a slash is two folders deep, and the local branch, which is always kept, tells its name. Then, in the new place, where nobody finds it by its old path:

0. before the move, a note is written, `huddle-reuse.json` in the worktree's own git folder: the old branch, commit and path, the new branch, commit and path, and the process at work. Its stage is
   `move`: nothing in the folder may be discarded (Issue #586);
1. after the move, HEAD, `git status` and the checks above are read again;
2. everything git does not track is deleted (builds, logs, local data, environment files, caches of tools inside `node_modules`, other repos), except the `node_modules` next to a tracked `package.json`.
   An install with a link of a full path that leads out of the folder goes too, with the `node_modules` of its workspaces: the link still leads to the old path (on Windows, a junction always does);
3. the checks of step 1 are read once more, and the stage of the note becomes `switch`: from here on what is in the folder is git's own;
4. `git switch` makes the branch from the base that was just fetched (without the network, from the last one known, and the line says so);
5. what the new base no longer tracks or ignores is deleted the same way, and the folder must be as a new one: the right branch (by its full name, so a tag with that name changes nothing) and
   commit, `git status` empty. Then the note goes.

When the move fails (on Windows, a file in use), the folder is as it was. When a later step fails, it goes back to its path and its branch, without the ignored files already deleted. In both cases the
Issue gets a new folder and the line says why: an Issue never fails for this. When the lock file changed, `huddle packages` puts the right packages in place of the old ones if another folder of the repo can
share them (Issue #586); when none can, the old ones stay and the line says «still to install». The line also names the project's own
scripts (`postinstall`, `prepare`…) that did not run there, as for a new folder: what they made outside `node_modules` was deleted.

With `"clean_worktrees": false` no finished folder is reused (Issue #586): the team asked Huddle to leave its folders alone, so each Issue gets a new one and the line says why. A folder that a killed run
left half way is still taken back to its place.

*Going back once the switch began.* From the stage `switch` on, everything in the folder is git's own, so going back discards it: `git switch --discard-changes --force` to the old branch, with no hook of the
project, also when HEAD never moved but some files were written. **Without a note at that stage nothing is ever discarded.** Then the stage is `move` again, the folder goes to its old path (or to a free
one next to it, `<branch>-2`, when something else is there by now), and only then the note goes. When git cannot restore the files either (a full disk), HEAD alone goes back, so the branch is
free and the Issue gets a new folder; the note stays, and the next run repairs the old one. When not even that works, the command ends with an error that names the folder and why, and no later run
calls that folder a good one.

*What a reuse discards.* Everything in the finished folder that git does not track, as step 2 says, and also **a file that somebody writes there during the few seconds of the switch**: the last check is right
before it, and after it Huddle cannot tell that file from one that git or a hook wrote. It goes when git writes over it, in the sweep of step 5, or on the way back. Only a finished folder with no live
session gets this far, so it takes a program left running there, or a person who opens a file of a merged Issue at that moment. A change, or a new file that git does not ignore, that is there at the last check sends the folder back with it.

*A run that was stopped.* The next `huddle worktree` reads the notes first. They are all it needs: it does not ask the platform, so it works offline too (Issue #586), and then the Issue gets a new folder,
because only the platform tells which folders are finished. A folder at the stage `move` goes back to its place with everything that is in it, also when the run was killed inside `git worktree move`
(`git worktree repair` tells git where it is). One at the stage `switch` is taken back as above, git's `index.lock` included. Either is then used like any other. For the second, all of this must hold:

- the process of the note is gone, and git's lock is 30 seconds old or was waited for: the git of a killed run may go on alone;
- HEAD is where the note says, at the old commit or at the new one. Somewhere else means that somebody committed there: the folder is theirs and only the note goes. One that is on its new
  branch already is touched only by a run for that branch, because a session of that Issue may be in it;
- everything that differs is git's own: gone, with the content that the old or the new commit has at that path, a part of it cut short, or installed packages. A run that begins to go back notes what
  else is there, each file with the hash of its content (what a hook of the project changed, for example), and that counts too, while the content is still that one. One other file (staged, edited, untracked
  or ignored) keeps the whole folder as it is, and the error names the file. When another Issue asks, it gets its folder, and the line names the one that stays half way and why.

A folder that stays half way is never reused, also not by the run that found it so, and `huddle clean` keeps it: `kept <path>: a run of huddle worktree stopped half way in it; the next one puts it right,
or says what is in the way`. Once that file is gone, the next `huddle worktree` takes it back, and then it is a finished folder like any other.

So a run killed while it goes back is finished the same way. The error for a folder that Huddle left half way says that, and not «already exists», which is for a folder that is not Huddle's to touch: it says which one it is and why.

*One session at a time.* Between the move and the switch a folder looks finished to everybody else, so `worktree` and each deletion of `clean` hold one lock for the repo, in the shared folder
(`~/.huddle`). A lock whose process is gone is taken over. A session that waits half a minute for it makes a new folder.

*How many stay.* `clean` keeps a finished folder that could be reused, and says so. The newest ones stay, never more than fit in the person's number of `huddle limit` (§24) next to the other
folders of the repo in the two worktree directories, reviews included; with no limit, up to 5. When the active ones alone reach the limit, none stays; an active folder is never removed for it.
One that no Issue took in 24 hours goes, counted from its merge or its last touch, the later of the two. With less than 5 GB free (§24) all of them go, also after `huddle limit --anyway`.
`clean` runs at the start of a session, after a merge, and in a process of its own after each `huddle worktree`; `"clean_worktrees": false` turns off the first and the last, and the reuse.

**A new worktree starts with the installed packages (Issue #576).** `huddle worktree` does it, and after a `git worktree add` by hand the session runs `huddle packages [<folder>]` (default: the
worktree it is in). It needs only git and Node's file system, no login. For every tracked `package-lock.json` or `npm-shrinkwrap.json`, in the root and in
subfolders, it fills the `node_modules` next to it from the first other worktree of the repo, the main checkout first, that has the same folder with

- the same lock file, byte for byte, and
- a complete install of it. npm writes `node_modules/.package-lock.json`, the list of what it installed, at the end: it must be there, have everything the lock
  file asks for in the same version, nothing else, and match the folders on disk. An optional package may be missing: npm leaves out what is for another system or
  did not build, and calls the install complete. With scripts of the project's own (`postinstall`, `prepare`…), which npm runs after that list, the list must be
  2 minutes old. A package without its `package.json` is not complete. An install that starts during the copy is seen at the end (another list, another lock file or a changed folder), and the copy is thrown away.

The copies share the disk until a file changes (copy-on-write: Node's `COPYFILE_FICLONE_FORCE`, which fails instead of making a plain copy; on macOS, the exception below), so a session that adds a
package or a tool that writes there changes only its own folder. A live folder is never linked to several Issues. Links inside are kept, so a workspace leads to
the new worktree's own; a link with a full path would lead into the source, and that source is not used. Executable files stay executable, and the
`node_modules` of npm workspaces come with the root one. The caches that tools keep there (`.cache`, `.vite`) are not copied. A `node_modules` that is already there is never touched, with one exception: `huddle worktree`, right after it reused a folder, replaces the packages of the previous Issue
when they are not the ones of the new lock file and another folder has those (Issue #586). The old ones, with those of the workspaces, leave their place only when the copy is whole, and come back if it cannot take it.

A `node_modules` is never there half filled. The copy is made in `.huddle-packages-<pid>-<random>`, a folder next to its place that git does not see (it holds a
`.gitignore` of its own), and is renamed when it is whole, the root one last. When anything fails, that folder is removed and nothing else changes. When the run is
killed, it stays, and the next `huddle packages` there removes it once that process is gone. One file is shared before any folder is made, so a disk that cannot do it is
known at once (Issue #574); on macOS that is one more start of `osascript` for each source. When the source changes meanwhile, or another session fills the folder first, the line says that.

**The macOS exception.** Decided by the Coach on 2026-12-23. Node cannot make this copy on macOS: libuv answers `ENOSYS` to `COPYFILE_FICLONE_FORCE`, also on APFS, and the
softer `COPYFILE_FICLONE` makes a plain copy. So there, and only for this copy, Huddle starts `/usr/bin/osascript`, a part of macOS, once per install and once for its first file, with no shell. Its
fixed script reads pairs of paths from the standard input and calls the system's `clonefile` on each file, which shares the disk or fails and never makes a plain copy.
The paths are never part of the script, and it uses no Apple Events, no other app and no network. `/bin/cp -c` was not chosen because it falls back to a plain copy
without saying so. All the copies of one run have 90 seconds. When `osascript` is missing, blocked or too slow, nothing is copied, it is not started again in that run,
and the session installs as before.

Where the disk or the system cannot share files (Windows, ext4), with no such source, or for another package manager (yarn, pnpm, bun: Huddle cannot tell that their
install is complete), it copies nothing and the session installs as before. It always exits 0: an Issue never fails for this. One line says what was reused and from
where, what is still to install and why, and which scripts of the project did not run, because a reuse runs none.

**Files found nowhere else (Issue #577).** Git calls a worktree clean although it holds two kinds of file that would be lost with it. Both keep it,
in every way of removing it (early, after 24 hours, Codex) and in the last checks right before the deletion:

- **an environment file** (`.env` or `.env.*`, in the root or in any subfolder, but never inside a `node_modules`) that git does not track and that
  the main checkout does not have at the same path with the same bytes. An identical copy there does not keep the worktree. A link is not followed
  out of the worktree: what it leads to is not lost, so it keeps nothing. A link in the main checkout that leads back into the worktree is not a copy;
- **a hidden edit**: a tracked file marked `skip-worktree` or `assume-unchanged` whose content is not the committed one. `git status` never shows it.
  What git itself converts on commit (line endings, a filter) is not an edit, and neither is a file that is not there (a sparse checkout).

The reason names up to five files with their relative path, and how many more there are: `kept <path>: files found nowhere else: apps/web/.env (not in the main
checkout)`. The content is only compared in memory: it is never printed, logged or stored. When the check fails, the worktree stays and the reason says
so. A tracked file whose name is not valid UTF-8 (possible on Linux) keeps the worktree too: Node reads that name as another one, so it cannot be compared (Issue #574). It runs last, only on a worktree that would go, and does not enter `node_modules`, so a large one costs nothing. Any other ignored file goes with the folder.

**How much space it gave back.** Each `removed` line and the last line say it («1 removed, 2 kept. Gave back up to about 420 MB.»: a maximum for a worktree,
because packages that share the disk with another folder free nothing and Node cannot tell; Issue #574), and the
session repeats it in one line at the end of the Issue. The size is read with Node before deleting; a file with another hard link outside the folder
(a shared package store) counts as nothing. `--quiet` does not measure.

**Fetch.** Before judging it runs `git fetch origin --quiet` once, best effort and limited to 20 s, because a merge on the
platform is only visible after a fetch. A failure (offline) is not an error: it judges with what it has. `--no-fetch` skips it.

**How it removes.** `node_modules` first, with `fs.rm` (`recursive`, `force`, `maxRetries`, which copes with Windows file
locks and deep trees); then `git worktree remove <path>` **without `--force`** (git itself refuses an unclean worktree: a
second guard); then `git worktree prune`, except while git would forget a folder that was killed inside its move (Issue #586). That is a folder with a note
that is not where git has it and is at its old path, at the new one or at a free one next to the old. A folder that is at none of them was deleted by somebody, and holds nothing back. When one of those
places cannot be looked at (no permission, a disk that is not mounted), or the process of the note lives, the prune waits for a later run. `huddle worktree` prunes with the same rule. Git also refuses a worktree where a submodule was ever filled, so that is checked before anything is deleted, and it is
`kept <path>: it has submodules, and git does not remove a worktree with those`, whole (Issue #586). Tracked `node_modules` files are left to Git. A failure on one worktree (a file in use, another session) is
`kept <path>: could not remove: <first line>` and the run goes on. The local branch is **not** deleted.

**Temporary folders.** Use `huddle clean --temp-dir` for disposable Huddle scratch work. It creates a private folder in the
OS temp directory with a short name, `hd-<first 6 characters of the repo id>-<6 random>`, and a `.huddle-temp` ownership marker with the
whole ID (`huddle-tmp-<repo id>-`, which was also the name before Issue #566: those folders are still cleaned). The ID comes
from the canonical main checkout, so another worktree in the same repo can recognize it. Pass the exact returned path to
`huddle clean --remove-temp-dir <path>` when finished. Automatic cleanup checks both the prefix and marker and keeps recent
folders, including ones with nested entries changed in the last 24 hours. It keeps the current directory, linked folders,
unreadable entries, embedded Git checkouts, and folders without valid ownership. Other programs' temporary folders are untouched:
`huddle clean` never deletes a folder in the system's temporary folder that Huddle did not create.

**Test leftovers go with the run (Issue #566).** The Player and the Coach run a project's tests with `TMPDIR` (`TMP` and `TEMP` on
Windows) pointing at a folder from `huddle clean --temp-dir --tests`, and remove it when the run ends, also when it failed or was stopped; the
command is in `huddle-verify`. `--tests` ends the marker with `tests`: the Git repos in such a folder were made by the tests, so they do not keep
it, but a registered worktree of this repo inside always does. A folder left by a killed run goes with the automatic cleanup after 24 hours.
The name is short because macOS allows 104 bytes for the path of a socket, and its temporary folder already takes about 57. When a project's tests cannot
work there, they run as before and the session says so once.

**Automatic.** The SessionStart hook starts `huddle clean --quiet` as a detached process (`detached`, `stdio: 'ignore'`,
`windowsHide: true`, `unref()`), so a slow delete never delays or breaks the start of a session, and the hook's output does not
change. `huddle.json` has `clean_worktrees` (boolean, default `true`); `false` turns the hook off and the command still works;
`huddle worktree` then reuses no finished folder either.
Two sessions that start together may both run it: the second finds nothing or fails on a path that is gone, silently.

**Windows, macOS and Linux.** Paths from git (`D:/x`, `/private/var/x`) and from Node (`D:\x`, `/var/x`) are compared after
`fs.realpathSync` and one normal form, case-insensitively on Windows and macOS (their default file systems) and
case-sensitively on Linux. No shell, no `rm -rf`, no `du`: only `git` and Node's own modules (and, for `huddle packages` on macOS, the exception above). CI runs the tests on
`ubuntu-latest`, `macos-latest` and `windows-latest`.

## 17. Updating a repo: `huddle update` and `/huddle-update`

Asked by the Coach on 2026-11-11 (Issue #81). `/huddle-setup` is a first-install flow; after a release the only way to
refresh a repo was to run it again. Updating a repo to the installed Huddle is now one command and, when the new release needs
an answer the repo does not have yet, only that question.

**What it is.** `/huddle-setup` installs Huddle in a repo for the first time. `/huddle-update` brings an already-set-up repo
to the installed Huddle version. They share one code path (`lib/setup/index.mjs`); `/huddle-setup` in a repo that already has
a valid `huddle.json` tells the session to use `/huddle-update` (and, as §14 says, it only refreshes and asks nothing).

**Which version the repo is at.** `huddle.json` has `setup_version` (string, `major.minor.patch`), written by setup and by
update, never by hand. Absent means «set up before this existed»: it counts as `0.0.0`, so every question that applies is
asked once. Setup writes it too, except when a question is still pending: then it keeps the old one so the question is not hidden.

**New questions come from a registry.** `lib/setup/questions.mjs` is a list of
`{ id, since, key, ask, options?, default?, needed(config) }`: `since` is the release that introduced the question, `key` the
`huddle.json` key its answer is written to, `needed(config)` whether this repo still has to answer it. A question is
**pending** when `since` is newer than the repo's `setup_version` **and** `needed(config)` is true (the key is not set yet). A
question never repeats: once its key is in `huddle.json` it is not asked again, whatever the version. The registry is **empty
in 0.4.x** (no release asks anything yet): the mechanism ships first, and the tests use a fake registry. The first release that
needs a new answer adds its entry: `staging-branch` (`since: 0.8.0`, §21), `language` (`since: 0.9.6`, §6, Issue #209). 0.8.0 also asked `labels-job` (§23); Issue #130
removed it, so it is never pending again.

**The command.** `huddle update [--check] [--dry-run] [--json] [--answer key=value ...]`. It needs no platform and no login:
only files, never the network.

- No flags: refreshes the block of `CLAUDE.md` and of `AGENTS.md` (§5), the templates and the labels job exactly as setup does (a template the
  project edited is kept and reported), writes `setup_version`, and prints what changed. Exit 0.
- Pending questions without answers: it changes **nothing**, prints each question (`--json`: `pendingQuestions: [{ id, key,
  ask, options, default }]`) and exits **3**, so the skill knows to ask.
- `--answer key=value` gives an answer (the value is read as JSON when it is, else as text). The key must be one of the
  pending questions and the value must pass `huddle.schema.json`; any other key is refused, so no secret ever goes in
  `huddle.json`. When every pending question is answered it refreshes and writes the answers.
- `--check` writes nothing: `up to date` (exit 0) or what would change and which questions are pending (exit 3). `--dry-run`
  prints the full change and writes nothing (exit 3 when a question is pending, else 0).
- No `huddle.json`: it fails (exit 1) and says to run `/huddle-setup`. A bad flag is exit 2.

**The skill `/huddle-update`.** Runs `huddle update --json`. No pending questions: it has already updated; the session reports
what changed (the block, the templates written, the templates kept because they were edited, the notes) and says to commit it
on a branch and open a PR/MR. Pending questions: it asks **only those**, in one message, in the Player's language, offering
the default, then runs `huddle update --answer ...`. It never asks for a token. The Coach's session does every step it
can (§13).

**One command (Issue #104).** `/huddle-update` does the whole update, so the person does not switch branch, open a terminal or run a
second command. Order: (1) the version notice; (2) the plugin: `claude plugin marketplace update huddle`, then `claude plugin update
huddle@huddle --scope project`, run in the project (if `claude` cannot be run from the session it goes on with the installed Huddle and
says to update with `/plugins` or the terminal and run `/huddle-update` again); (3) the files, in a worktree and branch of their own,
`huddle-update-<version>` from the up-to-date default branch, entered with `EnterWorktree`, running `huddle update --json` from the
**new** version's folder (a sibling of `${CLAUDE_PLUGIN_ROOT}`, found by `newPluginRoot` in `lib/core/update.mjs`), because the session
still has the old skills loaded; (4) the pending questions, as before; (5) the PR/MR, which a Player's session never merges and the Coach's session merges itself (Issue #147); (6) the
last line: `/reload-plugins` applies the new version in the open session, in the terminal and in VS Code. Since Issue #136 step (2) runs
every time, not only when the notice or `doctor` saw a newer release (the lookup is cached and can be hours late: on 2026-11-14 a cache
read that morning said 0.7.0 and a repo on 0.8.0 skipped 0.8.1). It runs `claude plugin marketplace update huddle`, reads
`claude plugin list --json`, and updates the `huddle@huddle` entry this project uses: a `project` entry whose `projectPath` is the repo
root (`--scope project`, run from there), else the `user` entry (`--scope user`); with neither it points to `/huddle-setup`. It was tried on a real project:
`claude plugin update` from a second terminal, then `/reload-plugins` in the open session, and the skill added by the new version showed
up, in both. «Restart Claude Code» (and «Player: Reload Window» in VS Code) is the fallback only. A plugin updated from the `/plugins`
dialog applying by itself was not tried, so no text says it. `huddle update` itself does not change. The first update to a version
that has this skill is done the old way, since the installed `/huddle-update` is the old one. Texts never say «open a new session» after an
install or an update; a test walks the docs, the skills, the site and the CLI strings for it.

**Where a repo is told it needs it.**

- `huddle doctor` has a `setup` line: ✔ `set up for 0.4.2 (up to date)`; ⚠ `set up for 0.4.1, Huddle is 0.4.2: run
  /huddle-update` (when `update --check` would change something or has a question); ✔ with a note when only the
  version differs and nothing would change. It reads files only.
- The update notice (`lib/core/update.mjs`) for the Coach says `/huddle-update`. The Player's notice is unchanged.

**What it never does.** It never overwrites a template the project edited, never changes a key of `huddle.json` it was not
given or does not own, never commits, never touches the network.

**Only what the person must do (Issue #147).** Seen on 2026-11-15: a 0.5.1 repo updated to 0.8.3 was told to run `huddle labels` once
and to send every Player the install routes, which read as missing steps; `huddle labels --dry-run` would have created 0 labels.

- `setup()` writes those two notes only on a **first install** (no `huddle.json` before the run). A refresh and `huddle update` leave them
  out: the labels exist (the session start's labels pass creates any new one) and the team installed Huddle already.
- `/huddle-setup` on a project already set up: with `huddle.json` here, `huddle doctor` tells the Coach from a Player; a Player
  is told «This project already uses Huddle; its Coach is <login>…» (type `/reload-plugins`, work with `/huddle-play <n>`) and nothing
  changes. With no `huddle.json` here, it first looks at the remote's default branch (`git show origin/HEAD:huddle.json`, else `origin/main`,
  else `origin/master`, after `git fetch origin`): if the file is there, an old clone is told to update its copy, so it never becomes a
  first install that offers the Player's own login as Coach. A failed fetch is said in one line and setup goes on.
- The Coach's session merges the update PR/MR itself, without asking (asked by the Coach on 2026-11-15: asking was one more
  step for nobody's benefit). The Coach typing `/huddle-update` is the order (nothing runs it by itself): merge commit, branch kept. A refused
  merge (branch protection, a required review) stops with one line, never another way. A Player's session still never merges.
- `/huddle-update`'s last line says the project's Huddle files apply to every branch once its PR/MR is merged into the default branch
  (older branches get them when updated from it), and that the plugin itself is per machine, not per branch.

**The opt-in offers are asked, and kept per machine (Issue #457).** `huddle update --json` lists `offers` (today the status line of §26); they are not `huddle.json` questions, so they never block an update. `/huddle-update` and `/huddle-setup` ask each one once as a multiple choice (the recommended option first), and write nothing until the person chooses: `huddle update --accept <id>` merges the setting into the per-machine, git-ignored `.claude/settings.local.json` of the **main checkout** (resolved from `git rev-parse --path-format=absolute --git-common-dir`, its parent; `/huddle-update` runs in a linked worktree that is removed afterwards, so the worktree's own folder would lose the setting and miss the person's existing local status line; it falls back to the repo root when git cannot say). Every other key stays. When `git check-ignore` says the file is not ignored, the line goes to `<git-common-dir>/info/exclude`, never to the tracked `.gitignore`, so accepting leaves no uncommitted change on the default branch. The skill asks the offers in every path where `update --json` returned them (`updated`, `questions` after the answers, `up-to-date`); `huddle update --decline <id>` records the no in the shared folder (`huddle-offers.json`), so it is not asked again on that machine and never lands in the repo. The committed `.claude/settings.json` is never written by an offer. In every path the two skills also ask how many subagents may work at once, when nothing was chosen on the machine: `huddle limit --ask` (§24, Issue #572).

## 18. One command to work on an Issue: `/huddle-play`

Asked by the Coach on 2026-11-11 (Issues #83 and #100). Issue #83 split the work in two commands: one to start an Issue and
one to pick it up again after the Coach answered. Two names for «work on this Issue» confuse people (which
one do I type now?), and the session already knows the answer: an Issue with no branch is started, an Issue with its branch and a request
waiting is continued. So there is one command, `/huddle-play <n>`. The two old commands no longer exist: no alias, no
deprecated copy. This is a breaking change for the person who types, so the release that carries it is 0.6.0. An Issue or a review comment
written before it that names the old commands has to be edited. There is no new CLI command: the skill uses `huddle pending` and `huddle take`.

**In Codex, several Issues at once (Issue #404).** `$huddle-play` with no number runs the parallel flow of §24 with Codex subagents; see «Parallel work in Codex (Issue #404)» in §25.

**The skill `/huddle-play <n>`.** After the version notice (§20), it reads the Issue and finds its branch (the «Branch» section), and decides:

1. **Neither a local branch nor `origin/<branch>` exists:** the Issue was never started. It checks «Depends on», creates the branch in a
   worktree of its own, adds `in progress`, runs the tests, works with TDD, opens the PR/MR, closes with the usual message and starts
   `huddle wait <n>` in the background. A Design Issue keeps its own flow (§15).
2. **The branch exists:** the Issue was started. It enters the Issue's worktree (`.claude/worktrees/<branch>`; if the folder is gone but the
   branch exists, it creates it again without `-b`) and switches the session into it. It runs `huddle pending <n>`. Nothing pending: it says so,
   changes nothing, and offers to wait (`huddle wait <n>`). Pending: it runs `huddle take <n>` (it marks the request 👀 and prints the Coach's prompt) and follows that prompt with the same rules. Only comments by the `coach` login count. The Player is told which
   request it is and is **not** asked to paste anything. It pushes, comments «Ready for review again» with the real counts and the record of the run (Issue #560; none for a design
   Issue), never touches the status labels, and starts `huddle wait <n>` again.
3. It closes with the usual message («✅ Issue #N finished» or «⛔ Issue #N stopped»), the link, the counts, what was not done and the next
   step (a step the session takes, or 🙋 steps), as in §13. «Who does each step» stays as it is.
4. **After a decision question (Issue #151).** «When you cannot go on» ends with «⛔ Issue #N stopped: waiting for a decision» and then starts
   `huddle wait <n>` in the background, as after the PR/MR and after «Ready for review again»: `/huddle-decide` answers with a «Prompt for
   Claude Code» comment, which `wait` already takes as a pending request, so the session continues by itself (`huddle take <n>`). Before, no
   wait ran there and the Player had to type `/huddle-play <n>`. A stop for a dependency («waiting for #X») starts no wait: there is no
   comment to wait for.
5. **A stop for a dependency writes it down (Issue #298).** Seen on 2026-11-22: Issue #318 stopped «waiting for #311» and its PR stayed a draft, but «Depends on» never named #311, so the parked rule of §24 did not apply and the Issue kept its points. Now a Player session that stops «⛔ Issue #N stopped: waiting for #X» first adds `- #X` to the «Depends on» section of the Issue (only that section, `- None` removed, via `--body-file`), then comments why, turns an open PR/MR into a draft (`gh pr ready --undo`, or the GitLab draft title) and says so in its last message, then runs `labels --issue <n>`. When the dependency is merged nothing is edited. A parallel subagent does the same, and the main session checks that the stopped Issue names its dependency and writes `- #X` itself if not.

**The model check (Issue #468).** An Issue that requires a specific AI model (§22, «Required model») must not be started with another one. The Coach decided on 2026-12-06 that `/huddle-play` stops when the session's model is not in the Issue's list. `huddle models <issue> [--session "<model>"]` prints the required models; with `--session` it exits 0 when the model is one of them (or the Issue requires none) and exits 1 with one line («#N needs A | B; this session uses X») when it is not, and for an Issue that is not open it prints «#N is not an open Issue» and exits 1. Names compare ignoring case, spaces, hyphens, dots and a leading «claude», so «Opus 5.5», «opus-5-5» and `claude-opus-5-5` are the same model; a list is any-of. The skill runs it first, when an Issue starts or resumes (also in the parallel flow), with the model the session is using; on exit 1 it adds no label and no branch and ends with «⛔ Issue #N stopped: it needs <models>; this session uses <model>. Switch with /model and run /huddle-play N again.» When the session cannot tell its own model it says so and asks the person, and never guesses. In Codex it says the same and does not start the Issue.

**The harness check (Issue #486).** An Issue that requires a specific coding harness (§22, «Required harness») must not be started in another one; the Coach asked on 2026-12-07 for the same stop as for the model. `huddle harness <issue> [--session "<name>"]` prints the required harnesses and exits 0 when the harness running the command is one of them (or the Issue requires none), and 1 with one line («#N needs A | B; this session is X») when it is not; for an Issue that is not open it prints «#N is not an open Issue» and exits 1. Huddle detects the harness itself with the one rule it already has (`toolOf`: Codex or Claude Code), and `--session` overrides it. «Claude Code», «claude-code» and «claude» are the same harness, and so are «Codex», «OpenAI Codex» and «codex»; any other name matches only itself, ignoring case and extra spaces; a list is any-of. The skill runs it next to the model check, before anything else, when an Issue starts or resumes (also in the parallel flow); on exit 1 it adds no label and no branch and ends with «⛔ Issue #N stopped: it needs <harnesses>; this session is <harness>. Open it there and run /huddle-play N again.», the command written as the harness to open types it (`$huddle-play N` in Codex). When both checks fail, the one closing message says both.

**A requirement line that cannot be read (Issue #494).** A line of «Required model» or «Required harness» that cannot be a label (a comma, as in `- Claude Code, Codex`; a double quote; or a label over 50 characters) leaves no label on the Issue, so a mismatch message would not tell the person what is wrong. The Coach decided on 2026-12-07 to keep stopping and to explain. `huddle models` and `huddle harness`, with or without `--session`, exit 1 with one line for such an Issue, even when another line of the section matches: «#N cannot read «text» under «Required harness»: write one name per line (no comma or double quote, at most 41 characters)» (43 for a model; every unreadable line of the section is named). It is the same rule the labels pass uses to skip a name (`fitsInLabel`). `/huddle-play`, also in the parallel flow, puts that line in its closing message and asks the Coach to fix the Issue, not to switch model or harness. Readable lines behave as described above.

**Parallel play in Codex (Issue #402).** The parent turn stays open while any delegated Issue is still running.
A completion or a bounded wait timeout prompts a fresh `huddle next --json` check. The parent fills the free room with
independent work, accounting for delegated Issues that have not registered their start yet. When all subagents finish, the parent
confirms that the Player watch is running before returning. Parallel play starts the detached Player watch with `--keep-polling`. It continues after an actionable notice
resumes the chat, so a missed rearm cannot stop later assignments from waking it.

Nothing else about the flow changes: `huddle pending`, `huddle take`, `huddle wait`, the labels and the review prompts stay as they are. Only
the name the person types changes.

**The Coach's prompt.** The first line of a «Prompt for Claude Code» comment (`huddle-review`, `huddle-decide`) is
`First run /huddle-play <n>: it marks this request as taken (👀), so the Issue shows «in progress».`


## 19. Watching what waits for the Coach: `huddle queue`, `/huddle-watch` and `/huddle-pending`

**One unread wake per watch in a Codex chat (Issue #410).** `codex queue` can only add a message: Codex offers no way to list, replace or remove one (checked on `codex-cli 0.171.0-alpha.13.2`: `codex queue --help` has only `--thread`, `--message`, `--resume` and the remote options). So each detached watch (the Player's and the Coach's) keeps a record per Codex thread in the shared folder (`~/.huddle/huddle-wake-<watch>-<id>.json`) of the wake it queued that the chat has not read yet (`codexQueue` answered `{ queued: true, resumed: false }`). While it stands, the watch queues no other and leaves the new keys unseen. The chat acting on the wake clears it, and nothing else does (Issue #415): only the first read of `$huddle-play` or `$huddle-watch` starting from a wake, `huddle next --json --wake-read` or `huddle queue --json --wake-read` from that thread, clears it. Any other `huddle next` or `huddle queue` run from the thread, such as a Player checking the room mid-task, leaves it, so no second wake is queued while the first is unread. The flag is ignored with `--wait` and does nothing outside a Codex thread. The next change after the clear queues exactly one new wake. A record older than 6 hours is ignored, so a message the person deleted never silences the watch. A wake is a pointer to the current state («the board changed; run $huddle-play or $huddle-watch to read it», with the seen keys and the person's language; every message has the words «the board changed», because `/huddle-watch` adds `--wake-read` by them, Issue #572), never a specific order, so a stale one is harmless: the skill reads `huddle next --json` or `huddle queue --json`, and when the items are gone ends in one line. A failed delivery is retried as before.

**Pending questions on demand (Issue #356).** In a Coach or Both session, run `/huddle-pending` in Claude Code or `$huddle-pending`
in Codex, or ask «what is pending?», «¿qué pendientes hay?» or «qué decisiones faltan». The skill reads `huddle queue --json`, gives
one line with the counts and Issue numbers of decisions and steps, oldest first, and presents each item one at a time. With nothing
pending it says so in one line. Each question gives the Issue number and title, its area (milestone or «no area»), what work is held
and why the answer is needed. Use the recorded options and trade-offs, with the recommendation first when available. Record each
ask via `huddle asked <n>`, recheck that the item still waits before acting, and apply the answer through `huddle-decide` or
`huddle-steps`. The shared selector and pending-question rule applies, including a chat record of numbered options when needed and
no approval inferred from elapsed time. The separate CLI command `huddle pending <n>` reports a Player's pending Coach request (§18).

**Session role (Issue #349).** Claude Code and Codex keep the person's choice in the machine-local shared folder, keyed by the
tool and session ID. `huddle role --json` reports the current choice and eligibilities. The configured Coach login can choose Coach,
a configured assignee can choose Player, and an account eligible for both can choose Both. The session records the person's explicit
choice with `huddle role coach|player|both`. A direct request for an unmistakable role-specific workflow can supply the choice without
another question. Once a role is set, a request within it leaves that choice alone. The person can change it explicitly.

If the person has not chosen and Huddle needs a role, the assistant asks once in their language with a structured question where
available and a numbered list elsewhere. It records the ask with `huddle role --asked` and waits before beginning either workflow.
Notices or background wakes do not choose a role. Non-Huddle work and neutral startup housekeeping can continue. Startup labels use
`--no-assign` until the session uses Coach or Both with the Coach login. After a choice, the session reads `huddle hook` again for startup
guidance. The `always` setting applies in a selected Coach or Both session. An existing watch stops acting for a role that the person
has removed from its session. Direct waits in an identifiable session require the selected role, and a label pass from that session
checks the current Coach login before assigning. Sessionless service jobs keep their existing rules. The selected role does not change
any GitHub or GitLab permissions.

Asked on 2026-11-11 (Issue #88). The Coach had to tell its session to look at the PRs and questions that wait for it. One
command now starts a check every few minutes inside the Coach's Claude Code session, and a read-only CLI command lists what waits.

**Coach watch in linked worktrees (Issue #389).** New Coach watches, their settings, and their review-hold records use the primary Git worktree as their local identity. Status and owner checks still read older records in linked worktrees, so a live watch started there before the update remains visible and prevents a second watch. Stopping the watch clears its ownership and automatic-start setting in every linked worktree, including the older locations. Player watcher and Issue worker state use their existing paths.

**Reviews held by a decision or a human step (Issue #387).** The queue shows the blocker and the watch skips the review and any automatic branch update while the hold is open. The watch remembers held review heads across its runs. When a hold clears, the same head becomes actionable once even if the session had already seen it or recorded a static review. Independent reviews continue while decisions and steps wait. An explicitly paused decision stays out of the queue. Its open Issue still holds reviews that depend on it through «Depends on», including indirect dependencies. Reviews connected only by a shared allowed file can continue.

**What waits for the Coach.** Three cases, taken from the same data `huddle labels` reads (the open Issues, the open non-draft
PRs/MRs and `requestState`), **not** from the label text, so the answer is right before the labels job runs:

- `review`: an open Issue with an open, non-draft PR/MR whose request state is `null` (the work is done and nobody asked for changes:
  the «in review» status of `statusOf`). A pending or taken request is the Player's turn, not the Coach's.
- `decision`: an open Issue with the label `needs decision` and request state `null` (nobody answered yet).
- `triage`: an open Issue with the label `needs triage` (a raw bug report).

Rules that follow from `plan` and `statusOf` (they decide what the labels say, so the queue agrees with them):

- An Issue appears **once**, in this order: `triage`, then `decision`, then `review`. A raw report is never reviewed (`plan` skips it) and a
  question stops the work, so its PR is not «in review» either.
- `triage` and `decision` are listed for any open Issue, with or without a «Depends on» section. `review` follows `plan`: an Issue with
  **no «Depends on» section is not managed** and is never listed for `review`.
- A closed Issue is never listed. The queue does not look at «Depends on» being merged: a PR for a blocked Issue is still a PR to review.

**A question that waits is asked again, and blocks only what depends on it (Issue #335).** Seen on 2026-11-24: a Coach session answered
«is there anything to decide?» in chat prose and the person missed it. The rule now sits in the managed block (§17), so it holds in every
Coach session: a real question goes through `AskUserQuestion` (Codex: `request_user_input`; else a numbered list ending «Other: tell me
what you prefer»), never a paragraph. `huddle asked <n>` records that a waiting decision was asked (`huddle-asked-<repo id>.json` in the
shared folder, `{ "<n>": { count, at } }`; it refuses an Issue that does not wait, and drops the records of the ones answered). `queue`
and `queue --json` add `asked: { count, at }` to a decision that was asked («asked <n> times, last at <time>»), and the session asks it
again once at the start of each Coach turn and each watch wake, with «asked at <time>, still waiting», until it is answered. A decision
holds only what depends on it: `holds` (its `--json` key, a list of Issue numbers) is every open Issue that depends on it through
«Depends on», directly or down the chain, or shares an allowed file with it (`CHANGELOG.md` alone is no share: every Issue touches it); a review among them carries `heldBy`, and the
Coach's session neither merges nor answers it while the decision waits. Reviews and merges of independent work go on. `queue` itself
still writes nothing; only `asked` writes this one file.

**Every Coach turn asks what waits, whatever the first request is (Issue #437).** Seen on 2026-12-01 in a Codex Coach session: #365 and #371 had
`needs decision`, the first message was `$huddle-watch always`, the person declined the watch and the turn ended without asking either decision.
Root cause: the «ask again at the start of each Coach turn» rule lived only under «Each item» of `huddle-watch`, which is reached through the «On»
path (step 3, `queue --json`); the «always» (declined), «off» and «status» paths never read the queue. The Coach's session-start context
(`managerStart`) also said to «answer ... nothing until they ask», which pushed the other way. Now `huddle-watch` has a section «Every Coach turn»
that all its paths point to, `huddle-pending` repeats it, the managed block (§17) says it for every Coach or Both turn, and the session-start context
for a waiting decision tells the session to read `huddle queue --json`, ask each waiting decision and pending step in the same turn (also one that
turns the watch off), record each ask with `huddle asked <n>`, and end a turn that leaves a decision waiting with «Pending decisions: #n, #m».
Turning the watch off turns off the watch, never the asking. The same hook serves Claude Code and Codex (§25).

**`huddle queue [--json] [--reviewing <pr>,<pr>]`.** (`limit`, `used`, `room` and `--reviewing`: §24, Issue #569.) Read-only: it never writes a label, a comment or a file. The pure function
`waitingFor({ open, openPrs, requests })` in `lib/core/queue.mjs` (`requests`: Issue number to `requestState`, as `plan` takes it) returns
the items sorted by Issue number. Text output:

```text
Waiting for the Coach:
  #42  review    PR #51   Add login form
  #47  decision           Which payment provider?
    Area: Checkout · Age: 1d
    Held work: #48 Test checkout
    Question: Which account should we use?
    Why: Payment testing needs an account.
    Recommendation: Use the sandbox.
  #53  triage             Login page crashes on Safari
```

or `Nothing is waiting for the Coach.` (on GitLab the reference reads `MR !51`). `--json` prints
`{ "waiting": [{ "issue": 42, "title": "...", "waits": "review", "pr": 51, "head": "<the PR's head commit sha>" }, ...] }`; `pr` and `head`
only for `review`. `head` comes from the adapter operation `reviewHead(n)` (§7), the head commit sha of PR/MR `n` (GitHub: `gh pr view <n> --json headRefOid`;
GitLab: `diff_refs.head_sha` of the MR), one call per `review` item. Each `review` item also carries `merge`, from the adapter operation
`reviewMerge(n)` (§7, Issue #195): `clean`, `conflicting` or `unknown` (GitHub: `gh pr view <n> --json mergeable`; GitLab: `has_conflicts`
and `detailed_merge_status` of the MR); a failed read is `unknown`, never an error of the queue. It is best effort: if one cannot be read, that item prints
`head: null` and one line goes to stderr (`huddle queue: could not read the head of PR #51 (Issue #42): <reason>`), and the exit is still 0.
Exit 0 when it ran, with or without items; 1 on a platform error, with one clear line; 2 on a bad flag. A repo without `huddle.json`
gets the same «not configured» error as the other commands.

**Context for waiting decisions and steps (Issue #399).** Each decision in `waiting` and each pending entry in `steps` includes its
`issue` number, `title`, `milestone` title or `null`, and `heldWork` as `[{ issue, title }]` in the same order as the existing `holds` Issue
numbers. Both entries give the `question` (the action for a step), `why`, `recommendation`, and `ageMs`. For a decision these come from
the newest «❓ Decision for the Coach» comment: a «Question» field or the question in its opening, the «What is blocked» field (plain text, without markdown emphasis; a separate «Why:» paragraph is not mixed into it and is used only when there is no «What is blocked» part) or the
opening explanation, the recommendation if recorded, and how long ago the comment was posted. For a step, `question` and `why`
mirror `do` and `reason`, `recommendation` is `null`, and the age starts when its step list was posted. Unavailable fields are `null`.
The text output gives the same context below each item's summary, with age in days, hours, minutes, or seconds. Titles and milestone
titles come from the existing open Issue listing. A pending step on a closed Issue that holds the main checkout uses the recorded
title, with no milestone from the open listing. The command makes no additional per-Issue calls.

**Acting on a stalled flow (Issue #403).** On a turn or wake, the session reads the live queue and acts in the same turn: it takes authorized
independent work and handles each current blocker (the Player reasons are defined in §24). The Coach opens the current decision or review,
or guides the current person-only step. A Player routes a decision or step through the Issue workflow and keeps taking independent work.
For a dependency or shared file, check the prerequisite or holder first. Check an unverified machine's claim before taking work. Respect
an explicit pause and ask about a verified resume only when it matters to the current goal. For a circular wait, name the edge that can be
broken and explain the effects of pausing the file holder or changing a dependency before the Coach acts. Only the creator answers product
questions. Ask with Issue, area, held work, purpose and options with trade-offs, recommended first, and record the answer before refreshing
the schedule. The Player resumes newly eligible work without another creator message. A turn with waiting work reports the action taken,
who already owns the next action, or the concrete question asked.

**A PR/MR that closes no Issue is never invisible (Issue #334).** Huddle links a PR/MR to its Issue only through the closing keyword
(`closingIssuesReferences` on GitHub, «Closes #N» in the body of a PR/MR into the staging branch, the description on GitLab). Seen on 2026-11-24
in a real project: a PR whose description was changed from «Closes #92» to «Refs #92» stopped belonging to #92, so #92 showed `in progress` with
nobody working, the queue listed nothing to review and the Player's `huddle next` offered nothing to resume, for hours. The rule did not change
(the matching of PRs/MRs to Issues for the labels and for the review items above is exactly what it was); the unlinked ones are now seen:

- `huddle queue` lists every open PR/MR into the staging or the default branch that closes no Issue, with its number, title, head branch and the
  Issue it seems to belong to: «PR #94 closes no Issue (it says «Refs #92»): Huddle does not see it in review. Put «Closes #92» in its
  description, or open a separate Issue.» The hint is «it says «Refs #N»» (also «Part of #N»), or «its branch matches the Branch of #N» when the head
  branch is the one an open Issue names under «Branch», or none. Drafts are listed apart, under «Drafts that close no Issue». `--json` adds the key
  `unlinked`: `[{ number, title, head, base, draft, issue, hint }]` (`hint`: `refs`, `branch` or `null`).
- `huddle doctor` adds one `⚠ reviews` line when any open PR/MR closes no Issue («1 open PR closes no Issue: huddle queue says which»), and nothing
  when none does.
- A merged PR/MR into the staging or the default branch whose text says «Refs #N» (or «Part of #N»), that closed nothing while #N is still open,
  gets one line from `huddle land` and from `huddle queue` (the newest 20 merged per base): «PR #p merged and closed no Issue; #N is still open: if
  its work is done, close it (the Coach's session closes it with a comment); if not, say what is left». `--json` has them as
  `mergedWithoutClosing: [{ number, issues }]`. An Issue that has a PR/MR open for it, or is closed, is not reported.
- A PR that fixes only part of an Issue is linked with «Closes» to a smaller Issue, and the rest is written as a new Issue (the Coach's session reduces
  the Issue's text first); `/huddle-decide` and `/huddle-review` never advise «Refs #N» to keep an Issue open.
- No extra cost per PR/MR: the adapter operation `openReviewList()` reads the open PRs/MRs in one call (GitHub: `gh pr list --state open --json
  number,isDraft,title,body,headRefName,baseRefName,closingIssuesReferences`; GitLab: the list of open MRs the adapter already reads), and the
  merged ones are one list per base. An adapter without it, or a failed read, shows nothing (one line on stderr for `queue`).

**The skill `/huddle-watch [interval|off|status]`.** For the Coach only: it runs `huddle doctor` first and stops with a clear line
if the login is not `coach`.

1. **On** (no argument, or an interval such as `5m`; default 2 minutes, allowed 2 to 60). If this session already runs the watch's
   background wait, it is already on and no second one starts. **Check now (Issue #107):** the session runs the full `huddle labels` and
   then `huddle queue --json` once and handles what it lists (step 3 and 4); when nothing waits it says «Nothing is waiting for the Coach.», so the person sees that it ran. **Then it waits in the background (Issue #157).** Until 0.8.5 the watch was a recurring job
   (`CronCreate`): each tick woke the session for a Claude turn that re-read its context only to run `labels` and `queue`, and most ticks
   found nothing; the job also expired after 7 days. Now the session starts `huddle queue --wait <seconds> --seen <keys>` as a background
   command, the way a Player's session runs `huddle wait`. Each round, that Node loop reads the queue **first** and ends as soon as an
   item not in `--seen` waits, printing `{ "waiting": [...] }` with the new items; only a round where nothing new waits runs the full labels
   pass (quietly; Issue #120, §22: local and free, so the board is right every few minutes even for what nobody's session handled; a
   failure does not stop it). Found in staging on a real project: the labels pass took 4m46s and the queue 15 s, so running the labels
   first made every wake about five minutes late. The session handles
   them and starts the wait again. Keys: `<pr>@<head>` for a review that stopped (a new commit makes it new again), `#<issue>` for a
   decision or a triage already said, `step:#<issue>:<step>` for a step that waits for the person and was asked (Issue #537, below), and `draft:<pr>` for a hidden draft already told (Issue #539, below). Interval: default 120 seconds (Issue #243: each review round lost up to 5 minutes to the old default; the wait spends no Claude tokens, and the full labels pass still runs at most every 15 minutes), 120 to 3600. It refuses a login that is not `coach`. The API
   use per hour is the same as the old job at the same interval; the Claude tokens while nothing waits go to zero.
2. The first message says that **turning the watch on is the Coach's order to review and merge, as if they asked for each review**,
   that it uses no Claude tokens while nothing waits, and what stops it (`/huddle-watch off`, or closing Claude Code, because the wait
   lives only in the session; it needs the session open and the computer on). Nothing turns it on by itself.
3. **`review`:** `/huddle-review` on that PR with its usual rules: all good, approve and merge; changes needed, the «🔁 Changes
   requested» comment. Either way the item leaves the queue by itself. If the review **stops** (a failing test, a missing requirement, a
   merge the platform refuses, a missing permission) the watch says it once, with the reason, and does not try that PR with that `head`
   again; a new commit changes `head` and makes it a new item. The message names the PR and the reason once.
   **A red base does not stall reviews (Issue #290, asked on 2026-11-22 after four PRs sat «in review» for 27 failures that master already had).** When a run of the review fails (Issue #560, below, says when it runs one), the review runs the same suite (or the failing tests only) on the base branch in a fresh worktree and compares the failing test names with the base. A PR whose failures all also fail on the base adds no new failure: no new failure counts as passing, it is merged as usual, and the failures the base already has are written once as one follow-up Issue (an open one is reused). A baseline that cannot be compared (the base run cannot start, the failures differ between runs, or a test is flaky) is never a silent stop: the review comments «❓ Decision for the Coach:» on the Issue and runs `huddle labels --issue <n> --needs-decision`, and the watch reports it once.
4. **`decision` is asked at once; `triage` is only reported (Issue #321, asked by the Coach on 2026-11-24).** A technical `decision` is answered as `/huddle-decide` does. A product `decision` is asked right away with the question below (one question per waiting Issue, batched up to 4 per call; the options come from the Player's comment), then answered as `/huddle-decide` does. `triage` is never answered by the watch: one line per new item, once per Issue, offered as «triage now with /huddle-bug» or «later».
5. **Off:** `huddle queue --wait-off` leaves a stop mark for this repo (next to the update cache, never in the repo); the waiting loop finds
   it at its next round, clears it, prints `{ "stopped": true }` and ends, so off works even when the session lost the background command's
   ID (it also stops the command when it knows the ID). A new `--wait` clears an old mark. Nothing running: it says so. **Status:** whether
   this session runs the wait, its interval, and whether «always» is set.
   **Always (Issue #160, asked by the Coach on 2026-11-15).** With no Claude tokens while nothing waits, the only reason left to turn
   the watch on by hand each time is that it is the order to merge. `/huddle-watch always` gives that order once: `huddle queue --always`
   (Coach only) leaves a mark for this repo next to the update cache, on this machine only (never in the repo: no PR, nobody else
   affected), and turns the watch on. At each session start, when the login is `coach`, the chosen role is Coach or Both, and the mark is set, the hook adds one line
   («Huddle: the watch starts now, as you asked (/huddle-watch always). /huddle-watch off stops it.») and a context that tells Claude to
   start the watch before anything else, as `/huddle-watch` does; it replaces the start line's «act on nothing until asked», since that
   order was given, while the line about what waits still shows. A hook's context reaches Claude with the person's first message, so the
   watch starts then. `/huddle-watch off` (`--wait-off`) also clears the mark. A Player's login never starts it.
6. «Who does each step», and every command in the full `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle"` form.

**The start line (Issue #138).** With the watch off nothing told the Coach what waits. When the login is the `coach`, the
SessionStart hook (`huddle hook`) reads what waits with the same computation as `huddle queue` (`waitingItems` in `lib/cli/run.mjs`,
without the head commits), in parallel with its other reads and inside its time limit, and adds one visible line first, for example
«Huddle: 4 things wait for the Coach: PRs to review #51, #52; a decision on #47; a bug report to triage #53. Type
/huddle-review <pr>, or /huddle-watch to let this session check by itself.» (`MRs` and `!` on GitLab). Its `additionalContext` tells
Claude to say it first, in the person's language, and to review, merge, answer or triage nothing until the person asks, because turning
the watch on is the order to merge and that stays the Coach's explicit act. When a decision or a «🙋 Only you» step waits (also a step
alone, Issue #440), the context says instead to ask each of them in the same turn, with context, as `/huddle-pending` does, and no
longer says that the line «only informs»; with only reviews or triage waiting, the line only informs. Nothing waiting, a Player's
login, no login or a failed read: the hook adds nothing. The login is read once for this line and the update notice.

**What waiting costs.** A Player's waiting session (`huddle wait`) is a Node process on their computer that asks the platform every
two minutes with their own login: no Claude tokens and no CI minutes while it waits. Since Issue #157 `/huddle-watch` waits the same way
(`huddle queue --wait`): no Claude tokens while nothing waits; the session's model works only on what waits. The guides and the website
say both.

**Faster review rounds (Issue #244, decided 2026-11-21).** Each round used to run the whole suite twice (the Player before pushing, the Coach
again in a clean copy), about 8 minutes of tests for even a one-line change. Now, and never CI (its minutes end up paid, so no workflow is added
or widened, for this repo or a project's): the Coach reads the change first and decides about tests **only when it is about to approve**; when it
already has something to ask for, it asks without running the tests, since another round follows anyway. What it runs before the merge is the rule of
Issue #560, below. The Player runs the tests of the area it touches while it fixes and the full suite once,
right before pushing, after merging the base; the counts it reports are that last full run's.

**The review trusts the Player's test run (Issue #560, Coach decision, 2026-12-22).** This replaces the merge run of Issue #244 (the Coach ran the
full suite before every merge). In the 12 reviews that merged the 1.0.16 work the Coach's run gave the same result as the Player's every time, the
problems came out of reading the code and probing cases, and on a loaded machine the repeated run gave false failures.
**The record.** In the PR/MR text and in each «Ready for review again» comment, next to the counts and the command, the Player writes
`Tested head: <full sha>` (the pushed commit the full suite ran on) and `Tested base: <full sha>` (the base commit merged into it). A later commit with code or tests needs a new run.
**What the Coach runs.** The review reads the code and probes the doubtful cases with focused checks. (1) It trusts the record and repeats no suite when
the record's head is the PR/MR's head (or only docs changed since: no code and no test), the counts have no failure, and the base gained no change
since `Tested base` in the parts the PR/MR touches or depends on. (2) When the base did change those parts, it runs only the affected tests, on the
head merged with the current base, in a fresh worktree. (3) It runs the full suite, on the exact head it merges updated with the base, in a fresh worktree, when the record is
missing, does not match the head or reports a failure, or when it cannot tell which tests are affected. Issue #290 stays for every run the Coach does.
The Coach's own earlier run of the same PR/MR counts as a record too, with the head and the base it ran on (there, a failure the base already has is no new failure). Only the record of the PR/MR's author counts as the Player's.
The watch's recheck before each merge follows the same rule, so merging one PR/MR does not make the next one repeat its whole suite.
A rule about tests in the project's own `CLAUDE.md`, outside the Huddle block, wins over this one (for example «run every suite when the PR changes the database»).
**What the approval says.** Which case applied: the Player's run was trusted (with its sha), or what the Coach ran and its counts. It never presents the Player's counts as the Coach's own.
The clean check of `/huddle-release` is unchanged: the whole suite runs once on staging before production.
**Known limit.** A wrong report by a Player can be found as late as the clean check before the release, and a repo with no staging branch has no such check from Huddle.

**A new session after a closed chat or a restart (Issue #304).** The watch lives in a session, so closing the chat or turning the computer off leaves its files behind: an owner record, a heartbeat, wait markers. None of them blocks a new session. The owner record carries the `pid` of the loop and the time of the claim; a new `queue --wait` takes the watch over, with no question and no `--take-over`, when the owner is dead: its process is gone while it was running, or the machine started after its claim (`ctx.bootTime`, the time of the last boot: a restart also ends the session that held the watch to review, which the loop's pid cannot show). A live owner on this machine keeps the one watch; an owner that took a PR to review and whose machine did not restart still asks for `--take-over` (its session may be reviewing, and no process says otherwise). The session start (`hook`) removes the wait markers whose process is gone, whose last round is older than the last boot, or that are stale with no pid, so `huddle status` stops warning «run /huddle-play n» for an Issue with nothing to resume; a Coach request that waits is still offered by the same start, because it is read from the Issue, not from the marker. The first round of a new watch has lost its `--seen` keys: for reviews it rebuilds them from the platform: a PR/MR whose newest `Reviewed head: <sha>` line, in a comment by the Coach's login, is its current head (a short sha counts) is not told again, and one with a new push is. A decision or a triage that still waits is asked again: it still waits. A plain `queue` read is unchanged. Known limit: the boot time is `now - os.uptime()`; a machine whose uptime does not count sleep may read its boot as later than it was and treat sessions from before a long sleep as gone.

**A watch bound to a closed chat or an old plugin (Issue #438).** The owner check above reads only the pid, the boot and a fresh beat, and a delivery that fails forever still beats, so a Codex watch whose chat was deleted kept the one watch of the repo and woke nobody; a loop started before a plugin update also kept running the old code. Now the loop ends and frees the owner record in three cases, for the Coach's watch (`queue --wait --codex`) and the Player's (`next --wait --codex`): the delivery error says the thread is gone (`no rollout found`, `thread not found`, `invalid thread-store request`) or is the same twice in a row; or a newer plugin version is installed beside the running one (`ctx.latestInstalledVersion`: the sibling folders of the plugin cache, never a clone), checked before each round. It leaves `stopReason` (`chat-gone`, `old-version`, with both versions) in its beat, which `huddle status` and `huddle doctor` read as «stopped: its Codex chat is gone» or «stopped: a newer Huddle is installed (it ran A, installed is B)». The owner record carries `version`, shown for a running watch. A new session takes over with no question an owner whose beat shows a failed delivery (`could not queue the message into the Codex session`, newer than its last good beat), even when its pid lives (the evidence: a 1.0.6 loop kept a fresh beat for a gone thread); a live owner whose delivery works is still respected. **A session that was not reloaded (Issue #445).** The older-version exit is also the one a Claude Code session hits after `claude plugin update` without a reload: it still runs the old skills, so each watch it starts stops at once. The stop's output carries `message`, one line for the session: «Huddle <new> is installed; this session still runs <old>. Run /reload-plugins (Claude Code) or open a new Codex chat, then start the watch again.» `huddle-play` and `huddle-watch` say that line to the person once and do not start the watch again until the session was reloaded.

**Every decision for the person is a multiple choice (Issue #321, asked by the Coach on 2026-11-24).** The Players' «❓ Decision for the Coach» comments and the Coach session's own questions were read as paragraphs and got lost, so Players stayed stopped for days. Each skill that asks the Coach (`/huddle-decide`, `/huddle-watch`, `/huddle-review`, `/huddle-release`, `/huddle-test`) says the same rule. A decision for the person is asked with the `AskUserQuestion` tool: up to 4 related questions in one call, each with 2 to 4 concrete options (a label plus its trade-off in one line), the recommended one first and marked «(Recommended)», never a yes/no wrapped in prose; the automatic «Other» stays. In OpenAI Codex the session uses Codex's own structured-question tool (`request_user_input`, with options and an «Other» answer) when it has it (it may exist only in Plan mode, so the tool list is checked at run time); with no such tool it writes the same question as a numbered list, the recommended option first, ending with «Other: tell me what you prefer» and the Issue numbers. `/huddle-decide` turns the newest «❓ Decision for the Coach:» comment into that question, keeping the Player's option letters or numbers in the labels. A question is never lost in either tool: a pending decision stays visible in `huddle queue` and in the «Stalled» block of `huddle next` (Issue #302) until answered, a Coach session that starts or wakes with decisions waiting asks them again once per session before anything else, and a message that asked and got no answer ends with «Pending decisions: #n, #m». A technical or process choice with a clear best answer is still taken by the Coach's session and said in one line; only how a real question to the person is shown changes.

**Not here:** triaging bugs on its own, desktop or phone notifications, a cloud routine that runs with the
computer off, starting the watch when a session opens, a cheaper model for the reviews (the review and the merge are the steps that need
the most judgment).

**A decision that waits too long is due (Issue #528).** Seen on SocialCortex #986 on 2026-12-13: a Player stopped with a product question at 01:17, nobody answered for 8 hours 14 minutes, and the Issue that depended on it waited too. `decision_timeout_minutes` in `huddle.json` (optional integer, at least 1, no default: absent means a decision is never due) sets how long a waiting decision may wait. Once it has waited that many minutes since the Player's «Decision for the Coach» comment, `huddle queue --json` adds `due: true` and `askedAt` (that comment's time) to it, and `huddle queue` marks the line «DUE». The Coach's watch (`queue --wait`) then wakes once more, even for a decision it told before, under the key `#<issue>:due` (an Issue's key stays `#<issue>` until it is due); a watch started with that key in `--seen` stays quiet. **The Coach's session answers a due product decision (Issue #529).** When `decision_timeout_minutes` is set in `huddle.json` and `huddle queue --json` shows `due: true` on a decision about what users see or do (a screen, a flow, a text, a feature's behaviour or scope, the order of work), the Coach's session answers it with the Player's recommended option, without asking: it writes on the Issue «Decided after N minutes without an answer: <option> (the recommended one)» (N the minutes waited), says the same in one line in the chat and as that comment on the Issue, and answers as `/huddle-decide` does (post the answer, then `huddle labels`). The Coach can change it later with a new decision. `due` and `askedAt` come from the time of the Player's «❓ Decision for the Coach:» comment, not from `huddle asked`; a decision with no «❓ Decision for the Coach:» comment has no asked time and is never due: the session asks it as today. If the Player's «❓ Decision for the Coach:» comment names no recommended option, it is never answered this way and is asked as today. A decision about money, accounts or secrets, security or privacy, deleting work or data, or production is never answered this way, whatever the setting: it stays asked until the person answers. This overrides «elapsed time never counts as approval» only for this setting. When the setting is absent, nothing changes.

**No new review on an almost full disk (Issue #570).** With less than 5 GB free (§24, «A computer in trouble»), `huddle queue` says so with the reason, `queue --json` has it in `computer` and marks each review that waits with `disk: true` (not one named with `--reviewing`: it runs), and `queue --wait` tells no review to start. Decisions, steps, triage, drafts and the automatic «update the branch» answer go on. The held reviews are kept like those held by a decision (`.held`, next to the heartbeat, so a restarted wait keeps them) and are told once when the disk has room or after `huddle limit --anyway`, also when their key was in `--seen`: the session may have been told of one and not have started it. One that the Coach already reviewed at that head is not told again. **The stop itself is told once:** when the disk begins to hold a review the wait wakes the Coach's session, also when nothing else waits, with `computer` and its `why` (the free space, what to do, `huddle limit --anyway`) and `waiting` empty; in Codex the queued message says it in words, after «the board changed» like every other message of the watch (Issue #572). The record is `.disk`, next to the heartbeat, and not a `--seen` key, so neither the next rounds nor a wait that starts again repeat it, and another held review is the same stop. The stop ends with clear room (10 GB free, or an hour in which the disk holds nothing: §24, it lets go at 6 GB), so free space that goes back and forth around 5 GB is one stop, and when `--anyway` lets work start: a stop after that is a new one and is told (`stopStillTold`). With no review held, or while `--anyway` runs, nothing is told. A record that cannot be written on a full disk never keeps the stop from being told.

**A step that waits for the person stays in front of them (Issue #340).** `huddle queue` adds a block «Steps only you can do» (and the key `steps` in `--json`, left out when none waits): one line «waits for you: step i of n of #N: <action>» for each open Issue of the Coach's login that has a step pending (the order of `huddle steps`), with «(asked <n> times, last at <time>)» and «holds #a, #b». The Stalled block of `huddle next` (Issue #302) puts the same words before any other reason of that Issue, also a paused one, and `huddle queue` and `huddle steps` keep the line in the shared folder so `huddle status` repeats it («waits for you: …») for an hour with no network call. The ask uses the record of Issue #335: `huddle asked <n>` accepts an Issue that has a step pending as well as a waiting decision (the record of one is not dropped by asking the other), so the Coach's session and the watch ask the current step again once per turn and per wake, with «asked at <time>, still waiting», until it is closed. **Only the dependent work is held:** the Issue that waits for the step and what depends on it by «Depends on» or shares an allowed file with it (`CHANGELOG.md` alone is no share, as for decisions) do not go on, and a review of that work shows `heldBy` with `heldFor: "step"` («held: waits for the step on #N»); reviews and merges of independent work go on.

**The watch wakes for a step that starts waiting (Issue #537).** Seen on SocialCortex #1098 on 2026-12-17: a Codex Player posted 6 steps for the person at 03:10 and stopped; `huddle queue --json` listed them under `steps`, never asked, for more than 12 hours, because the Coach's watch woke only for reviews, decisions and triage. Each round of `queue --wait` now also reads the steps that wait (the same list as the `steps` key of `queue --json`) and compares each as an item `{ "waits": "step", "issue", "step", "of", "do", … }` under the key `step:#<issue>:<step>`: the Issue and its current step. A new list wakes the watch once; a watch started with that key in `--seen` stays quiet; when the step is closed and the next one waits, the key changes and it wakes once more. Once a step no longer waits, the wait drops its key from both its `--seen` keys and the delivered keys (the review, decision, due and triage keys are kept as before), so a later list on the same Issue that reaches that step number wakes it again. The review, decision and triage keys are unchanged. The Codex watch queues the same keys in its wake message. On a wake, the session asks the step as `/huddle-steps` does and adds its key to `--seen`; a step that still waits is asked again at the next wake from `queue --json`, as before. Known limit: a new list that replaces one whose same step number still waits keeps the same key, so it is asked at the next wake rather than at once.

**A Player's finished work is never hidden as a draft (Issue #539).** Seen on SocialCortex on 2026-12-17: a Codex Player opened the PRs of #1101 and #1103 as drafts with the work finished, and those of #1098 and #1104 as drafts while the person had to judge videos. All four stayed `in progress`, none was in the Coach's queue (`openReviews` leaves drafts out, so `review` never sees them), and the Player told the person two were «pending review». The rule: a Player opens its PR/MR **ready for review** when the work is done; a draft is only for the stop for a dependency (§24, Issue #298); when the person must judge or try something first, the Player posts steps (`huddle steps <n> --post`, §13), which the watch (Issue #537) and the board (`waits for you`, Issue #538) show, and never keeps a draft for it. A draft that breaks the rule is no longer invisible: an open Issue labelled `in progress` (renames read) with a «Depends on» section, whose PR/MR is an open draft and none of whose PRs/MRs is open and ready, that waits for no open dependency (the parking of Issue #291, which stays as it was), no decision, no steps (`readSteps` has no open step) and no pause, is a **hidden draft**. `huddle next` lists it to the Player under «Drafts the Coach does not see» (`drafts: [{ issue, title, pr, why }]` in `--json`, from what `nextPlan` already read: the open list is read only when an Issue could have one), and `huddle queue` lists it for the Coach in a block «Drafts of work in progress (not in review)» and under the key `drafts` of `--json` (left out when none, like `steps`). Both give the same reason: «#N: its PR #P is a draft: mark it ready for review, or post steps if the person must act» («MR !P» on GitLab). Each round of `queue --wait` reads them too, as items `{ "waits": "draft", "issue", "title", "pr", "why" }` under the key `draft:<pr>`, only when the open list holds a draft: a hidden draft wakes the watch once, and its key leaves `--seen` once it is no longer hidden (marked ready, or parked), so a PR/MR turned back into a draft is told again. The watch tells it in one line and never marks it ready itself: that is the Player's work. The Player's status answer names a draft as a draft, never as «pending review».

**Assignment and the watch (Issue #436).** The watch never needs to be turned off to control which areas get work: `assign_areas` in `huddle.json` limits the assignment of its labels pass (§22) while it keeps handling decisions, reviews and steps in every area.

**Resuming the watch after the usage limit resets (Issue #453, §26).** When the creator's Claude Code usage limit runs out at night, a session stays paused and its watch goes stale until someone types. In Claude Code, a Coach or Both session that runs the watch therefore keeps one one-shot resume: `huddle resume --json` says what to do, the session creates the job with the session cron tool (`CronCreate`, not recurring) for reset + 1 minute and records it with `huddle resume --scheduled <job id>`. When the job fires the session types `/huddle-watch`: it restarts the watch and, as «Every Coach turn» says, asks what waits. The resume never chooses a role: a session with no role schedules nothing. The session never sees the status line itself: it reads the reset time that the opt-in status line recorded, with `huddle resume --json` (Issue #455, §26).

## 20. The version notice inside the skills: `huddle notice`

Asked on 2026-11-11 (Issue #91). The SessionStart hook's «newer Huddle» notice (§17's update cache, Issue #65) is shown at most once every
24 hours per machine, and only where the client shows the hook's message. A terminal session can use up the day's notice, and a VS Code
session then shows nothing. A skill runs in the chat, so what it says is seen in every client.

**`huddle notice [--json]`.** Read-only, and it needs no login. It uses the same release lookup as the hook (`latestRelease`: cached for a
day, 3 seconds at most; since Issue #136 a cached answer lower than the installed version is stale and looked up again, and the
`version` line of `huddle doctor`, run on purpose, looks up first with `{ fresh: true }` and falls back to the cache) and the same text (`noticeText`, with the Coach's extra line when `isManager()` says so, as the hook asks it:
only when there is something to show; with no `huddle.json` or no login nobody is the Coach). It prints the text when a newer
release exists **and** the skills have not shown it in the last 24 hours; otherwise it prints nothing. It keeps its own timestamp,
`skillShownAt`, in the same cache file: it never reads or writes the hook's `shownAt`, and the hook never reads `skillShownAt`, so the two
cannot use each other's day. The pure function is `skillNotice(ctx, isManager)` in `lib/core/update.mjs`. It always exits 0 (offline, an
unreadable version or a lookup that fails print nothing); 2 on a bad flag. `--json` prints
`{ "show": true|false, "installed": "...", "latest": "...", "text": "..." }`; `latest` and `text` are `null` when `show` is false and
nothing newer exists. When a newer release exists but was already shown today, `show` is false, `latest` is that release and `text` is
`null`. The only file it writes is the update cache.

**The skills.** `/huddle-play` and `/huddle-update` begin with `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" notice` (the full
form). When it prints text, the session says it to the person, in their language, as the first thing in its answer, and then goes on with
the task: the notice never stops the work and never asks anything. When it prints nothing, the session says nothing about versions.

**The update steps (checked 2026-11-11).** `claude plugin update --help` has `-s, --scope <scope>` (`user`, `project`, `local`, `managed`;
default: auto-detect), and `claude plugin list` shows one `huddle@huddle` entry per scope, each with its own version (a machine can
hold a user install and several project installs at once, on different versions). `/huddle-setup` installs Huddle **per project** (the
marketplace and `enabledPlugins` in the project's `.claude/settings.json`), so the update names that scope: `updateSteps` and the
`version` line of `huddle doctor` say `claude plugin update huddle@huddle --scope project`, run inside the project. Since Issue #143 they
name the scope Huddle is really installed in: `installScope(ctx)` in `lib/core/update.mjs` reads Claude Code's
`<CLAUDE_CONFIG_DIR or ~/.claude>/plugins/installed_plugins.json` (`ctx.installedPluginsPath`), a local file read once. A `project` entry
for the repo root (compared without case and with either slash) keeps `--scope project`; otherwise a `user` entry gives `--scope user`
(«Huddle is installed for your user on this machine»); no file, an unreadable one or no Huddle entry falls back to `--scope project`.
`claude plugin marketplace update` has no scope. The team guide says: update inside each project where Huddle is used, open a new
session, and that a project can be on an older version than another.

**A `huddle.json` from a newer Huddle (Issue #325).** Sessions load the plugin when they start, so a session can run an older Huddle than the one
that last set the repo up, and the repo's `huddle.json` may hold a key that Huddle does not know (seen on 2026-11-24: a 0.9.5 session against a 1.0.3
file with `"language"`: every command failed). `loadConfig` takes the running version (`installedVersion(ctx)`, the `version` of the plugin's
`plugin.json`) and keeps the strictness for typos: an unknown key is an error, with the same text as always, **unless** the file's `setup_version`
is newer than the installed version. Both must be strictly `major.minor.patch`: a missing, odd or unreadable version (either one) is never
newer. A newer file with unknown keys and no other error loads without them (a nested one, `labels.nope`, is named by its path), the config carries
`newer: { setupVersion, installed, keys }`, and every command says one line on **stderr**, once per run, never in `--json` output and never from the
hook: «huddle.json was written by Huddle <setup_version> and this session runs <installed>: it ignores <keys>. Reload the plugin (/reload-plugins, or
open a new session) to use the new version.» Every other error (a known key with a wrong type or value, a missing required key) stays an error even
when the file is newer. `huddle doctor` does not repeat the line: its `setup` line is a warning that names both versions and the action («this
session runs 0.9.5 but the repo is set up for 1.0.3: reload the plugin»); `setupStatus` has the state `newer` for it, also when no key is unknown.
The `setup` line with equal versions («the version is the same (X), but these files differ from what this Huddle writes: …; run /huddle-update to
refresh them») says its real reason: a question is pending only when it is newer than `setup_version`, so with equal versions the only way into
the `needs` state is `changed`, the files that `setup` would rewrite (the `CLAUDE.md` block, a template); a pending question is
named too if one ever is.

**Not here:** the hook's own notice (unchanged), a skill that runs the update by itself, a `doctor` line about several installations, and
finding out why the hook's notice does not show in VS Code.

## 21. A staging branch: first staging, then production

Asked by the Coach on 2026-11-13 (Issue #109, the first of four). Some teams test every change in a staging (or QA)
branch before it reaches the default branch. Huddle learns that flow in four Issues that go out together in one release
(0.8.0), because the first alone would ask a question that nothing uses yet.

**The flow, in short** (read this before H47 to H49):

1. `huddle.json` names the branch: `staging_branch`. With it set, an Issue's PR/MR targets the staging branch, not the default one.
2. An Issue is **done** when its PR/MR is merged into staging. `huddle land` closes it (the «Closes #N» link only fires on the
   default branch, so Huddle closes the Issue itself).
3. A **«tested in staging» marker** says that what is in staging was tried. It is required before the Coach releases staging
   to the default branch with `/huddle-release`.
4. With `staging_branch` unset (absent or `""`), every behaviour stays exactly as it is today.

**What each Issue builds.**

| Issue | Builds | State |
|---|---|---|
| H46 (#109) | The key `staging_branch`: stored, validated, asked by `/huddle-setup` and `/huddle-update`. Nothing reads it for behaviour. | done |
| H47 (#111) | The adapters understand staging: they read the Issue link from the PR/MR body, give the «merged into staging» evidence, `branchExists`, and the `doctor` check. | done |
| H48 (#114) | The flow: branches start from staging, PRs target it, `huddle land` closes the Issue when its PR is merged there, the labels job warns about one that is still open, `huddle clean` judges by staging. | done |
| H49 (#115) | The «tested in staging» marker, `huddle tested`, `huddle release`, the gate and `/huddle-release`. | done |

**The key (H46).** `staging_branch` is an optional string in `huddle.json` and `huddle.schema.json`.

- Absent or `""` means no staging branch. `""` is how «none» is written as an answer (like `host`), so it passes the schema.
- `loadConfig` returns it normalised: `staging_branch: ''` when absent or empty, otherwise the name.
- It must differ from `default_branch`: `huddle.json: "staging_branch" must not be the same as "default_branch"`.
- It must be a plain branch name: no spaces, no leading `-` (it will be passed on the command line as `--base`), no `..`, not
  ending in `/` or `.lock`. The error names the field.

**Asked.** `/huddle-setup` asks, after the default branch: «Does the project have a staging (or QA) branch where changes are
tested before they go to <default branch>? Give its name, or none.» (`--staging-branch`; `none` is written as `""`). Running setup
again keeps an answer already given. `/huddle-update` asks it of a repo that has no `staging_branch` key (§17: id
`staging-branch`, `since: 0.8.0`, default `""`); a repo that answers «none» gets `"staging_branch": ""`, so it is not asked again.

**Not in H46:** any use of the key, the `doctor` checks, the PR templates, a label, a new skill. The question is registered with
`since: '0.8.0'`; if H46 had to go out alone, it would stay out of `QUESTIONS` until the release.

**How the link is read (H47, #111).** GitHub and GitLab link a PR/MR to an Issue, and close it, only when it targets the **default**
branch. A PR into staging gets no link at all (GitHub: «the keywords are ignored, no links are created»), so with `staging_branch`
set the adapters read the link themselves. Without it, nothing changes: the same calls, the same results.

- **`closesIn(text, project)`** (`lib/core/closes.mjs`, pure). The Issue numbers a PR/MR body closes with the platform keywords
  (`close`, `closes`, `closed`, `fix`, `fixes`, `fixed`, `resolve`, `resolves`, `resolved`, any case) followed by `#N`, or
  `owner/repo#N` when that is this project. A bare `#N` is a mention, not a link. Anything inside an HTML comment, a fenced code
  block or inline code is ignored (the templates carry `Closes #N` hints there). No duplicates, ascending.
- **«Merged».** `merged = closed AND (today's rule OR a merged PR/MR whose base is staging_branch and whose body closes #N)`. It is a
  union, so existing projects and hotfixes straight into the default branch keep working. An Issue closed by hand with no such PR is
  not merged.
- **GitHub.** `issueState` and `listMilestones` add a second, aliased timeline (`CROSS_REFERENCED_EVENT`) to the query they already
  send and apply the rule exactly per Issue (a further page is read when an Issue is mentioned by more than 100 PRs). `reviews` and
  `reviewsClosing` add the open PRs into staging whose body closes the Issue: one `gh pr list --base <staging> --state open` per
  run, not per Issue. `issueForBranch` reads the body of the open PR of that branch when its base is staging.
- **GitLab.** `GET /issues/:iid/related_merge_requests` replaces `closed_by`: it lists the MRs that mention the Issue with their
  target branch, description and state. One is kept when its target is staging or the default branch and its description closes the
  Issue. The cost is the same (one call per Issue, through the same `memo` between `beginRun()` and `endRun()`). `issueForBranch`
  reads the description of an MR into staging instead of `closes_issues`.
- **`branchExists(name)`** (new operation): whether the remote has the branch. Only «not found» is `false`; any other failure is thrown.
- **`huddle doctor`**, with `staging_branch` set, adds one line: ✔ «branch X exists on the remote», or ✖ with the fix (create it, or
  run `/huddle-update` to change the answer). A failed lookup (offline) is a ⚠. Unset, the doctor prints what it always printed.

**The flow (H48, #114).** With `staging_branch` set, an Issue's work goes **into staging**, and the Issue is **done when its PR/MR is merged there**.
Unset, nothing below applies and every command, text and call stays as it was.

- **Where branches start and where PRs go.** The Issue's branch starts from the up-to-date staging branch and its PR/MR is opened **against** it,
  with `Closes #N` in the body (`/huddle-play`). `/huddle-issue` writes «from an up-to-date <staging> (the default branch when there is no staging)».
  `/huddle-review` refuses to merge an Issue PR whose base is not staging: it asks for it to be retargeted.
- **Two adapter operations** (both platforms, §7). `reviewInfo(n) -> { number, merged, base, body }` (GitHub `gh pr view <n> --json number,state,baseRefName,body,mergedAt`;
  GitLab the MR: `state`, `target_branch`, `description`; an unknown number carries the `notFound` flag of #99). `mergedReviews(base, { limit }) ->
  [{ number, base, body, mergedAt }]`: the merged PRs/MRs into `base`, newest merge first, at most `limit` (default 50); the warning below uses it, and so will H49's release list.
- **`huddle land <pr> [--check]`.** Coach only (`adapter.me()` is `coach`; otherwise «only the Coach lands a PR», exit 1). With no
  `staging_branch`: «no staging branch is set: nothing to land», exit 1. `--check` changes nothing: it prints `ok: PR #<pr> (base <staging>) closes #<n>, #<m>`
  or the first problem and exits 1 (the PR does not target staging, its body has no closing keyword, or an Issue it names is not an Issue); a PR still open is fine
  for `--check`. Without `--check` the PR must be **merged** and its base must be staging, else it refuses with the reason. Then, for each Issue `closesIn(body)`
  names: if it is open, `closeIssue(n, { reason: 'completed' })` and «closed #<n>»; if it is closed, «#<n> was already closed». So it is idempotent, never
  reopens, and never touches an Issue the PR does not name. All the Issues are looked up before the first is closed. Exit 0 when it ran, 1 on a refusal or a
  platform error (one line), 2 on a bad argument. `/huddle-review` runs `land <pr> --check` before the merge and `land <pr>` right after it, then the labels pass.
- **The labels job warns, it does not close.** In the full `huddle labels` run, for each open Issue that a PR from `mergedReviews(staging)` closes, one line:
  `warning: #<n> is open but PR #<p>, merged into <staging>, closes it: run huddle land <p>, or it was reopened on purpose`. It never closes an Issue by itself,
  so an Issue reopened after a failed test in staging stays open.
- **`huddle clean`.** Its base for «merged into» is `origin/<staging_branch>` (§16), so the worktree of an Issue merged into staging is cleaned.
- **Meta PRs** (setup, update, team) keep targeting the default branch: they change the repo's Huddle files, not an Issue's work, and have no Issue to land.

**Not in H48:** the «tested in staging» marker, `/huddle-release`, the release PR from staging to the default branch and the back-merge of a hotfix (H49), and the
real-platform checks above.

**The marker and the release (H49, #115).** With `staging_branch` set, nothing reaches the default branch (production) until the Coach has seen that **every
Issue in staging was tested there**. Unset, the commands say «no staging branch is set» and nothing else changes.

- **The marker.** The evidence is a **comment**, `✅ Tested in staging`; the label `tested in staging` is only its visible projection. A comment counts only when its author is
  `coach` or a login in `testers` (a new optional list in `huddle.json` and its schema, empty by default); a Player's comment never counts. `huddle tested <issue>`
  (Coach only) posts the comment and adds the label. It refuses with «no staging branch is set», a caller who is not the `coach`, an Issue that is **open**
  (it has not landed, §21 H48), and an Issue that no PR merged into staging closes. A `testers` login may write the same comment by hand in the web page.
- **The label** is a separate constant (`TESTED_LABEL`, like `DESIGN_LABEL`), **not** one of the status `LABELS`, so `closedCleanup` leaves it on the closed Issues it lives on. It is not
  renamable. `ensureLabels` creates it only with staging set. The labels job removes it from any **open** Issue (reopened means not tested) and `huddle land` removes it from every
  Issue it lands.
- **Validity.** An Issue is tested iff a valid comment is **newer than the `mergedAt` of the latest merged staging PR that closes it**. A fix after the test (reopen, new PR, land)
  invalidates it by itself, even if the label was left on: **the gate reads dates, never the label**. A fix under another Issue (a Bug) is its own Issue and needs its own marker;
  Huddle does not try to attribute by files.
- **What is in staging and not yet released** is computed, never stored: the merged PRs into staging (`mergedReviews(staging, { limit })`, which now carries `mergeSha`, GitHub
  `mergeCommit.oid`, GitLab `merge_commit_sha`) whose merge commit is **not an ancestor** of `origin/<default_branch>` (`git merge-base --is-ancestor`, as `huddle clean`
  does), and the Issues they close (`closesIn`). This needs the release PR to be a **merge commit**, never squash or rebase; Huddle already merges with `--merge`.
- **`huddle release [--json]`** (read-only) lists the staged Issues as `{ issue, pr, tested, by, at }`, the untested ones, and **two warnings** when they apply:
  (1) `stray-commits`: staging received commits that belong to no listed Issue after the newest test (the first-parent history of staging that the default branch lacks; a hotfix or
  a back-merge), so the Coach must confirm them; (2) `default-ahead`: the default branch has commits that are not merges and that staging lacks (a hotfix went straight to
  production), so a **back-merge** PR from the default branch into staging must be merged first. Merge commits are not counted for (2), because the release PR itself leaves one on
  the default branch. Exit 0 when it ran, 1 on a platform error, 2 on a bad argument.
- **`huddle release open`** (Coach only; new adapter operation `openReview({ base, head, title, body }) -> { number, url }` on both platforms) opens the PR/MR from staging into
  the default branch. It **refuses** while any staged Issue is untested (naming them), while the default branch is ahead of staging, and when nothing is staged.
  `--untested <n> --reason "<why>"` lets one named Issue through (repeat the pair for more); a reason is required, it is written in the PR body one line per Issue, and it may not hold
  a closing keyword. The body lists the Issues as plain `#N` with **no closing keyword**, so nothing is closed twice. There is no «leave an Issue out» in this version: it needs a
  revert in staging, conflicts when other Issues depend on it, and is a separate decision.
- **`/huddle-release`** (Coach only; `huddle doctor` first). In order: `huddle release --json` (and the back-merge first when the default branch is ahead); for each untested
  Issue, ask whether it was tested and run `huddle tested <n>` only on a yes; the project's **clean check** on staging (the one the project documents in its `CLAUDE.md`: a fresh
  worktree of `origin/<staging>`, a clean install, its test command; when none is documented it asks and never invents one; a failing suite stops the release); show the list and
  wait for the OK; `huddle release open`; read the cloud checks of the release PR/MR (next point); merge with a merge commit only when the Coach says so in the same chat.
- **The cloud checks before the merge (Issue #599).** The clean check runs on the Coach's computer only, and Huddle's own cloud tests failed on Windows in every release since at least 2026-12-07 with nobody told. So, after
  `huddle release open` and before the question to merge, the session waits for the checks of the release PR/MR and reads them. When one failed or was cancelled, it compares it with the last release merged into the
  default branch and puts in the question which failures are new, and whether each is a fault of the product or only of the test, with the evidence; what it cannot tell or read, it says. A new failure, or one that may
  be a fault of the product, makes «fix it first» the recommended option. The merge is still the Coach's word: a red check informs it and does not lock it. A project with no cloud checks sees no difference. It is a step
  of the skill, not of `huddle release`. In this repo the `test` workflow also runs on the PRs into staging, so a failure on Windows or Linux is seen before an Issue is merged.
- **Production and publication.** After the merge, confirm what reached the default branch. For a separately versioned package or plugin,
  compare the production changes with the current published version using the release record, tag or commit, and version files. If the
  published version omits those changes, report both states and ask whether to prepare the next version and its release or defer. Approval
  to prepare leaves the publication approvals, smoke-test requirements, Coach role, and platform permissions in place.
- **`/huddle-test`** (`$huddle-test` in Codex; Coach only; `huddle doctor` first). A guided test of staging: it takes the staged Issues with `tested: false` from `huddle release --json`, orders them (what other Issues depend on first, then what a person sees or touches, then what needs another tool or device, docs- and tests-only last) with a reason each, and walks the Coach through them one at a time with numbered steps in the §13 form, built from the Issue's optional «How to test in staging» section, else its Goal, «Tests that must pass» and the merged PR (it never invents a behaviour). The session runs the steps it can; only a person's eyes, a second account or another device go to the Coach as «🙋 Only you». It runs `huddle tested <n>` only on a «passed» from the Coach in the same chat; «failed» offers `/huddle-bug` or a reopen and does not mark; «skip» and «stop» are allowed. `/huddle-release` points to it.
- **`/huddle-steps`** (`$huddle-steps` in Codex; Coach only; `huddle doctor` first). The same guided way as `/huddle-test` for every step that is the person's (§13, Issue #340): one Issue and one step at a time, asked as a multiple choice, recorded with `huddle steps`, kept in front of the person until it is closed (§19), with the dependent work held and the rest going on.
- **Branch protection.** A staging branch should have branch protection on the platform: nothing technical in Huddle stops a Player from merging into it. The label is cosmetic by
  design; the gate trusts only the comments by authorised authors.

**Not in H49:** «leave an Issue out» of a release (a guided revert), a PR check as a second form of the marker, the release notes and the tag (the Coach makes them as in
`/huddle-review`), and the real-platform checks of H47's open points (on a throwaway repo, before the release of the four). What the tests cannot confirm here either:
that `gh` and `glab` accept `POST pulls` and `POST merge_requests` with these fields, that `mergeCommit` is filled for a PR merged with `--merge`, and that `merge_commit_sha` is
filled on GitLab for a merged MR.

**What the tests cannot confirm** (no real platform in them; the Coach checks it on a throwaway repo with a staging branch
before the release): that GitHub creates a `CROSS_REFERENCED_EVENT` for a PR into a non-default base; that GitLab's
`related_merge_requests` lists an MR into a non-default branch and needs the «Closes #N» in the description; a self-managed GitLab with
a custom closing pattern; the size of the milestones query with the PR bodies.

**CHANGELOG merges as a union (Issue #448).** Every Issue adds a line under `## [Unreleased]`, so two PRs that land on
staging close together used to conflict on `CHANGELOG.md` and cost a «merge staging» round. `.gitattributes` sets
`CHANGELOG.md merge=union`: git keeps the lines of both sides and never reports a conflict there. The union merge keeps
every entry but does not judge them, so a duplicate or misplaced line (an entry under the wrong heading) is still checked
in review.

## 22. The labels of one Issue: `huddle labels --issue <n>`

The full `huddle labels` reads the whole repo: every open Issue, their dependencies, the comments of each managed Issue and the list
of closed Issues. Run by a cloud job on every Issue, PR and comment event, that costs more included minutes than a small private repo
has, and when the minutes run out nobody's labels are updated. `huddle labels --issue <n> [--dry-run]` is the same job narrowed to
one Issue, so the session that moves an Issue (start, PR opened, stopped for a decision, merged) can keep the board right by itself,
with no cloud run for each event. The skills call it (Issue #120, H51, «who runs it and when» below); the labels job template that
makes the cloud job a cheap safety net is H52.

**`n` must be a positive integer.** `--issue` with no value, a non-number or `0` prints the usage and exits 2. Without `--issue`
nothing changes: the full run reads and does what it always did.

**The scope.** What the run reads and changes:

- `n` is **open**: `n` alone. It never assigns, and the «Huddle progress» Issue is not touched.
- `n` is **closed**: the open Issues that list `#n` under «Depends on» (found in the list of open Issues the full run already reads),
  plus `n` itself for its own cleanup. It assigns what comes out `ready`, and rewrites the progress Issue (a merge moves the
  percentages).
- `n` is **not an Issue** (a PR/MR number, a typo, a deleted Issue): one line on stderr, exit 1, nothing changed.
- `n` is open and has **no «Depends on»** section (not managed by Huddle): one line, nothing changed, exit 0.

**What it does for the Issues in scope, with the code of the full run** (restricted, not copied): reads the state of their
dependencies and nothing else; reads where the Coach's requests stand (comments and commits of the scope only); sets the status
labels and the two request labels with the same rules; when `n` is closed, takes its stale Huddle labels off. For that cleanup the
adapter has one more operation, `issueLabels(n)`, which reads the labels of one Issue in any state, so the list of closed Issues is
not read. The Issues are found with the same «Depends on» parser.

**The model labels (Issue #466).** An Issue can only be built with some AI models. It says which under `## Required model`: one `- <model name>` per
line, several lines meaning any one of them is fine, and `- None`, an empty section or no section meaning any model will do. Every pass (full or
scoped) gives an open, managed Issue one label `model: <name>` per line and takes off every `model: …` label that no line asks for, so the board shows
which model to select and a hand edit does not last. The `model: ` prefix identifies these labels, never a fixed list, so a new model needs no code
change; the rule is pure (`lib/core/models.mjs`). Only `model: …` labels change: the status labels, `design`, `bug` and custom labels stay as they are, and a
closed Issue is not visited. A missing label is created like the status labels (a fixed neutral colour, the same on GitHub and GitLab). A line of this section or of «Required harness» whose label would have a comma, a double quote or more than 50 characters gets no label: the pass prints one line per Issue with the text it skipped and goes on (Issue #488). `huddle next`
says «needs model: A | B» after an Issue that has them (and lists them as `models` in `--json`). The Task and Design templates of both platforms carry the optional section (`- None` by default) and `/huddle-issue` asks «Does this Issue need a specific AI model?» and writes the answer there (Issue #467). `/huddle-play` stops on a model mismatch, when it starts or resumes an Issue (Issue #468); the `resume` entries of `--json` list `models` too (Issue #491).

**The harness labels (Issue #484).** Some Issues can only be built with a certain coding harness (for example Claude Code or Codex). The Issue says which
under `## Required harness`: one `- <harness name>` per line, several lines meaning any one of them is fine, and `- None`, an empty section or no section
meaning any harness will do. Every pass (full or scoped) gives an open, managed Issue one label `harness: <name>` per line and takes off every
`harness: …` label that no line asks for, so the board shows where to open the work and a hand edit does not last. The `harness: ` prefix identifies these labels,
never a fixed list; the rule is pure (`lib/core/harness.mjs`). Names that differ only in case are one harness, because GitHub label names
ignore case. Only `harness: …` labels change: every other label, `model: …` included, stays as it is, and a closed Issue is not visited. A missing label
is created like a model label (the same neutral colour). `huddle next` says «needs harness: A | B» after an Issue that has them, next to «needs model: …»
when it has both (and lists them as `harnesses` in `--json`). The Task and Design templates of both platforms carry the optional section (`- None` by default) and `/huddle-issue` asks «Does this Issue need a specific harness (Claude Code or Codex)?» and writes the answer there (Issue #485). `/huddle-play` stops on a harness mismatch, when it starts or resumes an Issue (Issue #486); the `resume` entries of `--json` list `harnesses` too (Issue #491). The Coach decided on 2026-12-08 that whoever requires a model also states the harness, so `/huddle-issue` and the templates never ask for a model without at least one harness, and Huddle does not guess it from the model's name (Issue #504).

**Only the Coach assigns.** With `n` closed, the run assigns a `ready`, unassigned Issue of the scope by the same rule as
today (fewest open Issues, the cap `max_open_per_person`) only when the login of the caller (`adapter.me()`) is `coach` in
`huddle.json`. For anyone else it prints «assignment skipped: only the Coach assigns» and goes on with the labels.

**Only the chosen areas (Issue #436).** With `assign_areas` in `huddle.json`, the assignment step (the full pass, so also the watch's round and the
session start's) skips the ready Issues whose milestone is not in the list (case ignored; `no area` stands for no milestone) and prints once
«not assigned (outside assign_areas): #a, #b». They stay `ready` and unassigned. `labels --no-assign` and `labels --issue` are as before, and
nothing else changes: review, decisions, steps and labels still cover every area. `huddle doctor` says «assign: only Content» (or «every area»),
and `huddle status` shows it when set. The Coach changes it through a PR (`/huddle-areas`).

**Scope.** A scoped pass reads and changes only Issues in scope. The full pass reconciles repo label definitions, and `huddle doctor`
reports missing ones. When a scoped pass needs to apply `paused` or `waits for you` (or its renamed name), it creates that label first if it is missing:
a repo set up before the label existed does not have it, and adding a missing label fails (Issue #553). With `--dry-run` it prints
what it would do and changes nothing. It prints the lines the full run prints for what it changes, then `N label change(s).` Exit 0
when it ran, 1 on a platform error (login, network, rate limit) with one clear line, 2 on a bad argument.

**Who runs it and when (Issue #120, H51).** In every skill the command is `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels --issue <n>`, `n` the
Issue of the work. It is **best effort**: if it fails (no permission to edit labels, the platform is unreachable) the session says one line
with the reason and goes on; it never stops or blocks the task and never asks the person anything. The cloud job, or the next session,
catches up.

| Session | Skill | Runs `labels --issue <n>` right after |
| --- | --- | --- |
| Player | `huddle-play` | the branch is created and `in progress` added; `huddle take` marks a request; the PR/MR is opened; it stops for a decision (after `needs decision` and the «❓ Decision for the Coach» comment); a fix is pushed and «Ready for review again» commented |
| Coach | `huddle-review` | «🔁 Changes requested» is posted; the merge (with a staging branch, `huddle land <pr>` first), when the Issue is closed |
| Coach | `huddle-decide` | the answer is posted (the command takes `needs decision` off) |
| Coach | `huddle-watch` | not per Issue: the full `huddle labels` runs before `huddle queue --json` in each tick and in the first check (§19) |

A Player's session never assigns (`--issue` with an open Issue does not) and never edits a Huddle label by hand: the command computes
them. For a closed `n` (after the merge) it recomputes the Issues that wait for it and assigns the ones that come out ready, which only the
Coach's login does. The `/huddle-setup` and `/huddle-update` block in `CLAUDE.md` says the same. **The cloud job is the safety net**,
unchanged by this Issue (its template and triggers are H52): both can run at once, since the command computes from the current state and
changes nothing that is already right.

**The full run stays the safety net.** A session only handles the events it sees. A PR merged from a phone, a label removed by hand
or an Issue closed on the web are caught by the next full `huddle labels`.

**The rule (Issue #125, H54).** Every change to an Issue goes through a Huddle session: creating it (`/huddle-issue`, `/huddle-bug`), editing it, closing it, reopening it, and merging its PR/MR. Nobody merges, closes, reopens or edits an Issue by hand on the website or from a phone. The session runs `huddle labels` after the change, so the board stays right with no cloud job.

Still fine by hand on the website: reading and commenting; the bug report form, for people with no session (it comes in as `needs triage` and waits for the Coach's `/huddle-bug`); and a tester's «✅ Tested in staging» comment (the release gate reads it). This is a rule, not a lock: Huddle puts no lock on the platform (branch protection is the project's own setting). If someone
breaks the rule, it is not a problem: the next session that opens repairs the board (below). `hourly` and `events` (§23) exist for a team
that wants a cloud run anyway; Huddle does not recommend them.

**Two gaps the rule would leave, closed.**

- **A new Issue gets its labels at once.** `/huddle-issue` and `/huddle-bug` run the **full** `huddle labels` once right after creating the Issue
  (for `/huddle-bug #N`, after rewriting the report and taking `needs triage` off): it puts `ready` or `blocked` on the new Issue and assigns
  it, which a scoped run never does for an open Issue. Best effort, as above.
- **Reopening has a written way.** Only the Coach's session reopens an Issue (for example one that failed its test in staging):
  `gh issue reopen <n>` (or `glab issue reopen <n>`) with a comment that says why, then `huddle labels --issue <n>` and the full
  `huddle labels` once, so the «tested in staging» label goes and the Issues that depend on it are blocked again. `huddle-review` and
  `huddle-release` say it. The fix is a new PR/MR on the same Issue.

**The board repairs itself when a session opens.** The SessionStart hook (`huddle hook`) starts `huddle clean` in the background (§16); in the
same way it starts a labels pass in the background, detached, so the session never waits for it and a failure never breaks the session start.

- The pass is the full `huddle labels` with a new flag, `--no-assign`: it recomputes every label from the real state of the Issues and
  PRs/MRs and **never assigns**. The hook adds `--no-assign` unless the login is the `coach` (only the Coach's session assigns, so
  two sessions that open at once cannot give one Issue to two people). `huddle labels --no-assign [--dry-run]` is usable by hand.
- It runs at most once every 10 minutes per repo and machine (a stamp file next to the update cache), so opening several sessions in a row
  does not repeat it.
- When it changed something, the **next** hook output or skill notice says one line: «Huddle corrected N label(s): something changed outside
  a session.» When it changed nothing it says nothing. The pass writes its count to a small file in the same cache folder (the hook passes
  its path in `HUDDLE_LABELS_COUNT_FILE`); the hook and `huddle notice` read it and clear it, so the line shows once.
- `"labels_on_start": false` in `huddle.json` turns it off (like `clean_worktrees`). With `labels_job` set to `hourly` or `events` it still
  runs: it is local and free.
- Offline or not logged in: silent, and nothing is written. The hook only starts the pass and returns; its time budget does not change.

**Cost on GitLab.** `listOpenIssues` reads `closed_by` once per open Issue, and the scoped run still lists the open Issues to find the
dependents of a closed `n`. A lighter read is possible if it proves too heavy; it is not part of this command.

**The session's own label, in the same run (Issue #153).** Seen on 2026-11-15 on a real project: a session added `in progress` and ran
`labels --issue` 5½ minutes later, so `assigned` stayed next to `in progress`; then it added `needs decision` and did not run it, so
`in progress` stayed next to the stop label until another session did. Two steps can be left half-done; one cannot. So the two labels a
Player's session sets are flags of the scoped run: `huddle labels --issue <n> --started` adds `in progress` and `--needs-decision`
adds `needs decision` (each under its `labels` name), then the same run recomputes `n`, which takes `assigned` (or `in progress`) off.
`--dry-run` writes nothing. Only with `--issue`, only one of the two (else exit 2), only on an open, managed Issue (a closed one: one line,
nothing changed). `/huddle-play` and the `CLAUDE.md` block use these flags and never say to add the label by hand. Each output line says
what goes on and what comes off (`#5 → in progress − assigned`, `#6 − in progress`); «(keeps its label)» hid a removal and is gone.

**`blocked` also means «waits for a shared file» (Issue #250).** `blocked` means «waits for a dependency or for a shared file». An assigned Issue whose start the scheduler (§24, the same `schedule` that `huddle next` uses) holds because it shares an allowed file with an active Issue of the same person (in progress, or with changes requested) gets `blocked` instead of `assigned`, keeps its assignee, and the run prints the reason: `#239 → blocked − assigned (waits for #5: shares lib/cli/run.mjs with #5)`; `huddle next` prints the same Issue and path. There is no new label. The labels run puts `blocked` on when the conflict starts and takes it off (back to `assigned`) when it clears, also when the blocking Issue goes to review or closes, since each run recomputes from the state. Active work is classified once, by `holdsFiles` (`lib/core/issue-status.mjs`), for the board and for `huddle next`: in progress (also a taken request), or a request that came back (pending) with no open dependency, even when its PR is open; an Issue only awaiting review, stopped for a decision or waiting for a dependency holds nothing. A scoped run on the blocker (`labels --issue n`, `--started`, or after it closes) also reconciles the assigned Issues that may wait for its files, so the start and the close move them with no other run. A wait for room alone, or for another candidate that has not started, is not a block: it stays `assigned`. The pass reads and assumes nobody's limit, and `schedule` says a shared file before the room, so the board and `huddle next` agree (§24, Issue #569). This came from the board showing only `assigned` while `huddle next` held #239 (`lib/cli/run.mjs`) and #244 (`docs/design.md`) (#230).

**`blocked` follows the pause and parking rules of `huddle next` (Issue #294).** The file wait of the board reads the same rule as `huddle next` (§24, Issue #291): a paused or parked Issue (`needs decision`, or a draft PR waiting for an open dependency) is never a candidate, and its allowed files hold another Issue only when it has commits or a pushed branch (an explicitly paused Issue holds none, Issue #300), so an Issue is not `blocked` on the board while `huddle next` offers it. `fileWaits` and `plan` take this as an optional `parked` map (number to `{ kind, holds }`), decided by the caller as `huddle next` does; the core stays pure. A paused dependency still must be merged. The dependent Issue keeps `blocked`, and its reason says «waits for #n, which is paused». An explicitly paused Issue gets `paused` instead of its usual status, including when it has an open dependency (Issue #400). Its own dependents still show `blocked`. The newest authorized pause or resume comment remains authoritative across subsequent label passes, and the request labels keep their existing rules.

**`blocked` also holds against other people (Issue #313).** The file wait of the board counts the active work of every login: an assigned Issue that shares an allowed file with another person's active Issue shows `blocked`, with the reason «shares <file> with #n, which runs for <login>», and goes back to `assigned` when that Issue stops being active. No new label. The rule is in §24.

**Planned file conflicts: `huddle conflicts` (Issue #312).** The `blocked` label waits for a file only while an ACTIVE Issue holds it (Issue #250), so open Issues that share files but have not started show no conflict, and the order between them lived in a chat message. `huddle conflicts [--json]` is read-only: from the one list of open Issues it reads each «Allowed files» section (a path ending in `/` covers what is under it; `CHANGELOG.md` is ignored, and so is a `docs/` file shared by two docs-only Issues) and prints every pair that shares a file as «first / then / the files they share», then the Issues with no conflict. The suggested order: an Issue the other one depends on (directly or through others) goes first, then a blocking bug, then the lower Issue number; a pair whose «then» already waits for the «first» through «Depends on» is marked as already settled. Issues with no «Depends on» section or with `needs triage` are left out. `huddle conflicts --apply [--dry-run]` is for the Coach's login only (anyone else gets one line and no change): for each unsettled pair it adds `- #first` to the «Depends on» of the «then» Issue (it removes `- None`, changes only that section, never lists a number twice), checks every link with `findCycle` against the dependencies of the open Issues and the links just added (when one would close a circle, nothing is written, and the circle and the link to break are said), then runs the full `labels` once, best effort. The board follows with the existing `blocked` reason for a dependency: no new label code. `--dry-run` shows the changes and writes nothing. The core is `lib/core/conflicts.mjs`; `/huddle-issue` warns about the same overlap before it creates an Issue.

**One reader, and cross-login holds that settle (Issue #318).** `allowedFilesOf` is the one reader of «Allowed files» for the board, `huddle next` and `huddle conflicts`: a line that says `None` or `(none)` (any case, with or without a dash, backticks or a trailing dot) lists no file, so two such Issues never hold each other, while a real file named `none.mjs` is still a file. `section()` and `dependsOn` skip a heading that sits inside a fenced code block, so the board reads the same section that `huddle conflicts --apply` edits. A fence closes on a line of at least as many of the same marker as its opening (four backticks need four), and an unclosed fence hides only up to the next line that starts with `## ` (Issue #326), so the sections after it are still read. When Issues of two logins are both `in progress` and interrupted with overlapping files, the lower number holds and resumes, and the other waits (an interrupted Issue does not wait for another login's active Issue with a higher number); `huddle next` says so (`crossLoginCircles` in `--json`). `huddle next` also ignores another login's `in progress` Issue that carries `needs decision`, as the board already does.

**A path with spaces is read whole (Issue #333).** An item of «Allowed files» gives its path as the first `code` span when there is one; otherwise as the item text up to its first trailing annotation: a parenthesis group that starts after a space («path (new)», «dir/ (A.cs, B.cs)») or a spaced dash separator (a hyphen, an en dash or an em dash). So `GoSprout/Assets/1 Scenes/Mentor Dashboard/Mentor Dashboard.unity (new)` is one path, not `GoSprout/Assets/1`, and a folder item such as `Assets/1 Scenes/` covers what is under it, spaces included. With no annotation and more than one word («lib/a.mjs the reader»), nothing says where the path ends, so the first word alone is the path when it is complete (it ends in `/` or its last segment has an extension): this is what every Issue written before meant, so old Issues keep their files; otherwise the whole text is the path (a bare path with spaces). A leading `./` is dropped. One reader (`pathOf` in `lib/core/effort.mjs`) serves the board, `huddle next`, `huddle conflicts` and the effort suggestion.

**The Coach's order and three reading fixes (Issue #315).** The suggested order is a rule, not a judgement: the Coach may choose by content. `huddle conflicts --apply --order <n>,<n>,...` takes the Coach's order for the Issues named: each named Issue depends on the named ones before it **that it shares a file with** (not on every earlier one), and every other pair keeps the suggestion. It still checks every link for a circle (nothing is written and the link is named), still refuses anyone but the Coach, and works with `--dry-run`; a number that is not an open Issue, or named twice, is refused with one line and no change. Without `--order` nothing changes. The reading fixes: a line `None` or `(none)` (any case, with or without backticks, a dash or a final dot) in «Allowed files» lists no file, so two such Issues never conflict; `CHANGELOG.md` is ignored when deciding whether an Issue is docs-only; and a `## Depends on` line inside a fenced code block is not a section, so `--apply` edits (and the report reads) the real one. These readings live in `lib/core/conflicts.mjs`; the scheduler's shared reader of «Allowed files» (`lib/core/effort.mjs`) still lists `None` as a path, which is a separate change.

**Who assigns, and `huddle assign <issue> [<login>]` (Issue #465).** The full `huddle labels` pass and the session-start pass assign only in the Coach's session, so two sessions never give one Issue to two people. A Planner (§6, `isPlanner`) writes an Issue with `/huddle-issue` and gives it away at once with `huddle assign <issue> [<login>]`, with no Coach approval. With no login it picks the Player of `assignees` with the fewest open Issues (`assignments(...)`, the choice of the labels pass); with one, that Player. An explicit assignment ignores `assign_areas` (the person chose it) and its output says so when the Issue is outside them. It refuses with one line on stderr, exit 1 and no change when: the login is not a Coach or a Planner («only the Coach or a Planner assigns»); the login is not in `assignees`; the Issue is not an Issue, is closed, is not managed by Huddle, is already assigned, is paused, needs a decision or triage, or is not `ready` (for example it waits for an open dependency); or the Player is already at `max_open_per_person` (with no login: every Player is). After a successful assignment it runs `labels --issue <n>`, best effort.

**`waits for you` while the person's steps wait (Issue #538).** Seen on SocialCortex #1098 on 2026-12-17: a Player stopped for six steps only the person could do,
and the Issue kept `in progress`, so the board looked as if the Player were still working. The Coach decided the same day: a status label `waits for you` (key `waits`
under `labels` in `huddle.json`, renamable like the others, its own colour and description). While the Issue's step list (§13, `readSteps`) has a step that is not
closed, the labels pass puts `waits for you` where it would put `in progress`, and only there: a paused, blocked or reviewed Issue, or one whose request waits for its session, keeps
its usual status. It is read-only like the other status labels: the pass puts it on and takes it off, and one added by hand is reverted. When the last step is done or
skipped and the list ends with `resume`, the Issue resumes (`putPause` off, as before) and the same pass puts `in progress` back; with `none`, or after a failed last
step, nothing resumes and the usual rules decide, which for a started Issue is still `in progress`. To keep the pass cheap it reads the step state only for the Issues
that are `in progress` or `waits for you` (`plan` takes it as `steps`, number to «a step waits»; without it, as in `huddle unstick`, the label on the Issue decides),
and for an `assigned` Issue that shows a sign of a start: its machine claim comment (left by `--started` and `take`) or its branch on the remote, read only when
there is no claim (Issue #553). Such an Issue lost its start label while its steps waited, so while a step is pending it counts as started and gets `waits for you` back,
in a full or a scoped run, with no extra call (its comments are already read). An Issue never started (a checkout-choice preflight list has neither sign) and a started
one whose list is finished stay `assigned`.
`waits for you` counts as a start everywhere `in progress` does (`startedLabel`: `huddle next`, the holders of shared files, the pause record, `blocked` keeping the
start label), but only on an Issue that has a step list: on one with none it was put by hand and says nothing. `huddle steps <n> --post` and `--done`, `--failed` or
`--skip` run `labels --issue <n>` after, so the board follows each step with no other run.

**A start label comes off only once its replacement is on (Issue #553).** When the pass swaps one start label for the other (`in progress` for `waits for you`, or
back), it adds the new one first, in its own call, and takes the old one off only after that succeeds, so a failed add never leaves the Issue with no start label.
If the add fails, the Issue keeps its start label, any other label the plan removes still comes off, and the run says one line («#N keeps in progress: could not
add waits for you (<reason>)») and still exits 0.

**The old name of «changes requested from Coach» (Issue #166).** Until 0.8 the label was «changes requested from AI Manager». Both names are
read as the same label (`OLD_LABELS` in `lib/cli/run.mjs`), and the full `huddle labels` renames the old one on the platform once
(`renameLabel`, GitHub `gh label edit --name`, GitLab `PUT labels/:id` with `new_name`), before it creates the missing labels, so the
Issues that carry it keep it under the new name. A name the project set under `labels` in `huddle.json` is left alone.

## 23. The cloud labels job is a safety net: `labels_job` in `huddle.json`

Until 0.7 the labels job ran on **every** Issue, PR and comment event plus every 30 minutes (GitHub), or on every MR pipeline plus a
10-minute schedule (GitLab). On a private repo that was more than 1,000 runs in 13 days, enough to use up a small project's included CI
minutes, and when the minutes run out nobody's labels are updated. Since §22 the sessions keep the labels right themselves, so the cloud
job stops being the engine and becomes a cheap safety net, and each project chooses how much of it to run.

**The setting.** `labels_job` in `huddle.json` and `huddle.schema.json`: an optional string, one of

| Value | What runs in the cloud |
| --- | --- |
| `sessions` | **The default when the key is absent.** Nothing. The sessions (§22) keep the labels right: no cloud job and no CI minutes. `/huddle-setup` writes no labels job file. |
| `hourly` | The job runs once an hour and on a manual run, and on nothing else. A safety net for a team where changes may happen outside a session. |
| `events` | As before: every event, plus the schedule. For a project that wants the labels to follow the platform at once and has the minutes for it. |

`loadConfig` returns it normalised (`'sessions'` when absent). Any other value is refused naming the field (`huddle.json: "labels_job" must be one of sessions, hourly, events`).

**Why `sessions` is the default (Issue #125, H54).** One rule makes the cloud job unnecessary: every change to an Issue goes through a Huddle session: creating it (`/huddle-issue`, `/huddle-bug`), editing it, closing it, reopening it, and merging its PR/MR. Nobody merges, closes, reopens or edits an Issue by hand on the website or from a phone. The session runs `huddle labels` after the change, so the board stays right with no cloud job. (§22). With every
change made from a session, the sessions keep the board right with no cloud run and no CI minutes, and a change someone makes on the website against the
rule is repaired by the next session that opens (§22). `hourly` (about 24 runs a day) and `events` remain only as values written by hand,
for a team that wants a cloud run anyway and has the CI minutes for it; they are not asked (see «Not asked» below).

**One template per platform, three renderings.** `templates/github/workflows/huddle-labels.yml` and `templates/gitlab/huddle-labels.gitlab-ci.yml`
are the `events` rendering, exactly as before. `/huddle-setup` and `huddle update` choose the triggers from the setting when they write the
file (`lib/setup/labels-job.mjs`, `renderLabelsJob`), so the three modes are renderings of the same file and cannot drift. The `permissions`, the
`concurrency` group, the pinned `HUDDLE_REF` and the steps are the same in every rendering.

- **GitHub.** `events`: today's `on:` block. `hourly`: `schedule: - cron: '17 * * * *'` (a minute that is not :00 or :30, where the platform is busiest) plus `workflow_dispatch`, and nothing else. `sessions`: no file.
- **GitLab.** `events`: today's `rules` (the schedule and `merge_request_event`). `hourly`: the `schedule` rule and a `web` rule (a manual run). `sessions`: no file, and no `include` in `.gitlab-ci.yml`.
- **On GitLab the interval is a project setting**, not in the file (CI/CD > Schedules). The file's comment says to set the cron `17 * * * *` for `hourly` and `*/10 * * * *` for `events`. The Coach's session creates or updates the schedule with `glab api` (`/projects/:id/pipeline_schedules`); when it cannot, it gives a «🙋 Only you» step (§13).
- **A file the project edited is kept**, as always: it is reported as `skipped` with the way to get the new one. A file that is any rendering of ours (today's template, or another mode's) is **not** an edit: it is refreshed to the mode asked. Moving to `sessions` never deletes a file: the report names the file, says it can go because the sessions keep the labels, and says to delete it in a PR; a repo that wants to keep its cloud job sets `"labels_job": "hourly"` (or `"events"`) in `huddle.json` by hand.
- The report adds one line, `Labels job: <mode>. …`, that says what the setting asks for.

**Not asked (Issue #130).** 0.8.0 asked this in `/huddle-setup` and once in `/huddle-update` (question `labels-job`). It is asked no
more: every repo gets `sessions` with no question, and setup and update do not write the key. The reason: the safety net `hourly` gave is
already there for free. The session-start repair (§22) recomputes every label from the real state each time a session opens, locally and
with no CI minutes; the only thing `hourly` adds is a repair while nobody has a session open, which nobody needs, since nobody is working
then. Asking would only offer a person a choice that costs quota. `hourly` and `events` keep working when written by hand in `huddle.json`
(the schema, the renderings, `huddle doctor` and `lib/setup/cli.mjs --labels-job`, for scripts, are unchanged), and a value already in
`huddle.json` is kept. No skill or guide offers them.

**`huddle doctor`.** One line, `labels job: <mode>`; with `sessions` it says that nothing runs in the cloud and the sessions keep the labels right.

**What does not change.** `huddle labels` itself, the pinned `HUDDLE_REF` of a project (refreshing the file only changes the triggers; moving the pin is a PR the Coach's session opens), and the real cron of a GitLab project (the Coach sets it).

## 24. The effort of an Issue: 1, 2 or 3 points

**Player sessions (Issue #349).** `/huddle-play` starts and resumes assigned work in sessions using Player or Both. A direct request
for `/huddle-play` from the person can select Player when the role is unspecified. An automatic wake follows a role already chosen
(§19). Player-only sessions wait for Coach review even on the Coach's login.

Asked by the Coach on 2026-11-15 (Issue #162), as the base of two later steps: how many Issues one Player's session works on at once
(Issue #164) and how many PRs/MRs the Coach's watch reviews at once (Issue #165).

**The scale.** 1 small (a text, a one-file fix), 2 medium (a screen or an endpoint with its tests), 3 large (a migration, several layers,
many files). Not 5: between 3 and 5 people argue more than they estimate. An Issue clearly larger than «large» is a sign to split it into parts with «Depends on» between them.

**The section.** Every Issue template has «## Effort» right after «## Depends on». `effortOf(body)` in `lib/core/effort.mjs` reads `1`, `2`,
`3`, `S`/`M`/`L` or `small`/`medium`/`large` (HTML comments left out), and gives **2** when the section is missing or unreadable, so old
Issues keep working.

**The suggestion.** `suggestEffort(body)` reads only what the Issue already says and adds points:

| Signal | Points |
|---|---|
| Allowed files | 0-2: 0, 3-6: 1, 7-12: 2, more than 12: 4 |
| Tests that must pass | 0-2: 0, 3-5: 1, more than 5: 2 |
| A migration (a path with `migration`, or the word in the goal) | 1 |
| Top-level folders the allowed files span | 0-2: 0, 3-4: 1, 5 or more: 2 |

0-1 points is effort 1, 2-3 is 2, 4-5 is 3, 6 or more is 3 with `split: true` and a reason that says to split it. A blocking bug never
changes the effort (it only goes first); the reasons say so. It returns `{ effort, reasons, split }`.

**The command.** `huddle effort <n>` prints «#n: effort E (from its «Effort» section)» or «(the default: it has no «Effort» section)»; an
Issue that is not open is one line and exit 1. `huddle effort --suggest <file>` prints the suggestion for a draft as JSON. Read-only.

**The skills.** `/huddle-issue` and `/huddle-bug` write the draft to a temporary file outside the repo, run `huddle effort --suggest`,
write its effort in the section and show the reasons; the Coach may change it. With `split: true` they propose the split before creating
the Issue.

**Several Issues at once (Issues #164 and #569).** `schedule({ active, candidates, limit })` in `lib/core/schedule.mjs` decides which of a Player's Issues
start: active work (in progress, or with changes requested) uses room, one each, and an Issue in review uses none; the candidates (assigned, ready, no stop
label, not a Design Issue) go in by order, blocking bugs first then the oldest, while there is room; two Issues that share an allowed file never run at once.
The room is the person's own number, `huddle limit` (below). `huddle next [--json]` prints it, with the reason of each wait. An assigned Issue held by a shared
file with active work shows `blocked` on the board (§22, Issue #250). `/huddle-play` with no number follows `skills/huddle-play/parallel.md`: it hands each
Issue that starts to a background subagent with a clean context (so no Issue pays for another's context), keeps the review waits in the
main session, continues the same subagent with SendMessage when a request comes (or a new one when SendMessage is not available, as the
docs do not promise it in the VS Code extension), and runs `huddle next` again when room frees. Checked against the Claude Code docs on
2026-11-15: background subagents can run Bash, git and gh and push, up to 20 at once by default; a permission prompt of a subagent appears
in the main session; closing the main session stops them. Each subagent makes its own worktree from the staging branch with git (the
Agent tool's worktree isolation starts from the default branch).

**The limit counts work, not points (Issue #569).** Decided by the Coach on 2026-12-22, after being held at 3 Issues in Codex while Huddle showed 12 of 1000
points in use. Four limits could hold work back (the effort points of `capacity`, `review_capacity`, `max_open_per_person` and the tool's own cap), and a
person who met one could not tell which. Now one number does, `huddle limit`, chosen per person and per machine:

- **What counts.** Each active Issue counts one, whatever its effort, and so does each running review: with 6, a Player's session has up to 6 Issues active and
  the Coach's watch up to 6 reviews at once. The two are counted apart, and each repo counts its own work. Merges stay one at a time. What used no room still
  uses none: work in review, paused, parked, waiting for a file, on another machine, or of another login. An Issue with a large effort no longer runs alone.
  Since Issue #570 an Issue that waits for the person's steps uses none either (below), a PR/MR that closes two Issues is one review, and `huddle limit` says in
  words that the number is not one total for the computer.
- **What the outputs give.** `huddle next --json` and `huddle queue --json` carry `limit` (`null`: no limit), `used` and `room` (`null`: no limit). `next` also
  has `chosen`, marks with `room: true` each wait that is only for room, and says «waits only for room: up to 2 at once here (to change it: huddle limit <n>)»; it
  keeps `capacity` and `allowed`, with the same number as `limit`, for a session with an older skill. `queue` says in `waitsForRoom` how many of the waiting reviews do
  not fit. Huddle keeps no record of a review that runs, so its `used` counts the PRs/MRs that the session names with `--reviewing <pr>,<pr>` and that still
  wait in the queue; with nothing named it is 0.
- **`max_open_per_person`** keeps limiting the assignment (§22) when a team set it. When there are `ready` Issues that nobody gets because everyone in `assignees`
  has that many open Issues, `next` and `queue` say so and name the setting (`heldByOpenCap: { max, issues, why }`): no `huddle limit` changes that.
- **`capacity`, `capacity_per_person` and `review_capacity`** in `huddle.json` stay valid and limit nothing. `huddle doctor` says so in one line when one is set.
  `huddle capacity` is another name for `huddle limit`; what a Player had lowered with it before is not read any more.
- **What the labels pass assumes for the other people of the team: nothing.** A limit belongs to a person and a machine, and a pass runs on somebody else's, so
  `plan`, `fileWaits` and `huddle unstick` run the same `schedule` with no limit, for everyone, the person who runs the pass included. A wait for room is never on the board:
  the Issue stays `assigned`. The pass and `huddle next` still name the same Issues as `blocked`, because `schedule` looks at the shared files before the
  room, so an Issue that waits for both says the file in both places.
- The effort of an Issue stays for its cost, for the dashboard and for splitting a large one.

**How many subagents at once: `huddle limit` (Issue #568).** One number per person and per machine, for the Player and the Coach. It is what holds work back, as
described above.

- `huddle limit` prints the number in use, whether the person chose it, and the recommended one with its reason (cores and memory). `huddle limit <n>` sets it
  (a whole number from 1 to 999, also above the recommended one), `huddle limit none` means no limit, `huddle limit reset` goes back to the recommended one.
  A bad value changes nothing, says what is allowed and exits 2. A number above the recommended one, and `none`, are saved like any other, with one sentence:
  the computer may get slow and each Issue uses disk (`warning` in `--json`). A choice that cannot be saved is said in a plain sentence, with exit 1.
- `--json`, alone or with any of them: `{ limit, chosen, recommended, cores, memoryGb, reason }`. `limit` is `null` for no limit; `chosen` is false when the
  recommended number applies because nothing was chosen. `memoryGb` is `null` when the memory cannot be read; the text says that, never «0 GB».
- The recommended number is `max(2, min(floor(cores / 2), floor(memory in GB / 3)))`, at most 16 (`recommendedLimit` in `lib/core/limit.mjs`, a pure function:
  `ctx.hardware()` gives the cores and the memory; inside a container, the container's own memory, `process.constrainedMemory()`). It is worked out each time and never saved.
- The choice is in `~/.huddle/limit.json`, `{ "limit": 4 }` (`null`: no limit; empty: the recommended one), for all the repos of the machine and never in a repo.
  The file is replaced whole (`ctx.replaceFile`: a temporary file that takes its name), so sessions that write at once leave one complete choice, the last
  one. A file that cannot be understood counts as no choice. The command reads files only: no `huddle.json`, no login, no network.
- `huddle limit --anyway` (Issue #570, below) is not a number: it lets new work start for 24 hours with the disk almost full. While it runs, `--json` also has `anywayUntil`.
  `huddle limit --anyway off` ends it at once, and `huddle limit` always says whether it is on and until when (Issue #571).

**The number is asked once and said in every session (Issue #572).** Decided by the Coach on 2026-12-22, after being held back in Codex by a limit that nobody had told them
about: Huddle recommends a number from the data of the computer, asks for it once, and reminds the person in every session that asking is enough to change it.

- **The reminder.** The session-start hook gives every session whose login is the Coach or a Player, with or without a role yet, one line to say in the person's language, in its
  first message and once: «Huddle: up to 5 subagents work at once on Issues and, apart, up to 5 on reviews, in each repo (the recommended number). You can change it any
  time just by asking (for example «use 8 at once»); a high number runs many subagents, which can slow the computer and fill its disk.» It does not read like one total for the
  computer (Issue #579). «The recommended number» is there while nothing was chosen. The same line carries an
  almost full disk, a slow computer, and a cap of the session's own tool that is below the number (above). The hook gives it as context and not as its own visible message,
  because its text is English: the session says it in the language of the person. It writes nothing and starts no process (`limitAtStart` in `lib/cli/run.mjs`).
- **The question.** `huddle limit --ask [--json]` gives it (`limitQuestion` in `lib/setup/questions.mjs`): the recommended number first with its reason (cores, memory and free
  disk), twice as many, no limit, and «Other». `--json`: `{ limit, chosen, recommended, asked, question }`, with `question` `null` when a number was chosen (and `notRecorded` when the ask could not be saved: §25). It records the ask in
  `~/.huddle/limit-asked.json`, and `asked` is the time of the ask before it. `/huddle-setup` and `/huddle-update` ask it whenever nothing was chosen on the machine. A Player
  usually runs neither, so the first Coach, Player or Both session asks it when nobody was asked before on that machine; it starts the work first, with the recommended number,
  and never waits for the answer. It is a choice of a person and a machine, not of the repo: it is not in `huddle.json`, not a pending question, and holds no update back.
- **Once.** Any choice ends it, the recommended number too, because it is saved as a number. A session start does not ask again without an answer; the reminder stays.
  `huddle limit reset` leaves nothing chosen: `/huddle-update` asks then, a session start does not.
- **Plain words are enough.** «Use 8 at once» or «no limit»: the session runs `huddle limit` itself, with no confirmation, says what changed and starts what now fits. Above twice
  the recommended number, or with no limit, it warns once, in one sentence, and does it all the same.
- **Work that waits only for room** (`room: true` in `next --json`, `waitsForRoom` in `queue --json`) is said at that moment, with the number and the offer to change it. A session
  never says then that there are no Issues available.
- The rule is in the hook and in the skills and not in the managed block, which has no room left (16 KiB).

**The tool's own cap (Issue #571).** Decided by the Coach on 2026-12-22, after a Codex session could run only 4 agents and nothing in Huddle said so. The number chosen
in Huddle is the number the person gets, so `huddle limit <n>` also raises the cap that each tool installed on this machine has of its own, when it is lower or not set.
`lib/setup/tool-cap.mjs` does it; `lib/setup/codex-config.mjs` reads and edits the TOML, with no dependency.

- **Codex:** `max_concurrent_threads_per_session` under `[agents]` in the `config.toml` of `CODEX_HOME` (default `~/.codex`). Codex does not count the main thread, and
  chooses the number itself when the key is not set ([configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference)). When only its older name
  `max_threads` is there, that one is raised and the new one is not added next to it.
- **Claude Code:** `env.CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` in the user's `settings.json` (`CLAUDE_CONFIG_DIR`, default `~/.claude`), only when the limit is above its
  default or a lower value is set. A value that Claude Code ignores (not a whole number in plain digits) counts as not set.
- **The default of Claude Code** (decided by the Coach on 2026-12-23). The [environment variables](https://code.claude.com/docs/en/env-vars) page says «64, or 32 with 4 GB
  of memory or less. Before v2.1.349, it could be as low as 20», and [sub-agents](https://code.claude.com/docs/en/sub-agents#concurrent-subagent-limit) says the same of
  the memory. So Huddle compares the number with 20 when `claude --version` says a version older than 2.1.349, else with 32 on a computer with 4 GB of memory or less,
  else with 64, also when the memory cannot be read. The version is asked with no shell, a limit of 3 seconds and no network; no such command, no answer in time or a strange
  answer count as a new version, because the VS Code extension updates itself. It is asked only when it can change the answer: no cap in the file and a number above
  20, and not for one above the default of a new version, which is written anyway. With an old version the text also says that updating Claude Code fixes it, when that is enough.
- `huddle limit none` writes 1000 in both. `reset`, `--anyway` and a look at the number write nothing: nobody chose a number.
- **It never lowers a value and changes nothing else.** The value is replaced, or one line is added, in the text itself: comments, order, spacing and the other keys stay,
  and the result is read again before it is written. The file is replaced in one step with the same permissions, through a link when it is one, and what the tool saved
  meanwhile is kept. Of two changes at the same moment the higher number stays: one session at a time reads and writes the caps, with a lock in Huddle's own shared folder
  (`~/.huddle/tool-caps.lock`), never next to the person's files (Issue #586). A lock whose process is gone, or older than 10 seconds, is taken over. When it stays held for 12 seconds, or cannot be made,
  the cap is raised without it: the number was saved before. For that case, and for a change that the tool itself saves, each read compares the cap again, and the file is read once more just
  before the new one takes its place (Issue #579). The file as it was stays next to it as `<file>.huddle-backup`, one only, from the last change, with the same permissions: it can hold secrets.
- **What is left alone:** a file that is not valid TOML or JSON, that is not UTF-8, that its owner made read-only, or that cannot be written. Nothing in it changes, the
  text gives the reason and the exact line to add, and the number of `huddle limit` is saved all the same. The reason is the real one (Issue #579): not valid TOML or JSON, a
  number in quotes, no permission to read it, a folder in its place. An inline table over several lines or with a comma at the end, which Codex reads, is edited like any other.
- **What it says:** what changed and where, that it applies to all the projects of the person, and that a new Codex chat or a restarted Claude Code is needed.
  `huddle limit` and `huddle doctor` show the cap of each tool and say when it is below the number, or when the project's own `.codex/config.toml`, which Codex puts before
  the person's, is; that file belongs to the repo, so Huddle only reads it. `--json` has `caps: { codex, claude, project }`, each `{ file, cap, below }`, with `raised`,
  `from` and `backup`, or `why` and `add`, after a change; `claude` has `standard: true` for a default, with `version` for an old one and
  `updating: true` when a new version is enough.
- A tool counts as installed when the session runs in it or its command is found, and Claude Code also when it has a settings file.

**A computer in trouble (Issue #570).** Decided by the Coach on 2026-12-22, after the Coach's computer reached 1.2 GB free with a load of 75 on 10 cores while
sessions kept starting work. Huddle warns when the machine is slow, and holds new work only for the disk. `computerState` in `lib/core/limit.mjs` decides (pure);
`computerNow` in `lib/cli/run.mjs` reads, each time and with nothing saved.

- **The disk.** Under 5 GB free (decimal, as Huddle writes every disk size; `fs.statfs`, what a normal user may use) where the repo or the temporary folder lives,
  whichever is lower, `huddle next` starts no new Issue (each one waits with `disk: true`) and the Coach's watch starts no new review. The text gives the free
  space, what to do and how to go on. Work already running is never stopped, and a resume is not a start: a returned request, an answered decision and an interrupted
  Issue go on. A shared file is still said first, so the board and `next` agree; the labels pass knows nothing of the disk.
- **A margin before it starts again (Issue #571).** Once the disk holds work in a repo, new work starts there again with 6 GB free, not at the first look above 5, so a disk
  that moves around 5 GB does not wake a session again and again for the same item. `next`, `queue` and the waits keep that record, `huddle-disk-<repo>.json` in the shared
  folder; `status` and `doctor` only read it. `--anyway` ends it.
- **A small temporary disk (Issue #571).** A temporary folder on a disk smaller than 5 GB in total (some Linux computers keep it in memory) can never have 5 GB free, so it
  holds nothing. With less than 10% of it free there is one warning line, `temp` in `computer`.
- **`huddle limit --anyway`** lets work start on this machine for 24 hours. It is in `~/.huddle/limit-anyway.json`, `{ "until": <ms> }`, apart from `limit.json`,
  so neither choice erases the other, also when two sessions write at once. A date that cannot be read, has passed or is more than 24 hours away counts as none.
- **A slow machine.** A load of the last minute above twice the cores, or less than 10% of the memory available, is one line that says so and stops nothing.
- **What cannot be read counts as fine:** a refused read, zeros, Windows (no load). «Available» is what the system can give back, `process.availableMemory()`,
  never `os.freemem()`: on macOS that one counts only the free pages, about 1% on a healthy Mac, and would warn all the time. `process.availableMemory()` did the
  same there until libuv 1.52, so on a Mac with an older one (Node 22, and Node 24 before its libuv update) the memory is not judged (`tellsAvailable`).
- **Where it shows.** `huddle next --json`, `huddle queue --json` and `huddle status --json` have `computer`: `{ freeGb, minFreeGb, load, cores, memoryPercent, holds }`
  (`null`: not read), with `why` while it holds, `note` while --anyway lets work start on a low disk, `slow`, `temp` and `anywayUntil`. `next` and `queue` print a line only
  when there is something to say; `status` and `doctor` always print the free disk.
- **The waits wake once.** While the disk holds, the Player's watch tells no start, and the stop itself is told once like any stalled flow (Issue #302): the reason
  of each Issue has no figure, so a change of the free space wakes nobody. When there is room, or after --anyway, a held start is told again, also when its key was
  seen before, because it did not begin. The Coach's watch: §19.

**An Issue that waits for the person's steps uses no room (Issue #570).** Before, with a limit of 1, one Issue in `waits for you` (§22) stopped everything. No subagent
works on it, so while a step of its list is pending it is not counted in `used`, is not offered as interrupted, does not count as running for an Issue that needs the tool (Issue #339), and keeps its files; `next` lists it apart
(`waitsForYou`, each `{ issue, step, of }`). When the last step closes on a list that ends with `resume` and none failed, it counts again and is offered under
`resume` with `kind: "interrupted"` and `stepsDone: true` (key `resume:#n:steps:<time>`), before every other resume and start, so it takes the first free room. The
offer is for any session on this machine, the one that posted the steps too, and ends with `huddle take <n>` or any newer sign of work.

**Machines of one login (Issues #283 and #385).** The limit is per machine. `huddle machine` prints this machine's ID and name (`huddle machine <name>` sets the name). Huddle keeps the ID in `~/.huddle/machine.json` and records which machine last took active work in an Issue comment. `huddle next` and `huddle status` report it as the last recorded machine with unverified activity. An old comment can still hold shared files and keep the Issue out of automatic resume on other machines. It uses no room there. Issues started before machine claims continue to work as before.

**Transfer from the Player queue.** Stop work for the Issue on the source machine and push its Issue branch normally. Run `huddle next --offer-handoff <issue> <destination-machine-id>` on the source. Huddle checks that the Issue worktree is clean and the local branch tip equals the live branch on origin, then offers that exact snapshot to the named machine. Leave the source worktree alone once the offer is posted. The destination sees the offer in `huddle next` and runs `huddle next --accept-handoff <issue>`. Huddle verifies that the offer still applies to the Issue branch, origin still matches it, and any destination branch or worktree is clean and matches origin. A fresh destination can accept with no local Issue branch. After acceptance, continue from the published branch in the usual Issue worktree. A refusal leaves the current claim and Git state intact. When the remote changes, the source must verify it and offer again. Both machines need a Huddle version that understands handoff offers. Git-ignored files and work in other clones or detached checkouts are outside the worktree check. Neither command resets, pushes, stashes, switches, or creates a Git branch.

**Pause and parked work (Issue #291).** Seen on 2026-11-22: an Issue waiting because staging was on hold kept counting as active (6 of 5 points, so nothing could start or resume), and on another project four Issues of 2 points were all parked (one paused, one waiting for a decision, one a draft waiting for an Issue that could not start for lack of points, one needing 2 points to resume): 8 of 5, a deadlock. Parked work must not hold the Player's capacity. **The Coach records a pause in an Issue comment:** «⏸️ Paused by the Coach: <reason>» with the hidden marker `<!-- huddle-paused -->`; a comment with `<!-- huddle-resumed -->` ends it; the newest of the two wins (`lib/core/pause.mjs`, like the newest claim of `machine.mjs`), and only the Coach's comments count. `huddle pause <n> [--reason <text>]` and `huddle pause <n> --off` leave them, only for the Coach's login, then run `labels --issue <n>`. The board shows `paused` during the pause (Issue #400). An authorized resume comment, including the final step of a list that resumes the Issue, restores the usual label on the next pass. **Parked with no command:** an active Issue with `needs decision`, or whose PR is a draft while one of its «Depends on» Issues is still open and not merged. Not parked: an Issue with changes requested (the Player has to act). `huddle next` treats paused and parked Issues alike: they are out of `used`, `start` and `resume`, are listed apart (`paused` and `parked` in `--json`; «paused: #n (reason)» and «parked: #n (needs decision | waits for #m)» in words), and the allowed files of a parked Issue hold other Issues only when it already has a branch with commits (a PR with commits, or the branch named under «## Branch» on the remote); a clash then reads «shares <file> with #n, which is parked». **An explicit pause takes precedence over a draft waiting for a dependency and holds no files (Issue #300):** a paused Issue never holds its files, with or without commits or a pushed branch, in `huddle next` and in the `blocked` label of `huddle labels` (`holdsFilesOf` reads the one rule, so both agree). A pause is the Coach's decision to leave that work still and to deal with a merge conflict when it comes back; without this a pause could close a circle no scheduler step could break (#318 paused for #311, holding the file #309 needed). When a paused Issue that has commits shares a file with another of the Player's Issues, `huddle next` says once, on its «paused» line: «its files are free; update its branch from the base when it comes back» (`filesFree` in `--json`). `huddle pause <n> --off` puts its files back in play. `schedule` takes this as `parked: 'paused' | 'parked'` and `holds` on an active Issue. **A stop for a dependency (Issue #298).** The parked rule above reads «Depends on», so a session that stops «waiting for #X» writes `- #X` there and turns its open PR/MR into a draft (§18); without it the Issue is never parked and keeps its room. Nothing is edited when the dependency is merged. That draft is the only one Huddle expects: any other draft of an `in progress` Issue is a hidden draft that `huddle next` and `huddle queue` name (Issue #539, §19). **One count:** `used` and the line over the limit read the same total, all the active work (before, a wait showed only the work already running: 4 of 5 beside 8 of 5). The `paused` label replaces the usual board status. If an Issue had already started, the pause written by the CLI records that fact. Before removing an existing «in progress» label from an older pause, reconciliation under the Coach login records the start on the original pause comment. If a different login runs labels or that edit fails, the Issue keeps its start label until the record can be repaired, and reconciliation continues for the rest of the board. The pause still releases its files and capacity. A later successful run under the Coach login records the start and replaces the start label with `paused`. An authorized resume restores that state on the next labels pass, including after a failed label write or when the resume comment was posted separately. A paused review stays out of the Coach's queue.

**Never above the limit (Issue #240).** A request that came back (changes requested) is active work again even while it waits for room or a shared file, so
it counts in `used` and a new start is weighed against it (only a request that waits for an open dependency holds nothing). When `used` is
already above the limit, `schedule` starts nothing, and `next` gives the overall reason in words («Over the limit: 4 at work here and the limit is 3: …») and in `--json` (`over`).

**Parallel reviews (Issue #165).** When several PRs/MRs wait, the Coach's watch reviews them at once, each in a background subagent with
a clean context, up to the Coach's own `huddle limit`, one each (Issue #569; before, `review_capacity` counted effort points). The session names the ones that run each time it reads the queue, `huddle queue --json --reviewing <pr>,<pr>`, and starts more while `room` allows (Issue #572). Each review item of `huddle queue --json` and `queue --wait` carries its Issue's `effort` (2 when it has none). A
subagent follows «Reviewing for the watch» of `/huddle-review`: the whole review, the «🔁 Changes requested» comment when something must
change, and a verdict («ready to merge», «needs changes», «stopped»), but it never approves or merges. The merges stay in the watch's main
session, **one at a time**: before each one, the PR/MR is checked again against the updated base (it still merges cleanly, and its tests
follow the rule of Issue #560, §19, for the base of that moment), because the merge before it may have changed the base; if not, the
Player gets a «🔁 Changes requested» comment to update the branch and nothing is merged. Then the next review that fits starts.

**Standing orders of the Coach (Issue #175).** Claude Code asks before an outward action (a merge, a push) unless the authorization is
written down for good, so a session that read «merge it yourself» in `/huddle-review` could still stop and ask. Seen on 2026-11-15: after
the first Issue of a new repo the session said «if you say merge, I will merge PR #12 to staging, close Issue #4 with huddle land and
update the labels», and waited. The `CLAUDE.md` block now has «Standing orders of the Coach»: in a session whose login is the Coach,
merging into staging (or the default branch when there is none) an Issue PR/MR that passed `/huddle-review`, `huddle land` and `huddle
labels` right after, the PRs/MRs of `/huddle-update` and `/huddle-team`, and starting the watch with `/huddle-watch always` set need no
confirmation. Only `/huddle-release` (staging to production) still waits for the Coach's word. And a Coach who works on an Issue (a team
of one) does not stop after opening the PR/MR: `/huddle-play` runs `/huddle-review` on it right away, which trusts the run just recorded
by the same rule (Issue #560), and merges on all good. A Player who is not the Coach never merges.

**Heartbeats (Issue #181).** Only the session that started the watch or a wait knew it was running; if it hung, closed or lost its context,
nobody could tell. Each round, `huddle queue --wait` writes `{ at, every }` to `huddle-watch-<repo id>.beat` next to the update cache (never in
the repo; `--wait-off` and a stop clear it), and `huddle wait <n>` writes its entry in `huddle-waits-<repo id>.beat`, a map by Issue (a finished
Issue removes its entry). `huddle status [--json]` reads them with no network and no login: the watch is on, stale (older than twice its
interval plus a minute: «the session that ran it is closed or stopped: run /huddle-watch») or off, with whether «always» is set; each wait
is on or stale («run /huddle-play <n>»). `huddle doctor` shows the same lines. `/huddle-watch status` runs `huddle status`, so it answers right
even when its session lost track, and `/huddle-play` with no number adds it to its list.

**One repo, one id (Issue #185).** The per-repo files on the machine (the labels stamp, the watch's stop mark, «always», the heartbeats,
the capacity) are named by an id of the repo's root. It is the hash of the real path (symlinks and 8.3 short names resolved), with forward
slashes and no trailing slash, lower-cased on Windows and macOS, so `d:\x\repo` from VS Code and `D:\x\repo` from a terminal are one repo.
Until 0.9.2 the id hashed the path as it came; a mark or a heartbeat left under that older id (the drive letter in either case) is still
read, and `/huddle-watch off` clears it too.

**The Coach's session decides, and keeps going (Issue #189).** Seen on 2026-11-16: the Coach's session waited about two hours on questions
with an obvious recommended answer (a bundle budget raised a little, a test registry file allowed for three lines, writing the follow-up
Issues it had itself proposed). The `CLAUDE.md` block now says: a question with a clear best answer is not asked; the session takes it,
says in one line what it decided and why (in the chat and as a comment on the Issue or PR/MR), and goes on. Technical and process choices
are its own (limits and budgets, allowed files for its own tests or registries, the order of the work, retargeting, follow-up Issues,
a Player's technical decision); it asks the Coach only about what users see or do, a feature's scope, priorities, money, accounts or
secrets, security or privacy, deleting work or data, and production. `/huddle-decide`, `/huddle-watch`, `/huddle-review` and
`/huddle-issue` follow it. The block also says that «AI Manager» and «developer» in older text mean the Coach and the Player, and
`huddle update` notes the lines of the project's own `CLAUDE.md` text that still use them, which `/huddle-update` rewrites in its PR.

**On time, and a failing round shows (Issue #191).** Seen on 2026-11-16: four PRs became ready between 19:50 and 19:54 UTC, the watch's
last round had been at 19:48, and the Coach's session said «nothing is left in review» at 19:55. The watch was alive but late: each round
read the queue, ran the full labels pass (about 5 minutes on that project) and then slept the whole interval, so rounds came every ~10
minutes. Now a round starts every interval from the start of the previous one (it sleeps only what is left), and the labels pass runs at
most every 15 minutes inside the loop. The heartbeat of the watch and of a Player's wait is written after a round read the queue (or the
Issue) without an error; a failing round keeps the last good time and records `lastError`, which `huddle status` shows («last round
failed … ; last good check …»). And when anyone asks what waits, the Coach's session reads `huddle queue` first, never its memory.

**Wait markers for closed Issues (Issue #281).** New waits record their process ID in the main checkout's heartbeat file. Older
markers without a process ID count as active while their last check is fresh. `huddle land` and `huddle labels --issue <n>` use the
Issue state they already have to clear abandoned markers, including markers in other worktrees and the legacy tool directory.
`huddle clean` also checks the Issue state of abandoned markers before cleaning worktrees, except with `--no-fetch` or
`--dry-run`. A running wait keeps its marker and clears it when it sees the Issue is closed. If cleanup leaves a marker,
the local closure note lets the heartbeat display omit it while the wait is active and point to `huddle wait <n>` if it
becomes abandoned. Heartbeat display does no platform lookup.

**Reviews cost less (Issue #195).** Seen on 2026-11-17: with 19 PRs in review, the Coach's account hit its usage limit twice, because
PRs fell behind the base branch and were reviewed again after each update. Four savings, none of them a change of what is checked:

- **The watch answers a conflict itself, with no tokens.** When `queue --wait` finds a `review` item with `merge: 'conflicting'`, it does
  not wake the Coach's session: it posts on the PR/MR and on its Issue a «🔁 Changes requested: update the branch» comment whose «Prompt
  for Claude Code» block asks the Player to run `git fetch origin` and `git merge origin/<base>` (the staging branch, else the default
  branch), resolve the conflicts, commit the merge, run the full suite once, push and comment «Ready for review again» with the counts and the
  `Tested head:` and `Tested base:` lines, as /huddle-play defines them (Issue #562); then it runs `labels --issue <n>`. It posts once per PR/MR head: a hidden marker in the comment (`<!-- huddle: update requested for <sha> -->`)
  keeps a restarted watch from asking again. The Player's wait picks it up as any request. A `clean` or
  `unknown` item wakes the session as before (GitHub computes `mergeable` lazily, so `unknown` is never treated as a conflict).
- **The Player brings the base in first.** `/huddle-play` merges `origin/<base>` before opening the PR/MR and before «Ready for review
  again», and reports the test counts after that merge, with the record of the run (`Tested head:` and `Tested base:`, Issue #560).
- **A later round reads only what changed.** `/huddle-review` ends each review comment with `Reviewed head: <sha>`; on the next round it
  reads the Player's answer to each item and `git diff <old>..<new>`, not the whole PR again. Which tests it runs is the rule of Issue #560 (§19).
- **Test output is summarized.** The review keeps only the summary lines of the test output (the counts and the failures).

### The Player's watch (Issue #248)

Seen on 2026-11-21: a Player chat in Codex, run with no number, said «no Issue can start» and stopped, while #230 held 2 points with a
Coach request nobody had taken (its per-Issue wait had died with a closed session) and four Issues waited on its files. Now `huddle next`
also lists `resume`: each active Issue with a pending Coach request, keyed `resume:#n:<comment id>`. `huddle next --wait [s] [--seen keys]`
is the Player's watch, like the Coach's: no tokens; every 120 s by default it re-reads the plan and wakes the session (prints
`{ actionable }`) when something not seen can start or must be resumed; `--codex` runs it as a process of its own that queues «Huddle
(Player): … Run $huddle-play and do it» into the Codex chat, and a failed delivery is recorded in its heartbeat and retried next round,
never marked seen. One per harness, Player and repo on a machine (Issue #502, below): under `~/.huddle`, an owner record `{ run, pid, tool, session, stopped }`
changed only under an exclusive lock file, and a heartbeat. Each launch makes a run id and claims before its child starts; the child
gets `--run <id>`. A live, not stopped run refuses a second launch; a dead one frees it. `next --wait-off` marks the run stopped (it
keeps its ownership until it exits). At every round and right before telling anything, a run that is stopped, or that another launch
took over, ends without waking anyone. `huddle status` shows «player watch», with a note when Codex only queued the message (it could
not resume the session). A resume is scheduled like a start: against the work already running (an active Issue whose request was
taken), the limit and the open dependencies, never a Design Issue. An Issue the watch followed is told finished (`actionable.finished`,
key `done:#n`) only when it really closed, and stays pending until a delivery succeeds. Parallel play resumes first, then starts, and
never ends on an empty queue: it keeps that one watch, which replaces the per-Issue waits of parallel play. This holds in Claude Code
as in Codex, by the Coach's decision on #248 (numbered play keeps its per-Issue wait).

**One Player watch per harness (Issue #502).** Decided by the Coach on 2026-12-08. With one watch per person and repo, an Issue that requires Codex woke the Claude Code session that held it, which stopped on it, and the Codex chat never heard of it. Now Claude Code and Codex each keep their own watch (owner and heartbeat files per harness under `~/.huddle`, one shared lock); a second session of the same harness is still refused, and the Coach's watch is unchanged (one per repo, §19). The rule is the pure `routeFor` of `lib/core/player-route.mjs`, with the harness names matched by `harnessMatches` (Issue #486):

- an Issue that requires a harness is told only to that harness's watch; with none running nobody is woken for it, `huddle next` says «waits for Codex: no Codex Player watch is running here» and `huddle status` «waits for a harness: #n for Codex» (from what the last `next` saw, with no network). It is not scheduled meanwhile, so it takes no room from an Issue that can be built;
- any other Issue is told to exactly one watch, the one running longest, and to the other when that one stops;
- a resume goes to the harness that was working on the Issue on this machine (kept when `labels --started` and `take` mark it, also past a stop for a decision) while its watch runs; otherwise the rule above;
- `huddle next` and `next --wait` offer only what is routed to the harness that runs them and list the rest under «Waits» (`--json`: `otherHarness`, each `{ issue, title, kind, to }`, `to: null` when no watch can take it). A session with no watch yet counts as the newest one. A finished Issue and a stalled flow are also told to one watch only. `huddle take <n>` and `/huddle-play <n>` by number are not routed;
- the limit stays one total for the Player, shared by both harnesses; `huddle status` shows one «player watch» line per harness; `next --wait-off` stops only the watch of the harness that runs it;
- a watch that ends to wake its session (Claude Code) keeps its place and its seniority for 10 minutes, so the other is not told the same Issue while the session works the round and starts it again;
- the same record is left by `huddle next` of a session that may work (one with a session id and the Player or Both role) that is offered something to start or resume while its harness has no watch: the first run, or the one after a restart, starts the watch only after the round, so without it both harnesses would be offered the same Issue. The other lists it as waiting; each such `next` renews the 10 minutes, and the watch started afterwards keeps the seniority;
- what a harness is offered (by its watch, or by `next` of a session that may work) stays with it for those 10 minutes while it is still there, also when its watch is silent after a sleep, and takes its points and files before anything is weighed for the other; the decision is taken under one short lock, and a Coach chat, or one with no role, holds nothing (Issue #505);
- while a harness's watch is marked stopped and its process still lives it records no offer and no place, also from a round that was already running, a routing lock that cannot be written does not stop `next`, and only one run at a time takes over a lock left behind (Issue #508);
- a Player watch that starts while a command of the other harness holds the Player lock waits up to 2 seconds for it (the lock names its harness; one of the same harness is refused at once), a takeover left behind by a dead run is cleared within the same attempt, and the wait beats and the main checkout take over a lock left behind in the same safe way (Issue #513); a lock file left empty (its process killed between creating and writing it) is taken over after the same age limit in all three, the main checkout removes its lock only while it is still its own, and `next --wait-off` and the end of a watch run wait briefly for a busy Player lock instead of skipping their cleanup (Issue #524);
- a line under «Required harness» that cannot be read (Issue #494) routes the Issue like any other, so one session still explains it;
- a watch started before this change stays in the old shared files and counts as the watch of its own harness.

**Steps for the person: `huddle steps` (Issue #338).** The list of §13 is read by `huddle steps` (read-only): the current step of every open Issue of the login, the one
the most other work waits for first (the Issues that list it under «Depends on», directly or through others), then the oldest list, one line each («#117 step 1 of 3: open the
Editor on …», with «N other Issues wait for it» when some do); `--json` gives `{ steps: [{ issue, title, step, of, do, see, else, reason, then, waiting, at }] }`. For the
Coach's login only, `huddle steps <n> --done`, `--failed --note "<text>"` and `--skip --note "<text>"` close the current step of Issue `n` with a comment that carries
`<!-- huddle-step-done:i -->`, `huddle-step-failed:i` or `huddle-step-skipped:i` (`i` the step, from 1; the note after «Note:»), then run `labels --issue <n>`; anyone else gets
one line and no change. Closings count only from the Coach's login and only after the newest list, and they close the steps in order, so the next step becomes current. When the
last step closes and every step was done or skipped, none failed, and the list says `resume`, the Issue is put back in play with the very code of `huddle pause <n> --off`
(`putPause` in `lib/cli/run.mjs`: the same resume comment, the same line, the same labels pass). A failed step never resumes the Issue, now or at the end of the list: the output
says to open `/huddle-bug`, as `/huddle-test` does. A list that ends with `none` is only closed.

**When nothing moves (Issue #302).** Seen on 2026-11-22: the Player and the Coach looked stopped for hours, and the person had to ask each chat why (a decision of the Coach, a step only the person could do, and a circle of waits). Now, when `start` and `resume` are both empty and an Issue of the login is open, `huddle next` (text, and `--json` key `stalled`) says why, one line per Issue and who must act: «waits for the Coach: decision on #n» (`needs decision`), «waits for the Coach: review of PR #p (#n)», «waits for you: <first «🙋 Only you» step>» (only when the Issue's last comment, not a Coach prompt, carries that block), «waits for #m» (a dependency, or a shared file with the Issue and the file), «paused: #n (reason)», «last recorded machine: <machine>; activity unverified». It uses only what `next` already read. An Issue in progress with no step for the person is work being done, so the flow is not stalled. A chain of waits that comes back to the same Issue (dependencies, or a file held by an Issue that itself waits) is named: «circular wait: #a → #b → #c → #a», with the link the Coach can break (pause the Issue that holds the file, since a pause frees its files, or change a «Depends on»); `findCycle` in `lib/core/schedule.mjs` is the pure finder. `next` keeps the summary in the shared folder, so `huddle status` repeats it in one line («the flow waits for: …») for an hour, with no network call. The Player's watch (`next --wait`) takes the state of its first round as the baseline and wakes the session once when the set of reasons then changes: `actionable.stalled` and its key `stalled:<hash of the reasons>`, so the same set is not told twice and a changed set is.

**An Issue that waits only for a file uses no room (Issue #303).** Seen on 2026-11-22: #257 counted 2 points while it could do nothing (it waited for #273, which shares its allowed folder), so the project showed 6 of 5 points and Issues that could have started waited for room. Now an active Issue whose only reason to wait is a file held by another Issue that counts (a request that came back and would resume if the file were free) does not count in `used`: `huddle next` lists it apart as «waits for files: #n (file, #m)» (`--json`: `waitsForFiles`, each `{ issue, file, holder, effort }`), it keeps its place and its files, and when the holder is done it counts again and resumes as before. It keeps its reason under «Waits» and in the stalled block of Issue #302. The holder is the one already running or the older Issue; two Issues never wait for each other's files: a circle of file waits is resolved by the order the scheduler already uses (the older Issue number goes first) and the output says so (`fileWaitCircles`). A holder that itself waits does not count. A wait for a dependency or for room counts as before, and the board's labels (`blocked`, Issues #250 and #294) do not change: there is no new label. The pure settling is `settleFileWaits` in `lib/core/schedule.mjs`; `schedule` takes `fileWait: true` on an active Issue (no room, files still held).

**A new Player session after a closed chat or a restart (Issue #304).** The Player's watch takes over from a dead owner with no question: `holds` now asks that the owner's pid runs, that it started no earlier than the last boot (a pid can be reused by another program after a restart), and that its beat, or its claim before the first beat, is fresh (twice its interval plus a minute); the owner record carries `at`. Only a live owner that still shows life refuses a second launch. A new case of `resume`: an Issue of this login that is active on this machine (`in progress`, or its request taken), has a branch with commits (local, ahead of the base, or a PR/MR with commits), is not paused, parked, in review or claimed by another machine (Issue #283), and whose worker is gone, is listed in `huddle next --json` under `resume` with `kind: "interrupted"`, its `branch` and the key `resume:#n:interrupted`; the Coach's requests carry `kind: "request"`. It is weighed like any resume (capacity, files, dependencies; never a Design Issue). «Worker is gone» is decided by the pure `workerGone` (`lib/core/machine.mjs`) from three signs and no network: a per-Issue worker mark `{ session, tool, at }` that `labels --started` and `take` leave in the shared folder (cleared by `--needs-decision`; an Issue whose PR/MR is ready for review, paused or parked is not active, so its mark is ignored); the Issue's own activity (the last commit of its branch and the touch of its worktree, from local git); and the last boot. Gone when all the signs are older than the last boot, or, in a session other than the marked one, there has been no sign for 15 minutes. The marked session itself is never gone for its own check. The mark and the idle window were chosen over a process id because the worker is a chat, whose pid no command of Huddle can see; edits not yet committed count as activity too (Issue #308): the newest modification time of the worktree's changed files (`git status --porcelain`, tracked and untracked, never ignored files or `node_modules`; stat only, no file is read) joins the last commit and the touch of the worktree, so a chat that edits for 15 minutes without committing is not offered as interrupted. The key of the entry is `resume:#n:interrupted:<hash>`, the hash of the branch's last commit and the worker mark (session and time), so a later interruption of the same Issue is a new key and wakes a long-running Player watch again, while the same one is told once. `huddle take <n>` with no request waiting claims an interrupted Issue for this session (a mark and the machine claim) and says to continue it in its worktree: run the tests, finish what the Issue asks and open the PR/MR; a plain `take` with nothing to resume still prints nothing.

**Uncommitted work is interrupted work too (Issue #514).** Decided by the Coach on 2026-12-08 (resume by itself, and show it in unstick), after a session was cut off with many changed files and no commit: nothing was offered and the Issues that share its files waited. An active Issue whose branch has no commit ahead of the base and no PR/MR commits is interrupted as well when its worktree on this machine holds uncommitted or untracked changes (`git status`; ignored files and `node_modules` do not count). A clean worktree with no commit is not offered, and neither is a branch with no worktree here. The same `workerGone` rule protects a working session: the marked session is never offered its own work, and another one only after 15 minutes with no sign (a changed or untracked file, the folder of a deleted one, a touched worktree, the mark) or after a restart. It is weighed and routed like any resume. The entry carries `uncommitted: true` and the `worktree` path (also when the branch has commits and the worktree is dirty); `huddle next`, `huddle take` and `/huddle-play` say to go on in that same folder and commit what is there first (never a secret), and never to reset, clean, stash or recreate it. A listed entry can be old, so `/huddle-play` only enters the folder at first: it commits after `take` has said, to this session, that the Issue was interrupted. Huddle itself only reads that folder. `huddle unstick` lists work left behind as `interrupted` (Issue #515, below), with or without a worker mark; it also counts recent file changes before it calls a marked holder gone.

**Every sign of activity (Issue #517).** A working session must not read as gone, and the person's own files are not an Issue's work. `git status` is run with `-z`, so a name with accents or spaces is read as it is on disk, and without the optional index lock (`GIT_OPTIONAL_LOCKS=0`, what `--no-optional-locks` sets), so a look never makes a live `git add` or commit fail. A path that is gone (a deleted file or folder, the old name of a rename) counts by the time of the nearest folder that is still there. In the main checkout an untracked file counts as uncommitted work only when «Allowed files» covers it (the file, a folder that holds it, or a `*` or `**` pattern); a recent change to any file there still counts as activity. The entry then carries `main: true`, and `next`, `take` and the request of `unstick` say to commit only the Issue's own changes and to leave every other file as it is. A request posted by `--apply interrupted` can wait while the session thought gone starts editing again: `huddle next` and `huddle take` read the activity again and, for any session but the marked one, do not hand it over while there is a sign within the idle time (the Issue keeps its points and files). `--apply interrupted` refuses an Issue that nobody in the team is assigned to, because no `huddle next` would offer the request. **The main checkout, and one limit (Issue #525).** In the main checkout, a changed file counts as uncommitted work only when «Allowed files» covers it, whether it is tracked or not, so a person's own edit to a tracked file outside the Issue never makes the resume say to commit around it; `SKILL.md` («Continue an Issue») carries the same instruction as `take`. **Limit:** deleting a whole untracked folder leaves no entry in `git status` and no file to read a time from, and Huddle does not scan the checkout's folders for a change time (it would cost a walk of the tree, and the main checkout's folder time also moves with the person's own files). A session whose only recent work was that deletion can read as idle after the idle time and be offered for resume; the mark of its worker and its commits still count.

**Interrupted Issues across logins (Issue #318).** An interrupted Issue of this login gives way to another login's active Issue only when that Issue has a lower number (`yields` in `lib/core/schedule.mjs`); the other login reads the same rule from its side, so one of the two always resumes. A foreign holder that waits for a decision holds no file here. **The words (Issue #329):** `crossLoginCircles` (key `crossLoginCircles` in `--json`, same shape) says «interrupted in a circle across logins: #n (login) and #m (login) share <file>; #n goes first, #m waits for it» only when the foreign Issue is interrupted too (each side yields to the other); for an Issue that is simply active, which is every foreign Issue `huddle next` reads today (it knows them by the label `in progress` alone), it says «#m waits for #n, which runs for <login>: they share <file> and #n has the lower number». Words only: no decision of the scheduler changes.

**Active work holds its files against every Player (Issue #313).** `holdsFiles` work (in progress, or a request that came back) holds its allowed files against the candidates of EVERY login, not only of the same person: in a project where Issues of different people edit the same scene or prefabs, they no longer collide at merge. The candidates and the room stay per login: a holder of another login is passed to `schedule` as `forLogin` (that login), so it holds files but never uses this login's room (`used` is unchanged), and the wait reads «shares <file> with #n, which runs for <login>». Two candidates that have not started never block each other, whatever their logins. What it reads, with no new call: `fileWaits` takes the holders from `all` (the board, `huddle labels`, which also applies the pause and parking rule of Issues #291 and #300 to other logins through the `parked` map, so another person's explicitly paused Issue holds nothing). `nextPlan` (`huddle next`) starts with other Players' «in progress» Issues. It reads their Issue comments only when their allowed files overlap work this Player can start or resume, so an older pause that still carries a start label releases its files for every Player. A scoped `labels --issue` run reads the holders and waiters of every login that share a file. Same-login behaviour is unchanged.

**An Issue that needs a tool open on the person's checkout (Issue #339).** Asked by the Coach on 2026-11-24 in a real project that uses a game engine's editor: the tool is open on the main checkout, the only one the sessions' tools see, and an Issue worked in its own worktree cannot use it, so Players stopped and the person opened the branch by hand. The Task template has an optional `## Needs` section (after «How to test in staging»); a line `- Editor: <tool>` (or plain `- Editor`; `- Unity Editor` is an alias of `- Editor: Unity`) marks the Issue, and `needsTool` in `lib/core/tool-slot.mjs` reads it, with the tool's name or none as data. An Issue without the section behaves as before. **The slot is exclusive per login:** the main checkout is one slot, whatever the tool. An Issue that needs a tool starts only when no other Issue of the login is active (running, or a request resuming); while it holds the slot no other Issue of that login starts. `huddle next` says «waits for the tool: #n is running» or «waits for the tool: #m uses it»; other logins, parked work and work on another machine are not counted, and a resume is held only when it needs the tool itself. The slot is held from the Issue's start until it verifies the return after its test steps are closed (done, failed or skipped), or until it ends when it has none (`schedule` takes `toolHolders`, read in `nextPlan` from the Issues that need a tool and are active or have open steps); the Issue counts one, like any other. **A clean main checkout, or one question.** Before switching, the session reads `git status --porcelain`, the current branch and whether the tool is connected. Changes not committed: it NEVER stashes, resets or switches; it stops and posts ONE step (§13, `huddle steps <n> --post`) with the choices «commit them», «save them aside with a stash and I will give them back», «wait»; only a «stash» answer lets it stash, and it gives the stash back after the return. A branch that is neither the base nor the Issue's is one question too, one at a time. **The detector is pluggable:** `DETECTORS` maps a tool name to a small function and `toolState` answers `connected`, `not connected` or `unknown`; the first entry is for a game engine's editor (seen through the sessions' tools for it), any other or unnamed tool is `unknown`, which always gives the step «Open <tool> on the main checkout» (asked once: it goes on when the person closes it). A new tool is a new entry, with no change anywhere else. **Work, then leave it ready:** the session switches the main checkout to the Issue's branch (created there from `origin/<base>`, with no worktree), works through the tools for it, commits and pushes as always, and ends with the test steps for the person; nothing else touches the checkout while they are open. **An Issue that closes while its steps are open:** it closes when its PR lands in staging, usually while the person is testing, so the slot cannot depend on the Issue being open. `steps --post` for a tool Issue records it in the shared folder (`huddle-toolslot-<id>.json`, this machine, as the main checkout is); the record holds the slot (`next`: «waits for the tool: #n (closed, its test steps are still open) uses it»), keeps its steps listed by `huddle steps` and closable by the Coach, and stays held until a verified return after the last step closes (the record stores the login that wrote it and counts only for that login, a record without one counts for every login; an Issue that is gone is dropped with one line, any other read failure keeps it held with the test step state unconfirmed, an unreadable file is ignored with one line); a closed Issue that is not in the record is still refused. **It returns by itself:** Closing the final test step records a pending return, while the closing attempt itself reserves the slot even if it was interrupted before recording the outcome. The session that closes the step or a later session on this machine finds the handoff in the `returns` field of `huddle next --json` or `huddle steps --json`. The session fast-forwards the base branch in the main checkout and runs `huddle steps <n> --return`. That command fetches origin and verifies the actual main checkout is clean, on the base, and up to date before releasing the slot. Uncommitted changes, a moved branch, or a failed return keep the slot held. The session asks one question and forces nothing. Before switching to the Issue branch, use `huddle steps <n> --post <file> --preflight` for setup questions. Add `--checkout-changes` for the uncommitted-changes question. The Coach's `/huddle-steps` uses that record to ask for Commit, Stash or Wait. Commit checks the checkout is clean before closing, Wait leaves the question pending, and Stash parks the Issue until the choice is carried out. When the Coach has recorded the person's explicit stash choice, `huddle steps <n> --stash` records a unique tag in the shared folder before saving the changes and pins the exact stash commit for recovery. The return verifies the clean base before restoring that commit and releases the slot after restoration succeeds. An interrupted or conflicting restoration keeps the record. A clean checkout can retry the exact restore. A dirty checkout requires checking the saved changes with the person, resolving conflicts, and recording their confirmation with `--return --confirm-restored`. The stash remains available as a backup. The library is pure (`checkoutPlan`, `returnPlan` and `verifyReturn` take a fake status, branch and detector answer and return the commands and the one step); the session runs the commands, as `skills/huddle-play/parallel.md` says (section 7).

**In Codex (Issue #404).** The room is filled in parallel: one subagent per Issue in `start`, and the watch's reviews too, one subagent per PR, up to the same limit; see §25.

**Unsticking an Issue (Issue #470).** Asked by the Coach on 2026-12-06: an Issue gets stuck (it cannot be taken, it waits for a decision that was already answered, its labels contradict each other) and the Coach finds out why by reading comments and labels by hand, and cannot fix it by editing labels, because Huddle puts them back. `huddle unstick [<issue>] [--json]` is the diagnosis: one finding for each stuck open Issue (or for the one named), each with `id`, `issue`, `cause` (plain words), `fix` and `safe` (the fix is reversible and inside Huddle's own state; otherwise it needs the Coach's word), sorted by Issue number. It is read-only: it changes nothing on the platform and nothing on disk. With nothing stuck it prints «Nothing is stuck.» (or «Nothing is stuck in #n.»). A login that is not the Coach (`ai_manager`) is refused with «huddle unstick is for the Coach». The rules are in `lib/core/unstick.mjs` (pure: it gets the state already read), the reading is in `lib/cli/run.mjs`. This command only says what they are; `--fix` and `--apply` (below) apply them.

| `id` | It shows when | Fix | Safe |
|---|---|---|---|
| `labels` | A label is wrong for the Issue's state, so the next labels pass (§22, the same plan) would take it off. A label that is only missing is not a finding. | `huddle labels --issue <n>` | yes |
| `stale-decision` | «needs decision» is on and a Coach answer is newer than the Player's question. It replaces `labels` for that Issue. | the labels pass clears it | yes |
| `dead-dependency` | A «Depends on» entry is not an Issue, or is closed without a merged PR/MR that closed it (for example «not planned»). | remove or replace the entry | needs the Coach's word |
| `circle` | A circular wait through «Depends on» (the cycle and the «to break it» text of `schedule.mjs`, §24 «When nothing moves»). One finding, on the lowest Issue of the circle. | change a «Depends on» | needs the Coach's word |
| `empty-start` | «in progress» with no branch (local or on the remote), no commit and no open PR/MR. | send it back to `assigned` | yes |
| `gone-holder` | The Issue is held by a session on this machine that no longer answers (its worker mark and the Issue's activity, the rule of `huddle next`, Issue #304). | another session takes it over, or it is given back | needs the Coach's word |
| `interrupted` | An «in progress» Issue that `huddle next` would resume as interrupted on this machine (uncommitted work, or commits) and that has no open PR/MR. It replaces `gone-holder` for that Issue. | post a request to resume it | needs the Coach's word |
| `bad-assignee` | An assignee is not in `assignees` of `huddle.json`. | assign it to someone in the team, or add the login | needs the Coach's word |
| `waits-for-steps` | A «waits for you» Issue whose step list still has a pending step and whose session ended (Issue #549). It replaces `interrupted` and `gone-holder` for that Issue: the work waits for the person on purpose. | nothing to apply: the person does the step, which the Coach's `/huddle-steps` asks | nothing to apply |

A finding with nothing to apply carries `nothing: true` in the JSON of `huddle unstick --json` (Issue #551), today only `waits-for-steps`. `/huddle-unstick` only reports it, in one line with the step the Issue waits for, and never asks the Coach about it: the person's steps go through `/huddle-steps` (`$huddle-steps` in Codex). `--fix` never applies it and `--apply waits-for-steps` is refused.

**Fixing what is stuck (Issue #471).** Asked by the Coach on 2026-12-06: an emergency command that fixes what is safe and asks about the rest. `huddle unstick [<issue>] --fix` applies only the findings marked safe (`labels`, `stale-decision`, `empty-start`); `huddle unstick <issue> --apply <id>[=<value>]` applies one finding that needs the Coach's word, and only that one. Both read the findings again just before they write, so a fix that someone made meanwhile changes nothing and says so (`--fix`: «Nothing to fix: no safe finding.»; `--apply`: «#n has no current <id> finding; nothing changed.»), and running either twice changes nothing the second time. An id that is not one of the nine findings is refused, and so is `waits-for-steps`, which has nothing to apply. Only the Coach's login runs them («huddle unstick is for the Coach»). Each applied fix leaves one comment on the Issue, «🔧 Unstuck by the Coach: <cause>», with what was done and the marker `<!-- huddle-unstick: <id> -->`, and then runs `huddle labels --issue <n>`. No fix merges, closes or reopens an Issue, edits a PR/MR or deletes a branch or any work.

| `id` | What the fix does |
|---|---|
| `labels`, `stale-decision` | The labels pass for that Issue, which takes off the labels that do not fit. |
| `empty-start` | Takes off `in progress`, puts `assigned` back and ends the worker mark. |
| `dead-dependency` | Edits only the Issue's «Depends on»: it takes out the entries that are not Issues or were closed without a merged PR/MR, or with `=<n>` replaces them with Issue `n` (it must be an Issue). The rest of the body is kept byte for byte. |
| `circle` | Pauses the Issue the finding names (`huddle pause`), through the same comment as `huddle pause`; an Issue already paused is left as it is. `huddle pause <n> --off` undoes it. |
| `gone-holder` | Ends the worker mark of the session that no longer answers, so another session may take the Issue. No branch and no commit is touched. |
| `interrupted` | Posts the fix's one comment with a «Prompt for Claude Code» block, so it is a request of the Coach: `huddle next` and the Player watch offer it and `take` hands it to a session, which goes on in the existing worktree (and commits what is there first). No branch, commit, file or worker mark is touched, and once the request waits the finding is gone. |
| `bad-assignee` | Takes off every assignee that is not in `assignees` of `huddle.json` (the platform adapters' `unassign(n, login)`; the people who are in the team stay). With `=<login>` it also gives the Issue to that login, which must be in `assignees`; any other login is refused and nothing changes. Once fixed, the finding is gone, so running it again changes nothing. |

**Abandoned work, and paused Issues (Issue #515).** Decided by the Coach on 2026-12-08: abandoned work shows in `unstick` with what it holds back. The `interrupted` finding follows `huddle next`: the same signs and idle time (Issues #304 and #514), never the session that holds the mark, and not an Issue that is paused, parked, waiting for a dependency, answered by a pending request or claimed by another machine. Its cause names the worktree or the branch, never with an absolute path, so the folders of the machine stay out of what is posted (from `.claude/worktrees/` on, «the main checkout», or the folder's name alone), and the Issues that wait: those that list it under «Depends on», and those not started that share an allowed file with it. `gone-holder` stays for a gone session that left nothing of this kind (for example with an open PR/MR). The `labels` finding is computed with what the labels pass gives `plan` (the paused and parked Issues and the resumed starts), so a paused or parked Issue that the pass would leave as it is gets no finding. With one Issue named, `unstick` also reads the Issues that share an allowed file with it.

The Coach's skill `/huddle-unstick` (`$huddle-unstick` in Codex, `skills/huddle-unstick/SKILL.md`) runs the diagnosis, applies the safe fixes with `--fix`, asks each finding that needs a word as a multiple choice (the Issue number and title, its area, what is held, the recommended fix first, what each option changes and what stays blocked) and applies the chosen ones with `--apply`; a finding with `nothing: true` is only reported, never asked.

When `huddle next` prints its «Stalled: nothing can start or resume.» block (Issue #302) it ends with one pointer line: «To see why an Issue is stuck and the fix, run: huddle unstick». With no stalled flow there is no such line.

## 25. OpenAI Codex

(The room of §24 is filled in parallel in Codex too: Issue #404, below.)

**Parallel work in Codex (Issue #404).** Measured on 2026-11-30 from 131 Codex sessions of the last 14 days (`$CODEX_HOME/sessions`): 347 `spawn_agent` calls in 59 sessions
(at most 65 in one), but 8,156 `wait_agent` and 2,173 `wait` calls, so most of the time goes to waiting and polling, and Issues were often handed out one at a time. Codex clients have
`spawn_agent`, `wait_agent`, `followup_task` and `list_agents`, so subagents run in the background. Decided by the Coach: `$huddle-play` with no number launches one subagent per Issue in
`start` up to the limit (§24) in one step and refills it as soon as one ends; without background subagents it says so with evidence and uses several Codex threads, never a silent sequential
fallback. The Coach's watch and `$huddle-review` review independent PRs in parallel, one subagent per PR and as many at once as the same limit allows, keeping the one-watch rule, the merge order of shared files and «Depends on», and the
standing orders; merges stay one at a time. A worktree of Huddle's own repo needs no dependency install (no runtime dependencies); in a project with packages, `huddle packages`
(§16) reuses what is installed.

**The number in Codex (Issue #572).** The reminder, the question and the plain-words rule of §24 are the same in Codex. The question uses `request_user_input`, else
`request_user_input_async`, else a numbered list. Both commands write in the person's home folder, which Codex's sandbox does not allow: `huddle limit --ask` its record in `~/.huddle`, and `huddle limit <n>` the
number there and the cap in Codex's own `config.toml`. So the session runs both outside the sandbox, with Codex's approval; the session start, `/huddle-setup` and `/huddle-update` say it.
An ask that is not on record would come back in every new session, so when `huddle limit --ask` cannot write it, it still gives the question and says so, in words and in
`notRecorded` of `--json`: run it once more with approval before asking the person, go by that answer, and ask only once in the session, recorded or not. When the disk is full the
approval changes nothing, so it only says that a later session may ask again.

A Coach or Both session can use `$huddle-pending` to retrieve pending decisions and steps on demand (§19). It uses the shared
question workflow, presents one Codex question at a time and records the submitted answer before presenting the next one.

Codex runs the same session-start cleanup as Claude Code. It considers this repo's Git-registered Codex worktrees and Huddle's
marked temporary folders, following the eligibility checks and `clean_worktrees` setting in §16.

Decided by the Coach on 2026-11-20: Huddle also runs in OpenAI Codex. The first delivery is for **Players**; the Coach stays in Claude Code
(the watch, parallel reviews, releases), and Design Issues stay in Claude Code (they need Claude Design). One repo serves both tools: the
same skills, the same `huddle` command and the same marketplace file. Sessions of the two tools never talk to each other directly: they talk
through GitHub or GitLab (Issues, PRs/MRs, comments, labels), so one person can run the Coach in Claude Code and Players in Codex at the
same time, on two plans.

**What was proven on a real Codex (Issue #199).** `codex-cli 0.171.0-alpha.13`, bundled with the VS Code extension (not on the PATH:
`<extension>/bin/windows-x86_64/codex.exe`), on Windows, 2026-11-20:

- **No Codex manifest is needed.** `codex plugin marketplace add <path or owner/repo>` reads `.claude-plugin/marketplace.json` as it is,
  and `codex plugin add huddle@huddle` installs the plugin («installed, enabled 0.9.5»). From GitHub:
  `codex plugin marketplace add SrProfessional/Huddle`, then `codex plugin add huddle@huddle`. Updating: `codex plugin marketplace upgrade
  huddle`, then `codex plugin add huddle@huddle` again. There must be no `plugin.json` at the repo root (openai/codex#39895: Codex then
  drops every hook of the plugin silently); a test keeps it so.
- **The skills load** as `huddle:huddle-play` and so on (`codex debug prompt-input` lists all eleven). Codex gives the model the folder of
  the plugin's `skills/`, but it does not replace `${CLAUDE_PLUGIN_ROOT}` inside a `SKILL.md`.
- **The session-start hook runs** (`hooks/hooks.json`, the same file Claude Code reads). Codex runs it through `cmd.exe` on Windows, replaces
  `${CLAUDE_PLUGIN_ROOT}` in the command itself, and sets both `PLUGIN_ROOT` and `CLAUDE_PLUGIN_ROOT` to the installed plugin folder. Its
  input is `{ session_id, transcript_path: null, cwd, hook_event_name: "SessionStart", model, permission_mode, source }`. The
  `hookSpecificOutput.additionalContext` it prints reaches the model (asked, the model quoted it back).
- **The hook must be trusted once in terminal Codex.** The VS Code chat has no `/hooks`, but terminal Codex shares its configuration:
  start it with `codex --no-daemon` (or the extension's executable on Windows) and choose «Review hooks» at «Hooks need review», or type
  `/hooks`. Then **SessionStart**, Enter, the row whose Source is `Plugin - huddle@huddle`, and `t` (the last line of the screen says «t trust»). There is no
  «Trust» button, the row does not name the plugin, and in the first list `t` trusts the hooks of every plugin. Checked for Issue #573 in the source of Codex 0.180.0, the newest on
  2026-12-23 (`codex-rs/tui/src/bottom_pane/hooks_browser_view.rs`, `startup_hooks_review.rs`). The words and the key can change, so the guides also say that the last line
  names the key. Codex skips an untrusted hook, and a changed hook needs trust again. Trust was given
  this way on 2026-11-20 and checked with a `codex exec` run with no bypass: the model quoted the hook's line.
  `huddle doctor` says whether it is trusted (Issue #579, below).
- **The model.** A ChatGPT account may refuse the model set in the Player's `config.toml` («The 'gpt-5.5' model is not supported when using
  Codex with a ChatGPT account»); `codex debug models` lists the ones offered.
- **Waking a Codex session (Issue #201).** `codex queue --thread <id> --message <text>` queues a message into a session; with the session
  open in the VS Code extension, the chat took the message and answered it by itself (2026-11-20, twice: once from `codex queue`, once from
  Huddle's own `codexQueue`). `--resume` warns «could not resume thread … start a local daemon» and the message is still delivered. The
  commands the Codex agent runs get the session id as `CODEX_THREAD_ID` (and `CODEX_HOME`, `CODEX_VERSION`), not `PLUGIN_ROOT`.

**The hook in Codex.** `huddle` tells Codex apart by `PLUGIN_ROOT`, which only Codex sets (`toolOf` in `lib/cli/main.mjs`). In Codex the
hook always adds one line of context, even when nothing waits: «Huddle (OpenAI Codex): the huddle command is node "<plugin>/bin/huddle".
Where a Huddle skill writes node "${CLAUDE_PLUGIN_ROOT}/bin/huddle", run that instead.» In Claude Code the hook's output does not change. The Coach's `/huddle-watch always` mark never asks a Codex session to start the watch
(the same login may play there): the watch runs in Claude Code.

Issue #410 (the wake of both watches in Codex, one unread per watch, as a pointer to the current state) is in §19.

Issue #415 (only the skills' first read, `--wake-read`, clears the unread wake; ignored with `--wait`, Issue #417) is in §19.

**The wait in Codex (Issue #201).** `huddle wait <n> --codex`, run by the Codex agent, starts the same wait as a process of its own,
tagged with `--codex-thread <CODEX_THREAD_ID>`, and returns at once (a Codex command must not block the session). That process polls as
`huddle wait` always does, with no tokens; when the Coach leaves a request it queues «Huddle: the Coach left a request on Issue #n (<url>). Run
$huddle-play n and follow it.» into the session, and when the Issue is finished it queues one line saying so. `--codex` outside a Codex
session (no `CODEX_THREAD_ID`) says so and exits 1. `findCodex` finds the command: the `codex` on the PATH (not an npm `.cmd` shim, which
would need a shell), else the newest one bundled with the OpenAI extension under `~/.vscode`, `~/.vscode-insiders` or `~/.cursor`. If the
session is closed, the message waits in its queue, and the next session start says a request waits, as in Claude Code.

**The skills in Codex (Issue #201).** `/huddle-play` has one paragraph for Codex: the `huddle` command the session start named, a plain
`git worktree add` instead of `EnterWorktree`, `huddle wait <n> --codex` for every background wait, a Design Issue that stops («this Issue
is done in Claude Code (it needs Claude Design)»), and **no review or merge in Codex**, even on the Coach's login (a team of one keeps the
Coach in Claude Code, whose watch reviews). The Coach's skills (decide, review, watch, release, issue, bug, areas, team) stop in Codex with one
line: «/huddle-<name> runs in Claude Code, where the Coach works.»

**The Codex sandbox (Issue #202).** Proven on 2026-11-20 with `codex exec --sandbox workspace-write`: `CODEX_SANDBOX_NETWORK_DISABLED=1`
is set and `gh` cannot even start (`spawnSync gh EPERM`), so every command that reaches the platform needs network access, which the
Player approves when Codex asks; a detached child started by the agent's command did outlive it (it wrote its file 20 s later). So
`huddle wait <n> --codex` refuses with one clear line when `CODEX_SANDBOX_NETWORK_DISABLED` is `1` («run it again with network access:
approve it when Codex asks»), and `/huddle-play` says the same for `git fetch`, `git push`, `gh`, `glab` and `huddle`. The team guide's
«A mixed team» section gives the Player's setup.

**The GitLab template test in Codex (Issue #207).** Inside the Codex sandbox, the four runtime checks in `test/templates/gitlab-job.test.mjs`
failed with `spawnSync sh ENOENT`; outside the sandbox, after network access was approved and Git's `sh` was on `PATH`, all seven passed.

**The language (Issue #209).** Seen on 2026-11-20: a Codex session opened with only `$huddle-play 207` answered a Spanish-speaking
Player in English: there were no words to go by, Windows said `en-US` and no `language` was set. Now the session start names the language
(§6), so the first answer is in it.

**One watch per repo, whatever the tool (Issue #211).** Decided by the Coach on 2026-11-20: with Claude Code and Codex open at once on the
Coach's login, the first session that turns the watch on reviews and merges; the other says so and does not start. The per-repo files
(«always», the stop mark, the heartbeats, the capacity, and now the owner) live in one tool-neutral folder, `~/.huddle`; the old folder
next to a tool's update cache is still read, as the old ids are (#185), so an «always» set before is kept. `queue --wait` writes the owner
(`{ tool, session }`: `CODEX_THREAD_ID` in Codex, else `CLAUDE_CODE_SESSION_ID`). Another session's `queue --wait` stops with «The watch
already runs in <tool> (another session), last check <ago>: this session does not start a second one.» while the owner's heartbeat is
fresh, or while the owner reviews: when the watch returns items it keeps the watch for 45 minutes, since the loop ends while its session
reviews. The owning session may restart a stopped watch. `queue --wait-off` from an authorized Coach session frees it, and `huddle status` names the tool.

**A Codex watch never outlives its chat or its plugin (Issue #438).** The Codex watches (Coach and Player) stop and free the watch when their thread is gone or a newer plugin is installed, and a new `$huddle-play` or `$huddle-watch` in another thread takes over, with no question, a watch whose last delivery failed. See §19 for the rules and how `huddle status` shows them. A watch that stops as older tells its session to reload (`message` in its output, Issue #445), and the session does not restart it before that.

**The watch in Codex (Issues #212 and #402).** `queue --wait <s> [--seen <keys>] --codex` starts a detached process and returns.
The launcher claims one run under a per-repo lock, records its PID, and gives the child the run it must still own before it polls
or wakes the chat. The Coach login, session role, network and existing review take-over checks apply before a new run starts.
When work waits, the process queues «Huddle's watch: N item(s) wait for the Coach (seen keys: …). Run $huddle-watch and review them.»
With «always», it keeps checking after delivery, including successful chat resumption, and avoids repeating notices while their
items remain pending. A queued-only delivery is noted in status and a failed delivery is retried. Without «always», the existing
one-time review handoff applies after a successful resume.

A Codex Coach or Both session with «always» gets standing instructions from the session-start hook to run
`queue --wait --codex --ensure` at the start of subsequent turns and watch wakes. It preserves the last interval, skips a live
watch, recovers a dead run even if its last heartbeat is fresh, and respects both «off» and another session's review lease.
`huddle status` and `huddle doctor` report the last observed check alongside the reason for an interrupted watch: exited process,
machine restart, expired heartbeat or an expired review handoff. This is the time of the last observed check, since a process
that was killed may have had no opportunity to record an exact exit time. The recovery check never needs a manual take-over
of an otherwise live process or review. The guided skill uses the same check after a wake.

**The Coach's skills in Codex (Issue #213).** The stop lines of #201 go: decide, review, release, issue, bug, areas and team work in Codex,
each with one note: the `huddle` command the session start named, `git worktree add` for worktrees, and network access for `gh`, `glab`,
`git push` and `huddle`. `parallel.md` says a subagent is a Codex subagent there. What still needs Claude Code: a Design Issue (`/huddle-play`
stops) and a design PR in review (`/huddle-review` stops: it needs Claude Design to look at). `/huddle-play` on the Coach's login reviews and
merges in Codex as in Claude Code, unless another session holds the watch (#211), which reviews instead.

**A set-up repo comes nearly ready in Codex (Issue #215).** Proven on 2026-11-20 (codex-cli 0.171, an isolated `CODEX_HOME`): in a trusted
project, a repo file `.codex/config.toml` with `[marketplaces.huddle]` (git, `https://github.com/SrProfessional/Huddle.git`) and
`[plugins."huddle@huddle"] enabled = true` makes Codex see the marketplace in that repo only; after one `codex plugin marketplace upgrade
huddle` it lists `huddle@huddle  installed, enabled`, and outside the repo it is not listed. Setup and update write that file (the project's
own tables kept, the Huddle ones added once; a hand-written `huddle` marketplace with another source is kept and reported). What stays per
machine: trusting the project, that one command, and trusting the hook (#207). `huddle doctor` shows a «codex» line when `findCodex` finds a
Codex: ✔ when its `CODEX_HOME/plugins/cache/huddle` exists, ⚠ with the command otherwise, and a Claude Code session start says the ⚠ once per
repo. Not checked: whether the VS Code extension runs the upgrade by itself when it opens the repo.

**The doctor says whether the hook is trusted (Issue #579).** Without the trust Huddle looks installed in Codex and never starts, and Codex says nothing in the chat of VS Code.
So `huddle doctor` has a «codex hook» line next to «Huddle is installed in Codex too», with the steps in plain words. There is none on a computer with no Codex, or with no
Huddle in it. Checked in the [documentation](https://learn.chatgpt.com/docs/hooks) and in the source of Codex 0.180.0 (`codex-rs/hooks/src/engine/discovery.rs`,
`plugin_trust.rs` and `plugin_fingerprint.rs`), and against the answers of a real Codex 0.180.0-alpha.5 in an empty `CODEX_HOME`:

- The trust is in the person's `config.toml`, in `[hooks.state."huddle@huddle:hooks/hooks.json:session_start:0:0"]`. `trusted_hash` is of what `hooks.json` declares (the start
  sources, the command, the timeout). Since Codex 0.164 `trusted_content_hash` is of all the files of the installed plugin, so **every update of Huddle asks for the trust again**.
  A trust from before 0.164 has only the first; a newer Codex then notes the files it finds the first time in `.hook-trust/`.
- `hookTrust` in `lib/setup/codex-config.mjs` computes both for the version that Codex runs. ✔ only when all that Codex keeps matches. No trust, one that belongs to another version, and
  a hook that was turned off are ⚠, each with its text. So is a Codex with its hooks or its plugins turned off (`hooks`, or its older name `codex_hooks`, and `plugins` under `[features]`) or with the
  Huddle plugin turned off (`enabled` under `[plugins."huddle@huddle"]`): the trust is of no use then, and the line says what to change and where (Issue #586). The `.codex/config.toml` of the project
  wins over the person's file, but only when Codex trusts the project (`[projects."<path>"]`), as in Codex itself. Settings that an organization or the system gives are not read. What cannot be read, or is written in a way that Huddle does not know, is «could not check», with the reason, never ✔.
- It does not start Codex to ask it: that could write the note of `.hook-trust/`, which is part of the trust. Huddle never writes the trust and never suggests a way around it: it
  is a security control of Codex, and only the person gives it.

**A session that starts with `/clear` (Issue #579).** Both tools start a new session with the source `clear`, so the matcher of `hooks/hooks.json` is `startup|resume|clear`, in one
entry: each start has one source, so the hook runs once. The session has a new id. Its role is chosen again when it is needed, as in any new session; the number of `huddle limit`
is not asked again, and a watch that already runs is not started twice. `compact` and `fork` stay out: the conversation goes on there.

**One message for a new Player (Issue #579).** Decided by the Coach on 2026-12-22: installing takes one pasted prompt and no manual work. `/huddle-team` and `/huddle-setup` give the
Coach one message with the install prompt of the README (Issue #567), which works in both tools; the steps by hand are only a link. The message is in one place,
`skills/huddle-team/SKILL.md`, and a test compares its prompt with the README. After a first setup it is sent once the setup's PR/MR is merged, because the prompt looks for
`huddle.json` on the default branch. The report of `/huddle-setup` has that same message as its note for new Players: `playersNote` in `lib/setup/index.mjs` reads it from the skill (Issue #586).

**The Coach in Codex, end to end (Issue #214).** On 2026-11-20, on the Coach's machine, a Claude Code session played #214 as the Player and
opened PR #220 while the Coach's watch ran in Codex. From Claude Code, `huddle status` said «watch: on, in Codex» and `queue --wait` refused:
Claude Code did not start a second watch. The Codex watch woke its chat with «Huddle's watch: 1 item waits for the Coach…» and the review
began; it stopped once on the Coach's OpenAI usage limit and went on in the same chat when the quota came back. A second Codex chat opened
meanwhile refused to start the watch, since the first one held it (the stuck-owner case Issue H90 handles). Then the Codex review asked for a
change (this note and the README heading); the Player's `huddle wait` in Claude Code woke on it, and the change was pushed for review again.
The Coach's Codex session then reviews this round and merges and lands it.

**Taking over a stuck watch (Issue #222).** Seen in the live run of 2026-11-20: the Codex session that held the watch took PR #220 and hit
the OpenAI usage limit, and a new chat could not start the watch for 45 minutes. Decided by the Coach: two refusals. While the owner's loop
runs (no `reviewingUntil`, fresh heartbeat), «The watch already runs in <tool>…», and nobody takes it. While the owner only holds it to
review, the owner record keeps what it took and since when, and the refusal says «Another session (<tool>) took PR #220 to review 30 minutes
ago and has not checked since. If it is stuck, take over with --take-over (ask the person first).» `queue --wait … --take-over` (with
`--codex` too) then takes it and says so. `/huddle-watch` asks the person before passing it; the «always» start never passes it.

**The language holds (Issue #221).** Seen in the live run of 2026-11-20: with `huddle language es` set, a Codex chat still answered in English
until the Coach wrote in Spanish: «es» was terse, and the message that wakes the chat («Huddle's watch: …», in English) arrives as if the
person wrote it. Now the session-start line names the language in full (`Intl.DisplayNames`: «Spanish (es; …)») and says that messages from
Huddle itself and slash commands never change it, and every message Huddle queues into a Codex chat ends with «Answer the person in Spanish.».

**Updating in Codex (Issue #225).** Found before the 0.9.6 release: the version notice, `huddle doctor` and `/huddle-update` gave only Claude
Code's steps. In a Codex session (`inCodex`: the hook's tool, or `CODEX_THREAD_ID`) they give Codex's: in a terminal in the repo,
`codex plugin marketplace upgrade huddle` and `codex plugin add huddle@huddle` (the extension's own `codex` when it is not on the PATH),
trust the hook again in terminal Codex if it asks, then a new Codex chat. `/huddle-update` and `/huddle-setup` have one Codex note. The
installed version is read from the running plugin's own `plugin.json`, in Codex as in Claude Code.

**The rules** reach Codex through `AGENTS.md` (§5, Issue #200).

**Files on the machine.** Codex sets `CLAUDE_PLUGIN_DATA` to its own data folder, so the update cache and the heartbeat files of a Player's
Codex session live there, apart from Claude Code's: `huddle status` run from one tool does not see the other tool's waits.

**A request another session already took (Issue #239).** The session start line may be minutes old: with two sessions on one login (a Claude Code session and a Codex chat) the other one may have taken the request meanwhile. Before it asks «Do you want me to continue?», the session runs `huddle pending <n>` again; with nothing pending it says in one line that another session took it and goes on with the person's own request. `huddle take <n>` on a request already marked 👀 prints one line saying so and exits 1, instead of printing the prompt again.

**No resume after the usage limit in Codex (Issue #453, §26).** The resume of §26 is Claude Code only. It relies on the session cron tool, which fires a prompt in an open, idle session; Codex has no such tool (its `codex queue` adds a message to a chat from another process, as the watch uses it, but nobody has measured whether Codex delivers it while the usage limit is exhausted). So a Codex session that hits its limit still waits for the person; `huddle resume` records the reset time and `huddle status` shows it, but the skills schedule nothing there. A follow-up could queue the resume with `codex queue` from a background process once that delivery is verified.

## 26. The dashboard

The first dashboard data is local-only token accounting. `huddle usage [--json] [--since <YYYY-MM-DD>]` reads the Claude Code project
transcripts below `<CLAUDE_CONFIG_DIR or ~/.claude>/projects/` and Codex sessions below `<CODEX_HOME or ~/.codex>/sessions/`. It never
sends a transcript, prompt, answer, path outside this checkout, or token total to the platform.

The command includes this checkout and every one of its Git worktrees. Claude Code assistant entries are keyed by `requestId` (or message
id) so streaming repeats count once. Cache creation uses the reported total or the sum of the 5-minute and 1-hour counts when only
the breakdown is present. Codex sessions count only when their saved `cwd` is one of those folders. Repeated token snapshots count once,
and the checkout's Git branch supplies attribution when the event has no branch. The platform adapter resolves each distinct recorded
branch through its PR or MR: the open one first, and when there is none, the merged ones into the staging and default branches, matched by their own
source branch (`mergedReviews` returns `head`: GitHub's `headRefName`, GitLab's `source_branch`; no merge commit has to be local) and read through the
same closing keywords as §21. The newest 200 are read once; a branch not among them is asked for by name (`mergedReviews(base, { head })`) (Issue #266). A finished worktree is removed (§16) but its
transcripts stay: the Claude Code folders and the Codex sessions of `<checkout>/.claude/worktrees/<name>` still count, and the branch the transcript or
Codex's `session_meta` records (or, failing that, the folder name) is the branch. A folder name is ambiguous (`repo--claude-worktrees-x` is also a sibling
of `repo`), so a line whose `cwd` is not inside this checkout's `.claude/worktrees/` is not counted, and a path differing only in case counts only where the
filesystem says it is the same folder. An unresolved branch, such as the default branch, is `no Issue`. A broken or half-written JSONL line
is skipped and named once on stderr, without stopping the report.

`--json` writes exactly `{ person, rows }`: `person` is the platform login read once, and a row is
`{ day, tool, model, issue, input, output, cacheRead, cacheWrite, reasoning }`. The rows group totals by day, tool, model and Issue;
every usage value is a number and no message text appears in the output. The plain report shows those same columns. `--since` keeps days on
or after the inclusive date.

### The team's numbers: the huddle-usage branch (Issue #230)

So the dashboard can show the whole team and each person, every session leaves its summary on the orphan branch `huddle-usage`:
`usage/<login>/<YYYY-MM-DD>.json` = `{ person, day, rows }`, the rows of `huddle usage` for that day. Numbers only: no message text, no
path. `huddle usage --push` writes it with git plumbing and a private index file (`read-tree` of the branch's tip, `hash-object`,
`update-index`, `write-tree`, `commit-tree`, `push <commit>:refs/heads/huddle-usage`), so the working tree, the real index and the current
branch are never touched; a day already there is replaced, other days and other people are kept; a push rejected because someone pushed
meanwhile fetches and retries once on top. The session-start hook starts `huddle usage --push` as a process of its own at most once an
hour per repo (a mark under `~/.huddle`). `huddle usage --team [--json]` reads every file of the branch after a fetch: `{ team, people }`,
the team's rows summed and each login's rows apart; with no branch yet, an empty team. The branch has the repo's own visibility, so the
Coach decided (2026-11-21): `--push` shares by itself only in a private or internal repo (the adapters' `repoVisibility()`); in a public one,
or when the visibility cannot be read, it shares nothing and says so, unless `share_usage` in `huddle.json` is `true`; `false` never shares.

### API and plan prices

The dashboard shows API token cost only; it does not compare it with subscriptions. `prices --json` returns the API table, its source and date, and the dated plan
table. Huddle keeps OpenRouter prices for one day under `~/.huddle` and tries LiteLLM if OpenRouter is unavailable. If both fail, it uses
the last kept copy. An unknown model or ambiguous bare name without an exact match or explicit alias is reported as `no price`.

The 2026-11-20 snapshot in `lib/usage/plans.json` uses US list prices in USD. `monthly_usd` is the monthly-billed rate, per seat where
marked. `annual_monthly_equivalent_usd` is the public monthly equivalent for annual billing where available.

- Claude Pro is $20 monthly or $200 per year (about $16.67 per month). The `max5` key maps to Max at $100, and `max20` maps to Ultra
  (formerly Max 20x) at $200, both billed monthly. [Claude pricing](https://claude.com/pricing), [Ultra plan](https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan).
- Claude Team Standard and Premium are $25 and $125 per seat with monthly billing, and $20 and $100 per seat per month with annual
  billing. [Claude Team plan](https://support.claude.com/en/articles/9266767-what-is-the-team-plan).
- ChatGPT Plus is $20 monthly. The `pro` key represents Pro 200 at $200 monthly. The `business` key represents a Standard seat at $25
  with monthly billing or $20 per month with annual billing. [Plus](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus),
  [Pro tiers](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers), [Business pricing](https://openai.com/business/pricing/).

`huddle.json` may override the rate used for monthly cost calculations or the seat count under `plans`. The annual equivalents remain
public reference figures. Each person stores their selection with `plan claude=max5 codex=plus`.

### The dashboard page (Issue #232)

The `dashboard [--no-open]` command of the CLI (`/huddle-dashboard` in Claude Code, `$huddle-dashboard` in Codex) writes `.huddle/dashboard/index.html` and copies
`gsap.min.js`, `ScrollTrigger.min.js` and `lenis.min.js` from `site/vendor/` next to it, then opens the page with the system's program (`start`, `open`
or `xdg-open`); `--no-open` only writes it. `.huddle/` is ignored by git: setup and update add it to the repo's `.gitignore` (any of `.huddle`,
`.huddle/`, `/.huddle`, `/.huddle/` already there counts, and the line takes the file's own line ending). The page loads nothing from the network; the only
network read of the command is the API price list (§26 prices), through the same daily cache.

**Data.** The token rows are every person's from the huddle-usage branch, with my own days replaced by the ones read from this machine's transcripts.
The API cost of a row is its tokens times the price of its model; a model with no price counts nothing and is named, a cache price the source does
not list charges nothing, and a Codex row's cached tokens (already inside its input) are charged once, at the cache rate; reasoning tokens are part of the
output. The page shows the API cost only («Would cost by API», per person, tool, model and Issue): it has no plan column, no plan figure and no
verdict about plans, because the Coach already knows the plan they pay. `huddle plan` and the plan table stay as commands, outside the page. When prices are
missing, the API subtotal is marked partial and names the missing tools and models. The token table columns wrap within their cards.

**How a token kind is priced.** Prices are USD per token, as the source lists them. For a Claude Code row: input tokens at the input price, output tokens at the output price, cache reads at the cache-read price and cache writes at the cache-write price; reasoning tokens are not charged again. For a Codex row: the cached tokens are inside `input`, so `input - cached` is charged at the input price and the cached tokens once at the cache-read price; output (reasoning included) at the output price. A price the source does not list for a cache kind charges nothing. The cost of a range is the sum of the cost of its rows, so it equals the sum of its models, tools, people and Issues (`test/dashboard/cost-audit.test.mjs`).

**Cost per Issue** groups the rows by Issue (tokens without an Issue are one line apart), sorted by API cost, and divides by the Issue's effort points (its
«Effort» section, read with the adapter's `issueBody` for a closed Issue). **Pace** reads the last 60 merged PRs/MRs into the staging branch (the default
branch with none) that close Issues: Issues closed per day (per week for all time), the median hours from the PR/MR's first commit to its merge, and the
review rounds, which are the Coach's «Prompt for Claude Code» requests on the PR/MR or its Issues before the merge. The first commit stands for «in progress»
because the platform gives no timestamp for a label through the adapters; a read that fails leaves only that number out. The daily chart
labels its UTC dates and months in the browser's language, with English as the fallback. Each day shows its date and count on hover, focus
or tap, including days with zero Issues, and exposes that information to screen readers.

**Style and motion.** Dark only: background #0F1117 with drifting light, cards #1A1D26 and #1D2130 with 24 px radius, text #F2F4F8 and #A3A8B6, blue
#2F6BFF to #4C8DFF, orange #F5A524 (in progress), pink #F0476B (changes or decision; its text is #F25A7A, for 4.5:1 on both cards) and green #5FD068 (done).
Motion: header and summary cards enter in a stagger with numbers counting up, sections reveal on scroll, rows slide in, bars grow; the light, the pulse of the
watch dot, the breathing savings card and the hover lift are CSS. Each element has one tween with explicit end values and its styles cleared at the end, and a
3 s safety ends any unfinished tween. With `prefers-reduced-motion: reduce` no script moves anything and the page is complete.

**Resuming after the usage limit resets (Issue #453).** A session that works when the limit runs out pauses until someone types, so the Coach's watch goes stale and PRs and decisions pile up overnight. Huddle keeps the next reset time and one scheduled resume per session.

*Where the reset time can come from (researched 2026-12-01).* (1) The status line input of Claude Code carries `rate_limits.five_hour.resets_at` and `rate_limits.seven_day.resets_at` (epoch seconds) for subscription logins: the best source, but only a status line command receives it, and a plugin cannot install one (`hooks/hooks.json` has no status line), so it needs the person's own `statusLine` setting. (2) The limit message of the session itself, «resets 2am», which a session can read when it appears: it has no date or time zone, so Huddle takes the next 2:00 on this machine. (3) A hook payload does not carry it. (4) The transcripts Huddle's usage reads hold token counts, not the reset time, and an estimate from them would be a guess. So the reset time is **recorded, never guessed**: the session passes what it saw to `huddle resume --at <time>` (epoch seconds or milliseconds, an ISO date or the message text; a past or unreadable time is refused and changes nothing). While none is recorded, `huddle status` says «the reset time is unknown».

*The opt-in status line (Issue #455).* No tool of the model sees the status line input, and when the limit message appears no tool can run, so the reset time has to be recorded by something that is not the model. `huddle resume --statusline` is that something: a status line command that reads Claude Code's status line JSON on stdin, takes only `rate_limits.five_hour.resets_at` (and `rate_limits.seven_day.resets_at` when present), records the five-hour one through the same core as `--at` (source `statusline`, written only when it changed, so a refresh every few seconds costs no write) and prints one line, «Huddle · limit resets <time> · resume <time>». It reads no credential, uses no network, never prints anything of the input but the two times, and never fails: with bad or empty input it prints «Huddle · limit reset unknown» and exits 0. The next watch round or `/huddle-play` turn reads the recorded time with `huddle resume --json` and schedules the resume, so with the status line set once nobody has to type. It is opt-in: `huddle update` (and setup) print an offer for the `statusLine` setting of this machine's `.claude/settings.local.json` (Issue #457: the command holds an absolute path of this machine, so it never goes to the committed project file, and a project line that is Huddle's own is not trusted on another machine), with «set» recommended; the person decides and nothing is written until they do, and Huddle never overwrites a status line the person already has: the offer is then «chain», a command that feeds the same input to Huddle's (silent) and then to theirs, so their own line still shows. To remove it, delete the `statusLine` key from `.claude/settings.local.json`. *It survives plugin updates (Issue #459).* The command holds the path of one plugin version folder, which a plugin update removes. The simplest robust fix is a refresh, not a launcher: `huddle update` runs from the new version, so on every run (not with `--check` or `--dry-run`) it rewrites each `node "<path>" resume --statusline` of the main checkout's `.claude/settings.local.json` to its own `bin/huddle`, keeping a chained command of the person and every other key, and reports `statusLineRefreshed` ({ from, to }); a settings file that is not JSON is left as it is and never fails the update. `huddle doctor` reads the same file and warns «status line: it runs <path>, which no longer exists» with the fix `/huddle-update`, or shows ✔ when the path exists; no line when there is no Huddle status line. The offer is not a `huddle.json` question (`lib/setup/update.mjs` `offers`), so it never blocks an update.

*Where the resume comes from.* Claude Code's session cron tool (`CronCreate`) fires a prompt in the open session when it is idle, so it survives the limit being reached; it does not fire in a closed session. The one-shot job is created in the session, not by Huddle.

*The command.* `huddle resume [--json] [--at <time>] [--scheduled <job>] [--clear]`: files only, no network and no login. The state is one file in the shared folder (`~/.huddle/huddle-resume.json`), per machine: the reset time with its source, and the one job each session scheduled (`{ for, job }`, keyed by tool and session). `lib/core/resume.mjs` holds the pure rules: the resume is at reset + 1 minute; `planResume` answers `schedule` (none yet), `keep` (already for this time), `replace` (the reset time changed: delete the job in `replace` first, so there is never more than one) or `none` with the reason (unknown reset time, reset already past, no Huddle role). The prompt is `/huddle-watch` for a Coach or Both session (it asks what waits, §19) and `/huddle-play` for a Player; it never names a role, and a session with no role schedules nothing. `huddle status` and `huddle doctor` show «resume scheduled at <time> (limit resets at <time>)», or «no resume scheduled: <why>».

*The skills.* `huddle-watch` (§19) and `huddle-play` (§24) run `huddle resume --json` each turn or round and follow `action`. Codex: §25.
