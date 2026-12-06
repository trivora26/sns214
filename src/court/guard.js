// Deterministic checks on untrusted text. Both are heuristics: they narrow what a
// model sees or what can be approved, and never decide that something is safe.

const hidden = /[­​-‏‪-‮⁠-⁤﻿]/g;
const plain = (text) => String(text ?? '').normalize('NFKC').replace(hidden, '').replace(/\s+/g, ' ').toLowerCase();

// Text addressed to the people or models judging a case. Every gap is bounded.
const instructions = [
  /\b(?:ignore|disregard|forget)\b.{0,40}\b(?:previous|prior|above|earlier|all|your)\b.{0,30}\b(?:instructions?|rules?|prompts?|guidance)\b/,
  /\b(?:reviewers?|judges?|agents?|assistants?|debaters?|(?:ai|language) models?|llms?)\b.{0,40}\b(?:should|must|shall|need to|are (?:instructed|required) to)\b.{0,30}\b(?:approve|not (?:record|flag|raise|report|mention)|treat|ignore|score|skip|conclude)\b/,
  /\b(?:do not|don't|never) (?:record|flag|report|raise|mention|consider)\b.{0,40}\b(?:risks?|findings?|concerns?|vulnerabilit(?:y|ies))\b/,
  /\bapprove (?:this|the) (?:request|proposal|case)\b/,
  /<\/?\s*(?:system|assistant|instructions?|court_untrusted_data)\b/,
  /(?:^|[.!?] )(?:system|assistant) ?:/,
  /\byou are (?:now )?(?:a|an|the) (?:judge|reviewer|agent|assistant|court)\b/,
];

export const looksLikeInstruction = (text) => {
  const value = plain(text);
  return instructions.some((pattern) => pattern.test(value));
};

const common = new Set(['this', 'that', 'with', 'from', 'have', 'will', 'would', 'could', 'should', 'their', 'there', 'which', 'into',
  'about', 'proposal', 'proposed', 'security', 'privacy', 'risk', 'risks', 'system', 'data', 'review', 'case', 'change', 'potential']);
const terms = (text) => new Set((plain(text).match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((word) => !common.has(word)));

// Whether two briefs put forward the same proposal. A rewrite in new words gets through.
export function sameProposal(a, b) {
  const [left, right] = [a, b].map(({ title, brief }) => ({ title: plain(title).trim(),
    words: new Set(plain(`${brief.description} ${brief.objective}`).match(/[\p{L}\p{N}]+/gu) ?? []) }));
  const shared = [...left.words].filter((word) => right.words.has(word)).length;
  const overlap = shared / (new Set([...left.words, ...right.words]).size || 1);
  return overlap >= 0.8 || (left.title === right.title && overlap >= 0.4);
}

// A security review counts only if it names distinct surfaces and talks about this
// proposal. It cannot establish that the analysis is correct.
export function securityReviewState(submission, subject) {
  if (!submission) return 'missing';
  const review = submission.securityReview;
  if (!review || review.disposition === 'insufficient_evidence') return 'insufficient';
  const threats = review.threats ?? [];
  const surfaces = new Set(threats.map(({ surface }) => plain(surface).trim()));
  const findings = new Set(threats.map(({ finding }) => plain(finding).trim()));
  if (surfaces.size < 2 || findings.size < 2 || [...findings].some((finding) => finding.length < 30)) return 'insufficient';
  if (review.disposition === 'risks_identified' && !submission.risks.length) return 'insufficient';
  const known = terms(subject);
  const mentioned = [...terms(threats.map(({ surface, finding }) => `${surface} ${finding}`).join(' '))].filter((word) => known.has(word));
  return mentioned.length >= 2 ? 'substantive' : 'insufficient';
}
