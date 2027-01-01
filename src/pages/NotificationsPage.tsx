import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { formatRelativeTime } from '../lib/utils';
import type { NotificationRecord } from '../types/database';

export function NotificationsPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', authUser.id)
      .order('created_at', { ascending: false })
      .limit(80);
    setItems((data as NotificationRecord[] | null) ?? []);
    setLoading(false);
  }, [authUser]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!supabase || !authUser) return;
    const ch = supabase
      .channel(`axchat:notif-page:${authUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${authUser.id}` },
        () => void loadNotifications(),
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(ch);
    };
  }, [authUser, loadNotifications]);

  const markAllRead = async () => {
    if (!supabase || !authUser) return;
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', authUser.id).eq('is_read', false);
    await loadNotifications();
  };

  const openItem = async (n: NotificationRecord) => {
    if (!supabase) return;
    if (!n.is_read) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
    }
    const convId = n.data?.conversation_id as string | undefined;
    const callId = n.data?.call_id as string | undefined;
    if (n.type === 'call' && callId) navigate(`/calls?join=${encodeURIComponent(callId)}`);
    else if (convId) navigate(`/chats?c=${encodeURIComponent(convId)}`);
    else if (n.type === 'connection_request') navigate('/contacts');
    else await loadNotifications();
  };

  const deleteItem = async (id: string) => {
    if (!supabase) return;
    await supabase.from('notifications').delete().eq('id', id);
    await loadNotifications();
  };

  const unreadCount = items.filter((i) => !i.is_read).length;

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 sm:px-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.035em]">Notifications</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button variant="secondary" size="sm" onClick={() => void markAllRead()} icon={<CheckCheck className="h-3.5 w-3.5" />}>
            Mark all read
          </Button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Loading notifications...</p>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-7 w-7" />}
            title="All caught up"
            description="New messages, calls, and connection requests will appear here in real time."
          />
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {items.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-3 p-4 ${n.is_read ? '' : 'bg-[var(--brand-soft)]/25'}`}
              >
                <button
                  type="button"
                  onClick={() => void openItem(n)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {!n.is_read && <span className="h-2 w-2 rounded-full bg-[var(--brand)] shrink-0" />}
                    <p className="truncate text-sm font-semibold">{n.title}</p>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>
                  {n.body && <p className="mt-0.5 text-xs text-[var(--text-secondary)] line-clamp-2">{n.body}</p>}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteItem(n.id)}
                  aria-label="Delete notification"
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
