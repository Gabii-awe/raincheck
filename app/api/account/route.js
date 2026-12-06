import relay from "../../../lib/relay.cjs";
import { handle } from "../handler.js";

export const dynamic = "force-dynamic";

// tUSD balance and cover held, for one wallet.
export async function GET(req) {
  const owner = new URL(req.url).searchParams.get("owner");
  return handle(() => relay.account(owner));
}
