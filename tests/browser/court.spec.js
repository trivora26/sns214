import { test, expect } from '@playwright/test';

const at = '2026-12-06T00:00:00.000Z';

function buildFixtures() {
  const cases = [
    {
      id: 'case-101',
      title: 'Dual-supplier API failback policy',
      status: 'enforcement',
      decision: 'APPROVED_WITH_CONDITIONS',
      score: 79,
      degraded: true,
      simulated: true,
      pendingConditions: 1,
      criticalRisks: 1,
      createdAt: at,
      updatedAt: at,
      parentCaseId: 'case-100',
    },
    {
      id: 'case-102',
      title: 'Edge cache TTL tightening',
      status: 'analysis',
      decision: null,
      score: null,
      degraded: false,
      simulated: true,
      pendingConditions: 0,
      criticalRisks: 0,
      createdAt: at,
      updatedAt: at,
    },
    {
      id: 'case-103',
      title: 'Vendor telemetry sharing',
      status: 'closed',
      decision: 'DEFERRED',
      gate: 'judge_score_spread',
      score: 68,
      degraded: false,
      simulated: false,
      pendingConditions: 0,
      criticalRisks: 0,
      createdAt: at,
      updatedAt: at,
    },
    {
      id: 'case-104',
      title: 'Legacy token deprecation',
      status: 'closed',
      decision: 'APPROVED',
      score: 86,
      degraded: false,
      simulated: false,
      pendingConditions: 0,
      criticalRisks: 0,
      createdAt: at,
      updatedAt: at,
    },
    {
      id: 'case-100',
      title: 'Initial failback proposal',
      status: 'incomplete',
      decision: null,
      score: null,
      degraded: true,
      simulated: false,
      pendingConditions: 0,
      criticalRisks: 1,
      createdAt: at,
      updatedAt: at,
    },
  ];

  const detail101 = {
    case: {
      id: 'case-101',
      title: 'Dual-supplier API failback policy',
      status: 'enforcement',
      decision: 'APPROVED_WITH_CONDITIONS',
      score: 79,
      degraded: true,
      simulated: true,
      createdBy: 'Synthetic buyer',
      createdAt: at,
      updatedAt: at,
      parentCaseId: 'case-100',
      reopenedCases: [{ id: 'case-105', title: 'Follow-up latency audit', status: 'registered' }],
      brief: {
        description: 'Introduce automated failback between primary and secondary suppliers when error rate exceeds 2%.',
        objective: 'Maintain 99.95% fulfillment continuity without unreviewed spend.',
        expectedOutcome: 'Failback executes within 15 minutes with audit logging.',
        constraints: 'No PII leaves the department; cap spend variance at 5%.',
        deadline: '2026-12-20',
        sourceIds: ['src-retry'],
      },
    },
    submissions: [
      { actor: 'visionary', model: 'sim-debater-a', position: 'Automated failback eliminates multi-hour outage queues.', arguments: [{ text: 'Dual-supplier routing cuts downtime.', evidenceRefs: ['ev-1'] }], assumptions: ['Secondary supplier maintains warm capacity'], risks: [{ text: 'Cost spike during failover', severity: 'medium', category: 'budget' }], counterarguments: ['Manual switchover is slower but cheaper'], recommendation: 'Approve', confidence: 88, simulated: true },
      { actor: 'user_advocate', model: 'sim-debater-a', position: 'Planners need predictable lead times.', arguments: [{ text: 'Consistent SLA protects downstream production.', evidenceRefs: ['ev-1'] }], assumptions: ['Planners receive status notices'], risks: [], counterarguments: [], recommendation: 'Approve', confidence: 81, simulated: true },
      { actor: 'researcher', model: 'sim-debater-b', position: 'Internal retry logs confirm 2% threshold aligns with past incidents.', arguments: [{ text: 'Matched against Production retry policy.', evidenceRefs: ['ev-1'] }], assumptions: [], risks: [{ text: 'Cannot check external vendor SLA uptime externally', severity: 'low', category: 'evidence' }], counterarguments: [], recommendation: 'Conditional', confidence: 74, simulated: true },
      { actor: 'ai_scientist', model: 'sim-debater-b', position: 'Threshold hysteresis avoids flapping.', arguments: [{ text: '15-minute cooldown prevents oscillation.', evidenceRefs: ['ev-3'] }], assumptions: ['Error telemetry updates every 60s'], risks: [], counterarguments: [], recommendation: 'Approve', confidence: 77, simulated: true },
      { actor: 'architect', model: 'sim-debater-a', position: 'Stateless circuit breaker fits existing gateway.', arguments: [{ text: 'Gateway already supports weighted upstreams.', evidenceRefs: ['ev-2'] }], assumptions: ['Health probe endpoint stays idempotent'], risks: [], counterarguments: [], recommendation: 'Approve', confidence: 84, simulated: true },
      { actor: 'data_engineer', model: 'sim-debater-b', position: 'Audit stream must tag supplier ID on every event.', arguments: [{ text: 'Ledger schema supports supplier tags.', evidenceRefs: ['ev-2'] }], assumptions: [], risks: [{ text: 'Unverified warehouse retention window', severity: 'low', category: 'data' }], counterarguments: [], recommendation: 'Conditional', confidence: 72, simulated: true },
      { actor: 'ux_critic', model: 'sim-debater-a', position: 'Surface active supplier state in planner briefing.', arguments: [{ text: 'Operators must know when failback is active.', evidenceRefs: ['ev-2'] }], assumptions: [], risks: [], counterarguments: [], recommendation: 'Approve', confidence: 79, simulated: true },
      { actor: 'security_officer', model: 'sim-debater-c', position: 'Scoped tokens required before automated failover.', arguments: [{ text: 'Separate supplier credentials prevent lateral access.', evidenceRefs: ['ev-1'] }], assumptions: [], risks: [{ text: 'Shared secret reuse across suppliers', severity: 'critical', category: 'security' }], counterarguments: ['Rotation adds setup work'], recommendation: 'Conditional', confidence: 90, simulated: true },
      { actor: 'strategist', model: 'sim-debater-a', position: 'Phased rollout balances resilience and spend cap.', arguments: [{ text: '5% variance ceiling preserves quarterly budget.', evidenceRefs: ['ev-2'] }], assumptions: [], risks: [], counterarguments: [], recommendation: 'Approve', confidence: 80, simulated: true },
    ],
    challenges: [
      { from: 'security_officer', to: 'visionary', round: 1, model: 'sim-debater-c', point: 'Automated failover cannot share credentials across suppliers.', simulated: true },
      { from: 'researcher', to: 'ai_scientist', round: 2, model: 'sim-debater-b', point: 'Telemetry lag assumption lacks a cited measurement.', simulated: true },
    ],
    responses: [
      { from: 'visionary', to: 'security_officer', round: 1, model: 'sim-debater-a', reply: 'Agreed — scoped credentials must be provisioned prior to activation.', concedes: true, simulated: true },
      { from: 'ai_scientist', to: 'researcher', round: 2, model: 'sim-debater-b', reply: 'The 60s interval is a model hypothesis pending ops verification.', concedes: false, simulated: true },
    ],
    evidence: [
      { id: 'ev-1', class: 'quote_found', sourceId: 'src-retry', actor: 'researcher', claim: 'Retry threshold set at 2% in policy.', quote: 'Trigger failback after sustained 2% error rate over 5 minutes.', simulated: true },
      { id: 'ev-2', class: 'user_assumption', actor: 'architect', claim: 'Gateway supports weighted upstreams.', text: 'Assumed from brief deployment notes.', simulated: true },
      { id: 'ev-3', class: 'model_hypothesis', actor: 'ai_scientist', claim: '15-minute cooldown prevents oscillation.', text: 'Model estimate without load test.', simulated: true },
      { id: 'ev-4', class: 'unverified_reference', actor: 'data_engineer', claim: 'External vendor SLA 99.99% uptime.', text: 'External PDF not supplied in department vault.', simulated: true },
    ],
    assessments: [
      { actor: 'evidence_judge', decision: 'APPROVED_WITH_CONDITIONS', score: 76, subscores: { evidence: 72, technical: 78, strategic: 80, execution: 74 }, evidenceSummary: 'Core policy quote found; telemetry interval remains a hypothesis.', strongestFor: 'Policy quote matches 2% threshold.', strongestAgainst: 'External SLA reference unverified.', risks: ['Unverified vendor SLA'], conditions: ['Verify supplier telemetry interval'], confidence: 82, nextAction: 'Submit credential isolation attestation.', model: 'sim-evidence-v1', simulated: true },
      { actor: 'technical_judge', decision: 'APPROVED_WITH_CONDITIONS', score: 81, subscores: { evidence: 75, technical: 88, strategic: 79, execution: 80 }, evidenceSummary: 'Gateway architecture sound once credentials are scoped.', strongestFor: 'Stateless circuit breaker avoids state corruption.', strongestAgainst: 'Critical secret-reuse risk requires hard gate.', risks: ['Shared secret reuse'], conditions: ['Enforce per-supplier scoped tokens'], confidence: 86, nextAction: 'Attach token isolation test reference.', model: 'sim-tech-v1', simulated: true },
      { actor: 'strategic_judge', decision: 'APPROVED_WITH_CONDITIONS', score: 80, subscores: { evidence: 74, technical: 82, strategic: 86, execution: 78 }, evidenceSummary: 'Aligns with continuity goal under 5% variance cap.', strongestFor: 'Eliminates prolonged fulfillment stalls.', strongestAgainst: 'Opposition role missing from final round.', risks: ['Budget drift if secondary rates spike'], conditions: ['Verify per-supplier scoped tokens'], confidence: 80, nextAction: 'Monitor first 30 days of variance.', model: 'sim-strat-v1', simulated: true },
    ],
    verdict: {
      decision: 'APPROVED_WITH_CONDITIONS',
      score: 79,
      judgeScores: { evidence_judge: 76, technical_judge: 81, strategic_judge: 80 },
      approvedArguments: ['2% threshold quoted from retry policy', '15-minute cooldown prevents flapping'],
      rejectedArguments: ['Unverified external SLA claim excluded'],
      dissent: ['Evidence Judge noted opposition role did not report before deliberation'],
      risks: [{ text: 'Shared secret reuse across suppliers', severity: 'critical', category: 'security' }],
      conditions: [{ id: 'cond-1', text: 'Attest per-supplier scoped tokens in staging', requiredType: 'security_review', verification: 'Attach staging token isolation test ID' }],
      acceptanceCriteria: ['Scoped tokens active per supplier', 'Audit events carry supplier ID'],
      scope: ['Procurement API gateway failback only'],
      reopening: ['Supplier error rate exceeds 5% after failback'],
      gate: 'conditions_required',
      simulated: true,
    },
    conditions: [
      { id: 'cond-1', text: 'Attest per-supplier scoped tokens in staging', requiredType: 'security_review', verification: 'Attach staging token isolation test ID', status: 'STOP', satisfied: false },
    ],
    tasks: [
      { id: 'task-1', title: 'Configure scoped failback tokens', scope: 'Procurement API gateway failback only', status: 'pending' },
    ],
    inspections: [
      { actor: 'scope_police', status: 'PASS', summary: 'All tasks remain inside Procurement API gateway failback scope.' },
      { actor: 'compliance_police', status: 'PASS', summary: 'Department scope and authorization verified.' },
      { actor: 'execution_police', status: 'STOP', stop: true, reason: 'Condition cond-1 lacks reviewer attestation.' },
    ],
    invocations: [
      { actor: 'evidence_judge', provider: 'simulation', model: 'sim-evidence-v1', outcome: 'ok', durationMs: 42, tokens: 0, retries: 0, fallback: false },
    ],
    audit: [
      { action: 'Case registered', actor: 'Synthetic buyer', at },
      { action: 'Verdict issued (APPROVED_WITH_CONDITIONS)', actor: 'verdict_gate', at },
    ],
    missing: [{ actor: 'opposition', reason: 'Timed out after 2 retries.' }],
    children: [{ id: 'case-105', title: 'Follow-up latency audit', status: 'registered' }],
    permissions: { advance: false, retry: false, attest: true, close: false, closeBlocked: 'A condition is missing the required reviewer evidence.', reopen: true },
  };

  const detail100 = {
    case: {
      id: 'case-100',
      title: 'Initial failback proposal',
      status: 'incomplete',
      degraded: true,
      simulated: false,
      createdAt: at,
      updatedAt: at,
      brief: { description: 'Initial draft.', objective: 'Continuity', expectedOutcome: 'Failover', constraints: '', sourceIds: [] },
    },
    submissions: [],
    challenges: [],
    responses: [],
    evidence: [],
    assessments: [
      { actor: 'evidence_judge', decision: 'DEFERRED', score: 58, subscores: { evidence: 55, technical: 60, strategic: 60, execution: 58 }, model: 'gemma-4-31b-it' },
    ],
    verdict: null,
    conditions: [],
    tasks: [],
    inspections: [],
    invocations: [],
    audit: [],
    missing: [{ actor: 'technical_judge', reason: 'Provider circuit breaker open.' }, { actor: 'strategic_judge', reason: 'Provider unavailable.' }],
  };

  const detail103 = {
    case: {
      id: 'case-103',
      title: 'Vendor telemetry sharing',
      status: 'verdict',
      decision: 'DEFERRED',
      score: 68,
      degraded: false,
      simulated: false,
      createdBy: 'Synthetic reviewer',
      createdAt: at,
      updatedAt: at,
      brief: { description: 'Share telemetry.', objective: 'Visibility', expectedOutcome: 'Faster triage', constraints: 'No PII', sourceIds: [] },
    },
    submissions: [],
    challenges: [],
    responses: [],
    evidence: [],
    assessments: [
      { actor: 'evidence_judge', decision: 'REJECTED', score: 48, subscores: { evidence: 35, technical: 52, strategic: 58, execution: 50 }, model: 'gemma-4-31b-it' },
      { actor: 'technical_judge', decision: 'APPROVED', score: 83, subscores: { evidence: 75, technical: 88, strategic: 82, execution: 85 }, model: 'qwen3.5-397b' },
      { actor: 'strategic_judge', decision: 'APPROVED', score: 74, subscores: { evidence: 70, technical: 74, strategic: 78, execution: 74 }, model: 'deepseek-v4-flash' },
    ],
    verdict: {
      decision: 'DEFERRED',
      score: 68,
      judgeScores: { evidence_judge: 48, technical_judge: 83, strategic_judge: 74 },
      approvedArguments: [],
      rejectedArguments: [],
      dissent: ['Judge spread of 35 points (>=30) and evidence sub-score under 40 triggered DEFERRED.'],
      risks: [{ text: 'Critical unredacted telemetry risk', severity: 'critical', category: 'privacy' }],
      conditions: [],
      acceptanceCriteria: [],
      scope: [],
      reopening: ['Provide redacted schema proof'],
      gate: 'Judge disagreement spread 35 >= 30 and evidence sub-score 35 < 40 -> DEFERRED',
    },
    conditions: [],
    tasks: [],
    inspections: [],
    invocations: [],
    audit: [],
    missing: [],
  };

  const detailEmptyScope = {
    case: {
      id: 'case-106',
      title: 'Empty scope fail-closed case',
      status: 'enforcement',
      decision: 'APPROVED',
      score: 82,
      createdBy: 'Synthetic reviewer',
      createdAt: at,
      updatedAt: at,
      brief: { description: 'Empty scope test.', objective: 'Test fail-closed', expectedOutcome: 'STOP', constraints: '', sourceIds: [] },
    },
    submissions: [],
    challenges: [],
    responses: [],
    evidence: [],
    assessments: [],
    verdict: {
      decision: 'APPROVED',
      score: 82,
      scope: [],
      conditions: [],
      gate: 'Weighted score 82 >= 70 -> APPROVED',
    },
    conditions: [],
    tasks: [],
    inspections: [],
    invocations: [],
    audit: [],
    missing: [],
  };

  return { cases, detail101, detail100, detail103, detailEmptyScope };
}

