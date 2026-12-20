# Google advertising revenue integration for Esogram

## Provider and eligibility decision

Google Ad Manager is the intended ad-serving and reporting platform to evaluate for creator-attributed inventory. **Do not assume Esogram can obtain Google Ad Manager 360.** Google Ad Manager 360 is a managed/paid offering whose availability and terms must be confirmed directly with Google. Standard Ad Manager signup requires a valid AdSense account. Google also requires the network time zone and currency to be checked before the first order because they become locked after the first order.

Official setup: https://support.google.com/admanager/answer/7084151

Google's current Ad Manager REST API supports Interactive Reports and is the recommended API for new integrations. These reports provide reporting data, but must not be described as final payable cash without reconciliation to Google's finalized account/payment statements.

API guide: https://developers.google.com/ad-manager/api/reports

## Data Transfer is conditional

Ad Manager Data Transfer provides event-level server log files, costs extra, and must be enabled by an Ad Manager administrator under Admin → Advanced features. It is available only for Ad Manager 360. Google documents hourly files, with most data arriving 5–15 hours after the event hour and some late events arriving up to eight days later. Data Transfer does not push files to Esogram; the importer must retrieve them from the Google storage bucket.

For EEA publishers, Google documents Regional Data Access for event-level data. Availability depends on the network billing address and is limited to inventory managed in Ad Manager. Confirm the exact entitlement and fields in the Esogram network before designing around it.

Important distinction: Ad Exchange Data Transfer for sellers cannot be activated in new accounts. Do not treat it as an onboarding path for a new Esogram network.

Official references:
- https://support.google.com/admanager/answer/1733124
- https://support.google.com/admanager/answer/14260907
- https://support.google.com/admanager/answer/6254608

## Esogram attribution and privacy

- Never send Firebase UIDs, usernames, email addresses, or other direct identifiers to Google as ad targeting values.
- Generate an opaque, random creator attribution token on the server and keep the token-to-D1-user mapping in D1.
- Attach the opaque token as a reportable key-value only to eligible ad requests associated with a specific creator's content.
- Do not attach it to app-shell ads, rewarded ads, or ads without a specific eligible creator context.
- Use served impression records for attribution; clicks are not a payout event.
- A report row must map to exactly one creator token. Reject missing, unknown, malformed, or ambiguous tokens.
- Verify with Google which key-value dimensions and revenue metrics are reportable in the actual account before relying on them.

## Revenue and settlement rules

1. Use the Ad Manager REST API Interactive Reports for account-level reporting and reconciliation where the network supports the required dimensions and metrics.
2. Use Data Transfer / Regional Data Access only if Google confirms entitlement, the necessary event and key-value fields, and the pricing/terms are acceptable.
3. Preserve source network code, report/file identity, reporting window, row identity, currency, metric definition, and extraction timestamp.
4. Reconcile report totals against Google's finalized revenue/payment statements for the matching network, currency, period, and demand channels. Estimated report metrics are provisional.
5. Handle delayed records, invalid-traffic adjustments, backfill, and corrections. Do not mark an hourly event file final merely because it arrived.
6. Only after reconciliation should the reporting backend produce the signed Esogram webhook contract:
   `event_id, creator_id, provider: "google_ad_manager", currency, net_amount_minor, finalized: true, occurred_at, report_reference`.
7. Sign the exact body with HMAC-SHA256 using `CREATOR_AD_REVENUE_WEBHOOK_SECRET`. The secret remains server-side.
8. Imports must be idempotent by stable source report + row identity. Persist original source evidence and explicit correction/reversal entries. Never silently overwrite credited revenue.
9. Keep provider gross, provider net, platform share, creator share, currency, and adjustment records auditable.

## Important limitation: AdMob is not creator-level cash reporting

The AdMob API can generate network and mediation reports, including estimated earnings. It does not by itself establish a finalized cash amount for each Esogram creator. AdMob paid-event callbacks are useful for provisional impression-level diagnostics but are not proof of final payable revenue. Do not credit creator cash from client callbacks, clicks, rewarded completions, or estimated report totals.

AdMob API reporting references:
- https://developers.google.com/admob/api/v1/reporting
- https://developers.google.com/admob/api/reference/rest/v1beta/accounts.networkReport/generate

## Existing Esogram boundary

PR #114 adds the server-side foundation:
- `worker/src/creator-ad-revenue.js` validates an HMAC and finalized flag, then writes an idempotent D1 event and creator cash ledger credit.
- `worker/src/creator-payouts.js` reads the creator ledger.
- `GET /api/creator/earnings` displays cash balances separately from gift coins.

This is an ingestion contract, not a Google integration. Before production credits are enabled, extend the ledger to preserve report corrections/reversals and source row identity, and verify a real Google report against a finalized statement. Do not configure the webhook secret yet.

## External account actions required

- Create/confirm the AdSense account required for standard Ad Manager signup.
- Create the Ad Manager network at https://admanager.google.com and verify its network code, time zone, and currency before creating the first order.
- Turn on Ad Manager API access under Admin → Global settings → Network settings (Administrator role required).
- Confirm whether the network has access to required mobile inventory, reportable key-values, and the necessary revenue metrics.
- Ask Google whether Ad Manager 360 is available to Esogram and whether Data Transfer / EEA Regional Data Access is included and what it costs.
- Provide authorized report access and a real sample report for schema validation.

## Acceptance checks

- One eligible report row maps to exactly one creator token.
- Source report totals reconcile to the finalized statement by currency and period.
- Duplicate imports do not duplicate credits.
- Unfinalized, corrected, reversed, unknown-token, and malformed rows cannot create unsupported payout credits.
- Mobile clients cannot call the ingestion endpoint or mint cash.
- AdMob rewarded-ad completions and ad clicks remain non-cash rewards/analytics.
- Tests cover delayed rows, backfill, currency precision, duplicate rows, corrections, and invalid-traffic adjustments.
