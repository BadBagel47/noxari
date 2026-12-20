# F-079 steg 1 – så löser Stellarium himlen (cleanroom-beskrivning, 2026-12-06)

Underlag för användarens val av vad som ska byggas i steg 2. **Dokumentet innehåller ingen kod.** Det beskriver idéer, ordningsföljder, samband och storleksordningar med egna ord, så att en annan session kan bygga Noxaris egen lösning utan att läsa Stellariums källkod.

## Metod och spårbarhet

- **Läst:** Stellarium Web Engine, `github.com/Stellarium/stellarium-web-engine`, commit `e7ed3c8` (2026-12-01). Licens: AGPL-3.0 eller kommersiell licens. Klonad utanför Noxaris repo; inget från den har kopierats in.
- **Läst av:** sessionen som körde F-079 steg 1 (2026-12-06, Opus). Den sessionen ska **inte** bygga steg 2.
- **Steg 1c (2026-12-20):** avsnitt 3 fördjupat av en annan session som läste samma commit (`e7ed3c82f3deefc22fc9ad830c0b03f18cfb7c10`) och Krisciunas och Schaefer (1991); källor och märkning i avsnitt 3.1. Den sessionen bygger inte steg 2c.
- **Steg 2** körs i en ny session som bara läser detta dokument, Noxaris egen kod och de publicerade källorna nedan. Den sessionen öppnar inte Stellariums kod.
- **Publicerade källor** som Stellarium själv bygger på, och som steg 2 kan läsa direkt i stället för Stellarium:
  - A. J. Preetham, P. Shirley, B. Smits: *A Practical Analytic Model for Daylight*, SIGGRAPH 1999 (dagshimlens färg och ljusstyrka).
  - B. E. Schaefer: *To the Visual Limits*, Sky & Telescope maj 1998, s. 57–60 (himlens ljusstyrka från dag, skymning, måne och natt, med ett BASIC-program).
  - K. Krisciunas, B. E. Schaefer: *A model of the brightness of moonlight*, PASP 103 (1991) (månljuset, grunden för Schaefers modell).
  - Fotometriska grundsamband för magnitud, belysning och yt-ljusstyrka (t.ex. Wikipedias artiklar *Illuminance* och *Surface brightness*).
  - HiPS-standarden (IVOA, *HiPS – Hierarchical Progressive Survey*, 2017) för himmelsbildernas rutor.
- **Siffror** nedan är observationer av hur Stellarium är inställt, återgivna som storleksordningar. Steg 2 bör ställa in egna värden genom att jämföra skärmbilder, inte ta över konstanterna rakt av.
- **Förbehåll:** modellen som skrev detta kan ha sett Stellariums kod i sin träning. Uppdelningen i två sessioner gör egenskrivandet tydligt men inte vattentätt (se F-079 i BACKLOG.md).

## Grundidén i ett stycke

Noxari bestämmer i dag stjärnornas storlek, ljusstyrka och hur svaga stjärnor som visas med **handinställda tabeller per zoomnivå**. Stellarium gör i stället allt från **en fysisk kedja**: en stjärnas magnitud blir en ljusmängd, ljusmängden går genom ett *tänkt instrument* vars förstoring följer zoomen, sedan genom en *modell av ögats anpassning* till det ljusaste i bilden, och först därefter blir det en punktstorlek och en ljusstyrka på skärmen. Gränsen för vilka stjärnor som syns, när himmelsbilderna tonas in, hur Vintergatan bleknar i månsken och hur himlen ser ut i skymningen faller ut ur samma kedja. Därför hänger allt ihop när man zoomar eller när Månen kommer in i bilden.

---

## 1. Himmelsbilder (HiPS) som laddas utan att det märks

**Hur Stellarium gör**

1. **Rätt detaljnivå räknas fram, inte tabellstyrs.** Nivån väljs så att en bildpunkt i himmelsbilden ungefär motsvarar en bildpunkt på skärmen. Sambandet: antalet bildpunkter som en ruta på nivå *n* har längs en liten vinkel växer med 2ⁿ och rutans bredd (512 eller 256 punkter); antalet skärmpunkter längs samma vinkel följer projektionens skala och fönstrets höjd. Man löser ut *n* ur likheten och avrundar. Nivån begränsas uppåt både av vad källan har och av ett fast tak (9).
2. **Föräldern först, alltid.** En ruta begärs aldrig innan dess förälder (nivån under) finns. Det betyder att det alltid finns något grövre att visa, och att begäranden kommer i ordningen grovt → fint.
3. **Visa närmaste laddade förfader medan en ruta saknas.** Om en ruta inte är laddad ritas förälderns bild i stället, beskuren till rätt fjärdedel och uppskalad. Saknas föräldern går man vidare uppåt. Längst ner finns förhandsbilden för hela himlen. Resultatet är att bilden blir **gradvis skarpare** i stället för att vara tom eller hoppa.
4. **Fördröjning innan en fin ruta begärs.** En ruta över nivå 0 begärs först efter att den har efterfrågats ungefär 60 bildrutor i följd (cirka en sekund). Rutor som man bara sveper förbi hinner aldrig begäras. Det minskar antalet anrop kraftigt vid snabba panoreringar.
5. **Kom ihåg vad som inte finns.** Om en ruta svarar 404 markeras det på föräldern, så att den aldrig efterfrågas igen.
6. **Stort minne för rutor.** Ett gemensamt cacheminne på ungefär 256 MB för alla rutor, med kostnad per ruta. Det gör att man kan zooma ut och in igen utan omladdning.
7. **Avkodning utanför ritningen.** Bilder avkodas i en bakgrundstråd när det går, så att ritningen inte stannar.
8. **Ljusstyrkan följer ögat.** Hur starkt himmelsbilderna visas räknas fram från samma ögonmodell som stjärnorna (avsnitt 2): en fast referensljusstyrka för bildernas ljusaste partier, gånger instrumentets ljusinsamling, delat med förstoringen i kvadrat, genom tonmappningen. Dessutom: dämpning med ljusföroreningen (Bortle-skalan), och bilderna visas inte alls när den beräknade stjärngränsen är ljusare än ungefär magnitud 4, fullt först när den är svagare än ungefär 14 (linjärt däremellan).
9. **Övertoning mot Vintergatan efter synfält.** Fotografiska himmelsbilder tonas in när synfältet krymper från ungefär 20° till 10°, samtidigt som Vintergatans bild tonas ut över samma intervall (mjukt S-format steg).
10. **Finare rutnät nära polerna.** Rutorna förvrängs mest nära himmelspolerna, så där delas varje ruta i fler trianglar vid ritningen; annars få, för att spara tid.

