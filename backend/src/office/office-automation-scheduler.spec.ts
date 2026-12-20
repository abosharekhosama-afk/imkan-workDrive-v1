// Prisma client is not generated in this environment; same stub the office
// deep specs use. All Prisma access in these specs is mocked per-test.
jest.mock('@prisma/client', () => new Proxy({}, {
  get: (_target, prop) => {
    if (prop === 'PrismaClient') return class { $extends() { return this; } };
    if (prop === 'Prisma') return {};
    return new Proxy({}, { get: (_t, key) => String(key) });
  },
}));
import {
  OfficeAutomationSchedulerService,
  dueScheduledRules,
  isScheduledRuleDue,
} from './office-automation-scheduler.service';

const NOW = new Date('2026-12-20T12:00:00.000Z');

function rule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rule-1',
    name: 'Hourly comment',
    trigger: 'scheduled',
    action: 'file-comment',
    message: 'Scheduled hello',
    enabled: true,
    intervalMinutes: 60,
    createdAt: '2026-12-20T10:00:00.000Z',
    lastRunAt: '2026-12-20T10:30:00.000Z',
    runCount: 2,
    ...overrides,
  };
}

function documentWith(rules: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    id: 'doc-1',
    orgId: 'org-1',
    fileId: 'file-1',
    type: 'WRITER',
    revision: 7,
    content: { schema: 5, type: 'WRITER', title: 'Doc', automation: { rules, log: [] } },
    file: { id: 'file-1', orgId: 'org-1', ownerId: 'owner-1', name: 'Doc.imkan' },
    ...overrides,
  };
}

