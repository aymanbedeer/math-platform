import "server-only";
import nodemailer from "nodemailer";

/**
 * Sends email through any SMTP server. The free default is a Gmail account with an
 * "App password" (about 500 emails a day):
 *   SMTP_USER=your.address@gmail.com   SMTP_PASS=<16-letter app password>
 * Optional: SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465), MAIL_FROM_NAME.
 */
export function mailConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transport: nodemailer.Transporter | undefined;

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: (process.env.SMTP_USER || "").trim(), pass: (process.env.SMTP_PASS || "").replace(/\s+/g, "") },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

export async function sendMail(msg: { to: string; subject: string; text: string; html: string; fromName?: string }) {
  const name = (process.env.MAIL_FROM_NAME || msg.fromName || "").replace(/["\r\n]/g, "");
  const from = name ? `"${name}" <${(process.env.SMTP_USER || "").trim()}>` : (process.env.SMTP_USER || "").trim();
  await getTransport().sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
}
