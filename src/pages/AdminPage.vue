<script setup lang="ts">
import { ref } from 'vue'
import { closeAdminMatch, loadAdminMatches, type AdminMatch } from '../services/admin'
import { errorMessage } from '../domain/guards'

const password = ref('')
const authenticated = ref(false)
const matches = ref<AdminMatch[]>([])
const busy = ref(false)
const closingId = ref('')
const error = ref('')
const success = ref('')

function displayTime(value: string) {
  return new Intl.DateTimeFormat('nl-NL', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))
}

const eventLabels: Record<string, string> = {
  score: 'Score',
  missed_shot: 'Mis',
  rebound: 'Rebound',
  offensive_rebound: 'Aanvallende rebound',
  defensive_rebound: 'Verdedigende rebound',
  assist: 'Assist',
  turnover: 'Balverlies',
  foul: 'Overtreding',
  block: 'Block',
  steal: 'Steal',
}

const permissionColumns = [
  'Programma bekijken',
  'Live meekijken',
  'Scorer worden',
  'Acties loggen',
  'Wedstrijd sluiten',
  'Statistieken lezen',
  'Privé-roster zien',
  'Review afronden',
  'Vastlopende wedstrijd sluiten',
] as const

type PermissionCell = { label: '✓' | '—' | '?'; description: string }
const allow = (description: string): PermissionCell => ({ label: '✓', description })
const conditional = (description: string): PermissionCell => ({ label: '?', description })
const deny: PermissionCell = { label: '—', description: 'Geen toegang.' }

const permissionRows: { role: string; scope: string; permissions: PermissionCell[] }[] = [
  {
    role: 'Bezoeker / kijker',
    scope: 'Iedere gebruiker',
    permissions: [
      allow('Kan programma en afgeronde openbare wedstrijdrapporten bekijken.'),
      allow('Kan een live wedstrijd openen als kijker.'),
      deny, deny, deny, deny, deny, deny, deny,
    ],
  },
  {
    role: 'Wedstrijddeelnemer',
    scope: 'Lid van de wedstrijdsessie',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan de live wedstrijd volgen.'),
      conditional('Kan de scorerrol overnemen zolang geen andere gebruiker actief scoort.'),
      deny,
      deny,
      deny,
      deny,
      deny,
      deny,
    ],
  },
  {
    role: 'Actieve scorer',
    scope: 'Huidige scorer van een wedstrijd',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan de eigen live wedstrijd volgen.'),
      allow('Heeft de scorerrol.'),
      allow('Kan acties, perioden, opstellingen, wissels en snapshots registreren.'),
      conditional('Kan de eigen sessie vrijgeven; afsluiten gebeurt via het normale wedstrijdbeheer.'),
      conditional('Kan teamstatistieken gebruiken wanneer het account toegang tot dat team heeft.'),
      deny,
      deny,
      deny,
    ],
  },
  {
    role: 'Sessie-eigenaar',
    scope: 'Maker van de wedstrijd',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan de wedstrijd volgen.'),
      conditional('Kan scorerbeheer gebruiken wanneer de sessie geen actieve scorer heeft.'),
      deny,
      allow('Kan de eigen wedstrijdsessie afsluiten.'),
      deny, deny, deny, deny,
    ],
  },
  {
    role: 'Teamlid',
    scope: 'Toegangscode voor één team',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan live wedstrijden volgen.'),
      conditional('Kan scorer worden volgens de regels van de wedstrijdsessie.'),
      deny,
      deny,
      allow('Kan teamgeschiedenis en statistieken van het team bekijken.'),
      deny,
      deny,
      deny,
    ],
  },
  {
    role: 'Coach',
    scope: 'Niet-anoniem account met coachtoegang',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan live wedstrijden volgen.'),
      conditional('Kan de scorerrol tijdens review overnemen; tijdens live alleen als zij vrij is.'),
      conditional('Kan wedstrijden beheren, maar registratie blijft aan de actieve scorer gekoppeld.'),
      allow('Kan een sessie van het gekoppelde team afsluiten.'),
      allow('Kan teamstatistieken en historie bekijken.'),
      allow('Kan privé-spelersnamen zien en rugnummers beheren.'),
      conditional('Alleen met het recht finalise_review.'),
      deny,
    ],
  },
  {
    role: 'Beheerder /admin',
    scope: 'Gebruiker met beheerderswachtwoord op /admin',
    permissions: [
      allow('Kan het programma bekijken.'),
      allow('Kan als normale gebruiker live kijken.'),
      deny,
      deny,
      allow('Kan vastgelopen open wedstrijden via /admin afsluiten.'),
      deny,
      deny,
      deny,
      allow('Kan open wedstrijden bekijken en een sluitverzoek zetten.'),
    ],
  },
]

