import { NextRequest } from "next/server";
import { handle, ok, fail } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { cronAuthorized } from "@/lib/cronAuth";
import { sendEmail, escapeHtml } from "@/lib/notify";

type Reminder = {
  orgId: string;
  orgName: string;
  entityType: string;
  entityId: string;
  kind: string;
  title: string;
  date: string;
  dedupeKey: string;
  recipients: Array<{ id: string; name: string; email: string; phone: string | null }>;
};

async function run(req: NextRequest) {
  return handle(async () => {
    if (!cronAuthorized(req)) return fail(401, "Unauthorized");
    let rows: Reminder[] = [];
    try {
      rows = (await cx().query(api.lcms.dueReminders, {
        secret: secret(),
        now: Date.now(),
      })) as Reminder[];
    } catch (e) {
      return mapConvexError(e);
    }

    let sent = 0;
    let skipped = 0;
    for (const row of rows) {
      if (!row.recipients.length) {
        skipped += 1;
        continue;
      }
      const subject = `Compliance reminder: ${row.title}`;
      const html = `<p>Hello,</p><p>This is a compliance reminder for <strong>${escapeHtml(
        row.orgName
      )}</strong>:</p><p><strong>${escapeHtml(row.title)}</strong><br/>Due: ${escapeHtml(
        row.date
      )}</p><p>Open the Legal &amp; Compliance workspace to review it.</p>`;
      let delivered = false;
      for (const recipient of row.recipients) {
        try {
          if (await sendEmail(recipient.email, subject, html)) delivered = true;
        } catch {
          /* keep trying other recipients */
        }
      }
      try {
        await cx().mutation(api.lcms.markReminderSent, {
          secret: secret(),
          orgId: row.orgId as never,
          entityType: row.entityType,
          entityId: row.entityId,
          kind: row.kind,
          channel: "email",
          recipient: "admins",
          dedupeKey: row.dedupeKey,
          status: delivered ? "sent" : "failed",
          error: delivered ? undefined : "No email was delivered",
        });
      } catch {
        /* the next run will retry */
      }
      if (delivered) sent += 1;
      else skipped += 1;
    }

    return ok({ candidates: rows.length, sent, skipped });
  });
}

export async function GET(req: NextRequest) {
  return run(req);
}

export async function POST(req: NextRequest) {
  return run(req);
}
