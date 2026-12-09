// Huddle: which harness's Player watch an Issue is told to (Issue #502, docs/design.md §24). Pure: no I/O.
//
// A Player keeps one watch per harness (Claude Code, Codex). An Issue that requires a harness goes only to that one; any other goes to exactly one,
// the watch that has been running longest; a resume goes first to the harness that was working on it.
import { harnessMatches, requiredHarnesses, unlabelableHarnesses } from './harness.mjs';

export const PLAYER_HARNESSES = ['claude', 'codex'];

/**
 * In Claude Code a watch ends to wake its session, which starts it again after the round. Meanwhile it keeps its place, or the other watch would be
 * told the very Issue that was just told. After this long without a new start it counts as stopped.
 */
export const WOKE_GRACE_MS = 10 * 60 * 1000;

/** Whether the record `{ at, since }` of a watch that ended to wake its session still holds its place. A restart of the computer ends it. */
export function keepsPlace(woke, { now, bootAt = null }) {
  const at = Number(woke?.at);
  return at > 0 && now - at < WOKE_GRACE_MS && !(bootAt && at < bootAt);
}

/**
 * Issue #505: the harness that was already offered an Issue, or null. `records` are `{ <harness>: { at, issues } }`, what each was last offered; `present`
 * are the harnesses still there (a watch, its live process even if silent after a sleep, or a kept place). An offer lasts as long as a kept place.
 */
export function offeredTo(issue, records, { present = [], now, bootAt = null }) {
  return present.find((tool) => records[tool]?.issues?.includes(issue) && keepsPlace(records[tool], { now, bootAt })) ?? null;
}

/**
 * The harnesses that decide the routing. A line that cannot be read (Issue #494) routes the Issue as «any», so one session still runs the
 * check that explains it to the person.
 */
export const routingRequirement = (body) => (unlabelableHarnesses(body).length ? [] : requiredHarnesses(body));

/**
 * The harness an Issue is told to, or null for nobody. `watches` are the running ones, `{ tool, since }`; `worker` is the harness that was working on it
 * on this machine; `self` is the harness of the session that asks, which counts as the newest watch while it has none (it is about to start it);
 * `offered` is the harness that was already offered it (`offeredTo`), which keeps it, so it is never offered to both (Issue #505).
 */
export function routeFor({ required = [], watches = [], worker = null, self = null, offered = null }) {
  const allowed = (tool) => harnessMatches(required, tool);
  if (offered && allowed(offered)) return offered;
  const running = watches.filter((w) => allowed(w.tool));
  if (worker && running.some((w) => w.tool === worker)) return worker;
  const oldest = [...running].sort((a, b) => a.since - b.since || a.tool.localeCompare(b.tool))[0];
  if (oldest) return oldest.tool;
  return self && allowed(self) ? self : null;
}

/** «Codex», «Codex or Cursor»: the harness names as the Issue writes them. */
export const harnessWaitText = (harnesses) => harnesses.join(' or ');
