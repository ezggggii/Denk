/** YYYY-AA-GG → GG.AA.YYYY (kullanıcıya gösterilen metinlerde Türkiye biçimi). Biçim tutmazsa olduğu gibi döner. */
export const gunAyYil = (t: string) => (/^\d{4}-\d{2}-\d{2}/.test(t) ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : t);
/**
 * Bir anın Türkiye takvim günü (YYYY-AA-GG). Türkiye 2016'dan beri sabit UTC+3: gece 00:00-03:00 arasında UTC günü
 * bir gün geride kalır; "bugün", "ileri tarih" ve belge günleri bununla hesaplanır.
 */
export const turkiyeGunu = (an: Date) => new Date(an.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