**Hur Noxari gör i dag**

Förhandsbild för hela himlen (nivå 3) laddas först; sedan begärs rutor på önskad nivå direkt, högst tre samtidigt per spegel, med byte av spegel vid fel; bara grova rutor medan man zoomar; 32 rutor i GPU-minnet; bilderna tonas in från 3× till 6× zoom. Ingen kedja av mellannivåer och ingen fördröjning.

**Bedömning**

- **Punkt 2–3 (förälder först, visa närmaste förfader):** störst nytta för känslan att "man inte märker att den laddar". Medelstort arbete i `hipsTiles.ts` och HiPS-shadern (beskuren förälder = ändrade texturkoordinater). Låg risk.
- **Punkt 4 (fördröjning):** liten ändring, färre anrop och mindre risk för 429-svar från speglarna. Låg risk; kan behöva kortare fördröjning på telefon (testa 0,5–1 s).
- **Punkt 5–6:** små. Cachen bör hållas mindre än 256 MB på telefon; LRU över fler rutor i webbläsarens minne (inte GPU) räcker.
- **Punkt 1 och 8–9:** värda det om avsnitt 2 byggs (samma ögonmodell). Annars räcker Noxaris tabell.
- **Punkt 7 och 10:** låg prioritet (`createImageBitmap` finns redan som enklare väg; polerna är sällan i fokus).

---

## 2. Stjärnor som ser naturliga ut på alla zoomnivåer

**Hur Stellarium gör**

1. **Från magnitud till belysning.** Magnituden görs om till belysning (lux) med standardsambandet att 5 magnituder är en faktor 100. Det är vanlig fotometri.
2. **Ett tänkt instrument som följer zoomen.** Förstoringen är ögats synfält (60°) delat med det aktuella synfältet. Instrumentets öppning är ögats pupill (cirka 6,3 mm) gånger förstoringen. Ljusinsamlingen är (öppning / pupill)². Under ungefär 5° synfält läggs en mycket svag extra "exponeringsfaktor" på, så att djup zoom går över från ögonobservation mot fotografi. Ljusinsamlingen tillåts aldrig bli mindre än ungefär 0,4 (en minsta pupill). Följd: varje fördubbling av zoomen gör stjärnorna ungefär 1,5 magnitud svagare möjliga att se, helt automatiskt.
3. **Punktkällor har en minsta yta.** En stjärna behandlas som en liten skiva med ögats upplösning (cirka 2,5 bågminuters radie) för att få en ljusstyrka per ytenhet. Den ytan förstoras också med instrumentet.
4. **Ögats anpassning (tonmappning).** Ljusstyrkan går genom en logaritmisk kurva: resultat = log(1 + p·L) / log(1 + p·Lmax) gånger en exponering. *Lmax* är det ljusaste i bilden just nu: himlen (från atmosfären), Månen, planeter, eller summan av alla stjärnor i synfältet. Varje bildruta rapporterar varje modul sin ljusstyrka och det största värdet vinner. *Lmax* rör sig mot sitt nya värde gradvis (cirka 16 % av skillnaden per bildruta, i logaritmisk skala), men direkt när något mycket ljust kommer in om "snabb anpassning" är på. Det finns ett golv så att en helt mörk himmel inte förstärker allt oändligt.
5. **Från ljusstyrka till punktradie.** Radien = skalfaktor × (tonmappad ljusstyrka) upphöjt till ungefär 0,55. Skalfaktorn innehåller: en grundskala, en term som minskar med Bortle-index (ljusförorening), och en skärmfaktor = kortaste skärmsidan / 600 punkter, begränsad till ungefär 0,7–1,5 (större skärm ger lite större stjärnor).
6. **Små stjärnor: behåll storleken, sänk ljuset.** Under en minsta radie (cirka 0,6 skärmpunkter, minst 1 fysisk punkt på skärmar med låg upplösning) hålls radien kvar på minimum och ljusstyrkan sänks i stället med kvadraten av hur långt under man är. Under en lägsta gräns (cirka 0,25 punkter) ritas stjärnan inte alls.
7. **Stjärngränsen faller ut av sig själv.** Den svagaste magnitud som ritas är den som ger exakt den lägsta radien i punkt 6. Den räknas fram varje bildruta genom intervallhalvering över magnituden. Därför ändras gränsen mjukt med zoom, med ögats anpassning (Månen i bilden sänker gränsen) och med skärmstorlek.
8. **Gammakorrigering** (1/2,2) av ljusstyrkan sist, och en största radie (cirka 50 punkter).
9. **Hur en stjärna ritas.** Varje stjärna är en kvadrat som är ungefär 7 gånger större än stjärnans radie. Inuti: en fylld skiva med mjuk kant (övergång mellan 0,75 och 1,25 gånger radien) plus en mycket svag gloria (cirka 8 % ljusstyrka i mitten, linjärt avtagande ut till kvadratens kant). Färg från stjärnans B–V-index via en tabell.
10. **Valbarhet.** Mycket svaga eller små stjärnor (ljusstyrka under ungefär hälften eller radie under 1) går inte att trycka på.
11. **Etiketter.** Namn visas bara för stjärnor som är några magnituder ljusare än gränsen, och gränsen för namn är något generösare nära skärmens mitt.
12. **Effektiv genomgång.** Stjärnorna i varje ruta är sorterade efter magnitud. Genomgången slutar vid första stjärna under gränsen, går bara ner till finare rutor om rutans svagaste stjärna är svagare än gränsen, och räknar bara om storlek och ljus när magnituden ändras jämfört med föregående stjärna.

