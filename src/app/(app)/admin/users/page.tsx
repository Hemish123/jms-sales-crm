import { requireActor } from "@/lib/auth";
import { listUsers } from "@/lib/services/users";
import { inviteUserAction, updateUserAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { fmtDate } from "@/components/badges";

export default async function UsersPage() {
  const actor = await requireActor();
  const users = await listUsers();
  return (
    <div className="space-y-4">
      <h1 className="h1">Users</h1>
      <ActionForm action={inviteUserAction} className="card grid gap-2 sm:grid-cols-4" resetOnSuccess>
        <p className="font-semibold sm:col-span-4">Add a teammate</p>
        <input name="email" type="email" required placeholder="work email (Microsoft or Google)" className="input sm:col-span-2" />
        <input name="name" placeholder="Name" className="input" />
        <select name="role" className="input" defaultValue="sales">
          <option value="sales">Salesperson</option>
          <option value="telesales">Telesales executive</option>
          <option value="admin">Admin</option>
        </select>
        <input name="phone" placeholder="Phone (shown in email signature)" className="input sm:col-span-2" />
        <SubmitButton>Add user</SubmitButton>
      </ActionForm>
      <div className="space-y-2">
        {users.map((u) => (
          <div key={u.id} className="card flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold">{u.name ?? "—"} {!u.active && <span className="chip bg-zinc-200 text-zinc-600">inactive</span>}</div>
              <div className="truncate text-sm text-zinc-500">{u.email} · last login {u.lastLoginAt ? fmtDate(u.lastLoginAt, true) : "never"}</div>
            </div>
            {u.id !== actor.id && (
              <div className="flex gap-2">
                <form action={updateUserAction} className="flex gap-1">
                  <input type="hidden" name="userId" value={u.id} />
                  <select name="role" defaultValue={u.role} className="input py-1.5 text-sm">
                    <option value="sales">Sales</option><option value="telesales">Telesales</option><option value="admin">Admin</option>
                  </select>
                  <button className="btn-ghost px-3 py-1.5 text-xs">Save</button>
                </form>
                <form action={updateUserAction}>
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="active" value={u.active ? "false" : "true"} />
                  <button className="btn-ghost px-3 py-1.5 text-xs">{u.active ? "Deactivate" : "Activate"}</button>
                </form>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
