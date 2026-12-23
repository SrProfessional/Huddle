// Huddle: which of a Player's assigned Issues start now and which wait, by files and by how many run at once (Issues #164 and #569, docs/design.md §24). Pure: the
// caller gives the active Issues (in progress, or with changes requested) and the candidates (assigned, ready, no stop label, not a Design Issue).
import { allowedFilesOf } from './effort.mjs';
import { DISK_WHY, hasRoom, roomWhy } from './limit.mjs';
import { needsTool, toolWait } from './tool-slot.mjs';

/**
 * Issue #318: an interrupted Issue of this login (`interrupted`) does not wait for the active Issue of ANOTHER login (`forLogin`) that has a higher number: the other side
 * is read the same way, so it sees this lower number as the holder and waits. Without it each side would wait for the other and neither would resume. Pure.
 */
export const yields = (candidate, holder) => Boolean(candidate.interrupted && holder.forLogin && holder.number > candidate.number);

/**
 * Issue #318: the circles of interrupted Issues across logins that `yields` breaks, as texts: the interrupted Issue (`mine`, a list of Issues) and the foreign holders
 * (`foreign`, Issues with `forLogin`) that share an allowed file with it and have a higher number. Pure.
 */
export function crossLoginCircles({ mine = [], foreign = [], login = '' } = {}) {
  const out = [];
  for (const it of mine.filter((i) => i.interrupted)) {
    const files = allowedFilesOf(it.body);
    for (const f of foreign.filter((x) => yields(it, x))) {
      const file = allowedFilesOf(f.body).find((p) => files.includes(p));
      if (!file) continue;
      // Issue #329: the circle wording only for the two-way case (the foreign Issue is interrupted too, so each side yields to the other); a plainly active one just waits.
      out.push(f.interrupted
        ? `interrupted in a circle across logins: #${it.number} (${login}) and #${f.number} (${f.forLogin}) share ${file}; #${it.number} goes first (the lower number), #${f.number} waits for it`
        : `#${f.number} waits for #${it.number}, which runs for ${login}: they share ${file} and #${it.number} has the lower number`);
    }
  }
  return out;
}

/**
 * { start: [Issue], wait: [{ issue, why }], used, limit }. Order: blocking bugs first, then the oldest. Issue #569: each active Issue counts one, whatever its
 * effort, and an Issue goes in while they stay within `limit` (the person's number, `huddle limit`; null: no limit). Two Issues that share an allowed file never run
 * at once. A wait for a shared file carries `clash: { with, file }` (Issue #250: the board shows it as `blocked` when `with` is active work) and is said before the
 * room, so the board, which knows no limit, and `huddle next` name the same Issues. A wait for room alone carries `room: true`. Issue #570: with `hold` (the disk is
 * almost full) nothing starts, and what no file holds waits with `disk: true`. A candidate with `first` (its person's steps are done) goes before all the others.
 */
// Issue #339: an Issue that lists `- Editor: <tool>` under `## Needs` uses the main checkout, one slot per login (lib/core/tool-slot.mjs). `toolHolders` are the Issues of this login whose test steps are
// still open (they hold the slot); `toolBlocksOthers: false` is for a resume, which is not a start. The tool rule runs before the files and room rules.
export function schedule({ active = [], candidates = [], limit = null, hold = false, toolHolders = [], toolBlocksOthers = true, toolNotes = {} }) {
  // Issue #283: an active Issue that runs on another machine (`elsewhere`: that machine's name) uses none of this machine's room, but its files still hold.
  // Issue #291: a parked Issue (paused, waiting for a decision or for a dependency) uses no room either; its files hold only when the caller says so (`holds`: it has a branch with commits).
  // Issue #313: an active Issue of ANOTHER login (`forLogin`: that login) holds its files against this one's candidates but uses none of this login's room.
  // Issue #303: an active Issue that waits only for a file (`fileWait`) uses no room either, and keeps holding its files and its place.
  // Issue #570: nor one that waits for the person's steps (`stepsWait`): no subagent works on it. Its files hold.
  const running = active.filter((i) => !i.parked || i.holds).map((i) => ({ number: i.number, stepsWait: Boolean(i.stepsWait), counts: !(i.elsewhere || i.parked || i.fileWait || i.stepsWait || i.forLogin), files: allowedFilesOf(i.body), elsewhere: i.elsewhere ?? null, parked: i.parked ?? null, forLogin: i.forLogin ?? null }));
  let used = running.filter((r) => r.counts).length;
  const start = [];
  const wait = [];
  const holders = [...toolHolders];
  const ordered = [...candidates].sort((a, b) => (Number(Boolean(b.first)) - Number(Boolean(a.first))) || (Number(Boolean(b.blocking)) - Number(Boolean(a.blocking))) || a.number - b.number);
  for (const it of ordered) {
    const files = allowedFilesOf(it.body);
    const tool = needsTool(it.body) !== null;
    const toolWhy = toolWait({ candidate: { number: it.number, needsTool: tool }, holders, active: running.filter((r) => !r.stepsWait), blocksOthers: toolBlocksOthers, notes: toolNotes });
    if (toolWhy) { wait.push({ issue: it.number, why: toolWhy }); continue; }
    const clash = running.find((r) => !yields(it, r) && r.files.some((f) => files.includes(f)));
    if (clash) {
      const file = clash.files.find((f) => files.includes(f));
      wait.push({ issue: it.number, why: clash.forLogin ? `shares ${file} with #${clash.number}, which runs for ${clash.forLogin}${clash.parked ? ` (${clash.parked})` : ''}: it waits until that one is done` : clash.elsewhere ? `shares ${file} with #${clash.number}, last recorded on ${clash.elsewhere} (activity unverified)` : clash.parked ? `shares ${file} with #${clash.number}, which is ${clash.parked}: it waits until that one is done` : `shares ${file} with #${clash.number}: it waits until that one is done`, clash: { with: clash.number, file } });
      continue;
    }
    if (hold) {
      wait.push({ issue: it.number, why: DISK_WHY, disk: true });
      continue;
    }
    if (!hasRoom(used, limit)) {
      wait.push({ issue: it.number, why: roomWhy(limit), room: true });
      continue;
    }
    start.push(it);
    if (tool && !holders.includes(it.number)) holders.push(it.number);
    running.push({ number: it.number, files });
    used += 1;
  }
  return { start, wait, used, limit };
}

