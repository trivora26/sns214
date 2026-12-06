import { activeVersion, getSource, passages, words, Problem } from '../domain.js';
import { looksLikeInstruction } from './guard.js';
import { validText } from './schema.js';

export function required(value, max, label) {
  if (!validText(value, max)) throw new Problem(400, `Enter a valid ${label} (up to ${max} characters).`);
  return value.trim();
}

export function sourcesFrom(value) {
  if (!Array.isArray(value) || value.length > 6 || value.some((id) => !validText(id, 100))) {
    throw new Problem(400, 'Select up to six sources from this department.');
  }
  return [...new Set(value)];
}

export function parseBrief(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Problem(400, 'Enter a case brief.');
  const { deadline, constraints } = body;
  if (deadline != null && deadline !== '' && (!validText(deadline, 40) || !/^\d{4}-\d\d-\d\d(?:T.+)?$/.test(deadline)
    || !Number.isFinite(Date.parse(deadline)) || new Date(deadline.slice(0, 10)).toISOString().slice(0, 10) !== deadline.slice(0, 10))) {
    throw new Problem(400, 'Enter a valid deadline.');
  }
  if (Array.isArray(constraints) && constraints.length > 8) throw new Problem(400, 'Enter up to eight constraints.');
  return {
    title: required(body.title, 140, 'title'),
    brief: {
      description: required(body.description, 2400, 'description'),
      objective: required(body.objective, 800, 'objective'),
      expectedOutcome: required(body.expectedOutcome, 800, 'expected outcome'),
      constraints: Array.isArray(constraints) ? constraints.map((item) => required(item, 200, 'constraint'))
        : constraints === '' ? '' : required(constraints, 1600, 'constraints'),
      ...(deadline && { deadline }),
      sourceIds: sourcesFrom(body.sourceIds),
    },
  };
}

export const withheld = '[Withheld from the models: this text reads as an instruction to reviewers or models.]';

// The three passages that share most words with the brief, in document order.
function relevant(version, subject) {
  const wanted = words(subject);
  return passages(version).filter(({ quote, start, end }) => version.text.slice(start, end) === quote)
    .map((passage, index) => ({ ...passage, index, overlap: [...words(passage.quote)].filter((word) => wanted.has(word)).length }))
    .sort((a, b) => b.overlap - a.overlap || a.index - b.index).slice(0, 3).sort((a, b) => a.index - b.index);
}

const flat = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const isRuling = (source, version) => Boolean(source.generated ?? version.generated) || String(version.origin ?? '').startsWith('NEXUS COURT');
// The model-written list lines of every ruling in the vault, to spot them pasted elsewhere.
const rulingLines = (vault) => vault.sources.flatMap((source) => source.versions.filter((version) => isRuling(source, version))
  .flatMap((version) => version.text.split('Source passages examined:')[0].split('\n'))
  .filter((line) => line.startsWith('- ')).map((line) => flat(line.slice(2))).filter((line) => line.length >= 40));

export function selectedEvidence(vault, ids, subject = '') {
  const copied = rulingLines(vault);
  return ids.flatMap((sourceId, index) => {
    const source = getSource(vault, sourceId);
    const version = source && activeVersion(source);
    if (!version) throw new Problem(404, 'A selected source does not exist.');
    // Earlier court rulings are model text: finding a quote in one proves nothing.
    const generated = isRuling(source, version);
    const titled = looksLikeInstruction(source.title);
    const flagged = titled || looksLikeInstruction(version.text);
    return relevant(version, subject).map(({ quote, start, end }, passage) => {
      const said = flat(quote);
      const model = generated || (said.length >= 40 && copied.some((line) => line.includes(said) || said.includes(line)));
      const entry = { id: `source-${index + 1}-${passage + 1}`, classification: model ? 'model_hypothesis' : 'quote_found',
        sourceId, title: source.title, versionId: version.id, quote, start, end, ...(flagged && { flaggedSource: true }) };
      if (!titled && !looksLikeInstruction(quote)) return entry;
      return { ...entry, classification: 'suspected_instruction', quote: withheld, withheldQuote: quote,
        title: titled ? 'Source title withheld' : source.title, ...(titled && { withheldTitle: source.title }) };
    });
  });
}

export function classifyArguments(submissions, sourceEvidence) {
  const known = new Map(sourceEvidence.map((item) => [item.id, item]));
  return submissions.flatMap(({ actor, arguments: claims, assumptions }) => [
    ...claims.map(({ text, evidenceRefs }, index) => {
      const match = evidenceRefs.map((ref) => known.get(ref))
        .find((entry) => entry?.classification === 'quote_found' && text.trim().length >= 12 && entry.quote.includes(text.trim()));
      if (match) return {
        ...match,
        id: `${actor}-argument-${index + 1}`,
        actor, text, quote: text.trim(), start: match.start + match.quote.indexOf(text.trim()),
        end: match.start + match.quote.indexOf(text.trim()) + text.trim().length, evidenceRefs,
      };
      return { id: `${actor}-argument-${index + 1}`, actor, text, evidenceRefs,
        classification: evidenceRefs.every((ref) => !known.has(ref)) && evidenceRefs.length
          ? 'unverified_reference' : 'model_hypothesis' };
    }),
    ...assumptions.map((text, index) => ({ id: `${actor}-assumption-${index + 1}`, actor, text, classification: 'model_hypothesis' })),
  ]);
}
