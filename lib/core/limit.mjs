// Huddle: how many subagents may work at once on this computer (Issue #568, docs/design.md §24). One number per person and machine, kept in the
// shared folder (~/.huddle) for all the repos. Pure functions: the CLI gives the saved text and the size of the machine, { cores, memory in bytes }.

const FEWEST = 2; // the recommended number never goes below this one, also on a small machine
const MOST = 16; // nor above this one
const CORES_EACH = 2;
const GB_EACH = 3;
const LARGEST_CHOICE = 999; // anyone who wants more means «none»

const gbOf = (memory) => Math.floor(memory / 1024 ** 3) || 0;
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
  const memoryGb = gbOf(machine.memory);
  return {
    limit: choice ? choice.limit : recommended,
    chosen: choice !== null,
    recommended,
    cores: machine.cores,
    memoryGb,
    reason: `${machine.cores} cores and ${memoryGb} GB of memory: one per ${CORES_EACH} cores or one per ${GB_EACH} GB, the lower of the two, from ${FEWEST} to ${MOST}`,
  };
}

export function limitText({ limit, chosen, recommended, reason }) {
  return [
    `Subagents at once on this computer: ${limit ?? 'no limit'} (${chosen ? 'chosen by you, for all your repos here' : 'the recommended number; nothing was chosen'}).`,
    `Recommended: ${recommended} (${reason}).`,
    'Change it with: huddle limit <n> | none | reset',
  ].join('\n');
}
