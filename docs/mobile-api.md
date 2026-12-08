# JMS Sales CRM — Mobile & REST API Specification

This document describes the HTTP APIs for integrating **JMS Sales CRM** into a React Native mobile application.

> **Implementation Status Notice**
> All REST endpoints documented below (including `POST /api/mobile/auth` and `Authorization: Bearer <jwt>` support in `getActor()`) are **implemented (`[LIVE]`)** in `src/app/api/**`.

---

## 1. Base URL & Environments

| Environment | Base URL |
|---|---|
| Local Dev | `http://localhost:3000` |
| Production (Azure) | `https://jms-sales-crm-chada2g6c4ayeda4.centralindia-01.azurewebsites.net` |

All JSON endpoints expect and return `Content-Type: application/json` unless noted as `multipart/form-data` or binary download.

---

## 2. Authentication & Roles

### Current Web Auth (`[LIVE]`)
- `GET/POST /api/auth/*` — Auth.js v5 (Microsoft Entra ID & Google SSO) using HTTP-only session cookies.
- Any request without a valid session returns `401 Unauthorized`.

### Mobile Bearer Auth (`[LIVE]`)
For React Native, `getActor()` in `src/lib/auth.ts` accepts:
```http
Authorization: Bearer <jwt>
```
obtained via `POST /api/mobile/auth` (in addition to Auth.js session cookies for web).

### Roles & Permissions (`src/lib/permissions.ts`)

| Role | Visibility | Capabilities |
|---|---|---|
| `admin` | All leads, invoices, SOWs, team metrics | Everything: manage users & company/GST settings, reassign any lead, delete documents, cancel invoices, view team dashboard. |
| `sales` | Only leads they own or created | Create/update leads, log activities, schedule/complete follow-ups, hand over own leads, upload documents, draft/send intro & commercial proposals, create/send SOWs, create/send invoices, record payments. |
| `telesales` | Only leads they own or created | Create/update leads, log activities, schedule/complete follow-ups, hand over own leads to sales, draft/send intro proposals. **Cannot** send commercial proposals, create SOWs, create invoices, record payments, upload documents, or view team admin screens. |

### Common Error Responses

| Status | Body | Meaning |
|---|---|---|
| `400` | `{ "error": "Validation / business rule message" }` | Bad request or validation failure |
| `401` | `{ "error": "Not signed in" }` | Missing or expired session / Bearer token |
| `403` | `{ "error": "You do not have permission to do that." }` | Role or row-level ownership check failed |
| `404` | `{ "error": "Not found" }` | Record does not exist |
| `500` | `{ "error": "Internal error message" }` | Server or upstream AI/mail failure |

---

## 3. Enums & Shared Types (`src/lib/db/schema.ts`)

- **`Role`**: `"admin" | "sales" | "telesales"`
- **`LeadStage`**: `"new" | "contacted" | "follow_up" | "qualified" | "proposal_sent" | "commercial_sent" | "negotiation" | "won" | "lost"`
- **`Temperature`**: `"cold" | "warm" | "hot"`
- **`LeadSource`**: `"chat" | "voice" | "form" | "card_scan" | "referral" | "website" | "event" | "other"`
- **`ActivityType`**: `"note" | "call" | "meeting" | "email" | "whatsapp" | "stage_change" | "system"`
- **`DocCategory`**: `"deck" | "case_study" | "brochure" | "template_commercial" | "template_sow" | "other"`
- **`ProposalKind`**: `"intro" | "commercial"`
- **`DraftStatus`**: `"draft" | "sent"`
- **`SowStatus`**: `"draft" | "sent" | "signed" | "declined"`
- **`MilestoneStatus`**: `"pending" | "invoiced" | "paid"`
- **`InvoiceStatus`**: `"draft" | "sent" | "partially_paid" | "paid" | "cancelled"`
- **`PaymentMode`**: `"bank_transfer" | "upi" | "cheque" | "card" | "other"`
- **`UiAction`** (returned by Chat):
  ```ts
  type UiAction =
    | { type: "lead"; leadId: string; label: string }
    | { type: "proposal_draft"; proposalId: string; label: string }
    | { type: "sow_draft"; sowId: string; label: string }
    | { type: "invoice_draft"; invoiceId: string; label: string };
  ```

