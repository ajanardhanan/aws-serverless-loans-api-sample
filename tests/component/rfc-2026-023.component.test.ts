import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRFC2026023Policy } from '../../src/handlers/eligibility.ts';

describe('aws-serverless-loans-api-sample — RFC-2026-023 (src/handlers/eligibility.ts)', () => {
  it('R-LOANS-01: rejects requests missing idempotency correlationId', () => {
    assert.throws(() => evaluateRFC2026023Policy({ correlationId: '' }), /correlationId/i);
  });

  it('R-LOANS-02: enforces epic domain thresholds and propagates W3C sandbox baggage', () => {
    const res = evaluateRFC2026023Policy({
      correlationId: 'corr-rfc-2026-023-01',
      sandboxId: 'rfc-2026-023',
      overdueDays: 3,
    });
    assert.equal(res.ok, true);
    assert.equal(res.assessedFineCents, 1500);
    assert.equal(res.suspendMember, true);
    assert.equal(res.propagatedHeaders.baggage, 'sandbox-id=rfc-2026-023');
  });

  it('R-LOANS-03: keeps baseline traffic isolated with zero sandbox baggage header', () => {
    const res = evaluateRFC2026023Policy({
      correlationId: 'corr-rfc-2026-023-base',
      overdueDays: 1,
    });
    assert.equal(res.ok, true);
    assert.equal(res.sandboxId, 'baseline');
    assert.deepEqual(res.propagatedHeaders, {});
  });

  it('R-LOANS-04: flags damaged returns for quarantine and reports epic metadata', () => {
    const res = evaluateRFC2026023Policy({
      correlationId: 'corr-rfc-2026-023-dmg',
      sandboxId: 'rfc-2026-023',
      damaged: true,
    });
    assert.equal(res.quarantineBook, true);
    assert.equal(res.action, 'QUARANTINE_AND_NOTIFY');
    assert.equal(res.epicKey, 'RFC-2026-023');
    assert.equal(res.repo, 'aws-serverless-loans-api-sample');
  });
});
