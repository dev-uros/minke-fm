# MinkeFM – plan poboljšanja

Predlozi iz pregleda koda (2026-10-23). Poređano po odnosu korist / trud.

## 1. Sitnice koje se primete svaki dan

- [x] **Pamćenje poslednje stanice i jačine zvuka**
  `streamVolume` uvek kreće od `1`, a `getStations()` na svakom pokretanju pušta
  `DEFAULT_GENRE`. Sačuvati poslednju stanicu i jačinu u localStorage (kao
  `useFavorites.ts`) i na startu nastaviti od njih. Mesto: `src/services/useStream.ts`.

- [x] **Media tasteri na desktopu (F7/F8/F9, slušalice, Control Center)**
  Android ima MediaSession, desktop nema. U webview-u dodati `navigator.mediaSession`:
  `setActionHandler('play' | 'pause' | 'nexttrack' | 'previoustrack')` i metadata iz
  `nowPlaying` (pesma, izvođač, omot) ili ime stanice kad pesma nije potvrđena.

- [x] **"Previous" kao istorija, ne jedan korak**
  `previousStation` čuva samo jednu stanicu, pa dva "previous" zaredom skaču tamo-vamo.
  Zameniti malim stekom (10–20 stanica).

## 2. Nove funkcije

- [x] **Sleep timer** – taster T (15 / 30 / 60 / 90 min), stišavanje zadnjih 30 s, klikabilan indikator. Na telefonu dugme ☾, tajmer radi u Kotlin servisu.

- [x] **Istorija pesama** – lista potvrđenih `Artist – Song` (sa albumom/omotom gde postoji),
  uz kopiranje ili link. Ulaze samo pesme koje su prošle `classifyTitle`, da ostane
  pravilo "tačno ili ništa".

- [x] **Rezervni spisak: favoriti + top 20 stanica po žanru, spakovan uz aplikaciju**
  `src/assets/fallback-stations.json`, pravi se sa `npm run fallback:stations` (proverava
  da stanice stvarno sviraju). Žanr koji nije keširan odmah krene sa favoritima iz tog
  žanra + spiskom, pa se pun spisak zameni kad stigne. Ako radio-browser ne radi, ostaje
  na tom spisku. Od 2026-11-19 se osvežava sam: GitHub Actions svakog ponedeljka pravi novi
  spisak (žanrovi i, po 10, zemlje; `.github/workflows/fallback-stations.yml`) i commituje
  ga; sajt ga objavljuje na `/stations.json`, a aplikacija ga preuzima jednom nedeljno
  (`useRemoteFallback.ts`). Spakovani fajl ostaje za prvo pokretanje bez interneta.

### Sledeći update (dogovoreno 2026-12-08)

Sve ovo izlazi kao **jedan update** (odlučeno 2026-12-08), posle 1.0.1.

**Gde smo stali (2026-12-08 uveče):**

