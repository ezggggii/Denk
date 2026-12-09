# e-Defter imza test verisi

- `1234567808-201804-YB-000000.xml`: GİB e-Defter Paketi'ndeki (edefter.gov.tr, 06.05.2026) gerçek imzalı örnek yevmiye beratı, değiştirilmeden. İmza doğrulayıcımızın ve kanonikleştirmemizin GİB'in kendi imzasını doğruladığını sınar.
- `test-muhur-anahtar.pem`, `test-muhur-sertifika.pem`: yalnız testler için `openssl req -x509` ile üretilmiş kendinden imzalı RSA 2048 anahtar. Gerçek mali mühür değildir, hiçbir yerde geçerli değildir.
