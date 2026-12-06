const adaptionModels = [
  ['gemma-4-26b-a4b-it', 'fast'], ['gemma-4-31b-it', 'reasoning'], ['glm-5.3-flash', 'fast'],
  ['glm-5.2', 'reasoning'], ['qwen3.5-397b', 'reasoning'], ['qwen3.8-27b', 'fast'],
  ['nemotron-SEA-LION-v4.8-120b-a12b', 'reasoning'], ['qwen-SEA-LION-v5-397b-a17b-plus', 'reasoning'],
  ['deepseek-v4-flash', 'fast'],
];
const ollamaModels = [
  ['llama3.1:8b', 'reasoning'], ['qwen3:8b', 'reasoning'], ['qwen3.5:0.8b', 'fast'],
  ['qwen3.5:2b', 'fast'], ['qwen3.5:4b', 'reasoning'],
];

// Groq's free tier allows about 8,000 tokens a minute per model, so the context is kept small.
const groqModels = [['openai/gpt-oss-120b', 'reasoning'], ['qwen/qwen3.8-27b', 'reasoning'], ['openai/gpt-oss-20b', 'fast']];
const groqEndpoint = 'https://api.groq.com/openai/v1/chat/completions';

export function registry({ env, adaption, allowOllama, simulated, groq }) {
  if (simulated) {
    return ['discussion', 'evidence', 'technical', 'strategy'].map((id) => ({
      provider: 'simulation', id, tags: ['reasoning', 'fast', 'long_context'], contextLimit: 131_072,
    }));
  }
  const entries = [];
  // A configured Groq key is Court's only hosted provider.
  if (groq) return groqModels.map(([id, tag]) => ({ provider: 'groq', id, tags: [tag], contextLimit: 22_000 }));
  if (adaption) {
    const inventory = [[adaption.model, 'reasoning'], ...adaptionModels.filter(([id]) => id !== adaption.model)];
    for (const [id, tag] of inventory) {
      entries.push({ provider: 'adaption', id, tags: [tag, 'long_context'], contextLimit: 131_072 });
    }
  }
  if (allowOllama && env.COURT_OLLAMA_ENABLED === 'true') {
    const configured = env.COURT_OLLAMA_MODELS?.split(',').map((id) => id.trim());
    for (const [id, tag] of ollamaModels) {
      if (!configured || configured.includes(id)) entries.push({ provider: 'ollama', id, tags: [tag], contextLimit: 32_768 });
    }
  }
  return entries;
}

const numeric = (value) => Number.isFinite(value) && value >= 0 ? value : undefined;
const header = (headers, key) => {
  const value = headers?.get(key);
  return value == null || value === '' ? undefined : numeric(Number(value));
};
const retryAfter = (headers) => {
  const value = headers?.get('retry-after');
  if (!value) return undefined;
  return numeric(Number(value)) === undefined ? numeric(Date.parse(value) - Date.now()) : Number(value) * 1000;
};

async function readResponse(response) {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 128_000) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
  } catch {
    return undefined;
  } finally {
    reader.releaseLock();
  }
}

// Which allowance refused the call: only a category and numbers, never the provider's wording.
export const groqMaxOutput = 1200;

async function groqLimit(response) {
  const message = String((await readResponse(response))?.error?.message ?? '');
  const kind = /\b(TPM|RPM|TPD|RPD)\b/.exec(message)?.[1]?.toLowerCase();
  const figure = (label) => numeric(Number(new RegExp(`${label}\\s+(\\d+)`).exec(message)?.[1]));
  return Object.fromEntries(Object.entries({ status: response.status, kind, limit: figure('Limit'), used: figure('Used'), requested: figure('Requested'),
    remainingTokens: header(response.headers, 'x-ratelimit-remaining-tokens'), remainingRequests: header(response.headers, 'x-ratelimit-remaining-requests') })
    .filter(([, value]) => value !== undefined));
}

