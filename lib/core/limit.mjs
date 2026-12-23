// Huddle: how many subagents may work at once on this computer (Issue #568, docs/design.md §24). One number per person and machine, kept in the
// shared folder (~/.huddle) for all the repos. Issue #569: it is what holds work back, nothing else does. Pure functions: the CLI gives the saved text and the size of the machine, { cores, memory in bytes }.
// Issue #570: the state of the computer (free disk, load, memory), which holds new work back only when the disk is almost full.
import { clock } from './resume.mjs';

const FEWEST = 2; // the recommended number never goes below this one, also on a small machine
const MOST = 16; // nor above this one
const CORES_EACH = 2;
const GB_EACH = 3;
const LARGEST_CHOICE = 999; // anyone who wants more means «none»

const gbOf = (memory) => Math.floor(memory / 1024 ** 3) || 0;
const known = (size) => Number(size) > 0;

/** The memory this process can use: a container's own limit (`process.constrainedMemory()`) when it is below the machine's; 0 or a huge number there means no limit. */
export const usableMemory = ({ total, constrained }) => (known(constrained) && !(constrained >= total) ? constrained : total);
const isChoice = (n) => Number.isInteger(n) && n >= 1 && n <= LARGEST_CHOICE;

/** The number for a machine nobody chose one for. A machine that does not say its size gets the lowest. */
export function recommendedLimit({ cores, memory }) {
  const fits = Math.min(Math.floor(cores / CORES_EACH), Math.floor(gbOf(memory) / GB_EACH)) || 0;
  return Math.min(MOST, Math.max(FEWEST, fits));
}

/** `huddle limit [<n> | none | reset | --anyway [off]] [--json]`: { json, action: 'show' | 'set' | 'reset' | 'anyway' | 'anyway-off', limit? } (limit null: no limit), or null when a value is not allowed. */
export function limitRequest(args) {
  const json = args.includes('--json');
  const [value, ...more] = args.filter((a) => a !== '--json');
  if (value === '--anyway' && more.length === 1 && more[0] === 'off') return { json, action: 'anyway-off' };
  if (more.length) return null;
  if (value === undefined) return { json, action: 'show' };
  if (value === 'reset') return { json, action: 'reset' };
  if (value === 'none') return { json, action: 'set', limit: null };
  if (value === '--anyway') return { json, action: 'anyway' };
  return /^\d+$/.test(value) && isChoice(Number(value)) ? { json, action: 'set', limit: Number(value) } : null;
}

export const LIMIT_ALLOWED = `Use a whole number from 1 to ${LARGEST_CHOICE}, none (no limit), reset (back to the recommended number) or, alone, --anyway (new work starts for 24 hours also with the disk almost full) or --anyway off.`;

/** What the file holds: a number, null for no limit, or nothing at all (`limit` undefined) for the recommended one. */
export const limitRecord = (limit) => `${JSON.stringify({ limit })}\n`;

/** The person's choice in the file: { limit }, or null when there is none or the file cannot be understood. */
function choiceIn(text) {
  try {
    const { limit } = JSON.parse(text);
    return limit === null || isChoice(limit) ? { limit } : null;
  } catch { return null; }
}

/** The number in use (`limit`, null for no limit), whether the person chose it, and the recommended one with its reason. `anywayUntil` (ms): the running --anyway, if any. */
export function limitState(text, machine, anywayUntil = null) {
  const choice = choiceIn(text);
  const recommended = recommendedLimit(machine);
  const { cores, memory } = machine;
  const memoryGb = known(memory) ? gbOf(memory) : null;
  const size = `${known(cores) ? `${cores} core${cores === 1 ? '' : 's'}` : 'cores that could not be read'} and ${memoryGb === null ? 'memory that could not be read' : `${memoryGb || 'less than 1'} GB of memory`}`;
  return {
    limit: choice ? choice.limit : recommended,
    chosen: choice !== null,
    recommended,
    cores,
    memoryGb,
    reason: known(cores) && known(memory) ? `${size}: one per ${CORES_EACH} cores or one per ${GB_EACH} GB, the lower of the two, from ${FEWEST} to ${MOST}` : `${size}: the lowest number`,
    ...(anywayUntil && { anywayUntil: new Date(anywayUntil).toISOString() }),
  };
}

