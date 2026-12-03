import { NextRequest } from "next/server";
import { handle, ok, fail } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { cronAuthorized } from "@/lib/cronAuth";
import { sendEmail, sendSMS, escapeHtml } from "@/lib/notify";
import { siteUrl } from "@/lib/siteUrl";

export const maxDuration = 60;

type QueueRow = {
  _id: string;
  orgId: string;
  ruleName: string;
  entityType: string;
  entityTitle: string;
  dueDate: string;
  level: "reminder" | "escalation";
  channel: "email" | "sms" | "in_app";
  recipientUserId: string | null;
  recipientName: string;
  recipientEmail: string | null;
  recipientPhone: string | null;
};

function linkFor(entityType: string) {
  if (entityType === "licence") return "/lcms?tab=licences";
  if (entityType === "policy") return "/lcms?tab=policies";
  if (entityType === "obligation") return "/lcms?tab=risks";
  return "/lcms?tab=audits";
}

async function run(req: NextRequest) {
  return handle(async () => {
    if (!cronAuthorized(req)) return fail(401, "Unauthorized");
    const now = Date.now();
    try {
      const built = (await cx().mutation(api.lcmsNotifications.buildQueue, {
        secret: secret(),
        now,
      })) as { created: number };

      let claimed = 0;
      let sent = 0;
      let failed = 0;
      let skipped = 0;

      for (let batch = 0; batch < 3; batch += 1) {
        const rows = (await cx().mutation(api.lcmsNotifications.claimDeliveries, {
          secret: secret(),
          now,
          limit: 50,
        })) as QueueRow[];
        if (rows.length === 0) break;
        claimed += rows.length;

        for (const row of rows) {
          if (row.channel === "in_app") {
            if (!row.recipientUserId) {
              await cx().mutation(api.lcmsNotifications.markDelivery, {
                secret: secret(),
                orgId: row.orgId as never,
                queueId: row._id as never,
                status: "skipped",
                error: "No linked user account for in-app notification",
                now,
              });
              skipped += 1;
              continue;
            }
            try {
              await cx().mutation(api.lcmsNotifications.deliverInApp, {
                secret: secret(),
                orgId: row.orgId as never,
                queueId: row._id as never,
                userId: row.recipientUserId as never,
                now,
              });
              sent += 1;
            } catch (e) {
              await cx().mutation(api.lcmsNotifications.markDelivery, {
                secret: secret(),
                orgId: row.orgId as never,
                queueId: row._id as never,
                status: "failed",
                error: e instanceof Error ? e.message : "In-app delivery failed",
                now,
              });
              failed += 1;
            }
            continue;
          }

          let delivered = false;
          let error: string | undefined;
          if (row.channel === "email") {
            if (!row.recipientEmail) {
              await cx().mutation(api.lcmsNotifications.markDelivery, {
                secret: secret(),
                orgId: row.orgId as never,
                queueId: row._id as never,
                status: "skipped",
                error: "Recipient has no email address",
                now,
              });
              skipped += 1;
              continue;
            }
            const label = row.level === "escalation" ? "Escalated compliance deadline" : "Compliance reminder";
            const subject = `${label}: ${row.entityTitle}`;
            const html = `<p>Hello ${escapeHtml(row.recipientName)},</p>
              <p><strong>${escapeHtml(row.entityTitle)}</strong> is due on <strong>${escapeHtml(row.dueDate)}</strong>.</p>
              <p>${escapeHtml(row.ruleName)}</p>
              <p><a href="${escapeHtml(siteUrl() + linkFor(row.entityType))}">Open the Legal &amp; Compliance workspace</a> to review it.</p>`;
            try {
              delivered = await sendEmail(row.recipientEmail, subject, html);
              if (!delivered) error = "Email provider did not accept the message";
            } catch (e) {
              error = e instanceof Error ? e.message : "Email delivery failed";
            }
          } else {
            if (!row.recipientPhone) {
              await cx().mutation(api.lcmsNotifications.markDelivery, {
                secret: secret(),
                orgId: row.orgId as never,
                queueId: row._id as never,
                status: "skipped",
                error: "Recipient has no phone number",
                now,
              });
              skipped += 1;
              continue;
            }
            const message = `${row.level === "escalation" ? "ESCALATED: " : ""}${row.entityTitle} is due ${row.dueDate}. Review in Office Manager LCMS.`;
            try {
              delivered = await sendSMS(row.recipientPhone, message);
              if (!delivered) error = "SMS provider did not accept the message";
            } catch (e) {
              error = e instanceof Error ? e.message : "SMS delivery failed";
            }
          }

          try {
            await cx().mutation(api.lcmsNotifications.markDelivery, {
              secret: secret(),
              orgId: row.orgId as never,
              queueId: row._id as never,
              status: delivered ? "sent" : "failed",
              error,
              now,
            });
            if (delivered) sent += 1;
            else failed += 1;
          } catch {
            failed += 1;
          }
        }
        if (rows.length < 50) break;
      }

      return ok({ created: built.created, claimed, sent, failed, skipped });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function GET(req: NextRequest) {
  return run(req);
}

export async function POST(req: NextRequest) {
  return run(req);
}
