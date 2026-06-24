import { useEffect, useState, useCallback, createContext, useContext, ReactNode, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

export interface Income {
  id: string;
  user_id: string;
  amount: number;
  source: string;
  description: string | null;
  occurred_at: string;
  created_at: string;
}
export interface Expense {
  id: string;
  user_id: string;
  amount: number;
  category: string;
  description: string | null;
  occurred_at: string;
  created_at: string;
}
export interface Budget {
  id: string;
  user_id: string;
  category: string | null;
  amount: number;
  period_start: string;
}

interface FinanceCtx {
  incomes: Income[];
  expenses: Expense[];
  budgets: Budget[];
  totalIncome: number;
  totalExpense: number;
  balance: number;
  loading: boolean;
  refresh: () => Promise<void>;
}

const Ctx = createContext<FinanceCtx | null>(null);

export const FinanceProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const fetchWithTimeout = (p: Promise<any>, ms = 7000) =>
      Promise.race([
        p.then((res) => ({ ok: true, res })),
        new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: new Error("timeout") }), ms)),
      ]);

    try {
      const [iRes, eRes, bRes] = await Promise.all([
        fetchWithTimeout(supabase.from("incomes").select("*").order("occurred_at", { ascending: false })),
        fetchWithTimeout(supabase.from("expenses").select("*").order("occurred_at", { ascending: false })),
        fetchWithTimeout(supabase.from("budgets").select("*").order("period_start", { ascending: false })),
      ]);

      if (iRes.ok && iRes.res && iRes.res.data) {
        setIncomes(iRes.res.data.map((r: any) => ({ ...r, amount: Number(r.amount) })));
      } else {
        // don't overwrite existing state on failure; log for debugging
        // eslint-disable-next-line no-console
        console.warn("incomes fetch failed or timed out", iRes.error ?? iRes.res?.error);
      }

      if (eRes.ok && eRes.res && eRes.res.data) {
        setExpenses(eRes.res.data.map((r: any) => ({ ...r, amount: Number(r.amount) })));
      } else {
        // eslint-disable-next-line no-console
        console.warn("expenses fetch failed or timed out", eRes.error ?? eRes.res?.error);
      }

      if (bRes.ok && bRes.res && bRes.res.data) {
        setBudgets(bRes.res.data.map((r: any) => ({ ...r, amount: Number(r.amount) })));
      } else {
        // eslint-disable-next-line no-console
        console.warn("budgets fetch failed or timed out", bRes.error ?? bRes.res?.error);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("refresh error", err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    let canceled = false;
    // fail-safe: if refresh doesn't finish in time, stop showing global loading
    const failSafe = setTimeout(() => {
      if (!canceled) {
        // eslint-disable-next-line no-console
        console.warn("Finance refresh taking too long — clearing loading state.");
        setLoading(false);
      }
    }, 8000);

    refresh().finally(() => {
      canceled = true;
      clearTimeout(failSafe);
    });

    const ch = supabase
      .channel(`finance-rt-${user.id}`, {
        config: { private: true },
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "incomes", filter: `user_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses", filter: `user_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "budgets", filter: `user_id=eq.${user.id}` }, refresh)
      .subscribe();
    return () => {
      canceled = true;
      clearTimeout(failSafe);
      supabase.removeChannel(ch);
    };
  }, [user, refresh]);

  const value = useMemo(() => {
    const totalIncome = incomes.reduce((s, r) => s + r.amount, 0);
    const totalExpense = expenses.reduce((s, r) => s + r.amount, 0);
    return {
      incomes,
      expenses,
      budgets,
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
      loading,
      refresh,
    };
  }, [incomes, expenses, budgets, loading, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

const EMPTY: FinanceCtx = {
  incomes: [],
  expenses: [],
  budgets: [],
  totalIncome: 0,
  totalExpense: 0,
  balance: 0,
  loading: true,
  refresh: async () => {},
};

export const useFinance = () => useContext(Ctx) ?? EMPTY;