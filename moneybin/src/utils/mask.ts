/** Safe names for accounts: `satya@gmail.com` → `s***@gmail.com`; phones show only the last 2 digits. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0 || at === email.length - 1) {
    return '***';
  }
  return `${email[0]}***${email.slice(at)}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 2 ? `***${digits.slice(-2)}` : '***';
}

/** The signed-in account, masked: its email if it has one, else its phone. */
export function maskedAccount(u: {
  email?: string | null;
  phone?: string | null;
} | null): string | null {
  if (!u) {
    return null;
  }
  if (u.email) {
    return maskEmail(u.email);
  }
  if (u.phone) {
    return maskPhone(u.phone);
  }
  return null;
}
