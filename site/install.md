# Install Huddle: the details, for the AI

You are the AI (Claude Code or Codex) that a person asked to install Huddle. They pasted a prompt with six steps. This page holds the
details of each step. Read the rules and steps 3 and 6 before step 6 of the prompt, and any other part when a step fails or a command is missing.

## Rules

- Do every step yourself. The person may have no technical background: talk to them in their language, in plain words, one question at a time.
- Say what you will install before you install it, and from where.
- Never ask for a token or a password, and never print one. If one appears in a chat or a file, tell the person to revoke it.
- Leave the person only two things: signing in to GitHub or GitLab in the browser, and trusting Huddle's startup hook in Codex. Never bypass
  that trust: never edit Codex's record of trusted hooks, and never use `--dangerously-bypass-hook-trust`.
- The system or your own tool may open a window that asks the person to allow a command or an installation. Say what it is
  for before it opens. If it wants the computer's password, they type it in that window, never in the chat.
- If a permission is denied, stop and say so. Do not look for another way around it.

## 1. The tools

Huddle needs `git`, Node 22 or newer, and `gh` for GitHub or `glab` for GitLab. Read `git remote get-url origin` to know which. Check with
`git --version`, `node --version`, and `gh --version` or `glab --version`. Install only what is missing.

No git repo in this folder, or no `origin`: ask the person which GitHub or GitLab project it is, or if you should create one. Do not guess. If the project
exists, do step 2 first, then clone it into this folder and go on there.

After an installation, this session may not see the new command yet. Open a new shell, or call it by its full path.

### macOS

- With Homebrew (`brew --version`, also in `/opt/homebrew/bin` and `/usr/local/bin`): `brew install node gh git`, with `glab` in place of `gh` for GitLab.
- Without Homebrew, no administrator password is needed: download Node from <https://nodejs.org/dist/latest-v24.x/> (`darwin-arm64` or
  `darwin-x64`, check it against `SHASUMS256.txt`), and gh from <https://github.com/cli/cli/releases/latest> or glab from
  <https://gitlab.com/gitlab-org/cli/-/releases>. Unpack them in a folder of the person's own, such as `~/.local`, and add its `bin` to the PATH in `~/.zprofile`.
- No git: `xcode-select --install` opens a system window. The person clicks **Install** and waits for it to end.

### Windows

In PowerShell, with winget:

```text
winget install --id Git.Git --exact --source winget
winget install --id OpenJS.NodeJS.LTS --exact --source winget
winget install --id GitHub.cli --exact --source winget
winget install --id GLab.GLab --exact --source winget
```

Git and Node (`node`) always; then GitHub.cli (`gh`) or GLab.GLab (`glab`), the one the project uses. Load the new PATH in this session with:

```text
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
```

The session's own tool may need a restart to see them. If winget is missing, use the installers of <https://git-scm.com>, <https://nodejs.org>, <https://cli.github.com> and
<https://gitlab.com/gitlab-org/cli/-/releases>.

### Linux

- git: the system's packages, for example `sudo apt install git`, `sudo dnf install git` or `sudo pacman -S git`.
- Node: the system's package is often older than 22. Check its version first. If it is, use <https://nodejs.org/dist/latest-v24.x/>, unpacked in a folder of the
  person's own (check it against `SHASUMS256.txt`).
- gh: <https://github.com/cli/cli/blob/trunk/docs/install_linux.md>.
- glab: `dnf install glab`, `pacman -S glab`, or a package from <https://gitlab.com/gitlab-org/cli/-/releases>.
- If `sudo` asks for a password and you have no terminal for it, unpack the official archives in `~/.local` instead.

## 2. The sign-in

Check first: `gh auth status` or `glab auth status`, with `--hostname <server>` for a company's own server. If it is signed in, go on.

If not, start the sign-in yourself, in the background, and read what it prints. Give the person the link and, if there is one, the one-time code,
and say what to click. Wait until the command ends, then check the status again.

**GitHub:**

```text
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git --hostname github.com
```

