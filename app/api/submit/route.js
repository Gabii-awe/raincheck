import relay from "../../../lib/relay.cjs";
import { handle, body } from "../handler.js";

export const dynamic = "force-dynamic";

// Forwards a transaction from /api/buy or /api/claim once the wallet has signed it.
export async function POST(req) {
  const { tx } = await body(req);
  return handle(() => relay.submit(tx));
}
