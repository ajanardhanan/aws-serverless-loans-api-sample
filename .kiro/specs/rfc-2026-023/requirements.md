# Requirements — RFC-2026-023: Waitlist Holds & Pickup Reservation
> Repository: `ajanardhanan/aws-serverless-loans-api-sample` | RFC: `RFC-2026-023-v1` | Revision: v1
## EARS Acceptance Criteria
- **R-LOANS-01**: WHEN `aws-serverless-loans-api-sample` handles a request/event for "Waitlist Holds & Pickup Reservation", it SHALL enforce: | Tier | Significant (new book state + hold queue + claim contract) |.
- **R-LOANS-02**: IF inbound traffic or SNS events carry `sandbox-id`, THEN `aws-serverless-loans-api-sample` SHALL isolate state across DynamoDB and propagate `baggage: sandbox-id` downstream.
- **R-LOANS-03**: WHEN duplicate requests or SQS redeliveries arrive, `aws-serverless-loans-api-sample` SHALL remain strictly idempotent without side-effect duplication.
- **R-LOANS-04**: WHILE operating under sandbox load, `aws-serverless-loans-api-sample` SHALL keep p99 latency <= 120ms and zero baseline data/queue pollution.