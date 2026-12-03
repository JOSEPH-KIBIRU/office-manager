import { getLcmsAccess } from "@/lib/lcmsAccess";
import LcmsWorkspace from "@/components/lcms/LcmsWorkspace";

export default async function LcmsPage() {
  const access = await getLcmsAccess();
  if (!access) return null;
  return <LcmsWorkspace modules={access.modules} />;
}
