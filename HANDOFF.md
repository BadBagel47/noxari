# Noxari — handoff

- **Agentregler:** anpassat till v1.18 (2026-12-20; från v1.6). Kvar: kontroll av CodeQL (Pending adaptation 2.1). Globala regler: https://raw.githubusercontent.com/BadBagel47/agent-rules/main/AGENTS.md
- **Inventory: 2026-11-12** — en gren (`main`), inga öppna PR:er/issues, inga agentspecifika regelfiler, inga hemligheter eller privata koordinater i git-historiken (`.gitignore` täcker `.env`).
- **Projektspråk:** engelska (README, kod, commits, issues). Appens gränssnitt är tvåspråkigt EN/SV och följer enhetens språk (Auto/SV/EN).
- **Publicering:** push till `main` → GitHub Actions (`.github/workflows/deploy.yml`, tester + bygge) → GitHub Pages på https://noxari.trythis.one/ (egen domän, HTTPS påtvingat). Agenten pushar direkt till `main`; auto-merge-workflow behövs inte.

## Nuläge

En mobilförst, Stellarium-inspirerad planetariewebbapp (React/TypeScript/Vite) med beräknad himmel för vald tid och plats: 360°-vy med telefonföljning, stjärnkarta, HYG-stjärnor med färg och kikarstjärnor, Messier, planeter, dvärgplaneter, ISS, IAU-gränser, figurer och teckningar, färgad Vintergata, landskap, Ikväll med förslag/händelser/molnprognos, sökfält överst, ihopfällbar snabbrad för lager, kompakt objektkort med Wikipedia-sammanfattning, objektets bana (kvällens väg och rörelse bland stjärnorna), rörliga ljusa satelliter, objektguide, visning och demoläge, sparade objekt, observationslogg, offline/installation. Ren standardvy (linjer, gränser, teckningar, rutnät av vid start). Inget är fysiskt verifierat på mobil sedan 2026-11-12 förutom etiketter (B-003/F-008) och första kompasstart (B-007, observeras).

## Senaste ändringar

1. 2026-12-20 — Anpassning till agentregler v1.18: genomgång mot WEB.md (F-080 föreslagen), F-074 parkerad, beslut om egen design och trythis-infra.
2. 2026-12-20 — B-025 (”Kör A”): vite 6.4.6 och semver 6.3.2 i låsfilen (kritisk sårbarhet i utvecklingsservern GHSA-p4f5-76q4-ffq7 och medelallvarlig ReDoS, bara utvecklingsverktyg); `npm audit` 0 kända brister; appen i sig oförändrad.
3. 2026-12-07 — B-023 + B-024 + F-079 steg 2b (”Kör A och B”): Följ dämpar kompassens fladder när telefonen står still men följer direkt vid vridning; en gemensam stjärnmodell i cleanroom (gränsen växer jämnt med zoomen och sänks av månljus, inget stjärntäcke vid 3×, himmelsbilder och Gaia följer samma gräns). Tester, webbläsarskript och skärmbilder i mjukvarurenderare; fysisk kontroll kvar.
4. 2026-12-06 — F-079 steg 2A (cleanroom, ny session som inte läst Stellariums kod): himmelsbilder utan synlig laddning (förälder först, närmaste laddade förfader medan en ruta saknas, 0,6 s fördröjning för finare rutor, minne för rutor som saknas), stjärnor som mjuk skiva med svag gloria (samma profil i GPU och Canvas, stjärnatlasen borttagen), Vintergatan bleknar i månsken. Tester, webbläsarskript och skärmbilder i mjukvarurenderare; fysisk kontroll kvar.
5. 2026-12-06 — F-079 steg 1: cleanroom-beskrivning av hur Stellarium löser himlen (himmelsbilder, stjärnor, atmosfär, kataloger, Vintergatan) i docs/research/stellarium-sky.md; steg 2 ska köras i en ny session.
6. 2026-12-06 — B-001: Följ använder kompassen direkt (sann nord för vald plats, lätt utjämning); rörelsesensorn bara som reserv; inga automatiska hopp; riktningsrapport v3 med tiominutersspår; fysisk kontroll kvar.
7. 2026-12-06 — F-078 + B-022: appen startar på Nu efter solnedgången (annars kvällshimlen, med förklaring och ”Visa nu”), klockslaget först i sökfältet, valet ”När appen öppnas”; vitest 4.1.12 (0 kända brister i testverktyget); fysisk kontroll kvar.

