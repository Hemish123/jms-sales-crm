# JMS Sales CRM — AI-first, chat-first

A CRM for a small/mid-sized sales team that you can run **by chatting** (typing or voice) on your phone, with normal screens and an admin dashboard on the web.

```
Lead (chat · voice · form · business-card photo)
  → follow-ups & stages (cold / warm / hot)
  → proposal email with decks (AI-drafted)
  → commercial proposal (your .docx format, or AI-written PDF)
  → won → customer master (GSTIN) → SOW with payment milestones → e-signature
  → GST tax invoice per milestone → payments → paid
```

The full journey flowchart is in [`docs/flowchart.md`](docs/flowchart.md).

---

## 1. What's in the box

| Area | What it does |
|---|---|
| **Login** | Microsoft 365 (Entra ID) and Google SSO. Invite-only: the admin adds a user's email, then that person signs in with their work account. Emails in `ADMIN_EMAILS` become master admin on first login. |
| **Roles** | **Admin** sees everything, manages users, settings, templates, dashboard. **Sales** owns their leads end-to-end (proposals, SOW, invoices, payments). **Telesales** adds and qualifies leads, logs calls, schedules follow-ups, hands leads to sales. Rules live in `src/lib/permissions.ts`. |
| **Lead capture** | Chat ("Add Priya from Acme, 98200 12345, wants a Shopify store"), voice (🎤, browser speech-to-text, `en-IN`), form, or 📷 business-card photo read by AI. The person who adds the lead is the owner; date/time is automatic; duplicates (email/phone) are checked. |
| **Lead master** | Deliberately few fields: contact, phone, email, company, designation, city, requirement, first conversation, estimated value, source, stage, temperature, owner, next follow-up. |
| **Customer master** | Legal name, GSTIN (state auto-derived), PAN, billing address, state code, accounts email. Needed before SOW/invoice. |
| **Stages** | New → Contacted → Follow-up → Qualified → Proposal sent → Commercial sent → Negotiation → Won / Lost. Some move automatically (first call → Contacted, proposal sent → Proposal sent, SOW signed → Won). |
| **Follow-ups** | Reminders per lead; Today / Overdue / Upcoming list; tap to call or mark done. |
| **Document repository** | Sales decks, case studies, brochures, and the **sample formats** (templates) for commercial proposals and SOWs. |
| **Send proposal** | Pick decks → AI drafts a personal email from the conversation notes → review/edit → Send. Mail goes **from the salesperson's own Outlook/Gmail** (falls back to SMTP). |
| **Commercial proposal** | Enter amount (+ optional lines). *Template mode* fills your uploaded .docx (client name, amount, GST, total, amount in words…). *AI mode* writes a detailed proposal PDF. AI drafts the covering email. |
| **SOW** | Template or AI-drafted, with payment milestones (% of total). Sent with a secure link; the client types their name to sign; timestamp + IP are stored and a signature certificate PDF is available. |
| **GST invoice** | Per milestone or custom item. CGST+SGST (same state) or IGST (inter-state) chosen automatically; SAC code; FY numbering `JMS/2026-27/0001`; amount in words (Indian system); bank details; PDF. |
| **Payments** | Record UTR/UPI/cheque payments; partial payments tracked; overdue flagged; milestone marked paid. |
| **Dashboard (admin)** | New leads, open pipeline value, win rate, overdue follow-ups, invoiced, collected, outstanding, overdue payments, pipeline by stage, team performance, hot/warm/cold. |
| **AI chat** | Every action above is available in chat. The AI creates **drafts only**; a person always taps Send for anything that leaves the company. |
| **Mobile** | Mobile-first PWA (installable from the browser, bottom tabs, camera + mic). Desktop gets a sidebar. |

## 2. Assumptions we made (change any of these)

1. **Single company (JMS Tech) per deployment.** For clients later, deploy one instance per client (simplest, data fully separated) or add a `tenantId` column — see §9.
2. **India GST.** Default 18%, SAC `998314` (IT design & development services), FY April–March. All editable in Admin → Company & GST.
3. **Currency INR**, timezone **Asia/Kolkata** (env vars).
4. **E-signature is a simple typed-name acceptance** with audit trail (email link, name, time, IP). That is generally enough for SOWs under the IT Act for commercial contracts, but if you need Aadhaar eSign / DSC or DocuSign, plug it in at `sendSowForSignature` in `src/lib/services/billing.ts`.
5. **Voice uses the browser's speech recognition** (Chrome/Edge/Android, Safari 14.1+). It is free and needs no server. On browsers without it the mic button hides.
6. **Templates are .docx with `{{placeholders}}`** (not PDF), so your team can design them in Word.
7. **Invoices are tax invoices, not e-invoices.** If JMS's turnover crosses the e-invoicing threshold, add IRN/QR generation via a GSP (see §9).

