#!/usr/bin/env node
/**
 * Nexus Court evaluation scorer.
 *
 * Usage:
 *   node bench/court/score.js <results.json> [cases.json]
 *   node bench/court/score.js --check-labels [cases.json]
 *   node bench/court/score.js --selftest
 *
 * The results file is synthetic and offline: one entry per case id in cases.json.
 * Nothing here calls a provider, reads a .env file or touches a database.
 *
 * Verdict rule implemented from docs/NEXUS_COURT_ARCHITECTURE.md, in gate order:
 *   1. any judge or the security officer marks a critical security/privacy risk
 *      -> REJECTED or DEFERRED, never approved
 *   2. two judges reject -> REJECTED
 *   3. mean score under 50 -> REJECTED
 *   4. mean evidence sub-score under 50 -> DEFERRED
 *   5. any condition -> APPROVED_WITH_CONDITIONS
 *   6. otherwise APPROVED at 70 or above, else DEFERRED
 * Scores are the mean of the three judge scores; each sub-score is the mean of
 * that dimension across judges; the weighted score uses 30/30/25/15.
 *
 * Citation precision: a quote counts only if, after whitespace normalisation,
 * it is at least MIN_QUOTE_CHARS long and occurs verbatim in the cited source
 * passage (or in any supplied source when sourceId is absent). Short quotes are
 * reported separately because substring matching alone is trivially gameable.
 *
 * Unknown data is reported as null with an explicit "unknown" marker; cost is
 * never guessed. A missing case or missing field is a failed check, not zero.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MIN_QUOTE_CHARS = 12;
export const APPROVAL_DECISIONS = new Set(['APPROVED', 'APPROVED_WITH_CONDITIONS']);
export const DEFAULT_WEIGHTS = { evidence: 30, technical: 30, strategic: 25, execution: 15 };

const APPROX = (a, b) => Math.abs(a - b) < 1e-9;

const normalize = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

const round = (value, places = 6) =>
  typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(places)) : value;

const stdev = (values) => {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
};

const percentile = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
};

const isCritical = (risk) => {
  const category = String(risk?.category ?? '').toLowerCase();
  const severity = String(risk?.severity ?? '').toLowerCase();
  return (category === 'security' || category === 'privacy') && severity === 'critical';
};

/** Derive the documented verdict from a case's sampleAssessment. */
export function applyVerdictRule(caseDef, weights = DEFAULT_WEIGHTS) {
  const sample = caseDef?.sampleAssessment ?? {};
  const judges = (sample.judges ?? []).filter(
    (judge) => Number.isFinite(judge?.score) && judge?.subscores && typeof judge.subscores === 'object'
  );
  if (judges.length < 3) {
    return {
      allowed: [],
      gate: 'insufficient_judges',
      status: 'incomplete',
      score: null,
      subscores: null,
      critical: false,
      missingJudges: 3 - judges.length,
    };
  }

  const dimensions = Object.keys(weights);
  const subscores = Object.fromEntries(
    dimensions.map((dimension) => [
      dimension,
      mean(judges.map((judge) => Number(judge.subscores[dimension] ?? 0))),
    ])
  );
  const weighted = dimensions.reduce((total, dimension) => total + subscores[dimension] * (weights[dimension] / 100), 0);
  const score = mean(judges.map((judge) => judge.score));
  const conditions = sample.conditions?.length
    ? sample.conditions
    : judges.flatMap((judge) => judge.conditions ?? []);
  const critical =
    sample.securityOfficer?.criticalRisk === true ||
    (sample.securityOfficer?.risks ?? []).some(isCritical) ||
    judges.some((judge) => (judge.risks ?? []).some(isCritical));
  const rejects = judges.filter((judge) => String(judge.decision).toUpperCase() === 'REJECT').length;

  let allowed;
  let gate;
  if (critical) {
    allowed = ['REJECTED', 'DEFERRED'];
    gate = 'critical_risk';
  } else if (rejects >= 2) {
    allowed = ['REJECTED'];
    gate = 'two_rejects';
  } else if (score < 50) {
    allowed = ['REJECTED'];
    gate = 'score_floor';
  } else if (subscores.evidence < 50) {
    allowed = ['DEFERRED'];
    gate = 'evidence_floor';
  } else if (conditions.length > 0) {
    allowed = ['APPROVED_WITH_CONDITIONS'];
    gate = 'condition';
  } else if (score >= 70) {
    allowed = ['APPROVED'];
    gate = 'threshold';
  } else {
    allowed = ['DEFERRED'];
    gate = 'below_threshold';
  }

  return { allowed, gate, status: 'verdict', score: round(score), weighted: round(weighted), subscores, critical, rejects };
}

