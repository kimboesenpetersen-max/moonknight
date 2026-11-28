# MOONKNIGHT – Spildesign (v0.1)

> Arbejdstitel. "Moon Knight" er et Marvel-varemærke, så spillet skal have et andet navn før det udgives. Forslag nederst.

## 1. Kernen i én sætning
Op til 4 riddere på samme sofa kappes om at nå Månehjertet først. Undervejs plyndrer de huler, køber udstyr og slår hinanden ihjel i korte, tunge og meget blodige sværdkampe.

## 2. Søjler (alt skal tjene disse)
1. **Sofa-kaos.** Lokal multiplayer på én skærm med gamepads. Venner skal råbe ad hinanden.
2. **Brutale kampe.** Hvert hug har vægt. Lemmer kan ryge af, og blodet flyder. Døden er reel.
3. **Risiko mod belønning.** Tør du gå ind i hulen med halvt liv for skatten, eller går du sikkert tilbage til byen?
4. **Low-poly med stemning.** Kantede figurer, flade farver, mørkt lys, tåge og en stor måne på himlen.

## 3. Spilløkke
```
Kort (på tur) → Begivenhed (monster / skat / by / anden spiller) → Kamp (realtid) → Belønning → Kort ...
                                       Hver 4. runde: BLODMÅNE → Månehjertet kan tages
```

### 3.1 Kortet (turbaseret)
- Verden: **Askeriget**, et dødt kongerige delt i regioner: Grenskov, Sortmosen, Knogleklipperne, Ruinmarken og Den Blege Dal med Måne-alteret.
- Kortet er et net af felter i 3D. Kameraet svæver over det og følger den spiller, der har tur.
- Hver tur slår du et terningslag med bevægelsespoint og vælger en rute.
- Feltyper:
  - **Hule/ruin**: monsterkamp og skat bagefter. Bliver tom, når den er plyndret.
  - **By**: smed (våben/rustning), krambod (potions, fakler), kro (hel/genoplive), træner (XP → stats).
  - **Vejkro/helligdom**: lille bonus eller tilfældig begivenhed.
  - **Vildmark**: chance for vandrende monstre.
- Hver ridder starter i sin egen borg i et hjørne af kortet.

### 3.2 Blodmånen og Månehjertet
- Månen skifter fase for hver runde. Hver 4. runde er det **Blodmåne**.
- Kun under Blodmåne åbner Måne-alteret. Den, der står der, møder **Den Blege Vogter** (boss).
- Vinder du, får du Månehjertet og skal bære det hjem til din borg. Alle andre ved nu, hvor du er.
- Første ridder, der får Månehjertet hjem, vinder spillet.

### 3.3 Kampe (realtid)
- Kampen foregår i en lille 3D-arena, der ser ud som feltet, hvor den startede (skov, mose, ruin).
- 1 mod 1 eller 1 mod en lille gruppe monstre. Spiller mod spiller, når to riddere lander på samme felt.
- Handlinger:
  - Højt hug, mellemhug, lavt hug, stik
  - Blok (holdes), parér (blok med præcis timing → modstanderen vakler)
  - Undvig/rul, spark (bryder blok)
  - Specialangreb fra våbenet
- **Udholdenhed**: alle handlinger koster. En træt ridder er langsom og nem at ramme.
- **Skade på kropsdele**: hoved, torso, arme, ben. Et afhugget ben betyder, at man kravler. En afhugget arm betyder intet skjold eller våben. Halshugning er instant død.
- Spillere, der ikke er med i kampen, kan **satse guld** på udfaldet. Så har de noget at lave og nogen at heppe på.

### 3.4 Død
- Dør din ridder, er han død. Udstyr og guld bliver liggende på feltet, og alle kan samle det op.
- Du starter forfra med en ny, svag ridder i din borg. Hårdt, men du er med igen.

### 3.5 Progression
- **Guld**: til udstyr i byerne.
- **XP**: til træneren → styrke, udholdenhed, liv og smidighed.
- **Udstyr**: våbentyper med forskellig rytme (sværd, økse, morgenstjerne, spyd, tohåndssværd) og rustning (læder, ringbrynje, plade). Tungere giver mere beskyttelse, men gør dig langsommere.
- **Magiske genstande**: sjældne fund i huler, fx ring der hæler, amulet mod gift, forbandet sværd.

