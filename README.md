# Moonknight

Lokal multiplayer for 1-4 riddere på én skærm. Low-poly 3D i browseren, controller først.
Design: [`docs/DESIGN.md`](docs/DESIGN.md).

## Spil det

Åbn linket (GitHub Pages), tryk **Fuld skærm**, og tryk på en knap for at træde ind:

| Enhed | Træd ind | Gå | Garde (høj/mellem/lav) | Skjold | Forlad |
|---|---|---|---|---|---|
| Controller (Xbox/PlayStation) | A | Venstre stick / d-pad | Højre stick op/ned | RB eller RT | Back |
| Tastatur venstre | Mellemrum | WASD | R / F | Venstre Shift | ½ |
| Tastatur højre | Enter | Piletaster | PgUp / PgDn (eller numpad 8/2) | Højre Shift (eller numpad 1) | Backspace |

- **F2** åbner tune-panelet: alle tal for bevægelse og kamera kan justeres med skydere mens man spiller. *Gem* husker dem i browseren, *Kopiér tal* giver dem videre.
- **M** slår lyd til og fra. Dobbeltklik på billedet skifter fuld skærm.
- Vises en controller ikke? Tryk på en knap på den. Browsere viser først controllere, når der er trykket.

## Udvikling

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest: logik (input, bevægelse, kollisioner, tuning, arena, kamera)
npm run e2e        # Playwright: spillet i en rigtig browser, med falske controllere
npm run check      # alt ovenstående
```

Struktur:

```
src/
  core/      input (gamepad+tastatur), lyd, kamera, hvem-styrer-hvem
  combat/    arena, bevægelse og kollisioner, støv
  models/    low-poly ridder bygget i kode
  ui/        HUD og tune-panel
  data/      riddere, taster, alle justerbare tal
```

Ingen eksterne assets: alle modeller og al lyd laves i kode.

## Udgivelse

`.github/workflows/deploy.yml` bygger og tester ved hvert push. Fra standardgrenen udgives spillet til
GitHub Pages. Første gang skal Pages slås til: *Settings → Pages → Source: GitHub Actions*.
