import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emitBookQuarantineRequestedEvent } from '../../src/handlers/eligibility.ts';

describe('Book Quarantine Emission Tests', () => {
  it('R-LOANS-01: Should emit a BookQuarantineRequested event with RETURNED_DAMAGED reason', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'isbn123', 'RETURNED_DAMAGED', 'user123');
    assert.strictEqual(event.reason, 'RETURNED_DAMAGED');
  });

  it('R-LOANS-02: Should emit a BookQuarantineRequested event with OVERDUE_DISPUTED reason', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'isbn123', 'OVERDUE_DISPUTED','system');
    assert.strictEqual(event.reason, 'OVERDUE_DISPUTED');
  });

  it('R-LOANS-03: Should emit a BookQuarantineRequested event with correct bookId and loanId', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'isbn123', 'RETURNED_DAMAGED', 'user123');
    assert.strictEqual(event.bookId, 'isbn123');
    assert.strictEqual(event.loanId, 'loan123');
  });

  it('R-LOANS-04: Should emit a BookQuarantineRequested event with a valid UUID and ISO-8601 timestamp', () => {
    const event = emitBookQuarantineRequestedEvent('loan123', 'isbn123', 'RETURNED_DAMAGED', 'user123');
    assert.ok(event.eventId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/));
    assert.ok(event.occurredAt.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/));
  });
});
