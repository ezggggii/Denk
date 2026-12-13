# isbank.xlsx: İş Bankası benzeri Excel ekstresi (üstte bilgi satırları, tarih hücresi gerçek tarih, Borç/Alacak ayrı, sayı hücreleri).
import json, sys, datetime
from openpyxl import Workbook
h = json.load(open(sys.argv[1], encoding='utf-8'))
wb = Workbook(); ws = wb.active; ws.title = 'Hesap Hareketleri'
ws.append(['TÜRKİYE İŞ BANKASI A.Ş.'])
ws.append(['IBAN', 'TR680006400000000012345678'])
ws.append([])
ws.append(['Tarih', 'Açıklama', 'Borç', 'Alacak', 'Bakiye'])
for s in h:
    g, a, y = (int(x) for x in s['t'].split('.'))
    k = s['k'] / 100
    ws.append([datetime.date(y, a, g), s['a'], -k if k < 0 else None, k if k > 0 else None, s['b'] / 100])
    ws.cell(ws.max_row, 1).number_format = 'DD.MM.YYYY'
    for c in (3, 4, 5): ws.cell(ws.max_row, c).number_format = '#,##0.00'
ws.append([None, 'Toplam', None, None, None])
wb.save(sys.argv[2])
