export type SendEmail = (to: string, subject: string, text: string) => Promise<void>;

/** Sends through Resend, or returns null if it isn't set up. */
export function openEmail(env = process.env): SendEmail | null {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env;
  if (!key || !from) return null;
  return async (to, subject, text) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Resend refused an email: ${response.status}`);
  };
}
