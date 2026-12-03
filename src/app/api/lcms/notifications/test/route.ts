import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rateLimit";
import { escapeHtml, sendEmail, sendSMS } from "@/lib/notify";
import { validateTestChannels } from "@/lib/lcmsNotificationInput";

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-settings");
    if (
      !rateLimit({
        key: `lcms-notify-test:org:${session.orgId}:user:${session.id}`,
        limit: 5,
        windowMs: 10 * 60_000,
      })
    ) {
      throw new HttpError(429, "Too many test notifications. Please wait and try again.");
    }
    const body = await readJson<Record<string, unknown>>(req).catch(() => ({}));
    const channels = validateTestChannels(body);
    try {
      const contact = (await cx().mutation(api.lcmsNotifications.testNotification, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      })) as { email: string; phone: string | null; name: string };

      let emailSent = false;
      let smsSent = false;
      if (channels.includes("email") && contact.email) {
        emailSent = await sendEmail(
          contact.email,
          "LCMS notification test",
          `<p>Hello ${escapeHtml(contact.name)},</p><p>Your LCMS notification settings are working.</p><p>This is a test message from the Legal &amp; Compliance workspace.</p>`
        );
      }
      if (channels.includes("sms") && contact.phone) {
        smsSent = await sendSMS(
          contact.phone,
          "LCMS test: your compliance notification settings are working."
        );
      }
      await recordAudit(session, {
        action: "lcms.notification_test",
        module: "lcms",
        summary: "Sent LCMS notification test",
        metadata: { emailSent, smsSent },
      });
      return ok({ inApp: true, emailSent, smsSent });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
