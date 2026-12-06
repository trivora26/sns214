// The text a ruling leaves in organizational memory: what was proposed, how it was
// decided, by what, and which source text it rested on. Code writes the labels;
// model text is attributed to the role that produced it.

const names = { evidence_judge: 'Evidence Judge', technical_judge: 'Technical Judge', strategic_judge: 'Strategic Judge' };
export const outcomes = {
  APPROVED: 'APPROVED', APPROVED_WITH_CONDITIONS: 'APPROVED WITH CONDITIONS', DEFERRED: 'DEFERRED, NOT APPROVED', REJECTED: 'REJECTED, NOT APPROVED',
};
const role = (actor) => names[actor] ?? String(actor ?? 'unknown').replaceAll('_', ' ');
const list = (heading, items) => items.length ? [`${heading}:`, ...items.map((item) => `- ${item}`)] : [];

export function courtRecord({ row, verdict, assessments, evidence, conditions, closure, simulated }) {
  const label = outcomes[verdict.decision];
  const used = new Map(evidence.filter((item) => item.classification === 'quote_found' && item.sourceId && !item.actor)
    .map((item) => [`${item.sourceId}:${item.start}`, item]));
  const text = [
    `Court record for "${row.title}". Outcome: ${label}.`,
    `${simulated ? 'Simulated test output. ' : ''}Role opinions and judge assessments were written by AI models and are not independently verified. The outcome was computed by a fixed rule (${verdict.gate}) with a weighted score of ${verdict.score} out of 100.`,
    closure ? `Closed by reviewer ${closure.reviewer}, who did not propose it. Reviewer note: ${closure.summary}`
      : 'No work was authorized by this case.',
    `Proposal: ${row.brief.description}`,
    `Objective: ${row.brief.objective}`,
    `Expected outcome: ${row.brief.expectedOutcome}`,
    ...(row.brief.reason ? [`Reopened because: ${row.brief.reason}`, `New evidence stated by the proposer: ${row.brief.newEvidence}`] : []),
    ...list('Risks recorded', verdict.risks.slice(0, 12).map((risk) => `${risk.severity} ${risk.category} risk (${role(risk.actor)}): ${risk.text}`)),
    ...list('Judge assessments', assessments.map((entry) => `${role(entry.actor)} voted ${entry.decision} at ${entry.score}: ${entry.evidenceSummary}`)),
    ...list('Arguments for, as written by judges', verdict.approvedArguments),
    ...list('Arguments against, as written by judges', verdict.rejectedArguments),
    ...list('Conditions', conditions.map((condition) => `${condition.text} Evidence required: ${condition.verification}.${
      condition.evidence?.length ? ` Attested by ${condition.evidence[0].submittedBy}, not independently verified, reference ${condition.evidence[0].reference}.` : ''}`)),
    ...list('Source passages examined', [...used.values()].slice(0, 10).map((item) => `From "${item.title}": ${item.quote}`)),
  ].join('\n').slice(0, 20_000).toWellFormed();
  const suffix = ` · Court ${label} · ${row.id.slice(0, 8)}`;
  return {
    title: `${row.title.slice(0, 140 - suffix.length).toWellFormed()}${suffix}`,
    origin: simulated ? 'NEXUS COURT · simulated' : 'NEXUS COURT · model-assisted ruling',
    text,
    court: { caseId: row.id, decision: verdict.decision, simulated },
  };
}