**Hur Noxari gör i dag**

En tabell för stjärngränsen per zoom (6,5 vid 1×, 8,5 vid 2×, 11 vid 3×, 12 vid 6×), en egen ljusstyrkekurva för ljusa stjärnor, en annan för svaga (minst 0,16), gloria bara för stjärnor ljusare än 3,8 med radie som växer med roten ur zoomen, svaga stjärnor som 1,6 punkters rutor i fem färggrupper. Ingen anpassning till Månen eller till det ljusaste i bilden.

**Bedömning**

- **En gemensam stjärnmodell (punkt 1–8):** största skillnaden i hur himlen *känns* vid zoom: stjärnorna blir gradvis fler och ljusare på ett sammanhängande sätt, och svaga stjärnor försvinner naturligt när Månen eller en ljus planet är i bild. Medelstort till stort arbete: en ny modul (magnitud → radie och ljus) som ersätter `stellarBrightness`, `faintStarBrightness` och `starMagnitudeLimit`, och som både GPU- och Canvas-vägen använder. Shaderns färgramp behöver ingen ändring.
- **Risk:** prestanda är låg risk (radie och ljus kan räknas en gång per magnitudsteg och cachas). Visuell risk: hela himlen ändrar karaktär, så den bör jämföras med skärmbilder mot dagens Noxari och mot Stellarium Web (som användare, inte kod) innan publicering. Projektregeln om monotont dimmare svaga stjärnor uppfylls automatiskt.
- **Punkt 9 (skiva + svag gloria):** liten ändring i GPU-shadern och Canvas-vägen; ger mjukare, mindre "pixliga" stjärnor. Kan byggas separat.
- **Punkt 10–12:** Noxari har redan liknande (8 px-gräns, tryckprioritet, tidigt avbrott). Ingen åtgärd.

---

## 3. Atmosfär, skymning och ljusföroreningar

**Hur Stellarium gör (sammanfattning; fördjupning i 3.1–3.9)**

1. **Dagshimlens färg** kommer från Preethams analytiska modell (1999): färgtonen (kromaticiteten) i varje riktning beräknas från solens zenitavstånd, vinkeln mot solen och en grumlighet (turbiditet). Preethams *ljusstyrka* används inte.
2. **Himlens ljusstyrka** (dag, skymning, månsken, mörk natt) kommer från Schaefers modell (1998), som bygger på Krisciunas och Schaefer (1991). Indata: år och månad, Månens magnitud, latitud, höjd över havet, temperatur, luftfuktighet, Månens och Solens zenitavstånd. Den ger ljusstyrkan i varje riktning som summan av dagsljus eller skymningsljus, månljus och den mörka natthimlen, med luftmassa och utsläckning i V-bandet.
3. **Mjuk övergång för Månen** nära horisonten: dess bidrag växer linjärt från 0 vid horisonten till fullt vid **15°** höjd *(rättat 2026-12-20; steg 1 angav 10°)*.
4. **Ljusförorening** läggs på som en konstant ljusstyrka som växer med Bortle-index, ungefär som (Bortle − 1) upphöjt till **2,1** *(rättat 2026-12-20; steg 1 angav 2)*.
5. **Beräknas i hörnen på ett grovt rutnät** (hörn med ungefär **7°** mellanrum) och interpoleras linjärt däremellan; vinkeln till Solen och Månen räknas aldrig som mindre än 15°, så att den branta glorian inte ger artefakter på det grova rutnätet *(förtydligat 2026-12-20; steg 1 angav ungefär 15° mellan hörnen)*.
6. **Medelvärdet och maxvärdet av himlens ljusstyrka** i synfältet rapporteras vidare: maxvärdet styr ögats anpassning (avsnitt 2), medelvärdet styr hur synlig Vintergatan är (avsnitt 5). Under horisonten används en enkel uppskattad markljusstyrka.

### 3.1 Fördjupning (F-079 steg 1c, 2026-12-20): källor och spårbarhet

- **Läst:** Stellarium Web Engine, samma commit som i steg 1: `e7ed3c82f3deefc22fc9ad830c0b03f18cfb7c10` (2026-12-01), klonad utanför Noxaris repo. Lästa delar: himlens ljusstyrka, atmosfärslagret och dess skuggning, ögats anpassning (tonmappning) och Vintergatans styrka. Inget har kopierats; formlerna nedan är skrivna i egen notation från de publicerade artiklarna och kontrollerade mot hur Stellarium använder dem.
- **Läst av:** sessionen som körde steg 1c (2026-12-20). Den sessionen bygger **inte** steg 2c.
- **Artiklar i denna session:**
  - **[KS91]** K. Krisciunas, B. E. Schaefer, *A model of the brightness of moonlight*, PASP 103 (1991) 1033–1039 – **läst** (ADS-skanning). Ekvationsnummer nedan är kontrollerade mot artikeln.
  - **[S98]** B. E. Schaefer, *To the Visual Limits*, Sky & Telescope maj 1998, s. 57–60, med BASIC-program – **inte tillgänglig** här. Koefficienter märkta [S98] är de Stellarium använder och anger som Schaefers; de är inte kontrollerade mot den tryckta programlistan.
  - **[P99]** A. J. Preetham, P. Shirley, B. Smits, *A Practical Analytic Model for Daylight*, SIGGRAPH 1999 – **inte tillgänglig** här (värden finns inte längre på utah.edu). Koefficienterna är artikelns appendix A.2 så som Stellarium använder dem; de stämmer med artikelns tryckta fyra decimaler, men är inte kontrollerade mot artikeln i denna session.
  - **[PSM93]** R. Perez, R. Seals, J. Michalsky, *All-weather model for sky luminance distribution*, Solar Energy 50 (1993) 235–245 – formen på fördelningsfunktionen som [P99] använder.
  - **[J01]** H. W. Jensen, F. Durand, M. M. Stark, S. Premože, J. Dorsey, P. Shirley, *A Physically-Based Night Sky Model*, SIGGRAPH 2001 – blåskiftet i mörkerseende (Stellarium hänvisar till ”Henrik Wann Jensen (2000)”); inte kontrollerat mot artikeln här.
  - **[sRGB]** IEC 61966-2-1 (sRGB): matris från XYZ och överföringskurvan.
