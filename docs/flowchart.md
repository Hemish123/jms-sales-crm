# Sales journey — flowchart

Renders on GitHub and in any Mermaid viewer.

```mermaid
flowchart TD
  subgraph LOGIN["Sign-in"]
    A0([User opens app on phone / web]) --> A1{Microsoft 365 or Google SSO}
    A1 -->|Email added by admin, or in ADMIN_EMAILS| A2[Signed in with role: Admin / Sales / Telesales]
    A1 -->|Not invited| A3[Blocked: ask admin to add you]
  end

  A2 --> CAP

  subgraph CAP["1 · Lead capture (owner = whoever adds it, date/time auto)"]
    C1[Chat: 'Add Priya from Acme, 98200…'] --> C5
    C2[Voice: tap 🎤 and speak] --> C1
    C3[Photo of business card 📷] --> C3a[AI reads card → fields] --> C1
    C4[Form: Leads → Add lead] --> C6
    C5{AI: duplicate? missing name + phone/email?} -->|missing| C5a[AI asks for missing fields] --> C5
    C5 -->|duplicate| C5b[AI shows existing lead, asks before creating]
    C5 -->|ok| C6[(Lead master: contact, company, requirement,<br/>first conversation, value, temperature, owner, created at)]
  end

  C6 --> NUR

  subgraph NUR["2 · Nurture"]
    N1[Log call / meeting / WhatsApp / note<br/>by chat or form] --> N2[Stage: New → Contacted → Follow-up → Qualified]
    N2 --> N3[Temperature: Cold / Warm / Hot]
    N3 --> N4[Schedule follow-up ⏰ → appears in Follow-ups + dashboard]
    N4 -->|telesales qualified| N5[Hand over to salesperson]
    N4 --> N1
  end

  N2 --> P1

  subgraph PROP["3 · Proposal"]
    P1[Tap 'Send proposal' or tell chat] --> P2[Pick decks from Document repository]
    P2 --> P3[AI drafts email from the conversation notes]
    P3 --> P4[User reviews, edits, taps Send]
    P4 --> P5[Sent from user's own Outlook/Gmail · stage → Proposal sent]
  end

  P5 --> Q1

  subgraph COMM["4 · Commercial proposal"]
    Q1[Enter amount + optional line items] --> Q2{Mode}
    Q2 -->|Template| Q3[Fill uploaded sample .docx:<br/>client name, amount, GST, total, words]
    Q2 -->|AI| Q4[AI writes detailed proposal → PDF]
    Q3 --> Q5[AI drafts covering email]
    Q4 --> Q5
    Q5 --> Q6[Review & Send · stage → Commercial sent]
    Q6 --> Q7[Negotiation]
  end

  Q7 -->|Lost| L1[Mark lost with reason]
  Q7 -->|Won| W1

  subgraph WON["5 · Won → SOW"]
    W1[Save customer master: legal name, GSTIN, billing address, state] --> W2[Create SOW + payment milestones<br/>e.g. 40% advance · 40% UAT · 20% go-live]
    W2 --> W3{Template or AI}
    W3 --> W4[SOW document generated]
    W4 --> W5[Send for e-signature: secure link by email]
    W5 --> W6[Client types name + accepts → signed<br/>timestamp + IP + certificate · stage → Won]
  end

  W2 --> I1

  subgraph BILL["6 · GST invoice & payments"]
    I1[Raise invoice for a milestone or custom item] --> I2{Customer state = our state?}
    I2 -->|Yes| I3[CGST 9% + SGST 9%]
    I2 -->|No| I4[IGST 18%]
    I3 --> I5[Invoice no. PREFIX/FY/0001 · PDF with SAC, amount in words, bank details]
    I4 --> I5
    I5 --> I6[Review & Send]
    I6 --> I7[Record payments: UTR, UPI, cheque]
    I7 --> I8{Fully paid?}
    I8 -->|Partly| I9[Partially paid · balance tracked · overdue flagged]
    I9 --> I7
    I8 -->|Yes| I10[Invoice paid → milestone paid]
    I10 -->|next milestone| I1
  end

  subgraph ADMIN["Master admin (web dashboard)"]
    D1[Add users + roles] --- D2[Company GSTIN, bank, invoice prefix]
    D2 --- D3[Upload decks & templates]
    D3 --- D4[Dashboard: pipeline by stage, team performance,<br/>win rate, invoiced, collected, outstanding, overdue]
  end
```
