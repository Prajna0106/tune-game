const EMAIL = /^[^\s@]+@[^\s@]+$/;

/** Address for privacy and rights complaints, from VITE_CONTACT_EMAIL. null when it is missing or not an address. */
export function contactEmail(value: unknown = import.meta.env.VITE_CONTACT_EMAIL): string | null {
  const email = typeof value === 'string' ? value.trim() : '';
  return EMAIL.test(email) ? email : null;
}
