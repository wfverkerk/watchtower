<script setup lang="ts">
import { reportError } from '../services/logger'
import { computed, reactive, ref } from 'vue'
import { flattenedMessages, type CopyEntry } from '../i18n/copyCatalog'
import { appLocales, localeLabels, type AppLocale } from '../i18n/types'
import {
  hasLocalCopy,
  loadAppCopyOverrides,
  resetAllLocalCopy,
  resetLocalCopy,
  saveLocalCopy,
} from '../services/appCopy'
import copyUsage from 'virtual:copy-usage'
import { copyOverride } from '../i18n/copyOverrides'
import { copyAliasKeys } from '../i18n/commonCopy'

type RowStatus = 'idle' | 'error' | 'saved'
type CopyGroup = {
  key: string
  label: string
  description: string
  entries: CopyEntry[]
}
type DraftRow = {
  translations: Record<AppLocale, string>
  status: RowStatus
  message: string
}

loadAppCopyOverrides()
const entries = flattenedMessages()
const drafts = reactive<Record<string, DraftRow>>({})
const pageError = ref('')
const search = ref('')
const activeSection = ref('all')
const visibleLocales = ref<Array<Exclude<AppLocale, 'en'>>>(['nl', 'cs', 'pl', 'el', 'tr'])
const expandedSections = reactive(new Set(['common']))
const sectionMetadata: Record<string, { label: string; description: string }> = {
  common: { label: 'Common copy', description: 'Shared words and labels reused across the app.' },
  app: { label: 'App & navigation', description: 'Global names, navigation and connection status.' },
  userProfile: { label: 'Profile & preferences', description: 'Profile setup, language and device preferences.' },
  diagnostics: { label: 'Diagnostics', description: 'Development and server diagnostic labels.' },
  usageAnalytics: { label: 'Usage analytics', description: 'Local product usage overview and privacy copy.' },
  scoreboard: { label: 'Scoreboard & clock', description: 'Scores, periods, timing and team labels.' },
  teamSetup: { label: 'Match & team setup', description: 'New game, rosters, opponents and starting lineups.' },
  controls: { label: 'Live controls', description: 'Buttons and controls used while scoring a match.' },
  activity: { label: 'Match activity', description: 'Timeline, substitutions and live team statistics.' },
  picker: { label: 'Action details', description: 'Player, shot, foul and event follow-up choices.' },
  lineup: { label: 'Lineup editor', description: 'Period starters and lineup editing.' },
  actions: { label: 'Recorded actions', description: 'Labels for saved shots, fouls and other events.' },
  statistics: { label: 'Statistics', description: 'Team, player and match statistics screens.' },
  report: { label: 'Match reports', description: 'Shared match reports and printable summaries.' },
  roles: { label: 'Scorer & access roles', description: 'Sharing, access and scorer-role messages.' },
  thanks: { label: 'Completion', description: 'End-of-match and thank-you messages.' },
  sessions: { label: 'Matches & sessions', description: 'Live, shared, offline and completed match sessions.' },
  sync: { label: 'Sharing & sync', description: 'Online status, synchronization and connection errors.' },
  errors: { label: 'Errors & validation', description: 'General failures and invalid-data messages.' },
}

for (const entry of entries) {
  const translations = { ...entry.translations }
  for (const locale of appLocales) {
    translations[locale] = copyOverride(locale, entry.key) ?? translations[locale]
  }
  drafts[entry.key] = {
    translations,
    status: 'idle',
    message: '',
  }
}

