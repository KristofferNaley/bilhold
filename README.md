# Bilhold

![Bilhold: serviceheftet for bilene dine. Selvhostet og åpen kildekode.](docs/banner.png)

Selvhostet loggbok og økonomioversikt for bilene dine. Norsk grensesnitt, kjører i Docker. Du drifter din egen installasjon, er administrator for den og kan invitere noen få. Det finnes ingen åpen registrering, og hver bruker ser bare sine egne biler.

Lisens: [AGPL-3.0](LICENSE). Sikkerhet: [SECURITY.md](SECURITY.md).

## Installasjon

Krever Docker med Compose v2 og git. Node trengs ikke.

1. Hent koden og kopier miljøfilen:
   ```bash
   git clone https://github.com/KristofferNaley/bilhold.git
   cd bilhold
   cp .env.example .env
   ```
2. Fyll ut `.env`:
   - `POSTGRES_PASSWORD`: lag med `openssl rand -hex 24`, og sett samme verdi inn i `DATABASE_URL`.
   - `APP_SECRET`: lag med `openssl rand -base64 48`.
   - `APP_URL`: adressen brukerne skal åpne, f.eks. `https://bil.eksempel.no`.
3. Start:
   ```bash
   docker compose up -d --build
   ```
   Databasen opprettes, og migrasjonene kjøres automatisk.
4. Finn engangskoden i loggen:
   ```bash
   docker compose logs app
   ```
5. Åpne appen (`http://localhost:3013` på samme maskin). Skriv inn koden og opprett administratoren. Siden stenges etterpå. Til da lages det en ny kode ved hver oppstart.

**Testdata (valgfritt):** fire oppdiktede biler og en testbruker.
```bash
docker compose exec app node --conditions=react-server --import tsx src/db/seed.ts
```
`--reset` sletter **alle** biler og alle brukere unntatt administratoren først. Bruk det aldri på en installasjon med ekte data.

## Brukere

Hver bruker har egne biler og ser bare dem. Det finnes ingen åpen registrering.

- **Administrator:** opprettes i førstegangsoppsettet. Navn, e-post og passord endres under **Min konto** (klikk på navnet ditt).
- **Ny bruker:** gå til **Admin → Brukere → Lag invitasjonslenke** (bare administrator) og send lenken. Den er gyldig i 7 dager og kan brukes én gang. Mottakeren velger selv navn, e-post og passord på minst 10 tegn.
- **Innlogging:** varer i 90 dager og fornyes hver gang appen brukes. Bytter du passord, logges alle andre enheter ut.
- **Deaktivering:** brukeren logges ut med en gang og mister Claude-tilkoblingene sine. Bilene ligger igjen og kan aktiveres igjen.
- **Glemt passord:**
  ```bash
  docker compose exec app npx tsx scripts/sett-passord.ts eier@eksempel.no 'nytt passord'
  ```
  Uten argumenter lister skriptet brukerne.

**Deling er forberedt i datamodellen, men ikke bygget:** tilgang går via `vehicle_member` (bil, bruker, rolle). Rollene er `eier`, `redigerer` og `leser`, og reglene finnes i `src/lib/roller.ts`. I dag lages bare `eier`. Deling blir derfor bare nye rader og et skjema, uten endring av tilgangssjekkene.

## Avsluttet eierskap og historikk

