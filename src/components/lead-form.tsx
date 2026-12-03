"use client";
import { useState } from "react";
import { createLeadAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "./form";
import { CardScanButton, type CardFields } from "./card-scan";

const empty = { contactName: "", designation: "", companyName: "", email: "", phone: "", website: "", city: "" };

export function NewLeadForm() {
  const [v, setV] = useState(empty);
  const [source, setSource] = useState("form");
  const [cardKey, setCardKey] = useState<string>();
  const [formKey, setFormKey] = useState(0);
  const field = (name: keyof typeof empty, label: string, type = "text", required = false) => (
    <div>
      <label className="label">{label}{required && " *"}</label>
      <input name={name} type={type} required={required} defaultValue={v[name]} className="input" />
    </div>
  );
  function fromCard(c: CardFields, key?: string) {
    setV({ contactName: c.contactName, designation: c.designation, companyName: c.companyName, email: c.email, phone: c.phone, website: c.website, city: c.city });
    setSource("card_scan");
    setCardKey(key);
    setFormKey((k) => k + 1); // remount inputs with the scanned defaults
  }
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3">
        <CardScanButton onResult={fromCard} />
        <span className="text-xs text-zinc-500">Snap the card. We fill the form; you check it.</span>
      </div>
      <ActionForm action={createLeadAction} className="card grid gap-3 sm:grid-cols-2">
        <div key={formKey} className="contents">
          <input type="hidden" name="source" value={source} />
          {cardKey && <input type="hidden" name="cardImageKey" value={cardKey} />}
          {field("contactName", "Contact name", "text", true)}
          {field("phone", "Phone", "tel")}
          {field("email", "Email", "email")}
          {field("companyName", "Company")}
          {field("designation", "Designation")}
          {field("city", "City")}
        </div>
        <div className="sm:col-span-2">
          <label className="label">What do they want?</label>
          <textarea name="requirement" rows={2} className="input" placeholder="e.g. Mobile app for field sales team" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">First conversation</label>
          <textarea name="firstConversation" rows={3} className="input" placeholder="What was discussed on the first call?" />
        </div>
        <div>
          <label className="label">Temperature</label>
          <select name="temperature" defaultValue="warm" className="input">
            <option value="hot">🔥 Hot</option>
            <option value="warm">☀️ Warm</option>
            <option value="cold">❄️ Cold</option>
          </select>
        </div>
        <div>
          <label className="label">Estimated value (₹, excl. GST)</label>
          <input name="estimatedValue" inputMode="numeric" className="input" />
        </div>
        <div>
          <label className="label">Next follow-up</label>
          <input name="nextFollowUpAt" type="datetime-local" className="input" />
        </div>
        <div className="flex items-end sm:col-span-2">
          <SubmitButton className="btn-primary w-full sm:w-auto">Save lead</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
