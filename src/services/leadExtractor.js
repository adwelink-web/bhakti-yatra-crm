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
  const nameMatch = userTexts.match(/(?:mera naam|my name|naam hai|name is)\s+([A-Za-z\u0900-\u097F\s]{2,30})/i);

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
