import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Bell,
  CircleDashed,
  Compass,
  Megaphone,
  MessageSquare,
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
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/status', label: 'Status', icon: CircleDashed },
  { to: '/channels', label: 'Channels', icon: Megaphone },
];

const SECONDARY_NAV = [
  { to: '/notifications', label: 'Alerts', icon: Bell },
  { to: '/profile', label: 'Profile', icon: User },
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
  const isOnline = useNetworkStatus();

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
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex h-16 items-center justify-between px-5 border-b border-[var(--border-subtle)]">
          <AXChatLogo size="sm" />
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            title="Search (Cmd/Ctrl+K)"
            aria-label="Universal search"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]',
                )
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}

          <div className="my-3 border-t border-[var(--border-subtle)]" />

          {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]',
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{label}</span>
              </span>
              {to === '/notifications' && unreadAlerts > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand)] px-1.5 text-[10px] font-bold text-white">
                  {unreadAlerts > 99 ? '99+' : unreadAlerts}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <NavLink
          to="/profile"
          className="flex items-center gap-3 border-t border-[var(--border-subtle)] p-4 hover:bg-[var(--bg-surface-muted)] transition-colors"
        >
          <Avatar name={displayName} src={profile?.avatar_url} size="sm" online={Boolean(profile?.is_online)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{displayName}</p>
            <p className="truncate text-xs text-[var(--text-muted)]">@{username}</p>
          </div>
        </NavLink>
      </aside>

      {/* Mobile Top Header */}
      <header className="flex md:hidden items-center justify-between h-14 px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-safe shrink-0">
        <AXChatLogo size="sm" />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Universal search"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <Search className="h-5 w-5" />
          </button>
          <NavLink
            to="/notifications"
            aria-label="Notifications"
            className={({ isActive }) =>
              cn(
                'relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
                isActive ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]',
              )
            }
          >
            <Bell className="h-5 w-5" />
            {unreadAlerts > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--brand)]" />
            )}
          </NavLink>
          <NavLink
            to="/settings"
            aria-label="Settings"
            className={({ isActive }) =>
              cn(
                'flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
                isActive
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]',
              )
            }
          >
            <Settings className="h-5 w-5" />
          </NavLink>
          <NavLink to="/profile" aria-label="User Profile" className="ml-0.5">
            <Avatar name={displayName} src={profile?.avatar_url} size="sm" />
          </NavLink>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 bg-amber-600 text-white px-4 py-1.5 text-xs font-medium shrink-0">
            <WifiOff className="h-3.5 w-3.5" />
            You are offline. Reconnecting automatically when internet returns...
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="flex md:hidden items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 pt-1.5 pb-safe shrink-0"
        aria-label="Mobile navigation"
      >
        {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors',
                isActive
                  ? 'text-[var(--brand)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
              )
            }
          >
            <Icon className="h-[19px] w-[19px]" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Universal Search Modal */}
      {showSearch && <UniversalSearchModal onClose={() => setShowSearch(false)} />}

      {/* Incoming Call Toast */}
      {incomingCall && !acceptedCall && (
        <div className="fixed top-4 right-4 z-50 w-80 rounded-2xl border border-[var(--brand)] bg-[var(--bg-surface)] p-4 shadow-2xl space-y-3">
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