- **Märkning:** **[ad hoc]** betyder ett värde Stellarium har ställt in för hand, utan publicerad källa. Steg 2c bör ställa in egna värden med skärmbilder i stället för att ta över dem.

### 3.2 Ordningen per bildruta

1. Solens och Månens riktning i observatörens horisontsystem som enhetsvektorer; Solens och Månens V-magnitud (Månens magnitud innehåller redan fasen).
2. **En gång per bildruta:** utsläckningskoefficient *K* (3.3), luftmassor för Solen och Månen (3.4), konstanta faktorer för dag, skymning, måne och natt (3.5), Månens mjuka övergång (3.6), förmörkelsefaktor och ljusförorening (3.6), Preethams färgkoefficienter och zenitfärg (3.7).
3. **För varje hörn i rutnätet** som ligger i eller nära synfältet (3.8): ljusstyrkan *L* i cd/m² (3.5–3.6) på processorn; samtidigt summa, antal och max för medel- och maxvärdet (3.9).
4. **För varje hörn på grafikkortet:** färgton (x, y) från Preetham, ihop med *L* → anpassning och blåskift → sRGB (3.7). Färgen interpoleras linjärt över trianglarna och läggs additivt på den svarta bakgrunden.
5. **Efteråt:** maxvärdet till ögats anpassning, medelvärdet till Vintergatan (3.9).

### 3.3 Utsläckning i V-bandet

Indata: höjd över havet *H* (m), temperatur *T*<sub>C</sub> (°C), relativ fuktighet *RH* (%), latitud φ (radianer), månad *M* (1–12). Stellarium låser *T*<sub>C</sub> = 15 °C och *RH* = 40 % **[ad hoc]**.

Säsongsvinkel: $R = (M - 3)\,\pi/6$.

$$K = k_R + k_A + k_O + k_W \quad\text{(magnituder per luftmassa)}$$

- Rayleigh: $k_R = 0{,}1066\, e^{-H/8200}$ [S98]
- Aerosoler: $k_A = 0{,}1\, e^{-H/1500}\,\bigl(1 - 0{,}32/\ln(RH/100)\bigr)^{1{,}33}\,\bigl(1 + 0{,}33\,\operatorname{sgn}(\varphi)\sin R\bigr)$ [S98]
- Ozon: $k_O = 0{,}031\, e^{-H/8200}\,\bigl(3 + 0{,}4(\varphi\cos R - \cos 3\varphi)\bigr)/3$ [S98]
- Vattenånga: $k_W = 0{,}031 \cdot 0{,}94\,(RH/100)\, e^{T_C/15}\, e^{-H/8200}$ [S98]

Obs: *RH* = 100 % ger division med noll (ln 1 = 0); håll *RH* under 100. Typiskt *K* ≈ 0,32 vid havsnivå (Stockholm, mars) och ≈ 0,14 på 2 800 m (jämför [KS91] tabell 2, fotnot: *k* = 0,172 på Mauna Kea).

### 3.4 Luftmassor

- **Utsläckningens luftmassa** (för ljus som försvagas på väg genom luften), [KS91] ekv. 14 (efter Rozenberg 1966):
  $$X(Z) = \frac{1}{\cos Z + 0{,}025\, e^{-11\cos Z}}$$
  För Solen och Månen under horisonten sätts *X* = 40 (samma tak som [KS91] anger vid horisonten).
- **Spridningens luftmassa** (för den mörka natthimlens glöd), [KS91] ekv. 3:
  $$X_s(Z) = \bigl(1 - 0{,}96\sin^2 Z\bigr)^{-1/2}$$
- Förkortningar för en riktning med zenitavstånd *Z*: genomsläpp $t = 10^{-0{,}4 K X(Z)}$, och $(1 - t)$ är andelen ljus som sprids in längs siktlinjen ([KS91] ekv. 12–13, 15). För Solen och Månen: $C_\odot = 10^{-0{,}4 K X(Z_\odot)}$, $C_☾ = 10^{-0{,}4 K X(Z_☾)}$.

### 3.5 Ljusstyrkan i en riktning

Alla vinklar nedan i **grader**: ρ<sub>☉</sub> och ρ<sub>☾</sub> är vinkeln från riktningen till Solen respektive Månen, *Z* riktningens zenitavstånd, *h*<sub>☉</sub> Solens höjd (negativ under horisonten). Ljusstyrkan *B* räknas i Schaefers interna enhet, där 1 nL motsvarar 1,11·10⁻¹⁵ [S98].

**Spridningsfunktionen** (mot vinkeln från ljuskällan), [KS91] ekv. 16–19 och 21:
$$f(\rho) = \underbrace{6{,}2\cdot 10^{7}\,\rho^{-2}}_{\text{gloria, ekv. 19}} + \underbrace{10^{\,6{,}15 - \rho/40}}_{\text{Mie, ekv. 18}} + \underbrace{10^{5{,}36}\,(1{,}06 + \cos^2\rho)}_{\text{Rayleigh, ekv. 17 och 21}}$$
[KS91] använder ekv. 19 *i stället för* ekv. 18 under 10°; Schaefers program och Stellarium **adderar alla tre**. (10<sup>5,36</sup> är [KS91]:s avrundade *C*<sub>R</sub>; uppmätt 2,27·10⁵.)

