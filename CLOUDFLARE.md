# Host NeatCV on Cloudflare

Use the full Workers project. Uploading index.html alone only provides the offline gallery. The production Worker is named `new-neatcv` in cloudflare.config.ts. Change that name before first deployment if the account already has a Worker with that name.

## First deployment

Use Node.js 24 or later on your computer. In the project directory, run these commands.

```sh
npm ci
npm run cf:check
npm run cf:setup
```

The check builds the app without publishing. Setup creates a private, git-ignored file named `cloudflare.secrets.json` without overwriting an existing file. Save both values in a password manager. The username is **admin** and the password is the ADMIN_PASSWORD value. DATA_KEY is the 32-byte encryption key encoded as 64 hex characters. Keep it stable across deployments. Changing it makes the existing AI configuration unreadable.

Before publishing, replace the sample portraits embedded in index.html with approved images or remove those examples. Verify the site is intended for public access. Use the following commands when ready to publish to your own Cloudflare account.

```sh
npx cf auth login
npm run cf:deploy -- --secrets-file cloudflare.secrets.json
```

Confirm the account and Worker name in the CLI. Use the HTTPS URL it prints. Keep the secrets file private. Do not upload the project folder as static assets. Future deployments can use the same deployment command and secrets file. For a custom domain, add it to the Worker under Settings → Domains & Routes.

## Launch checklist

- Open /admin in a private browser window. Check that it requires authentication. Use Team to generate separate staff logins for /jobs. The cloud version never enables local admin bypass.
- In /admin#settings configure WhatsApp, gallery visibility, callbacks and optional uploads. Enter a provider key and select models again. Test with a fictional CV. Enable uploads only after reviewing customer consent and retention.
- Submit a test callback, assign the order, open the CV on a phone, save it, reopen it and download a PDF. Browser Run needs to be available on your account. Files → Print CV is the manual fallback.
- Set appropriate rate limits on login attempts and /api/request. Check the Workers, Durable Objects and Browser Run usage limits for your plan. Do not expose the local dev server or enable public access to the data directory.
- The deployment starts with new storage. Existing local orders, team passwords, uploads and provider settings are not transferred. To move a CV, save its editable JSON in the old editor and open it from Files in the hosted editor. Save to the assigned order.

## Architecture and data

The Worker serves a single gallery asset, injects current settings and protects /admin, /jobs, /create and their APIs. A single SQLite-backed Durable Object stores the studio's orders, attachments, staff accounts, AI settings and usage records. Uploads are split into chunks. New uploads expire after seven days and hosted MCP drafts after 24 hours. An alarm cleans up expired data hourly. Saved CVs and order history persist separately. This layout targets one business with a shared queue.

The application encrypts the saved AI credential with DATA_KEY. Customer records and CVs are accessible to the application in its database. Keep account access restricted and set a retention policy. Verify restore procedures before relying on the cloud store for live operations.

## Sign-in and Google accounts

Admins and staff sign in at /login. Admin pages redirect there when signed out, and **Sign out** is at the top of each page. Sessions last 30 days. Ten wrong passwords from one address, or thirty for one username, lock sign-in for 15 minutes. Disabling an account, resetting its password or deleting it signs that person out everywhere. API clients such as the MCP tool can still send HTTP Basic credentials.

To turn on **Sign in with Google**:

1. In Google Cloud Console, open APIs & Services → Credentials. Create an **OAuth client ID** of type **Web application**. If asked, configure the consent screen first: choose External, and add your email.
2. Under **Authorised redirect URIs**, add `https://<your-worker-host>/auth/google/callback`. Admin → Settings shows the exact address.
3. Add two Worker secrets, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, as type **Secret**. Plain-text variables are removed on each deployment.
4. In **Admin → Settings → Sign in with Google**, add the Google emails that should sign in as admin. In **Team**, set each staff member's Google email.

Only Google accounts with a verified email that matches an admin email or an active team member can sign in. Password sign-in keeps working.

## Backups

Cloudflare keeps 30 days of point-in-time history for the studio's data. In **Admin → Settings → Automatic backups**, choose a date and time and select **Restore to this time**. This rewinds all data, including orders, team accounts and settings. **Undo last restore** returns to the state just before the restore. Point-in-time recovery only works on the deployed Worker, not in local simulation.

For a copy outside Cloudflare, select **Download backup** and keep the file in approved, private storage with a retention schedule. Version 2 includes orders, saved CVs, original uploads that have not expired, CV histories with photos, team accounts (password hashes only), settings and AI usage. It excludes the AI key, sessions, and independently prepared MCP drafts. Export/restore is capped at 12 MiB; use storage-level backups for larger studios. An oversized file or studio stops the operation rather than truncating a backup.

