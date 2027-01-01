import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { z } from 'zod';
import { APP_CONFIG } from '../lib/env';
import { requireSupabase, supabase } from '../lib/supabase';
import {
  getDeviceMetadata,
  getOrCreateDeviceSessionKey,
  normalizePasswordHints,
  type PasswordHints,
} from '../lib/auth-helpers';
import { extractErrorMessage } from '../lib/utils';
import type { Profile, UserAccount } from '../types/database';

const usernameAuthResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  hints_saved: z.boolean().optional(),
});

interface SignUpParams {
  username: string;
  displayName: string;
  password: string;
  passwordHints: PasswordHints;
}

interface SignInParams {
  username: string;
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
  getPasswordHints: (username: string) => Promise<{ hints: string[]; error: string | null }>;
  getMyPasswordHints: () => Promise<{ hints: PasswordHints; error: string | null }>;
  savePasswordHints: (hints: PasswordHints) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<{ error: string | null }>;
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
    try {
      const client = requireSupabase();
      const { data, error } = await client.functions.invoke('username-auth', {
        body: {
          action: 'availability',
          username: username.trim().replace(/^@/, '').toLowerCase(),
        },
      });
      if (error) return false;
      const parsed = z.object({ available: z.boolean() }).safeParse(data);
      return parsed.success && parsed.data.available;
    } catch {
      return false;
    }
  }, []);

  const signUp = useCallback(
    async ({ username, displayName, password, passwordHints }: SignUpParams) => {
      try {
        const client = requireSupabase();
        const cleanUsername = username.trim().toLowerCase();
        const available = await checkUsernameAvailable(cleanUsername);
        if (!available) {
          return { error: `Username @${cleanUsername} is already taken or unavailable.` };
        }

        const { data, error } = await client.functions.invoke('username-auth', {
          body: {
            action: 'signup',
            username: cleanUsername,
            displayName: displayName.trim() || cleanUsername,
            password,
            hints: normalizePasswordHints(passwordHints),
          },
        });
        if (error) return { error: extractErrorMessage(error, 'Account creation is unavailable right now.') };

        const parsed = usernameAuthResponseSchema.safeParse(data);
        if (!parsed.success) return { error: 'Account creation returned an invalid authentication response.' };
        if (parsed.data.hints_saved === false) {
          return { error: 'Account created, but your optional hints were not saved. Sign in and add them later in Settings.' };
        }
        const { data: authData, error: sessionError } = await client.auth.setSession({
          access_token: parsed.data.access_token,
          refresh_token: parsed.data.refresh_token,
        });
        if (sessionError || !authData.session) {
          return { error: 'Account created, but automatic sign-in did not complete. Sign in with your username and password.' };
        }

        setSession(authData.session);
        await loadUserRecords(authData.session.user.id);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Unable to create account.') };
      }
    },
    [checkUsernameAvailable, loadUserRecords],
  );

  const signIn = useCallback(
    async ({ username, password }: SignInParams) => {
      try {
        const client = requireSupabase();
        const { data, error } = await client.functions.invoke('username-auth', {
          body: {
            action: 'signin',
            username: username.trim().replace(/^@/, '').toLowerCase(),
            password,
          },
        });
        if (error) return { error: extractErrorMessage(error, 'Sign-in is unavailable right now.') };

        const parsed = usernameAuthResponseSchema.safeParse(data);
        if (!parsed.success) return { error: 'Invalid username or password.' };
        const { data: authData, error: sessionError } = await client.auth.setSession({
          access_token: parsed.data.access_token,
          refresh_token: parsed.data.refresh_token,
        });
        if (sessionError || !authData.session) return { error: 'Unable to establish a secure session.' };

        setSession(authData.session);
        await loadUserRecords(authData.session.user.id);
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Unable to sign in.') };
      }
    },
    [loadUserRecords],
  );

  const getPasswordHints = useCallback(async (username: string) => {
    try {
      const client = requireSupabase();
      const { data, error } = await client.functions.invoke('username-auth', {
        body: {
          action: 'hints',
          username: username.trim().replace(/^@/, '').toLowerCase(),
        },
      });
      if (error) return { hints: [], error: extractErrorMessage(error, 'Password hints are unavailable right now.') };
      const parsed = z.object({ hints: z.array(z.string().max(160)).max(3) }).safeParse(data);
      if (!parsed.success) return { hints: [], error: 'Password hints returned an invalid response.' };
      return { hints: parsed.data.hints, error: null };
    } catch (err) {
      return { hints: [], error: extractErrorMessage(err, 'Password hints are unavailable right now.') };
    }
  }, []);

  const getMyPasswordHints = useCallback(async () => {
    if (!session?.user) return { hints: ['', '', ''] as PasswordHints, error: 'Sign in to manage your password hints.' };
    try {
      const client = requireSupabase();
      const { data, error } = await client
        .from('user_password_hints')
        .select('hint_1, hint_2, hint_3')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (error) return { hints: ['', '', ''] as PasswordHints, error: error.message };
      const hints: PasswordHints = [data?.hint_1 ?? '', data?.hint_2 ?? '', data?.hint_3 ?? ''];
      return {
        hints,
        error: null,
      };
    } catch (err) {
      return {
        hints: ['', '', ''] as PasswordHints,
        error: extractErrorMessage(err, 'Could not load password hints.'),
      };
    }
  }, [session?.user]);

  const savePasswordHints = useCallback(
    async (rawHints: PasswordHints) => {
      if (!session?.user) return { error: 'Sign in to manage your password hints.' };
      try {
        const client = requireSupabase();
        const hints = normalizePasswordHints(rawHints).map((hint) => hint || null);
        const nonEmpty = hints.some(Boolean);
        const result = nonEmpty
          ? await client.from('user_password_hints').upsert(
              {
                user_id: session.user.id,
                hint_1: hints[0],
                hint_2: hints[1],
                hint_3: hints[2],
              },
              { onConflict: 'user_id' },
            )
          : await client.from('user_password_hints').delete().eq('user_id', session.user.id);
        if (result.error) return { error: result.error.message };
        return { error: null };
      } catch (err) {
        return { error: extractErrorMessage(err, 'Could not save password hints.') };
      }
    },
    [session?.user],
  );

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
        getPasswordHints,
        getMyPasswordHints,
        savePasswordHints,
        signOut,
        refreshProfile,
        updateProfile,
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
