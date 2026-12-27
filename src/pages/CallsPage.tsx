import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link2, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { CallModal } from '../components/call/CallModal';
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [calls, setCalls] = useState<CallLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [activeCall, setActiveCall] = useState<{ id: string; type: 'audio' | 'video'; peerName: string; isInitiator: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const joinCallById = useCallback(
    async (rawId: string) => {
      if (!supabase) return;
      const callId = rawId.trim().replace(/^.*join=/, '');
      if (!callId) return;
      const { data, error: err } = await supabase
        .from('calls')
        .select('id, call_type, status')
        .eq('id', callId)
        .maybeSingle();
      if (err || !data) {
        setError(err?.message ?? 'Call not found or you are not a participant.');
        return;
      }
      setError(null);
      setActiveCall({
        id: data.id as string,
        type: data.call_type === 'video' ? 'video' : 'audio',
        peerName: 'AXChat Call',
        isInitiator: false,
      });
    },
    [],
  );

  useEffect(() => {
    const joinParam = searchParams.get('join');
    if (joinParam && authUser) {
      void joinCallById(joinParam);
      setSearchParams({});
    }
  }, [authUser, joinCallById, searchParams, setSearchParams]);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    void joinCallById(joinInput);
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 space-y-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">Calls</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Audio & video call history with joinable call links (WebRTC + Supabase Realtime).
          </p>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex gap-2">
          <div className="flex-1">
            <Input
              placeholder="Paste call link or call ID to join..."
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              leftIcon={<Link2 className="h-4 w-4" />}
            />
          </div>
          <Button type="submit" disabled={!joinInput.trim()}>
            Join
          </Button>
        </form>
        {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Loading call history...</p>
        ) : calls.length === 0 ? (
          <EmptyState
            icon={<Phone className="h-7 w-7" />}
            title="No calls yet"
            description="Open any chat and tap Audio or Video call in the header to place a live WebRTC call."
          />
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {calls.map((call) => {
              const isOut = call.initiator_id === authUser?.id;
              const isMissed = call.status === 'missed' || call.status === 'rejected';
              return (
                <div key={call.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isMissed ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'}`}>
                      {isMissed ? <PhoneMissed className="h-4 w-4" /> : isOut ? <PhoneOutgoing className="h-4 w-4" /> : <PhoneIncoming className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold capitalize">
                        {isOut ? 'Outgoing' : 'Incoming'} {call.call_type} call
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {formatRelativeTime(call.started_at)} · {call.status}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(call.status === 'ringing' || call.status === 'active') && (
                      <Button size="sm" onClick={() => void joinCallById(call.id)}>
                        Join
                      </Button>
                    )}
                    {call.call_type === 'video' ? (
                      <Video className="h-4 w-4 text-[var(--brand)]" />
                    ) : (
                      <Phone className="h-4 w-4 text-[var(--brand)]" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeCall && (
        <CallModal
          callId={activeCall.id}
          peerName={activeCall.peerName}
          callType={activeCall.type}
          isInitiator={activeCall.isInitiator}
          onClose={() => {
            setActiveCall(null);
            void loadCalls();
          }}
        />
      )}
    </div>
  );
}
