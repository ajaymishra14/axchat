import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  CircleDashed,
  Compass,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  Phone,
  PhoneCall,
  PhoneOff,
  Search,
  Settings,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import { AXChatLogo } from '../brand/AXChatLogo';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { UniversalSearchModal } from './UniversalSearchModal';
import { CallModal } from '../call/CallModal';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { playCallChime, playMessageSound } from '../../lib/sounds';

const PRIMARY_NAV = [
  { to: '/chats', label: 'Chats', icon: MessageSquare },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/communities', label: 'Communities', icon: Compass },
  { to: '/channels', label: 'Channels', icon: Megaphone },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/status', label: 'Updates', icon: CircleDashed },
];

const SECONDARY_NAV = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_NAV = [
  { to: '/chats', label: 'Chats', icon: MessageSquare },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/communities', label: 'Community', icon: Compass },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/profile', label: 'Profile', icon: User },
];

const MOBILE_MORE_NAV = [
  { to: '/status', label: 'Updates', icon: CircleDashed },
  { to: '/channels', label: 'Channels', icon: Megaphone },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface IncomingCall {
  callId: string;
  callType: 'audio' | 'video';
  callerName: string;
}

export function AppShell() {
  const { profile, authUser } = useAuth();
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [acceptedCall, setAcceptedCall] = useState<IncomingCall | null>(null);
  const [showMobileMore, setShowMobileMore] = useState(false);
  const isOnline = useNetworkStatus();
  const location = useLocation();
  const isConversationOpen =
    location.pathname === '/chats' && Boolean(new URLSearchParams(location.search).get('c'));

  const displayName = profile?.display_name ?? profile?.username ?? 'AXChat User';
  const username = profile?.username ?? authUser?.user_metadata?.username ?? 'account';

  // Keyboard shortcut Cmd/Ctrl+K for universal search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((p) => !p);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    setShowMobileMore(false);
  }, [location.pathname, location.search]);

  // Live notifications counter + incoming call alert listener
  useEffect(() => {
    if (!supabase || !authUser) return;

    const fetchUnread = async () => {
      const { count } = await supabase!
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', authUser.id)
        .eq('is_read', false);
      setUnreadAlerts(count ?? 0);
    };

    void fetchUnread();

    const ch = supabase
      .channel(`axchat:global-alerts:${authUser.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${authUser.id}` },
        (payload) => {
          void fetchUnread();
          const row = payload.new as {
            type?: string;
            title?: string;
            body?: string;
            data?: { call_id?: string; call_type?: 'audio' | 'video'; caller_name?: string };
          };
          if (row.type === 'message') playMessageSound();
          if (row.type === 'call' && row.data?.call_id) {
            playCallChime();
            setIncomingCall({
              callId: row.data.call_id,
              callType: row.data.call_type === 'video' ? 'video' : 'audio',
              callerName: row.data.caller_name ?? 'Someone',
            });
          }
          if (
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted' &&
            document.hidden
          ) {
            new Notification(row.title ?? 'AXChat', { body: row.body ?? '', icon: '/axchat-icon.svg' });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${authUser.id}` },
        () => void fetchUnread(),
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(ch);
    };
  }, [authUser]);

  const declineIncoming = async () => {
    if (!incomingCall) return;
    await supabase?.rpc('respond_call', { p_call_id: incomingCall.callId, p_action: 'decline' });
    setIncomingCall(null);
  };

  return (
    <div className="flex h-full w-full flex-col md:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      <aside className="hidden md:flex w-[76px] shrink-0 flex-col items-center border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-3">
        <div className="mb-5 flex h-12 w-full items-center justify-center">
          <AXChatLogo size="sm" showWordmark={false} />
        </div>

        <nav className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto px-2" aria-label="Primary navigation">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            title="Search (Cmd/Ctrl+K)"
            aria-label="Universal search"
            className="mb-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <Search className="h-5 w-5" />
          </button>

          {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={label}
              aria-label={label}
              className={({ isActive }) =>
                cn(
                  'group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                  isActive
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]',
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span className="sr-only">{label}</span>
              {to === '/chats' && <span className="sr-only">Open chats</span>}
            </NavLink>
          ))}

          <div className="my-2 h-px w-8 shrink-0 bg-[var(--border-subtle)]" />

          {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={unreadAlerts > 0 && to === '/notifications' ? `${label}, ${unreadAlerts} unread` : label}
              aria-label={unreadAlerts > 0 && to === '/notifications' ? `${label}, ${unreadAlerts} unread` : label}
              className={({ isActive }) =>
                cn(
                  'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                  isActive
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                )
              }
            >
              <Icon className="h-5 w-5" />
              {to === '/notifications' && unreadAlerts > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--danger)] ring-2 ring-[var(--bg-surface)]" />
              )}
            </NavLink>
          ))}
        </nav>

        <NavLink
          to="/profile"
          title={`${displayName} (@${username})`}
          aria-label={`Profile: ${displayName}`}
          className="mt-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-full ring-2 ring-transparent transition-colors hover:ring-[var(--brand)] focus-visible:ring-[var(--brand)]"
        >
          <Avatar name={displayName} src={profile?.avatar_url} size="sm" online={Boolean(profile?.is_online)} />
        </NavLink>
      </aside>

      <header className={cn('relative z-20 flex md:hidden items-center justify-between h-14 px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-safe shrink-0', isConversationOpen && 'hidden')}>
        <AXChatLogo size="sm" />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Universal search"
            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setShowMobileMore((open) => !open)}
            aria-label="More navigation"
            aria-expanded={showMobileMore}
            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {showMobileMore && (
            <nav
              className="absolute right-4 top-12 z-30 w-52 rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-overlay)]"
              aria-label="More navigation"
            >
              {MOBILE_MORE_NAV.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setShowMobileMore(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]',
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  {label}
                  {to === '/notifications' && unreadAlerts > 0 && (
                    <span className="ml-auto text-xs tabular-nums text-[var(--brand)]">{unreadAlerts}</span>
                  )}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!isOnline && (
          <div className="flex shrink-0 items-center justify-center gap-2 border-b border-[var(--warning)]/20 bg-[var(--warning-soft)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)]">
            <WifiOff className="h-3.5 w-3.5" />
            Offline. Some features may be unavailable until you reconnect.
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </main>

      <nav
        className={cn('flex md:hidden shrink-0 items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 pt-1.5 pb-safe', isConversationOpen && 'hidden')}
        aria-label="Mobile navigation"
      >
        {MOBILE_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            aria-label={label}
            className={({ isActive }) =>
              cn(
                'flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] py-1 text-[10px] font-medium transition-colors duration-[var(--motion-fast)]',
                isActive
                  ? 'text-[var(--brand)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
              )
            }
          >
            <Icon className="h-[18px] w-[18px]" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Universal Search Modal */}
      {showSearch && <UniversalSearchModal onClose={() => setShowSearch(false)} />}

      {/* Incoming Call Toast */}
      {incomingCall && !acceptedCall && (
        <div className="fixed right-4 top-[calc(env(safe-area-inset-top)+1rem)] z-50 w-[min(20rem,calc(100vw-2rem))] space-y-3 rounded-[var(--radius-panel)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-overlay)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)] animate-pulse">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{incomingCall.callerName}</p>
              <p className="text-xs text-[var(--text-muted)] capitalize">Incoming {incomingCall.callType} call</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => {
                setAcceptedCall(incomingCall);
                setIncomingCall(null);
              }}
              icon={<PhoneCall className="h-3.5 w-3.5" />}
            >
              Accept
            </Button>
            <Button
              size="sm"
              variant="danger"
              className="flex-1"
              onClick={() => void declineIncoming()}
              icon={<PhoneOff className="h-3.5 w-3.5" />}
            >
              Decline
            </Button>
          </div>
        </div>
      )}

      {acceptedCall && (
        <CallModal
          callId={acceptedCall.callId}
          peerName={acceptedCall.callerName}
          callType={acceptedCall.callType}
          isInitiator={false}
          onClose={() => setAcceptedCall(null)}
        />
      )}
    </div>
  );
}
