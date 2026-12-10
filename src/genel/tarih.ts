/** YYYY-AA-GG → GG.AA.YYYY (kullanıcıya gösterilen metinlerde Türkiye biçimi). Biçim tutmazsa olduğu gibi döner. */
export const gunAyYil = (t: string) => (/^\d{4}-\d{2}-\d{2}/.test(t) ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : t);
