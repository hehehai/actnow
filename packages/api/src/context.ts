import { getActiveSession } from "@actnow/auth";
import { getRequestClientIp } from "@actnow/common/rate-limit";
import { createDb } from "@actnow/db";

export async function createContext({ req }: { req: Request }) {
  const { response: session } = await getActiveSession(req.headers);

  return {
    session,
    db: createDb(),
    headers: req.headers,
    clientIp: getRequestClientIp(req),
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
