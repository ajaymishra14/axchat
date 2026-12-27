import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  MessageSquare,
  Search,
  ShieldBan,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { extractErrorMessage, formatRelativeTime } from '../lib/utils';
import type {
  ConnectionRequestRecord,
  ContactRecord,
  DiscoveredUser,
} from '../types/database';

type Tab = 'discover' | 'requests' | 'contacts';

export function ContactsPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('discover');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DiscoveredUser[]>([]);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [requests, setRequests] = useState<ConnectionRequestRecord[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSocialState = useCallback(async () => {
    if (!supabase || !authUser) return;

    const [{ data: contactRows }, { data: reqRows }] = await Promise.all([
      supabase
        .from('contacts')
        .select('*, profile:profiles!contacts_contact_id_fkey(*)')
        .eq('owner_id', authUser.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('connection_requests')
        .select(
          '*, sender:profiles!connection_requests_sender_id_fkey(id,username,display_name,avatar_url), receiver:profiles!connection_requests_receiver_id_fkey(id,username,display_name,avatar_url)',
        )
        .or(`sender_id.eq.${authUser.id},receiver_id.eq.${authUser.id}`)
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ]);

    setContacts((contactRows as ContactRecord[] | null) ?? []);
    setRequests((reqRows as ConnectionRequestRecord[] | null) ?? []);
  }, [authUser]);

  useEffect(() => {
    void loadSocialState();
  }, [loadSocialState]);

  useEffect(() => {
    const clean = query.trim();
    if (!supabase || clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(async () => {
      if (!supabase) return;
      const { data, error } = await supabase.rpc('search_users', {
        p_query: clean,
        p_limit: 25,
      });
      setSearching(false);
      if (error) {
        setFeedback({ kind: 'err', text: error.message });
        return;
      }
      setResults((data as DiscoveredUser[] | null) ?? []);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [query]);

  const startDirectChat = async (otherUserId: string) => {
    if (!supabase) return;
    setBusyId(otherUserId);
    setFeedback(null);
    const { data, error } = await supabase.rpc('get_or_create_direct_conversation', {
      p_other_user_id: otherUserId,
    });
    setBusyId(null);
    if (error || !data) {
      setFeedback({ kind: 'err', text: error?.message ?? 'Could not open chat.' });
      return;
    }
    navigate(`/chats?c=${encodeURIComponent(data as string)}`);
  };

  const incomingRequests = requests.filter((r) => r.receiver_id === authUser?.id);
  const outgoingRequests = requests.filter((r) => r.sender_id === authUser?.id);
  const contactIds = new Set(contacts.map((c) => c.contact_id));
  const pendingOutgoingIds = new Set(outgoingRequests.map((r) => r.receiver_id));

  const sendRequest = async (target: DiscoveredUser) => {
    if (!supabase || !authUser) return;
    setBusyId(target.id);
    setFeedback(null);
    try {
      const { error } = await supabase.from('connection_requests').insert({
        sender_id: authUser.id,
        receiver_id: target.id,
        status: 'pending',
      });
      if (error) {
        setFeedback({ kind: 'err', text: error.message });
      } else {
        setFeedback({ kind: 'ok', text: `Connection request sent to @${target.username}.` });
        await loadSocialState();
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  const respondRequest = async (req: ConnectionRequestRecord, status: 'accepted' | 'rejected') => {
    if (!supabase || !authUser) return;
    setBusyId(req.id);
    setFeedback(null);
    try {
      const { error } = await supabase
        .from('connection_requests')
        .update({ status, responded_at: new Date().toISOString() })
        .eq('id', req.id);
      if (error) {
        setFeedback({ kind: 'err', text: error.message });
      } else {
        if (status === 'accepted') {
          await supabase.from('contacts').upsert(
            { owner_id: authUser.id, contact_id: req.sender_id },
            { onConflict: 'owner_id,contact_id' },
          );
          setFeedback({ kind: 'ok', text: 'Request accepted and added to your contacts.' });
        } else {
          setFeedback({ kind: 'ok', text: 'Request declined.' });
        }
        await loadSocialState();
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  const removeContact = async (contact: ContactRecord) => {
    if (!supabase) return;
    setBusyId(contact.id);
    const { error } = await supabase.from('contacts').delete().eq('id', contact.id);
    setBusyId(null);
    if (error) {
      setFeedback({ kind: 'err', text: error.message });
    } else {
      setFeedback({ kind: 'ok', text: 'Contact removed.' });
      await loadSocialState();
    }
  };

  const blockUser = async (targetId: string, username: string) => {
    if (!supabase || !authUser) return;
    setBusyId(targetId);
    const { error } = await supabase.from('blocked_users').insert({
      blocker_id: authUser.id,
      blocked_id: targetId,
    });
    setBusyId(null);
    if (error) {
      setFeedback({ kind: 'err', text: error.message });
    } else {
      setResults((prev) => prev.filter((u) => u.id !== targetId));
      setFeedback({ kind: 'ok', text: `@${username} has been blocked.` });
      await loadSocialState();
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight">Contacts & Discovery</h1>
        <p className="text-xs text-[var(--text-muted)]">
          Find people by unique username or display name. Private data is never exposed.
        </p>

        <div className="mt-4 flex gap-2">
          {[
            { id: 'discover' as const, label: 'Discover' },
            {
              id: 'requests' as const,
              label: `Requests${incomingRequests.length ? ` (${incomingRequests.length})` : ''}`,
            },
            { id: 'contacts' as const, label: `My Contacts (${contacts.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--brand)] text-white'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {feedback && (
          <div
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.kind === 'ok'
                ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {tab === 'discover' && (
          <div className="space-y-4">
            <Input
              placeholder="Search by @username or display name (min 2 chars)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />

            {query.trim().length < 2 ? (
              <EmptyState
                icon={<Search className="h-6 w-6" />}
                title="Search AXChat"
                description="Type at least 2 characters to search public usernames and display names stored in PostgreSQL."
              />
            ) : searching ? (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">Searching users...</p>
            ) : results.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No matching users"
                description={`No users matched "${query.trim()}". Make sure they have created an AXChat account.`}
              />
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                {results.map((u) => {
                  const isContact = contactIds.has(u.id);
                  const isPending = pendingOutgoingIds.has(u.id);
                  return (
                    <div key={u.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={u.display_name} src={u.avatar_url} online={u.is_online} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{u.display_name}</p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            @{u.username}
                            {u.last_seen_at ? ` · ${formatRelativeTime(u.last_seen_at)}` : ''}
                          </p>
                          {u.bio && (
                            <p className="truncate text-xs text-[var(--text-secondary)] mt-0.5">
                              {u.bio}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={busyId === u.id}
                          onClick={() => void startDirectChat(u.id)}
                          icon={<MessageSquare className="h-3.5 w-3.5" />}
                        >
                          Message
                        </Button>
                        {isContact ? (
                          <span className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-[var(--success-soft)] px-2.5 py-1 text-xs font-medium text-[var(--success)]">
                            <UserCheck className="h-3.5 w-3.5" />
                            Connected
                          </span>
                        ) : isPending ? (
                          <span className="hidden sm:inline-block rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                            Pending
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            loading={busyId === u.id}
                            disabled={!u.allow_connection_requests}
                            onClick={() => sendRequest(u)}
                            icon={<UserPlus className="h-3.5 w-3.5" />}
                          >
                            Connect
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Block user"
                          aria-label={`Block @${u.username}`}
                          disabled={busyId === u.id}
                          onClick={() => blockUser(u.id, u.username)}
                        >
                          <ShieldBan className="h-4 w-4 text-[var(--danger)]" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'requests' && (
          <div className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Incoming ({incomingRequests.length})
              </h2>
              {incomingRequests.length === 0 ? (
                <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-muted)]">
                  No incoming connection requests.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {incomingRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={req.sender?.display_name ?? req.sender?.username ?? 'User'}
                          src={req.sender?.avatar_url}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {req.sender?.display_name ?? 'AXChat User'}
                          </p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            @{req.sender?.username ?? 'unknown'} · {formatRelativeTime(req.created_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          loading={busyId === req.id}
                          onClick={() => respondRequest(req, 'accepted')}
                          icon={<Check className="h-3.5 w-3.5" />}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyId === req.id}
                          onClick={() => respondRequest(req, 'rejected')}
                          icon={<X className="h-3.5 w-3.5" />}
                        >
                          Decline
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Sent ({outgoingRequests.length})
              </h2>
              {outgoingRequests.length === 0 ? (
                <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-muted)]">
                  No outgoing requests pending.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {outgoingRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={req.receiver?.display_name ?? req.receiver?.username ?? 'User'}
                          src={req.receiver?.avatar_url}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {req.receiver?.display_name ?? 'AXChat User'}
                          </p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            @{req.receiver?.username ?? 'unknown'} · Sent {formatRelativeTime(req.created_at)}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                        Pending
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'contacts' && (
          contacts.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No contacts yet"
              description="Search for people by username in the Discover tab and send a connection request."
              action={<Button onClick={() => setTab('discover')}>Discover users</Button>}
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {contacts.map((c) => {
                const name = c.nickname ?? c.profile?.display_name ?? c.profile?.username ?? 'Contact';
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={name} src={c.profile?.avatar_url} online={c.profile?.is_online} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{name}</p>
                        <p className="truncate text-xs text-[var(--text-muted)]">
                          @{c.profile?.username ?? 'unknown'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        loading={busyId === c.contact_id}
                        onClick={() => void startDirectChat(c.contact_id)}
                        icon={<MessageSquare className="h-3.5 w-3.5" />}
                      >
                        Message
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyId === c.id}
                        onClick={() => removeContact(c)}
                        icon={<UserMinus className="h-4 w-4 text-[var(--danger)]" />}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