function baseState(overrides = {}) {
  return {
    sources: [
      {
        id: 'src-retry',
        title: 'Production retry policy',
        kind: 'policy',
        project: 'Continuity',
        dependencies: [],
        status: 'active',
        current: 'src-retry-v1',
        versions: [{ id: 'src-retry-v1', number: 1, at, by: 'Synthetic buyer', origin: 'Fixture', hash: 'a'.repeat(64), text: 'Trigger failback after sustained 2% error rate over 5 minutes.' }],
      },
    ],
    changes: [],
    discoveries: [],
    events: [],
    demo: false,
    prism: true,
    department: 'procurement',
    role: 'reviewer',
    actor: 'Synthetic reviewer',
    kinds: ['policy', 'decision'],
    model: null,
    court: { available: true },
    ...overrides,
  };
}

async function setupRouteMock(page, stateObj, fixtures) {
  let currentState = stateObj;
  let currentCases = structuredClone(fixtures.cases);
  const detailMap = {
    'case-101': structuredClone(fixtures.detail101),
    'case-100': structuredClone(fixtures.detail100),
    'case-103': structuredClone(fixtures.detail103),
    'case-106': structuredClone(fixtures.detailEmptyScope),
  };

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.headers().authorization !== 'Bearer synthetic-court-token') {
      return route.fulfill({ status: 401, json: { error: 'Sign in.' } });
    }
    if (path.endsWith('/api/state')) return route.fulfill({ json: currentState });
    if (path.endsWith('/api/prism')) return route.fulfill({ json: { sources: currentState.sources, outgoing: [], incoming: [], departments: ['procurement', 'production'], components: ['Battery'], discoveries: [] } });
    if (path.endsWith('/api/court/models')) {
      return route.fulfill({
        json: {
          simulated: true,
          providers: [{ provider: 'simulation', models: [{ id: 'deterministic-sim-v1', tags: ['reasoning', 'fast'], status: 'ready' }] }],
        },
      });
    }
    if (path.endsWith('/api/court/cases') && req.method() === 'GET') {
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const filtered = q ? currentCases.filter((c) => c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)) : currentCases;
      return route.fulfill({ json: { cases: filtered } });
    }
    if (path.endsWith('/api/court/cases') && req.method() === 'POST') {
      const body = req.postDataJSON();
      const created = {
        id: 'case-200',
        title: body.title,
        status: 'registered',
        decision: null,
        score: null,
        degraded: false,
        simulated: true,
        pendingConditions: 0,
        createdAt: at,
        updatedAt: at,
        brief: { ...body },
      };
      currentCases = [created, ...currentCases];
      detailMap['case-200'] = {
        case: created,
        submissions: [],
        challenges: [],
        responses: [],
        evidence: [],
        assessments: [],
        verdict: null,
        conditions: [],
        tasks: [],
        inspections: [],
        invocations: [],
        audit: [{ action: 'registered', actor: currentState.actor, at }],
        missing: [],
        permissions: { advance: true },
      };
      return route.fulfill({ status: 201, json: { case: created } });
    }
    const advanceMatch = path.match(/\/api\/court\/cases\/([^/]+)\/advance$/);
    if (advanceMatch && req.method() === 'POST') {
      const id = decodeURIComponent(advanceMatch[1]);
      if (detailMap[id]) {
        detailMap[id].case.status = 'analysis';
        detailMap[id].submissions.push({
          actor: 'visionary',
          model: 'sim-debater-a',
          position: 'Initial automated analysis completed.',
          arguments: [{ text: 'First step argument.', evidenceRefs: [] }],
          assumptions: [],
          risks: [],
          counterarguments: [],
          recommendation: 'Approve',
          confidence: 80,
          simulated: true,
        });
      }
      return route.fulfill({ json: { status: 'analysis', ran: ['visionary', 'user_advocate'], missing: ['opposition'], done: false } });
    }
    const evidenceMatch = path.match(/\/api\/court\/cases\/([^/]+)\/conditions\/([^/]+)\/evidence$/);
    if (evidenceMatch && req.method() === 'POST') {
      const id = decodeURIComponent(evidenceMatch[1]);
      const condId = decodeURIComponent(evidenceMatch[2]);
      const body = req.postDataJSON();
      const d = detailMap[id];
      const cond = d.conditions.find((c) => c.id === condId);
      if (cond) {
        cond.status = 'ATTESTED';
        cond.evidence = [{ ...body, submittedBy: currentState.actor }];
      }
      d.inspections = [
        { actor: 'scope_police', status: 'PASS', summary: 'Within scope.' },
        { actor: 'compliance_police', status: 'PASS', summary: 'Compliant.' },
        { actor: 'execution_police', status: 'PASS', summary: 'All condition evidence attested.' },
      ];
      d.permissions = { ...d.permissions, close: true, closeBlocked: null };
      return route.fulfill({ json: { condition: cond, inspections: d.inspections } });
    }
    const reopenMatch = path.match(/\/api\/court\/cases\/([^/]+)\/reopen$/);
    if (reopenMatch && req.method() === 'POST') {
      const parentId = decodeURIComponent(reopenMatch[1]);
      const body = req.postDataJSON();
      const child = {
        id: 'case-201',
        title: `Reopened: ${detailMap[parentId]?.case?.title ?? parentId}`,
        status: 'registered',
        parentCaseId: parentId,
        createdAt: at,
        updatedAt: at,
        brief: { description: 'Reopened case', objective: 'Re-evaluate', expectedOutcome: 'Updated verdict', constraints: '', reason: body.reason, newEvidence: body.newEvidence, sourceIds: body.sourceIds ?? [] },
      };
      currentCases = [child, ...currentCases];
      detailMap['case-201'] = { case: child, submissions: [], challenges: [], responses: [], evidence: [], assessments: [], verdict: null, conditions: [], tasks: [], inspections: [], invocations: [], audit: [], missing: [], permissions: { advance: true } };
      return route.fulfill({ status: 201, json: { case: child } });
    }
    const caseMatch = path.match(/\/api\/court\/cases\/([^/]+)$/);
    if (caseMatch && req.method() === 'GET') {
      const id = decodeURIComponent(caseMatch[1]);
      if (detailMap[id]) return route.fulfill({ json: detailMap[id] });
      return route.fulfill({ status: 404, json: { error: 'Case not found.' } });
    }
    return route.fulfill({ status: 404, json: { error: 'Not in fixture.' } });
  });

  return {
    setState: (next) => { currentState = next; },
  };
}