/** Issue #570: the number is not a total: Huddle counts the Issues, the reviews and each repo on their own. */
const apartText = (limit) => `This is not one total for the computer: up to ${limit} Issue${limit === 1 ? '' : 's'} and, apart, up to ${limit} review${limit === 1 ? '' : 's'}, in each repo.`;

/** The same in few words, for the line of every session start (Issue #579). */
export function reminderText({ limit, chosen }) {
  if (limit === null) return 'there is no limit of subagents at once on this computer';
  const each = limit === 1 ? 'one subagent at a time works on Issues and, apart, one on reviews' : `up to ${limit} subagents work at once on Issues and, apart, up to ${limit} on reviews`;
  return `${each}, in each repo${chosen ? '' : ' (the recommended number)'}`;
}

export function limitText({ limit, chosen, recommended, reason, anywayUntil }) {
  return [
    `Subagents at once on this computer: ${limit ?? 'no limit'} (${chosen ? 'chosen by you, for all your repos here' : 'the recommended number; nothing was chosen'}).`,
    `Recommended: ${recommended} (${reason}).`,
    ...(limit === null ? [] : [apartText(limit)]),
    anywayUntil
      ? `New work may start here with the disk almost full until ${clock(Date.parse(anywayUntil))} (huddle limit --anyway; to stop it now: huddle limit --anyway off).`
      : 'Go on anyway with the disk almost full: off (on for 24 hours: huddle limit --anyway).',
    'Change it with: huddle limit <n> | none | reset',
  ].join('\n');
}

// --- what holds work back (Issue #569): each active Issue, and each review that runs, counts one -----------------------------------------

export const hasRoom = (used, limit) => limit === null || used < limit;
/** How many more fit; null when there is no limit. */
export const roomLeft = (used, limit) => (limit === null ? null : Math.max(0, limit - used));
export const CHANGE_LIMIT = 'to change it: huddle limit <n>';
export const atOnce = (limit) => (limit === 1 ? 'one at a time here' : `up to ${limit} at once here`);
/** Why an Issue waits when nothing else holds it. */
export const roomWhy = (limit) => `waits only for room: ${atOnce(limit)} (${CHANGE_LIMIT})`;

/** The sentence that goes with a choice above the recommended number, or null. The choice is saved all the same. */
export function limitWarning({ limit, recommended }) {
  if (limit !== null && limit <= recommended) return null;
  return `${limit === null ? 'With no limit' : `With more than the recommended ${recommended}`} this computer may get slow, and each Issue uses disk.`;
}

/** Why the choice could not be saved, for a person: the system's own words help nobody. */
export function notSavedText(error) {
  const why = { ENOSPC: 'the disk is full', EDQUOT: 'the disk is full', EROFS: 'that folder is read-only', EACCES: 'Huddle may not write there', EPERM: 'Huddle may not write there', EBUSY: 'another program holds the file' }[error?.code];
  return `your choice could not be saved in the .huddle folder of your home folder${why ? `: ${why}` : ''}. Nothing changed.`;
}

/** The keys of huddle.json that held work back before `huddle limit` (Issue #569). They stay valid and limit nothing. */
export const oldLimitKeys = (config) => ['capacity', 'capacity_per_person', 'review_capacity'].filter((key) => config[key] !== undefined);

// --- the state of the computer (Issue #570): only an almost full disk holds new work back; a slow computer is said and stops nothing -----------

