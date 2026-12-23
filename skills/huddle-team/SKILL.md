---
name: huddle-team
description: Use when the Coach wants to add a Player to the team or remove one, and to get the message to send the new person.
---

# huddle-team

For the Coach only. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" doctor`: if you are not the `coach` login in `huddle.json`, stop; only the
Coach changes the team. Read `platform`, `host`, `project` and `default_branch` from `huddle.json`.

**In OpenAI Codex** (Issue #213): run the `huddle` command the session start named wherever this skill writes `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle"`; make worktrees with `git worktree add` and work in that folder; run `gh`, `glab`, `git push` and `huddle` with network access (approve it when Codex asks).

## Do

1. Ask two things: **add or remove**, and the **login** (the platform login, not the name).
2. `git status` must be clean, or stop and say what is in the way: this change must not carry other work. Then
   `git fetch origin` and `git switch -c team-<add|remove>-<login> origin/<default_branch>`. Never commit to the default branch.
3. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" team add <login>` (or `team remove <login>`). It edits only `assignees` in `huddle.json`.
   - If it stops because the login **cannot be assigned**, show the Coach its step as it printed it, written as numbered «🙋 Only you» steps (GitHub: Settings → Collaborators → Add people, or
     `gh api -X PUT repos/<project>/collaborators/<login>`; GitLab: Manage → Members → Invite members, role Developer). Do **not** do the step yourself and never
     invite anyone: it sends an invitation to another person and changes platform settings, which is the Coach's own act. When they have done it, run the command again. If they
     want the file written first, run it with `--anyway`: until the step is done, that person's Issues stay `ready`.
   - If it says the login is already there (add) or not there (remove), nothing changed: tell them and stop.
4. Check `git diff huddle.json`: only the `assignees` array may differ (a multi-line array changes several lines). Then commit it as `Team: add <login>` (or `Team: remove <login>`) and push
   with `git push -u origin <branch>`.
5. Write the one-line reason to a temporary UTF-8 file. For the title argument, choose `--title "Team: add <login>" or "Team: remove <login>"` as appropriate. Open the PR with
   `gh pr create --base <default_branch> --title <title> --body-file <file>` or the MR with `glab mr create --target-branch <default_branch> --title <title> --description-file <file> --yes`. Never pass the reason inline.
   **Never merge it.** The Coach merges it after looking, like any change. Give them the link.
6. On **add**, print this message to send the new person. Translate the lines around the prompt so they are in the Coach's language, and fill in `<name>`, `<project>` and `<link>` (the
   project's web address); the prompt stays in English, word for word (it is the one of the README, for Claude Code and Codex):

````text
Hi <name>! You are on the <project> team. Your computer needs one thing, once, and an AI does it for you:

1. Open the project in Claude Code or Codex, the one you use. If it is not on your computer yet, open any folder there and write: "Download the project <link> and tell me which folder to open". Then open that folder.
2. Copy the text below, from «Install Huddle» to «install.md», paste it there and press Enter.
3. Answer what it asks. At the end it tells you what is left for you to do, and what to type to start.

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

If you prefer to do it by hand: https://github.com/SrProfessional/Huddle#install
````

   Give no list of commands with it: that link has them. Say that Issues start arriving after the PR/MR is merged.
7. On **remove**, say that open Issues already assigned to that person keep them: the Coach reassigns them by hand if needed.

## Who does each step

Before you hand a step to the person, check whether you can do it yourself with the tools and logins you have (`gh`, `glab`,
and the repo's own tools). If you can, do it and report what you did. Only a step that needs something you cannot have goes to them: a second
person's account, a payment, a secret, a phone or another device, a legal or business decision, a paid action they must
approve, or a permission that was denied. Write that step as numbered «🙋 Only you» steps for someone with no technical
background (docs/design.md §13): one action per step, a copy block for what is pasted, «You should see:» and «If you see
something else:». Your closing message says what you did yourself, and its next step is either a step you will take or those
🙋 steps. If a permission is denied or a credential is missing, stop and ask; never look for another way.