- **Avslutning:** en bil avsluttes som **solgt** eller **vraket**. Ved vraking er «salgsprisen» vrakpanten. EU-frist og påminnelser skjules for avsluttede biler.
- **Vraket hos SVV:** hvis SVV oppgir status «Vraket» (kode `VRAKET`, «Endelig avregistrert Vraket») for en bil som er aktiv i appen, vises et varsel med en knapp for å registrere vrakingen.
- **Dokumenter:** dokumenter per bil har typer som kjøpekontrakt, salgskontrakt, vognkort, kontrollseddel, tilstandsrapport, servicehefte, faktura, kvittering, forsikring og annet.
- **Forsikringsavtaler:** hver avtale har selskap, periode og km ved start og slutt. En ny avtale kan legges inn før den starter, og avslutter den løpende dagen før. Kjørte km regnes bare mot avtalen som gjelder. Mangler km ved byttet, leses den av avlesningene rundt datoen og merkes «ca.». Polise og vilkår kan lastes opp på avtalen, og ligger også blant bilens dokumenter. Slettes avtalen, blir filene liggende der.
- **Forsikring som kostnad:** en avtale med premie og betalingsfrekvens føres som fast kostnad fra den starter til den slutter. Trekk du alt har ført selv, hoppes over. Trafikkforsikringsavgiften legges inn på avtalen per måned, kvartal eller år, slik selskapet oppgir den, og føres sammen med premien som ett beløp. Kommer den i tillegg til premien, legges den til hvert trekk.
- **Kostnader:** oversikten viser stolper per måned, postene i valgt måned og en tabell med alle poster. Bompenger og parkering har alltid hver sin linje.
- **Kjørelengde:** egen fane med km per måned og samme måned år for år, regnet ut fra avlesningene. Går det over 45 dager mellom to avlesninger, merkes månedene imellom som anslag. Km-grensen i forsikringen vises både her og på fanen Forsikring.
- **Kontraktsdata:** selger, kjøper, bruktimport, tilbehør, serviceavtale og tidligere skader.
- **Omregistreringsavgift:** eget valgfritt felt ved siden av kjøpsprisen. Avgiften teller i totalkostnaden og i kjøpsåret, men ikke i verditapet. Er den også ført som utgift, krysser du av for det, så den telles bare én gang.
- **Reparasjonstype:** en reparasjon kan merkes med Bremser, 12V-batteri, Elektronikk, Karosseri eller Annet. Typen er valgfri, vises i listene og kan filtreres på under Kostnader. I summer og grafer er Reparasjon fortsatt én kategori.
- **Historikk som PDF:** Eksporter historikk på bilsiden gir en PDF med bilinfo, hendelser og de valgte vedleggene bakerst. Kvitteringer for service, EU-kontroll og reparasjoner er huket av fra start, dekk og tilbehør er det ikke. Beløpskolonnen kan skjules, men notater og vedlegg kan fortsatt vise beløp.
- **Bilparken:** tidslinje over alle eierskap og total kostnad per år, med drift og verditap fordelt jevnt over eierperioden.

## Månedlig varsel om km-stand

Appen kan sende et push-varsel den 1. hver måned kl. 9 om å legge inn km-stand, så hver måned får riktig tall på fanen Kjørelengde. Varselet åpner registreringen. Biler som har fått en avlesning de siste tre dagene, hoppes over.

- **Slå på:** Min konto → Varsler, på hver enhet som skal ha varselet. Du får en bekreftelse med en gang.
- **iPhone og iPad:** krever iOS 16.4 eller nyere, og at Bilhold er lagt på Hjem-skjermen og åpnet derfra.
- **Krav:** HTTPS, og at serveren når varslingstjenesten til nettleseren (Apple, Google, Mozilla eller Microsoft). Innholdet er kryptert, så tjenesten ikke kan lese det.
- **Nøkler:** lages automatisk og lagres kryptert i databasen. Byttes `APP_SECRET`, må varsler slås på igjen.

## HTTPS og tilgang utenfra

Appen lytter bare på `127.0.0.1:3013`. Sett en omvendt proxy med HTTPS foran den, for eksempel Caddy, Nginx eller en Cloudflare-tunnel. Proxyen må sende `X-Forwarded-Proto` og `Host` (eller `X-Forwarded-Host`) videre. Sett `APP_URL` til den offentlige adressen. Skal appen nås direkte på et lukket hjemmenett, kan du sette `APP_BIND=0.0.0.0`, men da går passord ukryptert.

Claude-connectoren krever en offentlig HTTPS-adresse.

**Med Cloudflare:** WAF-en blokkerer server actions med binærdata, derfor går filopplasting via `/api/opplasting`. Opplasting er begrenset til 15 MB per fil og 64 MB per skjema.

## Logg

Admin viser innlogginger (også mislykkede), bruk av MCP-verktøy, oppslag hos Statens vegvesen og administrative hendelser. Loggen har ikke passord, registreringsnummer eller argumentene til verktøyene, og slettes etter 90 dager.

## Claude-connector (MCP)

Bilhold har en MCP-server på `/api/mcp`, så du kan snakke med Claude om bilene og få lagt inn kvitteringer, km-stand og annet uten å fylle ut skjema. Den virker i claude.ai, i mobilappen og i Claude Desktop.

**Slik kobler du til:**
1. I claude.ai går du til **Innstillinger → Connectors → Legg til egendefinert connector**.
2. Lim inn adressen din med `/api/mcp` bak, f.eks. `https://bil.eksempel.no/api/mcp`. Riktig adresse står under Min konto i appen.
3. Trykk **Koble til**. Bilhold åpner en godkjenningsside der du logger inn med din Bilhold-bruker. Claude ser bare den brukerens biler.
4. Connectoren følger kontoen din, så den virker i mobilappen også.

