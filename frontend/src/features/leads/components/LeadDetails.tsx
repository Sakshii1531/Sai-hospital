import { Phone } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Alert, Badge, Button, buttonStyles, Modal, TextAreaField } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate, formatMoment, formatTimeOfDay, telLink } from '@/lib/format';

import { useUpdateLead, type Lead } from '../api';
import { leadPhoneText, LEAD_STATUS, LEAD_STEP, SERVICE_LABEL } from '../labels';

/** One unfinished booking: who, what they chose so far, and what the team did about it. */
export function LeadDetails({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  return (
    <Modal open={lead !== null} onClose={onClose} title="Incomplete booking" size="lg">
      {lead && <Details key={lead.id} lead={lead} onClose={onClose} />}
    </Modal>
  );
}

function Details({ lead: l, onClose }: { lead: Lead; onClose: () => void }) {
  const { can } = usePermissions();
  const update = useUpdateLead();
  const [note, setNote] = useState(l.note ?? '');
  const status = LEAD_STATUS[l.status];
  const canChange = can('leads.manage') && l.status !== 'converted';

  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-slate-900">{l.name}</p>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <a href={telLink(l.phone)} className={buttonStyles({ variant: 'secondary' })}>
          <Phone className="size-4" aria-hidden="true" />
          Call {leadPhoneText(l.phone)}
        </a>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <Item label="Father's name">{l.fatherName}</Item>
        <Item label="Age">
          {l.age !== undefined && `${l.age} years`}
          {l.dateOfBirth && ` (born ${formatDate(l.dateOfBirth)})`}
        </Item>
        <Item label="Address" wide>
          {l.address}
        </Item>
        <Item label="Illness / symptoms" wide>
          {l.illness}
        </Item>
        <Item label="Service">{l.serviceType && SERVICE_LABEL[l.serviceType]}</Item>
        <Item label="Last step">{LEAD_STEP[l.step]}</Item>
        <Item label="Doctor">{[l.doctor?.name, l.department?.name].filter(Boolean).join(' · ')}</Item>
        <Item label="Branch">{l.branch?.name}</Item>
        {l.tests.length > 0 && (
          <Item label="Tests" wide>
            {l.tests.map((t) => t.name).join(', ')}
          </Item>
        )}
        {l.pincode && <Item label="PIN code">{l.pincode}</Item>}
        <Item label="Date and time">
          {l.date && formatDate(l.date)}
          {l.time && `, ${formatTimeOfDay(l.time)}`}
        </Item>
        <Item label="Amount">{l.amount !== undefined && formatCurrency(l.amount)}</Item>
        <Item label="Times started">{l.attempts}</Item>
        <Item label="Account">{l.hasAccount ? 'Signed in' : 'Not signed in'}</Item>
        <Item label="Started">{formatMoment(l.createdAt)}</Item>
        <Item label="Last active">{formatMoment(l.lastActivityAt)}</Item>
        {l.contactedAt && <Item label="Contacted">{formatMoment(l.contactedAt)}</Item>}
        {l.convertedAt && <Item label="Booked">{formatMoment(l.convertedAt)}</Item>}
        {!canChange && l.note && (
          <Item label="Note" wide>
            {l.note}
          </Item>
        )}
      </dl>

      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      {canChange && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <TextAreaField
            label="Note for the team"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Will book tomorrow, asked for an evening time…"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={note.trim() === (l.note ?? '')}
              isLoading={update.isPending}
              onClick={() => update.mutate({ id: l.id, note: note.trim() })}
            >
              Save note
            </Button>
            <Button
              variant="secondary"
              disabled={update.isPending}
              onClick={() => update.mutate({ id: l.id, contacted: !l.contactedAt })}
            >
              {l.contactedAt ? 'Not contacted yet' : 'Mark contacted'}
            </Button>
            <Button
              variant="secondary"
              disabled={update.isPending}
              onClick={() => update.mutate({ id: l.id, closed: l.status !== 'closed' })}
            >
              {l.status === 'closed' ? 'Reopen' : 'Close: not booking'}
            </Button>
          </div>
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}

function Item({ label, wide, children }: { label: string; wide?: boolean; children?: ReactNode }) {
  const empty = !children || (Array.isArray(children) && children.every((c) => !c));
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-medium break-words text-slate-900">{empty ? '—' : children}</dd>
    </div>
  );
}
