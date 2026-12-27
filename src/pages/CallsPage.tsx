import { useCallback, useEffect, useState } from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { formatRelativeTime } from '../lib/utils';

interface CallLogRow {
  id: string;
  conversation_id: string;
  initiator_id: string;
  call_type: 'audio' | 'video';
  status: string;
  started_at: string;
  ended_at: string | null;
}

export function CallsPage() {
  const { authUser } = useAuth();
  const [calls, setCalls] = useState<CallLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCalls = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('calls')
      .select('id, conversation_id, initiator_id, call_type, status, started_at, ended_at')
      .order('started_at', { ascending: false })
      .limit(50);
    setCalls((data as CallLogRow[] | null) ?? []);
    setLoading(false);
  }, [authUser]);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight">Calls</h1>
        <p className="text-xs text-[var(--text-muted)]">
          Start a live WebRTC audio or video call from any conversation in Chats.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Loading call history...</p>
        ) : calls.length === 0 ? (
          <EmptyState
            icon={<Phone className="h-7 w-7" />}
            title="No calls yet"
            description="Open any chat and tap the Audio or Video call button in the header to place a live WebRTC call."
          />
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {calls.map((call) => {
              const isOut = call.initiator_id === authUser?.id;
              const isMissed = call.status === 'missed' || call.status === 'rejected';
              return (
                <div key={call.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-full ${isMissed ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'}`}>
                      {isMissed ? <PhoneMissed className="h-4 w-4" /> : isOut ? <PhoneOutgoing className="h-4 w-4" /> : <PhoneIncoming className="h-4 w-4" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold capitalize">
                        {isOut ? 'Outgoing' : 'Incoming'} {call.call_type} call
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {formatRelativeTime(call.started_at)} · {call.status}
                      </p>
                    </div>
                  </div>
                  {call.call_type === 'video' ? (
                    <Video className="h-4 w-4 text-[var(--brand)]" />
                  ) : (
                    <Phone className="h-4 w-4 text-[var(--brand)]" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
