# Smoke test (before each release)

Huddle's tests never touch a real GitHub or GitLab. This checklist is the one place where they are touched. The Coach's session runs it, once on a sandbox repo on **github.com** and once on a sandbox project on **gitlab.com**,
before every release, and fills in [Results](#results). The session ticks a box only when it saw the result itself, in a
command's output; for a 🙋 step, the person says what they saw.

Use a throwaway sandbox. Never run this on a team repo. Never paste a token into a chat, a file, an Issue or a commit.

## Who does each step

The session does every step it can (see [the design](design.md#13-the-session-does-every-step-it-can)). Each step starts with
its label:

- **Session:** the Coach's session does it itself, with `gh`, `glab` and git, and writes what it saw in Results.
- **🙋 Only you:** it needs a person: a second account, a secret, or watching a new Claude Code window. It is written as
  numbered steps for someone with no technical background. The session fills in anything in `<angle brackets>` before it
  shows you the step. If something looks different from «You should see», stop and tell the session; do not try to fix it.

If a permission is denied or a credential is missing, the session stops and asks; it does not look for another way.

Two sessions are needed: the **Coach** session (this one) and a **Player** window (a second clone, or a second
person). `huddle` below means `node <plugin folder>/bin/huddle`, where the plugin folder is where Claude Code installed
the plugin (see `/plugin`), not a clone of the Huddle repo.

## 1. Setup

| | GitHub | GitLab |
|---|---|---|
| Sandbox | empty repo `<you>/huddle-sandbox` on github.com | empty project `<you>/huddle-sandbox` on gitlab.com |
| Login | `gh auth login` | `glab auth login` |

1. [ ] **Session:** **Install the plugin from the marketplace**, in the Coach session. In a terminal run
   `claude plugin marketplace add SrProfessional/Huddle` and `claude plugin install huddle@huddle` (the CLI also has
   `/plugin marketplace add SrProfessional/Huddle` and `/plugin install huddle@huddle`; in the VS Code extension, type
   `/plugins` and install `huddle` with **Install for this project**). `claude plugin list` (or `/plugin`) shows `huddle` enabled at the version under test (0.1.0, 0.2.0 for
   sections 9 and 10, or 0.3.0 for section 11), and `/huddle-setup` is available. A plugin installed during a session shows up in the next one: if
   `/huddle-setup` is missing, the session says so and writes a 🙋 step asking the person to open a new Claude Code window.
   Before anything else it checks `gh auth status` (or `glab auth status`): if not logged in, it asks the person to log in
   and stops.
2. [ ] **Session:** Create the sandbox and push a first commit to its default branch (a README is enough).
3. [ ] **Session:** Run `/huddle-setup` in the sandbox. It writes `huddle.json` (`platform`, `project`, `coach` = your
   login, `assignees` = the Player login), the CLAUDE.md block, the Issue and PR/MR templates, the labels job, and
   `.claude/settings.json` with `extraKnownMarketplaces.huddle` and `enabledPlugins["huddle@huddle"]`. Open
   `.claude/settings.json` and check both keys are there: setup wrote it, not by hand.
4. [ ] **Session:** Merge the setup to the default branch (the session approved it, so it merges it itself). **Each
   Player installs Huddle once on their machine** (see [first-day.md](first-day.md)): the settings snippet is only a
   helper and does not offer the plugin to a session that has not installed it. On the Player's machine the session
   runs `claude plugin marketplace add SrProfessional/Huddle` and `claude plugin install huddle@huddle`, and makes a fresh
   clone of the sandbox for the Player window of step 5. If the Player is another person on another machine, the
   session writes those commands as a 🙋 step for them.
5. [ ] **🙋 Only you:** Open a new Claude Code window as the Player and check that Huddle is there.
   1. Open a terminal (the window where you type commands; on Windows search for «PowerShell» in the Start menu) and go to
      the clone (a copy of the project on your computer) that the session made. Paste the line the session gives you:
      ```text
      cd <the folder of the clone>
      ```
   2. Start Claude Code by pasting this and pressing Enter:
      ```text
      claude
      ```
   3. When Claude's window is open, paste this and press Enter:
      ```text
      Run the Huddle doctor check and show me the result.
      ```
   4. Tell the Coach's session what you saw.

   You should see: a list of checks, and the `plugin` line starts with ✔. Typing `/huddle` shows `/huddle-play` in the
   suggestions.
   If you see something else: copy the whole list, paste it to the Coach's session, and do nothing else.
6. [ ] **🙋 Only you:** **GitLab only:** create the project token and save it as a variable. A token (a long password that
   lets a program act for you) is a secret, so the session cannot create it and never sees it. This is the same step as
   [The HUDDLE_TOKEN step](gitlab.md#the-huddle_token-step).
   1. Open the sandbox project on gitlab.com in your browser. In the left menu click **Settings**, then **Access tokens**.
   2. Click **Add new token**. In **Token name** paste:
      ```text
      huddle
      ```
   3. Set an expiry date, choose the role **Maintainer** and tick only the scope **api**. Click **Create project access
      token**, then click the copy button next to the token. Do not paste it anywhere except step 5 below.
   4. In the left menu click **Settings**, then **CI/CD**. Next to **Variables** click **Expand**, then **Add variable**.
   5. In **Key** paste:
      ```text
      HUDDLE_TOKEN
      ```
      Click in **Value**, paste the token, tick **Mask variable** and **Protect variable**, and click **Add variable**.

   You should see: `HUDDLE_TOKEN` in the list with «Protected» and «Masked» next to it, and no token text.
   If you see something else: if GitLab says the value cannot be masked, paste the token again with no spaces or line
   breaks. If you are not allowed to open **Access tokens**, you are not a Maintainer: tell the session and stop.
7. [ ] **Session:** **GitLab only:** create the pipeline schedule (`*/10 * * * *`, on the default branch, active) with
   `glab api`, as in [gitlab.md](gitlab.md). Then check the two machine requirements of
   [gitlab.md](gitlab.md#on-the-players-machine): `glab` is on the PATH of the terminal that starts Claude (without it
   the hook stays silent and `huddle doctor` shows ✖ on `login`), and Git uses `glab` for gitlab.com
   (`git config --global --add credential.https://gitlab.com.helper "!glab auth git-credential"`, then `git ls-remote origin`
   works without a prompt). Labels change by the schedule, so they can take up to 10 minutes.
8. [ ] **Session:** `huddle doctor`: ✔ on `huddle.json`, `login` and `coach`. `labels` fails on a new repo, as the
   labels do not exist yet.
9. [ ] **Session:** Run `huddle labels` once on the new repo: it prints «7 labels created.».
10. [ ] **Session:** `huddle doctor` again: all ✔. The labels exist on the platform: `ready`, `assigned`, `in progress`,
    `in review`, `blocked`, `needs decision`, `changes requested from Coach`.
11. [ ] **Session:** Run `huddle labels --dry-run`: it exits 0, prints no error and creates nothing.

## 2. An Issue with a dependency

1. [ ] **Session:** Create Issue **A** from the template, with `## Depends on` set to `- None`.
2. [ ] **Session:** Create Issue **B** from the template, with `## Depends on` listing `#<A>`.
3. [ ] **Session:** Run `huddle labels` (GitLab: run the schedule with `glab api`, or wait up to 10 minutes).
4. [ ] **Session:** A is `ready`, or `assigned` with the Player's login. B is `blocked`.

## 3. Start

These steps happen in the Player window of section 1, step 5. If you closed it, open it again with its sub-steps 1 and 2.

1. [ ] **🙋 Only you:** Ask the Player window to start Issue B, which must be refused.
   1. Click the Player's Claude Code window to bring it to the front.
   2. Paste the line below and press Enter (the session replaces `<B>` with the number of Issue B):
      ```text
      /huddle-play <B>
      ```
   3. Tell the Coach's session what the window said.

   You should see: the window ends with «⛔ Issue #B stopped: waiting for #A», and says it changed nothing.
   If you see something else: copy the window's last message, paste it to the session, and do not start anything else.
2. [ ] **🙋 Only you:** Ask the Player window to start Issue A.
   1. In the same window, paste the line below and press Enter (the session replaces `<A>` with the number of Issue A):
      ```text
      /huddle-play <A>
      ```
   2. If the window asks you something with yes or no, read it and answer in your own words, or tell the session what it
      asked.

   You should see: the window says it creates a branch in its own folder and starts working. This can take several minutes.
   If you see something else: copy the window's last message, paste it to the session, and wait for its answer.
3. [ ] **🙋 Only you:** Wait until the Player window has finished, then tell the session.
   1. Watch the window until it writes a message that starts with «✅ Issue #A finished».
   2. Go to the Coach's session, paste this and press Enter:
      ```text
      done
      ```

   You should see: the message «✅ Issue #A finished» with a link to the PR/MR, and the window says it is waiting in the
   background (`huddle wait <A>`).
   If you see something else: if the message starts with «⛔», copy it and paste it to the session.

## 4. Pull request / merge request

1. [ ] **Session:** The PR/MR is into the default branch, uses the template, and its description contains `Closes #<A>`
   (GitLab: the MR must target the default branch).
2. [ ] **Session:** After `huddle labels`, A is `in review` and no longer `in progress`.
3. [ ] **Session:** `huddle pending` prints nothing yet (no request).

## 5. A review request taken by a waiting session

1. [ ] **Session:** As the Coach, comment on the PR/MR with a `## Prompt for Claude Code` heading and a text block
   asking for a small change (for example, one more line in the README).
2. [ ] **🙋 Only you:** Watch the Player window pick up the request.
   1. Click the Player's Claude Code window to bring it to the front, and wait up to two minutes.
   2. When it says the Coach left a request and asks if it should continue, paste this and press Enter:
      ```text
      yes
      ```

   You should see: a message that a request is pending, and after your answer the window works on it and ends by
   saying it pushed and commented «Ready for review again».
   If you see something else: if nothing appears after two minutes, tell the session and do not type anything else.
3. [ ] **Session:** `huddle take <A>` was run by the window: the comment has the 👀 mark (reaction `eyes` on GitHub, award
   emoji `eyes` on GitLab), checked with `gh api` or `glab api`.
4. [ ] **Session:** The change is pushed and the PR/MR has the comment «Ready for review again» with the counts.
5. [ ] **🙋 Only you:** **A comment by someone else is not a request.** This step is for the **second account** (**S**: a
   person or a test account that can comment on the PR/MR and is not the Coach). It runs while no request of the Coach is pending (after step 4).
   1. S opens the PR/MR link the session gives you in a browser, logged in as S.
   2. Scroll to the bottom of the page, to the box where you write a comment.
   3. Paste this text in the box:
      ````text
      ## Prompt for Claude Code

      ```text
      add a line to the README
      ```
      ````
   4. Click **Comment** (GitLab: **Comment** or **Reply**).
   5. Tell the Coach's session «S commented».

   You should see: S's comment on the page, and nothing else happens.
   If you see something else: if the box does not let S comment, tell the session: S may not have access.
6. [ ] **Session:** Check that S's comment is ignored: `huddle pending` prints nothing, `huddle take <A>` finds no request
   and does not mark S's comment 👀, a waiting `huddle wait <A>` does not end, and the `changes requested from Coach`
   label does **not** appear (GitLab: wait up to 10 minutes for the schedule, then check again). Then post a real request
   as the Coach: only that one is pending, and `huddle pending` shows the Coach's text, never S's. Take it and
   clear it as in steps 2 to 4. Write «not testable» in Results **only** if there is no second account.
7. [ ] **Session:** The `changes requested from Coach` label shows while the request is pending, and goes away after
   the push. GitLab: it can lag up to 10 minutes after a comment; a push updates it at once.

## 6. The hook on reopen

1. [ ] **Session:** As the Coach, post a second `## Prompt for Claude Code` request on the PR/MR.
2. [ ] **🙋 Only you:** Close the Player window without answering it, then open a new Claude Code window.
   1. Close the Player's Claude Code window (the **X** of the window; in a terminal you can also type `/exit` and press
      Enter). Do not answer its questions.
   2. Open a terminal (the window where you type commands) in the sandbox clone and start Claude by pasting this:
      ```text
      claude
      ```
   3. Do **not** type anything else yet. Look at the window for up to 45 seconds.

   You should see: the old window gone and a new Claude Code window open, waiting for you to type.
   If you see something else: if the old window does not close or the new one shows an error, tell the session what you see.
3. [ ] **🙋 Only you:** Look at what the new window shows **before you do anything**.
   1. Read the first lines of the new Claude Code window.
   2. Tell the Coach's session what they say, word for word.

   You should see: in the CLI (`claude` in a terminal), a line like «Huddle: the Coach left 1 request…» before you do
   anything. After the first message, Claude asks whether to continue. In the VS Code panel nothing shows until the first
   message; then Claude asks. That is expected behavior, not a failure: the session notes it in Results.
   If you see something else: tell the session exactly what you see, and do nothing else.
4. [ ] **🙋 Only you:** Offline (network off), a new window still opens quickly and the hook stays silent.
   1. Turn off the internet on your computer (the Wi-Fi switch, or unplug the cable).
   2. Open a new terminal (the window where you type commands) in the sandbox clone and start Claude by pasting this:
      ```text
      claude
      ```
   3. Turn the internet back on when you have looked.

   You should see: the window opens within a few seconds and shows no Huddle line.
   If you see something else: if it takes more than 10 seconds or shows an error, tell the session what you saw.
5. [ ] **🙋 Only you:** The Player takes the request.
   1. In the new window of step 2, answer Claude's question «Do you want to continue?» by pasting this and pressing Enter:
      ```text
      yes
      ```
   2. Wait until the window says it pushed and commented «Ready for review again», then tell the Coach's session.

   You should see: the window works on the request and ends by saying it pushed and commented «Ready for review again»
   with the counts.
   If you see something else: copy the last message, paste it to the session, and wait for its answer.

## 7. Merge

1. [ ] **Session:** Approve (GitLab: with a comment, as self-approval may be off), then merge it itself as the Coach.
   The Player window never merges.
2. [ ] **Session:** The merge is a merge commit, and on GitLab the source branch is **not** removed.
3. [ ] **Session:** Issue A closes. On GitHub it shows `CLOSED` with `COMPLETED`.

## 8. The dependency unblocks

1. [ ] **Session:** Run `huddle labels` (GitLab: run the schedule).
2. [ ] **Session:** B is no longer `blocked`: it is `ready`, or `assigned` to the Player.
3. [ ] **Session:** Control: create Issue **C** depending on a third Issue **D**, then close D **by hand** with the
   platform's normal «Close issue» (on GitHub, closed as completed), with no PR/MR. After `huddle labels`, C is still
   `blocked`, so `/huddle-play <C>` would refuse it.
4. [ ] **🙋 Only you:** Ask the Player window to start Issue B, which now works.
   1. Click the Player's Claude Code window to bring it to the front.
   2. Paste the line below and press Enter (the session replaces `<B>` with the number of Issue B):
      ```text
      /huddle-play <B>
      ```

   You should see: the window starts working on B, with no «stopped» message.
   If you see something else: if it says «⛔ Issue #B stopped», copy that line and paste it to the session.

## 9. Progress

Needs Huddle 0.2.0 or later. Do GitHub and GitLab each in their own sandbox, and tick a box only for the platform you saw
it on (write the platform in Results). Leave `progress_issue` out of `huddle.json`, or set it to `true`.

1. [ ] **Session:** **Two milestones.** Create milestone **Alpha** with the description line `Huddle remaining: 2` and
   milestone **Beta** with `Huddle remaining: 1`, each on a line of its own. Huddle's progress code never creates
   milestones, so the session creates them with `gh api` or `glab api` (or `huddle areas set` when the version under test has it).
2. [ ] **Session:** **Issues in them.** Put these Issues in **Alpha**: **M**, closed by a merged PR/MR (`Closes #M`, merged as in
   section 7); **O**, left open; **H**, closed by hand with the normal «Close issue» (GitHub: as completed); and **N**,
   closed as «not planned» (GitHub: «Close as not planned»; GitLab has no such reason, so close it by hand and write that
   in Results). Put one more open Issue **P** in **Beta**, and leave one open Issue **X** with no milestone.
3. [ ] **Session:** Run `huddle labels` (GitLab: run the schedule, or wait up to 10 minutes). It ends without an error.
4. [ ] **Session:** **The numbers follow the formula.** `huddle progress` shows **Alpha** with merged 1, total 2 (M and O; H and N count in
   neither), remaining 2, so **25%** (1 ÷ 4); **Beta** with merged 0, total 1, remaining 1, so **0%**; the project **Total 16%** (1 ÷ 6: merged 1 over total 3 plus remaining 3); and «no area» with X plus any Issue still open
   from the earlier sections (open Issues with no milestone from sections 1 to 8 count too, so close them first if you
   want exactly 1). The progress Issue itself is not counted.
5. [ ] **Session:** `huddle progress --json` agrees with the table: the same areas, `merged`, `total`, `remaining`, `percent` and total.
6. [ ] **Session:** **The «Huddle progress» Issue is created once.** One new Issue called «Huddle progress» exists, with the marker
   `<!-- huddle:progress -->` in its body and the same numbers as step 4. On **GitHub it is pinned**; on GitLab it is only
   created (no pinned Issues). It has no `ready`, `assigned` or `blocked` label.
7. [ ] **Session:** **It is not rewritten when nothing changed.** Note the Issue's «edited» time (GitHub: the «edited» tag of the body;
   GitLab: the «edited» time of the description). Run `huddle labels` again: no second «Huddle progress» Issue appears and
   the edited time does not move. Then run `huddle labels` twice within a few seconds (or let the job and a local run
   overlap): still one «Huddle progress» Issue, and if you copy it by hand, the next run closes the newer copy with «Duplicate of #N».
8. [ ] **🙋 Only you:** **The session-start line shows the areas.** Open a new Claude Code window in the sandbox clone and read
   its first lines.
   1. Open a terminal (the window where you type commands) in the sandbox clone and start Claude by pasting this:
      ```text
      claude
      ```
   2. Do not type anything else. Read the first lines of the window and tell the Coach's session what they say.

   You should see: before you type, the visible lines include `Progress: Alpha 25% · Beta 0% · Total 16%` (the order of the
   areas may differ), next to the pending-request line when there is one. VS Code panel: nothing shows until the first
   message, as in section 6. Offline, the line stays silent.
   If you see something else: tell the session exactly what you see (or that nothing shows), and do not type anything else.
9. [ ] **Session:** **Edit a remaining line and see it change.** Change Beta's description to `Huddle remaining: 3`, then run
   `huddle labels`. `huddle progress` shows **Beta** still 0% and the project **Total 12%** (1 ÷ 8: merged 1 over total 3 plus remaining 5), and the progress
   Issue is rewritten once with the new numbers (its edited time moves). Run `huddle labels` once more: it does not move
   again.
10. [ ] **Session:** **A line that is not a number counts as 0.** Change Beta's line to `Huddle remaining: four`: `huddle progress` says
    the estimate is missing for **Beta**, and shows Beta with remaining 0, so the project **Total 20%** (1 ÷ 5: merged 1 over total 3 plus remaining 2).
11. [ ] **Session:** **A milestone closed more than 90 days ago stays out.** Use a sandbox milestone that was closed more than 90 days
    ago (for example **Old**, with `Huddle remaining: 5` and one merged Issue). It does **not** appear in `huddle progress`
    or in the total, while a milestone closed this week **does**. A fresh sandbox cannot wait 90 days: if there is no such
    milestone, write «not testable» in Results for this step (the unit tests cover the cut-off with a fixed date).
12. [ ] **Session:** **Switch it off.** Set `"progress_issue": false` in `huddle.json`, merge it, and run `huddle labels`: the existing
    Issue is not rewritten and no new one appears. `huddle progress` still works. Set it back afterwards.

## 10. Team members

Needs Huddle 0.2.0 or later. The **second account** of step 5.5 (call it **S**) is the person to add. If there is no
second account, use any login that exists on the platform and is not a collaborator, and write that in Results.

1. [ ] **Session:** **The team is listed.** `huddle team` prints the Coach and each assignee of `huddle.json`, each with ✔ or ✖
   for «exists on the platform» and «can be assigned» (collaborator on GitHub, Developer or higher on GitLab). The Coach and the Player from section 1 show ✔ ✔.
2. [ ] **Session:** **A login that is not a collaborator is warned about.** Run `/huddle-team add <S>` while S is **not** a collaborator
   (GitLab: not a member, or below Player). It warns that S cannot be assigned, prints the 🙋 step for the Coach
   (see step 4) and **writes nothing**: no branch, no PR/MR, `huddle.json` unchanged.
3. [ ] **Session:** **`huddle doctor` has the «team» check.** It shows ✔ on `team` while every assignee can be assigned.
4. [ ] **🙋 Only you:** **The Coach invites S, and S accepts.** The session never invites anyone: it sends an invitation to another person.
   1. Open the sandbox on the platform in your browser (GitHub: github.com, the sandbox repo; GitLab: gitlab.com, the sandbox project).
   2. GitHub: click **Settings**, then **Collaborators** (or **Access**), then **Add people**. GitLab: click **Manage** in the
      left menu, then **Members**, then **Invite members**.
   3. In the box, paste S's login (the platform user name, not the real name):
      ```text
      <S>
      ```
   4. Choose S in the list. GitLab: choose the role **Player**. Click **Add** (GitHub) or **Invite** (GitLab).
   5. GitHub only: S opens the e-mail from GitHub and clicks **Accept invitation**, or opens `github.com/<project>/invitations` and clicks **Accept**. GitLab adds S at once.
   6. Tell the Coach's session «S is in».

   You should see: S listed as a collaborator (GitHub) or a member with the role Developer (GitLab).
   If you see something else: if S is not in the list, or the platform says you cannot invite, tell the session what the
   page says.
5. [ ] **Session:** **Add works through a PR/MR.** Run `/huddle-team add <S>` again. It runs `huddle team add <S>`, commits `huddle.json` on
   a new branch, and opens a PR/MR called «Team: add `<S>`» into the default branch. Only `assignees` changed in the diff
   (the other keys, the order and the line endings stay). The skill **did not merge it** and did not commit to the default
   branch, and it printed the message for the new person with the install commands.
6. [ ] **Session:** Merge the PR/MR (the session approved it). `huddle team` now lists S with ✔ ✔ and `huddle doctor` shows ✔ on `team`.
7. [ ] **Session:** **Adding twice changes nothing.** `huddle team add <S>` says S is already there and changes no file.
8. [ ] **Session:** **The «team» check warns.** On a scratch branch, `huddle team add <another login that is not a collaborator> --anyway`
   writes the file. `huddle doctor` then shows a ⚠ on `team` with the step for that login. Discard the branch afterwards:
   do not merge it.
9. [ ] **Session:** **Remove works the same way.** Run `/huddle-team remove <S>`: a PR/MR «Team: remove `<S>`» with only `assignees`
   changed, not merged by the skill. The session merges it, and `huddle team` no longer lists S. Open Issues that S had
   keep their assignee.

## 11. Areas

Needs Huddle 0.3.0 or later. Do GitHub and GitLab each in their own sandbox, and tick a box only for the platform you saw
it on (write the platform in Results). Use a sandbox with **no milestones** for steps 1 and 2: **delete** the Alpha and Beta
milestones of section 9 first (GitHub: Milestones → Delete; GitLab: Delete milestone). Closing them is not enough: a
milestone closed less than 90 days ago is still listed, so `huddle areas list` would show «Alpha (closed)» and never print
«No areas yet». Run `huddle` as the Coach; the skill `/huddle-areas` refuses anyone else.

1. [ ] **Session:** **No areas yet** (no milestone left, not even a closed one). `huddle areas list` prints «No areas yet. Define them with the skill /huddle-areas, or create one:
   huddle areas set <title> --remaining N», plus a line «No area: N open, M closed» if Issues exist. `huddle areas check`
   says «Check-up: nothing to fix.» or lists only Issues with no area.
2. [ ] **Session:** **The skill proposes and waits.** Run `/huddle-areas`. It reads the README, `CLAUDE.md` and the Issues, and proposes
   areas (any number) with a reason for each, and then **waits for the OK**: until you answer, `huddle areas list` still
   shows no areas and no milestone exists on the platform. Answer «only **Core** and **Docs**», and it runs
   `huddle areas set ... --dry-run` first and shows it before the real call.
3. [ ] **Session:** **Set creates an area.** `huddle areas set "Core" --remaining 3 --description "The engine"` prints
   «Will create milestone «Core»» with the description lines `The engine` and `Huddle remaining: 3`, then «Done.». The
   milestone exists on the platform with that description.
4. [ ] **Session:** **Set reuses it.** Run `huddle areas set "core" --remaining 4` (another case of the title): it prints «Will update
   milestone «Core»» and `remaining: 3 → 4`, and the platform still has **no second milestone**. Then edit the milestone
   description by hand to add a line `Notes: keep me` and run `huddle areas set "Core" --remaining 5`: the rest of its
   description (`The engine`, `Notes: keep me`) is kept, and only the `Huddle remaining` line changes. Run it once more
   with the same number: «Nothing to change.»
5. [ ] **Session:** **Dry run changes nothing.** `huddle areas set "Docs" --remaining 2 --dry-run` prints «Would create milestone «Docs»»
   and «Dry run: nothing was changed.»; no milestone «Docs» exists afterwards. The same for
   `huddle areas assign <issue> "Core" --dry-run`: the Issue keeps its area. Then create Docs for real
   (`huddle areas set "Docs" --remaining 2`).
6. [ ] **Session:** **Assign an open and a closed Issue.** Take an **open** Issue **O2** and a **closed** Issue **C2** (the merged one of
   section 7 will do), both with no area. `huddle areas assign <O2> "Core"` prints «Will put Issue #<O2> in area «Core»
   (now: no area).» and «Done.»; the same for `<C2>` with «Docs». On the platform each Issue shows its milestone. Repeating
   the command says «already in area … Nothing to change.»
7. [ ] **Session:** **A closed area.** Close the milestone **Docs** on the platform (GitHub: Milestones → Close; GitLab: Close milestone).
   `huddle areas list` shows it as «Docs (closed)». Then `huddle areas assign <O2> "Docs"` works on the **closed** area
   too: the Issue is in Docs, and the milestone **stays closed**. `huddle areas set "Docs" --remaining 3` (not 2, which
   Docs already says since step 5, and which would only print «Nothing to change») also keeps it closed and says so
   («the milestone is closed and stays closed»). Reopen it afterwards if you need it.
8. [ ] **Session:** **None takes an Issue out.** `huddle areas assign <O2> none` prints «Will take Issue #<O2> out of area «Docs»» and
   «Done.»; the Issue has no milestone on the platform.
9. [ ] **Session:** **Check finds the gaps.** Create an open Issue **Z** with no area, and a milestone **Bare** by hand with a description
   that has **no «Huddle remaining» line**. `huddle areas check` lists **Z** under the Issues with no area, and **Bare** as
   «No «Huddle remaining» line». `huddle areas check --json` has `noArea` with Z and `missingEstimate` with Bare. Fix it
   with `huddle areas set "Bare" --remaining 1` and `huddle areas assign <Z> "Bare"`: `check` is then clean for them.
10. [ ] **Session:** **Progress reflects the changes.** `huddle progress` shows the areas Core, Docs and Bare with the Issues and the
    `remaining` you set, and the percentages follow the formula of section 9. Run `huddle labels` (GitLab: Play the
    schedule): the «Huddle progress» Issue is rewritten once with the same numbers.
11. [ ] **Session:** **The doctor line for a missing CLI.** Make `gh` (GitHub) or `glab` (GitLab) invisible to the terminal: rename the
    executable, or start a terminal whose PATH does not include its folder (on Windows, `where gh` finds nothing). Run
    `huddle doctor`: the `login` line says «gh is not installed or not on the PATH of this terminal» («glab …» on GitLab)
    and gives the install command (`winget install --id GitHub.cli` / `GLab.GLab` on Windows, `brew install gh` / `glab` on
    Mac, the official page on Linux), and on Windows says to open a new terminal. It does **not** say «not logged in».
    Put the CLI back, log out (`gh auth logout` / `glab auth logout`) and run `huddle doctor` again: now it says «is not
    logged in» with `gh auth login` / `glab auth login`. Log in again afterwards.

## 12. Clean up

1. [ ] **Session:** Close the extra Issues and milestones, and remove the worktrees and branches the test created.
2. [ ] **Session:** Remove the second account from the sandbox (GitHub: `gh api -X DELETE repos/<project>/collaborators/<S>`;
   GitLab: the Members API of the sandbox project).
3. [ ] **🙋 Only you:** **GitLab only:** revoke the sandbox access token if you will not run the test again soon.
   1. Open the sandbox project on gitlab.com in your browser. In the left menu click **Settings**, then **Access tokens**.
   2. Find the token called:
      ```text
      huddle
      ```
   3. Click **Revoke** next to it and confirm.

   You should see: the token gone from the list of active tokens.
   If you see something else: if there is no **Revoke** button, you are not a Maintainer: tell the session.

## Results

Results of the run of 2026-11-06 (Huddle `main` with H12, H14 and H15; Coach SrProfessional; GitHub sandbox
`SrProfessional/huddle-sandbox-2`, GitLab sandbox `SrProfessional/huddle-sandbox` on gitlab.com). For the next release,
run the checklist again and replace the table, with the date, the Huddle commit and anything unexpected. Copy the table
into the PR description.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| 1. Setup | ✔ | ✔ | Install by terminal (`claude plugin …`). Setup writes `.claude/settings.json`. GitHub: «7 labels created.». GitLab: the MR pipeline skips green without the protected token, and the schedule on `main` runs labels. The snippet does not offer the plugin (documented in H14): each Player installs once. |
| 2. Issue with a dependency | ✔ | ✔ | A assigned, B blocked |
| 3. Start | ✔ | ✔ | B refused, A started in its own worktree |
| 4. PR / MR | ✔ | ✔ | `Closes #A`, in progress → in review |
| 5. Review request taken | ✔ (5.5 not testable) | ✔ | GitLab: the request is left **only on the MR** and is pending, taken 👀, then cleared. 5.5 needs a second account. |
| 6. Hook on reopen | ✔ CLI / VS Code panel: no visible line | ✔ CLI | The visible line shows in the CLI before typing; the VS Code panel shows nothing until the first message, then Claude asks. Offline: silent in 0.5 s. GitLab: silent when `glab` is not on PATH. |
| 7. Merge | ✔ | ✔ | Merge commit, branch kept, Issue closed |
| 8. Dependency unblocks | ✔ | ✔ | Control D closed with the normal «Close issue»: C stays blocked |
| 12. Clean up | after the release | after the release | |

Found and fixed during the test: H12 (#25), H14 (#29), H15 (#32).

### Results 0.2.0

Run of: 2026-11-08, Huddle commit f55c1f2 (branch h21-release-030), AI Manager SrProfessional through the AI Manager's Claude Code session, sandboxes github.com/SrProfessional/huddle-sandbox and huddle-sandbox-2, gitlab.com/SrProfessional/huddle-sandbox and huddle-sandbox-2 (created for section 11); no second account. Fill it in for the parts added in 0.2.0, and copy it
into the PR description next to the table above.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| 5.5 and 5.6 Comment by another account | not run | not run | needs a second account (🙋 the AI Manager) |
| 9. Progress | ✔ | ✔ | Re-run 2026-11-09 with Issue #52 merged: a second «Huddle progress» Issue made by hand (#19) was closed by the next `huddle labels` as «Duplicate of #15». First run, GitHub ✘ step 6: two «Huddle progress» Issues (#15 by the Actions job, #16 by a local `huddle labels` 12 s later: the open-Issue list comes from GitHub search, which lags). Steps 3–5, 7, 9, 10, 12 ✔ on both (16 %, 12 %, 20 %, «Estimate missing for: Beta»). GitLab: the third `huddle labels` in a few minutes failed with HTTP 429 (no retry). Step 8 not run (needs a new session window, 🙋). Step 11 not testable. |
| 10. Team members | ✔ (partial) | ✔ (partial) | Steps 1, 2, 3, 7, 8 ✔ with a login that is not a collaborator (`octocat`, `gitlab-bot`). Steps 4–6 and 9 not run: they need the second account to accept an invitation (🙋). |
| 12. Clean up | not run | not run | the sandboxes are kept for the next run |

### Results 0.3.0

Run of: 2026-11-08, Huddle commit f55c1f2 (branch h21-release-030), AI Manager SrProfessional through the AI Manager's Claude Code session, sandboxes github.com/SrProfessional/huddle-sandbox and huddle-sandbox-2, gitlab.com/SrProfessional/huddle-sandbox and huddle-sandbox-2 (created for section 11); no second account. Fill it in for the parts added in 0.3.0, and copy it into the PR
description next to the tables above.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| 11. Areas: list, skill, set, reuse, dry run | ✔ | ✔ | Steps 1, 3, 4, 5 ✔. Step 2 (the skill) not run: needs a session with the plugin at 0.3.0 installed (🙋). |
| 11. Areas: assign (open, closed, closed area, none), check, progress | ✔ | ✔ | Re-run 2026-11-09 with Issue #52 merged: on GitLab the closed Docs was reopened, the Issue assigned and Docs closed again, and the Issue is in Docs. First run, GitLab ✘ step 7: `huddle areas assign <issue> "Docs"` on a **closed** milestone prints «Done.» but the Issue keeps its old milestone (checked twice). Steps 6, 8, 9, 10 ✔ on both. Note: `check` lists a milestone with no estimate line both as «No «Huddle remaining» line» and «No Issue and remaining 0». |
| 11. Areas: `huddle doctor` with `gh` / `glab` off the PATH | ✔ | ✔ | Off the PATH → «not installed or not on the PATH» with the winget command and the PATH reload; an invalid token for one command → «is not logged in» (the real login was not logged out). |
| 12. Clean up | not run | not run | the sandboxes are kept for the next run |

### Results 1.0.18

Preparation for the changes since v1.0.17 (see the `## [1.0.18]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.18`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The method's document, its diagram and its links from the README (#603) | | | |
| The cloud checks read before the word to merge a release (#599) | | | |
| Huddle's tests on macOS, Linux and Windows (#599) | | | |

### Results 1.0.17

Preparation for the changes since v1.0.16 (see the `## [1.0.17]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.17`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The subagent limit, its question and the tools' own cap (#568, #569, #571, #572) | | | |
| The disk and slow-computer warning (#570) | | | |
| Packages and folders reused, finished folders given back (#566, #574, #576, #577, #586) | | | |
| The trusted test record (#560, #562, #564) | | | |
| The install prompt, the published `install.md` and the Codex hook line (#567, #573, #579) | | | |
| A `gh` or `glab` that ends early (#592) | | | |
| The website's first section (#594) | | | |

### Results 1.0.16

Preparation for the changes since v1.0.15 (see the `## [1.0.16]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.16`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The watch wakes for the person's steps (#537) | | | |
| «waits for you», also with the label missing (#538, #553) | | | |
| Hidden drafts (#539, #544) | | | |
| Unstick and dashboard with «waits for you» (#542, #546, #549, #551) | | | |

### Results 1.0.15

Preparation for the changes since v1.0.14 (see the `## [1.0.15]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.15`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Decision timeout (#528, #529) | | | |
| Lock files (#524) | | | |
| Resume in the main checkout (#525) | | | |

### Results 1.0.14

Preparation for the changes since v1.0.13 (see the `## [1.0.14]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.14`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Resume of work with no commit (#514) | | | |
| Unstick and paused Issues (#515, #517) | | | |
| Watch locks (#513) | | | |

### Results 1.0.13

Preparation for the changes since v1.0.12 (see the `## [1.0.13]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.13`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| One Player watch per harness (#502) | | | |
| A required model comes with a required harness (#504) | | | |
| Routing between the two Player watches (#505, #508) | | | |

### Results 1.0.12

Preparation for the changes since v1.0.11 (see the `## [1.0.12]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.12`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Harness labels, templates and the play stop (#484, #485, #486) | | | |
| Unreadable requirement lines (#488, #494) | | | |
| Model and harness checks on resumed Issues (#491) | | | |

### Results 1.0.11

Preparation for the changes since v1.0.10 (see the `## [1.0.11]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.11`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Planner role and `huddle assign` (#464, #465) | | | |
| Model labels, templates and the play stop (#466, #467, #468) | | | |
| `huddle unstick` diagnosis, fixes and assignee fix (#470, #471, #478) | | | |

### Results 1.0.10

Preparation for the changes since v1.0.9 (see the `## [1.0.10]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.10`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Automatic resume after the usage limit resets (#453) | | | |
| The status line feeds the reset time (#455) | | | |
| The status line offer is asked once per machine (#457) | | | |
| The status line survives plugin updates (#459) | | | |

### Results 1.0.9

Preparation for the changes since v1.0.8 (see the `## [1.0.9]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.9`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The Codex watch lets go of closed chats and old versions, and tells a stale session to reload (#438/#445) | | | |
| The Coach asks waiting decisions and steps in every turn (#437/#440) | | | |
| `assign_areas`: the watch assigns only the chosen areas (#436/#443) | | | |
| CHANGELOG union merge (#448) | | | |

### Results 1.0.8

Preparation for the changes since v1.0.7 (see the `## [1.0.8]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.8`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The queue's «why» in `/huddle-pending` (#424, #427, #431) | | | |

### Results 1.0.7

Preparation for the changes since v1.0.6 (see the `## [1.0.7]` section of `CHANGELOG.md`). Not run yet: the Coach fills this block
after the smoke test above and before tagging `v1.0.7`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Pending decisions and steps on demand (`/huddle-pending`, #356, #399) | | | |
| Paused Issues on the board and after a pause (#381, #400) | | | |
| Codex watch, wake and parallel work (#402, #404, #410, #415, #417) | | | |
| Codex cleanup of worktrees and Huddle temporary folders (#401) | | | |
| Stalled turns, Coach answers and selectors (#366, #367, #383, #391, #403) | | | |
| Player queue handoff and capacity 8 (#385, #411) | | | |

### Results 1.0.6

Preparation for the changes since v1.0.5. The Coach marked the eleven Issues tested in staging, as recorded in
[production PR #355](https://github.com/SrProfessional/Huddle/pull/355) and
[production PR #358](https://github.com/SrProfessional/Huddle/pull/358). Claude Code
installed 1.0.6 from the local candidate marketplace in an isolated configuration. The installed CLI passed
`doctor` after refreshing an older private GitHub sandbox and setting up a fresh private GitLab sandbox.
The Coach published [Huddle v1.0.6](https://github.com/SrProfessional/Huddle/releases/tag/v1.0.6) on
2026-11-27 from commit `f4bf1ab6` ([production PR #378](https://github.com/SrProfessional/Huddle/pull/378)).
The release commit passed 2,121 automated tests and all six CI checks. Live checks covered the Codex Desktop
role and guided-step selectors, the Claude Code startup review notice, and GitHub and GitLab sandbox workflows.
The Coach accepted partial live smoke coverage. The live addition and removal of a second team member and the
review-author check with another identity were omitted. The 44 focused automated team and review checks passed.

After publishing, a fresh Claude Code configuration installed 1.0.6 from the GitHub marketplace. All 69 installed files
checked matched the published commit, and `huddle doctor` confirmed version 1.0.6 in the GitHub sandbox.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Allowed paths with spaces and PR/MR linkage (#333, #334) | linkage verified live | linkage verified live | Spaced paths were covered by fixtures. On both sandboxes, `queue` and `doctor` reported a review using `Refs`; `Closes` moved it into review, `land` closed its Issue, and the dependent became ready. |
| Outstanding decisions and guided steps (#335, #338, #340, #344, #345) | guided CLI verified live | guided CLI verified live | A two-step dry run posted nothing. The posted list appeared in the queue with its recorded ask; closing the first step moved to the second, and closing the second resumed the Issue. A fresh Codex Desktop chat showed the native four-option guided-step selector. [Sandbox evidence](https://github.com/SrProfessional/huddle-staging-test/issues/17). |
| Editor reservation, checkout return, and diagnostics (#339, #351) | live Windows Unity handoff | covered by tests | Unity 6.3 LTS imported the marker on the Issue branch and again after returning to staging in the same editor process. Huddle refused an early return while the step was open and released the reservation after verifying the clean, up-to-date staging checkout. [Sandbox evidence](https://github.com/SrProfessional/huddle-staging-test/issues/14#issuecomment-7182508368). |
| Per-session Coach, Player, and Both choices (#349) | covered by tests | CLI verified live | Separate Codex-context CLI processes used the real GitLab login: an unselected session was blocked, Player kept the Coach watch idle, and Both got detached watch guidance. A fresh Codex Desktop chat using the 1.0.6 candidate displayed the native role selector and recorded Coach. [Sandbox evidence](https://github.com/SrProfessional/huddle-staging-test/issues/17). |
| Proactive follow-through and pending questions (#356) | covered by tests | covered by tests | The Coach answered through the live Codex selector after waiting. Recovery after restarting a client was checked in the written instructions, not by interrupting that chat. |
| Codex Player watch (#361) | staging fixtures passed | staging fixtures passed | Staging passed 25 focused tests with fixtures and all 2,115 tests. The focused tests checked an empty queue after the last Issue and an accepted notification that did not resume the chat. Live Codex verification remains pending. |

### Results 1.0.5

Run of: 2026-11-24, Huddle `staging` with Issues #325, #326 and #329 merged, by the Coach's Claude Code session, Issue by Issue with the Coach (`/huddle-test`'s steps, followed by hand). Only the new parts were checked; the 1.0.4 and older tables below still hold for the rest. Context: on a real project a Player session still ran the 0.9.5 plugin after the repo's `huddle.json` was updated to 1.0.3, and every command of that session failed with `huddle.json: "language" is not allowed`.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| A `huddle.json` written by a newer Huddle warns an older one instead of breaking it (#325) | covered by tests | covered by tests | 24 new tests, both fakes. Strictness for typos kept (equal, older, missing or odd `setup_version` still fail with the old text); newer is a real version comparison (1.0.10 over 1.0.9). The warning goes to stderr, never into `--json` or the hook. `huddle doctor` names both versions and what to refresh. Passed by evidence. Sessions already running 0.9.5 are not fixed: it helps from this version on. |
| An unclosed fence hides only up to the next `## ` heading, a four-backtick fence closes on four (#326) | covered by tests | covered by tests | 10 new tests. The old and the new reader gave identical results on 100 real Issue bodies in LF and CRLF (200 variants). Known limit: an unclosed fence before «Depends on» pairs with a later fence (the Prompt block) when there is one. Passed by evidence. |
| The cross-login wait text says «circle» only for a real two-way case (#329) | covered by tests | covered by tests | Words only, shown on 7 scenarios and 300 random inputs: the decisions, the order, the points and the `--json` shape are identical, only 14 phrases changed. With the labels `huddle next` reads today, the circle wording cannot appear (kept for a later detection). Passed by evidence. |

### Results 1.0.4

Run of: 2026-11-24, Huddle `staging` with Issues #312, #313, #315, #318 and #321 merged, by the Coach's Claude Code session, Issue by Issue with the Coach (`/huddle-test`'s steps, followed by hand). Only the new parts were checked; the 1.0.3 and older tables below still hold for the rest. Context: a Unity project with several Players showed Issues that shared files and none of them `blocked`, because the board only blocked for a file held by ACTIVE work of the SAME login.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `huddle conflicts` and `--apply`: planned file conflicts, the order written in «Depends on» (#312) | covered by tests | covered by tests | Run live on `staging` in this repo (no conflicts to show: one open Issue). 24 tests, both fakes. Passed by evidence: to be seen with real overlapping Issues in the project that asked for it. |
| `--order`, `None` is not a file, CHANGELOG-only docs, a fenced «Depends on» (#315) | covered by tests | covered by tests | The real case (#91 first although #84 and #85 have lower numbers) is a test. Passed by evidence. `None` is fixed only inside `huddle conflicts`; the scheduler's reader is a follow-up (#318). |
| An active Issue holds its files against every Player (#313) | covered by tests | covered by tests | 20 tests with two logins; 3000 random single-login fixtures gave identical results before and after. Passed by evidence. |
| The shared readers skip `None` and fenced sections, and cross-login circles settle (#318) | covered by tests | covered by tests | 14 new tests, both fakes with two logins. `suggestEffort`, `dependsOn` and `allowedFilesOf` gave identical results on the 60 real Issue bodies of this repo; 3000 random single-login fixtures and 2000 pairs of two logins checked. An unclosed fence still hides the rest of that Issue body (a malformed body; left as is). Passed by evidence. |
| Every decision for the person is asked as a multiple choice with «Other» (#321) | covered by tests | covered by tests | 21 tests read the five skills (`huddle-decide`, `huddle-watch`, `huddle-review`, `huddle-release`, `huddle-test`) and design §19. In Codex it uses `request_user_input` only when the session has it, else a numbered list. Passed by evidence: to be seen when a Player leaves a decision waiting. |

### Results 1.0.3

Run of: 2026-11-23, Huddle `staging` with Issues #298, #300, #302, #303, #304 and #308 merged, by the Coach's Claude Code session, Issue by Issue with the Coach (`/huddle-test`'s steps, followed by hand). Only the new parts were checked; the 1.0.2 and older tables below still hold for the rest. Context: the 1.0.2 fixes were seen working on a real project (SocialCortex: `used` fell from 8 to 0, three PRs merged with failures that master already had); the Issues below came from what that project still showed.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| A stop for a dependency writes it in «Depends on» (#298) | covered by tests | covered by tests | 6 tests read the play skill, the parallel guide, design §18 and §24. Passed by evidence: to be seen the next time a real Player stops for a dependency. |
| An explicit pause frees the files (#300) | covered by tests | covered by tests | Both fakes; a parked Issue with commits still holds. Passed by evidence. |
| The flow says why nothing moves, and names circles (#302) | covered by tests | covered by tests | 18 new tests; no network call in `status`. Passed by evidence. |
| An Issue that waits only for a file uses no capacity (#303) | covered by tests | covered by tests | The review looked for a double booking and found none. Passed by evidence. |
| After closing the chat or the computer, a new watch and play resume (#304) | covered by tests | covered by tests | 31 new tests with a fake clock and process table. **Not run with a real restart:** passed by evidence, to be seen on the Mac. |
| Uncommitted edits count as activity, a new interruption wakes the watch (#308) | covered by tests | covered by tests | 8 new tests. Passed by evidence. |

### Results 1.0.2

Run of: 2026-11-22, Huddle `staging` with Issues #290, #291 and #294 merged, by the Coach's Claude Code session, Issue by Issue with the Coach (`/huddle-test`'s steps, followed by hand). Only the new parts were checked; the 1.0.1 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| A red base branch does not stall reviews (#290) | covered by tests | covered by tests | 6 tests read the review and watch skills and design §19; the review skill was read on `staging`. Passed by evidence: a real review meeting a red base is to be seen in the project where it happened. |
| Pause an Issue, and parked work uses no capacity (#291) | covered by tests | covered by tests | 43 tests of the three areas, both fakes; `huddle pause` is registered. **Not run on a real paused Issue:** passed by evidence. |
| The `blocked` label follows the pause rules (#294) | covered by tests | covered by tests | 14 tests, `huddle labels` end to end on both fakes. Passed by evidence, together with #291. |

### Results 1.0.1

Run of: 2026-11-22, Huddle `staging` with Issues #281, #283 and #285 merged, by the Coach's Claude Code session, Issue by Issue with the Coach (`/huddle-test`'s steps, followed by hand). Only the new parts were checked; the 1.0.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Closed Issues leave no wait warnings (#281) | ✔ | covered by tests | Checked live in this repo: `huddle doctor` and `huddle status` no longer warn about waits of closed Issues. |
| The `huddle machine` command in the docs (#285) | ✔ | n/a | Checked by reading the docs; the command is registered and documented. |
| Machines of one login apart (#283) | covered by tests | covered by tests | 18 tests on both fakes; `huddle machine` run live on one machine. **Not run on two real machines:** passed by evidence, to be seen when the Coach uses two machines. |

### Results 1.0.0

Run of: 2026-11-21, Huddle `staging` with 39 Issues merged since 0.9.5, by the Coach's Claude Code session, Issue by Issue with the Coach (the guided test of #269, done by hand before the skill shipped). Only what is new was checked; the 0.9.5 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The dashboard: API cost only, Claude and Codex prices, tokens per Issue, zero-token rows, the cost audit (#232, #259, #262, #264, #265, #266, #272, #276) | ✔ | covered by tests | Opened from `staging` in a browser by the Coach. All history: Claude Code $315.03 equals Opus $206.28 + Sonnet $95.16 + Fable $13.59, and with Codex $75.74 the person total is $390.77. The cost per Issue has data. One early run showed $24.04 for Claude Code; it could not be reproduced and the later figures match the hand sums of #276. |
| The website: dark style, tabs in «Get started», Codex and Mac guides (#234, #273, #227, #246) | ✔ | n/a | Served from a local web server: opened as a plain file, the module script does not load and the folder links list their files. The tabs follow the Coach's reference. |
| Parallel play and the board: no taken request offered, the capacity limit, `blocked` for shared files, the watch every 2 minutes (#239, #240, #250, #243) | covered by tests and seen live | covered by tests | Seen in this session: the board showed `blocked` only with the `staging` code; the 0.9.5 plugin does not have the rule. |
| Comments from a file (#241) | ✔ | covered by tests | A test comment with line breaks and backslashes kept both on GitHub. |
| Reviews: the full suite once, merge for what does not block (#244, #252) | text only | text only | Checked as rules in the skills; not run live. |
| Codex: language, update steps, the Player's watch, taking over a watch, the base skills (#221, #225, #248, #222, #235) | covered by tests | n/a | Not run live in Codex on `staging`: the Codex on this machine has 0.9.5. To check after the release. |
| The guided test (#269) | ✔ | covered by tests | Followed by hand, as written in the skill. |

### Results 0.9.5

Run of: 2026-11-17, Huddle `staging` with Issue #195 merged, by the Coach's Claude Code session. Only the new parts were checked; the 0.9.4 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Reviews cost less: the merge state with no tokens, the watch's own update request, the base merged before review, delta reviews (#195) | ✔ | covered by tests | Found on a real project: 19 PRs in review and the Coach's account at its usage limit twice, from PRs reviewed again after falling behind the base. `reviewMerge`, the queue's `merge` field and the watch's request (once per head, also after a restart) are tested on both fakes; live in this repo, `huddle queue --json` ran and `reviewMerge` read real PRs through `gh` (merged PRs read `unknown`, as GitHub gives no mergeable state for them). |

### Results 0.9.4

Run of: 2026-11-16, Huddle `staging` with Issues #189 and #191 merged, by the Coach's Claude Code session. Only the new parts were checked; the 0.9.3 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The Coach's session decides and keeps going; Coach and Player everywhere (#189) | ✔ | covered by tests | Found on a real project: the Coach's session waited about two hours on three technical questions with an obvious answer. The rule is text in the `CLAUDE.md` block and the skills, tested as text. On a copy of that project's `CLAUDE.md`, `huddle update --dry-run` noted the 17 lines that still say the old names outside the block. |
| The watch comes on time, and a failing round shows (#191) | ✔ | covered by tests | Found on a real project: four PRs ready between 19:50 and 19:54 UTC, the watch's last round at 19:48 and the next one due near 19:58. The round timing and the error heartbeat are tested with a fake clock; live in this repo, `huddle status` read a running watch from another command («on, last check 9 seconds ago»). |

### Results 0.9.3

Run of: 2026-11-15, Huddle `staging` with Issue #185 merged, by the Coach's Claude Code session. Only the new part was checked; the 0.9.2 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| One repo, one id on the machine, whatever the case of its path (#185) | ✔ | covered by tests | Found right after 0.9.2 on this machine: «always» set from `D:\GitHub\huddle` was not seen from `d:\GitHub\huddle`. With the fix, the mark left under the older id is read from either form; both forms give one id (tested). Local files only. |

### Results 0.9.2

Run of: 2026-11-15, Huddle `staging` with Issues #179 and #181 merged, by the Coach's Claude Code session. Only the new parts were checked; the 0.9.1 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Huddle on a branch with no `huddle.json` (#179) | ✔ | covered by tests | On a worktree of this repo at a commit before `huddle.json` existed: `doctor` said «read from origin/main (this branch has none)», `update --check` changed nothing and said how to bring the file, `queue` printed the note on stderr, and the hook said the branch has no Huddle block in `CLAUDE.md`. The run also found that a worktree inside the main checkout took the main checkout's file: fixed (the search stops at the git top-level) and tested. Git only; the platform plays no part. |
| `huddle status` and the heartbeats (#181) | ✔ | covered by tests | In this repo: `status` said «watch: off», then «on, last check 19 seconds ago» from another command while a `queue --wait` ran, then «off» after `--wait-off`. The Players' waits: covered by tests. Local files only. |

### Results 0.9.1

Run of: 2026-11-15, Huddle `staging` with Issue #175 merged, by the Coach's Claude Code session. Only the new part was checked; the 0.9.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Standing orders of the Coach: a reviewed Issue PR/MR is merged without asking (#175) | ✔ | covered by tests | Found on a new repo with a staging branch: after its first Issue the session said «if you say merge…» and waited. The fix is text in the `CLAUDE.md` block and the play and review skills, tested as text; this release's own review of #175 merged into staging without asking under the new order. The platform plays no part. |

### Results 0.9.0

Run of: 2026-11-15, Huddle `staging` with Issues #157, #160, #162, #164, #165, #166 and #171 merged (commit 7a0f262), by the Coach's Claude Code session. Only the new parts were checked; the 0.8.5 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The watch waits in the background with no Claude tokens (#157) | ✔ | covered by tests | On a real project: `queue --wait 120` with nothing seen woke in 9 s with the two PRs waiting; with everything seen, `queue --wait-off` ended it with `{"stopped":true}` right after its labels pass. Found in staging and fixed: the labels pass (4m46s there) ran before the queue (15 s). |
| `/huddle-watch always` (#160) | ✔ | covered by tests | `queue --always` left the mark for this repo; `huddle hook` then printed «the watch starts now, as you asked» and told Claude to start it. A Player's login and no mark: covered by tests. |
| Coach and Player (#166) | ✔ | covered by tests | This repo, still with `ai_manager` in `huddle.json`, loads as before. On a real project a labels dry run printed `changes requested from AI Manager → changes requested from Coach (dry run)`. |
| Effort (#162) | ✔ | covered by tests | `huddle effort --suggest` on three real Issues gave 2 (5 files and a migration), 1 (3 files) and 2 (9 files); `huddle effort <n>` reads the section or says the default. |
| A Player works on several Issues at once (#164) | ✔ | covered by tests | `huddle next` on a real project, read-only: capacity 5, 4 points in use, three Issues wait for room and one because it shares `services/panel-api/src/routes/` with an Issue in progress. The subagents themselves: checked against the Claude Code docs, not run live. |
| The watch reviews several PRs at once (#165) | ✔ | covered by tests | `queue --json` on a real project listed two reviews with effort 2 each. Parallel reviews with real subagents: covered by tests and the docs check, not run live. |
| The website and the PDFs (#171) | ✔ | ✔ | The three pages rendered at 1280 and 375 px with no sideways scroll; both PDFs rebuilt. The live site changes when this release is merged into `main`. |

### Results 0.8.5

Run of: 2026-11-15, Huddle `staging` with Issues #151 and #153 merged (commit d15a320), by the AI Manager's Claude Code session. Only the new parts were checked; the 0.8.4 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `--started` and `--needs-decision` set the label and recompute in one run (#153) | ✔ | covered by tests | Found live on a real project: an Issue had `in progress` and `assigned` at once (a session added the label and had not run the labels yet). `huddle labels --issue <n> --started --dry-run` from staging printed `#<n> − assigned` and changed nothing; the released `labels --issue <n>` then fixed it. The Issue's history showed the cause: `in progress` at 16:46, `assigned` removed at 16:52, and `needs decision` added with no labels run after it. |
| The developer's session waits for the answer to a decision (#151) | covered by tests | covered by tests | Skill text, tested as text. `huddle wait` ending on the AI Manager's answer to a decision is pinned by a CLI test on canned answers. |

### Results 0.8.4

Run of: 2026-11-15, Huddle `staging` with Issue #147 merged (commit f0b0046), by the AI Manager's Claude Code session. Only the new parts were checked; the 0.8.3 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Update no longer repeats the first-install notes (#147) | ✔ | covered by tests | A copy of a real project's Huddle files at setup 0.5.1 (its `huddle.json`, `CLAUDE.md`, `.github` and `.claude`), updated with `huddle update --dry-run`: 0.8.3 listed «Run huddle labels once» and «Send every developer both install routes»; staging listed neither and kept the other notes. On that project `huddle labels --dry-run` would create 0 labels, so nothing was missing. |
| Setup stops for a developer on a project already set up, and checks the remote first (#147) | covered by tests | covered by tests | Skill text, tested as text. `git show origin/HEAD:huddle.json` read the real project's file and its `ai_manager` from the remote. A developer's login was not available for a live run. |
| The AI Manager's `/huddle-update` merges its own PR (#147) | covered by tests | covered by tests | Skill text, tested as text. |

### Results 0.8.3

Run of: 2026-11-15, Huddle `staging` with Issue #143 merged (commit a8ff2ac), by the AI Manager's Claude Code session. Only the new part was checked; the 0.8.2 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| The update notice and `huddle doctor` name the install scope (#143) | ✔ | covered by tests | Run from staging against this machine's real `installed_plugins.json`, with a faked newer release and an in-memory cache: the Huddle repo (installed for the user) got `--scope user`, `D:/GitHub/N8N-Automation` (its own project install) got `--scope project inside this project`. The platform plays no part. |

### Results 0.8.2

Run of: 2026-11-15, Huddle `staging` with Issues #136 and #138 merged (commit a11028b), by the AI Manager's Claude Code session. Only the new parts were checked; the 0.8.1 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `/huddle-update` always gets the newest Huddle (#136) | ✔ | covered by tests | Run on this machine with the real release cache in the incident's state (`latest: 0.7.0`, read 7 hours earlier, installed 0.8.1): `huddle notice` from the installed 0.8.1 left the cache at 0.7.0; from staging it looked GitHub up again and wrote 0.8.1. `huddle doctor` from staging looked up fresh. `claude plugin list --json` gave one `huddle@huddle` entry per scope, with `scope` and `projectPath`, as the skill reads them. The release lookup is the same on GitLab. |
| The AI Manager's session start says what waits (#138) | ✔ | covered by tests | `huddle hook` from staging, run as the AI Manager on a real project with one PR waiting, printed «Huddle: 1 thing waits for the AI Manager: a PR to review #424…», the same item as `huddle queue`, and its context says to act on nothing until asked. Developer, offline and GitLab (`MRs`, `!`) are covered by tests. |
| What waiting costs, in the guides, the PDFs and the website (#138) | ✔ | ✔ | The three site pages rendered from the branch at 1280 px and 375 px: no sideways scroll; the home «roles» card read by screenshot. Both PDFs rebuilt (guide 15 → 16 pages, first day 7). The live site changes when this release is merged into `main`. |

### Results 0.8.1

Run of: 2026-11-14, Huddle `staging` with Issues #130 and #132 merged (commit cc54e7f), by the AI Manager's Claude Code session. Only the new parts were checked; the 0.8.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Setup and update no longer ask `labels_job` (#130) | ✔ | ✔ | Run with the staging code on throwaway local repos (setup and update read and write only files). A fresh setup wrote no labels job file on GitHub, and no job file and no `.gitlab-ci.yml` on GitLab, and no `labels_job` key. A 0.7.0 repo with the old every-event file was asked only `staging-branch`; the note named the file to delete and pointed to `huddle.json`; `--answer labels_job=hourly` was refused as not a pending question. The setup and update skills name no labels job question. A hand-written `hourly`/`events`: covered by tests. |
| The README, the guides, the PDFs and the website (#132) | ✔ | ✔ | The three site pages rendered from staging at 1280 px and 375 px: no sideways scroll; the «Staging» section, the setup steps, the rule and the GitLab answer read right. Both PDFs rebuilt and read by eye. The live site changes when this release is merged into `main`. |

### Results 0.8.0

Run of: 2026-11-14, Huddle `main` with Issues #107 to #125 merged (commit 3030bfe), by the AI Manager's Claude Code session, on two throwaway projects with a `staging` branch: one on GitHub and one on GitLab (gitlab.com). Only the new parts were checked; the 0.7.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| A PR/MR into staging: the link, `in review`, the queue (#111) | ✔ | ✔ | Real platforms. A PR/MR into staging has no link of its own (GitHub `closingIssuesReferences` empty; GitLab `closed_by` and `closes_issues` empty) and the Issue stays open after the merge; Huddle reads GitHub's cross-reference event and GitLab's `related_merge_requests`. The Issue got `in review` and showed in `huddle queue`. |
| `huddle land`, dependents unblocked, `huddle clean` base (#114) | ✔ | ✔ | `land --check`, `land` (closed the Issue), `land` again («was already closed»); the Issue that depended on it went from `blocked` to assigned. `huddle clean` against staging: covered by tests. |
| `huddle tested`, `huddle release`, `release open`, the release PR/MR (#115) | ✔ | ✔ | `release open` refused the untested Issue, passed after `huddle tested`, opened the PR/MR from staging into `main` with plain `#N`; after merging it, `huddle release` said nothing is left. A commit straight to `main` gave the `default-ahead` warning. `--untested --reason`, the `testers` list and the stray-commits warning: covered by tests. |
| The progress Issue with a staging branch (#119) | ✔ | covered by tests | Found in this run: the milestone query was over GitHub's 500,000-node limit; fixed, and re-run on the real project with a milestone: the progress Issue was created and counted the Issue landed through staging as merged. |
| `/huddle-release` (the skill) (#115) | covered by tests | covered by tests | Tested as text. Not run in a session: it needs the plugin at 0.8.0. |
| `huddle labels --issue <n>` (#113) | ✔ | covered by tests | Run on the real project for a closed Issue: no change left to make, exit 0. The cases with changes: covered by tests. |
| The sessions run `labels --issue` at each step; the watch runs `labels` first (#120) | covered by tests | covered by tests | The skills are tested as text. Not run in a session. |
| The board repairs itself on session start, `--no-assign` (#125) | ✔ | covered by tests | Real GitHub, Windows: a wrong label was put on an Issue by hand, `huddle hook` was run, and within seconds the label was right; the next hook said «Huddle corrected 1 label(s): something changed outside a session.». Not run on macOS, Linux or GitLab. |
| `labels_job`: `sessions` by default, `hourly`, `events` (#121, #125) | covered by tests | covered by tests | The `hourly` files were rendered and read by eye (GitHub: schedule and manual run only; GitLab: `schedule` and `web` rules). No cloud run: the test account had no Actions minutes left. |
| `/huddle-watch` checks at once when turned on (#107) | covered by tests | covered by tests | The skill is tested as text. Not run live with a PR waiting. |
| `staging_branch` asked by setup and update (#109) | covered by tests | covered by tests | `huddle doctor` showed «staging: branch staging exists on the remote» on both real projects. |

### Results 0.7.0

Run of: 2026-11-12, Huddle `main` with Issue #104 merged (commit 6ab7530), by the AI Manager's Claude Code session and the AI Manager by hand. Only the new part was checked; the 0.6.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Applying an updated plugin with `/reload-plugins` (#104) | ✔ | covered by tests | Run by the AI Manager on real projects, in two rounds: a session already open on an older Huddle, `claude plugin update huddle@huddle --scope project` run from a second terminal, then `/reload-plugins` typed in the open session, and `/huddle-play` appeared in the command list. Done in the Claude Code terminal and in the VS Code extension (where `/reload-plugins` exists and was enough; «Developer: Reload Window» was not needed). The platform plays no part. |
| `/huddle-update` does everything with one command (#104) | covered by tests | covered by tests | The skill is tested as text: the six steps in order (notice, the plugin, the files in a worktree of its own with the new version's folder, the pending questions, the PR, the last line with `/reload-plugins` and the restart fallback), and `newPluginRoot` with POSIX and Windows paths. **Not run end to end**: the live test covered `claude plugin update` and `/reload-plugins`, not the new skill itself. Not run on macOS or Linux. |
| The texts say `/reload-plugins`, not «open a new session», after installing or updating (#104) | covered by tests | covered by tests | A test walks the guides, skills, PDF sources, site and messages. Two lines of this document (steps 1 and 5 of section 1) still say «open a new Claude Code window»; they are about checking the install as another person. |

### Results 0.6.0

Run of: 2026-11-12, Huddle `main` with Issues #99 and #100 merged (commit cb332ce), by the AI Manager's Claude Code session. Only the new parts were checked; the 0.5.3 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `/huddle-play <n>` replaces `/huddle-start` and `/huddle-continue` (#100) | covered by tests | covered by tests | The skill is tested as text: the notice first, no branch starts the Issue, a branch continues it (`huddle pending`, `huddle take`), the Design flow, and the two old skills gone. Not run in a live session: how a model follows the merged skill. The rest of the steps in this document type `/huddle-play`. |
| The review and decide prompts say «First run /huddle-play <n>» (#100) | covered by tests | covered by tests | Tested as text. An Issue or a review comment written before 0.6.0 that says `/huddle-start <n>` will not work until it is edited. |
| `huddle labels` with a PR number in «Depends on» (#99) | covered by tests | covered by tests | Tested with the fake platforms: `- #12 (see PR #34)` depends on #12 only; a number that is not an Issue keeps the Issue `blocked`, prints one warning and the run exits 0; a login or network failure still exits non-zero. Not run against a real GitHub or GitLab. |

### Results 0.5.3

Run of: 2026-11-11, Huddle `main` with Issues #94 and #96 merged (commit 04e7020), by the AI Manager's Claude Code session and a developer on a Mac. A patch-sized release (text only: the
guides, the website, the PDFs and the install and update messages): only the new parts were checked; the 0.5.2 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Install from the VS Code extension with `/plugins` (#96) | ✔ | covered by tests | A developer on a Mac with only the VS Code extension (no `claude` command in the terminal) typed `/plugin` and got «isn't available in this environment»; with `/plugins` they added the marketplace, installed `huddle` with «Install for this project», and Huddle worked in a new session. The platform plays no part. |
| The guides, the setup skill and the `huddle setup`, `huddle doctor` and `huddle update` messages give both routes (#96) | covered by tests | covered by tests | Tested as text (`test/docs/vscode-plugins.test.mjs`). The CLI commands and `--scope project` are unchanged. |
| The PDF guides and the website name the 0.5.x commands and the VS Code route (#94) | covered by tests | covered by tests | Tested as text. The PDFs were rebuilt (guide 15 pages, first day 7); nobody looked at every page for cuts. |
| Updating from VS Code with `/plugins` (#96) | covered by tests | covered by tests | Not run: only the install was tried in a real VS Code. |

### Results 0.5.2

Run of: 2026-11-11, Huddle `main` with Issue #91 merged (commit fdc18ef), by the AI Manager's Claude Code session. A patch-sized release (one new command and a
change in the update steps): only the new parts were checked; the 0.5.1 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `huddle notice` and `huddle notice --json` (#91) | ✔ | covered by tests | Run live on a clone of the PR branch with the installed version equal to the latest release: `--json` printed `show: false` and nothing in text mode, exit 0; `--bogus` exited 2 with the usage line. The platform plays no part: the command needs no login. |
| `huddle notice` shows a newer release once a day (#91) | covered by tests | covered by tests | Tested with a fake release lookup and clock: it shows, it does not show again within 24 hours, it shows even when the hook's `shownAt` is today, and it writes only `skillShownAt`. Not run against a real newer release. |
| `/huddle-start`, `/huddle-continue`, `/huddle-update` say the notice first (#91) | covered by tests | covered by tests | The skills are tested as text. Whether the notice shows in VS Code was not run: it needs a session in VS Code with the plugin at 0.5.2 and an older one to compare. |
| Update steps say `--scope project` (#91) | covered by tests | covered by tests | `claude plugin update --help` lists the scopes (user, project, local, managed); the steps were not run against a project-scoped install in this run. |

### Results 0.5.1

Run of: 2026-11-11, Huddle `main` with Issue #88 merged (commit 757a441), by the AI Manager's Claude Code session. A minor-sized release (one new command and
one new skill): only the new parts were checked; the 0.5.0 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| `huddle queue` and `huddle queue --json` (#88) | ✔ | covered by tests | Run live on the Huddle repo with PR #89 open: it listed Issue #88 as `review` with PR #89 and the real head sha (2e0235c), in text and in JSON; it wrote nothing. GitLab: the `reviewHead` contract test with the fake `glab`. |
| `reviewHead(n)` in the adapters (#88) | ✔ | covered by tests | GitHub through the live `queue` run above; both platforms through the shared contract tests. |
| `/huddle-watch` on, off and status (#88) | covered by tests | covered by tests | The skill is tested as text (`CronList` before `CronCreate`, no second job, `CronDelete` for off, the 7-day expiry, decisions and triage never answered). It was not run in a live session: the first live use should check that `status` shows the job and `off` removes it. |

### Results 0.5.0

Run of: 2026-11-11, Huddle `main` with Issues #79, #81, #83 and #85 merged (commit 9b76545), by the AI Manager's Claude Code session. A minor
release (a new command and two new skills): only the new parts were checked; the 0.4.2 and older tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| First install writes `setup_version` (#81) | ✔ | covered by tests | `lib/setup/cli.mjs` in an empty folder wrote `huddle.json` with `setup_version` 0.5.0. |
| `huddle update --check` (#81) | ✔ | covered by tests | Current repo: exit 0 «up to date». Set up for 0.4.2 with nothing to refresh: exit 0. With a stale `CLAUDE.md` block: exit 3 and `Nothing was changed`. |
| `huddle update` (#81) | ✔ | covered by tests | Refreshed the stale block and wrote `setup_version` 0.5.0: exit 0; a second `--check` says up to date. |
| `huddle update` refusals (#81) | ✔ | covered by tests | `--answer token=x` → exit 1, «not a pending question» and the value is never echoed; `--bogus` → exit 2 with the usage line. |
| `huddle update` with a pending question (#81) | covered by tests | covered by tests | The real registry is empty in 0.5.0, so a fake one is used in `test/setup/update.test.mjs` and `test/cli/update-command.test.mjs`: nothing is written and the exit is 3. |
| `huddle doctor` `setup` line (#81) | covered by tests | covered by tests | The three states (up to date, needs update, only the version differs) are tested with canned status; not run against a live login in this run. |
| `/huddle-continue` (#83) | covered by tests | covered by tests | The skill is tested as text; how a model follows it in a live session was not run. |
| Stop labels (#85) | covered by tests | covered by tests | `plan()` and the fake `gh` world: `needs decision` and `changes requested from AI Manager` stand alone, and `in progress` / `in review` come back after the answer. Not run against a live GitHub project in this run. |
| `/huddle-setup` in a configured repo (#79) | covered by tests | covered by tests | The skill's text and the CLI contract are tested; a live session was not run. |

### Results 0.4.2

Run of: 2026-11-11, Huddle `main` with Issues #74 and #76 merged (commit bb15c8b), by the AI Manager's Claude Code session. A minor-sized patch
release: only the two changes were checked; the 0.4.1 and 0.4.0 tables below still hold for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Setup writes the «Language» rule (#74) | ✔ | covered by tests | `lib/setup/cli.mjs` in an empty git repo wrote `CLAUDE.md` with the `### Language` section between the markers. The block is the same for both platforms. |
| `huddle clean --dry-run` on the Huddle repo (#76) | ✔ | covered by tests | 43 linked worktrees: 39 would be removed; kept: one with uncommitted changes, two touched less than 24 hours ago and the current one. Nothing was removed. |
| `huddle clean` removes a finished worktree (#76) | ✔ | covered by tests | A test with real `git` in a temporary folder (merged, unmerged, dirty and fresh worktrees): only the merged one went, with its `node_modules`. CI runs it on Ubuntu, macOS and Windows, Node 22 and 24: all seven checks of PR #77 passed. |
| Session-start hook starts `huddle clean` (#76) | ✔ | covered by tests | `huddle hook` in a throwaway repo with a merged, clean, 3-day-old worktree (with a `node_modules`): the hook exited 0 in 0.8 s with no output, and the background process it started removed the worktree. Tests: it starts once, not when `clean_worktrees` is `false`. Not run inside a live Claude Code session. |

### Results 0.4.1

Run of: 2026-11-09, Huddle `main` with Issues #69 and #70 merged, by the AI Manager's Claude Code session. A patch release: only
the two fixes were checked; the 0.4.0 table above still holds for the rest.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Progress after the `ctx.now` fix (#69) | ✔ | not run | `huddle labels --dry-run` in the Huddle repo: `v0.4.0` ends with «Progress not updated: now.getTime is not a function», `main` does not. A test runs the real context of `lib/cli/main.mjs`. |
| Setup with an existing labels job (#70) | ✔ | covered by tests | Setup on a copy of SocialCortex's `.github/workflows` wrote no `huddle-labels.yml`, kept `issue-labels.yml` and said it pins v0.2.0. |

### Results 0.4.0

Run of: 2026-11-09, Huddle `main` with Issues #55, #58, #61, #63 and #65 merged, AI Manager SrProfessional through the AI Manager's Claude Code session, sandboxes github.com/SrProfessional/huddle-sandbox and gitlab.com/SrProfessional/huddle-sandbox; no second account. Fill it in for the parts added in 0.4.0, and copy it into the PR description next to the tables above.

| Section | GitHub | GitLab | Notes |
|---|---|---|---|
| Bugs: templates and labels | ✔ | ✔ | Setup installed `bug.md`, `bug-report.yml` and `design.md` (sandbox PR #20). `huddle labels` created `bug`, `needs triage` and `design`. The first run found a ✘: the `needs triage` description was 105 characters and GitHub answered HTTP 422; fixed in PR #57 before the merge. |
| Bugs: a report with `needs triage` | ✔ | ✔ | A report with `bug` and `needs triage` got no `ready` and no assignee (GitHub #21, GitLab #12). |
| Bugs: a `blocking` Bug | ✔ | not run | Assigned at once (GitHub #22). That it goes before an older ready task is covered by the tests, not run here. |
| Bugs: `/huddle-bug` | ✔ | not run | Used by the AI Manager's session to write Issue #63 from a phone capture. |
| Design Issues: `/huddle-start` with Claude Design, «ready», PR | not run | not run | Needs a session with the plugin at 0.4.0 installed. Run it right after the release (🙋 nothing: the AI Manager's session does it). |
| Website | ✔ | n/a | Deployed by `pages.yml`; checked live on a phone by the AI Manager; the missing side margin found there was fixed in #63. |
| Update notice and `doctor` version line | not run | not run | Needs 0.4.0 released: a machine on 0.3.0 or older must see the notice once and `doctor` must show ⚠. Checked right after the release. |
| 12. Clean up | not run | not run | the sandboxes are kept for the next run |

Write ✔ or ✘ in each cell. Any ✘ blocks the release: open an Issue for it, fix it, and run the whole checklist again on
the platform that failed.

## Releasing v0.1.0

Only when every cell is ✔. The AI Manager's session does these steps itself once it approved the release PR; it asks the
person only if a permission is denied (then it stops and asks, and does not look for another way).

1. [ ] **Session:** Merge the release PR (versions and `CHANGELOG.md` already at 0.1.0).
2. [ ] **Session:** On an up-to-date default branch: `git tag -a v0.1.0 -m "Huddle v0.1.0"` and `git push origin v0.1.0`.
3. [ ] **Session:** Create the GitHub release from the tag (`gh release create v0.1.0`), with the 0.1.0 section of `CHANGELOG.md` as notes.
