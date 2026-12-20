<script setup lang="ts">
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
    console.error(`Failed to save local ${locale} copy for ${entry.key}.`, error)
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
  <main class="copy-page">
    <header class="copy-header">
      <div>
        <p class="copy-eyebrow">WATCHTOWER · ADMIN</p>
        <h1>Copy</h1>
        <p>Edit every language manually. Changes are saved only in this browser.</p>
      </div>
      <div class="copy-header-actions">
        <button type="button" @click="resetAll">Restore all defaults</button>
        <a href="./">Back to Watchtower</a>
      </div>
    </header>

    <section class="copy-toolbar" aria-label="Copy filters">
        <label>
          <span>Search</span>
          <input v-model="search" type="search" placeholder="Search key or copy" />
        </label>
        <label>
          <span>Section</span>
          <select v-model="activeSection">
            <option v-for="section in sections" :key="section" :value="section">
              {{ section === 'all' ? 'All sections' : sectionMetadata[section]?.label ?? section }}
            </option>
          </select>
        </label>
        <div class="copy-count">{{ filteredEntries.length }} strings</div>
    </section>

    <p v-if="pageError" class="copy-global-error" role="alert">{{ pageError }}</p>

    <section class="copy-languages" aria-label="Visible languages">
      <span>Show translations</span>
      <label v-for="locale in appLocales.filter((value) => value !== 'en')" :key="locale">
        <input v-model="visibleLocales" type="checkbox" :value="locale" />
        {{ localeLabels[locale] }}
      </label>
    </section>

    <div class="copy-list">
      <details
        v-for="group in filteredGroups"
        :key="group.key"
        class="copy-group"
        :open="groupOpen(group.key)"
        @toggle="onSectionToggle(group.key, $event)"
      >
        <summary>
          <span class="copy-group-title">
            <strong>{{ group.label }}</strong>
            <small>{{ group.description }}</small>
          </span>
          <span class="copy-group-count">{{ group.entries.length }} strings</span>
        </summary>
        <div class="copy-group-items">
          <article v-for="entry in group.entries" :key="entry.key" class="copy-entry">
          <header>
            <div class="copy-key">
              <code>{{ entry.key }}</code>
              <span class="copy-usage">
                <button
                  type="button"
                  :aria-label="`Where ${entry.key} is used`"
                  :aria-describedby="`usage-${entry.key}`"
                >i</button>
                <span :id="`usage-${entry.key}`" role="tooltip">
                  <strong>Used in</strong>
                  <ul v-if="usageFor(entry.key).length">
                    <li v-for="usage in usageFor(entry.key)" :key="usage">{{ usage }}</li>
                  </ul>
                  <p v-else>No direct literal use found. This key may be selected dynamically.</p>
                </span>
              </span>
            </div>
            <span :data-status="localStatus(entry)">{{ localStatus(entry) }}</span>
          </header>

          <label class="copy-source">
            <span>English <small>source language</small></span>
            <textarea
              v-model="drafts[entry.key].translations.en"
              rows="2"
              @change="saveTranslation(entry, 'en')"
            />
          </label>

          <div class="copy-translations">
            <label
              v-for="locale in visibleLocales"
              :key="locale"
              :data-primary="locale === 'nl'"
            >
              <span>{{ localeLabels[locale] }} <small v-if="locale === 'nl'">primary translation</small></span>
              <textarea
                v-model="drafts[entry.key].translations[locale]"
                rows="2"
                @change="saveTranslation(entry, locale)"
              />
            </label>
          </div>

          <footer>
            <span :data-state="drafts[entry.key].status" role="status">
              {{ drafts[entry.key].message }}
            </span>
            <button v-if="hasLocalCopy(entry.key)" type="button" @click="reset(entry)">Restore default</button>
          </footer>
          </article>
        </div>
      </details>
    </div>
  </main>
</template>

<style scoped>
.copy-page {
  min-height: 100vh;
  padding: 32px clamp(16px, 5vw, 72px) 80px;
  color: #17191f;
  background: #f4f3ef;
  font-family: 'DM Sans', sans-serif;
}

.copy-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  max-width: 1440px;
  margin: 0 auto 28px;
}

.copy-eyebrow {
  margin: 0 0 4px;
  color: #d84d16;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .14em;
}

