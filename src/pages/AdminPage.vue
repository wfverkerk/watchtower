<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  closeAdminMatch,
  loadAdminClubChanges,
  loadAdminClubs,
  loadAdminLocationPolicy,
  loadAdminMatches,
  loadAdminUsageDashboard,
  loadAdminUserDefaults,
  saveAdminLocationPolicy,
  saveAdminUserDefaults,
  updateAdminClub,
  type AdminClub,
  type AdminClubChanges,
  type AdminMatch,
} from '../services/admin'
import { errorMessage } from '../domain/guards'
import { useOpponentTeams } from '../composables/useOpponentTeams'
import { suggestPrettyClubName } from '../services/opponentTeams'
import { usePwaUpdates } from '../composables/usePwaUpdates'
import TeamLogo from '../features/team-setup/TeamLogo.vue'
import AppIconButton from '../ui/AppIconButton.vue'
import UsageAnalyticsCard from '../features/statistics/UsageAnalyticsCard.vue'
import type { UsageDashboard } from '../services/usageDashboard'

type AdminTab = 'matches' | 'clubs' | 'usage' | 'settings' | 'permissions'

const password = ref('')
const authenticated = ref(false)
const matches = ref<AdminMatch[]>([])
const clubs = ref<AdminClub[]>([])
const clubChanges = ref<AdminClubChanges | null>(null)
const clubDrafts = ref<Record<string, string>>({})
const clubQuery = ref('')
const onlyPrettyNames = ref(false)
const busy = ref(false)
const closingId = ref('')
const savingClubId = ref('')
const savingLocationPolicy = ref(false)
const locationRestrictionEnabled = ref(true)
const locationDistanceMetres = ref(100)
const defaultExpertMode = ref(false)
const activeTab = ref<AdminTab>('matches')
const error = ref('')
const success = ref('')
const { refreshOpponentTeams } = useOpponentTeams()
const updateBlocked = computed(
  () => busy.value || !!savingClubId.value || savingLocationPolicy.value || !!closingId.value,
)
const { updateAvailable, updateApp } = usePwaUpdates(updateBlocked)

watch([updateAvailable, updateBlocked], ([available, blocked]) => {
  if (available && !blocked) void updateApp()
})

const adminTabs: { id: AdminTab; label: string }[] = [
  { id: 'matches', label: 'Wedstrijden' },
  { id: 'clubs', label: 'Clubnamen' },
  { id: 'usage', label: 'Gebruik' },
  { id: 'settings', label: 'Instellingen' },
  { id: 'permissions', label: 'Rechten' },
]

function selectTab(tab: AdminTab, focus = false) {
  activeTab.value = tab
  if (focus) void nextTick(() => document.getElementById(`admin-tab-${tab}`)?.focus())
}

function selectAdjacentTab(direction: -1 | 1) {
  const currentIndex = adminTabs.findIndex((tab) => tab.id === activeTab.value)
  const nextIndex = (currentIndex + direction + adminTabs.length) % adminTabs.length
  selectTab(adminTabs[nextIndex].id, true)
}

const filteredClubs = computed(() => {
  const query = clubQuery.value.trim().toLocaleLowerCase()
  return clubs.value.filter(
    (club) =>
      (!onlyPrettyNames.value || !!club.prettyName) &&
      (!query ||
        club.name.toLocaleLowerCase().includes(query) ||
        (club.prettyName ?? '').toLocaleLowerCase().includes(query)),
  )
})
const clubLogos = computed(() =>
  clubs.value.map((club) => ({
    id: club.id,
    name: club.name,
    prettyName: club.prettyName ?? undefined,
    logoFile: club.logoFile,
  })),
)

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
      deny,
      deny,
      deny,
      deny,
      deny,
      deny,
      deny,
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
      deny,
      deny,
      deny,
      deny,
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
      allow('Kan open wedstrijden bekijken, sluiten en de club-weergavenamen beheren.'),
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
    const [loadedMatches, loadedClubs] = await Promise.all([
      loadAdminMatches(password.value),
      loadAdminClubs(password.value),
    ])
    matches.value = loadedMatches
    clubs.value = loadedClubs
    clubDrafts.value = Object.fromEntries(
      loadedClubs.map((club) => [club.id, club.prettyName ?? suggestPrettyClubName(club.name)]),
    )
    authenticated.value = true
    await loadLocationPolicy()
    await loadClubChanges()
  } catch (reason) {
    authenticated.value = false
    matches.value = []
    clubs.value = []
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
    const [loadedMatches, loadedClubs] = await Promise.all([
      loadAdminMatches(password.value),
      loadAdminClubs(password.value),
    ])
    matches.value = loadedMatches
    clubs.value = loadedClubs
    clubDrafts.value = Object.fromEntries(
      loadedClubs.map((club) => [club.id, club.prettyName ?? suggestPrettyClubName(club.name)]),
    )
    await loadLocationPolicy()
    await loadClubChanges()
  } catch (reason) {
    authenticated.value = false
    matches.value = []
    password.value = ''
    error.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}

