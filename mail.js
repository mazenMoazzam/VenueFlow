const nodemailer = require("nodemailer");

const NOT_CONFIGURED = "Guest added. Email sending is not set up yet, so copy their RSVP link.";
const SEND_FAILED = "Guest added, but the invitation email could not be sent. Copy their RSVP link instead.";

function mailSettings() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  return {
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user, pass },
    from: process.env.MAIL_FROM || user
  };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatWhen(startsAt, endsAt) {
  if (!startsAt) return "";
  const start = new Date(startsAt);
  const dateOptions = { weekday: "long", month: "long", day: "numeric", year: "numeric" };
  const timeOptions = { hour: "numeric", minute: "2-digit" };
  const startLabel = `${start.toLocaleDateString("en-US", dateOptions)} at ${start.toLocaleTimeString("en-US", timeOptions)}`;
  if (!endsAt) return startLabel;

  const end = new Date(endsAt);
  const endTime = end.toLocaleTimeString("en-US", timeOptions);
  if (start.toDateString() === end.toDateString()) return `${startLabel}–${endTime}`;
  return `${startLabel} to ${end.toLocaleDateString("en-US", dateOptions)} at ${endTime}`;
}

async function sendInvitationEmail({ to, guestName, inviterName, event, rsvpUrl }) {
  const settings = mailSettings();
  if (!settings) return { sent: false, message: NOT_CONFIGURED };

  const whenLabel = formatWhen(event.starts_at, event.ends_at);
  const greeting = guestName ? `Hi ${guestName},` : "Hi,";
  const lines = [
    greeting,
    "",
    `${inviterName} invited you to ${event.name}.`,
    whenLabel ? `When: ${whenLabel}` : null,
    event.location ? `Where: ${event.location}` : null,
    "",
    `RSVP here: ${rsvpUrl}`
  ].filter((line) => line !== null);

  const details = [
    whenLabel ? `<p><strong>When:</strong> ${escapeHtml(whenLabel)}</p>` : "",
    event.location ? `<p><strong>Where:</strong> ${escapeHtml(event.location)}</p>` : ""
  ].join("");

  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth: settings.auth
  });

  try {
    await transporter.sendMail({
      from: settings.from,
      to,
      subject: `You're invited to ${event.name}`,
      text: lines.join("\n"),
      html: `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(inviterName)} invited you to <strong>${escapeHtml(event.name)}</strong>.</p>${details}<p><a href="${escapeHtml(rsvpUrl)}">RSVP</a></p>`
    });
    return { sent: true, message: `Invitation email sent to ${to}.` };
  } catch (error) {
    console.error("Failed to send invitation email", error);
    return { sent: false, message: SEND_FAILED };
  }
}

module.exports = { sendInvitationEmail };
