import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { demo, demoReviewer, findEvidence, ingest } from '../src/domain.js';
import { answer, modelConfig } from '../src/model.js';

const dataset = await readFile(new URL('./dataset.json', import.meta.url));
const { documents, cases } = JSON.parse(dataset);
const state = demo();
for (const [title, project, text] of documents) ingest(state, demoReviewer, { title, project, text, kind: 'report' });
const rows = [];
const rounds = 15;
const size = 5;
const normalize = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const matches = (entry, label) => entry.title.startsWith(label[0]) && normalize(entry.quote) === normalize(label[1]);
const conditions = [['keyword', true], ['contextual', false]];
const model = process.argv.includes('--model') ? modelConfig() : undefined;
if (process.argv.includes('--model') && !model) throw new Error('Configure a supported model before using --model.');
if (model) conditions.push(['modelSelected', false]);

for (const [system, baseline] of conditions) {
  for (const { question, followup, gold } of cases) {
    let evidence;
    const durations = [];
    for (let round = 0; round < rounds; round += 1) {
      const started = performance.now();
      evidence = findEvidence(state, question, { baseline, followup, limit: size });
      durations.push(performance.now() - started);
    }
    if (system === 'modelSelected') {
      const started = performance.now();
      const result = await answer(followup ? `Previous question: ${followup}\nFollow-up: ${question}` : question, evidence, model);
      evidence = result.citations;
      durations.splice(0, durations.length, performance.now() - started);
    }
    const rank = evidence.findIndex((entry) => gold.some((label) => matches(entry, label)));
    const verified = evidence.filter((entry) => {
      const source = state.sources.find((item) => item.id === entry.sourceId);
      const version = source.versions.find((item) => item.id === entry.versionId);
      return version.text.slice(entry.start, entry.end) === entry.quote;
    });
    rows.push({
      system, question, followup, gold,
      recall: gold.length ? gold.filter((label) => evidence.some((entry) => matches(entry, label))).length / gold.length : null,
      reciprocalRank: gold.length ? rank < 0 ? 0 : 1 / (rank + 1) : null,
      correctAbstention: gold.length ? null : !evidence.length,
      labelMatches: evidence.filter((entry) => gold.some((label) => matches(entry, label))).length,
      verified: verified.length,
      evidence: evidence.map(({ title, quote, number }) => ({ title, quote, number })),
      durations,
    });
  }
}

const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const means = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const average = (items, key) => means(items.flatMap((row) => row[key] === null ? [] : [Number(row[key])]));
const summary = {
  corpusSha256: createHash('sha256').update(dataset).digest('hex'),
  documents: state.sources.length,
  questions: cases.length,
  configuration: { retrievalLimit: size, rounds, model: model?.name ?? null, node: process.versions.node },
  systems: conditions.map(([system]) => {
    const items = rows.filter((row) => row.system === system);
    const times = items.slice(1).flatMap((row) => row.durations);
    const total = items.reduce((sum, row) => sum + row.evidence.length, 0);
    return {
      system, recallAt5: average(items, 'recall'), meanReciprocalRank: average(items, 'reciprocalRank'),
      unanswerableAbstention: average(items, 'correctAbstention'),
      labelPrecision: items.reduce((sum, row) => sum + row.labelMatches, 0) / total,
      citationResolution: items.reduce((sum, row) => sum + row.verified, 0) / total,
      medianMs: percentile(times, 0.5), p95Ms: percentile(times, 0.95),
    };
  }),
};
const output = new URL(model ? './results/model-' : './results/', import.meta.url);
await writeFile(fileURLToPath(output) + 'summary.json', JSON.stringify(summary, null, 2) + '\n');
await writeFile(fileURLToPath(output) + 'raw.jsonl', rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
console.log(JSON.stringify(summary, null, 2));
