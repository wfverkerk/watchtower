# Watchtower

Vue 3-app voor het live registreren, delen en analyseren van basketbalwedstrijden.
De app werkt offline, synchroniseert wedstrijd-events via Supabase en toont het
officiële Zoebas-programma en live scores van FOYS.

## Functies

- Wedstrijden scoren met spelers, opstellingen, perioden, fouls en wedstrijdoverloop.
- Officiële wedstrijden bekijken of zelf scoren; oefenwedstrijden lokaal starten.
- Live wedstrijden met andere apparaten delen en teamstatistieken beheren.
- Meertalige interface, donkere modus, expertmodus en mobiele landscapeweergave.

## Vereisten

- Node.js 26.15.1 (`.nvmrc`)
- npm 11.21.3
- Een Supabase-project voor gedeelde wedstrijden en synchronisatie

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Vul in `.env.local` in de hoofdworktree de publieke Supabase-URL en
publishable/anon key in. `npm run dev`, `npm run build` en `npm run preview`
koppelen deze git-ignored `.env.local` automatisch naar een andere worktree,
zodat elke agent dezelfde lokale Supabase-configuratie gebruikt.
Gebruik nooit de service-role key in de browserbuild.

## Controleren

```sh
npm run check
```

## Projectstructuur

- `src/features/` — domeinspecifieke UI voor wedstrijden, agenda en teamsetup.
- `src/pages/` — route-/schermniveau Vue-componenten.
- `src/ui/` — gedeelde, domeinonafhankelijke UI-componenten.
- `src/composables/` — app-, sessie-, agenda- en schermstate.
- `src/domain/` — wedstrijdregels, types en afgeleide statistieken.
- `src/services/` — lokale opslag, Supabase en externe data.
- `src/i18n/` — vertalingen en localeconfiguratie.
- `build/` — Vite-buildplugins en bijbehorende tests.
- `supabase/functions/` — Edge Functions.
- `supabase/migrations/` — databaseschema, policies en functies.
- `scripts/statisticsDatabase.test.ts` — PGlite-tests voor migraties en RPC's.

## Lokale wedstrijdopslag

Actieve wedstrijden, openstaande events, snapshots en afgeronde lokale
wedstrijden worden in IndexedDB bewaard. Een wachtende event en de bijbehorende
wedstrijdstatus worden atomair opgeslagen voordat synchronisatie start; een
event blijft lokaal staan totdat Supabase de upload heeft bevestigd.

Bij de eerste start migreert de app de bestaande kritieke
`localStorage`-waarden eenmalig naar IndexedDB en verwijdert daarna de oude
kopieën. Instellingen, profielkeuzes en niet-kritieke caches blijven in
`localStorage`. De Storage Manager persistentie-API wordt waar mogelijk om
bescherming tegen browser-eviction gevraagd; een afgewezen verzoek verhindert
gebruik van de app niet.

Opschoning gebeurt automatisch bij elke IndexedDB-write en na synchronisatie.
Daarbij worden alleen reeds bevestigde redundante records verwijderd: gesyncte
events, afgesplitste snapshots zonder actieve/pending sessie, en afgeronde lokale
wedstrijden waarvan de volledige serverkopie is bevestigd. Oefenwedstrijden
blijven lokaal tot ook de teamstatistieken zijn bevestigd. Niet-gesynchroniseerde
data wordt nooit automatisch verwijderd.

IndexedDB heeft geen vaste byte-limiet per database; de browser kent een quota
toe per origin. Bij weinig vrije ruimte probeert Watchtower eerst veilig op te
schonen. Als onbevestigde data daardoor nog niet veilig kan worden opgeslagen,
wordt de write geblokkeerd en krijgt de gebruiker een expliciete waarschuwing.

### Legacy verwijderen vóór de eerste publieke release

De huidige `localStorage`-compatibiliteit is alleen bedoeld voor pre-launch
builds. De repository bevat daarom de zoekmarkering
`PRELAUNCH_LEGACY_STORAGE`. Vóór de eerste publieke deployment:

1. Voer `rg "PRELAUNCH_LEGACY_STORAGE"` uit.
2. Verwijder de legacy `localStorage`-services en hun injectieparameters uit
   `gameStorage`, `matchEventLog`, `matchSnapshots`, `localMatches` en
   `submitLocalMatch`.
3. Verwijder `migrateDurableStorage` en de bijbehorende eenmalige migratietest.
4. Verwijder de als `legacy localStorage` benoemde tests; behoud de
   IndexedDB-/durable tests.

Als er voor die release nog een publieke beta met echte gebruikersdata bestaat,
moet deze migratie minimaal één volledige beta-release blijven bestaan.

## Styling

De UI gebruikt Tailwind CSS 4 via de Vite-plugin.

- Gebruik utility classes in Vue-templates.
- Gebruik de standaard breakpoints `sm`, `md`, `lg`, `xl` en `2xl`; daarnaast
  is `xs` beschikbaar op 400px.
- Maak echt gedeelde patronen als component of Tailwind `@utility`.
- Bewaar alleen in `src/style.css` wat niet praktisch als utility te schrijven
  is, zoals SVG-painting, keyframes, dark-theme tokens en complexe landscapegrids.