---

## 4. Endpoint Index

| Area | Endpoint | Status |
|---|---|---|
| Auth | `GET/POST /api/auth/*` | `[LIVE]` |
| Auth | `POST /api/mobile/auth`, `GET /api/me` | `[LIVE]` |
| AI Chat | `POST /api/chat` | `[LIVE]` |
| AI Chat | `GET /api/chat/threads`, `GET /api/chat/threads/[id]` | `[LIVE]` |
| Card OCR | `POST /api/ocr` | `[LIVE]` |
| Files | `GET /api/files/[kind]/[id]` | `[LIVE]` |
| Leads | `GET /api/leads`, `POST /api/leads`, `GET /api/leads/duplicates` | `[LIVE]` |
| Leads | `GET /api/leads/[id]`, `PATCH /api/leads/[id]` | `[LIVE]` |
| Leads | `POST /api/leads/[id]/activities`, `POST /api/leads/[id]/reassign` | `[LIVE]` |
| Follow-ups | `GET /api/follow-ups`, `POST /api/leads/[id]/follow-ups`, `POST /api/follow-ups/[id]/complete` | `[LIVE]` |
| Customers | `GET /api/customers`, `PUT /api/leads/[id]/customer` | `[LIVE]` |
| Proposals | `POST /api/leads/[id]/proposals/intro`, `POST /api/leads/[id]/proposals/commercial` | `[LIVE]` |
| Proposals | `GET /api/proposals/[id]`, `PATCH /api/proposals/[id]`, `POST /api/proposals/[id]/send` | `[LIVE]` |
| SOW & Milestones | `GET /api/leads/[id]/milestones`, `POST /api/leads/[id]/milestones` | `[LIVE]` |
| SOW & Milestones | `POST /api/leads/[id]/sows`, `GET /api/sows/[id]`, `POST /api/sows/[id]/send` | `[LIVE]` |
| Invoices & Payments | `GET /api/invoices`, `GET /api/invoices/overdue`, `POST /api/leads/[id]/invoices` | `[LIVE]` |
| Invoices & Payments | `GET /api/invoices/[id]`, `POST /api/invoices/[id]/send`, `POST /api/invoices/[id]/payments`, `POST /api/invoices/[id]/cancel` | `[LIVE]` |
| Documents | `GET /api/documents`, `POST /api/documents`, `DELETE /api/documents/[id]` | `[LIVE]` |
| Dashboard & Admin | `GET /api/dashboard`, `GET /api/users`, `POST /api/users`, `PATCH /api/users/[id]`, `GET /api/settings`, `PUT /api/settings` | `[LIVE]` |

---

## 5. Authentication Endpoints

### 5.1 NextAuth SSO Endpoints `[LIVE]`
- **Endpoints:** `GET /api/auth/providers`, `GET /api/auth/session`, `GET /api/auth/signin/microsoft-entra-id`, `GET /api/auth/signin/google`, `GET /api/auth/callback/microsoft-entra-id`, `GET /api/auth/callback/google`, `POST /api/auth/signout`
- **Notes:** Uses HTTP-only cookies. Users must exist in `users` (with `active: true`) or match `ADMIN_EMAILS`.

### 5.2 Mobile Token Exchange `[LIVE]`
`POST /api/mobile/auth`

Exchanges a Microsoft Entra ID / Google OAuth ID token (or access token) obtained in React Native for a signed CRM JWT.

- **Auth:** Public
- **Request Body:**
  ```json
  {
    "provider": "microsoft-entra-id",
    "idToken": "eyJ0eXAiOiJKV1QiLC...",
    "accessToken": "EwAoA8l6BAAU...",
    "refreshToken": "0.ARsA..."
  }
  ```
