import { requireUser } from "../../modules/auth/session";
import { resolveStoreId } from "../../modules/store/store-context";
import { maxStockUpdateBodySchema } from "../../modules/inventory/inventory.schemas";
import { readBodyWithSchema } from "../../utils/validate";
import { tx } from "../../db/db";
import { updateMaxStock } from "../../modules/inventory/inventory.repo";
import { requireAdmin } from "../../utils/rbac";

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  requireAdmin(user);
  const storeId = resolveStoreId(event, user);
  const body = await readBodyWithSchema(event, maxStockUpdateBodySchema);

  await tx((client) => updateMaxStock(client, storeId, body.items, body.mode));

  return { ok: true };
});