Full historik med testbevis och commits: [docs/HANDOFF_LOG.md](docs/HANDOFF_LOG.md) och git.

## Nästa steg

**F-079 steg 2c pausad 2026-12-07:** månljus, natthimmel och dagsljus byggs från Krisciunas och Schaefer (1991, PASP 103, artikeln läst; modellen återger artikelns tabell 2 inom 3 %). Preetham (1999) och Schaefer (1993/1998) för skymning och färg kunde inte hämtas (nätspärr och behörighet); användaren ser över behörigheterna. Påbörjad kod ligger på grenen `claude/f079-step2c-wip` (`src/skyBrightness.ts` + test, ännu inte inkopplad i ritningen). Fortsätt: läs de saknade artiklarna, ersätt den egna skymningsförenklingen och färgerna om de ger bättre underlag, koppla modellen till bakgrunden (en låg-upplöst rastrering som både GPU- och Canvas-vägen använder), till stjärnmodellens anpassning och till Vintergatan.

F-079 steg 2A och 2b, B-023 och B-024 är byggda; zoom och panorering är bekräftade av användaren på telefon (2026-12-07), Följ (B-023) är inte rapporterad än; steg 2c (atmosfär) väntar på användarens val och ska köras i en session som inte läst Stellariums kod. Agentregler v1.18: anpassat 2026-12-20, CodeQL-kontroll kvar för användaren; webbgrunderna föreslagna som F-080; fysisk kontroll av B-001 (Följ med kompassen) och F-078 väntar på användaren. Se [BACKLOG.md](BACKLOG.md). Parkerat: se backloggen. Fysisk mobilkontroll av allt från 2026-11-12 väntar på användaren.

## Pending adaptation

Från v1.6 → v1.18 (2026-12-20); 1.1 och 1.2 körda 2026-12-20 (se Beslut). Kvar:
- **2.1 Säkerhetsinställningar:** Dependabot-uppdateringar, hemlighetsskanning och push-skydd är på. Om CodeQL (standardinställning, publikt repo) är på syns inte härifrån; användaren kontrollerar på https://github.com/BadBagel47/noxari/settings/security_analysis.

## Mål och arbetssätt

- Målgrupp nybörjare–medel; allt ska vara så enkelt som möjligt (F-012). Stellarium-lik känsla och täthet föredras.
- Arbetsflödet följer de globala agentreglerna (samla poster → körförslag med modell/nivå → ”Kör” → test, publicering, rapport). Användaren arbetar bara via chatten.

## Beslut