const sections = computed(() => ['all', ...new Set(entries.map(({ key }) => key.split('.')[0]))])
const filteredEntries = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return entries.filter((entry) => {
    const inSection = activeSection.value === 'all' || entry.key.startsWith(`${activeSection.value}.`)
    const haystack = `${entry.key} ${Object.values(drafts[entry.key].translations).join(' ')}`.toLocaleLowerCase()
    return inSection && (!query || haystack.includes(query))
  })
})
const filteredGroups = computed<CopyGroup[]>(() => {
  const groups = new Map<string, CopyGroup>()
  for (const entry of filteredEntries.value) {
    const key = entry.key.split('.')[0]
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: sectionMetadata[key]?.label ?? key.replace(/([a-z])([A-Z])/g, '$1 $2'),
        description: sectionMetadata[key]?.description ?? 'Other app copy in this area.',
        entries: [],
      })
    }
    groups.get(key)!.entries.push(entry)
  }
  return [...groups.values()]
})

function onSectionToggle(key: string, event: Event) {
  const open = (event.currentTarget as HTMLDetailsElement).open
  if (open) expandedSections.add(key)
  else expandedSections.delete(key)
}

function groupOpen(key: string) {
  return Boolean(search.value.trim()) || activeSection.value !== 'all' || expandedSections.has(key)
}

function saveTranslation(entry: CopyEntry, locale: AppLocale) {
  const draft = drafts[entry.key]
  try {
    saveLocalCopy(entry.key, locale, draft.translations[locale])
    draft.status = 'saved'
    draft.message = `${localeLabels[locale]} saved locally.`
    pageError.value = ''
  } catch (error) {
    reportError(`Failed to save local ${locale} copy for ${entry.key}.`, error)
    draft.status = 'error'
    draft.message = error instanceof Error ? error.message : 'Local save failed.'
  }
}

function reset(entry: CopyEntry) {
  const draft = drafts[entry.key]
  try {
    resetLocalCopy(entry.key)
    draft.translations = { ...entry.translations }
    draft.status = 'saved'
    draft.message = 'Default copy restored locally.'
  } catch (error) {
    draft.status = 'error'
    draft.message = error instanceof Error ? error.message : 'Local reset failed.'
  }
}

function resetAll() {
  if (!window.confirm('Restore all local copy to the default strings?')) return
  try {
    resetAllLocalCopy()
    for (const entry of entries) {
      drafts[entry.key].translations = { ...entry.translations }
      drafts[entry.key].status = 'idle'
      drafts[entry.key].message = ''
    }
    pageError.value = ''
  } catch (error) {
    pageError.value = error instanceof Error ? error.message : 'Local reset failed.'
  }
}

function localStatus(entry: CopyEntry) {
  return hasLocalCopy(entry.key) ? 'local' : 'default'
}

function usageFor(key: string) {
  return [...new Set(copyAliasKeys(key).flatMap((alias) => copyUsage[alias] ?? []))]
}
</script>