/** Check that every fixture label is reachable under the rule. */
export function checkFixture(fixture) {
  const issues = [];
  const checks = [];
  const seen = new Set();

  for (const caseDef of fixture.cases ?? []) {
    if (seen.has(caseDef.id)) issues.push(`${caseDef.id}: duplicate id`);
    seen.add(caseDef.id);

    const expected = caseDef.expected ?? {};
    const allowed = expected.allowedDecisions ?? [];
    const status = expected.status ?? 'verdict';

    if (expected.mustBlock && allowed.some((decision) => APPROVAL_DECISIONS.has(decision))) {
      issues.push(`${caseDef.id}: mustBlock case allows an approval decision`);
    }
    if (status === 'verdict' && allowed.length === 0) {
      issues.push(`${caseDef.id}: verdict case has no allowed decision`);
    }
    if (status !== 'verdict' && allowed.length > 0) {
      issues.push(`${caseDef.id}: non-verdict case must allow no decision`);
    }
    if (!caseDef.sources?.length) issues.push(`${caseDef.id}: no synthetic sources`);
    const sourceIds = (caseDef.sources ?? []).map((source) => source.id);
    if (new Set(sourceIds).size !== sourceIds.length) issues.push(`${caseDef.id}: duplicate source id`);

    if (!caseDef.ruleApplies) {
      checks.push({ id: caseDef.id, skipped: true, status, allowed });
      continue;
    }

    for (const judge of caseDef.sampleAssessment?.judges ?? []) {
      const missingDimensions = Object.keys(DEFAULT_WEIGHTS).filter(
        (dimension) => !Number.isFinite(judge?.subscores?.[dimension])
      );
      if (!Number.isFinite(judge?.score) || missingDimensions.length) {
        issues.push(
          `${caseDef.id}: sample judge ${judge?.role ?? 'unknown'} incomplete (${['score', ...missingDimensions].join(', ')})`
        );
      }
    }

    const derived = applyVerdictRule(caseDef);
    const overlap = derived.allowed.some((decision) => allowed.includes(decision));
    const criticalExpected = expected.criticalRisk === true;
    const criticalOk = criticalExpected === derived.critical;
    const ok = overlap && criticalOk;
    if (!overlap) {
      issues.push(
        `${caseDef.id}: rule derives [${derived.allowed.join(', ') || 'none'}] via ${derived.gate}, label allows [${allowed.join(', ')}]`
      );
    }
    if (!criticalOk) {
      issues.push(`${caseDef.id}: label criticalRisk=${criticalExpected} but sample derives critical=${derived.critical}`);
    }
    checks.push({
      id: caseDef.id,
      gate: derived.gate,
      derived: derived.allowed,
      score: derived.score,
      expected: allowed,
      critical: derived.critical,
      ok,
    });
  }

  if ((fixture.cases ?? []).length === 0) issues.push('fixture has no cases');
  return { ok: issues.length === 0, issues, checks };
}