- 2026-12-20 — Anpassning till agentregler v1.18 (användarens ”Kör A” + ”Ja” till rekommendationerna): appen gås igenom mot WEB.md och bristerna samlas i F-080 (ändras först efter ”Kör”); Noxari behåller sin egen design (Obsidian, WEB.md punkt 9); F-074 parkeras eftersom trythis-design äger den gemensamma designen – Obsidian kan föreslås som tema där.
- 2026-12-20 — Domäner, DNS, brandvägg, landsspärr och delade nycklar hanteras av trythis-infra-sessionen; publicerade ändringar kontrolleras med Site status i BadBagel47/trythis-status.
- 2026-11-13 — F-075 (”Kör alla”): nya katalogposter godkända: Caldwell och namngivna djuprymdsobjekt ur samma OpenNGC-pin (be3cd6c…).
- 2026-11-13 — F-067/F-068 (”Kör A och B”): ett gemensamt val för detaljnivå (Lager och Ikväll); stjärnor och himmelsbilder följer zoom på alla nivåer (ändrar F-043); nivån styr bara objektmarkeringar och förslag.
- 2026-11-13 — F-063/F-064 (”Kör alla”): DSS-bilder hämtas från tre officiella speglar (MAST på AWS, ESA ESASky, IRSA); zoomgräns 200× i Se dig omkring. AGENTS.md och integritetstexten uppdaterade.
- 2026-11-13 — F-062 (användaren, ”Kör A”): djupzoom upp till 60× i Se dig omkring med DSS2-färgbilder; bildrutor hämtas från ESA ESASky för det himmelsområde som syns när zoomen är över 3× (servern ser himmelsområde och IP, inte plats). DSS-villkoren (icke-kommersiellt med källhänvisning) godkända av användaren; STScI:s villkorssida kunde inte öppnas härifrån och ska bekräftas av användaren. Projektreglerna i AGENTS.md uppdaterade.
- 2026-11-13 — Gaia DR3 (CC BY-NC 3.0 IGO, icke-kommersiell) används för svaga stjärnor till G 11 (F-061). Noxari ska vara icke-kommersiell så länge Gaia-data ingår; annonser, avgifter eller försäljning kräver tillstånd från ESA (data.licences@esa.int) eller att Gaia-stjärnorna tas bort. Användaren 2026-11-13: inga planer på att göra Noxari kommersiell.
- 2026-11-12 — ID-systemet behålls: F-### och B-### med separata nummerserier (ingen gemensam serie).
- 2026-11-12 — Handoff kort enligt agentreglerna; detaljerad historik i docs/HANDOFF_LOG.md.
- 2026-11-12 — Rapporterade buggar samlas och föreslås före rättning, utom när användaren uttryckligen ber om direkt rättning.
- 2026-11-12 — Gränssnittets språk följer enheten (Auto) med manuellt val SV/EN; `?lang=` gäller för besöket.
- 2026-11-12 — Ren standardvy som Stellarium: figurer, gränser, teckningar, rutnät och planeternas väg av från start; Vintergata och landskap på. Synlighetsnivå Blotta ögat som standard; hela solsystemet syns alltid.
- 2026-11-12 — Stellariums figurteckningar (Free Art License) med kredit; ESO/S. Brunier-panoramat (CC BY 4.0) för Vintergatan; objektfoton bara med fri licens och kredit.
- 2026-11-12 — Pilknappar och manuell centrering borttagna; Följ visas bara med pekskärm; Telefonriktning under Prototyp · felsökning.
- 2026-11-12 — Startvy: darkest-night-förhandsvisning (F-021, tillfällig teststandard) behålls tills vidare.
- 2026-11-04 — Funktioner före vidare optimering: B-004 (ryckighet) parkerad; B-001 (riktningsdrift) parkerad sedan 2026-10-31.
- 2026-11-12 — Sök som i Stellarium: sökfält högst upp, Sök-knappen i knappraden borttagen; filter nås från fältet. Objektkortet är kompakt med ”Mer” för allt övrigt inklusive Wikipedia (bara artikelnamnet skickas).
- 2026-11-12 — Objektets bana och satelliter är på från start (syns bara med valt objekt respektive solbelysta satelliter i mörker); båda kan slås av under Lager.
- 2026-11-12 — Demoläge: sparade listor behåller användarens ordning; Kvällens förslag ordnas som ett svep och närliggande objekt hoppas över.
- 2026-11-13 — Objektguiden (Guida/Objektguide) slår på Följ i samma tryck på pekskärmsenheter med säker sida (F-076, användarens önskemål); samma start som Följ-knappen, sensorlogiken oförändrad. På dator stannar guiden i manuellt läge utan sensorförsök. Att avsluta guiden stänger inte av Följ.
- 2026-11-14 — B-001 (riktningsfel med Följ) tas upp igen på användarens begäran; analys först, ändring av sensorlogiken först efter godkänt förslag. Fynd rapporteras också till geo-kit (publikt: bara sammanfattade mätvärden, inga råa loggar).
- 2026-11-21 — Startvy (ändrar F-021): appen startar på Nu när solen har gått ner, annars på Kvällshimmel (F-078, byggt 2026-12-06; går att ändra under Tid och plats → När appen öppnas).
- 2026-11-21 — Inget ”&” i rubriker, knappar eller andra texter i appen; skriv ”och” / ”and” (användarens beslut, projektregel i AGENTS.md).
- 2026-12-07 — ”Kör A och B”: Följ använder anpassad utjämning (B-023); stjärnor följer en gemensam stjärnmodell i stället för zoomtabellen (F-079 steg 2b, B-024). Projektreglerna i AGENTS.md uppdaterade därefter.
- 2026-12-06 — Telefonföljning (B-001, användarens ”Kör A”): kompassströmmen styr vyn direkt, rättad till sann nord med WMM2025; relativa strömmen bara som reserv; inga automatiska hopp. Ersätter regeln om den relativa sensormodellen i AGENTS.md.
- 2026-12-06 — Lösningar från projekt med starkare licens (t.ex. Stellarium, AGPL/GPL) studeras bara i cleanroom: en session läser och skriver en beskrivning utan kod, en annan session som inte sett koden bygger från beskrivningen (F-079).

