import { NewLeadForm } from "@/components/lead-form";

export default function NewLeadPage() {
  return (
    <div className="space-y-4">
      <h1 className="h1">Add lead</h1>
      <p className="text-sm text-zinc-500">You become the owner. Date and time are recorded automatically. Need only a name and a phone or email.</p>
      <NewLeadForm />
    </div>
  );
}
