import relay from "../../../lib/relay.cjs";
import { handle, body } from "../handler.js";

export const dynamic = "force-dynamic";

// 100 test dollars to a wallet that has less than 50. The keeper pays.
export async function POST(req) {
  const { owner } = await body(req);
  return handle(() => relay.faucet(owner));
}
