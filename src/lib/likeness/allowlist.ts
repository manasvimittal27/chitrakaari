/** Admin allowlist from ADMIN_EMAILS (comma separated). Pure, so it is unit-tested. */
export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^@\s]+@[^@\s]+$/.test(s));
}

export function isAdmin(
  user: {
    email?: string | null;
    is_anonymous?: boolean;
    email_confirmed_at?: string | null;
  } | null,
  allow: readonly string[],
): boolean {
  if (!user || user.is_anonymous || !user.email || !user.email_confirmed_at) return false;
  return allow.includes(user.email.toLowerCase());
}