/**
 * Issue #302: a circle of waits. `links` are `{ from, to, kind: 'dependency' | 'file', file? }` («from» waits for «to»). Returns the first circle
 * found, `{ path: [a, b, c, a], links: [...] }` in walking order, or null when no chain comes back to where it began. Pure.
 */
export function findCycle(links) {
  const next = new Map();
  for (const l of links) next.set(l.from, [...(next.get(l.from) ?? []), l]);
  const done = new Set();
  const walk = (node, trail) => {
    const at = trail.findIndex((l) => l.from === node);
    if (at >= 0) { const ring = trail.slice(at); return { path: [...ring.map((l) => l.from), node], links: ring }; }
    if (done.has(node)) return null;
    for (const l of next.get(node) ?? []) {
      const found = walk(l.to, [...trail, l]);
      if (found) return found;
    }
    done.add(node);
    return null;
  };
  for (const start of [...next.keys()].sort((a, b) => a - b)) {
    const found = walk(start, []);
    if (found) return found;
  }
  return null;
}

/** Issue #302: the circle in words and the link the Coach can break: a file link by pausing its holder (a pause frees its files), else a dependency. */
export function cycleText(cycle) {
  const ring = cycle.path.map((n) => `#${n}`).join(' → ');
  const file = cycle.links.find((l) => l.kind === 'file');
  const breakIt = file
    ? `pause #${file.to} (a paused Issue frees its files, so #${file.from} no longer waits for ${file.file}) or reorder the Issues`
    : `change the «Depends on» of #${cycle.links[0].from}, which waits for #${cycle.links[0].to}`;
  return { text: `circular wait: ${ring}`, breakIt: `to break it, ${breakIt}` };
}

/**
 * Issue #303: which active Issues really wait only for a file. `links` are `{ from, to, file }` («from» cannot go on because «to» holds `file`).
 * Returns `{ waiting: [link], circles: [text] }`. Two Issues never wait for each other: a circle is resolved by the order the scheduler already
 * uses (the older Issue number goes first, so its link in the circle is dropped) and `circles` says so. A holder that itself waits does not
 * count, so the Issue behind it is not a file wait. Pure.
 */
export function settleFileWaits(links) {
  let rest = [...links];
  const circles = [];
  const ringOf = () => findCycle(rest.map((l) => ({ ...l, kind: 'file' })));
  for (let ring = ringOf(); ring; ring = ringOf()) {
    const first = Math.min(...ring.links.map((l) => l.from));
    const at = ring.links.findIndex((l) => l.from === first);
    const order = [...ring.links.slice(at), ...ring.links.slice(0, at)].map((l) => l.from);
    circles.push(`file waits in a circle: ${[...order, first].map((n) => `#${n}`).join(' → ')}; #${first} goes first (the older Issue), the others wait for it`);
    const cut = ring.links[at];
    rest = rest.filter((l) => !(l.from === cut.from && l.to === cut.to && l.file === cut.file));
  }
  const waits = new Map();
  const isWaiting = (n) => {
    if (!waits.has(n)) waits.set(n, rest.some((l) => l.from === n && !isWaiting(l.to)));
    return waits.get(n);
  };
  return { waiting: rest.filter((l) => isWaiting(l.from) && !isWaiting(l.to)), circles };
}
