# Google advertising revenue integration for Esogram

## Provider and eligibility decision

Google Ad Manager is the intended ad-serving and reporting platform to evaluate for creator-attributed inventory. **Do not assume Esogram can obtain Google Ad Manager 360.** Google Ad Manager 360 is a managed/paid offering whose availability and terms must be confirmed directly with Google. Standard Ad Manager signup requires a valid AdSense account. Google also requires the network time zone and currency to be checked before the first order because they become locked after the first order.

Official setup: https://support.google.com/admanager/answer/7084151

Google's current Ad Manager REST API supports Interactive Reports and is the recommended API for new integrations. These reports provide reporting data, but must not be described as final payable cash without reconciliation to Google's finalized account/payment statements. Standard Ad Manager is the initial route to test; Data Transfer is optional and is not assumed to be available to this pending network.

API guide: https://developers.google.com/ad-manager/api/reports

## Data Transfer is conditional

Ad Manager Data Transfer provides event-level server log files, costs extra, and must be enabled by an Ad Manager administrator under Admin → Advanced features. It is available only for Ad Manager 360. Google documents hourly files, with most data arriving 5–15 hours after the event hour and some late events arriving up to eight days later. Data Transfer does not push files to Esogram; the importer must retrieve them from the Google storage bucket.

For EEA publishers, Google documents Regional Data Access for event-level data. Availability depends on the network billing address and is limited to inventory managed in Ad Manager. Confirm the exact entitlement and fields in the Esogram network before designing around it.

Important distinction: Ad Exchange Data Transfer for sellers cannot be activated in new accounts. Do not treat it as an onboarding path for a new Esogram network.

Official references:
- https://support.google.com/admanager/answer/1733124
- https://support.google.com/admanager/answer/14260907
- https://support.google.com/admanager/answer/6254608

## Account access and creator attribution key

After Google approves network `23414590092`:

1. In Ad Manager, open Admin → Global settings → Network settings. Under General settings, enable API access, accept the API terms, and Save. An Administrator role is required.
2. In Google Cloud Console, enable the Google Ad Manager API for the project that will own the server-side importer. Use OAuth 2.0 credentials on the server only; never put a service-account key or OAuth token in the mobile app or source control.
3. Give the reporting service identity the least-privilege Ad Manager user role needed to run and read reports. Share the specific Interactive Report with the service identity if required.
4. Open Inventory → Key-values → New key-value. Create the key named `es_creator` (display name `Esogram creator attribution`), use Dynamic values, and enable the Enhanced key-values dimension if that option is available. If Enhanced key-values is unavailable, use the Key-values report dimension and confirm that the values are registered/reportable before launch.
5. Do not populate this key with Firebase UIDs, usernames, email addresses, or post IDs. The Esogram Worker issues random `esg_...` attribution tokens and stores only SHA-256 token hashes against creator IDs in D1. The raw token is returned to the authenticated creator app and must be attached only to eligible ad requests displayed in that creator's content.
6. In Reporting → Interactive reports, test a one-day report with the `Key-values` or `Enhanced key-values` dimension, `es_creator`, and Ad server impression/revenue metrics supported by the account. Check that each row has exactly one creator token and that row-level metrics aggregate to the report total without overlapping dimensions.

Google's instructions: API access (https://support.google.com/admanager/answer/3088588), key-value reporting (https://support.google.com/admanager/answer/14528835), key-values setup (https://support.google.com/admanager/answer/9796369).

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
   `event_id, attribution_token, provider: "google_ad_manager", currency, net_amount_minor, finalized: true, reconciled: true, occurred_at, report_reference, source_row_id, network_code, report_period_start, report_period_end, reconciliation_reference`.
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
- `POST /api/creator/ad-attribution-token` issues a 30-day opaque token to an authenticated creator; only its hash is stored in D1.
- `worker/src/creator-ad-revenue.js` validates HMAC, source row metadata, finalized and reconciled flags, and the attribution token before recording a D1 event and creator cash ledger credit.
- `CREATOR_AD_REVENUE_CREDITS_ENABLED` is an additional hard gate; leave it unset/false until production report reconciliation and all acceptance checks pass.
- `worker/src/creator-payouts.js` reads the creator ledger.
- `GET /api/creator/earnings` displays cash balances separately from gift coins.

This is an ingestion contract, not a Google integration. A reporting importer is not connected yet. Before production credits are enabled, implement explicit adjustment/reversal ledger entries, verify a real Google report against a finalized statement, and test the importer against the account's actual report schema. Do not configure the webhook secret or enable the credits gate yet.

## External account actions required

- Create/confirm the AdSense account required for standard Ad Manager signup.
- Create the Ad Manager network at https://admanager.google.com and verify its network code, time zone, and currency before creating the first order.
- After approval, turn on Ad Manager API access under Admin → Global settings → Network settings (Administrator role required).
- Confirm whether the network has access to required mobile inventory, reportable key-values, and the necessary revenue metrics.
- In Admin → Advanced features → Data transfer reports, inspect the displayed Rate and terms if the option exists. This is the account-specific price; do not enable or accept paid terms until the exact charge is reviewed. If the option is absent, ask Google whether Ad Manager 360 / Data Transfer or EEA Regional Data Access can be offered to Esogram.
- Provide authorized report access and a real sample report for schema validation.

## Acceptance checks

- One eligible report row maps to exactly one creator token.
- Source report totals reconcile to the finalized statement by currency and period.
- Duplicate imports do not duplicate credits.
- Unfinalized, corrected, reversed, unknown-token, and malformed rows cannot create unsupported payout credits.
- Mobile clients cannot call the ingestion endpoint or mint cash.
- AdMob rewarded-ad completions and ad clicks remain non-cash rewards/analytics.
- Tests cover delayed rows, backfill, currency precision, duplicate rows, corrections, and invalid-traffic adjustments.


## Data Transfer price confirmation

Google does not publish one universal price on the setup page. The current network's quoted rate is displayed in Ad Manager under Admin → Advanced features → Data transfer reports → Rate. Review the displayed amount, billing unit, currency, minimums and terms before switching Status to On. Esogram's network is still pending approval, so no account-specific rate has been confirmed and no paid feature should be enabled. Data Transfer files are retrieved from Google Cloud Storage; they are not sent to Esogram automatically.
