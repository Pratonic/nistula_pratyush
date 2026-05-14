export const nowIso = (): string => new Date().toISOString();

export const isValidIso = (s: string): boolean => {
  if (typeof s !== "string") return false;
  const d = new Date(s);
  return !isNaN(d.getTime()) && /\d{4}-\d{2}-\d{2}T/.test(s);
};
