---
name: huddle-unstick
description: Use in a Coach or Both session when an Issue is stuck (it cannot be taken, waits for a decision that was answered, or its labels contradict each other) and the Coach wants it fixed. Run it as /huddle-unstick [<issue>] in Claude Code, or $huddle-unstick in Codex.
---

# huddle-unstick

An emergency fix for stuck Issues (Issue #471, docs/design.md §24, «Unsticking an Issue»). It fixes what is safe and asks about the rest. It never merges, never closes or
reopens an Issue, never edits a PR/MR and never deletes a branch or any work. Use an existing Coach or Both role: check `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" role --json` and
`node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor` for the role and the Coach login. Use the Huddle command named at session start (in Codex it works the same). A login that is not the Coach is
refused by the command itself («huddle unstick is for the Coach»): say so and stop.

1. **Diagnose.** Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" unstick [<issue>] --json` (with the Issue number when the person named one). Each finding has `id`, `issue`, `cause`, `fix` and `safe`; a finding
   with nothing to apply also has `nothing: true`. When the list is empty, say «Nothing is stuck» in the person's language and stop.
   - **Only for room (Issue #572):** an Issue that waits only for room is not stuck and is not in the list. When the person asked about one, read `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next --json`: if it is in `wait` with `room: true`, say the number (`limit`) and offer to
     change it («use 8 at once» is enough: you run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" limit <n>`). That list has the Issues of this login only; another Player changes the number on their own computer.
   - **Only reported, never asked:** a finding with `nothing: true` (today `waits-for-steps`, Issue #549) has no fix. The Issue waits on purpose for the person's step that its
     `cause` names, and goes on by itself when the list is done. Say in one line, in the person's language, which Issue waits for which step, and that the person's steps go
     through `/huddle-steps` (`$huddle-steps` in Codex), which asks them one at a time. Never ask the Coach about it, never record it with `huddle asked`, and never run `--apply` for it
     (the command refuses it).
2. **Safe fixes first.** Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" unstick [<issue>] --fix`. It applies only the findings marked `safe` (`labels`, `stale-decision`, `empty-start`), leaves one
   «🔧 Unstuck by the Coach» comment on each Issue and runs `huddle labels --issue <n>`. Say in the person's language what it did, one line for each Issue. These need no question: they are
   reversible and inside Huddle's own state.
3. **Ask each finding that needs the Coach's word** (`safe: false` and no `nothing`), one question at a time, with the shared question rule of the managed Huddle block (a multiple choice, the recommended fix first marked
   «(Recommended)», «Other» last; `AskUserQuestion` in Claude Code, `request_user_input` in Codex when available, otherwise a numbered list). Before opening it, put the context in the chat:
   the Issue number and title, its area (milestone or «no area»), what it holds (read `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue --json` for `heldWork`), the `cause` in plain words and why the answer is needed now.
   For each option say what each option changes and what stays blocked if it is deferred. The options by finding:
   - `dead-dependency`: (a) remove the dead entry from «Depends on» (`--apply dead-dependency`); (b) replace it with the right Issue (`--apply dead-dependency=<n>`, ask for the number); (c) leave it.
   - `circle`: (a) pause the Issue the finding names (`--apply circle`: it stops waiting and uses none of its Player's room; `huddle pause <n> --off` puts it back); (b) leave it and change a
     «Depends on» in a later turn.
   - `gone-holder`: (a) release the claim of the session that no longer answers (`--apply gone-holder`: another session may take the Issue; no branch and no commit is touched); (b) leave it.
   - `interrupted`: work nobody is doing, with no PR/MR; the `cause` names its worktree and the Issues that wait for it. (a) ask for it to be resumed (`--apply interrupted`: one comment with a request, which the Player's
     `huddle next` or watch offers; no branch, commit or file is touched); (b) pause it (`node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" pause <n>`: the work stays where it is, its files are free for other Issues, and the Issues
     that depend on it keep waiting; `pause <n> --off` puts it back); (c) leave it: the Issues named in the cause keep waiting until a session resumes it.
   - `bad-assignee`: (a) take the assignee off or reassign it (`--apply bad-assignee` or `bad-assignee=<login>`, a login of `assignees` in `huddle.json`); (b) add the login to the team with `/huddle-team`;
     (c) leave it. Today the platform adapters cannot take an assignee off, so the command refuses with one line: tell the person to change the assignee on the Issue page, or choose (b).
   Record each ask with `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" asked <n>` when the finding is a waiting decision in the queue.
4. **Apply the chosen fix,** one at a time: `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" unstick <issue> --apply <finding id>[=<value>]`. It applies that one finding and no other, refuses an id that is not a finding,
   comments on the Issue and runs `huddle labels --issue <n>`. When it says the finding is gone («has no current … finding; nothing changed»), someone fixed it meanwhile: say so and go on.
5. **Close.** Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" unstick [<issue>]` once more and say what is still stuck, what the person deferred, and which Issues wait for the person's steps (`/huddle-steps`). End a turn that still has a waiting decision with
   «Pending decisions: #n, #m».

## Who does each step

Do every authorized step yourself: you run each command, the person never types one. Use numbered 🙋 Only you steps (docs/design.md §13) only for what needs the person, such as changing an assignee on the Issue page while the adapters cannot.
Never merge, close, reopen or delete anything to «unstick» an Issue. If a permission is denied or a credential is missing, stop and never look for another way. In the closing message, report what you did and name the next step.
