const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const APP_CONFIG = {
  appName: (import.meta.env.VITE_APP_NAME ?? 'AXChat').trim() || 'AXChat',
  packageName: (import.meta.env.VITE_APP_PACKAGE ?? 'com.axchat.app').trim() || 'com.axchat.app',
  supabaseUrl,
  supabaseAnonKey,
  isSupabaseConfigured: Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      /^https?:\/\//.test(supabaseUrl) &&
      !supabaseUrl.includes('YOUR_PROJECT_REF') &&
      !supabaseAnonKey.includes('YOUR_SUPABASE_ANON'),
  ),
} as const;
