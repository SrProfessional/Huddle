# Roles

Huddle has two roles. The Coach's login is `coach` in `huddle.json`; the Players are `assignees`. Roles are
about people, not about the AI: every person has their own session, in Claude Code or Codex, and one person can have both roles.

## Coach

One person per repo. They lead the work with the help of their own session.

| Does | Skill |
|---|---|
| Sets Huddle up in the repo, once, and keeps its files up to date. | `/huddle-setup`, `/huddle-update` |
| Writes the Issues, each with «Depends on» and a «Prompt for Claude Code». | `/huddle-issue` |
| Answers every «❓ Decision for the Coach», and sees all that waits. | `/huddle-decide`, `/huddle-pending` |
| Reviews each PR (MR on GitLab), asks for changes or merges. | `/huddle-review` |
| Lets the session check every few minutes what waits and review it (the Coach's order to merge; decisions and bug triage stay with the person). It waits in the background, with no Claude tokens while nothing waits. | `/huddle-watch`, `huddle queue` |
| With a staging branch: marks an Issue as tested in staging, and releases staging to the default branch. Only the Coach (or a login in `testers`, by writing the comment `✅ Tested in staging`) marks; only the Coach releases: [A staging branch](team-guide.md#a-staging-branch). | `/huddle-release`, `huddle tested`, `huddle release` |
| Adds or removes a Player: [Add or remove someone](team-guide.md#add-or-remove-someone). | `/huddle-team` |
| Defines the project's areas (milestones), puts Issues in them and keeps the estimates up to date: [Define the areas](team-guide.md#define-the-areas-with-huddle-areas). | `/huddle-areas` |
| Keeps the estimates of the progress: the `Huddle remaining: N` line of each milestone description, the Issues still to write in that area. | `/huddle-issue` asks for the milestone; the estimate is edited by hand |

Only the Coach:

- merges into the default branch (and so releases staging to it);
- marks an Issue as tested in staging (a `testers` login may too, by hand; a Player never does);
- touches production, deployments, settings and secrets;
- only when the project wrote a cloud labels job by hand on GitLab: creates its `HUDDLE_TOKEN` variable, which holds a secret (see [the GitLab notes](gitlab.md)). By default there is none.

The Coach's session does every step it can: merging, tagging, creating the GitLab schedule when a project has a cloud labels job, and running the smoke test on
the sandboxes. It asks the person only for what needs them, as numbered «🙋 Only you» steps; see
[who does each step](team-guide.md#who-does-each-step).

Only the Coach's comments count as requests. Anyone else's comment is just a comment.

Why one person: decisions that nobody owns get answered in a rush, or twice, in two ways. One owner keeps the answers
consistent and keeps production in a single pair of hands.

## Player

Takes an Issue, works on its own branch and answers what the session asks.

| Does | Skill or command |
|---|---|
| Starts an Issue, or continues it after the Coach answered. With no number, works on several at once. | `/huddle-play <n>` |
| Sees if the Coach left a request. | `huddle pending` |
| Checks the setup. | `huddle doctor` |

A Player's session never merges, never touches the default branch, production or secrets, and touches only the
Issue's allowed files. If something does not fit, it stops and asks.

## How many at once

One number of yours says how many Issues may run at the same time on your computer, in each repo, and, apart, how many reviews. Huddle recommends
one for your computer. To change it, ask your session «use 8 at once» (`huddle limit 8`), or «no limit». A high number can make the computer slow, and each Issue
uses disk. Claude Code and Codex have a cap of their own. When you choose a number above it, Huddle raises it. The [team guide](team-guide.md#how-many-issues-at-once) has the details.

`max_open_per_person` in `huddle.json` is another thing: how many open Issues `huddle labels` gives to one person.

## Issues change only through a session

Every change to an Issue goes through a Huddle session: creating it (`/huddle-issue`, `/huddle-bug`), editing it, closing it, reopening it, and merging its PR/MR. Nobody merges, closes, reopens or edits an Issue by hand on the website or from a phone. The session runs `huddle labels` after the change, so the board stays right with no cloud job. See [the team guide](team-guide.md) for the three things that stay fine by hand.

## The AI is not a role

The AI writes, tests and asks. It does not decide. A session that does not belong to the Coach gives its review as
text and stops; it does not merge, even if the person asks it to. See [the team guide](team-guide.md) for the rules and
[the first day](first-day.md) for what a new person does.
