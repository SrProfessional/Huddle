// Huddle: the questions a release may add after the first install (docs/design.md §17). `huddle update` asks only the ones a repo has not answered.
// An entry is { id, since, key, ask, options?, default?, needed(config) }:
//   since: the release that introduced it («0.5.0»); key: the huddle.json key its answer is written to (it must exist in huddle.schema.json);
//   needed(config): true while this repo still has to answer it (normally: the key is not set).
// 0.8.0 asks for the staging branch (Issue #109, docs/design.md §21). How the cloud labels job runs (`labels_job`, §23) is not asked (Issue #130):
// every repo gets `sessions`, and `hourly` or `events` are only a value written by hand in huddle.json. Each later release that needs a new answer adds its entry here.
export const QUESTIONS = [
  {
    id: 'staging-branch',
    since: '0.8.0',
    key: 'staging_branch',
    ask: 'Does the project have a staging (or QA) branch where changes are tested before they go to the default branch? Give its name, or none.',
    default: '',
    needed: (c) => !('staging_branch' in c),
  },
  // 0.9.6 asks the team's language (Issue #209): the sessions chat in it from the first message, unless a person chose their own.
  {
    id: 'language',
    since: '0.9.6',
    key: 'language',
    ask: 'In which language should the sessions chat with the team (for example es or en)? Each person can still choose their own with huddle language. Empty means each person\'s machine language.',
    default: '',
    needed: (c) => !('language' in c),
  },
];

/**
 * Issue #572, docs/design.md §24: how many subagents may work at once on this computer. It is a choice of the person and the machine, kept by `huddle limit` and never in
 * huddle.json, so it is not in QUESTIONS and never holds an update back. `huddle limit --ask` gives it to the session. Each `command` is what to run after `huddle`: the
 * recommended number is saved as a number too, so it is not asked again. What could not be read of the computer (0, null, undefined) is left out of the reason.
 */
export function limitQuestion({ recommended, cores, memoryGb, freeGb }) {
  const has = [
    ...(cores > 0 ? [`${cores} core${cores === 1 ? '' : 's'}`] : []),
    ...(typeof memoryGb === 'number' ? [`${memoryGb || 'less than 1'} GB of memory`] : []),
    ...(typeof freeGb === 'number' ? [`${freeGb || 'less than 0.1'} GB of disk free now`] : []),
  ];
  const size = has.length > 1 ? `${has.slice(0, -1).join(', ')} and ${has.at(-1)}` : has[0];
  return {
    ask: 'How many subagents may work at once on this computer? Each one works on an Issue or reviews a PR/MR, and the rest waits for its turn. You can change it any time just by asking.',
    options: [
      { label: `${recommended} at once (Recommended)`, why: size ? `Chosen for this computer, with its ${size}.` : 'The lowest number, because the size of this computer could not be read.', command: `limit ${recommended}` },
      { label: `${2 * recommended} at once`, why: 'More work in parallel, but it can slow the computer and fill its disk sooner.', command: `limit ${2 * recommended}` },
      { label: 'No limit', why: 'Nothing waits for room, but many subagents at once can make the computer very slow and fill its disk.', command: 'limit none' },
    ],
    other: 'Any other number: limit <n>',
  };
}

const parts = (v) => String(v ?? '0.0.0').split('.').map((n) => Number.parseInt(n, 10) || 0);

/** -1, 0 or 1: `a` against `b`, as major.minor.patch numbers. */
export function compareVersions(a, b) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

/** The questions this repo still has to answer: newer than its `setup_version` (absent = 0.0.0) and still needed. */
export function pendingQuestions(config, registry = QUESTIONS) {
  return registry.filter((q) => compareVersions(q.since, config.setup_version ?? '0.0.0') > 0 && q.needed(config));
}

/** What a question looks like to the skill: no functions, so it can be printed as JSON. */
export const describe = (q) => ({ id: q.id, key: q.key, ask: q.ask, options: q.options ?? null, default: q.default ?? null });
