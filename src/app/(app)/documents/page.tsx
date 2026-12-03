import { requireActor } from "@/lib/auth";
import { listDocuments, DOC_CATEGORIES, DOC_CATEGORY_LABEL, type DocCategory } from "@/lib/services/documents";
import { CAN } from "@/lib/permissions";
import { deleteDocumentAction, uploadDocumentAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { fmtDate } from "@/components/badges";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const actor = await requireActor();
  const { c } = await searchParams;
  const category = DOC_CATEGORIES.includes(c as DocCategory) ? (c as DocCategory) : undefined;
  const docs = await listDocuments({ category });
  return (
    <div className="space-y-4">
      <h1 className="h1">Document repository</h1>
      <p className="text-sm text-zinc-500">Sales decks, case studies and the sample formats used for commercial proposals and SOWs.</p>
      {CAN.uploadDocuments(actor) && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">⬆️ Upload document</summary>
          <ActionForm action={uploadDocumentAction} className="mt-3 grid gap-2 sm:grid-cols-2" resetOnSuccess>
            <input name="file" type="file" required className="input sm:col-span-2" />
            <input name="title" placeholder="Title" className="input" />
            <select name="category" className="input" defaultValue="deck">
              {DOC_CATEGORIES.map((k) => <option key={k} value={k}>{DOC_CATEGORY_LABEL[k]}</option>)}
            </select>
            <textarea name="description" rows={2} placeholder="What is it, when to use it (the AI reads this when choosing decks)" className="input sm:col-span-2" />
            <p className="text-xs text-zinc-500 sm:col-span-2">
              Templates must be .docx with placeholders like {"{{client_name}}"}, {"{{amount}}"}, {"{{total_amount}}"}, {"{{date}}"}. See README for the full list.
            </p>
            <SubmitButton>Upload</SubmitButton>
          </ActionForm>
        </details>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        <a href="/documents" className={`chip shrink-0 py-1.5 ${!category ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>All</a>
        {DOC_CATEGORIES.map((k) => (
          <a key={k} href={`/documents?c=${k}`} className={`chip shrink-0 py-1.5 ${category === k ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>{DOC_CATEGORY_LABEL[k]}</a>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {docs.length === 0 && <p className="card text-sm text-zinc-500">No documents yet.</p>}
        {docs.map((d) => (
          <div key={d.id} className="card flex items-start justify-between gap-3">
            <a href={`/api/files/document/${d.id}`} target="_blank" className="min-w-0">
              <div className="truncate font-semibold">{d.title}</div>
              <div className="text-xs text-zinc-500">{DOC_CATEGORY_LABEL[d.category]} · {(d.size / 1024 / 1024).toFixed(1)} MB · {fmtDate(d.createdAt)}</div>
              {d.description && <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{d.description}</p>}
            </a>
            {actor.role === "admin" && (
              <form action={deleteDocumentAction}>
                <input type="hidden" name="id" value={d.id} />
                <button className="text-xs text-zinc-400 hover:text-red-600" aria-label="Delete">✕</button>
              </form>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
