export const CONTACT_NUMBER_BLOCKED = "CHAT_CONTACT_NUMBER_BLOCKED";
export const CONTACT_NUMBER_WARNING =
  "برای حمایت از متخصص‌ها و پیگیری نوبت، ارسال شماره تماس در گفتگو مجاز نیست. لطفاً شماره رو حذف کن و دوباره بفرست.";

const digitWords = new Map([
  ["صفر", "0"], ["یک", "1"], ["دو", "2"], ["سه", "3"], ["چهار", "4"],
  ["پنج", "5"], ["شش", "6"], ["شیش", "6"], ["هفت", "7"], ["هشت", "8"], ["نه", "9"],
  ["zero", "0"], ["one", "1"], ["two", "2"], ["three", "3"], ["four", "4"],
  ["five", "5"], ["six", "6"], ["seven", "7"], ["eight", "8"], ["nine", "9"],
]);

const groupedWords = new Map([
  ...["ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده"]
    .map((word, index) => [word, index + 10] as const),
  ...["بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود"]
    .map((word, index) => [word, (index + 2) * 10] as const),
  ...["صد", "دویست", "سیصد", "چهارصد", "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"]
    .map((word, index) => [word, (index + 1) * 100] as const),
]);

const groupWords = [...groupedWords.keys()].join("|");
const singleWords = [...digitWords.keys()].filter((word) => /^\p{Script=Arabic}+$/u.test(word)).join("|");
const groupedNumber = new RegExp(
  `(?<!\\p{L})(?:${groupWords})(?:\\s+و\\s+(?:${groupWords}|${singleWords}))*(?!\\p{L})`,
  "gu",
);

function normalize(text: string): string {
  return text
    .replace(/(?:%[a-f0-9]{2})+/gi, (escaped) => {
      try {
        return decodeURIComponent(escaped);
      } catch {
        return escaped;
      }
    })
    .normalize("NFKC")
    .replace(/[\p{Cf}\p{M}]/gu, "")
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/ي/g, "ی")
    .replace(groupedNumber, (phrase) => String(phrase.split(/\s+و\s+/).reduce(
      (sum, word) => sum + (groupedWords.get(word) ?? Number(digitWords.get(word))),
      0,
    )))
    .replace(/\+\s+(?=\d)/g, "+")
    .replace(/(?<!\p{L})\p{L}+(?!\p{L})/gu, (word) => digitWords.get(word.toLowerCase()) ?? word);
}

function isPhoneNumber(number: string): boolean {
  return /^(?:0[1-9]\d{9}|9\d{9}|(?:\+|00)?98[1-9]\d{9}|(?:\+|00)[1-9]\d{7,14})$/.test(number);
}

export function containsContactNumber(text: string): boolean {
  const normalized = normalize(text).replace(
    /(?<![\d+])\d{1,3}(?:[٬،,]\d{3})+(?=\s*(?:تومان|تومن|ریال))/gu,
    "",
  );
  if (/(?:tel:|wa\.me\/|(?:api\.)?whatsapp\.com\/send\?[^\s]*?phone=)\+?\d(?:[\s()._-]*\d){6,14}(?!\d)/i.test(normalized)) {
    return true;
  }

  for (const [run] of normalized.matchAll(/\+?\d(?:[\s()._\-–—،,·]*\d)*/g)) {
    const groups = run.match(/\+?\d+/g) ?? [];
    for (let start = 0; start < groups.length; start += 1) {
      let candidate = "";
      for (let end = start; end < groups.length; end += 1) {
        candidate += groups[end];
        if (candidate.length > 17) break;
        if (isPhoneNumber(candidate)) return true;
      }
    }
  }
  return false;
}

/** Only combine messages that consist entirely of a short numeric fragment. */
export function contactNumberFragment(text: string): string | null {
  const normalized = normalize(text).trim();
  if (!/^\+?[\d\s()._\-–—،,·]+$/.test(normalized)) return null;
  const fragment = normalized.replace(/[^+\d]/g, "");
  return /^\+?\d{1,15}$/.test(fragment) ? fragment : null;
}
