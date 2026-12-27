import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Tracks online user IDs in real time using Supabase Realtime Presence.
 */
export function usePresence(currentUserId: string | undefined): Set<string> {
  const [onlineIds, setOnlineIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!supabase || !currentUserId) {
      setOnlineIds(new Set());
      return;
    }

    const channel = supabase.channel('axchat:presence', {
      config: {
        presence: {
          key: currentUserId,
        },
      },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const next = new Set<string>(Object.keys(state));
        setOnlineIds(next);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ online_at: new Date().toISOString() });
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [currentUserId]);

  return onlineIds;
}
