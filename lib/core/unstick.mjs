// Huddle: why an open Issue is stuck, in plain words (Issue #470, docs/design.md §24, «Unsticking an Issue»).
// Pure: it gets the state the command already read and returns the findings. It reads nothing and writes nothing.

import { LABELS, dependsOn, needsTriage, plan, requestLabels, reviewing, startedLabel, unfenced, waitsForDecision } from './issue-status.mjs';
import { allowedFilesOf } from './effort.mjs';
import { cycleText, findCycle } from './schedule.mjs';

/**
 * The nine findings: `safe` is a fix that is reversible and inside Huddle's own state; the others need the Coach's word. `nothing` (Issue #549): there is no fix
 * to apply, the Issue waits for the person on purpose; `--fix` never applies it and `--apply` refuses it.
 */
export const FINDINGS = {
  labels: { safe: true },
  'stale-decision': { safe: true },
  'dead-dependency': { safe: false },
  circle: { safe: false },
  'empty-start': { safe: true },
  'gone-holder': { safe: false },
  interrupted: { safe: false },
  'bad-assignee': { safe: false },
  'waits-for-steps': { safe: false, nothing: true },
};

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const list = (names) => names.map((n) => `«${n}»`).join(', ');

/**
 * A worktree as it is written in a finding and on the Issue. Never an absolute path (it carries the folders and the user name of this machine): from
 * `.claude/worktrees/` on, «the main checkout», or the name of the folder alone.
 */
function treeName(tree, main) {
  const full = String(tree).replace(/\\/g, '/').replace(/\/+$/, '');
  const at = full.lastIndexOf('/.claude/worktrees/');
  if (at >= 0) return full.slice(at + 1);
  return main ? 'the main checkout' : `the worktree folder «${full.split('/').at(-1)}»`;
}

/**
 * The Issues that wait for `it`: they list it under «Depends on», or have not started and share an allowed file with it (a paused one waits for nothing).
 * Started is «in progress» or «waits for you» in its place (Issues #538 and #542): an Issue that stopped for the person's steps is still work in progress.
 */
function waitingFor(it, managed, openPrs, parked) {
  const files = new Set(allowedFilesOf(it.body));
  const idle = (o) => !startedLabel(o.labels) && !reviewing(o, openPrs) && parked.get(o.number)?.kind !== 'paused';
  return managed.filter((o) => o.number !== it.number && (dependsOn(o.body).includes(it.number) || (idle(o) && allowedFilesOf(o.body).some((f) => files.has(f)))))
    .map((o) => o.number).sort((a, b) => a - b);
}

