# Your first day

For a Player joining a team that already runs Huddle. About thirty minutes before your first Issue.

## 1. Install Huddle

1. Install [Claude Code](https://code.claude.com/docs/en/desktop-quickstart) or [Codex](https://developers.openai.com/codex), whichever you like, and sign in.
2. Accept the invitation to the team's repo that arrives by email.
3. Open the tool in the folder of the team's project. No folder yet? Open it in a new, empty one: the AI asks which project it is and downloads it.
4. Copy this prompt and paste it there:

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

It installs what is missing, says what before it does, and joins you to the team. The AI leaves you only two things: signing in to GitHub or GitLab in your browser, and
trusting Huddle's startup hook in Codex, once and again after each Huddle update ([the steps](team-guide.md#trust-huddles-startup-hook-in-codex)). It
never asks for a token or a password: do not paste one in a chat, a file or an Issue.

Prefer to do it yourself? See «Install by hand» in the [README](../README.md#install). On GitLab, also see
[Huddle on GitLab](gitlab.md#on-the-players-machine).

**Your language.** Huddle chats with you in the language of the team or of your computer. For another one, ask your
session to run `huddle language es`, with the code of yours. What is written to the repo stays in English.

**Updates.** Huddle says it at the start of a chat when a newer version exists. Then type `/huddle-update` (`$huddle-update` in Codex).

## 2. Check it works

Ask your session: «run huddle doctor». No line should start with ✖. A ✖ or a ⚠ says what to do, and the session can do most of it.
If `labels` fails, tell the Coach: only they run `huddle labels`.

**Every change to an Issue goes through a Huddle session**: creating it, editing it, closing it, reopening it and merging
its pull request. The session runs `huddle labels` after the change, so the board stays right. Still fine by hand on the
website: reading and commenting, the bug report form, and a tester's «✅ Tested in staging» comment. It is a rule, not a
lock: if someone breaks it, the next session that opens repairs the board by itself.

Read `CLAUDE.md` (the Huddle block holds the rules) and [the team guide](team-guide.md). They take ten minutes and answer
most questions you will have.

## 3. Take your first Issue

1. The Coach's session assigns you an Issue (`huddle labels` does it when the Issue is ready): it carries `assigned` and your name.
2. Open Claude Code or Codex in the repo and run `/huddle-play <n>` (`$huddle-play <n>` in Codex). With no number it works on several of your
   Issues at once (see [below](#how-many-at-once)).
3. The session reads the Issue, checks that what it depends on is merged, creates its own branch in a worktree and adds
   the `in progress` label. If a dependency is not merged, it stops: that is correct, wait for it.
4. Answer its questions. This is the job. If you do not know, say so and let it ask the Coach.
5. Review what it did before you accept the pull request. You are responsible for it.

### How many at once

One number of yours says how many Issues may run at the same time on your computer, in each repo, and, apart, how many reviews. Huddle recommends
one for your computer. To change it, just ask: «use 8 at once», or «no limit». A high number can make the computer slow, and each Issue uses disk. Claude Code and
Codex have a cap of their own. When you choose a number above it, Huddle raises it. More in the [team guide](team-guide.md#how-many-issues-at-once).

## 4. The end of a session

A session ends with a message that starts with «✅ Issue #N finished» or «⛔ Issue #N stopped». It has the PR link, the
test counts, what was not done and your next step. If you do not see it, the session is not over.

After the PR is open the session waits in the background. When the Coach asks for changes, it continues on its own.
The waiting is a small Node process on your computer that asks GitHub or GitLab every two minutes: it uses no Claude tokens and no
GitHub Actions or CI minutes. Leave the session open and the computer on.
If you closed it meanwhile, the next chat says that a request is pending and asks if it should continue. You can also run `/huddle-play <n>` yourself: it picks up the Coach's answer on Issue `n`, so you
never copy the prompt by hand. `huddle pending` lists the requests.

## If you are a designer

A design task is an Issue like any other, and you work it the same way: from a Claude Code session, with no code. Everything
happens in the chat.

What to install, once:

1. Claude Code in VS Code (the editor with a chat panel), and a Claude plan that includes Claude Code.
2. A GitHub account (a GitLab one if your team uses GitLab) that the Coach has added to the team.
3. Huddle, with the prompt of step 1 above.

How a design task goes:

1. Open the team's repo in VS Code, open Claude Code and run `/huddle-play <n>` with the number of your Issue.
2. The session builds the design with Claude Design and gives you a link to watch it.
3. **Ask for every change in the chat, in your own words** («make the button bigger», «use the phone layout for the menu»).
   Do not change things by hand on the canvas: the session cannot tell what you did there, and it will ask you whether to keep it.
4. When you are happy, write «ready» (or «listo»). The session asks for a one-line confirmation, then saves the design in
   the repo (`design/<issue number>-<slug>/`), opens the pull request with the screenshots and tells you what comes next.
   You do not run any other step.
5. If the Coach asks for changes, keep talking in the same session. Each round is saved as a new commit, so nothing is lost.

## Do not

- Push to the default branch, or merge your own PR.
- Touch files the Issue does not allow. Ask first.
- Take more at once than you can answer with care.
- Drop a requirement silently. List it under «What was NOT done» with the reason.
- Look for another way when a permission or a key is missing. Stop and tell the Coach.
