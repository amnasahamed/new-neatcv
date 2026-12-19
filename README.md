# NeatCV Studio

For Cloudflare Workers, see the [deployment guide](CLOUDFLARE.md). The following instructions cover the standalone Node server.

## Run on this computer

Use Node.js 24 or later and installed Google Chrome. Run `npm ci` after copying to a new machine, then `npm start` from this folder. Leave the server running. Visit [the staff editor](http://127.0.0.1:3000/create) or [the gallery](http://127.0.0.1:3000/). The standalone index.html still opens offline. The editor requires the server. Use `npm test` for the Chrome and MCP integration tests.

By default the server listens on this computer only. With no passwords configured, anyone on this computer has admin access. Set ADMIN_PASSWORD in the server environment and restart to enable separate accounts. The admin username is **admin**. A legacy STAFF_PASSWORD only enables the shared studio login **staff**, with no access to orders or settings.

## Manage enquiries

- Open [Admin](http://127.0.0.1:3000/admin). The hosted gallery accepts callback requests. Use **New order** for WhatsApp enquiries. Settings controls the hosted WhatsApp number, callback form, uploads and visible designs. Opening index.html directly uses the offline gallery and its own WhatsApp setting.
- In **Team**, create individual logins. Save each generated password when it appears. Share the username and password privately. Use a separate browser profile for each account. Sign out by closing all windows of the private browsing session.
- Assign an order, due date and status. Staff visit [My orders](http://127.0.0.1:3000/jobs) and open their assigned requests. Use **Create CV** or **Open CV** for that customer. The callback phone number is not inserted into their CV automatically. Order CVs autosave to the server a few seconds after each change, and **Save to order** saves immediately. **History** lists earlier versions (every manual save, plus one every few minutes while editing; the latest 25 are kept). Restoring loads a version into the editor, which then autosaves it. If a colleague changed the same CV, autosave pauses: download an editable copy, refresh and reconcile the changes.
- **Review** indicates that an admin should check the CV. Export and deliver the file manually. Mark it delivered and update payment status separately. NeatCV does not take payment or send files. Archive hides an order from staff. It does not delete its data. For a verified customer deletion request, use the explicit **Erase order data** action on the relevant order and handle independent copies under your retention process. Insights includes archived orders. Export CSV downloads the currently filtered order list.

## Import an old CV or tailor it for a job

1. In [Admin settings](http://127.0.0.1:3000/admin#settings), choose OpenAI or Gemini. Paste the key. The server requests the provider’s model list automatically. Choose **Read old CVs**, **Rewrite for a job** and optionally a distinct **Fallback model**. Select **Save connection** to activate the choices. Refresh models reloads the list. Test saved key checks that the provider lists the selected models. Some listed models may lack file or structured output support. Test extraction separately with a fictional CV. Model availability and billing depend on your account. One connection is active at a time.
2. To collect old CVs directly, enable **Allow CV attachments on callbacks**, keep callback requests enabled and save gallery settings. This is off by default. Customers can optionally attach a CV with permission. A staff member can also upload a file directly in the editor.
3. In the editor select **Import**. Use the attached CV, choose a file (PDF, DOCX, TXT, JPG or PNG, up to 5 MB), paste text, or tailor the current CV. DOCX uses the document body text only. PDF is preferable for complex formatting. Enter an optional target role and job description, or leave both empty for extraction only.
4. Confirm permission before processing. Only the selected provider is called. Staff uploads and pasted text are processed in memory. The AI provider receives CV content and job details under its own data policies. Review every field against the source, correct mistakes and apply. The design and current portrait are preserved. Verify that any existing portrait belongs to the candidate. Save to the order separately.

## Model routing and usage

- An import without a target uses the reading model. Tailoring an existing draft uses the writing model. For an old CV plus job details, separate models run in sequence. Only the extracted details and job instructions go to the second model. Choosing the same model combines those steps in one call.
- When enabled, fallback retries a failed step once with another model on the same provider. A new call can incur additional charges. A missing fallback leaves retries off. The review screen names the models that returned usable results.
- In **Settings → Cost estimates**, review USD rates per million input, cached input and output tokens. Starter rates for [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) and [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) are editable snapshots. Other models need rates entered before their costs can be estimated. Use the normal input rate for cached input if no discount applies. Rates apply to future calls only.
- **Insights → AI usage** shows all-time provider attempts by CV, model and task. Order details also show their own usage. Standalone drafts have a random ID, preserved in editable files. Use New CV for a new candidate. Failed or unpriced calls without sufficient billing information are flagged. Estimates exclude separate fees, discounts and taxes. Check actual charges with your provider. External MCP client usage is outside these totals.
- Discovery uses the provider model catalog and skips known unrelated families. A key is sent only to the selected provider through this server. The usage ledger stores counts and metadata without prompts or document content.

## Storage

The server stores orders, activity, team accounts and saved CVs in SQLite in ~/.neatcv-data (override NEATCV_DATA). Customer attachments expire after seven days. Cleanup runs hourly and on startup. Admins can remove attachments immediately. Saved CVs and order records persist independently. Protect the entire directory and its backups. The AI key is encrypted in provider.enc with a local key in provider.key in the same directory. Anyone with both files can recover it. Only the admin can change or disconnect a provider. No API key is returned by the settings API.


In **Admin → Settings → Backups**, version 2 exports live order data, unexpired originals, revisions, and associated portraits, but not AI keys, sessions, or independent MCP drafts. Restore requires a fresh safety export and typed confirmation. Do not use legacy version 1 files as full replacements. The JSON limit is 12 MiB; for larger local stores use your administrator’s SQLite backup procedure, not a live file copy. See the [data recovery and erasure guidance](CLOUDFLARE.md#backups).

## Staff workflow

1. Choose the design the customer requested. Enter the name, target role and contact line. For portrait designs, upload a photo or select the corresponding photo-free portal layout.
2. Open a section and type or paste text. Tap Heading, Dates or Bullet to format the current line or selected lines. The shortcuts are a leading #, @ or - followed by a space. Tap again to remove formatting. Sections can be moved, renamed, added or removed. Skills, languages, tools, interests, certifications and contact sections move to the sidebar in Harbour, Grove and Indigo.
3. Review the preview: name, dates, contact, claims, portrait and page fit. Keep one page for short CVs, or choose Up to 2 pages in Page layout if relevant content needs more room. Export PDF uses the same pagination as the live preview and blocks overflow instead of clipping content. Files → Print CV uses the browser print dialog. Choose A4, backgrounds on, headers and footers off, no margins and 100% scale.
4. Files → Save editable file downloads a Studio JSON draft including any uploaded portrait, even when the portrait is hidden. Remove the photo first if it should be omitted. Files → Open editable file restores a Studio draft. Legacy JSON uses a different format.
5. Standalone drafts stay in the current tab only. Use Files → Save editable file to keep an explicitly saved copy in approved private storage, or work from an assigned order for server autosave and version history. Unsaved standalone edits do not survive reload or sign-out.

## Connect an AI tool using MCP

Use a client supporting local MCP over stdio on the same computer and OS account as the server. Add the following entry to its MCP configuration, adapting paths if the folder moves. The command must run the script directly. Restart the client after saving.

```json
{
  "mcpServers": {
    "neatcv": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/Users/amnas/Desktop/NeatCV-Complete/mcp.mjs"]
    }
  }
}
```

The client can call **list_designs** and **prepare_cv**. Try this prompt with fictional information first.

> Use NeatCV prepare_cv to make a Mint draft for Priya Kumar, a data analyst in Kochi. Include Excel and SQL under Skills. Use only these facts. Return the review code.

On the phone or desktop open **/create → From AI**, enter the code under **Have a review code?** and review the draft before selecting **Use this draft**. Only share candidate data with an approved AI service and with permission. The MCP server cannot read active staff drafts or send messages. It writes new drafts to ~/.neatcv-inbox. Both processes can use a shared private NEATCV_INBOX directory instead. Codes can be reused for 24 hours. Expired drafts are rejected and cleaned up at server startup, hourly while running, or on the next submission. Treat codes as private.

## Phone access and hosting

For phone access, set ADMIN_PASSWORD in the server environment before starting the server. Put an HTTPS reverse proxy in front of the Node service. Open the HTTPS address followed by /admin or /jobs. Keep HOST at the default 127.0.0.1 for a proxy on this computer. If a separate proxy needs a network interface, restrict the listening port to the proxy. PORT defaults to 3000. Allow request bodies of at least 8 MB for base64 uploads and up to 250 seconds for a two-step AI import with fallback retries.

Use HTTPS, login and upload rate limits, persistent private storage, controlled backups and an appropriate retention policy before public deployment. Serve only the Node application. Never publish the project directory. The gallery and callback submission are public. Admin and staff sign in at /login with a session cookie, or with Google when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (see CLOUDFLARE.md). API clients can use HTTP Basic credentials. No remote deployment or live AI service is included.

## Before delivering a customer CV

Follow the [CV delivery checklist](CV-DELIVERY-CHECKLIST.md). The public sample artwork is generated from the same renderer and print CSS as the delivered PDFs. After a renderer or sample change, regenerate it with `node scripts/generate-gallery-previews.mjs` (Chrome and Poppler required) and verify the source stamp with `node scripts/generate-gallery-previews.mjs --check`.
