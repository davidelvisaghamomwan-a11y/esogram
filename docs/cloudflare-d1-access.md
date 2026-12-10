# Cloudflare token with D1 access

The Worker deploys with the token in the project secret `CLOUDFLARE_API_TOKEN`.
That token can also read and write the D1 database only after it gets
**Account → D1 → Edit**. Without it, `wrangler d1 execute` fails with:

```
The given account is not valid or is not authorized to access this service [code: 7403]
```

Account ID: `deca4dcd6bb93b2b6344e01eefb3a1e5`

## Way A — add the permission to the existing token (keeps the secret)

1. Open https://dash.cloudflare.com/profile/api-tokens and log in.
2. If the dashboard shows **Manage account → Settings**, use **Account API tokens**.
3. Open the token that deploys the Worker (the one stored in Freebuff).
4. Click **Edit**.
5. Click **Add more** in the permissions table.
6. Choose scope **Account**, permission **D1**, access **Edit**.
7. For **Include**, choose the account `deca4dcd6bb93b2b6344e01eefb3a1e5`.
8. Click **Continue to summary**, then **Save**.

Editing a token does not change its secret. Nothing else needs to change.

## Way B — make a new token

1. **Create Token** → **Create Custom Token**.
2. Add these permissions:
   - Account → Workers Scripts → Edit
   - Account → D1 → Edit
   - Account → Workers R2 Storage → Edit
3. Set the account to `deca4dcd6bb93b2b6344e01eefb3a1e5`.
4. **Continue to summary** → **Create Token**.
5. Copy the value once. It is not shown again.
6. Save it in Freebuff under **Settings → Project settings → Secrets**, as
   `CLOUDFLARE_API_TOKEN`.
7. Never put the token in a file, a command or a chat message.

## Check it

```bash
cd worker
CLOUDFLARE_ACCOUNT_ID=deca4dcd6bb93b2b6344e01eefb3a1e5 \
  npx wrangler d1 execute Esogram --remote --command "SELECT COUNT(*) AS users FROM users"
```

A table with a number means D1 access works. Code `7403` means the permission
is still missing, or the saved token is not the one Freebuff uses.

## Risk

D1 Edit can change and delete rows. Keep the token private. Prefer Way A,
because the secret stays the same and no new copy of it is made.
