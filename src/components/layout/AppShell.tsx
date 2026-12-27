import { NavLink, Outlet } from 'react-router-dom';
import {
  CircleDashed,
  Compass,
  Megaphone,
  MessageSquare,
  Phone,
  Settings,
  User,
  Users,
} from 'lucide-react';
import { AXChatLogo } from '../brand/AXChatLogo';
import { Avatar } from '../ui/Avatar';
import { useAuth } from '../../contexts/AuthContext';
import { cn } from '../../lib/utils';

const PRIMARY_NAV = [
  { to: '/chats', label: 'Chats', icon: MessageSquare },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/communities', label: 'Communities', icon: Compass },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/status', label: 'Status', icon: CircleDashed },
  { to: '/channels', label: 'Channels', icon: Megaphone },
];

const SECONDARY_NAV = [
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const { profile, authUser } = useAuth();
  const displayName = profile?.display_name ?? profile?.username ?? 'AXChat User';
  const username = profile?.username ?? authUser?.user_metadata?.username ?? 'account';

  return (
    <div className="flex h-full w-full flex-col md:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex h-16 items-center px-5 border-b border-[var(--border-subtle)]">
          <AXChatLogo size="sm" />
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
        <div className="flex items-center gap-2">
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
          <NavLink to="/profile" aria-label="User Profile">
            <Avatar name={displayName} src={profile?.avatar_url} size="sm" />
          </NavLink>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto">
        <Outlet />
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
                'flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors',
                isActive
                  ? 'text-[var(--brand)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
              )
            }
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
