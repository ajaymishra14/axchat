import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { AppLockGate } from './components/layout/AppLockGate';
import { AuthPage } from './pages/AuthPage';
import { ChatsPage } from './pages/ChatsPage';
import { ContactsPage } from './pages/ContactsPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { CallsPage } from './pages/CallsPage';
import { StatusPage } from './pages/StatusPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';

function applyStoredAccessibility() {
  try {
    const scale = localStorage.getItem('axchat.fontScale');
    document.documentElement.style.fontSize =
      scale === 'large' ? '18px' : scale === 'small' ? '14px' : '16px';
  } catch {
    // ignore storage errors
  }
}

function AppRoutes() {
  const { isLoading, session } = useAuth();

  useEffect(() => {
    applyStoredAccessibility();
  }, []);

  if (isLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--brand)]" />
          Loading AXChat...
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  return (
    <AppLockGate>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/chats" replace />} />
          <Route path="/chats" element={<ChatsPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/communities" element={<CommunitiesPage />} />
          <Route path="/calls" element={<CallsPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/channels" element={<ChannelsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/chats" replace />} />
        </Route>
      </Routes>
    </AppLockGate>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
