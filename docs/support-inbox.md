# Esogram support inbox

## User experience

- Open Profile → Settings → Help & Support → Contact Us.
- Submit a subject and message. The existing authenticated Worker route stores the ticket in D1.
- Open **View your support requests and replies** to read the conversation or send a follow-up.
- Follow-up messages reopen a previously resolved request.

## Moderator experience

- Open Profile → Moderator Center → Support inbox.
- Filter tickets by all, open, reviewing, resolved or dismissed.
- Expand a ticket to read the original message and conversation.
- Reply in-app, mark a ticket in review, resolve it, dismiss it or reopen it.
- Moderator replies and status changes are written to the existing moderation audit log.

## API

| Method | Route | Access |
| --- | --- | --- |
| GET | `/api/moderation/support?status=all` | Verified platform moderator |
| PATCH | `/api/moderation/support/:id` | Verified platform moderator; accepts `status` and/or `reply` |
| GET | `/api/settings/support` | Signed-in account; own tickets only |
| POST | `/api/settings/support/:id/replies` | Ticket owner only |

The support endpoints are part of the existing Worker entry point in `worker/src/index.js`. Moderator access uses the Worker's existing `requireModerator` check and verified Firebase identity; the app cannot grant itself staff access.

## Storage

- `support_reports` stores the ticket, owner, subject, original message, status and creation time.
- `support_report_replies` stores each user or moderator message in the conversation.
- Moderator replies and status changes are recorded in `moderation_audit`.
- Resend sends a notification to `esogramsupportapp@gmail.com` when a new ticket or user follow-up arrives.
- The user receives a confirmation when opening a ticket, and an email when a moderator replies or resolves/dismisses it.
- Email sends use `RESEND_API_KEY` and `MAIL_FROM`; `MAIL_FROM` must be a sender address on a domain verified in Resend. The support recipient can be overridden with `SUPPORT_EMAIL`; otherwise it defaults to `esogramsupportapp@gmail.com`. The production Worker currently has `RESEND_API_KEY`, but `MAIL_FROM` is not configured and the `esogram.com` DNS zone has no Resend verification records yet. Email delivery therefore remains disabled until `support@esogram.com` (or another sender) is verified in Resend and configured as `MAIL_FROM`.
- Email delivery failures are logged and do not undo a saved support message. In-app conversations remain the source of truth.
