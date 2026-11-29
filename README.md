# Moonknight

Lokal multiplayer for 1-4 riddere på én skærm, i browseren, controller først. Kampene ses fra siden i 2D som i originalen, på en kampplads med dybde.
Design: [`docs/DESIGN.md`](docs/DESIGN.md).

## Spil det

**https://kimboesenpetersen-max.github.io/moonknight/**

Åbn linket, tryk **Fuld skærm**, og tryk på en knap for at træde ind. Vælg så **Eventyr** eller **Kamp-laboratoriet** i menuen.

**Eventyret:** et nyt kort over Askeriget hver gang, med seks regioner og en borg i hvert hjørne. Ingen terning: hver tur har man 6 bevægelsespoint. Åbent land koster 1, skov, sump og vadesteder 2, og bjerge 3. Vælg et felt med retning, og gå med kampknappen (enhver controller kan styre den, der har tur). Bliver man stående, hviler man. Huler og vildmark giver kamp og guld, byer heler for guld, helligdomme er et gamble, og lander man på en anden ridder, kæmper man på liv og død. Livet følger med mellem kampene. Dør man, ligger guldet tilbage, og man vågner i sin borg. Månen skifter hver runde, og hver 4. runde er det Blodmåne. Esc (to gange) går tilbage til titlen.

**Kamp-laboratoriet:** Alene møder du **Den Sorte** (computer-ridder). Er I flere, er det altid én mod én: vinderen bliver på banen, og taberen går bag i køen. Ridderen vender altid mod modstanderen; går man væk, træder man baglæns.

Styringen er som i originalen: **én knap**. Uden den går man; med den inde afgør **retningen** kampbevægelsen (set fra ridderen, der vender mod højre):

| | | |
|---|---|---|
| ↖ Kast kniv | ↑ Hug oppefra | ↗ Opadgående stik |
| ← Bagudstik | ⚔ Knappen alene: sving | → Sving |
| ↙ Blok / parade | ↓ Undvig | ↘ Udfald |

| | Controller | Tastatur venstre | Tastatur højre |
|---|---|---|---|
| Træd ind | A | Mellemrum | Enter |
| Gå (også op/ned i dybden) | Venstre stick / d-pad | WASD | Piletaster |
| Kampknappen (hold) | X | Venstre Shift | Højre Shift |
| Forlad | Back | ½ | Backspace |

**Kampen i korte træk**
- Ingen skjolde: man forsvarer sig med tohåndssværdet. Blokken tager alt fra skulderen og ned (sving, udfald, stik og knive).
- **Slag oppefra (højt hug) kan ikke blokeres.** Dem skal man undvige. Blokerer man et højt hug, står man åben og tager ekstra skade (“ÅBEN!”).
- Man rammer kun, når man står nogenlunde på linje (samme dybde).
- **Parade:** blokér lige før hugget lander. Angriberen vakler, og dit næste angreb bliver et lynhurtigt **modstød** med stor skade.
- Alt koster **udholdenhed**. Løber den tør, er du udmattet: langsom, og din blok kan brydes.
- **Kroppen:** hoved, arme og ben kan hugges af. Mister du et ben eller sværdarmen, er du nedlagt og forbløder, hvis ingen giver dig nådesstødet. Halshugning er død med det samme.
- **Knive:** tre pr. runde. De flyver i en lige linje i samme dybde og kan blokeres eller undviges.
- **Undvigelse:** et hurtigt spring ud mod skærmen. Et øjeblik kan man ikke rammes, men det koster udholdenhed.
- Ridderne har hver sin fordel: Ravnen gør mere skade, Ulven har mere udholdenhed, Tyren mere liv og Slangen hurtigere angreb.

- **F2** åbner tune-panelet: *alle* tal for kampen (tider, skade, parade-vindue, udholdenhed, computerens evner, kamera og følelse) kan justeres med skydere, mens man spiller. *Gem* husker dem i browseren, og *Kopiér tal* giver dem videre.
- **M** slår lyd til og fra. Dobbeltklik på billedet skifter fuld skærm.
- Vises en controller ikke? Tryk på en knap på den. Browsere viser først controllere, når der er trykket.
- `?poser` efter adressen viser ridderen i alle kampstillinger, og `?poser&big` viser alle fem riddere i stort format (til udvikling).

## Udvikling

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest: kampregler, computer-ridder, runder, input, bevægelse, tuning
npm run e2e        # Playwright: spillet i en rigtig browser, med falske controllere
npm run check      # alt ovenstående
```

Struktur:

```
src/
  core/      input (gamepad+tastatur), lyd, kamera, hvem-styrer-hvem
  combat/    kampregler (fighter), computer-ridder (ai), runder og kø (match)
  render/    2D-tegning: ridder-skelet (knight2d), kampplads (stage), blod og lemmer (effects2d)
  ui/        HUD, svævende tekster og tune-panel
  data/      riddere, taster, alle justerbare tal
```

Ingen eksterne assets og ingen 3D-motor: al grafik tegnes med Canvas 2D, og al lyd syntetiseres i kode.

## Udgivelse

`.github/workflows/deploy.yml` bygger og tester ved hvert push. Fra standardgrenen udgives spillet til
GitHub Pages.
