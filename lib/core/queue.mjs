// Huddle: what waits for the Coach (docs/design.md §19). Pure: no network. Neutral shapes as in issue-status.mjs.
import { dependsOn, needsTriage, reviewing, waitsForDecision } from './issue-status.mjs';

const DECISION = /^[^\p{L}\n]*Decision for the Coach\b(?:\*\*)?[ \t]*:?(?:\*\*)?[ \t]*([^\n]*)/iu;
const DECISION_FIELD = /^(?:#{1,6}\s+)?(?:[-*]\s+)?(?:\*\*)?(question|what is blocked|why|recommendation|recommended option|options?|alternatives?)(?:\*\*)?(?: *:(?:\*\*)? *(.*)| *)$/i;
const BOLD_FIELD = /^(?:[-*]\s+)?\*\*(question|what is blocked|why|recommendation|options?|alternatives?)[.:]?\*\*\s*(.*)$/i;
const ANY_BOLD_HEADING = /^(?:[-*]\s+)?\*\*[^*\n]+?[.:]\*\*(?:\s|$)/;
const RECOMMENDED_MARK = /\s*(?:\*\*)?\(Recommended\)(?:\*\*)?\s*/i;
const OPTION = /^(?:[-*]\s+)?(?:\*\*)?(?:[A-Z][.)·:]|\d+[.)])\s/;

/** The newest decision's explicit fields, with a fallback for older comments that begin with prose. */
export function decisionDetails(comments) {
  let newest = null;
  let heading;
  for (const comment of comments) {
    const body = String(comment.body ?? '').replace(/\r\n/g, '\n').trimStart();
    const match = DECISION.exec(body);
    if (!match || (Date.parse(comment.createdAt) || 0) < (Date.parse(newest?.createdAt) || 0)) continue;
    newest = { body, createdAt: comment.createdAt };
    heading = match;
  }
  if (!newest) return { question: null, why: null, recommendation: null, at: null };

  const sections = { intro: [], question: [], 'what is blocked': [], why: [], recommendation: [] };
  let section = 'intro';
  let marked = null;
  for (const line of newest.body.slice(heading[0].length).split('\n')) {
    const field = DECISION_FIELD.exec(line.trim()) ?? BOLD_FIELD.exec(line.trim());
    if (field) {
      section = field[1].toLowerCase();
      if (section === 'recommended option') section = 'recommendation';
      if (field[2]) sections[section]?.push(field[2]);
    } else if (OPTION.test(line.trim())) {
      section = '';
      if (marked === null && RECOMMENDED_MARK.test(line)) marked = line.trim().replace(RECOMMENDED_MARK, ' ').split(/\*{0,2}Trade-?offs?\b/i)[0];
    } else if (/^#{1,6}\s/.test(line.trim()) || ANY_BOLD_HEADING.test(line.trim())) {
      section = '';
    } else {
      sections[section]?.push(line);
    }
  }
  const plain = (value) => value.replace(/\*\*|__/g, '').trim();
  const text = (name) => plain(sections[name].join('\n'));
  const intro = text('intro').split(/\n[ \t]*\n/);
  const inline = heading[1].trim();
  const introQuestion = intro.find((paragraph) => paragraph.endsWith('?'));
  return {
    question: text('question') || inline || introQuestion || null,
    why: text('what is blocked') || text('why') || intro.filter((paragraph) => paragraph !== introQuestion).join('\n\n') || null,
    recommendation: text('recommendation') || plain(marked ?? '').replace(/^[-*]\s+/, '') || null,
    at: newest.createdAt ?? null,
  };
}

/** Shared fields for waiting decisions and steps, using the same Issue listing and hold edges as the queue. */
export function questionContext({ detail, milestone, holds = [], titles, now }) {
  const at = Date.parse(detail.at);
  return {
    milestone: milestone ?? null,
    heldWork: holds.map((issue) => ({ issue, title: titles.get(issue) ?? '' })),
    question: detail.question,
    why: detail.why,
    recommendation: detail.recommendation ?? null,
    ageMs: Number.isFinite(at) ? Math.max(0, now - at) : null,
  };
}

/**
 * The open Issues that wait for the Coach, sorted by Issue number, one item each:
 *   triage    the label `needs triage` (a raw report);
 *   decision  the label `needs decision` and no answer yet (request state null);
 *   review    an open non-draft PR/MR (`openPrs`: their numbers) and request state null. Like `plan`, only for a managed Issue (one with a «Depends on» section).
 * An Issue is listed once, in that order. A pending or taken request is the Player's turn. `requests`: Issue number -> requestState (missing = null).
 * Labels are the core names (the CLI translates renames first). A `review` item carries `pr`, the first open PR/MR that resolves the Issue.
 */
export function waitingFor({ open = [], openPrs = new Set(), requests = new Map() } = {}) {
  const out = [];
  for (const it of open) {
    const base = { issue: it.number, title: it.title ?? '' };
    const request = requests.get(it.number) ?? null;
    if (needsTriage(it)) out.push({ ...base, waits: 'triage' });
    else if (waitsForDecision(it) && request === null) out.push({ ...base, waits: 'decision' });
    else if (waitsForDecision(it)) continue; // answered: the Player's turn
    else if (request === null && dependsOn(it.body) !== null && reviewing(it, openPrs)) out.push({ ...base, waits: 'review', pr: it.reviews.find((n) => openPrs.has(n)) });
  }
  return out.sort((a, b) => a.issue - b.issue);
}
