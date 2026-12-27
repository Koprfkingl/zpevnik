# Zpěvník

Offline zpěvník s texty a akordy pro telefon i počítač: https://koprfkingl.github.io/zpevnik/

- Autoscroll, který se učí tempo každé písničky a počká na předehru a sólo.
- Písničky z PDF (třeba export z Ultimate Guitar), z textu nebo přes Sdílet v Androidu.
- Transpozice, kapo, české značení H/B, hmaty, playlisty, noční režim.
- Funguje bez internetu.

**V tomhle repozitáři je jen prázdná appka.** Písničky si každý nahraje sám a zůstávají jen v jeho zařízení. Nikam se neposílají. Texty písniček ani zálohy sem nepatří.

## Vývoj

Bez sestavování, stačí libovolný statický server. Po každé změně souborů spusť `node tools/verze.mjs`, aby si telefony stáhly novou verzi, a `node --test` pro kontrolu.

Použité knihovny: [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0) a písmo [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (OFL 1.1).
