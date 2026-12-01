---
name: huddle-watch
description: Use when the Coach wants its session to check by itself what waits for it and review the PRs/MRs, waiting in the background with no Claude tokens while nothing waits. Run it as `/huddle-watch`, `/huddle-watch 10m`, `/huddle-watch always`, `/huddle-watch status` or `/huddle-watch off`.
---

# huddle-watch

For the Coach only. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor`: if you are not the `coach` login in `huddle.json`,
stop with one clear line («/huddle-watch is for the Coach») and change nothing. The rules are in docs/design.md §19.

**Session role.** Follow the managed Huddle block. A direct request from the person to run this workflow selects Coach if the role is unspecified. Check and record it with `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" role --json` and `role coach` as needed. Preserve Both when already chosen. A watch wake or the always setting never selects a role: start or resume the watch only if this session already uses Coach or Both.

**In OpenAI Codex** (Issues #212 and #402): run `queue --wait <seconds> [--seen <keys>] --codex` with the Huddle command named at session start and approve network access when asked. With «always», add `--ensure` at the start of each turn and watch wake. Include the wake's seen keys if available. This reuses a live watch and restarts a dead one at its previous interval. The watch keeps polling after successful delivery. On a wake, read `queue --json` and handle the current items even if this session's watch is still running. A wake is a pointer to the current state (Issue #410): the chat holds at most one unread wake of this watch, and when the items it came for are gone, end in one line with no further work. If it says the watch already runs in another session, say so in one line and stop: that session reviews. With «always» off, rearm the one-time wait after handling its items.

**Another session holds the watch** (Issue #222, in Claude Code and in Codex): «already runs» means its loop is alive: say so in one line and stop. «took … to review … and has not checked since» means that session may be stuck (closed, or out of quota): when the person ran `/huddle-watch` themselves, ask the person «Another session took <what> <when> and has not come back. Take over?» and pass `--take-over` only on yes (with `--codex` too in Codex); on no, stop. The «always» start at a session start never passes `--take-over`: it only names the other session.

**After you closed the chat or turned off the computer** (Issue #304): a new session simply runs `/huddle-watch` and nothing else; the old watch's files do not block it. When the process that held the watch is gone, or its heartbeat is stale, or the computer started after the session that held it was reviewing, Huddle takes the watch over by itself: it says nothing, asks nothing and never needs `--take-over`. Only a live owner keeps the one watch per repo. The first round also rebuilds the `--seen` keys that were lost with the old session: a PR/MR whose newest `Reviewed head: <sha>` line by the Coach is its current head is not reviewed again, and one with a new push is. A decision or a triage that still waits is told once again, because it still waits.

The watch waits in the background with a small Node process (`queue --wait`), as a Player's session waits for its review: it uses
**no Claude tokens while nothing waits**, and wakes this session only when something new waits. Nothing turns it on by itself, unless
the Coach chose `/huddle-watch always`: then each of their sessions of this repo using Coach or Both, on this machine, starts it (the session start says so).

## Every Coach turn (Issue #437)

In every Coach or Both turn, whatever the first request is (`/huddle-watch always`, `/huddle-watch off`, `/huddle-watch status`, or anything else), read `queue --json` (run it as `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json`) before the turn ends and, in that same turn, ask each waiting decision and each pending step with context, as «Asking the person» below and `/huddle-pending` say, recording each ask with `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" asked <n>`. Do it after what the person asked for (a refused or turned-off watch included), never instead of it. Turning the watch on or off never turns off asking. A turn that ends while a decision waits ends with «Pending decisions: #n, #m».

## Always (`/huddle-watch always`)

Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --always` (a mark on this machine only, never in the repo: no PR, nobody else affected), then turn the
watch on as in «On». Say that it will start again in sessions of this repo using Coach or Both on this machine until `/huddle-watch off`. When the
session start says «the watch starts now, as you asked», do the same «On» steps before anything else. If the person declines the watch, still follow «Every Coach turn (Issue #437)» before the turn ends.
The watch never needs to be turned off to control assignment: to get work from only some areas, set `assign_areas` in `huddle.json` (Issue #436, `/huddle-areas`).

## On (`/huddle-watch` or `/huddle-watch <interval>`)

An interval is like `5m`: default 2 minutes (always, no setting in `huddle.json`), allowed 2 to 60 (the wait takes it in seconds: `5m` is `300`, the default is `120`).
With `assign_areas` set, each round assigns only ready Issues of those areas and says which it left; review, decisions and steps cover every area.

1. For a manual «On» request, if this session already runs the watch's background wait, the watch is already on: do **not** start a second one; say it is on and its
   interval, and stop.
2. Your first message says plainly: **turning the watch on is the Coach's order to review and merge, as if they asked for each
   review.** It uses no Claude tokens while nothing waits. It stops with `/huddle-watch off`, or by closing Claude Code, because the wait
   lives only in the session; it needs the session open and the computer on.
3. **Check now:** first run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels` once, then run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json` once (add `--wake-read` only when this skill started from a Huddle wake message, «the board changed», in Codex: it is the one read that tells the watch the chat picked the wake up, Issue #415; never add it to any other run) and handle what it
   lists («Each item» and «When the flow stalls» below). When both the queue and the reported stall are clear, say «Nothing is waiting for the Coach.» If the queue is empty but a Player stall is reported, handle the stall first.
4. **Then wait:** start `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --wait <seconds> --seen <keys>` in the background (run it as a background command
   and keep its ID). `<keys>` are the items already told or stopped, separated by commas: `<pr>@<head>` for a review that stopped, `#<issue>`
   for a decision or a triage already said. With no keys, leave `--seen` out.
5. **When a one-time wait ends:** it prints `{ "waiting": [...] }` with only the new items: handle them («Each item»), then start the wait again
   (step 4) with the keys updated. It prints `{ "stopped": true }` after `/huddle-watch off`: say the watch is off and start nothing.
   A wait that fails (the login, the network) ends with one line; say it once and start it again. Whatever you found, «Every Coach turn (Issue #437)» applies.

## The labels pass

Each round of the wait runs the full labels pass by itself after reading the queue, only when nothing new waits (it can take minutes on a
big project, and the queue seconds). It is local and free, unlike the cloud job, so the board is right every few minutes
even for what nobody's session handled (a merge from a phone). The check now runs `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels` before the queue. It is best
effort: if it fails, say one line with the reason, and the queue is read anyway; it never stops or blocks the watch and never asks
anything. Docs/design.md §19 and §22.

## Each item

- **`review` (Issue #165):** review several at once, oldest first: start reviews while the sum of the item's `effort` stays within
  `review_capacity` of `huddle.json` (default 5); a PR/MR bigger than the capacity is reviewed alone. Each review is a subagent with the
  Agent tool, **in the background**, with a clean context, told: «Review <pr> with /huddle-review, following its «Reviewing for the
  watch» section». **In OpenAI Codex (Issue #404):** start one subagent per PR (`spawn_agent`) for the independent items, up to `review_capacity`, all in the same step and never one after another, and keep the turn active while the reviews run (`wait_agent` in bounded intervals); start the next review as soon as one ends. Keep the one watch per repo rule, the merge order of shared files and «Depends on», and the standing orders: reviews run in parallel, merges stay one at a time, in order, in this session. A subagent never merges. When it ends with «needs changes», it already posted the comment and the item leaves the queue by itself.
- **Merges, one at a time, in this session.** For each «ready to merge», in order: check it again against the updated base (it still
  merges cleanly, and the full suite passes on the exact head it merges, updated with the base, in a fresh worktree; a docs-only delta since your last full run needs no new run, as `/huddle-review` says). If not, post the usual «🔁 Changes
  requested» comment asking to update the branch from the base, and nothing is merged. Write the comment to a temporary UTF-8 file and use `gh pr comment <pr> --body-file <file>` and `gh issue comment <n> --body-file <file>`, or `glab api … -F 'body=@file'` on both notes endpoints. Never pass it inline. If the recheck passes, approve and merge it, and land it, as
  «All good» of `/huddle-review` says. Then start the next review that fits.
- **A review that stops** (a new test failure, a requirement is missing, the platform refuses the merge, a permission is missing, a base that cannot be compared and was sent to the Coach as «❓ Decision for the Coach:»; failures the base already has do not stop it, see `/huddle-review`): the message names the PR and the reason once (Issue #290), so the Coach never finds a PR waiting with no word. Say it once,
  with the reason, and do **not** try that same PR/MR with that same `head` again: add `<pr>@<head>` to the keys. A new commit changes
  `head` and makes it a new item (a `head` of `null` means it could not be read: use the PR/MR number alone).
- **`decision`:** when the question is technical, answer it as `/huddle-decide` does (the Coach's session decides, and keeps going). A product question is no longer one line told once: the watch asks it at once with the question of «Asking the person», one Codex question at a time (in Claude Code, one question per waiting Issue, batched up to 4 per call), reads the options from the Player's comment («❓ Decision for the Coach:»), and answers it as `/huddle-decide` does. It records each submitted answer before asking the next question; add `#<issue>` to the keys once asked. Recheck pending requests and saved partial decision receipts after a wake.
- **`triage`:** never answered by the watch, only reported («#53 waits for your triage») once per Issue, and offered as a choice: «triage now with /huddle-bug» or «later»; add `#<issue>` to the keys.
- **Asking the person (Issue #321).** Follow the managed block's shared decision context and pending-question rule. For each question or pending step, use `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json` to give the Issue number and title, area (milestone or «no area»), held work and why the answer is needed. A decision for the person is asked with the `AskUserQuestion` tool, never as prose: up to 4 related questions in one call, each with 2 to 4 concrete options (a label plus its trade-off in one line), the recommended one first and marked «(Recommended)», never a yes/no wrapped in prose; the automatic «Other» stays. In OpenAI Codex use Codex's own structured-question tool (`request_user_input`, with options and an «Other» answer) when the session has it (check the tool list at run time, it may exist only in Plan mode); otherwise use `request_user_input_async` when supported and follow the managed block's pending-question rule. When neither selector is available, write the same question as a numbered list, the recommended option first, then a last line «Other: tell me what you prefer», and wait. A pending decision stays visible in `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue` and in the «Stalled» block of `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next` until answered: at the start of each Coach turn and each watch wake the session asks again, once, every decision that waits, with «asked at <time>, still waiting» in the question text when `queue --json` has `asked` on it, and records each ask with `huddle asked <n>` (run as `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" asked <n>`), until it is answered; it never answers a product question for the person. A waiting decision blocks only what depends on the answer (Issue #335): do not merge, answer or move forward the Issue that waits or an item `queue` shows as `holds` or `heldBy` (what depends on it by «Depends on», or shares an allowed file); independent reviews and merges go on. A step that waits for the person (the `steps` key of `queue --json`, «waits for you: step i of n of #N: …», Issue #340) is asked again in the same way, once per turn and wake, one step of one Issue at a time as `/huddle-steps` does, with «asked at <time>, still waiting» when it has `asked`, recorded with `huddle asked <n>`; it holds only what depends on it (`holds`, `heldBy`), and independent reviews and merges go on. End a pending turn only after an explicit deferral or interruption. A message that asked and got no answer ends with one line «Pending decisions: #n, #m» (in a numbered list, the list ends with the Issue numbers so the person can answer by number).

**When the flow stalls.** Refresh the live queue and reported blocker. Do authorized independent work in the same turn, including eligible reviews, labels and warranted follow-ups. Never end with «nothing to do» while work waits. **Coach decision.** Open the current request with `huddle-decide`, apply standing orders to technical decisions and ask the creator about product choices. **Coach review.** Take eligible PRs/MRs through `huddle-review` and report the recorded next action for a stopped head. **Person step.** Do the step if authorized and possible, or ask with `huddle-steps`. **Dependency or shared file.** Check the prerequisite or holder and act on its first eligible review or decision. **Paused Issue.** Respect the pause. If the current goal needs a choice, offer to resume once verified or keep the pause. **Circular wait.** Explain which verified edge the Coach can break by choosing to pause the file holder or change a `Depends on`. **Unverified machine.** Verify the machine claim through the documented handoff. Ask in the same turn when only the creator can unblock progress, with Issue, area, held work, purpose and options with trade-offs, recommended first. Record the received answer, refresh the queue and let the Player's watch deliver newly eligible work without another creator message. See the stalled-flow cases in `huddle-play/parallel.md`.

## Off (`/huddle-watch off`) and status (`/huddle-watch status`)

- **Off:** run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --wait-off` (the wait stops at its next round, even if this session lost its ID), stop
  the background command too when its ID is known, and say it is off. Off also forgets «always»: it will not start again by itself. Nothing running: say so. Then follow «Every Coach turn (Issue #437)».
- **What waits:** when someone asks what waits or what is in review, run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue` first and answer from it; never answer from memory.
- **Status:** run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" status` and say what it prints: whether the watch is alive (its last check and, if stopped, the reason recorded or inferred from its owner and heartbeat), whether «always» is set, and the Players' waits on this machine. Then follow «Every Coach turn (Issue #437)».

## Who does each step

Before you hand a step to the person, check whether you can do it yourself with the tools and logins you have (`gh`, `glab`, and the repo's own tools). If you can, do it and report what you did. Only a step that needs something you cannot have goes to them: a second person's account, a payment, a secret, a phone or another device, a legal or business decision, a paid action they must approve, or a permission that was denied. Write that step as numbered «🙋 Only you» steps for someone with no technical background (docs/design.md §13): one action per step, a copy block for what is pasted, «You should see:» and «If you see something else:». Your closing message says what you did yourself, and its next step is either a step you will take or those 🙋 steps. If a permission is denied or a credential is missing, stop and ask; never look for another way.
