import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { AuthUser, isAuthorizedRole } from '../types/auth';

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  isAuthorized: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Helper to fetch user's profile from real "profiles" table
  const fetchUserProfile = async (
    userId: string
  ): Promise<{ profile: { full_name: string; role: string } | null; error?: string }> => {
    if (!supabase) return { profile: null, error: 'Supabase client not configured' };
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        return { profile: null, error: error.message };
      }
      if (!data) {
        return { profile: null, error: 'No profile found in profiles table for this account.' };
      }
      return { profile: data };
    } catch (err: any) {
      return { profile: null, error: err?.message || 'Error fetching user profile' };
    }
  };

  // Initialize session on mount
  useEffect(() => {
    let mounted = true;

    async function initSession() {
      setIsLoading(true);

      if (isSupabaseConfigured && supabase) {
        try {
          const {
            data: { session },
            error,
          } = await supabase.auth.getSession();

          if (error) throw error;

          if (session?.user && mounted) {
            const { profile, error: profileErr } = await fetchUserProfile(session.user.id);

            if (profile && isAuthorizedRole(profile.role)) {
              setUser({
                id: session.user.id,
                email: session.user.email || '',
                name: profile.full_name || session.user.email?.split('@')[0] || 'Staff Member',
                role: profile.role.toLowerCase(),
              });
            } else {
              // Sign out if role is unauthorized or profile is missing
              if (profileErr) {
                console.warn('Profile lookup failed:', profileErr);
              }
              await supabase.auth.signOut();
              setUser(null);
            }
          } else if (mounted) {
            setUser(null);
          }
        } catch (err) {
          console.warn('Supabase auth session error:', err);
          if (mounted) setUser(null);
        }
      }

      if (mounted) {
        setIsLoading(false);
      }
    }

    initSession();

    if (isSupabaseConfigured && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_OUT') {
          setUser(null);
        } else if (session?.user) {
          const { profile } = await fetchUserProfile(session.user.id);
          if (profile && isAuthorizedRole(profile.role)) {
            setUser({
              id: session.user.id,
              email: session.user.email || '',
              name: profile.full_name || session.user.email?.split('@')[0] || 'Staff Member',
              role: profile.role.toLowerCase(),
            });
          } else {
            await supabase?.auth.signOut();
            setUser(null);
          }
        }
      });

      return () => {
        mounted = false;
        subscription.unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, []);

  // Real Supabase Authentication with profiles lookup & role enforcement
  const login = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    setIsLoading(true);

    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false);
      return { success: false, error: 'Supabase credentials are not configured.' };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setIsLoading(false);
        return { success: false, error: error.message };
      }

      if (!data.user) {
        setIsLoading(false);
        return { success: false, error: 'No user data returned from authentication.' };
      }

      // Read the user's row from the "profiles" table (id = auth user id) to get full_name and role
      const { profile, error: profileError } = await fetchUserProfile(data.user.id);

      if (profileError || !profile) {
        // Sign out immediately if profile does not exist
        await supabase.auth.signOut();
        setUser(null);
        setIsLoading(false);
        return {
          success: false,
          error:
            profileError ||
            'Access denied. No corresponding profile found in the "profiles" table for this account.',
        };
      }

      const role = (profile.role || '').toLowerCase();

      // Allow access only when role is employee or admin, otherwise sign out and show clear message
      if (!isAuthorizedRole(role)) {
        await supabase.auth.signOut();
        setUser(null);
        setIsLoading(false);
        return {
          success: false,
          error: `Access denied. Your account role is "${profile.role || 'unassigned'}". Only accounts with "employee" or "admin" roles are permitted to access HMS Module 4.`,
        };
      }

      const authUser: AuthUser = {
        id: data.user.id,
        email: data.user.email || email,
        name: profile.full_name || data.user.email?.split('@')[0] || 'Staff Member',
        role: role,
      };

      setUser(authUser);
      setIsLoading(false);
      return { success: true };
    } catch (err: any) {
      setIsLoading(false);
      return { success: false, error: err?.message || 'Authentication failed' };
    }
  };

  // Sign out calling supabase.auth.signOut()
  const logout = async (): Promise<void> => {
    setIsLoading(true);
    setUser(null);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('Error signing out from Supabase:', err);
      }
    }
    setIsLoading(false);
  };

  const isAuthorized = isAuthorizedRole(user?.role);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        isAuthorized,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