async function loadLocationPolicy() {
  try {
    const [policy, defaults] = await Promise.all([
      loadAdminLocationPolicy(password.value),
      loadAdminUserDefaults(password.value),
    ])
    locationRestrictionEnabled.value = policy.enabled
    locationDistanceMetres.value = policy.maxDistanceMetres
    defaultExpertMode.value = defaults.expertMode
  } catch (reason) {
    error.value = `Wedstrijden zijn geladen, maar instellingen niet: ${errorMessage(reason)}`
  }
}

async function loadClubChanges() {
  try {
    clubChanges.value = await loadAdminClubChanges(password.value)
  } catch (reason) {
    clubChanges.value = null
    error.value = `Clubcatalogus is geladen, maar clubwijzigingen niet: ${errorMessage(reason)}`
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

function loadAdminUsage(days: number): Promise<UsageDashboard> {
  return loadAdminUsageDashboard(password.value, days)
}

async function saveClub(club: AdminClub, prettyName = clubDrafts.value[club.id] ?? '') {
  if (savingClubId.value || busy.value) return
  savingClubId.value = club.id
  error.value = ''
  success.value = ''
  try {
    const updated = await updateAdminClub(club.id, prettyName, password.value)
    clubs.value = clubs.value.map((item) => (item.id === updated.id ? updated : item))
    clubDrafts.value[updated.id] = updated.prettyName ?? ''
    success.value = `${updated.name} is bijgewerkt.`
    await refreshOpponentTeams()
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    savingClubId.value = ''
  }
}

async function resetClub(club: AdminClub) {
  await saveClub(club, '')
}

async function saveLocationPolicy() {
  if (savingLocationPolicy.value) return
  const distance = Math.trunc(locationDistanceMetres.value)
  if (!Number.isInteger(distance) || distance < 1 || distance > 10_000) {
    error.value = 'De maximale afstand moet tussen 1 en 10.000 meter liggen.'
    return
  }
  savingLocationPolicy.value = true
  error.value = ''
  success.value = ''
  try {
    const [policy, defaults] = await Promise.all([
      saveAdminLocationPolicy(password.value, {
        enabled: locationRestrictionEnabled.value,
        maxDistanceMetres: distance,
      }),
      saveAdminUserDefaults(password.value, { expertMode: defaultExpertMode.value }),
    ])
    locationRestrictionEnabled.value = policy.enabled
    locationDistanceMetres.value = policy.maxDistanceMetres
    defaultExpertMode.value = defaults.expertMode
    success.value = policy.enabled
      ? `Instellingen opgeslagen: locatiebeperking maximaal ${policy.maxDistanceMetres} meter; Expertmodus standaard ${defaults.expertMode ? 'aan' : 'uit'}.`
      : `Instellingen opgeslagen: locatiebeperking uit; Expertmodus standaard ${defaults.expertMode ? 'aan' : 'uit'}.`
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    savingLocationPolicy.value = false
  }
}

function signOut() {
  password.value = ''
  authenticated.value = false
  matches.value = []
  clubs.value = []
  clubDrafts.value = {}
  clubQuery.value = ''
  onlyPrettyNames.value = false
  activeTab.value = 'matches'
  error.value = ''
  success.value = ''
}
</script>

<template>
  <main
    class="min-h-dvh bg-[radial-gradient(circle_at_top_right,color-mix(in_srgb,var(--orange)_18%,transparent),transparent_34rem),var(--page)] p-6 text-ink max-[45rem]:p-4"
  >
    <section class="mx-auto w-[min(52.5rem,100%)]">
      <header class="mb-7 grid grid-cols-[1fr_auto_1fr] items-center gap-4 max-[45rem]:grid-cols-[1fr_auto]">
        <a class="text-[.8125rem] text-muted no-underline max-[45rem]:row-2" href="./">← Watchtower</a>
        <div class="text-center max-[45rem]:col-span-2 max-[45rem]:row-1">
          <span class="text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Beheer</span>
          <h1 class="mt-[.1875rem] font-display">Watchtower beheren</h1>
        </div>
        <button
          v-if="authenticated"
          type="button"
          class="cursor-pointer justify-self-end border-0 bg-transparent text-[.8125rem] text-muted max-[45rem]:row-2 disabled:cursor-not-allowed disabled:opacity-55"
          @click="signOut"
        >
          Vergrendelen
        </button>
      </header>

      <form
        v-if="!authenticated"
        class="mx-auto mt-[9vh] grid w-[min(27.5rem,100%)] gap-5 rounded-2xl border border-line bg-panel p-7 shadow-[0_18px_45px_#0002]"
        @submit.prevent="signIn"
      >
        <div>
          <p class="m-0 text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Beveiligde pagina</p>
          <h2 class="mt-[.1875rem] font-display">Beheer toegang</h2>
          <p class="mt-2 text-muted leading-[1.55]">
            Voer het beheerderswachtwoord in om wedstrijden en pretty names van clubs te beheren.
          </p>
        </div>
        <label class="grid gap-[.4375rem] text-[.8125rem] font-bold">
          Wachtwoord
          <input
            v-model="password"
            class="min-h-11 w-full rounded-[9px] border border-line bg-control px-3 py-[.5625rem] text-ink focus:border-orange focus:outline-[3px_solid_color-mix(in_srgb,var(--orange)_22%,transparent)]"
            type="password"
            autocomplete="current-password"
            required
            autofocus
          />
        </label>
        <p
          v-if="error"
          class="mb-3.5 rounded-lg bg-[#fde7e4] px-3 py-[.6875rem] text-[.8125rem] text-[#8b2d24]"
          role="alert"
        >
          {{ error }}
        </p>
        <button
          type="submit"
          class="min-h-[2.625rem] cursor-pointer rounded-lg border border-orange bg-orange px-3.5 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-55"
          :disabled="busy || !password"
        >
          {{ busy ? 'Controleren…' : 'Ontgrendelen' }}
        </button>
      </form>

      <section v-else class="rounded-2xl border border-line bg-panel p-[1.125rem] shadow-[0_18px_45px_#0002]">
        <div class="flex items-center justify-between gap-3 pb-4">
          <p class="m-0 font-bold">
            {{ matches.length === 1 ? '1 open wedstrijd' : `${matches.length} open wedstrijden` }}
          </p>
          <button
            type="button"
            class="min-h-[2.625rem] cursor-pointer rounded-lg border border-line bg-control px-3.5 py-2 font-bold text-ink disabled:cursor-not-allowed disabled:opacity-55"
            :disabled="busy"
            @click="refresh"
          >
            Vernieuwen
          </button>
        </div>
        <p
          v-if="success"
          class="mb-3.5 rounded-lg bg-[#e2f3e5] px-3 py-[.6875rem] text-[.8125rem] text-[#28633a]"
          role="status"
        >
          {{ success }}
        </p>
        <p
          v-if="error"
          class="mb-3.5 rounded-lg bg-[#fde7e4] px-3 py-[.6875rem] text-[.8125rem] text-[#8b2d24]"
          role="alert"
        >
          {{ error }}
        </p>

        <div
          class="admin-tabs mb-[1.125rem] flex gap-1 rounded-xl border border-line bg-control p-1"
          role="tablist"
          aria-label="Beheeronderdelen"
        >
          <button
            v-for="tab in adminTabs"
            :id="`admin-tab-${tab.id}`"
            :key="tab.id"
            type="button"
            role="tab"
            class="admin-tab min-h-10 flex-1 cursor-pointer rounded-lg border border-transparent bg-transparent px-3 py-2 font-bold text-muted hover:bg-panel hover:text-ink aria-selected:border-line aria-selected:bg-panel aria-selected:text-ink aria-selected:shadow-[0_2px_8px_#0002]"
            :aria-selected="activeTab === tab.id ? 'true' : 'false'"
            :aria-controls="`admin-panel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            @click="selectTab(tab.id)"
            @keydown.left.prevent="selectAdjacentTab(-1)"
            @keydown.right.prevent="selectAdjacentTab(1)"
            @keydown.home.prevent="selectTab('matches', true)"
            @keydown.end.prevent="selectTab('permissions', true)"
          >
            {{ tab.label }}
            <span
              v-if="tab.id === 'matches' && matches.length"
              class="ml-1.5 rounded-full bg-orange px-1.5 py-0.5 text-[.625rem] text-white"
              aria-hidden="true"
              >{{ matches.length }}</span
            >
            <span
              v-else-if="tab.id === 'clubs'"
              class="ml-1.5 rounded-full bg-line px-1.5 py-0.5 text-[.625rem] text-ink"
              aria-hidden="true"
              >{{ clubs.length }}</span
            >
          </button>
        </div>

        <section
          v-if="activeTab === 'permissions'"
          id="admin-panel-permissions"
          class="admin-permissions mb-[1.125rem] border-b border-line pb-[1.125rem]"
          aria-labelledby="admin-permissions-title"
          role="tabpanel"
        >
          <div class="flex items-end justify-between gap-4 max-[45rem]:flex-col max-[45rem]:items-start">
            <div>
              <p class="m-0 text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Toegangsbeheer</p>
              <h2 id="admin-permissions-title" class="mt-[.1875rem] font-display text-xl">Gebruikers en rechten</h2>
            </div>
            <p class="m-0 max-w-[22.5rem] text-right text-[.6875rem] text-muted max-[45rem]:text-left">
              ✓ toegestaan · ? afhankelijk van context · — niet toegestaan
            </p>
          </div>
          <p class="mt-2.5 mb-3 text-xs leading-normal text-muted">
            Rechten gelden per wedstrijd of team. Een coach- of teamrecht geeft niet automatisch toegang tot andere
            teams. De beheerdersrol op deze pagina kan open wedstrijden ontgrendelen en weergavenamen beheren.
          </p>
          <div class="overflow-x-auto rounded-[10px] border border-line">
            <table class="w-full min-w-[61.25rem] border-collapse bg-control text-[.6875rem]">
              <thead>
                <tr>
                  <th
                    scope="col"
                    class="sticky top-0 left-0 z-30 max-w-55 min-w-50 border-b border-line bg-panel px-2 py-[.5625rem] text-left text-[.625rem] leading-tight text-muted"
                  >
                    Gebruiker / rol
                  </th>
                  <th
                    v-for="column in permissionColumns"
                    :key="column"
                    scope="col"
                    class="sticky top-0 z-10 min-w-23 border-b border-line bg-panel px-2 py-[.5625rem] text-center text-[.625rem] leading-tight text-muted"
                  >
                    {{ column }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in permissionRows" :key="row.role" class="last:[&>*]:border-b-0">
                  <th
                    scope="row"
                    class="sticky left-0 z-20 max-w-55 min-w-50 border-b border-line bg-panel px-2.5 py-[.5625rem] text-left"
                  >
                    <strong class="block">{{ row.role }}</strong>
                    <small class="mt-0.5 block leading-[1.3] font-normal text-muted">{{ row.scope }}</small>
                  </th>
                  <td
                    v-for="(permission, index) in row.permissions"
                    :key="`${row.role}-${index}`"
                    class="border-b border-line p-0 text-center"
                  >
                    <span
                      class="grid min-h-13.5 w-full place-items-center text-[.9375rem] font-black data-[permission='✓']:bg-[#159447] data-[permission='✓']:text-white data-[permission='?']:bg-[#ff9f1c] data-[permission='?']:text-[#3f2600] data-[permission='—']:bg-[#d92d3a] data-[permission='—']:text-white"
                      :data-permission="permission.label"
                      :title="permission.description"
                      :aria-label="permission.description"
                      >{{ permission.label }}</span
                    >
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          v-if="activeTab === 'clubs'"
          id="admin-panel-clubs"
          class="mb-[1.125rem] border-b border-line pb-[1.125rem]"
          aria-labelledby="admin-clubs-title"
          role="tabpanel"
        >
          <div class="flex items-end justify-between gap-4 max-[45rem]:flex-col max-[45rem]:items-start">
            <div>
              <p class="m-0 text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Clubcatalogus</p>
              <h2 id="admin-clubs-title" class="mt-[.1875rem] font-display text-xl">Pretty names</h2>
            </div>
            <div class="flex items-end gap-3 max-[45rem]:w-full max-[45rem]:items-stretch max-[35rem]:flex-col">
              <label class="grid min-w-64 gap-1 text-[.6875rem] font-bold text-muted max-[45rem]:w-full">
                Zoeken
                <input
                  v-model="clubQuery"
                  class="min-h-10 rounded-lg border border-line bg-control px-3 py-2 text-ink"
                  type="search"
                  placeholder="Volledige of pretty name"
                />
              </label>
              <label class="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-bold text-muted">
                <input v-model="onlyPrettyNames" class="size-4 accent-orange" type="checkbox" />
                Alleen met pretty name
              </label>
            </div>
          </div>
          <p class="mt-2 mb-3 text-xs leading-normal text-muted">
            Voor nieuwe clubs wordt een voorstel getoond zonder “BC”. Laat het veld leeg om de volledige naam te
            gebruiken.
          </p>
          <section class="admin-club-changes mb-4 rounded-[10px] border border-line bg-page p-3">
            <div class="flex items-baseline justify-between gap-3">
              <div>
                <p class="m-0 text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Seizoenswijzigingen</p>
                <h3 class="mt-0.5 font-display text-base">Clubs die aandacht nodig hebben</h3>
              </div>
              <span v-if="clubChanges" class="text-xs text-muted">{{ clubChanges.season }}</span>
            </div>
            <p v-if="!clubChanges" class="mt-2 mb-0 text-xs text-muted">Clubwijzigingen zijn nog niet beschikbaar.</p>
            <div v-else class="mt-3 grid grid-cols-2 gap-3 max-[35rem]:grid-cols-1">
              <div class="rounded-lg border border-line bg-panel p-3">
                <h4 class="m-0 text-sm">Nieuw in het seizoen</h4>
                <p class="mt-1 mb-0 text-xs text-muted">Nog niet opgenomen in de clubcatalogus.</p>
                <ul v-if="clubChanges.added.length" class="mt-2 grid list-none gap-1.5 p-0">
                  <li
                    v-for="club in clubChanges.added"
                    :key="club.name"
                    class="flex items-center gap-2 rounded-lg bg-page p-2 text-xs"
                  >
                    <img
                      v-if="club.sourceLogoUrl"
                      class="size-8 flex-none rounded object-contain"
                      :src="club.sourceLogoUrl"
                      alt=""
                      loading="lazy"
                    />
                    <span
                      v-else
                      class="grid size-8 flex-none place-items-center rounded bg-line text-[.625rem] font-bold text-muted"
                      aria-hidden="true"
                      >?</span
                    >
                    <strong class="min-w-0 flex-1">{{ club.name }}</strong>
                    <span class="text-muted">{{ club.sourceLogoUrl ? 'FOYS-logo' : 'Logo nodig' }}</span>
                  </li>
                </ul>
                <p v-else class="mt-2 mb-0 text-xs text-muted">Geen nieuwe clubs gevonden.</p>
              </div>
              <div class="rounded-lg border border-line bg-panel p-3">
                <h4 class="m-0 text-sm">Niet in huidig seizoen</h4>
                <p class="mt-1 mb-0 text-xs text-muted">Aanwezig in de catalogus, maar niet meer in het programma.</p>
                <ul v-if="clubChanges.missingThisSeason.length" class="mt-2 grid list-none gap-1.5 p-0">
                  <li
                    v-for="club in clubChanges.missingThisSeason"
                    :key="club.name"
                    class="flex items-center gap-2 rounded-lg bg-page p-2 text-xs"
                  >
                    <TeamLogo
                      :name="club.name"
                      :teams="[{ id: club.name, name: club.name, logoFile: club.logoFile }]"
                      placeholder
                      preview
                    />
                    <strong class="min-w-0 flex-1">{{ club.name }}</strong>
                    <span class="text-muted">{{ club.logoFile ? 'Logo opgeslagen' : 'Geen logo' }}</span>
                  </li>
                </ul>
                <p v-else class="mt-2 mb-0 text-xs text-muted">Alle catalogusclubs komen dit seizoen voor.</p>
              </div>
            </div>
          </section>
          <div class="admin-clubs max-h-[32rem] overflow-y-auto rounded-[10px] border border-line">
            <div
              class="sticky top-0 z-10 grid grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_auto] gap-3 border-b border-line bg-panel px-3 py-2 text-[.625rem] font-bold text-muted max-[35rem]:hidden"
            >
              <span>Volledige naam</span>
              <span>Pretty name</span>
              <span>Actie</span>
            </div>
            <form
              v-for="club in filteredClubs"
              :key="club.id"
              class="grid grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_auto] items-center gap-3 border-b border-line bg-control p-3 last:border-b-0 max-[35rem]:grid-cols-1"
              @submit.prevent="saveClub(club)"
            >
              <div class="min-w-0">
                <span class="mb-1 hidden text-[.625rem] font-bold text-muted max-[35rem]:block">Volledige naam</span>
                <div class="flex min-w-0 items-center gap-2">
                  <TeamLogo :name="club.name" :teams="clubLogos" placeholder preview />
                  <strong class="block truncate" :title="club.name">{{ club.name }}</strong>
                </div>
              </div>
              <div class="flex min-w-0 items-center gap-2">
                <AppIconButton
                  v-if="club.prettyName"
                  class="admin-club-reset"
                  :disabled="!!savingClubId"
                  :title="`Herstel ${club.name} naar de volledige naam`"
                  :aria-label="`Herstel ${club.name} naar de volledige naam`"
                  @click="resetClub(club)"
                >
                  <svg
                    class="size-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </AppIconButton>
                <label class="grid min-w-0 flex-1 gap-1">
                  <span class="text-[.625rem] font-bold text-muted max-[35rem]:block min-[35rem]:sr-only"
                    >Pretty name</span
                  >
                  <input
                    v-model="clubDrafts[club.id]"
                    class="min-h-10 min-w-0 rounded-lg border border-line bg-panel px-3 py-2 text-ink"
                    type="text"
                    maxlength="60"
                    :placeholder="club.name"
                  />
                </label>
              </div>
              <div class="flex items-center justify-end">
                <AppIconButton
                  type="submit"
                  variant="primary"
                  :disabled="savingClubId === club.id || (clubDrafts[club.id] ?? '').trim() === (club.prettyName ?? '')"
                  :title="savingClubId === club.id ? `Opslaan…` : `Sla pretty name van ${club.name} op`"
                  :aria-label="savingClubId === club.id ? `Opslaan…` : `Sla pretty name van ${club.name} op`"
                >
                  <svg
                    class="size-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path d="M5 3h12l4 4v14H3V3Z" />
                    <path d="M7 3v6h10V3M7 21v-7h10v7" />
                  </svg>
                </AppIconButton>
              </div>
            </form>
            <p v-if="!filteredClubs.length" class="m-0 bg-control p-5 text-center text-xs text-muted">
              Geen clubs gevonden.
            </p>
          </div>
        </section>

        <section v-if="activeTab === 'usage'" id="admin-panel-usage" role="tabpanel" aria-labelledby="admin-tab-usage">
          <UsageAnalyticsCard :load="loadAdminUsage" />
        </section>

        <section
          v-if="activeTab === 'settings'"
          id="admin-panel-settings"
          role="tabpanel"
          aria-labelledby="admin-tab-settings"
        >
          <div>
            <p class="m-0 text-[.6875rem] font-bold tracking-[.12em] text-orange uppercase">Wedstrijdbeveiliging</p>
            <h2 id="admin-location-title" class="mt-[.1875rem] font-display text-xl">Locatiebeperking voor scorers</h2>
          </div>
          <p class="mt-2.5 mb-3 text-xs leading-normal text-muted">
            Alleen scorers binnen de ingestelde afstand mogen registreren. Verlaat de scorer die afstand, dan wordt de
            scorerrol automatisch vrijgegeven.
          </p>
          <form class="grid gap-2" @submit.prevent="saveLocationPolicy">
            <div class="admin-setting-row overflow-hidden rounded-lg border border-line bg-control">
              <label class="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-3 py-2.5">
                <span class="grid gap-0.5">
                  <strong class="text-sm">Locatiecontrole</strong>
                  <small class="text-xs text-muted">Scorers moeten zich bij de wedstrijdlocatie bevinden</small>
                </span>
                <span class="relative flex shrink-0">
                  <input
                    v-model="locationRestrictionEnabled"
                    class="peer sr-only"
                    type="checkbox"
                    role="switch"
                    :aria-checked="locationRestrictionEnabled"
                  />
                  <span
                    class="relative h-6 w-11 rounded-full bg-line transition-colors after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-panel after:shadow-sm after:transition-transform peer-checked:bg-orange peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange"
                    aria-hidden="true"
                  ></span>
                </span>
              </label>
              <label class="flex min-h-12 items-center justify-between gap-4 border-t border-line bg-page px-3 py-2.5">
                <span class="grid gap-0.5 pl-3">
                  <strong class="text-xs text-ink">Maximale afstand</strong>
                  <small class="text-xs text-muted">Afstand vanaf de wedstrijdlocatie in meters</small>
                </span>
                <input
                  v-model.number="locationDistanceMetres"
                  class="min-h-9 w-28 rounded-lg border border-line bg-panel px-3 py-1.5 text-right text-ink"
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  :disabled="!locationRestrictionEnabled"
                  required
                />
              </label>
            </div>
            <label
              class="admin-setting-row flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg border border-line bg-control px-3 py-2.5"
            >
              <span class="grid gap-0.5">
                <strong class="text-sm">Expertmodus standaard aan</strong>
                <small class="text-xs font-normal text-muted">Voor nieuwe gebruikersprofielen</small>
              </span>
              <span class="relative flex shrink-0">
                <input
                  v-model="defaultExpertMode"
                  class="peer sr-only"
                  type="checkbox"
                  role="switch"
                  :aria-checked="defaultExpertMode"
                />
                <span
                  class="relative h-6 w-11 rounded-full bg-line transition-colors after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-panel after:shadow-sm after:transition-transform peer-checked:bg-orange peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange"
                  aria-hidden="true"
                ></span>
              </span>
            </label>
            <div class="flex justify-end pt-1">
              <AppIconButton
                type="submit"
                variant="primary"
                :disabled="savingLocationPolicy || busy"
                :title="savingLocationPolicy ? 'Opslaan…' : 'Instellingen opslaan'"
                :aria-label="savingLocationPolicy ? 'Opslaan…' : 'Instellingen opslaan'"
              >
                <svg
                  class="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path d="M5 3h12l4 4v14H3V3Z" />
                  <path d="M7 3v6h10V3M7 21v-7h10v7" />
                </svg>
              </AppIconButton>
            </div>
          </form>
        </section>

        <section
          v-if="activeTab === 'matches'"
          id="admin-panel-matches"
          role="tabpanel"
          aria-labelledby="admin-tab-matches"
        >
          <p v-if="!matches.length" class="mb-3.5 rounded-lg bg-control p-7 text-center text-[.8125rem] text-muted">
            Er staan momenteel geen wedstrijden open.
          </p>
          <div v-else class="grid gap-3">
            <article
              v-for="match in matches"
              :key="match.id"
              class="admin-match grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-[1.125rem] rounded-xl border border-line bg-control p-[1.125rem] max-[45rem]:grid-cols-[auto_1fr]"
            >
              <div
                class="rounded-full px-[.5625rem] py-1 text-[.6875rem] font-bold uppercase data-[status='live']:bg-[#e5484d] data-[status='live']:text-white data-[status='open']:bg-[#fff2cc] data-[status='open']:text-[#6b4e00]"
                :data-status="match.status"
              >
                {{ match.status === 'live' ? 'Live' : 'Open' }}
              </div>
              <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 text-center max-[45rem]:col-span-2">
                <strong>{{ match.teams[0].name }}</strong>
                <span class="font-display text-lg">{{ match.homeScore }} – {{ match.awayScore }}</span>
                <strong>{{ match.teams[1].name }}</strong>
              </div>
              <dl class="m-0 grid gap-1.5 text-xs text-muted max-[45rem]:col-span-2 max-[45rem]:grid-cols-3">
                <div class="grid gap-0.5">
                  <dt class="font-bold">Gepland</dt>
                  <dd class="m-0">{{ displayTime(match.startsAt) }}</dd>
                </div>
                <div class="grid gap-0.5">
                  <dt class="font-bold">Loggen gestart</dt>
                  <dd class="m-0">{{ displayTime(match.createdAt) }}</dd>
                </div>
                <div class="grid gap-0.5">
                  <dt class="font-bold">Gestart door</dt>
                  <dd class="m-0">{{ match.startedBy }}</dd>
                </div>
              </dl>
              <details class="col-span-full row-2 border-t border-line pt-[.6875rem] max-[45rem]:row-auto">
                <summary class="cursor-pointer text-xs font-bold text-muted">
                  {{ match.openEvents.length }} open event{{ match.openEvents.length === 1 ? '' : 's' }}
                </summary>
                <p v-if="!match.openEvents.length" class="mt-2.5 text-xs text-muted">
                  Er zijn geen actieve registraties.
                </p>
                <ul v-else class="mt-2.5 grid max-h-55 list-none gap-px overflow-y-auto p-0">
                  <li
                    v-for="event in match.openEvents"
                    :key="event.id"
                    class="flex items-center justify-between gap-3 bg-panel px-2.5 py-2 text-xs max-[45rem]:flex-col max-[45rem]:items-start max-[45rem]:gap-[.1875rem]"
                  >
                    <div class="flex min-w-0 items-center gap-2">
                      <strong>{{ eventLabel(event.actionType) }}</strong>
                      <span v-if="event.teamName" class="text-muted">{{ event.teamName }}</span>
                      <span v-if="event.value" class="text-muted">{{ event.value }}</span>
                    </div>
                    <small class="text-right text-muted max-[45rem]:text-left"
                      >{{ event.trackerName }} · {{ displayTime(event.occurredAt) }}</small
                    >
                  </li>
                </ul>
              </details>
              <button
                type="button"
                class="admin-danger col-4 row-1 min-h-[2.625rem] cursor-pointer rounded-lg border border-[#c65a51] bg-[#c65a51] px-3.5 py-2 font-bold whitespace-nowrap text-white max-[45rem]:col-span-2 max-[45rem]:row-auto disabled:cursor-not-allowed disabled:opacity-55"
                :disabled="!!closingId"
                @click="closeMatch(match)"
              >
                {{ closingId === match.id ? 'Afsluiten…' : 'Wedstrijd afsluiten' }}
              </button>
            </article>
          </div>
        </section>
      </section>
    </section>
  </main>
</template>
