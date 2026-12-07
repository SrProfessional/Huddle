// Huddle: why an open Issue is stuck, in plain words (Issue #470, docs/design.md §24, «Unsticking an Issue»).
// Pure: it gets the state the command already read and returns the findings. It reads nothing and writes nothing.

import { LABELS, dependsOn, needsTriage, plan, requestLabels, unfenced, waitsForDecision } from './issue-status.mjs';
import { cycleText, findCycle } from './schedule.mjs';

/** The seven findings: `safe` is a fix that is reversible and inside Huddle's own state; the others need the Coach's word. */
export const FINDINGS = {
  labels: { safe: true },
  'stale-decision': { safe: true },
  'dead-dependency': { safe: false },
  circle: { safe: false },
  'empty-start': { safe: true },
  'gone-holder': { safe: false },
  'bad-assignee': { safe: false },
};

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const list = (names) => names.map((n) => `«${n}»`).join(', ');

/**
 * `open`: every open Issue ({ number, title, labels (Huddle's own names), assignees, reviews, body }). `issues`: Map(number -> { open, merged }) for the Issues
 * under «Depends on»; a number that is not in it is not an Issue. `openPrs`: the PRs/MRs open now. `requests`: Map(number -> 'pending' | 'taken' | null), where the
 * Coach's requests stand (review-requests.mjs requestState); an Issue not in it is not judged on its request labels. `work`: Map(number -> { branch, commits,
 * openPr }) for the Issues labelled «in progress»; one not in it is not judged. `holders`: Map(number -> { gone, who }). `team`: the logins that may hold an Issue.
 * Returns [{ id, issue, cause, fix, safe }] sorted by Issue number.
 */
export function diagnose({ open = [], issues = new Map(), openPrs = new Set(), requests = new Map(), work = new Map(), holders = new Map(), team = [], parked = new Map() } = {}) {
  const managed = open.filter((it) => dependsOn(it.body) !== null && !needsTriage(it));
  const out = [];
  const add = (id, it, cause, fix) => out.push({ id, issue: it.number, cause, fix, safe: FINDINGS[id].safe });

  const stale = new Set(managed.filter((it) => waitsForDecision(it) && (requests.get(it.number) ?? null) !== null).map((it) => it.number));
  const rows = new Map(plan({ open: managed, issues, openPrs, requests, all: open, parked }).map((r) => [r.number, r]));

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

    const h = holders.get(it.number);
    if (h?.gone) add('gone-holder', it, `it is held by ${h.who ?? 'a session or machine'}, which no longer answers`, `let another session take it over, or give it back (the Coach's word)`);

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
 * The words of `--apply`: `<id>` or `<id>=<value>` become { id, value }; null when the id is not one of the seven findings, or when a value is given to a finding that takes none.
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