function makeScheduler(documents: any[], claimCount = 1) {
  const prisma: any = {
    officeDocument: {
      findMany: jest.fn().mockResolvedValue(documents),
      updateMany: jest.fn().mockResolvedValue({ count: claimCount }),
      findUnique: jest.fn().mockImplementation(async () => {
        // Latest content after the claim write.
        const claimCall = prisma.officeDocument.updateMany.mock.calls[0];
        return { content: claimCall[0].data.content, revision: 8, orgId: 'org-1' };
      }),
    },
    comment: { create: jest.fn().mockResolvedValue({ id: 'comment-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    organizationMembership: { findFirst: jest.fn().mockResolvedValue(null) },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const workflowEngine: any = { startManual: jest.fn() };
  const scheduler = new OfficeAutomationSchedulerService(prisma, workflowEngine);
  return { scheduler, prisma, workflowEngine };
}

describe('office automation scheduler due selection', () => {
  it('selects only enabled scheduled rules whose interval elapsed', () => {
    expect(isScheduledRuleDue(rule(), NOW)).toBe(true); // 90m since last run, 60m interval
    expect(isScheduledRuleDue(rule({ lastRunAt: '2026-12-20T11:30:00.000Z' }), NOW)).toBe(false);
    expect(isScheduledRuleDue(rule({ enabled: false }), NOW)).toBe(false);
    expect(isScheduledRuleDue(rule({ trigger: 'on-save' }), NOW)).toBe(false);
    expect(isScheduledRuleDue(rule({ intervalMinutes: undefined }), NOW)).toBe(false);
    expect(isScheduledRuleDue(rule({ lastRunAt: undefined, createdAt: '2026-12-20T11:59:00.000Z' }), NOW)).toBe(false);
    expect(isScheduledRuleDue(rule({ lastRunAt: 'not-a-date', createdAt: undefined }), NOW)).toBe(false);
  });

  it('extracts due rules from document automation content', () => {
    const content = { automation: { rules: [rule(), rule({ id: 'rule-2', trigger: 'on-comment' })], log: [] } };
    expect(dueScheduledRules(content, NOW).map((r) => r.id)).toEqual(['rule-1']);
    expect(dueScheduledRules({}, NOW)).toEqual([]);
    expect(dueScheduledRules(null, NOW)).toEqual([]);
  });
});

describe('OfficeAutomationSchedulerService.tick', () => {
  const saved = process.env.OFFICE_AUTOMATION_SCHEDULER;
  afterEach(() => {
    if (saved === undefined) delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    else process.env.OFFICE_AUTOMATION_SCHEDULER = saved;
    jest.restoreAllMocks();
  });

  it('claims a due rule and executes its file-comment action once', async () => {
    delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    const { scheduler, prisma } = makeScheduler([documentWith([rule()])]);
    const summary = await scheduler.tick(NOW);
    expect(summary).toMatchObject({ scanned: 1, due: 1, claimed: 1, executed: 1, failed: 0, skippedClaim: 0 });
    // Claim is revision-guarded and advances lastRunAt/runCount.
    const claim = prisma.officeDocument.updateMany.mock.calls[0][0];
    expect(claim.where).toEqual({ id: 'doc-1', orgId: 'org-1', revision: 7 });
    const claimedRule = claim.data.content.automation.rules[0];
    expect(claimedRule.lastRunAt).toBe(NOW.toISOString());
    expect(claimedRule.runCount).toBe(3);
    expect(claimedRule.schedulerClaimId).toBeTruthy();
    expect(prisma.comment.create).toHaveBeenCalledWith({
      data: { orgId: 'org-1', fileId: 'file-1', userId: 'owner-1', body: 'Scheduled hello' },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'OFFICE_AUTOMATION_SCHEDULED_RUN', orgId: 'org-1' }) }),
    );
    // Run log merged and claim markers cleared.
    const logWrite = prisma.officeDocument.updateMany.mock.calls[1][0];
    expect(logWrite.data.content.automation.log).toHaveLength(1);
    expect(logWrite.data.content.automation.log[0]).toMatchObject({ ruleId: 'rule-1', status: 'ok', trigger: 'scheduled' });
    expect(logWrite.data.content.automation.rules[0].schedulerClaimId).toBeUndefined();
  });

  it('does not execute when the claim loses the revision race (no double-run)', async () => {
    delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    const { scheduler, prisma } = makeScheduler([documentWith([rule()])], 0);
    const summary = await scheduler.tick(NOW);
    expect(summary).toMatchObject({ due: 1, claimed: 0, executed: 0, skippedClaim: 1 });
    expect(prisma.comment.create).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('does nothing for documents with no due rules', async () => {
    delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    const { scheduler, prisma } = makeScheduler([
      documentWith([rule({ lastRunAt: '2026-12-20T11:45:00.000Z' })]),
      documentWith([], { id: 'doc-2' }),
    ]);
    const summary = await scheduler.tick(NOW);
    expect(summary).toMatchObject({ scanned: 2, due: 0, claimed: 0, executed: 0 });
    expect(prisma.officeDocument.updateMany).not.toHaveBeenCalled();
  });

  it('records an error log entry for an approval rule whose owner left the org', async () => {
    delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    const { scheduler, prisma, workflowEngine } = makeScheduler([
      documentWith([rule({ action: 'approval', workflowId: 'wf-1', message: undefined })]),
    ]);
    const summary = await scheduler.tick(NOW);
    expect(summary).toMatchObject({ due: 1, claimed: 1, executed: 0, failed: 1 });
    expect(workflowEngine.startManual).not.toHaveBeenCalled();
    const logWrite = prisma.officeDocument.updateMany.mock.calls[1][0];
    expect(logWrite.data.content.automation.log[0]).toMatchObject({ status: 'error', action: 'approval' });
  });

  it('is single-flight and honours OFFICE_AUTOMATION_SCHEDULER=off', async () => {
    process.env.OFFICE_AUTOMATION_SCHEDULER = 'off';
    const off = makeScheduler([documentWith([rule()])]);
    await expect(off.scheduler.tick(NOW)).resolves.toMatchObject({ disabled: true, scanned: 0 });
    expect(off.prisma.officeDocument.findMany).not.toHaveBeenCalled();

    delete process.env.OFFICE_AUTOMATION_SCHEDULER;
    const { scheduler, prisma } = makeScheduler([documentWith([rule()])]);
    let release!: (value: any) => void;
    prisma.officeDocument.findMany.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const first = scheduler.tick(NOW);
    await expect(scheduler.tick(NOW)).resolves.toMatchObject({ skipped: 'already-running' });
    release([]);
    await expect(first).resolves.toMatchObject({ scanned: 0 });
  });
});
