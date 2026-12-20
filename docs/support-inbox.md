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
| POST | `/api/moderation/support/:id/replies` | Verified platform moderator |
| GET | `/api/settings/support` | Signed-in account; own tickets only |
| POST | `/api/settings/support/:id/replies` | Ticket owner only |

The Worker entry point in `worker/wrangler.toml` is `src/support-entry.js`. It delegates all existing API, media, asset and scheduled traffic to the original Worker, and adds the support endpoints. Moderator access is checked by calling the original Worker's protected `/api/moderation/overview` route; the wrapper does not trust a role or email supplied by the app.

## Storage

- `support_reports` stores the ticket, owner, subject, original message, status and creation time.
- `support_replies` stores each user or moderator message in the conversation.
- Moderator replies and status changes are recorded in `moderation_audit`.
- Replies are delivered in-app and remain available in the user's support history. This does not claim email delivery.
