// Huddle: the AI model an Issue requires, shown as read-only labels (Issue #466, docs/design.md §22). Pure: no I/O.
//
// An Issue names the models it can be built with under `## Required model`, one `- <model name>` per line; several lines mean any one of them is fine.
// `- None`, an empty section or no section means any model will do. The label of a model is `model: <name>`: the PREFIX identifies these labels, never a fixed
// list, so a new model needs no code change. They are computed by `huddle labels` from the Issue text, so a hand edit does not last.
import { unfenced } from './issue-status.mjs';

export const MODEL_PREFIX = 'model: ';
/** The one neutral colour of every model label, on both platforms. */
export const MODEL_LABEL = { color: 'ededed' };

/** The models listed under `## Required model`, in order and without repeats; an empty list when the Issue has no such section, an empty one or `- None`. */
export function requiredModels(body) {
  const text = unfenced(String(body ?? '')).replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const m = /^## Required model[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  if (!m) return [];
  const names = m[1].split('\n')
    .map((l) => /^\s*[-*]\s+(.*\S)/.exec(l)?.[1].replace(/\s+/g, ' ').trim())
    .filter((n) => n && !/^none\.?$/i.test(n));
  return [...new Set(names)];
}

// A label name has at most 50 characters on GitHub, and `gh` and GitLab split one at its commas (Issue #488); a double quote is refused the same way
// (Issue #494). One rule for both platforms.
export const LABEL_MAX = 50;
export const fitsInLabel = (label) => !/[,"]/.test(label) && [...label].length <= LABEL_MAX;

/** The required models that cannot be a label, as written: a pass skips them and says so. */
export const unlabelableModels = (body) => requiredModels(body).filter((n) => !fitsInLabel(`${MODEL_PREFIX}${n}`));

/** The label names for these models: `model: <name>`. */
export const modelLabels = (models) => [...new Set(models)].map((n) => `${MODEL_PREFIX}${n}`);

/** True for a label this module owns. */
export const isModelLabel = (name) => String(name).startsWith(MODEL_PREFIX);

/** What a labels pass changes on one Issue: the model labels to add and to remove, given its body and its current label names. Touches no other label. */
export function modelLabelChange(body, current) {
  const wanted = modelLabels(requiredModels(body)).filter(fitsInLabel);
  const has = (current ?? []).filter(isModelLabel);
  return { add: wanted.filter((l) => !has.includes(l)), remove: has.filter((l) => !wanted.includes(l)) };
}

/** The «needs model: A | B» note of `huddle next`, or an empty string when any model will do. */
export function needsModelText(body) {
  const models = requiredModels(body);
  return models.length ? `needs model: ${models.join(' | ')}` : '';
}

/** A model name reduced to its identity (Issue #468): lower case, no spaces, hyphens or dots, no leading «claude», so «Opus 5.5», «opus-5-5» and `claude-opus-5-5` are the same. */
const modelKey = (name) => String(name ?? '').toLowerCase().replace(/[\s.\-_]+/g, '').replace(/^claude/, '');

/** True when the session's model is one of the required ones (any-of); true when the Issue requires none; false for an empty session model when one is required. */
export function modelMatches(required, session) {
  if (!required?.length) return true;
  const key = modelKey(session);
  return key !== '' && required.some((r) => modelKey(r) === key);
}