**Restore from backup…** previews the replacement, then requires downloading a fresh safety copy and typing RESTORE. If current data changes after the safety copy, the restore stops and requires a fresh copy. Original uploads that expired are not brought back. Staff sessions are revoked on restore. Version 1 backups lack uploads and CV history and cannot replace the studio directly.

**Erase order data** is an admin-only live-store action, separate from Archive. After verifying a deletion request and any applicable retention obligations, open the particular order (including via Archive) and confirm its order number. Erasure removes that order’s data and only unreferenced shared portrait copies. Track the request in an approved minimal privacy log. Independently made drafts, downloaded files, third-party copies, and recovery snapshots are outside this action. The same studio blocks JSON restores containing an erased order, but a point-in-time restore may rewind the erasure marker as well. After any point-in-time restore, keep the studio offline to staff while reapplying applicable erasures before reopening.

## Connect Claude, ChatGPT or another AI assistant (MCP connector)

The studio has a remote MCP connector at `https://<your-worker-host>/mcp`. Each person signs in with their own studio account, using a password or Google, and the assistant can see and do only what that account can.

- **Claude (claude.ai, desktop and mobile):** Settings → Connectors → **Add custom connector**. Enter the name NeatCV and the URL `https://<your-worker-host>/mcp`, then select **Connect**. Sign in to NeatCV and select **Allow**. On Team and Enterprise plans an owner adds the connector first, under organisation settings.
- **ChatGPT (web):** Settings → Apps → Advanced settings → turn on **Developer mode**. Then create a custom MCP server/app named NeatCV with the URL `https://<your-worker-host>/mcp` and **OAuth** authentication, sign in to NeatCV and select **Allow**. Pick NeatCV from the **+** menu in a chat. ChatGPT asks you to confirm write actions (saving CVs, updating orders); read-only tools run directly. ChatGPT's return address is `https://chatgpt.com/connector_platform_oauth_redirect`.
- **Cursor, VS Code, Windsurf, Gemini CLI and other MCP apps:** add a remote HTTP MCP server with the same URL. No API key or header is needed; the app opens the NeatCV sign-in window.
- **Claude Code:** run `claude mcp add --transport http neatcv https://<your-worker-host>/mcp`, then `/mcp` in Claude Code to sign in.
- **Tools:** `search` and `fetch` (the standard pair ChatGPT research uses), `list_designs`, `list_orders`, `get_order`, `save_order_cv`, `update_order` and `prepare_cv` for everyone; admins also get `list_team` and `create_order`. Staff see only their assigned orders and can change only status and notes. CV saves keep the portrait and layout, and every save stays in the editor's History.
- **Compatibility:** standard OAuth 2.1 with dynamic client registration, PKCE (S256), resource indicators and RFC 9207 `iss`. Public clients and clients with a secret (`client_secret_post` / `client_secret_basic`) both work, and desktop apps may return through their own URL scheme (for example `cursor://`), which the consent screen shows as an app on this device.
- **Access:** sign-in tokens last one hour and renew automatically for up to 30 days. Disabling, resetting or deleting an account, or changing ADMIN_PASSWORD for admins, disconnects that person's assistant. Using the connector sends customer details to the assistant's provider; the privacy policy says so.
- **Drafts:** when Claude or ChatGPT runs `prepare_cv` it replies with a link that opens the draft in the editor. The draft also appears with a badge under **From AI** in `/create` for the person who made it (admins see everyone’s) for 24 hours. No codes to copy. The same dialog shows the connector link with a Copy button for first-time setup.

## Local MCP tool (optional)

The stdio MCP tool still runs on the staff computer. In the MCP client’s private environment set NEATCV_URL to the deployed HTTPS origin and NEATCV_AUTH to a dedicated staff account in the format username:password. Keep credentials out of source control. The prepare_cv tool then creates a private review code through /api/submit. Open /create → From AI: hosted drafts are listed for the account that made them, or enter the code under “Have a review code?”. Without NEATCV_URL the tool uses the original local inbox.

## Local Workers simulation

Run `npm run cf:setup -- --local` to create a separate .dev.vars file and `npm run cf:dev` to start the simulator. Use its local URL, normally http://127.0.0.1:5173. Use separate test credentials and fictional records. With a disposable instance on port 5173, `npm run cf:smoke` creates test orders and a disabled staff account. It temporarily changes the simulated gallery settings. The original Node version remains available via `npm start` on port 3000.

See the [Cloudflare CLI deployment guide](https://developers.cloudflare.com/cf/get-started/first-worker/), [Durable Object storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) and [Browser Run](https://developers.cloudflare.com/browser-rendering/puppeteer/).
