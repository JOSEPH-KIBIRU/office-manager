import { handle, ok } from "@/lib/api";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { lcmsAiEnabled, lcmsAiModel } from "@/lib/lcmsAi";

export async function GET() {
  return handle(async () => {
    await requireLcmsPermission("lcms");
    return ok({ enabled: lcmsAiEnabled(), model: lcmsAiModel() });
  });
}
