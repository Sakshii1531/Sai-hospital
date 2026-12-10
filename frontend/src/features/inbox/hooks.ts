import { useNavigate } from 'react-router';

import { useMarkRead, type InboxMessage } from './api';

/** Opening a message marks it read and goes where it points. */
export function useOpenMessage(after?: () => void) {
  const navigate = useNavigate();
  const markRead = useMarkRead();
  return (m: InboxMessage) => {
    if (!m.read) markRead.mutate(m.id);
    after?.();
    if (m.link) void navigate(m.link);
  };
}