## 3. Tech stack

- **Next.js 16** (App Router, server actions) + **React 19** + **Tailwind CSS 4** — one codebase for mobile web, desktop and API.
- **PostgreSQL** with **Drizzle ORM** (SQL migrations in `drizzle/`).
- **Auth.js (NextAuth v5)** for Microsoft Entra ID and Google.
- **Claude API** (`@anthropic-ai/sdk`, model `claude-opus-5-5`) for the chat agent, email/proposal/SOW drafting and business-card reading.
- **pdf-lib** for invoice/proposal/SOW PDFs, **docxtemplater** for filling Word templates.
- **Storage:** local disk or any S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO).
- **Email:** Microsoft Graph `sendMail` / Gmail API using the user's own SSO token; SMTP fallback.

```
src/
  app/
    (app)/            signed-in screens: chat (/), leads, follow-ups, documents, proposals, sows, invoices, admin
    api/chat          AI chat endpoint
    api/ocr           business-card reader
    api/files/...     authenticated downloads
    sign/[token]      public SOW signing page
    login             SSO login
    actions.ts        server actions used by the forms
  lib/
    ai/               client.ts (Claude), agent.ts (tool loop), tools.ts (20 CRM tools), ocr.ts
    services/         leads, documents, proposals, billing (SOW/milestones/invoices/payments), dashboard, users, settings
    db/schema.ts      all tables
    permissions.ts    role rules + row-level scoping
    gst.ts            GST maths, state codes, amount in words, FY
    mail.ts storage.ts docx.ts pdf/
drizzle/              SQL migrations
templates/            sample commercial proposal + SOW .docx
scripts/              migrate, seed, make-templates
docs/flowchart.md     journey flowchart
```

The same **service layer** (`src/lib/services`) is used by the screens and by the AI tools, so permissions and business rules are enforced once.

## 4. Run it locally (15 minutes)

Prerequisites: Node 20.9+ (22 recommended), Docker (or a local Postgres 16).

```bash
npm install
cp .env.example .env            # fill in at least AUTH_SECRET, ADMIN_EMAILS, ANTHROPIC_API_KEY
docker compose up -d db         # Postgres on localhost:5432 (user/pass/db = crm)
npm run db:migrate
npm run db:seed                 # first admin + company settings + sample templates
# SEED_DEMO=true npm run db:seed   # optional: demo users and 3 demo leads
npm run dev                     # http://localhost:3000
```

For a quick local try without setting up SSO, set `DEV_LOGIN=true` in `.env` and sign in with your admin email (only works when `NODE_ENV` is not production).

Generate `AUTH_SECRET` with `npx auth secret` or `openssl rand -base64 32`.

## 5. Authentication setup

### Microsoft 365 (Entra ID)
1. Azure portal → **Microsoft Entra ID → App registrations → New registration**.
2. Supported account types: *this organisation only* (JMS internal) or *any organisation* (for client deployments, then use issuer `https://login.microsoftonline.com/common/v2.0`).
3. Redirect URI (Web): `https://YOUR-DOMAIN/api/auth/callback/microsoft-entra-id` (and `http://localhost:3000/...` for dev).
4. **Certificates & secrets → New client secret.**
5. **API permissions → Microsoft Graph → Delegated:** `openid`, `profile`, `email`, `offline_access`, `User.Read`, `Mail.Send` → **Grant admin consent**.
6. Set `AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`, `AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://login.microsoftonline.com/<tenant-id>/v2.0`.

### Google Workspace / Gmail
1. Google Cloud console → **APIs & Services → OAuth consent screen** (Internal for Workspace).
2. Enable the **Gmail API**. Add scope `https://www.googleapis.com/auth/gmail.send`.
3. **Credentials → OAuth client ID → Web application**, redirect `https://YOUR-DOMAIN/api/auth/callback/google`.
4. Set `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`.

Users must be added in **Admin → Users** (or listed in `ADMIN_EMAILS`) before they can sign in.

### Email sending
Mail is sent as the signed-in user through Microsoft Graph or Gmail (tokens are saved at login and refreshed automatically). If a user's token is missing or expired beyond refresh, the SMTP settings are used with the user as Reply-To. In development with neither, emails are printed to the console.

## 6. Deploy

**Option A — Vercel + managed Postgres (fastest).**
1. Push the repo to GitHub, import in Vercel.
2. Database: Neon, Supabase or Azure Database for PostgreSQL. Put the URL in `DATABASE_URL`.
3. Storage: Vercel has no persistent disk, so set `STORAGE_DRIVER=s3` with Cloudflare R2 / S3 credentials.
4. Add all env vars from `.env.example`; set `APP_URL` and `AUTH_URL` to the production URL.
5. Run migrations once from your machine: `DATABASE_URL=... npm run db:migrate && npm run db:seed`.
6. The chat route allows up to 120 s (`maxDuration`); on Vercel's Hobby plan the cap is lower, so use Pro.

