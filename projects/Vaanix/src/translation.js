// Produce a fast local English rendering of fields already captured by the parser.
// This does not translate arbitrary speech or send transcript text to a service.
export function toEnglishFieldSummary(fields) {
  if (!fields) return "";
  const parts = [];
  if (fields.centreOpen !== null && fields.centreOpen !== undefined) {
    parts.push(`Centre ${fields.centreOpen ? "was open" : "was closed"}`);
  }
  if (fields.attendance !== null && fields.attendance !== undefined) parts.push(`${fields.attendance} children attended`);
  if (fields.mealServed !== null && fields.mealServed !== undefined) {
    parts.push(fields.mealServed ? "Hot meal was served" : "Hot meal was not served");
  }
  if (fields.thrCount !== null && fields.thrCount !== undefined) parts.push(`${fields.thrCount} women received THR`);
  if (fields.activity) parts.push(`Activity: ${fields.activity}`);
  for (const entry of fields.growthEntries || []) {
    const details = [entry.weightKg != null ? `weight ${entry.weightKg} kg` : "", entry.heightCm != null ? `height ${entry.heightCm} cm` : ""].filter(Boolean);
    parts.push([entry.name, ...details].filter(Boolean).join(" "));
  }
  return parts.join(" · ");
}
