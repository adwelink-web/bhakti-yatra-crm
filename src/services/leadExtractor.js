/**
 * ============================================================================
 * YATRA SAATHI — FALLBACK LEAD EXTRACTOR (KEY-FREE REGEX HELPER)
 * Primary lead extraction runs inside askYatraPlanner's single-pass AI response;
 * this helper provides instant client-side phone/name fallback when offline.
 * ============================================================================
 */

export function extractLeadFallback(messages = []) {
  const userTexts = messages
    .filter((m) => m.type === "user")
    .map((m) => m.text)
    .join("\n");

  if (!userTexts.trim()) return null;

  const phoneMatch = userTexts.match(/\b([6-9]\d{9})\b/);
  const nameMatch = userTexts.match(
    /\b(?:my\s+name\s+is|mera\s+naam(?:\s+hai)?|naam\s+hai|this\s+is|i\s+am)\s+([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+){0,2}?)(?=\s*(?:[,.\n!?]|and\b|or\b|my\b|phone\b|whatsapp\b|number\b|mobile\b|calling\b|from\b|$))/i
  );

  if (phoneMatch || nameMatch) {
    return {
      name: nameMatch ? nameMatch[1].trim() : "",
      phone: phoneMatch ? phoneMatch[1] : "",
      destination: "",
      travellers: "",
      preferred_date: "",
      notes: "",
    };
  }

  return null;
}