- **Response (`200`):**
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 2592000,
    "user": {
      "id": "6f8a9c10-2b4d-4e9f-9a1b-1234567890ab",
      "email": "hemish@jmstech.co",
      "name": "Hemish Pansuriya",
      "role": "admin"
    }
  }
  ```
- **Errors:** `401` (invalid provider token), `403` (user not invited or deactivated).

### 5.3 Current User Profile `[LIVE]`
`GET /api/me`

- **Auth:** Required
- **Response (`200`):**
  ```json
  {
    "id": "6f8a9c10-2b4d-4e9f-9a1b-1234567890ab",
    "email": "hemish@jmstech.co",
    "name": "Hemish Pansuriya",
    "role": "admin"
  }
  ```

---

## 6. AI Chat & Business Card OCR

### 6.1 Send Chat Message `[LIVE]`
`POST /api/chat`

Runs a conversational AI turn with 20 CRM tools (create/search leads, log activities, schedule follow-ups, draft proposals/SOWs/invoices, record payments, view pipeline). Max execution timeout: `120s`.

- **Auth:** Required
- **Request Body:**
  ```json
  {
    "threadId": "9a1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
    "text": "Add Priya Shah from Acme Retail, 9820012345, wants a Shopify store, hot lead",
    "source": "chat"
  }
  ```
  - `threadId` (`string | undefined`): UUID of existing thread. Omit to start a new thread.
  - `text` (`string`, required): 1–8000 characters.
  - `source` (`"chat" | "voice"`, optional): defaults to `"chat"`. When `"voice"`, prefixes `[spoken]` internally.
- **Response (`200`):**
  ```json
  {
    "threadId": "9a1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
    "text": "Added Priya Shah (Acme Retail) as a hot lead. Would you like to schedule a follow-up?",
    "ui": [
      {
        "type": "lead",
        "leadId": "3f2e1d0c-9b8a-7f6e-5d4c-3b2a10987654",
        "label": "Priya Shah · Acme Retail"
      }
    ]
  }
  ```
- **Errors:**
  - `400`: `{ "error": "Bad request" }`
  - `401`: `{ "error": "Not signed in" }`
  - `500`: `{ "error": "The assistant is unavailable right now. Please try again." }`

### 6.2 List Chat Threads `[LIVE]`
`GET /api/chat/threads`

- **Auth:** Required
- **Response (`200`):**
  ```json
  {
    "threads": [
      {
        "id": "9a1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
        "title": "New chat",
        "createdAt": "2026-12-04T04:30:00.000Z",
        "updatedAt": "2026-12-04T04:35:00.000Z"
      }
    ]
  }
  ```

### 6.3 Get Thread Messages `[LIVE]`
`GET /api/chat/threads/[id]`

- **Auth:** Required (own thread only)
- **Response (`200`):**
  ```json
  {
    "threadId": "9a1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
    "messages": [
      {
        "id": "uuid",
        "role": "user",
        "text": "Add Priya from Acme, 9820012345",
        "ui": []
      },
      {
        "id": "uuid",
        "role": "assistant",
        "text": "Added Priya...",
        "ui": [{ "type": "lead", "leadId": "uuid", "label": "Priya · Acme" }]
      }
    ]
  }
  ```

### 6.4 Business Card OCR `[LIVE]`
`POST /api/ocr`

Extracts structured contact fields from 1–2 business-card images (front/back) and stores the first image in storage (`cards/...`). Max execution timeout: `60s`.

- **Auth:** Required
- **Request (`multipart/form-data`):**
  - `image`: 1 or 2 image files (`image/jpeg`, `image/png`, `image/webp`), max `8 MB` each.
- **Response (`200`):**
  ```json
  {
    "card": {
      "contactName": "Priya Shah",
      "designation": "Head of Digital",
      "companyName": "Acme Retail Pvt Ltd",
      "email": "priya@acmeretail.example",
      "phone": "+91 98200 12345",
      "website": "https://acmeretail.example",
      "city": "Mumbai",
      "address": "102 Trade Centre, BKC, Mumbai 400051",
      "gstin": "27AABCA1234B1Z5"
    },
    "cardImageKey": "cards/2026-12-04/uuid-card.jpg"
  }
  ```
- **Errors:**
  - `400`: `{ "error": "No image" }` | `{ "error": "Use a JPG, PNG or WebP photo." }` | `{ "error": "Photo is larger than 8 MB." }`
  - `401`: `{ "error": "Not signed in" }`
  - `500`: `{ "error": "Couldn't read the card. Try a sharper photo or type the details." }`

---

## 7. Authenticated File Downloads

### 7.1 Download / Preview File `[LIVE]`
`GET /api/files/[kind]/[id]`

Streams stored PDFs, Word `.docx` files, or generated SOW signature certificate PDFs. Re-checks lead access permissions for `proposal`, `sow`, `sow-cert`, and `invoice`.

- **Auth:** Required
- **Path Params:**
  - `kind`: `"document" | "proposal" | "sow" | "sow-cert" | "invoice"`
  - `id`: UUID of the document, proposal, SOW, or invoice
- **Response (`200`):** Raw binary file stream
  - `Content-Type`: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, or document's `mimeType`
  - `Content-Disposition`: `inline; filename="..."`
- **Errors:** `401` (`Not signed in`), `404` (`Not found`)

---

## 8. Leads, Activities & Follow-ups `[LIVE]`

### 8.1 List Leads
`GET /api/leads`

- **Auth:** Required (scoped by role: `admin` sees all, `sales`/`telesales` see owned or created)
- **Query Params:**
  - `q` (`string`, optional): matches contactName, companyName, email, or phone
  - `stage` (`LeadStage`, optional)
  - `temperature` (`Temperature`, optional)
  - `ownerId` (`uuid`, optional)
  - `limit` (`number`, optional, default `100`, max `500`)
- **Response (`200`):**
  ```json
  {
    "leads": [
      {
        "id": "uuid",
        "contactName": "Priya Shah",
        "companyName": "Acme Retail Pvt Ltd",
        "email": "priya@acmeretail.example",
        "phone": "+91 98200 12345",
        "stage": "proposal_sent",
        "temperature": "hot",
        "estimatedValue": 450000,
        "nextFollowUpAt": "2026-12-05T05:30:00.000Z",
        "createdAt": "2026-12-03T10:00:00.000Z",
        "updatedAt": "2026-12-03T12:00:00.000Z",
        "ownerName": "Riya",
        "ownerId": "uuid"
      }
    ]
  }
  ```

### 8.2 Check Duplicate Leads
`GET /api/leads/duplicates?email=...&phone=...`

- **Auth:** Required
- **Response (`200`):**
  ```json
  {
    "duplicates": [
      {
        "id": "uuid",
        "contactName": "Priya Shah",
        "companyName": "Acme Retail Pvt Ltd",
        "ownerId": "uuid"
      }
    ]
  }
  ```

### 8.3 Create Lead
`POST /api/leads`

- **Auth:** Required (creator becomes initial `ownerId`)
- **Request Body:**
  ```json
  {
    "contactName": "Priya Shah",
    "email": "priya@acmeretail.example",
    "phone": "+91 98200 12345",
    "companyName": "Acme Retail Pvt Ltd",
    "designation": "Head of Digital",
    "city": "Mumbai",
    "website": "https://acmeretail.example",
    "source": "card_scan",
    "requirement": "Shopify store + ERP integration",
    "estimatedValue": 450000,
    "temperature": "hot",
    "firstConversation": "Spoke at retail expo, wants proposal this week",
    "nextFollowUpAt": "2026-12-05T11:00:00+05:30",
    "cardImageKey": "cards/2026-12-04/uuid-card.jpg"
  }
  ```
  - Required: `contactName` AND at least one of `email` or `phone`.
- **Response (`201`):** `{ "lead": { ...LeadRow } }`
- **Errors:** `400` (`Contact name is required.` | `Add at least an email or a phone number.`)

### 8.4 Get Lead Detail
`GET /api/leads/[id]`

- **Auth:** Required (must be visible to actor)
- **Response (`200`):**
  ```json
  {
    "lead": {
      "id": "uuid",
      "contactName": "Priya Shah",
      "email": "priya@acmeretail.example",
      "phone": "+91 98200 12345",
      "companyName": "Acme Retail Pvt Ltd",
      "designation": "Head of Digital",
      "city": "Mumbai",
      "website": "https://acmeretail.example",
      "source": "form",
      "requirement": "Shopify store + ERP integration",
      "estimatedValue": 450000,
      "stage": "proposal_sent",
      "temperature": "hot",
      "ownerId": "uuid",
      "createdById": "uuid",
      "customerId": "uuid",
      "nextFollowUpAt": "2026-12-05T05:30:00.000Z",
      "lostReason": null,
      "cardImageKey": null,
      "createdAt": "2026-12-03T10:00:00.000Z",
      "updatedAt": "2026-12-03T12:00:00.000Z"
    },
    "owner": { "id": "uuid", "name": "Riya", "email": "riya@jmstech.co" },
    "customer": { "id": "uuid", "name": "Acme Retail Pvt Ltd", "gstin": "27AABCA1234B1Z5", "..." : "..." },
    "activities": [
      { "id": "uuid", "type": "call", "summary": "Discussed scope", "occurredAt": "2026-12-03T10:30:00.000Z", "userName": "Riya" }
    ],
    "followUps": [
      { "id": "uuid", "leadId": "uuid", "assigneeId": "uuid", "dueAt": "2026-12-05T05:30:00.000Z", "note": "Check quote feedback", "done": false, "doneAt": null }
    ],
    "proposals": [],
    "sows": [],
    "milestones": [],
    "invoices": []
  }
  ```

### 8.5 Update Lead
`PATCH /api/leads/[id]`

- **Auth:** Required
- **Request Body** (all fields optional):
  ```json
  {
    "stage": "negotiation",
    "temperature": "hot",
    "lostReason": null,
    "contactName": "Priya Shah",
    "email": "priya@acmeretail.example",
    "phone": "+91 98200 12345",
    "companyName": "Acme Retail Pvt Ltd",
    "designation": "VP Digital",
    "city": "Mumbai",
    "website": "https://acmeretail.example",
    "requirement": "Shopify + ERP",
    "estimatedValue": 500000,
    "nextFollowUpAt": "2026-12-06T11:00:00+05:30"
  }
  ```
  - Rule: Setting `stage: "lost"` requires `lostReason` (either in this patch or already stored on the lead).
- **Response (`200`):** `{ "lead": { ...LeadRow } }`

### 8.6 Log Activity (and Optional Follow-up)
`POST /api/leads/[id]/activities`

- **Auth:** Required
- **Request Body:**
  ```json
  {
    "type": "call",
    "summary": "Discussed timeline; client wants proposal by Friday.",
    "occurredAt": "2026-12-04T10:00:00+05:30",
    "followUpAt": "2026-12-06T11:00:00+05:30",
    "followUpNote": "Follow up after sending proposal"
  }
  ```
  - `type`: `"note" | "call" | "meeting" | "email" | "whatsapp"`
  - Automatically advances stage from `"new"` → `"contacted"` for non-note activities.
- **Response (`201`):** `{ "activity": { ...ActivityRow } }`

### 8.7 Hand Over / Reassign Lead
`POST /api/leads/[id]/reassign`

- **Auth:** Required (`admin` can reassign any lead; `sales`/`telesales` can hand over leads they own)
- **Request Body:**
  ```json
  { "ownerId": "uuid-of-active-user" }
  ```
- **Response (`200`):** `{ "ok": true }`

### 8.8 List Follow-ups
`GET /api/follow-ups?range=all_open`

- **Auth:** Required (`admin` sees all; others see assigned to self)
- **Query Params:** `range` = `"overdue" | "today" | "upcoming" | "all_open"` (default `"all_open"`)
- **Response (`200`):**
  ```json
  {
    "followUps": [
      {
        "id": "uuid",
        "dueAt": "2026-12-04T05:30:00.000Z",
        "note": "Call back",
        "leadId": "uuid",
        "contactName": "Priya Shah",
        "companyName": "Acme Retail Pvt Ltd",
        "phone": "+91 98200 12345",
        "stage": "follow_up",
        "assigneeName": "Riya"
      }
    ]
  }
  ```

### 8.9 Schedule Follow-up
`POST /api/leads/[id]/follow-ups`

- **Auth:** Required
- **Request Body:**
  ```json
  {
    "dueAt": "2026-12-06T11:00:00+05:30",
    "note": "Review commercial proposal"
  }
  ```
- **Response (`201`):** `{ "followUp": { ...FollowUpRow } }`

### 8.10 Complete Follow-up
`POST /api/follow-ups/[id]/complete`

- **Auth:** Required
- **Request Body:**
  ```json
  { "outcome": "Spoke for 15 mins, asked for commercial quote." }
  ```
- **Response (`200`):** `{ "ok": true }`

---

## 9. Customer Master `[LIVE]`

### 9.1 List Customers
`GET /api/customers?q=...`

- **Auth:** Required (scoped by visible leads for non-admins)
- **Response (`200`):** `{ "customers": [ ...CustomerRow ] }`

### 9.2 Create or Update Customer Linked to Lead
`PUT /api/leads/[id]/customer`

Required before creating GST invoices. Auto-derives `state`, `stateCode`, and `pan` from `gstin` if omitted.

- **Auth:** Required
- **Request Body:**
  ```json
  {
    "name": "Acme Retail Pvt Ltd",
    "gstin": "27AABCA1234B1Z5",
    "pan": "AABCA1234B",
    "billingAddress": "102 Trade Centre, BKC",
    "city": "Mumbai",
    "stateCode": "27",
    "pincode": "400051",
    "email": "accounts@acmeretail.example",
    "phone": "+91 98200 12345"
  }
  ```
- **Response (`200`):** `{ "customer": { ...CustomerRow } }`

---

## 10. Proposals `[LIVE]`

### 10.1 Draft Intro Proposal Email
`POST /api/leads/[id]/proposals/intro`

Uses AI to draft a personalized email accompanying selected sales decks. Always creates a **draft** (`status: "draft"`).

- **Auth:** Required
- **Request Body:**
  ```json
  {
    "docIds": ["uuid-of-deck-1", "uuid-of-case-study-2"],
    "instructions": "Highlight our recent Shopify ERP work"
  }
  ```
- **Response (`201`):** `{ "proposal": { ...ProposalRow } }`

### 10.2 Draft Commercial Proposal
`POST /api/leads/[id]/proposals/commercial`

Generates a `.docx` (template mode) or AI-written `.pdf` commercial proposal + covering email draft.

- **Auth:** Required (`admin` or `sales` only)
- **Request Body:**
  ```json
  {
    "amount": 450000,
    "lines": [
      { "description": "Shopify storefront setup", "amount": 250000 },
      { "description": "ERP inventory sync", "amount": 200000 }
    ],
    "mode": "template",
    "templateDocId": "uuid-of-template-commercial",
    "validityDays": 30,
    "notes": "50% advance, 50% on UAT"
  }
  ```
  - `mode`: `"template" | "ai"` (`templateDocId` required when `mode === "template"`).
- **Response (`201`):** `{ "proposal": { ...ProposalRow } }`

### 10.3 Get Proposal
`GET /api/proposals/[id]`

- **Auth:** Required
- **Response (`200`):** `{ "proposal": { ...ProposalRow } }` (download attached generated file via `GET /api/files/proposal/[id]`).

### 10.4 Edit Proposal Draft
`PATCH /api/proposals/[id]`

- **Auth:** Required (fails if already `sent`)
- **Request Body:**
  ```json
  {
    "toEmail": "priya@acmeretail.example",
    "cc": "founder@acmeretail.example",
    "subject": "Commercial Proposal - Acme Retail",
    "body": "Hi Priya,\n\nPlease find attached...",
    "attachmentDocIds": ["uuid-1"]
  }
  ```
- **Response (`200`):** `{ "proposal": { ...ProposalRow } }`

### 10.5 Send Proposal Email
`POST /api/proposals/[id]/send`

Sends via the signed-in user's Microsoft 365 / Gmail mailbox (or SMTP fallback) and advances the lead stage (`proposal_sent` or `commercial_sent`).

- **Auth:** Required
- **Request Body:** `{}` (empty)
- **Response (`200`):** `{ "via": "microsoft365" }` (`"microsoft365" | "gmail" | "smtp" | "dev-log"`)

---

## 11. SOWs & Payment Milestones `[LIVE]`

### 11.1 List / Add Milestones
- `GET /api/leads/[id]/milestones` → `{ "milestones": [ ...MilestoneRow ] }`
- `POST /api/leads/[id]/milestones` (`admin` or `sales` only)
  ```json
  {
    "total": 450000,
    "milestones": [
      { "name": "Advance", "percent": 40, "dueDate": "2026-12-10" },
      { "name": "Go-live", "percent": 60, "dueDate": "2027-01-15" }
    ]
  }
  ```

### 11.2 Create SOW Draft
`POST /api/leads/[id]/sows`

- **Auth:** Required (`admin` or `sales` only)
- **Request Body:**
  ```json
  {
    "title": "Statement of Work - Acme Retail",
    "scope": "End-to-end Shopify Plus implementation and ERP API integration.",
    "totalAmount": 450000,
    "mode": "template",
    "templateDocId": "uuid-of-template-sow",
    "signerEmail": "priya@acmeretail.example",
    "milestones": [
      { "name": "Kickoff advance", "percent": 40, "dueDate": "2026-12-10" },
      { "name": "UAT sign-off", "percent": 40, "dueDate": "2026-12-28" },
      { "name": "Go-live", "percent": 20, "dueDate": "2027-01-15" }
    ]
  }
  ```
  - Milestone amounts must sum to `totalAmount` (within Rs. 1).
- **Response (`201`):** `{ "sow": { ...SowRow } }`

### 11.3 Get SOW
`GET /api/sows/[id]`

- **Auth:** Required
- **Response (`200`):** `{ "sow": { ...SowRow } }` (download SOW file via `GET /api/files/sow/[id]`; signed certificate via `GET /api/files/sow-cert/[id]`).

### 11.4 Send SOW for Client E-Signature
`POST /api/sows/[id]/send`

- **Auth:** Required (`admin` or `sales`)
- **Request Body:**
  ```json
  { "message": "Hi Priya, please review and sign the SOW using the link below." }
  ```
- **Response (`200`):**
  ```json
  {
    "link": "https://.../sign/base64urlToken",
    "via": "microsoft365"
  }
  ```
- **Note:** The client signs publicly in a browser at `/sign/[token]` (no login required), which marks the SOW `signed` and automatically moves the lead stage to `won`.

---

## 12. GST Invoices & Payments `[LIVE]`

### 12.1 List Invoices
`GET /api/invoices?outstandingOnly=true`

- **Auth:** Required (scoped to visible leads)
- **Response (`200`):**
  ```json
  {
    "invoices": [
      {
        "id": "uuid",
        "number": "JMS/2026-27/0001",
        "issueDate": "2026-12-04",
        "dueDate": "2026-12-19",
        "total": 212400,
        "amountPaid": 0,
        "status": "sent",
        "leadId": "uuid",
        "customerName": "Acme Retail Pvt Ltd"
      }
    ]
  }
  ```

### 12.2 List Overdue Invoices
`GET /api/invoices/overdue`

- **Auth:** Required
- **Response (`200`):** `{ "invoices": [ ... ] }`

### 12.3 Create GST Tax Invoice Draft
`POST /api/leads/[id]/invoices`

Requires customer master linked to the lead AND company `gstin` configured in Settings. Automatically calculates `CGST + SGST` (same state) or `IGST` (inter-state), generates FY invoice number (`PREFIX/YYYY-YY/0001`), and renders the PDF.

- **Auth:** Required (`admin` or `sales` only)
- **Request Body (Milestone-based OR Custom Items):**
  ```json
  {
    "milestoneId": "uuid-of-pending-milestone",
    "dueDays": 15,
    "gstRate": 18
  }
  ```
  OR with custom line items:
  ```json
  {
    "items": [
      { "description": "Discovery & Architecture", "sac": "998314", "qty": 1, "rate": 180000 }
    ],
    "dueDays": 15,
    "gstRate": 18
  }
  ```
- **Response (`201`):** `{ "invoice": { ...InvoiceRow } }` (PDF via `GET /api/files/invoice/[id]`)

### 12.4 Get Invoice Detail
`GET /api/invoices/[id]`

- **Auth:** Required
- **Response (`200`):** `{ "invoice": { ...InvoiceRow } }`

### 12.5 Send Invoice Email
`POST /api/invoices/[id]/send`

- **Auth:** Required (`admin` or `sales`)
- **Request Body:**
  ```json
  { "to": "accounts@acmeretail.example" }
  ```
  (`to` optional; defaults to customer email, then lead email.)
- **Response (`200`):** `{ "via": "microsoft365" }`

### 12.6 Record Payment
`POST /api/invoices/[id]/payments`

- **Auth:** Required (`admin` or `sales`)
- **Request Body:**
  ```json
  {
    "amount": 100000,
    "receivedOn": "2026-12-04",
    "mode": "upi",
    "reference": "UTR4321987654"
  }
  ```
- **Response (`200`):**
  ```json
  {
    "status": "partially_paid",
    "balance": 112400
  }
  ```

### 12.7 Cancel Invoice
`POST /api/invoices/[id]/cancel`

- **Auth:** Required (`admin` only; fails if `amountPaid > 0`)
- **Response (`200`):** `{ "ok": true }`

---

## 13. Document Repository `[LIVE]`

### 13.1 List Documents
`GET /api/documents?category=deck&q=shopify`

- **Auth:** Required
- **Response (`200`):** `{ "documents": [ ...DocumentRow ] }`

### 13.2 Upload Document
`POST /api/documents`

- **Auth:** Required (`admin` or `sales` only)
- **Request (`multipart/form-data`):**
  - `file`: file up to `15 MB` (must be `.docx` if `category` is `template_commercial` or `template_sow`)
  - `title`: string
  - `description`: string (optional)
  - `category`: `DocCategory`
- **Response (`201`):** `{ "document": { ...DocumentRow } }`

### 13.3 Delete Document
`DELETE /api/documents/[id]`

- **Auth:** Required (`admin` only)
- **Response (`200`):** `{ "ok": true }`

---

## 14. Dashboard, Users & Settings `[LIVE]`

### 14.1 Pipeline & Billing Dashboard
`GET /api/dashboard?days=30`

- **Auth:** Required (`admin` sees whole team; `sales`/`telesales` see own scoped numbers)
- **Response (`200`):**
  ```json
  {
    "periodDays": 30,
    "newLeads": 12,
    "byStage": [{ "stage": "proposal_sent", "count": 4, "value": 1200000 }],
    "byTemperature": [{ "temperature": "hot", "count": 3 }],
    "byOwner": [
      {
        "ownerId": "uuid",
        "name": "Riya",
        "role": "sales",
        "total": 8,
        "newInPeriod": 5,
        "won": 2,
        "lost": 1,
        "openValue": 950000
      }
    ],
    "winRate": 67,
    "openPipelineValue": 2450000,
    "billing": {
      "invoiced": 850000,
      "collected": 450000,
      "outstanding": 400000,
      "overdue": 150000
    },
    "overdueFollowUps": 2
  }
  ```

### 14.2 Users Management
- `GET /api/users` → `{ "users": [ ...UserRow ] }` (`admin` / authenticated team list for reassignment)
- `POST /api/users` (`admin` only):
  - Body: `{ "email": "riya@jmstech.co", "name": "Riya", "role": "sales", "phone": "+91 98..." }`
  - Response (`201`): `{ "user": { ...UserRow }, "loginUrl": "https://.../login", "emailSent": true, "via": "microsoft365", "emailError": null }`
- `PATCH /api/users/[id]` (`admin` only; cannot demote/deactivate self):
  - Body: `{ "role": "sales", "active": true, "name": "Riya", "phone": "+91 ..." }`
  - Response (`200`): `{ "user": { ...UserRow } }`

### 14.3 Company & GST Settings
- `GET /api/settings` (`admin` only) → `{ "settings": { ...CompanySettings } }`
- `PUT /api/settings` (`admin` only):
  - Body (`CompanySettings`):
    ```json
    {
      "name": "JMS Tech",
      "gstin": "27AABCU9603R1ZM",
      "pan": "AABCU9603R",
      "address": "101 Business Park, Mumbai",
      "state": "Maharashtra",
      "stateCode": "27",
      "email": "accounts@jmstech.co",
      "phone": "+91 22 1234 5678",
      "website": "https://www.jmstech.co",
      "bankName": "HDFC Bank",
      "bankAccount": "50200012345678",
      "bankIfsc": "HDFC0000123",
      "bankBranch": "BKC Mumbai",
      "invoicePrefix": "JMS",
      "defaultGstRate": 18,
      "defaultSac": "998314",
      "paymentTermsDays": 15,
      "invoiceTerms": "Payment due within 15 days. Please quote the invoice number when paying.",
      "emailSignature": ""
    }
    ```
  - **Response (`200`):** `{ "settings": { ...CompanySettings } }`
