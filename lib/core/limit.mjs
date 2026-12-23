// Huddle: how many subagents may work at once on this computer (Issue #568, docs/design.md §24). One number per person and machine, kept in the
// shared folder (~/.huddle) for all the repos. Issue #569: it is what holds work back, nothing else does. Pure functions: the CLI gives the saved text and the size of the machine, { cores, memory in bytes }.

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

/** `huddle limit [<n> | none | reset] [--json]`: { json, action: 'show' | 'set' | 'reset', limit? } (limit null: no limit), or null when a value is not allowed. */
export function limitRequest(args) {
  const json = args.includes('--json');
  const [value, ...more] = args.filter((a) => a !== '--json');
  if (more.length) return null;
  if (value === undefined) return { json, action: 'show' };
  if (value === 'reset') return { json, action: 'reset' };
  if (value === 'none') return { json, action: 'set', limit: null };
  return /^\d+$/.test(value) && isChoice(Number(value)) ? { json, action: 'set', limit: Number(value) } : null;
}

export const LIMIT_ALLOWED = `Use a whole number from 1 to ${LARGEST_CHOICE}, none (no limit) or reset (back to the recommended number).`;

/** What the file holds: a number, null for no limit, or nothing at all (`limit` undefined) for the recommended one. */
export const limitRecord = (limit) => `${JSON.stringify({ limit })}\n`;

/** The person's choice in the file: { limit }, or null when there is none or the file cannot be understood. */
function choiceIn(text) {
  try {
    const { limit } = JSON.parse(text);
    return limit === null || isChoice(limit) ? { limit } : null;
  } catch { return null; }
}

/** The number in use (`limit`, null for no limit), whether the person chose it, and the recommended one with its reason. */
export function limitState(text, machine) {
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
  };
}

export function limitText({ limit, chosen, recommended, reason }) {
  return [
    `Subagents at once on this computer: ${limit ?? 'no limit'} (${chosen ? 'chosen by you, for all your repos here' : 'the recommended number; nothing was chosen'}).`,
    `Recommended: ${recommended} (${reason}).`,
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
