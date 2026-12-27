import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLIB209Policy } from '../../src/handlers/eligibility.ts';

describe('aws-serverless-loans-api-sample — LIB-209 (src/handlers/eligibility.ts)', () => {
  it('R-LOANS-01: rejects requests missing idempotency correlationId', () => {
    assert.throws(() => evaluateLIB209Policy({ correlationId: '' }), /correlationId/i);
  });

  it('R-LOANS-02: enforces epic domain thresholds and propagates W3C sandbox baggage', () => {
    const res = evaluateLIB209Policy({
      correlationId: 'corr-lib-209-01',
      sandboxId: 'lib-209',
      overdueDays: 3,
    });
    assert.equal(res.ok, true);
    assert.equal(res.assessedFineCents, 1500);
    assert.equal(res.suspendMember, true);
    assert.equal(res.propagatedHeaders.baggage, 'sandbox-id=lib-209');
  });

  it('R-LOANS-03: keeps baseline traffic isolated with zero sandbox baggage header', () => {
    const res = evaluateLIB209Policy({
      correlationId: 'corr-lib-209-base',
      overdueDays: 1,
    });
    assert.equal(res.ok, true);
    assert.equal(res.sandboxId, 'baseline');
    assert.deepEqual(res.propagatedHeaders, {});
  });

  it('R-LOANS-04: flags damaged returns for quarantine and reports epic metadata', () => {
    const res = evaluateLIB209Policy({
      correlationId: 'corr-lib-209-dmg',
      sandboxId: 'lib-209',
      damaged: true,
    });
    assert.equal(res.quarantineBook, true);
    assert.equal(res.action, 'QUARANTINE_AND_NOTIFY');
    assert.equal(res.epicKey, 'LIB-209');
    assert.equal(res.repo, 'aws-serverless-loans-api-sample');
  });
});
