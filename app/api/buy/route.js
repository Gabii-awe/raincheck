import relay from "../../../lib/relay.cjs";
import { handle, body } from "../handler.js";

export const dynamic = "force-dynamic";

// Builds a buy-cover transaction, fee paid by the keeper, for the wallet to sign.
export async function POST(req) {
  const { owner, market, amount } = await body(req);
  return handle(() => relay.buildBuy({ owner, market, amount }));
}