async function invokeGroq(entry, { groq, request, instructions, input, signal }) {
  const response = await request(groqEndpoint, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groq.key}` },
    body: JSON.stringify({
      model: entry.id, temperature: 0, max_completion_tokens: groqMaxOutput, response_format: { type: 'json_object' },
      reasoning_effort: entry.id.startsWith('openai/') ? 'low' : 'none',
      messages: [{ role: 'system', content: instructions }, { role: 'user', content: input }],
    }),
  });
  const rate = { retryMs: retryAfter(response.headers) };
  // 413 is a request larger than the per-minute token allowance.
  if (!response.ok) {
    if ([429, 413].includes(response.status)) rate.limit = await groqLimit(response);
    // A request larger than the allowance fails the same way on every retry: stop and use a smaller packet or model.
    return { outcome: response.status === 429 ? 'rate_limit' : response.status === 413 ? 'context_limit' : [401, 403].includes(response.status) ? 'auth'
      : response.status === 404 ? 'unavailable' : response.status === 400 ? 'invalid_output' : 'provider_error', rate };
  }
  const data = await readResponse(response);
  if (!data) return { outcome: 'invalid_output', rate };
  return { text: data.choices?.[0]?.message?.content, rate, usage: { inputTokens: numeric(data.usage?.prompt_tokens),
    outputTokens: numeric(data.usage?.completion_tokens), totalTokens: numeric(data.usage?.total_tokens) } };
}

export async function invokeProvider(entry, { adaption, groq, request, instructions, input, signal }) {
  if (entry.provider === 'groq') return invokeGroq(entry, { groq, request, instructions, input, signal });
  const hosted = entry.provider === 'adaption';
  const url = hosted ? adaption.endpoint : 'http://127.0.0.1:11434/api/chat';
  const body = hosted ? {
    model: entry.id, instructions, input, store: false, temperature: 0, max_output_tokens: 8000,
  } : {
    model: entry.id, stream: false, format: 'json',
    messages: [{ role: 'system', content: instructions }, { role: 'user', content: input }],
    options: { temperature: 0, num_ctx: entry.contextLimit, num_predict: 2400 },
  };
  const response = await request(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(hosted && { Authorization: `Bearer ${adaption.key}` }) },
    signal,
    body: JSON.stringify(body),
  });
  const rate = {
    remaining: header(response.headers, 'x-ratelimit-remaining'),
    retryMs: retryAfter(response.headers),
  };
  if (!response.ok) {
    const outcome = response.status === 429 ? 'rate_limit' : [401, 403].includes(response.status) ? 'auth' :
      response.status === 404 ? 'unavailable' : 'provider_error';
    return { outcome, rate };
  }
  // The model output is bounded at the provider and again before JSON validation.
  const data = await readResponse(response);
  if (!data) return { outcome: 'invalid_output', rate };
  const messages = Array.isArray(data.output) ? data.output : [];
  const text = hosted ? messages.filter((item) => item?.type === 'message' && item?.role === 'assistant')
    .flatMap((item) => Array.isArray(item.content) ? item.content : [])
    .filter((item) => item?.type === 'output_text' && typeof item.text === 'string').map((item) => item.text).join('\n') : data?.message?.content;
  const usage = {
    inputTokens: numeric(hosted ? data?.usage?.input_tokens : data?.prompt_eval_count),
    outputTokens: numeric(hosted ? data?.usage?.output_tokens : data?.eval_count),
    totalTokens: numeric(data?.usage?.total_tokens),
  };
  return { text, usage, rate };
}

export function simulate(task, context) {
  const refs = (context.evidence ?? []).filter(({ classification }) => classification === 'quote_found').map(({ id }) => id);
  if (task.kind === 'submission') return {
    actor: task.actor, position: refs.length ? 'support' : 'uncertain',
    ...(task.actor === 'security_officer' && { securityReview: {
      disposition: 'no_critical_risk_found',
      threats: [
        { surface: 'Access path', finding: `Simulated check of who can reach: ${context.brief?.objective ?? 'the objective'}`.slice(0, 400), evidenceRefs: [] },
        { surface: 'Stored output', finding: `Simulated check of what is kept: ${context.brief?.expectedOutcome ?? 'the outcome'}`.slice(0, 400), evidenceRefs: [] },
      ],
      notAssessed: ['A simulation assesses nothing.'],
    } }),
    arguments: [{ text: 'The supplied record is sufficient for a simulated discussion.', evidenceRefs: refs.slice(0, 1) }],
    assumptions: ['This is a test opinion.'], risks: [], counterarguments: ['Feasibility remains to be checked.'],
    recommendation: 'Review the supplied record.', confidence: 60,
  };
  const exchange = { from: task.actor, to: task.counterpart, round: task.round };
  if (task.kind === 'challenge') return { ...exchange, point: 'Which evidence supports this conclusion?' };
  if (task.kind === 'response') return { ...exchange, reply: 'The test fixture represents the available evidence.', concedes: false };
  return {
    actor: task.actor, decision: refs.length ? 'APPROVED' : 'DEFERRED', score: refs.length ? 82 : 55,
    subscores: { evidence: refs.length ? 80 : 35, technical: 80, strategic: 82, execution: 80 },
    evidenceSummary: 'Simulated assessment of the supplied record.', strongestFor: 'A documented objective.',
    strongestAgainst: 'Independent validation is pending.', risks: [], conditions: [], confidence: 60, nextAction: 'Review the record.',
  };
}