**Konstanter** (V-bandet) [S98]: Solens magnitud *m*<sub>☉</sub> = −26,74, bandets nollpunkt *m*<sub>0</sub> = −11,05, och två fasta tal 43,27 och 32,5. Isotrop restterm 440 000 för ljus som når atmosfären men släcks ut på vägen ner (ljuskällan låg eller under horisonten).

1. **Dagsljus** [S98], med strukturen från [KS91] ekv. 15 men för Solen:
   $$B_d = 10^{-0{,}4(m_\odot - m_0 + 43{,}27)}\,(1 - t)\,\bigl[f(\rho_\odot)\,C_\odot + 440\,000\,(1 - C_\odot)\bigr]$$
   (Förfaktorn blir 9,29·10⁻¹².)
2. **Skymningsljus** [S98]:
   $$B_t = 10^{-0{,}4\left(m_\odot - m_0 + 32{,}5 - h_\odot - \frac{Z}{360\,K}\right)}\cdot\frac{100}{\rho_\odot}\cdot(1 - t)$$
   Stellarium låter *K* aldrig vara under 0,05 i den här termen och sätter *B*<sub>t</sub> = 0 när tiopotensen blir under −32 (skydd mot underflöde).
3. **Solens bidrag** är det **minsta** av de två: $B_\odot = \min(B_d, B_t)$ [S98]. (Under horisonten blir *B*<sub>d</sub> stort tack vare resttermen, så skymningsformeln tar över; över horisonten växer *B*<sub>t</sub> snabbt och dagsljuset tar över.)
4. **Månljus**, [KS91] ekv. 15 med Schaefers restterm och enhet [S98]:
   $$B_☾ = w_☾\,10^{-0{,}4(m_☾ - m_0 + 43{,}27)}\,(1 - t)\,\bigl[f(\rho_☾)\,C_☾ + 440\,000\,(1 - C_☾)\bigr]$$
   *m*<sub>☾</sub> är Månens beräknade V-magnitud (Stellarium räknar den själv; [KS91] ekv. 9 ger alternativet $m = -12{,}73 + 0{,}026|\alpha| + 4\cdot10^{-9}\alpha^4$ från fasvinkeln α). *w*<sub>☾</sub> är den mjuka övergången i 3.6. Konstanten motsvarar $m_☾ + 54{,}32$; [KS91] ekv. 8 ($I^* = 10^{-0{,}4(m + 16{,}57)}$ fotcandle) omräknad med samma enhet ger 53,96, alltså 0,36 magnitud (faktor 1,4) skillnad mellan artikeln och programmet.
5. **Mörk natthimmel** [S98], en viktad variant av [KS91] ekv. 2:
   $$B_n = B_0(Y)\,\bigl(0{,}4 + 0{,}6\,X_s(Z)\bigr)\,t, \qquad B_0(Y) = 10^{-13}\Bigl[1 + 0{,}3\cos\frac{2\pi(Y - 1992)}{11}\Bigr]$$
   *Y* är året; termen följer solcykeln (11 år, störst 1992). [KS91] ekv. 2 har i stället $B_{zen}\,10^{-0{,}4k(X-1)}\,X$.
6. **Summa:** $B = B_\odot + B_☾$, och sedan $B \mathrel{+}= B_n$ bara när natthimlen är mer än ungefär 1 % av summan (ren besparing; Stellarium jämför då utan faktorn 0,4 + 0,6·X<sub>s</sub>). Negativa värden blir 0.
7. **Enheter:** nL = *B* / 1,11·10⁻¹⁵ [S98]; cd/m² = nL · 10⁻⁵/π = nL · 3,183·10⁻⁶ (definitionen av lambert); yt-ljusstyrka i mag/bågsekund² via [KS91] ekv. 1: $B_{nL} = 34{,}08\,\exp(20{,}7233 - 0{,}92104\,V)$.

### 3.6 Stellariums egna tillägg och skydd

- **Minsta vinkel till Solen och Månen:** ρ räknas aldrig under 15° på rutnätet (motsvarar ungefär två hörnavstånd) och aldrig under 1° i formeln. Närmare skivorna än 15° blir himlen alltså inte ljusare än vid 15°.
- **Månens övergång** *w*<sub>☾</sub> **[ad hoc]**: 0 när Månen är under horisonten, linjärt från 0 till 1 mellan höjd 0° och 15°, därefter 1. Stellarium motiverar det med att undvika ett hopp.
- **Natthimlens extra blåton [ad hoc]:** samtidigt som natthimlen läggs till adderas en fast ljusstyrka 1,2·10⁻¹² (≈ 1 080 nL ≈ 0,0034 cd/m²). Den är ungefär **14 gånger större** än modellens egen mörka natthimmel (≈ 84 nL ≈ 21,5 mag/bågsekund², se 3.10) och bestämmer därför himlens ljusstyrka hela natten (≈ 18,7 mag/bågsekund²). Den förklarar varför Stellarium Webs natthimmel aldrig blir helt svart.
- **Förmörkelse [ad hoc]:** hela ljusstyrkan multipliceras med $10^{\,1{,}1\,(-26{,}74 - m_\odot)/2{,}512}$, där *m*<sub>☉</sub> är Solens aktuella magnitud (svagare under en solförmörkelse).
- **Ljusförorening [ad hoc]:** $L_{lp} = 0{,}0004\,\max(0,\ \text{Bortle} - 1)^{2{,}1}$ cd/m², lika i alla riktningar, läggs till efter omräkningen till cd/m² och efter förmörkelsen. Standard Bortle 3 ger 0,0017 cd/m²; Bortle 9 ger 0,032 cd/m².
- **Under horisonten** speglas riktningen (|cos *Z*|) så att himlen fortsätter jämnt under horisontlinjen; landskapet täcker den.
- **Markljus [ad hoc]:** för anpassningen räknas hörn under horisonten som $5000\cdot\operatorname{smoothstep}(0;\,0{,}5;\,\sin h_\odot)$ cd/m² (0 när Solen är under horisonten, fullt vid 30° solhöjd).

