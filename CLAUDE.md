# Moonknight – projektnoter til Claude

Lokal multiplayer (1-4 spillere, gamepad først) low-poly 3D-browserspil. Åndeligt remake af genren fra Moonstone (1991), men med 100 % eget indhold: navne, figurer, verden og grafik må ikke kopieres.

- Fuldt design: `docs/DESIGN.md` (læs kun den sektion, opgaven handler om)
- Teknik: Three.js + TypeScript + Vite, Vitest, Playwright, deploy til GitHub Pages
- Alle modeller og al lyd laves i kode. Ingen eksterne assets.
- Tone: mørk og brutal. Ikke mildere end originalen.
- Al kommunikation med Kim foregår på dansk.

## Status
- [x] Design v0.1 skrevet
- [ ] Milepæl 1: Fundament (næste)
- [ ] Milepæl 2: Kamp
- [ ] Milepæl 3: Kortet
- [ ] Milepæl 4: Indhold
- [ ] Milepæl 5: Slutspil
- [ ] Milepæl 6: Finish

## Arbejdsregler
- Kampens følelse er det vigtigste i hele spillet. Alle kamptal samles ét sted og kan justeres i tune-panelet.
- Claude har frie hænder: tag selv beslutninger, ret selv fejl uden at spørge. Fortæl bagefter kort hvad, hvorfor og hvilken løsning.
- Spørg kun Kim om noget, der handler om følelse, smag eller spildesign.
- Hold denne fil kort og opdatér "Status" efter hver milepæl.
- Test selv i browser (Playwright + screenshot) før noget kaldes færdigt.
