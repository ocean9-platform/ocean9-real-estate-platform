import { env } from "../config/env.js";

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/**
 * Transactional email service adapter.
 * In development / test mode, emails are logged to the console.
 * In production, configured providers (e.g. Resend, AWS SES, SendGrid, SMTP) can be called.
 */
export async function sendEmail({ to, subject, html, text }: SendEmailOptions): Promise<void> {
  const normalizedTo = to.trim().toLowerCase();
  if (env.nodeEnv !== "production") {
    console.log(`[email:dev] To: ${normalizedTo} | Subject: "${subject}"`);
    return;
  }

  // Production provider hook (e.g. Resend / SES / SMTP)
  if (process.env.EMAIL_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.EMAIL_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM ?? "Ocean@9 <no-reply@ocean9.in>",
          to: [normalizedTo],
          subject,
          html,
          text: text ?? html.replace(/<[^>]*>?/gm, ""),
        }),
      });
      if (!res.ok) {
        console.error(`Email provider returned error ${res.status}`);
      }
    } catch (err) {
      console.error("Failed to send transactional email:", err);
    }
  } else {
    console.log(`[email:simulated] To: ${normalizedTo} | Subject: "${subject}"`);
  }
}

/** Sends a welcome email when a user registers or logs in via mobile OTP with email. */
export async function sendWelcomeEmail(to: string, name: string): Promise<void> {
  await sendEmail({
    to,
    subject: "Welcome to Ocean@9 Real Estate Platform",
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1f2328;">
        <h2 style="color: #0b2545;">Welcome to Ocean@9, ${name}!</h2>
        <p>Your mobile account has been successfully verified.</p>
        <p>With Ocean@9, you can browse 100% verified plots and homes, inspect mother deeds, and track deals securely.</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
        <p style="font-size: 12px; color: #57606a;">Ocean@9 Real Estate · Mysore</p>
      </div>
    `,
  });
}
