import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { DataTable, FormActions, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, TextField } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { useEditor } from '@/hooks/use-editor';
import { getErrorMessage, toApiError } from '@/lib/api-error';
import { titleText } from '@/lib/schemas';
import type { AdminRole, Permission } from '@/types/api';

import {
  useCreateRole,
  useDeleteRole,
  usePermissionCatalogue,
  useRoles,
  useUpdateRole,
} from '../api/access.api';

/** Roles staff accounts can have, and which permissions each one grants. */
export function RolesPage() {
  const query = useRoles();
  const { can } = usePermissions();
  const canManage = can('roles.manage');
  const editor = useEditor<AdminRole>();
  const [deleting, setDeleting] = useState<AdminRole | null>(null);

  const columns: Column<AdminRole>[] = [
    {
      header: 'Role',
      cell: (r) => (
        <div className="max-w-md">
          <p className="flex items-center gap-1.5 font-medium text-slate-900">
            {r.isSuperAdmin && <ShieldCheck className="size-4 text-brand-600" aria-hidden="true" />}
            {r.name}
          </p>
          {r.description && <p className="mt-0.5 line-clamp-2 text-slate-500">{r.description}</p>}
        </div>
      ),
    },
    {
      header: 'Permissions',
      cell: (r) =>
        r.isSuperAdmin ? (
          <Badge tone="info">Everything</Badge>
        ) : (
          <span className="text-slate-600">
            {r.permissions.length === 0
              ? 'None'
              : `${r.permissions.length} permission${r.permissions.length === 1 ? '' : 's'}`}
          </span>
        ),
    },
    { header: 'Staff', cell: (r) => <span className="text-slate-600">{r.userCount}</span> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (r) =>
        r.isSuperAdmin || !canManage ? (
          <Button size="sm" variant="ghost" onClick={() => editor.openEdit(r)}>
            View
          </Button>
        ) : (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => editor.openEdit(r)}>
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(r)}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              Delete
            </Button>
          </div>
        ),
    },
  ];

  const readOnly = !canManage || !!editor.item?.isSuperAdmin;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Roles & permissions"
        description="A role is a set of permissions, such as Receptionist or Accountant. Each staff account has one role and sees only the sections it allows."
        actions={
          canManage && (
            <Button onClick={editor.openNew}>
              <Plus className="size-4" aria-hidden="true" />
              New role
            </Button>
          )
        }
      />
      <QueryState query={query} isEmpty={(d) => d.length === 0} empty={<EmptyState title="No roles yet" />}>
        {(roles) => (
          <DataTable
            columns={columns}
            rows={roles}
            phoneColumns={['Role', 'Permissions']}
            rowKey={(r) => r.id}
            minWidth={640}
          />
        )}
      </QueryState>

      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        size="lg"
        title={editor.item ? (readOnly ? editor.item.name : 'Edit role') : 'New role'}
      >
        <RoleForm role={editor.item} readOnly={readOnly} onDone={editor.close} />
      </Modal>
      <DeleteRoleDialog role={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

const FRONT_DESK: Permission = 'front_desk.use';

function RoleForm({ role, readOnly, onDone }: { role?: AdminRole; readOnly: boolean; onDone: () => void }) {
  const catalogue = usePermissionCatalogue();
  const mine = usePermissions().permissions;
  const create = useCreateRole();
  const update = useUpdateRole();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [selected, setSelected] = useState<Set<Permission>>(new Set(role?.permissions ?? []));
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  // "Manage" includes "view" (the server adds it too); unticking "view" unticks "manage".
  const toggle = (key: Permission, on: boolean) => {
    // The front desk stands alone: it is kept to one branch, everything else shows them all.
    if (on && key === FRONT_DESK) return setSelected(new Set([key]));
    const next = new Set(selected);
    const [module, action] = key.split('.');
    if (on) {
      next.delete(FRONT_DESK);
      next.add(key);
      if (action === 'manage') next.add(`${module}.view` as Permission);
    } else {
      next.delete(key);
      if (action === 'view') next.delete(`${module}.manage` as Permission);
    }
    setSelected(next);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nameIssue = titleText(2, 60).safeParse(name).error?.issues[0];
    if (nameIssue) return setErrors({ name: nameIssue.message });
    setErrors({});
    setFormError(null);
    // Keep only keys the catalogue knows ("x.view" added above may not exist for every module).
    const known = new Set(catalogue.data?.flatMap((g) => g.permissions.map((p) => p.key)));
    const data = {
      name: name.trim(),
      description: description.trim(),
      permissions: [...selected].filter((p) => known.has(p)),
    };
    const onError = (error: unknown) => {
      const apiError = toApiError(error);
      const nameIssue = apiError.fieldIssues.find((issue) => issue.path === 'name');
      if (nameIssue) setErrors({ name: nameIssue.message });
      else setFormError(getErrorMessage(apiError));
    };
    if (role) update.mutate({ id: role.id, data }, { onSuccess: onDone, onError });
    else create.mutate(data, { onSuccess: onDone, onError });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      {role?.isSuperAdmin && (
        <Alert tone="info">The Super Admin role always has every permission and cannot be changed.</Alert>
      )}
      {selected.has(FRONT_DESK) && !role?.isSuperAdmin && (
        <Alert tone="info">
          Front desk access can&apos;t be combined with other permissions. Each account with this role works
          at one branch, chosen in Staff accounts.
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Role name"
          placeholder="e.g. Receptionist"
          maxLength={60}
          value={name}
          disabled={readOnly}
          error={errors.name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors({});
          }}
        />
        <TextField
          label="Description (optional)"
          placeholder="What this role is for"
          maxLength={300}
          value={description}
          disabled={readOnly}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <fieldset>
        <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-900">
          <KeyRound className="size-4 text-slate-500" aria-hidden="true" />
          Permissions
        </legend>
        <QueryState query={catalogue}>
          {(groups) => (
            <div className="grid gap-3 sm:grid-cols-2">
              {groups.map((group) => (
                <div key={group.module} className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-2 text-[13px] font-semibold text-slate-800">{group.label}</p>
                  <ul className="space-y-1.5">
                    {group.permissions.map((p) => {
                      // Nobody can grant a permission they don't have themselves (the server checks too).
                      const ungrantable = !mine.includes(p.key);
                      return (
                        <li key={p.key}>
                          <label className="flex items-start gap-2 text-[13px] text-slate-700">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 shrink-0 rounded border-slate-300 text-brand-600"
                              checked={role?.isSuperAdmin || selected.has(p.key)}
                              disabled={readOnly || ungrantable}
                              onChange={(e) => toggle(p.key, e.target.checked)}
                            />
                            <span>
                              {p.label}
                              {ungrantable && !readOnly && (
                                <span className="block text-xs text-slate-400">
                                  Your role doesn't have this
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </QueryState>
      </fieldset>

      {readOnly ? (
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <Button variant="secondary" onClick={onDone}>
            Close
          </Button>
        </div>
      ) : (
        <FormActions
          onCancel={onDone}
          isPending={create.isPending || update.isPending}
          submitLabel={role ? 'Save role' : 'Create role'}
        />
      )}
    </form>
  );
}

function DeleteRoleDialog({ role, onClose }: { role: AdminRole | null; onClose: () => void }) {
  const remove = useDeleteRole();
  const close = () => {
    remove.reset();
    onClose();
  };
  return (
    <Modal open={role !== null} onClose={close} title="Delete role">
      {role && (
        <div className="space-y-4">
          {remove.isError && <Alert tone="error">{getErrorMessage(remove.error)}</Alert>}
          <p className="text-sm text-slate-600">
            Delete the role <strong className="text-slate-900">{role.name}</strong>?
            {role.userCount > 0 &&
              ` ${role.userCount} staff account${role.userCount === 1 ? ' has' : 's have'} it: give them another role first.`}
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={remove.isPending}
              onClick={() => remove.mutate(role.id, { onSuccess: close })}
            >
              Delete role
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
