import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Compass, Copy, KeyRound, MessageSquare, Monitor, Phone, Plus, Users, Video, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { CallModal } from '../components/call/CallModal';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

interface CommunityRow {
  id: string;
  conversation_id: string;
  name: string;
  description: string;
  invite_code: string | null;
  created_by: string | null;
  created_at: string;
}

export function CommunitiesPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [communities, setCommunities] = useState<CommunityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<{
    id: string;
    type: 'audio' | 'video';
    peerName: string;
    initialScreenShare?: boolean;
  } | null>(null);

  const loadCommunities = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoading(false);
      return;
    }
    const { data, error: err } = await supabase
      .from('groups')
      .select('id, conversation_id, name, description, invite_code, created_by, created_at')
      .eq('is_community', true)
      .order('created_at', { ascending: false });

    if (err) setError(err.message);
    setCommunities((data as CommunityRow[] | null) ?? []);
    setLoading(false);
  }, [authUser]);

  useEffect(() => {
    void loadCommunities();
  }, [loadCommunities]);

  const startCommunityCall = async (c: CommunityRow, type: 'audio' | 'video', screenShare = false) => {
    if (!supabase) return;
    setError(null);
    const { data: callId, error: err } = await supabase.rpc('ring_call', {
      p_conversation_id: c.conversation_id,
      p_call_type: type,
    });
    if (err || !callId) {
      setError(err?.message ?? 'Could not start call.');
      return;
    }
    setActiveCall({ id: callId as string, type, peerName: c.name, initialScreenShare: screenShare });
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !authUser) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a community name.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: convId, error: rpcErr } = await supabase.rpc('create_group_conversation', {
      p_name: cleanName,
      p_description: description.trim(),
      p_member_ids: [],
    });
    if (rpcErr || !convId) {
      setBusy(false);
      setError(rpcErr?.message ?? 'Could not create community.');
      return;
    }
    await supabase.from('conversations').update({ type: 'community' }).eq('id', convId);
    await supabase.from('groups').update({ is_community: true }).eq('conversation_id', convId);
    setBusy(false);
    setName('');
    setDescription('');
    setShowCreate(false);
    await loadCommunities();
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !inviteInput.trim()) return;
    setBusy(true);
    setError(null);
    const { data: convId, error: rpcErr } = await supabase.rpc('join_by_invite_code', {
      p_invite_code: inviteInput.trim(),
    });
    setBusy(false);
    if (rpcErr || !convId) {
      setError(rpcErr?.message ?? 'Invalid invite code.');
      return;
    }
    setInviteInput('');
    navigate(`/chats?c=${encodeURIComponent(convId as string)}`);
  };

  const copyInvite = async (c: CommunityRow) => {
    if (!c.invite_code) return;
    try {
      await navigator.clipboard.writeText(c.invite_code);
      setCopiedId(c.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col">
      <div className="space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.035em]">Communities</h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">Announcement spaces, events, calls & screen sharing</p>
          </div>
          <Button size="sm" onClick={() => setShowCreate(true)} icon={<Plus className="h-3.5 w-3.5" />}>
            New Community
          </Button>
        </div>

        <form onSubmit={handleJoinByCode} className="flex gap-2">
          <div className="flex-1">
            <Input placeholder="Have a group or community invite code? Paste it to join..." value={inviteInput} onChange={(e) => setInviteInput(e.target.value)} leftIcon={<KeyRound className="h-4 w-4" />} />
          </div>
          <Button type="submit" variant="secondary" loading={busy} disabled={!inviteInput.trim()}>Join</Button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {error && (
          <div className="flex items-center justify-between rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Loading communities...</p>
        ) : communities.length === 0 ? (
          <EmptyState
            icon={<Compass className="h-7 w-7" />}
            title="No communities yet"
            description="Create a community for your college, team, club, or friends, or join an existing one with its invite code."
            action={<Button onClick={() => setShowCreate(true)}>Create Community</Button>}
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {communities.map((c) => (
              <div key={c.id} className="flex flex-col justify-between gap-4 rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
                      <Users className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-bold text-sm">{c.name}</h2>
                      <p className="text-[11px] text-[var(--text-muted)]">Created {new Date(c.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                  {c.description && <p className="text-xs text-[var(--text-secondary)] line-clamp-2 pt-1">{c.description}</p>}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" title="Voice call" onClick={() => void startCommunityCall(c, 'audio', false)}>
                      <Phone className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                    <Button variant="ghost" size="sm" title="Video call" onClick={() => void startCommunityCall(c, 'video', false)}>
                      <Video className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                    <Button variant="ghost" size="sm" title="Share screen" onClick={() => void startCommunityCall(c, 'video', true)}>
                      <Monitor className="h-4 w-4 text-[var(--brand)]" />
                    </Button>
                    {c.invite_code && (
                      <Button variant="ghost" size="sm" title="Copy invite code" onClick={() => void copyInvite(c)}>
                        {copiedId === c.id ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    )}
                  </div>
                  <Button size="sm" onClick={() => navigate(`/chats?c=${encodeURIComponent(c.conversation_id)}`)} icon={<MessageSquare className="h-3.5 w-3.5" />}>
                    Open Chat
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">Create Community</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer text-[var(--text-muted)]"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <Input label="Community Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Builders Club" maxLength={80} />
              <Input label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe this community" maxLength={500} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button type="submit" loading={busy}>Create</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeCall && (
        <CallModal
          callId={activeCall.id}
          peerName={activeCall.peerName}
          callType={activeCall.type}
          isInitiator
          initialScreenShare={activeCall.initialScreenShare}
          onClose={() => setActiveCall(null)}
        />
      )}
    </div>
  );
}
