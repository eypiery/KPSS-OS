import { getSrItemsCore } from "../../../application/sr";
import { db } from "../../../db/client";

export async function GET() {
  return { items: typeof getSrItemsCore, hasDb: Boolean(db) };
}
