import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { AppState } from "react-native";
import { api, auth, type Entitlement } from "./api";
import { resetPurchases } from "./purchases";

export type { Entitlement } from "./api";
interface Session {
  user: { id: string; name: string; email: string } | null;
  pending: boolean;
  error: boolean;
  entitlement: Entitlement | null;
  refreshEntitlement: () => Promise<Entitlement | null>;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}
const Context = createContext<Session | null>(null);
export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error("Missing SessionProvider");
  return session;
}
export function SessionProvider({ children }: PropsWithChildren) {
  const { data, isPending, error, refetch } = auth.useSession();
  const user = data?.user ?? null;
  const userId = user?.id;
  const [snapshot, setSnapshot] = useState<{
    userId: string;
    value: Entitlement;
  } | null>(null);
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const refreshSession = useCallback(async () => {
    await refetch();
  }, [refetch]);
  const refreshEntitlement = useCallback(async () => {
    if (!userId) return null;
    const id = ++generation.current;
    try {
      const value = await api.app.billing.getEntitlement();
      if (generation.current !== id) return null;
      setSnapshot({ userId, value });
      return value;
    } catch (err) {
      if (
        generation.current === id &&
        err instanceof Error &&
        "code" in err &&
        err.code === "UNAUTHORIZED"
      ) {
        setSnapshot(null);
        await auth.signOut();
      }
      throw err;
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const sync = () => {
      void refreshEntitlement().catch(() => undefined);
    };
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => {
      invalidate();
      subscription.remove();
      void resetPurchases().catch(() => undefined);
    };
  }, [userId, refreshEntitlement, invalidate]);
  async function signOut() {
    invalidate();
    setSnapshot(null);
    const result = await auth.signOut();
    if (result.error) throw new Error(result.error.message);
  }
  return (
    <Context.Provider
      value={{
        user,
        pending: isPending,
        error: !!error,
        entitlement:
          snapshot && snapshot.userId === userId ? snapshot.value : null,
        refreshEntitlement,
        refreshSession,
        signOut,
      }}
    >
      {children}
    </Context.Provider>
  );
}
