import { env } from "../config/env.js";

/**
 * SMS gateway adapter. In development (OTP_DEV_MODE=true) the message is only
 * printed to the console. To go live, implement the provider call below
 * (MSG91 flow API shown) and set SMS_API_KEY / SMS_TEMPLATE_ID in .env.
 */
export async function sendSms(phone: string, message: string): Promise<void> {
  if (env.otpDevMode) {
    console.log(`[sms:dev] to +91${phone}: ${message}`);
    return;
  }
  if (!env.sms.apiKey) throw new Error("SMS_API_KEY is not configured");

  const res = await fetch("https://control.msg91.com/api/v5/flow/", {
    method: "POST",
    headers: { authkey: env.sms.apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      template_id: env.sms.templateId,
      sender: env.sms.senderId,
      short_url: "0",
      recipients: [{ mobiles: `91${phone}`, message }],
    }),
  });
  if (!res.ok) throw new Error(`SMS provider error ${res.status}`);
}
