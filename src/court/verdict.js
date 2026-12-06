import { randomUUID } from 'node:crypto';
import { debaters, judges, policeActors } from './roles.js';

export const rules = Object.freeze({
  weights: Object.freeze({ evidence: 30, technical: 30, strategic: 25, execution: 15 }),
  rejectScore: 50, evidenceFloor: 50, individualEvidenceFloor: 40, approveScore: 70, rejectVotes: 2, judgeSpread: 30, minimumPositions: debaters.length,
});
export const accepted = (verdict) => ['APPROVED', 'APPROVED_WITH_CONDITIONS'].includes(verdict?.decision);
// Any critical risk vetoes approval, whatever its category and whoever raised it.
export const critical = ({ severity }) => severity === 'critical';
const distinct = (items) => [...new Set(items)];
export const kindKey = (kind) => kind.trim().toLowerCase();

// `coverage` says what was actually heard. A verdict never approves over a gap.
export function aggregate(assessments, debateRisks, brief, coverage = { securityReviewed: false, positions: 0 }) {
  const byActor = new Map(assessments.map((entry) => [entry.actor, entry]));
  if (!judges.every((actor) => byActor.has(actor))) return undefined;
  const panel = judges.map((actor) => byActor.get(actor));
  const means = Object.fromEntries(Object.keys(rules.weights).map((key) =>
    [key, panel.reduce((total, judge) => total + judge.subscores[key], 0) / panel.length]));
  const weighted = Object.entries(rules.weights).reduce((sum, [key, weight]) => sum + means[key] * weight, 0) / 100;
  const score = Math.round(weighted * 100) / 100;
  const risks = [...debateRisks, ...panel.flatMap((judge) => judge.risks.map((risk) => ({ ...risk, actor: judge.actor })))];
  const inherited = coverage.inheritedRisks ?? [];
  // Text that addressed reviewers was withheld from the models; a person has to look at it.
  const required = (coverage.flagged ?? []).length ? [{
    text: `Inspect the text withheld as a possible instruction (${coverage.flagged.join(', ')}) and confirm it did not steer this case.`,
    verification: 'injection_review',
  }] : [];
  const conditions = [...new Map([...required, ...panel.flatMap((judge) => judge.conditions)]
    .map(({ text, verification }) => [JSON.stringify([text, kindKey(verification)]), { text, verification }])).values()]
    .map((condition) => ({ id: randomUUID(), ...condition }));
  const judgeScores = panel.map(({ score: raw }) => raw);
  const spread = Math.max(...judgeScores) - Math.min(...judgeScores);
  let decision;
  let gate;
  if (inherited.length) [decision, gate] = ['REJECTED', 'inherited_critical_risk'];
  else if (risks.some(critical)) [decision, gate] = ['REJECTED', 'critical_risk'];
  else if (panel.filter((judge) => judge.decision === 'REJECTED').length >= rules.rejectVotes) [decision, gate] = ['REJECTED', 'two_judges_reject'];
  else if (!coverage.securityReviewed) [decision, gate] = ['DEFERRED', 'security_review_missing'];
  else if (coverage.securityInsufficient) [decision, gate] = ['DEFERRED', 'security_review_insufficient'];
  else if (!(coverage.positions >= rules.minimumPositions)) [decision, gate] = ['DEFERRED', 'insufficient_debate'];
  else if (spread >= rules.judgeSpread) [decision, gate] = ['DEFERRED', 'judge_score_spread'];
  else if (panel.some((judge) => judge.subscores.evidence < rules.individualEvidenceFloor)) [decision, gate] = ['DEFERRED', 'judge_evidence_below_minimum'];
  else if (weighted < rules.rejectScore) [decision, gate] = ['REJECTED', 'score_below_minimum'];
  else if (panel.filter((judge) => !accepted(judge)).length >= rules.rejectVotes) [decision, gate] = ['DEFERRED', 'judges_do_not_approve'];
  else if (means.evidence < rules.evidenceFloor) [decision, gate] = ['DEFERRED', 'evidence_below_minimum'];
  else if (weighted < rules.approveScore) [decision, gate] = ['DEFERRED', 'score_below_approval'];
  else if (conditions.length) [decision, gate] = ['APPROVED_WITH_CONDITIONS', 'conditions_required'];
  else [decision, gate] = ['APPROVED', 'score_meets_approval'];
  const approval = ['APPROVED', 'APPROVED_WITH_CONDITIONS'].includes(decision);
  return {
    decision, score, judgeScores: Object.fromEntries(panel.map(({ actor, score: raw }) => [actor, raw])),
    approvedArguments: distinct(panel.map((judge) => judge.strongestFor)),
    rejectedArguments: distinct(panel.map((judge) => judge.strongestAgainst)),
    dissent: panel.filter((judge) => accepted(judge) !== approval).map((judge) =>
      ({ actor: judge.actor, decision: judge.decision, reason: accepted(judge) ? judge.strongestFor : judge.strongestAgainst })),
    risks: [...inherited, ...risks], conditions: approval ? conditions : [],
    acceptanceCriteria: approval ? distinct([brief.expectedOutcome, ...conditions.map(({ text }) => text)]) : [],
    scope: approval ? distinct([brief.objective, brief.expectedOutcome].filter((text) => typeof text === 'string' && text.trim())) : [],
    reopening: approval ? [] : [gate === 'security_review_insufficient'
      ? 'A reviewer who did not propose this must reopen it with the evidence a security assessment needs.'
      : 'Submit new evidence addressing the recorded gate and reasons.'],
    gate,
  };
}

