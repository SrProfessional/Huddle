# Changelog

All notable changes to Huddle: Decision-led development for teams coding with AI. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [1.0.18] - 2026-12-28

Every change merged after the `v1.0.17` tag (PRs #600, #602 and #604). PR #602 only brings this repo's own setup to 1.0.17.

### Added

- The method behind Huddle has a document of its own: [Decision-Led Development v0.1 (draft)](docs/decision-led-development.md), with fifteen required rules and seven recommended ones that any team or tool can follow without the plugin. It is under CC BY 4.0; the plugin stays under MIT (Issue #603).

### Changed

- `/huddle-release` reads the cloud checks of the release PR/MR before it asks for the word to merge. When one failed, the question says so, what is new since the last release, and whether it is a fault of the product or only of the test; with a new failure, or one that may be a fault of the product, it recommends to fix it first. A project with no cloud checks sees no difference (Issue #599).

### Fixed

- Huddle's own tests pass on Windows and Linux again, and also run on each PR into staging. The failures were in the tests, not in Huddle: on Windows a folder with a unique file, an edit or a live session stayed, and the line about the trust of the Codex hook was right (Issue #599).

## [1.0.17] - 2026-12-23

Every change merged after the `v1.0.16` tag (PRs #561, #563, #565, #575, #578, #580, #581, #582, #583, #584, #585, #587, #588, #589, #590, #591, #593 and #595).

### Added

- `huddle worktree <branch>`: Issues in a row reuse a few folders instead of filling the disk with one each. The Player's session asks for the folder of its Issue with this one command, and Huddle gives it the folder of a finished Issue, or a new one when there is none; one line says which. Only a folder whose PR/MR is merged at exactly its HEAD, with nothing uncommitted, untracked, hidden from `git status` or found nowhere else, and with no live session, is reused. It gets the name of the new branch, which starts from the up-to-date base; the installed packages stay and everything else of the previous Issue goes (builds, logs, local data, `.env` files). Two sessions that ask at once never get the same folder, and when a reuse fails, at the move or later, that folder goes back to what it was and the Issue gets a new one. A run that was killed half way is finished by the next one, which discards only what git itself wrote. The line of the packages names the project's own scripts that did not run in a reused folder (Issue #574).
- `huddle packages [<folder>]`: a new Issue's folder starts with the packages that npm installed in another folder of the repo, without using the disk again. The Player's session runs it right after `git worktree add`. It fills each `node_modules`, in the root and in subfolders, from a folder whose lock file is byte for byte the same and whose install is complete, only with copies that share the disk until a file changes. Where that is not possible it copies nothing and the session installs as before; one line says what was reused and what must still be installed. It works on macOS with APFS, where the system's `clonefile` makes the copies through `osascript`, and on Linux with Btrfs or XFS; on Windows and ext4 the session installs as before (Issue #576).
- `huddle limit`: how many subagents may work at once on this computer, one number of the person's own for all their repos on the machine. It shows the number in use, whether it was chosen, and the recommended one with its reason: half the cores or a third of the memory in GB, the lower of the two, from 2 to 16. `huddle limit <n>` sets it, `huddle limit none` means no limit, `huddle limit reset` goes back to the recommended one, and `--json` gives the same data. It is kept in `~/.huddle/limit.json`, never in the repo. It is what holds work back (below) (Issue #568).
- Huddle warns when the computer is in trouble, and starts no new work on a disk that is almost full. With less than 5 GB free where the repo or the temporary folder lives, `huddle next` starts no new Issue and the Coach's watch no new review; the text gives the free space, what to do and how to go on, the Coach's wait wakes once, with the reason, when the disk begins to hold a review, and both waits wake once when there is room again. Work already running, a returned request and an answered decision go on. A load above twice the cores, or less than 10% of the memory available, is one warning line and stops nothing; what cannot be read counts as fine. `huddle next --json`, `huddle queue --json` and `huddle status --json` carry it in `computer`, and `huddle doctor` shows the free disk (Issue #570).
- `huddle limit --anyway`: new work may start on this machine for 24 hours with the disk almost full. It never erases the chosen number, and choosing a number never erases it (Issue #570).
- `huddle limit <n>` also raises the cap of subagents that Codex and Claude Code have of their own, when it is lower than the number, so the number chosen is the number you get. In Codex it is `max_concurrent_threads_per_session` (or the older `max_threads`) in `config.toml`; in Claude Code, `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` in the user's `settings.json`, only above its default (64; 32 on a computer with 4 GB of memory or less; 20 for a version older than 2.1.349) or when a lower value is set. `huddle limit none` writes 1000 in both. It never lowers a value, changes nothing else in the file, keeps a backup next to it and says what it changed; it applies to all projects, from a new Codex chat or a restarted Claude Code on. A file it cannot read stays untouched, and the exact line to add is shown. `huddle limit` and `huddle doctor` show each cap and say when it, or a project's `.codex/config.toml`, is below the number (Issue #571).
- `huddle limit --anyway off` cancels «go on anyway» at once, and `huddle limit` says whether it is on and until when (Issue #571).
- Nobody is held back by a limit they did not know about. Every session of a Coach, a Player or Both, in Claude Code and in Codex, says one line in the person's language: how many subagents may work at once, that asking is enough to change it (for example «use 8 at once»), and that a high number can slow the computer and fill its disk. An almost full disk, a slow computer or a lower cap of the tool itself goes in the same line. The session changes the number itself, and warns once above twice the recommended one (Issue #572).
- `/huddle-setup`, `/huddle-update` and, on a computer where nothing was chosen, the first session ask how many subagents may work at once: the recommended number with its reason, twice as many, no limit, or another number. It is asked once per computer and the work never waits for the answer. `huddle limit --ask` gives the question (Issue #572).
- `huddle doctor` says whether Codex trusts Huddle's startup hook, next to the line that says Huddle is installed there, and how to trust it, in plain words. Without that trust Codex skips the hook without a word, so Huddle looked installed and never started. It says that the trust is given only when it is the one of the Huddle installed now; when it cannot be checked, it says so and why. Huddle only reads it. A computer with no Codex sees no new line (Issue #579).
- A session that starts with `/clear` gets Huddle's session start too, once, in Claude Code and in Codex (Issue #579).

### Changed

- Installing Huddle starts from one prompt (Issue #567): paste it into Claude Code or Codex and the AI does every step. The README, the home page and Get started show it first, `site/install.md` has the details for the AI, and the steps by hand are closed under «Install by hand».
- The website, the guides and both PDFs are up to date with Huddle after 1.0.16, and shorter. The first-day guide, the team guide and the PDFs start with the same install prompt. They explain the one limit of `huddle limit` and how to change it by asking, instead of effort points; when the folder of a finished Issue goes; the labels «waits for you» and `paused`; the time limit of a decision; and the trusted test run. The steps to trust Huddle's startup hook in Codex, also in `huddle doctor`, are the ones that Codex 0.180.0 shows: go to the hook of `huddle@huddle` and press `t` (Issue #573).
- With `"clean_worktrees": false`, `huddle worktree` never reuses a finished folder: each Issue gets a new one, and the line says why (Issue #586).
- When the lock file changed, a reused folder gets the right packages from another folder of the repo that has them, in place of the old ones. When none has them, the old ones stay and the session installs, as before (Issue #586).
- The note of `/huddle-setup` for new Players has the message with the install prompt, not a list of commands (Issue #586).
- **In Codex, trust Huddle's startup hook again after this update.** The hook changed (it now runs after `/clear` too), and since version 0.164 Codex asks again after every update of a plugin. Until you do, Codex skips the hook: `huddle doctor` says it, with the steps (Issue #579).
- `/huddle-setup` and `/huddle-team` give the Coach one message to send to each new Player: the install prompt of the README, to paste into Claude Code or Codex, with no list of commands. The steps by hand are a link (Issue #579).
- The line about the subagent limit at the start of a session no longer reads like one total for the computer: it says that the number is for Issues and, apart, for reviews, in each repo (Issue #579).
- The skills follow `huddle limit` and no longer speak of effort points, `capacity` or `review_capacity` as limits. When work waits only for room, the Player and the Coach say so at that moment, with the number and the offer to change it, and the watch names the reviews that run with `huddle queue --reviewing <pr>,<pr>` (Issue #572).
- Work held for the disk starts again with 6 GB free, not at the first look above 5, so a disk that moves around 5 GB does not wake a session again and again for the same item. A temporary folder on a disk smaller than 5 GB in total never holds work; it only warns when it is almost full (Issue #571).
- `huddle clean` keeps finished folders that the next Issue can reuse, the newest ones, and says so. Together with the active ones they never go above the number of `huddle limit`; with no limit, up to 5 stay. One that no Issue took in 24 hours goes, and all of them go with less than 5 GB of disk free. A worktree touched after its merge, because its Issue was taken up again, stays 24 hours from that touch (Issue #574).
- `huddle clean` says the space of a worktree as a maximum («gave back up to about 420 MB»), because packages that share the disk with another folder free nothing. It keeps a worktree with a tracked file whose name is not valid UTF-8 (possible on Linux), and it cleans the folder of a branch with a slash in its name too (Issue #574).
- `huddle packages` tries to share one file before it makes any folder, so a disk that cannot share is known at once; it says the real reason when the source changes during the copy or another session fills the folder first; and it refuses a source with a package that lost its `package.json` (Issue #574).
- The number of `huddle limit` is the only one that holds work back, and it counts work, not effort points: with 6, a Player's session has up to 6 Issues active and the Coach's watch up to 6 reviews at once. Merges stay one at a time, and work in review, paused, parked or waiting for a file still uses no room. When something waits only for room, `huddle next` and `huddle queue` say so and how to change it, and they name `max_open_per_person` when that is what keeps a ready Issue from being assigned. Both give `limit`, `used` and `room` in `--json`; `huddle queue --reviewing <pr>,<pr>` counts the reviews that run now. `capacity`, `capacity_per_person` and `review_capacity` in `huddle.json` stay valid but limit nothing, and `huddle doctor` says so in one line; `huddle capacity` is now another name for `huddle limit`. The labels pass assumes no limit for anyone, and says a shared file before the room, as `huddle next` does. The effort stays on each Issue for its cost, the dashboard and splitting large Issues (Issue #569).
- `huddle limit` with a number above the recommended one, or `none`, saves the choice and warns in one sentence that the computer may get slow and each Issue uses disk. A choice that cannot be saved is said in a plain sentence, memory that cannot be read is never shown as «0 GB», one core is «1 core», and inside a container the recommended number uses the container's memory (Issue #569).
- A finished Issue gives its disk back at once. `huddle clean` removes a worktree without the 24-hour wait when its branch's PR/MR was merged at exactly the worktree's HEAD (a squash merge counts too), nothing is uncommitted or untracked, and no live session works in it; it says how much space it gave back. In any other case, also when the platform cannot be read, the rules are as before, the 24 hours included. The session that worked the Issue, and the Coach's after a merge, run it and repeat the space in one line. The Player and the Coach run a project's tests in a temporary folder of their own, `huddle clean --temp-dir --tests`, and remove it when the run ends, also when it failed or was stopped. The names of Huddle's temporary folders are shorter (`hd-…`), so a test's socket path fits on macOS; folders with the old name are still cleaned, and a folder that Huddle did not create never is (Issue #566).
- `huddle clean` keeps a worktree that has another worktree of the repo inside it, and names it. Before, a finished one was deleted together with the inner one and its uncommitted work, since git does not show it from outside (Issue #566).
- `huddle clean` never deletes a file that exists nowhere else without saying so, in two cases git does not show. It keeps a finished worktree that holds an ignored environment file (`.env`, `.env.*`, in any folder outside `node_modules`) that the main checkout does not have, or has with another content, and one with an edited tracked file hidden by `skip-worktree` or `assume-unchanged`. The reason names the files, never their content; if the check fails, the folder stays. Builds, caches and installed packages still go. A finished worktree inside another worktree's `.claude/worktrees/` is now removed like any other, and the outer one in the next run; before, they kept each other forever (Issue #577).
- The Coach's review trusts the Player's test run instead of repeating it. The Player writes `Tested head: <full sha>` and `Tested base: <full sha>` next to the counts, in the PR/MR text and in each «Ready for review again» comment. While that record matches the head, has no failure and the base did not change the parts the PR/MR touches or depends on, `/huddle-review` and the watch's recheck before each merge repeat no suite; when the base changed those parts they run only the affected tests; with no record, one that does not match or one with a failure, or when the affected tests cannot be told, they run the full suite. A rule about tests in the project's own `CLAUDE.md`, outside the Huddle block, wins, the approval comment says which case applied, and the clean check of `/huddle-release` is unchanged. This replaces the run before every merge of Issue #244 (Issue #560).
- The team guide, the watch's automatic «update the branch» request and the prompt template of `/huddle-decide` say that same rule: the guide explains who runs which tests, and both prompts ask for the counts with the `Tested head:` and `Tested base:` lines, so a Player that follows them leaves the record and the Coach does not repeat the suite (Issue #562).
- The block that Huddle writes into a team's `CLAUDE.md` and `AGENTS.md` asks for the same record: «After the review» names the `Tested head:` and `Tested base:` lines next to the counts, so a session that reads only the block does not make the Coach repeat the suite. The block stays under 16 KiB. docs/design.md describes the watch's «update the branch» request as it is since Issue #562 (Issue #564).
- An Issue in `waits for you` uses no room while its steps wait for the person, and still holds its files. Before, with a limit of 1, one of them stopped everything. When its steps are done `huddle next` offers it first, before any other resume or start, also to the session that posted the steps (Issue #570).
- `huddle limit` says that Issues, reviews and each repo are counted apart, so the number does not read like one total for the computer; one PR/MR that closes two Issues counts as one review; `huddle pause` speaks of room, not of capacity; and one open Issue is «1 open Issue» (Issue #570).

### Fixed

- A `huddle worktree` that was killed at any moment, also while it took a folder back, is put right by the next one, also when GitHub or GitLab cannot be reached. It uses only the note that Huddle left there, and discards nothing that the note does not prove. A folder that must stay half way is named with the reason, never called one that «already exists», and neither `huddle worktree` nor `huddle clean` takes or removes it. If somebody deletes it by hand, the next clean that removes a worktree also makes git forget it (Issue #586).
- `huddle clean` keeps a finished worktree with submodules whole, with the reason. Before, it deleted `node_modules` and then git refused to remove the rest (Issue #586).
- `huddle doctor` no longer shows ✔ for Huddle's startup hook when Codex has its hooks, its plugins or the Huddle plugin turned off: it says that Huddle does not start there, and what to change (Issue #586).
- Two changes of a tool's own subagent cap at the same moment no longer leave a lower number than the higher one: one session at a time reads and writes it (Issues #579 and #586). A Codex `config.toml` with an inline table over several lines, or with a comma at its end, is edited. A cap that cannot be read says why (a number in quotes, no permission, a folder) and not always «cannot be read as TOML» (Issue #579).
- The message of the Codex watch that only tells that the disk stopped the reviews says «the board changed», like the others. Without those words the session did not mark it as read, and the watch held back its later messages (Issue #572).
- The first section of the website follows the scroll one to one, and the page no longer repaints on every frame. The colours of the background stay still instead of drifting; the dots, the cards and the circles look as before, and they stop when the section is off the screen (Issue #594).
- Huddle no longer stops when `gh` or `glab` ends before it has read its input. The call ends as the program's exit code says, with its own message or its output; before, it could end a watch or any other Huddle command (Issue #592).

## [1.0.16] - 2026-12-17

Every change merged after the `v1.0.15` tag (PRs #536, #540, #541, #543, #545, #547, #548, #550, #552, #554 and #556).

### Added

- The Coach's watch wakes when a step starts waiting for the person: a new step list, or the next step after one is closed, wakes `huddle queue --wait` once under the key `step:#<issue>:<step>`, and the session asks it as `/huddle-steps` does. A step already told stays quiet; one that still waits is asked again at the next wake. The Codex watch queues the same keys. Review, decision and triage keys are unchanged (Issue #537).
- The status label `waits for you`: while an Issue's step list waits for the person, the board shows it instead of `in progress`, so the Issue no longer looks as if its Player were still working. After the last step is done or skipped on a list that ends with `resume`, `in progress` comes back; otherwise the usual rules decide. The labels pass puts it on and takes it off (one added by hand is reverted), reads the steps only of the Issues in progress or waiting for you, and the label can be renamed under `labels.waits` in `huddle.json` (Issue #538).
- A Player's finished work is never hidden as a draft: `/huddle-play` opens the PR/MR ready for review when the work is done, keeps a draft only for the stop for a dependency, posts steps when the person must judge or try something first, and names a draft as a draft in its status answers. A draft PR/MR of an `in progress` Issue that waits for no dependency, decision, steps or pause is now told to the Player by `huddle next` (`drafts` in `--json`) and listed for the Coach by `huddle queue` (`drafts` in `--json`) with «#N: its PR #P is a draft: mark it ready for review, or post steps if the person must act»; the Coach's watch tells it once under the key `draft:<pr>` (Issue #539).

### Fixed

- An Issue labelled `waits for you` counts as started in `huddle unstick` and the dashboard, the same as `in progress`: the dashboard lists it with the work in progress, and `huddle unstick` no longer names it among the Issues that wait for an interrupted Issue's shared file. A renamed `labels.waits` behaves the same (Issue #542).
- The hidden-draft check stays quiet and safe when a read fails: a watch round that cannot read the open PRs/MRs, or the comments or a dependency of a draft's Issue, keeps the told `draft:<pr>` key, so the next good round does not wake the Coach again for the same draft; and `huddle queue` prints one line for an Issue the draft check cannot read and still lists everything else. A draft that really stops being hidden still lets its key go (Issue #544).
- `huddle unstick` inspects an Issue labelled `waits for you` the same way as one `in progress`: its branch, commits and open PR/MR are read, so an interrupted session or a holder that no longer answers is reported there too. One with no branch is not sent back to `assigned` (no `empty-start`: its steps wait). A renamed `labels.waits` in `huddle.json` is now checked end to end for `huddle unstick` and the dashboard (Issue #546).
- `huddle unstick` never offers to resume work that waits on purpose for the person's steps: a `waits for you` Issue whose step list still has a pending step, and whose session ended, is reported as `waits-for-steps` («it waits for the person's step k of n») instead of `interrupted` or `gone-holder`, with nothing to apply. `--fix` leaves it alone, `--apply interrupted` and `--apply gone-holder` find no such finding and change nothing, and `--apply waits-for-steps` is refused. Once the last step is closed, and for Issues with other labels, the findings are as before (Issue #549).
- A `waits-for-steps` finding is only reported by `/huddle-unstick`, never asked: `huddle unstick --json` marks a finding with nothing to apply with `"nothing": true`, the skill says in one line which step the Issue waits for and that the person's steps go through `/huddle-steps`, and docs/design.md §24 lists the finding in its table. Before, the Coach would have been asked a question with no real options (Issue #551).
- An Issue that waits for the person's steps shows `waits for you` also in a repo set up before that label existed. A scoped labels run (`huddle labels --issue <n>`, and the one inside `huddle steps <n> --post/--done/--skip/--failed`) creates `waits for you` (or its renamed `labels.waits` name) when it is missing, before adding it, as it already did for `paused`. A start label comes off only once its replacement is on: if adding `waits for you` fails, the Issue keeps `in progress` and the run says one line. An Issue that already fell to `assigned` this way (a step list with a pending step, and its machine claim or its branch on the remote as a sign it was started) gets `waits for you` back at the next labels run, full or scoped; an Issue never started, such as one with only a checkout-choice preflight list, stays `assigned` (Issue #553).
- docs/design.md §22 describes the labels pass as it runs since Issue #553: it also reads the step list of an `assigned` Issue with a sign of a start (its machine claim or its branch on the remote) and gives it `waits for you` back while a step is pending; a scoped run creates a missing `waits for you` or `paused` label before adding it; and a start label comes off only once its replacement is on. A docs test checks the three rules (Issue #555).

### Changed

- Huddle's own repository turns on `decision_timeout_minutes` (2 minutes) in its `huddle.json`, so a decision that waits that long wakes its Coach's watch once more. Only this repository's configuration changes; the plugin's behaviour does not (Issue #535).

## [1.0.15] - 2026-12-13

Every change merged after the `v1.0.14` tag (PRs #526, #527, #530 and #531).

### Added

- `decision_timeout_minutes` in `huddle.json`: a waiting decision that waited that many minutes since it was asked is marked `due` in `huddle queue --json`, and the Coach's watch wakes once for it (key `#<issue>:due`), even when the decision was told before. Absent: nothing changes (Issue #528).
- The Coach's session answers a due decision about what users see or do with the Player's recommended option and writes «Decided after N minutes without an answer: <option> (the recommended one)» on the Issue; decisions about money, accounts or secrets, security or privacy, deleting work or data, or production are never answered this way and stay asked. Part 2 of `decision_timeout_minutes` (Issue #529).

### Fixed

- A lock file left empty, or taken over by a slow holder, no longer blocks a checkout or a wait edit for good: empty locks expire by age, the main-checkout lock is removed only by its own run, and `next --wait-off` and the end of a watch run wait briefly for a busy lock (Issue #524).
- Resuming interrupted work in the main checkout counts only the changes the Issue's allowed files cover, tracked or not, so it never says to commit the person's own edits; «Continue an Issue» now says so, and the limit of a deleted untracked folder is written in the design (Issue #525).

## [1.0.14] - 2026-12-09

Every change merged after the `v1.0.13` tag (PRs #516, #518, #519 and #520).

### Fixed

- A session that is still working is not taken for abandoned (Issue #517): deleting a folder and editing a file with an accented name count as activity, and reading activity takes no git index lock. In the main checkout, untracked files outside the Issue's allowed files are not its work, and the resume says to commit only the Issue's own changes. A resume asked by `huddle unstick` is not given to a second session while the first one is editing again, and `--apply interrupted` refuses an Issue that nobody in the team is assigned to.
- The remaining watch lock cases are closed (Issue #513): Claude Code and Codex Player watches started at the same instant both come on, because a start waits up to 2 seconds while the other harness holds the shared lock (a second watch of the same harness is still refused); a takeover file left by a dead run no longer makes the next attempt fail once; and the wait beats and the main checkout let only one run take over a lock left behind.
- `huddle unstick` shows abandoned work and leaves paused Issues alone (Issue #515): an «in progress» Issue that nobody works on, with uncommitted changes or commits and no open PR/MR, is an `interrupted` finding that names its worktree and the Issues that wait for it. With the Coach's word (`--apply interrupted`) it posts a request to resume it; no branch, commit or file is touched. It replaces the `gone-holder` finding for that work, which stayed listed after it was applied. A paused or parked Issue is no longer reported as mislabelled when the labels pass would not change it.
- Interrupted work with no commit yet is resumed (Issue #514): an «in progress» Issue whose worktree on this machine holds uncommitted or untracked changes, with no commit ahead of the base and no PR/MR, and no activity for 15 minutes, is offered by `huddle next` and the Player watch. The resume says to go on in that same worktree and commit what is there first, never to reset, clean, stash or recreate it, and `huddle unstick` shows it. `/huddle-play` commits only after `take` has given the Issue to this session. A session that is still working is not interrupted: recent file changes, deletions and its own mark all count.

## [1.0.13] - 2026-12-08

Every change merged after the `v1.0.12` tag (PRs #503, #506, #507 and #509).

### Fixed

- Work is offered normally after a Player watch stops or its lock cannot be written (Issue #508): a round that was running when `next --wait-off` ran records nothing, so the other harness is offered the Issue at once; `huddle next` no longer fails when `~/.huddle` cannot be written; and two runs can no longer both take over the same lock left behind.
- The two Player watches no longer start more than they should (Issue #505): what one harness was just offered is not offered to the other and counts against the one capacity, also after the computer sleeps and when two `huddle next` run at the same instant. A look from a Coach chat holds no place.

### Changed

- An Issue that requires a model also states its harness (Issue #504), so it reaches a watch that can run it: `/huddle-issue` never writes `## Required model` with names without `## Required harness` with at least one name, and asks for the harness when only a model was named. The Task and Design templates of GitHub and GitLab say the same under «Required model». Huddle does not guess the harness from the model's name.
- One Player watch per harness (Issue #502): a Claude Code session and a Codex chat of the same Player can each keep a watch on the same repo. An Issue that requires a harness is told only to that one; any other, to the watch running longest; a resume, to the harness that was working on it. `huddle next` offers only what is routed to the harness that runs it and says what waits for the other, `huddle status` shows one «player watch» line per harness, and `next --wait-off` stops only its own. The capacity stays one total.

## [1.0.12] - 2026-12-07

Every change merged after the `v1.0.11` tag (PRs #487, #489, #490, #492, #493, #495 and #497).

### Added

- The coding harness an Issue requires shows as read-only labels (Issue #484): `huddle labels` gives an open Issue one `harness: <name>` label per line of its `## Required harness` section and takes off any `harness: …` label that no line asks for, so a hand edit does not last. `- None`, an empty section or no section means no label, and no other label is touched. `huddle next` says «needs harness: A | B» for such an Issue, next to «needs model: …» when it has both.
- The Issue templates and `/huddle-issue` ask for the required harness (Issue #485): the Task and Design templates of GitHub and GitLab carry an optional `## Required harness` section (`- <harness name>` per line, `- None` by default), and `/huddle-issue` asks «Does this Issue need a specific harness (Claude Code or Codex)?» and writes the answer there, several harnesses meaning any one of them. The new Issue gets its `harness: …` labels at the next labels run.
- `/huddle-play` stops when the session's harness is not one the Issue requires (Issue #486): the new `huddle harness <issue> [--session "<name>"]` prints the required harnesses and exits 0 when the harness running it (detected, or the `--session` name) is one of them, or the Issue requires none, and 1 with one line otherwise («Claude Code», «claude-code» and «claude» are one harness, «Codex», «OpenAI Codex» and «codex» another; a list is any-of). The skill runs it next to the model check, also in the parallel flow, adds no label and no branch on a mismatch, and says both stops in one message when both checks fail.

### Fixed

- A badly written line under `## Required model` or `## Required harness` no longer breaks the labels pass (Issue #488): a name with a comma, or one that makes the label longer than 50 characters, gets no label, `huddle labels` prints one line naming the Issue and the text it skipped, and every other Issue and label is still updated.
- A resumed Issue is checked like a new one (Issue #491): the `resume` entries of `huddle next --json` now carry `models` and `harnesses`, so the parallel path of `/huddle-play` runs the model and harness checks on them, and `huddle next` says «needs model: …» and «needs harness: …» after them too. docs/design.md no longer calls those stops a separate Issue, and the real SessionStart test allows 60 s per process so it does not fail by timeout on a busy machine.
- A requirement line that cannot be read is explained (Issue #494): for a line under `## Required model` or `## Required harness` with a comma or a double quote, or too long for a label, `huddle models` and `huddle harness` exit 1 with one line that names the text and says to write one name per line, even when another line matches, and `/huddle-play` shows it and asks the Coach to fix the Issue instead of asking to switch model or harness. A name with a double quote now gets no label, like the other names that cannot be one.
- docs/design.md §22 names all three reasons a «Required model» or «Required harness» line gets no label (Issue #496): a comma, a double quote or more than 50 characters.

## [1.0.11] - 2026-12-06

Every change merged after the `v1.0.10` tag (PRs #469, #472, #473, #474, #475, #476, #477 and #479).

### Added

- A third role, the Planner, starts as configuration (Issue #464): the optional `planners` list in `huddle.json` (logins, empty by default, written by hand like `testers`), the `isPlanner` helper (true for the Coach and for a listed login), and a `planners` line in `huddle doctor` that names each login and warns about one that is not a collaborator. A Planner-only login is still refused by every Coach-only command. The commands that let a Planner create and assign Issues come in the next Issue.
- `huddle assign <issue> [<login>]` lets the Coach or a Planner give a ready Issue to a Player right away (Issue #465): with no login it picks the Player with the fewest open Issues, an explicit assignment ignores `assign_areas`, and it refuses with one line for a login not in `assignees`, a closed, assigned, paused, waiting or not ready Issue, a Player at `max_open_per_person`, or a login that is neither Coach nor Planner. `/huddle-issue` is now for the Coach or a Planner; the full `labels` pass still assigns only in the Coach's session.
- The AI model an Issue requires shows as read-only labels (Issue #466): `huddle labels` gives an open Issue one `model: <name>` label per line of its `## Required model` section and takes off any `model: …` label that no line asks for, so a hand edit does not last. `- None`, an empty section or no section means no label, and no other label is touched. `huddle next` says «needs model: A | B» for such an Issue.
- The Issue templates and `/huddle-issue` ask for the required AI model (Issue #467): the Task and Design templates of GitHub and GitLab carry an optional `## Required model` section (`- <model name>` per line, `- None` by default), and `/huddle-issue` asks «Does this Issue need a specific AI model?» and writes the answer there, several models meaning any one of them. The new Issue gets its `model: …` labels at the next labels run.
- `/huddle-play` stops when the session's AI model is not one the Issue requires (Issue #468): the new `huddle models <issue> [--session "<model>"]` prints the required models and, with `--session`, exits 0 on a match (names compare ignoring case, spaces, hyphens, dots and a leading «claude»; a list is any-of; no requirement always matches) and 1 with one line otherwise. The skill runs it first, also in the parallel flow, adds no label and no branch on a mismatch, and asks the person when it cannot tell its own model, never guessing.
- `huddle unstick [<issue>] [--json]` tells the Coach why an open Issue is stuck (Issue #470): one finding per stuck Issue with the cause in plain words, the fix and whether the fix is safe or needs the Coach's word. Seven findings: wrong labels, an answered decision still marked `needs decision`, a dead dependency, a circular wait, an `in progress` Issue with no work, a holder that no longer answers and an assignee outside the team. It is read-only and for the Coach's login only; `huddle next` points to it when its flow is stalled.
- `huddle unstick [<issue>] --fix` and `huddle unstick <issue> --apply <finding>[=<value>]` fix what is stuck (Issue #471): `--fix` applies only the safe findings (`labels`, `stale-decision`, `empty-start`); `--apply` applies one finding that needs the Coach's word (`dead-dependency`, optionally `=<n>` to replace the entry; `circle`, which pauses the Issue; `gone-holder`, which releases the claim). Each fix leaves one «🔧 Unstuck by the Coach» comment and runs `huddle labels --issue <n>`, and none merges, closes an Issue, edits a PR/MR or deletes a branch or work. `bad-assignee` was refused until the platform adapters could take an assignee off (Issue #478). The new `/huddle-unstick` skill (`$huddle-unstick` in Codex) runs the diagnosis, applies the safe fixes and asks each finding that needs a word as a multiple choice.
- `huddle unstick <issue> --apply bad-assignee[=<login>]` now fixes a wrong assignee (Issue #478): both platform adapters have `unassign(n, login)`, and the fix takes off the assignee who is not in `assignees`, or with `=<login>` gives the Issue to a login that is in `assignees` (any other login is refused). It leaves the usual «🔧 Unstuck by the Coach» comment, runs `huddle labels --issue <n>` and changes nothing the second time.

## [1.0.10] - 2026-12-01

Every change merged after the `v1.0.9` tag (PRs #454, #456, #458 and #460).

### Added

- The Coach's watch and the Player's `/huddle-play` resume by themselves after the Claude Code usage limit resets (Issue #453). The new `resume` command keeps the next reset time per machine (`--at` takes epoch seconds, an ISO date or the limit message; it is never guessed), and the skills schedule exactly one one-shot resume at reset + 1 minute, replacing it when the reset time changes. The resumed Coach restarts the watch and asks what waits; the Player restarts `/huddle-play`; a session with no role schedules nothing. `huddle status` and `huddle doctor` show «resume scheduled at <time> (limit resets at <time>)» or why there is none. Codex does not resume by itself (docs/design.md §25).
- The `resume --statusline` option feeds the usage-limit reset time to Huddle with nobody typing (Issue #455): an opt-in Claude Code status line command that records `rate_limits.five_hour.resets_at` on every refresh (no credentials, no network, never failing) and prints «Huddle · limit resets <time> · resume <time>». `update` offers the `statusLine` setting and sets nothing until the person chooses; an existing status line is chained, never replaced. `huddle-watch` and `huddle-play` now say the session reads the recorded time with `resume --json` instead of «seeing» the status line.

### Fixed

- The status line offer is now asked, and it works on every teammate's machine (Issue #457). `/huddle-update` and `/huddle-setup` ask each entry of `offers` once as a multiple choice (recommended: turn it on for this machine); only after the choice does `huddle update --accept <id>` write `statusLine` to the per-machine, git-ignored `.claude/settings.local.json` (never to the committed `.claude/settings.json`, whose absolute path would break on other machines) (of the main checkout, even when run from the update worktree, so an existing local status line is chained) and make sure git ignores that file through `.git/info/exclude`, never the tracked `.gitignore`. The update skill asks the offers in every path, including `up-to-date`. An existing status line, local or project, is chained, never replaced; `huddle update --decline <id>` remembers a no on this machine. The README `resume` row renders correctly and `resume` is in the docs test's command list.
- The Huddle status line no longer breaks when a plugin update removes its version folder (Issue #459). `huddle update`, run by the new version, points the accepted status line in `.claude/settings.local.json` at itself, keeping the chained command and the other keys, and `huddle doctor` warns when the status line points to a folder that no longer exists, so the automatic resume after a usage reset keeps recording the reset time.

## [1.0.9] - 2026-11-30

Every change merged after the `v1.0.8` tag (PRs #439, #441, #442, #444, #446, #447 and #449).

### Added

- `CHANGELOG.md` merges with git's union driver (`.gitattributes`), so two Issue PRs that each add an `[Unreleased]` line no longer conflict and cost a «merge staging» round. A duplicate or misplaced line is still checked in review (Issue #448).
- `assign_areas` in `huddle.json`: the watch, `huddle labels` and the session start assign only ready Issues whose milestone is in the list (`no area` stands for no milestone). The others stay `ready` and are named in one line; review, decisions and steps cover every area, so the Coach keeps the watch on. `huddle doctor` and `huddle status` show the setting (Issue #436).

### Fixed

- A watch that stops because the session still runs an older Huddle than the installed one (a plugin update without a reload) now tells the session, in one line, to run `/reload-plugins` or open a new Codex chat; `huddle-play` and `huddle-watch` say it once and do not restart the watch in a loop. The Coach's watch has the same «same delivery error twice» test as the Player's (Issue #445).

- The Coach's session start asks a waiting «🙋 Only you» step in the same turn too, not only a waiting decision, and no longer says «this line only informs» when a decision or a step waits (Issue #440).

- A typo or an extra space in `assign_areas` no longer stops the assignment of an area without a word. Area names and milestone titles are compared ignoring surrounding spaces, and `huddle doctor` warns about each entry that matches no milestone (Issue #443).

- A Codex watch bound to a closed chat or to an older plugin version no longer keeps the watch and wakes nobody (Issue #438). The Coach's and the Player's Codex watches stop and free the watch when their chat is gone (or the same delivery error repeats) and when a newer Huddle is installed; a new session takes over, with no question, a watch whose last delivery failed; `huddle status` and `huddle doctor` show why a watch stopped and the version a running one uses.

- Every Coach or Both turn asks the waiting decisions and pending steps in that same turn, whatever the first request is, including one that turns the watch off or declines it. The `huddle-watch` paths «always», «off» and «status» now read `queue --json` and ask, the session-start context no longer says to answer nothing until asked for a waiting decision, and a turn that leaves a decision waiting ends with «Pending decisions: #n, #m» (Issue #437).

## [1.0.8] - 2026-11-30

Every change merged after the `v1.0.7` tag (PRs #426, #428 and #432).

### Fixed

- The `why` of a waiting decision in `huddle queue` holds only the «What is blocked» text, as plain text. A separate «Why:» paragraph is no longer mixed in and is used only when there is no «What is blocked» part (Issue #424).
- A bold «Options.» or «Alternatives:» heading ends the «What is blocked» text of a waiting decision, so its `why` no longer ends with the heading word (Issue #427).
- Any bold «Word.» or «Word:» paragraph ends the «What is blocked» text of a waiting decision, and when there is no Recommendation line, `recommendation` is the option marked «(Recommended)», up to its «Trade-off» (Issue #431).

## [1.0.7] - 2026-11-30

Every change merged after the `v1.0.6` tag. The [1.0.6] entries for #356 (follow-up), #367 and #374 describe changes that first ship in 1.0.7: their PRs merged after the v1.0.6 tag.

### Added

- A busy Codex chat no longer fills with outdated Huddle wake messages. Each watch (Player and Coach) keeps a record per chat of the wake it
  queued that the chat has not read, and queues no other until the chat reads the state (`huddle next` or `huddle queue`); the next change then
  queues one. The wake text is a pointer to the current state, and `huddle-play` and `huddle-watch` end in one line when nothing is left (Issue #410).

- Session-start cleanup includes finished Codex worktrees and old repository-owned Huddle temporary folders.
  Dry runs report candidates and kept reasons (Issue #401).

- The Issue board shows `paused` when the Coach pauses an Issue and restores its usual status on resume. Dependencies
  of paused Issues and work waiting on them still follow the existing merge rules (Issue #400).

- Issues and reviews run in parallel in Codex (Issue #404). `$huddle-play` with no number starts one subagent per ready Issue up to the capacity, in the same step, and refills it as soon as one ends; without background subagents it says so with evidence and uses several Codex threads. The Coach's watch and `$huddle-review` review independent PRs in parallel, one subagent per PR, keeping the merge order and the one-watch rule.

- `/huddle-pending` (`$huddle-pending` in Codex) lists pending decisions and steps on demand and presents them one at a time
  with the Issue, area, held work and reason. A Coach or Both session also recognizes «what is pending?» and «¿qué pendientes hay?» (Issue #356).

- `huddle queue` gives each waiting decision and pending step its area, the work it holds, the question or action, the reason,
  the recommendation when recorded, and its age. Both the text and JSON output reuse the Issue listing and comments on GitHub
  and GitLab (Issue #399).

- Codex Huddle selectors stay open while decisions are pending (Issue #356 follow-up, PR #366), and Codex's available selector is used for required decisions in staging tests, guided steps, reviews and role selection (Issue #367, PR #368).

- A Player completion wake follows the conversation goal: the session takes the next authorized step or asks one concrete question (Issue #369, PR #370).

- Huddle decisions stay clear and answerable during active turns, and an open selector is preserved (Issue #383, PR #384).

- The Player queue shows the last machine that worked an Issue and offers a safe handoff that is verified before it goes on (Issue #385, PR #386).

- A configured local Codex notification connection is accepted for Huddle's reactivation (Issue #373, PR #396), and the verified macOS Codex Desktop reactivation is documented (Issue #397, PR #398).

- The Huddle repository's own `huddle.json` sets `capacity` to 8 effort points (PR #411). The default for other repositories stays 5.

### Changed

- The release evidence and the worktree cleanup documentation are refreshed (Issue #379, PR #380), the live Unity handoff verification for 1.0.6 is recorded (PR #372), and the verified Codex fixes of 1.0.6 are documented (PR #377).

- The published Huddle history is integrated back into staging (Issue #394, PR #395).

### Fixed

- An unrelated `huddle next` or `huddle queue` run from a Codex thread no longer clears the unread wake record (Issue #415). Only the first read of
  `$huddle-play` or `$huddle-watch` starting from a wake (`--wake-read`) does, so the «one unread wake per watch» promise of #410 holds while the chat checks the board for other reasons.

- `huddle queue --wait` and `huddle next --wait` accept `--wake-read` and ignore it, as the design says, instead of ending with a usage error (Issue #417).

- A stalled Huddle turn now advances independent work, routes the blocker to the session that can act and asks the creator when
  their choice is needed. Once the answer is recorded, eligible work resumes without another prompt (Issue #403).

- Codex keeps the Coach's «always» watch and the detached Player watch running after they wake a chat. The Coach's next turn
  recovers a stopped watch, status reports its last check and the reason it stopped, and parallel play keeps its turn open
  and refills capacity while subagents work (Issue #402).

- Staging validation resumes after a proposed correction is discarded (Issue #374, PR #375).

- Explicit pauses are honored for parked drafts and board status (Issue #381, PR #392 and the pause commits before it), and started Issues are restored after a pause while dependency review holds are preserved.

- The Coach is woken when a held review becomes actionable (Issue #387, PR #388).

- The Coach watch state is shared across linked Git worktrees (Issue #389, PR #390).

- Each submitted Coach answer is saved before the next Codex question opens (Issue #391, PR #393).

## [1.0.6] - 2026-11-24

### Added

- Huddle's workflow keeps creators focused on decisions while sessions handle authorized implementation, testing, and follow-through (Issue #356).
  Task and Bug Goals state a creator benefit and an observable acceptance criterion. The managed block keeps unanswered choices pending, gives
  a numbered fallback, and resumes the question when possible. After a production merge, the release skill checks the separately published
  version and asks about preparation when it lacks the production changes, with the existing publication gates in place.

- Claude Code and Codex keep a per-session Huddle role (Issue #349). An explicit choice or role-specific request can supply the role. When a Huddle workflow needs an unspecified role, the assistant asks once using the roles eligible for the platform login. The Coach watch and automatic assignment wait for a session using Coach or Both. A Player-only session can use the same login without starting the Coach watch. Existing platform permissions still apply.

- An Issue that needs a tool open on the person's checkout runs in it, one at a time, and leaves it ready to test (Issue #339). The Task templates (GitHub and GitLab) have an optional `## Needs` section: a line `- Editor: <tool>` (or plain `- Editor`; `- Unity Editor` is an alias of `- Editor: Unity`) marks the Issue, and the tool name, or none, is kept as data (`needsTool`, `lib/core/tool-slot.mjs`). The main checkout is one exclusive slot per login: such an Issue starts only when nothing else of the login is active and, while it holds the slot (from its start until the checkout return is verified), no other Issue of that login starts; `huddle next` says «waits for the tool: #n is running» or «#m uses it», other logins are not affected, and an Issue without the section schedules as before (`schedule` takes `toolHolders`). The session checks the main checkout before switching: with changes not committed it never stashes, resets or switches and posts ONE step (`huddle steps <n> --post`) with the choices «commit them», «stash and I will give them back», «wait» (a stash only on that answer). «Is the tool connected?» is one pluggable detector keyed by the tool name (connected, not connected or unknown; the first one is for a game engine's editor); any other or unnamed tool is unknown and always gives ONE step «Open <tool> on the main checkout», which goes on when the person closes it. An Issue that closes while its test steps are open (its PR landed in staging) keeps holding the slot: `steps --post` records it in the shared folder, `huddle next` says «#n (closed, its test steps are still open) uses it», `huddle steps` still lists and closes its steps, and closing the last one records the pending return. The slot stays held if the return stops, the session is interrupted, or a platform read cannot confirm the recorded test steps. The guided `/huddle-steps` flow records an explicit Commit or Stash choice for uncommitted checkout changes. Commit rechecks the checkout and Wait leaves the question pending. An approved stash is tagged and pinned by commit ID with `huddle steps <n> --stash`. The verified return restores that exact stash before releasing the reservation and keeps the backup. A failed or interrupted restoration leaves the reservation in place. `huddle steps <n> --return` releases it after verifying the actual main checkout is clean, on the base and up to date. An empty `- Editor:` is a plain `- Editor`, never dropped. The session works on the Issue's branch in the main checkout, leaves it there with the test steps, and when they are closed returns to the base branch with `--ff-only`, verifies it is clean and up to date and releases the slot, or stops with one question and forces nothing. The functions are pure (`checkoutPlan`, `returnPlan`, `verifyReturn`: a fake status, branch and detector answer in, the commands and the step out); `skills/huddle-play/parallel.md` (section 7) tells the session what to run. Documented in design §24 and the team guide.
- The managed Huddle block tells every session to post steps with `huddle steps <n> --post <file>`, with one action per step. The Coach's session asks the steps with `/huddle-steps`. The Coach's session-start hook shows the number of current steps and the first Issue and action using comments it already reads and records in the shared folder, with no additional platform calls (Issue #345).

- A session posts a list of steps with one command: `huddle steps <n> --post <file> [--dry-run]` (Issue #344, part 1 of 2). The file has a first line `Reason: <why>`, an optional `After: resume|none` (default `resume`) and one block per step with `Step:`, `See:` and `Otherwise:` lines; blank lines, CRLF and the case of the keys are forgiven, a line it does not know, a `See:` or `Otherwise:` before any `Step:`, a repeated key and a file with no `Step:` are refused. The comment is built with `stepsBody` (so `checkStep` and the size limits are the only rules): a refused list prints one line naming the step and posts nothing, `--dry-run` prints the comment, an Issue that is not open is refused, and `labels --issue <n>` runs after the post. Any login can post a list (a Player does it when it stops for the person); closing steps stays Coach only; a later list replaces the earlier one. `/huddle-play`, `/huddle-issue` and `/huddle-steps` point to it instead of building the comment by hand. Documented in design §13 and the team guide. The managed block and the session-start line are part 2.
- The guided skill `/huddle-steps` and the reminders that keep a step in front of the person (Issue #340, part 2 of 2). `/huddle-steps` (`$huddle-steps` in Codex, Coach only) asks ONLY the current step of ONE Issue with `AskUserQuestion` («Done», «I could not do it», «It failed», «Skip it»; the Issue goes on without a skipped step), records the answer with `huddle steps <n> --done|--failed|--skip` and never asks the person to type it, then shows the next step and the next Issue. `huddle queue` (block «Steps only you can do», key `steps` in `--json`), the «Stalled» block of `huddle next` and `huddle status` list a pending step as «waits for you: step i of n of #N: …»; the Coach's session and the watch ask it again once per turn and wake with «asked at <time>, still waiting», using the record of Issue #335 (`huddle asked <n>` now accepts an Issue with a step pending). Only the dependent work is held (`holds`, and a review shows `heldBy` with `heldFor: "step"`); independent reviews and merges go on. `/huddle-play` and `/huddle-issue` tell a session to write the list in the form of Issue #338 and never to hand the person a command. Documented in design §13, §19 and §21 and the team guide.
- Steps for the person are data, and `huddle steps` reads and closes them (Issue #338, part 1 of 2). A session that stops because only the person can go on writes one Issue comment with a visible list «🙋 Step 1 of 3: …» and a hidden marker `<!-- huddle-steps {json} -->` (the steps, the reason and the ending, `resume` or `none`); a later list replaces the earlier one. The writer in `lib/core/steps.mjs` refuses a step with two actions and a step that tells the person to type a `huddle` command. New command `huddle steps [--json]` lists the pending steps of the login's Issues (the one most other work waits for first, then the oldest), and `huddle steps <n> --done | --failed --note "<text>" | --skip --note "<text>"` (Coach login only) closes the current step with a hidden marker (`huddle-step-done:i`, `huddle-step-failed:i`, `huddle-step-skipped:i`) and runs `labels --issue <n>`. The last step done on a list that says `resume` puts the Issue back in play exactly as `huddle pause <n> --off` does (same code); a failed step never resumes it and points to `/huddle-bug`. The skill `/huddle-steps` and the reminders are Issue #340.
- The ask rule is in the Huddle block, and an unanswered question is asked again and blocks only what depends on it (Issue #335). The managed block (template, `CLAUDE.md`, `AGENTS.md`) has a new section: every real question to the person is asked with `AskUserQuestion` (Codex: `request_user_input`; otherwise a numbered list ending «Other: tell me what you prefer»), never as a paragraph in a status answer. New command `huddle asked <n>` records that a waiting decision was asked; `huddle queue` shows «asked <n> times, last at <time>» (`--json`: `asked: { count, at }`), the session asks it again once at the start of each Coach turn and each watch wake with «asked at <time>, still waiting», and it holds only what depends on the answer: `queue` lists the Issues a decision `holds` (by «Depends on» or a shared allowed file, `CHANGELOG.md` aside) and marks their reviews `heldBy`; independent reviews and merges go on. `/huddle-decide` and `/huddle-watch` say so. The block marker stays `v1`, as in earlier block changes: `/huddle-update` refreshes the block by its text.
- An open PR/MR linked to no Issue is never invisible (Issue #334). `huddle queue` lists every open PR/MR into the staging or default branch that closes no Issue (number, title, head branch, and the Issue its «Refs #N» or its branch points to), drafts apart, with the advice «Put «Closes #N» in its description, or open a separate Issue»; `--json` has a new key `unlinked`. `huddle doctor` adds one warning line when any exists. A merged PR that only said «Refs #N» (or «Part of #N») and closed nothing is named by `huddle land` and `huddle queue` while #N is still open (`--json`: `mergedWithoutClosing`). `/huddle-decide` and `/huddle-review` now say a PR that fixes only part of an Issue is linked with «Closes» to a smaller Issue and the rest is a new Issue, never «Refs #N». How PRs are matched to Issues for the labels and the review items is unchanged, and the lists cost one call for the open PRs/MRs and one per base for the merged ones, never one per PR.

### Fixed

- A path with spaces under «Allowed files» is read whole, not cut at its first space (Issue #333): `Assets/1 Scenes/Mentor Dashboard/Mentor Dashboard.unity (new)` is one file, so `huddle next`, the board and `huddle conflicts` no longer report a shared phantom file such as `Assets/1` between Issues that touch different files. The path ends at a `code` span, or at a trailing «(…)» group or a spaced hyphen, en dash or em dash separator; an item whose first word was already a complete path (`lib/a.mjs the reader`) reads as before.

- Tool checkout diagnostics identify a detached HEAD before switching or returning. A literal `<tool>` placeholder still reserves the checkout and prompts for an unnamed editor (Issue #351).

- The Codex Player watch stays active when the parallel queue is empty at startup or after the last Issue finishes (Issue #361).
  If Codex queues a notification without resuming the chat, the watch keeps checking for new work and avoids sending the same notification twice.

- Huddle uses Codex's available selector for required decisions in staging tests, guided steps, reviews, and session role selection (Issue #367).
  It waits for the answer and offers numbered choices when the client has no selector.

- `$huddle-test` continues the current staging test round when the Coach discards a correction (Issue #374).
  It refreshes the staging list, keeps approvals intact, and advances to the next eligible independent Issue or its decision prompt.

## [1.0.5] - 2026-11-24

### Changed

- The cross-login text of `huddle next` says «circle» only for a real two-way case (Issue #329): a foreign Issue that is simply active reads «#n waits for #m, which runs for <login>». Words only: every scheduler decision and the `--json` keys are unchanged.

### Fixed

- An unclosed code fence in an Issue body hides only up to the next `## ` heading (Issue #326), so `dependsOn`, the effort and the allowed files are still read from the sections after it, in the board, `huddle next` and `huddle conflicts`. A fence of four backticks closes only on a line of four or more. Design §19 says a pending decision is «asked again», and the «Asking the Coach» section of the review skill says what the watch's review subagent does when it cannot ask.
- A `huddle.json` written by a newer Huddle no longer breaks an older session (Issue #325): when its `setup_version` is newer than the running Huddle, unknown keys are ignored and every command says one line on stderr («huddle.json was written by Huddle X and this session runs Y: it ignores …. Reload the plugin»), never inside `--json` output. A typo (an unknown key with a `setup_version` that is not newer) and every other validation error fail exactly as before. `huddle doctor` names both versions and the action (reload the plugin), and its `setup` warning with equal versions now says which files differ instead of repeating the versions.

## [1.0.4] - 2026-11-24

### Changed

- Every decision for the person is asked as a multiple choice with «Other» (Issue #321): `/huddle-decide`, `/huddle-watch`, `/huddle-review`, `/huddle-release` and `/huddle-test` ask it with `AskUserQuestion` (up to 4 questions per call, 2 to 4 options with their trade-off, the recommended one first, the automatic «Other»), in OpenAI Codex with `request_user_input` when the session has it and otherwise as a numbered list ending with «Other: tell me what you prefer». The watch asks a waiting product decision at once, batched up to 4 per call, and answers it as `/huddle-decide` does; `triage` is still only reported, now offered as «triage now with /huddle-bug» or «later». A pending decision stays in `huddle queue` and the «Stalled» block of `huddle next`, is asked again once per session start, and a message with no answer ends with «Pending decisions: #n, #m». A technical question with a clear best answer is still decided without asking.

### Added

- The readers of an Issue's sections are consistent (Issue #318): a `None` or `(none)` allowed-files line lists no file in the shared reader (a file named `none.mjs` still counts) and `huddle conflicts` uses it; `section()` and `dependsOn` skip headings inside fenced code blocks; an interrupted Issue and another login's interrupted Issue with overlapping files no longer wait for each other (the lower number resumes, `huddle next` says so); and `huddle next` ignores another login's `in progress` Issue that has `needs decision`.

- `huddle conflicts --apply --order <n>,<n>,...` takes the Coach's order (Issue #315): each named Issue depends on the named ones before it that it shares a file with, the other pairs keep the suggestion, a circle still writes nothing, only the Coach's login may apply it, `--dry-run` works, and an Issue that is not open or named twice is refused with no change. Three small reading fixes in `huddle conflicts`: `None` / `(none)` in «Allowed files» is no file, `CHANGELOG.md` does not stop an Issue from being docs-only, and a fenced `## Depends on` is not edited.

- An active Issue now holds its allowed files against every Player, not only the same login (Issue #313): `huddle next` never offers a candidate that shares a file with another person's active Issue («shares <file> with #n, which runs for <login>»), and `huddle labels` shows it `blocked` with that reason until the holder stops being active. The holder never uses the other person's points (`used` and `capacity` are unchanged); another login's explicitly paused Issue holds nothing on the board; in `huddle next` other logins are read from the Issue's «in progress» label alone, with no new call. Same-login behaviour is unchanged.

- The Coach can see planned file conflicts between open Issues and settle the order (Issue #312): `huddle conflicts` lists every pair of open Issues that share an allowed file (a path ending in `/` covers what is under it; `CHANGELOG.md` and a doc shared by two docs-only Issues are ignored) as «first / then / file», with a suggested order (an Issue the other depends on, then a blocking bug, then the lower number) and the Issues with no conflict, with `--json`; `huddle conflicts --apply` (the Coach's login only; `--dry-run` shows it first) adds `- #first` to the «Depends on» of each later Issue, never twice and never a circle (it stops and names the link to break), then runs `huddle labels` once, so the board shows `blocked` with the usual reason. `/huddle-issue` warns when a new Issue's allowed files overlap an open Issue and offers to add the dependency.

## [1.0.3] - 2026-11-23

### Changed

- A new session after a closed chat or a restart resumes with no block (Issue #304): a Coach or Player watch whose owner is dead (its process gone, a pid reused after a restart, a stale heartbeat, or a session that was reviewing before the computer started) is taken over with no question and no `--take-over`; the session start clears the wait markers of sessions that are gone, so no warning says «run /huddle-play n» for nothing; an Issue in progress on this machine with commits whose worker is gone is offered by `huddle next --json` under `resume` with `kind: "interrupted"`, and `huddle take <n>` claims it (`labels --started` and `take` now leave a per-Issue worker mark in the shared folder); the first round of a new Coach watch rebuilds the lost `--seen` keys for reviews from the `Reviewed head:` line of the Coach's comments. The request items of `resume` now carry `kind: "request"`.

- An Issue that waits only for a file uses none of the Player's points (Issue #303): an active Issue held back only by a file of another Issue is not counted in `huddle next`'s «in use», is listed apart as «waits for files» (`waitsForFiles` in `--json`), keeps its place and its files, and counts again when the holder is done; a circle of file waits is resolved by the older Issue first and said in the output. Dependency and capacity waits and the board's labels are unchanged.
- The flow says why nothing moves (Issue #302): when nothing can start or resume, `huddle next` (text and `--json` key `stalled`) lists each open Issue with who must act (the Coach's decision or review, a step only the person can do, another Issue or file, a pause), and names a circle of waits with the link to break; `huddle status` repeats it in one line from the shared folder, and the Player's watch tells it once each time the set of reasons changes.
- An explicit pause frees the files of the paused Issue (Issue #300): a paused Issue holds none of its allowed files, with or without commits, in `huddle next` and in the `blocked` label, so a pause can no longer close a circle of waits; `huddle next` says once, on its «paused» line, that the files are free and the branch must be updated from the base when it comes back. Parked work (`needs decision`, a draft waiting for a dependency) keeps the rule of Issue #291.

### Fixed

- Interrupted Issues read the signs better (Issue #308): uncommitted edits in the Issue's worktree (the newest changed file, by its modification time) count as activity, so an Issue whose chat is still editing is no longer offered as `interrupted`; the key of an interrupted entry now carries the last commit and the worker mark (`resume:#n:interrupted:<hash>`), so a second interruption of the same Issue wakes a long-running Player watch again.
- A stop for a dependency writes it down (Issue #298): a Player session that stops «waiting for #X» adds `- #X` to the Issue's «Depends on» (removing `- None`), comments why, turns an open PR/MR into a draft and runs `labels --issue`, so the parked rule of Issue #291 can give its points back; a parallel subagent does the same and the main session checks it.

## [1.0.2] - 2026-11-22

### Changed

- A red base branch no longer stalls reviews (Issue #290): when a PR's suite fails, the review compares the failing tests with the base branch; a PR with no new failure is merged, the base's failures become one follow-up Issue, a baseline that cannot be compared goes to the Coach as a decision, and the watch names the PR and the reason once when a review stops.

### Added

- The Coach can pause an Issue (Issue #291): `huddle pause <n> [--reason <text>]` leaves a «Paused by the Coach» comment and `huddle pause <n> --off` resumes it (Coach only, no new label; the newest comment wins). A paused Issue, and an Issue that is parked (`needs decision`, or a draft PR waiting for an open dependency), stops using the Player's capacity: `huddle next` lists it apart, never starts or resumes it, and its allowed files hold other Issues only when it has a branch with commits.

### Fixed

- The board's `blocked` label follows the pause and parking rules of `huddle next` (Issue #294): the file wait of `fileWaits` and `plan` ignores a paused or parked Issue that has no commits and no pushed branch, and a paused dependency keeps `blocked` with a reason that says it is paused.
- `huddle next` counts points in one way (Issue #291): the «no room: X of Y points in use» message of a resume gave the points of the work already running (4 of 5) while `used` and the over-capacity line gave the total (8 of 5). Both read the same total now.

## [1.0.1] - 2026-11-22

### Added

- Huddle tells the machines of one login apart (Issue #283): `huddle machine` shows this machine's id and name (`huddle machine <name>` sets it), a session that starts or takes an Issue leaves a «Working on this from <name>» claim on it, and `huddle next` counts only this machine's work against the capacity. Work claimed by another machine is listed apart in `next` and `status`, is never offered here, and its allowed files still keep a clashing Issue waiting. No new label.

### Fixed

- Closed Issues no longer leave abandoned wait warnings after `huddle land`, `huddle labels --issue`, or `huddle clean` (Issue #281). Running waits keep their heartbeats, and a closed Issue whose marker remains points to `huddle wait <n>` for cleanup.

## [1.0.0] - 2026-11-22

### Added

- A guided test of staging (Issue #269): the `/huddle-test` skill (`$huddle-test` in Codex) walks the Coach through the Issues in staging that are not tested, one at a time and in an order it explains, with plain steps for each, and marks an Issue «tested in staging» only after the Coach says it passed. The Task templates have an optional «How to test in staging» section, `/huddle-issue` asks for it, and `/huddle-release` points to `/huddle-test`.

### Fixed

- The dashboard's API cost is audited (Issue #276): hand-worked tests pin that input, output, cache-read and cache-write tokens are each priced at their own list price, for Claude Code and for Codex, and that a range's total equals the sum of its models, tools, people and Issues. No price arithmetic was wrong; the figures of 2026-11-21 differed because Claude 5.x models had no price before #265. §26 states how each kind is priced.
- The dashboard ignores zero-token rows (Issue #272): a row with no tokens at all, such as Claude Code's `<synthetic>` messages, is never named under «No price for» and never makes a cost «partial». A model with tokens and no price still does. `huddle usage` is unchanged.
- Tokens are attributed to their Issue (Issue #266): `huddle usage` showed `no Issue` for every row because the Issue was looked up only through an open PR/MR, and the transcripts of finished (removed) worktrees were not read at all. It now also finds the Issue through the merged PR/MR of the branch (by its own source branch, asking for the branch by name when it is older than the newest 200), and reads the Claude Code and Codex transcripts of removed worktrees, using the recorded branch or the folder name, and only those inside this checkout. The default branch stays `no Issue`.
- Claude Code model names find their API price (Issue #265): `claude-opus-5-5` (with an optional date suffix) matches `anthropic/claude-opus-5.5` by a general rule, so the dashboard stops saying «no price» for them. The old aliases still work, and an unknown family or version still has no price.

### Changed

- The Get started page shows step 1 in tabs (Issue #273): «Claude Code» and «OpenAI Codex», and inside Codex «Install» and «macOS», so a person sees only the path they chose. Built by `site/js/tabs.js` as accessible tabs (arrow keys, Home and End, visible focus, no animation under reduced motion); the page still shows all its text without JavaScript. `#codex` and `#mac-codex` open the right tab, a change of tab updates the hash without scrolling, and the last tab is remembered in the browser (the hash wins).
- The dashboard shows the API cost only (Issue #264): the «Paid in plans» column, the plan figures and the verdict about plans are gone from the page and its model. `huddle plan` and `huddle prices` work as before.
- An assigned Issue that waits for a file it shares with an active Issue shows `blocked` on the board (Issue #250), as a dependency wait does, with the Issue and the file in the output of `huddle labels` and `huddle next`; it goes back to `assigned` when the conflict clears. No new label; a wait for capacity alone stays `assigned`.
- Faster review rounds, never CI (Issue #244): the Coach runs the full suite only when it is about to approve, on the exact head it merges in a
  fresh worktree (never a merge without that run); a docs-only round is approved without a new run; the Player runs the tests of the area it
  touched while it fixes and the full suite once, right before pushing. No workflow is added.
- The Coach's watch checks every 2 minutes by default instead of 5 (Issue #243), so a ready PR waits less. No setting in `huddle.json`; `/huddle-watch 10m` still sets another interval.

### Fixed

- Dashboard readability (Issue #262): token tables fit within their cards, partial API costs are separated from plan costs, and the daily
  chart shows localized dates and accessible counts.
- Parallel play never goes over the Player's capacity (Issue #240): a request that came back with changes requested and waits for room still
  holds its points, so `huddle next` no longer starts an Issue that would put the used points above the capacity; over capacity it starts nothing
  and says «6 of 5 points in use: finish one first».

### Added

- The dashboard (Issue #232): `/huddle-dashboard` (`$huddle-dashboard` in Codex; the `dashboard [--no-open]` command of the CLI) writes a private dark page to
  `.huddle/dashboard/index.html` and opens it: summary (Issues closed, team tokens, would cost by API, paid in plans, the difference), progress by area,
  who does what now, tokens and cost per person, tool and model, cost per Issue and per effort point, pace (Issues closed per day, median time from start
  to merge, review rounds) and releases, with a 7 days / 30 days / all filter. Nothing is loaded from the network, and `prefers-reduced-motion` gets a
  still, complete page. Setup and update add `.huddle/` to `.gitignore`, and the progress Issue says how to open it. The adapters gain `issueBody`.
- The session start never offers a request another session already took (Issue #239): before asking «Do you want me to continue?» the session runs
  `huddle pending` again, and `huddle take` on a request already marked 👀 says so in one line and exits 1.
- The Player keeps working by itself (Issue #248): `/huddle-play` with no number resumes the Coach's requests nobody took, starts what fits,
  and keeps one Player watch (`huddle next --wait`, `--codex` in Codex) that wakes the session when there is something to do, with no tokens.

- The Coach merges when the PR/MR is correct and safe (Issue #252): a review asks for changes only for what blocks; a rarer edge case or
  extra hardening is merged and written right away as a new Issue, instead of another round.
- Each person's token summary is shared on the `huddle-usage` branch (Issue #230), numbers only, at most once an hour from the session
  start, written without touching the working tree or the current branch; `huddle usage --team` sums the team and keeps each person apart.
  Only in a private repo by default: a public one shares nothing unless `share_usage` is `true` in `huddle.json`.
- Five base skills adapted from MIT-licensed Superpowers (Issue #235): `huddle-tdd`, `huddle-debug`, `huddle-verify`,
  `huddle-answer-review`, and Coach-only `huddle-brainstorm`. They are concise, work in Claude Code and Codex, retain
  Huddle's Issue/worktree/review rules, and carry their upstream attribution in `skills/THIRD-PARTY.md`.
- The website now uses Huddle's dark dashboard palette, system typography, glowing controls and drifting colour.
- API and subscription prices (Issue #231): the new prices command reports the daily OpenRouter/LiteLLM API table and dated Claude and
  ChatGPT plans; the plan command stores each person's selections locally, and `huddle.json` can carry negotiated plan overrides.
- Local token accounting for the dashboard (Issue #229): the new usage command reads Claude Code and Codex transcripts
  from this machine, across the checkout and its worktrees, grouping numeric totals by day, tool, model and Issue. It never sends the
  transcript data to the platform; broken or half-written lines are skipped with a stderr warning.
- Updating Huddle works in Codex (Issue #225): in a Codex session the version notice, `huddle doctor` and `/huddle-update` give Codex's
  steps (`codex plugin marketplace upgrade huddle`, `codex plugin add huddle@huddle`, a new chat) instead of Claude Code's.
- The README, the team guide and the website cover OpenAI Codex (Issue #227): Huddle works in Claude Code and OpenAI Codex, the Coach
  and the Players may use either, the Codex install and update, one watch per repo, and what is adapted but not yet tried live in Codex.
- The README, team guide and get-started page give Mac setup steps for Huddle in Codex and explain how a Coach switches the watch
  between two computers (Issue #246).
- Take over a stuck watch, when the person asks (Issue #222): if the session that holds the watch took something to review and never came
  back (closed, or out of quota), `/huddle-watch` in another session says what it took and when, and asks «Take over?».
- The language holds in Codex (Issue #221): the session start names it in full («Spanish»), Huddle's own messages never change it, and the
  messages Huddle sends into a Codex chat end with «Answer the person in Spanish.».
- The docs say the Coach can work in Codex too (Issue #214), with one watch per repo whatever the tool; only design work needs Claude Code.
- A set-up repo comes nearly ready in Codex (Issue #215): setup and update write `.codex/config.toml`, which declares Huddle for Codex in
  that repo; a new machine needs one `codex plugin marketplace upgrade huddle` and the hook trust. `huddle doctor` and the session start say
  when this machine has Codex without Huddle.
- The Coach's skills work in Codex (Issue #213): review, issue, bug, decide, areas, team and release. Design Issues and design reviews
  still need Claude Code.
- The Coach's watch in Codex (Issue #212): `/huddle-watch` waits with no tokens in a process of its own and wakes the Codex chat when
  something waits; `/huddle-watch always` starts it in each Codex session too, unless another session already holds the watch.
- One watch per repo, whatever the tool (Issue #211): with Claude Code and Codex open at once on the Coach's login, the first session
  that turns the watch on keeps it (also while it reviews), and the other says where it runs and does not start a second one. The watch's
  marks now live in `~/.huddle`, read by both tools; the ones set before are kept. `huddle status` names the tool of the running watch.
- Each person's language, in Claude Code and Codex (Issue #209). The session start names it, so even a session opened with only a
  command answers in it: the person's own (`huddle language <lang>`), else the team's (`language` in `huddle.json`, asked by
  `/huddle-setup` and once by `/huddle-update`), else the machine's. The repo stays in English.
- Codex hook trust (Issue #207): the VS Code chat has no `/hooks`, so Players trust Huddle's SessionStart hook once in terminal Codex,
  which shares its configuration; the team guide gives the Windows `--no-daemon` steps and the same check after an update.
- A mixed team (Issue #202): the README and the team guide say how a Player works in OpenAI Codex while the Coach stays in Claude Code,
  one person on two plans if they like, with the Player's setup in plain steps. `huddle wait --codex` refuses with one clear line inside a
  Codex sandbox with no network, and `/huddle-play` runs the commands that reach the platform with network access.
- `/huddle-play` works in OpenAI Codex (Issue #201). `huddle wait <n> --codex` waits in a process of its own with no tokens and, when the
  Coach answers, sends the Codex session a message to go on (`codex queue`; an open Codex chat in VS Code answers it by itself). In Codex
  the Player never reviews or merges, even on the Coach's login; Design Issues and the Coach's skills stop there with one line.
- Huddle installs in OpenAI Codex (Issue #199): `codex plugin marketplace add SrProfessional/Huddle`, then `codex plugin add huddle@huddle`.
  The skills and the session-start hook run there; in Codex the hook always tells the session where the `huddle` command is. Proven on a
  real Codex (docs/design.md §25). For Players; the Coach stays in Claude Code.
- The Huddle rules in `AGENTS.md` too (Issue #200), the first step for OpenAI Codex: setup and update write the same managed block into
  `CLAUDE.md` and `AGENTS.md`, keeping the project's own text outside the markers. A repo set up before gets `AGENTS.md` on its next
  `/huddle-update`.

### Fixed

- Huddle skills send Issue, PR/MR and comment text from temporary files in Claude Code and Codex (Issue #241), preserving line breaks and backslashes on Windows.

## [0.9.5] - 2026-11-17

### Changed

- Reviews cost less (Issue #195). A PR/MR that no longer merges cleanly into its base is not reviewed: the watch sees it with no Claude
  tokens (`huddle queue` now carries each review's `merge` state) and asks the Player itself to bring in the base branch, once per head.
  The Player's session merges the base in before opening the PR/MR and before «Ready for review again». A later review round reads only
  the diff since the head it reviewed (`Reviewed head: <sha>`), and the review keeps only the summary lines of the test output.

## [0.9.4] - 2026-11-16

### Changed

- The Coach's session decides what has a clear best answer and keeps going (Issue #189). It no longer stops on technical or process
  questions (a budget, a file a test needs, the order of the work, the follow-up Issues it proposed, a Player's technical decision): it
  takes the best option and says in one line what and why. It still asks about the product, money, secrets, security, deleting and
  production. Old names: the block says «AI Manager» and «developer» in older text mean the Coach and the Player, and `/huddle-update`
  rewrites them in the project's own `CLAUDE.md` text.

### Fixed

- The watch comes on time, and a failing round shows (Issue #191). A round now starts every interval from the start of the previous one,
  and the full labels pass runs at most every 15 minutes, so a ready PR waits at most one interval (it could wait ~10 minutes on a big
  project). The heartbeat of the watch and of the Players' waits is written only after a good round; a failing round records its error,
  and `huddle status` shows it. The Coach's session reads `huddle queue` before saying what waits, never its memory.

## [0.9.3] - 2026-11-15

### Fixed

- One repo, one id on the machine, whatever the case of its path (Issue #185). On Windows the same folder can come as `d:\...` or `D:\...`
  (VS Code and a terminal differ), and Huddle saw two repos: `/huddle-watch always` set from one was not seen from the other, and
  `huddle status` could miss a live watch. The id now comes from the normalized path; what was set under the older id still counts.

## [0.9.2] - 2026-11-15

### Added

- `huddle status`: is the watch alive, and are the review waits? (Issue #181). The watch and each Player's wait leave a heartbeat every round
  on the machine; `huddle status` (no network, no login) and `huddle doctor` say each one's last check, and a stale one says how to start it
  again. `/huddle-watch status` uses it, so it answers right even when its session lost track.

### Fixed

- Huddle works on every branch of a set-up repo (Issue #179). On a branch with no `huddle.json` (made before Huddle was set up) it reads
  the default branch's copy from git, with no network, and says so in one line; `huddle doctor` says which copy it read. `huddle update`
  and setup change nothing there and say how to bring the file. The session start says when the branch has no Huddle block in
  `CLAUDE.md` and where the team's rules are. Huddle no longer looks for `huddle.json` outside the git repo, so a worktree under
  `.claude/worktrees/` never takes the main checkout's file.

## [0.9.1] - 2026-11-15

### Fixed

- The Coach's session merges a reviewed Issue PR/MR without stopping to ask (Issue #175, H72). The `CLAUDE.md` block has «Standing
  orders of the Coach»: merging into staging after `/huddle-review`, `huddle land`, the labels, and the PRs/MRs of `/huddle-update` and
  `/huddle-team` need no confirmation; only `/huddle-release` (staging to production) asks. A Coach who works on an Issue (a team of one)
  goes on from the PR/MR to the review and the merge by itself. Run `/huddle-update` in each repo to get the new block.

## [0.9.0] - 2026-11-15

### Added

- The website and the PDF guides say effort, capacity and the parallel work (Issue #171, H71): a new «Effort and capacity» section on
  «How it works», `/huddle-play` alone on «Get started» and in the first-day PDF, and one paragraph in the guide PDF.
- The Coach's watch reviews several PRs/MRs at once, by effort (Issue #165, H68; `docs/design.md` §19 and §24). Each review is a
  background subagent with a clean context, within `review_capacity` effort points (default 5); the subagents never merge. The watch
  merges one at a time, checking each PR/MR again against the updated base first, and asks for an update instead of merging when it no
  longer merges cleanly or its tests fail. Review items of `huddle queue --json` carry their `effort`.
- One Player session works on several Issues at once, by effort and capacity (Issue #164, H67; `docs/design.md` §24). `/huddle-play`
  with no number hands each assigned Issue that fits to a background subagent with a clean context, keeps the review waits in the main
  session, continues the same subagent when the Coach asks for changes, and starts the next one when room frees. The capacity is 5 points
  by default (`capacity`, `capacity_per_person` in `huddle.json`); a Player can only lower theirs, on their machine (`huddle capacity`).
  `huddle next` shows what starts and what waits. Work in review uses no room; two Issues that share a file never run at once.
- Each Issue has an effort of 1, 2 or 3 points (Issue #162, H66; `docs/design.md` §24). Every Issue template has an «Effort» section
  (2 when an Issue has none). `huddle effort --suggest <file>` proposes one from the Issue's allowed files, tests, migrations and folders,
  and says when an Issue is too big and should be split; `/huddle-issue` and `/huddle-bug` use it. `huddle effort <n>` shows an Issue's
  effort. It is the base of the parallel work of #164 and #165.

- `/huddle-watch always` keeps the watch on (Issue #160, H65). `huddle queue --always` leaves a mark for the repo on the AI Manager's machine
  (never in the repo), and each of their session starts there says «the watch starts now, as you asked» and has Claude start it before
  anything else. `/huddle-watch off` also forgets it. A developer's login never starts it.

### Changed

- **The roles are now Coach and Player** (Issue #166, H70). The person who writes the Issues, answers the decisions, reviews and merges
  was the «AI Manager» and is now the **Coach**; the people who work on the Issues with a Claude Code session, code or design, were
  «developers» and are now **Players**. Every guide, PDF, website page, skill, template, the `CLAUDE.md` block and the CLI messages use
  the new names; the skill names do not change. Nothing breaks: `huddle.json` takes `coach` (setup writes it on a new repo), and
  `ai_manager` keeps working (both set to different logins is an error). The label «changes requested from AI Manager» is now
  «changes requested from Coach»: the full `huddle labels` renames the old one once, and both names are read until then. GitLab's own
  member role «Developer» keeps its name. The website and the guide PDF also say `/huddle-watch always`.

- `/huddle-watch` waits in the background with no Claude tokens while nothing waits (Issue #157, H64). It was a recurring job that woke
  the AI Manager's session every few minutes for a Claude turn that mostly found nothing, and it expired after 7 days. Now the session
  runs `huddle queue --wait [seconds] [--seen <keys>]` as a background command, the way a developer's session runs `huddle wait`: a Node
  loop that reads the queue each round and wakes the session as soon as something new waits; only a round with nothing new runs the
  labels pass (it took minutes on a real project, the queue seconds). `huddle queue
  --wait-off` stops it at its next round. The review is still done by the session's own model, and turning the watch on is still the AI
  Manager's order to review and merge. The guides, the guide PDF and the website say so.

## [0.8.5] - 2026-11-15

### Fixed

- One command sets the session's label and recomputes the Issue (Issue #153, H63). `huddle labels --issue <n> --started` adds
  `in progress` and takes `assigned` off; `--needs-decision` adds `needs decision` and takes `in progress` off, in the same run.
  `/huddle-play` and the `CLAUDE.md` block use them instead of «add the label, then run labels», which a real session left half-done
  (`assigned` next to `in progress`, then `in progress` next to `needs decision`). The labels output says what goes on and what comes off
  instead of «(keeps its label)».

- A developer's session that stops for a decision keeps waiting for the answer (Issue #151, H62). After «⛔ Issue #N stopped: waiting
  for a decision», `/huddle-play` starts `huddle wait <n>` in the background, as it does after the PR/MR, so the AI Manager's answer
  from `/huddle-decide` is picked up by itself. Before, the developer had to notice it and type `/huddle-play <n>`.

## [0.8.4] - 2026-11-15

### Fixed

- Setup and update say only what the person must do (Issue #147, H61). `/huddle-setup` run by a developer on a project already set up
  stops and changes nothing: it names the AI Manager and points to `/huddle-play`; with an old clone that has no `huddle.json` yet, it
  finds the file on the remote's default branch and says to update the copy instead of offering the developer's own login as AI Manager.
  `/huddle-update` no longer repeats the first-install notes (run `huddle labels` once, send the install routes), and its last line says
  that the files apply to every branch once its PR/MR is merged, while the plugin is per machine. When the AI Manager runs it, the session
  merges the update PR/MR itself, without asking (a developer's session still never merges).

## [0.8.3] - 2026-11-15

### Fixed

- The update notice and `huddle doctor` name the scope Huddle is installed in (Issue #143, H60). They read Claude Code's
  `installed_plugins.json`: a user install gets `claude plugin update huddle@huddle --scope user`, a project install keeps
  `--scope project`, and the per-project command stays the fallback. Before, a user install was always told `--scope project`.

## [0.8.2] - 2026-11-15

### Added

- The AI Manager's session start says what waits for them (Issue #138, H59): one line with the PRs/MRs to review, the decisions and the
  bug reports to triage, from the same computation as `huddle queue`. It only informs: nothing is reviewed or merged until the AI
  Manager asks. The README, the guides, the PDFs and the website now say what waiting costs: the developer's waiting session uses no
  Claude tokens and no GitHub Actions or CI minutes, and each `/huddle-watch` check is a short Claude turn; the home and get-started
  pages name `/huddle-watch`.

### Fixed

- `/huddle-update` always gets the newest Huddle (Issue #136, H58). It updates the plugin every time instead of trusting the release
  lookup, which is cached for a day: a cache read before a release made a repo on 0.8.0 skip 0.8.1 and ask the removed `labels_job`
  question. It updates the install this project uses, read from `claude plugin list --json` (`--scope project` or `--scope user`). A
  cached release older than the installed plugin is looked up again, and `huddle doctor` always looks up fresh.

## [0.8.1] - 2026-11-14

### Changed

- The README, the guides, the PDFs and the website match 0.8.0 (Issue #132, H57). They no longer describe a cloud labels job, a GitLab
  schedule or `HUDDLE_TOKEN` as default steps: the sessions keep the labels right on both platforms. The first-day guide, both PDFs and the
  «How it works» page state that every change to an Issue goes through a session and that the next one repairs the board; the website and
  the guide PDF describe the staging flow (`staging_branch`, `huddle land`, `huddle tested`, `/huddle-release`), with a new «Staging»
  section on «How it works». The GitLab job template no longer calls `hourly` the default, and `/huddle-setup` no longer says nothing uses
  the staging branch. A new test keeps the old sentences out.

- `/huddle-setup` and `/huddle-update` no longer ask how the cloud labels job runs (Issue #130, H56; `docs/design.md` §23). Every repo gets
  `sessions` with no question (no cloud job, no CI minutes), and setup and update do not write the key: the session-start repair (§22) is the
  safety net, local and free. `hourly` and `events` keep working when written by hand in `huddle.json`, and a value already there is kept; no
  skill or guide offers them. The note for a leftover labels job file now says to set `"labels_job": "hourly"` in `huddle.json` instead of
  answering a question. The GitLab quickstart no longer lists a schedule or a token as default steps.

## [0.8.0] - 2026-11-14

### Added

- Issues change only through a session, and the board repairs itself when a session opens (Issue #125, H54; `docs/design.md` §22 and §23). The rule: every change to an Issue
  (create, edit, close, reopen, merge) goes through a Huddle session, which then runs `huddle labels`; still fine by hand: reading and commenting, the bug report form, and a tester's
  «✅ Tested in staging» comment. It is a rule, not a lock. New: `huddle labels --no-assign` (recomputes every label, never assigns); the session-start hook starts it in the background
  (at most once every 10 minutes per repo and machine, `--no-assign` unless the login is the AI Manager) and the next hook output or `huddle notice` says «Huddle corrected N label(s)»
  once; `"labels_on_start": false` turns it off. `/huddle-issue` and `/huddle-bug` run the full `huddle labels` right after creating the Issue; `/huddle-review` and `/huddle-release`
  describe how the AI Manager reopens an Issue. **The default of `labels_job` is now `sessions`** (see the next entry).

- `labels_job` in `huddle.json`: the cloud labels job is a safety net and each project chooses how much of it runs (Issue #121, H52, the second of two; `docs/design.md` §23).
  `sessions` (**the default** when the key is absent: no cloud job, no CI minutes), `hourly` (once an hour and on a manual run, a safety net) or `events` (every event, as before).
  One template per platform, rendered for the mode by `/huddle-setup` and `huddle update` (GitHub: the `on:` block; GitLab: the `rules`; `sessions` writes no file). On GitLab the
  interval is a project setting (cron `17 * * * *` for `hourly`, `*/10 * * * *` for `events`), told in the file's comment, the report and the skills. New question `labels-job`
  (`since: 0.8.0`), flag `--labels-job`, and a `labels job: <mode>` line in `huddle doctor`. An unedited labels file of any mode is refreshed to the mode asked; an edited one is kept and reported.
  **Behaviour change:** a repo with no `labels_job` key now gets `sessions` the next time its labels file is refreshed, instead of the every-event job it had; the report names the file that can be deleted in a PR.

- The sessions keep the labels right themselves (Issue #120, H51, the first of two; `docs/design.md` §22 and §19). `huddle-play`, `huddle-review` and `huddle-decide` run
  `huddle labels --issue <n>` at each step an Issue changes state, and `huddle-watch` runs the full `huddle labels` before `huddle queue --json` in each tick and in the
  first check. Best effort: a failure is one line and never blocks. A developer's session never assigns. The `CLAUDE.md` block says who runs it and that nobody edits a
  Huddle label by hand; the cloud job is the safety net (its template is H52).

- The «tested in staging» marker and `/huddle-release` (Issue #115, the last of four, `docs/design.md` §21). With `staging_branch` set, nothing goes to the default branch until
  every Issue in staging was tested there. `huddle tested <issue>` (AI Manager only) posts the comment `✅ Tested in staging` and adds the label `tested in staging`; a login in the new
  optional `testers` list may write the same comment by hand. The evidence is the comment, valid only when newer than the Issue's last staging merge (a fix after the test invalidates it);
  the label is cosmetic, is not one of the status labels, is created only with staging set, is removed from open Issues by the labels job and by `huddle land`. `huddle release [--json]`
  lists what staging holds and has not released (merge commits not in the default branch), which Issues are tested, and two warnings (commits that belong to no listed Issue; the default
  branch ahead of staging). `huddle release open [--untested <n> --reason "<why>"]` (AI Manager only) opens the PR/MR from staging into the default branch and refuses an untested Issue or a
  default branch ahead of staging; its body names Issues as plain `#N`. New adapter operation `openReview`, and `mergedReviews` now carries `mergeSha`. New skill `/huddle-release`.
  With `staging_branch` unset nothing changes.

- `huddle labels --issue <n> [--dry-run]` (Issue #113, the first of two; the skills and the labels job template that use it are H51,
  `docs/design.md` §22). The labels of one Issue instead of the whole repo: for an open `n`, `n` alone; for a closed `n`, the open
  Issues that wait for it plus the cleanup of `n`. It assigns only when the caller is the AI Manager, never reads the comments of an
  Issue outside the scope and never creates labels. New adapter operation `issueLabels(n)`. Without `--issue` nothing changes.
- `staging_branch` in `huddle.json` (Issue #109, the first of four for the «first staging, then production» flow, `docs/design.md` §21).
  An optional branch name; absent or `""` means none. It must differ from `default_branch` and be a plain branch name. `/huddle-setup`
  asks for it (`--staging-branch`), and `/huddle-update` asks it once of repos that have no such key (question `staging-branch`,
  since 0.8.0). It is only stored and validated: nothing behaves differently yet.
- The adapters understand a staging branch (Issue #111, the second of four, `docs/design.md` §7 and §21). With `staging_branch` set,
  GitHub and GitLab no longer lose a PR/MR into staging, which the platforms never link to its Issue: Huddle reads the link from the
  PR/MR body (new pure `closesIn`, `lib/core/closes.mjs`: the closing keywords with `#N`, ignoring HTML comments and code), so the
  `in review` label, the watch queue, the review comments and `huddle wait` keep working. An Issue counts as merged when it is closed
  and today's rule holds **or** a merged PR/MR into staging closes it. New adapter operation `branchExists(name)`, and `huddle doctor`
  checks that the staging branch exists on the remote (only when it is set). With it unset, every call and result is unchanged.

- The staging flow and `huddle land` (Issue #114, the third of four, `docs/design.md` §21). With `staging_branch` set, an Issue's branch starts from
  staging, its PR/MR targets it, and the Issue is done when that PR/MR is merged there. New `huddle land <pr> [--check]` (AI Manager only) closes
  the Issues the merged PR names, since the platforms only close an Issue on a merge into the default branch; it is idempotent, never reopens and
  never touches an Issue the PR does not name. New adapter operations `reviewInfo(n)` and `mergedReviews(base, { limit })` on both platforms.
  `huddle labels` warns about an open Issue that a merged staging PR closes, and never closes it. `huddle clean` judges by `origin/<staging_branch>`.
  `/huddle-play`, `/huddle-issue`, `/huddle-review`, the CLAUDE.md block and the Issue/PR/MR templates say it. With it unset nothing changes.

### Fixed

- `huddle labels` updates the «Huddle progress» Issue again with a `staging_branch` set (Issue #119). The milestone query, with the references to each Issue that H47 added, asked for up to 510,050 nodes against
  GitHub's limit of 500,000, so the progress Issue never updated. With a staging branch it now reads 10 milestones per page (about 100,000 nodes in the worst case); the paging reaches the rest. Without one nothing changes.
  On GitLab, `huddle land`, `huddle tested` and `huddle release` now say «MR !N» where they said «PR #N» (GitHub keeps «PR #N»).

### Changed

- `/huddle-watch` checks what waits as soon as it is turned on (Issue #107). After creating the job it runs `huddle queue --json` once in
  the same turn and handles the items as a tick does, instead of waiting for the first tick (which could come up to about 7 minutes later
  for a 5-minute watch). Unlike a tick, the first check says «Nothing is waiting for the AI Manager.» when nothing waits. The ticks, `off`,
  `status` and the interval do not change.

## [0.7.0] - 2026-11-12

### Changed

- `/huddle-update` updates everything with one command (Issue #104). It updates the plugin (`claude plugin marketplace update huddle` and
  `claude plugin update huddle@huddle --scope project`), refreshes the project's files in a worktree and branch of its own
  (`huddle-update-<version>`) with the **new** version's templates, asks only the pending questions, opens the PR, and ends by telling
  the person to type `/reload-plugins` (terminal and VS Code); «restart Claude Code» is the fallback. The person no longer switches branch
  or opens a terminal. `newPluginRoot` in `lib/core/update.mjs` finds the new version's folder. Every text that said «open a new session»
  after installing or updating the plugin now says `/reload-plugins`, with a restart as the fallback. The first update to a version that has
  this skill is done the old way, because the installed `/huddle-update` is the old one; from then on it is one command. The release that
  carries it is 0.7.0.

## [0.6.0] - 2026-11-12

### Changed

- **Breaking:** `/huddle-play <n>` replaces `/huddle-start` and `/huddle-continue` (Issue #100). One command to work on an Issue: with no
  branch the session starts it (dependencies, branch in its own worktree, TDD, PR/MR), with a branch it continues it (`huddle pending`,
  `huddle take`, «Ready for review again»). A Design Issue keeps its own flow. `/huddle-start` and `/huddle-continue` no longer exist: no
  alias, no deprecated copy. An Issue or a review comment written before this release that says `/huddle-start <n>` or `/huddle-continue <n>`
  will not work until it is edited to `/huddle-play <n>`. The `huddle` CLI, the labels and `/huddle-watch` are unchanged. The release that
  carries it is 0.6.0.

### Fixed

- `huddle labels` no longer fails for the whole repo because of one «Depends on» line (Issue #99). A line now means the Issues it starts
  with (`- #209 (migration 071, PR #407: …)` depends on #209 only); a `#N` in the note after them is ignored. A number that is not an
  Issue (a PR/MR, a typo, a deleted Issue) keeps the Issue `blocked` and prints one warning naming the Issue and the number; the other
  Issues still get their labels. A real failure (login, network, rate limit) still stops the run. **Behaviour change:** the run of
  numbers ends at the first word that is not «and», so `- #12 and also #13` loses #13: put one `- #N` per line.

## [0.5.3] - 2026-11-11

### Changed

- The Markdown guides, the `/huddle-setup` skill and the setup report, `huddle doctor` and `huddle update` messages now give both routes
  (Issue #96): the terminal commands for people who have `claude`, and `/plugins` (**Install for this project**) for people who use only the VS Code
  extension. They no longer say the extension «has no `/plugin`» and stop there.
- The PDF guides and the website now name the 0.5.x commands (Issue #94): `/huddle-update` and the per-project update steps
  (`--scope project`), `/huddle-continue`, `/huddle-watch` and `huddle queue`, the daily notice (`huddle notice`) and the stop labels. They also give the VS Code route (`/plugins`, «Install for this project»), which the extension needs because it has no `/plugin` command.

## [0.5.2] - 2026-11-11

### Added

- `huddle notice [--json]` (Issue #91): the «newer Huddle» notice from inside the skills, so it shows in VS Code too. `/huddle-start`,
  `/huddle-continue` and `/huddle-update` begin with it and say its text in the chat, in the person's language, then go on with the task.
  It is read-only, needs no login, always exits 0 and keeps its own daily stamp (`skillShownAt`) apart from the hook's `shownAt`.

### Changed

- The update steps (notice, `huddle doctor`, team guide) now say `claude plugin update huddle@huddle --scope project`: Huddle is
  installed per project and `claude plugin list` shows one entry per scope, so each project is updated on its own.

## [0.5.1] - 2026-11-11

### Added

- `huddle queue [--json]` and `/huddle-watch` (Issue #88): the AI Manager's session checks every few minutes (default 5, from 2 to 60)
  what waits for it and runs `/huddle-review` on each PR/MR that waits, which merges when all is good. `huddle queue` is read-only and
  lists three cases from the platform data, not from label text: a `review` (open non-draft PR/MR, no request), a `decision`
  (`needs decision`, nobody answered) and a `triage` (`needs triage`). The watch never answers decisions or triages bugs, never retries a
  stopped review on the same `head`, stops with `/huddle-watch off` or when Claude Code closes, and a recurring job expires after 7 days.
  Turning it on is the AI Manager's order to review and merge.

## [0.5.0] - 2026-11-11

### Added

- `/huddle-continue <n>` (Issue #83): continues an Issue that was already started after the AI Manager answered it (a review or a decision).
  It enters the Issue's worktree, takes the pending request and follows it, so the developer no longer copies the prompt by hand.
  `/huddle-start <n>` now only starts (on an Issue that is already started it says so and continues it anyway, so old prompts keep working),
  and the first line of the AI Manager's prompts says `First run /huddle-continue <n>`. No new CLI command.

- `huddle update` and `/huddle-update` (Issue #81): bring a repo that already has Huddle to the installed version in one step, and ask
  only the questions a new release added. `huddle.json` gets `setup_version`; new questions come from a registry
  (`lib/setup/questions.mjs`, empty in 0.4.x) and are never asked twice. `huddle update [--check] [--dry-run] [--json] [--answer key=value]`
  needs no login and no network, changes nothing and exits 3 while a question is unanswered. `huddle doctor` has a `setup` line, and the
  update notice for the AI Manager now says `/huddle-update`.

### Fixed

- `in progress` and `in review` no longer sit next to `needs decision` or `changes requested from AI Manager` (Issue #85). Those two are stop labels: while one is on, the labels job shows only it, and the usual status comes back by itself once the request is taken or the question is answered. A pending request now has no status label with or without an open PR.

- `/huddle-setup` no longer asks the initial questions again in a repo that already has a valid `huddle.json` (Issue #79). The skill
  now reads `huddle.json` first: a valid file means a refresh that asks nothing (the block and the templates are updated, and the report
  says what changed and which templates were kept because the project edited them); a missing or incomplete file is asked only for the
  fields that are missing; a first install still asks all five. The CLI already worked this way; only the skill's text was wrong.

## [0.4.2] - 2026-11-11

### Added

- Finished worktrees clean themselves (Issue #76). Every Issue's session works in a worktree in `.claude/worktrees/` and nothing
  removed them, so in a project with dependencies each one kept its own `node_modules` until the disk was full. New command
  `huddle clean [--dry-run] [--no-fetch] [--quiet]` removes a worktree only when all of this holds: it is under
  `<main worktree>/.claude/worktrees/`, it is not the current or a locked one, nothing in it is uncommitted, its commit is
  merged into `origin/<default_branch>`, and it has not been touched for 24 hours. It deletes `node_modules` first (with retries
  for Windows file locks), then `git worktree remove` without `--force`, then `git worktree prune`; the local branch stays.
  The SessionStart hook starts it as a detached background process, so a slow delete never delays a session; `"clean_worktrees": false`
  in `huddle.json` turns that off. Git only (no `gh`/`glab`); squash merges are not detected, so those worktrees stay. Works on Windows,
  macOS and Linux: paths are compared after `realpath`, case-insensitively on Windows and macOS. CI now runs on all three.
  Design: `docs/design.md` §16.

### Fixed

- The session no longer switches to English in a repo set up with Huddle (Issue #74). The block of `CLAUDE.md` now has a
  «Language» rule: chat in the developer's language (the `language` key of their `~/.claude/settings.json`, else the
  language of their own words, never that of a pasted Issue prompt or of Huddle's output) and write everything in the repo
  in English. The first-day guide tells each developer to set `language` once. Run `/huddle-setup` again in each repo to
  refresh the block.

## [0.4.1] - 2026-11-09

### Fixed

- The progress Issue is updated again (Issue #69). Since 0.4.0 the labels job printed «Progress not updated: now.getTime
  is not a function»: the real `ctx.now()` returned milliseconds for the update notice, while progress expected a Date.
  `ctx.now()` is now a Date everywhere, the update notice reads its milliseconds, and every test clock comes from one
  `fakeNow` with the real shape. A new test runs the real context from `lib/cli/main.mjs`.
- Setup no longer adds a second labels job (Issue #70). It finds the one a project already runs by what it does (a
  workflow, or `.gitlab-ci.yml` and the local files it includes, that runs `huddle labels`), keeps it, and says so in its
  notes. When that job pins an older Huddle in `HUDDLE_REF` (a tag, or a SHA with its tag in a comment), the notes say to
  update it in a PR; a SHA without a tag gets a note to check it.

## [0.4.0] - 2026-11-09

### Added

- A notice when a newer Huddle exists, and auto-update (Issue #65). The SessionStart hook compares the installed version
  (`.claude-plugin/plugin.json` in the plugin folder) with the latest GitHub release (`releases/latest`, unauthenticated,
  3 s timeout, cached 24 h in Claude Code's data folder). When the release is newer (a pre-release never counts) it prints
  one block, at most once a day, that tells the session to say it first in the person's language: the two commands, or
  «pull your clone» when running with `--plugin-dir`, and the link to the release. The AI Manager's block adds «run
  /huddle-setup on a branch in each repo». Any failure (no network, HTTP error, bad JSON, slow answer) is silent.
  `huddle doctor` has a `version` line (✔ latest, ⚠ behind with the commands, ⚠ could not check). A new test fails when
  the newest released section of `CHANGELOG.md` is not the version of `plugin.json`, `package.json` and `marketplace.json`.
  Docs: «Updating Huddle» in the team guide, and a «turn on auto-update» step (🙋 Only you) in the first-day guide.
  `/huddle-setup` does not write `autoUpdate` in the project settings: it could not be proven in a sandbox (see the PR).

- The website home as a parallax scrolling landing page (Issue #61). `site/index.html` tells the story in eight scenes: a hero with
  depth layers, five sessions that drift apart and snap into order, the pinned label flow (one Issue card travels ready,
  assigned, in progress, in review and merged and takes both side roads), the four steps scrolling sideways, the two
  roles, GitHub and GitLab, a terminal that types the install commands with a Copy button, and the FAQ with a final call.
  Motion comes from GSAP 3.15.0, ScrollTrigger 3.15.0 and Lenis 1.3.27, vendored in `site/vendor/` with their licences
  (no CDN, no npm dependency) and one deferred script, `site/js/landing.js`. All text stays in the HTML: with no JavaScript
  or with `prefers-reduced-motion: reduce` the page is a normal readable document, and on a phone the effects are lighter.
  Only transform and opacity are animated. Lighthouse on the home page, mobile: Accessibility, Best Practices and SEO 100,
  Performance 95. The site test checks the vendored files, local deferred scripts, the eight scenes and the reduced-motion rule.
- Design Issues, worked in a Claude Code session with Claude Design (Issue #58). A new **Design** Issue template for GitHub
  (`.github/ISSUE_TEMPLATE/design.md`) and GitLab (`.gitlab/issue_templates/Design.md`), installed by the setup skill, with the
  `design` label (created by `huddle labels` when missing). It keeps every section the labels job reads, so a Design Issue
  goes `ready` / `assigned` / `in progress` / `in review` like a task, and adds Screens, For whom, Visual guide, Content and
  Deliverable; its allowed files are always `design/<issue number>-<slug>/`. `/huddle-issue` writes it; `/huddle-start`
  creates the design with Claude Design, polishes it only through the chat, and on «ready» saves `README.md`, `design.html`
  and `screens/` in `design/<n>-<slug>/`, opens the PR and closes, with each round a new commit; `/huddle-review` checks a
  design PR (screens, content, visual guide, contrast, phone width, never tests) and offers the follow-up «Build <screen>
  from design #N» Issue. Docs: «If you are a designer» in the first-day guide and «Design tasks» in the team guide.
- The Huddle website on GitHub Pages (Issue #56), at `https://srprofessional.github.io/Huddle/`. A static site in `site/`
  with no build step and no dependencies: home (the problem, the four steps, the label-flow diagram as inline SVG, GitHub
  and GitLab, the install and a FAQ), «Get started», «How it works» and a 404. Each page has its own title and
  description, a canonical link, Open Graph and Twitter tags; the home page has JSON-LD `SoftwareApplication`. The site
  also has `sitemap.xml`, `robots.txt`, a favicon and the 1200 × 630 share image `og.png` with its source in `site/og/`.
  Light and dark, readable on a phone, keyboard focus visible, no trackers. `.github/workflows/pages.yml` deploys it from
  `main` when `site/**` changes, and on a manual run, with pinned actions. `test/site/site.test.mjs` checks every page. The
  README opens with the words people search for and links the website with a badge.
- Bugs are their own Issue type, and the skill `/huddle-bug` writes them (Issue #55). `/huddle-setup` installs a Bug template
  (`bug.md` on GitHub, `Bug.md` on GitLab: a bug block, then every Task section) and, on GitHub, a Bug report form
  (`bug-report.yml`) for people who are not the AI Manager. `huddle labels` creates the labels `bug` and `needs triage`.
  An Issue with `needs triage` never gets `ready` or an assignee, and a `blocking` Bug is assigned before every other ready
  Issue. `/huddle-bug` (AI Manager only) takes a plain description or `#N` of a raw report, investigates without changing
  anything, checks duplicates, sets the severity and waits for the AI Manager's OK. The team guide has a «Reporting a bug»
  section.

### Fixed

- The four steps on the home page had no side margin on a phone, with `prefers-reduced-motion: reduce` or with JavaScript off
  (Issue #63): only the pinned wide-screen rule gave the list a margin. The plain `.steps` rule now uses `--gutter` like
  `.wrap`; the pinned sideways scene is unchanged. The site test checks that rule and that every block of a scene outside
  `.wrap` has a `--gutter` rule, so the next section cannot repeat the bug.

## [0.3.0] - 2026-11-09

### Added

- The session does every step it can, and the steps only a person can do are for-dummies steps (Issue #50;
  `docs/design.md` §13). Before a session hands a step to the AI Manager or a developer, it checks whether it can do it
  itself with `gh`, `glab`, git and the sandboxes, and if so does it and reports it. Only a step that needs a second
  person's account, a payment, a secret, a phone or another device, a legal or business decision, a paid action or a
  denied permission goes to the person, written as numbered «🙋 Only you» steps («🙋 Solo tú» in Spanish): one action per
  step, a copy block for what is pasted, «You should see:» and «If you see something else:». `/huddle-review` now merges,
  tags and creates the release itself once its session approved, and asks only for 🙋 steps; `/huddle-issue` marks the
  steps only a person can do; every skill has a «Who does each step» section and its closing message follows it. The smoke
  test marks each step «Session» or «🙋 Only you» and the session runs its own steps on the sandboxes; the GitLab
  `HUDDLE_TOKEN` step is now a 🙋 block, and the team guide and the roles page explain it. Docs and skills tests check it.

- `/huddle-areas`, Claude helps define the project's areas (Issue #42). The skill (AI Manager only) reads the README,
  `CLAUDE.md`, the specs, plans and Issues and always proposes and explains before changing anything: which areas (any
  number, never a fixed one), an area for each Issue without one, a «remaining» estimate per area with its reasoning, and a
  check-up on a project that already has areas. The mechanics are the new `huddle areas list | set | assign | check`:
  `set` creates or updates one milestone keeping the rest of its description, `assign` puts an Issue in an area or takes
  it out with `none`, `check` reports Issues with no area, areas with no estimate and areas whose remaining is 0, as data
  with `--json`. Every write prints what it will change first and has `--dry-run`. The adapters gain `findMilestone`,
  `createMilestone`, `updateMilestone` and `setIssueMilestone`, and closed Issues carry their `title` and `milestone`.

### Changed

- The smoke test (`docs/smoke-test.md`, Issue #40) has two new numbered sections, «Progress» (9) and «Team members» (10),
  with checkboxes and expected results for GitHub and GitLab, and a «Results 0.2.0» table. Step 5.5 is now run with a second
  account: that person comments a «Prompt for Claude Code» block, and `huddle pending` and the labels ignore it. «Not
  testable» stays only for a run with no second account. «Clean up» is now section 11.
- `huddle doctor` tells «not installed or not on the PATH» apart from «not logged in» (Issue #41). When `gh` or `glab` cannot
  be started (`ENOENT`), the `login` line says so and gives the install command for the system (`winget install --id
  GitHub.cli` / `GLab.GLab` on Windows, `brew install gh` / `glab` on Mac, the official page on Linux) and, on Windows, to
  open a new terminal or reload the PATH. An auth failure says «is not logged in» with `gh auth login` / `glab auth login`
  (`--hostname <host>` when `huddle.json` has a host). Any other failure keeps the «is not usable» line. The real runners
  carry the spawn error's `code` on the error they reject with.

### Fixed

Findings of the 0.3.0 smoke test (Issue #52).

- **One «Huddle progress» Issue, even when two runs start seconds apart.** `huddle labels` looks for it with the new adapter
  operation `findIssuesByTitle`, which reads the database (GitHub: the REST Issues list; GitLab: the list by title), not
  `gh issue list`, which uses search and indexes a new Issue late. Every run also heals duplicates: the oldest stays, the
  others get the comment «Duplicate of #N» and are closed (as not planned on GitHub). New adapter operation `closeIssue`.
- **The progress Issue is only an Issue whose body starts with the marker line and whose title is «Huddle progress».** An
  Issue that quotes the marker in its text, or a human's Issue with that title, is never rewritten or closed.
- **Retries on a rate limit and on a server error.** The `gh` and `glab` runners retry a 429 (and «rate limit» answers) and
  a 5xx, at most 3 tries and 60 s of waiting in all, after the `Retry-After` the CLI prints or 1 s, then 2 s. A POST is
  never retried on a 5xx (it may have been done). A limit that stays ends with «rate limited, try again in N s» on one
  line, not a stack. On GitLab one labels run reads `closed_by` once per Issue, not once for the labels and once more for
  the progress.
- **GitLab: `huddle areas assign` to a closed milestone sticks.** gitlab.com answers 200 and ignores a closed milestone on an
  Issue, so `setIssueMilestone` reads the Issue back; if it did not stick, it reopens the milestone, assigns and closes it
  again (also when the assign fails), says so, and throws a clear error if it still does not stick.
- `huddle areas check` lists an area with no estimate line once (as «No «Huddle remaining» line»), no longer also as «No
  Issue and remaining 0».

## [0.2.0] - 2026-11-07

### Added

- Add or remove a team member (Issue #36). `huddle team` lists the AI Manager and the assignees with ✔/✖ for «exists on the
  platform» and «can be assigned» (collaborator on GitHub, Developer or higher on GitLab). `huddle team add <login>` and
  `huddle team remove <login>` edit only `assignees` in `huddle.json`, keeping every other key, the order and the line
  endings; they never invite anyone or change platform settings, and print the step for the AI Manager instead (`--anyway`
  writes the file regardless). The skill `/huddle-team` does it through a PR/MR and prints the message for the new person.
  `huddle doctor` gets a «team» check with a ⚠ for each assignee who cannot be assigned. The adapters gain `canAssign`.
  `docs/team-guide.md` has «Add or remove someone».
- Progress by area, as a percentage (Issue #28). Areas are milestones; each area's percentage is merged Issues over all the
  work it will need, using a `Huddle remaining: N` line of the milestone description for the Issues not written yet.
  Shown by `huddle progress` (and `--json`), by a «Huddle progress» Issue that the labels job keeps up to date (pinned on
  GitHub; GitLab has no pinned Issues), and by one line in the SessionStart hook. `"progress_issue": false` in `huddle.json`
  turns the Issue off. `/huddle-issue` asks for the milestone and `/huddle-setup` explains the areas. The adapters gain
  `listMilestones`, `createIssue`, `updateIssue` and `pinIssue`, and open Issues carry their `milestone`.

### Fixed

- `/huddle-setup` compares a template with the project's copy ignoring line endings. On Windows with `core.autocrlf=true`
  the copy has CRLF, and a refresh used to skip it as «edited by the project». A copy that differs only in line endings is
  now refreshed and keeps the line ending it already has (CRLF stays CRLF); a copy with a real edit is still kept.
- GitLab `huddle take` and `huddle labels` were slow (over 2 minutes on a real project): one `glab` call per note for its
  👀 award. The adapter now reads the award only for the notes that could be a request (by the AI Manager, with a «Prompt for
  Claude Code» heading, newer than the last commit or «Ready for review again»), and runs those calls 8 at a time, with the
  same `mapLimit` cap as the milestone reads. For an Issue with 30 notes, 2 of them requests, `comments` goes from 31 `glab`
  calls to 3. The adapter reads `ai_manager` from `huddle.json`; without it every note is read, as before.

## [0.1.0]

The first release. It is tagged only after the smoke test in [docs/smoke-test.md](docs/smoke-test.md) passes on a sandbox
GitHub repo and a sandbox GitLab project.

### Added

- The smoke test checklist, `docs/smoke-test.md`, run by hand before each release.
- The core: issue status from «Depends on», review requests, assignment by load.
- The platform adapters for GitHub (`gh`) and GitLab (`glab api`, including self-managed hosts), with a shared contract
  test run against canned responses.
- The `huddle` CLI: `labels`, `wait`, `take`, `pending`, `hook` and `doctor`, and `huddle.json` with its schema.
- The templates: the Huddle block for `CLAUDE.md`, the Issue and PR templates, the GitHub labels workflow and the GitLab
  CI job.
- The skills `/huddle-setup`, `/huddle-start`, `/huddle-issue`, `/huddle-review` and `/huddle-decide`, and the
  SessionStart hook.
- A plugin marketplace: `.claude-plugin/marketplace.json` makes this repo the marketplace `huddle`, so teams install with
  `/plugin marketplace add SrProfessional/Huddle` and `/plugin install huddle@huddle`, or commit it in `.claude/settings.json`.
- The public docs: README with a quickstart for GitHub and for GitLab, roles, first day, team guide and GitLab notes.

### Changed

- Install docs (README, first-day guide, team guide): every developer installs Huddle once on their machine, with
  `claude plugin marketplace add SrProfessional/Huddle` and `claude plugin install huddle@huddle`, then opens a new
  session. The `.claude/settings.json` snippet is described as a helper: it enables the plugin for the project and, in the
  CLI, registers the marketplace silently only after the folder's own trust dialog. The docs no longer say it «offers» the plugin.
- `/huddle-setup` reports a note to send every developer the two install commands.
- `huddle doctor` has a «plugin» check: ✔ when it runs from an installed plugin, otherwise a hint with the two commands (no network).

### Fixed

- GitLab: a request left on a merge request is now seen. Issues and MRs are numbered separately on GitLab, so the adapter
  read the notes of MR !2 as the notes of Issue #2 (`huddle pending` said «Nothing pending» and no label moved). Notes,
  the 👀 award, note edits and new notes of an MR now use `merge_requests/:iid` (`comments`, `postComment`, `editComment`
  and `markTaken` take `{ review: true }`; GitHub ignores it). On GitLab every message says «MR !N» instead of «PR #N»
  (pending, hook, wait, take).
- GitLab labels job (first smoke test on gitlab.com): it runs in the `test` stage instead of `.post` (a pipeline with only
  `.pre`/`.post` jobs is empty and never runs); with the protected `HUDDLE_TOKEN` empty on an unprotected ref that is not a
  schedule (MR pipelines) it ends green with one line and changes nothing, while a schedule or a protected ref without the
  token still fails; it clones `https://github.com/SrProfessional/Huddle.git`. The docs say that on GitLab a label can take
  up to 10 minutes to change, also after a push.
- GitHub: an Issue closed by hand with «Close issue» (which also closes as «completed») no longer unblocks the Issues that
  depend on it. A dependency is merged only when the last close was done by a merged PR (read from the Issue's closing event).
- The SessionStart hook now also prints a visible line (`systemMessage`) for the developer when a request from the AI
  Manager is pending, besides the context for Claude. With nothing pending, or offline, it stays silent.
- `huddle labels` says how many labels it created («7 labels created.»), and `--dry-run` how many it would create.
- `/huddle-setup` gives examples for the AI Manager (it offers the login from `gh api user` or `glab api user`) and for the team.
- `/huddle-setup` writes `.claude/settings.json` with the marketplace and the enabled plugin: it creates the file, or merges
  only `extraKnownMarketplaces.huddle` and `enabledPlugins["huddle@huddle"]` and keeps every other key. A file it cannot
  merge (invalid JSON) is left alone and listed under `skipped`, with the snippet in `notes`.
- The docs (README Install, first day, team guide «Updating Huddle») give the terminal form for the VS Code extension, which has
  no `/plugin`: `claude plugin marketplace add`, `claude plugin install` and `claude plugin marketplace update`, then a new session.
- The GitHub labels workflow template clones `https://github.com/SrProfessional/Huddle.git` (the repo's own case).
