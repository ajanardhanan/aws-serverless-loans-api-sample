# Design — LIB-208: Scheduled Recall & Branch Maintenance Closure (Forced Early Return + Bulk Due-Date Extension
> Repository: `ajanardhanan/aws-serverless-loans-api-sample` | SME: Book Lending SME (@loans-codeowners) | Domain: book-catalog (http-api)

## Interfaces & Events
- POST /loans — checks borrower eligibility (`members-api`) and atomically claims book or waitlist hold (`books-api`)
- POST /loans/{loanId}/return — accepts return condition (`OK | DAMAGED`), calculates overdue days, triggers quarantine if damaged
- POST /loans/holds/{holdId}/expire — releases expired 48h pickup hold and promotes next patron in queue

## Technical & DryDock Isolation Contract
- Forwards inbound W3C `baggage: sandbox-id=<id>` header on all outbound HTTP calls to Books API and Members API.
- Publishes `LoanCreated`, `LoanReturnedOverdue`, and `BookQuarantineRequested` with SNS `MessageAttributes.sandbox_id`.
- Idempotency key (`loanId + action`) prevents duplicate fines or double-quarantine on retries.

## Target Files
- `src/loans/create/index.ts (waitlist hold claim + borrower eligibility check)`
- `src/loans/return/index.ts (overdue & damaged return handling + SNS event publishing)`
- `template.yml (Lambda routes & SNS topic publish IAM permissions)`
- `.kiro/specs/<epic>/requirements.md, design.md, tasks.md`