**Verktøy:**
- **Lese:** `list_cars`, `get_car`, `list_entries`, `compare_cars`, `get_timeline`, `svv_lookup`, `list_documents`, `read_document`, `list_deleted_entries`
- **Legge inn:** `add_car`, `add_entry`, `import_entries`, `add_odometer`, `add_valuation`, `add_reminder`, `create_upload_link`
- **Endre:** `update_car`, `update_entry`, `sell_car`, `scrap_car`, `upsert_insurance`, `set_document_type`
- **Slette:** `delete_entry` krever `confirm: true`, og oppføringen kan gjenopprettes med `restore_entry` i 30 dager. Vedleggene blir liggende på bilen.

**Usikre tall:**
- Kjøpsdato, kjøpspris og start-km kan mangle, og beregningene viser da «ikke beregnet».
- Km kan merkes som anslag (`*_estimated`). Anslåtte km brukes ikke i km per år.
- Utgifter kan ha datopresisjon `maaned`, `aar` eller `eierperiode`. De vises som «anslått dato», og `eierperiode` fordeles jevnt over eierperioden i kostnad per år.
- Hver oppføring kan ha en kilde, for eksempel faktura, regneark eller kontrollseddel.

**Historikkimport:** `import_entries` kjøres først med `dry_run`. Det gir en forhåndsvisning med duplikatsjekk og en `confirm_token`. Deretter lagres alt på én gang.

**Regnr:**
- `add_car` stopper hvis SVV oppgir et annet merke eller en annen modell enn oppgitt.
- `svv_lookup` foreslår regnr der to tall er byttet om, når oppslaget ikke gir treff.

**Filer:**
- Claude kan ikke laste opp filer selv. `add_entry` og `create_upload_link` gir en engangs opplastingslenke (`/last-opp/…`) som virker uten innlogging i 24 timer, for én bil og maks 20 filer.
- `read_document` gir Claude innholdet i et opplastet dokument: bilder som bilde, PDF som tekst. Claude kan da hente ut km, dato og pris fra en kontrakt eller kontrollseddel.

**Sikkerhet:**
- Innloggingen bruker OAuth 2.1 med PKCE og dynamisk klientregistrering, slik claude.ai krever.
- Redirect er bare tillatt til `claude.ai` og `claude.com`, eller til `localhost` for lokale klienter. Flere verter kan legges til med `OAUTH_REDIRECT_HOSTS`.
- Access-token varer i 1 time. Refresh-token varer i 90 dager og byttes ut ved hver bruk. Begge lagres bare som SHA-256-hash.
- Tilkoblede klienter vises under Min konto, og der kan du koble dem fra. Administrator ser alle under Admin → Tilkoblinger og logg. Da mister de tilgangen med en gang.

## Miljøvariabler

| Variabel | Påkrevd | Beskrivelse |
|---|---|---|
| `POSTGRES_PASSWORD` | ja | Passordet til databasen i `docker-compose.yml` |
| `DATABASE_URL` | ja | `postgres://bilhold:<passord>@db:5432/bilhold` |
| `APP_SECRET` | ja | Minst 32 tilfeldige tegn. Signerer innlogging og krypterer SVV-nøkkelen |
| `APP_URL` | ja | Offentlig adresse. Brukes i invitasjonslenker og MCP-adressen |
| `APP_PORT` / `APP_BIND` | nei | Port og adresse på verten, standard `127.0.0.1:3013` |
| `OAUTH_REDIRECT_HOSTS` | nei | Ekstra tillatte verter for OAuth-redirect (claude.ai og claude.com er alltid tillatt) |
| `SVV_API_URL` | nei | Bare hvis adressen til Vegvesenets API endres |

Eldre installasjoner med `PUBLIC_URL`, `SESSION_SECRET` eller `SVV_API_KEY` virker videre.

## Nøkkel til Statens vegvesen

Appen bruker «API for tekniske kjøretøyopplysninger», enkeltoppslag uten eierinformasjon.

