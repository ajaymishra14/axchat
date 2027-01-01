import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link2, Monitor, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { CallModal } from '../components/call/CallModal';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchProfilesByIds } from '../lib/profiles';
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

interface QuickTarget {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
}

export function CallsPage() {
  const { authUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [calls, setCalls] = useState<CallLogRow[]>([]);
  const [targets, setTargets] = useState<QuickTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [activeCall, setActiveCall] = useState<{
    id: string;
    type: 'audio' | 'video';
    peerName: string;
    isInitiator: boolean;
    initialScreenShare?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoading(false);
      return;
    }
    const [{ data: callRows }, { data: contactRows }] = await Promise.all([
      supabase.from('calls').select('id, conversation_id, initiator_id, call_type, status, started_at, ended_at').order('started_at', { ascending: false }).limit(50),
      supabase.from('contacts').select('contact_id, nickname').eq('owner_id', authUser.id),
    ]);
    setCalls((callRows as CallLogRow[] | null) ?? []);

    const cRows = (contactRows as Array<{ contact_id: string; nickname: string | null }> | null) ?? [];
    const pMap = await fetchProfilesByIds(cRows.map((c) => c.contact_id));
    setTargets(
      cRows.map((c) => {
        const prof = pMap.get(c.contact_id);
        return {
          userId: c.contact_id,
          name: c.nickname?.trim() || prof?.display_name || (prof?.username ? `@${prof.username}` : 'Contact'),
          username: prof?.username ?? '',
          avatarUrl: prof?.avatar_url ?? null,
        };
      }),
    );
    setLoading(false);
  }, [authUser]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const startCallWithTarget = async (t: QuickTarget, type: 'audio' | 'video', screenShare = false) => {
    if (!supabase) return;
    setError(null);
    const { data: convId, error: cErr } = await supabase.rpc('get_or_create_direct_conversation', {
      p_other_user_id: t.userId,
    });
    if (cErr || !convId) {
      setError(cErr?.message ?? 'Could not open conversation.');
      return;
    }
    const { data: callId, error: rErr } = await supabase.rpc('ring_call', {
      p_conversation_id: convId,
      p_call_type: type,
    });
    if (rErr || !callId) {
      setError(rErr?.message ?? 'Could not place call.');
      return;
    }
    setActiveCall({ id: callId as string, type, peerName: t.name, isInitiator: true, initialScreenShare: screenShare });
  };

  const joinCallById = useCallback(async (rawId: string) => {
    if (!supabase) return;
    const callId = rawId.trim().replace(/^.*join=/, '');
    if (!callId) return;
    const { data, error: err } = await supabase.from('calls').select('id, call_type, status').eq('id', callId).maybeSingle();
    if (err || !data) {
      setError(err?.message ?? 'Call not found or you are not a participant.');
      return;
    }
    setError(null);
    setActiveCall({ id: data.id as string, type: data.call_type === 'video' ? 'video' : 'audio', peerName: 'AXChat Call', isInitiator: false });
  }, []);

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
      <div className="space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 sm:px-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.035em]">Calls & Screen Share</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Start voice calls, video calls, screen sharing, or join via call link.</p>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex gap-2">
          <div className="flex-1">
            <Input placeholder="Paste call link or call ID to join..." value={joinInput} onChange={(e) => setJoinInput(e.target.value)} leftIcon={<Link2 className="h-4 w-4" />} />
          </div>
          <Button type="submit" disabled={!joinInput.trim()}>Join</Button>
        </form>
        {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {targets.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Quick Start</h2>
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {targets.map((t) => (
                <div key={t.userId} className="flex items-center justify-between gap-3 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={t.name} src={t.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{t.name}</p>
                      {t.username && <p className="truncate text-xs text-[var(--text-muted)]">@{t.username}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="sm" title="Voice call" onClick={() => void startCallWithTarget(t, 'audio', false)}>
                      <Phone className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                    <Button variant="ghost" size="sm" title="Video call" onClick={() => void startCallWithTarget(t, 'video', false)}>
                      <Video className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                    <Button variant="ghost" size="sm" title="Share screen" onClick={() => void startCallWithTarget(t, 'video', true)}>
                      <Monitor className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">History</h2>
          {loading ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">Loading call history...</p>
          ) : calls.length === 0 ? (
            <EmptyState
              icon={<Phone className="h-7 w-7" />}
              title="No calls yet"
              description="Tap Voice, Video, or Screen Share on any contact, chat, or community to place a live WebRTC call."
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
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
                        <p className="text-sm font-semibold capitalize">{isOut ? 'Outgoing' : 'Incoming'} {call.call_type} call</p>
                        <p className="text-xs text-[var(--text-muted)]">{formatRelativeTime(call.started_at)} · {call.status}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {(call.status === 'ringing' || call.status === 'active') && (
                        <Button size="sm" onClick={() => void joinCallById(call.id)}>Join</Button>
                      )}
                      {call.call_type === 'video' ? <Video className="h-4 w-4 text-[var(--brand)]" /> : <Phone className="h-4 w-4 text-[var(--brand)]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {activeCall && (
        <CallModal
          callId={activeCall.id}
          peerName={activeCall.peerName}
          callType={activeCall.type}
          isInitiator={activeCall.isInitiator}
          initialScreenShare={activeCall.initialScreenShare}
          onClose={() => {
            setActiveCall(null);
            void loadData();
          }}
        />
      )}
    </div>
  );
}