function eventLabel(type: string) {
  return eventLabels[type] ?? type
}

async function signIn() {
  if (!password.value || busy.value) return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    matches.value = await loadAdminMatches(password.value)
    authenticated.value = true
  } catch (reason) {
    authenticated.value = false
    matches.value = []
    error.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}

async function refresh() {
  if (!authenticated.value || busy.value) return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    matches.value = await loadAdminMatches(password.value)
  } catch (reason) {
    authenticated.value = false
    matches.value = []
    password.value = ''
    error.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}

async function closeMatch(match: AdminMatch) {
  const names = `${match.teams[0].name} – ${match.teams[1].name}`
  if (!window.confirm(`Weet je zeker dat je ${names} wilt afsluiten?`)) return
  closingId.value = match.id
  error.value = ''
  success.value = ''
  try {
    await closeAdminMatch(match.id, password.value)
    matches.value = matches.value.filter((item) => item.id !== match.id)
    success.value = `${names} is afgesloten.`
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    closingId.value = ''
  }
}

function signOut() {
  password.value = ''
  authenticated.value = false
  matches.value = []
  error.value = ''
  success.value = ''
}
</script>

<template>
  <main class="admin-page">
    <section class="admin-shell">
      <header class="admin-header">
        <a href="./">← Watchtower</a>
        <div>
          <span>Beheer</span>
          <h1>Open wedstrijden</h1>
        </div>
        <button v-if="authenticated" type="button" class="admin-text-button" @click="signOut">Vergrendelen</button>
      </header>

      <form v-if="!authenticated" class="admin-login" @submit.prevent="signIn">
        <div>
          <p class="admin-eyebrow">Beveiligde pagina</p>
          <h2>Beheer toegang</h2>
          <p>Voer het beheerderswachtwoord in om vastgelopen wedstrijden te bekijken en af te sluiten.</p>
        </div>
        <label>
          Wachtwoord
          <input v-model="password" type="password" autocomplete="current-password" required autofocus>
        </label>
        <p v-if="error" class="admin-message is-error" role="alert">{{ error }}</p>
        <button type="submit" class="admin-primary" :disabled="busy || !password">
          {{ busy ? 'Controleren…' : 'Ontgrendelen' }}
        </button>
      </form>

      <section v-else class="admin-content">
        <div class="admin-toolbar">
          <p>{{ matches.length === 1 ? '1 open wedstrijd' : `${matches.length} open wedstrijden` }}</p>
          <button type="button" class="admin-secondary" :disabled="busy" @click="refresh">Vernieuwen</button>
        </div>
        <p v-if="success" class="admin-message is-success" role="status">{{ success }}</p>
        <p v-if="error" class="admin-message is-error" role="alert">{{ error }}</p>

        <section class="admin-permissions" aria-labelledby="admin-permissions-title">
          <div class="admin-section-heading">
            <div>
              <p class="admin-eyebrow">Toegangsbeheer</p>
              <h2 id="admin-permissions-title">Gebruikers en rechten</h2>
            </div>
            <p>✓ toegestaan · ? afhankelijk van context · — niet toegestaan</p>
          </div>
          <p class="admin-permissions-note">
            Rechten gelden per wedstrijd of team. Een coach- of teamrecht geeft niet automatisch toegang tot andere teams.
            De beheerdersrol op deze pagina is uitsluitend bedoeld om open wedstrijden te ontgrendelen.
          </p>
          <div class="admin-permissions-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Gebruiker / rol</th>
                  <th v-for="column in permissionColumns" :key="column" scope="col">{{ column }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in permissionRows" :key="row.role">
                  <th scope="row">
                    <strong>{{ row.role }}</strong>
                    <small>{{ row.scope }}</small>
                  </th>
                  <td v-for="(permission, index) in row.permissions" :key="`${row.role}-${index}`">
                    <span
                      class="admin-permission"
                      :data-permission="permission.label"
                      :title="permission.description"
                      :aria-label="permission.description"
                    >{{ permission.label }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <p v-if="!matches.length" class="admin-empty">Er staan momenteel geen wedstrijden open.</p>
        <div v-else class="admin-list">
          <article v-for="match in matches" :key="match.id" class="admin-match">
            <div class="admin-status" :data-status="match.status">{{ match.status === 'live' ? 'Live' : 'Open' }}</div>
            <div class="admin-teams">
              <strong>{{ match.teams[0].name }}</strong>
              <span>{{ match.homeScore }} – {{ match.awayScore }}</span>
              <strong>{{ match.teams[1].name }}</strong>
            </div>
            <dl>
              <div><dt>Gepland</dt><dd>{{ displayTime(match.startsAt) }}</dd></div>
              <div><dt>Loggen gestart</dt><dd>{{ displayTime(match.createdAt) }}</dd></div>
              <div><dt>Gestart door</dt><dd>{{ match.startedBy }}</dd></div>
            </dl>
            <details class="admin-events">
              <summary>
                {{ match.openEvents.length }} open event{{ match.openEvents.length === 1 ? '' : 's' }}
              </summary>
              <p v-if="!match.openEvents.length" class="admin-events-empty">Er zijn geen actieve registraties.</p>
              <ul v-else>
                <li v-for="event in match.openEvents" :key="event.id">
                  <div>
                    <strong>{{ eventLabel(event.actionType) }}</strong>
                    <span v-if="event.teamName">{{ event.teamName }}</span>
                    <span v-if="event.value">{{ event.value }}</span>
                  </div>
                  <small>{{ event.trackerName }} · {{ displayTime(event.occurredAt) }}</small>
                </li>
              </ul>
            </details>
            <button type="button" class="admin-danger" :disabled="!!closingId" @click="closeMatch(match)">
              {{ closingId === match.id ? 'Afsluiten…' : 'Wedstrijd afsluiten' }}
            </button>
          </article>
        </div>
      </section>
    </section>
  </main>
</template>

<style scoped>
.admin-page {
  min-height: 100dvh;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--orange) 18%, transparent), transparent 34rem),
    var(--page);
  color: var(--ink);
  padding: 1.5rem;
}
.admin-shell { width: min(52.5rem, 100%); margin: 0 auto; }
.admin-header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 1rem; margin-bottom: 1.75rem; }
.admin-header a, .admin-text-button { color: var(--muted); font-size: 0.8125rem; text-decoration: none; }
.admin-header > div { text-align: center; }
.admin-header span, .admin-eyebrow { color: var(--orange); font-size: 0.6875rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
.admin-header h1, .admin-login h2 { margin: 0.1875rem 0 0; font-family: var(--font-display); }
.admin-text-button { justify-self: end; border: 0; background: transparent; cursor: pointer; }
.admin-login, .admin-content { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); box-shadow: 0 18px 45px #0002; }
.admin-login { width: min(27.5rem, 100%); margin: 9vh auto 0; padding: 1.75rem; display: grid; gap: 1.25rem; }
.admin-login p { margin: 0.5rem 0 0; color: var(--muted); line-height: 1.55; }
.admin-login label { display: grid; gap: 0.4375rem; font-size: 0.8125rem; font-weight: 700; }
.admin-login input { width: 100%; min-height: 2.75rem; border: 1px solid var(--line); border-radius: 9px; background: var(--control); color: var(--ink); padding: 0.5625rem 0.75rem; }
.admin-login input:focus { border-color: var(--orange); outline: 3px solid color-mix(in srgb, var(--orange) 22%, transparent); }
.admin-primary, .admin-secondary, .admin-danger { min-height: 2.625rem; border-radius: 8px; padding: 0.5rem 0.875rem; font-weight: 700; cursor: pointer; }
.admin-primary { border: 1px solid var(--orange); background: var(--orange); color: white; }
.admin-content { padding: 1.125rem; }
.admin-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding-bottom: 1rem; }
.admin-toolbar p { margin: 0; font-weight: 700; }
.admin-secondary { border: 1px solid var(--line); background: var(--control); color: var(--ink); }
.admin-permissions { margin-bottom: 1.125rem; border-bottom: 1px solid var(--line); padding-bottom: 1.125rem; }
.admin-section-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; }
.admin-section-heading h2 { margin: 0.1875rem 0 0; font-family: var(--font-display); font-size: 1.25rem; }
.admin-section-heading > p { max-width: 22.5rem; margin: 0; color: var(--muted); font-size: 0.6875rem; text-align: right; }
.admin-permissions-note { margin: 0.625rem 0 0.75rem; color: var(--muted); font-size: 0.75rem; line-height: 1.5; }
.admin-permissions-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: 10px; }
.admin-permissions table { width: 100%; min-width: 61.25rem; border-collapse: collapse; background: var(--control); font-size: 0.6875rem; }
.admin-permissions thead th { position: sticky; top: 0; z-index: 1; min-width: 5.75rem; padding: 0.5625rem 0.5rem; border-bottom: 1px solid var(--line); background: var(--panel); color: var(--muted); font-size: 0.625rem; line-height: 1.25; text-align: center; }
.admin-permissions th:first-child { position: sticky; left: 0; z-index: 2; min-width: 12.5rem; max-width: 13.75rem; background: var(--panel); text-align: left; }
.admin-permissions thead th:first-child { z-index: 3; }
.admin-permissions tbody th, .admin-permissions td { border-bottom: 1px solid var(--line); }
.admin-permissions tbody th { padding: 0.5625rem 0.625rem; }
.admin-permissions tbody tr:last-child > * { border-bottom: 0; }
.admin-permissions tbody th strong, .admin-permissions tbody th small { display: block; }
.admin-permissions tbody th small { margin-top: 0.125rem; color: var(--muted); font-weight: 400; line-height: 1.3; }
.admin-permissions td { padding: 0; text-align: center; }
.admin-permission { display: grid; min-height: 3.375rem; width: 100%; place-items: center; font-size: 0.9375rem; font-weight: 900; }
.admin-permission[data-permission='✓'] { background: #159447; color: #ffffff; }
.admin-permission[data-permission='?'] { background: #ff9f1c; color: #3f2600; }
.admin-permission[data-permission='—'] { background: #d92d3a; color: #ffffff; }
.admin-list { display: grid; gap: 0.75rem; }
.admin-match { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 1.125rem; padding: 1.125rem; border: 1px solid var(--line); border-radius: 12px; background: var(--control); }
.admin-status { border-radius: 999px; padding: 0.25rem 0.5625rem; font-size: 0.6875rem; font-weight: 700; text-transform: uppercase; }
.admin-status[data-status='live'] { background: #e5484d; color: white; }
.admin-status[data-status='open'] { background: #fff2cc; color: #6b4e00; }
.admin-teams { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 0.625rem; text-align: center; }
.admin-teams span { font-family: var(--font-display); font-size: 1.125rem; }
.admin-match dl { display: grid; gap: 0.375rem; margin: 0; color: var(--muted); font-size: 0.75rem; }
.admin-match dl div { display: grid; gap: 0.125rem; }
.admin-match dt { font-weight: 700; }
.admin-match dd { margin: 0; }
.admin-events { grid-column: 1 / -1; grid-row: 2; border-top: 1px solid var(--line); padding-top: 0.6875rem; }
.admin-events summary { cursor: pointer; font-size: 0.75rem; font-weight: 700; color: var(--muted); }
.admin-events ul { display: grid; max-height: 13.75rem; gap: 0.0625rem; overflow-y: auto; margin: 0.625rem 0 0; padding: 0; list-style: none; }
.admin-events li { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; background: var(--panel); padding: 0.5rem 0.625rem; font-size: 0.75rem; }
.admin-events li div { display: flex; min-width: 0; align-items: center; gap: 0.5rem; }
.admin-events li span, .admin-events li small { color: var(--muted); }
.admin-events li small { text-align: right; }
.admin-events-empty { margin: 0.625rem 0 0; color: var(--muted); font-size: 0.75rem; }
.admin-danger { grid-column: 4; grid-row: 1; border: 1px solid #c65a51; background: #c65a51; color: white; white-space: nowrap; }
button:disabled { cursor: not-allowed; opacity: .55; }
.admin-message, .admin-empty { margin: 0 0 0.875rem; border-radius: 8px; padding: 0.6875rem 0.75rem; font-size: 0.8125rem; }
.admin-message.is-error { background: #fde7e4; color: #8b2d24; }
.admin-message.is-success { background: #e2f3e5; color: #28633a; }
.admin-empty { text-align: center; color: var(--muted); background: var(--control); padding: 1.75rem; }
@media (max-width: 45rem) {
  .admin-page { padding: 1rem; }
  .admin-header { grid-template-columns: 1fr auto; }
  .admin-header > div { grid-column: 1 / -1; grid-row: 1; }
  .admin-header a { grid-row: 2; }
  .admin-text-button { grid-row: 2; }
  .admin-section-heading { align-items: flex-start; flex-direction: column; }
  .admin-section-heading > p { text-align: left; }
  .admin-match { grid-template-columns: auto 1fr; }
  .admin-teams { grid-column: 1 / -1; }
  .admin-match dl { grid-column: 1 / -1; grid-template-columns: repeat(3, 1fr); }
  .admin-events li { align-items: flex-start; flex-direction: column; gap: 0.1875rem; }
  .admin-events li small { text-align: left; }
  .admin-events { grid-row: auto; }
  .admin-danger { grid-column: 1 / -1; grid-row: auto; }
}
</style>