1. Gå til [vegvesen.no → API for tekniske kjøretøyopplysninger](https://www.vegvesen.no/kjoretoy/kjop-og-salg/kjoretoyopplysninger/api-er-for-tekniske-kjoretoyopplysninger/api-for-tekniske-kjoretoyopplysninger/).
2. Velg **Bestill API-nøkkel** og logg inn med BankID, Buypass eller Commfides.
3. Søknaden behandles automatisk, og nøkkelen vises med en gang. Lim den inn under **Admin → Integrasjoner** og trykk «Test tilkobling». Nøkkelen lagres kryptert i databasen. Hver installasjon bestiller sin egen nøkkel hos Statens vegvesen.

**Fakta om API-et:**
- Nøkkelen sendes som `SVV-Authorization: Apikey <nøkkel>`.
- Grensen er 50 000 oppslag per døgn.
- Nøkkelen brukes bare server-side og når aldri nettleseren.
- SVV leverer **ikke** km-stand og **ikke** årsmodell. Appen foreslår året for første registrering, og du kan overstyre det.

**Dokumentasjon:**
- [API-beskrivelse](https://autosys-kjoretoy-api.atlas.vegvesen.no/api-ui/index-enkeltoppslag.html)
- [Swagger](https://akfell-datautlevering.atlas.vegvesen.no/swagger-ui/index.html?configUrl=/v3/api-docs/swagger-config#/enkelt-oppslag-resource/hentKjoretoydata)

## Backup

`scripts/backup.sh` lagrer databasen, de opplastede filene og `.env` i `backup/`, og beholder 14 dager. Kjør den hver natt med cron (`crontab -e`):

```bash
15 3 * * * /sti/til/bilhold/scripts/backup.sh
```

Under **Admin → Oversikt** vises tidspunktet for siste vellykkede backup, og det varsles hvis den er eldre enn 48 timer. Kopiene ligger på samme maskin som appen, så kopier mappen til en annen maskin. Uten `APP_SECRET` fra `.env` må SVV-nøkkelen legges inn på nytt.

## Gjenoppretting

På en ny maskin: hent koden, legg `backup/`-mappen inn i prosjektmappen og kjør dette, med datoen til kopien du vil bruke:

```bash
cp backup/env_DATO .env
docker compose up -d --wait db
docker compose exec -T db pg_restore -U bilhold -d bilhold --clean --if-exists --no-owner < backup/db_DATO.dump
docker compose up -d --build
docker compose exec -T app tar -C /data/uploads -xzf - < backup/filer_DATO.tar.gz
```

## Oppgradering

Ta backup først.

```bash
git pull
docker compose up -d --build
```

Nye migrasjoner kjøres automatisk ved oppstart.

## Utvikling

Alt kan kjøres i en Node-container, så du trenger ikke Node lokalt:

```bash
docker run --rm -v "$PWD":/app -w /app node:22-alpine npm test        # enhetstester
scripts/test-db.sh                                             # alle tester, med engangsdatabase
docker run --rm -v "$PWD":/app -w /app node:22-alpine npx tsc --noEmit # typesjekk
docker run --rm -v "$PWD":/app -w /app node:22-alpine npx drizzle-kit generate --name <navn>  # ny migrasjon etter endring i schema.ts
```

### Struktur

```
src/db/schema.ts       Drizzle-skjema (beløp i øre, datoer som ÅÅÅÅ-MM-DD)
src/db/queries.ts      Oppføringer med automatisk km-avlesning
src/db/seed.ts         oppdiktede testdata
src/lib/calc/          Beregninger (eierperiode, verditap, kr/km …), rene funksjoner
src/lib/reminders.ts   Forfall for påminnelser (km, dato, EU-frist)
src/lib/svv/           Klient og uthenting for Statens vegvesen
src/lib/format.ts      Norske formater: 12 345 kr, 1 234 km, 07.03.2024
drizzle/               SQL-migrasjoner
```

### Filer og bilder

- Filer lagres under `/data/uploads/<bil-id>/` (volumet `uploads`). Databasen har bare filstien.
- Filtypen sjekkes ut fra innholdet, ikke filnavnet. Godtatt er JPEG, PNG, WebP, HEIC og PDF, maks 15 MB per fil.
- Miniatyrbilder (WebP, 640 px) lages med sharp. HEIC fra iPhone lagres, men sharp kan ikke alltid lese det, så da vises et ikon i stedet for miniatyrbilde. På iPhone sendes kamerabilder vanligvis som JPEG.
- Filene serveres bare via `/api/filer/<id>` til innlogget bruker.

### Regler i datamodellen

- All tilgang til en bil går gjennom `src/lib/tilgang.ts` (`krevBil`). En bil du ikke har tilgang til gir samme svar som en bil som ikke finnes (404).

- Alle beløp lagres som heltall i øre.
- En oppføring med km gir automatisk én km-avlesning (`kilde = oppforing`). Den oppdateres eller fjernes når oppføringen endres.
- Km ved kjøp og salg leses fra bilen og vises blant avlesningene med kilde «kjøpskontrakt», «salgskontrakt» eller «vraking». De lagres ikke som egne avlesninger. Er tallet et anslag, vises det med ≈ og holdes utenfor beregningene.
- Nåværende km er høyeste km-avlesning.
- Verditap for en aktiv bil uten verdivurdering vises som «ikke beregnet», aldri som 0. Det samme gjelder totaler og kr/km som bygger på verditapet.
- Påminnelser varsles når det er mindre enn maks(10 % av intervallet, 1 000 km) eller 30 dager igjen. EU-kontroll bruker fristen fra SVV.
