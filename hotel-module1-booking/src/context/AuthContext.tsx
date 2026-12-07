import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export interface Profile {
  id: string
  full_name: string | null
  phone: string | null
  role: string | null
}

export interface SignUpParams {
  email: string
  password: string
  fullName: string
  phone?: string
}

export interface SignUpResult {
  error: string | null
  profileError: string | null
  guestError: string | null
}

export interface SignInResult {
  error: string | null
}

export interface AuthContextValue {
  user: User | null
  session: Session | null
  profile: Profile | null
  guestId: string | null
  loading: boolean
  signUp: (params: SignUpParams) => Promise<SignUpResult>
  signIn: (email: string, password: string) => Promise<SignInResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function loadProfileAndGuest(userId: string): Promise<{
  profile: Profile | null
  guestId: string | null
  profileError: string | null
  guestError: string | null
}> {
  const { data: profileData, error: profileErr } = await supabase
    .from('profiles')
    .select('id, full_name, phone, role')
    .eq('id', userId)
    .single()

  if (profileErr) {
    return {
      profile: null,
      guestId: null,
      profileError: profileErr.message,
      guestError: null,
    }
  }

  const profile = profileData as Profile

  const { data: guestData, error: guestErr } = await supabase
    .from('guests')
    .select('id')
    .eq('profile_id', userId)
    .single()

  return {
    profile,
    guestId: guestData?.id ?? null,
    profileError: null,
    guestError: guestErr ? guestErr.message : null,
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [guestId, setGuestId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const refreshProfile = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setProfile(null)
      setGuestId(null)
      return
    }
    const result = await loadProfileAndGuest(currentUser.id)
    setProfile(result.profile)
    setGuestId(result.guestId)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const currentSession = data.session
      setSession(currentSession)
      setUser(currentSession?.user ?? null)
      await refreshProfile(currentSession?.user ?? null)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, currentSession) => {
        setSession(currentSession)
        setUser(currentSession?.user ?? null)
        await refreshProfile(currentSession?.user ?? null)
        setLoading(false)
      }
    )

    return () => {
      subscription.unsubscribe()
    }
  }, [refreshProfile])

  const signUp = useCallback(async ({
    email,
    password,
    fullName,
    phone,
  }: SignUpParams): Promise<SignUpResult> => {
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          ...(phone ? { phone } : {}),
        },
      },
    })

    if (authError) {
      return { error: authError.message, profileError: null, guestError: null }
    }

    // Wait briefly (1500ms) to give the DB trigger time to create profile & guest rows
    await new Promise((res) => setTimeout(res, 1500))

    const signedUpUser = data.user || (await supabase.auth.getSession()).data.session?.user

    if (!signedUpUser) {
      // If email confirmation is required, session might not be established yet
      return { error: null, profileError: null, guestError: null }
    }

    const result = await loadProfileAndGuest(signedUpUser.id)
    setProfile(result.profile)
    setGuestId(result.guestId)

    return {
      error: null,
      profileError: result.profileError,
      guestError: result.guestError,
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      return { error: error.message }
    }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
    setSession(null)
    setProfile(null)
    setGuestId(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        guestId,
        loading,
        signUp,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return ctx
}