/** Issue #549: the step a «waits for you» Issue waits for ({ current, total, do }), or null when it has another label, no list, or a list that is done. */
function waitingStep(it, list) {
  if (!(it.labels ?? []).includes(LABELS.waits.name) || list?.current == null) return null;
  return { current: list.current, total: list.total, do: String(list.steps?.[list.current - 1]?.do ?? '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '') };
}

/** The words of an interrupted Issue: who left what where, and who waits. */
function interruptedCause({ who, branch, worktree, main, uncommitted }, waiting) {
  const where = worktree ? `in ${treeName(worktree, main)}` : `on branch ${branch}`;
  const held = waiting.length ? `${waiting.map((n) => `#${n}`).join(', ')} ${waiting.length === 1 ? 'waits' : 'wait'} for it` : 'no other Issue waits for it';
  return `it was interrupted: ${who} left ${uncommitted ? 'uncommitted changes' : 'commits with no PR/MR'} ${where}, and nobody works on it now; ${held}`;
}

/**
 * `open`: every open Issue ({ number, title, labels (Huddle's own names), assignees, reviews, body }). `issues`: Map(number -> { open, merged }) for the Issues
 * under «Depends on»; a number that is not in it is not an Issue. `openPrs`: the PRs/MRs open now. `requests`: Map(number -> 'pending' | 'taken' | null), where the
 * Coach's requests stand (review-requests.mjs requestState); an Issue not in it is not judged on its request labels. `work`: Map(number -> { branch, commits,
 * openPr }) for the started Issues («in progress» or «waits for you», Issue #546); one not in it is not judged, and only an «in progress» one can be an
 * `empty-start` (a «waits for you» one with no branch keeps its label: its steps wait, Issue #542). `holders`: Map(number -> { gone, who }). `team`: the logins that may hold an Issue.
 * `interrupted`: Map(number -> { branch, worktree, main, uncommitted, who }) for the work nobody is doing, with no open PR/MR (Issue #515). `steps`: Map(number -> the
 * readSteps result of its comments, lib/core/steps.mjs) (Issue #549): a «waits for you» Issue whose list has a pending step waits for the person on purpose, so its
 * ended session is a `waits-for-steps` finding, never `interrupted` or `gone-holder` (the rule of `huddle next`, which does not resume it either). `parked`, `resumedStarts` and
 * `capacityFor` are what the labels pass gives `plan`, so a `labels` finding is only what that pass would change.
 * Returns [{ id, issue, cause, fix, safe }] sorted by Issue number.
 */
export function diagnose({ open = [], issues = new Map(), openPrs = new Set(), requests = new Map(), work = new Map(), holders = new Map(), team = [], parked = new Map(), interrupted = new Map(), steps = new Map(), resumedStarts = new Set(), capacityFor } = {}) {
  const managed = open.filter((it) => dependsOn(it.body) !== null && !needsTriage(it));
  const out = [];
  const add = (id, it, cause, fix) => out.push({ id, issue: it.number, cause, fix, safe: FINDINGS[id].safe });

  const stale = new Set(managed.filter((it) => waitsForDecision(it) && (requests.get(it.number) ?? null) !== null).map((it) => it.number));
  const rows = new Map(plan({ open: managed, issues, openPrs, requests, all: open, parked, resumedStarts, capacityFor }).map((r) => [r.number, r]));

  for (const it of managed) {
    const own = `huddle labels --issue ${it.number}`;
    if (stale.has(it.number)) {
      add('stale-decision', it, `it is labelled «${LABELS.decision.name}», but the Coach already answered the question`, `${own} (the labels pass takes the label off)`);
    } else {
      const row = rows.get(it.number);
      const rl = requests.has(it.number) ? requestLabels(it, requests.get(it.number)) : null;
      const takeOff = [...(row?.remove ?? []), ...(rl?.remove ?? [])];
      const putOn = [...(row?.add ? [row.add] : []), ...(rl?.add ?? [])];
      // A label that is only missing is not a contradiction (the next pass puts it on); a wrong one is.
      if (takeOff.length) {
        const parts = [...(takeOff.length ? [`take off ${list(takeOff)}`] : []), ...(putOn.length ? [`put on ${list(putOn)}`] : [])];
        add('labels', it, `its labels do not fit its state (${(it.labels ?? []).length ? list(it.labels) : 'none'}): the next labels pass would ${parts.join(' and ')}`, own);
      }
    }

    for (const n of dependsOn(it.body)) {
      const dep = issues.get(n);
      if (!dep) add('dead-dependency', it, `it waits for #${n}, which is not an Issue (a PR/MR, a typo or a deleted Issue)`, `remove #${n} from its «Depends on», or replace it with the right Issue (the Coach's word)`);
      else if (!dep.open && !dep.merged) add('dead-dependency', it, `it waits for #${n}, which is closed without a merged PR/MR that closed it (for example closed as not planned), so it will never count as merged`, `remove #${n} from its «Depends on», or replace it (the Coach's word)`);
    }

    const w = work.get(it.number);
    if ((it.labels ?? []).includes(LABELS.progress.name) && w && !w.branch && !w.commits && !w.openPr) {
      add('empty-start', it, `it is «${LABELS.progress.name}» but has no branch, no commit and no open PR/MR: nothing was started`, `send it back to «${LABELS.assigned.name}»`);
    }

    const left = interrupted.get(it.number);
    const h = left ? null : holders.get(it.number);
    const step = waitingStep(it, steps.get(it.number));
    if (step && (left || h?.gone)) {
      add('waits-for-steps', it, `it waits for the person's step ${step.current} of ${step.total}: ${step.do}. Its session ended on purpose, so the work is not resumed before the last step is done`, `nothing to apply: the person does the step (the Coach's /huddle-steps asks it), and the Issue goes on when the list is done`);
    } else {
      if (left) add('interrupted', it, interruptedCause(left, waitingFor(it, managed, openPrs, parked)), `post a request to resume it, so a Player session goes on with that work (the Coach's word)`);
      if (h?.gone) add('gone-holder', it, `it is held by ${h.who ?? 'a session or machine'}, which no longer answers`, `let another session take it over, or give it back (the Coach's word)`);
    }

    const bad = (it.assignees ?? []).filter((a) => !team.some((t) => same(t, a)));
    if (bad.length) add('bad-assignee', it, `its assignee ${bad.join(', ')} ${bad.length === 1 ? 'is' : 'are'} not in the team list («assignees» of huddle.json)`, `assign it to someone in the team, or add the login to the team (the Coach's word)`);
  }

  const links = managed.flatMap((it) => dependsOn(it.body).map((n) => ({ from: it.number, to: n, kind: 'dependency' })));
  const cycle = findCycle(links);
  if (cycle) {
    const { text, breakIt } = cycleText(cycle);
    const first = managed.find((it) => it.number === cycle.path[0]);
    add('circle', first, text, breakIt);
  }

  return out.sort((a, b) => a.issue - b.issue);
}

// --- Applying the fixes (Issue #471, docs/design.md §24) --------------------------------------------------------------------------------

/** The ids that `huddle unstick <issue> --apply <id>` takes a value for: `dead-dependency=<n>` and `bad-assignee=<login>`. */
export const TAKES_VALUE = new Set(['dead-dependency', 'bad-assignee']);

/**
 * The words of `--apply`: `<id>` or `<id>=<value>` become { id, value }; null when the id is not one of the nine findings, or when a value is given to a finding that takes none.
 * A value that is empty is no value.
 */
export function parseApply(spec) {
  const text = String(spec ?? '');
  const at = text.indexOf('=');
  const id = at < 0 ? text : text.slice(0, at);
  const value = at < 0 ? null : text.slice(at + 1).trim() || null;
  if (!Object.hasOwn(FINDINGS, id) || (at >= 0 && !TAKES_VALUE.has(id))) return null;
  return { id, value };
}

/** The comment every applied fix leaves on its Issue: what was stuck and what was done. */
export const fixComment = (finding, done) => `🔧 Unstuck by the Coach: ${finding.cause}.\n\nDone: ${done}\n\n<!-- huddle-unstick: ${finding.id} -->\n`;

/** Issue #517: true for the request that `--apply interrupted` posted (by its marker), which is checked again for activity before it is handed over. */
export const isResumeRequest = (body) => String(body ?? '').includes('<!-- huddle-unstick: interrupted -->');

/** Issue #515: the one comment of the `interrupted` fix: what every fix says, and the request that makes a Player session go on with the work. */
export function resumeComment(finding, done, { branch, worktree, main, uncommitted }) {
  const create = `.claude/worktrees/${branch}`;
  const where = worktree
    ? `Continue it in ${treeName(worktree, main)}, where branch ${branch} is checked out (git worktree list shows it).`
    : `Its branch ${branch} has no worktree: create it with git worktree add ${create} ${branch} (without -b) and continue it there.`;
  const keep = uncommitted && main
    ? "Commit only this Issue's own changes first (its allowed files; never a secret) and leave every other file there as it is; never reset, clean, stash or recreate the folder."
    : uncommitted
    ? 'Keep the folder as it is and commit what is there first (never a secret); never reset, clean, stash or recreate it.'
    : 'Keep its commits and whatever is in the folder; never reset, clean, stash or recreate it.';
  return `${fixComment(finding, done)}\n## Prompt for Claude Code\n\n\`\`\`text\nIssue #${finding.issue} was interrupted. ${where} ${keep} Then run the tests, finish what the Issue asks, open the PR/MR with «Closes #${finding.issue}» and run huddle labels --issue ${finding.issue}.\n\`\`\`\n`;
}

/**
 * The body with «Depends on» changed: the Issues of `remove` are taken out and `add` (a number, or null) is put in. Only that section changes; the rest of the body is kept
 * byte for byte. A line keeps its bullet and its place; a line left with no Issue goes; a section left empty says `- None`. Pure.
 */
export function editDepends(body, { remove = [], add = null } = {}) {
  const text = String(body ?? '');
  const m = /^## Depends on[ \t]*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(unfenced(text));
  if (!m) return text;
  const from = m.index + m[0].length - m[1].length;
  const section = text.slice(from, from + m[1].length);
  const gone = new Set(remove);
  const run = /^([ \t]*(?:[-*][ \t]*)?)(#\d+(?:(?:[ \t]*,[ \t]*(?:and[ \t]+)?|[ \t]+and[ \t]+|[ \t]+)#\d+)*)/;
  let kept = [];
  const out = [];
  for (const line of section.split('\n')) {
    const hit = run.exec(line.replace(/\r$/, ''));
    if (!hit) { out.push(line); continue; }
    const numbers = [...hit[2].matchAll(/#(\d+)/g)].map((x) => Number(x[1]));
    const left = numbers.filter((n) => !gone.has(n));
    kept = kept.concat(left);
    if (left.length === numbers.length) { out.push(line); continue; }
    if (left.length) out.push(`${hit[1]}${left.map((n) => `#${n}`).join(', ')}${line.slice(hit[0].length)}`);
  }
  let lines = out;
  // A new line goes after the last line with text, and after the blank line that follows the heading when the section has no text.
  const put = (line) => {
    const at = Math.max(lines.findLastIndex((l) => l.trim() !== ''), lines[0]?.trim() === '' ? 0 : -1) + 1;
    lines = [...lines.slice(0, at), `${line}${section.includes('\r\n') ? '\r' : ''}`, ...lines.slice(at)];
  };
  if (add !== null && !kept.includes(add)) { kept.push(add); put(`- #${add}`); }
  if (!kept.length) put('- None');
  return text.slice(0, from) + lines.join('\n') + text.slice(from + section.length);
}
