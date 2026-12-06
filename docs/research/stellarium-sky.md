# F-079 steg 1 – så löser Stellarium himlen (cleanroom-beskrivning, 2026-12-06)

Underlag för användarens val av vad som ska byggas i steg 2. **Dokumentet innehåller ingen kod.** Det beskriver idéer, ordningsföljder, samband och storleksordningar med egna ord, så att en annan session kan bygga Noxaris egen lösning utan att läsa Stellariums källkod.

## Metod och spårbarhet

- **Läst:** Stellarium Web Engine, `github.com/Stellarium/stellarium-web-engine`, commit `e7ed3c8` (2026-12-01). Licens: AGPL-3.0 eller kommersiell licens. Klonad utanför Noxaris repo; inget från den har kopierats in.
- **Läst av:** sessionen som körde F-079 steg 1 (2026-12-06, Opus). Den sessionen ska **inte** bygga steg 2.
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

**Hur Stellarium gör**

1. **Dagshimlens färg och ljusfördelning** kommer från Preethams analytiska modell (1999): himlens luminans och färg i varje riktning beräknas från solens höjd, vinkeln mot solen och en grumlighet (turbiditet).
2. **Himlens ljusstyrka** (dag, skymning, månsken, mörk natt) kommer från Schaefers modell (1998), som bygger på Krisciunas och Schaefer (1991). Indata: år och månad, Månens magnitud, latitud, höjd över havet, temperatur, luftfuktighet, Månens och Solens zenitavstånd. Den ger ljusstyrkan i varje riktning som summan av dagsljus, skymningsljus, månljus och den mörka natthimlen, med luftmassa och utsläckning i V-bandet.
3. **Mjuk övergång för Månen** när den står nära horisonten (dess bidrag ökar gradvis från 0 till 10° höjd), för att undvika hopp.
4. **Ljusförorening** läggs på som en konstant ljusstyrka som växer med Bortle-index (ungefär som (Bortle − 1) upphöjt till 2).
5. **Beräknas på ett grovt rutnät** (hörn med ungefär 15° mellanrum) och interpoleras däremellan; nära Månen begränsas vinkeln för att undvika artefakter. Det är billigt.
6. **Medelvärdet och maxvärdet av himlens ljusstyrka** i synfältet rapporteras vidare: maxvärdet styr ögats anpassning (avsnitt 2), medelvärdet styr hur synlig Vintergatan är (avsnitt 5). Under horisonten används en enkel uppskattad markljusstyrka.

**Hur Noxari gör i dag**

En marinblå gradient från zenit mot horisonten och en linjär "mörkerfaktor" från solens höjd (från −2° till −14°). Månen påverkar inte himlen.

**Bedömning**

- **Bygg från de publicerade artiklarna**, inte från Stellarium: Schaefers modell (med BASIC-programmet i artikeln) och Preethams modell är fritt beskrivna. Det är det renaste cleanroom-fallet.
- **Nytta:** stor i skymning och vid månsken (blå timme, ljusare himmel runt Månen, gradvis mörkare natt). Det skulle också göra Noxaris tidsglidning från solnedgång till natt mycket mer verklig.
- **Arbete:** stort. GPU: beräkning per hörn i ett grovt rutnät och interpolering; Canvas: samma rutnät som gradienter. Kräver avsnitt 2 för att få full effekt (anpassningen), men kan byggas som enbart färg först.
- **Risk:** prestanda medel på svaga telefoner (rutnätet måste hållas grovt); kräver jämförelse med verklig himmel/skärmbilder.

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
