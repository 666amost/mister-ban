import { requireUser } from "../../modules/auth/session";
import { yearlyStoreQuerySchema } from "../../modules/reports/reports.schemas";
import { getYearlyStoreSummary } from "../../modules/reports/reports.service";
import { requireAdmin } from "../../utils/rbac";
import { getQueryWithSchema } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  requireAdmin(user);
  const { store_id, year } = getQueryWithSchema(event, yearlyStoreQuerySchema);
  return { months: await getYearlyStoreSummary(store_id, year) };
});
