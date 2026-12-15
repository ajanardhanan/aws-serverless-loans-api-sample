// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import * as chai from 'chai';
import { evaluateEligibility, LoanRecord } from '../eligibility';

const expect = chai.expect;

const active = (): LoanRecord => ({ status: 'ACTIVE' });

describe('evaluateEligibility', () => {
  it('is ok when under the active limit with no fines', () => {
    expect(evaluateEligibility([active(), active()], 3)).to.deep.equal({ ok: true });
  });

  it('blocks when at the active limit', () => {
    expect(evaluateEligibility([active(), active(), active()], 3)).to.deep.equal({
      ok: false, reason: 'MAX_ACTIVE_LOANS'
    });
  });

  it('blocks when over the active limit', () => {
    expect(evaluateEligibility([active(), active(), active(), active()], 3).ok).to.equal(false);
  });

  it('does not count RETURNED loans as active', () => {
    const loans = [active(), { status: 'RETURNED' }, { status: 'RETURNED' }];
    expect(evaluateEligibility(loans, 3)).to.deep.equal({ ok: true });
  });

  it('counts a loan with no status as ACTIVE (legacy row)', () => {
    const loans = [{}, {}, {}] as LoanRecord[];
    expect(evaluateEligibility(loans, 3)).to.deep.equal({ ok: false, reason: 'MAX_ACTIVE_LOANS' });
  });

  it('blocks on an unpaid OVERDUE_DISPUTED fine', () => {
    expect(evaluateEligibility([{ status: 'OVERDUE_DISPUTED' }], 3)).to.deep.equal({
      ok: false, reason: 'UNPAID_FINES'
    });
  });

  it('blocks on an unpaid RETURNED_DAMAGED fine', () => {
    expect(evaluateEligibility([{ status: 'RETURNED_DAMAGED' }], 3)).to.deep.equal({
      ok: false, reason: 'UNPAID_FINES'
    });
  });

  it('does not block when the fine is paid', () => {
    const loans = [{ status: 'RETURNED_DAMAGED', finePaid: true }];
    expect(evaluateEligibility(loans, 3)).to.deep.equal({ ok: true });
  });

  it('reports UNPAID_FINES in precedence over MAX_ACTIVE_LOANS', () => {
    const loans = [active(), active(), active(), { status: 'RETURNED_DAMAGED' }];
    expect(evaluateEligibility(loans, 3)).to.deep.equal({ ok: false, reason: 'UNPAID_FINES' });
  });

  it('respects a custom limit', () => {
    expect(evaluateEligibility([active()], 1)).to.deep.equal({ ok: false, reason: 'MAX_ACTIVE_LOANS' });
  });

  it('is ok for a borrower with no loans', () => {
    expect(evaluateEligibility([], 3)).to.deep.equal({ ok: true });
  });
});