export function conditionsWithStatus(register, evidence, proposers) {
  const excluded = new Set([proposers].flat());
  return register.map(({ kindKey: requiredKind, ...condition }) => {
    const supporting = evidence.filter((item) => item.conditionId === condition.id && item.kindKey === requiredKind &&
      item.submittedRole === 'reviewer' && !excluded.has(item.submittedBy));
    return { ...condition, status: supporting.length ? 'ATTESTED' : 'PENDING',
      ...(supporting.length > 0 && { attestation: 'Attested by reviewer, not independently verified' }),
      evidence: supporting.map(({ kindKey: _kindKey, ...item }) => item) };
  });
}

export function inspect({ row, actor, verdict, tasks, conditions, invoked, router }) {
  const requiredConditionsPresent = verdict.decision !== 'APPROVED_WITH_CONDITIONS' ||
    (verdict.conditions.length > 0 && verdict.conditions.every(({ id }) => conditions.some((condition) => condition.id === id)));
  const scopePass = verdict.scope.some((text) => typeof text === 'string' && text.trim()) &&
    requiredConditionsPresent && tasks.every((task) => task.conditionId
    ? verdict.conditions.some(({ id, text }) => id === task.conditionId && text === task.text)
    : verdict.scope.includes(task.text));
  const compliancePass = actor.workspace === row.organization && actor.department === row.department &&
    ['contributor', 'reviewer'].includes(actor.role) &&
    !verdict.risks.some(critical) && invoked.every(({ provider }) => router.allowsProvider(provider));
  const executionPass = requiredConditionsPresent && conditions.every(({ status }) => status === 'ATTESTED');
  return [
    [scopePass, 'All tasks are within the verdict scope or its conditions.', 'The verdict scope, condition register or task scope failed validation.'],
    [compliancePass, 'Department, authorization, provider and risk checks passed.', 'Authorization, provider or critical-risk checks failed.'],
    [executionPass, verdict.conditions.length
      ? 'Required evidence was attested by an independent reviewer. It was not independently verified.'
      : 'The verdict set no conditions, so no evidence was required, attested or verified. The expected outcome has not been checked.',
    'A condition is missing the required reviewer evidence.'],
  ].map(([pass, yes, no], index) => ({ actor: policeActors[index], decision: pass ? 'PASS' : 'STOP', reason: pass ? yes : no }));
}