### 3.7 Färgen: Preethams kromaticitet och vägen till skärmen

**Färgton** för en riktning med zenitavstånd θ och vinkel γ till Solen (radianer), Solens zenitavstånd θ<sub>s</sub>, grumlighet *T*:

- Fördelningsfunktionen [PSM93], som [P99] använder:
  $$F(\theta, \gamma) = \bigl(1 + A\,e^{B/\cos\theta}\bigr)\bigl(1 + C\,e^{D\gamma} + E\cos^2\gamma\bigr)$$
- Kromaticiteten [P99]: $x = x_z\,\dfrac{F_x(\theta,\gamma)}{F_x(0,\theta_s)}$, och likadant för *y*.
- Koefficienterna är linjära i *T*, [P99] appendix A.2:

  | | A | B | C | D | E |
  | --- | --- | --- | --- | --- | --- |
  | *x* | −0,01925 *T* − 0,25922 | −0,06651 *T* + 0,00081 | −0,00041 *T* + 0,21247 | −0,06409 *T* − 0,89887 | −0,00325 *T* + 0,04517 |
  | *y* | −0,01669 *T* − 0,26078 | −0,09495 *T* + 0,00921 | −0,00792 *T* + 0,21023 | −0,04405 *T* − 1,65369 | −0,01092 *T* + 0,05291 |

- Zenitens kromaticitet, [P99] appendix A.2, som polynom i θ<sub>s</sub> (radianer):
  $$x_z = (0{,}00166\theta_s^3 - 0{,}00375\theta_s^2 + 0{,}00209\theta_s)T^2 + (-0{,}02903\theta_s^3 + 0{,}06377\theta_s^2 - 0{,}03202\theta_s + 0{,}00394)T + (0{,}11693\theta_s^3 - 0{,}21196\theta_s^2 + 0{,}06052\theta_s + 0{,}25886)$$
  $$y_z = (0{,}00275\theta_s^3 - 0{,}00610\theta_s^2 + 0{,}00317\theta_s)T^2 + (-0{,}04214\theta_s^3 + 0{,}08970\theta_s^2 - 0{,}04153\theta_s + 0{,}00516)T + (0{,}15346\theta_s^3 - 0{,}26756\theta_s^2 + 0{,}06670\theta_s + 0{,}26688)$$
- **Grumlighet** *T* = 0,96 **[ad hoc]** (”inställd visuellt”). I [P99] är *T* = 1 ren luft, så 0,96 ligger strax utanför det fysiska området; zenitfärgen skiljer sig ändå bara i tredje decimalen mot *T* = 2 (se 3.10).
- **Preethams egen luminans** (zenitluminansen *Y*<sub>z</sub> och fördelningen för *Y*) används **inte**; luminansen kommer från 3.5–3.6.
- Under horisonten speglas θ som i 3.6.

**Från (x, y, L) till skärmfärg**, i denna ordning:

1. **Skala** **[ad hoc]**: $Y = 0{,}08\,L$ (L i cd/m²). Stellarium skalar *före* blåskiftet för att få blåaktig solnedgång i stället för den alltför röda som Preethams modell annars ger.
2. **Blåskift i mörkerseende** [J01]: $u = (\log_{10} Y + 2)/2{,}6$ och $s = u^2(3 - 2u)$, med *s* = 0 när *Y* ≤ 0,01 och *s* = 1 när *Y* > 3,981 (det vill säga log₁₀ *Y* från −2 till +0,6: stavseende, mellanläge, tappseende). Sedan $x \leftarrow 0{,}25 + s\,(x - 0{,}25)$, $y \leftarrow 0{,}25 + s\,(y - 0{,}25)$ (”nattblått” vid (0,25; 0,25)) och $Y \leftarrow Y\,\bigl(0{,}4468\,(1 - s) + s\bigr)$. Med skalningen i steg 1 betyder det rent stavseende när *L* ≤ 0,125 cd/m² och fullt färgseende först när *L* ≥ 50 cd/m².
3. **Ögats anpassning** (samma logaritmiska kurva som för stjärnorna i avsnitt 2): $Y_d = \min\!\Bigl(0{,}7;\ E\cdot\dfrac{\ln(1 + pY)}{\ln(1 + p\,L_{max})}\Bigr)$ med *p* = 2,2 och exponering *E* = 2 **[ad hoc]**; taket 0,7 **[ad hoc]** hindrar himlen från att bli helt mättad.
4. **xyY → XYZ → linjär sRGB:** $X = xY_d/y$, $Z = (1 - x - y)\,Y_d/y$, sedan standardmatrisen från XYZ till linjär sRGB [sRGB], klipp till 0–1.
5. **Överföringskurva:** sRGB-kurvan [sRGB] (exponent 1/2,4 med linjär del nära noll). Stellarium använder lutningen 19,92 i den linjära delen i stället för standardens 12,92, vilket ljusar upp de mörkaste värdena ungefär 1,5 gånger; steg 2c bör använda standarden och ställa in ljusheten på annat sätt.
6. **Läggs additivt** ovanpå bakgrunden, med lagrets egen opacitet (för att tona in och ut atmosfären).

### 3.8 Rutnät och interpolering

- Himlen delas i **48 lika stora rutor** (HEALPix nivå 1, ungefär 29° på en sida) i horisontella koordinater, och varje ruta i **4 × 4 celler**: hörn ungefär **7°** isär, totalt ungefär 1 200 hörn över hela himlen.
- Bara rutor som syns (eller ligger precis vid kanten) räknas. Ljusstyrkan räknas i varje hörn på processorn och färgen i varje hörn på grafikkortet; inget räknas per bildpunkt. Färgen interpoleras linjärt över varje triangel.
- Allt räknas om **varje bildruta**. Det grova rutnätet och 15°-gränsen till Solen och Månen gör att det inte uppstår band eller ringar.

