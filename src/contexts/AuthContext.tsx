import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { APP_CONFIG } from '../lib/env';
import { requireSupabase, supabase } from '../lib/supabase';
import {
  getDeviceMetadata,
  getOrCreateDeviceSessionKey,
  usernameToAuthEmail,
} from '../lib/auth-helpers';
import { extractErrorMessage } from '../lib/utils';
import type { Profile, UserAccount } from '../types/database';

interface SignUpParams {
  username: string;
  displayName: string;
  password: string;
  recoveryEmail?: string;
  useEmailForLogin?: boolean;
}

interface SignInParams {
  identifier: string;
  password: string;
}

interface AuthContextValue {
  isConfigured: boolean;
  isLoading: boolean;
  session: Session | null;
  authUser: User | null;
  account: UserAccount | null;
  profile: Profile | null;
  sessionKey: string;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  signUp: (params: SignUpParams) => Promise<{ error: string | null }>;
  signIn: (params: SignInParams) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<{ error: string | null }>;
  updateRecoveryEmail: (email: string | null) => Promise<{ error: string | null }>;
  changeUsername: (newUsername: string) => Promise<{ error: string | null }>;
  changePassword: (newPassword: string) => Promise<{ error: string | null }>;
  deleteAccount: () => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(APP_CONFIG.isSupabaseConfigured);
  const [sessionKey] = useState<string>(() => getOrCreateDeviceSessionKey());

