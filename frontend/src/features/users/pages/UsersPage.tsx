import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import {
  DataTable,
  FilterSelect,
  FormActions,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, SelectField, Switch, TextField } from '@/components/ui';
import { PasswordToggle, useAuth, usePermissions } from '@/features/auth';
import { useBranchOptions } from '@/features/branches';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate } from '@/lib/format';
import { applyServerErrors } from '@/lib/form';
import { emailAddress, newPassword, orEmpty, phoneNumber, titleText } from '@/lib/schemas';
import type { AdminRole, User } from '@/types/api';

import { useCreateStaff, useRoles, useSetStaffPassword, useStaff, useUpdateStaff } from '../api/access.api';

/** Admin-panel accounts: who can sign in at /admin/login, and with which role. */
export function UsersPage() {
  const { page, get, set } = useListParams();
  const { user: me } = useAuth();
  const { can } = usePermissions();
  const canManage = can('users.manage');
  const rolesQuery = useRoles();
  const roles = rolesQuery.data ?? [];
  const roleName = (u: User) =>
    u.roleId ? (roles.find((r) => r.id === u.roleId)?.name ?? 'Removed role') : 'Super Admin';
  const branches = useBranchOptions();
  const query = useStaff({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    roleId: orUndefined(get('role')),
  });
  const update = useUpdateStaff();
  const editor = useEditor<User>();
  const [passwordFor, setPasswordFor] = useState<User | null>(null);

  const columns: Column<User>[] = [
    {
      header: 'Name',
      cell: (u) => (
        <div>
          <p className="font-medium">{u.name}</p>
          <p className="text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      header: 'Role',
      cell: (u) => (
        <div>
          <p className="text-slate-700">{roleName(u)}</p>
          {u.branchId && (
            <p className="text-slate-500">
              {branches.find((b) => b.value === u.branchId)?.label ?? 'Closed branch'}
            </p>
          )}
        </div>
      ),
    },
    { header: 'Created', cell: (u) => formatDate(u.createdAt) },
    {
      header: 'Status',
      cell: (u) =>
        canManage && u.id !== me?.id ? (
          <div className="flex items-center gap-2">
            <Switch
              checked={u.isActive}
              label={`${u.name} can sign in`}
              disabled={update.isPending}
              onChange={(isActive) => update.mutate({ id: u.id, data: { isActive } })}
            />
            <span className="text-slate-600">{u.isActive ? 'Active' : 'Disabled'}</span>
          </div>
        ) : (
          <Badge tone={u.isActive ? 'success' : 'neutral'}>{u.isActive ? 'Active' : 'Disabled'}</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            header: 'Actions',
            className: 'text-right',
            cell: (u: User) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => editor.openEdit(u)}>
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Edit
                </Button>
                {u.id !== me?.id && (
                  <Button size="sm" variant="ghost" onClick={() => setPasswordFor(u)}>
                    <KeyRound className="size-3.5" aria-hidden="true" />
                    Password
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff accounts"
        description="Hospital staff who sign in to this admin console. Each sees only what their role allows. Patients sign up on the website."
        actions={
          canManage && (
            <Button onClick={editor.openNew}>
              <Plus className="size-4" aria-hidden="true" />
              Add staff
            </Button>
          )
        }
      />
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search name or email"
        />
        <FilterSelect
          label="All roles"
          value={get('role')}
          onChange={(role) => set({ role })}
          options={roles.map((r) => ({ value: r.id, label: r.name }))}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No staff accounts found" />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Name', 'Role']}
            rowKey={(u) => u.id}
            minWidth={720}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="accounts" />}
          />
        )}
      </QueryState>

      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit staff account' : 'Add staff account'}
      >
        <QueryState query={rolesQuery}>
          {(loaded) => (
            <StaffForm
              staff={editor.item}
              roles={loaded}
              isSelf={editor.item?.id === me?.id}
              onDone={editor.close}
            />
          )}
        </QueryState>
      </Modal>
      <PasswordDialog staff={passwordFor} onClose={() => setPasswordFor(null)} />
    </div>
  );
}

const base = {
  name: titleText(2, 100),
  phone: orEmpty(phoneNumber),
  roleId: z.string().min(1, 'Choose a role'),
  branchId: z.string(),
};
const createSchema = z.object({ ...base, email: emailAddress, password: newPassword });
const editSchema = z.object(base);
type StaffValues = z.infer<typeof createSchema>;

/** A role whose accounts work at one branch each. */
const isFrontDesk = (r: AdminRole | undefined) =>
  Boolean(r && !r.isSuperAdmin && r.permissions.includes('front_desk.use'));

function StaffForm({
  staff,
  roles,
  isSelf,
  onDone,
}: {
  staff?: User;
  roles: AdminRole[];
  isSelf: boolean;
  onDone: () => void;
}) {
  const create = useCreateStaff();
  const update = useUpdateStaff();
  const mine = usePermissions().permissions;
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  // Accounts without a role are Super Admins (the first, seeded admin).
  const currentRoleId = staff ? (staff.roleId ?? roles.find((r) => r.isSuperAdmin)?.id) : undefined;
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<StaffValues>({
    resolver: zodResolver(staff ? (editSchema as unknown as typeof createSchema) : createSchema),
    defaultValues: {
      name: staff?.name ?? '',
      phone: staff?.phone ?? '',
      roleId: currentRoleId ?? '',
      branchId: staff?.branchId ?? '',
      email: '',
      password: '',
    },
  });

  const branches = useBranchOptions();
  const chosenRole = useWatch({ control, name: 'roleId' });
  const atDesk = isFrontDesk(roles.find((r) => r.id === chosenRole));

  const onSubmit = handleSubmit(({ name, phone, roleId, branchId, email, password }) => {
    setFormError(null);
    if (atDesk && !branchId) return setError('branchId', { message: 'Choose the branch they work at' });
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (staff) {
      const data = {
        name,
        // "" clears it.
        phone,
        // Only send a role change: an account's own role can't be changed.
        ...(!isSelf && roleId !== currentRoleId && { roleId }),
        ...(atDesk && branchId !== staff.branchId && { branchId }),
      };
      update.mutate({ id: staff.id, data }, { onSuccess: onDone, onError });
    } else {
      create.mutate(
        { name, email, password, roleId, ...(atDesk && { branchId }), ...(phone && { phone }) },
        { onSuccess: onDone, onError },
      );
    }
  });

  const assignable = (r: AdminRole) => r.permissions.every((p) => mine.includes(p));

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField label="Full name" maxLength={100} error={errors.name?.message} {...register('name')} />
      {staff ? (
        <TextField label="Email" value={staff.email} disabled readOnly />
      ) : (
        <>
          <TextField
            label="Email"
            type="email"
            autoComplete="off"
            maxLength={254}
            hint="They sign in with this at the admin login page."
            error={errors.email?.message}
            {...register('email')}
          />
          <TextField
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            maxLength={72}
            endAdornment={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
            hint="Share it with them privately. They can change it from their profile."
            error={errors.password?.message}
            {...register('password')}
          />
        </>
      )}
      <TextField
        label="Phone (optional)"
        maxLength={20}
        error={errors.phone?.message}
        {...register('phone')}
      />
      <SelectField
        label="Role"
        placeholder="Choose a role"
        disabled={isSelf}
        hint={isSelf ? "You can't change your own role." : undefined}
        error={errors.roleId?.message}
        options={roles
          // A role can only be given by someone who has all of its permissions (the account's current one stays listed).
          .filter((r) => assignable(r) || r.id === currentRoleId)
          .map((r) => ({ value: r.id, label: r.isSuperAdmin ? `${r.name} (full access)` : r.name }))}
        {...register('roleId')}
      />
      {atDesk && (
        <SelectField
          label="Branch"
          placeholder="Choose a branch"
          hint="They see and manage only this branch's patients of the day."
          error={errors.branchId?.message}
          options={branches}
          // The list may arrive after the form: the saved branch is selected once it does.
          key={branches.length}
          {...register('branchId')}
        />
      )}
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={staff ? 'Save changes' : 'Create account'}
      />
    </form>
  );
}

function PasswordDialog({ staff, onClose }: { staff: User | null; onClose: () => void }) {
  const setPassword = useSetStaffPassword();
  const [value, setValue] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const close = () => {
    setPassword.reset();
    setValue('');
    setShown(false);
    setError(undefined);
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = newPassword.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setPassword.mutate({ id: staff!.id, password: value }, { onSuccess: close });
  };
  return (
    <Modal open={staff !== null} onClose={close} title="Set a new password">
      {staff && (
        <form onSubmit={submit} noValidate className="space-y-4">
          {setPassword.isError && <Alert tone="error">{getErrorMessage(setPassword.error)}</Alert>}
          <p className="text-sm text-slate-600">
            For <strong className="text-slate-900">{staff.name}</strong>. They are signed out everywhere and
            sign in again with the new password.
          </p>
          <TextField
            label="New password"
            type={shown ? 'text' : 'password'}
            autoComplete="new-password"
            maxLength={72}
            endAdornment={<PasswordToggle shown={shown} onToggle={() => setShown((v) => !v)} />}
            value={value}
            error={error}
            onChange={(e) => {
              setValue(e.target.value);
              setError(undefined);
            }}
          />
          <FormActions onCancel={close} isPending={setPassword.isPending} submitLabel="Set password" />
        </form>
      )}
    </Modal>
  );
}