- Gebruik runtimekleuren via CSS custom properties.
- Controleer UI-wijzigingen op desktop, mobiel portrait en mobiel landscape.

## Supabase

1. Maak een project aan en schakel anonieme authenticatie in.
2. Voer migraties uit `supabase/migrations/` in bestandsvolgorde uit in de
   Supabase SQL Editor.
3. Zorg dat Realtime actief is voor gedeelde wedstrijdtabellen.
4. Vul de publieke URL en key uit `.env.example` in voor lokaal gebruik.

Nieuwe migraties worden niet automatisch op productie uitgevoerd. Pas die eerst
handmatig toe vóór de bijbehorende apprelease.

### Open wedstrijden beheren

Open `/admin` voor het vergrendelde beheer van vastgelopen wedstrijden. Stel
het geheime `ADMIN_PASSWORD` in op de Supabase Edge Function
`admin-matches` en gebruik minimaal 12 tekens. Deploy daarna de function. De
browser bewaart het wachtwoord niet; het wordt alleen via de beveiligde
Edge Function gecontroleerd.

Met de Supabase CLI:

```bash
supabase secrets set ADMIN_PASSWORD='een-lang-onvoorspelbaar-wachtwoord'
supabase functions deploy admin-matches
```

### Copy beheren

Start de lokale ontwikkelserver en open `/copy` om alle appstrings te bekijken en
te bewerken. Net als `/dev` en `/style` is deze pagina alleen in development
beschikbaar en wordt hij niet opgenomen in de productie-app. Engels staat als
brontaal bovenaan, daarna Nederlands en optioneel de overige talen. Bij iedere
string toont de informatieknop de bronbestanden en regelnummers waar de key wordt
gebruikt. Elke taal wordt handmatig aangepast en lokaal in deze browser opgeslagen;
er worden geen wijzigingen naar Supabase of een vertaalservice verstuurd. Met
“Restore default” herstel je één key en met “Restore all defaults” alle lokale copy.

## Gedeeld programma

`sync-zoebas-schedule` synchroniseert het Zoebas-programma vanuit FOYS. Configureer
daarvoor `SYNC_SECRET` als Supabase-secret en GitHub-secret wanneer de bijbehorende
workflow wordt gebruikt. Live scores worden daarnaast periodiek rechtstreeks
via de publieke FOYS-API ververst; Supabase blijft de fallback/offlinebron.

## Publiceren

`.github/workflows/deploy-pages.yml` test, bouwt en publiceert `main` automatisch
naar GitHub Pages:

https://wfverkerk.github.io/watchtower/

Stel in de GitHub Actions-variables minimaal in:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

GitHub Pages moet als source **GitHub Actions** gebruiken. Handmatig publiceren
kan via **Actions → Deploy GitHub Pages → Run workflow**.

## Lokale server-scenario's

Start `npm run dev` en open één van deze development-only URL's om Supabase te
nabootsen zonder op een actieve wedstrijd te wachten:

- `/?serverScenario=empty`: lege agenda en sessielijst
- `/?serverScenario=no-scorer`: actieve wedstrijd zonder scorer
- `/?serverScenario=other-scorer`: actieve wedstrijd met een andere scorer
- `/?serverScenario=own-scorer`: dit apparaat is de scorer
- `/?serverScenario=empty-roster`: de server levert nog geen spelers
- `/?serverScenario=foys-live-inactive`: FOYS Live na 35 minuten zonder acties
- `/?serverScenario=foys-in-progress`: FOYS “In progress” na inactiviteit
- `/?serverScenario=foys-unknown-status`: lege/onbekende FOYS-status
- `/?serverScenario=foys-final`: definitieve FOYS-wedstrijd
- `/?serverScenario=manually-closed`: handmatig gesloten Watchtower-sessie

Gebruik `?timeTravel=tomorrow` om de lokale klok één dag vooruit te zetten voor
agenda- en FOYS-tests. Een getallenwaarde verschuift meerdere dagen, bijvoorbeeld
`?timeTravel=2`; negatieve waarden gaan terug in de tijd. Tijdreizen is uitsluitend
actief in development builds en heeft geen effect op productie.

Bij geen actieve wedstrijden toont de app een inklapbare **Serverdiagnose**
met de aantallen agenda-items en sessies, huidige tijd en laatste refresh. De
scenario-testset draait met `npm run test:scenarios`.

## Productgebruik

De statistiekenpagina toont geaggregeerd app-gebruik: unieke installaties,
sessies, gebruikte functies en schermen, plus uitval per flow. Er worden geen
namen, spelers, wedstrijd-ID's of invoertekst opgeslagen. Events worden lokaal
gebatched verstuurd met een willekeurige installatie- en sessie-ID. Bij iedere
upload verwijdert de database events die ouder zijn dan 180 dagen.

De tabel- en RPC-migratie staat in
`supabase/migrations/20261218233000_product_usage_analytics.sql` en moet net
als de overige Supabase-migraties handmatig in de SQL editor worden uitgevoerd.
