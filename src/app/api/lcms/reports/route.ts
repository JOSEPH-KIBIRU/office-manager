import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { queryBand, queryDate, queryEnum, queryNumber, queryString } from "@/lib/lcmsQuery";

const REPORTS = ["obligations", "licences", "policies", "actions", "evidence", "findings", "audits"] as const;

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-reports");
    const params = new URL(req.url).searchParams;
    const report = queryEnum(params, "report", REPORTS);
    if (!report) throw new HttpError(400, "Choose a report");
    const from = queryDate(params, "from");
    const to = queryDate(params, "to");
    const departmentId = queryString(params, "departmentId", 128);
    const ownerPersonId = queryString(params, "ownerPersonId", 128);
    const status = queryString(params, "status", 40);
    const band = queryBand(params);
    const search = queryString(params, "search", 120);
    const limit = queryNumber(params, "limit", 1, 5000);
    try {
      const data = await cx().query(api.lcmsReports.register, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        report,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(departmentId ? { departmentId: departmentId as never } : {}),
        ...(ownerPersonId ? { ownerPersonId: ownerPersonId as never } : {}),
        ...(status ? { status } : {}),
        ...(band ? { band } : {}),
        ...(search ? { search } : {}),
        ...(limit ? { limit } : {}),
      } as never);
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