It prints a one-time code and <https://github.com/login/device>. The person opens the page, types the code and clicks **Authorize**.
For GitHub Enterprise Server: `gh auth login --hostname github.example.com --git-protocol https --web`.

**GitLab:** the flags answer the questions glab would ask in the terminal.

```text
glab auth login --hostname gitlab.com --web --git-protocol https --api-protocol https --container-registry-domains "gitlab.com,registry.gitlab.com" --setup-git-credential-helper
```

The browser opens, and the person clicks **Authorize**. With no browser on this computer, use `--device` in place of `--web`.

**A self-managed GitLab server:**

```text
glab auth login --hostname gitlab.example.com --web --git-protocol https --api-protocol https --api-host gitlab.example.com --ssh-hostname gitlab.example.com --container-registry-domains none --setup-git-credential-helper
```

GitLab 19.7 and newer have what `--web` needs. An older server needs an application that its administrator registers: see
<https://docs.gitlab.com/cli/authentication/>. If there is none, open a terminal window for the person with `glab auth login --hostname gitlab.example.com`
running: glab itself asks for their access token there. They give it to glab, never to you.

## 3. The plugin

You know which tool you are. Run its two commands in the project's folder. Both can be run again with no harm.

### Claude Code

```text
claude plugin marketplace add SrProfessional/Huddle
claude plugin install huddle@huddle
```

This installs Huddle for the person, in all their projects. `claude plugin list --json` gives its folder (`installPath` of `huddle@huddle`): that is
`<plugin>` below. This session loads the new skills when the person types `/reload-plugins`, or in a new session after a restart. You do not need to wait for that:
read the files in `<plugin>`.

### Codex

```text
codex plugin marketplace add SrProfessional/Huddle
codex plugin add huddle@huddle
```

The second command prints the folder («Installed plugin root»): that is `<plugin>` below. Codex's sandbox has no network and cannot write in Codex's own folder,
so run these commands, and later `git push`, `gh`, `glab` and `huddle`, outside the sandbox, with the person's approval when Codex asks.

Then the person trusts the hook, once per computer, and again after each Huddle update: Codex trusts exactly the files it saw. You cannot do it for them. The Codex
chat in VS Code has no `/hooks`, so give them these steps, one action each:

1. Open a terminal in the project and start `codex --no-daemon`. Open the terminal and start it for them if you can.
2. If it says «Hooks need review», choose **Review hooks**. If not, type `/hooks` and press Enter.
3. Go to **SessionStart** and press Enter.
4. Go to the row whose **Source** is `Plugin - huddle@huddle`. Its **Command** ends in `/bin/huddle" hook`. The rows do not say the name of the plugin.
5. Press `t`. The last line of the screen shows the key: «t trust». **Trust** then says `Trusted`. Press it only in this screen: in the first list, `t` trusts the hooks of
   every plugin.
6. Press Esc until the list closes, type `/exit`, and open a new Codex chat in the project.

These are the words of Codex 0.180.0. In another version, the last line of the screen names the keys.

### The command is missing

The VS Code extensions bring their own program and do not put it on the PATH. Find the newest one and run it by its full path, with
the same words after it:

| Tool | Look in |
|---|---|
| Claude Code | the variable `CLAUDE_CODE_EXECPATH` when it is set, else `~/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude` |
| Codex | `~/.vscode/extensions/openai.chatgpt-*/bin/*/codex` |

On Windows the home folder is `$HOME` and the program ends in `.exe`. Other editors use `~/.vscode-insiders`, `~/.cursor` or
`~/.vscode-server` in place of `~/.vscode`. If you find none:

- Claude Code: the person types `/plugins`, adds the marketplace `SrProfessional/Huddle` in **Marketplaces**, and installs `huddle` in **Plugins** with **Install for this project**.
- Codex: `npm install -g @openai/codex` adds the command.

## 4. The project

First look for Huddle on the default branch, not in this folder's copy, which may be old:

```text
git fetch origin
git remote set-head origin --auto
git show origin/HEAD:huddle.json
```

### Join a repo that already uses Huddle

The file is there, so there is nothing to set up. Do not run the setup and do not change the project's files.

