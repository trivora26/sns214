const debater = (focus, evidence, tag = 'reasoning') => ({ group: 'debater', focus, evidence, tag });
const judge = (focus, evidence) => ({ group: 'judge', focus, evidence, tag: 'reasoning' });
const police = (focus, evidence, decisions) => ({ group: 'police', focus, evidence, decisions });

export const roles = Object.freeze({
  visionary: debater('Identify the upside and the mechanism that would produce it.', 'Separate the supported upside from speculative second-order benefits.'),
  user_advocate: debater('Evaluate who benefits, who is excluded and what users must change.', 'Cite actual user observations when supplied. Label untested needs.', 'fast'),
  researcher: debater('Evaluate novelty and compare the proposal against existing approaches.', 'Cite comparisons in the supplied sources and state what cannot be checked without external research.', 'long_context'),
  ai_scientist: debater('Assess the empirical design, benchmarks and failure modes.', 'Identify missing controls and distinguish measured outcomes from predictions.'),
  architect: debater('Check component boundaries, dependencies, feasibility and rollback.', 'Ground dependency and capacity claims in supplied technical records.'),
  data_engineer: debater('Assess provenance, quality, retention and pipeline constraints.', 'Cite the supplied lineage, schema and data quality observations.', 'long_context'),
  ux_critic: debater('Inspect accessibility, cognitive load and recovery for difficult flows.', 'Distinguish observed usability evidence from design hypotheses.', 'fast'),
  security_officer: debater('Assess trust boundaries, least privilege, privacy and failure impact. Flag critical security or privacy risk explicitly.', 'Support risks with supplied evidence or clearly label them as hypotheses.'),
  strategist: debater('Compare opportunity cost, adoption incentives and strategic fit.', 'Cite stated constraints and metrics. Label market claims that cannot be checked.'),
  opposition: debater('Present the strongest countercase and a viable alternative.', 'Use contradictory evidence when available and state what would change your position.'),
  evidence_judge: judge('Judge provenance, contradictions, and whether the evidence supports the claims.', 'Distinguish verified quotes from assumptions and unverified references.'),
  technical_judge: judge('Judge feasibility, security, privacy and whether delivery risks can be resolved.', 'Check proposed mechanisms against technical evidence and surface dependencies.'),
  strategic_judge: judge('Judge strategic fit, novelty, opportunity cost and execution responsibility.', 'Compare expected outcomes against available benchmarks, constraints and owners.'),
  scope_police: police('Check task scope/condition membership.', 'Use only the persisted verdict scope and condition identifiers.', ['PASS', 'STOP']),
  compliance_police: police('Check authorization, department, provider gate and critical risks.', 'Use the authenticated case scope, invocation trail and verdict risk gate.', ['PASS', 'STOP']),
  execution_police: police('Check the existence of required human evidence.', 'Use reviewer evidence with a matching kind, summary and reference.', ['PASS', 'STOP']),
});

export const debaters = Object.keys(roles).filter((actor) => roles[actor].group === 'debater');
export const judges = Object.keys(roles).filter((actor) => roles[actor].group === 'judge');
export const policeActors = Object.keys(roles).filter((actor) => roles[actor].group === 'police');

// Both directions are potential challenges. The workflow chooses among these pairs by disagreement.
export const candidates = [
  ['visionary', 'opposition'], ['user_advocate', 'ux_critic'], ['researcher', 'strategist'],
  ['ai_scientist', 'data_engineer'], ['architect', 'security_officer'], ['strategist', 'opposition'],
  ['user_advocate', 'architect'], ['researcher', 'visionary'], ['security_officer', 'ai_scientist'],
];
