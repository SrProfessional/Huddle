---
name: huddle-decide
description: Use when an Issue has the needs decision label and the Coach must answer the Player's «Decision for the Coach» question.
---

# huddle-decide

For the Coach only. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor`: if you are not the `coach` login in `huddle.json`, stop; a Player
session never answers its own decision.

**In OpenAI Codex** (Issue #213): run the `huddle` command the session start named wherever this skill writes `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle"`; make worktrees with `git worktree add` and work in that folder; run `gh`, `glab`, `git push` and `huddle` with network access (approve it when Codex asks).

## Do

1. List the Issues with the `needs decision` label (name in `huddle.json` under `labels.decision` if renamed). Open the
   one the Coach picks and read the newest comment that starts with «❓ Decision for the Coach:».
2. Read the options, their trade-offs and the recommendation. Read the pushed branch if the answer depends on the code.
   A technical question (a limit, a file to allow, the order of the work, how to build something already decided) has a clear best answer:
   take it (usually the Player's recommendation) without asking the Coach, and say in one line what you decided and why. Only a product
   question (what users see or do, a feature's scope, priorities, money, secrets, security, deleting data) goes to the Coach, with the options.
   Ask it as a question, not prose: turn the newest «❓ Decision for the Coach:» comment's options and the Player's recommendation into it, keep the Player's option letters or numbers in the labels so the answer maps back, and put the Player's recommendation first. **Asking the person (Issue #321).** Follow the managed block's shared decision context and pending-question rule. Use `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json` to give each Issue's number and title, area (milestone or «no area»), held work and why the answer is needed. A decision for the person is asked with the `AskUserQuestion` tool, never as prose: up to 4 related questions in one call, each with 2 to 4 concrete options (a label plus its trade-off in one line), the recommended one first and marked «(Recommended)», never a yes/no wrapped in prose; the automatic «Other» stays. In OpenAI Codex use Codex's own structured-question tool (`request_user_input`, with options and an «Other» answer) when the session has it (check the tool list at run time, it may exist only in Plan mode); otherwise use `request_user_input_async` when supported and follow the managed block's pending-question rule. When neither selector is available, write the same question as a numbered list, the recommended option first, then a last line «Other: tell me what you prefer», and wait. A pending decision stays visible in `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue` and in the «Stalled» block of `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next` until answered: at the start of each Coach turn and each watch wake the session asks again, once, every decision that waits, with «asked at <time>, still waiting» in the question text when `queue --json` has `asked` on it, and records each ask with `huddle asked <n>` (run as `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" asked <n>`), until it is answered; it never answers a product question for the person. A waiting decision blocks only what depends on the answer (Issue #335): do not merge, answer or move forward the Issue that waits or an item `queue` shows as `holds` or `heldBy` (what depends on it by «Depends on», or shares an allowed file); independent reviews and merges go on. End a pending turn only after an explicit deferral or interruption. A message that asked and got no answer ends with one line «Pending decisions: #n, #m» (in a numbered list, the list ends with the Issue numbers so the person can answer by number).
   A technical question is still decided without asking, with one line saying what and why.
   Ask one Codex question at a time and record its submitted answer before opening the next selector. For an Issue that needs
   several answers, post a **partial decision receipt** as a plain Issue comment through a temporary UTF-8 file. Include the
   link to the current request, the stable question identifier, and the submitted choice with its option identifier. The receipt
   has no Player prompt or decision trigger. Keep the Issue waiting until all required parts are answered. Confirm the saved
   choice in chat before opening the next selector. Never put secrets into a receipt.
   Before asking again or posting the final Player prompt, read the current Issue and the Coach's receipts. Ignore receipts for an
   older or superseded request. Apply a complete answer only if the request is still waiting and the options remain current. If a
   received answer cannot be posted, keep a visible record of it in the chat and recover that answer before asking another part.
3. Post the answer on the Issue **and** on its PR/MR (if one exists), starting with the heading and a text block:

````text
## Prompt for Claude Code

```text
First run /huddle-play <n>: it marks this request as taken (👀), so the Issue shows «in progress».
Decision: <the chosen option and why, in one or two lines>.
<what to do now, concrete; end with: push, then comment «Ready for review again» with the counts and the `Tested head:` and `Tested base:` lines, as /huddle-play defines them>
```
````

   In Claude Code and Codex, write every Issue/PR/MR body or comment to a temporary UTF-8 file first. Pass `--body-file <file>` to `gh`, use `glab api … -F 'body=@file'` for GitLab notes or `--description-file <file>` for GitLab descriptions, and never pass the text inline.
4. Right after posting the answer, run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels --issue <n>` (`n` the Issue): it takes `needs decision` off now that the
   answer is there. Do not close anything and do not edit labels by hand. The command is best effort: if it fails (no permission to edit labels, the
   platform is unreachable), say one line with the reason and go on; it never stops or blocks the task and never asks anything, since the cloud job,
   or the next session, catches up. The Player's wait (`node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" wait <n>`) picks the comment up.
5. If the decision changes the Issue's scope, edit the Issue text too, so it stays true. A PR/MR is linked to its Issue only by «Closes #N»: one that fixes only part of an Issue is linked with «Closes» to a smaller Issue (reduce the Issue's text first) and the rest is written as a new Issue; never tell a Player to write «Refs #N» to keep an Issue open, since a PR/MR that closes no Issue is invisible to the board (the queue and the doctor name it).

**A due decision (Issue #529).** When `decision_timeout_minutes` is set in `huddle.json` and `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json` shows `due: true` on a decision about what users see or do (a screen, a flow, a text, a feature's behaviour or scope, the order of work), the Coach's session answers it with the Player's recommended option, without asking: it writes on the Issue «Decided after N minutes without an answer: <option> (the recommended one)» (N the minutes waited), says the same in one line in the chat and as that comment on the Issue, and answers as `/huddle-decide` does (post the answer, then `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels --issue <n>`). The Coach can change it later with a new decision. `due` and `askedAt` come from the time of the Player's «❓ Decision for the Coach:» comment, not from `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" asked`; a decision with no «❓ Decision for the Coach:» comment has no asked time, is never due, and the session asks it as today. If the Player's «❓ Decision for the Coach:» comment names no recommended option, it is never answered this way and is asked as today. A decision about money, accounts or secrets, security or privacy, deleting work or data, or production is never answered this way, whatever the setting: it stays asked until the person answers. This overrides «elapsed time never counts as approval» only for this setting. When the setting is absent, nothing changes.

## Who does each step

Before you hand a step to the person, check whether you can do it yourself with the tools and logins you have (`gh`, `glab`,
and the repo's own tools). If you can, do it and report what you did. Only a step that needs something you cannot have goes to them: a second
person's account, a payment, a secret, a phone or another device, a legal or business decision, a paid action they must
approve, or a permission that was denied. Write that step as numbered «🙋 Only you» steps for someone with no technical
background (docs/design.md §13): one action per step, a copy block for what is pasted, «You should see:» and «If you see
something else:». Your closing message says what you did yourself, and its next step is either a step you will take or those
🙋 steps. If a permission is denied or a credential is missing, stop and ask; never look for another way.
