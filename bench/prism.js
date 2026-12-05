import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { empty, ingest } from '../src/domain.js';
import { releasedDiscoveries, releasedEvidence } from '../src/prism-evidence.js';

const input = await readFile(new URL('./prism-cases.json', import.meta.url));
const data = JSON.parse(input);
const evidence = [data.package];
const discovery = data.discovery.map(({ id, relevant, incident }) => {
  const vault = empty();
  ingest(vault, { id: 'synthetic-author' }, { kind: 'incident', title: 'Historical incident', text: incident });
  return { id, expected: relevant, observed: releasedDiscoveries(vault, evidence).length > 0 };
});
const queries = data.queries.map(({ id, answerable, text }) =>
  ({ id, expected: answerable, observed: releasedEvidence(evidence, text).length > 0 }));

function score(items) {
  const count = (expected, observed) => items.filter((item) => item.expected === expected && item.observed === observed).length;
  const tp = count(true, true), fp = count(false, true), fn = count(true, false), tn = count(false, false);
  return { tp, fp, fn, tn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
}
console.log(JSON.stringify({
  fixtureSha256: createHash('sha256').update(input).digest('hex'),
  discovery: { ...score(discovery), cases: discovery }, queries: { ...score(queries), cases: queries },
}, null, 2));