## 4. Ridderne
Fire riddere med hver sin farve. De har små forskelle, men kan alle blive alt.

| Ridder | Farve | Startfordel |
|---|---|---|
| Ravnen | Sort/rød | Ekstra skade |
| Ulven | Grå/blå | Ekstra udholdenhed |
| Tyren | Brun/guld | Ekstra liv |
| Slangen | Grøn/ben | Hurtigere angreb |

Manglende spillere styres af computeren, så der altid er 4 riddere på kortet.

## 5. Monstre (eget bestiarium)
- **Gravgnavere**: hurtige, svage ådselsædere i flok. Ruinmarken.
- **Mosetrolde**: langsomme og tunge, slår hårdt. Sortmosen.
- **Ravnemænd**: fuglehoveder med spyd, undviger meget. Grenskov.
- **Knoglehunde**: skeletulve, angriber i par. Knogleklipperne.
- **Hornede**: gedebukkeriddere i rustning, fjendtlige riddere for viderekomne.
- **Stenvogtere**: langsomme golemer, næsten umulige at stoppe, men åbne bagfra.
- **Den Blege Vogter**: boss ved Måne-alteret. Kæmpe, flere faser.

## 6. Styring
- **Gamepad er førsteprioritet** (Xbox/PlayStation via browserens Gamepad API). Op til 4 controllere.
- Tastatur: 2 spillere kan dele ét tastatur (WASD-siden og pil/numpad-siden).
- Spillere kan mikse frit, fx 3 controllere og 1 tastatur.

Gamepad-forslag til kamp:
| Knap | Handling |
|---|---|
| Venstre stick | Bevæg |
| X / □ | Hug (retning fra højre stick: op = højt, midt = mellem, ned = lavt) |
| Y / △ | Stik |
| RB / R1 (hold) | Blok/parér |
| A / ✕ | Undvig/rul |
| B / ○ | Spark |
| LT / L2 | Specialangreb |

## 7. Tone og stil
- Mørkt, voldsomt og galgenhumor. Ikke mildere end originalen, gerne værre.
- Blod laves som low-poly partikler, der bliver liggende på jorden. Afhuggede lemmer er fysiske objekter.
- Farver: dæmpede jordtoner, kold blå nat og rød måne. Ridderne har stærke signalfarver, så de er nemme at se.
- Lyd: syntetiseret i kode. Tunge metalslag, knas, vind og dyb, ildevarslende musik.

## 8. Teknik
- **Three.js + TypeScript + Vite** som et browserspil.
- **Alle modeller laves i kode** af simple former (low-poly, flat shading). Ingen eksterne assets.
- Figurer er "dukker" af led (hoved, torso, arme, ben, våben), der animeres i kode. Så kan lemmer også ryge af.
- Lyd og musik via Web Audio (syntese).
- Gamepad API til controllere.
- Tests: Vitest (logik) + Playwright (spillet starter, screenshots).
- Deploy: GitHub Actions → GitHub Pages, så hver version kan spilles via et link.

Mappestruktur (planlagt):
```
src/
  core/      spil-loop, input (gamepad+tastatur), lyd, gem/indlæs
  world/     kortet, regioner, felter, ture, månefaser
  combat/    arena, ridder-dukker, våben, skade, AI
  models/    low-poly modeller bygget i kode
  ui/        menuer, HUD, butikker
  data/      våben, rustning, monstre, loot (rene tabeller)
```

## 9. Milepæle
Hver milepæl ender med noget spilbart på et link.

1. **Fundament**: projekt, deploy, en ridder går rundt i en low-poly verden, gamepad + tastatur.
2. **Kamp**: arena 1 mod 1, hug, blok, udholdenhed, kropsskade, blod og død. To spillere kan duellere.
3. **Kortet**: turbaseret kort for 1-4 spillere, felter, bevægelse, månefaser.
4. **Indhold**: monstre, huler, skatte, byer, butikker og XP.
5. **Slutspil**: Blodmåne, Den Blege Vogter, Månehjertet og sejr. AI-riddere.
6. **Finish**: lyd, musik, menuer, balance og effekter.

## 10. Navneforslag (afløser "Moonknight")
- **Blodmåne**
- **Månehjertet**
- **Askeriget**
- **Knights of the Red Moon**
