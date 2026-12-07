// Huddle: the coding harness an Issue requires, shown as read-only labels (Issue #484, docs/design.md §22). Pure: no I/O.
//
// An Issue names the harnesses it can be built with under `## Required harness`, one `- <harness name>` per line; several lines mean any one of them is fine.
// `- None`, an empty section or no section means any harness will do. The label of a harness is `harness: <name>`: the PREFIX identifies these labels, never a
// fixed list, so a new harness needs no code change. They are computed by `huddle labels` from the Issue text, so a hand edit does not last.
import { unfenced } from './issue-status.mjs';
import { fitsInLabel } from './models.mjs';

export const HARNESS_PREFIX = 'harness: ';
/** The one neutral colour of every harness label, the same as the model labels. */
export const HARNESS_LABEL = { color: 'ededed' };

// GitHub label names ignore case, so two spellings of one name are one label.
const key = (name) => String(name).toLowerCase();

/** The harnesses listed under `## Required harness`, in order and without repeats; an empty list when the Issue has no such section, an empty one or `- None`. */
export function requiredHarnesses(body) {
  const text = unfenced(String(body ?? '')).replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const m = /^## Required harness[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  if (!m) return [];
  const names = m[1].split('\n')
    .map((l) => /^\s*[-*]\s+(.*\S)/.exec(l)?.[1].replace(/\s+/g, ' ').trim())
    .filter((n) => n && !/^none\.?$/i.test(n));
  return names.filter((n, i) => names.findIndex((o) => key(o) === key(n)) === i);
}

/** The required harnesses that cannot be a label, as written: a pass skips them and says so (Issue #488). */
export const unlabelableHarnesses = (body) => requiredHarnesses(body).filter((n) => !fitsInLabel(`${HARNESS_PREFIX}${n}`));

/** The label names for these harnesses: `harness: <name>`. */
export const harnessLabels = (harnesses) => [...new Set(harnesses)].map((n) => `${HARNESS_PREFIX}${n}`);

/** True for a label this module owns. */
export const isHarnessLabel = (name) => String(name).startsWith(HARNESS_PREFIX);

/** What a labels pass changes on one Issue: the harness labels to add and to remove, given its body and its current label names. Touches no other label. */
export function harnessLabelChange(body, current) {
  const wanted = harnessLabels(requiredHarnesses(body)).filter(fitsInLabel);
  const has = (current ?? []).filter(isHarnessLabel);
  const missing = (list) => { const keys = new Set(list.map(key)); return (l) => !keys.has(key(l)); };
  return { add: wanted.filter(missing(has)), remove: has.filter(missing(wanted)) };
}

/** The «needs harness: A | B» note of `huddle next`, or an empty string when any harness will do. */
export function needsHarnessText(body) {
  const harnesses = requiredHarnesses(body);
  return harnesses.length ? `needs harness: ${harnesses.join(' | ')}` : '';
}

// The two harnesses Huddle runs in, each with the spellings an Issue or a person may use (spaces, hyphens and case removed).
const HARNESS_ALIASES = { claudecode: 'claude', claude: 'claude', codex: 'codex', openaicodex: 'codex' };

/** A harness name reduced to its identity (Issue #486): an alias of Claude Code or Codex, else the name itself ignoring case and extra spaces. */
const harnessKey = (name) => {
  const plain = key(name ?? '').replace(/\s+/g, ' ').trim();
  return HARNESS_ALIASES[plain.replace(/[\s\-_]+/g, '')] ?? plain;
};

/** True when the session's harness is one of the required ones (any-of); true when the Issue requires none; false for an empty name when one is required. */
export function harnessMatches(required, session) {
  if (!required?.length) return true;
  const wanted = harnessKey(session);
  return wanted !== '' && required.some((r) => harnessKey(r) === wanted);
}