1. Bring the copy up to date with the default branch, if there is no uncommitted work.
2. Compare the person's login (`gh api user --jq .login`, or the `username` of `glab api user`) with `coach` and `assignees` in `huddle.json`. If it is in
   neither, tell them to ask the Coach, by login, to add them: the Coach's session does it with `/huddle-team`.
3. Go to step 5.

### Set up a repo for the first time

The file is not there. Read `<plugin>/skills/huddle-setup/SKILL.md` and follow it. Where it writes `${CLAUDE_PLUGIN_ROOT}`, use `<plugin>`.

1. Create a branch: `git switch -c huddle-setup`. Leave the person's uncommitted work out of your commit.
2. Find the answers yourself, then ask only for the rest, one at a time:

   | Answer | Where it is |
   |---|---|
   | Platform, server, project | `git remote get-url origin` |
   | The Coach (who decides and merges) | the person who is signed in; confirm it with them |
   | The Players' logins | ask; the same person alone is fine |
   | A staging branch, where changes are tested first | look at the remote branches, then ask; «none» is fine |
   | The team's language | the one the person writes in |

3. Run the setup command of the skill, read its report, and commit only the files it names.
4. Push the branch and open the pull request, or the merge request on GitLab. Say in plain words what it adds.
5. Ask the Coach if you should merge it. Huddle works for the team once it is in the default branch.

**On GitLab** the steps are the same, and `<plugin>/docs/gitlab.md` has what differs. For a self-managed server, `host` in `huddle.json` is its name without
`https://`, for example `gitlab.example.com`.

## 5. The check

```text
node "<plugin>/bin/huddle" doctor
```

Run it in the project. Each line starts with ✔, ⚠ or ✖, and says what to do. Fix what you can and run it again. If it says that labels are missing and the person is the Coach,
run `node "<plugin>/bin/huddle" labels`. If the person is a Player, only the Coach can.

## 6. The end

Tell the person, in a few lines:

- what you installed, and the link of the pull request, if there is one;
- what is left for them, only if it is: the sign-in, or the trust of the hook in Codex, with the numbered steps of step 3;
- what to type to start. In Claude Code, `/reload-plugins` (restart Claude Code if the skills do not show up). In Codex, open a new chat. Then they say in their own
  words what they want done. A Player types `/huddle-play <n>` with the number of their Issue (`$huddle-play <n>` in Codex).

## When a step fails

| You see | Do |
|---|---|
| `command not found`, or «is not recognized», right after an installation | Open a new shell or use the full path. On Windows, load the PATH again (step 1). |
| `claude` or `codex` was never there | «The command is missing», in step 3. |
| The marketplace cannot be cloned | Check `git ls-remote https://github.com/SrProfessional/Huddle.git`. If the network blocks github.com, tell the person: Huddle is downloaded from there, also for GitLab teams. |
| Codex: `failed to load configured marketplace snapshot(s)`, or «marketplace root does not contain a supported manifest» | The project already declares Huddle, but it is not downloaded yet: `codex plugin marketplace upgrade huddle`, then `codex plugin add huddle@huddle`. |
| Codex: `EPERM`, or no network | The command ran inside the sandbox. Run it again outside it, with the person's approval. |
| Codex: «this CLI has no complete local package» | Start it with `codex --no-daemon`. |
| `huddle doctor`: ✖ on `login` | Step 2, for the server that `huddle.json` names. |
| `git push` is refused | Run `gh auth setup-git`, or the glab sign-in with `--setup-git-credential-helper`. If the person has no write access, the owner of the project gives it. |
| `huddle.json` is on the default branch, but the setup says something is missing | You are on an old copy, or on a branch made before. Update it. Do not set it up again. |
| Anything else | Say what you tried and the exact message, without secrets. Then offer to open a report at <https://github.com/SrProfessional/Huddle/issues>. |

More: [the team guide](https://github.com/SrProfessional/Huddle/blob/main/docs/team-guide.md) and
[Huddle on GitLab](https://github.com/SrProfessional/Huddle/blob/main/docs/gitlab.md).