async function signInWithToken(page, targetHash = '#court') {
  await page.goto(`/${targetHash}`);
  await page.getByLabel('Access token').fill('synthetic-court-token');
  await page.getByRole('button', { name: 'Open workspace' }).click();
}

test('hides Court destination when state.court.available is false and falls back #court to Briefing', async ({ page }) => {
  const fixtures = buildFixtures();
  await setupRouteMock(page, baseState({ court: { available: false } }), fixtures);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInWithToken(page, '#court');
  await expect(page.getByRole('heading', { level: 1, name: 'Briefing', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Court' })).toHaveCount(0);
});

test('Court Briefing, Register form, Case Room, Judicial Chamber, Enforcement Station and History work end-to-end with amendments', async ({ page }) => {
  const cspViolations = [];
  page.on('pageerror', (err) => cspViolations.push(err.message));
  const fixtures = buildFixtures();
  await setupRouteMock(page, baseState(), fixtures);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInWithToken(page, '#court');

  // Briefing real-data metrics
  await expect(page.getByRole('heading', { level: 1, name: 'Nexus Court', exact: true })).toBeVisible();
    
  const filterGroup = page.getByRole('group', { name: 'Briefing status filters' });
  await expect(page.getByText('Simulated output')).toBeVisible();
  for (const name of [/^In progress 1 /, /^Incomplete 1 /, /^Awaiting closure 1 /, /^Approved 1 /, /^Not approved 1 /, /^Critical risks 2 /, /^Open conditions 1 /]) {
    await expect(filterGroup.getByRole('button', { name })).toBeVisible();
  }

  // Bucket filter & search
  await filterGroup.getByRole('button', { name: /^Awaiting closure 1 / }).click();
  await expect(page.locator('.court-docket-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'Show all (5)' }).click();
  await expect(page.locator('.court-docket-item')).toHaveCount(5);

  await page.getByLabel('Search cases').fill('Dual-supplier');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.court-docket-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.locator('.court-docket-item')).toHaveCount(5);

  // Open Case Room for case-101
  await page.getByRole('link', { name: 'Dual-supplier API failback policy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dual-supplier API failback policy' })).toBeVisible();
  await expect(page.getByText('Missing agent(s)')).toBeVisible();
  await expect(page.locator('.court-evidence-verified')).toContainText('Quote found in source');
  await expect(page.locator('.court-evidence-verified')).not.toContainText('Verified source');
  await expect(page.locator('.court-evidence-assumption')).toHaveCount(1);
  await expect(page.locator('.court-evidence-hypothesis')).toHaveCount(1);
  await expect(page.locator('.court-evidence-unverified')).toHaveCount(1);
  await page.getByRole('link', { name: 'Debate' }).click();

  // Ten debaters in ledger, each showing which model played it, no agreement %
  await expect(page.locator('.court-role-btn')).toHaveCount(10);
  await expect(page.locator('[data-court-action="select-actor:security_officer"]')).toContainText('sim-debater-c');
  await page.locator('[data-court-action="select-actor:security_officer"]').click();
  await expect(page.locator('#court-position-detail')).toContainText('Scoped tokens required before automated failover.');
  await expect(page.locator('#court-position-detail')).toContainText('sim-debater-c');
  await expect(page.locator('#court-position-detail')).toContainText('Self-reported confidence 90');
  await expect(page.getByText('agreement across roles is never a measure of confidence')).toBeVisible();

  // Cross-exam & evidence class quote_found ("Quote found in source", never "Verified")
  await expect(page.getByText('1 point conceded · 1 position maintained')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Round 1', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Round 2', exact: true })).toBeVisible();

  // Judicial Chamber: 3 judges separately + official verdict
  await page.getByRole('link', { name: 'Judicial Chamber' }).click();
  await expect(page.locator('.court-judge-card')).toHaveCount(3);
  await page.getByRole('link', { name: 'Read the verdict' }).click();
  await expect(page.locator('.court-verdict-seal')).toContainText('computed by rule');
  await expect(page.locator('.court-verdict-seal')).toContainText('Approved with conditions');
  await expect(page.locator('.court-verdict-seal')).toContainText('Weighted score 79 / 100');

  // Enforcement Station: STOP banner -> Reviewer attestation reads "Attested by reviewer, not independently verified"
  await page.getByRole('link', { name: 'Enforcement Station' }).click();
  await expect(page.locator('.court-stop-banner')).toContainText('STOP — closure is blocked');
  await page.getByLabel('Reference ID or URI').fill('CI-STAGE-991');
  await page.getByLabel('Attestation summary').fill('Reviewed per-supplier scoped tokens in staging.');
  await page.getByRole('button', { name: 'Submit condition attestation' }).click();
  await expect(page.locator('.court-stop-banner')).toHaveCount(0);
  await expect(page.getByText('Attested, not independently verified').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close case and authorize tasks' })).toBeVisible();

  // History & Lineage + Reopen
  await page.getByRole('link', { name: 'History & Lineage' }).click();
  await expect(page.getByRole('link', { name: /Open parent case/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Follow-up latency audit' })).toBeVisible();
  await page.getByLabel('Reason for reopening').fill('Latency exceeded 15m threshold.');
  await page.getByLabel('New evidence').fill('Latency trace attached from staging run.');
  await page.getByRole('button', { name: 'Reopen as new case' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Reopened: Dual-supplier API failback policy/ })).toBeVisible();

  // Register a new case with own-source selection + Advance
  await page.goto('/#court');
  await page.getByRole('button', { name: 'Register case' }).click();
  await page.getByLabel('Case title').fill('Automated cache warming');
  await page.getByLabel('Proposal description').fill('Warm cold caches on deploy.');
  await page.getByLabel('Objective').fill('Cut cold-start p95.');
  await page.getByLabel('Expected outcome').fill('p95 stays below 120ms.');
  await page.getByLabel('Constraints').fill('Read-only warmup only.');
  await page.getByLabel(/Production retry policy/).check();
  await page.getByRole('button', { name: 'Register case' }).last().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Automated cache warming' })).toBeVisible();
  await page.getByRole('button', { name: 'Advance one step' }).click();
  await expect(page.locator('.court-step-log')).toContainText('Step 1 → analysis');

  // DEFERRED for judge disagreement (spread >= 30), listed among past decisions in plain words
  await page.goto('/#court/case-103/chamber');
  await expect(page.getByText('Judge spread 35 pts (≥30 → DEFERRED)')).toBeVisible();
  await page.getByRole('link', { name: 'Read the verdict' }).click();
  await expect(page.locator('.court-verdict-seal.is-rejected')).toContainText('Deferred, not approved');
  await page.goto('/#court/past');
  await expect(page.locator('.court-register li').filter({ hasText: 'Vendor telemetry sharing' })).toContainText('The judges’ scores differ by 30 points or more.');

  // Incomplete case with missing judges shows no verdict
  await page.goto('/#court/case-100/chamber');
  await expect(page.getByText('No official verdict — case incomplete')).toBeVisible();
  await expect(page.locator('.court-verdict-seal')).toHaveCount(0);
  await expect(page.locator('.court-judge-card.is-missing')).toHaveCount(2);

  expect(await page.locator('[style]').count()).toBe(0);
  expect(cspViolations).toEqual([]);
});

test('case creator cannot attest own case conditions', async ({ page }) => {
  const fixtures = buildFixtures();
  // actor matches case-101 createdBy ('Synthetic buyer'), even with reviewer role
  fixtures.detail101.permissions = { advance: false, attest: false, close: false, closeBlocked: 'A reviewer who did not propose the case must close it.' };
  await setupRouteMock(page, baseState({ role: 'reviewer', actor: 'Synthetic buyer' }), fixtures);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInWithToken(page, '#court/case-101/enforcement');
  await expect(page.getByText('Separation of duties')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit condition attestation' })).toHaveCount(0);
});

test('escapes hostile XSS payloads, enforces reader restrictions, clears state on identity switch, and has no overflow at 320, 390, 1440 px', async ({ page }) => {
  const xss = '"><script>window.__courtXss=1</script><img src=x onerror="window.__courtXss=2">';
  const fixtures = buildFixtures();
  fixtures.cases[0].title = xss;
  fixtures.detail101.case.title = xss;
  fixtures.detail101.submissions[0].position = xss;
  fixtures.detail101.assessments[0].model = xss;
  fixtures.detail101.verdict.gate = xss;
  fixtures.detail101.verdict.approvedArguments = [xss];
  fixtures.detail101.conditions[0].text = xss;

  fixtures.detail101.permissions = { advance: false, attest: false, close: false, reopen: false };
  const controller = await setupRouteMock(page, baseState({ role: 'reader', actor: 'Read-only planner' }), fixtures);

  for (const [width, height] of [[320, 664], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    if (width === 320) await signInWithToken(page, '#court');
    else await page.goto('/#court');

    await expect(page.getByText('Read-only court access')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Register case' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto('/#court/case-101');
    await expect(page.getByRole('button', { name: 'Advance one step' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto('/#court/case-101/chamber');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto('/#court/case-101/debate');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/#court/case-101/verdict');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto('/#court/case-101/enforcement');
    await expect(page.getByRole('button', { name: 'Submit condition attestation' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto('/#court/case-101/history');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  expect(await page.evaluate(() => window.__courtXss)).toBeUndefined();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(await page.locator('[style]').count()).toBe(0);

  const minTarget = await page.locator('.court-tab, .court-breadcrumb a, .court-breadcrumb button').evaluateAll((els) =>
    Math.min(...els.filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect().height)));
  expect(minTarget).toBeGreaterThanOrEqual(44);

  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page.getByLabel('Access token')).toBeVisible();
  controller.setState(baseState({ department: 'production', actor: 'Production user', court: { available: false } }));
  await page.getByLabel('Access token').fill('synthetic-court-token');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Briefing', exact: true })).toBeVisible();
  const html = await page.evaluate(() => document.documentElement.outerHTML);
  expect(html).not.toContain('case-101');
  expect(html).not.toContain('Dual-supplier');
});