### 3.9 Vidare till ögats anpassning och Vintergatan

- Under rutnätsgenomgången: för hörn **över** horisonten summeras *L* och antalet räknas, och max uppdateras; för hörn **under** horisonten uppdateras max bara med markljuset (3.6).
- **Medelvärdet** $\bar L$ = summa/antal är ”himlens medelljusstyrka” (10⁻⁴ cd/m² när atmosfären är avstängd). Det är ett enkelt medel över hörnen, inte viktat efter yta.
- **Maxvärdet** rapporteras till ögats anpassning med *snabb anpassning*: om det är ljusare än nuvarande anpassning hoppar anpassningen direkt dit.
- **Anpassningen** (avsnitt 2, punkt 4): varje bildruta är målet det största av alla rapporter (himlen, Månen, planeterna, summan av stjärnorna), aldrig under golvet **0,052 cd/m²** **[ad hoc]**. Mot ett mörkare mål rör den sig i logaritmisk skala med andelen $\min(0{,}16\,\Delta t/(1/60\ \text{s});\ 0{,}5)$ av skillnaden per bildruta.
- **Följd för stjärnorna:** himlen påverkar stjärngränsen **bara** genom maxvärdet. Natthimlen (≈ 0,0037 cd/m² med blåtonen) och även fullmånens himmel (≈ 0,01–0,02 cd/m², se 3.10) ligger under golvet, så de sänker inte stjärngränsen alls; det gör först ljus skymning (maxvärdet passerar golvet när Solen står ungefär 9–12° under horisonten, beroende på blickriktning) eller Månen själv i eller nära synfältet. Stellarium räknar alltså ingen gränsmagnitud ur himlens ljusstyrka.
- **Vintergatan** (avsnitt 5, punkt 3): opaciteten är
  $$0{,}7 \cdot 10 \cdot \mathrm{TM}(0{,}002) \cdot \min\!\Bigl(1;\ \frac{0{,}004}{\max(10^{-6}, \bar L)}\Bigr)$$
  där TM är anpassningskurvan i 3.7 steg 3 (utan taket) för en fast referensljusstyrka 0,002 cd/m², och 0,004 cd/m² är tröskeln där bleknandet börjar **[alla ad hoc]**. Under 1/255 ritas den inte. Eftersom blåtonen ensam ger $\bar L$ ≈ 0,0037 ligger en mörk natt precis under tröskeln.

### 3.10 Kontrollvärden

Räknade 2026-12-20 med en egen, fristående utvärdering av formlerna i 3.3–3.6 (inte Stellarium), år 2026, mars, *T*<sub>C</sub> = 15 °C, *RH* = 40 %. Avsedda att kontrollera en egen implementation, inte som facit för hur himlen ska se ut.

- *K*: Stockholm (59,3° N, 30 m) 0,323 (*k*<sub>R</sub> 0,106, *k*<sub>A</sub> 0,146, *k*<sub>O</sub> 0,039, *k*<sub>W</sub> 0,032); Mauna Kea (19,8° N, 2 800 m) 0,143.
- Mörk zenit, ingen måne, Stockholm: 83,8 nL = 2,67·10⁻⁴ cd/m² = 21,52 mag/bågsekund² (jämför [KS91] tabell 2, fotnot: nominellt 79,0 nL = 21,587); med blåtonen i 3.6: 1 165 nL = 3,71·10⁻³ cd/m² = 18,67.
- Skymning, Stockholm, utan måne (cd/m²; zenit / 10° höjd mot Solen / 10° höjd bort från Solen):

  | Solens höjd | zenit | mot Solen | bort från Solen |
  | --- | --- | --- | --- |
  | +10° | 2,8·10³ | 1,3·10⁴ | 9,6·10³ |
  | 0° | 1,6·10² | 5,5·10³ | 4,9·10² |
  | −3° | 9,5 | 3,5·10² | 30 |
  | −6° | 0,58 | 21 | 1,9 |
  | −9° | 0,035 | 1,1 | 0,12 |
  | −12° | 5,9·10⁻³ | 6,0·10⁻² | 1,1·10⁻² |
  | −15° | 3,8·10⁻³ | 6,9·10⁻³ | 4,1·10⁻³ |
  | −18° | 3,7·10⁻³ | 3,8·10⁻³ | 3,7·10⁻³ |

  (Från −15° är blåtonen i 3.6 det som syns.)
- Fullmåne (*m*<sub>☾</sub> = −12,7) på 40° höjd, Solen −30°: zenit 1,1·10⁻² cd/m²; halvmåne (*m*<sub>☾</sub> = −10,0) på samma höjd: 4,3·10⁻³ cd/m².
- Zenitens färgton med *T* = 0,96: Solen 60° upp (0,250; 0,253), 20° (0,236; 0,240), 5° (0,266; 0,282), 0° (0,283; 0,305). Med *T* = 2: (0,251; 0,256), (0,244; 0,251), (0,269; 0,286), (0,283; 0,304).

**Hur Noxari gör i dag**

En marinblå gradient från zenit mot horisonten och en linjär ”mörkerfaktor” från solens höjd (från −2° till −14°). Månen påverkar inte himlens färg. Sedan steg 2A bleknar Vintergatan med en enkel uppskattning av månljuset (Månens höjd och magnitud), och sedan steg 2b sänker samma uppskattning stjärngränsen. Steg 2c är påbörjat på grenen `claude/f079-step2c-wip` (månljus och natthimmel från [KS91], inte inkopplat).

**Bedömning (för steg 2c)**

