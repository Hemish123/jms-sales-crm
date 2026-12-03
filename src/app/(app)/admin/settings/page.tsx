import { getCompany } from "@/lib/services/settings";
import { saveSettingsAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { GST_STATES } from "@/lib/gst";

export default async function SettingsPage() {
  const c = await getCompany();
  const f = (k: keyof typeof c, label: string, span = false) => (
    <div className={span ? "sm:col-span-2" : ""}>
      <label className="label">{label}</label>
      <input name={k} defaultValue={String(c[k] ?? "")} className="input" />
    </div>
  );
  return (
    <div className="space-y-4">
      <h1 className="h1">Company, GST & invoicing</h1>
      <ActionForm action={saveSettingsAction} className="card grid gap-3 sm:grid-cols-2">
        {f("name", "Company legal name", true)}
        {f("gstin", "Company GSTIN")}
        {f("pan", "PAN")}
        <div className="sm:col-span-2"><label className="label">Registered address</label><textarea name="address" rows={2} defaultValue={c.address} className="input" /></div>
        <div>
          <label className="label">State (GST)</label>
          <select name="stateCode" defaultValue={c.stateCode} className="input">
            {Object.entries(GST_STATES).map(([code, n]) => <option key={code} value={code}>{code} · {n}</option>)}
          </select>
        </div>
        {f("state", "State name")}
        {f("email", "Accounts email")}
        {f("phone", "Phone")}
        {f("website", "Website")}
        {f("bankName", "Bank name")}
        {f("bankAccount", "Bank account no.")}
        {f("bankIfsc", "IFSC")}
        {f("bankBranch", "Branch")}
        {f("invoicePrefix", "Invoice prefix (e.g. JMS → JMS/2026-27/0001)")}
        {f("defaultGstRate", "Default GST rate %")}
        {f("defaultSac", "Default SAC code")}
        {f("paymentTermsDays", "Payment terms (days)")}
        <div className="sm:col-span-2"><label className="label">Invoice terms</label><textarea name="invoiceTerms" rows={2} defaultValue={c.invoiceTerms} className="input" /></div>
        <div className="sm:col-span-2"><label className="label">Shared email signature (optional — otherwise each user's name/phone is used)</label><textarea name="emailSignature" rows={3} defaultValue={c.emailSignature} className="input" /></div>
        <SubmitButton>Save settings</SubmitButton>
      </ActionForm>
    </div>
  );
}