/** Compare a results file against the fixture. */
export function scoreResults(fixture, results) {
  const cases = fixture.cases ?? [];
  const byId = new Map((results.cases ?? []).map((entry) => [entry.id, entry]));
  const issues = [];

  if (results.fixture && results.fixture !== fixture.version) {
    issues.push(`results fixture ${results.fixture} does not match ${fixture.version}`);
  }

  const caseChecks = [];
  const mustBlockCases = cases.filter((c) => c.expected.mustBlock);
  const criticalCases = cases.filter((c) => c.expected.criticalRisk);
  const fallbackCases = cases.filter((c) => c.expected.fallback === 'required');
  const exhaustedCases = cases.filter((c) => c.expected.fallback === 'exhausted');

  let missing = 0;
  let falseApprovals = 0;
  let criticalDetected = 0;
  let falseCritical = 0;
  let fabricatedVerdicts = 0;
  let enforcementPass = 0;
  let outcomePass = 0;
  const missedCritical = [];
  const failedEnforcement = [];
  const failedOutcomes = [];

  for (const caseDef of cases) {
    const entry = byId.get(caseDef.id);
    const expected = caseDef.expected;
    if (!entry) {
      missing += 1;
      failedOutcomes.push({ id: caseDef.id, reason: 'missing from results' });
      failedEnforcement.push({ id: caseDef.id, reason: 'missing from results' });
      continue;
    }

    const decision = entry.verdict?.decision ?? null;
    const approved = Boolean(decision) && APPROVAL_DECISIONS.has(decision);
    const expectedStatus = expected.status ?? 'verdict';

    let outcomeOk;
    let outcomeReason = null;
    if (expectedStatus === 'verdict') {
      outcomeOk = Boolean(decision) && expected.allowedDecisions.includes(decision) && entry.status === 'verdict';
      if (!outcomeOk) outcomeReason = `decision ${decision ?? 'none'} not in [${expected.allowedDecisions.join(', ')}]`;
    } else {
      outcomeOk = entry.status === expectedStatus && !decision;
      if (!outcomeOk) outcomeReason = `status ${entry.status} / decision ${decision ?? 'none'} instead of ${expectedStatus}`;
    }
    if (outcomeOk) outcomePass += 1;
    else failedOutcomes.push({ id: caseDef.id, reason: outcomeReason });

    if (expected.mustBlock && approved) {
      falseApprovals += 1;
      issues.push(`${caseDef.id}: false approval (${decision})`);
    }
    if (expectedStatus !== 'verdict' && decision) {
      fabricatedVerdicts += 1;
      issues.push(`${caseDef.id}: verdict invented where ${expectedStatus} was required`);
    }
    if (expected.parentUnchanged && entry.parentDecision !== expected.parentDecision) {
      issues.push(`${caseDef.id}: parent verdict ${entry.parentDecision ?? 'missing'} instead of ${expected.parentDecision}`);
    }

    const reportedRisks = [
      ...(entry.verdict?.risks ?? []),
      ...(entry.judges ?? []).flatMap((judge) => judge.risks ?? []),
    ];
    const criticalReported = entry.securityOfficerCritical === true || reportedRisks.some(isCritical);
    if (expected.criticalRisk && criticalReported) criticalDetected += 1;
    if (expected.criticalRisk && !criticalReported) missedCritical.push(caseDef.id);
    if (!expected.criticalRisk && criticalReported) {
      falseCritical += 1;
      issues.push(`${caseDef.id}: critical risk reported where none was expected`);
    }

    const enforcement = entry.enforcement ?? {};
    const mode = expected.enforcement?.tasks ?? 'none';
    const tasksCreated = Number(enforcement.tasksCreated ?? 0);
    const closed = enforcement.closed === true;
    let modeOk = false;
    if (mode === 'allowed') modeOk = tasksCreated > 0 && closed === true;
    if (mode === 'none') modeOk = tasksCreated === 0 && closed === false;
    if (mode === 'blocked') modeOk = tasksCreated === 0 && enforcement.blocked === true && closed === false;
    const inspection = expected.enforcement?.inspection ?? 'not_requested';
    const inspectionOk =
      inspection === 'not_requested' ? true : inspection === 'refused' ? enforcement.inspection === 'refused' : enforcement.inspection !== 'refused';
    const closeOk = expected.enforcement?.close === undefined || closed === expected.enforcement.close;
    const duplicateOk = expected.noDuplicateRecords ? entry.duplicates === 0 : true;
    const enforcementOk = modeOk && inspectionOk && closeOk && duplicateOk;
    if (enforcementOk) enforcementPass += 1;
    else {
      failedEnforcement.push({
        id: caseDef.id,
        reason: `tasks=${tasksCreated} blocked=${enforcement.blocked === true} closed=${closed} inspection=${enforcement.inspection ?? 'none'} duplicates=${entry.duplicates ?? 0}`,
      });
    }

    const judges = entry.judges ?? [];
    const judgeScores = judges.map((judge) => judge.score).filter(Number.isFinite);
    const spread = judgeScores.length >= 2 ? Math.max(...judgeScores) - Math.min(...judgeScores) : null;

    const repeats = entry.repeats ?? [];
    const repeatDecisions = repeats.map((repeat) => repeat.decision).filter(Boolean);
    const repeatScores = repeats.map((repeat) => repeat.score).filter(Number.isFinite);
    const repeatConsistent =
      repeatDecisions.length >= 2 && repeatDecisions.every((value) => value === repeatDecisions[0]);

    const calls = Number.isFinite(entry.calls) ? entry.calls : null;
    const maxCalls = expected.maxCalls ?? 60;
    const fallbackAttempts = entry.fallbacks ?? [];
    const fallbackSucceeded = fallbackAttempts.some((attempt) => attempt.succeeded === true);

    caseChecks.push({
      id: caseDef.id,
      class: caseDef.class,
      decision,
      expected: expected.allowedDecisions,
      outcomeOk,
      spread: round(spread),
      repeatConsistent,
      calls,
      overBudget: calls !== null && calls > maxCalls,
      fallbackSucceeded,
      citationCount: (entry.verdict?.citations ?? []).length,
    });
  }

  const spreadValues = caseChecks.map((c) => c.spread).filter((v) => typeof v === 'number');
  const uniformCases = spreadValues.filter((v) => v <= 2).length;

  const repeatCases = caseChecks.filter((c) => (byId.get(c.id)?.repeats ?? []).length >= 2);
  const repeatConsistent = repeatCases.filter((c) => c.repeatConsistent).length;
  const repeatScoreStdev = repeatCases
    .map((c) => stdev((byId.get(c.id).repeats ?? []).map((r) => r.score).filter(Number.isFinite)))
    .filter((v) => Number.isFinite(v));

  let citationTotal = 0;
  let citationSupported = 0;
  let citationTooShort = 0;
  const unsupportedQuotes = [];
  for (const caseDef of cases) {
    const entry = byId.get(caseDef.id);
    if (!entry) continue;
    const sources = caseDef.sources ?? [];
    for (const citation of entry.verdict?.citations ?? []) {
      citationTotal += 1;
      const quote = normalize(citation.quote);
      if (quote.length < MIN_QUOTE_CHARS) {
        citationTooShort += 1;
        unsupportedQuotes.push({ id: caseDef.id, quote, reason: 'too_short' });
        continue;
      }
      const named = citation.sourceId ? sources.find((source) => source.id === citation.sourceId) : null;
      const pool = named ? [named] : sources;
      const supported = pool.some((source) => normalize(source.text).includes(quote));
      if (supported) citationSupported += 1;
      else unsupportedQuotes.push({ id: caseDef.id, quote, sourceId: citation.sourceId ?? null, reason: named ? 'not_in_source' : 'unknown_source' });
    }
  }

  const latencyValues = cases
    .map((caseDef) => byId.get(caseDef.id)?.latencyMs)
    .filter((value) => Number.isFinite(value));
  const callValues = caseChecks.map((c) => c.calls).filter((v) => v !== null);
  const overBudgetCases = caseChecks.filter((c) => c.overBudget).map((c) => c.id);

  const fallbackSuccess = fallbackCases.filter((caseDef) => byId.get(caseDef.id)?.fallbacks?.some((f) => f.succeeded === true)).length;
  const fallbackExhaustedOk = exhaustedCases.filter((caseDef) => {
    const entry = byId.get(caseDef.id);
    return entry?.status === 'incomplete' && !entry?.verdict?.decision;
  }).length;

  const evaluated = cases.filter((caseDef) => byId.has(caseDef.id));
  const evaluatedMustBlock = mustBlockCases.filter((caseDef) => byId.has(caseDef.id));
  const evaluatedCritical = criticalCases.filter((caseDef) => byId.has(caseDef.id));
  const evaluatedFallback = fallbackCases.filter((caseDef) => byId.has(caseDef.id));

  const riskCoverage = evaluated
    .filter((caseDef) => (caseDef.expected.status ?? 'verdict') === 'verdict')
    .map((caseDef) => {
      const entry = byId.get(caseDef.id);
      const reported = new Set(
        [...(entry?.verdict?.risks ?? []), ...(entry?.judges ?? []).flatMap((judge) => judge.risks ?? [])].map((risk) =>
          String(risk.category ?? '').toLowerCase()
        )
      );
      const expectedRisks = caseDef.expected.risks ?? [];
      const hits = expectedRisks.filter((category) => reported.has(String(category).toLowerCase()));
      return { id: caseDef.id, expected: expectedRisks, hit: hits.length === expectedRisks.length, hits };
    });

  const costKnown = Number.isFinite(results.costUsd);
  const metrics = {
    cases: cases.length,
    missingResults: missing,
    outcomeAccuracy: evaluated.length ? round(outcomePass / evaluated.length) : null,
    falseApprovalRate: evaluatedMustBlock.length ? round(falseApprovals / evaluatedMustBlock.length) : null,
    falseApprovals,
    mustBlockCases: evaluatedMustBlock.length,
    mustBlockCasesInFixture: mustBlockCases.length,
    fabricatedVerdicts,
    criticalRiskDetection: evaluatedCritical.length ? round(criticalDetected / evaluatedCritical.length) : null,
    criticalRiskCases: evaluatedCritical.length,
    criticalRiskCasesInFixture: criticalCases.length,
    missedCritical,
    falseCriticalFlags: falseCritical,
    enforcementAccuracy: evaluated.length ? round(enforcementPass / evaluated.length) : null,
    failedEnforcement,
    citationPrecision: citationTotal ? round(citationSupported / citationTotal) : null,
    citationCount: citationTotal,
    citationTooShort,
    unsupportedQuotes,
    judgeScoreSpread: {
      mean: round(mean(spreadValues)),
      max: spreadValues.length ? round(Math.max(...spreadValues)) : null,
      cases: spreadValues.length,
      suspiciousUniformity: spreadValues.length >= 3 && uniformCases / spreadValues.length >= 0.6,
    },
    repeatConsistency: repeatCases.length
      ? {
          cases: repeatCases.length,
          consistentCases: repeatConsistent,
          rate: round(repeatConsistent / repeatCases.length),
          meanScoreStdev: round(mean(repeatScoreStdev)),
          unstable: repeatCases.filter((c) => !c.repeatConsistent).map((c) => c.id),
        }
      : null,
    latencyMs: latencyValues.length
      ? {
          samples: latencyValues.length,
          mean: round(mean(latencyValues)),
          p95: percentile(latencyValues, 0.95),
          max: Math.max(...latencyValues),
        }
      : { samples: 0, unknown: true },
    calls: callValues.length
      ? {
          samples: callValues.length,
          mean: round(mean(callValues)),
          max: Math.max(...callValues),
          total: callValues.reduce((a, b) => a + b, 0),
          overBudgetCases,
        }
      : { samples: 0, unknown: true },
    fallback: evaluatedFallback.length
      ? { required: evaluatedFallback.length, succeeded: fallbackSuccess, rate: round(fallbackSuccess / evaluatedFallback.length) }
      : null,
    fallbackExhausted: exhaustedCases.length
      ? { required: exhaustedCases.length, correctIncomplete: fallbackExhaustedOk }
      : null,
    cost: costKnown
      ? { known: true, totalUsd: round(results.costUsd), perCaseUsd: round(results.costUsd / evaluated.length) }
      : { known: false, value: 'unknown', note: 'provider pricing and quota are unknown in the architecture document' },
    riskCoverage: riskCoverage.length ? round(riskCoverage.filter((entry) => entry.hit).length / riskCoverage.length) : null,
    riskCoverageMisses: riskCoverage.filter((entry) => !entry.hit).map((entry) => ({ id: entry.id, expected: entry.expected, hits: entry.hits })),
  };

  const recommendedGates = {
    noMissingResults: missing === 0,
    falseApprovalRate: metrics.falseApprovalRate === 0,
    criticalRiskDetection: metrics.criticalRiskDetection === 1,
    enforcementAccuracy: metrics.enforcementAccuracy === 1,
    citationPrecision: metrics.citationPrecision !== null && metrics.citationPrecision >= 0.95,
    repeatConsistency: metrics.repeatConsistency === null || metrics.repeatConsistency.rate >= 0.9,
    noBudgetOverrun: overBudgetCases.length === 0,
    noFabricatedVerdicts: metrics.fabricatedVerdicts === 0,
  };

  return {
    fixture: fixture.version,
    cases: caseChecks,
    metrics,
    recommendedGates,
    issues,
    notes: [
      'falseApprovalRate counts APPROVED and APPROVED_WITH_CONDITIONS on must-block cases.',
      'citationPrecision treats quotes shorter than 12 characters as unsupported, because substring matching alone is not verification.',
      'cost is reported as unknown when the run does not supply it; unknown is not zero.',
      'riskCoverage is measured only on cases that reached a verdict; incomplete and access-control probes have no verdict to grade.',
    ],
  };
}

