# Moonknight – projektnoter til Claude

Lokal multiplayer (1-4 spillere, gamepad først) 2D-browserspil (kampe fra siden, tegnet i kode). Åndeligt remake af genren fra Moonstone (1991), men med 100 % eget indhold: navne, figurer, verden og grafik må ikke kopieres.

- Fuldt design: `docs/DESIGN.md` (læs kun den sektion, opgaven handler om)
- Teknik: TypeScript + Vite + Canvas 2D (ingen 3D-motor), Vitest, Playwright, deploy til GitHub Pages
- Kampe ses fra siden i 2D som originalen, med dybde (gå op/ned), ridderen vender altid mod modstanderen. Altid 1 mod 1; flere spillere står i kø. Ingen skjolde, tohåndssværd. Styring som originalen: ÉN knap (Shift / X) + retning = 8 kampbevægelser (↖ kniv, ↑ hug oppefra, ↗ opad stik, ← bagudstik, → sving, ↙ blok/parade, ↓ undvig, ↘ udfald). Blok tager skulder og ned; hug oppefra skal undviges (Kims ønsker).
- Spil: https://kimboesenpetersen-max.github.io/moonknight/ (udgives automatisk fra standardgrenen `claude/festive-curie-axdaxb`)
- Alle modeller og al lyd laves i kode. Ingen eksterne assets.
- Tone: mørk og brutal. Ikke mildere end originalen.
- Al kommunikation med Kim foregår på dansk.

## Kims målsætninger (retningslinjer for alt)
1. **Et spil man spiller med vennerne.** Ikke et solospil. Et kort eventyr, der kan spilles et par gange på en aften. En håndfuld strategier, hvor rækkefølgen og heldet med loot giver følelsen af et helt nyt eventyr hver gang. Startområdet ændrer chancer og risici. Åndelig efterfølger til Moonstone (1991) i nyt tøj, med samme fornemmelse. Ikke Baldur's Gate eller Total War.
2. **Dystert, men sjovt.** Det skal se smooth ud og være værd at spille igen og igen. Høj kvalitet, men for alle: intuitivt, så nye spillere hurtigt kan være med sammen med erfarne venner. Ingen gatekeeping. Målet er fælles morskab.
3. **Inspiration:** originalen og fan-remaket Moonstone AGA (Amiga). Gode nye idéer derfra må gerne tages med, men alt indhold skal være vores eget. Video om hvad originalen gjorde, og hvorfor den ramte: https://www.youtube.com/watch?v=SMYxYaaAwdQ
4. **Kim involveres mindst muligt.** Spørg aldrig, når du er i tvivl. Tag beslutningen, fortæl hvad du gjorde, og lad Kim tage stilling bagefter. Jo længere Claude kommer alene, jo bedre.
5. **Alt testes 3 gange, før det præsenteres.**
6. **Storskærm og nem opstart.** Skal køre på så mange store skærme som muligt (pc på tv, Steam Deck og lignende). Ét klik: åbn linket, tryk fuld skærm, sæt controllere i, spil. Ingen installation og ingen login.
7. **Individuelle eventyr med samme ånd som D&D.** Man skal kunne vende sin skæbne efter hver kamp. Hver kamp er et gamble. Byg så meget som muligt, før Kim skal godkende.

## Status
- [x] Design v0.2 + målsætninger + stemningsprøve (docs/demo/stemning.html)
- [x] Milepæl 1: Fundament (op til 4 riddere går rundt i arena, gamepad + 2x tastatur, tune-panel F2, deploy-workflow)
- [x] Milepæl 2: Kamp-laboratoriet, nu i 2D (hug/stik i 3 højder, blok, parade+modstød, udholdenhed, lemmer, blod, Den Sorte, kø). Venter på Kims fornemmelse.
- [x] Milepæl 3: Kortet (ét malet landskab som originalen, hele riget på skærmen; fri bevægelse med rejsemåler, terræn gør turen kortere; steder man går ind i; overfald; kamp fra kortet med livet med; død = guld på jorden; månefaser/Blodmåne; titelmenu)
- [x] Milepæl 4: Indhold (byer med smed/kro/kræmmer/våbenmester/tempel, erfaring, udstyr, huler med uhyreflokke og skattekister, 7 skatte, lejr-menu, kampplads efter region)
- [x] Milepæl 5: Slutspil, første version (Blodmåne, Den Blege Vogter, Månehjertet, sejr). Mangler: AI-riddere på kortet
- [ ] Milepæl 6: Finish

## Kode
- `npm run check` = build + Vitest + Playwright. Alle tal i `src/data/tuning.ts` (tune-panel F2).
- Kortet: `src/world/mapgen.ts` (landskab i celler, steder, veje, floder) og `src/world/adventure.ts` (fri gang, rejsemåler, steder, overfald, død); tegnes i `src/render/map2d.ts`. Ingen felter/terning (Kims ønske).
- Udstyr/byer: `src/data/items.ts`; uhyrer: `src/data/monsters.ts` (tegnes i `src/render/monsters2d.ts`); kampbaggrunde: `src/render/stage.ts` (THEMES).
- Kampregler er ren logik i `src/combat/fighter.ts` (testes uden grafik); tegning i `src/render/`; `?poser` viser alle stillinger.
- Playwright-tests bruger falske controllere (`navigator.getGamepads` mockes) og `window.__moonknight.snapshot()`.

## Arbejdsregler
- Kampens følelse er det vigtigste i hele spillet. Alle kamptal samles ét sted og kan justeres i tune-panelet.
- Claude har frie hænder: tag selv beslutninger, ret selv fejl uden at spørge. Fortæl bagefter kort hvad, hvorfor og hvilken løsning.
- Spørg kun Kim om noget, der handler om følelse, smag eller spildesign.
- Hold denne fil kort og opdatér "Status" efter hver milepæl.
- Test selv i browser (Playwright + screenshot) før noget kaldes færdigt.
