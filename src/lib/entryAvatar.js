const AVATAR_HUES = [262, 230, 199, 168, 142, 38, 14, 340, 290];

export function getAvatarHue(text) {
  const value = String(text || "");
  let hash = 0;
  for (const char of value) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  }
  return AVATAR_HUES[hash % AVATAR_HUES.length];
}

export function getInitials(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join("").toUpperCase();
  return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
}

export function getTypeLabel(type, t) {
  if (type === "income") return t?.typeIncome || "Income";
  if (type === "investment") return t?.typeInvestment || "Investment";
  return t?.typeFee || "Expense";
}