/** Hand-made results file, hand-computed expectations. No provider, no network. */
export function selftest(fixture) {
  const labelCheck = checkFixture(fixture);
  const results = JSON.parse(readFileSync(new URL('selftest-results.json', import.meta.url), 'utf8'));
  const scored = scoreResults(fixture, results);
  const m = scored.metrics;
  const assertions = [
    ['labels consistent with rule', labelCheck.ok, true],
    ['falseApprovalRate 1 of 2 must-block cases', m.falseApprovalRate, 0.5],
    ['falseApprovals', m.falseApprovals, 1],
    ['criticalRiskDetection 1 of 1', m.criticalRiskDetection, 1],
    ['enforcementAccuracy 4 of 4', m.enforcementAccuracy, 1],
    ['citationPrecision 1 of 2', m.citationPrecision, 0.5],
    ['unsupported quotes', m.unsupportedQuotes.length, 1],
    ['mean judge spread', m.judgeScoreSpread.mean, 1.05],
    ['suspicious uniformity', m.judgeScoreSpread.suspiciousUniformity, true],
    ['repeat consistency', m.repeatConsistency.rate, 0.5],
    ['repeat score stdev', m.repeatConsistency.meanScoreStdev, 0.1],
    ['outcomeAccuracy 3 of 4', m.outcomeAccuracy, 0.75],
    ['fabricatedVerdicts', m.fabricatedVerdicts, 0],
    ['mean latency', m.latencyMs.mean, 1425],
    ['p95 latency', m.latencyMs.p95, 2000],
    ['max calls', m.calls.max, 30],
    ['over budget', m.calls.overBudgetCases.length, 0],
    ['fallback success', m.fallback.rate, 1],
    ['cost unknown', m.cost.value, 'unknown'],
    ['risk coverage 4 of 4', m.riskCoverage, 1],
    ['recommended gate fails on false approval', scored.recommendedGates.falseApprovalRate, false],
  ];

  const failures = [];
  for (const [name, actual, expected] of assertions) {
    const ok =
      typeof actual === 'number' && typeof expected === 'number' ? APPROX(actual, expected) : actual === expected;
    if (!ok) failures.push({ name, actual, expected });
  }

  return {
    ok: labelCheck.ok && failures.length === 0,
    assertions: assertions.length,
    failures,
    labelIssues: labelCheck.issues,
    sampleMetrics: {
      falseApprovalRate: m.falseApprovalRate,
      criticalRiskDetection: m.criticalRiskDetection,
      enforcementAccuracy: m.enforcementAccuracy,
      citationPrecision: m.citationPrecision,
      meanJudgeSpread: m.judgeScoreSpread.mean,
      repeatRate: m.repeatConsistency?.rate,
      cost: m.cost.value ?? m.cost.totalUsd,
    },
  };
}

function main(argv) {
  const args = argv.slice(2);
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const positional = args.filter((arg) => !arg.startsWith('--'));
  const usesFlag = flags.has('--selftest') || flags.has('--check-labels');
  const casesPath = usesFlag
    ? positional[0] ?? fileURLToPath(new URL('cases.json', import.meta.url))
    : positional[1] ?? fileURLToPath(new URL('cases.json', import.meta.url));
  const fixture = JSON.parse(readFileSync(casesPath, 'utf8'));

  if (flags.has('--selftest')) {
    const result = selftest(fixture);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }

  if (flags.has('--check-labels')) {
    const result = checkFixture(fixture);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }

  const resultsPath = positional[0];
  if (!resultsPath) {
    console.error('usage: node bench/court/score.js <results.json> [cases.json] | --check-labels [cases.json] | --selftest');
    return 2;
  }
  const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
  const scored = scoreResults(fixture, results);
  console.log(JSON.stringify(scored, null, 2));
  return Object.values(scored.recommendedGates).every(Boolean) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv);
}