const MIN_FREE_GB = 5; // decimal GB, as Huddle writes every size of the disk
const AGAIN_GB = 6; // work held for the disk starts again only here, so a disk that moves around 5 GB does not start and stop it all the time (Issue #571)
const LOAD_PER_CORE = 2;
const LEAST_MEMORY = 0.1;
const LEAST_TEMP = 0.1;
const ANYWAY_MS = 24 * 60 * 60 * 1000;
const CLEAR_GB = 2 * MIN_FREE_GB;
const CLEAR_MS = 60 * 60 * 1000;

/** What `huddle limit --anyway` saves, in a file of its own: so neither choice erases the other, also when two sessions write at once. */
export const anywayRecord = (now) => `${JSON.stringify({ until: now + ANYWAY_MS })}\n`;
/** `huddle limit --anyway off`. */
export const ANYWAY_OFF = '{}\n';
/** Until when (ms) new work may start whatever the disk says, or null: none, ended, or a date that no --anyway of this clock could have left. */
export function anywayUntil(text, now) {
  try {
    const { until } = JSON.parse(text);
    return Number.isFinite(until) && until > now && until - now <= ANYWAY_MS ? until : null;
  } catch { return null; }
}

/** The free bytes of one `fs.statfs` answer for a person who is not the administrator, or null when it says nothing (some mounted folders give zeros). */
export function freeBytes(stats) {
  const free = stats?.bavail * stats?.bsize;
  return known(stats?.blocks) && Number.isFinite(free) ? Math.max(0, free) : null;
}

/**
 * Issue #571: a temporary folder on a disk smaller than 5 GB in total (some Linux computers keep it in memory) can never have 5 GB free, so it holds nothing.
 * { free, total } in bytes for one of those, or null for any other disk.
 */
export function smallDisk(stats) {
  const free = freeBytes(stats);
  const total = stats?.blocks * stats?.bsize;
  return free !== null && total < MIN_FREE_GB * 1e9 ? { free, total } : null;
}
const sizeText = (bytes) => (bytes >= 1e9 ? `${Math.floor(bytes / 1e8) / 10} GB` : `${Math.floor(bytes / 1e6)} MB`);

/**
 * Whether `process.availableMemory()` really is what the system can give. On macOS, before libuv 1.52, it is only the free pages, as `os.freemem()` always is: a
 * healthy Mac keeps few of those, so it would warn all the time. Elsewhere both count what the system can give back.
 */
export function tellsAvailable({ platform, uv }) {
  if (platform !== 'darwin') return true;
  const [major, minor] = String(uv ?? '').split('.').map(Number);
  return major > 1 || (major === 1 && minor >= 52);
}

/** Why one Issue or review waits for the disk. It has no figure on purpose: the watches wake when a reason changes, and the free space changes all the time. */
export const DISK_WHY = `waits for disk space: less than ${MIN_FREE_GB} GB is free on this computer, or it was and is not back to ${AGAIN_GB} GB yet (to go on anyway: huddle limit --anyway)`;

/**
 * { freeGb, minFreeGb, load, cores, memoryPercent, holds, why?, note?, slow?, temp?, anywayUntil? }, or null when the computer said nothing. `holds`: no new Issue or review
 * starts, and `why` says it; `note`: the disk is as low, and the person said to go on. `slow` warns and stops nothing. What cannot be read is null and counts as
 * fine. `disks`: the free bytes where the repo and the temporary folder live; `temp`: that folder's disk when it is a small one (`smallDisk`), which only warns (`temp`);
 * `held`: work was already held for the disk, so it starts again with 6 GB; `load`: the average of the last minute; `available` and `memory` in bytes.
 */
