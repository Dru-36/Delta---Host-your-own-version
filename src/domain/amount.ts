/** Parses a typed amount; empty or invalid reads as null. */
export const parseAmount = (s: string) => {
  const n = Number(s.replace(',', '.'))
  return s.trim() === '' || Number.isNaN(n) ? null : n
}
