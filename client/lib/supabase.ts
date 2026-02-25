import { createClient } from '@supabase/supabase-js';

const getSupabaseConfig = () => {
  try {
    const storedUrl = localStorage.getItem('SUPABASE_URL');
    const storedKey = localStorage.getItem('SUPABASE_ANON_KEY');

    return {
      url: storedUrl || import.meta.env.VITE_SUPABASE_URL || '',
      key: storedKey || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
    };
  } catch {
    return {
      url: import.meta.env.VITE_SUPABASE_URL || '',
      key: import.meta.env.VITE_SUPABASE_ANON_KEY || ''
    };
  }
};

const { url: supabaseUrl, key: supabaseAnonKey } = getSupabaseConfig();

export const isSupabaseConfigured = !!supabaseUrl && !!supabaseAnonKey;

if (!isSupabaseConfigured) {
  console.warn('Supabase configuration is missing. Authentication and shared features will be unavailable or limited to local storage. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.');
}

// Use placeholders if not configured to avoid crashing the app at boot
export const supabase = createClient(
  supabaseUrl || 'https://placeholder-project.supabase.co',
  supabaseAnonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy-anon-key'
);

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          username: string;
          password: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          username: string;
          password: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          username?: string;
          password?: string;
          updated_at?: string;
        };
      };
      liked_properties: {
        Row: {
          id: string;
          user_id: string;
          property_data: Record<string, any>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          property_data: Record<string, any>;
          created_at?: string;
        };
        Update: {
          property_data?: Record<string, any>;
        };
      };
      disliked_properties: {
        Row: {
          id: string;
          user_id: string;
          property_data: Record<string, any>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          property_data: Record<string, any>;
          created_at?: string;
        };
        Update: {
          property_data?: Record<string, any>;
        };
      };
      invites: {
        Row: {
          id: string;
          to_user_id: string;
          from_user_id: string;
          from_username: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          to_user_id: string;
          from_user_id: string;
          from_username: string;
          created_at?: string;
        };
      };
      roommates: {
        Row: {
          id: string;
          user_a_id: string;
          user_b_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_a_id: string;
          user_b_id: string;
          created_at?: string;
        };
      };
      matches: {
        Row: {
          id: string;
          user_a_id: string;
          user_b_id: string;
          property_data: Record<string, any>;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_a_id: string;
          user_b_id: string;
          property_data: Record<string, any>;
          created_at?: string;
        };
      };
    };
  };
};
