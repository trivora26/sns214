import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { demoReviewer, empty, ingest } from '../src/domain.js';

const contents = await readFile(new URL('./radar-cases.json', import.meta.url), 'utf8');
const fixture = JSON.parse(contents);
const cases = fixture.cases.map(({ id, expected, incident, issue, sameProject = false, rationale }) => {
  const state = empty();
  ingest(state, demoReviewer, { title: 'Historical incident', kind: 'incident', project: 'Alpha', text: incident });
  ingest(state, demoReviewer, { title: 'Current issue', kind: 'issue', project: sameProject ? 'Alpha' : 'Beta', text: issue });
  const discovery = state.discoveries[0];
  return { id, expected, actual: Boolean(discovery), rationale, matchedTerms: discovery?.evidence.overlap ?? [] };
});
const truePositive = cases.filter(({ expected, actual }) => expected && actual).length;
const falsePositive = cases.filter(({ expected, actual }) => !expected && actual).length;
const falseNegative = cases.filter(({ expected, actual }) => expected && !actual).length;
const trueNegative = cases.length - truePositive - falsePositive - falseNegative;
console.log(JSON.stringify({
  fixture: fixture.version,
  sha256: createHash('sha256').update(contents).digest('hex'),
  count: cases.length,
  truePositive, falsePositive, falseNegative, trueNegative,
  precision: truePositive / (truePositive + falsePositive),
  recall: truePositive / (truePositive + falseNegative),
  falsePositiveRate: falsePositive / (falsePositive + trueNegative),
  cases,
}, null, 2));
