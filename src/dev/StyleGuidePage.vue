<script setup lang="ts">
import { computed, ref, watch } from 'vue'

type CountedValue = { value: string; uses: number }

const sourceModules = import.meta.glob([
  '../style.css',
  '../App.vue',
  '../ui/*.vue',
  '../features/**/*.vue',
  '../pages/*.vue',
], {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>
const sources = Object.entries(sourceModules).map(([path, source]) => ({ path, source }))
const fullSource = sources.map(({ source }) => source).join('\n')

function componentNameFromPath(path: string) {
  if (!path.endsWith('.vue') || path.endsWith('/App.vue')) return null
  return path.split('/').pop()!.replace('.vue', '')
}

function previewUrl(component: string | null) {
  return component ? `./dev?component=${encodeURIComponent(component)}` : null
}

function countMatches(pattern: RegExp, normalize = (value: string) => value): CountedValue[] {
  const counts = new Map<string, number>()
  for (const match of fullSource.matchAll(pattern)) {
    const value = normalize(match[1] ?? match[0]).trim()
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, uses]) => ({ value, uses }))
    .sort((a, b) => b.uses - a.uses || a.value.localeCompare(b.value))
}

function normalizeHex(value: string) {
  const characters = value.slice(1)
  return `#${characters.length === 3 || characters.length === 4
    ? [...characters].map((character) => character.repeat(2)).join('')
    : characters}`.toLowerCase()
}

