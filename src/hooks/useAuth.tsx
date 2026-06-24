import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Session, User } from "@supabase/supabase-js";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  profile: { username?: string | null; display_name?: string | null } | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({ user: null, session: null, profile: null, loading: true, signOut: async () => {} });

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ username?: string | null; display_name?: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ch: any = null;
    const fetchProfile = async (uid?: string | null) => {
      if (!uid) {
        setProfile(null);
        return;
      }
      const { data } = await supabase.from("profiles").select("username,display_name").eq("id", uid).maybeSingle();
      setProfile(data ?? null);
    };

    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      console.debug("onAuthStateChange", _e, s);
      setSession(s);
      setUser(s?.user ?? null);
      fetchProfile(s?.user?.id ?? null);
      // subscribe to profile changes for this user
      if (s?.user) {
        // If a previous channel exists, remove it before creating a new one to avoid "add callbacks after subscribe" errors
        if (ch) {
          try {
            supabase.removeChannel(ch);
          } catch (e) {
            console.warn("removeChannel failed", e);
          }
          ch = null;
        }
        try {
          ch = supabase
            .channel(`profile-rt-${s.user.id}`, { config: { private: true } })
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "profiles", filter: `id=eq.${s.user.id}` },
              () => fetchProfile(s.user?.id),
            )
            .subscribe();
        } catch (err) {
          console.warn("failed to subscribe to profile channel", err);
        }
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      // Ensure user is set from session if subscription hasn't fired yet
      if (data.session?.user) setUser((prev) => prev ?? data.session!.user);
      fetchProfile(data.session?.user?.id ?? null);
      if (data.session?.user) {
        // remove existing channel if present
        if (ch) {
          try {
            supabase.removeChannel(ch);
          } catch (e) {
            console.warn("removeChannel failed", e);
          }
          ch = null;
        }
        try {
          ch = supabase
            .channel(`profile-rt-${data.session.user.id}`, { config: { private: true } })
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "profiles", filter: `id=eq.${data.session.user.id}` },
              () => fetchProfile(data.session?.user?.id),
            )
            .subscribe();
        } catch (err) {
          console.warn("failed to subscribe to profile channel", err);
        }
      }
      setLoading(false);
    });

    return () => {
      sub.subscription.unsubscribe();
      if (ch) supabase.removeChannel(ch);
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setUser(null);
    setSession(null);
  };

  return <Ctx.Provider value={{ user, session, profile, loading, signOut }}>{children}</Ctx.Provider>;
};

export const useAuth = () => useContext(Ctx);