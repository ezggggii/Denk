// node:sqlite Node 22'de "deneysel" uyarısı basar; müşteri ekranına ya da Tauri günlüğüne gereksiz gürültü düşmesin.
// Yalnız bu uyarı susturulur, diğer uyarılar olduğu gibi kalır. motor.ts'te ilk içe aktarılan modül olmalı.
const asil = process.emitWarning.bind(process);
process.emitWarning = ((uyari: string | Error, ...kalan: unknown[]) => {
  const metin = typeof uyari === 'string' ? uyari : uyari.message;
  const tur = typeof kalan[0] === 'string' ? kalan[0] : (kalan[0] as { type?: string } | undefined)?.type ?? (uyari as Error).name;
  if (tur === 'ExperimentalWarning' && /SQLite/.test(metin)) return;
  return (asil as (...a: unknown[]) => void)(uyari, ...kalan);
}) as typeof process.emitWarning;
