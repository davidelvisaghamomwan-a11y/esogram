# Google Ad Manager 360 creator revenue integration

## Decision

Google Ad Manager 360 is the selected advertising revenue provider for creator cash sharing. Existing AdMob placements and rewarded-ad rewards remain separate: AdMob impressions, clicks, and rewarded completions must never be treated as creator cash revenue.

The existing `POST /api/webhooks/creator-ad-revenue` endpoint is only the trusted ingestion boundary. It is not a Google integration and must not be enabled with a manually generated or client-generated event.

## Required Google account setup

1. Obtain an active Google Ad Manager 360 network and the network code.
2. Confirm that the network is approved to serve the intended Esogram mobile-app inventory and that the required demand products are enabled.
3. Ask the Google account representative to confirm which reporting product supplies the authoritative net-revenue figure for the network's inventory and whether Data Transfer is available and priced for the account.
4. Enable impression-level ad revenue in the network and implement the Google Mobile Ads SDK paid-event callback in both Android and iOS native builds. Treat these callbacks as provisional diagnostics, not finalized cash credits.
5. If Data Transfer is approved and its additional cost is accepted, enable it under Admin → Advanced features and configure the required impression/backfill files and fields. Google documents hourly delivery, commonly 5–15 hours after the event hour, with some delayed events arriving up to eight days later. The files are delivered to Google Cloud Storage; Google does not push them to Esogram.
6. Create a reportable custom targeting key named `esogram_creator_token`. Define values as required by the network's reporting configuration. Include this key on eligible ad requests only when an ad is rendered in a creator-attributed content context.

## Attribution and privacy

- Do not send Firebase UIDs, usernames, email addresses, or other direct identifiers to the ad request.
- Generate an opaque, random creator attribution token on the server and keep the token-to-D1-user mapping in D1.
- Attach the opaque token to the ad request as the `esogram_creator_token` key-value. Do not attach it to general app-shell ads, rewarded ads, or ads without a specific eligible creator context.
- Use only served impression records for revenue attribution. Clicks are not a payout event.
- A report row must map to exactly one creator token. Reject missing, unknown, malformed, or ambiguous tokens rather than distributing revenue across creators.
- Never expose the token mapping to the mobile client beyond the one token needed for its eligible ad request.

## Reporting pipeline

1. Pull the approved Google reporting output from the account's authorized Google Cloud Storage location or Interactive Reports API using a server-side service identity.
2. Parse the source report and retain its network code, report/file identifier, reporting window, source row key, currency, revenue basis, and extraction timestamp.
3. Reconcile source totals against the corresponding Google Ad Manager report for the same network, time zone, currency, date range, and demand channels. Include applicable backfill data; do not double count Network and Backfill rows.
4. Wait for the agreed reporting close/finalization window. Google Data Transfer can contain delayed events, so an hourly file must not automatically be treated as final.
5. Convert each reconciled creator row into the existing signed webhook contract:
   `event_id, creator_id, provider: "google_ad_manager_360", currency, net_amount_minor, finalized: true, occurred_at, report_reference`.
6. Sign the exact request body with HMAC-SHA256 using `CREATOR_AD_REVENUE_WEBHOOK_SECRET` and send it from the reporting backend. Never place this secret in the app.
7. Make imports idempotent by stable source report + row identity. Persist the original report reference and keep a reconciliation record for corrections/reversals. Do not silently overwrite an already credited report.
8. Credit the configured creator share only after reconciliation and finalization. Keep provider gross, provider net, platform share, creator share, currency, and adjustment records auditable.

## Existing Esogram boundary

The current creator earnings foundation is in PR #114:
- `worker/src/creator-ad-revenue.js` validates the HMAC and finalized flag, then writes an idempotent D1 event and creator cash ledger credit.
- `worker/src/creator-payouts.js` reads the creator ledger.
- `GET /api/creator/earnings` displays cash balances separately from gift coins.

Before connecting Google, the webhook importer must be extended to support report corrections/reversals and the Google report row identity. Do not configure the webhook secret or credit production earnings until those safeguards and a real Google report have been verified.

## External approval / account work still required

The following cannot be completed by repository changes alone:
- Google Ad Manager 360 network activation and approval.
- Confirmation of eligible mobile inventory and demand products.
- Data Transfer entitlement and pricing (if used).
- Google Cloud Storage report access or Interactive Reports API permissions and service identity.
- Creation/configuration of the reportable custom targeting key.
- Real report samples for schema validation and reconciliation.

## Acceptance checks

- A Google report row is attributable to exactly one D1 creator token.
- Source report totals reconcile by currency and reporting window.
- Duplicate imports do not create duplicate ledger credits.
- Unfinalized, corrected, reversed, unknown-token, and malformed rows cannot create a payout credit.
- The mobile client cannot call the ingestion endpoint or mint cash.
- AdMob rewarded-ad completions and ad clicks remain non-cash rewards/analytics.
- Test fixtures cover delayed rows, backfill, currency precision, duplicate rows, and corrections.
