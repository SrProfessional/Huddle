// Huddle: the commands of `bin/huddle` (docs/design.md §4, §6), all on the platform adapter. Ported from SocialCortex's issue-labels.mjs and review-watch.mjs.
//
// run(argv, ctx) -> exit code. `ctx` is everything that touches the outside, so tests replace it:
//   platform (process.platform, for doctor's install hint), root, readFile(file) -> text|null, createPlatform(config) -> adapter, out(text), err(text), sleep(ms), hookTimeoutMs

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { loadavg } from 'node:os';
import fs, { lstatSync, readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { assignments, BUG_LABELS, closedCleanup, dependsOn, DESIGN_LABEL, heldByOpenCap, holdsFiles, inAssignAreas, isBlockingBug, LABELS, NO_AREA, loadOf, needsTriage, plan, requestLabels, reviewing, startedLabel, statusOf, TESTED_LABEL, testedCleanup, waitsForDecision } from '../core/issue-status.mjs';
import { TESTED_COMMENT, releaseWarnings, stagedIssues, strayCommits, testedState, unreleasedPrs } from '../core/staging.mjs';
import { decisionDetails, questionContext, waitingFor } from '../core/queue.mjs';
import { effortOf, suggestEffort, allowedFilesOf } from '../core/effort.mjs';
import { crossLoginCircles, schedule, findCycle, cycleText, settleFileWaits } from '../core/schedule.mjs';
import { FINDINGS, diagnose, editDepends, fixComment, isResumeRequest, parseApply, resumeComment } from '../core/unstick.mjs';
import { parseReset, fromStatusLine, statusLineText, setReset, setScheduled, planResume, resumeText, clock as resumeClock } from '../core/resume.mjs';
import { machineOf, setMachineName, claimBody, newestClaim, MACHINE_ID, markWorker, clearWorker, readWorkers, workerGone } from '../core/machine.mjs';
import { conflictReport, planApply } from '../core/conflicts.mjs';
import { ANYWAY_OFF, anywayRecord, anywayUntil, atOnce, CHANGE_LIMIT, computerLines, computerReport, computerState, freeBytes, LIMIT_ALLOWED, limitRecord, limitRequest, limitState, limitText, limitWarning, notSavedText, oldLimitKeys, reminderText, roomLeft, smallDisk, stopStillTold, tellsAvailable } from '../core/limit.mjs';
import { newestPause, pauseBody, recordPauseStarted, resumeBody } from '../core/pause.mjs';
import { needsTool, verifyReturn } from '../core/tool-slot.mjs';
import { LABEL_MAX, MODEL_LABEL, MODEL_PREFIX, modelLabelChange, modelMatches, requiredModels, unlabelableModels } from '../core/models.mjs';
import { harnessMatches, HARNESS_LABEL, HARNESS_PREFIX, harnessLabelChange, requiredHarnesses, unlabelableHarnesses } from '../core/harness.mjs';
import { PLAYER_HARNESSES, harnessWaitText, keepsPlace, offeredTo, routeFor, routingRequirement } from '../core/player-route.mjs';
import { checkStep, readSteps, resumesWhenDone, stepCloseBody, stepsBody, parseStepsFile } from '../core/steps.mjs';
import { askedText, heldByDecisions, lastWorkAt, recordAsk, requestState, pendingRequests, promptOf } from '../core/review-requests.mjs';
import { TITLE, findProgressIssues, issueBody, noAreaCount, progressOf, summaryLine, tableText, windowStart } from '../core/progress.mjs';
import { assignStep, withAssignees } from '../core/team.mjs';
import { areasList, checkOf, checkText, describeMilestone, listText } from '../core/areas.mjs';
import { remainingOf } from '../core/progress.mjs';
import { installedVersion, isNewer, sessionNotice, skillNotice, versionCheck } from '../core/update.mjs';
import { limitQuestion } from '../setup/questions.mjs';
import { update as updateRepo, offers as offersFor, acceptOffer, refreshStatusLine, statusLineHealth } from '../setup/update.mjs';
import { capLines, capWanted, raiseCap, readCap, settingsText } from '../setup/tool-cap.mjs';
import { hookTrust } from '../setup/codex-config.mjs';
import { GRACE_MS, keptForNext, MISSING, normalizePath, OUTSIDE, parseIndex, parseWorktrees, planClean, splitOthers } from '../core/worktrees.mjs';
import { LOCK_FILES, lockFolders, macClone, packagesText, projectOf, sharePackages, TOOL_CACHES } from '../core/packages.mjs';
import { closesIn } from '../core/closes.mjs';
import { isPlanner, labelNames, loadConfig } from './config.mjs';
import { collectUsage, mergedBranchIssues } from '../usage/index.mjs';
import { pushUsage, readTeamUsage, gitRunner, remotePushUrls, pushGoesTo } from '../usage/share.mjs';
import { loadPrices, planTable } from '../usage/prices.mjs';
import { buildModel } from '../dashboard/model.mjs';
import { renderPage } from '../dashboard/page.mjs';
import { writeDashboard, mergeMine } from '../dashboard/index.mjs';
import { readMerged, readEfforts } from '../dashboard/gather.mjs';

const BUNDLED_PLANS = JSON.parse(readFileSync(new URL('../usage/plans.json', import.meta.url), 'utf8'));

const USAGE = 'Usage: huddle labels [--dry-run] [--no-assign] | labels --issue <n> [--started | --needs-decision] [--dry-run] | assign <issue> [<login>] | usage [--json] [--since <date>] | usage --push | usage --team [--json] [--since <date>] | dashboard [--no-open] | plan <tool>=<plan>... | prices [--json] | wait <issue> [seconds] | asked <issue> | take <issue> | pending [issue] | queue [--json] [--reviewing <pr>,<pr>] | queue --wait [seconds] [--seen <keys>] [--codex] [--take-over] [--ensure] | queue --wait-off | queue --always | progress [--json] | areas [list | set <title> --remaining N | assign <issue> <title|none> | check] | team [add <login> [--anyway] | remove <login>] | land <pr> [--check] | tested <issue> | release [--json] | release open [--untested <n> --reason "<why>"] | clean [--dry-run] [--no-fetch] [--quiet] | clean --temp-dir [--tests] | clean --remove-temp-dir <path> | packages [<folder>] | worktree <branch> | update [--check] [--dry-run] [--json] [--answer key=value...] [--accept <offer> | --decline <offer>] | notice [--json] | hook | doctor | effort <issue> | effort --suggest <file> | models <issue> [--session "<model>"] | harness <issue> [--session "<name>"] | machine [<name>] | resume [--json] [--at <time>] [--scheduled <job>] [--clear] | resume --statusline | pause <issue> [--reason <text>] | pause <issue> --off | steps [--json] | steps <issue> --post <file> [--dry-run] [--preflight [--checkout-changes]] | steps <issue> --stash | steps <issue> --return [--confirm-restored] | steps <issue> --done | steps <issue> --failed --note "<text>" | steps <issue> --skip --note "<text>" | unstick [<issue>] [--json] | unstick [<issue>] --fix | unstick <issue> --apply <finding>[=<value>] | conflicts [--json] | conflicts --apply [--dry-run] [--order <n>,<n>,...] | next [--json] | next --offer-handoff <issue> <machine-id> | next --accept-handoff <issue> | next --wait [seconds] [--seen <keys>] [--codex] [--keep-polling] | next --wait-off | next|queue [--json] [--wake-read] | limit [<n> | none | reset | --anyway [off] | --ask] [--json] | capacity (another name for limit) | status [--json] | language [<language> | --clear] | role [coach | player | both | --asked | --json]';
const WATCHED = ['progress', 'waits', 'review', 'changes', 'decision'];
const isNumber = (s) => /^\d+$/.test(String(s ?? ''));
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** Translates between the names in huddle.json and the default names the core knows. */
/** Default label names of older releases, read as today's (Issue #166: the role «AI Manager» became «Coach»). The full labels run renames them once. */
const OLD_LABELS = { changes: 'changes requested from AI Manager' };

function renamer(config) {
  const names = labelNames(config);
  const toCore = new Map(Object.keys(LABELS).map((k) => [names[k], LABELS[k].name]));
  for (const [k, old] of Object.entries(OLD_LABELS)) if (!config.labels?.[k] && !toCore.has(old)) toCore.set(old, LABELS[k].name);
  const toConfig = new Map(Object.keys(LABELS).map((k) => [LABELS[k].name, names[k]]));
  return { names, toCore: (n) => toCore.get(n) ?? n, toConfig: (n) => toConfig.get(n) ?? n };
}

// --- labels ---------------------------------------------------------------------------------------------------------------------------

/** One run reads the same data once where the adapter can (GitLab: closed_by per Issue); the adapter forgets it when the run ends. */
async function labels(request) {
  request.adapter.beginRun?.();
  try {
    return await labelsRun(request);
  } finally {
    request.adapter.endRun?.();
  }
}

/**
 * `huddle labels --issue <n> [--dry-run]` asks for one Issue (docs/design.md §22). The number of --issue, or null for the full run; false when the arguments do not fit.
 * The flag and its value are both required: «--issue» alone, «--issue abc» and «--issue 0» are a bad argument, never a full run.
 */
function labelsRequest(args) {
  const rest = [...args];
  for (const flag of ['--dry-run', '--no-assign']) {
    const at = rest.indexOf(flag);
    if (at >= 0) rest.splice(at, 1);
  }
  // Issue #153: the session's own label, added and recomputed in the same run. Only with --issue, and only one of the two.
  const adds = [['--started', 'progress'], ['--needs-decision', 'decision']].filter(([flag]) => rest.includes(flag));
  for (const [flag] of adds) rest.splice(rest.indexOf(flag), 1);
  if (adds.length > 1) return null;
  const add = adds.length ? adds[0][1] : null;
  if (rest.length === 0) return add ? null : { issue: null, add: null };
  if (rest.length === 2 && rest[0] === '--issue' && isNumber(rest[1]) && Number(rest[1]) > 0) return { issue: Number(rest[1]), add };
  return null;
}

async function labelsRun({ args, config, adapter, ctx }) {
  const dry = args.includes('--dry-run');
  const { issue: only, add: own } = labelsRequest(args); // the Issue of --issue, or null: the whole repo; `own`: the session's label to add (Issue #153)
  const rn = renamer(config);
  const max = config.max_open_per_person ?? Infinity;
  const issues = new Map();
  // Scoped run: is n an Issue, and open or closed? A number that is not an Issue ends the run with one line (the adapters flag it `notFound`, Issue #99).
  let nState = null;
  if (only !== null) {
    try {
      nState = await adapter.issueState(only);
    } catch (e) {
      if (!e?.notFound) throw e;
      throw new Error(`#${only} is not an Issue (a PR/MR number, a typo or a deleted Issue); nothing changed`);
    }
    issues.set(only, nState);
    if (!dry) reconcileWaits(ctx, waitFiles(ctx), only, nState.open);
  }
  const all = (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore), assignees: [...i.assignees] }));
  // `all` is every open Issue (it is what the load of each person is counted on); `open` is what this run reads and changes: the whole list, or the scope.
  // The scope of an open n is n alone; of a closed n, the open Issues that list #n under «Depends on».
  const open = only === null ? all : nState.open ? all.filter((i) => i.number === only) : all.filter((i) => (dependsOn(i.body) ?? []).includes(only));
  if (only !== null && nState.open) {
    if (!open.length) { ctx.out(`#${only} is open but not in the list of open Issues yet; nothing changed`); return 0; }
    if (dependsOn(open[0].body) === null) { ctx.out(`#${only} has no «Depends on» section: not managed by Huddle, nothing changed`); return 0; }
  }
  if (own && !nState.open) { ctx.out(`#${only} is closed: nothing changed`); return 0; }
  if (own === 'progress' && !dry) {
    if (!(await mayClaim({ adapter, ctx, issue: only, login: await adapter.me() }))) return 1;
    await leaveClaim({ adapter, ctx, issue: only });
    markMe(ctx, only);
  } // Issue #283: this machine works on it now; Issue #304: and this session
  if (own === 'decision' && !dry) { try { clearWorker(ctx, labelsFiles(ctx).workers, only); } catch { /* the mark is only a hint */ } } // stopped for a decision: nobody works on it
  // Issue #250: a scoped run on a blocker also visits the Issues that share an allowed file with n: the assigned ones that may wait for it, and the active work that holds the
  // file. A start, a review or a close of n moves them. Only a real overlap widens the scope, so a run on an Issue with no shared file reads what it read before. For an open n,
  // only the Issues of the same people; for a closed n (its assignees are not read), its body is read once for the files.
  const holders = [];
  // A waiter stays blocked until its LAST overlap clears: the active work that shares a file with a waiter (not only with n) is read too, with its dependencies and requests.
  // Run again after the assignment step, since a waiter that has just got an assignee has a person whose active work counts (Issue #250).
  const addHolders = () => {
    if (only === null) return;
    const waiters = open.slice(nState.open ? 1 : 0);
    const waiterFiles = new Set(waiters.flatMap((i) => allowedFilesOf(i.body)));
    // Issue #313: the active work of every login holds a waiter's files, so no login filter here.
    for (const i of all) {
      if (open.includes(i) || holders.includes(i) || i.assignees.length === 0 || dependsOn(i.body) === null || needsTriage(i)) continue;
      if (!(startedLabel(i.labels) || i.labels.includes(LABELS.changes.name) || i.reviews.length)) continue;
      if (allowedFilesOf(i.body).some((f) => waiterFiles.has(f))) holders.push(i);
    }
  };
  if (only !== null) {
    let nBody = nState.open ? open[0].body : '';
    if (!nState.open) { try { nBody = await adapter.issueBody(only); } catch (e) { if (!e?.notFound) throw e; } }
    const nFiles = allowedFilesOf(nBody);
    const near = !nFiles.length ? [] : all.filter((i) => !open.includes(i) && i.assignees.length > 0 && dependsOn(i.body) !== null && !needsTriage(i) && allowedFilesOf(i.body).some((f) => nFiles.includes(f)));
    for (const i of near) {
      if (!startedLabel(i.labels) && (i.labels.includes(LABELS.assigned.name) || i.labels.includes(LABELS.blocked.name))) open.push(i);
      else if (startedLabel(i.labels) || i.labels.includes(LABELS.changes.name) || i.reviews.length) holders.push(i);
    }
    addHolders();
  }
  // The session's label goes on first, so the plan below sees it and takes off what no longer fits («assigned», or «in progress» for a question).
  const ownLabel = own ? LABELS[own].name : null;
  let ownAdded = false;
  if (ownLabel && !open[0].labels.includes(ownLabel)) {
    if (!dry) await adapter.setLabels(only, [rn.toConfig(ownLabel)], []);
    open[0].labels.push(ownLabel);
    ownAdded = true;
  }
  const openPrs = new Set(await adapter.openReviews());
  const missing = new Set(); // dependencies that are not an Issue: a PR/MR, a typo, a deleted Issue (Issue #99)
  for (const n of new Set([...open, ...holders].flatMap((i) => dependsOn(i.body) ?? []))) {
    if (issues.has(n)) continue;
    try {
      issues.set(n, await adapter.issueState(n));
    } catch (e) {
      if (!e?.notFound) throw e; // a real failure (login, network, rate limit) still stops the run
      missing.add(n); // left out of `issues`: statusOf reads an unknown number as not merged, so the Issue stays blocked
    }
  }
  for (const it of open) {
    for (const n of dependsOn(it.body) ?? []) if (missing.has(n)) ctx.out(`warning: #${it.number} lists #${n} under «Depends on», which is not an Issue; treating it as not merged yet`);
  }
  const titleOf = (n) => open.find((i) => i.number === n)?.title ?? '';
  let count = 0;

  // With a staging branch an Issue is done when its PR is merged there, and `huddle land` closes it (docs/design.md §21). Here it only warns: an Issue
  // reopened after a failed test in staging must stay open, so this job never closes one.
  // Only the full run: a scoped run (`--issue`, §22) reads its scope and makes no extra call, and `mergedReviews` would be one.
  if (config.staging_branch && only === null) {
    const landed = new Map(); // Issue number -> the newest merged staging PR that closes it
    for (const pr of await adapter.mergedReviews(config.staging_branch)) for (const n of closesIn(pr.body, config.project)) if (!landed.has(n)) landed.set(n, pr.number);
    for (const it of open) {
      if (landed.has(it.number)) ctx.out(`warning: #${it.number} is open but PR #${landed.get(it.number)}, merged into ${config.staging_branch}, closes it: run huddle land ${landed.get(it.number)}, or it was reopened on purpose`);
    }
  }

  // 1. Assign what is ready. A scoped run assigns only when n is closed (an open n never assigns), and only when the caller is the Coach.
  // `--no-assign` (the session-start pass) never assigns: only the Coach's session assigns, so two sessions cannot give one Issue to two people.
  let mayAssign = allowsRoleAutomation(ctx, 'coach') && !args.includes('--no-assign') && (only === null || !nState.open);
  if (mayAssign && (only !== null || ctx.session?.id) && !same(await adapter.me().catch(() => null), config.ai_manager)) {
    mayAssign = false;
    ctx.out('assignment skipped: only the Coach assigns');
  }
  const ready = [];
  const outside = [];
  const assignmentComments = new Map();
  for (const it of mayAssign ? open : []) {
    const deps = dependsOn(it.body);
    if (deps === null || needsTriage(it) || waitsForDecision(it) || statusOf({ deps, assigned: it.assignees.length > 0, issues }).label !== LABELS.ready.name) continue;
    const comments = await adapter.comments(it.number);
    assignmentComments.set(it.number, comments);
    if (newestPause(comments, { manager: config.ai_manager })?.paused) continue;
    // Issue #436: `assign_areas` keeps the Issues of the other areas ready and unassigned.
    if (inAssignAreas(it, config.assign_areas)) ready.push(it);
    else outside.push(it.number);
  }
  if (outside.length) ctx.out(`not assigned (outside assign_areas): ${outside.sort((a, b) => a - b).map((n) => `#${n}`).join(', ')}`);
  for (const { number, to } of assignments({ ready: ready.map((it) => ({ number: it.number, blocking: isBlockingBug(it) })), team: config.assignees, load: loadOf(all, openPrs), max })) {
    ctx.out(`#${number} assigned to ${to}  ${titleOf(number)}`);
    if (!dry) {
      try {
        await adapter.assign(number, to);
      } catch (e) {
        // For example, someone in the list who is not a collaborator yet: the Issue stays ready.
        ctx.out(`  could not assign #${number} to ${to}: ${String(e.message).split('\n')[0]}`);
        continue;
      }
    }
    open.find((i) => i.number === number).assignees.push(to);
  }

  // The Issues just assigned have a person now: the active work of that person that overlaps them is read, dependencies included (Issue #250).
  if (only !== null) {
    const before = holders.length;
    addHolders();
    for (const n of new Set(holders.slice(before).flatMap((i) => dependsOn(i.body) ?? []))) {
      if (issues.has(n) || missing.has(n)) continue;
      try { issues.set(n, await adapter.issueState(n)); } catch (e) { if (!e?.notFound) throw e; missing.add(n); }
    }
  }

  // 2. Where the Coach's requests stand on each managed open Issue (requestState), from the comments of the Issue and its PRs/MRs and their commits.
  // Read before the status labels: a pending request takes «in review» off.
  const requests = new Map();
  const parked = new Map();
  const resumedStarts = new Set();
  const unrecordedStarts = new Set();
  const stepsWait = new Map(); // Issue #538: number -> whether a step of its list waits for the person; read only for the Issues a session started
  const fallenStarts = new Set(); // Issue #553: started Issues that lost their start label while their steps wait (they show «assigned»)
  let pauseEditor;
  for (const it of [...open, ...holders].filter((i) => dependsOn(i.body) !== null)) {
    const [issueComments, ...reviewComments] = await Promise.all([assignmentComments.get(it.number) ?? adapter.comments(it.number), ...it.reviews.map((n) => adapter.comments(n, { review: true }))]);
    const coachOwns = !dry && it.assignees.some((a) => same(a, config.ai_manager));
    // Issue #553: an assigned Issue with no start label is read too, so one that fell to «assigned» while its steps wait can get «waits for you» back.
    const fellBack = !startedLabel(it.labels) && it.assignees.length > 0 && it.labels.includes(LABELS.assigned.name);
    const stepList = coachOwns || fellBack || startedLabel(it.labels) ? readSteps(issueComments, { manager: config.ai_manager }) : null;
    if (coachOwns) rememberStartStep(ctx, config, it.number, stepList);
    if (stepList && startedLabel(it.labels)) stepsWait.set(it.number, stepList.current !== null);
    // It counts as started only with a sign of a start: the machine claim its start left on the Issue, or its branch on the remote. A list posted before the start
    // (a checkout-choice preflight) has neither, so that Issue stays «assigned».
    if (fellBack && stepList?.current != null && (newestClaim(issueComments) !== null || await branchPushed(adapter, it))) {
      stepsWait.set(it.number, true);
      fallenStarts.add(it.number);
    }
    const comments = [issueComments, ...reviewComments].flat();
    const commits = (await Promise.all(it.reviews.map((n) => adapter.reviewCommits(n)))).flat();
    const request = requestState({ manager: config.ai_manager, comments, commits });
    requests.set(it.number, request);
    const pause = newestPause(issueComments, { manager: config.ai_manager, includeComment: true });
    if (pause && !pause.paused && pause.started) resumedStarts.add(it.number);
    // Issue #294: the board follows the pause and parking rules of `huddle next`: the same test, so an Issue is never blocked while `huddle next` offers it.
    const decision = waitsForDecision(it) && request === null;
    const { waiting } = statusOf({ deps: dependsOn(it.body), assigned: it.assignees.length > 0, review: reviewing(it, openPrs), request, decision, issues });
    const parkedFor = parkingOf({ it, pause, request, waiting, decision, openPrs });
    if (parkedFor) parked.set(it.number, { kind: parkedFor.kind, holds: await holdsFilesOf(adapter, it, commits, parkedFor) });
    if (parkedFor?.kind === 'paused' && open.includes(it) && pause?.paused && !pause.started && startedLabel(it.labels)) {
      // Preserve the only evidence of a start before the label plan can remove it. Editing keeps the pause's original ordering.
      pauseEditor ??= await adapter.me().catch(() => '');
      if (!same(pauseEditor, config.ai_manager)) {
        unrecordedStarts.add(it.number);
        ctx.err(`warning: #${it.number} keeps its start label until the Coach can update its pause comment`);
      } else if (!dry) {
        try {
          await adapter.editComment(it.number, pause.comment.id, recordPauseStarted(pause.comment.body));
        } catch (e) {
          unrecordedStarts.add(it.number);
          ctx.err(`warning: #${it.number} keeps its start label because the pause comment could not be updated: ${String(e.message).split('\n')[0]}`);
        }
      }
    }
  }

  // 3. Status labels.
  const changes = plan({ open, issues, openPrs, requests, all, parked, resumedStarts: new Set([...resumedStarts, ...fallenStarts]), steps: stepsWait });
  // Full runs reconcile all label definitions. On first use a scoped run can also ensure the pause and «waits for you» labels.
  const wanted = [...Object.keys(LABELS).map((k) => ({ ...LABELS[k], name: rn.names[k] })), DESIGN_LABEL, ...Object.values(BUG_LABELS), ...(config.staging_branch ? [TESTED_LABEL] : [])];
  const existing = only === null ? new Set(await adapter.listLabels()) : null;
  // Issue #166: an older default name (not one the project set under `labels`) is renamed once, before the labels are created, so the Issues
  // that carry it keep it under today's name and no second label appears.
  for (const [k, old] of Object.entries(only === null ? OLD_LABELS : {})) {
    if (config.labels?.[k] || !existing.has(old) || existing.has(LABELS[k].name)) continue;
    ctx.out(`${old} → ${LABELS[k].name}${dry ? ' (dry run)' : ''}`);
    if (!dry) await adapter.renameLabel(old, LABELS[k].name);
    existing.delete(old);
    existing.add(LABELS[k].name);
  }
  const created = existing ? wanted.filter((l) => !existing.has(l.name)).length : 0;
  if (!dry && existing) await adapter.ensureLabels(wanted);
  // Issue #553: «waits for you» too, since a repo set up before it existed has no such label, and adding a missing label fails.
  const firstUse = only === null ? [] : ['paused', 'waits'].filter((k) => changes.some((c) => c.add === LABELS[k].name && !unrecordedStarts.has(c.number)));
  if (!dry && firstUse.length) {
    const known = new Set(await adapter.listLabels());
    const create = firstUse.filter((k) => !known.has(rn.names[k])).map((k) => ({ ...LABELS[k], name: rn.names[k] }));
    if (create.length) await adapter.ensureLabels(create);
  }
  // Issue #553: a start label («in progress» or «waits for you») comes off only once its replacement is on, so a failed add never leaves the Issue in «assigned».
  const START = new Set([LABELS.progress.name, LABELS.waits.name]);
  // Each line says what goes on and what comes off (Issue #153: «(keeps its label)» hid a removal). The session's own label shows on its Issue's line.
  const line = (n, add, remove, waiting = [], why = null) => `#${n}${add ? ` → ${rn.toConfig(add)}` : ''}${remove.length ? ` − ${remove.map(rn.toConfig).join(', ')}` : ''}${waiting.length ? ` (waits for ${waiting.map((w) => `#${w}`).join(', ')}${why ? `: ${why}` : ''})` : ''}  ${titleOf(n)}`;
  if (ownAdded && !changes.some((c) => c.number === only)) { ctx.out(line(only, ownLabel, [])); count += 1; }
  for (const c of changes) {
    const legacyStart = unrecordedStarts.has(c.number);
    const statusAdd = legacyStart ? null : c.add;
    const add = statusAdd ?? (ownAdded && c.number === only ? ownLabel : null);
    const remove = legacyStart ? c.remove.filter((n) => n !== LABELS.progress.name && n !== LABELS.waits.name) : c.remove;
    if (!add && !remove.length) continue;
    if (!dry && START.has(statusAdd) && remove.some((n) => START.has(n))) {
      try {
        await adapter.setLabels(c.number, [rn.toConfig(statusAdd)], []);
      } catch (e) {
        const kept = remove.filter((n) => START.has(n));
        ctx.out(`#${c.number} keeps ${kept.map(rn.toConfig).join(', ')}: could not add ${rn.toConfig(statusAdd)} (${String(e?.message ?? e).split('\n')[0]})  ${titleOf(c.number)}`);
        const rest = remove.filter((n) => !START.has(n));
        if (rest.length) await adapter.setLabels(c.number, [], rest.map(rn.toConfig));
        count += 1;
        continue;
      }
      ctx.out(line(c.number, add, remove, c.waiting, c.why));
      await adapter.setLabels(c.number, [], remove.map(rn.toConfig));
      count += 1;
      continue;
    }
    ctx.out(line(c.number, add, remove, c.waiting, c.why));
    if (!dry) await adapter.setLabels(c.number, statusAdd ? [rn.toConfig(statusAdd)] : [], remove.map(rn.toConfig));
    count += 1;
  }

  // 4. The request labels: «changes requested» is on exactly while a request is pending (not taken), and an answered question loses «needs decision».
  // Nobody puts or removes them by hand.
  for (const it of open.filter((i) => requests.has(i.number))) {
    const change = requestLabels(it, requests.get(it.number));
    if (!change) continue;
    const [add, remove] = [change.add.map(rn.toConfig), change.remove.map(rn.toConfig)];
    ctx.out(`#${it.number}${add.length ? ` + ${add.join(', ')}` : ''}${remove.length ? ` − ${remove.join(', ')}` : ''}  ${titleOf(it.number)}`);
    if (!dry) await adapter.setLabels(it.number, add, remove);
    count += 1;
  }

  // 4a. The model and harness labels (Issues #466 and #484, docs/design.md §22): `model: <name>` for each line of «Required model» and `harness: <name>` for
  // each line of «Required harness», computed like the status labels, so a hand edit is reverted. Only the `model: ` and `harness: ` labels change, only on
  // open managed Issues; any other label stays as it is. A line that cannot be a label name is skipped and said, once per Issue (Issue #488).
  for (const it of open.filter((i) => dependsOn(i.body) !== null)) {
    const skipped = [...unlabelableModels(it.body), ...unlabelableHarnesses(it.body)];
    if (skipped.length) ctx.out(`#${it.number} skipped, cannot be a label (a comma, a double quote, or over ${LABEL_MAX} characters): ${skipped.map((n) => `«${n}»`).join(', ')}  ${titleOf(it.number)}`);
  }
  const required = [
    { changeOf: modelLabelChange, style: MODEL_LABEL, description: 'Huddle: the AI model this Issue requires (computed from its text)' },
    { changeOf: harnessLabelChange, style: HARNESS_LABEL, description: 'Huddle: the harness this Issue requires (computed from its text)' },
  ];
  for (const { changeOf, style, description } of required) {
    for (const it of open.filter((i) => dependsOn(i.body) !== null)) {
      const { add, remove } = changeOf(it.body, it.labels);
      if (!add.length && !remove.length) continue;
      ctx.out(`#${it.number}${add.length ? ` + ${add.join(', ')}` : ''}${remove.length ? ` − ${remove.join(', ')}` : ''}  ${titleOf(it.number)}`);
      if (!dry) {
        const known = add.length ? new Set(await adapter.listLabels()) : null;
        const create = add.filter((n) => !known.has(n)).map((name) => ({ name, ...style, description }));
        if (create.length) await adapter.ensureLabels(create);
        await adapter.setLabels(it.number, add, remove);
      }
      count += 1;
    }
  }

  // 4b. With a staging branch, an open Issue is not tested: reopened means not tested (docs/design.md §21). The gate reads dates, so this is only the label catching up.
  if (config.staging_branch) {
    for (const n of testedCleanup(open)) {
      ctx.out(`#${n} loses ${TESTED_LABEL.name} (it is open again)  ${titleOf(n)}`);
      if (!dry) await adapter.setLabels(n, [], [TESTED_LABEL.name]);
      count += 1;
    }
  }

  // 5. A closed Issue keeps no Huddle label (closing one used to leave «in review» or «needs decision» on it forever).
  // A scoped run cleans n alone, and only when it is closed: it reads the labels of n, not the list of every closed Issue.
  const closed = only === null ? (await adapter.listClosedIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) })) : nState.open ? [] : [{ number: only, labels: (await adapter.issueLabels(only)).map(rn.toCore) }];
  for (const c of closedCleanup(closed)) {
    const remove = c.remove.map(rn.toConfig);
    ctx.out(`#${c.number} (closed) loses ${remove.join(', ')}`);
    if (!dry) await adapter.setLabels(c.number, [], remove);
    count += 1;
  }
  if (only === null) ctx.out(dry ? `${created} label${created === 1 ? '' : 's'} would be created (dry run).` : `${created} label${created === 1 ? '' : 's'} created.`);
  ctx.out(`${count} label change(s)${dry ? ' (dry run: nothing was changed)' : ''}.`);
  // The session-start pass leaves its count for the next hook or notice (docs/design.md §22); a failed write only loses one line.
  if (ctx.labelsCountFile && count > 0 && !dry) { try { ctx.writeFile(ctx.labelsCountFile, String(count)); } catch { /* the labels are right: only the line is lost */ } }

  // 6. Progress by area, after the labels and best effort: whatever fails here, the labels above are already done.
  // A scoped run updates it only when n is closed: a merge changes the percentages, a start or a review does not. It counts on every open Issue.
  if (only === null || !nState.open) await syncProgressIssue({ adapter, config, ctx, open: all, dry });
  return 0;
}

// --- land ----------------------------------------------------------------------------------------------------------------------------
// docs/design.md §21. With a staging branch an Issue is done when its PR/MR is merged there, and the platforms only close an Issue when a PR merges into the
// default branch, so the Coach's session closes it with this command, right after the merge.

/** `land <pr> [--check]`: { pr, check }, or null when the arguments do not fit. */
function landRequest(args) {
  const [pr, ...rest] = args;
  if (!isNumber(pr) || rest.length > 1 || (rest.length === 1 && rest[0] !== '--check')) return null;
  return { pr: Number(pr), check: rest.length === 1 };
}

async function land({ args, config, adapter, ctx }) {
  const { pr, check } = landRequest(args);
  const staging = config.staging_branch;
  const refuse = (text) => { ctx.err(text); return 1; };
  if (!staging) return refuse('no staging branch is set: nothing to land');
  if (!same(await adapter.me(), config.ai_manager)) return refuse('only the Coach lands a PR');
  let info;
  try {
    info = await adapter.reviewInfo(pr);
  } catch (e) {
    if (e?.notFound) return refuse(`${reviewRef(config, pr)} not found`);
    throw e;
  }
  const names = closesIn(info.body, config.project);
  // A PR still open is fine for --check; a real land needs it merged.
  if (info.base !== staging) return refuse(check ? `${reviewRef(config, pr)} does not target ${staging} (it targets ${info.base})` : `${reviewRef(config, pr)} targets ${info.base}, not ${staging}`);
  if (!check && !info.merged) return refuse(`${reviewRef(config, pr)} is not merged`);
  if (!names.length) {
    // Issue #334: a merged PR that only «Refs» an Issue closed nothing: say which Issues are still open, so the work is not forgotten.
    if (info.merged) {
      for (const n of refsIn(info.body, config.project)) {
        try { if ((await adapter.issueState(n)).open) ctx.out(refsMergedLine(config, pr, n)); } catch (e) { if (!e?.notFound) throw e; }
      }
    }
    return refuse(`${reviewRef(config, pr)} has no closing keyword (Closes #N) in its body: it closes no Issue`);
  }
  const states = new Map();
  for (const n of names) {
    try {
      states.set(n, await adapter.issueState(n));
    } catch (e) {
      if (e?.notFound) return refuse(`#${n} is not an Issue (${reviewRef(config, pr)} names it)`);
      throw e;
    }
  }
  if (check) {
    ctx.out(`ok: ${reviewRef(config, pr)} (base ${staging}) closes ${names.map((n) => `#${n}`).join(', ')}`);
    return 0;
  }
  const files = waitFiles(ctx);
  for (const n of names) {
    if (!states.get(n).open) ctx.out(`#${n} was already closed`); // idempotent; never reopens
    else { await adapter.closeIssue(n, { reason: 'completed' }); ctx.out(`closed #${n}`); }
    reconcileWaits(ctx, files, n, false);
    // A PR landed for this Issue: whatever was tested before it is not what is in staging now (docs/design.md §21). Only the label goes; the dates already decide.
    if ((await adapter.issueLabels(n)).includes(TESTED_LABEL.name)) {
      await adapter.setLabels(n, [], [TESTED_LABEL.name]);
      ctx.out(`#${n} loses ${TESTED_LABEL.name}`);
    }
  }
  return 0;
}

// --- tested and release ----------------------------------------------------------------------------------------------------------------
// docs/design.md §21 (H49). The marker is a comment by the Coach (or a `testers` login) newer than the last staging merge of the Issue; the label only shows it.
// What is in staging and not yet released is computed from git and the merged PRs/MRs, never stored.

const noStaging = (ctx) => { ctx.err('no staging branch is set: nothing to test or release (set "staging_branch" in huddle.json)'); return 1; };
const STAGED_LIMIT = 100; // the merged PRs/MRs into staging that are read; more than that in one release is a sign to release more often

/** `release [--json]` | `release open [--untested <n> --reason "<why>"]...`, or null when the arguments do not fit. */
function releaseRequest(args) {
  if (!args.length) return { open: false, json: false };
  if (args.length === 1 && args[0] === '--json') return { open: false, json: true };
  if (args[0] !== 'open') return null;
  const untested = [];
  for (let i = 1; i < args.length; i += 2) {
    if (args[i] === '--untested' && isNumber(args[i + 1])) untested.push({ issue: Number(args[i + 1]), reason: null });
    else if (args[i] === '--reason' && args[i + 1] !== undefined && untested.length) untested.at(-1).reason = args[i + 1];
    else return null;
  }
  return { open: true, untested };
}

/** The first line of what git printed, or null when git failed: a ref that is not there is «unknown», never a crash. */
const tryGit = (ctx, args) => { try { return ctx.git(args, { cwd: ctx.cwd ?? ctx.root, timeoutMs: 30000 }); } catch { return null; } };

/** Everything `release` and `release open` need: the staged Issues with their test state, and the two warnings. */
async function stagedReport({ config, adapter, ctx }) {
  const staging = config.staging_branch;
  const base = config.default_branch ?? 'main';
  tryGit(ctx, ['fetch', 'origin', '--quiet']); // best effort: judge with what is here when offline
  const released = (sha) => tryGit(ctx, ['merge-base', '--is-ancestor', sha, `origin/${base}`]) !== null;
  const prs = unreleasedPrs(await adapter.mergedReviews(staging, { limit: STAGED_LIMIT }), released);
  const staged = stagedIssues(prs, config.project);
  const testers = config.testers ?? [];
  const issues = [];
  for (const s of staged) {
    const comments = await adapter.comments(s.issue);
    const t = testedState({ comments, landedAt: s.mergedAt, aiManager: config.ai_manager, testers });
    issues.push({ issue: s.issue, pr: s.pr, tested: t.tested, by: t.by, at: t.at });
  }
  const untested = issues.filter((i) => !i.tested).map((i) => i.issue);
  const newestTest = issues.reduce((a, i) => (i.at && (a === null || Date.parse(i.at) > Date.parse(a)) ? i.at : a), null);
  const log = tryGit(ctx, ['log', '--first-parent', '--format=%H %cI', `origin/${staging}`, `^origin/${base}`]) ?? '';
  const commits = log.split('\n').map((l) => l.trim().split(' ')).filter((p) => p[0]).map(([sha, at]) => ({ sha, at }));
  // The release PR is a merge commit, so main always holds merge commits that staging lacks: only commits that are not merges are a hotfix.
  const count = Number.parseInt(tryGit(ctx, ['rev-list', '--no-merges', '--count', `origin/${base}`, `^origin/${staging}`]) ?? '0', 10) || 0;
  const warnings = releaseWarnings({ stray: strayCommits({ commits, prs, since: newestTest }), defaultAhead: count > 0, staging, defaultBranch: base });
  return { staging, base, issues, untested, warnings };
}

async function tested({ args, config, adapter, ctx }) {
  const n = Number(args[0]);
  const refuse = (text) => { ctx.err(text); return 1; };
  if (!config.staging_branch) return noStaging(ctx);
  if (!same(await adapter.me(), config.ai_manager)) return refuse('only the Coach marks an Issue as tested');
  let state;
  try {
    state = await adapter.issueState(n);
  } catch (e) {
    if (e?.notFound) return refuse(`#${n} is not an Issue`);
    throw e;
  }
  if (state.open) return refuse(`#${n} is open: it has not landed in staging yet (huddle land <pr> closes it when its PR is merged there)`);
  const landed = (await adapter.mergedReviews(config.staging_branch, { limit: STAGED_LIMIT })).some((p) => closesIn(p.body, config.project).includes(n));
  if (!landed) return refuse(`no PR merged into ${config.staging_branch} closes #${n}: there is nothing in staging to test for it`);
  await adapter.postComment(n, TESTED_COMMENT);
  await adapter.ensureLabels([TESTED_LABEL]);
  await adapter.setLabels(n, [TESTED_LABEL.name], []);
  ctx.out(`#${n} marked as tested in staging`);
  return 0;
}

const line = (config, i) => `#${i.issue} (${reviewRef(config, i.pr)}): ${i.tested ? `tested by ${i.by}, ${i.at}` : 'NOT tested'}`;

async function release({ args, config, adapter, ctx }) {
  const req = releaseRequest(args);
  const refuse = (text) => { ctx.err(text); return 1; };
  if (!config.staging_branch) return noStaging(ctx);
  if (req.open && !same(await adapter.me(), config.ai_manager)) return refuse('only the Coach opens the release');
  const report = await stagedReport({ config, adapter, ctx });
  if (!req.open) {
    if (req.json) { ctx.out(JSON.stringify({ staging: report.staging, default: report.base, issues: report.issues, untested: report.untested, warnings: report.warnings })); return 0; }
    if (!report.issues.length) ctx.out(`nothing in staging to release: every PR merged into ${report.staging} is already in ${report.base}`);
    for (const i of report.issues) ctx.out(line(config, i));
    if (report.issues.length) ctx.out(report.untested.length ? `${report.untested.length} untested: ${report.untested.map((n) => `#${n}`).join(', ')}` : 'every staged Issue was tested in staging');
    for (const w of report.warnings) ctx.out(`warning: ${w.message}`);
    return 0;
  }
  // release open: the gate. Reads dates and comments only, never the label.
  if (!report.issues.length) return refuse(`nothing in staging to release: every PR merged into ${report.staging} is already in ${report.base}`);
  const ahead = report.warnings.find((w) => w.code === 'default-ahead');
  if (ahead) return refuse(`${ahead.message}. Nothing was opened.`);
  const through = new Map();
  for (const u of req.untested) {
    if (!u.reason || !u.reason.trim()) return refuse(`--untested needs a --reason for #${u.issue}: why does it go to production untested?`);
    if (closesIn(u.reason, config.project).length) return refuse(`the reason for #${u.issue} must not hold a closing keyword followed by a number: it would close an Issue twice`);
    if (!report.untested.includes(u.issue)) return refuse(`#${u.issue} is not an untested staged Issue`);
    through.set(u.issue, u.reason.trim().replace(/\s*\n\s*/g, ' '));
  }
  const blocking = report.untested.filter((n) => !through.has(n));
  if (blocking.length) return refuse(`${blocking.map((n) => `#${n} was not tested in staging`).join('; ')}. Test it and run huddle tested <n>, or let one through with --untested <n> --reason "<why>". Nothing was opened.`);
  const body = [
    `Release of ${report.staging} to ${report.base}. Merge it with a **merge commit**, never squash or rebase: the list of what is released is read from the merge commits.`,
    '',
    '## Issues in this release',
    ...report.issues.map((i) => (through.has(i.issue) ? `- #${i.issue} (${reviewRef(config, i.pr)}): NOT tested in staging, released on the Coach's word: ${through.get(i.issue)}` : `- #${i.issue} (${reviewRef(config, i.pr)}): tested in staging by ${i.by}`)),
    '',
    'The Issues are already closed (huddle land), so this PR names them without closing anything.',
  ].join('\n');
  const made = await adapter.openReview({ base: report.base, head: report.staging, title: `Release ${report.staging} to ${report.base}: ${report.issues.map((i) => `#${i.issue}`).join(', ')}`, body });
  ctx.out(`opened ${reviewRef(config, made.number)}: ${made.url}`);
  for (const w of report.warnings) ctx.out(`warning: ${w.message}`);
  return 0;
}

// --- heartbeat (Issue #181) ---------------------------------------------------------------------------------------------------------
// The watch and the waits write the time of each round next to the update cache, so any terminal can tell whether they are alive.

const nowMs = (ctx) => Number(ctx.now?.() ?? Date.now());
/** «always» for this repo: the mark under its id, else the one the old code left under the raw root's id (Issue #185). */
function readAlways(ctx) {
  const [primary, ...older] = coachWatchFiles(ctx);
  const now = ctx.readFile(primary.watchAlways);
  if (now !== null && now !== undefined) return now === '1';
  return older.some((files) => ctx.readFile(files.watchAlways) === '1');
}
function readJson(ctx, file) {
  try { const v = JSON.parse(ctx.readFile(file) ?? ''); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
/** The watch's heartbeat (Issue #181). Issue #191: written after a good round; a failing round keeps the last good time and records the error. */
function beatWatch(ctx, every, error = null, note = null) {
  try {
    const [files] = coachWatchFiles(ctx);
    const file = files.watchBeat;
    const old = readJson(ctx, file) ?? {};
    const next = error ? { at: old.at ?? null, every, lastError: error, errorAt: nowMs(ctx) } : { at: nowMs(ctx), every, ...(note && { note }) };
    ctx.writeFile(file, JSON.stringify(next));
  } catch { /* a lost beat only reads as late */ }
}
// New waits share the main checkout's file. Older waits may be under another worktree or tool data directory.
function waitFiles(ctx, worktrees) {
  if (!worktrees) {
    try { worktrees = parseWorktrees(ctx.git?.(['worktree', 'list', '--porcelain'], { cwd: ctx.cwd ?? ctx.root })); }
    catch { worktrees = []; }
  }
  const roots = [...worktrees.map((w) => w.path), ctx.root];
  return [...new Set(roots.flatMap((root) => {
    const files = labelsFiles({ ...ctx, root });
    return [files, ...(files.legacy ?? [])].map((f) => f.waitBeats);
  }))];
}

// Keep read/modify/write operations on the shared heartbeat file from stepping on another wait.
function editWaits(ctx, file, change) {
  const lock = file + '.lock';
  const dead = () => { const pid = Number(ctx.readFile(lock)); return (pid > 0 && !pidAlive(ctx, pid)) || emptyAndOld(ctx, lock); };
  if (ctx.createExclusive && !takeLock(ctx, lock, String(myPid(ctx)), dead)) return;
  try {
    const all = readJson(ctx, file) ?? {};
    if (change(all)) ctx.writeFile(file, JSON.stringify(all));
  } finally {
    if (ctx.createExclusive) removeLock(ctx, lock);
  }
}

const closedWaitFile = (file, issue) => file + '.closed-' + issue;
/**
 * Issue #304: when the machine last started (ms), or null when unknown. Every process and session ends with a restart, so a sign of life older than
 * this is a dead one, and a pid that runs now belongs to another program.
 */
const bootMs = (ctx) => { try { return Number(ctx.bootTime?.()) || null; } catch { return null; } };
const beforeBoot = (ctx, at) => { const boot = bootMs(ctx); return Boolean(boot) && Number(at) > 0 && Number(at) < boot; };
const waitRunning = (ctx, beat) => {
  const last = Math.max(beat.at ?? 0, beat.errorAt ?? 0);
  if (beforeBoot(ctx, last)) return false;
  return beat.pid ? pidAlive(ctx, beat.pid) : fresh({ ...beat, at: last }, nowMs(ctx));
};

/** Issue #304: the session start drops the wait markers of sessions that are gone (a closed chat, a restart), so nothing warns forever about them. */
function clearDeadWaits(ctx) {
  for (const file of waitFiles(ctx)) {
    if (!readJson(ctx, file)) continue;
    editWaits(ctx, file, (all) => {
      let changed = false;
      for (const [issue, beat] of Object.entries(all)) {
        if (beat && waitRunning(ctx, beat)) continue;
        delete all[issue];
        changed = true;
      }
      return changed;
    });
  }
}

/** Remember closure locally if a wait is still running or cleanup cannot write the heartbeat file. */
function reconcileWaits(ctx, files, issue, open, finishing = false) {
  const clear = ctx.removeFile ?? ((file) => ctx.writeFile(file, ''));
  for (const file of files) {
    const closed = closedWaitFile(file, issue);
    if (open) {
      try { if (ctx.readFile(closed) === '1') clear(closed); } catch { /* best effort */ }
      continue;
    }
    if (!readJson(ctx, file)?.[issue]) {
      // No heartbeat yet: a first poll may still be in flight with an older «open» answer, so leave a closure note for it to see (Issue #281).
      if (!finishing && file === files[0]) { try { ctx.writeFile(closed, '1'); } catch { /* best effort */ } }
      else if (finishing) { try { if (ctx.readFile(closed) === '1') clear(closed); } catch { /* best effort */ } }
      continue;
    }
    try {
      editWaits(ctx, file, (all) => {
        const beat = all[issue];
        if (!beat || (waitRunning(ctx, beat) && !(finishing && beat.pid === myPid(ctx)))) return false;
        delete all[issue];
        return true;
      });
    } catch { /* fall back to the closure note if the heartbeat could not be changed */ }
    try {
      if (readJson(ctx, file)?.[issue]) ctx.writeFile(closed, '1');
      else if (ctx.readFile(closed) === '1') clear(closed);
    } catch { /* the local files may be unwritable */ }
  }
}

function beatWait(ctx, file, issue, every, error = null) {
  try {
    editWaits(ctx, file, (all) => {
      const old = all[issue];
      const pid = myPid(ctx);
      if (old?.pid && old.pid !== pid && pidAlive(ctx, old.pid)) return false;
      all[issue] = error ? { at: old?.at ?? null, every, pid, lastError: error, errorAt: nowMs(ctx) } : { at: nowMs(ctx), every, pid };
      return true;
    });
  } catch { /* a lost beat only reads as late */ }
}
/** «2 minutes ago», «1 hour ago». */
function ago(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  const [n, unit] = sec < 60 ? [sec, 'second'] : sec < 3600 ? [Math.round(sec / 60), 'minute'] : sec < 86400 ? [Math.round(sec / 3600), 'hour'] : [Math.round(sec / 86400), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
/** A heartbeat is fresh while it is younger than twice its interval plus a minute. */
const fresh = (beat, now) => now - beat.at <= 2 * beat.every * 1000 + 60 * 1000;

// Issue #438: a Codex watch bound to a closed chat, or running an older plugin version, must not keep the watch.
const GONE_CHAT = /no rollout found|thread not found|no such thread|invalid thread-store request/i;
const DELIVERY_FAILED = 'could not queue the message into the Codex session';
/** The newer installed version than the one this loop runs (docs/design.md §25), or null. */
function newerInstalled(ctx) {
  const mine = installedVersion(ctx);
  let latest = null;
  try { latest = ctx.latestInstalledVersion?.() ?? null; } catch { latest = null; }
  return mine && latest && isNewer(latest, mine) ? { ran: mine, installed: latest } : null;
}
/** Whether the watch's last round failed to deliver its message into the Codex chat (a failing beat, newer than its last good one). */
const deliveryFailed = (beat) => Boolean(beat && String(beat.lastError ?? '').startsWith(DELIVERY_FAILED) && Number(beat.errorAt) && (!Number(beat.at) || beat.errorAt > beat.at));
/** Why a loop stops: a gone chat, the same delivery error twice in a row, or a newer plugin. `last` is the error of the previous failed delivery. */
const chatGone = (error, last) => GONE_CHAT.test(String(error ?? '')) || (Boolean(last) && String(error ?? '') === last);
/** Issue #445: the one line a stopped older-version watch gives the session (a session that was not reloaded after an update keeps its old skills). */
const reloadLine = (b) => `Huddle ${b.installedVersion} is installed; this session still runs ${b.ranVersion}. Run /reload-plugins (Claude Code) or open a new Codex chat, then start the watch again.`;
const STOP_TEXT = {
  'chat-gone': () => 'stopped: its Codex chat is gone',
  'old-version': (b) => `stopped: a newer Huddle is installed${b.ranVersion ? ` (it ran ${b.ranVersion}, installed is ${b.installedVersion})` : ''}`,
};

/** What the heartbeats say: { watch: { state: 'on'|'stale'|'off', ageSeconds, always }, waits: [{ issue, state, ageSeconds }] }. */
function heartbeats(ctx) {
  const now = nowMs(ctx);
  const files = labelsFiles(ctx);
  const record = coachWatchRecords(ctx)[0];
  const { beat: w, owner } = record;
  let always = false;
  try { always = readAlways(ctx); } catch { always = false; }
  const failing = (b) => b && b.lastError && Number(b.errorAt) && (!Number(b.at) || b.errorAt > b.at) && now - b.errorAt <= 2 * b.every * 1000 + 60 * 1000;
  const describe = (b) => (b?.stopReason ? { state: 'stopped', reason: b.stopReason, ageSeconds: Number(b.at) ? Math.round((now - b.at) / 1000) : null, ranVersion: b.ranVersion, installedVersion: b.installedVersion }
    : failing(b)
    ? { state: 'failing', ageSeconds: Number(b.at) ? Math.round((now - b.at) / 1000) : null, error: b.lastError, errorSeconds: Math.round((now - b.errorAt) / 1000) }
    : Number(b?.at) ? { state: fresh(b, now) ? 'on' : 'stale', ageSeconds: Math.round((now - b.at) / 1000) } : null);
  const problem = owner?.tool === 'codex' ? coachWatchProblem(ctx, record) : null;
  const watch = {
    ...(describe(w) ?? { state: 'off', ageSeconds: null }), always,
    ...(owner?.tool && { tool: owner.tool }),
    ...(owner?.version && { version: owner.version }),
    ...(w?.note && { note: w.note }),
    ...(problem && { state: 'stale', reason: problem, lastCheckAt: w?.at ?? null }),
  };
  const byIssue = new Map();
  const knownClosed = new Map();
  for (const file of waitFiles(ctx)) {
    for (const [issue, beat] of Object.entries(readJson(ctx, file) ?? {})) {
      if (!isNumber(issue) || !beat) continue;
      const n = Number(issue);
      if (ctx.readFile(closedWaitFile(file, issue)) === '1') {
        const closed = { issue: n, state: 'closed', ageSeconds: describe(beat)?.ageSeconds ?? null };
        if (!waitRunning(ctx, beat)) knownClosed.set(n, closed);
        else if (!knownClosed.has(n)) knownClosed.set(n, null);
      } else {
        const status = describe(beat);
        if (status && !byIssue.has(n)) byIssue.set(n, { issue: n, ...status });
      }
    }
  }
  for (const [n, closed] of knownClosed) {
    if (closed) byIssue.set(n, closed);
    else byIssue.delete(n);
  }
  const waits = [...byIssue.values()].sort((a, b) => a.issue - b.issue);
  // Issues #248 and #502: one Player watch per harness. `player` stays the one summary the dashboard shows; `players` has one entry per harness.
  const playerOf = (tool, slot) => {
    const pb = readJson(ctx, slot.beat);
    const pOwner = readJson(ctx, slot.owner);
    const state = describe(pb);
    return state && { ...state, ...(tool && { tool }), ...(pOwner?.version && { version: pOwner.version }), ...(pb?.note && { note: pb.note }) };
  };
  const players = PLAYER_HARNESSES.map((tool) => playerOf(tool, playerFiles(ctx, tool))).filter(Boolean);
  // A run that ended before there was one watch per harness left its last word in the shared file, with no owner to name it.
  if (!players.length && !readJson(ctx, files.playerOwner)) players.push(...[playerOf(null, { owner: files.playerOwner, beat: files.playerBeat })].filter(Boolean));
  const player = players.find((p) => p.state === 'on') ?? players[0] ?? { state: 'off', ageSeconds: null };
  return { watch, waits, player, players };
}

/** The lines of `huddle status` and `huddle doctor`: [{ mark, name, detail }]. */
function heartbeatLines(ctx) {
  const { watch, waits, players } = heartbeats(ctx);
  const lines = [];
  const versionOf = (w) => (w.version ? ` (version ${w.version})` : '');
  for (const player of players) {
    const where = player.tool ? `, in ${TOOL_NAME[player.tool]}` : '';
    if (player.state === 'on') lines.push({ mark: '✔', name: 'player watch', detail: `on, last check ${ago(player.ageSeconds * 1000)}${where}${player.note ? ` (${player.note})` : ''}${versionOf(player)}` });
    else if (player.state === 'stopped') lines.push({ mark: '⚠', name: 'player watch', detail: `${STOP_TEXT[player.reason]?.(player) ?? 'stopped'}: run $huddle-play or /huddle-play to start it again${where}` });
    else if (player.state === 'failing') lines.push({ mark: '⚠', name: 'player watch', detail: `last round failed ${ago(player.errorSeconds * 1000)}: ${player.error}${where}` });
  }
  const alwaysNote = watch.always ? ' («always» is set: it starts in each of the Coach\'s sessions here)' : '';
  if (watch.state === 'on') lines.push({ mark: '✔', name: 'watch', detail: `on, ${watch.tool ? `in ${TOOL_NAME[watch.tool] ?? watch.tool}, ` : ''}last check ${ago(watch.ageSeconds * 1000)}${watch.note ? ` (${watch.note})` : ''}${versionOf(watch)}${alwaysNote}` });
  else if (watch.state === 'stopped') lines.push({ mark: '⚠', name: 'watch', detail: `${STOP_TEXT[watch.reason]?.(watch) ?? 'stopped'}: run /huddle-watch${alwaysNote}` });
  else if (watch.state === 'stale') {
    const check = watch.ageSeconds === null ? 'no completed check' : `last check ${ago(watch.ageSeconds * 1000)}`;
    const why = WATCH_REASON[watch.reason] ?? 'the session that ran it is closed or stopped';
    lines.push({ mark: '⚠', name: 'watch', detail: `${check}: ${why}: run /huddle-watch${alwaysNote}` });
  }
  else if (watch.state === 'failing') lines.push({ mark: '⚠', name: 'watch', detail: `last round failed ${ago(watch.errorSeconds * 1000)}: ${watch.error}${watch.ageSeconds === null ? '' : `; last good check ${ago(watch.ageSeconds * 1000)}`}${alwaysNote}` });
  else lines.push({ mark: '✔', name: 'watch', detail: `off${alwaysNote}` });
  const on = waits.filter((w) => w.state === 'on');
  if (on.length) lines.push({ mark: '✔', name: 'waiting', detail: on.map((w) => `#${w.issue}, last check ${ago(w.ageSeconds * 1000)}`).join('; ') });
  for (const w of waits.filter((x) => x.state === 'failing')) {
    lines.push({ mark: '⚠', name: 'waiting', detail: `#${w.issue}: last round failed ${ago(w.errorSeconds * 1000)}: ${w.error}${w.ageSeconds === null ? '' : `; last good check ${ago(w.ageSeconds * 1000)}`}` });
  }
  for (const w of waits.filter((x) => x.state === 'stale')) {
    lines.push({ mark: '⚠', name: 'waiting', detail: `#${w.issue}: last check ${ago(w.ageSeconds * 1000)}: the session that waited is closed or stopped: run /huddle-play ${w.issue}` });
  }
  for (const w of waits.filter((x) => x.state === 'closed')) {
    lines.push({ mark: '⚠', name: 'waiting', detail: `#${w.issue}: the Issue is closed. Run huddle wait ${w.issue} to clear its wait marker` });
  }
  return lines;
}

/** Issue #283: the work on other machines that the last `huddle next` saw, kept in the shared folder so `status` needs no network. */
const elsewhereSeen = (ctx) => { const v = readJson(ctx, labelsFiles(ctx).elsewhere); return Array.isArray(v) ? v : []; };
const remoteMachineText = (e) => `last recorded machine: ${e.machine}; activity unverified`;
const elsewhereText = (list, destination) => list.map((e) => {
  const text = `#${e.issue} (${remoteMachineText(e)})`;
  if (e.handoff === 'ready') return `${text} — accept with huddle next --accept-handoff ${e.issue}`;
  if (e.handoff) return `${text} — handoff pending`;
  return destination ? `${text} — on that machine: huddle next --offer-handoff ${e.issue} ${destination}` : text;
}).join(', ');

/** Issue #302: why nothing moved at the last `huddle next` ({ at, text }), kept in the shared folder so `status` needs no network; older than an hour it is not repeated. */
const STALLED_FRESH_MS = 60 * 60 * 1000;
const stalledSeen = (ctx) => { const v = readJson(ctx, labelsFiles(ctx).stalled); return v && v.text && nowMs(ctx) - Number(v.at) <= STALLED_FRESH_MS ? v : null; };
const stalledText = (st) => [...st.reasons.map((r) => `#${r.issue}: ${r.text}`), ...st.cycles.map((c) => `${c.text} (${c.breakIt})`)].join('; ');
/** Best effort. Written again when the text changed or is older than 10 minutes; a flow that moves again clears it. */
function rememberStalled(ctx, st) {
  try {
    const file = labelsFiles(ctx).stalled;
    const old = readJson(ctx, file);
    const text = st ? stalledText(st) : null;
    if (!text && !old?.text) return;
    if (text && old?.text === text && nowMs(ctx) - Number(old.at) < 10 * 60 * 1000) return;
    ctx.writeFile(file, JSON.stringify({ at: nowMs(ctx), text }));
  } catch { /* status just shows less */ }
}

/** Issue #340: the steps that wait for the person at the last `huddle queue` or `huddle steps` ({ at, text }), kept in the shared folder so `status` needs no network; older than an hour it is not repeated. */
const stepsSeen = (ctx) => { const v = readJson(ctx, labelsFiles(ctx).steps); return v && v.text && nowMs(ctx) - Number(v.at) <= STALLED_FRESH_MS ? v : null; };
// The record belongs to the main checkout, even when the command runs in a linked worktree.
const mainWorktree = (ctx) => parseWorktrees(ctx.git ? tryGit(ctx, ['worktree', 'list', '--porcelain']) : null)[0];
const toolSlotFile = (ctx) => labelsFiles({ ...ctx, root: mainWorktree(ctx)?.path ?? ctx.root }).toolSlot;
const checkoutGit = (ctx) => {
  const main = mainWorktree(ctx);
  return main && !main.bare ? (args) => ctx.git(args, { cwd: main.path, timeoutMs: 30000 }) : null;
};
const checkoutStatus = (git) => git(['status', '--porcelain', '--untracked-files=all']);

/** The tool Issues testing, closing their final step, or waiting for a verified return (docs/design.md §24). */
const slotRecord = (ctx, say = false) => {
  const file = toolSlotFile(ctx);
  const text = ctx.readFile(file);
  const v = readJson(ctx, file);
  if (!v && say && text && text.trim()) ctx.err('huddle: the tool slot record is not readable (it is ignored; the next steps list rewrites it).');
  return v && !Array.isArray(v) ? v : {};
};
function saveSlot(ctx, n, record, expected) {
  const file = toolSlotFile(ctx);
  const v = readJson(ctx, file);
  const records = v && !Array.isArray(v) ? v : {};
  if (expected !== undefined && JSON.stringify(records[n] ?? null) !== JSON.stringify(expected ?? null)) return false;
  if (record) records[n] = record;
  else delete records[n];
  ctx.writeFile(file, JSON.stringify(records));
  return true;
}

function withCheckoutLock(ctx, issue, action) {
  if (!ctx.createExclusive) return action();
  const file = `${toolSlotFile(ctx)}.checkout.lock`;
  // No time limit: a Git action may be long. Only a holder that is gone leaves the lock behind.
  const gone = () => { const holder = readJson(ctx, file); return (Boolean(holder?.pid) && (!pidAlive(ctx, holder.pid) || beforeBoot(ctx, holder.at))) || emptyAndOld(ctx, file); };
  const text = lockText(ctx);
  if (!takeLock(ctx, file, text, gone)) { ctx.out(`#${issue}: another process is using the main checkout. Retry after it finishes.`); return 1; }
  // Issue #524: remove it only while it is still this run's; another run may have taken it over meanwhile.
  try { return action(); } finally { if (ctx.readFile(file) === text) ctx.removeFile(file); }
}

const slotOwnedBy = (record, login) => !record?.login || same(record.login, login);
const returnPointer = (n, config) => `#${n} still holds the main checkout. Return it to ${config.staging_branch || config.default_branch || 'the base branch'} (skills/huddle-play/parallel.md, section 7, step 7), then run huddle steps ${n} --return to verify and release it.`;
const discardUnusedSlot = (ctx, number, record) => { try { return saveSlot(ctx, number, null, record); } catch { return false; } };
const unconfirmedSlotNote = 'test step state could not be confirmed';
/**
 * True only when the platform itself says the Issue does not exist. The adapters' messages are «<command and arguments> failed: <stderr>», and the arguments hold the Issue
 * number, so no text match is safe here (an Issue 404, a rate limit, DNS «Could not resolve host», a missing `gh`). The adapters already know what a real «not found» is
 * (their own `isNotFound`, which reads only the stderr part) and flag it `notFound` on `issueLabels`: that call is asked, and any other answer keeps the record.
 */
async function isGone(adapter, n, e) {
  if (e?.notFound === true) return true;
  try { await adapter.issueLabels(n); return false; } catch (x) { return x?.notFound === true; }
}
/**
 * The recorded tool Issues either have test steps or hold a pending return. The remote closure also proves a return is pending
 * if the session stopped before it could write that phase locally.
 */
async function recordedSlotHolders({ adapter, ctx, config, open, me, lists, coachReturns = false }) {
  if (!ctx) return [];
  const out = [];
  const records = Object.entries(slotRecord(ctx, true));
  for (const [key, rec] of records) {
    const number = Number(key);
    const owner = slotOwnedBy(rec, me);
    if (!owner && !(coachReturns && same(me, config.ai_manager))) continue;
    const holder = { number, title: rec?.title ?? '' };
    if (rec?.returnPending) {
      out.push({ ...holder, returning: true });
      continue;
    }
    const isOpen = open.some((i) => i.number === number);
    if (rec?.checkoutChoiceId && !rec.stash && !rec.listId) {
      if (!isOpen) discardUnusedSlot(ctx, number, rec);
      continue;
    }
    if (rec?.stash && !rec.listId) {
      out.push(isOpen ? { ...holder, note: 'tool work has saved checkout changes' } : { ...holder, returning: true });
      continue;
    }
    let steps = lists.get(number);
    if (!isOpen || (!lists.has(number) && (coachReturns || rec?.closing))) {
      try { steps = readSteps(await adapter.comments(number), { manager: config.ai_manager }); } catch (e) {
        const gone = await isGone(adapter, number, e);
        if (gone && (rec?.closing || rec?.stash)) out.push({ ...holder, returning: true });
        else if (gone && discardUnusedSlot(ctx, number, rec)) ctx.err(`huddle: #${number} held the tool slot but cannot be found any more (${e.message}): its record was dropped.`);
        else {
          out.push({ ...holder, checking: true });
          ctx.err(`huddle: could not read #${number} for the tool slot (${e?.message}): state unconfirmed, the slot stays held.`);
        }
        continue;
      }
    }
    if (steps?.finished || (!steps && rec?.stash && (!isOpen || lists.has(number)))) out.push({ ...holder, returning: true });
    else if (!steps && (rec?.closing || (rec?.stash && isOpen && !lists.has(number)))) out.push({ ...holder, checking: true });
    else if (!isOpen) {
      if (steps && owner) out.push({ ...holder, steps });
      else if (!steps) discardUnusedSlot(ctx, number, rec);
    }
  }
  return out;
}
const stepsText = (items) => items.map((s) => `waits for you: ${stepWords(s)}`).join('; ');
function rememberSteps(ctx, items) {
  try {
    const file = labelsFiles(ctx).steps;
    const text = stepsText(items);
    if (!text && !readJson(ctx, file)?.text) return;
    ctx.writeFile(file, JSON.stringify({ at: nowMs(ctx), text }));
  } catch { /* status just shows less */ }
}

const statusRequest =(args) => (args.length === 0 || (args.length === 1 && args[0] === '--json') ? { json: args.length === 1 } : null);

/** `huddle status [--json]` (Issue #181): whether the watch and the waits are alive, from their heartbeats. No network, no login. */
/** Issue #436: what `assign_areas` says, for `doctor` and `status`. */
const assignText = (config) => (config.assign_areas?.length ? `only ${config.assign_areas.join(', ')}` : 'every area');

function status({ args, ctx }) {
  const other = elsewhereSeen(ctx);
  const stalled = stalledSeen(ctx);
  const waitsForYou = stepsSeen(ctx);
  const resumePlanNow = resumePlan(ctx);
  const computer = computerNow(ctx); // Issue #570
  if (statusRequest(args).json) { const unheardNow = harnessWaitsSeen(ctx); ctx.out(JSON.stringify({ ...heartbeats(ctx), ...(computer && { computer }), resume: resumePlanNow, ...(unheardNow.length && { harnessWaits: unheardNow }), ...(other.length && { elsewhere: other }), ...(stalled && { stalled }), ...(waitsForYou && { steps: waitsForYou }) }, null, 2)); return 0; }
  const lines = [...heartbeatLines(ctx), ...computerReport(computer)].map((l) => `${l.mark} ${l.name}: ${l.detail}`);
  if (other.length) lines.push(`ℹ machine records: ${elsewhereText(other)}`);
  const unheard = harnessWaitsSeen(ctx);
  if (unheard.length) lines.push(`ℹ waits for a harness: ${unheard.map((w) => `#${w.issue} for ${harnessWaitText(w.harnesses)}`).join(', ')} (no such Player watch is running here)`);
  if (stalled) lines.push(`ℹ the flow waits for: ${stalled.text}`);
  if (waitsForYou) lines.push(`ℹ ${waitsForYou.text}`);
  lines.push(`ℹ resume: ${resumeText(resumePlanNow)}`); // Issue #453
  try { const config = loadConfigOf(ctx, false); if (config.assign_areas?.length) lines.push(`ℹ assign: ${assignText(config)}`); } catch { /* status reads files only: no huddle.json, no line */ }
  ctx.out(lines.join('\n'));
  return 0;
}

// --- resume after the usage limit resets (Issue #453, docs/design.md §26) ---------------------------------------------------------------

/** The next reset time of the usage limit on this machine, and the one-shot resume each session scheduled: one file in the shared folder. */
const resumeFile = (ctx) => path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).watchOwner), 'huddle-resume.json');
const resumeKey = (ctx) => (ctx.session?.id ? `${ctx.session.tool ?? 'claude'}:${ctx.session.id}` : 'no-session');
const resumeState = (ctx) => { const v = readJson(ctx, resumeFile(ctx)); return v && typeof v === 'object' ? v : null; };

function resumeRequest(all) {
  const json = all.includes('--json');
  const args = all.filter((a) => a !== '--json');
  if (all.length - args.length > 1) return null;
  const [a, b] = args;
  if (args.length === 0) return { json };
  if (args.length === 1 && a === '--statusline') return json ? null : { statusline: true };
  if (args.length === 1 && a === '--clear') return json ? null : { clear: true };
  if (args.length === 2 && (a === '--at' || a === '--scheduled') && !b.startsWith('--')) return { [a === '--at' ? 'at' : 'scheduled']: b, json };
  return null;
}

/** This session's plan, from the files and the clock only. */
function resumePlan(ctx, state = resumeState(ctx)) {
  const role = ctx.session?.id ? savedRole(ctx)?.role ?? null : null;
  return planResume({ state, key: resumeKey(ctx), role, now: nowMs(ctx) });
}

/** The line `status` and `doctor` show. */
const resumeLine = (ctx) => resumeText(resumePlan(ctx));

/**
 * `huddle resume --statusline` (Issue #455): the status line command. Reads Claude Code's status line JSON on stdin, records the five-hour reset when it is new
 * (so a refresh every few seconds writes nothing), prints one line. Files only, no network, no credentials; whatever goes wrong it prints the neutral line and exits 0.
 */
function resumeStatusLine({ ctx, state, file, now }) {
  let r = { resetAt: null, weeklyResetAt: null };
  try {
    r = fromStatusLine(ctx.readStdin ? ctx.readStdin() : readFileSync(0, 'utf8'), now);
    if (r.resetAt !== null && (state?.resetAt !== r.resetAt || (state?.weeklyResetAt ?? null) !== r.weeklyResetAt)) {
      ctx.writeFile(file, JSON.stringify({ ...setReset(state, r.resetAt, now, 'statusline'), ...(r.weeklyResetAt !== null && { weeklyResetAt: r.weeklyResetAt }) }));
    }
  } catch { /* the status line never fails */ }
  ctx.out(statusLineText(r.resetAt));
  return 0;
}

/** `huddle resume [--json] [--at <time>] [--scheduled <job>] [--clear]`: files only, no network, no login. */
function resume({ args, ctx }) {
  const request = resumeRequest(args);
  const file = resumeFile(ctx);
  const now = nowMs(ctx);
  let state = resumeState(ctx);
  if (request.statusline) return resumeStatusLine({ ctx, state, file, now }); // Issue #455
  if (request.clear) { ctx.writeFile(file, JSON.stringify({ scheduled: {} })); ctx.out('The recorded reset time and the scheduled resumes are cleared.'); return 0; }
  if (request.at !== undefined) {
    const at = parseReset(request.at, now);
    if (at === null) { ctx.err(`huddle resume: «${request.at}» is not a future time (use epoch seconds, an ISO date or the limit message, for example «resets 2am»); nothing was changed`); return 1; }
    state = setReset(state, at, now, /^\d+(\.\d+)?$/.test(request.at) ? 'epoch' : /^\d{4}-/.test(request.at) ? 'iso' : 'message');
    ctx.writeFile(file, JSON.stringify(state));
  }
  if (request.scheduled !== undefined) {
    const known = planResume({ state, key: resumeKey(ctx), role: 'coach', now }); // only the reset time matters here, not the role
    if (known.resumeAt === null || known.resumeAt <= now) { ctx.err('huddle resume: no future reset time is recorded; run huddle resume --at <time> first'); return 1; }
    state = setScheduled(state, resumeKey(ctx), { for: known.resumeAt, job: request.scheduled });
    ctx.writeFile(file, JSON.stringify(state));
  }
  const plan = resumePlan(ctx, state);
  if (request.json) { ctx.out(JSON.stringify(plan, null, 2)); return 0; }
  const lines = [resumeText(plan)];
  if (plan.replace) lines.push(`Before scheduling: delete job ${plan.replace} with ${plan.tools.delete} (it is for the old reset time).`);
  if (plan.action === 'schedule' || plan.action === 'replace') lines.push(`Schedule one one-shot job in this session with ${plan.tools.create}: cron «${plan.cron}» (${resumeClock(plan.resumeAt)}), not recurring, prompt «${plan.prompt}». Then run huddle resume --scheduled <job id>.`);
  ctx.out(lines.join('\n'));
  return 0;
}

// --- queue ------------------------------------------------------------------------------------------------------------------------------

/**
 * `huddle queue [--json]` (docs/design.md §19): what waits for the Coach. Read-only. Null when the arguments are not valid.
 * Issue #157: `--wait [seconds] [--seen <keys>]` waits in the background until something new waits (120 to 3600 s, default 120), and
 * `--wait-off` stops a waiting loop of this repo at its next round.
 */
function queueRequest(all) {
  // Issue #212, OpenAI Codex: `--codex` starts the watch as a process of its own; that process gets `--codex-thread <id>`.
  const options = new Map();
  const args = [];
  for (let i = 0; i < all.length; i++) {
    const arg = all[i];
    if (arg === '--codex-thread' || arg === '--coach-run') {
      const value = all[++i];
      if (!value || value.startsWith('--') || options.has(arg)) return null;
      options.set(arg, value);
    } else if (['--codex', '--take-over', '--ensure'].includes(arg)) {
      if (options.has(arg)) return null;
      options.set(arg, true);
    } else args.push(arg);
  }
  const codex = options.has('--codex');
  const ensure = options.has('--ensure');
  const thread = options.get('--codex-thread');
  const coachRun = options.get('--coach-run');
  const takeOver = options.has('--take-over');
  if (options.size && args[0] !== '--wait') return null;
  if ((ensure && (!codex || takeOver)) || (coachRun && (!thread || codex))) return null;
  const r = queueRequestPlain(args);
  return r && options.size ? { ...r, codex, ensure, thread, coachRun, takeOver } : r;
}

function queueRequestPlain(args) {
  if (args.length === 0 || (args.length === 1 && args[0] === '--json')) return { json: args.length === 1 };
  const at = args.indexOf('--reviewing'); // Issue #569: the PRs/MRs whose review runs now, which only the session knows
  if (at >= 0) {
    const others = args.filter((_, i) => i !== at && i !== at + 1);
    if (!/^\d+(,\d+)*$/.test(args[at + 1] ?? '') || others.length > 1 || (others.length && others[0] !== '--json')) return null;
    return { json: others.length === 1, reviewing: new Set(args[at + 1].split(',').map(Number)) };
  }
  if (args.length === 1 && args[0] === '--wait-off') return { waitOff: true };
  if (args.length === 1 && args[0] === '--always') return { always: true }; // Issue #160: keep the watch on in this repo, on this machine
  if (args[0] !== '--wait') return null;
  const rest = args.slice(1);
  let seconds = 120;
  if (rest.length && rest[0] !== '--seen') {
    if (!isNumber(rest[0]) || Number(rest[0]) < 120 || Number(rest[0]) > 3600) return null;
    seconds = Number(rest.shift());
  }
  let seen = [];
  if (rest.length) {
    if (rest[0] !== '--seen' || rest.length !== 2 || !rest[1]) return null;
    seen = rest[1].split(',').map((s) => s.trim()).filter(Boolean);
  }
  return { wait: seconds, seen: new Set(seen) };
}

/**
 * The key that tells an item from the same item seen before: a PR/MR at one head commit, the Issue of a decision or a triage, or (Issue #537) the
 * Issue and current step of a list that waits for the person, so the next step after one is closed is a new item, or (Issue #539) a hidden draft PR/MR.
 */
const seenKey = (w) => (w.waits === 'review' ? `${w.pr}@${w.head}` : w.waits === 'step' ? `step:#${w.issue}:${w.step}` : w.waits === 'draft' ? `draft:${w.pr}` : w.due ? `#${w.issue}:due` : `#${w.issue}`);

/**
 * Issue #539: the hidden drafts as items of the Coach's watch (`waits: 'draft'`). The open Issues are read only when an open draft exists.
 * Issue #544: `keep(key)` says whether a told `draft:` key must stay although no item has it: every one when the open list could not be read, or the
 * draft of an Issue the check could not read. A draft that was read and is no longer hidden lets its key go, as before.
 */
async function watchDrafts({ config, adapter, ctx }) {
  const reviews = await readOpenList(adapter, ctx);
  if (!reviews) return { items: [], keep: () => true };
  if (!reviews.some((r) => r.draft)) return { items: [], keep: () => false };
  const { drafts, unread } = await queueDrafts({ config, adapter, ctx, open: await adapter.listOpenIssues(), reviews });
  return { items: drafts.map((d) => ({ waits: 'draft', ...d })), keep: (key) => unread.has(Number(key.slice('draft:'.length))) };
}

/** What waits for the Coach (design §19), without the head commits: `queue` and the session start (Issue #138) share it. */
async function waitingItems({ config, adapter, ctx }, issues) {
  const rn = renamer(config);
  const open = (issues ?? await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) }));
  const openPrs = new Set(await adapter.openReviews());
  // The request state only matters for an Issue that could wait for a decision or a review: read the comments of those alone.
  const requests = new Map();
  const paused = new Set();
  const details = new Map();
  for (const it of open.filter((i) => !needsTriage(i) && (waitsForDecision(i) || (dependsOn(i.body) !== null && reviewing(i, openPrs))))) {
    const [issueComments, ...reviewComments] = await Promise.all([adapter.comments(it.number), ...it.reviews.map((n) => adapter.comments(n, { review: true }))]);
    const comments = [issueComments, ...reviewComments].flat();
    const commits = (await Promise.all(it.reviews.map((n) => adapter.reviewCommits(n)))).flat();
    if (newestPause(issueComments, { manager: config.ai_manager })?.paused) paused.add(it.number);
    const request = requestState({ manager: config.ai_manager, comments, commits });
    requests.set(it.number, request);
    if (ctx && waitsForDecision(it) && request === null && !paused.has(it.number)) {
      details.set(it.number, decisionDetails(comments));
    }
  }
  // Issue #165: a review carries the effort of its Issue (2 when it has none), which the watch names; since Issue #569 it limits nothing.
  const bodies = new Map(open.map((i) => [i.number, i.body]));
  const waiting = waitingFor({ open, openPrs, requests });
  const items = waiting.filter((w) => !paused.has(w.issue)).map((w) => (w.waits === 'review' ? { ...w, effort: effortOf(bodies.get(w.issue)) } : w));
  // Issue #335: a decision that waits holds the Issues that depend on it («holds»), and a review among them is «heldBy» it; independent work carries neither.
  const decisions = waiting.filter((w) => w.waits === 'decision').map((w) => w.issue);
  if (!decisions.length) return items;
  // A paused decision keeps its dependency edges, and frees the files it would otherwise hold.
  const subjects = open.map((it) => paused.has(it.number) && decisions.includes(it.number)
    ? { ...it, body: `## Depends on\n${(dependsOn(it.body) ?? []).map((n) => `- #${n}`).join('\n')}` }
    : it);
  const holds = heldByDecisions(subjects, decisions);
  const holder = (n) => decisions.find((d) => holds.get(d).includes(n));
  const titles = new Map(open.map(({ number, title }) => [number, title]));
  const milestones = new Map(open.map(({ number, milestone }) => [number, milestone]));
  const now = ctx && nowMs(ctx);
  return items.map((w) => {
    if (w.waits === 'decision') {
      const held = holds.get(w.issue);
      const detail = details.get(w.issue);
      const context = detail && questionContext({ detail, milestone: milestones.get(w.issue), holds: held, titles, now });
      // Issue #528: with `decision_timeout_minutes`, a decision that waited that long since it was asked is `due` (its watch key becomes `#<n>:due`, new once).
      const limit = Number(config.decision_timeout_minutes);
      const due = limit >= 1 && context?.ageMs != null && context.ageMs >= limit * 60_000;
      return { ...w, ...(held.length && { holds: held }), ...context, ...(due && { due: true, askedAt: detail.at }) };
    }
    const heldBy = w.waits === 'review' ? holder(w.issue) : undefined;
    return heldBy === undefined ? w : { ...w, heldBy };
  });
}

/** Issue #335: the decisions with how often the Coach was asked: `asked: { count, at }` from the record in the shared folder (none when never asked). */
function withAsked(ctx, waiting) {
  const record = readJson(ctx, labelsFiles(ctx).asked) ?? {};
  return waiting.map((w) => (w.waits === 'decision' && record[w.issue]?.count ? { ...w, asked: { count: record[w.issue].count, at: record[w.issue].at } } : w));
}

/** `huddle asked <issue>` (Issue #335): the Coach's session asked this waiting decision once more; it is recorded, so the next ask can say «still waiting». */
async function asked({ args, config, adapter, ctx }) {
  const n = Number(args[0]);
  // Issue #340: a step that waits for the person is asked again with the same record as a decision.
  const waiting = [...(await waitingItems({ config, adapter })).filter((w) => w.waits === 'decision').map((w) => w.issue), ...(await pendingSteps({ config, adapter, ctx })).map((s) => s.issue)];
  if (!waiting.includes(n)) { ctx.err(`huddle asked: #${n} does not wait for a decision or a step.`); return 1; }
  const record = recordAsk(readJson(ctx, labelsFiles(ctx).asked) ?? {}, n, nowMs(ctx), waiting);
  ctx.writeFile(labelsFiles(ctx).asked, JSON.stringify(record));
  ctx.out(`#${n} ${askedText(record[n])}`);
  return 0;
}

/** The queue with the head commit of each review. The head tells a new push from an old commit; one that cannot be read is `null` and one line on stderr. */
async function waitingWithHeads({ config, adapter, ctx }) {
  const waiting = await waitingItems({ config, adapter, ctx });
  for (const w of waiting.filter((x) => x.waits === 'review')) {
    try { w.merge = await adapter.reviewMerge(w.pr); } catch { w.merge = 'unknown'; } // Issue #195
    try {
      w.head = await adapter.reviewHead(w.pr);
    } catch (e) {
      w.head = null;
      ctx.err(`huddle queue: could not read the head of ${reviewRef(config, w.pr)} (Issue #${w.issue}): ${firstLine(e)}`);
    }
  }
  return waiting;
}

/**
 * `huddle queue --wait` (Issue #157): the Coach's watch as a Node loop, so the session spends no Claude tokens while nothing waits.
 * Each round reads the queue first (seconds) and ends, printing the new items, as soon as one is not in `seen`. Only a round where nothing
 * new waits runs the full labels pass, quietly: on a real project it took 4m46s against 15 s for the queue, and running it first made every
 * wake that much late (found in staging, Issue #157).
 */
/**
 * Issue #195: a PR/MR that no longer merges cleanly needs its branch updated before any review, so the watch asks for it itself, with no
 * Claude tokens: the usual «🔁 Changes requested» comment with a «Prompt for Claude Code» block, on the PR/MR and on its Issue, then the labels.
 */
async function askToUpdate({ w, config, adapter, ctx }) {
  const base = config.staging_branch || config.default_branch || 'main';
  const ref = reviewRef(config, w.pr);
  const marker = `<!-- huddle: update requested for ${w.head} -->`;
  const body = [
    '## 🔁 Changes requested: update the branch',
    '',
    `${ref} no longer merges cleanly into \`${base}\`, so it is not reviewed yet (Huddle's watch found it, with no review).`,
    '',
    '## Prompt for Claude Code',
    '',
    '```text',
    `First run /huddle-play ${w.issue}: it marks this request as taken (👀), so the Issue shows «in progress».`,
    `Bring in the base branch: git fetch origin, then git merge origin/${base}. Resolve the conflicts, commit the merge, run the full suite once, push, then comment «Ready for review again» with the counts and the \`Tested head:\` and \`Tested base:\` lines, as /huddle-play defines them.`,
    '```',
    '',
    marker,
  ].join('\n');
  try {
    // A restarted watch (a new session with `/huddle-watch always`) forgets what it asked: the marker on the PR/MR remembers it.
    if ((await adapter.comments(w.pr, { review: true })).some((c) => (c.body || '').includes(marker))) return;
    await adapter.postComment(w.pr, body, { review: true });
    await adapter.postComment(w.issue, body, { review: false });
    await labelsRun({ args: ['--issue', String(w.issue)], config, adapter, ctx });
  } catch { /* best effort: with no marker on the PR/MR yet, the next watch that starts asks again */ }
}

/**
 * Issue #304: whether the Coach already reviewed this PR/MR at its current head, read from the `Reviewed head: <sha>` line that /huddle-review ends
 * each review comment with (Issue #195). A new watch has lost its `--seen` keys with the old session, so it rebuilds them for reviews from here:
 * the newest such line by the Coach's login, equal to the head (a short sha counts), means the review of this head is done and is not told again.
 * A head with a newer push has no such line yet, so it is told. A failed read says no: better told twice than never.
 */
async function reviewedAtHead({ w, config, adapter, cache }) {
  const key = seenKey(w);
  if (cache.has(key)) return cache.get(key);
  let done = false;
  try {
    const marks = (await adapter.comments(w.pr, { review: true }))
      .filter((c) => same(c.author, config.ai_manager))
      .map((c) => ({ at: String(c.createdAt ?? ''), sha: /Reviewed head:\s*([0-9a-f]{4,40})/i.exec(String(c.body ?? ''))?.[1]?.toLowerCase() }))
      .filter((m) => m.sha)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = marks.at(-1)?.sha;
    const head = String(w.head ?? '').toLowerCase();
    done = Boolean(last && head && (head.startsWith(last) || last.startsWith(head)));
  } catch { done = false; }
  cache.set(key, done);
  return done;
}

/** Issue #222: the line that says this session takes the watch over, or null when `--take-over` takes nothing. */
function takeOverLine(ctx, request) {
  if (!request.takeOver) return null;
  const before = coachWatchRecords(ctx).map(({ owner }) => owner).find((owner) =>
    owner?.session && owner.session !== (ctx.session?.id ?? null) && Number(owner.reviewingUntil) > nowMs(ctx));
  if (!before) return null;
  return `Took over the watch from another ${TOOL_NAME[before.tool] ?? before.tool} session (it took ${Array.isArray(before.took) && before.took.length ? before.took.join(', ') : 'what waited'} to review and did not come back).`;
}

// --- the Player's watch (Issue #248) ------------------------------------------------------------------------------------------------

/**
 * The Player's watch (Issue #248) is owned by one run at a time. The owner record { run, pid, tool, session, stopped } names the run; a
 * run id is made per launch and handed to the child with `--run`, so a stop and a restart are per run: an old child whose run is no
 * longer the owner (it was stopped, or another launch took over) stands down at its next look, and never wakes anyone. Every change of
 * the record happens under a short exclusive lock (ctx.createExclusive, an exclusive file create), so two launches at the same moment
 * cannot both win.
 */
const myPid = (ctx) => Number(ctx.pid ?? process.pid);
const pidAlive = (ctx, pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (ctx.isAlive) return ctx.isAlive(pid);
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
};
const newRun = (ctx) => `${myPid(ctx)}-${nowMs(ctx)}-${Math.random().toString(36).slice(2, 8)}`;
const LOCK_STALE_MS = 10000;

/** The folder that names the repo's Player files: the main checkout, so a chat in a worktree sees the same watches. */
const mainRootCtx = (ctx) => ({ ...ctx, root: mainWorktree(ctx)?.path ?? ctx.root });

/**
 * Issue #502: the files of the Player's watch of one harness, `{ owner, beat, woke, offered }`. A watch started before there was one per harness is in the
 * old shared files, which stay the files of its harness while it lasts.
 */
export function playerFiles(ctx, tool) {
  const main = labelsFiles(mainRootCtx(ctx));
  const of = (file) => file.replace(/(\.[a-z]+)$/, `-${tool}$1`);
  const own = { owner: of(main.playerOwner), beat: of(main.playerBeat), woke: of(main.playerOwner).replace(/\.owner$/, '.woke'), offered: of(main.playerOwner).replace(/\.owner$/, '.offered') };
  if (readJson(ctx, own.owner)?.run) return own;
  for (const old of [labelsFiles(ctx), main]) {
    const owner = readJson(ctx, old.playerOwner);
    if (owner?.run && (owner.tool ?? 'claude') === tool) return { ...own, owner: old.playerOwner, beat: old.playerBeat };
  }
  return own;
}

/** The running Player watches of this machine and repo, `{ tool, since }`: a live run, or one that just ended to wake its session. */
function runningPlayerWatches(ctx) {
  return PLAYER_HARNESSES.flatMap((tool) => {
    const slot = playerFiles(ctx, tool);
    const owner = readJson(ctx, slot.owner);
    if (holds(ctx, owner, slot)) return [{ tool, since: Number(owner.since ?? owner.at) || 0 }];
    const woke = readJson(ctx, slot.woke);
    return keepsPlace(woke, { now: nowMs(ctx), bootAt: bootMs(ctx) }) ? [{ tool, since: Number(woke.since) || 0 }] : [];
  });
}

/**
 * Issue #502: a session that was just offered work and has no watch yet (the first run, or the one after a restart) keeps its harness's place with the
 * record a woken watch leaves, so the other harness is not offered the same Issue before the watch is on. A command with no session id takes none.
 */
function keepPlayerPlace(ctx) {
  const { tool, id } = ctx.session ?? {};
  if (!tool || !id) return;
  try {
    const slot = playerFiles(ctx, tool);
    if (holds(ctx, readJson(ctx, slot.owner), slot)) return;
    const woke = readJson(ctx, slot.woke);
    const since = keepsPlace(woke, { now: nowMs(ctx), bootAt: bootMs(ctx) }) ? woke.since : nowMs(ctx);
    ctx.writeFile(slot.woke, JSON.stringify({ at: nowMs(ctx), since }));
  } catch { /* best effort: the watch takes the place when it starts */ }
}

/**
 * Issue #505: what each harness was last offered, as a function from an Issue to the harness that keeps it, or null. A harness is still there with a
 * running watch or a kept place (`watches`), and also while its watch process lives but is silent: after the computer sleeps, until its next round.
 */
function offersSeen(ctx, watches) {
  const slots = PLAYER_HARNESSES.map((tool) => ({ tool, slot: playerFiles(ctx, tool) }));
  const records = Object.fromEntries(slots.map(({ tool, slot }) => [tool, readJson(ctx, slot.offered)]));
  const present = slots.filter(({ tool, slot }) => {
    if (watches.some((w) => w.tool === tool)) return true;
    const owner = readJson(ctx, slot.owner);
    return Boolean(owner?.run) && !owner.stopped && pidAlive(ctx, owner.pid) && !beforeBoot(ctx, owner.at);
  }).map(({ tool }) => tool);
  return (issue) => offeredTo(issue, records, { present, now: nowMs(ctx), bootAt: bootMs(ctx) });
}

/** Issue #505: keeps what this harness is offered now, so the other is not offered it, nor the room it takes. Best effort. */
function rememberOffers(ctx, tool, issues) {
  try {
    const file = playerFiles(ctx, tool).offered;
    if (issues.length) ctx.writeFile(file, JSON.stringify({ at: nowMs(ctx), issues }));
    else if (ctx.readFile(file)) ctx.writeFile(file, '');
  } catch { /* best effort: the routing still holds by seniority */ }
}

/**
 * Issue #508: a harness whose watch is stopping records nothing, so a round that was running when `--wait-off` ran holds nothing. It looks after writing:
 * `--wait-off` marks the owner before it clears the records, so one of the two clears them whenever it runs. Only while the stopped process lives: one that
 * died, or ran before a restart, leaves the mark behind, and its harness holds what it is offered again. Best effort.
 */
function forgetIfStopped(ctx, tool) {
  try {
    const slot = playerFiles(ctx, tool);
    const owner = readJson(ctx, slot.owner);
    if (!owner?.stopped || !pidAlive(ctx, owner.pid) || beforeBoot(ctx, owner.at)) return;
    ctx.writeFile(slot.woke, '');
    ctx.writeFile(slot.offered, '');
  } catch { /* best effort, as the records themselves */ }
}

/**
 * Issue #505: runs `decide` (synchronous: read the watches and offers, route, record) with no other `huddle next` of this machine and repo in between.
 * It waits up to 2 seconds for the one that is deciding; a lock left by a dead or hung process is taken over as in the other Player locks.
 * Issue #508: a lock that cannot be written or removed (an unwritable ~/.huddle, a full disk) does not stop the decision: best effort, as the records.
 */
async function withRouteLock(ctx, decide) {
  const lock = `${labelsFiles(mainRootCtx(ctx)).playerLock}.route`;
  for (let tries = 0; tries < 20; tries++) {
    let ran = false;
    let decided;
    try {
      if (withWatchLock(ctx, lock, lock, () => { ran = true; decided = decide(); return undefined; }).locked) return decided;
    } catch (e) {
      if (!ran) return decide();
      if (decided === undefined) throw e; // the decision itself failed
      return decided;
    }
    await ctx.sleep(100);
  }
  throw new Error('another huddle next is deciding what to offer right now: run it again in a moment');
}

/** Issue #502: the harness that was last working on each Issue on this machine. Unlike the worker mark, it outlives a stop for a decision. */
function builtBy(ctx) {
  const marks = { ...readWorkers(ctx, labelsFiles(ctx).workers), ...readWorkers(ctx, labelsFiles(mainRootCtx(ctx)).builders) };
  return (issue) => marks[issue]?.tool ?? null;
}

/** Issue #502: the Issues that waited for a harness with no watch, as the last `huddle next` saw them, without those whose watch is on now. */
function harnessWaitsSeen(ctx) {
  const seen = readJson(ctx, labelsFiles(ctx).harnessWaits);
  if (!Array.isArray(seen) || !seen.length) return [];
  const watches = runningPlayerWatches(ctx);
  return seen.filter((w) => !routeFor({ required: w.harnesses, watches }));
}

/** Runs `fn(owner)` under the lock; what it returns is written as the new owner record (undefined: unchanged, null: cleared). */
function withPlayerLock(ctx, slot, fn) {
  return withWatchLock(ctx, labelsFiles(mainRootCtx(ctx)).playerLock, slot.owner, fn, { tool: ctx.session?.tool ?? 'claude' });
}

/**
 * Issue #513: both harnesses share that lock, so a start waits up to 2 seconds for the command that holds it. `waitFor` says which holder, by the harness
 * written in the lock, is worth waiting for; a lock that cannot be read yet, or was just released, is tried again.
 */
async function startUnderPlayerLock(ctx, slot, fn, waitFor = () => true) {
  let r = withPlayerLock(ctx, slot, fn);
  for (let tries = 0; !r.locked && tries < 20; tries++) {
    const holder = readJson(ctx, labelsFiles(mainRootCtx(ctx)).playerLock);
    if (holder && !waitFor(holder.tool)) break;
    await ctx.sleep(100);
    r = withPlayerLock(ctx, slot, fn);
  }
  return r;
}

const lockText = (ctx, holder) => JSON.stringify({ pid: myPid(ctx), at: nowMs(ctx), ...holder });
const createLock = (ctx, file, text) => {
  if (ctx.createExclusive) return ctx.createExclusive(file, text);
  if (ctx.readFile(file)) return false;
  ctx.writeFile(file, text);
  return true;
};
const removeLock = (ctx, file) => (ctx.removeFile ? ctx.removeFile(file) : ctx.writeFile(file, ''));
/** Issue #524: a lock file with no content, older than the age limit, is one whose process was killed between creating and writing it. */
const emptyAndOld = (ctx, file) => {
  if (ctx.readFile(file)) return false;
  const since = ctx.fileMtime?.(file);
  return Number.isFinite(since) && nowMs(ctx) - since > LOCK_STALE_MS;
};
/** A lock that is held for a moment only was left behind when its process is gone, or when it is old. */
const leftBehind = (ctx, file) => {
  // Exclusive creation makes the filename visible before the writer completes its payload.
  const held = readJson(ctx, file);
  const since = Number(held?.at) || ctx.fileMtime?.(file);
  const expired = Number.isFinite(since) && nowMs(ctx) - since > LOCK_STALE_MS;
  const dead = Number.isInteger(held?.pid) && held.pid > 0 && !pidAlive(ctx, held.pid);
  return expired || dead;
};

/**
 * Takes the lock `file`, writing `text` in it: true when this run holds it now. A lock left behind (`abandoned`) is removed only by the run that holds
 * `<file>.take`, which looks again first, or it could remove the one another run has just taken (Issue #508). A `.take` left by a run that died is a
 * lock left behind too, taken over the same way within the same attempt (Issue #513).
 */
function takeLock(ctx, file, text, abandoned) {
  if (createLock(ctx, file, text)) return true;
  if (!abandoned()) return false;
  const take = `${file}.take`;
  if (!takeLock(ctx, take, lockText(ctx), () => leftBehind(ctx, take))) return false;
  try {
    if (abandoned()) removeLock(ctx, file);
    return createLock(ctx, file, text);
  } finally { removeLock(ctx, take); }
}

function withWatchLock(ctx, lockFile, ownerFile, fn, holder) {
  const got = takeLock(ctx, lockFile, lockText(ctx, holder), () => leftBehind(ctx, lockFile));
  if (!got) return { locked: false };
  try {
    const owner = readJson(ctx, ownerFile);
    const next = fn(owner);
    if (next === null) ctx.writeFile(ownerFile, '');
    else if (next !== undefined) ctx.writeFile(ownerFile, JSON.stringify(next));
    return { locked: true, owner, next };
  } finally { removeLock(ctx, lockFile); }
}

/** Whether `owner` is a live run that is not stopping: only then does it hold the watch against a new launch. */
/**
 * Issue #304: and only while it shows life: its process runs, started no earlier than the last boot (a pid can be reused by another program after a
 * restart), and its beat, or its claim before the first beat, is fresh. A dead or silent owner is taken over by a new launch with no question.
 */
function ownerLives(ctx, owner, slot) {
  if (!pidAlive(ctx, owner.pid) || beforeBoot(ctx, owner.at)) return false;
  const beat = readJson(ctx, slot.beat);
  const sign = Math.max(Number(beat?.at) || 0, Number(beat?.errorAt) || 0, Number(owner.at) || 0);
  return !sign || fresh({ at: sign, every: Number(beat?.every) || 120 }, nowMs(ctx));
}
const holds = (ctx, owner, slot) => Boolean(owner?.run) && !owner.stopped && ownerLives(ctx, owner, slot);

/** Claims the watch of this harness for a new run, or returns the line that refuses. */
async function playerClaim(ctx) {
  const run = newRun(ctx);
  const tool = ctx.session?.tool ?? 'claude';
  const slot = playerFiles(ctx, tool);
  let refused = null;
  const r = await startUnderPlayerLock(ctx, slot, (owner) => {
    // Issue #438: an owner whose last delivery failed (its chat is gone) is taken over by another session with no question.
    const failed = deliveryFailed(readJson(ctx, slot.beat)) && owner?.session !== (ctx.session?.id ?? null);
    if (holds(ctx, owner, slot) && !failed && owner.pid !== myPid(ctx)) { refused = `The Player's watch already runs in ${TOOL_NAME[owner.tool] ?? owner.tool}${owner.session && owner.session !== (ctx.session?.id ?? null) ? ' (another session)' : ' (this session)'}: it is not started a second time.`; return undefined; }
    if (failed) ctx.writeFile(slot.beat, ''); // the failed owner's beat is not the new owner's
    // Issue #502: a watch started again after a wake keeps how long it has been running.
    const woke = readJson(ctx, slot.woke);
    const since = keepsPlace(woke, { now: nowMs(ctx), bootAt: bootMs(ctx) }) ? woke.since : nowMs(ctx);
    return { run, pid: myPid(ctx), at: nowMs(ctx), since, tool, session: ctx.session?.id ?? null, version: installedVersion(ctx) ?? undefined };
  }, (holder) => Boolean(holder) && holder !== tool); // a second watch of the same harness is refused at once
  if (!r.locked) return { refused: "The Player's watch is being started by another command right now: it is not started a second time." };
  return refused ? { refused } : { run, tool, slot };
}

/** The harness and files of the run a launcher claimed, for its child. */
function playerSlotOfRun(ctx, run) {
  const found = PLAYER_HARNESSES.map((tool) => ({ tool, slot: playerFiles(ctx, tool) })).find(({ slot }) => readJson(ctx, slot.owner)?.run === run);
  const tool = ctx.session?.tool ?? 'claude';
  return found ?? { tool, slot: playerFiles(ctx, tool) };
}

/** The state of run `run`: 'owner' (it runs), 'stopped' (a --wait-off for it), 'gone' (another run took over, or it was cleared). */
function playerRunState(ctx, slot, run) {
  const owner = readJson(ctx, slot.owner);
  if (owner?.run !== run) return 'gone';
  return owner.stopped ? 'stopped' : 'owner';
}

/** Stops the Player's watch of the harness that asks: the running child keeps its ownership, marked stopped, until it sees it and exits. */
async function playerWaitOff(ctx) {
  const slot = playerFiles(ctx, ctx.session?.tool ?? 'claude');
  const r = await startUnderPlayerLock(ctx, slot, (owner) => (owner?.run && pidAlive(ctx, owner.pid) ? { ...owner, stopped: true } : null));
  if (!r.locked) { ctx.err("huddle next --wait-off: the Player's watch is being started right now; run it again in a moment."); return 1; }
  ctx.writeFile(slot.beat, '');
  ctx.writeFile(slot.woke, '');
  ctx.writeFile(slot.offered, '');
  ctx.out("The Player's watch stops at its next round.");
  return 0;
}

/**
 * Issue #502: the part of a stalled flow that is this watch's to tell: the reasons of the Issues routed to its harness. When that is all of them, the
 * stalled block is the very same, key included.
 */
function stalledFor(stalled, routes, tool) {
  if (!stalled) return null;
  const reasons = stalled.reasons.filter((r) => routes[r.issue] === tool);
  if (reasons.length === stalled.reasons.length) return stalled;
  if (!reasons.length) return null;
  const cycles = stalled.cycles.filter((c) => c.path.some((n) => routes[n] === tool));
  return { reasons, cycles, key: stalledKeyOf(reasons, cycles) };
}
const stalledKeyOf = (reasons, cycles) => 'stalled:' + createHash('sha1').update(JSON.stringify([reasons.map((r) => [r.issue, r.text]), cycles.map((c) => c.text)])).digest('hex').slice(0, 8);

/** Review of PR #251: what codex queue answered: { queued, resumed, note }. A plain boolean (older callers, tests) is queued and resumed. */
const queueAnswer = (r) => (typeof r === 'object' && r !== null ? r : { queued: r !== false, resumed: r !== false });

/**
 * Issue #410: the Codex CLI has no way to list, replace or remove a queued message (`codex queue` only adds), so each watch keeps a record per Codex
 * thread of the wake it queued and the chat has not read yet, and queues no other until the chat reads the state (`huddle next` or `huddle queue`
 * run from that thread). A record older than WAKE_LIMIT_MS is ignored: a message the person deleted must not silence the watch for good.
 */
const WAKE_LIMIT_MS = 6 * 60 * 60 * 1000;
function wakeFile(ctx, config, watch, thread) {
  const id = createHash('sha1').update(`${config.platform}|${config.host ?? ''}|${String(config.project).toLowerCase()}|${thread}`).digest('hex').slice(0, 12);
  return path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).steps), `huddle-wake-${watch}-${id}.json`);
}
function wakePending(ctx, config, watch, thread) {
  try {
    const at = readJson(ctx, wakeFile(ctx, config, watch, thread))?.at;
    return Number.isFinite(at) && nowMs(ctx) - at < WAKE_LIMIT_MS;
  } catch { return false; }
}
function wakeMark(ctx, config, watch, thread) {
  try { ctx.writeFile(wakeFile(ctx, config, watch, thread), JSON.stringify({ at: nowMs(ctx) })); } catch { /* the record only holds back later wakes */ }
}
/** The chat acted on the wake (Issue #415): only the skills' first read, `next|queue --json --wake-read`, clears it; both watches may then queue one new wake. */
function wakeRead(ctx, config) {
  const thread = ctx.codexThread;
  if (!thread || !ctx.wakeReadFlag) return;
  for (const watch of ['player', 'coach']) {
    try { if (readJson(ctx, wakeFile(ctx, config, watch, thread))) ctx.writeFile(wakeFile(ctx, config, watch, thread), ''); } catch { /* best effort */ }
  }
}

/** `huddle next --wait`: no tokens while nothing is actionable; wakes the Player's session to start, resume, or hear an Issue finished. */
async function playerWait({ request, config, adapter, ctx }) {
  if (!request.run && (!allowsRoleAutomation(ctx, 'player') || !(await playerLogin({ ctx, config, adapter })))) {
    return roleAutomationError(ctx, 'player');
  }
  if (request.codex) {
    if (!ctx.codexThread) { ctx.err('huddle next --wait --codex: no CODEX_THREAD_ID here, so this is not a command of a Codex session. Run it without --codex.'); return 1; }
    if (ctx.codexNoNetwork) { ctx.err('huddle next --wait --codex: this command runs in the Codex sandbox with no network. Run it again with network access: approve it when Codex asks.'); return 1; }
    const claim = await playerClaim(ctx); // claimed before the child starts, so a launch at the same moment is refused
    if (claim.refused) { ctx.out(claim.refused); return 1; }
    const seen = [...request.seen];
    const child = ctx.startDetached(['next', '--wait', String(request.wait), ...(seen.length ? ['--seen', seen.join(',')] : []), ...(request.keepPolling ? ['--keep-polling'] : []), '--codex-thread', ctx.codexThread, '--run', claim.run]);
    await startUnderPlayerLock(ctx, claim.slot, (owner) => (owner?.run === claim.run ? (Number.isInteger(child) ? { ...owner, pid: child } : null) : undefined)); // the child holds it from now on
    if (!Number.isInteger(child)) { ctx.err("huddle next --wait --codex: the Player's watch could not start a process of its own."); return 1; }
    ctx.out("The Player's watch waits in the background, with no tokens: when an Issue can start or the Coach answers, this Codex session gets a message and goes on.");
    return 0;
  }
  let run = request.run;
  let tool;
  let slot;
  if (run) {
    // A child of a launcher: it adopts the run it was given, and only if that run still owns the watch.
    ({ tool, slot } = playerSlotOfRun(ctx, run));
    const r = await startUnderPlayerLock(ctx, slot, (owner) => (owner?.run === run && !owner.stopped ? { ...owner, pid: myPid(ctx) } : undefined));
    if (!r.locked || r.owner?.run !== run || r.owner?.stopped) { ctx.out(JSON.stringify({ stopped: true })); if (r.owner?.run === run) await startUnderPlayerLock(ctx, slot, (o) => (o?.run === run ? null : undefined)); return 0; }
  } else {
    const claim = await playerClaim(ctx);
    if (claim.refused) { ctx.out(claim.refused); return 1; }
    ({ run, tool, slot } = claim);
  }
  let woke = false; // Issue #502: set when the run ends because it told its session something
  let note;
  const beat = (error = null) => {
    try {
      const old = readJson(ctx, slot.beat) ?? {};
      const check = error ? { at: old.at ?? null, lastError: error, errorAt: nowMs(ctx) } : { at: nowMs(ctx) };
      ctx.writeFile(slot.beat, JSON.stringify({ ...check, every: request.wait, ...(note && { note }) }));
    } catch { /* a lost beat only reads late */ }
  };
  // Before any round and right before telling anything: a stopped run says so and ends; a run another launch took over ends in silence.
  const standDown = () => {
    const state = playerRunState(ctx, slot, run);
    if (state === 'owner') return !allowsRoleAutomation(ctx, 'player');
    if (state === 'stopped') ctx.out(JSON.stringify({ stopped: true }));
    return true;
  };
  // Issue #438: this loop ends, and frees the watch, when its chat is gone or a newer plugin is installed: it must never hold a watch that wakes nobody.
  const stopWith = (stopReason, extra = {}) => {
    try { ctx.writeFile(slot.beat, JSON.stringify({ at: readJson(ctx, slot.beat)?.at ?? nowMs(ctx), every: request.wait, stopReason, ...extra })); } catch { /* the owner is freed anyway */ }
    ctx.out(JSON.stringify({ stopped: true, reason: stopReason, ...(stopReason === 'old-version' && { message: reloadLine(extra) }) }));
    return 0;
  };
  let lastDeliveryError = null;
  let followed = null; // the Player's own open Issues at the last round, to tell when one finishes
  let routed = {}; // Issue #502: the harness each of them was routed to at the last round
  let toldKey; // Issue #302: the stalled key of the last round (undefined before the first)
  const done = new Set(); // finished Issues not yet delivered: kept until a delivery succeeds
  try {
    if (request.run && !(await playerLogin({ ctx, config, adapter }))) return roleAutomationError(ctx, 'player');
    for (;;) {
      if (standDown()) return 0;
      const newer = newerInstalled(ctx);
      if (newer) return stopWith('old-version', { ranVersion: newer.ran, installedVersion: newer.installed });
      try {
        beat(); // Issue #502: the routing below counts this watch, so it shows life before the plan is read
        const plan = await nextPlan({ config, adapter, ctx: { ...ctx, out: () => {} }, self: tool, holds: true });
        const now = new Set(plan.mine);
        for (const n of followed ?? []) {
          if (now.has(n) || done.has(n) || request.seen.has(`done:#${n}`)) continue;
          // Gone from the Player's list: finished only when the Issue really closed (an unassigned Issue leaves the list too). A check
          // that fails (the network) keeps the Issue followed, so the next round asks again.
          let st;
          try { st = await adapter.issueState(n); } catch { now.add(n); continue; }
          if (st && st.open === false && routed[n] === tool) done.add(n);
        }
        followed = now;
        routed = { ...routed, ...plan.routes };
        // Issue #570: a start told before the disk filled up did not begin: it is told again, once, when the disk has room.
        for (const w of plan.wait) if (w.disk) request.seen.delete(`start:#${w.issue}`);
        const start = plan.start.filter((x) => !request.seen.has(`start:#${x.issue}`));
        const resume = plan.resume.filter((x) => !request.seen.has(x.key));
        const finished = [...done];
        // Issue #302: a stalled flow is told once per set of reasons (its key is a hash of them), never again while the set stays the same.
        // The first round only sets the baseline (the session that started the watch has just seen that state); a later change of the set wakes it.
        const mineStalled = stalledFor(plan.stalled, plan.routes, tool);
        const stalledKey = mineStalled?.key ?? null;
        const stalled = stalledKey && toldKey !== undefined && stalledKey !== toldKey && !request.seen.has(stalledKey) ? mineStalled : null;
        toldKey = stalledKey;
        if (start.length || resume.length || finished.length || stalled) {
          const actionable = { start, resume, finished, ...(stalled && { stalled }), keys: [...start.map((x) => `start:#${x.issue}`), ...resume.map((x) => x.key), ...finished.map((n) => `done:#${n}`), ...(stalled ? [stalled.key] : [])] };
          if (standDown()) return 0; // checked right before telling anything
          let answer = { queued: true, resumed: true };
          const held = Boolean(request.thread) && wakePending(ctx, config, 'player', request.thread);
          if (request.thread && !held) {
            // Issue #410: a pointer to the current state, never a specific order that may be stale when the chat reads it.
            try { answer = queueAnswer(ctx.codexQueue?.(request.thread, `Huddle (Player): the board changed (seen keys: ${actionable.keys.join(',')}). Run $huddle-play to read the current state; if nothing is left to do, say so in one line.${answerIn(ctx, config)}`)); } catch (e) { answer = { queued: false, error: String(e?.message ?? e) }; }
            if (answer.queued && answer.resumed === false) wakeMark(ctx, config, 'player', request.thread);
          }
          if (held) {
            // Issue #410: one unread wake is already in the chat; these keys stay unseen, so the first wake after the chat reads covers them.
            note = 'queued; Codex could not resume the session at once: it reads the message when it runs next (one wake waits unread; no other is queued until the chat reads the state)';
            beat();
          } else if (!answer.queued) {
            const error = String(answer.error ?? 'codex queue failed').split('\n')[0].slice(0, 160);
            if (request.thread && chatGone(error, lastDeliveryError)) return stopWith('chat-gone');
            lastDeliveryError = error;
            beat(`${DELIVERY_FAILED} (${error}); trying again next round`);
          } else if (answer.resumed && !request.keepPolling) {
            lastDeliveryError = null;
            ctx.out(JSON.stringify({ actionable }, null, 2));
            woke = true;
            return 0;
          } else {
            // A detached Codex watch keeps ownership and keeps polling even if its message resumed the chat.
            lastDeliveryError = null;
            for (const key of actionable.keys) request.seen.add(key);
            done.clear();
            note = answer.resumed ? null : 'queued; Codex could not resume the session at once: it reads the message when it runs next';
            beat();
          }
        }
      } catch (e) { beat(String(e?.message ?? e).split('\n')[0].slice(0, 200)); }
      await ctx.sleep(request.wait * 1000);
    }
  } finally {
    await startUnderPlayerLock(ctx, slot, (owner) => { // Issue #524: waits briefly for a busy lock, so its claim is not left behind
      if (owner?.run !== run) return undefined;
      if (woke && !owner.stopped) ctx.writeFile(slot.woke, JSON.stringify({ at: nowMs(ctx), since: owner.since ?? owner.at }));
      return null; // the run ended (a wake, a stop, an error): its claim goes with it
    });
  }
}

async function queueWait({ request, config, adapter, ctx }) {
  if (!allowsRoleAutomation(ctx, 'coach')) return roleAutomationError(ctx, 'coach');
  if (!same(await adapter.me(), config.ai_manager)) { ctx.out('huddle queue --wait is for the Coach only.'); return 1; }
  // Issue #211: one watch per repo on the machine, whatever the tool: the session that holds it keeps it; another one says so and stops here.
  const took = takeOverLine(ctx, request);
  const [watchFiles, ...olderFiles] = coachWatchFiles(ctx);
  const ownerFile = watchFiles.watchOwner;
  const owner = (extra = {}) => ({ tool: ctx.session?.tool ?? 'claude', session: ctx.session?.id ?? null, pid: myPid(ctx), at: nowMs(ctx), version: installedVersion(ctx) ?? undefined, ...extra });
  const claim = (extra) => { try { ctx.writeFile(ownerFile, JSON.stringify(owner(extra))); } catch { /* best effort */ } };
  const acquire = () => withWatchLock(ctx, `${ownerFile}.lock`, ownerFile, (current) => {
    if (request.coachRun) {
      const matches = current?.run === request.coachRun && current.pid === myPid(ctx);
      return matches && ctx.readFile(watchFiles.watchStop) !== '1' ? current : undefined;
    }
    const elsewhere = watchHeldElsewhere(ctx, { takeOver: request.takeOver });
    if (elsewhere) return undefined;
    return owner({ every: request.wait });
  });
  let lease = acquire();
  // The detached worker can reach this command before its launcher publishes the owner and releases the lock.
  if (request.coachRun) {
    for (let tries = 0; !lease.locked && tries < 20; tries++) {
      await ctx.sleep(100);
      lease = acquire();
    }
  }
  if (!lease.locked) return 1;
  if (lease.next === undefined) {
    if (request.coachRun) return 0;
    const elsewhere = watchHeldElsewhere(ctx, { takeOver: request.takeOver });
    if (elsewhere) ctx.out(elsewhere);
    return 1;
  }
  if (took) ctx.out(took);
  if (took) {
    for (const files of olderFiles) {
      if (Number(readJson(ctx, files.watchOwner)?.reviewingUntil) > nowMs(ctx)) {
        ctx.writeFile(files.watchOwner, '');
        ctx.writeFile(files.watchBeat, '');
      }
    }
  }
  const stop = watchFiles.watchStop;
  if (!request.coachRun) ctx.writeFile(stop, '0'); // the detached launcher already cleared its stop flag
  const quiet = { ...ctx, out: () => {}, labelsCountFile: null };
  const stopped = () => {
    const requested = ctx.readFile(stop) === '1';
    if (request.coachRun && readOwner(ctx)?.run !== request.coachRun) return true;
    if (!requested && allowsRoleAutomation(ctx, 'coach')) return false;
    if (requested || readOwner(ctx)?.pid === myPid(ctx)) {
      ctx.writeFile(stop, '0');
      ctx.writeFile(watchFiles.watchBeat, '');
      ctx.writeFile(ownerFile, '');
    }
    ctx.out(JSON.stringify({ stopped: true }));
    return true;
  };
  // Issue #191: a round starts every interval from the start of the last one (a slow round does not push the next one back), and the full
  // labels pass, which can take minutes on a big project, runs at most every 15 minutes.
  const LABELS_EVERY = 15 * 60 * 1000;
  let lastLabels = null;
  const answered = new Set(); // Issue #195: conflicting PR/MR heads this loop already asked to update
  const reviewedCache = new Map(); // Issue #304: PR/MR@head -> whether the Coach's own review of that head is already in its comments
  const delivered = new Set();
  const heldFile = `${watchFiles.watchBeat}.held`;
  const saved = readJson(ctx, heldFile) ?? olderFiles.map((files) => readJson(ctx, `${files.watchBeat}.held`)).find(Array.isArray);
  if (Array.isArray(saved) && readJson(ctx, heldFile) === null) ctx.writeFile(heldFile, JSON.stringify(saved));
  let held = new Set(Array.isArray(saved) ? saved : []);
  const saveHeld = (next) => {
    if (held.size !== next.size || [...next].some((key) => !held.has(key))) {
      held = next;
      try { ctx.writeFile(heldFile, JSON.stringify([...next])); } catch { /* a full disk (Issue #570) must not stop the round that says so */ }
    }
  };
  // Issue #570: the stop for the disk that was already told, next to the heartbeat, so a wait that starts again does not repeat it (no skill knows a key for it).
  const stopFile = `${watchFiles.watchBeat}.disk`;
  let stopTold = readJson(ctx, stopFile);
  const saveStop = (next) => {
    if (JSON.stringify(next) === JSON.stringify(stopTold)) return;
    stopTold = next;
    try { ctx.writeFile(stopFile, next ? JSON.stringify(next) : ''); } catch { /* told again by the next wait, better than never */ }
  };
  let deliveryNote = null;
  // Issue #438: this loop ends, and frees the watch, when its chat is gone or a newer plugin is installed.
  const stopWith = (stopReason, extra = {}) => {
    try { ctx.writeFile(watchFiles.watchBeat, JSON.stringify({ at: readJson(ctx, watchFiles.watchBeat)?.at ?? nowMs(ctx), every: request.wait, stopReason, ...extra })); } catch { /* the owner is freed anyway */ }
    if (readOwner(ctx)?.pid === myPid(ctx)) ctx.writeFile(ownerFile, '');
    ctx.out(JSON.stringify({ stopped: true, reason: stopReason, ...(stopReason === 'old-version' && { message: reloadLine(extra) }) }));
    return 0;
  };
  let lastDeliveryError = null;
  for (;;) {
    if (stopped()) return 0;
    const newer = request.thread ? newerInstalled(ctx) : null;
    if (newer) return stopWith('old-version', { ranVersion: newer.ran, installedVersion: newer.installed });
    const started = nowMs(ctx);
    try {
      // Issue #537: the steps that wait for the person are items of the watch too, one per Issue at its current step (`waits: 'step'`).
      const withSteps = await queueSteps({ config, adapter, ctx: quiet, waiting: await waitingWithHeads({ config, adapter, ctx: quiet }) });
      const drafts = await watchDrafts({ config, adapter, ctx: quiet });
      const all = [...withSteps.waiting, ...withSteps.steps.map((s) => ({ waits: 'step', ...s })), ...drafts.items];
      if (stopped()) return 0;
      beatWatch(ctx, request.wait, null, deliveryNote);
      // Issue #570: with the disk almost full a review waits as one held by a decision does, and is told once when there is room, also when its key was seen: the
      // session may have been told of it and not have started it. One the Coach already reviewed at that head, or that conflicts (no review starts for it), is left out.
      const computer = computerNow(ctx, { keeps: true });
      const forDisk = new Set();
      if (computer?.holds) {
        for (const w of all) {
          if (w.waits === 'review' && w.heldBy === undefined && w.merge !== 'conflicting' && (held.has(seenKey(w)) || !(await reviewedAtHead({ w, config, adapter, cache: reviewedCache })))) forDisk.add(seenKey(w));
        }
      }
      saveStop(stopStillTold(stopTold, computer, nowMs(ctx)));
      const tellStop = forDisk.size > 0 && !stopTold; // the stop itself wakes the session once, also when nothing else waits
      const released = new Set(all.filter((w) => w.waits === 'review' && w.heldBy === undefined && held.has(seenKey(w)) && !forDisk.has(seenKey(w))).map(seenKey));
      saveHeld(new Set([...released, ...forDisk, ...all.filter((w) => w.heldBy !== undefined).map(seenKey)]));
      // Issue #544: a draft key this round could not check (a failed read) counts as still waiting, so it is neither dropped nor told again.
      const waitingKeys = new Set(all.map(seenKey));
      const gone = (key) => !waitingKeys.has(key) && !(key.startsWith('draft:') && drafts.keep(key));
      for (const key of delivered) if (gone(key)) delivered.delete(key);
      // Issue #537: a told step key goes once its step no longer waits, so a later list that reaches the same step wakes the watch again.
      // Issue #539: a told draft key goes too once that draft is no longer hidden, so a PR/MR turned back into a draft is told again.
      for (const key of request.seen) if ((key.startsWith('step:') || key.startsWith('draft:')) && gone(key)) request.seen.delete(key);
      const actionable = all.filter((w) => {
        const key = seenKey(w);
        return w.heldBy === undefined && !forDisk.has(key) && (released.has(key) || (!request.seen.has(key) && !delivered.has(key)));
      });
      const fresh = [];
      for (const w of actionable) {
        const key = seenKey(w);
        if (w.waits === 'review' && w.merge === 'conflicting') {
          if (!answered.has(key)) {
            answered.add(key);
            await askToUpdate({ w, config, adapter, ctx: quiet });
          }
          if (released.delete(key)) saveHeld(new Set([...held].filter((k) => k !== key)));
          continue;
        }
        if (w.waits === 'review' && !released.has(key) && await reviewedAtHead({ w, config, adapter, cache: reviewedCache })) continue;
        fresh.push(w);
      }
      if (stopped()) return 0;
      if ((fresh.length || tellStop) && request.thread && wakePending(ctx, config, 'coach', request.thread)) {
        // Issue #410: one unread wake is already in the chat; these items stay unseen, so the first wake after the chat reads covers them.
        beatWatch(ctx, request.wait, null, 'queued; Codex could not resume the session at once: it reads the message when it runs next (one wake waits unread; no other is queued until the chat reads the state)');
      } else if (fresh.length || tellStop) {
        const keys = new Set(fresh.map(seenKey));
        // Issue #410: a pointer to the current state, never a count or an order that may be stale when the chat reads it.
        // Issue #572: always with the words «the board changed»: /huddle-watch adds `--wake-read` by them, and without it the watch holds back its later wakes.
        let answer = { queued: true, resumed: true };
        if (request.thread) {
          try { answer = queueAnswer(ctx.codexQueue?.(request.thread, `Huddle's watch: the board changed${keys.size ? ` (seen keys: ${[...keys].join(',')})` : ''}${tellStop ? `: ${computer.why}` : ''}. Run $huddle-watch to read the current state; if nothing waits for the Coach, say so in one line.${answerIn(ctx, config)}`)); } catch (e) { answer = { queued: false, error: String(e?.message ?? e) }; }
        }
        if (request.thread && answer.queued && answer.resumed === false) wakeMark(ctx, config, 'coach', request.thread);
        if (!answer.queued) {
          const error = firstLine(answer.error ?? 'codex queue failed');
          if (request.thread && chatGone(error, lastDeliveryError)) return stopWith('chat-gone');
          lastDeliveryError = error;
          throw new Error(`${DELIVERY_FAILED} (${error}); trying again next round`);
        }
        lastDeliveryError = null;
        if (tellStop) saveStop({ at: nowMs(ctx) });
        saveHeld(new Set([...held].filter((key) => !keys.has(key))));
        if (stopped()) return 0;
        const resumed = answer.resumed !== false;
        if (resumed && !(request.thread && readAlways(ctx))) {
          claim({ reviewingUntil: nowMs(ctx) + 45 * 60 * 1000, reviewingSince: nowMs(ctx), took: fresh.map((w) => (w.waits === 'review' ? reviewRef(config, w.pr) : `Issue #${w.issue}`)) });
          ctx.out(JSON.stringify({ ...(computer?.holds && { computer }), waiting: withAsked(ctx, fresh) }, null, 2));
          return 0;
        }
        for (const key of keys) delivered.add(key);
        deliveryNote = resumed ? null : 'queued; Codex could not resume the session at once: it reads the message when it runs next';
        beatWatch(ctx, request.wait, null, deliveryNote);
      }
      if (lastLabels === null || started - lastLabels >= LABELS_EVERY) {
        lastLabels = started;
        try { await labelsRun({ args: [], config, adapter, ctx: quiet }); } catch { /* the labels pass is best effort: the next one tries again */ }
      }
    } catch (e) { beatWatch(ctx, request.wait, String(e?.message ?? e).split('\n')[0].slice(0, 200)); } // offline, rate-limited: it shows in huddle status, and the next round tries again
    if (stopped()) return 0; // the labels pass can take minutes: look again before sleeping
    await ctx.sleep(Math.max(0, request.wait * 1000 - (nowMs(ctx) - started)));
  }
}

function launchCodexCoachWatch(ctx, request) {
  const [{ watchOwner, watchStop }] = coachWatchFiles(ctx);
  let launchFailed = false;
  const result = withWatchLock(ctx, `${watchOwner}.lock`, watchOwner, () => {
    // Read this again under the launch lock in case the Coach just turned "always" off.
    if (request.ensure && !readAlways(ctx)) return undefined;
    const records = coachWatchRecords(ctx);
    const elsewhere = records.map((record) => watchOwnerRefusal(ctx, record, request.takeOver)).find(Boolean);
    if (elsewhere) { ctx.out(elsewhere); return undefined; }
    const own = records.find(({ owner, beat }) => owner?.session === ctx.session?.id && coachWatchRunning(ctx, { owner, beat }));
    if (own) {
      if (!request.ensure) ctx.out('The watch already runs in Codex (this session).');
      return undefined;
    }
    const recent = records[0];
    const problem = coachWatchProblem(ctx, recent);
    const every = request.ensure ? recent.owner?.every ?? recent.beat?.every ?? request.wait : request.wait;
    const run = newRun(ctx);
    const seen = [...request.seen];
    const took = takeOverLine(ctx, request);
    const pid = ctx.startDetached(['queue', '--wait', String(every), ...(seen.length ? ['--seen', seen.join(',')] : []), ...(took ? ['--take-over'] : []), '--codex-thread', ctx.codexThread, '--coach-run', run]);
    if (!Number.isInteger(pid)) {
      ctx.err('huddle queue --wait --codex: the watch could not start a process of its own.');
      launchFailed = true;
      return undefined;
    }
    ctx.writeFile(watchStop, '0');
    if (took) ctx.out(took);
    if (problem) {
      const check = recent.beat?.at ? `last check ${ago(nowMs(ctx) - recent.beat.at)}` : 'no completed check';
      ctx.out(`Restarting the Codex watch: ${check}; ${WATCH_REASON[problem]}.`);
    }
    ctx.out('The watch waits in the background, with no tokens: when something waits for the Coach, this Codex session gets a message and goes on.');
    return { tool: 'codex', session: ctx.codexThread, pid, at: nowMs(ctx), every, run, version: installedVersion(ctx) ?? undefined };
  });
  if (!result.locked) {
    ctx.out('The watch is being started by another command right now.');
    return 1;
  }
  return !launchFailed && (result.next || request.ensure) ? 0 : 1;
}

/**
 * Issue #569: { limit, used, room, waitsForRoom? } for the Coach's reviews. Huddle keeps no record of a review that runs, so `used` counts the PRs/MRs the caller
 * names with `--reviewing` that still wait here (one that left the queue has ended). A review held by a decision, a step or the disk waits for that, not for room.
 */
function reviewRoom({ ctx, waiting, reviewing = new Set(), diskHolds = false }) {
  const { limit } = limitNow(ctx);
  const reviews = waiting.filter((w) => w.waits === 'review');
  const prs = [...new Set(reviews.map((w) => w.pr))]; // Issue #570: a PR/MR that closes two Issues is one review
  const used = prs.filter((pr) => reviewing.has(pr)).length;
  const able = prs.filter((pr) => reviewing.has(pr) || reviews.every((w) => w.pr !== pr || w.heldBy === undefined)).length;
  const more = limit === null || diskHolds ? 0 : Math.max(0, able - limit);
  return { limit, used, room: roomLeft(used, limit), ...(more && { waitsForRoom: `${more} of these ${prs.length} reviews wait${more === 1 ? 's' : ''} only for room: ${atOnce(limit)} (${CHANGE_LIMIT})` }) };
}

async function queue({ args, config, adapter, ctx }) {
  const request = queueRequest(args);
  if ((request.always || request.waitOff || request.codex) && !allowsRoleAutomation(ctx, 'coach')) {
    return roleAutomationError(ctx, 'coach');
  }
  if (request.waitOff) {
    if (ctx.session?.id && !same(await adapter.me(), config.ai_manager)) {
      ctx.out('huddle queue --wait-off is for the Coach only.');
      return 1;
    }
    const [primary, ...older] = coachWatchFiles(ctx);
    const stopped = withWatchLock(ctx, `${primary.watchOwner}.lock`, primary.watchOwner, () => {
      for (const files of [primary, ...older]) {
        ctx.writeFile(files.watchAlways, '0');
        ctx.writeFile(files.watchStop, '1');
        ctx.writeFile(files.watchBeat, '');
        if (files !== primary) ctx.writeFile(files.watchOwner, '');
      }
      return null;
    });
    if (!stopped.locked) { ctx.err('The watch is being started. Run the stop command again in a moment.'); return 1; }
    ctx.out('The watch stops at its next round, and it will not start again by itself.');
    return 0;
  }
  if (request.always) {
    if (!same(await adapter.me(), config.ai_manager)) { ctx.out('huddle queue --always is for the Coach only.'); return 1; }
    ctx.writeFile(coachWatchFiles(ctx)[0].watchAlways, '1');
    ctx.out('The watch will start in sessions of this repo using Coach or Both on this machine, until /huddle-watch off.');
    return 0;
  }
  if (request.wait && request.codex) {
    if (request.ensure && !readAlways(ctx)) return 0;
    // Issue #212: in Codex the agent's command must return; the watch runs as a process of its own and wakes the chat with `codex queue`.
    if (!ctx.codexThread) { ctx.err('huddle queue --wait --codex: no CODEX_THREAD_ID here, so this is not a command of a Codex session. Run it without --codex.'); return 1; }
    if (ctx.codexNoNetwork) { ctx.err('huddle queue --wait --codex: this command runs in the Codex sandbox with no network, so the watch could never reach the platform. Run it again with network access: approve it when Codex asks.'); return 1; }
    // Third review of PR #224: the Coach check comes first, before any owner or heartbeat write (the worker checks it again).
    let coach = false;
    try { coach = same(await adapter.me(), config.ai_manager); } catch (e) { ctx.out(`huddle queue --wait: could not check the login (${String(e?.message ?? e).split('\n')[0]}); nothing changed.`); return 1; }
    if (!coach) { ctx.out('huddle queue --wait is for the Coach only.'); return 1; }
    if (!request.takeOver) return launchCodexCoachWatch(ctx, request);
    // Explicit takeover keeps its existing approval and verifies the claim before starting a process.
    const took = takeOverLine(ctx, request);
    const elsewhere = watchHeldElsewhere(ctx, { takeOver: true });
    if (elsewhere) { ctx.out(elsewhere); return 1; }
    if (!took) return launchCodexCoachWatch(ctx, request);
    try {
      ctx.writeFile(coachWatchFiles(ctx)[0].watchOwner, JSON.stringify({ tool: ctx.session?.tool ?? 'codex', session: ctx.session?.id ?? null }));
      beatWatch(ctx, request.wait);
    } catch { /* checked below */ }
    if (readOwner(ctx)?.session !== (ctx.session?.id ?? null)) {
      ctx.out('The watch was not taken over: another session claimed it meanwhile.');
      return 1;
    }
    const seen = [...request.seen];
    ctx.startDetached(['queue', '--wait', String(request.wait), ...(seen.length ? ['--seen', seen.join(',')] : []), '--take-over', '--codex-thread', ctx.codexThread]);
    ctx.out(took);
    ctx.out('The watch waits in the background, with no tokens: when something waits for the Coach, this Codex session gets a message and goes on.');
    return 0;
  }
  if (request.wait) return queueWait({ request, config, adapter, ctx });
  wakeRead(ctx, config); // Issue #410: the chat reads the current state
  const { steps: stepItems, waiting } = await queueSteps({ config, adapter, ctx, waiting: withAsked(ctx, await waitingWithHeads({ config, adapter, ctx })) });
  // Issue #334: what no review item can show, the PRs/MRs that close no Issue. One list of the open ones, and one list of the merged ones per base: no call per PR/MR.
  const reviews = await readOpenList(adapter, ctx);
  const open = reviews ? await adapter.listOpenIssues() : [];
  const unlinked = reviews ? unlinkedOf({ reviews, open, config }) : [];
  let refsOnly = [];
  if (reviews) { try { refsOnly = await mergedWithoutClosing({ adapter, config, open }); } catch (e) { ctx.err(`huddle: could not read the merged PRs/MRs (${firstLine(e)})`); } }
  const { drafts } = await queueDrafts({ config, adapter, ctx, open, reviews }); // Issue #539
  const computer = computerNow(ctx, { keeps: true }); // Issue #570: with the disk almost full no review starts; one that runs goes on
  const items = computer?.holds ? waiting.map((w) => (w.waits === 'review' && !request.reviewing?.has(w.pr) ? { ...w, disk: true } : w)) : waiting;
  const room = reviewRoom({ ctx, waiting, reviewing: request.reviewing, diskHolds: computer?.holds });
  const openCap = openCapOf(config, open.map((i) => ({ ...i, labels: i.labels.map(renamer(config).toCore) })), new Set((reviews ?? []).filter((r) => !r.draft).map((r) => r.number)));
  if (request.json) {
    ctx.out(JSON.stringify({ ...room, ...(computer && { computer }), ...(openCap && { heldByOpenCap: openCap }), waiting: items, ...(stepItems.length && { steps: stepItems }), ...(drafts.length && { drafts }), unlinked, mergedWithoutClosing: refsOnly }, null, 2));
    return 0;
  }
  const notes = (w) => [w.due ? 'DUE: waited past decision_timeout_minutes' : '', w.asked ? `(${askedText(w.asked)})` : '', w.holds ? `holds ${w.holds.map((n) => `#${n}`).join(', ')}` : '', w.heldBy ? `held: waits for the ${w.heldFor === 'step' ? 'step' : 'answer'} on #${w.heldBy}` : ''].filter(Boolean).join(' ');
  const lines = waiting.flatMap((w) => {
    const line = `  #${w.issue}  ${w.waits.padEnd(10)}${(w.pr ? reviewRef(config, w.pr) : '').padEnd(8)} ${w.title}${notes(w) ? ` ${notes(w)}` : ''}`;
    return w.waits === 'decision' ? [line, ...questionContextLines(w)] : [line];
  });
  const sections = [];
  if (lines.length) sections.push(['Waiting for the Coach:', ...lines, ...(room.waitsForRoom ? [`${room.waitsForRoom}.`] : [])].join('\n'));
  if (openCap) sections.push(`${openCap.why}.`);
  if (stepItems.length) sections.push(['Steps only you can do:', ...stepItems.flatMap((s) => [
    `  waits for you: ${stepWords(s)}${notes(s) ? ` ${notes(s)}` : ''} — ${s.title}`,
    ...questionContextLines(s),
  ])].join('\n'));
  if (drafts.length) sections.push(['Drafts of work in progress (not in review):', ...drafts.map((d) => `  ${d.why} — ${d.title}`)].join('\n'));
  const live = unlinked.filter((u) => !u.draft);
  const unlinkedDrafts = unlinked.filter((u) => u.draft);
  if (live.length) sections.push(['Open PRs/MRs that close no Issue:', ...live.map((u) => unlinkedLine(config, u))].join('\n'));
  if (unlinkedDrafts.length) sections.push(['Drafts that close no Issue:', ...unlinkedDrafts.map((u) => unlinkedLine(config, u))].join('\n'));
  if (refsOnly.length) sections.push(refsOnly.flatMap((m) => m.issues.map((n) => refsMergedLine(config, m.number, n))).join('\n'));
  if (!sections.length) sections.push('Nothing is waiting for the Coach.');
  if (computerLines(computer).length) sections.push(computerLines(computer).join('\n'));
  ctx.out(sections.join('\n\n'));
  return 0;
}

function questionContextLines(item) {
  let age = 'unknown';
  if (item.ageMs !== null) {
    const units = [[86_400_000, 'd'], [3_600_000, 'h'], [60_000, 'm'], [1000, 's']];
    const [size, suffix] = units.find(([size]) => item.ageMs >= size) ?? units.at(-1);
    age = `${Math.floor(item.ageMs / size)}${suffix}`;
  }
  return [
    `    Area: ${item.milestone ?? 'No milestone'} · Age: ${age}`,
    ...(item.heldWork.length ? [`    Held work: ${item.heldWork.map(({ issue, title }) => `#${issue} ${title}`.trim()).join(', ')}`] : []),
    ...(item.waits === 'decision' && item.question ? [`    Question: ${item.question.replace(/\s+/g, ' ')}`] : []),
    ...(item.why ? [`    Why: ${item.why.replace(/\s+/g, ' ')}`] : []),
    ...(item.recommendation ? [`    Recommendation: ${item.recommendation.replace(/\s+/g, ' ')}`] : []),
  ];
}

// --- the PRs/MRs that close no Issue (Issue #334, docs/design.md §19) ------------------------------------------------------------------
// Huddle links a PR/MR to its Issue only through a closing keyword, so one that says «Refs #N» belongs to no Issue and is invisible to the board and the
// queue. This only makes it visible: it changes no matching.

/** The Issue numbers a PR/MR text points to without closing them («Refs #N», «Reference #N», «Part of #N», `owner/repo#N` when that is `project`). Ascending. */
function refsIn(text, project) {
  const mine = String(project ?? '').toLowerCase();
  const found = new Set();
  for (const [, repo, number] of String(text ?? '').matchAll(/\b(?:refs?|references?|part of)\b:?[ \t]+(?:([\w.-]+\/[\w.-]+))?#(\d+)/gi)) {
    if (repo && repo.toLowerCase() !== mine) continue;
    found.add(Number(number));
  }
  return [...found].sort((a, b) => a - b);
}

/** The branch an Issue names under «## Branch» (its first code span), or null. */
const branchOfIssue = (it) => /^## Branch[ \t]*\n+`([^`\n]+)`/m.exec(String(it.body ?? '').replace(/\r\n/g, '\n'))?.[1] ?? null;

/**
 * The open PRs/MRs into the staging or the default branch that close no Issue: { number, title, head, base, draft, issue, hint }, by number.
 * `issue` and `hint` say which Issue it seems to belong to: 'refs' (its text says «Refs #N») or 'branch' (its branch is the Branch of an open Issue), else null.
 * `reviews` is the one list the adapter read (openReviewList).
 */
function unlinkedOf({ reviews, open, config }) {
  const bases = new Set([config.staging_branch, config.default_branch ?? 'main'].filter(Boolean));
  return reviews.filter((r) => bases.has(r.base) && !r.closes.length).map((r) => {
    const [byRef] = refsIn(r.body, config.project);
    const byBranch = byRef === undefined && r.head ? open.find((i) => branchOfIssue(i) === r.head)?.number : undefined;
    return { number: r.number, title: r.title, head: r.head, base: r.base, draft: r.draft, issue: byRef ?? byBranch ?? null, hint: byRef !== undefined ? 'refs' : byBranch !== undefined ? 'branch' : null };
  }).sort((a, b) => a.number - b.number);
}

/** The adapter's open list, or null: the unlinked list is a help, so an adapter without it or a failed read says (at most) one line on stderr and shows nothing. */
async function readOpenList(adapter, ctx) {
  if (typeof adapter.openReviewList !== 'function') return null;
  try { return await adapter.openReviewList(); } catch (e) { ctx.err(`huddle: could not read the open PRs/MRs (${firstLine(e)})`); return null; }
}

const unlinkedLine = (config, u) => {
  const why = u.hint === 'refs' ? ` (it says «Refs #${u.issue}»)` : u.hint === 'branch' ? ` (its branch matches the Branch of #${u.issue})` : '';
  return `  ${reviewRef(config, u.number)} closes no Issue${why}: Huddle does not see it in review. Put «Closes #${u.issue ?? 'N'}» in its description, or open a separate Issue. («${u.title}», branch ${u.head || 'unknown'}${u.draft ? ', a draft' : ''})`;
};

/** The one line for a merged PR/MR that said «Refs #N» and closed nothing while #N is still open. */
const refsMergedLine = (config, pr, n) => `${reviewRef(config, pr)} merged and closed no Issue; #${n} is still open: if its work is done, close it (the Coach's session closes it with a comment); if not, say what is left`;

/**
 * The recently merged PRs/MRs (20 per base) into the staging or the default branch whose text only «Refs» Issues that are still open, and that closed nothing.
 * A PR/MR that closed an Issue, an Issue that is closed and an Issue with a PR/MR open for it are not reported. Newest first.
 */
async function mergedWithoutClosing({ adapter, config, open }) {
  const byNumber = new Map(open.map((i) => [i.number, i]));
  const found = [];
  for (const base of new Set([config.staging_branch, config.default_branch ?? 'main'].filter(Boolean))) {
    for (const pr of await adapter.mergedReviews(base, { limit: 20 })) {
      if (closesIn(pr.body, config.project).length) continue;
      const issues = refsIn(pr.body, config.project).filter((n) => byNumber.has(n) && !(byNumber.get(n).reviews ?? []).length);
      if (issues.length) found.push({ number: pr.number, issues, mergedAt: pr.mergedAt });
    }
  }
  return found.sort((a, b) => String(b.mergedAt).localeCompare(String(a.mergedAt)) || b.number - a.number).map(({ number, issues }) => ({ number, issues }));
}

// --- progress ---------------------------------------------------------------------------------------------------------------------------

const firstLine = (e) => String(e?.message ?? e).split('\n')[0];
const sameText = (a, b) => String(a).replace(/\r\n/g, '\n').trimEnd() === String(b).replace(/\r\n/g, '\n').trimEnd();

/** The areas and the total of the project: its milestones (open, or closed in the last 90 days) and how many open Issues have none. */
async function readProgress({ adapter, ctx }, open) {
  const milestones = await adapter.listMilestones({ since: windowStart(ctx.now?.() ?? new Date()) });
  return { milestones, result: progressOf({ milestones, noArea: open ? noAreaCount(open) : 0 }) };
}

/**
 * Keeps the «Huddle progress» Issue (docs/design.md §12): creates it once, rewrites it when its text changes, and heals duplicates on every run.
 * It is the Issue whose body starts with the marker and whose title is «Huddle progress» (isProgressIssue); anything else is never touched.
 * It is looked up with `findIssuesByTitle`, which reads the database: the list of open Issues the labels run already has comes from GitHub search,
 * which indexes a new Issue late, so a job and a local run a few seconds apart would each create one (0.3.0 smoke test).
 * More than one: the oldest stays, the others get «Duplicate of #N» and are closed (as not planned on GitHub). A project with no milestones gets no Issue.
 */
async function syncProgressIssue({ adapter, config, ctx, open, dry }) {
  if (config.progress_issue === false) return;
  try {
    const { milestones, result } = await readProgress({ adapter, ctx }, open);
    const body = issueBody(result);
    const [existing, ...duplicates] = findProgressIssues(await adapter.findIssuesByTitle(TITLE));
    for (const dup of duplicates) await closeDuplicate({ adapter, ctx, dry, dup, keep: existing });
    if (existing) {
      if (sameText(existing.body, body)) return;
      ctx.out(dry ? `Progress: would update Issue #${existing.number}.` : `Progress: updated Issue #${existing.number}.`);
      if (!dry) await adapter.updateIssue(existing.number, { body });
      return;
    }
    if (!milestones.length) return;
    if (dry) return void ctx.out('Progress: would create the «Huddle progress» Issue.');
    const created = await adapter.createIssue({ title: TITLE, body });
    ctx.out(`Progress: created Issue #${created.number}.`);
    try {
      await adapter.pinIssue(created);
    } catch (e) {
      ctx.out(`Progress: Issue #${created.number} created, but not pinned: ${firstLine(e)}`);
    }
  } catch (e) {
    ctx.out(`Progress not updated: ${firstLine(e)}`);
  }
}

/** Closes a duplicate progress Issue: closed first, then commented, so a comment never repeats on a later run. A failure is one line, not the end of the run. */
async function closeDuplicate({ adapter, ctx, dry, dup, keep }) {
  ctx.out(`Progress: Issue #${dup.number} duplicates #${keep.number}: ${dry ? 'would close it' : 'closing it'}.`);
  if (dry) return;
  try {
    await adapter.closeIssue(dup.number, { reason: 'not planned' });
    await adapter.postComment(dup.number, `Duplicate of #${keep.number}`);
  } catch (e) {
    ctx.out(`Progress: could not close #${dup.number}: ${firstLine(e)}`);
  }
}

async function progress({ args, adapter, ctx }) {
  const { result } = await readProgress({ adapter, ctx }, await adapter.listOpenIssues());
  ctx.out(args.includes('--json') ? JSON.stringify(result, null, 2) : tableText(result));
  return 0;
}

// --- areas ------------------------------------------------------------------------------------------------------------------------------
// The mechanics of /huddle-areas (Issue #42). The judgment is the skill's; every write prints what it will change first, and --dry-run stops there.

/** What `huddle areas ...` asks for, or null when the arguments do not fit (the caller prints the usage). */
function areasRequest(args) {
  const [sub, ...rest] = args;
  const flags = { json: false, dry: false, remaining: undefined, description: undefined };
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--json' && (sub === 'list' || sub === 'check')) flags.json = true;
    else if (a === '--dry-run' && (sub === 'set' || sub === 'assign')) flags.dry = true;
    else if (a === '--remaining' && sub === 'set' && flags.remaining === undefined && rest[i + 1] !== undefined) flags.remaining = rest[++i];
    else if (a === '--description' && sub === 'set' && flags.description === undefined && rest[i + 1] !== undefined) flags.description = rest[++i];
    else if (a.startsWith('--')) return null;
    else positional.push(a);
  }
  if (sub === 'list' || sub === 'check') return positional.length ? null : { sub, json: flags.json };
  if (sub === 'set') {
    const [title, ...extra] = positional;
    const clean = title?.trim();
    if (!clean || extra.length || /[\r\n]/.test(clean) || clean.toLowerCase() === 'none' || !/^\d+$/.test(flags.remaining ?? '')) return null;
    return { sub, title: clean, remaining: Number(flags.remaining), description: flags.description, dry: flags.dry };
  }
  if (sub === 'assign') {
    const [issue, title, ...extra] = positional;
    if (!isNumber(issue) || !title?.trim() || extra.length) return null;
    return { sub, issue: Number(issue), title: title.trim(), dry: flags.dry };
  }
  return null;
}

const indent = (text, pad) => text.split(/\r?\n/).map((l) => `${pad}${l}`.trimEnd()).join('\n');
const nothingWritten = 'Dry run: nothing was changed.';
const areaOrNone = (title) => (title ? `«${title}»` : 'no area');

async function areasRead({ adapter, ctx }) {
  const [milestones, openIssues, closedIssues] = await Promise.all([
    adapter.listMilestones({ since: windowStart(ctx.now?.() ?? new Date()) }), adapter.listOpenIssues(), adapter.listClosedIssues(),
  ]);
  return areasList({ milestones, openIssues, closedIssues });
}

async function areasSet({ req, adapter, ctx }) {
  const existing = await adapter.findMilestone(req.title);
  const title = existing?.title ?? req.title;
  const description = describeMilestone({ existing: existing?.description ?? null, remaining: req.remaining, purpose: req.description });
  if (existing && description === existing.description) {
    ctx.out(`Milestone «${title}» already says Huddle remaining: ${req.remaining}. Nothing to change.`);
    return 0;
  }
  const verb = existing ? 'update' : 'create';
  ctx.out(`${req.dry ? 'Would' : 'Will'} ${verb} milestone «${title}»:`);
  if (existing) {
    const before = remainingOf(existing.description);
    ctx.out(`  remaining: ${before.missing ? '(none)' : before.remaining} → ${req.remaining}`);
    if (existing.state === 'closed') ctx.out('  the milestone is closed and stays closed');
  }
  ctx.out(`  description:\n${indent(description, '    ')}`);
  if (req.dry) return void ctx.out(nothingWritten) ?? 0;
  if (existing) await adapter.updateMilestone(title, { description });
  else await adapter.createMilestone({ title, description });
  ctx.out('Done.');
  return 0;
}

async function areasAssign({ req, adapter, ctx }) {
  const none = req.title.toLowerCase() === 'none';
  const [open, closed] = await Promise.all([adapter.listOpenIssues(), adapter.listClosedIssues()]);
  const issue = [...open, ...closed].find((i) => i.number === req.issue);
  if (!issue) throw new Error(`Issue #${req.issue} not found among the open and closed Issues`);
  let target = null;
  if (!none) {
    const found = await adapter.findMilestone(req.title);
    if (!found) throw new Error(`no area «${req.title}». Create it first: huddle areas set "${req.title}" --remaining N`);
    target = found.title;
  }
  const now = issue.milestone ?? null;
  if (now === target) {
    ctx.out(target ? `Issue #${issue.number} is already in area «${target}». Nothing to change.` : `Issue #${issue.number} has no area. Nothing to change.`);
    return 0;
  }
  const will = req.dry ? 'Would' : 'Will';
  ctx.out(target ? `${will} put Issue #${issue.number} in area «${target}» (now: ${areaOrNone(now)}).` : `${will} take Issue #${issue.number} out of area «${now}».`);
  if (req.dry) return void ctx.out(nothingWritten) ?? 0;
  const done = await adapter.setIssueMilestone(issue.number, target);
  if (done?.reopened) ctx.out(`Milestone «${target}» was closed: reopened it, assigned the Issue and closed it again.`);
  ctx.out('Done.');
  return 0;
}

async function areas({ args, adapter, ctx }) {
  const req = areasRequest(args);
  if (req.sub === 'set') return areasSet({ req, adapter, ctx });
  if (req.sub === 'assign') return areasAssign({ req, adapter, ctx });
  const list = await areasRead({ adapter, ctx });
  if (req.sub === 'list') ctx.out(req.json ? JSON.stringify(list, null, 2) : listText(list));
  else {
    const check = checkOf(list);
    ctx.out(req.json ? JSON.stringify(check, null, 2) : checkText(check));
  }
  return 0;
}

// --- team ------------------------------------------------------------------------------------------------------------------------------

const LOGIN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** What `huddle team ...` asks for, or null when the arguments do not fit (the caller prints the usage). */
function teamRequest(args) {
  const [sub, login, ...flags] = args;
  if (sub === undefined) return {};
  if (sub === 'add' && LOGIN.test(login ?? '') && flags.every((f) => f === '--anyway') && flags.length <= 1) return { sub, login, anyway: flags.length === 1 };
  if (sub === 'remove' && LOGIN.test(login ?? '') && !flags.length) return { sub, login };
  return null;
}

/** Whether `login` exists on the platform and whether Huddle could assign an Issue to them. One call when they can, two when not. */
async function inspectLogin(adapter, login) {
  const assignable = await adapter.canAssign(login);
  return { assignable, exists: assignable || (await adapter.findUser(login)) };
}

const tick = (ok) => (ok ? '✔' : '✖');

async function teamList({ config, ctx }) {
  const adapter = await ctx.createPlatform(config);
  const rows = [{ login: config.ai_manager, role: 'Coach' }];
  for (const login of config.assignees) {
    const row = rows.find((r) => same(r.login, login));
    if (row) row.role += ', assignee';
    else rows.push({ login, role: 'assignee' });
  }
  const checked = await Promise.all(rows.map(async (r) => ({ ...r, ...(await inspectLogin(adapter, r.login)) })));
  const [w1, w2] = [Math.max(...checked.map((r) => r.login.length)), Math.max(...checked.map((r) => r.role.length))];
  ctx.out(`Team of ${config.project} (${config.platform}${config.host ? ` on ${config.host}` : ''})`);
  for (const r of checked) ctx.out(`${r.login.padEnd(w1)}  ${r.role.padEnd(w2)}  exists ${tick(r.exists)}  can be assigned ${tick(r.assignable)}`);
  for (const r of checked.filter((x) => !x.assignable)) ctx.out(`  ${r.login}: ${assignStep(config, r.login, r.exists)}`);
  return 0;
}

async function teamAdd({ login, anyway, config, ctx }) {
  if (config.assignees.some((a) => same(a, login))) {
    ctx.out(`${login} is already in assignees. Nothing changed.`);
    return 0;
  }
  const { assignable, exists } = await inspectLogin(await ctx.createPlatform(config), login);
  if (!assignable) {
    ctx.out(`${login} cannot be assigned: ${exists ? 'not a collaborator (GitHub) or a member with the role Developer or higher (GitLab) of this project' : 'there is no such user'}.`);
    ctx.out(assignStep(config, login, exists));
    if (!anyway) {
      ctx.out('huddle.json was not changed. Do the step, then run this again. To write the file now anyway, add --anyway.');
      return 1;
    }
    ctx.out(`--anyway: writing the file although ${login} cannot be assigned yet. Their Issues stay ready until the step above is done.`);
  }
  save(ctx, [...config.assignees, login]);
  ctx.out(`Added ${login} to assignees in huddle.json. Merge the change through a PR/MR (the skill huddle-team does it).`);
  return 0;
}

function teamRemove({ login, config, ctx }) {
  if (!config.assignees.some((a) => same(a, login))) {
    ctx.out(`${login} is not in assignees. Nothing changed.`);
    return 0;
  }
  save(ctx, config.assignees.filter((a) => !same(a, login)));
  ctx.out(`Removed ${login} from assignees in huddle.json. Open Issues already assigned to them keep that assignee. Merge the change through a PR/MR.`);
  return 0;
}

/** Writes huddle.json with the new assignees; nothing else in the text changes. */
function save(ctx, assignees) {
  const file = path.join(ctx.root, 'huddle.json');
  ctx.writeFile(file, withAssignees(ctx.readFile(file), assignees));
}

async function team({ args, config, ctx }) {
  const req = teamRequest(args);
  if (req.sub === 'add') return teamAdd({ ...req, config, ctx });
  if (req.sub === 'remove') return teamRemove({ ...req, config, ctx });
  return teamList({ config, ctx });
}

/** The doctor check: ⚠ for each assignee who cannot be assigned, with the step. A failed lookup (offline) is one ⚠, never a verdict on a person. */
async function teamCheck(adapter, config, report) {
  if (!config.assignees.length) return report('⚠', 'team', 'no assignees in huddle.json, so no Issue can be assigned. Add someone: huddle team add <login>');
  const results = await Promise.all(config.assignees.map((login) => inspectLogin(adapter, login).then((r) => ({ login, ...r }), (e) => ({ login, error: firstLine(e) }))));
  const failed = results.filter((r) => r.error);
  const cannot = results.filter((r) => !r.error && !r.assignable);
  for (const r of cannot) report('⚠', 'team', `${r.login} cannot be assigned, so their Issues stay ready. ${assignStep(config, r.login, r.exists)}`);
  if (failed.length) report('⚠', 'team', `not checked (${failed.map((r) => r.login).join(', ')}): ${failed[0].error}`);
  if (!cannot.length && !failed.length) report('✔', 'team', `all ${results.length} assignee${results.length === 1 ? '' : 's'} can be assigned`);
}

/** The doctor line for `planners` (Issue #464): none without planners; ⚠ for each login that is not a collaborator; a failed lookup (offline) is one ⚠, never a verdict. */
async function plannersCheck(adapter, config, report) {
  const planners = config.planners ?? [];
  if (!planners.length) return;
  const results = await Promise.all(planners.map((login) => inspectLogin(adapter, login).then((r) => ({ login, ...r }), (e) => ({ login, error: firstLine(e) }))));
  const failed = results.filter((r) => r.error);
  for (const r of results.filter((x) => !x.error && !x.assignable)) report('⚠', 'planners', `${r.login} is not a collaborator of this repo, so they cannot be assigned or plan its work. ${assignStep(config, r.login, r.exists)}`);
  if (failed.length) report('⚠', 'planners', `not checked (${failed.map((r) => r.login).join(', ')}): ${failed[0].error}`);
  const fine = results.filter((r) => !r.error && r.assignable).map((r) => r.login);
  if (fine.length) report('✔', 'planners', `${fine.join(', ')} (collaborator${fine.length === 1 ? '' : 's'}; they plan the work, the Coach keeps merges, releases and decisions)`);
}

// --- clean ----------------------------------------------------------------------------------------------------------------------------
// docs/design.md §16. Needs only git: ctx.git(args, { cwd, timeoutMs }) -> stdout (throws when git fails), ctx.rm(dir), ctx.touchedAt(worktree) -> ms | null,
// ctx.realpath(path), ctx.cwd, ctx.platform, ctx.now(). Issue #566: with a fetch it also asks the platform which PRs/MRs were merged, best effort: with no
// answer (no login, offline) the rules that need only git decide.

/**
 * Issue #566: { bytes, newest } of a folder: the disk that deleting it gives back and its newest change (ms). Links are not followed, and a file that
 * also has a name outside the folder (a package store's hard link) counts as nothing, since deleting this name frees nothing. Throws when a part cannot be read.
 */
function measure(dir) {
  let bytes = 0;
  let newest = 0;
  const shared = new Map();
  const stack = [dir];
  while (stack.length) {
    const file = stack.pop();
    const stat = lstatSync(file);
    newest = Math.max(newest, stat.mtimeMs, stat.ctimeMs);
    if (stat.isDirectory()) { for (const name of readdirSync(file)) stack.push(path.join(file, name)); continue; }
    if (stat.nlink > 1) {
      const id = `${stat.dev}:${stat.ino}`;
      const seen = (shared.get(id) ?? 0) + 1;
      shared.set(id, seen);
      if (seen !== stat.nlink) continue;
    }
    bytes += stat.blocks ? stat.blocks * 512 : stat.size;
  }
  return { bytes, newest };
}
const measured = (ctx, dir) => { try { return (ctx.measure ?? measure)(dir); } catch { return null; } };
const spaceText = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.ceil(bytes / 1e3)} kB`);
/** `most`: the figure is a maximum, because the packages of a worktree may be shared with another folder (copy-on-write) and Node cannot tell (Issue #574). */
const gaveBack = (bytes, most = false) => (bytes > 0 ? `gave back ${most ? 'up to ' : ''}about ${spaceText(bytes)}` : '');

/** What `huddle clean ...` asks for, or null when the arguments do not fit (the caller prints the usage). */
function cleanRequest(args) {
  if (args[0] === '--temp-dir' && (args.length === 1 || (args.length === 2 && args[1] === '--tests'))) return { makeTemp: true, tests: args.length === 2 };
  if (args.length === 2 && args[0] === '--remove-temp-dir' && args[1] && !args[1].startsWith('--')) return { removeTemp: args[1] };
  const known = { '--dry-run': 'dry', '--no-fetch': 'noFetch', '--quiet': 'quiet' };
  const req = { dry: false, noFetch: false, quiet: false };
  for (const a of args) {
    if (!known[a]) return null;
    req[known[a]] = true;
  }
  return req;
}

/** The flags of `update` (docs/design.md §17): { check, dry, json, answers: { key: value } }, or null when one is unknown or an --answer is not key=value. */
function updateRequest(args) {
  const req = { check: false, dry: false, json: false, answers: {}, accept: null, decline: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--accept' || a === '--decline') {
      const id = args[++i];
      if (!id || id.startsWith('--') || req.accept || req.decline) return null;
      req[a.slice(2)] = id;
    } else if (a === '--check') req.check = true;
    else if (a === '--dry-run') req.dry = true;
    else if (a === '--json') req.json = true;
    else if (a === '--answer') {
      const pair = args[++i] ?? '';
      const at = pair.indexOf('=');
      if (at < 1) return null;
      const raw = pair.slice(at + 1);
      let value = raw;
      try { value = JSON.parse(raw); } catch { /* not JSON: it is text */ }
      req.answers[pair.slice(0, at)] = value;
    } else return null;
  }
  return req;
}

/** The offers this machine said no to (Issue #457): one file in the shared folder, so a no is asked again on no other machine's account and never lands in the repo. */
const offersFile = (ctx) => path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).watchOwner), 'huddle-offers.json');
const declinedOffers = (ctx) => { const v = readJson(ctx, offersFile(ctx)); return Array.isArray(v?.declined) ? v.declined.filter((x) => typeof x === 'string') : []; };
const offersOf = (ctx) => offersFor(ctx.root, { declined: declinedOffers(ctx) });

/** `huddle update --accept <id>` writes the chosen offer to this machine's settings.local.json; `--decline <id>` remembers the no on this machine. Only after the person chose. */
function offerChoice({ req, ctx }) {
  if (req.decline) {
    if (!offersFor(ctx.root).some((o) => o.id === req.decline)) throw new Error(`there is no open offer "${req.decline}" to decline here`);
    ctx.writeFile(offersFile(ctx), JSON.stringify({ declined: [...new Set([...declinedOffers(ctx), req.decline])] }));
    ctx.out(`Offer ${req.decline} declined on this machine: it is not asked again here. Nothing was written in the repo.`);
    return 0;
  }
  const r = acceptOffer(ctx.root, req.accept);
  ctx.out(`Offer ${r.id} accepted: written to ${r.main}/${r.file} (the main checkout, this machine only, git-ignored)${r.written.includes('.git/info/exclude') ? '; it was added to .git/info/exclude, so no tracked file changed' : ''}. The project's committed settings were not touched. It takes effect in new sessions.`);
  return 0;
}

const section = (title, items) => (items.length ? [`${title}:`, ...items.map((i) => `  - ${i}`)] : []);
const versionText = (v) => v ?? 'an older version';

/** `huddle update`: only files, no platform, no login (§17). Exit 0; 3 when a question must be answered or `--check` finds a change; an error is thrown (exit 1). */
function updateCommand({ args, ctx }) {
  const req = updateRequest(args);
  if (req.accept || req.decline) return offerChoice({ req, ctx });
  const r = updateRepo(ctx.root, { answers: req.answers, check: req.check, dryRun: req.dry, registry: ctx.questions, fallback: ctx.configFallback });
  const code = r.status === 'questions' || (r.status === 'would-change' && req.check) ? 3 : 0;
  if (!req.check && !req.dry) { const fresh = refreshStatusLine(ctx.root); if (fresh) r.statusLineRefreshed = fresh; } // Issue #459
  r.offers = offersOf(ctx);
  if (req.json) { ctx.out(JSON.stringify(r, null, 2)); return code; }
  const lines = [];
  if (r.status === 'questions') {
    lines.push(`${r.pendingQuestions.length} question(s) to answer before updating. Nothing was changed.`);
    for (const q of r.pendingQuestions) {
      lines.push(`  - ${q.key}: ${q.ask}${q.options ? ` [${q.options.join(' | ')}]` : ''}${q.default !== null ? ` (default: ${JSON.stringify(q.default)})` : ''}`);
    }
    lines.push('Run again with --answer key=value for each of them.');
  } else if (r.status === 'up-to-date') {
    lines.push(`Huddle is up to date: this repo is set up for ${versionText(r.setupVersion)}, installed is ${r.installed}. Nothing to refresh.`);
  } else {
    const done = r.status === 'updated';
    lines.push(done ? `Huddle updated this repo for ${r.installed} (it was set up for ${versionText(r.setupVersion)}).` : `Would update this repo for ${r.installed} (it is set up for ${versionText(r.setupVersion)}). Nothing was changed.`);
    lines.push(...section(done ? 'Changed' : 'Would change', r.changed), ...section('Kept as they were', r.skipped), ...r.notes);
    if (done) lines.push('Commit it on a branch and open a PR/MR.');
  }
  if (r.statusLineRefreshed) lines.push(`The status line of this machine now points at this Huddle version (${r.statusLineRefreshed.to}); your own chained command was kept.`);
  for (const o of r.offers ?? []) lines.push(`Offer (${o.id}, optional; recommended: ${o.recommended} [${o.options.join(' | ')}]): ${o.ask} It goes in ${o.file} (the main checkout's file, this machine only, git-ignored): ${JSON.stringify(o.setting)}. To remove it: ${o.remove}. Nothing is set until the person chooses: then run \`huddle update --accept ${o.id}\`, or \`huddle update --decline ${o.id}\` so it is not asked again on this machine.`);
  ctx.out(lines.join('\n'));
  return code;
}

/**
 * The ref finished work is merged into: origin/<default_branch>, else what origin/HEAD points at, else origin/master. null when none exists.
 * With a staging branch (docs/design.md §21) an Issue's work is finished when it is merged there, so that is the only base: no fallback to the default branch.
 */
function baseRef(git, config) {
  const exists = (ref) => { try { git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]); return true; } catch { return false; } };
  if (config.staging_branch) return exists(`origin/${config.staging_branch}`) ? `origin/${config.staging_branch}` : null;
  const head = (() => { try { return git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).trim(); } catch { return null; } })();
  return [`origin/${config.default_branch}`, head, 'origin/master'].find((ref) => ref && exists(ref)) ?? null;
}

async function clean({ args, config, ctx }) {
  const req = cleanRequest(args);
  const say = req.quiet ? () => {} : ctx.out;
  const cwd = ctx.cwd ?? ctx.root;
  const git = (a, opts = {}) => ctx.git(a, { cwd, ...opts });
  const readWorktrees = () => parseWorktrees(git(['worktree', 'list', '--porcelain']));
  const worktrees = readWorktrees();
  const platform = ctx.platform ?? process.platform;
  const tempRoot = ctx.tempRoot && ctx.realpath(ctx.tempRoot);
  const id = worktrees.length && repoId(ctx.realpath?.(worktrees[0].path) ?? worktrees[0].path, platform);
  // Issue #566: the name is short, because a test may put a socket in the folder and macOS allows 104 bytes for its whole path. The full id is in the
  // marker. `huddle-tmp-` is the name older versions gave, still theirs to clean.
  const prefix = id && `hd-${id.slice(0, 6)}-`;
  const marker = id && `huddle-tmp-${id}-`;
  const inspect = (folder, ageRequired) => tempDirReason(ctx, { folder, tempRoot, prefixes: [prefix, marker], marker, worktrees, cwd, platform, ageRequired });
  if (req.makeTemp || req.removeTemp) {
    if (!tempRoot || !prefix) throw new Error('the repository or temporary directory could not be resolved');
    if (req.makeTemp) {
      const folder = ctx.makeTempDir(path.join(tempRoot, prefix));
      ctx.writeFile(path.join(folder, '.huddle-temp'), req.tests ? `${marker}${TEST_FOLDER}` : marker);
      say(folder);
      return 0;
    }
    const reason = inspect(req.removeTemp, false);
    if (reason) throw new Error(`could not remove temporary directory: ${reason}`);
    const size = measured(ctx, req.removeTemp)?.bytes ?? 0;
    await ctx.rm(req.removeTemp);
    say(`removed ${req.removeTemp}${size ? ` (${gaveBack(size)})` : ''}`);
    return 0;
  }
  const waits = req.noFetch ? [] : waitFiles(ctx, worktrees);
  if (!req.dry && !req.noFetch) await cleanWaits(ctx, config, waits);
  // A merge on the platform is only visible after a fetch. Offline is not an error: it judges with what it has.
  if (!req.noFetch) { try { git(['fetch', 'origin', '--quiet'], { timeoutMs: 20000 }); } catch { /* judge with what is here */ } }
  const base = baseRef(git, config);
  const judge = folderJudge(ctx, { config, git, cwd, base, waits, own: !req.quiet });
  const candidates = [];
  let results = judge.plan(worktrees, { mergedReview: (w) => { candidates.push(w); return false; } });
  if (!req.noFetch && base) {
    const going = new Set(results.filter((r) => r.remove).map((r) => r.path)); // Issue #574: one that goes by its age may have been merged a moment ago
    if (await judge.ask([...candidates, ...worktrees.filter((w) => going.has(w.path) && w.branch)])) results = judge.plan(worktrees);
  }
  const waiting = keptForNext({
    finished: results.filter((r) => r.remove).map((r) => worktrees.find((w) => w.path === r.path)).filter((w) => judge.reusable(worktrees, w)).map((w) => ({ path: w.path, at: judge.finishedAt(w) })),
    active: results.filter((r) => !r.remove && r.reason !== OUTSIDE && r.reason !== MISSING).length, limit: limitNow(ctx).limit, low: diskLow(ctx), now: Number(ctx.now()),
  });
  results = results.map((r) => (waiting.has(r.path) ? { path: r.path, remove: false, reason: 'finished, kept for the next Issue (for 24 hours)' } : r));
  const stillRemovable = (folder) => {
    const [rechecked] = judge.plan(readWorktrees(), { only: folder }); // the whole fresh list: a worktree made inside this one meanwhile counts
    if (rechecked?.remove) return true;
    say(`kept ${folder}: ${rechecked?.reason ?? 'no longer a registered worktree'}`);
    return false;
  };
  let removed = 0;
  let freed = 0;
  let most = false; // some of `freed` may be shared with another folder
  for (const r of results) {
    if (!r.remove) { say(`kept ${r.path}: ${r.reason}`); continue; }
    if (req.dry) { say(`would remove ${r.path}`); removed += 1; continue; }
    // Measured before each last check, so nothing slow sits between the check and the deletion. The hook's clean says nothing and does not measure.
    const sizeOf = (dir) => (req.quiet ? 0 : measured(ctx, dir)?.bytes ?? 0);
    const packages = path.join(r.path, 'node_modules');
    const heavy = sizeOf(packages);
    let gone = 0;
    // Where the lock cannot be written (a sandbox), `huddle worktree` takes no folder either: the checks below are enough, as before Issue #574.
    const release = await holdFolders(ctx, worktrees[0].path).catch(() => () => {});
    if (!release) { say(`kept ${r.path}: ${FOLDERS_BUSY}`); continue; }
    try {
      // Another session may have resumed this worktree while we were processing older candidates.
      if (!stillRemovable(r.path)) continue;
      // Leave tracked dependencies to Git so a clean worktree is never made dirty by this pre-removal.
      if (!git(['ls-files', '--', 'node_modules'], { cwd: r.path }).trim()) {
        await ctx.rm(packages); // the heavy part, with retries for Windows file locks
        gone = heavy;
        freed += gone;
        most ||= gone > 0;
      }
      const rest = sizeOf(r.path);
      if (!stillRemovable(r.path)) continue;
      git(['worktree', 'remove', r.path]); // never --force: git itself refuses an unclean worktree
      freed += rest;
      gone += rest;
      most ||= rest > 0;
      say(`removed ${r.path}${gone ? ` (${gaveBack(gone, true)})` : ''}`);
      removed += 1;
    } catch (e) {
      say(`kept ${r.path}: could not remove: ${firstLine(e)}`);
    } finally { release(); }
  }
  if (removed && !req.dry) { try { await forgetMissing(ctx, git, worktrees[0].path); } catch { /* the next run prunes */ } }
  let kept = results.length - removed;
  let entries = [];
  if (tempRoot && prefix) {
    try { entries = ctx.tempEntries(tempRoot); } catch { /* unknown directories are left alone */ }
  }
  for (const name of entries.filter((name) => /^huddle-tmp-[a-zA-Z0-9-]+$/.test(name) || name.startsWith(prefix)).sort()) {
    const folder = path.join(tempRoot, name);
    const reason = inspect(folder, true);
    if (reason) { say(`kept ${folder}: ${reason}`); kept += 1; continue; }
    const size = req.dry || req.quiet ? 0 : measured(ctx, folder)?.bytes ?? 0;
    try {
      if (!req.dry) await ctx.rm(folder);
      freed += size;
      say(`${req.dry ? 'would remove' : 'removed'} ${folder}`);
      removed += 1;
    } catch (e) {
      say(`kept ${folder}: could not remove: ${firstLine(e)}`);
      kept += 1;
    }
  }
  say(req.dry ? `${removed} would be removed, ${kept} kept (dry run: nothing was changed).` : `${removed} removed, ${kept} kept.${freed ? ` G${gaveBack(freed, most).slice(1)}.` : ''}`);
  return 0;
}

const ENV_FILE = /^\.env(\..*)?$/i;
const NAMED_FILES = 5; // how many files the reason names

/**
 * Issue #577: the files of a finished worktree that would be lost with it although git calls it clean, as a text for the person, or null: ignored environment
 * files with no identical copy in the main checkout, and edits hidden by skip-worktree or assume-unchanged. Paths only: the content is compared in memory
 * and never said. When it cannot be checked, the text says so and the folder stays.
 */
function localOnly(git, folder, main) {
  try {
    if (!lstatSync(folder, { throwIfNoEntry: false })) return null; // no folder, nothing to lose
    const root = realpathSync.native(folder);
    const index = parseIndex(git(['ls-files', '-v', '-s', '-z'], { cwd: folder }));
    // Issue #574: Node reads such a name as another one, so what is on the disk under it cannot be compared (possible on Linux).
    if (index.some((e) => e.path.includes('\uFFFD'))) return 'a tracked file has a name that is not valid UTF-8, so it cannot be checked';
    const files = [...localEnvFiles(root, main, new Set(index.map((e) => e.path))), ...hiddenEdits(git, root, index.filter((e) => e.hidden))];
    if (!files.length) return null;
    const more = files.length - NAMED_FILES;
    return `files found nowhere else: ${files.slice(0, NAMED_FILES).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
  } catch {
    return 'could not check it for files found nowhere else'; // not the error: a git filter's message could quote a file
  }
}

/** Is `p` the folder `root` or inside it? Both are real paths. */
const isWithin = (root, p) => { const rel = path.relative(root, p); return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };

/**
 * The environment files in `root` that git does not track and the main checkout does not have the same, each as `<path> (<why>)`. It never enters a
 * `node_modules` or a `.git`, so installed packages cost nothing, nor a link: what a link leads to outside `root` is not lost with it.
 */
function localEnvFiles(root, main, tracked) {
  const found = [];
  const folders = [''];
  while (folders.length) {
    const at = folders.pop();
    for (const entry of readdirSync(path.join(root, at), { withFileTypes: true })) {
      const rel = `${at}${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git') folders.push(`${rel}/`);
      } else if (ENV_FILE.test(entry.name) && !tracked.has(rel)) {
        const why = notInMain(root, rel, path.join(main, rel));
        if (why) found.push(`${rel} (${why})`);
      }
    }
  }
  return found.sort();
}

/** Why the environment file `rel` of the worktree `root` is not safe in the main checkout, or null when it is, or when it is a link with nothing of its own. */
function notInMain(root, rel, mainFile) {
  const real = (file) => { try { return realpathSync.native(file); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };
  const file = path.join(root, rel);
  const isLink = lstatSync(file).isSymbolicLink();
  const mine = real(file);
  if (isLink && (!mine || !isWithin(root, mine))) return null;
  const copy = real(mainFile);
  if (!copy || isWithin(root, copy)) return 'not in the main checkout'; // a link back to this worktree is no copy
  const [a, b] = [statSync(mine), statSync(copy)];
  const same = a.isFile() && b.isFile() && a.size === b.size && readFileSync(mine).equals(readFileSync(copy)); // isFile first: reading a named pipe never ends
  return same ? null : 'differs from the one in the main checkout';
}

/** The tracked files of `root` marked skip-worktree or assume-unchanged (`entries` of parseIndex) whose file on disk is not the one in the index. */
function hiddenEdits(git, root, entries) {
  const edited = [];
  const unsure = []; // other bytes than in the index: only git knows whether that is just its conversion (line endings, a filter)
  for (const entry of entries) {
    const file = path.join(root, entry.path);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat || !isWithin(root, realpathSync.native(path.dirname(file)))) continue; // not there (a sparse checkout), or in a folder that is a link out
    const isLink = stat.isSymbolicLink();
    if (entry.mode === '160000') { if (!stat.isDirectory() || readdirSync(file).length) edited.push(entry.path); continue; } // a submodule: git cannot say
    if (!(stat.isFile() || (isLink && entry.mode === '120000'))) { edited.push(entry.path); continue; }
    const bytes = isLink ? readlinkSync(file, { encoding: 'buffer' }) : readFileSync(file);
    const oid = createHash(entry.oid.length === 64 ? 'sha256' : 'sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (oid === entry.oid) continue;
    if (entry.mode === '120000') edited.push(entry.path);
    else unsure.push(entry);
  }
  for (let i = 0; i < unsure.length; i += 50) { // in parts: Windows limits the length of a command
    const part = unsure.slice(i, i + 50);
    const oids = git(['hash-object', '--', ...part.map((e) => e.path)], { cwd: root }).trim().split(/\r?\n/);
    if (oids.length !== part.length) throw new Error('git hash-object gave another number of files');
    edited.push(...part.filter((e, n) => e.oid !== oids[n]).map((e) => e.path));
  }
  return edited.sort().map((p) => `${p} (edited, but hidden from git status)`);
}

// --- packages -------------------------------------------------------------------------------------------------------------------------

/** Node's own copy of a file that shares the disk until one of the two changes. It fails where it cannot do that (Windows, ext4): never a plain copy. macOS: macClone. */
const cloneFile = (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE_FORCE | fs.constants.COPYFILE_EXCL);

/**
 * `huddle packages [<folder>]` (Issue #576, docs/design.md §16): the worktree at `folder` (default: this one) starts with the packages that another folder of the
 * repo has installed. It says in one line what was reused and what must still be installed, and never fails: without a reuse the session installs as usual.
 */
function packages({ args, ctx }) {
  ctx.out(packagesLine(ctx, path.resolve(ctx.cwd ?? ctx.root, args[0] ?? '.')));
  return 0;
}

/** Fills the packages of the worktree at `folder` and gives the line that says so. `moved`: it was the folder of another Issue until now. Never throws. */
function packagesLine(ctx, folder, { moved = false } = {}) {
  try {
    const target = realpathSync.native(ctx.git(['rev-parse', '--show-toplevel'], { cwd: folder }).replace(/\r?\n$/, ''));
    const git = (a) => ctx.git(a, { cwd: target });
    const names = (...a) => git(['ls-files', '-z', ...a]).split('\0').filter(Boolean);
    const files = names('--', ...LOCK_FILES.map((f) => `:(glob)**/${f}`));
    const old = moved ? splitOthers(names('-o', '--directory'), new Set(names())).packages : []; // Issue #586
    const [main, ...others] = parseWorktrees(git(['worktree', 'list', '--porcelain']));
    const sources = [{ ...main, name: 'the main checkout' }, ...others.map((w) => ({ ...w, name: `the worktree ${path.basename(w.path)}` }))]
      .filter((w) => !w.bare && !w.prunable && normalizePath(ctx.realpath(w.path)) !== normalizePath(target));
    const clone = (ctx.platform ?? process.platform) === 'darwin' ? macClone({ spawn: ctx.spawnSync ?? spawnSync })
      : (pairs) => { for (const [from, to] of pairs) (ctx.cloneFile ?? cloneFile)(from, to); };
    return packagesText(sharePackages({ target, sources, folders: lockFolders(files), fs, path, clone, now: () => Number(ctx.now()), pid: ctx.pid, isAlive: ctx.isAlive, moved, old }));
  } catch (e) {
    return `Installed packages: nothing was reused (${firstLine(e)}); install as usual.`;
  }
}

// --- worktree (Issue #574, docs/design.md §16) ----------------------------------------------------------------------------------------

/**
 * What `clean` and `worktree` know about the worktrees of this repo. `plan(entries)` is planClean with git, the disk and the platform's answer; `ask(entries)` asks the platform
 * which of them were merged; `reusable(entries, w)` says whether the next Issue may have the folder of `w`, `whyNot(entries, w)` why not; `finishedAt(w)` when it was finished (ms).
 */
function folderJudge(ctx, { config, git, cwd, base, waits, own }) {
  let reviews = null; // Issue #566: what the platform said about the worktrees that could go early
  const isClean = (p) => { try { return withoutLocks(() => git(['status', '--porcelain', '--untracked-files=normal'], { cwd: p })).trim() === ''; } catch { return false; } };
  const markFiles = [labelsFiles(ctx).workers, labelsFiles(mainRootCtx(ctx)).builders];
  const mergedAt = (w) => Date.parse(reviews?.get(w.branch)?.mergedAt ?? '') || 0;
  // Issue #574: touched after its merge, the Issue was taken up again there, by whichever session: nothing is committed yet, but its folder is in use.
  // `clean` believes that for 24 hours, as any other touch, or the folder of a squash merge would stay for ever.
  const usedAgain = (w) => Boolean(mergedAt(w)) && ctx.touchedAt(w.path) > mergedAt(w);
  const merged = (w) => {
    const now = mergedNow(ctx, { w, review: reviews?.get(w.branch), own, waits, markFiles });
    return now === true && usedAgain(w) && nowMs(ctx) - ctx.touchedAt(w.path) < GRACE_MS ? 'merged, but it was used again after that' : now;
  };
  // Issue #586: `huddle worktree` leaves such a folder as it is, with a line that says so, and starts a clean when it ends.
  const halfMade = (p) => { const dir = gitDirOf(p); const note = dir && readNote(dir); return note && isAt(git, p, note.from, note.head) ? HALF_MADE : null; };
  const plan = (entries, { mergedReview = merged, only = null, ...over } = {}) => planClean({
    worktrees: entries, only, cwd, platform: ctx.platform ?? process.platform, codexRoot: ctx.codexWorktrees, canonical: ctx.realpath, baseFound: base !== null, now: Number(ctx.now()),
    touchedAt: (p) => ctx.touchedAt(p),
    mergedReview,
    folderExists: (w) => !w.prunable || Boolean(ctx.isDirectory?.(w.path)), // prunable is also said of a folder that only lost its .git file
    isClean,
    hasProtectedIgnored: (p) => {
      try {
        const status = withoutLocks(() => git(['status', '--porcelain=v1', '--ignored=matching', '--untracked-files=normal', '-z'], { cwd: p }));
        return status.split('\0').filter(Boolean).some((entry) =>
          entry !== '!! node_modules/' || !ctx.isDirectory?.(path.join(p, 'node_modules')));
      } catch { return true; }
    },
    localOnly: (p) => halfMade(p) ?? localOnly(git, p, entries[0].path) ?? notRemovable(git, p),
    isMerged: (head) => { try { git(['merge-base', '--is-ancestor', head, base]); return true; } catch { return false; } },
    ...over,
  });
  /** Why the folder at `p` cannot go to another Issue whatever its branch says, or null. */
  const held = (p, main) => (isClean(p) ? localOnly(git, p, main) ?? ownState(git, p) : 'uncommitted changes');
  // Only the merged head counts here: an old branch with no commit is an ancestor of the base too, and a session may be about to start in it. The
  // folders of Codex are its own, and one used again after its merge is never given, whatever its age.
  const strict = { codexRoot: null, isMerged: () => false, mergedReview: (w) => merged(w) === true && !usedAgain(w) };
  /** Why the next Issue may not have the folder of `w`, or null when it may. */
  const whyNot = (entries, w) => {
    if (!w.branch || !reviews?.has(w.branch)) return 'no merged PR/MR of that branch was found';
    const [r] = plan(entries, { ...strict, only: w.path, localOnly: (p) => held(p, entries[0].path) });
    return r?.remove ? null : r?.reason ?? 'it is not a folder of this repo';
  };
  return {
    plan,
    held,
    whyNot,
    async ask(entries) {
      if (entries.length) reviews = await mergedHeads(ctx, config, base.replace(/^origin\//, ''), entries);
      return Boolean(reviews?.size);
    },
    reusable: (entries, w) => whyNot(entries, w) === null,
    finishedAt: (w) => Math.max(Number(ctx.touchedAt(w.path)) || 0, mergedAt(w)),
  };
}

/** Git state of the worktree `folder` that would stay with it and change how the next Issue works there, as a text, or null. A hidden file: git would not show the next edit of it. */
function ownState(git, folder) {
  try {
    const index = parseIndex(git(['ls-files', '-v', '-s', '-z'], { cwd: folder }));
    if (index.some((e) => e.hidden)) return 'it has files hidden from git status';
    if (index.some((e) => e.mode === '160000')) return 'it has submodules, and git does not move those';
    const dir = git(['rev-parse', '--absolute-git-dir'], { cwd: folder }).replace(/\r?\n$/, '');
    const left = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply', 'config.worktree'].find((name) => fs.existsSync(path.join(dir, name)));
    return left ? `git has something of its own there (${left})` : null;
  } catch { return 'its git state could not be read'; }
}

/**
 * Issue #586: why git would refuse to remove the clean worktree `folder`, or null: known before anything in it is deleted, so it stays whole. Git removes none with a submodule that was ever
 * filled there; one that was not is no reason. The other things git refuses (a lock, a change) are checks of planClean.
 */
function notRemovable(git, folder) {
  try {
    const dir = gitDirOf(folder);
    const filled = (e) => e.mode === '160000' && fs.existsSync(path.join(folder, e.path, '.git'));
    return (dir && fs.existsSync(path.join(dir, 'modules'))) || parseIndex(git(['ls-files', '-v', '-s', '-z'], { cwd: folder })).some(filled) ? SUBMODULES : null;
  } catch { return 'could not check whether git can remove it'; }
}
const HALF_MADE = 'a run of huddle worktree stopped half way in it; the next one puts it right, or says what is in the way';
const SUBMODULES = 'it has submodules, and git does not remove a worktree with those';

/** Is the disk under the 5 GB of Issue #570? `huddle limit --anyway` lets work start; it does not make the finished folders worth their space. */
const diskLow = (ctx) => { const c = computerNow(ctx); return Boolean(c?.holds || c?.note); };

const FOLDERS_BUSY = 'another session is taking or removing a folder now';
const FOLDERS_TRIES = 120; // of 250 ms: half a minute

/**
 * One session at a time takes or deletes a folder of the repo whose main checkout is `main` (Issue #574): between its move and its new branch, a folder looks finished to everybody
 * else. Gives the function that lets it go, or null when another session kept it all the time. No time limit for the holder: only one whose process is gone loses it.
 * Throws when the lock cannot be written.
 */
async function holdFolders(ctx, main) {
  const file = `${labelsFiles({ ...ctx, root: main }).toolSlot}.folders.lock`;
  const gone = () => { const holder = readJson(ctx, file); return (Boolean(holder?.pid) && (!pidAlive(ctx, holder.pid) || beforeBoot(ctx, holder.at))) || emptyAndOld(ctx, file); };
  const text = lockText(ctx, { run: randomUUID() });
  for (let i = 0; i < FOLDERS_TRIES; i++) {
    if (i) await ctx.sleep(250);
    if (takeLock(ctx, file, text, gone)) return () => { try { if (ctx.readFile(file) === text) removeLock(ctx, file); } catch { /* the next run sees that this process is gone */ } };
  }
  return null;
}

/**
 * `huddle worktree <branch>` (Issue #574, docs/design.md §16): the folder of an Issue, `.claude/worktrees/<branch>` of the main checkout, with the branch checked out. It is the
 * folder of a finished Issue when there is one, or else a new one; one line says which, and another which packages are installed. Whatever goes wrong with a reuse, the Issue gets a new folder.
 */
async function worktree({ args: [branch], config, ctx }) {
  const cwd = ctx.cwd ?? ctx.root;
  const main = parseWorktrees(ctx.git(['worktree', 'list', '--porcelain'], { cwd }))[0].path;
  const git = (a, opts = {}) => ctx.git(a, { cwd: main, ...opts });
  const list = () => parseWorktrees(git(['worktree', 'list', '--porcelain']));
  const shaOf = (ref) => { try { return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim(); } catch { return null; } };
  try { git(['check-ref-format', `refs/heads/${branch}`]); } catch { throw new Error(`«${branch}» cannot be the name of a branch`); }
  if ([config.default_branch, config.staging_branch].includes(branch)) throw new Error(`${branch} is the team's branch, not the one of an Issue`);

  let fetched = false;
  for (let i = 0; i < 2 && !fetched; i++) { try { git(['fetch', 'origin', '--quiet'], { timeoutMs: 60000 }); fetched = true; } catch { /* once more: two sessions that fetch at once get in each other's way */ } }
  const stuck = await undoStopped({ ctx, git, list, cwd, main, branch });
  let own = list().find((w) => w.branch === branch);
  if (own?.prunable && !ctx.isDirectory(own.path)) {
    const held = await forgetMissing(ctx, git, main);
    if (held) throw new Error(`${own.path}, the folder of ${branch}, is not there any more, and git cannot forget it now: ${held}. Run this again when that is solved`);
    own = list().find((w) => w.branch === branch);
  }
  if (own && stuck.has(gitDirOf(own.path))) throw new Error(`${own.path} is on ${branch}, but it is not as a new one: the run that was making it did not finish, and ${stuck.get(gitDirOf(own.path))}. Nothing in it was discarded; look at it before you work there`);
  if (own) { ctx.out(`Folder: ${branch} already has its own, ${own.path}; nothing was changed.`); return 0; }
  const base = baseRef(git, config);
  if (!base) throw new Error('origin has no base branch to start from (see default_branch and staging_branch in huddle.json)');

  const target = path.join(main, '.claude', 'worktrees', ...branch.split('/'));
  /** Where the branch starts: itself when it exists, here or on origin, or else the base. */
  const startOf = () => {
    const here = shaOf(`refs/heads/${branch}`);
    if (here) return { sha: here, old: true, args: [branch], add: [target, branch] };
    const there = shaOf(`refs/remotes/origin/${branch}`);
    if (there) return { sha: there, old: true, args: ['--track', '-c', branch, `origin/${branch}`], add: ['--track', '-b', branch, target, `origin/${branch}`] };
    return { sha: shaOf(base), old: false, args: ['--no-track', '-c', branch, base], add: ['--no-track', '-b', branch, target, base] };
  };
  /** Runs git; a hook of the project that fails after git did the work (post-checkout) is not a failure. */
  const reach = (command, sha) => { try { command(); } catch (e) { if (!isAt(git, target, branch, sha)) throw e; } };

  const judge = folderJudge(ctx, { config, git, cwd, base, waits: waitFiles(ctx, list()), own: true });
  // Issue #586: a team that asked Huddle to leave its folders alone gets a new one for each Issue.
  const alone = config.clean_worktrees === false ? 'clean_worktrees is false in huddle.json, so Huddle leaves the finished ones alone' : null;
  const taken = alone ? {} : await takeFolder({ ctx, git, list, judge, target, main, branch, startOf, reach, stuck });
  const start = taken.start ?? startOf();
  if (!taken.from) {
    const inTheWay = lstatSync(target, { throwIfNoEntry: false });
    try { reach(() => git(['worktree', 'add', ...start.add]), start.sha); } catch (e) {
      const now = list();
      const left = now.find((w) => w.branch === branch);
      if (left && taken.why) throw new Error(`${left.path} was left on ${branch}, and it is not as a new one: ${taken.why}. Run this again when that is solved`);
      if (!inTheWay) throw taken.why ? new Error(`${gitLine(e)}; ${taken.why}`) : e;
      const there = now.find((w) => sameFolder(ctx, w.path, target));
      const dir = there && gitDirOf(there.path);
      const half = there && (stuck.get(dir) ?? (readNote(dir) && taken.why));
      if (half) throw new Error(`${target} is the folder of ${there.branch ?? 'no branch'}, which a run of Huddle left half way, and it cannot be put right now: ${half}. ${stuck.has(dir) ? 'Nothing in it was discarded. ' : ''}Run this again when that is solved`);
      throw new Error(`${target} already exists and was left as it is: ${there ? `it is the folder of ${there.branch ?? 'no branch'}, and ${taken.why ?? judge.held(there.path, main) ?? alone ?? judge.whyNot(now, there) ?? 'it could not be taken'}` : 'it is not a worktree of this repo'}`);
    }
  }

  const from = start.old ? `${branch} was already there, at ${start.sha.slice(0, 7)}` : `${branch} starts from ${base} at ${start.sha.slice(0, 7)}`;
  ctx.out(`Folder: ${taken.from ? `reused ${target} (it was the one of ${taken.from}, which is finished)` : `new ${target}`}; ${from}.${taken.why ?? alone ? ` No finished folder was reused: ${taken.why ?? alone}.` : ''}${halfWay(list(), stuck)}${fetched ? '' : ' origin could not be read, so there may be something newer there.'}`);
  ctx.out(packagesLine(ctx, target, { moved: Boolean(taken.from) }));
  // What is above the limit, or waited 24 hours, goes in a process of its own: deleting packages is slow, and the Issue starts now.
  if (config.clean_worktrees !== false) { try { ctx.startDetached?.(['clean']); } catch { /* the next clean does it */ } }
  return 0;
}

/**
 * Moves the folder of a finished Issue to `target` and leaves it as a new one of `branch`: { from, start }, or { why } when there is none (no `why`) or it could not be done; then that
 * folder is back in its place, on its branch. Never one of `stuck` (undoStopped): what keeps it half way would be discarded.
 */
async function takeFolder({ ctx, git, list, judge, target, main, branch, startOf, reach, stuck }) {
  const entries = list();
  if (!(await judge.ask(entries.slice(1).filter((w) => w.branch && !w.prunable)))) return {};
  let release;
  try { release = await holdFolders(ctx, main); } catch (e) { return { why: `Huddle could not write its lock: ${firstLine(e)}` }; }
  if (!release) return { why: FOLDERS_BUSY };
  try {
    const now = list();
    // A folder at the target is one that a killed run moved there and left on its old branch, or it is not ours to touch: git would move another one into it.
    const there = Boolean(lstatSync(target, { throwIfNoEntry: false }));
    const w = now.slice(1).filter((e) => e.branch && !e.prunable && !stuck.has(gitDirOf(e.path)) && (!there || sameFolder(ctx, e.path, target))).map((e) => ({ e, at: judge.finishedAt(e) }))
      .sort((a, b) => b.at - a.at).map(({ e }) => e).find((e) => judge.reusable(now, e)); // the newest one: its packages are the likeliest to be right
    if (!w) return {};
    const name = w.branch;
    const start = startOf();
    const dir = gitDirOf(w.path);
    const home = there ? path.join(main, '.claude', 'worktrees', ...name.split('/')) : w.path; // where it goes back to
    // Issue #586: written before the move, so a run killed from here on is undone by the next one, also when the platform does not answer.
    let note = { stage: 'move', pid: myPid(ctx), at: nowMs(ctx), from: name, head: w.head, branch, sha: start.sha, old: start.old, home, target, touched: Number(ctx.touchedAt(w.path)) || null };
    const back = () => { goHome(ctx, git, placeOf(git, dir, note, main) ?? target, note, main); dropNote(dir); };
    try {
      writeNote(dir, note);
      if (!there) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        git(['worktree', 'move', w.path, target]);
      }
    } catch (e) {
      try { back(); } catch { /* the note stays for the next run */ }
      return { why: `the one of ${name} could not be moved: ${gitLine(e)}` };
    }
    try {
      // Nobody finds the folder by its old path now, so what is seen here is all there is: a change made since the check above sends it back.
      const held = () => (isAt(git, target, name, w.head) ? judge.held(target, main) : 'it was used again');
      const before = held();
      if (before) throw new Error(before);
      await dropFullLinks(ctx, git, target, await sweep(ctx, git, target));
      const since = held(); // the deletion takes a while; from this stage on, what is in the folder is git's own
      if (since) throw new Error(since);
      const next = { ...note, stage: 'switch' }; // the switch may have begun
      writeNote(dir, next);
      note = next;
      reach(() => git(['switch', ...start.args], { cwd: target }), start.sha);
      await sweep(ctx, git, target); // the base may have dropped a project folder, or stopped ignoring something
      if (!isAt(git, target, branch, start.sha) || git(['status', '--porcelain', '--untracked-files=all'], { cwd: target }).trim()) throw new Error('it is not as a new one');
      dropNote(dir);
      return { from: name, start };
    } catch (e) {
      const why = `the one of ${name} could not be used: ${gitLine(e)}`;
      try {
        if (note.stage === 'switch') await undoSwitch({ ctx, git, main, folder: target, note, first: true });
        else back();
        return { why };
      } catch (u) {
        if (note.stage === 'move') { try { writeNote(dir, { ...note, pid: null }); } catch { /* the note that is there has a process that ends */ } }
        return { why: `${why}; and it could not be put back: ${gitLine(u)}` };
      }
    }
  } finally { release(); }
}
/** What git itself said: the first line of its error is only the command that ran. */
const gitLine = (e) => String(e?.message ?? e).split('\n').find((line) => /^(fatal|error): /.test(line)) ?? firstLine(e);
const sameFolder = (ctx, a, b) => normalizePath(ctx.realpath(a)) === normalizePath(ctx.realpath(b));
/** Is the worktree `folder` on the branch `name`, at `sha`? By the full name of the branch: git writes the short one another way when a tag has it too. */
function isAt(git, folder, name, sha) {
  try { return git(['symbolic-ref', 'HEAD'], { cwd: folder }).trim() === `refs/heads/${name}` && git(['rev-parse', 'HEAD'], { cwd: folder }).trim() === sha; } catch { return false; }
}
/** The places a folder may go back to, the first that is free: where it was, or next to it. */
const homesOf = ({ home, from }, main) => [home, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => path.join(main, '.claude', 'worktrees', `${from.replaceAll('/', '-')}-${n}`))];
/** Moves the worktree `folder` back to where its note says it was, or next to it when something else is there by now: nothing is ever written into that. */
function goHome(ctx, git, folder, note, main) {
  const isHere = (p) => (p === note.home || p !== note.target) && sameFolder(ctx, folder, p); // the new path is no place to stay
  const free = homesOf(note, main).find((p) => !lstatSync(p, { throwIfNoEntry: false }) || isHere(p));
  if (!free) throw new Error(`its place, ${note.home}, is taken by something else`);
  if (isHere(free)) return;
  fs.mkdirSync(path.dirname(free), { recursive: true });
  git(['worktree', 'move', folder, free]);
}

/**
 * The note of a reuse (Issue #574), in the worktree's own git folder. Its `stage` says how far the run may have come: `move` (Issue #586), written before the folder is moved: it may be
 * at `target` and must go back to `home`, and nothing in it may be discarded; `switch`, written right before the switch, when everything in the folder was checked to be git's own or
 * installed packages: only then its files may be discarded. `made`: what was there and is not git's own when the run itself began to go back, each file with its content. The note goes when the
 * folder is ready, or is as it was and in its place. `pid` is the process at work, null when it gave up.
 */
const NOTE = 'huddle-reuse.json';
const gitDirOf = (folder) => { try { return realpathSync.native(path.resolve(folder, /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(folder, '.git'), 'utf8'))[1].trim())); } catch { return null; } };
/** In one step: a run killed here leaves the note before it or the new one, never half of one. */
function writeNote(dir, note) {
  if (!dir) throw new Error('its git folder could not be found');
  const file = path.join(dir, NOTE);
  fs.writeFileSync(`${file}.new`, JSON.stringify(note));
  fs.renameSync(`${file}.new`, file);
}
const dropNote = (dir) => fs.rmSync(path.join(dir, NOTE), { force: true });
function readNote(dir) {
  try {
    const note = JSON.parse(fs.readFileSync(path.join(dir, NOTE), 'utf8'));
    return ['from', 'head', 'branch', 'sha', 'home'].every((k) => typeof note[k] === 'string' && note[k]) ? note : null;
  } catch { return null; } // none, or not one of Huddle
}
/** The reuses that did not finish: { dir, note }, `dir` being the git folder of the worktree. By that folder and not by git's list, which does not find one that was killed inside the move. */
function stopped(git, cwd) {
  try {
    const all = path.join(realpathSync.native(path.resolve(cwd, git(['rev-parse', '--git-common-dir']).replace(/\r?\n$/, ''))), 'worktrees');
    return readdirSync(all).map((name) => ({ dir: path.join(all, name), note: readNote(path.join(all, name)) })).filter((n) => n.note);
  } catch { return []; } // no other worktree
}
/** Where git has the worktree of its git folder `dir`: what it noted there, also when nothing is at that place. Null when git has no place for it; throws when that cannot be read. */
function knownPlace(dir) {
  try { return path.dirname(path.resolve(dir, fs.readFileSync(path.join(dir, 'gitdir'), 'utf8').trim())); } catch (e) { if (isAbsent(e)) return null; throw e; }
}
/** Where the worktree of the git folder `dir` is, or null. Git renames the folder first and then notes its new place: for one that was killed in between, it is told now. */
function placeOf(git, dir, note, main) {
  const known = knownPlace(dir);
  if (known && gitDirOf(known) === dir) return known;
  const found = [note.target, ...homesOf(note, main)].find((p) => p && gitDirOf(p) === dir);
  if (found) git(['worktree', 'repair', found]);
  return found ?? null;
}

const isAbsent = (e) => e.code === 'ENOENT' || e.code === 'ENOTDIR';
/**
 * Is the worktree of the git folder `dir` at the path `at`? True, false, or null when that cannot be known now: no permission, or a disk that may not be mounted. A path that is not there is
 * believed when the nearest folder above it is in the main checkout, or is its own parent and has something in it: the place where a disk is mounted is gone or empty without the disk.
 * `isKnown`: git has the worktree there, so a folder with no .git file may be that one without it; anywhere else it is something else.
 */
function isThere(dir, at, main, isKnown) {
  let top = at;
  for (;;) {
    try { lstatSync(top); break; } catch (e) { if (!isAbsent(e) || path.dirname(top) === top) return null; top = path.dirname(top); }
  }
  try {
    const real = realpathSync.native(top); // a link to a disk that is not mounted throws
    if (top !== at) return isWithin(realpathSync.native(main), real) || (top === path.dirname(at) && readdirSync(top).length > 0) ? false : null;
  } catch { return null; }
  let link;
  try { link = /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(at, '.git'), 'utf8')); } catch (e) { return (isAbsent(e) && !isKnown) || e.code === 'EISDIR' ? false : null; }
  if (!link) return null;
  try { return realpathSync.native(path.resolve(at, link[1].trim())) === dir; } catch (e) { return isAbsent(e) ? false : null; }
}
/**
 * Why git must not forget the worktree of a reuse that stopped (Issue #586), or null: it may be somewhere that git does not know, because it was killed inside its move. One that is where git
 * has it needs nothing: git keeps it. One that is nowhere was deleted by somebody.
 */
function movedAway(ctx, main, { dir, note }) {
  if (note.pid && pidAlive(ctx, note.pid) && !beforeBoot(ctx, note.at)) return BEING_MADE;
  let known;
  try { known = knownPlace(dir); } catch (e) { return firstLine(e); }
  for (const at of new Set([known, note.target, ...homesOf(note, main)].filter(Boolean))) {
    const there = isThere(dir, at, main, at === known);
    if (there && at === known) return null;
    if (there !== false) return `the folder of ${note.from}, which a run left half way, ${there ? `is at ${at}, and git does not know it yet` : `may be at ${at}, and that cannot be checked now`}`;
  }
  return null;
}
/** `git worktree prune`, unless git would forget a folder that is only not where it has it: null, or why not. With the lock, so no folder is moving meanwhile. */
async function forgetMissing(ctx, git, main) {
  const release = await holdFolders(ctx, main).catch(() => () => {}); // no lock can be written: then no folder is moved either
  if (!release) return FOLDERS_BUSY;
  try {
    for (const half of stopped(git, main)) { const why = movedAway(ctx, main, half); if (why) return why; }
    git(['worktree', 'prune']);
    return null;
  } finally { release(); }
}

/**
 * Takes the worktree `folder` back to what `note` says it was: its branch, its files and its place. It DISCARDS what is there, so the caller must know that it is all git's own, or noted.
 * Throws when it could not; then the note stays for the next run, and the new branch is free again when that much was possible. `first`: the run that began the switch is the one going back.
 */
async function undoSwitch({ ctx, git, main, folder, note, first = false }) {
  const dir = gitDirOf(folder);
  let failed = null;
  if (first) { // Issue #586: what a hook of the project changed goes too, so a run killed from here on must find it noted
    try { const more = { ...note, made: notGits(git, folder, note) }; writeNote(dir, more); note = more; } catch { /* then the next run leaves what it does not know */ }
  }
  try {
    if (shaOfBranch(git, note.from) !== note.head) throw new Error(`the branch ${note.from} moved`);
    // No hook: one may be what went wrong. With --force too: a way back that was killed left files that git does not track, and git does not write over those (Issue #586).
    git(['-c', `core.hooksPath=${path.join(dir, 'no-hooks')}`, 'switch', '--quiet', '--discard-changes', '--force', note.from], { cwd: folder });
    await sweep(ctx, git, folder);
    if (!isAt(git, folder, note.from, note.head) || git(['status', '--porcelain', '--untracked-files=all'], { cwd: folder }).trim()) throw new Error('git could not restore its files');
  } catch (e) { failed = e; }
  if (failed && isAt(git, folder, note.branch, note.sha) && shaOfBranch(git, note.from) === note.head) {
    try { git(['symbolic-ref', 'HEAD', `refs/heads/${note.from}`], { cwd: folder }); } catch { /* the caller sees that the branch is still there */ } // no file changes
  }
  const free = !isAt(git, folder, note.branch, note.sha);
  // Made by that run, with nothing in it. Git refuses when another folder has it by now, and then it is that one's.
  if (free && !note.old && shaOfBranch(git, note.branch) === note.sha) { try { git(['branch', '-D', note.branch]); } catch { /* a branch with nothing in it */ } }
  if (!failed && note.touched) for (const name of ['logs/HEAD', 'HEAD']) { try { fs.utimesSync(path.join(dir, name), note.touched / 1000, note.touched / 1000); } catch { /* there is none */ } } // nobody used it
  // Whole again, only its place is missing: from here on nothing in it may be discarded.
  try { writeNote(dir, failed ? { ...note, pid: null, old: note.old || free } : { ...note, stage: 'move', pid: null }); } catch { /* the note that is there has a process that ends */ }
  try { goHome(ctx, git, folder, note, main); } catch (e) { failed ??= e; }
  if (failed) throw failed;
  dropNote(dir);
}

const GIT_AT_WORK_MS = 30 * 1000; // the git of a killed run may go on alone for a while
const BEING_MADE = 'another session is making it now';

/**
 * Finds the folders whose reuse was stopped half way, by their note, and takes each back to what it was, so this run can use it like any other. The note is all it needs: it asks the platform
 * nothing (Issue #586). One stays as it is, with nothing discarded, when its process lives or when something in it is not git's own: a Map from its git folder to the reason. One that is on
 * its new branch already is only for `branch`, the one asked for now: a session of that Issue may have found it good and be in it.
 */
async function undoStopped({ ctx, git, list, cwd, main, branch }) {
  const stuck = new Map();
  const seen = stopped(git, main);
  if (!seen.length) return stuck;
  let release = null;
  try { release = await holdFolders(ctx, main); } catch { /* no lock, so nothing is touched */ }
  if (!release) return new Map(seen.map(({ dir }) => [dir, FOLDERS_BUSY]));
  try {
    for (const { dir, note } of stopped(git, main)) {
      try {
        if (note.pid && pidAlive(ctx, note.pid) && !beforeBoot(ctx, note.at)) { stuck.set(dir, BEING_MADE); continue; }
        const folder = placeOf(git, dir, note, main);
        const w = folder && list().find((e) => gitDirOf(e.path) === dir);
        if (!w) continue; // somebody deleted it
        const isStopped = () => isAt(git, w.path, note.from, note.head) || isAt(git, w.path, note.branch, note.sha);
        if (!isStopped()) { dropNote(dir); continue; } // somebody committed there: it is theirs
        if (note.branch !== branch && !isAt(git, w.path, note.from, note.head)) continue;
        if (w.locked) { stuck.set(dir, 'it is locked'); continue; }
        if (isWithin(ctx.realpath(w.path), ctx.realpath(cwd))) { stuck.set(dir, 'this command runs inside it'); continue; }
        if (note.stage === 'move') { // the switch had not begun: whatever is in it stays in it
          if (isAt(git, w.path, note.from, note.head)) goHome(ctx, git, w.path, note, main);
          dropNote(dir);
          continue;
        }
        const locks = ['index.lock', 'HEAD.lock'].map((name) => path.join(dir, name));
        const isYoung = (file) => { const s = lstatSync(file, { throwIfNoEntry: false }); return Boolean(s) && nowMs(ctx) - s.mtimeMs < GIT_AT_WORK_MS; };
        for (let i = 0; i < FOLDERS_TRIES && locks.some(isYoung); i++) await ctx.sleep(250);
        const strange = ownState(git, w.path) ?? strangeText(notGits(git, w.path, note), note.made);
        if (strange) { stuck.set(dir, strange); continue; }
        if (!isStopped()) { stuck.set(dir, 'it is in use'); continue; }
        for (const file of locks) fs.rmSync(file, { force: true });
        await undoSwitch({ ctx, git, main, folder: w.path, note });
      } catch (e) { stuck.set(dir, gitLine(e)); }
    }
  } finally { release(); }
  return stuck;
}

/** Issue #586: the folders of `stuck` that stay half way, for the line of an Issue that got another one. One that a session works on now is not said. */
function halfWay(entries, stuck) {
  const said = [...stuck].filter(([, why]) => ![FOLDERS_BUSY, BEING_MADE].includes(why)).map(([dir, why]) => ({ why, w: entries.find((e) => gitDirOf(e.path) === dir) })).filter((f) => f.w);
  return said.map(({ w, why }) => ` ${w.path} is still half way from an earlier run, and was left as it is: ${why}.`).join('');
}

/**
 * What in the worktree `folder` a switch from `note.head` to `note.sha`, stopped anywhere, does not explain: [[path, content]], the content as a hash. Git's own is: a file that is gone, one
 * with the content of either commit, one cut short, and the installed packages. Everything else is somebody's work.
 */
function notGits(git, folder, note) {
  const root = realpathSync.native(folder);
  const names = (args, opts) => withoutLocks(() => git(args, { cwd: folder, ...opts })).split('\0').filter(Boolean);
  const trees = [note.head, note.sha].map((sha) => new Map(names(['ls-tree', '-r', '-z', sha]).map((line) => { const at = line.indexOf('\t'); return [line.slice(at + 1), line.slice(0, at).split(' ')[2]]; })));
  const hash = (kind, content) => `${kind}:${createHash('sha256').update(content).digest('hex')}`;
  const strange = parseIndex(git(['ls-files', '-v', '-s', '-z'], { cwd: folder })).filter((e) => !trees.some((t) => t.get(e.path) === e.oid)).map((e) => [e.path, `staged:${e.oid}`]);
  const files = names(['diff', '--name-only', '--no-renames', '-z']);
  const { leftovers } = splitOthers(names(['ls-files', '-o', '--directory', '-z']), new Set(trees.flatMap((t) => [...t.keys()])));
  while (leftovers.length) {
    const entry = leftovers.pop();
    if (!entry.endsWith('/')) { files.push(entry); continue; }
    for (const e of readdirSync(path.join(root, entry), { withFileTypes: true })) leftovers.push(`${entry}${e.name}${e.isDirectory() ? '/' : ''}`);
  }
  const unsure = [];
  for (const file of files) {
    const at = path.join(root, file);
    const stat = lstatSync(at, { throwIfNoEntry: false });
    if (!stat || stat.isDirectory()) continue; // gone, or what is in it is in the list
    const oids = trees.map((t) => t.get(file)).filter(Boolean);
    if (stat.isSymbolicLink()) {
      const link = readlinkSync(at, { encoding: 'latin1' });
      if (!oids.some((oid) => git(['cat-file', 'blob', oid], { cwd: folder, encoding: 'latin1' }) === link)) strange.push([file, hash('link', link)]);
    } else if (!stat.isFile()) strange.push([file, 'no file']);
    else if (oids.length) unsure.push({ file, oids });
    else strange.push([file, hash('file', readFileSync(at))]);
  }
  for (let i = 0; i < unsure.length; i += 50) { // in parts: Windows limits the length of a command
    const part = unsure.slice(i, i + 50);
    const now = git(['hash-object', '--', ...part.map((u) => u.file)], { cwd: root }).trim().split(/\r?\n/);
    if (now.length !== part.length) throw new Error('git hash-object gave another number of files');
    for (const [n, { file, oids }] of part.entries()) {
      if (oids.includes(now[n])) continue;
      const bytes = readFileSync(path.join(root, file));
      const text = bytes.toString('latin1'); // byte for byte
      const isCut = [note.head, note.sha].some((sha, t) => trees[t].has(file) && git(['cat-file', '--filters', `${sha}:${file}`], { cwd: folder, encoding: 'latin1' }).startsWith(text));
      if (!isCut) strange.push([file, hash('file', bytes)]);
    }
  }
  return strange;
}
/** The first of `strange` (notGits) that is not in `made`, with the same content, as a text, or null. */
function strangeText(strange, made) {
  const known = new Set((Array.isArray(made) ? made : []).map((m) => JSON.stringify(m)));
  const [first] = strange.find((s) => s[1] === 'no file' || !known.has(JSON.stringify(s))) ?? [];
  return first === undefined ? null : `${first} is not from git`;
}

/**
 * Issue #574: a link with a full path in a kept node_modules (`kept`: the entries of splitOthers) still leads to where the folder was, or to something of the previous Issue. The install
 * that has one is deleted, with the node_modules of its workspaces, so the line of the packages does not call it installed. Its list goes first: without it, nothing counts as installed.
 */
async function dropFullLinks(ctx, git, root, kept) {
  const roots = [root, realpathSync.native(root)];
  const hasLinkOut = (dir) => readdirSync(dir, { withFileTypes: true }).some((e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return hasLinkOut(at);
    if (!e.isSymbolicLink()) return false;
    const to = readlinkSync(at);
    return path.isAbsolute(to) && !roots.some((r) => isWithin(r, to));
  });
  const projects = new Set(lockFolders(git(['ls-files', '-z', '--', ...LOCK_FILES.map((f) => `:(glob)**/${f}`)], { cwd: root }).split('\0').filter(Boolean)).map((f) => f.dir));
  const bad = new Set(kept.filter((entry) => entry.endsWith('/') && hasLinkOut(path.join(root, entry))).map((entry) => projectOf(entry, projects)));
  for (const dir of bad) await ctx.rm(path.join(root, dir, 'node_modules', '.package-lock.json'));
  for (const entry of kept) if (bad.has(projectOf(entry, projects))) await ctx.rm(path.join(root, entry));
}

const shaOfBranch = (git, branch) => { try { return git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).trim(); } catch { return null; } };

/** Deletes everything in the worktree `root` that git does not track, but the installed packages of its project folders, and gives those. Throws when something stays. */
async function sweep(ctx, git, root) {
  const others = () => {
    const names = (args) => git(['ls-files', '-z', ...args], { cwd: root }).split('\0').filter(Boolean);
    return splitOthers(names(['-o', '--directory']), new Set(names([])));
  };
  const { packages: kept, leftovers } = others();
  // What tools keep inside a node_modules while they run is of the previous Issue too.
  const caches = kept.filter((entry) => entry.endsWith('node_modules/')).flatMap((entry) => [...TOOL_CACHES].map((name) => entry + name));
  for (const entry of [...leftovers, ...caches]) await ctx.rm(path.join(root, entry));
  const [left] = others().leftovers;
  if (left) throw new Error(`${left} could not be deleted`);
  return kept;
}

/** Issue #517 for `clean`: git without its optional index lock, so a look at a worktree never makes a live `git add` or commit there fail. */
function withoutLocks(fn) {
  const before = process.env.GIT_OPTIONAL_LOCKS;
  process.env.GIT_OPTIONAL_LOCKS = '0';
  try { return fn(); } finally { if (before === undefined) delete process.env.GIT_OPTIONAL_LOCKS; else process.env.GIT_OPTIONAL_LOCKS = before; }
}

const MERGED_READ = 100; // the newest merged PRs/MRs looked at: one read for every worktree

/** Issue #566: branch -> { head, issues, mergedAt } of its newest PR/MR merged into `base`, for the branches of these worktrees. Best effort: what cannot be read is left out. */
async function mergedHeads(ctx, config, base, worktrees) {
  const found = new Map();
  const shared = [config.default_branch, config.staging_branch, base];
  const branches = new Set(worktrees.map((w) => w.branch).filter((b) => !shared.includes(b)));
  if (!branches.size) return found;
  try {
    const adapter = await ctx.createPlatform(config);
    const newest = new Map();
    for (const pr of await adapter.mergedReviews(base, { limit: MERGED_READ })) if (branches.has(pr.head) && !newest.has(pr.head)) newest.set(pr.head, pr);
    for (const [branch, pr] of newest) {
      try { found.set(branch, { head: await adapter.reviewHead(pr.number), issues: closesIn(pr.body, config.project), mergedAt: pr.mergedAt ?? null }); } catch { /* unknown: the 24 hours decide */ }
    }
  } catch { /* no platform: the 24 hours decide */ }
  return found;
}

/**
 * Issue #566: may this clean worktree go now? True when its HEAD is the merged head of its PR/MR and no live session works in it; false when it is not
 * merged at that head; a text when a session may still be there: one waits for its Issue, or another one (or nobody known) showed a sign of work in the last
 * 15 minutes. `markFiles`: where the marks of the workers are. With `own`, the session that worked the Issue is the one asking, so its own signs do not count (it runs `clean` from outside the folder).
 */
function mergedNow(ctx, { w, review, own, waits, markFiles }) {
  if (!review || review.head !== w.head) return false;
  const waiting = waits.some((file) => { const all = readJson(ctx, file); return review.issues.some((n) => all?.[n] && waitRunning(ctx, all[n])); });
  if (waiting) return 'merged, but a session still waits for its Issue';
  const all = markFiles.map((file) => readWorkers(ctx, file));
  const marks = review.issues.flatMap((n) => all.map((m) => m[n]).filter(Boolean));
  const session = ctx.session?.id ?? null;
  if (own && session && marks.length && marks.every((m) => m.session === session)) return true;
  const mark = marks.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0] ?? null;
  return workerGone({ mark, activityAt: ctx.touchedAt(w.path), bootAt: bootMs(ctx), now: nowMs(ctx) })
    ? true : 'merged, but a session worked in it less than 15 minutes ago';
}

const TEST_FOLDER = 'tests'; // ends the marker of a folder made with `--temp-dir --tests` (Issue #566): the repos in it are leftovers of a test run

function tempDirReason(ctx, { folder, tempRoot, prefixes, marker, worktrees, cwd, platform, ageRequired }) {
  const name = path.basename(folder);
  const prefix = prefixes.find((p) => name.startsWith(p));
  if (!prefix) return 'another repository or an unmanaged directory';
  if (!path.isAbsolute(folder) || !/^[a-zA-Z0-9]{6}$/.test(name.slice(prefix.length))) return 'invalid temporary directory path';
  const norm = (p) => normalizePath(p, { platform });
  const target = norm(path.join(tempRoot, name));
  const real = norm(ctx.realpath(folder));
  if (norm(folder) !== target || real !== target) return 'outside the temporary directory or a linked path';
  const here = norm(ctx.realpath(cwd));
  if (here === real || here.startsWith(`${real}/`)) return 'current working directory';
  const info = ctx.inspectTempDir(folder);
  const tests = info?.marker === `${marker}${TEST_FOLDER}`;
  if (!tests && info?.marker !== marker) return 'no matching Huddle ownership marker';
  if (worktrees.some((w) => norm(ctx.realpath(w.path)).startsWith(`${real}/`))) return 'contains a Git checkout: a worktree of this repo';
  if (info.containsGit && !tests) return 'contains a Git checkout';
  if (ageRequired) {
    const touched = info.containsGit ? measured(ctx, folder)?.newest : info.touchedAt; // the host stops looking at the first checkout, so its age is read here
    if (!Number.isFinite(touched) || Number(ctx.now()) - touched < GRACE_MS) return 'touched less than 24 hours ago or unknown age';
  }
  return null;
}

/** Consult the platform only for abandoned wait markers. A platform failure must not block worktree cleanup. */
async function cleanWaits(ctx, config, files) {
  const abandoned = new Set();
  for (const file of files) {
    for (const [issue, beat] of Object.entries(readJson(ctx, file) ?? {})) {
      if (isNumber(issue) && beat && !waitRunning(ctx, beat)) abandoned.add(Number(issue));
    }
  }
  if (!abandoned.size) return;
  let adapter;
  try { adapter = await ctx.createPlatform(config); } catch { return; }
  for (const issue of abandoned) {
    try {
      const state = await adapter.issueState(issue);
      reconcileWaits(ctx, files, issue, state.open);
    } catch { /* without an Issue state, leave its marker for the next run */ }
  }
}

// --- review requests -------------------------------------------------------------------------------------------------------------------

/** Everything about one Issue: its state, its PRs/MRs, every comment on them, and the Coach's pending requests. */
async function gather({ adapter, config }, issue) {
  const [state, reviews] = await Promise.all([adapter.issueState(issue), adapter.reviewsClosing(issue)]);
  // `on` and `review`: the Issue or PR/MR a comment was read from, which the adapter needs to mark it (markTaken). On GitLab an MR number is not an Issue number.
  const from = async (n, review) => (await adapter.comments(n, { review })).map((c) => ({ ...c, on: n, review }));
  const [issueComments, ...reviewComments] = await Promise.all([from(issue, false), ...reviews.map((n) => from(n, true))]);
  const all = [issueComments, ...reviewComments].flat();
  // The work moved past a request when a commit is newer than it, or a «Ready for review again» comment is.
  const commits = (await Promise.all(reviews.map((n) => adapter.reviewCommits(n)))).flat();
  const pending = pendingRequests({ manager: config.ai_manager, comments: all, lastWork: lastWorkAt({ commits, comments: all }) });
  // Issue #239: «taken» when the newest open request already has 👀 (another session is on it), so `take` can say so instead of staying silent.
  const taken = !pending.length && requestState({ manager: config.ai_manager, comments: all, commits }) === 'taken';
  return { issue, reviews, issueComments, pending, taken, done: !state.open };
}

// What each platform calls a review: «PR #2» on GitHub, «MR !2» on GitLab.
const reviewWord = (config) => (config.platform === 'gitlab' ? { one: 'MR', mark: '!' } : { one: 'PR', mark: '#' });
const reviewRef = (config, n) => `${reviewWord(config).one} ${reviewWord(config).mark}${n}`;
const where = (g, config) => (g.reviews.length ? `${g.reviews.map((n) => reviewRef(config, n)).join(', ')} (Issue #${g.issue})` : `Issue #${g.issue}`);

/** The open Issues of the login of the token that carry a label of a session in progress. */
async function myIssues({ adapter, config }) {
  const rn = renamer(config);
  const watched = new Set(WATCHED.map((k) => rn.names[k]));
  const me = await adapter.me();
  return (await adapter.listOpenIssues())
    .filter((i) => i.assignees.some((a) => same(a, me)) && i.labels.some((l) => watched.has(l)))
    .map((i) => i.number);
}

/**
 * Issue #283: the claim of this machine on an Issue it starts or takes: one comment with a visible line and a hidden marker. The newest claim is the owner,
 * so a claim is left only when the newest one is not this machine's already. Best effort: a failure is one line and never stops the task.
 */
async function leaveClaim({ adapter, ctx, issue }) {
  try {
    const me = machineOf(ctx);
    if (ownClaim(await adapter.comments(issue), await adapter.me())?.id === me.id) return;
    await adapter.postComment(issue, claimBody(me));
  } catch (e) {
    ctx.err(`huddle: could not leave the machine claim on #${issue}: ${e.message}`);
  }
}

// A claim from another login is not a reservation of this login's work.
const ownClaim = (comments, login) => newestClaim(comments.filter((c) => same(c.author, login)), { identify: true });

async function mayClaim({ adapter, ctx, issue, login }) {
  const claim = ownClaim(await adapter.comments(issue), login);
  if (!claim || (claim.id === machineOf(ctx).id && !claim.handoff)) return true;
  ctx.out(`#${issue}: ${remoteMachineText({ machine: claim.name })}. Use the Player queue handoff before taking this work.`);
  return false;
}

/** Verify the checked-out branch and the current origin ref without changing either. */
function handoffSnapshot(ctx, branch, source) {
  const run = (args, cwd = ctx.root) => String(ctx.git(args, { cwd }) ?? '').trim();
  const ref = `refs/heads/${branch}`;
  run(['check-ref-format', ref]);
  const find = (lines) => lines.split(/\r?\n/).map((line) => line.split(/\s+/)).find(([, name]) => name === ref)?.[0];
  const remote = find(run(['ls-remote', '--refs', 'origin', ref]));
  const local = find(run(['for-each-ref', '--format=%(objectname) %(refname)', ref]));
  const tree = parseWorktrees(run(['worktree', 'list', '--porcelain'])).find((w) => w.branch === branch);
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(remote ?? '') || (source && !tree) || (local && local !== remote) || (tree && (tree.head !== remote || !local))) {
    throw new Error('the Issue branch must match origin exactly, and the source must have its worktree available');
  }
  if (tree && run(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'], tree.path)) {
    throw new Error('the Issue worktree has uncommitted or untracked changes');
  }
  return remote;
}

async function machineHandoff({ request, config, adapter, ctx }) {
  const { issue, to } = request.handoff;
  const login = await adapter.me();
  const target = (await adapter.listOpenIssues()).find((i) => i.number === issue && i.assignees.some((a) => same(a, login)));
  const branch = branchNameOf(target ?? {});
  const base = config.staging_branch ?? config.default_branch ?? 'main';
  if (!branch || branch === base || branch === config.default_branch || !ctx.git) throw new Error(`#${issue} needs an assigned, open Issue with its own branch and a local Git repository`);
  const me = machineOf(ctx);
  const current = async () => ownClaim(await adapter.comments(issue), login);
  const claim = await current();
  if (to ? claim?.id !== me.id || to === me.id : claim?.handoff?.to !== me.id) {
    throw new Error(to ? 'only the last recorded machine can offer the Issue to a different machine' : 'the last recorded machine has not offered this Issue to this machine');
  }
  const sha = handoffSnapshot(ctx, branch, Boolean(to));
  const branchKey = encodeURIComponent(branch);
  if (!to && (sha !== claim.handoff.sha || branchKey !== claim.handoff.branch)) {
    throw new Error('the Issue branch or origin changed after the offer; ask the source machine to offer it again');
  }
  if (JSON.stringify(await current()) !== JSON.stringify(claim)) throw new Error('the machine record changed; read the Player queue again');
  const record = claimBody(me);
  await adapter.postComment(issue, to
    ? record.replace('Working on this from', 'Handoff offered from') + `\n<!-- huddle-machine-handoff: ${to} ${sha} ${branchKey} -->\n`
    : record);
  ctx.out(to
    ? `#${issue}: handoff offered to ${to} at ${sha}. Leave its branch and worktree alone until the destination accepts it.`
    : `#${issue}: handoff accepted on ${me.name} at ${sha}. Resume from origin/${branch} in the Issue worktree. No Git files or refs were changed.`);
  return 0;
}

/** `huddle pause <n> [--reason <text>]` or `huddle pause <n> --off` (Issue #291): { issue, off, reason }, or null when the arguments do not fit. */
function pauseRequest(args) {
  if (!isNumber(args[0]) || Number(args[0]) <= 0) return null;
  if (args.length === 1) return { issue: Number(args[0]), off: false, reason: '' };
  if (args.length === 2 && args[1] === '--off') return { issue: Number(args[0]), off: true, reason: '' };
  if (args.length >= 3 && args[1] === '--reason' && args.slice(2).join(' ').trim()) return { issue: Number(args[0]), off: false, reason: args.slice(2).join(' ').trim() };
  return null;
}

/**
 * `huddle assign <n> [<login>]` (Issue #465, docs/design.md §22): the Coach or a Planner gives a ready Issue to a Player right away.
 * It reuses `assignments(...)` for the choice (the fewest open Issues) and the cap, and `adapter.assign`. An explicit assignment ignores `assign_areas`.
 * One line says why it refuses, and nothing changes. The full `labels` pass stays Coach-only. Then `labels --issue <n>`, best effort.
 */
async function assign({ args, config, adapter, ctx }) {
  const n = Number(args[0]);
  const login = args[1];
  const refuse = (text) => { ctx.err(`huddle assign: ${text}; nothing changed.`); return 1; };
  const me = await adapter.me().catch(() => null);
  if (!me || !isPlanner(config, me)) return refuse('only the Coach or a Planner assigns');
  const rn = renamer(config);
  const team = login === undefined ? config.assignees : config.assignees.filter((a) => same(a, login));
  if (login !== undefined && !team.length) return refuse(`${login} is not in assignees`);
  let state;
  try { state = await adapter.issueState(n); } catch (e) { if (!e?.notFound) throw e; return refuse(`#${n} is not an Issue (a PR/MR number, a typo or a deleted Issue)`); }
  if (!state.open) return refuse(`#${n} is closed`);
  const all = (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore), assignees: [...i.assignees] }));
  const it = all.find((i) => i.number === n);
  if (!it) return refuse(`#${n} is open but not in the list of open Issues yet`);
  const deps = dependsOn(it.body);
  if (deps === null) return refuse(`#${n} is not managed by Huddle (no «Depends on» section)`);
  if (it.assignees.length) return refuse(`#${n} is already assigned to ${it.assignees.join(', ')}`);
  if (newestPause(await adapter.comments(n), { manager: config.ai_manager })?.paused) return refuse(`#${n} is paused`);
  if (waitsForDecision(it)) return refuse(`#${n} needs a decision`);
  if (needsTriage(it)) return refuse(`#${n} needs triage`);
  const issues = new Map();
  for (const d of deps) {
    try { issues.set(d, await adapter.issueState(d)); } catch (e) { if (!e?.notFound) throw e; }
  }
  const status = statusOf({ deps, assigned: false, issues });
  if (status.label !== LABELS.ready.name) return refuse(`#${n} is not ready: it waits for ${status.waiting.map((d) => `#${d}`).join(', ')}`);
  const max = config.max_open_per_person ?? Infinity;
  const [pick] = assignments({ ready: [{ number: n, blocking: isBlockingBug(it) }], team, load: loadOf(all, new Set(await adapter.openReviews())), max });
  if (!pick) return refuse(login === undefined ? `every Player is at max_open_per_person (${max})` : `${team[0]} is already at max_open_per_person (${max})`);
  try {
    await adapter.assign(n, pick.to);
  } catch (e) { return refuse(`could not assign #${n} to ${pick.to}: ${firstLine(e)}`); }
  ctx.out(`#${n} assigned to ${pick.to}  ${it.title}`);
  if (!inAssignAreas(it, config.assign_areas)) ctx.out(`  it is outside assign_areas; an explicit assignment ignores that list`);
  try { await labels({ args: ['--issue', String(n)], config, adapter, ctx }); } catch (e) { ctx.err(`huddle: could not run the labels for #${n}: ${e.message}`); }
  return 0;
}

/**
 * `huddle pause <n> [--reason <text>]` leaves the pause comment on an Issue, `huddle pause <n> --off` the resume comment (Issue #291, docs/design.md §24).
 * Only the Coach's login. Then `labels --issue <n>`, best effort, like every step that changes an Issue.
 */
async function pause({ args, config, adapter, ctx }) {
  const { issue, off, reason } = pauseRequest(args);
  if (!same(await adapter.me(), config.ai_manager)) { ctx.out(`huddle pause: only the Coach (${config.ai_manager}) can pause or resume an Issue; nothing changed.`); return 1; }
  if (!(await adapter.listOpenIssues()).some((i) => i.number === issue)) { ctx.out(`#${issue} is not an open Issue; nothing changed.`); return 1; }
  await putPause({ issue, off, reason, config, adapter, ctx });
  return 0;
}

/** The pause comment (or, with `off`, the resume comment) on an Issue, what is said about it, and the labels. One code for `huddle pause` and for the last step of `huddle steps` (Issue #338). */
async function putPause({ issue, off, reason, config, adapter, ctx }) {
  const rn = renamer(config);
  const started = !off && startedLabel((await adapter.issueLabels(issue)).map(rn.toCore));
  await adapter.postComment(issue, off ? resumeBody() : pauseBody(reason, { started }));
  ctx.out(off ? `#${issue} is back in play: it uses room again when it runs.` : `#${issue} is paused${reason ? `: ${reason}` : ''}. It uses no room meanwhile; huddle pause ${issue} --off puts it back.`);
  try {
    await labels({ args: ['--issue', String(issue)], config, adapter, ctx });
  } catch (e) { ctx.err(`huddle: could not run the labels for #${issue}: ${e.message}`); }
}

/**
 * `huddle steps <n> --post <file> [--dry-run]` (Issue #344): { issue, post, dry }.
 * `huddle steps [--json]`, or `huddle steps <n> --done | --failed --note <text> | --skip --note <text>` (Issue #338): { issue, kind, note } to close a step,
 * { json } to list, or null when the arguments do not fit. A failed or skipped step needs its note.
 */
function stepsRequest(args) {
  if (args.length === 0) return { json: false };
  if (args.length === 1 && args[0] === '--json') return { json: true };
  if (!isNumber(args[0]) || Number(args[0]) <= 0) return null;
  if (args.length === 2 && args[1] === '--stash') return { issue: Number(args[0]), stash: true };
  if (args[1] === '--return' && (args.length === 2 || (args.length === 3 && args[2] === '--confirm-restored'))) {
    return { issue: Number(args[0]), returnSlot: true, confirm: args.length === 3 };
  }
  if (args.includes('--post')) {
    const rest = args.slice(1).filter((a) => a !== '--dry-run' && a !== '--preflight' && a !== '--checkout-changes');
    const preflight = args.includes('--preflight');
    const checkoutChanges = args.includes('--checkout-changes');
    return rest.length === 2 && rest[0] === '--post' && !rest[1].startsWith('--') && (!checkoutChanges || preflight)
      ? { issue: Number(args[0]), post: rest[1], dry: args.includes('--dry-run'), preflight, checkoutChanges }
      : null;
  }
  const kind = { '--done': 'done', '--failed': 'failed', '--skip': 'skipped' }[args[1]];
  if (!kind) return null;
  if (args.length === 2) return kind === 'done' ? { issue: Number(args[0]), kind, note: '' } : null;
  const note = args.slice(3).join(' ').trim();
  return args[2] === '--note' && note ? { issue: Number(args[0]), kind, note } : null;
}

const pickStep = (s) => ({ do: s.do, see: s.see, else: s.else });
/** «step 1 of 3 of #117: Open the app on the tablet.» (Issue #340): the words `queue`, the Stalled block and `status` use. */
const stepWords = (s) => `step ${s.step} of ${s.of} of #${s.issue}: ${s.do}`;
const stepLine = (s) => `#${s.issue} step ${s.step} of ${s.of}: ${s.do}${s.waiting ? ` (${s.waiting} other Issue${s.waiting === 1 ? '' : 's'} wait${s.waiting === 1 ? 's' : ''} for it)` : ''}`;
const CHECKOUT_CHOICE = '<!-- huddle-checkout-changes -->';
const STASH_PAUSE = 'waiting for the approved checkout stash';
const localCheckoutChoice = (record, list) => !!record?.checkoutChoiceId && list?.commentId === record.checkoutChoiceId;
const markedCheckoutChoice = (comments, list) => comments.some((c) => c.id === list.commentId && String(c.body).trimEnd().endsWith(CHECKOUT_CHOICE));
const stashApproved = (list) => list?.finished && list.steps[0]?.state === 'done' && list.steps[0].note.toLowerCase() === 'stash';

/** The step most other work waits for comes first, then the oldest list. */
function orderSteps(items, open) {
  const dependents = new Map();
  for (const i of open) for (const d of dependsOn(i.body) ?? []) dependents.set(d, [...(dependents.get(d) ?? []), i.number]);
  const waitingFor = (n) => {
    const seen = new Set();
    const todo = [n];
    while (todo.length) for (const x of dependents.get(todo.pop()) ?? []) if (!seen.has(x)) { seen.add(x); todo.push(x); }
    seen.delete(n);
    return seen.size;
  };
  return items.map((s) => ({ ...s, waiting: s.waiting ?? waitingFor(s.issue) }))
    .sort((a, b) => b.waiting - a.waiting || a.at.localeCompare(b.at) || a.issue - b.issue);
}

/** The Issues of this login with a step waiting. */
async function pendingSteps(env) { return (await readPendingSteps(env)).items; }
async function readPendingSteps({ config, adapter, ctx }) {
  const me = await adapter.me();
  const open = await adapter.listOpenIssues();
  const coach = same(me, config.ai_manager);
  const slots = ctx ? slotRecord(ctx) : {};
  const own = (i) => i.assignees.some((a) => same(a, me));
  const found = await Promise.all(open.filter((i) => own(i) || (coach && slots[i.number]?.checkoutChoiceId)).map(async (i) => {
    const comments = await adapter.comments(i.number);
    const r = readSteps(comments, { manager: config.ai_manager });
    return { i, r, checkoutChoice: localCheckoutChoice(slots[i.number], r), marked: r && markedCheckoutChoice(comments, r), pause: newestPause(comments, { manager: config.ai_manager }) };
  }));
  if (ctx && coach) for (const { i, r } of found.filter(({ i }) => own(i))) rememberStartStep(ctx, config, i.number, r);
  const holders = await recordedSlotHolders({ adapter, ctx, config, open, me, lists: new Map(found.map(({ i, r }) => [i.number, r])), coachReturns: true });
  const items = found
    .filter(({ i, r, marked, checkoutChoice }) => r && r.current !== null && (checkoutChoice || (own(i) && !marked)))
    .map(({ i, r, checkoutChoice }) => ({ issue: i.number, title: i.title, step: r.current, of: r.total, ...pickStep(r.steps[r.current - 1]), reason: r.reason, then: r.then, at: r.at, ...(checkoutChoice && { checkoutChoice }) }))
    .concat(holders.filter((h) => h.steps).map(({ number, title, steps: r }) => ({ issue: number, title: `${title} (closed, holds the main checkout)`, step: r.current, of: r.total, ...pickStep(r.steps[r.current - 1]), reason: r.reason, then: r.then, waiting: 0, at: r.at })));
  const stashApprovals = found.filter(({ r, checkoutChoice, pause }) => checkoutChoice && stashApproved(r) && pause?.reason === STASH_PAUSE)
    .map(({ i }) => ({ issue: i.number, title: i.title }));
  return { items: orderSteps(items, open), open, returns: slotReturns(holders), stashApprovals };
}

/**
 * Issue #340: the steps that wait for the person as the queue shows them: with how often they were asked (the record of Issue #335) and what each holds
 * (what depends on it by «Depends on», or shares an allowed file), and the reviews of that held work marked `heldBy` the Issue with `heldFor: 'step'`.
 */
async function queueSteps({ config, adapter, ctx, waiting }) {
  const { items, open } = await readPendingSteps({ config, adapter, ctx });
  rememberSteps(ctx, items);
  if (!items.length) return { steps: [], waiting };
  const holds = heldByDecisions(open, items.map((s) => s.issue));
  const record = readJson(ctx, labelsFiles(ctx).asked) ?? {};
  const titles = new Map(open.map(({ number, title }) => [number, title]));
  const milestones = new Map(open.map(({ number, milestone }) => [number, milestone]));
  const now = nowMs(ctx);
  const steps = items.map((s) => {
    const held = holds.get(s.issue);
    const detail = { question: s.do, why: s.reason || null, at: s.at };
    const context = questionContext({ detail, milestone: milestones.get(s.issue), holds: held, titles, now });
    return { ...s, ...(record[s.issue]?.count && { asked: { count: record[s.issue].count, at: record[s.issue].at } }), ...(held.length && { holds: held }), ...context };
  });
  const holder = (n) => steps.find((s) => s.holds?.includes(n))?.issue;
  return { steps, waiting: waiting.map((w) => (w.waits === 'review' && w.heldBy === undefined && holder(w.issue) !== undefined ? { ...w, heldBy: holder(w.issue), heldFor: 'step' } : w)) };
}

/**
 * `huddle steps <n> --post <file> [--dry-run]` (Issue #344): reads the file form of a list (parseStepsFile), builds the comment with `stepsBody` (so `checkStep`
 * and the size limits are the only rules, and a refusal posts nothing), posts it on Issue n and runs `labels --issue <n>`. Any login can post: a Player does it
 * when it stops for the person; only the Coach closes steps. A later list replaces the earlier one. The adapter's `postComment` sends the text on stdin, never inline.
 */
async function postSteps({ request, config, adapter, ctx }) {
  const { issue, post, dry, preflight, checkoutChanges } = request;
  const text = ctx.readFile(post);
  if (text === null || text === undefined) { ctx.out(`huddle steps: cannot read ${post}; nothing changed.`); return 1; }
  let list;
  let comment;
  try { list = parseStepsFile(text); comment = stepsBody(list); } catch (e) { ctx.out(e.message); return 1; }
  const target = (await adapter.listOpenIssues()).find((i) => i.number === issue);
  if (!target) { ctx.out(`#${issue} is not an open Issue; nothing changed.`); return 1; }
  if (checkoutChanges && (needsTool(target.body) === null || list.steps.length !== 1 || list.then !== 'resume')) {
    ctx.out(`#${issue}: a checkout choice needs one preflight step on a tool Issue and an ending of resume.`);
    return 1;
  }
  if (checkoutChanges) comment += `\n${CHECKOUT_CHOICE}\n`;
  if (dry) { ctx.out(comment); return 0; }
  const holdsSlot = !preflight && needsTool(target.body) !== null;
  const login = holdsSlot || checkoutChanges ? await adapter.me() : null;
  const previous = holdsSlot || checkoutChanges ? slotRecord(ctx, true)[issue] : null;
  if (previous?.stash?.restoring || (checkoutChanges && (previous?.stash || previous?.listId))) {
    ctx.out(`#${issue}: finish the current checkout handoff before posting another list.`);
    return 1;
  }
  if (previous && !slotOwnedBy(previous, login) && !same(login, config.ai_manager)) {
    ctx.out(`#${issue}: the checkout is reserved for ${previous.login}; nothing changed.`);
    return 1;
  }
  const posted = await adapter.postComment(issue, comment);
  const owner = previous?.login ?? (checkoutChanges ? target.assignees.find((a) => same(a, login)) ?? target.assignees[0] ?? login : login);
  const next = checkoutChanges ? { title: target.title, login: owner, checkoutChoiceId: posted?.id } : { title: target.title, login: owner, listId: posted?.id, stash: previous?.stash };
  if ((holdsSlot || checkoutChanges) && !saveSlot(ctx, issue, next, previous ?? null)) {
    ctx.out(`#${issue}: the test list was posted, but the checkout reservation changed. Check the current record.`);
    return 1;
  }
  if (target.assignees.some((a) => same(a, config.ai_manager))) {
    rememberStartStep(ctx, config, issue, readSteps([{ body: comment, createdAt: new Date(nowMs(ctx)).toISOString() }]));
  }
  ctx.out(`#${issue}: posted a list of ${list.steps.length} step${list.steps.length === 1 ? '' : 's'} for the person.`);
  ctx.out(stepLine({ issue, step: 1, of: list.steps.length, ...pickStep(list.steps[0]), waiting: 0 }));
  try { await labels({ args: ['--issue', String(issue)], config, adapter, ctx }); } catch (e) { ctx.err(`huddle: could not run the labels for #${issue}: ${e.message}`); }
  return 0;
}

function slotReturns(holders) {
  return holders.filter((h) => h.returning).map(({ number, title }) => ({ issue: number, title }));
}

function savedStashOid(git, tag) {
  const entry = git(['stash', 'list', '--format=%H%x09%gs']).split(/\r?\n/).find((line) => line.endsWith(`: ${tag}`));
  return entry?.match(/^([a-f0-9]{40}|[a-f0-9]{64})\t/)?.[1];
}

function pinStash(git, tag, oid) {
  git(['update-ref', `refs/huddle/tool-stashes/${tag.split(' ').at(-1)}`, oid]);
}

/** After the Coach records the person's stash choice, save this work under a durable, unique tag. */
async function stashToolSlot({ issue, config, adapter, ctx }) {
  const target = (await adapter.listOpenIssues()).find((i) => i.number === issue);
  const me = await adapter.me();
  const existing = slotRecord(ctx, true)[issue];
  if (!target || needsTool(target.body) === null || existing?.listId || existing?.returnPending ||
      (!same(me, config.ai_manager) && (!target.assignees.some((a) => same(a, me)) || !slotOwnedBy(existing, me)))) {
    ctx.out(`#${issue}: only the Coach or the assigned Player can save changes before switching for an open tool Issue.`);
    return 1;
  }
  const comments = await adapter.comments(issue);
  const list = readSteps(comments, { manager: config.ai_manager });
  const approved = localCheckoutChoice(existing, list) && markedCheckoutChoice(comments, list) && stashApproved(list);
  if (!existing?.stash && !approved) {
    ctx.out(`#${issue}: the Coach must record the person's stash choice before changing the checkout.`);
    return 1;
  }
  if (existing?.stash?.oid) {
    ctx.out(`#${issue}: checkout changes are already saved in ${existing.stash.oid}.`);
  } else {
    const git = checkoutGit(ctx);
    if (!git) { ctx.out('Could not find the main checkout.'); return 1; }
    const code = withCheckoutLock(ctx, issue, () => saveApprovedStash({ issue, target, me, existing, ctx, git }));
    if (code !== 0) return code;
  }
  if (approved && same(me, config.ai_manager) && newestPause(comments, { manager: config.ai_manager })?.reason === STASH_PAUSE) {
    if (!verifyCleanChoice(ctx, issue)) return 1;
    await putPause({ issue, off: true, reason: '', config, adapter, ctx });
  }
  return 0;
}

function verifyCleanChoice(ctx, issue) {
  const git = checkoutGit(ctx);
  try {
    if (git && !checkoutStatus(git).trim()) return true;
  } catch { /* no verified status */ }
  ctx.out(`#${issue}: verify the main checkout is clean before resuming. The Issue stays waiting.`);
  return false;
}

function saveApprovedStash({ issue, target, me, existing, ctx, git }) {
  if (JSON.stringify(slotRecord(ctx)[issue]) !== JSON.stringify(existing)) {
    ctx.out(`#${issue}: the checkout reservation changed. Check it before saving changes.`);
    return 1;
  }
  let record = existing;
  try {
    if (!record?.stash) {
      if (!checkoutStatus(git).trim()) { ctx.out('The main checkout has no changes to save.'); return 0; }
      const branch = git(['branch', '--show-current']).trim();
      if (!branch) { ctx.out('The main checkout is detached. Confirm its branch before saving changes.'); return 1; }
      const login = target.assignees.find((a) => same(a, me)) ?? target.assignees[0] ?? me;
      record = { ...record, title: target.title, login: record?.login ?? login, stash: { tag: `huddle #${issue} ${randomUUID()}`, branch } };
      if (!saveSlot(ctx, issue, record, existing ?? null)) return 1;
    }
    const { tag, branch } = record.stash;
    let oid = savedStashOid(git, tag);
    if (!oid && git(['branch', '--show-current']).trim() === branch && checkoutStatus(git).trim()) {
      git(['stash', 'push', '--include-untracked', '--message', tag]);
      oid = savedStashOid(git, tag);
    }
    if (!oid) { ctx.out(`#${issue}: the tagged stash could not be confirmed. The reservation stays held.`); return 1; }
    pinStash(git, tag, oid);
    if (!saveSlot(ctx, issue, { ...record, stash: { ...record.stash, oid } }, record)) return 1;
    ctx.out(`#${issue}: checkout changes saved in ${oid}.`);
    return 0;
  } catch {
    ctx.out(`#${issue}: could not finish saving checkout changes. Retry the same stash command to recover the saved changes.`);
    return 1;
  }
}

/** Verify the actual main checkout with fresh origin refs. The session handles switching and fast-forwarding. */
async function returnToolSlot({ issue, config, adapter, ctx, confirm }) {
  const record = slotRecord(ctx, true)[issue];
  if (!record) { ctx.out(`#${issue} has no recorded checkout to return.`); return 1; }
  const me = await adapter.me();
  if (!same(me, config.ai_manager) && (!record.login || !same(record.login, me))) {
    ctx.out(`#${issue}: only the Coach or the login holding the checkout can release it.`);
    return 1;
  }
  if (!record.returnPending) {
    let finished;
    if (record.stash && !record.listId) {
      finished = !(await adapter.listOpenIssues()).some((i) => i.number === issue);
    } else {
      try {
        const steps = readSteps(await adapter.comments(issue), { manager: config.ai_manager });
        finished = steps?.finished || (!steps && !!record.stash);
      } catch (e) {
        finished = (record.closing || record.stash) && await isGone(adapter, issue, e);
      }
    }
    if (!finished) { ctx.out(`#${issue}: the final test step is still open or could not be verified. The tool slot stays held.`); return 1; }
  }
  if (confirm && !record.stash?.restoring) { ctx.out(`#${issue}: no interrupted restoration to confirm.`); return 1; }
  const git = checkoutGit(ctx);
  if (!git) { ctx.out('Could not find the main checkout. The tool slot stays held.'); return 1; }
  return withCheckoutLock(ctx, issue, () => completeToolReturn({ issue, config, ctx, confirm, git, record }));
}

function completeToolReturn({ issue, config, ctx, confirm, git, record }) {
  if (JSON.stringify(slotRecord(ctx)[issue]) !== JSON.stringify(record)) {
    ctx.out(`#${issue}: the checkout reservation changed. Check it before returning the checkout.`);
    return 1;
  }
  let base;
  let verified;
  try {
    git(['fetch', 'origin', '--quiet']);
    base = config.staging_branch || config.default_branch || baseRef(git, config)?.replace(/^origin\//, '');
    if (!base) { ctx.out('Could not resolve the base branch. The tool slot stays held.'); return 1; }
    const branch = git(['branch', '--show-current']).trim();
    const status = checkoutStatus(git);
    const behind = git(['rev-list', '--count', `HEAD..refs/remotes/origin/${base}`]);
    if (confirm && (!status.trim() || git(['diff', '--name-only', '--diff-filter=U']).trim())) {
      ctx.out(`#${issue}: the saved changes must be restored with no unresolved conflicts before confirmation.`);
      return 1;
    }
    verified = verifyReturn({ status: confirm ? '' : status, branch, base, behind });
  } catch {
    ctx.out(`#${issue}: could not fetch origin or verify the main checkout. The tool slot stays held.`);
    return 1;
  }
  if (!verified.ok) {
    ctx.out(`#${issue}: ${verified.list.reason}. The tool slot stays held.`);
    if (record.stash?.restoring && !confirm) ctx.out('If restoration was interrupted, follow the recovery instructions in skills/huddle-play/parallel.md, section 7.');
    return 1;
  }
  if (record.stash && !confirm) {
    try {
      const { tag } = record.stash;
      const oid = record.stash.oid ?? savedStashOid(git, tag);
      if (!oid) { ctx.out(`#${issue}: the saved stash has no verified identity. The tool slot stays held.`); return 1; }
      if (!record.stash.oid) pinStash(git, tag, oid);
      const restoring = { ...record, stash: { ...record.stash, oid, restoring: true } };
      if (!saveSlot(ctx, issue, restoring, record)) return 1;
      record = restoring;
      git(['stash', 'apply', '--index', oid]);
    } catch {
      ctx.out(`#${issue}: restoring saved stash ${record.stash.oid ?? record.stash.tag} did not finish. The tool slot stays held.`);
      return 1;
    }
  }
  if (!saveSlot(ctx, issue, null, record)) {
    ctx.out(`#${issue}: the tool slot changed during verification. Check the current record before returning it.`);
    return 1;
  }
  const summary = record.stash ? `the base ${base} was verified and saved stash ${record.stash.oid} was restored` : `the main checkout is clean and up to date on ${base}`;
  ctx.out(`#${issue}: ${summary}. The tool slot is free.`);
  return 0;
}

/**
 * `huddle steps` lists the steps only the person can do (read-only). `huddle steps <n> --done | --failed --note | --skip --note` closes the current step
 * of Issue n with a comment and its hidden marker, only for the Coach's login, and runs `labels --issue <n>`. The last step done on a list that says `resume`
 * puts the Issue back in play with the code of `huddle pause <n> --off`; a failed step never does (docs/design.md §13 and §24).
 */
async function steps({ args, config, adapter, ctx }) {
  const request = stepsRequest(args);
  if (request.issue === undefined) {
    const { items: pending, returns, stashApprovals } = await readPendingSteps({ config, adapter, ctx });
    rememberSteps(ctx, pending);
    if (request.json) ctx.out(JSON.stringify({ steps: pending, ...(returns.length && { returns }), ...(stashApprovals.length && { stashApprovals }) }, null, 2));
    else if (!pending.length) ctx.out('No steps wait for you.');
    else for (const s of pending) ctx.out(stepLine(s));
    if (!request.json) for (const { issue } of returns) ctx.out(returnPointer(issue, config));
    if (!request.json) for (const { issue } of stashApprovals) ctx.out(`#${issue}: stash consent recorded. Run huddle steps ${issue} --stash to save the changes before work resumes.`);
    return 0;
  }
  if (request.post) return postSteps({ request, config, adapter, ctx });
  if (request.stash) return stashToolSlot({ issue: request.issue, config, adapter, ctx });
  if (request.returnSlot) return returnToolSlot({ issue: request.issue, config, adapter, ctx, confirm: request.confirm });
  const { issue, kind, note } = request;
  if (!same(await adapter.me(), config.ai_manager)) { ctx.out(`huddle steps: only the Coach (${config.ai_manager}) can close a step; nothing changed.`); return 1; }
  const isOpen = (await adapter.listOpenIssues()).some((i) => i.number === issue);
  const record = slotRecord(ctx, true)[issue];
  if (!isOpen && !record) { ctx.out(`#${issue} is not an open Issue; nothing changed.`); return 1; }
  const comments = await adapter.comments(issue);
  const before = readSteps(comments, { manager: config.ai_manager });
  if (!before || before.current === null) { ctx.out(`#${issue} has no steps waiting; nothing changed.`); return 1; }
  const checkoutChoice = markedCheckoutChoice(comments, before);
  const answer = note.toLowerCase();
  if (checkoutChoice) {
    if (!isOpen || !localCheckoutChoice(record, before)) {
      ctx.out(`#${issue}: record the checkout choice from the machine that posted it while the Issue is open.`);
      return 1;
    }
    if (kind !== 'done' || !['commit', 'stash'].includes(answer)) {
      ctx.out(`#${issue}: waiting leaves the checkout choice pending. Record commit or stash only after the person chooses it.`);
      return 1;
    }
    if (answer === 'commit') {
      if (!verifyCleanChoice(ctx, issue)) return 1;
    } else if (newestPause(comments, { manager: config.ai_manager })?.reason !== STASH_PAUSE) {
      await putPause({ issue, off: false, reason: STASH_PAUSE, config, adapter, ctx });
    }
  }
  const current = before.steps[before.current - 1];
  const text = stepCloseBody(kind, { n: current.n, total: before.total, do: current.do, note });
  const closing = !checkoutChoice && record && (!record.stash || record.listId) && !record.checkoutChoiceId && before.current === before.total ? { ...record, closing: true } : null;
  if (closing && !saveSlot(ctx, issue, closing, record)) {
    ctx.out(`#${issue}: the tool slot changed. Check the current test steps before closing one.`);
    return 1;
  }
  await adapter.postComment(issue, text);
  const after = readSteps([...comments, { author: config.ai_manager, body: text, createdAt: '9999' }], { manager: config.ai_manager });
  rememberStartStep(ctx, config, issue, after);
  ctx.out(`#${issue} step ${current.n} of ${before.total} ${kind}.`);
  if (closing && after.finished && saveSlot(ctx, issue, { ...record, returnPending: true, closing: undefined }, closing)) {
    ctx.out(returnPointer(issue, config));
  }
  if (checkoutChoice && answer === 'stash') {
    ctx.out(`#${issue}: stash consent recorded. Run huddle steps ${issue} --stash to save the changes before work resumes.`);
    return 0;
  }
  if (!isOpen) return 0; // a closed Issue has no labels or pause to put back
  if (kind === 'failed') ctx.out(`The Issue is not resumed: it stays as it is. Open /huddle-bug to describe what went wrong («${note}»).`);
  if (resumesWhenDone(after)) { await putPause({ issue, off: true, reason: '', config, adapter, ctx }); return 0; }
  if (after.current !== null) ctx.out(stepLine({ issue, step: after.current, of: after.total, ...pickStep(after.steps[after.current - 1]), waiting: 0 }));
  else if (after.failed) { if (kind !== 'failed') ctx.out('The list is finished with a failed step: the Issue is not resumed. Open /huddle-bug to describe it.'); }
  else ctx.out(`The list is finished and its ending is ${after.then}: the Issue is not resumed.`);
  try { await labels({ args: ['--issue', String(issue)], config, adapter, ctx }); } catch (e) { ctx.err(`huddle: could not run the labels for #${issue}: ${e.message}`); }
  return 0;
}

/** `huddle conflicts [--json]` or `huddle conflicts --apply [--dry-run] [--order <n>,<n>,...]` (Issues #312, #315): { apply, dry, json, order }, or null when the arguments do not fit. */
function conflictsRequest(args) {
  const rest = [...args];
  let order = [];
  const at = rest.indexOf('--order');
  if (at >= 0) {
    const list = rest[at + 1];
    if (list === undefined || !/^\d+(,\d+)*$/.test(list) || rest.indexOf('--order', at + 1) >= 0) return null;
    order = list.split(',').map(Number);
    rest.splice(at, 2);
  }
  const apply = rest.includes('--apply');
  const dry = rest.includes('--dry-run');
  const json = rest.includes('--json');
  if (rest.some((a) => !['--apply', '--dry-run', '--json'].includes(a)) || new Set(rest).size !== rest.length || (dry && !apply) || (apply && json) || (order.length && !apply)) return null;
  return { apply, dry, json, order };
}

/**
 * `huddle conflicts` lists the open Issues that share an allowed file, with the suggested order (read-only, anyone). `--apply [--order <n>,<n>,...]` (the Coach's login only; `--order` is the Coach's order for the Issues named, Issue #315) writes `- #first`
 * into the «Depends on» of each later Issue, never twice and never a circle, then runs the full `labels` once so the board shows `blocked` (Issue #312, docs/design.md §22).
 */
async function conflicts({ args, config, adapter, ctx }) {
  const { apply, dry, json, order } = conflictsRequest(args);
  const rn = renamer(config);
  const issues = (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) }));
  if (!apply) {
    const report = conflictReport(issues);
    if (json) { ctx.out(JSON.stringify(report, null, 2)); return 0; }
    if (!report.rows.length) ctx.out('No planned file conflicts between open Issues.');
    else {
      ctx.out('Planned file conflicts (first / then / the files they share):');
      for (const r of report.rows) ctx.out(`- #${r.first} first, then #${r.then}: ${r.files.join(', ')}${r.settled ? ' (already in «Depends on»)' : ''}`);
      if (report.rows.some((r) => !r.settled)) ctx.out('Settle the order in one step with: huddle conflicts --apply (Coach only; --dry-run shows it first).');
    }
    if (report.rows.length && report.free.length) ctx.out(`No conflict with anyone: ${report.free.map((n) => `#${n}`).join(', ')}`);
    return 0;
  }
  if (!same(await adapter.me(), config.ai_manager)) { ctx.out(`huddle conflicts: only the Coach (${config.ai_manager}) can settle the order; nothing changed.`); return 1; }
  const twice = order.find((n, i) => order.indexOf(n) !== i);
  if (twice !== undefined) { ctx.out(`#${twice} is named twice in --order; nothing changed.`); return 1; }
  const absent = order.find((n) => !issues.some((i) => i.number === n));
  if (absent !== undefined) { ctx.out(`#${absent} is not an open Issue; nothing changed.`); return 1; }
  const { changes, refused } = planApply(issues, { order });
  if (refused.length) {
    for (const r of refused) ctx.out(`#${r.then} cannot wait for #${r.first}: ${r.text}; ${r.breakIt}. Nothing changed.`);
    return 1;
  }
  if (!changes.length) { ctx.out('Nothing to change: every planned conflict already has its order in «Depends on».'); return 0; }
  for (const c of changes) {
    ctx.out(`#${c.issue}: ${dry ? 'would add' : 'added'} ${c.add.map((n) => `- #${n}`).join(', ')} to «Depends on»`);
    if (!dry) await adapter.updateIssue(c.issue, { body: c.body });
  }
  if (!dry) { try { await labels({ args: [], config, adapter, ctx }); } catch (e) { ctx.err(`huddle: could not run the labels: ${e.message}`); } }
  return 0;
}

/** Issue #514: where an interrupted Issue goes on. With uncommitted work, that very folder, and nothing in it is thrown away. */
const continueIn = (r) => {
  // Issue #517: the main checkout also holds the person's own files, which are never committed with the Issue.
  if (r.main) return `continue it in the main checkout (${r.worktree})${r.uncommitted ? `; ${COMMIT_OWN}, never reset, clean, stash or recreate it` : ''}`;
  return r.uncommitted ? `continue it in ${r.worktree}; keep that worktree and commit what is there first (never a secret), never reset, clean, stash or recreate it` : `continue it in .claude/worktrees/${r.branch}`;
};
const COMMIT_OWN = "commit only this Issue's own changes first (its allowed files; never a secret), leave every other file there as it is";

/** `huddle machine [<name>]` (Issue #283): this machine's id and name, or sets the name. Files only. */
function machine({ args, ctx }) {
  const m = args.length ? setMachineName(ctx, args[0].trim()) : machineOf(ctx);
  ctx.out(`Machine: ${m.name}\nId: ${m.id}`);
  return 0;
}

const limitFile = (ctx) => path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).watchOwner), 'limit.json');
/** The number in use on this machine and where it comes from (Issue #569). A fake that does not say the size of the machine gets the lowest number. */
const limitNow = (ctx, saved = ctx.readFile(limitFile(ctx))) => limitState(saved, ctx.hardware?.() ?? {}, anywayNow(ctx));
/** Issue #570: `huddle limit --anyway` has its own file next to the number's. */
const anywayFile = (ctx) => path.join(path.dirname(limitFile(ctx)), 'limit-anyway.json');
const anywayNow = (ctx) => anywayUntil(ctx.readFile(anywayFile(ctx)), nowMs(ctx));

/**
 * Issue #570: what this computer has left now: { freeGb, holds, why?, slow?, ... } (`computerState`), or null when it says nothing. `ctx.statfs`, `ctx.loadAverage` and
 * `ctx.availableMemory` take the place of the real reads. These are used only for a repo that is on this computer, by a ctx that says the size of it (`hardware`),
 * so a fake never reads the machine it runs on. Issue #571: what holds work back (`next`, `queue` and the waits) gives `keeps`: it records per repo that the disk holds, so
 * the work starts again with 6 GB and not at the first look above 5. The others only read that record.
 */
function computerNow(ctx, { keeps = false } = {}) {
  const { cores, memory } = ctx.hardware?.() ?? {};
  const real = Boolean(ctx.hardware) && fs.existsSync(ctx.root);
  const read = (fn, ...args) => { try { return fn(...args); } catch { return null; } };
  const statfs = ctx.statfs ?? (real ? fs.statfsSync : null);
  const load = ctx.loadAverage ?? (real ? loadavg : () => []);
  const available = ctx.availableMemory ?? (real && tellsAvailable({ platform: process.platform, uv: process.versions.uv }) ? () => process.availableMemory() : () => null);
  const stats = statfs ? [ctx.root, ctx.tempRoot].filter(Boolean).map((dir) => read(statfs, dir)) : [];
  const temp = ctx.tempRoot ? smallDisk(stats[1]) : null;
  const file = stats.length ? labelsFiles(mainRootCtx(ctx)).disk : null;
  const held = file !== null && Number.isFinite(readJson(ctx, file)?.at);
  const state = computerState({
    disks: (temp ? stats.slice(0, 1) : stats).map(freeBytes), temp, held,
    load: read(load)?.[0], cores, available: read(available), memory, until: anywayNow(ctx),
  });
  if (keeps && file !== null && state && state.freeGb !== null && state.holds !== held) {
    try { ctx.writeFile(file, state.holds ? JSON.stringify({ at: nowMs(ctx) }) : ''); } catch { /* a full disk: the next look under 5 GB holds all the same */ }
  }
  return state;
}

/**
 * Issue #571: the cap that each tool installed here has of its own, { codex?, claude?, project? }, each { file, cap, below, ... }; null when there is none to say. `raise`: the
 * person has just chosen the number, so a lower cap goes up to it. The `.codex/config.toml` of the project is only read. Only a ctx with `capFiles` has settings files.
 */
function toolCaps(ctx, limit, { raise = false } = {}) {
  const files = ctx.capFiles?.() ?? {};
  const wanted = capWanted(limit);
  const pc = { memory: ctx.hardware?.().memory, claudeVersion: ctx.claudeVersion };
  const caps = {};
  for (const tool of ['codex', 'claude']) {
    if (!files[tool]) continue;
    const c = raise ? raiseCap(tool, files[tool], wanted, { replace: ctx.replaceFile, pc }) : readCap(tool, files[tool], { wanted, pc });
    caps[tool] = { ...c, below: c.cap !== null && c.cap < wanted };
  }
  if (files.codex) {
    const file = path.join(ctx.root, '.codex', 'config.toml');
    const same = (a, b) => { try { return realpathSync(a) === realpathSync(b); } catch { return a === b; } }; // the home folder is not a project
    const { cap } = same(file, files.codex) ? { cap: null } : readCap('codex', file);
    if (cap !== null) caps.project = { file, cap, below: cap < wanted };
  }
  return Object.keys(caps).length ? caps : null;
}
const CAPS_TRIES = 48; // of 250 ms: 12 seconds, more than a lock that was left behind lasts
/**
 * Issue #586: one session at a time reads and raises the caps of the tools, or a lower number could be written over a higher one. The lock is in Huddle's own shared folder, never next to the
 * person's files. Gives the function that lets it go. One of a process that is gone is taken over; when it stays held, or cannot be made, the caps are raised without it: the number was
 * chosen and saved already.
 */
async function holdCaps(ctx) {
  const file = path.join(path.dirname(limitFile(ctx)), 'tool-caps.lock');
  const text = lockText(ctx, { run: randomUUID() });
  try {
    for (let i = 0; i < CAPS_TRIES; i++) {
      if (i) await ctx.sleep(250);
      if (takeLock(ctx, file, text, () => leftBehind(ctx, file))) return () => { try { if (ctx.readFile(file) === text) removeLock(ctx, file); } catch { /* the next run sees that this process is gone */ } };
    }
  } catch { /* this folder cannot be written */ }
  return () => {};
}
const capText = (caps, state) => (caps ? capLines(caps, state).map((l) => `${l.name}: ${l.detail}.`) : []);

/** Issue #572: when this computer was asked for its number, in a file of its own next to the number's, so choosing one and asking never erase each other. */
const askedFile = (ctx) => path.join(path.dirname(limitFile(ctx)), 'limit-asked.json');
const limitAskedAt = (ctx) => { const at = readJson(ctx, askedFile(ctx))?.at; return Number.isFinite(at) ? at : null; };

/**
 * `huddle limit --ask [--json]` (Issue #572): the question for the person when nothing was chosen on this computer (`question`, null when a number was), and it records that it
 * was asked, so no session start asks again. `asked` is the time of the ask before this one, or null: two sessions that start at once do not both ask.
 * An ask that is not on record would come back in every session (Codex's sandbox does not let the command write in the home folder), so `notRecorded` says it and what
 * to do before the person is asked. A full disk is no matter of approval. The question is given in every case.
 */
function askLimit({ ctx, json }) {
  const { limit: number, chosen, recommended, cores, memoryGb } = limitNow(ctx);
  const before = limitAskedAt(ctx);
  const asked = before === null ? null : new Date(before).toISOString();
  const question = chosen ? null : limitQuestion({ recommended, cores, memoryGb, freeGb: computerNow(ctx)?.freeGb });
  let notRecorded = null;
  if (question) {
    try { ctx.replaceFile(askedFile(ctx), `${JSON.stringify({ at: nowMs(ctx) })}\n`); } catch (e) {
      if (before === null) {
        notRecorded = ['ENOSPC', 'EDQUOT'].includes(e?.code)
          ? 'This ask was not recorded, because the disk is full, so a later session may ask again. Ask the person now, only once in this session.'
          : 'This ask was not recorded, because the .huddle folder of the home folder could not be written, so every new session would ask again. Before you ask the person, run this command once more with approval (in Codex, outside the sandbox) and go by that answer. If it is not recorded then either, ask the person all the same, only once in this session.';
      }
    }
  }
  if (json) ctx.out(JSON.stringify({ limit: number, chosen, recommended, asked, question, ...(notRecorded && { notRecorded }) }));
  else if (!question) ctx.out(`Nothing to ask: ${number === null ? 'no limit' : `${number} at once`} was already chosen on this computer.`);
  else ctx.out([question.ask, ...question.options.map((o, i) => `${i + 1}. ${o.label}: ${o.why} (huddle ${o.command})`), `${question.options.length + 1}. Other: tell me what you prefer (huddle limit <n>)`, ...(notRecorded ? [notRecorded] : [])].join('\n'));
  return 0;
}

/**
 * Issue #572, docs/design.md §24: what the start of a Coach, Player or Both session says about the number: the one line for the person (with an almost full disk, a slow
 * computer or a lower cap of the session's own tool in it), how to change it and, once per computer, the question. The managed block has no room for it. Null for a login
 * that is neither, and for a ctx that does not say the size of the computer (a fake). It writes nothing and starts no process.
 */
function limitAtStart({ ctx, state, langName, huddleCmd }) {
  if (!ctx.hardware || !(state.eligible.length || savedRole(ctx)?.role)) return null;
  const { limit: number, chosen, recommended } = limitNow(ctx);
  const c = computerNow(ctx);
  const codex = ctx.tool === 'codex';
  const own = toolCaps({ ...ctx, claudeVersion: undefined }, number)?.[codex ? 'codex' : 'claude'];
  const outside = codex ? ' outside the sandbox (approve it when Codex asks: it writes in the home folder)' : '';
  const upper = (s) => `${s[0].toUpperCase()}${s.slice(1)}`;
  const line = [
    `Huddle: ${reminderText({ limit: number, chosen })}.`,
    `You can ${number === null ? 'set one' : 'change it'} any time just by asking (for example «use ${number === 8 ? 10 : 8} at once»); a high number runs many subagents, which can slow the computer and fill its disk.`,
    ...(own?.below ? [`${TOOL_NAME[codex ? 'codex' : 'claude']} itself allows only ${own.cap} now; choosing a number raises that too.`] : []),
    ...(c?.holds || c?.note ? [`Only ${c.freeGb || 'less than 0.1'} GB of disk is free now${c.holds ? ', so no new Issue or review starts until there is more room' : '; new work starts all the same, as you chose'}.`] : []),
    ...[c?.temp, c?.slow].filter(Boolean).map((text) => `${upper(text.split('. Nothing stops')[0])}.`),
  ].join(' ');
  const selector = codex
    ? '`request_user_input` when the session has it, else `request_user_input_async`, else a numbered list that ends with «Other: tell me what you prefer»'
    : '`AskUserQuestion`, or without it a numbered list that ends with «Other: tell me what you prefer»';
  return [
    `Huddle: say this one line to the person in ${langName ?? 'their language'}, in your first message, unless you already said it in this session: «${line}»`,
    `When they ask for another number in plain words («use 8 at once», «no limit»), run \`${huddleCmd} limit <n>\` (or \`limit none\`) yourself, at once and with no confirmation${outside && `,${outside}`}. Say what its output says changed, then start what the new room lets start. Only above ${2 * recommended} (twice the recommended number) or with no limit, warn once, in one sentence, that the computer may get slow and its disk may fill, and do it all the same.`,
    'When Issues or reviews wait only for room (`room: true` in `next --json`, `waitsForRoom` in `queue --json`), say the number and offer to change it, at that moment. Never say that there are no Issues available then.',
    ...(chosen || limitAskedAt(ctx) !== null ? [] : [`Nobody has chosen the number on this computer yet. As soon as this session works as Coach, Player or Both, start the work first (it goes on with the recommended number and never waits for this answer) and then run \`${huddleCmd} limit --ask --json\`${outside}. When it has \`notRecorded\`, do what it says first; ask the person only once all the same. When its \`asked\` is null, ask its \`question\` once with its options, with ${selector}; when it is a time, another session already asked, so do not. Run the \`command\` of the option they choose, the recommended one too, or \`limit <n>\` for their own number. With no answer, do not ask again.`]),
  ].join('\n');
}

/**
 * `huddle limit [<n> | none | reset] [--json]` (Issue #568), also as `huddle capacity`: how many subagents may work at once on this computer. One file in the shared folder, for all the
 * repos of this machine, and always replaced whole, so a session that reads it while another writes never finds half a file. `huddle limit --anyway` (Issue #570) lets new work
 * start for 24 hours with the disk almost full, and `--anyway off` ends that at once (Issue #571); it changes no number, and no number changes it.
 * A number or `none` also raises the tools' own caps (Issue #571); a cap that could not be raised is said, and the number is saved all the same.
 */
async function limit({ args, ctx, name = 'limit' }) {
  const words = args.filter((a) => a !== '--json');
  if (words.length === 1 && words[0] === '--ask') return askLimit({ ctx, json: words.length < args.length }); // Issue #572
  const request = limitRequest(args);
  if (request === null) {
    ctx.err(`huddle ${name}: «${args.filter((a) => a !== '--json').join(' ')}» is not allowed. ${LIMIT_ALLOWED} Nothing changed.`);
    return 2;
  }
  if (request.action === 'show') {
    const state = limitNow(ctx);
    const caps = toolCaps(ctx, state.limit);
    ctx.out(request.json ? JSON.stringify({ ...state, ...(caps && { caps }) }) : [limitText(state), ...capText(caps, state)].join('\n'));
    return 0;
  }
  const anyway = request.action.startsWith('anyway');
  const saved = request.action === 'anyway' ? anywayRecord(nowMs(ctx)) : anyway ? ANYWAY_OFF : limitRecord(request.limit);
  try { ctx.replaceFile(anyway ? anywayFile(ctx) : limitFile(ctx), saved); } catch (e) { ctx.err(`huddle ${name}: ${notSavedText(e)}`); return 1; }
  const state = anyway ? limitNow(ctx) : limitNow(ctx, saved);
  const warning = anyway ? null : limitWarning(state);
  const raise = request.action === 'set';
  const release = raise ? await holdCaps(ctx) : null;
  let caps;
  try { caps = anyway ? null : toolCaps(ctx, state.limit, { raise }); } finally { release?.(); }
  ctx.out(request.json ? JSON.stringify({ ...state, ...(warning && { warning }), ...(caps && { caps }) }) : [limitText(state), ...(warning ? [warning] : []), ...capText(caps, state)].join('\n'));
  return 0;
}

/** Issue #304: this session works on `issue` now. Best effort: the mark only helps `huddle next` tell an interrupted Issue from one being worked. */
function markMe(ctx, issue) {
  const mark = { session: ctx.session?.id ?? null, tool: ctx.session?.tool ?? 'claude', at: nowMs(ctx) };
  try { markWorker(ctx, labelsFiles(ctx).workers, issue, mark); } catch { /* a lost mark only reads as late */ }
  try { markWorker(ctx, labelsFiles(mainRootCtx(ctx)).builders, issue, mark); } catch { /* Issue #502: a lost record only routes a resume as any other */ }
}

async function take({ args, ctx, ...rest }) {
  const g = await gather(rest, Number(args[0]));
  if (g.taken) {
    ctx.out(`The Coach's request on ${where(g, rest.config)} was already taken (👀) by another session. Nothing to do here.`);
    return 1;
  }
  if (!g.pending.length) {
    // Issue #304: no request, but the Issue may have been interrupted (its worker is gone): this session takes it over and goes on in its worktree.
    if (!ctx.git) return 0;
    let found = null;
    try { found = (await nextPlan({ config: rest.config, adapter: rest.adapter, ctx: { ...ctx, out: () => {} } })).resume.find((r) => r.issue === Number(args[0]) && r.kind === 'interrupted'); } catch { found = null; }
    if (!found) return 0;
    if (!(await mayClaim({ adapter: rest.adapter, ctx, issue: found.issue, login: await rest.adapter.me() }))) return 1;
    await leaveClaim({ adapter: rest.adapter, ctx, issue: found.issue });
    markMe(ctx, found.issue);
    const inMain = `its branch ${found.branch} ${found.uncommitted ? 'has uncommitted changes' : 'has work'} in the main checkout.\nContinue it in the main checkout (${found.worktree}): ${found.uncommitted ? `${COMMIT_OWN}; never reset, clean, stash or recreate it. Then ` : ''}run the tests, finish what the Issue asks and open the PR/MR.`;
    const how = found.main ? inMain : found.uncommitted
      ? `its worktree holds uncommitted changes of branch ${found.branch}.\nContinue it in that same worktree (${found.worktree}): keep it as it is and commit what is there first (never a secret); never reset, clean, stash or recreate it. Then run the tests, finish what the Issue asks and open the PR/MR.`
      : `its branch ${found.branch} has work.\nContinue it in its worktree (.claude/worktrees/${found.branch}): run the tests, finish what the Issue asks and open the PR/MR.`;
    ctx.out(`${found.stepsDone ? `The steps of Issue #${found.issue} are done` : `Issue #${found.issue} was interrupted: its session is gone (the chat was closed or the computer was turned off)`}, and ${how}`);
    return 0;
  }
  if (isResumeRequest(g.pending.at(-1).body)) {
    const it = (await rest.adapter.listOpenIssues()).find((i) => i.number === Number(args[0]));
    if (it && workedAgain({ it, ctx, mark: readWorkers(ctx, labelsFiles(ctx).workers)[it.number] })) {
      ctx.out(`Issue #${it.number} is ${WORKED_AGAIN}. Nothing taken; change nothing in its folder.`);
      return 1;
    }
  }
  if (!(await mayClaim({ adapter: rest.adapter, ctx, issue: Number(args[0]), login: await rest.adapter.me() }))) return 1;
  for (const c of g.pending) await rest.adapter.markTaken(c.on, c.id, { review: c.review });
  await leaveClaim({ adapter: rest.adapter, ctx, issue: Number(args[0]) }); // Issue #283: this machine works on it now
  markMe(ctx, Number(args[0])); // Issue #304
  const newest = g.pending.at(-1);
  ctx.out(`Request from the Coach on ${where(g, rest.config)}: ${newest.url}\nIt is now marked 👀. Follow this prompt as if the Player had pasted it:\n\n${promptOf(newest.body)}`);
  return 0;
}

/** The Issue to look at when none is named: the one the open PR/MR of the current branch resolves (inside an Issue's worktree), or null. */
async function issueOfBranch({ adapter }, ctx) {
  const branch = await ctx.currentBranch?.();
  return branch ? adapter.issueForBranch(branch) : null;
}

async function findPending(rest, ctx, arg, issueComments) {
  const found = [];
  const own = arg ? null : await issueOfBranch(rest, ctx);
  for (const n of arg ? [Number(arg)] : own !== null ? [own] : await myIssues(rest)) {
    const g = await gather(rest, n);
    if (!g.done) issueComments?.set(n, g.issueComments);
    if (g.pending.length) found.push({ n, where: where(g, rest.config), url: g.pending.at(-1).url });
  }
  return found;
}

async function pending({ args, ctx, ...rest }) {
  const found = await findPending(rest, ctx, args[0]);
  ctx.out(found.length ? found.map((f) => `${f.where}: ${f.url}`).join('\n') : 'Nothing pending.');
  return 0;
}

async function wait({ args: all, ctx, ...rest }) {
  // Issue #201, OpenAI Codex: `--codex` starts this wait as a process of its own (the agent's command returns at once), tagged with the Codex
  // session; that process, `--codex-thread <id>`, queues a message into the session when it ends, and an open Codex chat answers it by itself.
  const flag = all.indexOf('--codex-thread');
  const thread = flag >= 0 ? all[flag + 1] : null;
  const args = all.filter((a, i) => a !== '--codex' && (flag < 0 || (i !== flag && i !== flag + 1)));
  if (!allowsRoleAutomation(ctx, 'player') || !(await playerLogin({ ctx, ...rest }))) return roleAutomationError(ctx, 'player');
  if (all.includes('--codex')) {
    if (!ctx.codexThread) { ctx.err('huddle wait --codex: no CODEX_THREAD_ID here, so this is not a command of a Codex session. Run huddle wait without --codex.'); return 1; }
    // Issue #202: Codex's sandbox may run the command with no network; the wait would then fail every round, unseen. Say so instead.
    if (ctx.codexNoNetwork) { ctx.err('huddle wait --codex: this command runs in the Codex sandbox with no network, so the wait could never reach the platform. Run it again with network access: approve it when Codex asks.'); return 1; }
    ctx.startDetached(['wait', ...args, '--codex-thread', ctx.codexThread]);
    ctx.out(`Issue #${args[0]} waits in the background, with no tokens: when the Coach answers, this Codex session gets a message and goes on.`);
    return 0;
  }
  const tell = (message) => { if (thread) { try { ctx.codexQueue?.(thread, message); } catch { /* the session start says it too */ } } };
  const every = Math.max(30, Number(args[1]) || 120) * 1000;
  const issue = Number(args[0]);
  const files = waitFiles(ctx);
  const noted = () => files.some((f) => { try { return ctx.readFile(closedWaitFile(f, issue)) === '1'; } catch { return false; } });
  const stopped = () => {
    if (allowsRoleAutomation(ctx, 'player')) return false;
    for (const file of files) editWaits(ctx, file, (all) => {
      if (all[issue]?.pid !== myPid(ctx)) return false;
      delete all[issue];
      return true;
    });
    return true;
  };
  for (;;) {
    if (stopped()) return 0;
    try {
      const notedBefore = noted();
      const g = await gather(rest, issue);
      if (stopped()) return 0;
      // Issue #281: land or scoped labels closed the Issue while this poll was reading, so its «open» answer is older than the closure: skip this round.
      const older = !g.done && !notedBefore && noted();
      if (!g.done && !older) {
        reconcileWaits(ctx, files, issue, true);
        beatWait(ctx, files[0], issue, every / 1000);
      }
      if (!g.done && !older && g.pending.length) {
        ctx.out(`The Coach left a request on ${where(g, rest.config)}:${g.pending.at(-1).url}\nRun: huddle take ${args[0]} and follow the prompt it prints.`);
        tell(`Huddle: the Coach left a request on Issue #${args[0]} (${g.pending.at(-1).url}). Run $huddle-play ${args[0]} and follow it.${answerIn(ctx, rest.config)}`);
        return 0;
      }
      if (g.done) {
        reconcileWaits(ctx, files, issue, false, true);
        ctx.out(`Issue #${args[0]} is finished (its ${reviewWord(rest.config).one} was merged or the Issue was closed). Nothing more to wait for.`);
        tell(`Huddle: Issue #${args[0]} is finished (its ${reviewWord(rest.config).one} was merged or the Issue was closed). Nothing more to do on it; say so in one line.${answerIn(ctx, rest.config)}`);
        return 0;
      }
    } catch (e) { beatWait(ctx, files[0], issue, every / 1000, String(e?.message ?? e).split('\n')[0].slice(0, 200)); } // offline or the platform busy: it shows in huddle status; try again next round
    await ctx.sleep(every);
  }
}

/** `job` or null: after `ms` milliseconds, or when it fails. The timer never keeps the process alive. */
function within(job, ms) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); timer.unref?.(); });
  return Promise.race([job.catch(() => null), late]).finally(() => clearTimeout(timer));
}

/** The one-line progress summary for the session start, or null (no milestones, offline, too slow). Costs the milestone query only. */
const progressLine = ({ adapter, ctx }) => within(readProgress({ adapter, ctx }).then(({ result }) => summaryLine(result)), ctx.hookProgressMs ?? 20000);


// --- the board repairs itself when a session opens (docs/design.md §22) ----------------------------------------------------------------------

const LABELS_EVERY_MS = 10 * 60 * 1000;

/** The small per-repo files next to the update cache: the session-start labels pass ({ stamp, count }) and the watch's stop mark (`watchStop`, Issue #157). */
export function labelsFiles(ctx) {
  // Issue #211: one tool-neutral folder (~/.huddle), so Claude Code and Codex see the same watch; the old one, next to a tool's update cache, still counts.
  const oldDir = path.dirname(ctx.updateCachePath ?? path.join('.', 'huddle-update.json'));
  const dir = ctx.sharedDir ?? oldDir;
  const id = repoId(ctx.root, ctx.platform ?? process.platform);
  const files = filesFor(dir, id);
  // Issue #185: what the old code wrote under the raw root's id still counts (the «always» mark, the heartbeats). It hashed the path as it came,
  // so the same folder may sit under the drive letter in either case.
  const raw = String(ctx.root ?? '');
  const forms = [raw, raw.replace(/^[a-z]:/, (d) => d.toUpperCase()), raw.replace(/^[A-Z]:/, (d) => d.toLowerCase())];
  const oldIds = [...new Set(forms.map((r) => createHash('sha1').update(r).digest('hex').slice(0, 12)))].filter((x) => x !== id);
  const legacy = [...oldIds.map((x) => filesFor(dir, x)), ...(dir !== oldDir ? [id, ...oldIds].map((x) => filesFor(oldDir, x)) : [])];
  return legacy.length ? { ...files, legacy } : files;
}

/** The primary worktree is first. Read older records too, including live watches launched from another worktree before this change. */
function coachWatchFiles(ctx) {
  const trees = parseWorktrees(ctx.git ? tryGit(ctx, ['worktree', 'list', '--porcelain']) : null);
  const roots = [...trees.map((tree) => tree.path), ctx.root];
  const all = new Map();
  for (const root of new Set(roots)) {
    const files = labelsFiles({ ...ctx, root });
    for (const candidate of [files, ...(files.legacy ?? [])]) {
      if (!all.has(candidate.watchBeat)) all.set(candidate.watchBeat, candidate);
    }
  }
  return [...all.values()];
}

function coachWatchRecords(ctx) {
  const recent = ({ beat }) => Math.max(Number(beat?.at) || 0, Number(beat?.errorAt) || 0);
  return coachWatchFiles(ctx).map((files) => ({
    beat: readJson(ctx, files.watchBeat),
    owner: readJson(ctx, files.watchOwner),
  })).sort((a, b) => recent(b) - recent(a));
}

function readOwner(ctx) { return readJson(ctx, coachWatchFiles(ctx)[0].watchOwner); }
const TOOL_NAME = { claude: 'Claude Code', codex: 'Codex' };
/** The line that refuses a second watch, or null when this session may run it. */
function watchHeldElsewhere(ctx, { takeOver = false } = {}) {
  for (const record of coachWatchRecords(ctx)) {
    const refusal = watchOwnerRefusal(ctx, record, takeOver);
    if (refusal) return refusal;
  }
  return null;
}

const WATCH_REASON = {
  'machine-restarted': 'the machine restarted after it started',
  'process-exited': 'the watch process exited',
  'heartbeat-expired': 'no heartbeat arrived within the watch interval',
  'review-handoff': 'the polling process returned work for review and was not rearmed',
};

function coachWatchProblem(ctx, { owner, beat }) {
  // A review handoff has no process by design, and has an explicit expiry.
  if (Number(owner?.reviewingUntil) > 0) return owner.reviewingUntil <= nowMs(ctx) ? 'review-handoff' : null;
  if (beforeBoot(ctx, Number(owner?.at) || Number(beat?.at))) return 'machine-restarted';
  if (Number.isInteger(owner?.pid) && !pidAlive(ctx, owner.pid)) return 'process-exited';
  const sign = Math.max(Number(owner?.at) || 0, Number(beat?.at) || 0, Number(beat?.errorAt) || 0);
  const interval = Number(owner?.every) || Number(beat?.every) || 120;
  return sign && !fresh({ at: sign, every: interval }, nowMs(ctx)) ? 'heartbeat-expired' : null;
}

function coachWatchRunning(ctx, { owner, beat }) {
  if (!owner || owner.reviewingUntil || coachWatchProblem(ctx, { owner, beat })) return false;
  return Boolean(Number(beat?.at) || Number(beat?.errorAt) || (owner.run && Number(owner.at)));
}

function watchOwnerRefusal(ctx, { owner, beat }, takeOver) {
  const me = ctx.session?.id ?? null;
  if (!owner?.session || owner.session === me) return null;
  const ownerRole = savedRole(ctx, { tool: owner.tool, id: owner.session })?.role;
  if (ownerRole && !hasRole(ownerRole, 'coach')) return null;
  const now = nowMs(ctx);
  const running = coachWatchRunning(ctx, { owner, beat });
  // Issue #222: the loop ended to let its session review (reviewingUntil set): only then may the person take the watch over.
  const reviewing = Number(owner.reviewingUntil) > now;
  // Issue #304: an owner that cannot be there any more holds nothing: its loop's process is gone (a closed chat), or the machine started after its claim
  // (a restart ends the session that was reviewing too). Taken over with no question and no --take-over.
  const since = Number(owner.reviewingSince) || Number(owner.at) || (beat && Number(beat.at)) || 0;
  if (beforeBoot(ctx, since)) return null;
  if (deliveryFailed(beat)) return null; // Issue #438: its last delivery failed (its chat is gone): nobody is woken by it, so it holds nothing
  const tool = TOOL_NAME[owner.tool] ?? owner.tool;
  if (running) {
    const check = beat?.at ? `last check ${ago(now - beat.at)}` : 'waiting for its first check';
    return `The watch already runs in ${tool} (another session), ${check}: this session does not start a second one.`;
  }
  if (!reviewing || takeOver) return null;
  const took = Array.isArray(owner.took) && owner.took.length ? owner.took.join(', ') : 'what waited';
  const when = Number(owner.reviewingSince) ? ago(now - owner.reviewingSince) : 'a while ago';
  return `Another session (${tool}) took ${took} to review ${when} and has not checked since. If it is stuck, take over with --take-over (ask the person first).`;
}

/**
 * One folder, one id (Issue #185): the hash of the real path (symlinks and 8.3 short names resolved), forward slashes, no trailing slash,
 * lower-cased where the disks are case-insensitive by default (Windows, macOS). VS Code and a terminal can give d:\x or D:\x for one folder.
 */
export function repoId(root, platform = process.platform) {
  let p = String(root ?? '');
  try { p = realpathSync.native(p); } catch { /* not on this disk (tests, a gone folder): the text as it came */ }
  p = p.replace(/\\/g, '/').replace(/\/+$/, '');
  if (platform === 'win32' || platform === 'darwin') p = p.toLowerCase();
  return createHash('sha1').update(p).digest('hex').slice(0, 12);
}

function filesFor(dir, id) {
  return { stamp: path.join(dir, `huddle-labels-${id}.stamp`), count: path.join(dir, `huddle-labels-${id}.count`), watchStop: path.join(dir, `huddle-watch-${id}.stop`), watchAlways: path.join(dir, `huddle-watch-${id}.always`), watchBeat: path.join(dir, `huddle-watch-${id}.beat`), waitBeats: path.join(dir, `huddle-waits-${id}.beat`), watchOwner: path.join(dir, `huddle-watch-${id}.owner`), codexNoted: path.join(dir, `huddle-codex-${id}.noted`), usagePushed: path.join(dir, `huddle-usage-${id}.pushed`), playerOwner: path.join(dir, `huddle-player-${id}.owner`), playerBeat: path.join(dir, `huddle-player-${id}.beat`), playerLock: path.join(dir, `huddle-player-${id}.lock`), elsewhere: path.join(dir, `huddle-elsewhere-${id}.json`), workers: path.join(dir, `huddle-workers-${id}.json`), stalled: path.join(dir, `huddle-stalled-${id}.json`), asked: path.join(dir, `huddle-asked-${id}.json`), steps: path.join(dir, `huddle-steps-${id}.json`), toolSlot: path.join(dir, `huddle-toolslot-${id}.json`), builders: path.join(dir, `huddle-builders-${id}.json`), harnessWaits: path.join(dir, `huddle-harness-waits-${id}.json`), disk: path.join(dir, `huddle-disk-${id}.json`) };
}

/** The «corrected N label(s)» line the last pass left, or null; reading it clears it, so it shows once. Never throws. */
function takeCorrected(ctx) {
  try {
    const { count } = labelsFiles(ctx);
    const text = ctx.readFile(count);
    if (text === null || text === undefined) return null;
    const n = Number(text);
    if (n > 0) ctx.writeFile(count, '0');
    return n > 0 ? `Huddle corrected ${n} label(s): something changed outside a session.` : null;
  } catch {
    return null;
  }
}

/**
 * Starts the labels pass in the background, at most once every 10 minutes per repo and machine. Only a session using Coach or Both with the Coach
 * login can assign. Offline or not logged in: nothing starts and nothing is written. Never throws.
 */
async function startLabelsPass({ config, login, ctx, choice }) {
  try {
    if (config.labels_on_start === false || !ctx.startLabels) return;
    const { stamp } = labelsFiles(ctx);
    const now = ctx.now().getTime();
    const age = now - Number(ctx.readFile(stamp));
    if (age >= 0 && age < LABELS_EVERY_MS) return;
    const me = await within(login, ctx.hookLabelsMs ?? 3000);
    if (me === null) return; // offline, not logged in, or too slow
    ctx.writeFile(stamp, String(now));
    ctx.startLabels(hasRole(await choice, 'coach') && same(me, config.ai_manager) ? ['labels'] : ['labels', '--no-assign']);
  } catch { /* a board left for the next session is no reason to break this one */ }
}

// The steps reminder is shared by worktrees. Separate files let sessions update different Issues independently.
function startStepFile(ctx, config, issue) {
  const project = `${config.platform}|${config.host ?? ''}|${String(config.project).toLowerCase()}`;
  const id = createHash('sha1').update(project).digest('hex').slice(0, 12);
  return path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).steps), `huddle-step-at-start-${id}-${issue}.json`);
}

function startStep(list) {
  const step = list?.steps[list.current - 1];
  if (!step || checkStep(step).length) return null;
  return { action: step.do.trim().replace(/\s+/g, ' '), at: list.at };
}

function rememberStartStep(ctx, config, issue, list) {
  try {
    const file = startStepFile(ctx, config, issue);
    const step = startStep(list);
    const old = readJson(ctx, file);
    if (step?.at === old?.at && step?.action === old?.action) return;
    if (!step && ctx.removeFile) ctx.removeFile(file);
    else ctx.writeFile(file, JSON.stringify(step));
  } catch { /* the next start can still use the Issue's comments if it reads them */ }
}

function stepsAtStart(ctx, config, open, issueComments) {
  const items = [];
  for (const i of open.filter((i) => i.assignees.some((a) => same(a, config.ai_manager)))) {
    const step = issueComments.has(i.number)
      ? startStep(readSteps(issueComments.get(i.number), { manager: config.ai_manager }))
      : readJson(ctx, startStepFile(ctx, config, i.number));
    if (typeof step?.action === 'string' && step.action.trim() && typeof step.at === 'string') items.push({ ...step, issue: i.number });
  }
  if (!items.length) return null;
  const [first] = orderSteps(items, open);
  const count = items.length === 1 ? '1 step waits for you' : `${items.length} steps wait for you, the first`;
  const action = first.action.replace(/\s+/g, ' ').trim();
  const end = /[.!?]$/.test(action) ? '' : '.';
  const pending = `Huddle: ${count} on #${first.issue}`;
  return {
    visible: `${pending}: ${action}${end} Run /huddle-steps.`,
    context: `${pending}. Run /huddle-steps.`,
  };
}

/** The Coach's start line (Issue #138, design §19) and any current steps (Issue #345). The hook only informs. */
async function managerStart(rest, { ctx, isManager, pending, issueComments }) {
  try {
    if (!(await isManager())) return null;
    const open = await rest.adapter.listOpenIssues();
    const [waiting] = await Promise.all([waitingItems(rest, open).catch(() => []), pending]);
    const steps = stepsAtStart(ctx, rest.config, open, issueComments);
    // Issue #440: what waits for the person's answer (a decision or a step) is asked in the same turn; the line then does not «only inform».
    const askLine = (decision) => `Ask each waiting decision and each pending step in this same turn, whatever the first request is (also one that turns the watch off): read \`huddle queue --json\`, ask with the context and the options of the shared question rule (\`/huddle-pending\`), and record each ask with \`huddle asked <n>\`. Do not answer a product decision for the person.${decision ? ' A turn that ends while a decision waits ends with «Pending decisions: #n, #m».' : ''}`;
    if (!waiting.length) return steps ? { visible: steps.visible, context: `${steps.context}\nTell the Coach in their language.\n${askLine(false)}` } : null;
    const { one, mark } = reviewWord(rest.config);
    const nums = (list, key) => list.map((w) => `${key === 'pr' ? mark : '#'}${w[key]}`).join(', ');
    const part = (kind, single, plural, key = 'issue') => {
      const list = waiting.filter((w) => w.waits === kind);
      return list.length ? `${list.length === 1 ? single : plural} ${nums(list, key)}` : null;
    };
    const parts = [
      part('review', `a ${one} to review`, `${one}s to review`, 'pr'),
      part('decision', 'a decision on', 'decisions on'),
      part('triage', 'a bug report to triage', 'bug reports to triage'),
    ].filter(Boolean);
    const answers = Boolean(steps) || waiting.some((w) => w.waits === 'decision');
    const n = waiting.length;
    const what = `Huddle: ${n} thing${n === 1 ? ' waits' : 's wait'} for the Coach: ${parts.join('; ')}.`;
    return {
      visible: [`${what} Type /huddle-review <${one.toLowerCase()}>, or /huddle-watch to let this session check by itself.`, steps?.visible].filter(Boolean).join(' '),
      context: `${[what, steps?.context].filter(Boolean).join(' ')}
Before anything else, tell the Coach this in their language. Review, merge or triage nothing until they ask${answers ? '.' : ': this line only informs.'}${answers ? `
${askLine(waiting.some((w) => w.waits === 'decision'))}` : ''}`,
    };
  } catch {
    return null; // offline or the platform busy: the start stays as it was
  }
}

// --- language (Issue #209) --------------------------------------------------------------------------------------------------------------------

const LANGUAGE_FROM = {
  personal: 'your own choice: huddle language',
  claude: 'your Claude Code setting: language in ~/.claude/settings.json',
  team: "the team's language, from huddle.json",
  machine: "this machine's language",
};
const readJsonAt = (ctx, file) => { if (!file) return null; try { return JSON.parse(ctx.readFile(file) ?? "null"); } catch { return null; } };
const filled = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Issue #221: «Spanish» for `es`; a value that is not a language code (Claude Code's `spanish`) is kept as it is. */
function languageName(code) {
  try { const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code); return name && name.toLowerCase() !== String(code).toLowerCase() ? name : code; } catch { return code; }
}
/** Issue #221: the end of every message Huddle queues into a Codex chat, so its English never switches the chat's language. */
function answerIn(ctx, config) {
  let lang = null;
  try { lang = resolveLanguage(ctx, config); } catch { lang = null; }
  return lang ? ` Answer the person in ${languageName(lang.language)}.` : '';
}

/** The language to chat in, first that is set: the person's (`huddle language`, then Claude Code's `language`), the team's, the machine's. */
export function resolveLanguage(ctx, config = {}) {
  const tries = [
    ['personal', filled(readJsonAt(ctx, ctx.languageFile)?.language)],
    ['claude', filled(readJsonAt(ctx, ctx.claudeSettingsPath)?.language)],
    ['team', filled(config?.language)],
    ['machine', filled(ctx.locale)],
  ];
  const hit = tries.find(([, v]) => v);
  return hit ? { language: hit[1], source: hit[0] } : null;
}

async function language({ args, ctx, config }) {
  if (args[0] === '--clear') {
    ctx.writeFile(ctx.languageFile, '{}\n');
    const now = resolveLanguage(ctx, config);
    ctx.out(`Your own language is cleared.${now ? ` Huddle now chats in ${now.language} (${LANGUAGE_FROM[now.source]}).` : ''}`);
    return 0;
  }
  if (args[0]) {
    ctx.writeFile(ctx.languageFile, `${JSON.stringify({ language: args[0] })}\n`);
    ctx.out(`Huddle chats with you in ${args[0]}, in Claude Code and in Codex, on this machine. New sessions take it.`);
    return 0;
  }
  const now = resolveLanguage(ctx, config);
  ctx.out(now ? `Huddle chats with you in ${now.language} (${LANGUAGE_FROM[now.source]}). Change yours with: huddle language <language>` : 'No language is set: Huddle follows the language you write in. Set yours with: huddle language <language>');
  return 0;
}

const ROLES = ['coach', 'player', 'both'];
const roleName = (role) => role[0].toUpperCase() + role.slice(1);
const hasRole = (choice, role) => choice === role || choice === 'both';

function roleFile(ctx, session = ctx.session) {
  const { tool, id } = session ?? {};
  if (!id) return null;
  const key = createHash('sha256').update(JSON.stringify([tool, id])).digest('hex');
  return path.join(ctx.sharedDir ?? path.dirname(labelsFiles(ctx).watchOwner), `huddle-role-${key}.json`);
}

function savedRole(ctx, session) {
  const file = roleFile(ctx, session);
  return file ? readJson(ctx, file) : null;
}

function allowsRoleAutomation(ctx, needed) {
  // A CLI service outside an agent session still runs under its existing login rules.
  return !ctx.session?.id || hasRole(savedRole(ctx)?.role, needed);
}

async function playerLogin({ ctx, config, adapter }) {
  if (!ctx.session?.id) return true;
  const login = await adapter.me();
  return config.assignees.some((assignee) => same(assignee, login));
}

function roleAutomationError(ctx, needed) {
  ctx.err(`The Huddle session role does not allow ${roleName(needed)} automation.`);
  return 1;
}

function roleState(ctx, config, login) {
  const saved = savedRole(ctx);
  const eligible = [];
  if (login && same(login, config.ai_manager)) eligible.push('coach');
  if (login && config.assignees.some((a) => same(login, a))) eligible.push('player');
  if (eligible.length === 2) eligible.push('both');
  return { role: eligible.includes(saved?.role) ? saved.role : null, eligible, asked: Boolean(saved?.asked) };
}

async function role({ args, config, adapter, ctx }) {
  const state = roleState(ctx, config, await adapter.me());
  const [arg] = args;
  if (arg === '--asked' || ROLES.includes(arg)) {
    if (arg !== '--asked' && !state.eligible.includes(arg)) {
      ctx.err(`The current login is not eligible for the ${roleName(arg)} role.`);
      return 1;
    }
    const file = roleFile(ctx);
    if (!file) {
      ctx.err('This client did not supply a session ID. Keep the role choice in this conversation.');
      return 1;
    }
    if (arg !== '--asked' || !state.role) {
      ctx.writeFile(file, JSON.stringify(arg === '--asked' ? { asked: true } : { role: arg }));
    }
    return 0;
  }
  if (arg === '--json') ctx.out(JSON.stringify(state));
  else ctx.out(state.role ? `Huddle session role: ${roleName(state.role)}.` : 'This session has no Huddle role yet.');
  return 0;
}

function roleAtStart(state, always, huddleCmd, tool) {
  if (state.role || !state.eligible.length) return null;
  const options = state.eligible.map(roleName).join(', ');
  const ask = tool === 'codex'
    ? 'Use request_user_input if available, otherwise request_user_input_async when supported. Use a short numbered list only when neither selector is available. If the selector is asynchronous, follow the managed pending-question rule and wait for the reply.'
    : 'Use AskUserQuestion if available, otherwise a short numbered list.';
  const needed = always && state.eligible.includes('coach')
    ? 'The Coach watch is configured for always, so Huddle has work that needs a role. On a neutral request do that request independently.'
    : 'Proceed with non-Huddle requests without asking about a role.';
  const record = `Record a valid explicit role with \`${huddleCmd} role <coach|player|both>\`; then run \`${huddleCmd} hook\` again to read startup guidance for the chosen role.`;
  if (state.asked) return `Huddle: the session role was already asked. Wait for an explicit choice or role-specific request before role-specific work. ${record}`;
  return `Huddle: this session has no role. Eligible choices: ${options}. ${needed}
Use an explicit choice or an unambiguous role-specific request from the person without asking. Huddle notices and watch wake messages are not choices.
When a role is needed and the person has not chosen one, ask once in their language. First record the ask with \`${huddleCmd} role --asked\`. ${ask} Offer only eligible roles, with an option to defer if there is just one eligible role. While waiting, do not start either workflow, including the Coach watch. ${record}`;
}

async function hook({ ctx, ...rest }) {
  // Finished worktrees (docs/design.md §16) are removed by a process of its own, first of all: it must never delay this hook or be lost to its timeout.
  if (rest.config.clean_worktrees !== false) { try { ctx.startClean?.(); } catch { /* a worktree left for the next session is no reason to break this one */ } }
  // The line of the last pass is read before this one starts; the pass itself runs on its own and never delays the hook.
  const corrected = takeCorrected(ctx);
  try { clearDeadWaits(ctx); } catch { /* a marker left for the next session is no reason to break this one (Issue #304) */ }
  // Issue #179: an old branch has no Huddle block in CLAUDE.md either, so the session would work without the team's rules: say where they are.
  const hasBlock = (t) => /<!-- huddle:start/.test(String(t ?? ''));
  let gap = null;
  try {
    if (!hasBlock(ctx.readFile(path.join(ctx.root, 'CLAUDE.md'))) && ctx.fileFallback) {
      const there = ctx.fileFallback('CLAUDE.md');
      if (there && hasBlock(there.text)) {
        gap = {
          visible: `Huddle: This branch has no Huddle block in CLAUDE.md; the team's rules are on ${there.ref} (git merge ${there.ref}).`,
          context: `Huddle: this branch has no Huddle block in CLAUDE.md. Before anything else, read the team's rules with \`git show ${there.ref}:CLAUDE.md\` and follow its Huddle block in this session; say so in one line.`,
        };
      }
    }
  } catch { gap = null; }
  // All startup reads share the login where possible and fail independently.
  const login = Promise.resolve().then(() => rest.adapter.me()).catch(() => null);
  const state = login.then((me) => roleState(ctx, rest.config, me));
  const choice = state.then(({ role }) => role);
  const isManager = async () => same(await login, rest.config.ai_manager);
  // A Player can keep a Coach login without starting Coach automation.
  const showCoach = async () => (await choice) !== 'player' && await isManager();
  const issueComments = new Map();
  const pending = findPending(rest, ctx, undefined, issueComments).catch(() => []);
  const [found, progress, notice, waits, sessionRole] = await Promise.all([
    pending, progressLine({ adapter: rest.adapter, ctx }), sessionNotice(ctx, isManager).catch(() => null),
    managerStart(rest, { ctx, isManager: showCoach, pending, issueComments }), state,
    startLabelsPass({ ...rest, ctx, login, choice }),
  ]);
  // The machine's standing order applies only after choosing a Coach role in this session.
  let alwaysConfigured = false;
  try { alwaysConfigured = readAlways(ctx); } catch { /* unreadable settings do not start a watch */ }
  const always = alwaysConfigured && hasRole(sessionRole.role, 'coach');
  let held = null;
  try { held = always ? watchHeldElsewhere(ctx) : null; } catch { held = null; }
  const startIt = ctx.tool === 'codex'
    ? 'Huddle: the Coach keeps the watch on in this repo (/huddle-watch always): their standing order to review and merge. Before anything else, start the watch as /huddle-watch does in OpenAI Codex (the check now, then the background wait with queue --wait <seconds> --codex, which returns at once; this chat gets a message when something waits), and say so in one line, in their language.'
    : 'Huddle: the Coach keeps the watch on in this repo (/huddle-watch always): their standing order to review and merge. Before anything else, start the watch exactly as /huddle-watch does (the check now, then the background wait), and say so in one line, in their language.';
  const huddleCmd = `node "${String(ctx.pluginRoot ?? '').replace(/\\/g, '/').replace(/\/+$/, '')}/bin/huddle"`; // Issue #221: no doubled slash
  const ensure = ctx.tool === 'codex'
    ? `On every subsequent turn and watch wake in this Coach or Both session, check the standing order by running \`${huddleCmd} queue --wait --codex --ensure\` before doing the work. The check is safe to repeat, leaves a live watch alone, and never takes a review lease or starts after the Coach turns always off.`
    : null;
  const manager = !always ? waits : held ? {
    visible: [waits?.visible, `Huddle: ${held}`].filter(Boolean).join('\n'),
    context: ensure,
  } : {
    visible: [waits?.visible, 'Huddle: the watch starts now, as you asked (/huddle-watch always). /huddle-watch off stops it.'].filter(Boolean).join('\n'),
    context: [startIt, ensure].filter(Boolean).join(' '),
  };
  // Issue #230: the person's token summary goes to the huddle-usage branch at most once an hour, in a process of its own.
  try {
    // Review of PR #245: keyed by the project, not the folder, so every worktree of the repo shares the one hourly mark.
    const who = `${rest.config.platform}|${rest.config.host ?? ''}|${String(rest.config.project ?? '').toLowerCase()}`;
    const mark = path.join(path.dirname(labelsFiles(ctx).watchOwner), `huddle-usage-${createHash('sha1').update(who).digest('hex').slice(0, 12)}.pushed`);
    // Atomic across processes (second review of PR #245): reserveWindow takes a lock file; without it (tests), a plain read and write.
    const reserve = ctx.reserveWindow ?? ((file, now, ms) => { const last = Number(ctx.readFile(file)) || 0; if (now - last < ms) return false; ctx.writeFile(file, String(now)); return true; });
    if (ctx.startDetached && reserve(mark, nowMs(ctx), 60 * 60 * 1000)) ctx.startDetached(['usage', '--push']);
  } catch { /* the next session start tries again */ }
  // Issue #215: in Claude Code, once per repo, say that the Codex on this machine has no Huddle yet.
  let codexMissing = null;
  if (ctx.tool !== 'codex') {
    try {
      const noted = labelsFiles(ctx).codexNoted;
      const c = ctx.readFile(noted) === '1' ? null : codexInstallLine(ctx);
      if (c?.mark === '⚠') { codexMissing = `Huddle: ${c.detail}.`; ctx.writeFile(noted, '1'); }
    } catch { codexMissing = null; }
  }
  const line = [gap?.visible, manager?.visible, progress, notice?.visible, corrected, codexMissing].filter(Boolean).join('\n') || null;
  // Issue #199: Codex skills get no ${CLAUDE_PLUGIN_ROOT} placeholder, so in Codex the hook always says where the command is.
  const codexLine = ctx.tool === 'codex' ? `Huddle (OpenAI Codex): the huddle command is ${huddleCmd}. Where a Huddle skill writes node "\${CLAUDE_PLUGIN_ROOT}/bin/huddle", run that instead.` : null;
  // Issue #209: the session knows the person's language from the first message, even when they type only a command.
  let lang = null;
  try { lang = resolveLanguage(ctx, rest.config); } catch { lang = null; }
  const langName = lang ? languageName(lang.language) : null;
  const langLine = lang ? `Huddle: write every chat message to this person in ${langName} (${langName === lang.language ? '' : `${lang.language}; `}${LANGUAGE_FROM[lang.source]}), from the first message. Messages from Huddle itself (they start with «Huddle») and slash commands are not the person's words: they never change the language; only the person's own words in another language do. Everything written to the repo stays in English.` : null;
  const roleLine = ctx.session?.id ? roleAtStart(sessionRole, alwaysConfigured, huddleCmd, ctx.tool) : null;
  let limitLine = null; // Issue #572
  try { limitLine = limitAtStart({ ctx, state: sessionRole, langName, huddleCmd }); } catch { /* no reminder is no reason to break a session start */ }
  const codex = [langLine, codexLine, roleLine, limitLine].filter(Boolean).join('\n') || null;
  if (!found.length || sessionRole.role === 'coach') {
    const extra = [codex, gap?.context, manager?.context, notice?.context].filter(Boolean).join('\n');
    if (!line && codex) { ctx.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: extra } })); return 0; }
    if (line) ctx.out(JSON.stringify({ systemMessage: line, ...(extra && { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: extra } }) }));
    return 0;
  }
  const context = [
    roleLine,
    'Huddle: the Coach left requests that no session has done yet:',
    ...found.map((f) => `- ${f.where}: ${f.url}`),
    `After the Player role is chosen, tell the person in their language, for example: «There is a comment from the Coach on ${reviewWord(rest.config).one} ${reviewWord(rest.config).mark}N (Issue #M) that we have not done yet. Do you want me to continue?».`,
    'The start line may be minutes old: before you ask, run `huddle pending <issue>` again. If it says «Nothing pending.», say in one line that another session took it and go on with their own request; do not ask.',
    'Only if they say yes: run `huddle take <issue>` and follow the prompt it prints. If they pasted that prompt themselves, also run `huddle take <issue>` first so it is marked.',
    langLine,
    codexLine,
    limitLine,
    gap?.context,
    manager?.context,
    notice?.context,
  ].filter(Boolean).join('\n');
  // `systemMessage` is what the Player sees; `additionalContext` reaches only Claude, who speaks after the Player types.
  const pendingLine = `Huddle: the Coach left ${found.length} request${found.length === 1 ? '' : 's'} not done yet (${found.map((f) => f.where).join('; ')}). Say hello and Claude will ask to continue.`;
  const visible = line ? `${pendingLine}\n${line}` : pendingLine;
  ctx.out(JSON.stringify({ systemMessage: visible, hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
  return 0;
}

// --- a huddle.json written by a newer Huddle (Issue #325, docs/design.md §20) ---------------------------------------------------------------

/** The one line a command says on stderr when huddle.json is newer than this session's Huddle: what it ignores and the one action. */
const newerLine = (n) => `huddle.json was written by Huddle ${n.setupVersion} and this session runs ${n.installed}: it ignores ${n.keys.join(', ')}. Reload the plugin (/reload-plugins, or open a new session) to use the new version.`;

/** loadConfig with this session's version, so a newer file degrades into a warning. `say` false keeps it silent (the doctor and the hook say it their own way). */
const loadConfigOf = (ctx, say = true) => loadConfig(ctx.root, ctx.readFile, ctx.configFallback, { installed: installedVersion(ctx), warn: say ? (n) => ctx.err(newerLine(n)) : undefined });

// --- notice -----------------------------------------------------------------------------------------------------------------------------

const noticeRequest = (args) => (args.length === 0 || (args.length === 1 && args[0] === '--json') ? { json: args.length === 1 } : null);

/** `huddle notice [--json]` (docs/design.md §20): the update notice for a skill to say. Read-only, no login; always exit 0. */
async function notice({ args, ctx }) {
  // Whether the person is the Coach needs the config and a login; without either, they are a Player.
  const isManager = async () => {
    const config = loadConfigOf(ctx, false);
    return same(await (await ctx.createPlatform(config)).me(), config.ai_manager);
  };
  const r = await skillNotice(ctx, isManager);
  const corrected = takeCorrected(ctx);
  if (noticeRequest(args).json) ctx.out(JSON.stringify(corrected ? { ...r, corrected } : r));
  else {
    if (r.show) ctx.out(r.text);
    if (corrected) ctx.out(corrected);
  }
  return 0;
}

// --- doctor ---------------------------------------------------------------------------------------------------------------------------

// The same ids as docs/pdf/src/first-day.section.html.
const INSTALL = {
  gh: { win32: 'winget install --id GitHub.cli', darwin: 'brew install gh', page: 'https://github.com/cli/cli#installation' },
  glab: { win32: 'winget install --id GLab.GLab', darwin: 'brew install glab', page: 'https://gitlab.com/gitlab-org/cli#installation' },
};
const RELOAD_PATH = "$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')";
const AUTH_FAILURE = /auth login|not logged in|authenticat|unauthori[sz]ed|\b401\b|no token|bad credentials/i;

/** The detail of the ✖ login line: «not installed» (the runner's error has code ENOENT), «not logged in», or any other failure as it was. */
function loginFailure(e, cli, config, os) {
  if (e?.code === 'ENOENT') {
    const install = INSTALL[cli][os] ?? INSTALL[cli].page;
    const windows = os === 'win32' ? `. After installing, open a new terminal, or reload the PATH in PowerShell: ${RELOAD_PATH}` : '';
    return `${cli} is not installed or not on the PATH of this terminal. Install it: ${install}${windows}`;
  }
  const first = String(e?.message).split('\n')[0];
  if (AUTH_FAILURE.test(String(e?.message))) return `${cli} is not logged in. Log in: ${cli} auth login${config.host ? ` --hostname ${config.host}` : ''}`;
  return `${cli} is not usable: ${first}`;
}

/** The doctor's `setup` line (§17): where this repo stands against the installed Huddle. Reads files only; no line when the repo cannot be read. */
function setupLine(ctx, report, newer = null) {
  let s;
  try { s = ctx.setupStatus?.(ctx.root); } catch { s = null; }
  // Issue #325: a repo set up for a newer Huddle than this session runs is fixed by reloading the plugin, not by updating the repo.
  if (s?.state === 'newer' || newer) {
    report('⚠', 'setup', `this session runs ${s?.installed ?? newer.installed} but the repo is set up for ${s?.setupVersion ?? newer.setupVersion}: reload the plugin (/reload-plugins, or open a new session)`);
    return;
  }
  if (!s) return;
  const was = s.setupVersion ? s.setupVersion : 'an older version';
  if (s.state === 'current') report('✔', 'setup', `set up for ${s.setupVersion} (up to date)`);
  else if (s.state === 'version-only') report('✔', 'setup', `set up for ${was}, Huddle is ${s.installed}; nothing to refresh (the next /huddle-update only writes the version)`);
  else if (s.setupVersion === s.installed) {
    // Equal versions: a question cannot be pending (it must be newer than setup_version), so the reason is files that differ from what this Huddle writes.
    const why = s.changed?.length ? `these files differ from what this Huddle writes: ${s.changed.join(', ')}; run /huddle-update to refresh them` : s.pending?.length ? `a question is pending (${s.pending.join(', ')}): run /huddle-update to answer it` : 'run /huddle-update';
    report('⚠', 'setup', `the version is the same (${s.installed}), but ${why}`);
  } else report('⚠', 'setup', `set up for ${was}, Huddle is ${s.installed}: run /huddle-update`);
}

const CODEX_MISSING = 'Codex is on this machine but Huddle is not installed in it: in this repo run codex plugin marketplace upgrade huddle (trust the project when Codex asks), then trust the hook once in terminal Codex (docs/team-guide.md, «A mixed team»)';
/** Issue #215: whether Huddle is installed in the Codex of this machine, as a doctor line, or null when there is no Codex. */
function codexInstallLine(ctx) {
  let state = null;
  try { state = ctx.codexState?.() ?? null; } catch { state = null; }
  if (!state?.codex) return null;
  return state.installed ? { mark: '✔', detail: 'Huddle is installed in Codex too' } : { mark: '⚠', detail: CODEX_MISSING };
}

/** Issue #586: the `.codex/config.toml` of this project, for hookTrust, or null when there is none. In the home folder it is the person's own file `own`. */
function projectCodex(ctx, own) {
  const file = path.join(ctx.root, '.codex', 'config.toml');
  if (!fs.existsSync(file) || normalizePath(realPath(file)) === normalizePath(realPath(own))) return null;
  return { ...settingsText(file), roots: [ctx.root, mainWorktree(ctx)?.path].filter(Boolean), same: (a, b) => normalizePath(realPath(a)) === normalizePath(realPath(b)) };
}
const realPath = (p) => { try { return realpathSync.native(p); } catch { return p; } };

/**
 * Issue #579: whether the person trusted Huddle's startup hook in Codex, as a doctor line for a computer with Huddle in Codex and for a session of Codex, or null. Codex skips an
 * untrusted hook without a word, so Huddle would look installed and never start. Huddle only reads and explains that trust: it never writes it.
 */
function codexHookLine(ctx) {
  let state = null;
  try { state = ctx.codexState?.() ?? null; } catch { /* no Codex that Huddle can see */ }
  if (!(state?.codex ? state.installed : ctx.tool === 'codex')) return null;
  const bin = String(state?.codex ?? '');
  const codex = /[\\/]extensions[\\/]/.test(bin) ? `${(ctx.platform ?? process.platform) === 'win32' ? '& ' : ''}"${bin}"` : 'codex'; // the VS Code extension puts no command on the PATH
  const how = (what) => `Open a terminal in this project and run ${codex} --no-daemon. If it says «Hooks need review», choose Review hooks; if not, type /hooks. Go to SessionStart and press Enter. Go to the hook whose Source is «Plugin - huddle@huddle» and press ${what}. Then press Esc until the list closes, type /exit and open a new Codex chat.`;
  const trust = how('t (the last line of that screen shows the key: «t trust»)');
  const line = (mark, detail) => ({ mark, detail });
  const file = ctx.capFiles?.().codex;
  const config = file ? settingsText(file) : { why: 'its folder was not found' };
  const { state: is, why, what, key, inProject } = config.why ? { state: 'unknown', why: `config.toml of Codex: ${config.why}` } : hookTrust(path.dirname(file), config.text, projectCodex(ctx, file));
  if (is === 'trusted') return line('✔', "Huddle's startup hook is trusted in Codex, for the Huddle installed now. After an update of Huddle, Codex asks for it again");
  if (is === 'untrusted') return line('⚠', `Codex does not start Huddle yet: you must trust Huddle's startup hook once, and until then Codex skips it without telling you. ${trust}`);
  if (is === 'changed') return line('⚠', `the trust that Codex has for Huddle's startup hook does not match the Huddle installed now, as after an update, so Codex may skip the hook without telling you until you trust it again. ${trust}`);
  if (is === 'off' && what) { // Issue #586: then the trust is of no use
    const [name, them] = { hooks: ['its hooks', 'them'], plugins: ['its plugins', 'them'], plugin: ['the Huddle plugin', 'it'] }[what];
    const where = `${key} = false under [${what === 'plugin' ? 'plugins."huddle@huddle"' : 'features'}] in ${inProject ? '.codex/config.toml of this project' : file}`;
    return line('⚠', `Codex has ${name} turned off (${where}), so Huddle does not start there. To turn ${them} on, change that to true and open a new Codex chat. Then run huddle doctor again: the hook also needs your trust`);
  }
  if (is === 'off') return line('⚠', `Huddle's startup hook is turned off in Codex, so Huddle does not start there. ${how('the space bar to turn it on (the last line of that screen says «toggle»)')}`);
  return line('⚠', `Huddle could not check whether you trusted its startup hook in Codex (${why}). Codex needs that once, and skips the hook without telling you until it has it. To make sure: ${trust}`);
}

/** Issue #443: each `assign_areas` entry that matches no milestone (open or closed) is a warning, from one milestone listing; «no area» needs none. */
async function areasCheck(adapter, config, report) {
  const wanted = (config.assign_areas ?? []).filter((a) => String(a).trim().toLowerCase() !== NO_AREA);
  if (!wanted.length) return;
  try {
    const titles = new Set((await adapter.listMilestones()).map((m) => String(m.title).trim().toLowerCase()));
    for (const a of wanted) if (!titles.has(String(a).trim().toLowerCase())) report('⚠', 'assign_areas', `"${a}" matches no milestone`);
  } catch (e) {
    report('⚠', 'assign_areas', `the milestones were not checked: ${String(e.message).split('\n')[0]}`);
  }
}

async function doctor(ctx) {
  const lines = [];
  let failed = false;
  const report = (mark, name, detail) => { lines.push(`${mark} ${name}: ${detail}`); if (mark === '✖') failed = true; };
  const flush = () => { ctx.out(lines.join('\n')); return failed ? 1 : 0; };

  if (ctx.pluginInstalled) report('✔', 'plugin', 'running from an installed plugin');
  else report('⚠', 'plugin', 'not running from an installed plugin. Install it once on this machine. In a terminal with the claude command: claude plugin marketplace add SrProfessional/Huddle and claude plugin install huddle@huddle. In the VS Code extension: type /plugins and install huddle for this project. Then type /reload-plugins in the open session (restart Claude Code if the skills do not show up)');

  const version = await versionCheck(ctx).catch(() => ({ mark: '⚠', detail: 'could not check the latest release' }));
  report(version.mark, 'version', version.detail);

  const health = statusLineHealth(ctx.root); // Issue #459
  if (health?.missing.length) report('⚠', 'status line', `it runs ${health.missing.join(', ')}, which no longer exists (a plugin update removed it), so the usage-limit reset time is no longer recorded: run /huddle-update to point it at this version`);
  else if (health) report('✔', 'status line', `runs ${health.present.join(', ')}, which exists`);

  for (const l of computerReport(computerNow(ctx))) report(l.mark, l.name, l.detail); // Issue #570
  const state = limitNow(ctx);
  for (const l of capLines(toolCaps(ctx, state.limit) ?? {}, state)) report(l.mark, l.name === 'This project' ? l.name : `${l.name} cap`, l.detail); // Issue #571

  let config;
  try {
    config = loadConfigOf(ctx, false);
    report('✔', 'huddle.json', `valid (${config.platform}, ${config.project}${config.host ? ` on ${config.host}` : ''})${config.from_branch ? `, read from ${config.from_branch} (this branch has none)` : ''}`);
  } catch (e) {
    report('✖', 'huddle.json', e.message.replaceAll('\n', '; '));
    return flush();
  }
  setupLine(ctx, report, config.newer);
  const codex = codexInstallLine(ctx); // Issue #215
  if (codex) report(codex.mark, 'codex', codex.detail);
  const hookLine = codexHookLine(ctx); // Issue #579
  if (hookLine) report(hookLine.mark, 'codex hook', hookLine.detail);
  for (const l of heartbeatLines(ctx)) report(l.mark, l.name, l.detail); // Issue #181
  if (config.labels_job === 'sessions') report('✔', 'labels job', 'sessions (nothing runs in the cloud: the sessions keep the labels right)');
  else report('✔', 'labels job', config.labels_job);
  const oldKeys = oldLimitKeys(config); // Issue #569
  if (oldKeys.length) report('⚠', 'limit', `${oldKeys.join(', ').replace(/, (?=[^,]*$)/, ' and ')} in huddle.json no longer limit${oldKeys.length === 1 ? 's' : ''} anything; each person's own number does (huddle limit, now ${limitNow(ctx).limit ?? 'no limit'} on this computer)`);
  report('✔', 'assign', assignText(config));
  report('✔', 'resume', resumeLine(ctx)); // Issue #453
  let adapter;
  try {
    adapter = await ctx.createPlatform(config);
  } catch (e) {
    report('✖', 'adapter', e.message);
    return flush();
  }
  let me;
  const cli = config.platform === 'gitlab' ? 'glab' : 'gh';
  try {
    me = await adapter.me();
    report('✔', 'login', `${cli} is logged in${config.host ? ` to ${config.host}` : ''} as ${me}`);
  } catch (e) {
    report('✖', 'login', loginFailure(e, cli, config, ctx.platform ?? process.platform));
  }
  const who = me && !same(me, config.ai_manager) ? `${config.ai_manager} (you are ${me}: a Player session)` : config.ai_manager + (me ? ' (you)' : '');
  try {
    if (await adapter.findUser(config.ai_manager)) report('✔', 'ai_manager', who);
    else report('✖', 'ai_manager', `${config.ai_manager} not found on ${config.platform}${config.host ? ` (${config.host})` : ''}: check "ai_manager" in huddle.json`);
  } catch (e) {
    report('⚠', 'ai_manager', `${who}; not checked: ${String(e.message).split('\n')[0]}`); // a failed lookup (offline) says nothing about the login
  }
  try {
    const have = new Set(await adapter.listLabels());
    const names = Object.values(labelNames(config));
    const missing = names.filter((n) => !have.has(n));
    if (missing.length) report('✖', 'labels', `missing: ${missing.join(', ')} (run: huddle labels)`);
    else report('✔', 'labels', `all ${names.length} exist`);
  } catch (e) {
    report('✖', 'labels', String(e.message).split('\n')[0]);
  }
  if (config.staging_branch) {
    const name = config.staging_branch;
    try {
      if (await adapter.branchExists(name)) report('✔', 'staging', `branch ${name} exists on the remote`);
      else report('✖', 'staging', `branch ${name} not found on the remote: create it, or run /huddle-update to change the answer`);
    } catch (e) {
      report('⚠', 'staging', `branch ${name} not checked: ${String(e.message).split('\n')[0]}`); // a failed lookup (offline) says nothing about the branch
    }
  }
  await areasCheck(adapter, config, report);
  await teamCheck(adapter, config, report);
  await plannersCheck(adapter, config, report); // Issue #464
  if (typeof adapter.openReviewList === 'function') {
    // Issue #334: one list of the open PRs/MRs, never one call per PR/MR.
    const word = reviewWord(config).one;
    try {
      const n = unlinkedOf({ reviews: await adapter.openReviewList(), open: [], config }).length;
      if (n) report('⚠', 'reviews', `${n} open ${word}${n === 1 ? ' closes' : 's close'} no Issue: huddle queue says which`);
    } catch (e) {
      report('⚠', 'reviews', `the open ${word}s were not checked: ${String(e.message).split('\n')[0]}`);
    }
  }
  return flush();
}

// --- entry ----------------------------------------------------------------------------------------------------------------------------

// --- next (Issue #164, docs/design.md §24) --------------------------------------------------------------------------------

const nextRequest = (all) => {
  if (all.length === 0 || (all.length === 1 && all[0] === '--json')) return { json: all.length === 1 };
  if (all.length === 1 && all[0] === '--wait-off') return { waitOff: true }; // Issue #248
  const [mode, number, to] = all;
  if (isNumber(number) && Number(number) > 0) {
    if (mode === '--offer-handoff' && all.length === 3 && MACHINE_ID.test(to)) return { handoff: { issue: Number(number), to } };
    if (mode === '--accept-handoff' && all.length === 2) return { handoff: { issue: Number(number) } };
  }
  if (all[0] !== '--wait') return null;
  const valueOf = (flag) => { const at = all.indexOf(flag); return at < 0 ? undefined : all[at + 1] && !all[at + 1].startsWith('--') ? all[at + 1] : null; };
  const thread = valueOf('--codex-thread');
  const run = valueOf('--run');
  if (thread === null || run === null) return null;
  const codex = all.includes('--codex');
  const keepPolling = all.includes('--keep-polling');
  if (keepPolling && !codex && !(thread && run)) return null;
  const skip = new Set(['--codex-thread', '--run'].flatMap((flag) => { const at = all.indexOf(flag); return at < 0 ? [] : [at, at + 1]; }));
  const rest = all.slice(1).filter((a, i) => a !== '--codex' && a !== '--keep-polling' && !skip.has(i + 1));
  let seconds = 120;
  if (rest.length && rest[0] !== '--seen') { if (!isNumber(rest[0]) || Number(rest[0]) < 30 || Number(rest[0]) > 3600) return null; seconds = Number(rest.shift()); }
  let seen = [];
  if (rest.length) { if (rest[0] !== '--seen' || rest.length !== 2 || !rest[1]) return null; seen = rest[1].split(',').map((x) => x.trim()).filter(Boolean); }
  return { wait: seconds, seen: new Set(seen), codex, keepPolling, thread: thread ?? null, run: run ?? null };
};

const isDesignIssue = (it) => it.labels.includes(DESIGN_LABEL.name) || /^## Screens\b/m.test(String(it.body ?? '').replace(/\r\n/g, '\n'));

/**
 * `huddle next [--json]` (Issue #164): which of the Player's assigned Issues start now and which wait. Active work (in progress, or changes
 * requested) uses room; an Issue in review uses none. Read-only.
 */
async function next({ args, config, adapter, ctx }) {
  const request = nextRequest(args);
  if (request && !request.wait && !request.waitOff && !request.handoff) wakeRead(ctx, config); // Issue #410: the chat reads the current state
  if (request.handoff) return machineHandoff({ request, config, adapter, ctx });
  if (request.waitOff) return playerWaitOff(ctx);
  if (request.wait) return playerWait({ request, config, adapter, ctx });
  // Issue #505: only a session that may work holds a place and what it is offered: a look from a Coach chat (or with no role chosen) takes nothing.
  const holds = Boolean(ctx.session?.id) && allowsRoleAutomation(ctx, 'player');
  const result = await nextPlan({ config, adapter, ctx, self: ctx.session?.tool ?? null, holds });
  if (request.json) { ctx.out(JSON.stringify({ ...result, routes: undefined }, null, 2)); return 0; }
  const titleOf = (n) => result.titles[n] ?? '';
  const requiredNotes = (x) => `${x.models ? ` (needs model: ${x.models.join(' | ')})` : ''}${x.harnesses ? ` (needs harness: ${x.harnesses.join(' | ')})` : ''}`;
  ctx.out([
    `Limit: ${result.limit ?? 'none'}${result.limit === null ? '' : ' at once'} on this computer (${result.chosen ? 'chosen by you' : 'the recommended number'}), ${result.used} in use${result.room === null ? '' : `, room for ${result.room}`}.`,
    ...(result.over ? [`Over the limit: ${result.over}.`] : []),
    ...computerLines(result.computer),
    ...(result.heldByOpenCap ? [`${result.heldByOpenCap.why}.`] : []),
    ...(result.elsewhere.length ? [`machine records: ${elsewhereText(result.elsewhere, machineOf(ctx).id)}`] : []),
    ...(result.paused.length ? [`paused: ${result.paused.map((p) => `#${p.issue} (${p.reason})${p.filesFree ? ': its files are free; update its branch from the base when it comes back' : ''}`).join(', ')}`] : []),
    ...(result.parked.length ? [`parked: ${result.parked.map((p) => `#${p.issue} (${p.why})`).join(', ')}`] : []),
    ...(result.drafts.length ? [['Drafts the Coach does not see (Issue #539):', ...result.drafts.map((d) => `  ${d.why}`)].join('\n')] : []),
    ...(result.waitsForFiles.length ? [`waits for files: ${result.waitsForFiles.map((w) => `#${w.issue} (${w.file}, #${w.holder})`).join(', ')}: no room in use while it waits`] : []),
    ...(result.waitsForYou ? [`waits for you: ${result.waitsForYou.map((w) => `#${w.issue} (step ${w.step} of ${w.of})`).join(', ')}: no room in use while it waits`] : []),
    ...(result.fileWaitCircles ?? []),
    ...(result.crossLoginCircles ?? []),
    ...(result.returns ?? []).map(({ issue }) => returnPointer(issue, config)),
    ...(result.resume.length ? [['Resume now (the Coach answered, or the work was interrupted):', ...result.resume.map((r) => `  #${r.issue} ${r.title}${r.kind === 'interrupted' ? ` (${r.stepsDone ? 'its steps are done' : 'interrupted'}: ${continueIn(r)})` : ''}${requiredNotes(r)}`)].join('\n')] : []),
    result.start.length ? ['Start now:', ...result.start.map((x) => `  #${x.issue} (effort ${x.effort}) ${x.title}${requiredNotes(x)}`)].join('\n') : 'Start now: nothing.',
    ...(result.wait.length ? [['Waits:', ...result.wait.map((w) => `  #${w.issue} (effort ${w.effort}): ${w.why}  ${titleOf(w.issue)}${requiredNotes(w)}`)].join('\n')] : []),
    ...(result.stalled ? [['Stalled: nothing can start or resume.', ...result.stalled.reasons.map((r) => `  #${r.issue}: ${r.text}`), ...result.stalled.cycles.map((c) => `  ${c.text}: ${c.breakIt}`), '  To see why an Issue is stuck and the fix, run: huddle unstick'].join('\n')] : []),
  ].join('\n'));
  return 0;
}

/** Keeps what `next` saw on other machines for `huddle status`. Best effort; nothing is written when nothing changed. */
function rememberElsewhere(ctx, list) {
  try {
    const file = labelsFiles(ctx).elsewhere;
    const text = JSON.stringify(list.map(({ issue, machine }) => ({ issue, machine })));
    const old = ctx.readFile(file);
    if (old === null || old === undefined ? text !== '[]' : old !== text) ctx.writeFile(file, text);
  } catch { /* status just shows less */ }
}

/**
 * Issue #291: paused by the Coach (a comment), or parked with no command: it waits for the Coach's decision, or its PR is a draft that waits for an open dependency.
 * An explicit pause takes priority over calculated status, including a pending request or a draft blocked by a dependency. The queue and labels share this rule.
 */
function parkingOf({ it, pause, request, waiting, decision, openPrs }) {
  const draftWaits = request === null && waiting.length > 0 && it.reviews.length > 0 && !reviewing(it, openPrs);
  return pause?.paused ? { kind: 'paused', why: pause.reason } : decision ? { kind: 'parked', why: 'needs decision' } : draftWaits ? { kind: 'parked', why: `waits for ${waiting.map((n) => `#${n}`).join(', ')}` } : null;
}

// --- drafts that hide finished work (Issue #539, docs/design.md §24) ------------------------------------------------------------------------
// A draft PR/MR is for the dependency stop alone (Issue #291). Any other draft of an «in progress» Issue (no open dependency, no decision, no steps for the
// person, no pause, no request back) is work the Coach cannot see: `next` tells the Player, `queue` lists it under `drafts`, and the watch tells it once.

/** Issue #539: the one reason the Player and the Coach read for a hidden draft. */
const draftWhy = (config, issue, pr) => `#${issue}: its ${reviewRef(config, pr)} is a draft: mark it ready for review, or post steps if the person must act`;

/** Issue #539: the open drafts and the open ready PRs/MRs of the adapter's one open list (drafts included, `readOpenList`); null when it was not read. */
const openNumbers = (list) => (list ? { drafts: new Set(list.filter((r) => r.draft).map((r) => r.number)), ready: new Set(list.filter((r) => !r.draft).map((r) => r.number)) } : null);

/** Issue #539: { issue, title, pr, why } for the Issue's first open draft, when no ready PR/MR of it is open; else null. */
function hiddenDraftOf(config, it, open) {
  if (!open || it.reviews.some((n) => open.ready.has(n))) return null;
  const pr = it.reviews.find((n) => open.drafts.has(n));
  return pr === undefined ? null : { issue: it.number, title: it.title, pr, why: draftWhy(config, it.number, pr) };
}

/** Issue #539: the Player's hidden drafts, from what `nextPlan` already read (`facts`). The open list is read only when an Issue could have one. */
async function nextDrafts({ facts, config, adapter, ctx }) {
  const candidates = [...facts.values()].filter(({ it, comments, request, label, waiting, decision, parkedFor, inReview }) =>
    label === LABELS.progress.name && !waiting.length && !decision && !parkedFor && !inReview && request !== 'pending' && it.reviews.length > 0 &&
    !(readSteps(comments, { manager: config.ai_manager })?.current != null));
  if (!candidates.length) return [];
  const open = openNumbers(await readOpenList(adapter, ctx));
  return candidates.map(({ it }) => hiddenDraftOf(config, it, open)).filter(Boolean).sort((a, b) => a.issue - b.issue);
}

/**
 * Issue #539: the hidden drafts of every Player for the Coach's queue: an «in progress» Issue whose draft waits for no open dependency (the parking of
 * Issue #291), no decision, no steps and no pause. `open` are the open Issues as the adapter gives them; `reviews` the adapter's open list, or null.
 * Issue #544: a dependency or comments that cannot be read print one line on `ctx.err` and skip that Issue alone; `unread` holds its draft's number, so the
 * watch keeps a told `draft:<pr>` key it could not check. `reviews` null (the open list was not read) leaves every draft unread (`unread: null`).
 */
async function queueDrafts({ config, adapter, ctx, open, reviews }) {
  if (!reviews) return { drafts: [], unread: null };
  const numbers = openNumbers(reviews);
  const rn = renamer(config);
  const states = new Map(open.map((i) => [i.number, { open: true, merged: false }]));
  const found = [];
  const unread = new Set();
  const cannotRead = (n, draft, e) => {
    ctx.err(`huddle: the draft check could not read #${n} (${firstLine(e)}); ${reviewRef(config, draft.pr)} of #${draft.issue} is left out this time`);
    unread.add(draft.pr);
  };
  for (const raw of open) {
    const it = { ...raw, labels: raw.labels.map(rn.toCore) };
    const deps = dependsOn(it.body);
    if (deps === null || needsTriage(it) || !it.labels.includes(LABELS.progress.name) || waitsForDecision(it)) continue;
    const draft = hiddenDraftOf(config, it, numbers);
    if (!draft) continue;
    let failed = false;
    for (const n of deps.filter((d) => !states.has(d))) {
      try { states.set(n, await adapter.issueState(n)); } catch (e) { if (!e?.notFound) { cannotRead(n, draft, e); failed = true; break; } }
    }
    if (failed) continue;
    if (deps.some((n) => !(states.get(n) && !states.get(n).open && states.get(n).merged))) continue;
    let comments;
    try { comments = await adapter.comments(it.number); } catch (e) { cannotRead(it.number, draft, e); continue; }
    if (newestPause(comments, { manager: config.ai_manager })?.paused || readSteps(comments, { manager: config.ai_manager })?.current != null) continue;
    found.push(draft);
  }
  return { drafts: found.sort((a, b) => a.issue - b.issue), unread };
}

/**
 * Issue #291: a parked Issue holds its files only with commits (`commits`: those of its PRs/MRs) or a pushed branch. Issue #300: an explicit pause
 * (`parkedFor.kind === 'paused'`) holds none, with or without commits: the Coach chose to leave that work still and to deal with a conflict when it comes back.
 */
async function holdsFilesOf(adapter, it, commits, parkedFor = null) {
  if (parkedFor?.kind === 'paused') return false;
  return commits.length > 0 || await branchPushed(adapter, it);
}

/** Issue #291: whether the Issue's branch (the one named under «## Branch») is on the remote. A failed read says no. */
async function branchPushed(adapter, it) {
  const name = /^## Branch[ \t]*\n+`([^`\n]+)`/m.exec(String(it.body ?? '').replace(/\r\n/g, '\n'))?.[1];
  if (!name) return false;
  try { return Boolean(await adapter.branchExists(name)); } catch { return false; }
}

/** Issue #300: the allowed files that `it` shares with another of the Player's open Issues. */
function sharedFiles(it, mine) {
  const own = new Set(allowedFilesOf(it.body));
  return [...new Set(mine.filter((o) => o.number !== it.number).flatMap((o) => allowedFilesOf(o.body)).filter((f) => own.has(f)))];
}

/**
 * Issue #302: why nothing moves. Null when something can start or resume, when there is no open Issue, or when an Issue is being worked (in progress,
 * with no step for the person). Else { reasons: [{ issue, who: 'coach' | 'you' | 'issue' | 'machine', text }], cycles: [{ path, text, breakIt }], key }:
 * one reason per Issue, from data `nextPlan` already read; `key` hashes the set of reasons, so a watch tells a given set only once.
 */
function stalledOf({ result, facts, links, openPrs, config }) {
  if (result.start.length || result.resume.length || !facts.size) return null;
  const pr = (n) => (config.platform === 'gitlab' ? `MR !${n}` : `PR #${n}`);
  const waitOf = new Map(result.wait.map((w) => [w.issue, w.why]));
  const elsewhere = new Map(result.elsewhere.map((e) => [e.issue, e]));
  const reasons = [];
  const deps = [];
  for (const [n, f] of facts) {
    const { it, comments, request, label, waiting, decision, parkedFor, inReview } = f;
    const worked = label === LABELS.progress.name || request === 'pending';
    let r;
    const listed = readSteps(comments, { manager: config.ai_manager }); // Issue #340: a step for the person comes before any other reason, also on a paused Issue
    if (listed && listed.current !== null) r = { who: 'you', text: `waits for you: ${stepWords({ issue: n, step: listed.current, of: listed.total, do: listed.steps[listed.current - 1].do })}` };
    else if (parkedFor?.kind === 'paused') r = { who: 'coach', text: `paused: #${n} (${parkedFor.why})` };
    else if (decision) r = { who: 'coach', text: `waits for the Coach: decision on #${n}` };
    else if (inReview && request === null) r = { who: 'coach', text: `waits for the Coach: review of ${pr(it.reviews.find((p) => openPrs.has(p)))} (#${n})` };
    else if (elsewhere.has(n)) r = { who: 'machine', text: remoteMachineText(elsewhere.get(n)) };
    else {
      const step = worked ? onlyYouStep(comments) : null;
      if (step) r = { who: 'you', text: `waits for you: ${step}` };
      else if (waitOf.has(n)) r = { who: 'issue', text: waitOf.get(n) };
      else if (parkedFor) r = { who: 'issue', text: parkedFor.why };
      else if (worked) return null; // being worked: the flow is not stalled
      else continue;
    }
    reasons.push({ issue: n, ...r });
    if (waiting.length && parkedFor?.kind !== 'paused' && !decision) for (const d of waiting) deps.push({ from: n, to: d, kind: 'dependency' });
  }
  if (!reasons.length) return null;
  const cycle = findCycle([...deps, ...links.filter((l) => facts.has(l.from))]);
  const cycles = cycle ? [{ path: cycle.path, ...cycleText(cycle) }] : [];
  const sorted = reasons.sort((a, b) => a.issue - b.issue);
  return { reasons: sorted, cycles, key: stalledKeyOf(sorted, cycles) };
}

/** Issue #302: the first «🙋 Only you» step of the Issue's last comment (the one that closed the Player's last stop), shortened; null when it has none. */
function onlyYouStep(comments) {
  const last = [...comments].filter((c) => !/^## Prompt for Claude Code/m.test(String(c.body ?? ''))).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || Number(a.id) - Number(b.id)).at(-1);
  const text = String(last?.body ?? '').replace(/\r\n/g, '\n');
  const at = text.indexOf('🙋 Only you');
  if (at < 0) return null;
  const line = text.slice(at).split('\n').slice(1).map((l) => l.replace(/^\s*(?:\d+[.)]|[-*])\s*/, '').trim()).find((l) => l && !l.startsWith('#'));
  const out = (line || text.slice(at).split('\n')[0].replace(/^#+\s*/, '')).replace(/\s+/g, ' ');
  return out.length > 120 ? `${out.slice(0, 117)}...` : out;
}

/** Issue #304: the branch named under «## Branch», or null. */
const branchNameOf = (it) => /^## Branch[ \t]*\n+`([^`\n]+)`/m.exec(String(it.body ?? '').replace(/\r\n/g, '\n'))?.[1] ?? null;


/**
 * Issue #308: the entries of `git status --porcelain -z` (tracked and untracked changes; git leaves out ignored files) as { path, untracked }, without
 * node_modules. With `-z` a name is as it is on disk (Issue #517: unquoted, accents and all) and a rename is followed by its old name, which is an entry
 * too: that file went away. Text with no NUL is read as one entry per line.
 */
function changedEntries(text) {
  const raw = String(text ?? '');
  const nul = raw.includes('\0');
  const fields = raw.split(nul ? '\0' : '\n');
  const out = [];
  for (let i = 0; i < fields.length; i += 1) {
    const field = nul ? fields[i] : fields[i].trimEnd();
    if (field.length <= 3) continue;
    const code = field.slice(0, 2);
    out.push({ path: nul ? field.slice(3) : field.slice(3).split(' -> ').at(-1), untracked: code === '??' });
    if (nul && /[RC]/.test(code)) { i += 1; if (code.includes('R') && fields[i]) out.push({ path: fields[i], untracked: false }); }
  }
  return out.filter((e) => !`/${e.path}/`.includes('/node_modules/'));
}

/** Issue #517: true when `file` is one of these «Allowed files» entries, is inside one that is a folder, or matches one with `*` (one name) or `**` (any depth). */
function isAllowedFile(file, allowed) {
  return allowed.some((entry) => {
    const e = entry.replace(/\/+$/, '');
    if (file === e || file.startsWith(`${e}/`)) return true;
    if (!e.includes('*')) return false;
    const pattern = e.split(/(\*\*\/|\*\*|\*)/).map((part) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' })[part] ?? part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('');
    return new RegExp(`^${pattern}$`).test(file);
  });
}

/** Issue #517: `git status` without the optional index lock (what `--no-optional-locks` sets), so a look never collides with a live `git add` or commit. */
function statusWithoutLock(ctx, tree) {
  const before = process.env.GIT_OPTIONAL_LOCKS;
  process.env.GIT_OPTIONAL_LOCKS = '0';
  try { return ctx.git(['status', '--porcelain', '-z', '--untracked-files=all'], { cwd: tree }); }
  finally { if (before === undefined) delete process.env.GIT_OPTIONAL_LOCKS; else process.env.GIT_OPTIONAL_LOCKS = before; }
}

/**
 * Issue #308: the changed files of a worktree: `dirty` when it has any, `at` the newest modification time (ms) or null. Stats only; no file is read.
 * A path that cannot be read (deleted) counts by the nearest folder that is still there (Issues #514 and #517), so deleting a file or a whole folder is
 * a sign of work too. With `allowed` (the main checkout, which holds the person's own files), a changed file outside it, tracked or not (Issue #525), is not the Issue's work: it
 * does not make the folder `dirty`, though a recent change to it still counts as activity.
 */
function changedIn(ctx, tree, allowed = null) {
  let entries = [];
  try { entries = changedEntries(statusWithoutLock(ctx, tree)); } catch { return { dirty: false, at: null }; }
  const stat = ctx.mtimeOf ?? ((p) => statSync(p).mtimeMs);
  const timeOf = (p) => { try { return Number(stat(p)) || null; } catch { return null; } };
  const root = path.posix.join(String(tree), '.');
  let newest = null;
  for (const e of entries) {
    let file = path.posix.join(root, e.path);
    let t = timeOf(file);
    while (t === null && file !== root && file !== path.posix.dirname(file)) { file = path.posix.dirname(file); t = timeOf(file); }
    if (t > (newest ?? 0)) newest = t;
  }
  return { dirty: entries.some((e) => !allowed || isAllowedFile(e.path, allowed)), at: newest };
}

/** The local signs of work on an Issue's branch: its worktree on this machine (or null; `main` when it is the main checkout), whether it holds uncommitted work, and the newest touch or change (ms or 0). */
function treeSigns(ctx, name, body) {
  try {
    const trees = parseWorktrees(String(ctx.git(['worktree', 'list', '--porcelain'], { cwd: ctx.root }) ?? '').trim());
    const tree = trees.find((w) => w.branch === name);
    if (!tree) return { worktree: null, dirty: false, at: 0 };
    const main = tree === trees[0];
    const changed = changedIn(ctx, tree.path, main ? allowedFilesOf(body) : null);
    const touched = ctx.touchedAt ? ctx.touchedAt(tree.path) : null;
    return { worktree: tree.path, main, dirty: changed.dirty, at: Math.max(Number(touched) || 0, Number(changed.at) || 0) };
  } catch { return { worktree: null, dirty: false, at: 0 }; }
}

/**
 * Issue #517: true when another session than the marked one asks, and the Issue's work on this machine showed a sign (a commit, a changed or deleted
 * file, a touched worktree, the mark) within the idle time and since the last boot. Read before a resume asked by `unstick` is handed over.
 */
function workedAgain({ it, ctx, mark }) {
  const name = branchNameOf(it);
  const session = ctx.session?.id ?? null;
  if (!name || !ctx.git || (session && mark?.session === session)) return false;
  let last = null;
  try { last = Number(String(ctx.git(['log', '-1', '--format=%ct', name], { cwd: ctx.root }) ?? '').trim()) * 1000 || null; } catch { return false; }
  if (!last) return false;
  const activityAt = Math.max(last, treeSigns(ctx, name, it.body).at);
  return !workerGone({ mark, session, activityAt, bootAt: bootMs(ctx), now: nowMs(ctx) });
}
const WORKED_AGAIN = 'being worked on again here (a recent change): not given to a second session';

/** Issue #570: when the Coach's login closed the newest step of an Issue's lists (ms), or null. */
function lastClosingAt(comments, config) {
  const times = comments.filter((c) => same(c.author, config.ai_manager) && /<!--\s*huddle-step-(?:done|skipped):\d+\s*-->/.test(String(c.body ?? ''))).map((c) => Date.parse(c.createdAt) || 0);
  return times.length ? Math.max(...times) || null : null;
}

/**
 * Issue #304: the interrupted branch of an active Issue whose worker is gone, as { name, key, worktree, main, uncommitted, noCommit }, or null. The Issue's branch
 * must exist on this machine with work: commits ahead of the base, a PR/MR with commits, or (Issue #514) uncommitted or untracked changes in its worktree.
 * The worker is gone by `workerGone`: the machine started after the last sign of work, or, in a session other than the marked one, no commit, touched
 * worktree, changed file (Issue #308: uncommitted edits count) or mark for IDLE_MS. The signs are local git and the worker mark: no network. The key
 * carries the last commit and the mark, so a later interruption of the same Issue is a new key. Issue #570: with `stepsDoneAt` (ms), when the person closed the last step
 * of its list, the Issue waits to be taken up again until a sign of work is newer than that, whoever asks and with or without a commit (`stepsDone`).
 */
function interruptedBranch({ it, ctx, config, mark, stepsDoneAt = null }) {
  const name = branchNameOf(it);
  if (!name || !ctx.git) return null;
  const run = (args) => String(ctx.git(args, { cwd: ctx.root }) ?? '').trim();
  let last = null;
  try { last = Number(run(['log', '-1', '--format=%ct', name])) * 1000 || null; } catch { return null; } // no such branch here: it is not this machine's to continue
  if (!last) return null;
  let ahead = 0;
  try { ahead = Number(run(['rev-list', '--count', `origin/${config.staging_branch || config.default_branch || 'main'}..${name}`])) || 0; } catch { ahead = 0; }
  const signs = treeSigns(ctx, name, it.body);
  const noCommit = !ahead && !it.prCommits;
  const activityAt = Math.max(last, signs.at);
  const stepsDone = Boolean(stepsDoneAt) && Math.max(activityAt, Number(mark?.at) || 0) <= stepsDoneAt;
  if (stepsDone) return { name, key: `resume:#${it.number}:steps:${stepsDoneAt}`, stepsDone, worktree: signs.worktree, main: signs.main, uncommitted: signs.dirty, noCommit };
  if (noCommit && !signs.dirty) return null;
  if (!workerGone({ mark, session: ctx.session?.id ?? null, activityAt, bootAt: bootMs(ctx), now: nowMs(ctx) })) return null;
  let sha = '';
  try { sha = run(['rev-parse', name]); } catch { sha = String(last); }
  const key = `resume:#${it.number}:interrupted:${createHash('sha1').update(JSON.stringify([sha, mark?.session ?? null, mark?.at ?? null])).digest('hex').slice(0, 8)}`;
  return { name, key, worktree: signs.worktree, main: signs.main, uncommitted: signs.dirty, noCommit };
}

/**
 * Issue #502: moves out of `start` and `resume` what another harness's watch takes, and lists it as waiting for that one. `routes` says the harness of
 * every Issue of the Player; `unheard` are the Issues no watch hears about, which `huddle status` repeats.
 */
function routePlan({ result, routes, self, bodyOf, requiredBy, titles }) {
  const away = [];
  for (const kind of ['start', 'resume']) {
    result[kind] = result[kind].filter((x) => {
      const to = routes[x.issue];
      if (to === self) return true;
      const why = to ? `waits for ${TOOL_NAME[to]}: its Player watch ${kind === 'start' ? 'takes' : 'resumes'} it` : noWatchText(routingRequirement(bodyOf.get(x.issue)));
      away.push({ issue: x.issue, title: titles.get(x.issue), kind, to });
      result.wait.push({ issue: x.issue, why, effort: effortOf(bodyOf.get(x.issue)), ...requiredBy(bodyOf.get(x.issue)) });
      return false;
    });
  }
  result.wait.sort((a, b) => a.issue - b.issue);
  return away;
}
const noWatchText = (harnesses) => `waits for ${harnessWaitText(harnesses)}: no ${harnessWaitText(harnesses)} Player watch is running here`;

/** Keeps for `huddle status` the Issues that wait for a harness with no watch (Issue #502). Best effort. */
function rememberHarnessWaits(ctx, list) {
  try {
    const file = labelsFiles(ctx).harnessWaits;
    const text = JSON.stringify(list);
    const old = ctx.readFile(file);
    if (old === null || old === undefined ? text !== '[]' : old !== text) ctx.writeFile(file, text);
  } catch { /* status just shows less */ }
}

/** Issue #569: the ready Issues that only `max_open_per_person` keeps from being assigned, for `next` and `queue`. `open` with the core label names. */
const openCapOf = (config, open, openPrs) => heldByOpenCap({ open, openPrs, team: config.assignees, max: config.max_open_per_person, areas: config.assign_areas });

/**
 * What the Player can do now (Issue #164, #248): { limit, chosen, used, room, active, resume, start, wait, titles }. With `self` (the harness that asks,
 * Issue #502) only what is routed to it is offered to start or resume; without it (`take <n>`) nothing is routed. With `holds` (a watch, or a session that may
 * work) what is offered is recorded for the other harness (Issue #505).
 */
async function nextPlan({ config, adapter, ctx, self = null, holds = false }) {
  const rn = renamer(config);
  const me = await adapter.me();
  const open = (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) }));
  const mine = open.filter((i) => i.assignees.some((a) => same(a, me)) && dependsOn(i.body) !== null && !needsTriage(i));
  const openPrs = new Set(await adapter.openReviews());
  const issues = new Map(open.map((i) => [i.number, { open: true, merged: false }]));
  for (const n of new Set(mine.flatMap((i) => dependsOn(i.body)))) {
    if (issues.has(n)) continue;
    try { issues.set(n, await adapter.issueState(n)); } catch (e) { if (!e?.notFound) throw e; }
  }
  const active = [];
  const candidates = [];
  const waits = [];
  const facts = new Map(); // Issue #302: what each Issue waits for, to say why nothing moves
  const parkedAll = []; // Issue #291: paused or parked work: it holds no room, and is never started or resumed
  let thisMachine = null; // Issue #283: made only when an Issue carries a claim
  for (const it of mine) {
    const [issueComments, ...reviewComments] = await Promise.all([adapter.comments(it.number), ...it.reviews.map((n) => adapter.comments(n, { review: true }))]);
    const comments = [issueComments, ...reviewComments].flat();
    const commits = (await Promise.all(it.reviews.map((n) => adapter.reviewCommits(n)))).flat();
    const request = requestState({ manager: config.ai_manager, comments, commits });
    const decision = waitsForDecision(it) && request === null;
    const pause = newestPause(issueComments, { manager: config.ai_manager });
    const started = startedLabel(it.labels) || (pause && !pause.paused && pause.started);
    const { label, waiting } = statusOf({ deps: dependsOn(it.body), assigned: true, started, review: reviewing(it, openPrs), request, decision, issues });
    const parkedFor = parkingOf({ it, pause, request, waiting, decision, openPrs });
    facts.set(it.number, { it, comments, request, label, waiting, decision, parkedFor, inReview: reviewing(it, openPrs) });
    if (parkedFor) parkedAll.push({ ...it, ...parkedFor, holds: await holdsFilesOf(adapter, it, commits, parkedFor), hasWork: commits.length > 0 || await branchPushed(adapter, it) });
    else if (label === LABELS.progress.name || request === 'pending') {
      // Issue #283: the newest claim says which machine works on it; none (started before claims existed) counts here, as before.
      const claim = ownClaim(comments, me);
      if (claim) thisMachine ??= machineOf(ctx);
      active.push({ ...it, request, waiting, label, prCommits: commits.length, ...(claim && (claim.id !== thisMachine.id || claim.handoff) && { elsewhere: claim.name, ...(claim.handoff && { handoff: claim.handoff.to === thisMachine.id ? 'ready' : 'pending' }) }) });
    }
    else if (label === LABELS.blocked.name) waits.push({ issue: it.number, why: `waits for ${waiting.map((n) => `#${n}`).join(', ')}` });
    else if (label === LABELS.assigned.name) {
      if (isDesignIssue(it)) waits.push({ issue: it.number, why: 'a Design Issue: work it in a session of its own (/huddle-play <n>)' });
      else candidates.push({ ...it, blocking: isBlockingBug(it) });
    }
  }
  const drafts = await nextDrafts({ facts, config, adapter, ctx });
  // Review of PR #251: a resume follows the same rules as a start, through the same scheduler. It is weighed against the work that runs
  // now (an active Issue with no request waiting: started, or its request already taken), the limit of this machine and the open dependencies; a
  // Design Issue is never handed to a subagent.
  const { limit, chosen } = limitNow(ctx);
  const computer = computerNow(ctx, { keeps: true }); // Issue #570: an almost full disk starts nothing new; a resume goes on
  // Issue #313: the active work of ANOTHER login holds its files against this login's starts and resumes, and uses none of this login's room (`forLogin`).
  // A legacy pause may keep its start label until the Coach can record the start on the comment. Read the pause on potential file holders.
  const filesInPlay = new Set([...active, ...candidates].flatMap((it) => allowedFilesOf(it.body)));
  const foreign = [];
  for (const it of open) {
    if (!it.assignees.length || it.assignees.some((a) => same(a, me)) || dependsOn(it.body) === null || needsTriage(it) ||
        !startedLabel(it.labels) || waitsForDecision(it) || !allowedFilesOf(it.body).some((file) => filesInPlay.has(file))) continue;
    if (!newestPause(await adapter.comments(it.number), { manager: config.ai_manager })?.paused) {
      foreign.push({ ...it, forLogin: it.assignees[0] });
    }
  }
  const parkedActive = parkedAll.map((it) => ({ ...it, parked: it.kind })); // no room; its files hold only with a branch that has commits
  // Issue #304: an active Issue (in progress, or its request taken) whose worker is gone, with commits on this machine, is resumed like a request that came back.
  const workers = readWorkers(ctx, labelsFiles(ctx).workers);
  for (const it of active) {
    if (it.request === 'pending' || it.elsewhere || it.label !== LABELS.progress.name) continue;
    // Issue #570: while a step waits for the person no subagent works on the Issue: it is not resumed and uses no room. Once the steps are done it goes first.
    const { comments } = facts.get(it.number);
    const list = readSteps(comments, { manager: config.ai_manager });
    if (list?.current != null) { it.stepsWait = { issue: it.number, step: list.current, of: list.total }; continue; }
    const found = interruptedBranch({ it, ctx, config, mark: workers[it.number], stepsDoneAt: resumesWhenDone(list) ? lastClosingAt(comments, config) : null });
    if (found) Object.assign(it, { interrupted: true, ...(found.stepsDone && { first: true }), branch: found.name, interruptedKey: found.key, ...(found.uncommitted && { leftIn: found.worktree }), ...(found.main && { mainAt: found.worktree }) });
  }
  const running = [...active.filter((it) => (it.request !== 'pending' && !it.interrupted) || it.elsewhere), ...parkedActive, ...foreign]; // work on another machine holds its files, never resumes here
  const toResume = [];
  const urlOf = new Map();
  for (const it of active.filter((a) => (a.request === 'pending' || a.interrupted) && !a.elsewhere)) {
    const g = it.interrupted ? { pending: [{ url: null }] } : await gather({ adapter, config }, it.number).catch(() => null);
    const last = g?.pending?.at(-1);
    if (!last) continue;
    // Issue #517: the session that was thought gone may be editing again, with the request of `unstick` still not taken. Then it runs; it is not offered.
    if (!it.interrupted && isResumeRequest(last.body) && workedAgain({ it, ctx, mark: workers[it.number] })) {
      running.push(it);
      waits.push({ issue: it.number, why: WORKED_AGAIN });
      continue;
    }
    if (isDesignIssue(it)) { waits.push({ issue: it.number, why: 'a Design Issue: resume it in a session of its own (/huddle-play <n>)' }); continue; }
    if (it.waiting?.length) { waits.push({ issue: it.number, why: `resume after ${it.waiting.map((n) => `#${n}`).join(', ')}: it depends on ${it.waiting.length === 1 ? 'it' : 'them'}` }); continue; }
    urlOf.set(it.number, last.url);
    toResume.push(it);
  }
  const loginCircles = crossLoginCircles({ mine: toResume, foreign, login: me });
  const atWork = (list) => list.filter((i) => !i.elsewhere && !i.parked && !i.fileWait && !i.stepsWait && !i.forLogin).length;
  const holding = [...active.filter((it) => holdsFiles({ label: it.label, request: it.request, waiting: it.waiting })), ...parkedActive];
  // Issue #339: active tool work, open test steps, and a pending return all reserve the checkout, even after the Issue closes.
  const toolFacts = [...facts.values()].filter(({ it }) => needsTool(it.body) !== null);
  const lists = new Map(toolFacts.map(({ it, comments }) => [it.number, readSteps(comments, { manager: config.ai_manager })]));
  const toolHolders = toolFacts.filter(({ it, label, request, parkedFor }) => label === LABELS.progress.name || request === 'pending' || parkedFor?.why === STASH_PAUSE || lists.get(it.number)?.current != null).map(({ it }) => it.number);
  const records = await recordedSlotHolders({ adapter, ctx, config, open, me, lists });
  const toolNotes = Object.fromEntries(records.map((h) => [h.number, h.returning ? 'return of the main checkout pending' : h.checking ? unconfirmedSlotNote : h.note ?? 'closed, its test steps are still open']));
  toolHolders.push(...records.map((h) => h.number));
  const returns = slotReturns(records);
  const returning = new Set(records.filter((h) => h.returning || h.checking).map((h) => h.number));
  const afterReturns = (items) => items.filter((it) => {
    if (!returning.has(it.number)) return true;
    waits.push({ issue: it.number, why: 'waits for the tool: return of its main checkout pending' });
    return false;
  });
  const resumed = schedule({ active: running, candidates: afterReturns(toResume), limit, toolHolders, toolNotes, toolBlocksOthers: false });
  for (const w of resumed.wait) {
    const m = /^shares (.+) with #(\d+)/.exec(w.why);
    waits.push({ issue: w.issue, why: m ? `resume after #${m[2]}: both touch ${m[1]}` : `resume later: ${w.why}`, ...(w.room && { room: true }) });
  }
  // Issue #303: an active Issue whose only reason to wait is a file held by another Issue uses no room, is listed apart and keeps its place and its files
  // (when the holder is done it counts again, and resumes). A circle of file waits is resolved by the scheduler's order (the older Issue first).
  const settled = settleFileWaits(resumed.wait.filter((w) => w.clash && !foreign.some((f) => f.number === w.clash.with)).map((w) => ({ from: w.issue, to: w.clash.with, file: w.clash.file })));
  const fileWaiters = new Set(settled.waiting.map((l) => l.from));
  const busy = [...holding.map((it) => (fileWaiters.has(it.number) ? { ...it, fileWait: true } : it)), ...foreign];
  // What an Issue requires to be built (Issues #466 and #484); a list that would be empty is left out. A resumed Issue is checked like a new one (Issue #491).
  const requiredBy = (body) => {
    const [models, harnesses] = [requiredModels(body), requiredHarnesses(body)];
    return { ...(models.length && { models }), ...(harnesses.length && { harnesses }) };
  };
  const resume = resumed.start.map((it) => ({ ...(it.interrupted
    ? { issue: it.number, title: it.title, kind: 'interrupted', ...(it.first && { stepsDone: true }), branch: it.branch, key: it.interruptedKey, ...(it.leftIn && { uncommitted: true, worktree: it.leftIn }), ...(it.mainAt && { main: true, worktree: it.mainAt }) }
    : { issue: it.number, title: it.title, kind: 'request', url: urlOf.get(it.number), key: `resume:#${it.number}:${String(urlOf.get(it.number) ?? '').match(/(\d+)\D*$/)?.[1] ?? 'request'}` }), ...requiredBy(it.body) }));
  // Starts are weighed against what holds room and files now: the running work and every request that came back, also one that waits
  // for room or a shared file: it is active work again and will be resumed, so its room is not free (Issue #240). One that waits for an
  // open dependency cannot be worked yet and holds nothing.
  const bodyOf = new Map(mine.map((i) => [i.number, i.body]));
  const openCap = openCapOf(config, open, openPrs);
  const decide = () => {
    const watches = self ? runningPlayerWatches(ctx) : [];
    const offered = self ? offersSeen(ctx, watches) : null;
    const worker = self ? builtBy(ctx) : null;
    const routes = self ? Object.fromEntries(mine.map((i) => [i.number, routeFor({ required: routingRequirement(i.body), watches, worker: worker(i.number), self, offered: offered(i.number) })])) : {};
    // Issue #502: an Issue that no running watch (nor this session) can build is not scheduled, so it takes no room from one that can be.
    const heard = candidates.filter((it) => !self || routes[it.number] !== null);
    const awayUnheard = candidates.filter((it) => !heard.includes(it)).map((it) => ({ issue: it.number, title: it.title, kind: 'start', to: null }));
    for (const a of awayUnheard) waits.push({ issue: a.issue, why: noWatchText(routingRequirement(bodyOf.get(a.issue))) });
    if (self) {
      rememberHarnessWaits(ctx, [...candidates, ...toResume]
        .map((it) => ({ issue: it.number, harnesses: routingRequirement(it.body) }))
        .filter((w) => w.harnesses.length && !routeFor({ required: w.harnesses, watches })));
    }
    // Issue #505: what the other harness was already offered takes its room and files before anything is weighed for this one.
    const ready = afterReturns(heard);
    const taken = computer?.holds ? [] : ready.filter((it) => self && routes[it.number] !== self && offered(it.number) === routes[it.number]);
    const plan = schedule({ active: [...busy, ...taken], candidates: ready.filter((it) => !taken.includes(it)), limit, hold: Boolean(computer?.holds), toolHolders: [...toolHolders, ...taken.filter((it) => needsTool(it.body) !== null).map((it) => it.number)], toolNotes });
    const result = {
      limit,
      chosen,
      capacity: limit, // the names of before Issue #569, for a session with an older skill
      allowed: limit,
      used: atWork(busy),
      room: roomLeft(atWork(busy), limit),
      over: null,
      ...(computer && { computer }),
      ...(openCap && { heldByOpenCap: openCap }),
      active: active.filter((i) => !i.elsewhere).map((i) => ({ issue: i.number, title: i.title, effort: effortOf(i.body) })),
      elsewhere: active.filter((i) => i.elsewhere).map((i) => ({ issue: i.number, title: i.title, effort: effortOf(i.body), machine: i.elsewhere, activity: 'unverified', ...(i.handoff && { handoff: i.handoff }) })),
      paused: parkedAll.filter((p) => p.kind === 'paused').map((p) => ({ issue: p.number, title: p.title, effort: effortOf(p.body), reason: p.why, ...(p.hasWork && { filesFree: sharedFiles(p, mine) }) })).map(({ filesFree, ...p }) => (filesFree?.length ? { ...p, filesFree } : p)),
      parked: parkedAll.filter((p) => p.kind === 'parked').map((p) => ({ issue: p.number, title: p.title, effort: effortOf(p.body), why: p.why })),
      resume,
      waitsForFiles: settled.waiting.map((l) => ({ issue: l.from, file: l.file, holder: l.to, effort: effortOf(mine.find((i) => i.number === l.from)?.body) })),
      ...(active.some((i) => i.stepsWait) && { waitsForYou: active.filter((i) => i.stepsWait).map((i) => i.stepsWait) }),
      ...(settled.circles.length && { fileWaitCircles: settled.circles }),
      ...(loginCircles.length && { crossLoginCircles: loginCircles }),
      ...(returns.length && { returns }),
      start: [...plan.start, ...taken].sort((a, b) => a.number - b.number).map((i) => ({ issue: i.number, title: i.title, effort: effortOf(i.body), ...requiredBy(i.body) })),
      wait: [...plan.wait, ...waits].sort((a, b) => a.issue - b.issue).map((w) => ({ ...w, effort: effortOf(bodyOf.get(w.issue)), ...requiredBy(bodyOf.get(w.issue)) })),
      drafts,
    };
    rememberElsewhere(ctx, result.elsewhere);
    result.stalled = stalledOf({ result, facts, links: [...plan.wait, ...resumed.wait].filter((w) => w.clash).map((w) => ({ from: w.issue, to: w.clash.with, kind: 'file', file: w.clash.file })), openPrs, config });
    rememberStalled(ctx, result.stalled);
    if (self) {
      const away = [...awayUnheard, ...routePlan({ result, routes, self, bodyOf, requiredBy, titles: new Map(mine.map((i) => [i.number, i.title])) })];
      if (away.length) result.otherHarness = away.sort((a, b) => a.issue - b.issue);
    }
    if (limit !== null && result.used > limit) result.over = `${result.used} at work here and the limit is ${limit}: nothing new starts until there is room (${CHANGE_LIMIT})`;
    if (holds && self) {
      const mineNow = [...result.start, ...result.resume].map((x) => x.issue);
      rememberOffers(ctx, self, mineNow);
      // A watch keeps its place by itself; a session with no watch yet keeps it here, inside the same step.
      if (mineNow.length) keepPlayerPlace(ctx);
      forgetIfStopped(ctx, self);
    }
    return { ...result, routes, mine: mine.map((i) => i.number), titles: Object.fromEntries(mine.map((i) => [i.number, i.title])) };
  };
  return self ? withRouteLock(ctx, decide) : decide();
}

// --- effort (Issue #162, docs/design.md §24) -------------------------------------------------------------------------------------------

/** `huddle effort <n>` or `huddle effort --suggest <file>`. Read-only. Null when the arguments do not fit. */
function effortRequest(args) {
  if (args.length === 1 && isNumber(args[0]) && Number(args[0]) > 0) return { issue: Number(args[0]) };
  if (args.length === 2 && args[0] === '--suggest' && args[1]) return { suggest: args[1] };
  return null;
}

function planRequest(args) {
  if (!args.length) return null;
  const entries = args.map((arg) => arg.match(/^([a-z][a-z0-9_-]*)=([a-z][a-z0-9_-]*)$/i));
  if (entries.some((entry) => !entry)) return null;
  return Object.fromEntries(entries.map((entry) => [entry[1].toLowerCase(), entry[2].toLowerCase()]));
}

const pricesRequest = (args) => args.length === 0 ? { json: false } : args.length === 1 && args[0] === '--json' ? { json: true } : null;
const personalPlansPath = (ctx) => path.join(ctx.sharedDir, 'plans.json');
function personalPlans(ctx) {
  try {
    const saved = JSON.parse(ctx.readFile(personalPlansPath(ctx)) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}

async function planCommand({ args, ctx }) {
  const saved = { ...personalPlans(ctx), ...planRequest(args) };
  ctx.writeFile(personalPlansPath(ctx), JSON.stringify(saved, null, 2));
  ctx.out(`Saved plans: ${Object.entries(saved).map(([tool, plan]) => `${tool}=${plan}`).join(', ')}`);
  return 0;
}

async function prices({ args, config, ctx }) {
  const request = pricesRequest(args);
  const api = await loadPrices({ fetch: ctx.fetch, readFile: ctx.readFile, writeFile: ctx.writeFile, cachePath: path.join(ctx.sharedDir, 'prices.json'), now: ctx.now });
  const result = { api, plans: planTable(BUNDLED_PLANS, config.plans, personalPlans(ctx)) };
  if (request.json) ctx.out(JSON.stringify(result, null, 2));
  else {
    ctx.out(`API prices: ${api.source}, ${api.date}`);
    ctx.out(`Plans: ${result.plans.plans.map((p) => `${p.tool}=${p.plan} ($${p.monthly_usd}/month${p.seats ? ` × ${p.seats}` : ''})`).join('; ')}`);
    if (Object.keys(result.plans.personal).length) ctx.out(`Personal plans: ${Object.entries(result.plans.personal).map(([tool, plan]) => `${tool}=${plan}`).join(', ')}`);
  }
  return 0;
}

async function effort({ args, adapter, ctx }) {
  const request = effortRequest(args);
  if (request.suggest) {
    const text = ctx.readFile(request.suggest);
    if (text === null || text === undefined) throw new Error(`cannot read ${request.suggest}`);
    ctx.out(JSON.stringify(suggestEffort(text), null, 2));
    return 0;
  }
  const it = (await adapter.listOpenIssues()).find((i) => i.number === request.issue);
  if (!it) { ctx.out(`#${request.issue} is not an open Issue`); return 1; }
  const written = /^## Effort[ \t]*$/m.test(String(it.body ?? '').replace(/\r\n/g, '\n'));
  ctx.out(`#${it.number}: effort ${effortOf(it.body)} (${written ? 'from its «Effort» section' : 'the default: it has no «Effort» section'})`);
  return 0;
}

// --- models (Issue #468, docs/design.md §18) ----------------------------------------------------------------------------------------

function modelsRequest(args) {
  if (!isNumber(args[0]) || Number(args[0]) <= 0) return null;
  if (args.length === 1) return { issue: Number(args[0]), session: null };
  if (args.length === 3 && args[1] === '--session' && args[2].trim()) return { issue: Number(args[0]), session: args[2].trim() };
  return null;
}

// A line that cannot be a label is a mistake in the Issue, not a mismatch of the session (Issue #494): `models` and `harness` name it and exit 1.
const unreadableLine = (number, section, prefix, names) => `#${number} cannot read ${names.map((n) => `«${n}»`).join(', ')} under «${section}»: write one name per line (no comma or double quote, at most ${LABEL_MAX - prefix.length} characters)`;

// Prints the models an Issue requires; with `--session "<model>"` exits 1 with one line when the session's model is not one of them. Read-only.
async function models({ args, adapter, ctx }) {
  const request = modelsRequest(args);
  const it = (await adapter.listOpenIssues()).find((i) => i.number === request.issue);
  if (!it) { ctx.out(`#${request.issue} is not an open Issue`); return 1; }
  const unreadable = unlabelableModels(it.body);
  if (unreadable.length) {
    ctx.out(unreadableLine(it.number, 'Required model', MODEL_PREFIX, unreadable));
    return 1;
  }
  const required = requiredModels(it.body);
  if (request.session !== null && !modelMatches(required, request.session)) {
    ctx.out(`#${it.number} needs ${required.join(' | ')}; this session uses ${request.session}`);
    return 1;
  }
  ctx.out(required.length ? `#${it.number} requires: ${required.join(' | ')}` : `#${it.number} requires no specific model`);
  return 0;
}

// --- harness (Issue #486, docs/design.md §18) ----------------------------------------------------------------------------------------

// Prints the harnesses an Issue requires and exits 1 with one line when the one running the command (or `--session "<name>"`) is not one of
// them. The detected harness is `ctx.tool` (`toolOf` in main.mjs). Read-only.
async function harnessCommand({ args, adapter, ctx }) {
  const request = modelsRequest(args); // the same arguments as `models`
  const it = (await adapter.listOpenIssues()).find((i) => i.number === request.issue);
  if (!it) { ctx.out(`#${request.issue} is not an open Issue`); return 1; }
  const unreadable = unlabelableHarnesses(it.body);
  if (unreadable.length) {
    ctx.out(unreadableLine(it.number, 'Required harness', HARNESS_PREFIX, unreadable));
    return 1;
  }
  const required = requiredHarnesses(it.body);
  const session = request.session ?? (ctx.tool === 'codex' ? 'Codex' : 'Claude Code');
  if (!harnessMatches(required, session)) {
    ctx.out(`#${it.number} needs ${required.join(' | ')}; this session is ${session}`);
    return 1;
  }
  ctx.out(required.length ? `#${it.number} requires: ${required.join(' | ')}` : `#${it.number} requires no specific harness`);
  return 0;
}

// --- usage (Issue #229, docs/design.md §26) -----------------------------------------------------------------------------------------

function usageRequest(args) {
  let json = false;
  let since = null;
  let push = false;
  let team = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json' && !json) { json = true; continue; }
    if (args[i] === '--push' && !push) { push = true; continue; } // Issue #230
    if (args[i] === '--team' && !team) { team = true; continue; }
    if (args[i] === '--since' && since === null && /^\d{4}-\d{2}-\d{2}$/.test(args[i + 1] ?? '')) { since = args[++i]; continue; }
    return null;
  }
  if (push && (team || json || since)) return null;
  return { json, since, push, team };
}

function usageWorktrees(ctx) {
  const worktrees = new Map();
  try {
    const text = ctx.git?.(['worktree', 'list', '--porcelain', '-z'], { cwd: ctx.root }) ?? '';
    for (const block of String(text).split('\0\0')) {
      const fields = block.split('\0');
      const root = fields.find((field) => field.startsWith('worktree '))?.slice('worktree '.length);
      const branch = fields.find((field) => field.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length);
      if (root) worktrees.set(root, branch ?? null);
    }
  } catch { /* The current checkout is still included by collectUsage. */ }
  return worktrees;
}

/** This machine's token rows: the transcripts of this checkout and its worktrees, each branch resolved to its Issue. Local only. */
async function localUsage({ ctx, adapter, config = {} }) {
  const checkoutBranches = usageWorktrees(ctx);
  // Issue #266: `issueForBranch` sees only an open PR/MR, but by the time usage is read the PR/MR is merged. The newest merged ones into staging and
  // the default branch are read once, each with its own source branch; a branch that is not among them is asked for by name, so older work still counts.
  const bases = [...new Set([config.staging_branch, config.default_branch ?? 'main'].filter(Boolean))];
  let recent = null;
  const mergedIssue = async (branch) => {
    if (bases.includes(branch)) return null; // a release merge is not an Issue's branch
    if (!recent) {
      recent = new Map();
      try {
        const reviews = [];
        for (const base of bases) reviews.push(...await adapter.mergedReviews(base, { limit: 200 }));
        recent = mergedBranchIssues(reviews, { project: config.project, skip: bases });
      } catch { /* the merged PRs/MRs cannot be read now: those rows stay «no Issue» */ }
    }
    if (recent.has(branch)) return recent.get(branch);
    try {
      for (const base of bases) {
        const issue = mergedBranchIssues(await adapter.mergedReviews(base, { limit: 20, head: branch }), { project: config.project, skip: bases }).get(branch);
        if (issue) return issue;
      }
    } catch { /* unreadable now: no Issue */ }
    return null;
  };
  return (ctx.collectUsage ?? collectUsage)({
    root: ctx.root, worktrees: [...checkoutBranches.keys()], checkoutBranches, warn: (line) => ctx.err(line),
    issueForBranch: async (branch) => (await adapter.issueForBranch(branch)) ?? mergedIssue(branch),
  });
}

async function usage({ args, config, adapter, ctx }) {
  const request = usageRequest(args);
  // Issue #230: everybody's summary from the huddle-usage branch.
  if (request.team) {
    const read = ctx.readTeamUsage ?? (() => readTeamUsage({ run: gitRunner(ctx.root) }));
    const team = await read();
    const since = (rows) => rows.filter((row) => !request.since || row.day >= request.since);
    const result = { team: since(team.team), people: Object.fromEntries(Object.entries(team.people).map(([who, rows]) => [who, since(rows)])) };
    if (request.json) { ctx.out(JSON.stringify(result)); return 0; }
    const total = (rows) => rows.reduce((n, r) => n + r.input + r.output + r.cacheRead + r.cacheWrite + r.reasoning, 0);
    ctx.out([`Team: ${total(result.team)} tokens`, ...Object.entries(result.people).map(([who, rows]) => `  ${who}: ${total(rows)} tokens`)].join('\n'));
    return 0;
  }
  if (request.push) {
    // The Coach's privacy rule, checked before any transcript is read (review of PR #245): shared by itself only in a private or internal
    // repo (share_usage in huddle.json overrides that), and only when every push URL of origin is the configured project.
    const visibility = config.share_usage === undefined ? await adapter.repoVisibility().catch(() => 'unknown') : null;
    const share = config.share_usage === true || (config.share_usage === undefined && (visibility === 'private' || visibility === 'internal'));
    if (!share) {
      ctx.out(config.share_usage === false ? 'Usage not shared: share_usage is false in huddle.json.' : `Usage not shared: this repo is ${visibility}. Set "share_usage": true in huddle.json to share the numbers anyway.`);
      return 0;
    }
    const urls = (ctx.usageDestinations ?? (() => remotePushUrls(gitRunner(ctx.root))))();
    if (!pushGoesTo(urls, config)) {
      // Never print the URLs: an https URL may carry a credential (second review of PR #245).
      ctx.out(`Usage not shared: origin does not push only to ${config.project} (${urls.length ? `${urls.length} push URL${urls.length === 1 ? '' : 's'}, not all of them this project on its host and port` : 'it has no push URL'}).`);
      return 0;
    }
  }
  const collected = await localUsage({ ctx, adapter, config });
  const rows = collected.filter((row) => !request.since || row.day >= request.since);
  const result = { person: await adapter.me(), rows };
  if (request.push) { // Issue #230: this person's numbers to the huddle-usage branch (the checks above already passed)
    const push = ctx.pushUsage ?? ((a) => pushUsage({ ...a, run: gitRunner(ctx.root) }));
    await push({ person: result.person, rows });
    ctx.out(`Usage of ${result.person} shared on the huddle-usage branch (${rows.length} row${rows.length === 1 ? '' : 's'}, numbers only).`);
    return 0;
  }
  if (request.json) { ctx.out(JSON.stringify(result)); return 0; }
  const header = 'day         tool         model  issue     input  output  cacheRead  cacheWrite  reasoning';
  const line = (row) => `${row.day.padEnd(11)} ${row.tool.padEnd(12)} ${row.model.padEnd(6)} ${String(row.issue).padEnd(9)} ${String(row.input).padStart(6)} ${String(row.output).padStart(7)} ${String(row.cacheRead).padStart(10)} ${String(row.cacheWrite).padStart(11)} ${String(row.reasoning).padStart(10)}`;
  ctx.out([`Usage for ${result.person}:`, header, ...rows.map(line)].join('\n'));
  return 0;
}

// --- dashboard (Issue #232, docs/design.md §26) --------------------------------------------------------------------------------------

const dashboardRequest = (args) => (args.length === 0 ? { open: true } : args.length === 1 && args[0] === '--no-open' ? { open: false } : null);

/** One part of the dashboard, best effort: a read that fails is one line on stderr and the part is left empty, never the page. */
async function part(ctx, name, fn, fallback) {
  try { return await fn(); } catch (e) { ctx.err(`huddle dashboard: ${name} could not be read (${firstLine(e)})`); return fallback; }
}

/**
 * `huddle dashboard [--no-open]`: one private page for this repo, written to .huddle/dashboard/index.html and opened in the browser. Everything is read
 * here (the platform, the huddle-usage branch, the transcripts of this machine, the heartbeats); only the API prices come from the network, through ctx.fetch.
 */
async function dashboard({ args, config, adapter, ctx }) {
  const request = dashboardRequest(args);
  const now = ctx.now?.() ?? new Date();
  const rn = renamer(config);
  const me = await adapter.me();
  const local = await part(ctx, 'the usage of this machine', () => localUsage({ ctx, adapter, config }), []);
  const shared = await part(ctx, "the team's usage", () => (ctx.readTeamUsage ?? (() => readTeamUsage({ run: gitRunner(ctx.root) })))(), { people: {} });
  const people = { ...shared.people, [me]: mergeMine(shared.people?.[me], local) };
  if (!people[me].length) delete people[me];
  const prices = await part(ctx, 'the API prices', () => loadPrices({ fetch: ctx.fetch, readFile: ctx.readFile, writeFile: ctx.writeFile, cachePath: path.join(ctx.sharedDir ?? '.', 'prices.json'), now: ctx.now }), null);
  const open = await part(ctx, 'the open Issues', async () => (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) })), []);
  const base = config.staging_branch || config.default_branch || 'main';
  const merged = await part(ctx, 'the merged PRs', () => readMerged({ adapter, config, base }), []);
  const numbers = [...Object.values(people).flat().map((r) => r.issue), ...merged.flatMap((m) => m.issues)].filter((n) => Number.isInteger(n));
  const efforts = await part(ctx, 'the effort of the Issues', () => readEfforts({ adapter, numbers, open }), {});
  const model = buildModel({
    now, project: config.project, me, usage: { people }, prices,
    plans: planTable(BUNDLED_PLANS, config.plans, personalPlans(ctx)), efforts, merged,
    progress: (await part(ctx, 'the progress', () => readProgress({ adapter, ctx }, open), { result: { areas: [], total: { merged: 0, total: 0, remaining: 0, percent: null }, noArea: 0 } })).result,
    openIssues: open,
    queue: await part(ctx, 'what waits for the Coach', () => waitingItems({ config, adapter }), []),
    heartbeats: heartbeats(ctx),
    staged: config.staging_branch ? await part(ctx, 'the staging branch', () => stagedReport({ config, adapter, ctx }), null) : null,
    lastRelease: await part(ctx, 'the last release', async () => {
      const defaultBranch = config.default_branch ?? 'main';
      // One record: the newest release tag of the default branch. Its date is its commit's, and its PR is the one whose merge commit it is; a later
      // ordinary merge is not a release. No tag, no release.
      const tag = tryGit(ctx, ['describe', '--tags', '--abbrev=0', `origin/${defaultBranch}`])?.trim();
      if (!tag) return null;
      const sha = tryGit(ctx, ['rev-list', '-n', '1', tag])?.trim() || null;
      const mergedAt = sha ? tryGit(ctx, ['log', '-1', '--format=%cI', sha])?.trim() || null : null;
      const pr = sha ? (await adapter.mergedReviews(defaultBranch, { limit: 50 })).find((p) => p.mergeSha === sha) : null;
      return { tag, number: pr?.number ?? null, mergedAt };
    }, null),
  });
  const index = writeDashboard({ root: ctx.root, pluginRoot: ctx.pluginRoot, html: renderPage(model), writeFile: ctx.writeFile, copyFile: ctx.copyFile });
  ctx.out(`Dashboard written: ${index}`);
  if (request.open && ctx.openFile) ctx.openFile(index);
  return 0;
}

// --- unstick (Issue #470, docs/design.md §24) ------------------------------------------------------------------------------------------

/**
 * What `huddle unstick ...` asks for: `{ issue, json, fix, apply }` (`apply` is { id, value } of `--apply <id>[=<value>]`), or null when the arguments do not fit (the caller prints
 * the usage). `--fix` and `--apply` do not go together nor with `--json`, and `--apply` needs the Issue.
 */
function unstickRequest(args) {
  const rest = [...args];
  const take = (flag) => { const n = rest.filter((a) => a === flag).length; if (n) rest.splice(0, rest.length, ...rest.filter((a) => a !== flag)); return n; };
  const jsons = take('--json');
  const fixes = take('--fix');
  let apply = null;
  const at = rest.indexOf('--apply');
  if (at >= 0) {
    apply = parseApply(rest[at + 1]) ?? { id: String(rest[at + 1] ?? ''), value: null, unknown: true };
    if (rest[at + 1] === undefined || String(rest[at + 1]).startsWith('--') || rest.includes('--apply', at + 1)) return null;
    rest.splice(at, 2);
  }
  if (jsons > 1 || fixes > 1 || rest.length > 1 || (rest.length === 1 && !(isNumber(rest[0]) && Number(rest[0]) > 0))) return null;
  if ([jsons, fixes, apply ? 1 : 0].filter(Boolean).length > 1 || (apply && !rest.length)) return null;
  return { issue: rest.length ? Number(rest[0]) : null, json: jsons === 1, fix: fixes === 1, apply };
}

/** What `huddle unstick` reads: the findings of the open Issues (or of `only`), and the Issues it read. Writes nothing, to the platform or to disk. */
async function unstickFindings({ only, config, adapter, ctx }) {
  const rn = renamer(config);
  const open = (await adapter.listOpenIssues()).map((i) => ({ ...i, labels: i.labels.map(rn.toCore) }));
  if (only !== null && !open.some((i) => i.number === only)) return { missing: true };
  const openPrs = new Set(await adapter.openReviews());
  const issues = new Map(open.map((i) => [i.number, { open: true, merged: false }]));
  for (const n of new Set(open.flatMap((i) => dependsOn(i.body) ?? []))) {
    if (issues.has(n)) continue;
    try { issues.set(n, await adapter.issueState(n)); } catch (e) { if (!e?.notFound) throw e; } // not an Issue: absent from the map
  }
  let marks = {};
  try { marks = readWorkers(ctx, labelsFiles(ctx).workers); } catch { marks = {}; }
  const requests = new Map();
  const work = new Map();
  const holders = new Map();
  const interrupted = new Map();
  const steps = new Map();
  const parked = new Map();
  const resumedStarts = new Set();
  // For one Issue, the ones that share a file with it are read too: whether they are paused or parked decides if it waits for them.
  const files = new Set(allowedFilesOf(open.find((i) => i.number === only)?.body));
  for (const it of open.filter((i) => dependsOn(i.body) !== null && !needsTriage(i) && (only === null || i.number === only || allowedFilesOf(i.body).some((f) => files.has(f))))) {
    const [issueComments, ...reviewComments] = await Promise.all([adapter.comments(it.number), ...it.reviews.map((n) => adapter.comments(n, { review: true }))]);
    const commits = (await Promise.all(it.reviews.map((n) => adapter.reviewCommits(n)))).flat();
    const comments = [issueComments, ...reviewComments].flat();
    const request = requestState({ manager: config.ai_manager, comments, commits });
    requests.set(it.number, request);
    // Pause and parking as the labels pass reads them (Issue #515).
    const pause = newestPause(issueComments, { manager: config.ai_manager });
    if (pause && !pause.paused && pause.started) resumedStarts.add(it.number);
    const decision = waitsForDecision(it) && request === null;
    const { waiting } = statusOf({ deps: dependsOn(it.body), assigned: it.assignees.length > 0, review: reviewing(it, openPrs), request, decision, issues });
    const parkedFor = parkingOf({ it, pause, request, waiting, decision, openPrs });
    if (parkedFor) parked.set(it.number, { kind: parkedFor.kind, holds: await holdsFilesOf(adapter, it, commits, parkedFor) });
    // Started is «in progress» or «waits for you» in its place (Issue #546): an Issue that stopped for the person's steps is inspected the same way.
    if (!startedLabel(it.labels)) continue;
    // Issue #549: the person's steps, so work that waits for them on purpose is never offered to be resumed.
    steps.set(it.number, readSteps(issueComments, { manager: config.ai_manager }));
    const name = branchNameOf(it);
    let local = false;
    let last = null;
    if (name && ctx.git) {
      try { last = Number(String(ctx.git(['log', '-1', '--format=%ct', name], { cwd: ctx.root }) ?? '').trim()) * 1000 || null; local = last !== null; } catch { local = false; }
    }
    work.set(it.number, { branch: local || await branchPushed(adapter, it), commits: commits.length > 0, openPr: it.reviews.some((n) => openPrs.has(n)) });
    const mark = marks[it.number];
    const who = mark ? `a ${mark.tool ?? 'Huddle'} session (${mark.session ?? 'unknown'})` : 'a Player session';
    // Issues #514 and #515: work nobody is doing shows with or without a mark, by the rule of `huddle next`, while it has no open PR/MR and is not
    // paused, parked, waiting for a dependency, answered by a request or claimed by another machine.
    const idle = request !== 'pending' && !parkedFor && !waiting.length && !it.reviews.some((n) => openPrs.has(n))
      ? interruptedBranch({ it: { ...it, prCommits: commits.length }, ctx, config, mark }) : null;
    const claim = idle ? newestClaim(comments.filter((c) => it.assignees.some((a) => same(a, c.author)))) : null;
    // A read-only look: a machine that has no id yet gets none written, and no claim is its own.
    if (idle && (!claim || (!claim.handoff && claim.id === machineOf({ ...ctx, writeFile: () => {} }).id))) {
      interrupted.set(it.number, { branch: idle.name, worktree: idle.worktree, main: idle.main, uncommitted: idle.uncommitted, who });
    } else if (mark) {
      const activityAt = Math.max(last ?? 0, name && ctx.git ? treeSigns(ctx, name, it.body).at : 0);
      holders.set(it.number, { gone: workerGone({ mark, session: ctx.session?.id ?? null, activityAt, bootAt: bootMs(ctx), now: nowMs(ctx) }), who });
    }
  }
  const found = diagnose({ open, issues, openPrs, requests, work, holders, interrupted, steps, parked, resumedStarts, team: config.assignees ?? [] }).filter((f) => only === null || f.issue === only);
  return { found, open, issues, interrupted };
}

/**
 * `huddle unstick [<issue>] [--json]` (the Coach's login only): one finding for each stuck open Issue, with the cause in plain words, the fix and whether the
 * fix is safe (`nothing: true` in the JSON when there is no fix to apply, Issue #551). Read-only: it reads the platform and the local marks, and writes nothing to either (lib/core/unstick.mjs).
 * `--fix` applies the safe findings and `--apply <id>[=<value>]` one finding that needs the Coach's word (Issue #471, docs/design.md §24); see `applyFix`.
 */
async function unstick({ args, config, adapter, ctx }) {
  const { issue: only, json, fix, apply } = unstickRequest(args);
  if (!same(await adapter.me(), config.ai_manager)) { ctx.err('huddle unstick is for the Coach'); return 1; }
  if (apply?.unknown) { ctx.err(`huddle unstick: ${apply.id} is not a finding id or does not take a value; nothing changed`); return 1; }
  const read = await unstickFindings({ only, config, adapter, ctx });
  if (read.missing) { ctx.out(`#${only} is not an open Issue`); return 1; }
  const { found } = read;
  if (fix || apply) return applyFixes({ found: apply ? found.filter((f) => f.id === apply.id) : found.filter((f) => f.safe), interrupted: read.interrupted, only, apply, config, adapter, ctx });
  // Issue #551: a finding with nothing to apply carries `nothing: true`, so `/huddle-unstick` reports it and never asks the Coach about it.
  if (json) { ctx.out(JSON.stringify(found.map((f) => (FINDINGS[f.id]?.nothing ? { ...f, nothing: true } : f)), null, 2)); return 0; }
  if (!found.length) { ctx.out(only === null ? 'Nothing is stuck.' : `Nothing is stuck in #${only}.`); return 0; }
  for (const f of found) {
    ctx.out(`#${f.issue} ${f.id}: ${f.cause}`);
    ctx.out(`  Fix: ${f.fix}`);
    ctx.out(`  ${FINDINGS[f.id]?.nothing ? 'Nothing to apply: it waits for the person, not for a fix.' : f.safe ? 'Safe: it is reversible and inside Huddle\'s own state.' : 'Needs the Coach\'s word before it is done.'}`);
  }
  return 0;
}

/**
 * The fixes of `huddle unstick` (Issue #471): the findings of `found` (already read just now, so a fix that someone made meanwhile is not in it), one after another.
 * Each applied fix leaves one «🔧 Unstuck by the Coach» comment and runs `labels --issue <n>`. None merges, closes an Issue, edits a PR/MR or deletes a branch or work.
 */
async function applyFixes({ found, interrupted, only, apply, config, adapter, ctx }) {
  if (apply) {
    if (!found.length) { ctx.out(`#${only} has no current ${apply.id} finding; nothing changed.`); return 0; }
  } else if (!found.length) { ctx.out(only === null ? 'Nothing to fix: no safe finding.' : `Nothing to fix in #${only}: no safe finding.`); return 0; }
  let code = 0;
  for (const f of found) {
    try {
      const done = await applyFix({ f, value: apply?.value ?? null, left: interrupted.get(f.issue), config, adapter, ctx });
      ctx.out(`#${f.issue} ${f.id}: ${done}`);
    } catch (e) {
      ctx.err(`huddle unstick: #${f.issue} ${f.id}: ${e.refusal ?? e.message}; nothing changed.`);
      code = 1;
    }
  }
  return code;
}

const refuse = (text) => Object.assign(new Error(text), { refusal: text });

/** One fix. Returns the words of what was done, or throws a refusal (nothing was changed). */
async function applyFix({ f, value, left, config, adapter, ctx }) {
  const n = f.issue;
  const rn = renamer(config);
  const scoped = async () => {
    try { await labels({ args: ['--issue', String(n)], config, adapter, ctx }); } catch (e) { ctx.err(`huddle: could not run the labels for #${n}: ${e.message}`); }
  };
  const say = async (done) => { await adapter.postComment(n, fixComment(f, done)); };
  if (FINDINGS[f.id]?.nothing) throw refuse('it waits for the person\'s steps, there is nothing to apply');
  switch (f.id) {
    case 'labels':
    case 'stale-decision': {
      const done = 'ran the labels pass for this Issue, which takes off the labels that do not fit.';
      await say(done);
      await scoped();
      return done;
    }
    case 'empty-start': {
      const done = `took off «${rn.names.progress}» and put «${rn.names.assigned}» back: nothing was started.`;
      await say(done);
      await adapter.setLabels(n, [rn.names.assigned], [rn.names.progress]);
      try { clearWorker(ctx, labelsFiles(ctx).workers, n); } catch { /* the mark is only a hint */ }
      await scoped();
      return done;
    }
    case 'dead-dependency': {
      const issue = (await adapter.listOpenIssues()).find((i) => i.number === n);
      const listed = dependsOn(issue?.body) ?? [];
      const dead = [];
      for (const d of listed) {
        try { const s = await adapter.issueState(d); if (!s.open && !s.merged) dead.push(d); } catch (e) { if (!e?.notFound) throw e; dead.push(d); }
      }
      if (!dead.length) throw refuse('its dependencies are fine now');
      let add = null;
      if (value !== null) {
        add = Number(value);
        if (!isNumber(value) || add <= 0 || add === n) throw refuse(`${value} is not an Issue number to put in its place`);
        try { await adapter.issueState(add); } catch (e) { if (!e?.notFound) throw e; throw refuse(`#${add} is not an Issue (a PR/MR number, a typo or a deleted Issue)`); }
      }
      const done = add === null ? `took ${dead.map((d) => `#${d}`).join(', ')} out of «Depends on».` : `replaced ${dead.map((d) => `#${d}`).join(', ')} with #${add} in «Depends on».`;
      await adapter.updateIssue(n, { body: editDepends(issue.body, { remove: dead, add }) });
      await say(done);
      await scoped();
      return done;
    }
    case 'circle': {
      if (newestPause(await adapter.comments(n), { manager: config.ai_manager })?.paused) return 'it is already paused; nothing changed.';
      const done = `paused #${n}, so it stops waiting in the circle; huddle pause ${n} --off puts it back.`;
      await say(done);
      await putPause({ issue: n, off: false, reason: `broke a circular wait: ${f.cause}`, config, adapter, ctx });
      return done;
    }
    case 'gone-holder': {
      const done = 'released the claim of the session or machine that no longer answers. No branch and no commit was touched.';
      clearWorker(ctx, labelsFiles(ctx).workers, n);
      await say(done);
      await scoped();
      return done;
    }
    case 'interrupted': {
      // The comment is the whole fix: a request of the Coach, which `huddle next` offers as any other. Nothing on this machine changes.
      // Issue #517: `huddle next` offers a request only to an assignee of the team; with none, it would wait unseen and the finding would be gone.
      const issue = (await adapter.listOpenIssues()).find((i) => i.number === n);
      if (!(issue?.assignees ?? []).some((a) => config.assignees.some((t) => same(t, a)))) throw refuse('nobody in the team has this Issue, so no huddle next would offer the request: assign it to someone in the team first');
      const done = 'asked for it to be resumed: a Player session takes this request and goes on with the work. No branch, commit or file was touched.';
      await adapter.postComment(n, resumeComment(f, done, left));
      await scoped();
      return done;
    }
    case 'bad-assignee': {
      const issue = (await adapter.listOpenIssues()).find((i) => i.number === n);
      const bad = (issue?.assignees ?? []).filter((a) => !config.assignees.some((t) => same(t, a)));
      if (!bad.length) throw refuse('its assignees are in the team now');
      let to = null;
      if (value !== null) {
        to = config.assignees.find((t) => same(t, value));
        if (!to) throw refuse(`${value} is not in the team («assignees» of huddle.json), so the Issue cannot be given to them`);
      }
      const done = to === null ? `took ${bad.join(', ')} off the Issue.` : `took ${bad.join(', ')} off the Issue and gave it to ${to}.`;
      await say(done);
      for (const a of bad) await adapter.unassign(n, a);
      if (to !== null && !(issue.assignees ?? []).some((a) => same(a, to))) await adapter.assign(n, to);
      await scoped();
      return done;
    }
    default:
      throw refuse(`${f.id} has no fix`);
  }
}

const COMMANDS = { unstick, assign, models, harness: harnessCommand, role, language, machine, resume, pause, steps, conflicts, status, effort, usage, dashboard, plan: planCommand, prices, next, capacity: limit, limit, labels, land, tested, release, wait, take, asked, pending, queue, progress, areas, team, clean, packages, worktree, update: updateCommand, notice, hook };
const NEEDS_ISSUE = new Set(['wait', 'take', 'asked', 'assign']);
const testedFits = (args) => args.length === 1 && isNumber(args[0]);

export async function run(argv, ctx) {
  const [name, ...rawArgs] = argv;
  // Issue #415: `--wake-read` marks the skill's own first read from a wake; a bare next/queue run never clears the unread record.
  // Issue #417: with `--wait` the flag is accepted and ignored (design §19): it is stripped but clears nothing.
  const markable = name === 'next' || name === 'queue';
  ctx.wakeReadFlag = markable && !rawArgs.includes('--wait') && rawArgs.includes('--wake-read');
  const args = markable ? rawArgs.filter((a) => a !== '--wake-read') : rawArgs;
  if (name === 'doctor') return doctor(ctx);
  const command = COMMANDS[name];
  if (!command || (NEEDS_ISSUE.has(name) && !isNumber(args[0])) || (name === 'assign' && args.length > 2) || (name === 'pending' && args[0] !== undefined && !isNumber(args[0])) || (name === 'status' && statusRequest(args) === null) || (name === 'effort' && effortRequest(args) === null) || ((name === 'models' || name === 'harness') && modelsRequest(args) === null) || (name === 'usage' && usageRequest(args) === null) || (name === 'dashboard' && dashboardRequest(args) === null) || (name === 'plan' && planRequest(args) === null) || (name === 'prices' && pricesRequest(args) === null) || (name === 'next' && nextRequest(args) === null) || (name === 'labels' && labelsRequest(args) === null) || (name === 'queue' && queueRequest(args) === null) || (name === 'progress' && args.some((a) => a !== '--json')) || (name === 'areas' && areasRequest(args) === null) || (name === 'team' && teamRequest(args) === null) || (name === 'land' && landRequest(args) === null) || (name === 'tested' && !testedFits(args)) || (name === 'release' && releaseRequest(args) === null) ||(name === 'clean' && cleanRequest(args) === null) || (name === 'packages' && (args.length > 1 || args[0]?.startsWith('-'))) || (name === 'worktree' && (args.length !== 1 || !args[0] || args[0].startsWith('-'))) || (name === 'update' && updateRequest(args) === null) || (name === 'notice' && noticeRequest(args) === null) || (name === 'language' && args.length > 1) || (name === 'role' && (args.length > 1 || args.some((a) => ![...ROLES, '--asked', '--json'].includes(a)))) || (name === 'pause' && pauseRequest(args) === null) || (name === 'steps' && stepsRequest(args) === null) || (name === 'conflicts' && conflictsRequest(args) === null) || (name === 'unstick' && unstickRequest(args) === null) || (name === 'resume' && resumeRequest(args) === null) || (name === 'machine' && (args.length > 1 || !String(args[0] ?? 'x').trim()))) {
    ctx.err(USAGE);
    return 2;
  }
  const timed = name === 'hook'; // never get in the way of a session starting
  const quiet = timed || (name === 'clean' && args.includes('--quiet')); // the hook's clean process runs alone: it says nothing and fails silently
  try {
    if (name === 'notice') return await notice({ args, ctx }); // no config and no login needed
    if (name === 'machine') return machine({ args, ctx }); // files only (Issue #283)
    if (name === 'limit' || name === 'capacity') return await limit({ args, ctx, name }); // files only (Issue #568); `capacity` is its older name (Issue #569)
    if (name === 'resume') return resume({ args, ctx }); // files only (Issue #453)
    if (name === 'packages') return packages({ args, ctx }); // git and files only (Issue #576)
    if (name === 'status') return status({ args, ctx }); // files only: no config, no login, no network (Issue #181)
    if (name === 'update') return updateCommand({ args, ctx }); // files only: it has its own error for a missing huddle.json
    const config = loadConfigOf(ctx, !quiet);
    if (config.from_branch && !quiet) ctx.err(`huddle: this branch has no huddle.json; using the one on ${config.from_branch}`); // Issue #179
    const adapter = name === 'team' || name === 'clean' || name === 'worktree' || name === 'plan' || name === 'prices' ? undefined : await ctx.createPlatform(config); // local commands need no platform login
    const job = command({ args, config, adapter, ctx });
    if (!timed) return await job;
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(0), ctx.hookTimeoutMs ?? 45000); });
    // Output is buffered until the job ends, so a timeout never leaves half a JSON behind.
    return await Promise.race([job, timeout]).finally(() => clearTimeout(timer));
  } catch (e) {
    if (quiet) return 0;
    ctx.err(`huddle ${name}: ${e.message}`);
    return 1;
  }
}