h1 { margin: 0; font: 700 40px/1.1 'Space Grotesk', sans-serif; }
.copy-header p:not(.copy-eyebrow) { max-width: 680px; margin: 10px 0 0; color: #67645f; }
.copy-header a { color: #8f3612; font-size: 13px; font-weight: 700; text-decoration: none; }
.copy-header-actions { display: flex; align-items: center; gap: 16px; }
.copy-header-actions button {
  min-height: 34px; border: 1px solid #c9c4bb; border-radius: 7px; background: #fff;
  padding: 6px 10px; color: #312f2b; font-size: 11px; font-weight: 700; cursor: pointer;
}

.copy-state, .copy-toolbar, .copy-languages, .copy-list, .copy-global-error {
  max-width: 1440px;
  margin-inline: auto;
}
.copy-state { padding: 48px; border: 1px solid #dad6ce; border-radius: 14px; background: white; text-align: center; }
.copy-state-error { display: grid; gap: 8px; border-color: #e5a390; color: #9d331b; }

.copy-toolbar {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) 220px auto;
  align-items: end;
  gap: 12px;
  margin-bottom: 14px;
}
.copy-toolbar label { display: grid; gap: 5px; font-size: 11px; font-weight: 700; }
.copy-toolbar input, .copy-toolbar select, textarea {
  width: 100%;
  border: 1px solid #d2cec6;
  border-radius: 8px;
  background: #fff;
  color: #17191f;
  font: 13px/1.45 'DM Sans', sans-serif;
}
.copy-toolbar input, .copy-toolbar select { min-height: 42px; padding: 9px 11px; }
.copy-count { padding-bottom: 12px; color: #77736b; font-size: 12px; }

.copy-languages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border: 1px solid #dedad2;
  border-radius: 10px;
  background: #ece9e2;
  font-size: 12px;
}
.copy-languages > span { font-weight: 700; }
.copy-languages label { display: flex; align-items: center; gap: 6px; }
.copy-languages input { accent-color: #e45b22; }
.copy-global-error { margin-bottom: 14px; color: #a33c24; font-size: 13px; }

.copy-list { display: grid; gap: 10px; }
.copy-group {
  overflow: clip;
  border: 1px solid #d7d2ca;
  border-radius: 14px;
  background: #efede7;
}
.copy-group > summary {
  display: flex;
  min-height: 68px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  color: #27231f;
  cursor: pointer;
  list-style-position: inside;
}
.copy-group > summary::marker { color: #e45b22; font-size: 16px; }
.copy-group-title { display: grid; flex: 1; gap: 3px; }
.copy-group-title strong { font: 700 15px/1.2 'Space Grotesk', sans-serif; }
.copy-group-title small { color: #746e65; font-size: 11px; font-weight: 400; }
.copy-group-count {
  flex: none;
  border-radius: 999px;
  background: #ded9d0;
  padding: 3px 9px;
  color: #635d54;
  font-size: 10px;
  font-weight: 700;
}
.copy-group-items { display: grid; gap: 10px; padding: 0 10px 10px; }
.copy-entry {
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid #dedad2;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px #30271908;
}
.copy-entry > header { display: flex; justify-content: space-between; gap: 12px; align-items: center; }
.copy-key { display: flex; min-width: 0; align-items: center; gap: 7px; }
.copy-entry code { color: #5d5952; font-size: 11px; overflow-wrap: anywhere; }
.copy-entry > header span {
  border-radius: 999px; padding: 2px 8px; background: #edeae4;
  color: #706b63; font-size: 10px; font-weight: 700; text-transform: uppercase;
}
.copy-usage { position: relative; flex: none; padding: 0; background: transparent; }
.copy-usage button {
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border: 1px solid #aaa49a;
  border-radius: 50%;
  background: #fff;
  color: #666057;
  font: italic 700 11px/1 Georgia, serif;
  cursor: help;
}
.copy-usage [role='tooltip'] {
  position: absolute;
  z-index: 20;
  top: calc(100% + 7px);
  left: 0;
  display: none;
  width: min(420px, 80vw);
  padding: 10px 12px;
  border-radius: 8px;
  background: #27231f;
  box-shadow: 0 8px 28px #0004;
  color: #fff;
  font-size: 11px;
  font-weight: 400;
  line-height: 1.45;
  text-transform: none;
}
.copy-usage:hover [role='tooltip'], .copy-usage:focus-within [role='tooltip'] { display: block; }
.copy-usage [role='tooltip'] strong { display: block; margin-bottom: 4px; }
.copy-usage ul { display: grid; gap: 3px; max-height: 220px; margin: 0; padding: 0 0 0 15px; overflow-y: auto; }
.copy-usage p { margin: 0; color: #d8d4cd; }
.copy-entry > header span[data-status='stale'] { background: #fff0ce; color: #845c08; }
.copy-entry > header span[data-status='current'], .copy-entry > header span[data-status='saved'] { background: #dceedd; color: #286a31; }
.copy-entry > header span[data-status='error'] { background: #f9dfd9; color: #a23a25; }
.copy-entry > header span[data-status='local'] { background: #dae8fc; color: #244c83; }

.copy-source, .copy-translations label { display: grid; gap: 6px; color: #4d4943; font-size: 11px; font-weight: 700; }
.copy-source { border-left: 3px solid #e45b22; padding-left: 11px; }
.copy-translations label[data-primary='true'] { border-left: 3px solid #397f4c; padding-left: 11px; }
.copy-source small, .copy-translations small { margin-left: 4px; color: #918c83; font-weight: 400; }
textarea { resize: vertical; min-height: 62px; padding: 9px 10px; }
textarea:focus { border-color: #e45b22; outline: 2px solid #f4c4ae; }

.copy-translations { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
.copy-entry footer { display: flex; min-height: 32px; align-items: center; gap: 8px; }
.copy-entry footer span { flex: 1; color: #6b665f; font-size: 11px; }
.copy-entry footer span[data-state='error'] { color: #aa3822; }
.copy-entry footer span[data-state='saved'] { color: #287135; }
.copy-entry footer button {
  min-height: 32px; border: 1px solid #c9c4bb; border-radius: 7px; background: white;
  padding: 5px 10px; color: #312f2b; font-size: 11px; font-weight: 700; cursor: pointer;
}
.copy-entry footer button:nth-last-child(2) { border-color: #e45b22; background: #e45b22; color: white; }
.copy-entry footer button:disabled { cursor: wait; opacity: .6; }

@media (max-width: 700px) {
  .copy-page { padding: 20px 12px 60px; }
  .copy-header { display: grid; }
  .copy-toolbar { grid-template-columns: 1fr; }
  .copy-count { padding: 0; }
  .copy-entry footer { flex-wrap: wrap; }
  .copy-entry footer span { flex-basis: 100%; }
}
</style>
