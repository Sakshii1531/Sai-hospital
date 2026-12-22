import { ArrowLeft } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, buttonStyles } from '@/components/ui';

import { useConsultation } from '../api';
import { RoomScreen } from '../components/RoomScreen';

/** The patient's side of the call: device check, waiting room, then the doctor. */
export function ConsultationRoomPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  // The room polls on its own; this only needs the doctor's name and whether it can be joined.
  const query = useConsultation(id, { refetchInterval: 60_000 });
  // Once in, stay in: a refetch mid-call (e.g. the doctor completing it) must not unmount the call.
  const [entered, setEntered] = useState(false);
  const back = useCallback(() => navigate(`/my-consultations/${id}`, { replace: true }), [navigate, id]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link
        to={`/my-consultations/${id}`}
        className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to the consultation
      </Link>
      <QueryState query={query}>
        {(c) =>
          !c.canJoin && !entered ? (
            <Alert
              tone="info"
              title="You can't join this consultation right now"
              action={
                <Link
                  to={`/my-consultations/${id}`}
                  className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                >
                  Back
                </Link>
              }
            >
              {c.joinBlockedReason}
            </Alert>
          ) : (
            <>
              <h1 className="text-lg font-semibold text-slate-900">
                Video consultation with {c.doctor.name}
              </h1>
              <RoomScreen
                consultationId={c.id}
                role="patient"
                peerName={c.doctor.name}
                onLeft={back}
                onStarted={() => setEntered(true)}
              />
            </>
          )
        }
      </QueryState>
    </div>
  );
}