| Stavka | Stanje |
|---|---|
| „Other“ u oba spiska + pretraga svih stanica po imenu | urađeno |
| Scena pozadine `other`; pozadina pod zemljom po tagovima stanice | urađeno |
| Broj stanica u izboru žanra jednak onom na kasetici | urađeno |
| Brojač slušanja (nativan na Androidu i iOS-u) | urađeno |
| Ekran „Listening stats“ sa bedževima po temi | urađeno |
| iOS build pod Xcode-om 27.2 (`swift-rs` 1.0.9) | urađeno |
| Molba za ocenu (3 h i 3 različita dana, jednom po verziji) | urađeno; pravi prozor viđen samo na iOS simulatoru |
| Deljenje jedne stanice linkom `https://minkefm.fifthguild.com/s/<id>` | urađeno; Apple profil i Play otisak sređeni; čeka proveru na telefonima |
| Yurd FM reklama u naslovu (`classifyTitle` odbija reklame i telefonske brojeve) | urađeno |
| Prijavljivanje klikova | odustali |
| Jedan strim pod mnogo imena („# TOP 100 DJ CHARTS…“) spojen u jedan unos | urađeno |

**Pre objave:**
- Provera na uređajima: ekran sa bedževima, „Other“ i pretraga gledani su samo u probnom
  pregledaču; brojač je meren na emulatoru i simulatoru, ne na pravom telefonu (na iOS-u nisu
  probani jačina nula i pauza).
- iOS arhiva za App Store pod Xcode-om 27.2: **napravljena 2026-12-08** (1.0.1, build 12, novi
  profil sa Associated Domains). Release build traži Rust dodatak `llvm-tools`
  (`rustup component add llvm-tools`); bez njega linkovanje pada na „Undefined symbols
  _init_plugin_player…“. Posle instalacije treba `cargo clean --release --target
  aarch64-apple-ios -p tauri -p tauri-plugin-opener -p minke-fm`. Log prijavi 166 upozorenja
  „duplicate symbol“ (Tauri Swift kod je i u `tauri` i u našem paketu); isti takav release build
  na simulatoru se pokreće, svira i broji, pa su bezopasna.
- Mac test build 2026-12-08: `dist-appstore/MinkeFM-1.0.1-2.pkg` (universal, novi profil
  b9b7ab0b), za TestFlight preko Transportera.
- Test buildovi 2026-12-08, oba 1.0.1, za interno testiranje i TestFlight: iOS arhiva 12;
  Android AAB 1012 (uploadovan, bez ponovnih pokušaja pri otvaranju linka) pa 1013 (sa njima).
  Zatim Android 1014 i iOS 13, sa deljenom stanicom pod svojim žanrom.
- Verzija **1.1.0** od 2026-12-08 (odlučeno istog dana), na svim platformama. Buildovi 1.1.0:
  Android 1015, iOS 14, Mac 3; Linux i Windows preko tagova `linux-v1.1.0` / `windows-v1.1.0`.
  Android je na internom testiranju, iOS i Mac na TestFlightu. **Linux i Windows 1.1.0 su
  objavljeni** i sajt vodi na njih. Tagovi su jednom pomereni (prvi buildovi nisu imali ispravku
  žanra za pretragu), od čega su izdanja na GitHubu postala nacrti i morala ručno da se objave.
- Molba za ocenu: na Androidu i Macu pravi prozor još niko nije video. Android se vidi tek na
  kopiji instaliranoj iz Play-a (interno testiranje), Mac tek na kopiji iz App Store-a.
- Deljenje, da link otvara aplikaciju a ne sajt:
  - **Apple: urađeno 2026-12-08.** Associated Domains uključen na App ID-u, oba profila
    ponovo napravljena. Novi iOS profil („MinkeFM App Store“, a25cfd91) je instaliran, novi Mac
    profil je u `src-tauri/macos/embedded.provisionprofile`. Arhiva sa njim još nije pravljena.
  - **Google: urađeno 2026-12-08.** Otisak ključa iz Play Console (90:FA:76…87:79) je u
    `site/public/.well-known/assetlinks.json`, uz ključ za sideload. Play pokazuje i „Previous
    app signing keys“ (26. 10. 2026, 0 % instalacija); ako taj ima drugačiji otisak, dodati i njega.
  - Sajt je objavljen 2026-12-08: `/s/<id>` i oba fajla u `/.well-known/` se služe ispravno.
- Ako 19,5 MB za „Other“ pod žanrovima smeta na telefonu: CSV oblik je upola manji.

Detalji svake stavke su niže u ovom spisku.

- [x] **„Other“ u oba spiska + pretraga svih stanica po imenu** (2026-12-08, još nije
  objavljeno). Povod: Antenne Vorarlberg Classic Rock i dalje radi, ali joj je
  zapis 2026-10-12 ostao bez tagova, pa je nije bilo ni u jednom žanru.
  - **Genres → Other** (`other:genre`): stanice bez ijednog taga, 17.396 u direktorijumu
    (četvrtina svih), 16.079 posle izbacivanja duplikata. **Countries → Other**
    (`other:country`): stanice bez zemlje, 1.133 (1.005 posle duplikata). Time je i onih 806
    stanica koje nisu imale ni tag ni zemlju (Radio 538, Al Jazeera Arabic…) prvi put dostupno.
  - radio-browser ih vraća direktno: `bytagexact/` i `bycountrycodeexact/` sa praznom
    vrednošću. Ključevi i putanje su u `src/services/otherStations.ts`; sve ostalo (keš,
    rezervni spisak, next/previous, omiljeni) radi kao za zemlje.
  - Spisak bez taga je 19,5 MB u jednom odgovoru (server ne kompresuje), pa ima duži rok
    čekanja (180 s) i keš od 7 dana umesto 12 h. Učitava se tek kad neko otvori „Other“;
    dotle svira 20 stanica iz rezervnog spiska. CSV oblik istog odgovora je upola manji
    (izmereno 0,55 MB naspram 1,14 MB na 1.000 stanica), ako ovo bude smetalo na telefonu.
  - Nedeljni posao pravi i ta dva spiska (po 20). `npm run fallback:stations -- <ključ…>`
    osvežava samo navedene ključeve.
  - **Pretraga po imenu**: u listi stanica, čim se nešto ukuca (bar 3 slova), poslednji red je
    „Search all stations for …“ (ili Enter). Pita server
    (`/json/stations/search?name=<najduža reč>`, do 300), a redosled reči i ostale reči sređuje
    `search.ts`. Server ne razlikuje velika slova ni akcente, ali ne prašta greške u kucanju.
    Nađena stanica se vodi pod žanrom iz kog je tražena, pa „sledeća“ nastavlja tamo.
  - Nova scena pozadine `other` (desktop): predajnik na brdu, globus sa signalima, skala
    starog radija (`src/backdrops/other/`).
  - Pozadina pod zemljom ide po tagovima stanice koja svira (prvi tag koji pripada nekoj
    sceni), a bez takvog taga dobija scenu `other`. Ranije je svaka zemlja dobijala scenu
    country muzike, jer je pravilo hvatalo reč „country“ iz ključa `country:rs`. Stanice
    zato sada pamte i svoje tagove (`FormattedStation.tags`); ranije sačuvane ih nemaju dok
    se spisak ne osveži.
  - Omiljena stanica iz drugog žanra: pozadina sada prati ono što svira, a kasetica više ne
    piše „(0)“. Spisak se uzima iz keša; ako ga nema, desktop ga učita, a telefon i dalje
    čeka dok ne zatreba (mobilni internet).

- [x] **Broj stanica u izboru žanra jednak onom na kasetici** (2026-12-08, opcija (a)) – izbor
  žanra je prikazivao broj za tačan tag (`/json/tags`: rock 2.846, gypsy 3), a lista se učitava
  sa `bytag/`, što hvata svaki tag koji sadrži tu reč (rock 4.414 posle duplikata, gypsy 5).
  Lista je ostala široka; stvaran broj se pamti čim se spisak učita, iz mreže ili iz keša
  (`src/services/useStationCounts.ts`), i prikazuje umesto broja iz direktorijuma. Važi i za
  zemlje (Serbia 396 → 365) i za oba „Other“, koji ranije nisu imali broj. Žanr koji svira
  uzima broj pravo sa liste. Žanr koji nikad nije otvoren i dalje pokazuje broj direktorijuma.

- [x] **Jedan strim pod mnogo imena** (2026-12-08) – prijava: stanice tipa
  „# TOP 100 DJ CHARTS…“ nikad ne zasviraju.
  - Izmereno: svaki host na `rautemusik.fm` i `breakz.fm` (i žanrovski kanali) preusmerava na
    istu adresu, `stream.0nlineradio.com/trending-charts`, a ona te večeri vraća 404. U
    direktorijumu ih je 39 pod „pop“ i 33 pod „techno“ (10 među prvih 30).
  - Aplikacija mrtvu stanicu preskoči za oko 3 s (mereno na emulatoru), ali deset zaredom
    izgleda kao da nikad ne zasvira.
  - `formatStations` sada razlikuje strimove po `streamKey`: adresa bez parametara za praćenje
    (`ref`, `utm_*`…), a ta dva domena se vode kao jedan strim. Ostaje jedan unos po spisku,
    najslušaniji: pop 37 → 1, techno 31 → 1.
  - Spakovani spisak je prečišćen istim pravilom (161 kopija manje u 38 spiskova), pa ga
    preko sajta dobijaju i postojeće instalacije.
  - Druga porodica istog operatera (`0nlineradio.radioho.st`, `stream.0nlineradio.com`, 35
    adresa) te večeri je takođe vraćala 404, ali to su različiti strimovi: ostaju, preskaču se
    pojedinačno. Nedeljni posao ih izbacuje iz spiska ako su mrtvi u ponedeljak.

- ~~**Prijavljivanje klikova radio-browser-u**~~ – odustali 2026-12-08 („ne mora“). Bio bi to
  poziv na `/json/url/{stationuuid}` kad stanica krene da svira.

- [x] **Molba za ocenu u aplikaciji** (2026-12-08) – sistemski prozor za
  ocenu: In-App Review na Androidu, StoreKit na iOS-u i u Mac App Store kopiji. Linux, Windows
  i Mac kopija van prodavnice ne pitaju ništa.
  - Prag (potvrđen 2026-12-08): **3 h slušanja ukupno i 3 različita dana**, jednom po verziji
    aplikacije. Dan se računa kad stranica vidi da je ukupno vreme poraslo tog dana.
  - Trenutak: stanica svira bez prekida 30 s, aplikacija je ispred, ništa nije otvoreno preko
    (modal ili toast). Na desktopu prozor mora da ima fokus. Time otpadaju prvo pokretanje,
    povezivanje i trenuci posle greške.
  - Jedan pokušaj po pokretanju. Ako prodavnica ne primi zahtev, verzija nije potrošena i
    pokušava se pri sledećem pokretanju. Sistem i kad primi zahtev sam odlučuje da li prikazuje
    prozor (Apple najviše 3 puta godišnje).
  - Logika: `src/services/useReviewPrompt.ts` (localStorage `minke-fm:review:v1`), komanda
    `request_review` u `lib.rs`; Android `PlayerPlugin.requestReview` (biblioteka
    `com.google.android.play:review`), iOS `PlayerPlugin.requestReview`, Mac `src-tauri/src/review.rs`
    (pita samo ako kopija ima `_MASReceipt`).
  - Proba: build sa `VITE_REVIEW_TEST=1` spušta prag na 1 min, 1 dan i 10 s mira. Nikad za
    objavu.
  - Provereno: 14 testova logike; iOS simulator – prozor „Enjoying MinkeFM?“ se pojavio;
    Android emulator – zahtev stiže do Play biblioteke i vraća „nije primljeno“ jer emulator
    nema pravi Play Store; Mac – samo test da StoreKit ima klasu i poruku.
  - iOS simulator, drugo pokretanje iste verzije: svirala 2,5 min, prozor se nije pojavio
    (brojač je za to vreme porastao sa 180 na 364 s).

- [x] **Brojač slušanja** (2026-12-08) – osnova za achievemente i molbu
  za ocenu. Broji samo vreme dok se stvarno čuje: zvuk ide i jačina je iznad nule. Upisuje se
  čim se ispuni minut, i odmah pri pauzi ili promeni stanice.
  - Vodi se po „tagu“ `žanr|zemlja` (`rock|DE`): stanica puni žanr pod kojim je puštena i
    zemlju iz koje emituje; puštena kroz zemlju puni samo zemlju (`|RS`). Sabiranje u ukupno /
    po žanru / po zemlji je u `src/services/useListening.ts` (`listeningStats`).
  - Android: `ListeningLedger.kt` uz `PlaybackService`, SharedPreferences `listening`. iOS: u
    `PlayerPlugin.swift`, UserDefaults `listening.ledger`. Oba gledaju i jačinu telefona
    (proverava se na 10 s, jer tasteri za jačinu ništa ne javljaju). Desktop: po pomeranju
    `currentTime` `<audio>` elementa, localStorage `minke-fm:listening:v1`.
  - Stanice sada pamte kod zemlje (`FormattedStation.countryCode`); za stare omiljene se kod
    jednom dovuče iz direktorijuma (`lookUpCountryCode`).
  - Izmereno: desktop (probni pregledač, lokalni strim): minut upisan na 60 s, 30 s na jačini 0
    i 20 s pauze nisu ubrojani. Android emulator: 130 s zaključan ekran ubrojano, jačina
    telefona 0 staje, vraćanje nastavlja, pauza sa zaključanog ekrana upisuje odmah. iOS
    simulator: 180 s ubrojano, uključujući pozadinu; jačina 0 i pauza tamo nisu probani.
  - iOS build pod Xcode-om 27.2 tada nije prolazio (rešeno istog dana, vidi „Usput, nije
    hitno“ u §4), pa je za ovaj test aplikacija sklopljena ručno Xcode-om 26.3.
  - Još nema ekrana: podaci se skupljaju, prikaz dolazi sa achievementima.

- [x] **Achievementi / ekran „Listening stats“** (2026-12-08) – „fun
  stats“, ne takmičenje. Bedž za svaki žanr iz kataloga (+ Other, + ručno ukucani koji su
  slušani) i svaku zemlju iz izbora (+ Other), plus jedan za ukupno slušanje. Pet nivoa:
  30 min, 3 h, 10 h, 30 h, 100 h (ukupno: 10, 50, 100, 250, 500 h).
  - Prikazani su svi, sa napretkom; slušani su prvi, po vremenu. Klik otvara detalje: vreme,
    koliko fali do sledećeg nivoa, i spisak nivoa sa datumom kad je koji dostignut.
  - Bedž se crta iz izabrane teme (`AchievementBadge.vue`): nalepnica kasete (desktop i
    Cassette), mesingana pločica (Transistor), ploča (Turntable), displej tjunera (Hi-fi),
    piksel pločica (Pocket LCD). Nivo se vidi kao 1–5 oznaka, ne samo bojom.
  - Ulaz: na telefonu dugme sa medaljom u gornjem levom uglu; na desktopu taster **S** i
    „· X h listened“ pored statusa. Novi nivo javlja toast dok je aplikacija otvorena.
  - Datumi nivoa se čuvaju u localStorage (`minke-fm:achievements:v1`), po trenutku kad ih
    stranica vidi; na telefonu to može biti malo posle stvarnog trenutka (brojanje ide i sa
    zaključanim ekranom, stranica ne).
  - Logika: `src/services/useAchievements.ts`. Provereno u probnom pregledaču na desktopu i
    u svih pet tema; na emulatoru i simulatoru ekran nije gledan.

- [x] **Deljenje stanice** (2026-12-08) – jedna stanica, kao link
  `https://minkefm.fifthguild.com/s/<stationuuid>`. U linku nema ničeg o pošiljaocu i nema servera.
  - Slanje: na telefonu strelica pored zvezdice otvara sistemski meni za deljenje (tekst
    „<ime> on MinkeFM“ + link). Na desktopu taster **C** ili ista strelica kopira link.
  - Prijem: sistem predaje link aplikaciji (`RunEvent::Opened`, `src-tauri/src/share.rs`), stanica
    se traži po id-u (`fetchStationById`) i pušta po istom pravilu kao stanica nađena pretragom
    svih stanica (`genreForStation` u `useGenres.ts`): ako pripada žanru ili zemlji koji su
    otvoreni, ostaje tu; inače ide pod svoj žanr – prvi njen tag koji postoji u izboru žanrova
    (ili ga sadrži), a ako takvog nema, „Other“. Prvobitno su se obe vodile pod žanrom koji je
    bio otvoren, pa je kasetica pisala „classical“ dok svira rok stanica, i vreme slušanja se
    brojalo pogrešnom žanru (prijavljeno na probi 2026-12-08). Međuverzija „inače prvi tag“
    je na emulatoru dala „california (0)“ za Radio Paradise, pa je zamenjena sa „Other“.
    Radi i kad je aplikacija bila ugašena: link čeka dok se stranica
    ne javi (`take_shared_station`). Logika na strani: `src/services/useSharedStation.ts`.
  - Android: dva filtera u manifestu, https (`autoVerify`) i `minkefm://s/<id>`. iOS: Associated
    Domains `applinks:minkefm.fifthguild.com` i šema `minkefm`.
  - Sajt: `site/src/pages/s/index.astro`, jedna strana za sve stanice (`public/_redirects`),
    ime stanice pita radio-browser iz pregledača; na telefonu ima dugme „Open in MinkeFM“
    (`minkefm://`). `public/.well-known/` drži Apple i Android fajl. Privacy strana dopunjena.
  - Desktop samo pravi link; otvoren na računaru, link vodi na stranu sajta, a stanica se
    nađe pretragom po imenu. Otvaranje desktop aplikacije iz linka se ne radi (odlučeno
    2026-12-08).
  - Provereno: testovi (Rust 3, strana 12); sajt lokalno kroz wrangler (`/s/<id>` 200, Apple
    fajl kao JSON); Android emulator – link otvara i ugašenu i pokrenutu aplikaciju i pušta
    stanicu, meni za deljenje se otvara; iOS simulator – meni za deljenje se otvara, a link
    poslat pokrenutoj aplikaciji pušta stanicu (FIP, sa toastom „Shared station“).
  - Traženje stanice iz linka obilazi servere direktorijuma tri puta (pauze 2 i 4 s): te
    večeri su oba vraćala 503 u naletima, pa je link bez toga povremeno završavao porukom
    „Could not reach the station directory“.
  - Nije provereno: https link bez potvrde na pravom telefonu (traži objavljen sajt i korake
    iz „Pre objave“); na iOS-u link koji pokreće ugašenu aplikaciju (simulator za `minkefm://`
    traži ručnu potvrdu „Open“).

- [ ] **Deljenje omiljenih ("mikstejp")** – napravljeno pa skinuto 2026-11-19 na zahtev, za
  kasnije. Ideja: omiljene kao link + QR (ime trake i uuid-ovi stanica iza `#`, bez servera),
  uvoz lepljenjem linka. Bez deep linka (Universal Links / App Links / `minkefm://`) je
  nezgrapno: link se otvara u browseru, pa se ručno lepi u aplikaciju; kad se vrati, ide
  zajedno sa deep linkom. Kod nije sačuvan (nikad nije commitovan).

- [ ] **Izvoz / uvoz favorita** (JSON fajl) – sada su samo u localStorage-u; reset webview-a
  ili nova mašina ih briše.

- [x] **Radio po zemljama** (2026-11-19) – kartica "Countries" u izboru žanra, sa
  "Spin the globe". Zemlja je "žanr" sa ključem `country:rs` (`src/services/useCountries.ts`),
  pa keš, rezervni spisak, next/previous i omiljeni rade bez izmena.

## 3. Sajt + privacy policy (preduslov za App Store i Google Play)

- [ ] **Promo sajt u `site/`, po uzoru na `fifth-notebook/site`** – *napravljen lokalno
  2026-11-19 (vidi `site/README.md`), Lighthouse 100 svuda; ostaje deploy na Cloudflare,
  Web Analytics, linkovi ka prodavnicama i privacy URL u App Store Connect / Play Console.* – Astro (statičan),
  Cloudflare Workers sa static assets, deploy na push. Stilizovan u duhu aplikacije
  (fontovi i skinovi iz `style.css`, pixel backdrop animacije kao pozadina), ne generički
  šablon. App Store Connect i Play Console traže URL privacy policy-ja, pa ovo blokira
  objavu.

  **Plan:**
  1. **Kostur** – `site/` sa `astro.config.ts` (`site` iz `SITE_URL`, sitemap,
     `inlineStylesheets: 'always'`, `scopedStyleStrategy: 'class'`), `wrangler.jsonc`
     (samo `assets`, bez Worker-a, jer nema waitliste), `public/_headers`, favicon iz
     `app-icon.png`. `src/constants.ts` za ime, tagline, opis, kontakt, linkove ka prodavnicama.
  2. **Izgled** – izabrati jedan skin kao lice sajta (ili smenu skinova kao "probaj"
     element); pozadina je pravi canvas backdrop iz aplikacije, ne video.
  3. **Strane:**
     - `index.astro` – hero (ime, tagline, telefon), šta radi (žanrovi, hiljade
       stanica, "tačno ili ništa" naslovi pesama, istorija, sleep timer, kontrole sa
       zaključanog ekrana, skinovi), dugmad za App Store i Google Play, footer.
       Promovišu se **samo mobilne verzije** – desktop se za sada ne pominje.
     - `privacy.astro` – politika **aplikacije** (i sajta).
     - `og.astro` – slika za deljenje linka (1200×630).
  4. **Screenshotovi iz same aplikacije** – Playwright `shots.config.ts` kao u
     fifth-notebook-u, samo telefon (430×932 @3x), po jedan za svaki skin, upis u
     `src/assets/shots`. Ništa crtano rukom.
  5. **Cloudflare** – projekat `minke-fm-site`, custom domain `minkefm.fifthguild.com`,
     Web Analytics bez kolačića, Git integracija za deploy.
  6. **Povezivanje** – privacy URL u App Store Connect i Play Console, link na sajt u
     README-u i `Cargo.toml`/`tauri.conf.json` metapodacima.

  **Šta privacy tekst mora tačno da kaže** (provereno u kodu 2026-11-19; uz ovo i
  iTunes Search API za omot i LRCLIB za tekstove, oba dobijaju izvođača i naslov):
  - Nema naloga, analitike ni reklama u aplikaciji; ništa se ne šalje nama.
  - Lokalno (localStorage/IndexedDB, samo na uređaju): favoriti, poslednja stanica i
    jačina, istorija pesama, keš stanica i žanrova, izabrani skin.
  - Treće strane koje uređaj kontaktira direktno: radio-browser.info API (spisak stanica;
    vidi njihovu IP adresu), sami radio serveri dok svira (IP, kao bilo koji stream).
    Google Fonts više ne: fontovi su od 2026-11-19 spakovani u aplikaciju (`src/fonts.ts`).
  - Sajt: samo Cloudflare Web Analytics i logovi hosta.

  **Odlučeno (2026-11-19):**
  - Domen: `minkefm.fifthguild.com`
  - Kontakt (sajt i privacy): `uros.minic@fifthguild.com`
  - Jezik: samo engleski
  - Sajt promoviše samo iOS i Android. Desktop dolazi kasnije, kao posebna sekcija.

## 4. Objava u prodavnicama (produkcija)

Plan od 2026-11-19. Stanje: TestFlight build 5 i Play internal testing 1003 rade; sajt i
privacy (https://minkefm.fifthguild.com/privacy/) su živi. App Store ID: 6827227577.

### A. Odluke pre svega (5 min)
- [x] **Verzija za objavu: 1.0.0**, prva produkcijska (odlučeno 2026-11-19). Menja se
      `version` u `src-tauri/tauri.conf.json` i `CFBundleShortVersionString` u
      `gen/apple/minke-fm_iOS/Info.plist` (Android versionName ide iz tauri.conf). Build
      brojevi nastavljaju da rastu: iOS 11, Android 1009.
- [x] **iPad**: samo iPhone za prvu verziju (`TARGETED_DEVICE_FAMILY = 1`, postavljeno
      2026-11-19). Telefonski raspored se na iPadu razvuče; iPad i dalje instalira aplikaciju
      u iPhone veličini. Prava iPad verzija kasnije.
- [x] **Web Analytics na sajtu**: ne treba; rečenica sklonjena sa privacy strane.
- [x] **Google Play nalog**: organizacioni (Fifth Guild, sa D-U-N-S brojem), pa zatvoreno
      testiranje sa 12 testera / 14 dana **ne treba**; produkcija ide direktno.

### B. Priprema (radim ja, ti pregledaš)
- [ ] Tekstovi za prodavnice (engleski): naziv, podnaslov (iOS, 30 znakova), kratak opis
      (Play, 80), pun opis (do 4000), ključne reči (iOS, 100), promo tekst, "What's new".
- [ ] Slike za App Store: iPhone 6.9" (1320×2868, iPhone 17 Pro Max simulator), 3–6 komada
      (+ iPad 13" ako ostaje iPad).
- [ ] Slike za Play: telefon (9:16, Android emulator), 2–8 komada; ikonica 512×512;
      feature graphic 1024×500.
- [ ] Verzija 1.0.0, novi iOS build (6) i AAB (1004), commit + push.

### C. App Store Connect (radiš ti, idemo zajedno)
1. [ ] App Information: kategorija **Music**, Content Rights: aplikacija pušta tuđe javne
       radio strimove (ne snima i ne skida) → odgovor "Yes" uz kratko objašnjenje.
2. [ ] Pricing: besplatno, sve zemlje.
3. [ ] App Privacy: **Data Not Collected**; Privacy Policy URL = privacy strana.
4. [ ] Age Rating upitnik (radio može da pusti pesme sa psovkama → "Infrequent/Mild").
5. [ ] Verzija 1.0.0: slike, opis, ključne reči, Support URL (https://minkefm.fifthguild.com/),
       kontakt za review, napomena za reviewer-a (nema naloga, sve radi bez prijave).
6. [ ] Izabrati build 6 → **Add for Review** → Submit. Izdavanje: ručno ili automatski po odobrenju.
       Enkripcija je već odgovorena u Info.plist (`ITSAppUsesNonExemptEncryption = false`).

### D. Google Play Console (radiš ti, idemo zajedno)
1. [ ] Store listing: naziv, kratak i pun opis, ikonica, feature graphic, slike telefona,
       kategorija **Music & Audio**, kontakt email, website.
2. [ ] App content: Privacy policy URL; Ads: ne; App access: sve dostupno bez prijave;
       Content rating (IARC upitnik); Target audience: 13+ (ne deca); News app: ne;
       **Data safety**: ništa se ne prikuplja ni ne deli, saobraćaj je šifrovan (HTTPS gde stanica podržava).
3. [ ] **Foreground service** deklaracija: `mediaPlayback` – opis "plays the radio station the
       user started, with controls in the notification"; možda traže kratak video (snimiću ga sa emulatora).
4. [ ] Production → Create release → AAB 1004 (ili promote iz internal testing-a) → release notes
       → zemlje → Review and roll out.

### STANJE (2026-11-19 uveče): poslato na review, čekamo

| | Build | Status | Izlazak |
|---|---|---|---|
| App Store | 1.0.0 (11), samo iPhone | Waiting for Review | **ručno**: posle odobrenja klikni *Release this version* |
| Google Play | 1.0.0 (1011) | Changes in review | **sam**, čim Google odobri (Managed publishing nije moglo pre prve objave) |
| Mac App Store | 1.0.0 (1), universal | **Odobreno 2026-11-29** (poslato 2026-11-24) | **ručno** – pustiti u App Store Connectu |

**2026-11-24:** iOS 1.0.0 je odobren ("Ready for Distribution"). Mac verzija je dodata kao
platforma u isti App Store Connect zapis: sandbox (`src-tauri/macos/Entitlements.plist`),
build `scripts/build-mac-appstore.sh` (konfiguracija `src-tauri/tauri.appstore.conf.json`,
build broj podići pre svakog upload-a), upload preko Transporter-a. Tekstovi i notes su u
`store/LISTING.md`, a screenshotovi u `store/mac-app-store/`.
Primećeno: Yurd FM (Azerbejdžan) prikazuje reklamu "Reklam — Yerləşdirmək üçün (+994) …"
kao naslov pesme; `classifyTitle` treba da je odbije.

Urađeno: B (tekstovi i slike u `store/`, `store/LISTING.md`), C i D u celosti. Tag `v1.0.0`
je na commitu 1.0.0 (iOS 11); Android je posle toga morao na 1010 (16 KB poravnanje,
`src-tauri/build.rs`) pa 1011 (portrait nije obavezan, AndroidManifest).

**Kad stigne mail:**
- Odbijanje ili pitanje (Apple: App Store Connect → App Review; Google: Inbox / Policy status)
  → nalepiti tekst, rešavamo. Spremni odgovori: prava na sadržaj i napomena za recenzenta
  (Apple), foreground service `mediaPlayback` (Google), sve u `store/LISTING.md`.
- Odobreno → korak E ispod.

**Usput, nije hitno:**
- Ime prodavca na App Store-u je "Uro Mini" (sistem je izbacio š/ć): zatražiti od Apple
  podrške promenu u "Uros Minic" (Contact Us → Membership and Account).
- Android: prikaz ostane na "Connecting..." ako se webview ponovo učita dok servis već svira
  (viđeno samo veštački, pri slikanju); proveriti posle objave.
- Provera pre objave (skripta): poravnanje .so, manifest (portrait, AD_ID, cleartext),
  brojevi verzija, potpis, da sledeći update prođe bez vraćanja.
- Do aprila 2027: macOS Tahoe 26.6+ i Xcode 27 (Apple traži iOS 27 SDK).
- **iOS build pod Xcode-om 27.2: rešeno 2026-12-08.** `tauri ios build` je padao u build
  skripti `tauri` crate-a dok prevodi svoj Swift paket („clang dependency scanning failure …
  AppKit“). Uzrok je bio `swift-rs` 1.0.7; sa 1.0.9 (`cargo update -p swift-rs`, zahtev podignut
  u `Cargo.toml`) redovni build prolazi pod Xcode-om 27.2. Keš Swift paketa
  (`target/aarch64-apple-ios*/*/build/*/out/swift-rs`, oko 1,7 GB) obrisan je istog dana; nije
  potvrđeno da je brisanje bilo potrebno, ispravka je bila sama verzija. Stavka „Xcode 27“ iznad je
  time gotova za build; ostaje objava sa iOS 27 SDK-om do aprila 2027.

### E. Posle odobrenja
- [ ] Linkovi u sajtu (`site/src/constants.ts` → `STORES`): App Store
      `https://apps.apple.com/app/id6827227577`, Play
      `https://play.google.com/store/apps/details?id=com.fifthguild.minkefm` → push (sajt se sam deployuje).
- [ ] Zvanični App Store / Google Play bedževi na sajtu umesto "Coming soon" dugmadi.

### F. Linux (2026-11-24)
- [x] Tray na Linuxu je meni (appindicator ne javlja klik), GStreamer zavisnosti u .deb/.rpm,
      AppImage nosi svoj GStreamer. Provereno u Dockeru na čistom Ubuntu 22.04 i Fedori 41,
      x86_64 i arm64: zvuk, tray, MPRIS, single instance (`bash scripts/linux/test-linux.sh [amd64]`).
- [x] Drugar testirao x86_64 na pravoj mašini: sve radi.
- [x] Build: `.github/workflows/linux.yml` na tag `v*` ili `linux-v*` → GitHub Release.
- [x] Link "Linux" na sajtu (`site/src/constants.ts` → `LINUX`; nova verzija = novi tag + izmena tamo).
- [ ] Store: Flathub (Flatpak manifest + PR na flathub/flathub, ljudski review), možda Snap.

## 5. Održavanje

- [ ] **README** – zameniti Tauri šablon pravim opisom (šta je, kako se pokreće, Android build).
- [ ] **`Cargo.toml` metapodaci** – `description = "A Tauri App"`, `authors = ["you"]`.
- [ ] **Testovi na frontendu** (Vitest) – bar `classifyTitle` iz `useNowPlaying.ts` i
  `skipDeadStation` iz `useStream.ts` (indeksi posle `splice`).
- [ ] **CSP** – `"csp": null` u `src-tauri/tauri.conf.json`; postaviti pre deljenja aplikacije.
- [ ] **Auto-update** (`tauri-plugin-updater`) – samo ako aplikacija ide drugima.

## 6. Promocija (start 2026-11-27, 8 downloada)

Pravilo: jedno mesto po jedno, ne više istog dana (pravila protiv cross-posta), i odgovarati na
komentare prvih par sati. Slika sa svih 5 dekova: `store/promo/minkefm-decks.png`.

### Objavljeno
| Datum | Gde | Šta | Napomena |
|---|---|---|---|
| 2026-11-27 | r/droidappshowcase | Android, flair Promo, slika 5 dekova | 1 objava nedeljno; repost u r/ShowYourApp, r/promoteMyApp, r/ShowMeYourApps preskočen |
| 2026-11-27 | AlternativeTo | Android, iPhone, Linux; Fifth Guild; 4 slike; 6 alternativa (TuneIn, Radio Garden, Transistor, radio.net, myTuner, Goodvibes) | Normal queue (može mesecima); prioritet $25 / $35 nije plaćen. Mac platforma se ne dodaje (odlučeno 2026-12-01: unos ionako čeka u redu mesecima) |
| 2026-11-27 | r/linuxmint | Linux (.deb/rpm/AppImage), flair Discussion, desktop slika bez macOS trake (`store/promo/linuxmint-deck.png`) | Bez licence u repou: ne pisati „open source“, nego „source available“. Prazan prozor → `WEBKIT_DISABLE_DMABUF_RENDERER=1` |
| 2026-12-01 | r/macapps, megathread „The App List - December, 2026" | Mac, PCP format (slika, Problem, Comparison: Broadcasts i Radio Garden, Pricing, sajt + Mac App Store) | Računa se u limit od 30 dana (pravilo 3): sledeća promocija tamo najranije 2026-12-31. Top 3 meseca dobijaju glavni feed |
| 2026-12-01 | r/iosapps, megathread „The App Shelf - December 2026" | iPhone, traženi format (ime + App Store link, Pricing, What it does, What makes it different: TuneIn, myTuner, Radio Garden, Developer disclosure), slika 5 dekova | Samo App Store link (pravilo: official links only). Top 3 meseca dobijaju poziv u glavni feed |
| 2026-12-03 | r/ShowMeYourApps | iPhone + Android, kratka lična objava („little fun side project"): 172 žanra, skoro 200 zemalja, spin the globe, retro dekovi, besplatno; App Store + Google Play link; pitanje koji dek i ideje za novi | Posebna objava, ne repost. Pravila: samo mobilne aplikacije (Mac i Linux nisu pomenuti), bez AI sadržaja |
| 2026-12-03 | r/SideProject | Sve četiri platforme (iPhone, Android, Mac, Linux), ista kratka lična objava kao na r/ShowMeYourApps plus rečenica o jednoj bazi koda (Tauri); link na sajt umesto linkova ka prodavnicama; uz objavu promo video `store/promo/minkefm-promo.mp4` | Slike nisu dozvoljene, samo video ili link |
| 2026-12-05 | r/tauri | Sve četiri platforme, tehnički ugao: stack (Tauri 2, Rust, Vue 3, Tailwind + daisyUI, Media3, AVPlayer), pa Desktop (`<audio>`, ICY proxy u Rustu, scene na canvasu) i Phone (native audio plugin, skinovi preko CSS promenljivih); link na sajt; uz objavu promo video `store/promo/minkefm-promo.mp4`. Tekst: `store/promo/tauri.md` | Subreddit nema posebna pravila. U tekstu piše da je pixel art AI-generisan. Bez „open source" |

### Na redu
- [ ] **r/macapps, glavni feed** – nacrt u `store/promo/macapps.md`. Traži 200+ karme i nalog star 60+ dana, plus PCP + Trust labele (pravilo 6). Na dan 2026-11-29 nalog ima 18 karme, pa glavni feed za sad ne može. Unos u mesečni megathread (The App List, ranije The App Pile) je urađen 2026-12-01, vidi gore.
  - Karma: iskreni, korisni komentari na r/macapps, r/linuxmint i u temama o muzici i radiju. Kad karma pređe 200: prvo odobrenje za objavljivanje (pravilo 7), pa objava u glavnom feedu. Jedna objava na 30 dana, računa se i uklonjena.
- [ ] **r/InternetRadio** – mala, ali tačno ciljana publika. Restricted: zahtev za članstvo poslat 2026-11-27, čeka odobrenje.
- ~~r/lofi~~, ~~r/PixelArt~~ – preskočeno (odlučeno 2026-12-01): scene su u celosti AI-generisane, a te zajednice traže sopstveni rad i stroge su prema AI sadržaju. Snimci ostaju u `store/promo/backdrops/` za druge kanale (npr. TikTok / Reels).
- [ ] **r/iosapps, glavni feed** – najranije ~2026-12-24 (app 30+ dana u storeu, nalog 90+ dana, 300+ karme, PCP sekcija, pricing flair, 1 objava / 30 dana). Tekst piše Uroš sam: AI-pisane objave se brišu (pravilo 6). Unos u App Shelf za decembar je urađen 2026-12-01, vidi gore; za januar ponovo početkom meseca.
- [ ] **r/linux** – Linux verzija; posle r/linuxmint, najbolje kad repo dobije licencu i app bude na Flathubu (publika stroga prema samopromociji i zatvorenom kodu).
- [ ] **r/serbia** – vraćeno na listu 2026-12-05 (1. decembra je bilo preskočeno zbog male, neciljane publike i ciničnog tona prema samopromociji). Objaviti tek kad izađu tri dodatka iz §2: deljenje, molba za ocenu i achievementi. Detalji tih dodataka se definišu kasnije.
- ~~r/programiranje~~ – preskočeno (odlučeno 2026-12-01): mala i neciljana publika, ciničan ton prema samopromociji.
- [ ] **Show HN** – posle Mac App Store verzije. Kao tehnička priča (Tauri na 5 platformi, ICY relay, "correct or nothing" naslovi), ne reklama. Uroš piše tekst. Utorak–četvrtak ujutru po US vremenu.
- ~~Product Hunt~~ – preskočeno: preplavljeno AI/SaaS launchevima, ne isplati se za besplatnu radio aplikaciju.
- [ ] **Flathub** – vidi 4F; najveći doseg za Linux.
- [ ] **awesome-mac** (jaywcjlove, 119K zvezdica, prima freeware) – kad Mac izađe. Awesome-Linux-Software je arhiviran (maj 2026, zbog self-promo), forkovi imaju <60 zvezdica; awesome-linuxaudio je za pro produkciju; awesome-tauri više nema sekciju za aplikacije.
  - Spremno 2026-12-01, ostaje samo PR (traži GitHub login): `README.md`, sekcija *Audio and Video Tools*, ispod reda *Metadatics*. Naslov PR-a: `Add MinkeFM to Audio and Video Tools`. Red:
    `* [MinkeFM](https://minkefm.fifthguild.com/) - Internet radio by genre or country on a retro cassette deck with animated pixel-art backdrops. ![Freeware][Freeware Icon] [![App Store][app-store Icon]](https://apps.apple.com/app/id6827227577?platform=mac)`
- [ ] **It's FOSS / OMG! Ubuntu** – mejl kad bude na Flathubu.
- [ ] **TikTok / Reels / Shorts** – 10–15 s: scena + muzika.
  - Horizontalni promo video je napravljen 2026-12-03: `store/promo/minkefm-promo.mp4` (1920×1080, 25,7 s, bez zvuka; desktop sa scenama, izbor žanra, spin the globe, pet dekova na telefonu, završna kartica). Snimljen iz prave aplikacije u pregledaču; naslovi pesama i omoti albuma u njemu su zadati ručno. Za TikTok / Reels treba vertikalna verzija.
- [ ] **Ocene u prodavnicama** – 5–10 prijatelja na Play i App Store.
- [ ] **LinkedIn / lični profili** – kratka objava sa slikom dekova.
- [ ] **Startit** (startit.rs) – domaći tech portal i forum.