  const loadUserRecords = useCallback(
    async (userId: string) => {
      if (!supabase) return;
      const [{ data: accData }, { data: profData }] = await Promise.all([
        supabase.from('users').select('*').eq('id', userId).maybeSingle(),
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      ]);

      setAccount((accData as UserAccount | null) ?? null);
      setProfile((profData as Profile | null) ?? null);

      const meta = getDeviceMetadata();
      const { data: sessionRow } = await supabase.rpc('touch_session', {
        p_session_key: sessionKey,
        p_device_name: meta.deviceName,
        p_platform: meta.platform,
        p_user_agent: meta.userAgent,
      });

      if (sessionRow && (sessionRow as { revoked_at?: string | null }).revoked_at) {
        await supabase.auth.signOut({ scope: 'local' });
        setSession(null);
        setAccount(null);
        setProfile(null);
      }
    },
    [sessionKey],
  );

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session);
        if (data.session?.user) {
          await loadUserRecords(data.session.user.id);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadUserRecords(nextSession.user.id);
      } else {
        setAccount(null);
        setProfile(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUserRecords]);

  const checkUsernameAvailable = useCallback(async (username: string): Promise<boolean> => {
    if (!supabase) return false;
    const { data, error } = await supabase.rpc('is_username_available', {
      p_username: username.trim().toLowerCase(),
    });
    if (error) return false;
    return Boolean(data);
  }, []);

  const signUp = useCallback(
    async ({ username, displayName, password, recoveryEmail, useEmailForLogin }: SignUpParams) => {
      try {
        const client = requireSupabase();
        const cleanUsername = username.trim().toLowerCase();

        const available = await checkUsernameAvailable(cleanUsername);
        if (!available) {
          return { error: `Username @${cleanUsername} is already taken or unavailable.` };
        }

        const cleanEmail = recoveryEmail?.trim().toLowerCase() ?? "";
        const authEmail =
          useEmailForLogin && cleanEmail ? cleanEmail : usernameToAuthEmail(cleanUsername);

        const { data, error } = await client.auth.signUp({
          email: authEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: displayName.trim(),
              recovery_email: recoveryEmail?.trim().toLowerCase() ?? '',
            },
          },
        });

        if (error) {
          if (/already registered/i.test(error.message)) {
            return { error: `Username @${cleanUsername} is already registered.` };
          }
          return { error: error.message };
        }

        if (!data.session) {
          return {
            error:
              'Account created, but email confirmation is enabled in Supabase. Disable "Confirm email" in Authentication → Providers → Email for instant username sign-in.',
          };
        }

        setSession(data.session);
        await loadUserRecords(data.session.user.id);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Unable to create account.') };
      }
    },
    [checkUsernameAvailable, loadUserRecords],
  );

  const signIn = useCallback(
    async ({ identifier, password }: SignInParams) => {
      try {
        const client = requireSupabase();
        const trimmed = identifier.trim().toLowerCase();
        const isEmail = trimmed.includes("@") && !trimmed.startsWith("@");
        const email = isEmail ? trimmed : usernameToAuthEmail(trimmed.replace(/^@/, ""));

        const { data, error } = await client.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          if (/invalid login credentials/i.test(error.message)) {
            return { error: 'Incorrect username/email or password.' };
          }
          return { error: error.message };
        }

        setSession(data.session);
        if (data.session?.user) {
          await loadUserRecords(data.session.user.id);
        }
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Unable to sign in.') };
      }
    },
    [loadUserRecords],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      const client = requireSupabase();
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/chats`,
        },
      });
      if (error) return { error: error.message };
      return { error: null };
    } catch (err) {
      return { error: extractErrorMessage(err, "Google sign-in failed.") };
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      const client = requireSupabase();
      const clean = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        return { error: "Enter a valid email address." };
      }
      const { error } = await client.auth.resetPasswordForEmail(clean, {
        redirectTo: `${window.location.origin}/settings`,
      });
      if (error) return { error: error.message };
      return { error: null };
    } catch (err) {
      return { error: extractErrorMessage(err, "Could not send password reset email.") };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: 'local' });
    setSession(null);
    setAccount(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    await loadUserRecords(session.user.id);
  }, [loadUserRecords, session?.user]);

  const updateProfile = useCallback(
    async (patch: Partial<Profile>) => {
      if (!session?.user) return { error: 'Not signed in.' };
      try {
        const client = requireSupabase();
        const { data, error } = await client
          .from('profiles')
          .update(patch)
          .eq('id', session.user.id)
          .select('*')
          .single();

        if (error) return { error: error.message };
        setProfile(data as Profile);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Failed to update profile.') };
      }
    },
    [session?.user],
  );

  const updateRecoveryEmail = useCallback(
    async (email: string | null) => {
      if (!session?.user) return { error: 'Not signed in.' };
      try {
        const client = requireSupabase();
        const clean = email?.trim().toLowerCase() || null;
        const { data, error } = await client
          .from('users')
          .update({ recovery_email: clean })
          .eq('id', session.user.id)
          .select('*')
          .single();

        if (error) return { error: error.message };
        setAccount(data as UserAccount);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Failed to update recovery email.') };
      }
    },
    [session?.user],
  );

  const changeUsername = useCallback(
    async (newUsername: string) => {
      if (!session?.user) return { error: "Not signed in." };
      try {
        const client = requireSupabase();
        const clean = newUsername.trim().replace(/^@/, "").toLowerCase();
        const { error } = await client.rpc("change_username", {
          p_new_username: clean,
        });
        if (error) return { error: error.message };
        await loadUserRecords(session.user.id);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, "Failed to update username.") };
      }
    },
    [loadUserRecords, session?.user],
  );

  const changePassword = useCallback(async (newPassword: string) => {
    try {
      const client = requireSupabase();
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message };
      return { error: null };
    } catch (err) {
      return { error: extractErrorMessage(err, 'Failed to change password.') };
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    try {
      const client = requireSupabase();
      const { error } = await client.rpc('delete_my_account');
      if (error) return { error: error.message };
      await client.auth.signOut({ scope: 'local' });
      setSession(null);
      setAccount(null);
      setProfile(null);
      return { error: null };
    } catch (err) {
      return { error: extractErrorMessage(err, 'Failed to delete account.') };
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isConfigured: APP_CONFIG.isSupabaseConfigured,
        isLoading,
        session,
        authUser: session?.user ?? null,
        account,
        profile,
        sessionKey,
        checkUsernameAvailable,
        signUp,
        signIn,
        signInWithGoogle,
        sendPasswordReset,
        signOut,
        refreshProfile,
        updateProfile,
        updateRecoveryEmail,
        changeUsername,
        changePassword,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
