import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";

export const ProtectedRoute = ({ children }: { children: JSX.Element }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [verifying, setVerifying] = useState(false);
  const [sessionPresent, setSessionPresent] = useState(false);

  useEffect(() => {
    let mounted = true;
    const verify = async () => {
      if (!loading && !user) {
        setVerifying(true);
        try {
          // timeout wrapper for getSession
          const getSess = () => supabase.auth.getSession();
          const timeout = (ms: number) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
          const { data } = (await Promise.race([getSess(), timeout(3000)])).catch(() => ({} as any));
          if (!mounted) return;
          if (data?.session) setSessionPresent(true);
        } catch (e) {
          // ignore
        } finally {
          if (mounted) setVerifying(false);
        }
      }
    };
    verify();
    return () => {
      mounted = false;
    };
  }, [loading, user]);

  if (loading || verifying) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-10 w-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }
  if (!user && !sessionPresent) return <Navigate to="/" replace state={{ from: location }} />;
  return children;
};