export function computerState({ disks = [], temp = null, held = false, load, cores, available, memory, until = null }) {
  const free = disks.filter((d) => d !== null);
  if (!disks.length && !known(load) && !known(available)) return null;
  const lowest = free.length ? Math.min(...free) : null;
  const low = lowest !== null && lowest < MIN_FREE_GB * 1e9;
  const holds = !until && (low || (held && lowest !== null && lowest < AGAIN_GB * 1e9));
  const freeGb = lowest === null ? null : Math.floor(lowest / 1e8) / 10; // rounded down, so it never reads «5 GB» while it holds
  const loadNow = known(load) && known(cores) ? Math.round(load * 10) / 10 : null;
  const share = known(available) && known(memory) ? Math.min(1, available / memory) : null;
  const memoryPercent = share === null ? null : Math.floor(share * 100);
  const slow = [
    ...(loadNow !== null && load > LOAD_PER_CORE * cores ? [`load ${loadNow} on ${cores} core${cores === 1 ? '' : 's'}`] : []),
    ...(share !== null && share < LEAST_MEMORY ? [`${memoryPercent}% of its memory available`] : []),
  ];
  const only = `only ${freeGb || 'less than 0.1'} GB of disk is free on this computer`;
  return {
    freeGb, minFreeGb: MIN_FREE_GB, load: loadNow, cores: known(cores) ? cores : null, memoryPercent, holds,
    ...(holds && { why: `${only}${low ? ` and new work needs ${MIN_FREE_GB} GB` : `; it was under ${MIN_FREE_GB} GB, and work starts again with ${AGAIN_GB} GB`}, so no new Issue or review starts; what already runs goes on. Free some space (huddle clean removes the worktrees of finished Issues) or go on anyway for 24 hours: huddle limit --anyway` }),
    ...(low && !holds && { note: `${only}; new work starts all the same until ${clock(until)}, as you chose (huddle limit --anyway)` }),
    ...(slow.length && { slow: `this computer is slow now: ${slow.join(' and ')}. Nothing stops; fewer subagents at once would help (huddle limit <n>)` }),
    ...(temp && temp.free < LEAST_TEMP * temp.total && { temp: `the temporary folder is almost full: ${sizeText(temp.free)} free of ${sizeText(temp.total)}. Nothing stops, but a command may fail there` }),
    ...(until && { anywayUntil: new Date(until).toISOString() }),
  };
}

/**
 * The Coach's watch tells a stop for the disk once. `told` is its record, { at, roomSince? } in ms, or null when no stop was told; this gives the record after one more
 * look. A stop ends with clear room (10 GB free, or an hour in which the disk holds nothing), so free space that goes back and forth is one stop, and with --anyway, whose end
 * is a new one. A disk that cannot be read changes nothing.
 */
export function stopStillTold(told, computer, now) {
  if (!Number.isFinite(told?.at)) return null;
  if (!computer || computer.freeGb === null) return told;
  if (computer.holds) return { at: told.at };
  if (computer.note || computer.freeGb >= CLEAR_GB) return null;
  const roomSince = Number.isFinite(told.roomSince) ? told.roomSince : now;
  return now - roomSince >= CLEAR_MS ? null : { at: told.at, roomSince };
}

/** The lines of `next` and `queue`: only what a person must know. */
export const computerLines = (c) => [...(c?.why || c?.note ? [`Disk: ${c.why ?? c.note}.`] : []), ...(c?.temp ? [`Disk: ${c.temp}.`] : []), ...(c?.slow ? [`Computer: ${c.slow}.`] : [])];
/** The lines of `status` and `doctor`: [{ mark, name, detail }], the disk always. */
export function computerReport(c) {
  if (!c) return [];
  const disk = c.why ?? c.note;
  return [
    { mark: disk ? '⚠' : '✔', name: 'disk', detail: disk ?? (c.freeGb === null ? 'the free space could not be read; it holds nothing back' : `${c.freeGb} GB free`) },
    ...(c.temp ? [{ mark: '⚠', name: 'temporary folder', detail: c.temp }] : []),
    ...(c.slow ? [{ mark: '⚠', name: 'computer', detail: c.slow }] : []),
  ];
}