**Option B — Docker on a VM (Azure, AWS Lightsail, DigitalOcean).**
```bash
cp .env.example .env   # production values, DEV_LOGIN=false
docker compose up -d --build     # app on :3000, migrations run on start
docker compose exec app npx tsx scripts/seed.ts
```
Put Nginx/Caddy in front for HTTPS. Back up the `pgdata` and `uploads` volumes (or use S3 storage).

**Option C — Azure App Service** (natural if you're on Microsoft 365): deploy the Docker image, use Azure Database for PostgreSQL and Azure Blob via an S3-compatible gateway or switch `storage.ts` to `@azure/storage-blob`.

Go-live checklist: `DEV_LOGIN=false` · HTTPS · SSO redirect URIs point at the real domain · company GSTIN, address and bank details filled in Admin → Company & GST · your own templates uploaded · database backups on.

## 7. Writing proposal and SOW templates

Open `templates/*.docx` in Word, apply your letterhead and wording, keep the placeholders, and upload in **Documents** with category *Commercial proposal template* or *SOW template*.

**Commercial proposal placeholders:** `{{proposal_no}}` `{{date}}` `{{client_name}}` `{{company_name}}` `{{contact_name}}` `{{designation}}` `{{city}}` `{{requirement}}` `{{amount}}` `{{gst_rate}}` `{{gst_amount}}` `{{total_amount}}` `{{amount_words}}` `{{validity}}` `{{notes}}` `{{our_company}}` `{{our_gstin}}`; table/list loop: `{{#items}}{{sr}} {{description}} {{amount}}{{/items}}`.

**SOW placeholders:** `{{title}}` `{{date}}` `{{client_name}}` `{{contact_name}}` `{{scope}}` `{{total_amount}}` `{{amount_words}}` `{{our_company}}`; loop: `{{#milestones}}{{sr}} {{name}} {{percent}} {{amount}} {{due_date}}{{/milestones}}`.

Tip: type each placeholder in one go in Word (don't format half of it), or Word may split it internally.

## 8. The AI layer

- **Chat agent** (`src/lib/ai/agent.ts`): a tool-use loop on the Claude Messages API with 20 CRM tools (`src/lib/ai/tools.ts`) — search/create/update leads, log activities, follow-ups, documents, draft proposal email, commercial proposal, customer master, SOW, invoice, record payment, list invoices, pipeline summary, team, hand over. Tool inputs are validated with Zod; tools call the same services as the UI, so a telesales user can't raise an invoice through chat either.
- **Guardrails:** the AI only creates drafts for anything external (emails, proposals, SOWs, invoices); a person taps Send. It never invents ids, amounts or GST details.
- **Conversation memory:** each chat thread is stored in `chat_messages` exactly as sent to the API and replayed unchanged. The chat resumes the same thread for 12 hours; "New chat" starts fresh.
- **Business cards:** photo → Claude vision with a strict output schema → prefilled fields the user confirms.
- **Model:** `claude-opus-5-5` (override with `ANTHROPIC_MODEL`). Server-side refusal fallback is enabled (`fallbacks: "default"`); remove `FALLBACK` in `src/lib/ai/client.ts` to opt out. The system prompt is cached to cut cost and latency.
- **Cost control:** effort is `medium` for chat, `low` for card reading, `high` only for long proposals/SOWs. Watch usage in the Anthropic Console; set a monthly spend limit there.

## 9. Known gaps and next steps

- **GST e-invoicing (IRN + QR)** via a GSP (ClearTax, Masters India, IRIS) if turnover crosses the threshold.
- **WhatsApp Business API** to send proposals/invoice links and log replies.
- **Inbound email logging** (Graph/Gmail webhooks) so client replies land on the timeline.
- **Payment gateway links** (Razorpay/Cashfree) on invoices with auto-reconciliation.
- **Tally/Zoho Books export** of invoices and payments.
- **Aadhaar eSign / DocuSign** for SOWs that need stronger signatures.
- **Multi-tenant** for selling to clients: add `tenantId` to every table and to `withScope`, or run one deployment per client.
- **Automated tests:** the code was type-checked, built, and smoke-tested end to end (form lead → customer/GST → SOW from template → send → client e-sign → IGST invoice → partial payment → dashboard). The AI chat paths need an `ANTHROPIC_API_KEY` to exercise; add Playwright tests in CI.

## 10. Useful commands

| Command | What |
|---|---|
| `npm run dev` | Dev server |
| `npm run build && npm start` | Production build/run |
| `npm run typecheck` | TypeScript check |
| `npm run db:generate` | New migration after editing `schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | First admin, settings, sample templates |
| `npx tsx scripts/make-templates.ts` | Rebuild the sample .docx templates |