const colors = countMatches(/#[\da-fA-F]{3,8}\b/g, normalizeHex)
const colorPreviewComponents = new Map<string, Set<string>>()
for (const { path, source } of sources) {
  const component = componentNameFromPath(path)
  if (!component) continue
  for (const match of source.matchAll(/#[\da-fA-F]{3,8}\b/g)) {
    const color = normalizeHex(match[0])
    colorPreviewComponents.set(color, new Set([...(colorPreviewComponents.get(color) ?? []), component]))
  }
}
function previewComponentForColor(value: string) {
  return [...(colorPreviewComponents.get(value) ?? [])][0] ?? null
}
const colorQuery = ref('')
const frequentlyUsedColors = colors.filter(({ uses }) => uses > 1)
const purpleHazeColors = new Set([
  '#120b0f99',
  '#211923',
  '#2a1f2d',
  '#34272f',
  '#3b2c35',
  '#3e96c0',
  '#437496',
  '#4cb5e9',
  '#574d68',
  '#576e65',
  '#5cc8ff',
  '#6f627d',
  '#749f88',
  '#823a47',
  '#84bc9c',
  '#89808e',
  '#a33f4b',
  '#c94b58',
  '#d14d5a',
  '#db5461',
  '#e8e1ef',
  '#f6ae2d',
  '#f6ca83',
])
const colorFamilyOrder = [
  'Wit',
  'Grijs',
  'Zwart',
  'Rood & roze',
  'Oranje & bruin',
  'Geel',
  'Groen',
  'Turquoise',
  'Blauw',
  'Paars',
]

function colorFamily(value: string) {
  const red = Number.parseInt(value.slice(1, 3), 16) / 255
  const green = Number.parseInt(value.slice(3, 5), 16) / 255
  const blue = Number.parseInt(value.slice(5, 7), 16) / 255
  const maximum = Math.max(red, green, blue)
  const minimum = Math.min(red, green, blue)
  const lightness = (maximum + minimum) / 2
  const difference = maximum - minimum

  if (difference < 0.055) {
    if (lightness > 0.92) return 'Wit'
    if (lightness < 0.13) return 'Zwart'
    return 'Grijs'
  }

  const saturation = difference / (1 - Math.abs(2 * lightness - 1))
  if (saturation < 0.12) {
    if (lightness > 0.92) return 'Wit'
    if (lightness < 0.16) return 'Zwart'
    return 'Grijs'
  }

  let hue = 0
  if (maximum === red) hue = ((green - blue) / difference) % 6
  else if (maximum === green) hue = (blue - red) / difference + 2
  else hue = (red - green) / difference + 4
  hue = (hue * 60 + 360) % 360

  if (hue < 15 || hue >= 345) return 'Rood & roze'
  if (hue < 45) return 'Oranje & bruin'
  if (hue < 70) return 'Geel'
  if (hue < 155) return 'Groen'
  if (hue < 195) return 'Turquoise'
  if (hue < 260) return 'Blauw'
  return 'Paars'
}

const colorGroups = computed(() => {
  const query = colorQuery.value.trim().toLowerCase()
  const groups = new Map<string, CountedValue[]>()
  for (const color of colors.filter(({ value }) => !query || value.includes(query))) {
    const family = colorFamily(color.value)
    groups.set(family, [...(groups.get(family) ?? []), color])
  }
  return colorFamilyOrder
    .filter((family) => groups.has(family))
    .map((family) => ({ name: family, colors: groups.get(family)! }))
})

const tokens = [
  { name: 'Merk oranje', token: '--orange', light: '#f26a36', dark: '#f27b4f', use: 'Acties, focus en merkaccenten' },
  { name: 'Merk blauw', token: '--blue', light: '#5d72d9', dark: '#8292f2', use: 'Informatie en secundaire accenten' },
  { name: 'Tekst', token: '--ink', light: '#242323', dark: '#eceef2', use: 'Koppen, labels en hoofdtekst' },
  { name: 'Gedempte tekst', token: '--muted', light: '#85827b', dark: '#a0a6b2', use: 'Hulptekst en ondersteunende labels' },
  { name: 'Lijn', token: '--line', light: '#eeece7', dark: '#343943', use: 'Randen en scheidingen' },
  { name: 'Paneel', token: '--panel', light: '#ffffff', dark: '#20232b', use: 'Kaarten, velden en dialogen' },
  { name: 'Pagina', token: '--page', light: '#f7f6f3', dark: '#17191f', use: 'Algemene pagina-achtergrond' },
]

const fonts = [
  { name: 'DM Sans', role: 'Interface & body', weights: '400, 500, 600, 700', className: 'style-font-sans', sample: 'Rustig, helder en leesbaar.' },
  { name: 'Space Grotesk', role: 'Koppen & merk', weights: '500, 600, 700', className: 'style-font-display', sample: 'Koptekst met karakter.' },
  { name: 'Barlow', role: 'Scores & cijfers', weights: '400, 600, 700', className: 'style-font-barlow', sample: '48 : 42' },
  { name: 'Barlow Semi Condensed', role: 'Compacte wedstrijdlabels', weights: '400, 700', className: 'style-font-barlow-condensed', sample: 'PERIODE 2 · LIVE' },
]

const fontPreviewFallbacks: Record<string, string> = {
  'DM Sans': 'AppButton',
  'Space Grotesk': 'PageHeader',
  Barlow: 'ActivityPanel',
  'Barlow Semi Condensed': 'Scoreboard',
}
function previewComponentForFont(font: (typeof fonts)[number]) {
  const utility = font.name === 'Space Grotesk' ? 'font-display' : null
  const direct = sources.find(({ path, source }) =>
    componentNameFromPath(path)
    && (source.includes(`font-family: '${font.name}'`)
      || source.includes(`font-family: "${font.name}"`)
      || (utility && source.includes(utility))),
  )
  return componentNameFromPath(direct?.path ?? '') ?? fontPreviewFallbacks[font.name]
}

const tailwindFontSizes: Record<string, string> = {
  xs: '12px',
  sm: '14px',
  base: '16px',
  lg: '18px',
  xl: '20px',
  '2xl': '24px',
  '3xl': '30px',
  '4xl': '36px',
  '5xl': '48px',
  '6xl': '60px',
  '7xl': '72px',
  '8xl': '96px',
  '9xl': '128px',
}
const purpleHazeFontSizes = new Set([
  '30px',
  '40px',
  'clamp(43px, 14vw, 56px)',
])

function normalizeFontSize(value: string) {
  const cleaned = value
    .replace(/\s*!important/g, '')
    .replaceAll('_', ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const fixed = cleaned.match(/^(\d+(?:\.\d+)?)(px|rem|em)$/)
  if (!fixed) return cleaned.replace(/\s*,\s*/g, ', ')
  const amount = Number(fixed[1])
  const multiplier = fixed[2] === 'px' ? 1 : 16
  return `${amount * multiplier}px`
}

function fontSizeSampleValue(value: string) {
  if (value === 'inherit') return '14px'
  return value
    .replace('var(--team-club-size)', 'var(--team-club-size, 16px)')
    .replace('var(--team-name-size)', 'var(--team-name-size, 13px)')
}

function collectFontSizes() {
  const counts = new Map<string, { uses: number; components: Set<string> }>()
  const add = (value: string, path: string) => {
    const normalized = normalizeFontSize(value).replace(/!$/, '')
    const current = counts.get(normalized) ?? { uses: 0, components: new Set<string>() }
    const component = componentNameFromPath(path)
    current.uses += 1
    if (component) current.components.add(component)
    counts.set(normalized, current)
  }

  for (const { path, source } of sources) {
    for (const match of source.matchAll(/font-size\s*:\s*([^;}]+)/g)) add(match[1]!, path)
    for (const match of source.matchAll(/(?<![\w-])(?:[^\s:]+:)*text-\[([^\]]+)\]/g)) {
      const value = match[1]!.replaceAll('_', ' ').trim().replace(/!$/, '')
      if (/(?:px|rem|em|clamp\(|calc\(|var\(|inherit)/.test(value)) add(value, path)
    }
    for (const match of source.matchAll(/(?<![\w-])(?:[^\s:]+:)*text-(xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g)) {
      add(tailwindFontSizes[match[1]!]!, path)
    }
  }

  return [...counts.entries()]
    .map(([value, { uses, components }]) => ({
      value,
      uses,
      sampleValue: fontSizeSampleValue(value),
      previewComponent: [...components][0] ?? null,
      fixedPixels: /^(\d+(?:\.\d+)?)px$/.exec(value)
        ? Number(/^(\d+(?:\.\d+)?)px$/.exec(value)![1])
        : null,
    }))
    .sort((a, b) => {
      if (a.fixedPixels !== null && b.fixedPixels !== null) return a.fixedPixels - b.fixedPixels
      if (a.fixedPixels !== null) return -1
      if (b.fixedPixels !== null) return 1
      return a.value.localeCompare(b.value)
    })
}

const fontSizes = collectFontSizes()
const fixedFontSizes = fontSizes.filter(({ fixedPixels }) => fixedPixels !== null)
const dynamicFontSizes = fontSizes.filter(({ fixedPixels }) => fixedPixels === null)
const fontSizeDeclarations = fontSizes.reduce((sum, { uses }) => sum + uses, 0)

const radii = countMatches(/(?:border-radius:\s*|rounded-\[)(\d+(?:\.\d+)?(?:px|rem)?)(?:\])?/g)
  .slice(0, 12)
const spacing = [
  { value: '4 px', width: '4px', use: 'Compacte details' },
  { value: '8 px', width: '8px', use: 'Basisafstand' },
  { value: '12 px', width: '12px', use: 'Controle- en labelgroepen' },
  { value: '16 px', width: '16px', use: 'Sectie- en kaartinhoud' },
  { value: '20 px', width: '20px', use: 'Ruimere kaartpadding' },
  { value: '28–40 px', width: '36px', use: 'Pagina- en previewmarges' },
]

const navigation = [
  { id: 'overzicht', label: 'Overzicht' },
  { id: 'kleuren', label: 'Kleuren' },
  { id: 'typografie', label: 'Typografie' },
  { id: 'vorm', label: 'Vorm & afstand' },
  { id: 'componenten', label: 'Componenten' },
]

const activeSection = ref('overzicht')
const dark = ref(document.documentElement.dataset.theme === 'dark')
const copied = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined

watch(dark, (value) => {
  document.documentElement.dataset.theme = value ? 'dark' : 'light'
})

function selectSection(id: string) {
  activeSection.value = id
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = `${value} gekopieerd`
  } catch (error) {
    console.error('Failed to copy style value.', error)
    copied.value = 'Kopiëren is mislukt'
  }
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = ''
  }, 1800)
}
</script>

<template>
  <div class="style-guide min-h-screen bg-page text-ink">
    <header class="style-topbar flex h-[72px] items-center justify-between border-b border-line bg-panel px-7">
      <div class="flex items-center gap-3">
        <span class="grid size-9 place-items-center rounded-[10px] bg-orange font-display text-sm font-bold text-white">W</span>
        <div>
          <p class="m-0 font-display text-[15px] font-bold">Watchtower stijlgids</p>
          <p class="m-0 text-[11px] text-muted">Visuele taal · {{ sources.length }} bronbestanden</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <a class="rounded-md border border-line px-3 py-2 text-xs font-bold text-ink no-underline hover:bg-page" href="./dev">Componenten</a>
        <a class="rounded-md border border-line px-3 py-2 text-xs font-bold text-ink no-underline hover:bg-page" href="./">Naar de app</a>
        <button class="rounded-md border border-line bg-page px-3 py-2 text-xs font-bold text-ink" type="button" @click="dark = !dark">
          {{ dark ? 'Licht' : 'Donker' }}
        </button>
      </div>
    </header>

    <div class="grid min-h-[calc(100vh-72px)] grid-cols-[260px_minmax(0,1fr)]">
      <aside class="style-sidebar h-[calc(100vh-72px)] overflow-y-auto border-r border-line bg-panel p-4">
        <p class="px-2 pt-1 text-[10px] font-bold tracking-[0.12em] text-muted uppercase">Ontwerpsysteem</p>
        <nav class="mt-3" aria-label="Stijlgids">
          <button
            v-for="item in navigation"
            :key="item.id"
            type="button"
            class="flex w-full items-center justify-between rounded-lg border-0 px-2.5 py-2.5 text-left text-xs font-semibold text-muted hover:bg-page hover:text-ink"
            :class="{ 'bg-[#fff1ea] text-[#a84420] dark:bg-[#38251f] dark:text-[#ffad86]': activeSection === item.id }"
            @click="selectSection(item.id)"
          >
            {{ item.label }}
            <span class="opacity-45">›</span>
          </button>
        </nav>
        <div class="mt-7 rounded-xl border border-line bg-page p-4">
          <p class="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Automatisch opgebouwd</p>
          <p class="mb-0 text-[11px] leading-relaxed text-muted">
            Kleurwaarden en gebruiksfrequenties komen rechtstreeks uit de huidige bronbestanden.
          </p>
        </div>
      </aside>

      <main class="min-w-0 px-7 py-8">
        <div class="mx-auto max-w-[1260px]">
          <section id="overzicht" class="scroll-mt-6">
            <div class="flex items-end justify-between gap-6">
              <div>
                <p class="eyebrow">Watchtower design language</p>
                <h1 class="m-0 font-display text-[34px] tracking-[-1.2px]">Helder tijdens de wedstrijd.</h1>
                <p class="mt-3 mb-0 max-w-[720px] text-sm leading-6 text-muted">
                  Een compacte, sportieve stijl met krachtige contrasten, warme accenten en direct leesbare cijfers.
                  De interface blijft rustig op mobiel en schaalbaar naar het scorebord op tablet.
                </p>
              </div>
              <span class="shrink-0 rounded-full border border-line bg-panel px-3 py-1.5 text-[10px] font-bold text-muted">
                {{ colors.length }} kleuren
              </span>
            </div>

            <div class="mt-7 grid grid-cols-[1.4fr_1fr_1fr] gap-4">
              <article class="rounded-xl border border-line bg-panel p-5">
                <span class="text-[10px] font-bold tracking-[0.1em] text-orange uppercase">Merk</span>
                <p class="mt-8 mb-0 font-display text-[30px] font-bold tracking-[-1px]">watchtower.</p>
                <div class="mt-2 h-1.5 w-16 rounded-full bg-orange" />
              </article>
              <article class="rounded-xl border border-line bg-panel p-5">
                <span class="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Ritme</span>
                <p class="mt-5 mb-0 font-display text-4xl font-bold">48:42</p>
                <p class="mt-2 mb-0 text-xs text-muted">Groot, direct, scanbaar</p>
              </article>
              <article class="rounded-xl border border-line bg-[#242323] p-5 text-white dark:bg-[#111318]">
                <span class="text-[10px] font-bold tracking-[0.1em] text-[#f6a482] uppercase">Contrast</span>
                <p class="mt-5 mb-0 font-display text-2xl font-bold">Actie vóór decoratie.</p>
                <p class="mt-2 mb-0 text-xs text-[#c7c8ca]">Warm oranje leidt, blauw informeert.</p>
              </article>
            </div>
          </section>

          <section id="kleuren" class="mt-14 scroll-mt-6">
            <div class="style-section-heading">
              <div>
                <p class="eyebrow">01 · Kleur</p>
                <h2 class="m-0 text-[25px]">Semantisch palet</h2>
              </div>
              <p class="mb-0 max-w-[540px] text-xs leading-5 text-muted">
                Gebruik CSS-tokens in plaats van losse waarden. Zo blijven licht en donker synchroon.
              </p>
            </div>

            <div class="mt-5 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
              <button
                v-for="token in tokens"
                :key="token.token"
                type="button"
                class="style-token-card overflow-hidden rounded-xl border border-line bg-panel p-0 text-left"
                @click="copy(`var(${token.token})`)"
              >
                <span class="grid h-20 grid-cols-2">
                  <span class="grid place-items-center text-[10px] font-bold text-white" :style="{ background: token.light }">Licht</span>
                  <span class="grid place-items-center text-[10px] font-bold text-white" :style="{ background: token.dark }">Donker</span>
                </span>
                <span class="block p-4">
                  <span class="flex items-center justify-between gap-2">
                    <strong class="text-xs">{{ token.name }}</strong>
                    <code class="text-[10px] text-muted">{{ token.token }}</code>
                  </span>
                  <span class="mt-1.5 block text-[11px] leading-4 text-muted">{{ token.use }}</span>
                </span>
              </button>
            </div>

            <div class="mt-8 flex items-center justify-between gap-4 rounded-xl border border-line bg-panel p-4">
              <div>
                <h3 class="m-0 text-sm">Alle gebruikte kleurwaarden</h3>
                <p class="mt-1 mb-0 text-[11px] text-muted">
                  {{ frequentlyUsedColors.length }} functionele waarden · {{ colors.length }} totaal
                </p>
              </div>
              <label>
                <span class="sr-only">Filter kleuren</span>
                <input
                  v-model="colorQuery"
                  class="h-10 w-48 rounded-lg border border-line bg-page px-3 text-xs text-ink outline-none focus:border-orange"
                  type="search"
                  placeholder="Zoek op hexwaarde"
                >
              </label>
            </div>
            <div class="style-color-matrix mt-5">
              <section v-for="group in colorGroups" :key="group.name" class="style-color-family">
                <div class="mb-3 flex items-center gap-3">
                  <h4 class="m-0 text-xs font-bold">{{ group.name }}</h4>
                  <span class="h-px flex-1 bg-line" />
                  <span class="text-[10px] text-muted">{{ group.colors.length }}</span>
                </div>
                <div class="style-color-grid">
                  <div
                    v-for="color in group.colors"
                    :key="color.value"
                    class="style-color-card"
                  >
                    <button type="button" class="style-color-backing style-swatch-copy" :aria-label="`Kopieer ${color.value}`" @click="copy(color.value)">
                      <span class="style-color-swatch" :style="{ backgroundColor: color.value }" />
                    </button>
                    <span class="style-color-meta">
                      <code class="block truncate text-[11px] font-bold">{{ color.value }}</code>
                      <span class="style-color-origin mt-1">
                        <span>{{ color.uses }}× gebruikt</span>
                        <span
                          v-if="purpleHazeColors.has(color.value)"
                          class="style-branch-mark"
                          title="Geïntroduceerd in release/purple-haze"
                        >
                          <span class="style-branch-dot" aria-hidden="true" />
                          Purple Haze
                        </span>
                      </span>
                      <a
                        v-if="previewComponentForColor(color.value)"
                        class="style-preview-link"
                        :href="previewUrl(previewComponentForColor(color.value))!"
                      >
                        Preview {{ previewComponentForColor(color.value) }} →
                      </a>
                    </span>
                  </div>
                </div>
              </section>
            </div>
            <p v-if="!colorGroups.length" class="mt-3 rounded-lg border border-line bg-panel p-5 text-xs text-muted">Geen kleuren gevonden.</p>
          </section>

          <section id="typografie" class="mt-14 scroll-mt-6">
            <div class="style-section-heading">
              <div>
                <p class="eyebrow">02 · Typografie</p>
                <h2 class="m-0 text-[25px]">Vier rollen, één stem</h2>
              </div>
              <p class="mb-0 max-w-[540px] text-xs leading-5 text-muted">
                DM Sans is de standaardinterface, Space Grotesk geeft titels karakter. Barlow draagt scores en wedstrijddetails.
              </p>
            </div>

            <div class="mt-5 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
              <article v-for="font in fonts" :key="font.name" class="rounded-xl border border-line bg-panel p-5">
                <span class="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">{{ font.name }}</span>
                <p class="mt-7 mb-2 text-[11px] text-muted">{{ font.role }} · {{ font.weights }}</p>
                <p :class="font.className" class="m-0 text-[27px] font-bold leading-tight tracking-[-0.7px]">{{ font.sample }}</p>
                <a class="style-preview-link mt-4" :href="previewUrl(previewComponentForFont(font))!">
                  Preview {{ previewComponentForFont(font) }} →
                </a>
              </article>
            </div>

            <div class="mt-8 flex items-end justify-between gap-4 rounded-xl border border-line bg-panel p-4">
              <div>
                <h3 class="m-0 text-sm">Alle gebruikte fontgroottes</h3>
                <p class="mt-1 mb-0 text-[11px] text-muted">
                  {{ fixedFontSizes.length }} vaste waarden · {{ dynamicFontSizes.length }} variabele waarden · {{ fontSizeDeclarations }} toepassingen
                </p>
              </div>
              <span class="text-[10px] font-bold tracking-[0.08em] text-muted uppercase">Klik om te kopiëren</span>
            </div>

            <div class="style-font-size-grid mt-3">
              <div
                v-for="fontSize in fontSizes"
                :key="fontSize.value"
                class="style-font-size-card"
              >
                <button type="button" class="style-font-size-preview style-swatch-copy" :aria-label="`Kopieer ${fontSize.value}`" @click="copy(fontSize.value)">
                  <span class="style-font-size-sample" :style="{ fontSize: fontSize.sampleValue }">Aa 48</span>
                </button>
                <span class="style-font-size-meta">
                  <code>{{ fontSize.value }}</code>
                  <span class="style-color-origin">
                    <span>{{ fontSize.uses }}× gebruikt</span>
                    <span
                      v-if="purpleHazeFontSizes.has(fontSize.value)"
                      class="style-branch-mark"
                      title="Geïntroduceerd in release/purple-haze"
                    >
                      <span class="style-branch-dot" aria-hidden="true" />
                      Purple Haze
                    </span>
                  </span>
                  <a
                    v-if="fontSize.previewComponent"
                    class="style-preview-link"
                    :href="previewUrl(fontSize.previewComponent)!"
                  >
                    Preview {{ fontSize.previewComponent }} →
                  </a>
                </span>
              </div>
            </div>

            <div class="mt-5 rounded-xl border border-line bg-panel p-6">
              <div class="grid grid-cols-[150px_minmax(0,1fr)] items-baseline gap-4 border-b border-line py-4">
                <code class="text-[10px] text-muted">Display / 34 px</code>
                <p class="style-font-display m-0 text-[34px] font-bold tracking-[-1.2px]">Wedstrijdstatistieken</p>
              </div>
              <div class="grid grid-cols-[150px_minmax(0,1fr)] items-baseline gap-4 border-b border-line py-4">
                <code class="text-[10px] text-muted">Heading / 25 px</code>
                <h3 class="style-font-display m-0 text-[25px] font-bold tracking-[-0.7px]">Zoebas X12-1</h3>
              </div>
              <div class="grid grid-cols-[150px_minmax(0,1fr)] items-baseline gap-4 border-b border-line py-4">
                <code class="text-[10px] text-muted">Body / 13 px</code>
                <p class="m-0 text-[13px] leading-5 text-muted">Heldere informatie ondersteunt snelle keuzes tijdens de wedstrijd, zonder de interface te belasten.</p>
              </div>
              <div class="grid grid-cols-[150px_minmax(0,1fr)] items-baseline gap-4 pt-4">
                <code class="text-[10px] text-muted">Label / 10 px</code>
                <p class="m-0 text-[10px] font-bold tracking-[0.12em] text-muted uppercase">Aankomende wedstrijden</p>
              </div>
            </div>
          </section>

          <section id="vorm" class="mt-14 scroll-mt-6">
            <div class="style-section-heading">
              <div>
                <p class="eyebrow">03 · Vorm</p>
                <h2 class="m-0 text-[25px]">Afstand, ronding en diepte</h2>
              </div>
              <p class="mb-0 max-w-[540px] text-xs leading-5 text-muted">
                Kleine radii zijn functioneel; grote radii zijn voor kaarten en overlays. Schaduwen scheiden lagen zonder zwaar contrast.
              </p>
            </div>

            <div class="mt-5 grid grid-cols-3 gap-4">
              <article class="rounded-xl border border-line bg-panel p-5">
                <h3 class="m-0 text-sm">Spacing</h3>
                <div class="mt-4 space-y-3">
                  <div v-for="item in spacing" :key="item.value" class="flex items-center gap-3">
                    <span class="inline-block rounded-sm bg-orange" :style="{ width: item.width, height: '8px' }" />
                    <span class="w-14 text-[11px] font-bold">{{ item.value }}</span>
                    <span class="text-[11px] text-muted">{{ item.use }}</span>
                  </div>
                </div>
              </article>
              <article class="rounded-xl border border-line bg-panel p-5">
                <h3 class="m-0 text-sm">Afgeronde hoeken</h3>
                <div class="mt-4 flex flex-wrap items-end gap-3">
                  <button
                    v-for="radius in radii"
                    :key="radius.value"
                    type="button"
                    class="grid min-h-14 min-w-14 place-items-center border border-line bg-page px-3 text-[10px] text-muted"
                    :style="{ borderRadius: radius.value.includes('px') || radius.value.includes('rem') ? radius.value : `${radius.value}px` }"
                    @click="copy(`border-radius: ${radius.value}`)"
                  >
                    {{ radius.value }}
                  </button>
                </div>
              </article>
              <article class="rounded-xl border border-line bg-panel p-5">
                <h3 class="m-0 text-sm">Lagen</h3>
                <div class="mt-5 grid h-36 place-items-center rounded-lg bg-page">
                  <div class="grid size-24 place-items-center rounded-xl bg-panel text-[11px] font-bold text-muted shadow-[0_14px_40px_rgba(28,27,24,0.12)]">
                    Overlay
                  </div>
                </div>
                <p class="mt-3 mb-0 text-[11px] text-muted">Paneel → kaart → dialoog</p>
              </article>
            </div>
          </section>

          <section id="componenten" class="mt-14 scroll-mt-6">
            <div class="style-section-heading">
              <div>
                <p class="eyebrow">04 · Componenten</p>
                <h2 class="m-0 text-[25px]">Interactiestatussen</h2>
              </div>
              <a class="text-xs font-bold text-orange no-underline hover:underline" href="./dev">Open componentenbibliotheek →</a>
            </div>

            <div class="mt-5 grid grid-cols-2 gap-4">
              <article class="rounded-xl border border-line bg-panel p-6">
                <span class="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Knoppen</span>
                <div class="mt-5 flex flex-wrap gap-3">
                  <button class="min-h-[39px] rounded-[8px] border border-orange bg-orange px-3 text-xs font-bold text-white" type="button">Primair</button>
                  <button class="min-h-[39px] rounded-[8px] border border-line bg-page px-3 text-xs font-bold text-ink" type="button">Secundair</button>
                  <button class="min-h-[39px] rounded-[8px] border border-[#c65a51] bg-[#c65a51] px-3 text-xs font-bold text-white" type="button">Verwijderen</button>
                  <button class="min-h-[39px] rounded-[8px] border border-line bg-page px-3 text-xs font-bold text-muted opacity-50" type="button" disabled>Uitgeschakeld</button>
                </div>
              </article>
              <article class="rounded-xl border border-line bg-panel p-6">
                <span class="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Status</span>
                <div class="mt-5 flex flex-wrap gap-2">
                  <span class="rounded-full border border-[#f0c5ad] bg-[#fff8f4] px-2.5 py-1 text-[10px] font-bold text-[#a34320] dark:border-[#684536] dark:bg-[#33251f] dark:text-[#ffb18d]">Open</span>
                  <span class="rounded-full bg-[#e4f3e7] px-2.5 py-1 text-[10px] font-bold text-[#397f4c] dark:bg-[#34523d] dark:text-[#a9deb4]">Live</span>
                  <span class="rounded-full bg-[#e9edff] px-2.5 py-1 text-[10px] font-bold text-[#4459b4] dark:bg-[#292f53] dark:text-[#aebaff]">In review</span>
                  <span class="rounded-full bg-page px-2.5 py-1 text-[10px] font-bold text-muted">Afgelopen</span>
                </div>
                <div class="mt-5 flex items-center gap-2 rounded-lg border border-line bg-page p-3 text-xs text-muted">
                  <span class="size-2 rounded-full bg-[#56a574]" />
                  Verbinding actief
                </div>
              </article>
            </div>
          </section>

          <p class="mt-14 border-t border-line pt-5 text-center text-[10px] text-muted">
            Watchtower stijlgids · waarden gemeten uit {{ sources.length }} bronbestanden
          </p>
        </div>
      </main>
    </div>

    <div v-if="copied" class="fixed right-6 bottom-6 z-50 rounded-lg bg-ink px-4 py-3 text-xs font-bold text-panel shadow-lg" role="status">
      {{ copied }}
    </div>
  </div>
</template>

<style scoped>
.style-guide {
  font-family: var(--font-sans);
}

.style-sidebar {
  position: sticky;
  top: 0;
}

.style-section-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
}

.style-token-card {
  cursor: copy;
  transition: border-color 150ms, transform 150ms, box-shadow 150ms;
}

.style-token-card:hover {
  border-color: color-mix(in srgb, var(--orange) 45%, var(--line));
  box-shadow: 0 10px 28px #2423230d;
  transform: translateY(-1px);
}

.style-color-card {
  display: block;
  min-width: 0;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  cursor: default;
  text-align: left;
  transition: border-color 150ms, transform 150ms, box-shadow 150ms;
}

.style-color-card:hover {
  border-color: color-mix(in srgb, var(--orange) 45%, var(--line));
  box-shadow: 0 8px 22px #24232312;
  transform: translateY(-2px);
}

.style-color-matrix {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.style-color-family {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
}

.style-color-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 10px;
}

.style-color-backing {
  display: grid;
  height: 96px;
  place-items: center;
  padding: 12px;
  border-bottom: 1px solid var(--line);
  background:
    linear-gradient(45deg, #d9d9d9 25%, transparent 25%),
    linear-gradient(-45deg, #d9d9d9 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #d9d9d9 75%),
    linear-gradient(-45deg, transparent 75%, #d9d9d9 75%),
    #f4f4f4;
  background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  background-size: 12px 12px;
}

.style-color-swatch {
  display: block;
  width: 100%;
  height: 100%;
  border: 1px solid #00000024;
  border-radius: 8px;
  box-shadow: 0 2px 6px #00000018;
}

.style-color-meta {
  display: block;
  min-width: 0;
  padding: 10px;
}

.style-font-size-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
}

.style-font-size-card {
  display: block;
  min-width: 0;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  cursor: default;
  text-align: left;
  transition: border-color 150ms, transform 150ms, box-shadow 150ms;
}

.style-font-size-card:hover {
  border-color: color-mix(in srgb, var(--orange) 45%, var(--line));
  box-shadow: 0 8px 22px #24232312;
  transform: translateY(-2px);
}

.style-font-size-preview {
  display: grid;
  min-height: 104px;
  overflow: hidden;
  place-items: center;
  padding: 12px;
  border-bottom: 1px solid var(--line);
  background: var(--page);
}

.style-font-size-sample {
  max-width: 100%;
  font-family: 'Space Grotesk', sans-serif;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.style-font-size-meta {
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 11px 12px;
}

.style-font-size-meta code {
  overflow: hidden;
  font-size: 11px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-swatch-copy {
  width: 100%;
  border: 0;
  cursor: copy;
}

.style-preview-link {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  color: var(--orange);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.25;
  text-decoration: none;
}

.style-preview-link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.style-color-origin {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.25;
}

.style-branch-mark {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #6f627d;
  font-size: 9px;
  font-weight: 700;
}

.style-branch-dot {
  width: 5px;
  height: 5px;
  border-radius: 2px;
  background: #6f627d;
  box-shadow: 0 0 0 2px #6f627d22;
  transform: rotate(45deg);
}

.style-checker {
  background-image:
    linear-gradient(45deg, #d8d8d8 25%, transparent 25%),
    linear-gradient(-45deg, #d8d8d8 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #d8d8d8 75%),
    linear-gradient(-45deg, transparent 75%, #d8d8d8 75%);
  background-position: 0 0, 0 5px, 5px -5px, -5px 0;
  background-size: 10px 10px;
}

.style-font-sans { font-family: 'DM Sans', sans-serif; }
.style-font-display { font-family: 'Space Grotesk', sans-serif; }
.style-font-barlow { font-family: 'Barlow', sans-serif; }
.style-font-barlow-condensed { font-family: 'Barlow Semi Condensed', sans-serif; }

@media (max-width: 900px) {
  .style-topbar {
    height: auto;
    min-height: 72px;
    flex-wrap: wrap;
    gap: 12px;
    padding-block: 14px;
  }

  .style-guide > div {
    display: block;
  }

  .style-sidebar {
    position: static;
    display: flex;
    height: auto;
    gap: 6px;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }

  .style-sidebar > p,
  .style-sidebar > div {
    display: none;
  }

  .style-sidebar nav {
    display: flex;
    margin: 0;
    gap: 6px;
  }

  .style-sidebar button {
    width: auto;
    white-space: nowrap;
  }

  main {
    padding: 24px 16px;
  }

  .style-section-heading {
    align-items: start;
    flex-direction: column;
    gap: 10px;
  }

  main [class*='grid-cols-3'],
  main [class*='grid-cols-2'],
  main [class*='grid-cols-[1.4fr'] {
    grid-template-columns: 1fr;
  }

  .style-color-matrix {
    grid-template-columns: 1fr;
  }

  .style-color-grid {
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  }
}
</style>
