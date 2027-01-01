/** Creator codes named in the text, in order: Creator 12, C012, #12, "creators 12 and 15". */
export function codes(text: string): string[] {
  const out: string[] = []
  const add = (n: string) => {
    const c = `C${n.padStart(3, '0')}`
    if (!out.includes(c)) out.push(c)
  }
  const list = /\b(?:creators?|c)\s*(?:no\.?|number|_|-|#)?\s*0*(\d{1,3})\b((?:\s*(?:,|and|aur|&)\s*(?:creator\s*)?#?0*\d{1,3}\b(?!\s*(?:k|l|lakhs?|lacs?|videos?|%|\.\d|,\d)))*)|#\s*0*(\d{1,3})\b/gi
  for (const m of text.matchAll(list)) {
    add((m[1] ?? m[3])!)
    for (const x of (m[2] ?? '').matchAll(/\d{1,3}/g)) add(x[0].replace(/^0+/, '') || '0')
  }
  return out
}

/** C012 on screen reads as Creator 12. */
export const say = (code: string) => `Creator ${Number(code.slice(1))}`