- **Ta från artiklarna:** utsläckningen (3.3), luftmassorna (3.4) och de fem bidragen med minimiregeln (3.5) är publicerade och ger rimliga värden (3.10). Det är kärnan. Preethams kromaticitet (3.7, första delen) för färgtonen; inte Preethams luminans.
- **Det som gör att det ser rätt ut är ad hoc:** skalningen före blåskiftet, blåskiftet i mörkerseende, anpassningskurvan med tak och golv, natthimlens extra blåton. Steg 2c bör bestämma egna värden med skärmbilder (blå timme, sen skymning, fullmåne, mörk natt), inte ta över Stellariums. Särskilt blåtonen: utan den blir natthimlen modellens 21,5 mag/bågsekund², med den 18,7; Noxari kan välja en egen svag grundton.
- **Billigare än Stellarium på telefon:** himlen ändras bara med tid och plats, inte med panorering. Ett rutnät över hela himlen (ungefär 7°, ~1 200 hörn) kan räknas en gång per tidssteg och sparas, och både GPU- och Canvas-vägen kan använda samma värden (Canvas t.ex. som en liten bild som skalas upp). Det stämmer med projektregeln att cacha efter tid och plats.
- **Kopplingar:** medelvärdet kan ersätta Noxaris egna månljusuppskattning för Vintergatan. För stjärnorna gör Stellarium *inte* som Noxaris steg 2b (månljuset sänker inte gränsen förrän Månen är i bild); att koppla stjärngränsen till himlens ljusstyrka är ett eget val för steg 2c, inte något Stellarium gör.
- **Behövs inte i Noxari:** markljus och förmörkelsefaktor. Ljusförorening kräver en ny inställning (Bortle) och är ett produktval för senare.
- **Regler som gäller oavsett:** himlens färg och ljus är bara visning; de ändrar aldrig observationsgränser eller förslag, och landskapet påverkar inget.
- **Risk:** låg för prestanda om rutnätet cachas; den visuella risken ligger i de handinställda värdena, så jämför skärmbilder före publicering.

---

## 4. Övergången mellan stjärnkataloger vid djup zoom

**Hur Stellarium gör**

1. **Flera kataloger ("surveys") i samma rutstruktur**, var och en med lägsta och högsta magnitud.
2. **En katalog hoppas över helt** om dess ljusaste stjärnor är svagare än den beräknade stjärngränsen.
3. **Inga dubbletter:** den djupa katalogen (Gaia) läser bara in stjärnor som är svagare än sin egen lägsta magnitud, så de ljusa stjärnorna kommer bara från den grunda katalogen.
4. **Gränsen kommer från stjärnmodellen** (avsnitt 2, punkt 7), inte från zoomnivån direkt, så övergången blir mjuk och följer anpassningen.
5. **Summan av alla stjärnors ljus** i synfältet rapporteras till ögats anpassning, så ett tätt stjärnfält gör att himmelsbilderna bleknar när stjärnorna själva syns.

**Hur Noxari gör i dag**

HYG till 6,5, kikarstjärnor till 8,5, Gaia i två lager till G 11 och G 12, valda med zoomtabellen; dubbletter mot HYG togs bort i generatorn; stjärnor tonas in nära gränsen.

**Bedömning**

Noxari gör redan i princip samma sak. Den enda vinsten är punkt 4: om avsnitt 2 byggs ska lagren styras av den beräknade gränsen i stället för tabellen. Ingen egen körning behövs.

---

## 5. Vintergatan

**Hur Stellarium gör**

1. **Vintergatan är en egen himmelsbild i rutor** (HiPS, låg upplösning), ritad med få trianglar.
2. **Ljusstyrkan** sätts från en fast låg referensljusstyrka genom tonmappningen (avsnitt 2), alltså följer den ögats anpassning.
3. **Bleknar i månsken och skymning:** ljusstyrkan multipliceras med en faktor som är 1 vid mörk himmel och avtar omvänt mot himlens medelljusstyrka när den överstiger ett tröskelvärde (Vintergatan försvinner i fullmåne och i ljus skymning).
4. **Ersätts av fotografiska bilder vid zoom** (övertoning mellan 20° och 10° synfält, avsnitt 1, punkt 9).
5. **Ritas inte alls** när den beräknade synligheten är under ungefär 1/255.

**Hur Noxari gör i dag**

En färgbild över hela himlen (ESO), förfiltrerad, med fast styrka 0,7, synlighet från solens höjd och en övertoning bort vid zoom.

**Bedömning**

- **Punkt 3 (blekna i månsken):** liten och billig ändring i Noxari även utan atmosfärsmodellen: använd Månens höjd och fas för en enkel uppskattning av himlens ljusstyrka. Märkbar realism vid fullmåne.
- **Punkt 1 (Vintergatan i rutor):** inte värt det; Noxaris bild är redan detaljrik och laddas en gång.

---

## Rekommenderad ordning för steg 2

| Ordning | Vad | Nytta | Arbete | Beroende |
| --- | --- | --- | --- | --- |
| 1 | Himmelsbilder: förälder först, visa närmaste förfader, fördröjning, kom ihåg 404 (avsnitt 1, punkt 2–5) | Stor ("märks inte att den laddar") | Medel | – |
| 2 | Stjärnor som skiva med svag gloria (avsnitt 2, punkt 9) | Medel | Litet | – |
| 3 | Vintergatan bleknar i månsken (avsnitt 5, punkt 3) | Medel | Litet | – |
| 4 | En gemensam stjärnmodell med tänkt instrument och ögats anpassning (avsnitt 2, punkt 1–8; styr även avsnitt 1 punkt 8–9 och avsnitt 4) | Stor | Medel–stort | – |
| 5 | Atmosfär från Schaefer och Preetham (avsnitt 3) | Stor i skymning och månsken | Stort | Helst efter 4 |

Punkt 1–3 är oberoende och kan byggas i en körning. Punkt 4 är en egen körning med noggrann bildjämförelse. Punkt 5 bör byggas från artiklarna.

**Påminnelse:** steg 2 körs i en **ny session** som inte läser Stellariums kod, bara detta dokument, Noxaris kod och de publicerade källorna.
