const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", times: "×", hellip: "…",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", frasl: "⁄",
  frac12: "½", frac13: "⅓", frac23: "⅔", frac14: "¼", frac34: "¾", frac18: "⅛", frac38: "⅜", frac58: "⅝", frac78: "⅞",
  agrave: "à", aacute: "á", acirc: "â", auml: "ä", ccedil: "ç", egrave: "è", eacute: "é", ecirc: "ê",
  iacute: "í", icirc: "î", ntilde: "ñ", oacute: "ó", ocirc: "ô", ouml: "ö", uacute: "ú", ucirc: "û", uuml: "ü",
};

function decodeEntities(text: string) {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}\d{0,2}));/gi, (whole, decimal, hex, name) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** Removes HTML and returns the lines of text that are left. */
export function plainLines(html: string): string[] {
  // Sites often encode text twice ("&amp;#39;"), so decode again after removing tags.
  const text = decodeEntities(
    decodeEntities(html)
      .replace(/<(?:br|\/p|\/li|\/div|\/h\d)\b[^<>]*>/gi, "\n")
      .replace(/<[a-z/!][^<>]*>/gi, ""),
  );
  return text.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function plainText(html: string) {
  return plainLines(html).join(" ");
}
