// Huddle: the Coach pauses an Issue (Issue #291, docs/design.md §24). The comment on the Issue is authoritative: it has a visible line and a hidden marker,
// and a resume comment with its own marker ends it. The labels pass projects that state onto the board. The newest of the two wins, as the newest claim does for machines (machine.mjs).
const PAUSED = /<!--\s*huddle-paused\s*-->/;
const STARTED_MARKER = '<!-- huddle-paused-started -->';
const STARTED = /<!--\s*huddle-paused-started\s*-->/;
const RESUMED = /<!--\s*huddle-resumed\s*-->/;
const LINE = /Paused by the Coach:[ \t]*([^\r\n<]*)/;

/** The comment that pauses an Issue. */
export const pauseBody = (reason, { started = false } = {}) => `⏸️ Paused by the Coach: ${String(reason ?? '').trim() || 'no reason given'}\n\n<!-- huddle-paused -->\n${started ? `${STARTED_MARKER}\n` : ''}`;

/** Record the started state on an older pause without rewriting its reason or changing its place in the history. */
export const recordPauseStarted = (body) => `${String(body).trimEnd()}\n${STARTED_MARKER}\n`;

/** The comment that ends the pause. */
export const resumeBody = () => '▶️ Resumed by the Coach\n\n<!-- huddle-resumed -->\n';

/**
 * Where the pause of an Issue stands, from its comments: { paused: true, reason }, { paused: false, reason: null } (resumed), or null (never
 * paused). The newest marker wins; a tie goes to the later in the list. A recorded start survives later pauses and resumes.
 * With `manager`, only that login's comments count. Include the winning comment when reconciling older pause records.
 */
export function newestPause(comments, { manager = null, includeComment = false } = {}) {
  let best = null;
  let comment = null;
  let at = '';
  let started = false;
  for (const c of comments ?? []) {
    if (manager && String(c.author ?? '').toLowerCase() !== String(manager).toLowerCase()) continue;
    const text = String(c.body ?? '');
    const paused = PAUSED.test(text);
    if (!paused && !RESUMED.test(text)) continue;
    if (paused && STARTED.test(text)) started = true;
    const when = String(c.createdAt ?? '');
    if (best === null || when >= at) {
      best = paused ? { paused: true, reason: LINE.exec(text)?.[1].trim() || 'no reason given' } : { paused: false, reason: null };
      comment = c;
      at = when;
    }
  }
  return best && { ...best, ...(started && { started }), ...(includeComment && { comment }) };
}
