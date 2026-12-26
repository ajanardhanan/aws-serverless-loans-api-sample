# Tasks — LIB-208: Scheduled Recall & Branch Maintenance Closure (Forced Early Return + Bulk Due-Date Extension
> Repository: `ajanardhanan/aws-serverless-loans-api-sample` | Linked RFC: `RFC-LIB-208-v1`

## Implementation & Verification Checklist
- [ ] Implement business rules & contract updates for R-LOANS-01, R-LOANS-02, R-LOANS-03, R-LOANS-04
- [ ] Add unit + consumer-driven contract tests covering happy path, error codes, and idempotency
- [ ] Verify DryDock sandbox isolation (W3C baggage / SNS filter policy / data prefixing)
- [ ] Run verification suite: `npm test` · `npm run build` · `sam validate && sam build`