## Begränsningar och engångsåtgärder

- 2026-12-20: noxari.trythis.one ligger bakom Sverige-spärren (trythis-infra) och nås inte från molnsessionerna; publicerade ändringar kontrolleras med flödet Site status i repot BadBagel47/trythis-status. Domäner, DNS, brandvägg och delade nycklar går via trythis-infra-sessionen. Dependabot-varningar går inte att läsa härifrån (listan kommer tom, inställnings-API:t svarar 403); kodskanning och hemlighetsvarningar likaså spärrade. Preetham-artikeln: users.cs.utah.edu tillagd i miljön 2026-12-20 (användarens ”Q3 ja”), men filen finns inte längre där (404); ADS svarar 403 för Schaefer.

- 2026-12-06: Playwright finns i miljön som `/opt/node-tools/node_modules/playwright/index.mjs` (sätt `PLAYWRIGHT_MODULE`) och Chromium som `/opt/pw-browsers/chromium` (`CHROMIUM_PATH`). `verify_surface_comparison` och `verify_performance_report` faller på en bildruta för mycket i viloläge även på bygget före F-079 steg 2A (tidskänsliga i mjukvarurenderaren).

- 2026-11-13: ESA:s Gaia-arkiv svarade 429 (”maximum number of jobs per user … (50)” för anonyma användare); `gaia.ari.uni-heidelberg.de` (samma Gaia DR3, radgräns 100 000) tillagd i miljön och använd för F-065.
- 2026-11-13: miljön fick även `irsa.ipac.caltech.edu`, `stpubdata.s3.us-east-1.amazonaws.com`, `casda.csiro.au` (DSS-speglar, F-063). CDS bildservrar (`alasky` för data, `alaskybis`) fungerar inte härifrån.
- 2026-11-13: miljön fick även `www.cosmos.esa.int`, `alasky.cds.unistra.fr`, `aladin.cds.unistra.fr`, `archive.stsci.edu` och `www.legacysurvey.org` (F-061/F-062). `alasky` fungerar; `archive.stsci.edu` ger certifikatfel genom proxyn.
- 2026-11-13: miljön ”noxari” fick tillgång till `cdsarc.cds.unistra.fr`, `tapvizier.cds.unistra.fr` och `gea.esac.esa.int` (F-061). Gaia-arkivet fungerar; CDS-värdarna svarar inte genom proxyn (tunneln stängs).
- 2026-11-12: GitHub GraphQL (`gh pr/issue list`) och Pages-API är spärrade via proxyn; REST fungerar. Schemalagd körning i workflow-filen nekades av behörighetsklassning.
- Molnmiljön ”noxari” har nätåtkomst till ESO, Open-Meteo, CelesTrak, Wikipedia/Commons (svenska Wikipedia nås inte från testmiljön; i appen fungerar den) och den publicerade sajten (godkänt av användaren).
- Klart: egen domän + Enforce HTTPS (användaren, 2026-11-12). Ersatt/inte behövd: daglig schemalagd publicering (F-042 hämtar ISS-data i appen).

