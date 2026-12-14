import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { disablePush, enablePush, isPushOn, pushConfig, pushSupport, resumePush } from '@/lib/push';
import { useAuthStore } from '@/stores/auth-store';

/** App-wide: keeps this device connected, and refreshes the bell when a notification arrives. */
export function usePushNotifications() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    // Offline or a push service that is down: the next visit connects again.
    if (userId) resumePush(userId).catch(() => {});
  }, [userId]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent<{ type?: string } | undefined>) => {
      if (event.data?.type === 'NEW_NOTIFICATION')
        void queryClient.invalidateQueries({ queryKey: ['inbox'] });
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [queryClient]);
}

/** Notifications on this device: where they stand, and switching them on or off. */
export function usePushSwitch() {
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const support = pushSupport();
  const config = useQuery({
    queryKey: ['push-config'],
    queryFn: pushConfig,
    staleTime: Infinity,
    enabled: Boolean(userId) && support !== 'unsupported',
  });
  const publicKey = config.data?.publicKey;
  const [on, setOn] = useState(() => isPushOn(userId));
  const [blocked, setBlocked] = useState(() => support === 'ok' && Notification.permission === 'denied');

  const toggle = useMutation({
    mutationFn: async () => {
      if (on) {
        await disablePush();
        return setOn(false);
      }
      if (!publicKey) return;
      const answer = await enablePush(userId, publicKey);
      setOn(answer === 'granted');
      setBlocked(answer === 'denied');
    },
  });

  return { available: support !== 'unsupported' && Boolean(publicKey), support, on, blocked, toggle };
}
