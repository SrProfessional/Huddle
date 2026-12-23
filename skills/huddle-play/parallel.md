# Several Issues at once (`/huddle-play` with no number)

Read by `/huddle-play` when the Player gives no Issue number (Issue #164, docs/design.md §24). This session does not work on any Issue
itself: it hands each one to a subagent with a clean context, waits for the reviews, and fills the free room again as work ends.
So no Issue pays for another one's context. Every command below is `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle"` followed by the words shown. This parent session also keeps the one resume after the usage limit (Issue #453): it follows «Resume after the usage limit» in SKILL.md, so at reset + 1 minute it types `/huddle-play` again and fills the free room; the subagents schedule nothing.

## 1. What starts now

Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next --json`. Finish any pending main-checkout return in `returns` as section 7, step 7 describes, then read the schedule again after a release. Tell the Player, in their language, in a few lines: how many work at once and how many do now (`limit`, `null` for no limit, and `used`), each Issue
to **resume** (the Coach answered it and no session took it yet), each Issue that starts now (number, title, effort), and each one that
waits with its reason. Each Issue under `drafts` (Issue #539) has a draft PR/MR the Coach does not see: say its `why` in one line, and mark it ready for review (`gh pr ready <pr>`; on GitLab, take «Draft:» off the title) when its work is done, or post steps when the person must act; never call it «pending review». Resume first (step 4), then start (step 2). **Nothing to resume or start is not the end**: handle any stalled flow
below, then go to step 5 and keep watching (Issue #248).

**What waits only for room (Issue #572).** An Issue in `wait` with `room: true` waits for nothing but the person's number. Say it at that moment, here and in every later status, with the number and the offer,
for example «3 Issues wait only for room: up to 2 work at once on this computer. For more, just say so, for example «use 8 at once»». Never say that there are no Issues available then. When the person gives
a number in plain words, run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" limit <n>` (or `none`) yourself, with no confirmation (in Codex outside the sandbox: it writes in the home folder), and say what its output says changed. Only
above twice `recommended` (in `limit --json`) or with no limit, warn once, in one sentence, that the computer may get slow and its disk may fill. Then read `next --json` again and start what fits now. Every
Issue counts one, whatever its effort. `heldByOpenCap` is another limit, the team's `max_open_per_person`: say its `why`. An Issue with `disk: true` waits for disk space: say `why` of `computer`.

**What went to the other harness (Issue #502).** A Player has one watch per harness, and `next` offers to start or resume only what is routed to this one. When
`next --json` has `otherHarness`, say which Issues went to the other harness (`to`: `claude` is Claude Code, `codex` is Codex) in one line, and which wait because
no watch of their harness is running (`to: null`; their reason in `wait` names it). Never start or resume one of them from here; `/huddle-play <n>` by number
still works as always.

Say once, in plain words: «I work on these Issues in parallel, each with its own helper. Leave this session open: closing it stops them.
If a helper needs your OK for a command, the question appears here. Up to <limit> work at once; for more or fewer, just tell me the number.»

## 2. One subagent per Issue

Use `huddle clean --temp-dir` for temporary baselines and logs. After use, dispose of the returned folder with `huddle clean --remove-temp-dir <path>` (§16). Each subagent runs the tests in a folder of their own that goes with the run: «Test runs leave nothing behind» of `huddle-verify` (Issue #566).

**The model check (Issue #468).** Before a subagent starts or resumes an Issue that lists a model in `next --json` (`models`), the session runs `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" models <n> --session "<model>"` with the model it is using, and a subagent runs it with its own. On exit 1 it adds no label and no branch and ends with «⛔ Issue #N stopped: it needs <models>; this session uses <model>. Switch with /model and run /huddle-play <n> again.» (see «The model check» of SKILL.md). When the model is not known, ask the person; never guess. The Issue keeps waiting for a session with the right model.

**The harness check (Issue #486).** Next to the model check, before a subagent starts or resumes an Issue that lists a harness in `next --json` (`harnesses`), the session runs `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" harness <n>`. On exit 1 it starts no subagent for it, adds no label and no branch and says «⛔ Issue #N stopped: it needs <harnesses>; this session is <harness>. Open it there and run /huddle-play <n> again.» (in Codex the command is written `$huddle-play <n>`; see «The harness check» of SKILL.md). When both checks fail, say both in the one closing message. The Issue keeps waiting for a session in the right harness.

**A line that cannot be read (Issue #494).** When either check prints «#N cannot read «…» under «Required …»: write one name per line …», the closing message carries that line as printed and asks the Coach to fix the Issue, not to switch model or harness (see «A line that cannot be read» of SKILL.md).

In OpenAI Codex, a subagent is a Codex subagent (Codex runs them by default); the rest is the same (Issue #213).

**In OpenAI Codex, fill the room in parallel (Issue #404).** Start one subagent per Issue in `start` (never more than the limit allows), all in the same
step: call `spawn_agent` once for each Issue one right after the other, without waiting for the first to finish, never one after another.
Use `followup_task` or `send_message` to continue a subagent (step 4). As soon as one subagent ends, re-read `next --json` and start the
next Issue that fits, without waiting for the others. If this Codex client cannot run subagents in the background (`spawn_agent` is not in
the tool list, or it fails), tell the Player in one line, with the evidence (the tool list or the error), and use the closest supported way,
several Codex threads (one per Issue, each running this same prompt); never a silent sequential fallback. Each subagent
asks for its folder with `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" worktree <branch>` (Issue #574, «Start an Issue» of SKILL.md), which gives two
subagents two folders also when they ask at once, and installs only what its second line names under «still to install» (Issue #576; for a folder
made by hand, `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" packages` says it).

**While Codex subagents work (Issue #402).** Keep this turn active until every subagent has finished or been explicitly interrupted.
Wait for updates with `wait_agent` in bounded intervals while work runs. At each completion or wait timeout, re-read `next --json`
and start or resume the independent work available. Count already-launched Issues that are still registering as active for
this turn, so an Issue is delegated once and repeated polls do not go over the limit. If there is no eligible work now,
keep waiting for the live subagents. Rearm or confirm the Player watch after the round, before sending a final response.

For each Issue in `start`, launch a subagent with the Agent tool, **in the background**, and keep its ID next to the Issue number. Its
prompt, with `<n>` and the paths filled in:

```text
You work on Issue #<n> of this repo with Huddle, as a Player session. Read ${CLAUDE_PLUGIN_ROOT}/skills/huddle-play/SKILL.md and follow
«Start an Issue» for Issue <n> exactly: its own worktree, asked for with `huddle worktree <branch>` from the main checkout,
labels --issue <n> --started, TDD, the allowed files only, the PR/MR, labels --issue <n>. Do not start the wait. If you cannot go on,
follow «When you cannot go on» but do not start the wait either. End with a short summary: the PR/MR link, the test counts in one line,
what was not done, or why you stopped (a decision, a permission, a dependency). If you stop for a dependency, follow «A stop for a
dependency» of SKILL.md: write `- #X` in the Issue's «Depends on» and turn an open PR/MR into a draft.
```

A Design Issue never goes to a subagent (`huddle next` never lists one to start): it needs the designer in the chat.

## 3. When a subagent ends

Read only its summary; never read the diff or its files here. Then:

- **It opened its PR/MR, or it stopped for a decision:** a PR/MR it opened as a draft without a stop for a dependency is marked ready for review now (Issue #539); then nothing more for that Issue here: the Player's watch (step 5) sees the Coach's answer.
- **It stopped for a dependency** («waiting for #X»): check that the stopped Issue now names it in «Depends on» (`gh issue view <n> --json body`); if it does not,
  write `- #X` there yourself as in «A stop for a dependency» of SKILL.md (and turn an open PR/MR into a draft), then run `labels --issue <n>`. Tell the Player in one line, and do not retry it.
- **It stopped for anything else** (a permission, a missing credential): tell the Player in one line, and do not retry it.

Then run `huddle next --json` again: an Issue in review uses no room, so the next one that fits can start (step 2).
When `used` is above `limit` (a request came back), nothing new starts: wait for the work to end, then run `huddle next --json` again.

## 4. Resume an Issue (the Coach answered)

- **A request from the Coach** (a review asked for changes, or a decision was answered; `resume` in `next --json`): continue **that Issue's** subagent with
  SendMessage: «The Coach left a request on #<n>: follow «Continue an Issue» of SKILL.md for #<n>, then end with the same short summary.»
  If SendMessage is not available here, or the subagent's ID is lost (a new session, an old wait that died), launch a new background
  subagent with that same message instead: it works in the Issue's existing worktree. When it ends, go back to step 3.
- **An interrupted Issue** (`kind: "interrupted"`, no Coach request): continue it the same way, with the message «#<n> was interrupted: run `huddle take <n>`, then follow «Continue an Issue» of SKILL.md for #<n>: in the folder `take` names, if it holds uncommitted changes, commit them first (never a secret; in the main checkout, only this Issue's own changes) and never reset, clean, stash or recreate it; then run the tests, finish what the Issue asks and open the PR/MR». `take` marks this session as its worker, so no other session offers it. When `take` says that it is being worked on again, change nothing.
- **The Issue is finished** (its PR/MR was merged, or the Issue was closed): run `huddle clean` from the main checkout once its subagent has ended (Issue #566: a merged Issue gives
  its worktree back; Issue #574: a few stay for the next Issues), say in one line that it is finished and how much space it gave back, or why its worktree was kept, run `huddle next --json` again,
  and follow «After a completion wake» below before ending the turn.

## 5. Keep watching: the Player's watch (Issue #248)

After each round, including an empty queue at startup, ensure the Player's watch is running before closing the foreground round.
Keep the watch if it is already running in this session. Otherwise start it with
`node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next --wait --seen <keys>` in the background
(in OpenAI Codex: `next --wait --seen <keys> --codex`, which returns at once; this chat gets «Huddle (Player): … Run $huddle-play and do it»).
`<keys>` are the keys it gave before for what you already handled (`start:#n`, `resume:#n:<id>`), so the same thing never wakes you twice;
leave `--seen` out the first time. When it wakes: run `next --json` again (the queue is re-read live: never start from the old answer) and
go on from step 1. It checks every 2 minutes. One per harness, Player and repo (a Claude Code session and a Codex chat each keep their own): if it says it already runs in another session, say so in one line and
stop. `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next --wait-off` stops the one of this harness only. It needs this session open and the computer on.
It waits with no tokens. In Codex, add `--keep-polling` to the detached command so it keeps checking after delivery, even when the message resumes the chat.

**After you closed the chat or turned off the computer** (Issue #304): a new session simply runs `/huddle-play` again, with no question. A watch whose owner is gone (its process, its heartbeat, or a restart of the computer) is taken over by the new one without `--take-over`; only a live owner keeps it. The session start clears the stale wait markers of sessions that are gone, so no warning says «run /huddle-play n» for an Issue with nothing to resume (a Coach request that waits is still offered by `resume`). An Issue of this login that was in progress on this machine, with commits or uncommitted work, and whose worker is gone shows in `resume` with `kind: "interrupted"` (and a `branch`); it is never offered when another machine claimed it, or it is paused, parked, in review or waiting for the Coach. A Codex watch also never keeps the watch with a closed chat or an old plugin (Issue #438): when its Codex chat is gone («no rollout found», «thread not found», or the same delivery error twice in a row) it stops, frees the watch and `huddle status` says «stopped: its Codex chat is gone»; when a newer plugin version is installed next to the one it runs, it stops at its next round («stopped: a newer Huddle is installed»), and a running watch shows its version. A new session takes over, with no question, a watch whose last delivery failed; a live owner whose delivery works is still respected.

## 7. An Issue that needs a tool open on the main checkout (Issue #339, docs/design.md §24)

An Issue with `- Editor: <tool>` (or plain `- Editor`; `- Unity Editor` is the same as `- Editor: Unity`) under `## Needs` runs in the tool the person already has open on the **main checkout**: no worktree, no switching by hand. `huddle next` starts it only when nothing else of this login is active and lists the rest as «waits for the tool: #n is running» or «#n uses it». The slot is held until the main checkout's return is verified. The rules are the pure functions of `lib/core/tool-slot.mjs`. The subagent (or this session) runs these checks and commands itself, in the main checkout, and **never** runs `git stash`, `git reset`, `git checkout .` or a forced switch on its own:

1. **Look first, change nothing.** Run `git status --porcelain` and `git branch --show-current` in the main checkout. Is the tool connected? Only a tool with a detector can be asked (the first one is a game engine's editor, through the sessions' tools for it, `mcpforunity://instances` for Unity); any other or unnamed tool is unknown.
2. **Uncommitted changes** (any line of the status): stop and write ONE step (`checkoutPlan`, kind `changes`): «Choose what happens to the changes in your main checkout: commit them, save them aside with a stash so I can give them back, or ask me to wait», in a file with `Reason:`, `Step:`, `See:` and `Otherwise:` lines. Post the dirty-checkout option with `huddle steps <n> --post <file> --preflight --checkout-changes`. The Coach's `/huddle-steps` asks **Wait**, **Commit my changes** and **Save changes in a stash**. Wait leaves the step pending and the checkout untouched. Commit checks the checkout again after the person has committed. Stashing begins only after the Coach records the person's explicit stash choice with `steps <n> --done --note stash`, then runs `steps <n> --stash` while the Issue is parked. Use plain `--preflight` for the branch and tool questions. The command checks the recorded choice, saves the changes with a unique tag, and pins that stash by its commit ID. If saving was interrupted, retry the same command to recover the tagged stash. Check that saving succeeded and the checkout is clean before switching. A checkout on a branch that is neither the base nor the Issue's is one question as well (kind `branch`). A tool that is not connected, or has no detector (and its step was not closed yet): ONE step «Open <tool> on the main checkout» (kind `tool`); once the person closes it, go on. One question at a time: changes, then branch, then the tool.
3. **Switch.** Clean, on the base branch, tool open: `git fetch origin`, then `git switch -c <branch> origin/<base>` (the branch is new; `git switch <branch>` when it exists). The checkout stays on that branch until step 7.
4. **Work** through the tools for it, run the Issue's tests, commit and push as always, open the PR/MR.
5. **Leave it ready.** Post the test steps for the person (`huddle steps <n> --post <file>`: one action each, what to see, what to do otherwise), for example «Press Play on the scene, on the phone and tablet layouts, in English and Spanish», **before** `labels --issue <n>`. Nothing else touches the checkout while they are open.
6. **The Issue may close while the steps are open.** It closes when its PR lands in staging (`huddle land`), usually while the person is still testing. `huddle steps <n> --post` records the test steps in this machine's shared folder. `huddle next` says «waits for the tool: #n (closed, its test steps are still open) uses it», and `huddle steps` and `/huddle-steps` still list and close the recorded Issue's steps. The final step being done, failed or skipped changes the record to a pending return. Another session still sees the slot held.
7. **Return the checkout** in the session that closed the last test step or in a later session on this machine. The close prints a pointer, and `huddle steps --json` and `huddle next --json` list pending handoffs under `returns`. On the main checkout, check `git status --porcelain --untracked-files=all` and `git branch --show-current`. If clean and on the Issue branch, fetch origin, switch to the configured base and run `git merge --ff-only origin/<base>`. If already clean and on the base, fetch and fast-forward there. Then run `huddle steps <n> --return` yourself. It fetches origin and verifies the actual main checkout is clean, on the base, and up to date. If the approved stash is recorded, it restores that exact stash, including staged changes, while the slot is still reserved. It keeps the stash as a backup and releases only after a successful restore. If restoration stops and the checkout is still clean, retry `huddle steps <n> --return`. If it is dirty, inspect the saved stash by the commit ID and ask the person one multiple-choice question about resolving the conflict or verifying the restored changes. After the person confirms those changes are back and all conflicts are resolved, run `huddle steps <n> --return --confirm-restored` yourself. For unexpected changes, a moved branch, or a failed check, keep the reservation and force nothing.

## 6. While it runs

Keep a short list for the Player: each Issue, its state (working, in review, draft, waiting for you, stopped; a draft is never «in review» or «pending review», Issue #539) and its PR/MR, and add what
`node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" status` says about the waits (each one's last check, so a wait that died shows). Show it when asked
and after each change. After the last active Issue finishes, if no Issue is eligible, follow step 5 before closing the foreground round.

### When the flow stalls

Re-read `next --json` when woken for a stall. Start or resume authorized independent work in the same turn as the limit allows, and act on each current reason. Never end with «nothing to do» while work waits. For a creator-only choice, hand the Coach the Issue, area, held work, purpose and options with trade-offs, recommended first. With Both and the Coach login, follow the shared question rule to ask in the same turn. Keep monitoring existing workers and reviews.

- **Coach decision.** Route the existing «❓ Decision for the Coach» to the Coach for `huddle-decide`. If the active worker finds a missing decision, have that worker write it once.
- **Coach review.** Identify the PR/MR and confirm its Coach review wait, or take it through `huddle-review` when authorized in a Both role and unclaimed.
- **Person step.** Check whether a session can do the step. When only the person can do it, route the current step to the Coach's `huddle-steps`. Do not repost it.
- **Dependency or shared file.** Inspect the prerequisite or holder; delegate only if it is eligible, otherwise route the holder's blocker. Keep the dependent Issue waiting and apply the limit and the file rules.
- **Paused Issue.** Respect the pause. The board shows `paused` from the Coach's comment. When a live goal needs a choice, send a verified resume condition or the option to keep the pause to the Coach.
- **Circular wait.** Identify the edge and recommend that the Coach pause the file holder or change a verified `Depends on`. Explain which Issues each option releases. Wait for the appropriate authorization.
- **Unverified machine.** Check the current machine claim and use the existing handoff. Do not start a duplicate worker.

After an answer or state change, read the schedule again and take eligible work without waiting for another creator message.

### After a completion wake

Refresh the Player queue and keep the monitor running as in step 5. Then check whether the completion belongs to an
unfinished goal in this chat, such as verifying a release. An empty queue can still leave work on that goal.

- Take the next authorized action within the chosen role, even if the Player queue is empty. If an external blocker
  stops one part, continue with independent authorized work toward the same goal. If all remaining work depends on the
  blocker, tell the person what needs to change before work can continue.
- If the next action needs the creator's decision, ask in the same turn. Use the managed block's shared selector rule,
  including Codex's asynchronous option when available. Give the recommended option and a meaningful alternative, and
  wait for the answer before taking the dependent action.
- For an idle watch or a completed goal, report the status without an extra question.

`/huddle-play <n>` still works on one Issue in this session, as before.
