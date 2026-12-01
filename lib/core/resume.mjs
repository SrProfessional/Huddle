// Huddle: resuming a session by itself after the usage limit resets (Issue #453, docs/design.md §26). Pure functions: the CLI keeps the state in
// the shared folder (~/.huddle, one file per machine) and the skills create the one-shot job in their own session. Nothing here reads a clock,
// a file or a transcript; the caller passes `now` and the state.

/** The session resumes one minute after the limit resets, so the reset has surely happened. */
export const RESUME_DELAY_MS = 60000;

/** The session's scheduler tools (Claude Code's session cron tool): the skills name them through the plan, not in their own text. */
export const SCHEDULER = { create: 'CronCreate', delete: 'CronDelete' };

const pad = (n) => String(n).padStart(2, '0');

/** A time in the machine's local time zone, for what the person reads: `2026-12-02 02:01`. */
export const clock = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export const resumeAtOf = (resetAt) => resetAt + RESUME_DELAY_MS;

/** The cron expression of a one-shot job at `ms` (minute hour day-of-month month *), in local time as the session cron tool reads it. */
export function cronOf(ms) {
  const d = new Date(ms);
  return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`;
}

const TIME_OF_DAY = /\b(?:resets?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\b/i;

/**
 * A reset time in ms from what a session can see: epoch seconds or milliseconds (the status line's `rate_limits.*.resets_at`), an ISO date, or the
 * limit message («resets 2am», «resets at 2:30 PM»; a time zone in brackets is ignored: it is this machine's). A time of day with no date is the next
 * one after `now`. Anything else, and any time already past, is null: a reset time is never guessed.
 */
export function parseReset(input, now) {
  let ms = null;
  const text = typeof input === 'string' ? input.trim() : input;
  if (typeof text === 'number' && Number.isFinite(text)) ms = text;
  else if (typeof text === 'string' && text) {
    if (/^\d+(\.\d+)?$/.test(text)) ms = Number(text);
    else if (/^\d{4}-\d\d-\d\d/.test(text)) ms = Date.parse(text);
    else {
      const m = TIME_OF_DAY.exec(text);
      if (m) {
        const h = Number(m[1]);
        const min = m[2] === undefined ? 0 : Number(m[2]);
        if (h >= 1 && h <= 12 && min <= 59) {
          const hour = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
          const day = new Date(now);
          day.setHours(hour, min, 0, 0);
          if (day.getTime() <= now) day.setDate(day.getDate() + 1);
          ms = day.getTime();
        }
      }
    }
  }
  if (ms === null || !Number.isFinite(ms)) return null;
  if (ms < 1e11) ms *= 1000; // seconds
  return ms > now ? Math.round(ms) : null;
}

/** What the resumed session types: the Coach's watch for Coach or Both, the Player's work for a Player. It never names a role: the resume chooses none. */
export function promptFor(role) {
  if (role === 'coach' || role === 'both') return '/huddle-watch';
  if (role === 'player') return '/huddle-play';
  return null;
}

/** The state after a new reset time: one per machine, a new one replaces the old; the scheduled jobs stay and are compared by `planResume`. */
export const setReset = (state, resetAt, now, source) => ({ scheduled: {}, ...(state ?? {}), resetAt, setAt: now, source });

/** The state after a session scheduled its one-shot job: one job per session, so a second one replaces the first. */
export const setScheduled = (state, key, job) => ({ ...(state ?? {}), scheduled: { ...(state?.scheduled ?? {}), [key]: { for: job.for, job: job.job } } });

/**
 * What a session does about its resume: { action: 'schedule' | 'replace' | 'keep' | 'none', resetAt, resumeAt, cron, prompt, replace (the job to
 * delete first), job (the kept one), reason }. Never more than one job per session: a changed reset time says to delete the old one first.
 */
export function planResume({ state, key, role, now }) {
  const resetAt = Number.isFinite(state?.resetAt) ? state.resetAt : null;
  const base = { tools: SCHEDULER, resetAt, resumeAt: null, cron: null, prompt: null, replace: null, job: null, source: state?.source ?? null };
  if (resetAt === null) return { ...base, action: 'none', reason: 'the reset time is unknown (no source gave it yet: run huddle resume --at <time>)' };
  const resumeAt = resumeAtOf(resetAt);
  const known = { ...base, resumeAt };
  if (resumeAt <= now) return { ...known, action: 'none', reason: `the recorded reset time is already past (${clock(resetAt)})` };
  const prompt = promptFor(role);
  if (!prompt) return { ...known, action: 'none', reason: 'this session has no Huddle role yet (the resume never chooses one)' };
  const have = state?.scheduled?.[key] ?? null;
  const full = { ...known, cron: cronOf(resumeAt), prompt };
  if (have && have.for === resumeAt) return { ...full, action: 'keep', job: have.job };
  if (have) return { ...full, action: 'replace', replace: have.job };
  return { ...full, action: 'schedule' };
}

/** The line of `huddle resume`, `huddle status` and `huddle doctor`. */
export function resumeText(plan) {
  const reset = plan.resetAt === null ? '' : `limit resets at ${clock(plan.resetAt)}`;
  if (plan.action === 'keep') return `resume scheduled at ${clock(plan.resumeAt)} (${reset})`;
  if (plan.action === 'schedule' || plan.action === 'replace') return `no resume scheduled yet: ${plan.action === 'replace' ? 'the reset time changed' : 'this session has not created it'} (${reset})`;
  return `no resume scheduled: ${plan.reason}`;
}

// --- the status line (Issue #455, docs/design.md §26) ---------------------------------------------------------------------------------------

/** What `huddle resume --statusline` prints when it has no reset time: never an error, the status line must not fail. */
const NEUTRAL_LINE = 'Huddle · limit reset unknown';

/**
 * The reset times in the Claude Code status line JSON (text from stdin): { resetAt, weeklyResetAt }, each in ms or null. Only `rate_limits.five_hour.resets_at`
 * and `rate_limits.seven_day.resets_at` are read; nothing else of the input is looked at, kept or printed, so no credential can leak through it.
 */
export function fromStatusLine(text, now) {
  let limits = null;
  try { limits = JSON.parse(String(text ?? '')).rate_limits ?? null; } catch { /* not JSON: nothing is known */ }
  const at = (w) => (limits && typeof limits === 'object' && typeof limits[w] === 'object' && limits[w] !== null ? parseReset(limits[w].resets_at, now) : null);
  return { resetAt: at('five_hour'), weeklyResetAt: at('seven_day') };
}

/** The one line the status line shows. */
export const statusLineText = (resetAt) => (Number.isFinite(resetAt) ? `Huddle · limit resets ${clock(resetAt)} · resume ${clock(resumeAtOf(resetAt))}` : NEUTRAL_LINE);

const MARK = 'resume --statusline';

/**
 * The opt-in offer of setup and update: the `statusLine` setting of the project's `.claude/settings.json` (`settings` is its parsed content, or null).
 * { id, recommended, options, setting, ask } or null when Huddle's own command is already the status line. A status line the person already has is never
 * replaced: the offer then chains it, with Huddle's command first and silent, and their command last, so it still prints its own line.
 */
export function statusLineOffer(settings, bin) {
  const mine = settings?.statusLine?.command;
  const ours = `node "${bin}" ${MARK}`;
  if (typeof mine === 'string' && mine.includes(MARK)) return null;
  const base = { id: 'status-line', file: '.claude/settings.json', remove: 'delete the `statusLine` key from that file' };
  if (typeof mine === 'string' && mine.trim()) {
    return { ...base, recommended: 'chain', options: ['chain', 'skip'], setting: { statusLine: { ...settings.statusLine, command: `input=$(cat); printf '%s' "$input" | ${ours} >/dev/null; printf '%s' "$input" | { ${mine}; }` } },
      ask: 'This project already has a status line command. Chain it with Huddle\'s so the session records the usage-limit reset time and still shows your own line? Nothing is replaced.' };
  }
  return { ...base, recommended: 'set', options: ['set', 'skip'], setting: { statusLine: { type: 'command', command: ours } },
    ask: 'Set a status line that records the next usage-limit reset time, so the Coach\'s watch and the Player\'s work resume by themselves after the limit runs out? It reads no credentials and uses no network.' };
}
