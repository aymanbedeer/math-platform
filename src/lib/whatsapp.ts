// Turns a typed phone number into wa.me form (international digits, no +).
// Numbers with + or 00 are kept. Local numbers starting with 0 are guessed:
// Egyptian mobiles (01x, 11 digits) get 20, everything else gets the UAE code 971.
export function whatsappNumber(phone: string) {
  const raw = phone.trim();
  const p = raw.replace(/[^\d]/g, "");
  if (raw.startsWith("+")) return p;
  if (p.startsWith("00")) return p.slice(2);
  if (/^01\d{9}$/.test(p)) return "20" + p.slice(1);
  if (p.startsWith("0")) return "971" + p.slice(1);
  if (/^5\d{8}$/.test(p)) return "971" + p;
  return p;
}

// With no phone, wa.me opens WhatsApp and lets you pick the contact.
export function whatsappLink(phone: string | null | undefined, text?: string) {
  const p = phone ? whatsappNumber(phone) : "";
  return `https://wa.me/${p}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