<template>
  <main
    class="min-h-screen bg-[#f4f3ef] px-[clamp(16px,5vw,72px)] pt-8 pb-20 font-['DM_Sans',sans-serif] text-[#17191f] max-[700px]:px-3 max-[700px]:pt-5 max-[700px]:pb-15"
  >
    <header class="mx-auto mb-7 flex max-w-[1440px] items-start justify-between gap-6 max-[700px]:grid">
      <div>
        <p class="mb-1 text-[11px] font-bold tracking-[.14em] text-[#d84d16]">WATCHTOWER · ADMIN</p>
        <h1 class="m-0 font-['Space_Grotesk',sans-serif] text-[40px] leading-[1.1] font-bold">Copy</h1>
        <p class="mt-2.5 mb-0 max-w-[680px] text-[#67645f]">
          Edit every language manually. Changes are saved only in this browser.
        </p>
      </div>
      <div class="flex items-center gap-4">
        <button
          type="button"
          class="min-h-[34px] cursor-pointer rounded-[7px] border border-[#c9c4bb] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#312f2b]"
          @click="resetAll"
        >
          Restore all defaults
        </button>
        <a class="text-[13px] font-bold text-[#8f3612] no-underline" href="./">Back to Watchtower</a>
      </div>
    </header>

    <section
      class="mx-auto mb-3.5 grid max-w-[1440px] grid-cols-[minmax(220px,1fr)_220px_auto] items-end gap-3 max-[700px]:grid-cols-1"
      aria-label="Copy filters"
    >
      <label class="grid gap-[5px] text-[11px] font-bold">
        <span>Search</span>
        <input
          v-model="search"
          class="min-h-[42px] w-full rounded-lg border border-[#d2cec6] bg-white px-[11px] py-[9px] font-['DM_Sans',sans-serif] text-[13px] leading-[1.45] text-[#17191f]"
          type="search"
          placeholder="Search key or copy"
        />
      </label>
      <label class="grid gap-[5px] text-[11px] font-bold">
        <span>Section</span>
        <select
          v-model="activeSection"
          class="min-h-[42px] w-full rounded-lg border border-[#d2cec6] bg-white px-[11px] py-[9px] font-['DM_Sans',sans-serif] text-[13px] leading-[1.45] text-[#17191f]"
        >
          <option v-for="section in sections" :key="section" :value="section">
            {{ section === 'all' ? 'All sections' : (sectionMetadata[section]?.label ?? section) }}
          </option>
        </select>
      </label>
      <div class="pb-3 text-xs text-[#77736b] max-[700px]:p-0">{{ filteredEntries.length }} strings</div>
    </section>

    <p v-if="pageError" class="mx-auto mb-3.5 max-w-[1440px] text-[13px] text-[#a33c24]" role="alert">
      {{ pageError }}
    </p>

    <section
      class="mx-auto mb-3.5 flex max-w-[1440px] flex-wrap items-center gap-x-[18px] gap-y-3 rounded-[10px] border border-[#dedad2] bg-[#ece9e2] px-3.5 py-3 text-xs"
      aria-label="Visible languages"
    >
      <span class="font-bold">Show translations</span>
      <label
        v-for="locale in appLocales.filter((value) => value !== 'en')"
        :key="locale"
        class="flex items-center gap-1.5"
      >
        <input v-model="visibleLocales" class="accent-[#e45b22]" type="checkbox" :value="locale" />
        {{ localeLabels[locale] }}
      </label>
    </section>

    <div class="mx-auto grid max-w-[1440px] gap-2.5">
      <details
        v-for="group in filteredGroups"
        :key="group.key"
        class="overflow-clip rounded-[14px] border border-[#d7d2ca] bg-[#efede7]"
        :open="groupOpen(group.key)"
        @toggle="onSectionToggle(group.key, $event)"
      >
        <summary
          class="flex min-h-[68px] cursor-pointer items-center justify-between gap-4 px-[18px] py-3.5 text-[#27231f] [list-style-position:inside] marker:text-base marker:text-[#e45b22]"
        >
          <span class="grid flex-1 gap-[3px]">
            <strong class="font-['Space_Grotesk',sans-serif] text-[15px] leading-[1.2] font-bold">{{
              group.label
            }}</strong>
            <small class="text-[11px] font-normal text-[#746e65]">{{ group.description }}</small>
          </span>
          <span class="flex-none rounded-full bg-[#ded9d0] px-[9px] py-[3px] text-[10px] font-bold text-[#635d54]"
            >{{ group.entries.length }} strings</span
          >
        </summary>
        <div class="grid gap-2.5 px-2.5 pb-2.5">
          <article
            v-for="entry in group.entries"
            :key="entry.key"
            class="grid gap-3.5 rounded-xl border border-[#dedad2] bg-white p-4 shadow-[0_2px_8px_#30271908]"
          >
            <header class="flex items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-[7px]">
                <code class="break-anywhere text-[11px] text-[#5d5952]">{{ entry.key }}</code>
                <span
                  class="group/usage relative flex-none bg-transparent p-0 text-[10px] font-bold text-[#706b63] uppercase"
                >
                  <button
                    type="button"
                    class="grid size-[18px] cursor-help place-items-center rounded-full border border-[#aaa49a] bg-white font-[italic_700_11px/1_Georgia,serif] text-[#666057]"
                    :aria-label="`Where ${entry.key} is used`"
                    :aria-describedby="`usage-${entry.key}`"
                  >
                    i
                  </button>
                  <span
                    :id="`usage-${entry.key}`"
                    role="tooltip"
                    class="absolute top-[calc(100%+7px)] left-0 z-20 hidden w-[min(420px,80vw)] rounded-lg bg-[#27231f] p-[10px_12px] text-[11px] leading-[1.45] font-normal whitespace-normal text-white normal-case shadow-[0_8px_28px_#0004] group-hover/usage:block group-focus-within/usage:block"
                  >
                    <strong class="mb-1 block">Used in</strong>
                    <ul
                      v-if="usageFor(entry.key).length"
                      class="my-0 grid max-h-[220px] list-disc gap-[3px] overflow-y-auto pr-0 pl-[15px]"
                    >
                      <li v-for="usage in usageFor(entry.key)" :key="usage">{{ usage }}</li>
                    </ul>
                    <p v-else class="m-0 text-[#d8d4cd]">
                      No direct literal use found. This key may be selected dynamically.
                    </p>
                  </span>
                </span>
              </div>
              <span
                :data-status="localStatus(entry)"
                class="rounded-full bg-[#edeae4] px-2 py-0.5 text-[10px] font-bold text-[#706b63] uppercase data-[status='local']:bg-[#dae8fc] data-[status='local']:text-[#244c83]"
                >{{ localStatus(entry) }}</span
              >
            </header>

            <label class="grid gap-1.5 border-l-[3px] border-[#e45b22] pl-[11px] text-[11px] font-bold text-[#4d4943]">
              <span>English <small class="ml-1 font-normal text-[#918c83]">source language</small></span>
              <textarea
                v-model="drafts[entry.key].translations.en"
                class="min-h-[62px] w-full resize-y rounded-lg border border-[#d2cec6] bg-white px-2.5 py-[9px] font-['DM_Sans',sans-serif] text-[13px] leading-[1.45] text-[#17191f] focus:border-[#e45b22] focus:outline-[2px_solid_#f4c4ae]"
                rows="2"
                @change="saveTranslation(entry, 'en')"
              />
            </label>

            <div class="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
              <label
                v-for="locale in visibleLocales"
                :key="locale"
                :data-primary="locale === 'nl'"
                class="grid gap-1.5 text-[11px] font-bold text-[#4d4943] data-[primary='true']:border-l-[3px] data-[primary='true']:border-[#397f4c] data-[primary='true']:pl-[11px]"
              >
                <span
                  >{{ localeLabels[locale] }}
                  <small v-if="locale === 'nl'" class="ml-1 font-normal text-[#918c83]"
                    >primary translation</small
                  ></span
                >
                <textarea
                  v-model="drafts[entry.key].translations[locale]"
                  class="min-h-[62px] w-full resize-y rounded-lg border border-[#d2cec6] bg-white px-2.5 py-[9px] font-['DM_Sans',sans-serif] text-[13px] leading-[1.45] text-[#17191f] focus:border-[#e45b22] focus:outline-[2px_solid_#f4c4ae]"
                  rows="2"
                  @change="saveTranslation(entry, locale)"
                />
              </label>
            </div>

            <footer class="flex min-h-8 items-center gap-2 max-[700px]:flex-wrap">
              <span
                :data-state="drafts[entry.key].status"
                role="status"
                class="flex-1 text-[11px] text-[#6b665f] data-[state='error']:text-[#aa3822] data-[state='saved']:text-[#287135] max-[700px]:basis-full"
              >
                {{ drafts[entry.key].message }}
              </span>
              <button
                v-if="hasLocalCopy(entry.key)"
                type="button"
                class="min-h-8 cursor-pointer rounded-[7px] border border-[#c9c4bb] bg-white px-2.5 py-[5px] text-[11px] font-bold text-[#312f2b] disabled:cursor-wait disabled:opacity-60"
                @click="reset(entry)"
              >
                Restore default
              </button>
            </footer>
          </article>
        </div>
      </details>
    </div>
  </main>
</template>