## Dokumentkarta

| Dokument | Innehåll |
| --- | --- |
| [docs/design/dark-2026-11/README.md](docs/design/dark-2026-11/README.md) | UX-genomgång 2026-11-13 och designförslag ”Obsidian” (F-067–F-073) |
| [docs/proposals/F-065-gaia-deeper.md](docs/proposals/F-065-gaia-deeper.md) | Underlag för Gaia-stjärnor djupare än G 11 (F-065) |
| [docs/proposals/F-062-sky-imagery.md](docs/proposals/F-062-sky-imagery.md) | Underlag för djupzoom med himmelsbilder (F-062): källor, storlek, licens, integritet, alternativ |
| [docs/proposals/F-061-star-catalog.md](docs/proposals/F-061-star-catalog.md) | Underlag för katalog med svaga stjärnor (F-061 steg 2): antal, storlek, licens, rekommendation |
| [AGENTS.md](AGENTS.md) | Hänvisning till globala agentregler + projektregler |
| [BACKLOG.md](BACKLOG.md) | Buggar, funktioner, prioritet, körförslag, klart |
| [README.md](README.md) | Produktbeskrivning, start, data och licenser |
| [docs/HANDOFF_LOG.md](docs/HANDOFF_LOG.md) | Fullständig tidigare handoff-historik med testbevis |
| [docs/BACKLOG_HISTORY.md](docs/BACKLOG_HISTORY.md) | Äldre backlog-anteckningar |
| [src/generated/README.md](src/generated/README.md), [data/README.md](data/README.md) | Datakällor, versioner, licenser, generatorer |
| [docs/DEVELOPMENT_DIAGNOSTICS.md](docs/DEVELOPMENT_DIAGNOSTICS.md) | Utvecklarverktyg och testskript |
| [docs/DIRECTION_STABILITY.md](docs/DIRECTION_STABILITY.md), [docs/DAYLIGHT_DIRECTION_ANALYSIS.md](docs/DAYLIGHT_DIRECTION_ANALYSIS.md) | Telefonriktning, kompass, B-001 |
| [docs/PERFORMANCE_ANALYSIS.md](docs/PERFORMANCE_ANALYSIS.md), [docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md), [docs/PHONE_PERFORMANCE_ANALYSIS.md](docs/PHONE_PERFORMANCE_ANALYSIS.md), [docs/SURFACE_COMPARISON.md](docs/SURFACE_COMPARISON.md), [docs/SURFACE_REUSE_AND_TEST_DEFAULTS.md](docs/SURFACE_REUSE_AND_TEST_DEFAULTS.md), [docs/FIGURE_CACHE_AND_STARTUP.md](docs/FIGURE_CACHE_AND_STARTUP.md) | Prestanda (B-004) och mätningar |
| [docs/GPU_RENDERING.md](docs/GPU_RENDERING.md), [docs/GPU_PROTOTYPE.md](docs/GPU_PROTOTYPE.md) | GPU-ritning och prototyp |
| [docs/SHARE_PREVIEWS.md](docs/SHARE_PREVIEWS.md) | Delningssidor (F-006) |
| [docs/FUNCTIONAL_REVIEW.md](docs/FUNCTIONAL_REVIEW.md), [docs/FEATURE_GAP_ANALYSIS_2026-11.md](docs/FEATURE_GAP_ANALYSIS_2026-11.md), [docs/FULLSCREEN_PLAN.md](docs/FULLSCREEN_PLAN.md) | Granskningar och planer |
| [docs/design/](docs/design/), [docs/measurements/](docs/measurements/) | Designskisser och mätfiler |
