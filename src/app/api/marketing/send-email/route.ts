import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";

export const maxDuration = 60;

import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { signUnsubscribeToken } from "@/lib/marketing-unsubscribe";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const SendEmailSchema = z.object({
  recipients: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().max(150),
        email: z.string().email(),
        childName: z.string().max(150).optional(),
        phone: z.string().max(40).optional(),
      })
    )
    .min(1, "Моля, изберете поне един получател с валиден имейл адрес.")
    .max(200, "Максимум 200 получатели наведнъж."),
  subject: z.string().trim().min(1, "Моля, въведете тема на имейла.").max(200),
  messageText: z
    .string()
    .trim()
    .min(1, "Моля, въведете текст на имейла.")
    .max(10000),
  templateTitle: z.string().max(150).optional(),
  siteId: z.enum(["bkgalabovo", "recoveryzone"]).default("bkgalabovo"),
  senderProfile: z.enum(["bkgalabovo", "recoveryzone"]).optional(),
  idempotencyKey: z.string().max(128).optional(),
  eventTitle: z.string().max(200).optional(),
  eventDate: z.string().max(50).optional(),
  eventTime: z.string().max(50).optional(),
});

export async function POST(request: Request) {
  try {
    const rate = await checkRateLimit(
      `marketing-email:${getClientIp(request)}`,
      10,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Твърде много заявки за изпращане. Опитайте след минута." },
        { status: 429 }
      );
    }

    const authHeader = request.headers.get("authorization");
    const token = authHeader?.split("Bearer ")[1];
    let adminUid = "admin";

    const json = await request.json();
    const parsed = SendEmailSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Невалидни данни за изпращане.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const decoded = await ensureAdminWithSite(token, parsed.data.siteId);
    adminUid = decoded.uid;

    const {
      recipients,
      subject,
      messageText,
      templateTitle,
      siteId,
      senderProfile,
    } = parsed.data;
    const isRecovery = (senderProfile || siteId) === "recoveryzone";

    const emailUser = process.env.EMAIL_USER;
    const emailPass = process.env.EMAIL_PASS;

    if (!emailUser || !emailPass) {
      return NextResponse.json(
        {
          error:
            "Имейл сървърът не е конфигуриран (липсват EMAIL_USER или EMAIL_PASS).",
        },
        { status: 500 }
      );
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      pool: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: { user: emailUser, pass: emailPass },
    });

    const senderName = isRecovery
      ? "Recovery Zone by ZM"
      : "Бадминтон Клуб Гълъбово";

    const brandColor = isRecovery ? "#10b981" : "#2563eb";
    const brandBg = isRecovery ? "#09090b" : "#f8fafc";
    const cardBg = isRecovery ? "#18181b" : "#ffffff";
    const textColor = isRecovery ? "#ffffff" : "#0f172a";
    const mutedColor = isRecovery ? "#a1a1aa" : "#64748b";
    const borderColor = isRecovery ? "#27272a" : "#e2e8f0";

    const adminDb = getAdminDb();
    const idempotencyKey = parsed.data.idempotencyKey?.trim();
    if (idempotencyKey) {
      const idemRef = adminDb
        .collection("email_campaigns_idempotency")
        .doc(`${siteId}__${idempotencyKey}`);
      const idemSnap = await idemRef.get();
      if (idemSnap.exists) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          message: "Тази имейл кампания вече е изпратена.",
        });
      }
      await idemRef.set({
        siteId,
        createdAt: new Date().toISOString(),
        adminUid,
      });
    }

    const now = new Date().toISOString();
    let sentCount = 0;
    let failedCount = 0;
    const batchLogs: Array<Record<string, unknown>> = [];

    const escapeHtml = (str: unknown): string => {
      if (str === null || str === undefined) return "";
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    };

    // Filter out recipients who have unsubscribed from marketing emails
    const unsubSnap = await adminDb
      .collection("marketing_unsubscribes")
      .where("siteId", "==", siteId)
      .limit(5000)
      .get();
    const unsubscribedEmails = new Set(
      unsubSnap.docs
        .map((d) =>
          String(d.data()?.email || "")
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    );
    const activeRecipients = recipients.filter(
      (r) => !unsubscribedEmails.has(r.email.trim().toLowerCase())
    );
    const skippedUnsubscribedCount =
      recipients.length - activeRecipients.length;

    const { getAppBaseUrl } = await import("@/lib/app-url");
    const appBaseUrl = getAppBaseUrl();
    const todayBg = new Date().toLocaleDateString("bg-BG", {
      timeZone: "Europe/Sofia",
    });
    const portalLink = isRecovery
      ? `${appBaseUrl}/recovery-zone`
      : `${appBaseUrl}/club`;
    const feedbackLink = isRecovery
      ? `${appBaseUrl}/recovery-zone/reviews`
      : `${appBaseUrl}/club/reviews`;
    const locationText = isRecovery
      ? "Спортна зала „Енергетик“ - Recovery Zone by ZM"
      : 'Спортна зала „Енергетик"';

    const CHUNK_SIZE = 10;
    const LOG_FLUSH_SIZE = 25;
    const historyColRef = adminDb.collection("marketing_history");

    const flushBatchLogs = async () => {
      if (batchLogs.length === 0) return;
      const toFlush = batchLogs.splice(0, batchLogs.length);
      const batch = adminDb.batch();
      for (const log of toFlush) {
        batch.set(historyColRef.doc(), log);
      }
      await batch.commit();
    };

    for (let i = 0; i < activeRecipients.length; i += CHUNK_SIZE) {
      const chunk = activeRecipients.slice(i, i + CHUNK_SIZE);
      for (const r of chunk) {
        try {
          const unsubToken = signUnsubscribeToken(r.email, siteId);
          const unsubscribeUrl = `${appBaseUrl}/api/marketing/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
          const personalizedMessage = messageText
            .replace(/{ИМЕ}/g, r.name)
            .replace(/{ДЕТЕ}/g, r.childName || r.name)
            .replace(
              /{СЪБИТИЕ}/g,
              parsed.data.eventTitle?.trim() ||
                subject.trim() ||
                "предстоящото събитие"
            )
            .replace(/{ДАТА}/g, parsed.data.eventDate?.trim() || todayBg)
            .replace(/{ЧАС}/g, parsed.data.eventTime?.trim() || "по график")
            .replace(/{ЛОКАЦИЯ}/g, locationText)
            .replace(/{ЛИНК_АНКЕТА}/g, feedbackLink)
            .replace(/{ЛИНК}/g, portalLink);

          const safeSubject = escapeHtml(subject).replace(/[\r\n]+/g, " ");
          const formattedBody = personalizedMessage
            .split("\n")
            .map(
              (line) => `<p style="margin: 0 0 12px 0;">${escapeHtml(line)}</p>`
            )
            .join("");

          const html = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; background-color: ${brandBg}; color: ${textColor}; padding: 32px 20px;">
            <div style="text-align: center; margin-bottom: 24px;">
              <h2 style="color: ${brandColor}; margin: 0; font-size: 24px; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 800;">
                ${isRecovery ? "🌿 RECOVERY ZONE BY ZM" : "🏸 БК ГЪЛЪБОВО"}
              </h2>
              <p style="color: ${mutedColor}; font-size: 13px; margin: 4px 0 0 0; letter-spacing: 0.5px;">
                ${isRecovery ? "Център за спортно възстановяване и релакс" : "Бадминтон Клуб Гълъбово"}
              </p>
            </div>

            <div style="background-color: ${cardBg}; padding: 28px; border-radius: 16px; border: 1px solid ${borderColor}; box-shadow: 0 4px 12px rgba(0,0,0,0.05); font-size: 15px; line-height: 1.6;">
              <div style="color: ${textColor};">
                ${formattedBody}
              </div>
            </div>

            <div style="text-align: center; margin-top: 24px; font-size: 12px; color: ${mutedColor}; line-height: 1.5;">
              <p style="margin: 0 0 4px 0;">
                ${isRecovery ? "Recovery Zone by ZM • Спортна зала „Енергетик“, гр. Гълъбово" : "Бадминтон Клуб Гълъбово • Спортна зала „Енергетик“"}
              </p>
              <p style="margin: 0 0 8px 0;">
                Телефон: 0899 829 923 • Имейл: ${emailUser}
              </p>
              <p style="margin: 0;">
                <a href="${unsubscribeUrl}" style="color: ${brandColor}; text-decoration: underline;">Отписване от бъдещи известия</a>
              </p>
            </div>
          </div>
        `;

          await transporter.sendMail({
            from: {
              name: senderName,
              address: emailUser,
            },
            replyTo: emailUser,
            to: r.email,
            subject: safeSubject,
            html,
            text: `${personalizedMessage}\n\n---\nОтписване от бъдещи известия: ${unsubscribeUrl}`,
            headers: {
              "List-Unsubscribe": `<${unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          });

          sentCount++;
          batchLogs.push({
            siteId,
            recipientId: r.id,
            recipientName: r.name,
            recipientEmail: r.email,
            recipientPhone: r.phone || null,
            channel: "email" as const,
            messageText: personalizedMessage,
            campaignTitle: subject,
            templateUsed: templateTitle || "Персонален имейл",
            status: "sent" as const,
            sentAt: now,
            sentBy: adminUid,
          });
        } catch (err) {
          const maskedEmail = r.email.replace(/(?<=.{2}).+(?=@)/, "***");
          console.error("Failed to send email to recipient:", maskedEmail, err);
          failedCount++;
          batchLogs.push({
            siteId,
            recipientId: r.id,
            recipientName: r.name,
            recipientEmail: r.email,
            recipientPhone: r.phone || null,
            channel: "email" as const,
            messageText: messageText,
            campaignTitle: subject,
            templateUsed: templateTitle || "Персонален имейл",
            status: "failed" as const,
            sentAt: now,
            sentBy: adminUid,
          });
        }

        if (batchLogs.length >= LOG_FLUSH_SIZE) {
          await flushBatchLogs();
        }
      }

      if (i + CHUNK_SIZE < activeRecipients.length) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }

    // Flush any remaining history logs to Firestore
    await flushBatchLogs();

    return NextResponse.json({
      success: true,
      sentCount,
      failedCount,
      skippedUnsubscribedCount,
      total: recipients.length,
      message: `Успешно изпратени: ${sentCount} от ${recipients.length} имейла.`,
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : "";
    if (
      errorMsg.includes("администраторски права") ||
      errorMsg.includes("Невалидна сесия") ||
      errorMsg.includes("Unauthorized")
    ) {
      return NextResponse.json(
        { error: errorMsg || "Unauthorized" },
        { status: 401 }
      );
    }
    console.error("[marketing-send-email] Error:", error);
    return NextResponse.json(
      { error: "Грешка при изпращането на имейли." },
      { status: 500 }
    );
  }
}
