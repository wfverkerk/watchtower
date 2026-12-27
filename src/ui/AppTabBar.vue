<script setup lang="ts">
import { useLocale } from '../i18n/useLocale'

type NavigationTab = 'upcoming' | 'history' | 'statistics'
type ScheduleView = 'upcoming' | 'history'

defineProps<{
  activeTab: NavigationTab
}>()

const emit = defineEmits<{
  'open-schedule': [view: ScheduleView]
  'open-statistics': []
}>()

const { t } = useLocale()
</script>

<template>
  <nav class="app-tab-bar" :aria-label="t('app.primaryNavigation')">
    <div class="app-tab-bar-glass">
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeTab === 'upcoming' }"
        type="button"
        :aria-current="activeTab === 'upcoming' ? 'page' : undefined"
        @click="emit('open-schedule', 'upcoming')"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <!-- Basketball silhouette paths based on SVG Repo #71163, SVG Repo License. -->
          <svg class="basketball-tab-mark" viewBox="0 0 31.118 31.119" fill="currentColor" stroke="none">
            <path
              d="M11.939,8.819c-0.42-0.06-0.834-0.104-1.239-0.136c-0.914,1.908-1.53,3.981-1.794,6.168 2.799-0.01,7.457,1.146,8.943,8.518 0.731,3.649,2.479,5.508,5.408,5.713 2.418-1.377,4.426-3.386,5.809-5.797C26.671,15.833,20.206,10.006,11.939,8.819z"
            />
            <path
              d="M7.483,16.269c-2.133,0.324-3.621,1.168-4.422,2.504-1.134,1.89-0.675,4.371-0.339,5.58 2.164,3.154,5.462,5.472,9.307,6.363-2.882-3.611-4.57-8.258-4.57-13.457C7.458,16.927,7.469,16.599,7.483,16.269z"
            />
            <path
              d="M9.932,7.334c0.589-1.104,1.269-2.152,2.038-3.134-1.835-0.64-2.397-1.984-2.453-2.979C5.762,2.808,2.754,5.825,1.188,9.595 3.576,8.108,6.31,7.323,9.321,7.323 9.522,7.325,9.728,7.33,9.932,7.334z"
            />
            <path
              d="M7.586,14.941c0.244-2.226,0.833-4.35,1.712-6.316-3.495,0.007-6.413,1.1-8.791,2.99C0.175,12.874,0,14.196,0,15.562c0,1.98,0.37,3.879,1.045,5.625 0.06-1.024,0.309-2.098,0.894-3.08C2.989,16.355,4.891,15.291,7.586,14.941z"
            />
            <path
              d="M12.888,3.112c1.029-1.149,2.184-2.187,3.439-3.087-0.256-0.013-0.513-0.02-0.767-0.02-2.982,0-4.725,0.814-4.725,0.814C10.804,1.003,10.618,2.593,12.888,3.112z"
            />
            <path
              d="M28.184,6.471l-0.027,0.019c-2.914-3.642-7.619-1.747-7.668-1.728-1.279,0.53-3.613,0.456-7.125-0.224-0.751,0.9-1.424,1.869-2.008,2.898 0.254,0.026,0.512,0.056,0.772,0.093 5.934,0.851,11.178,3.966,14.771,8.761 1.25,1.67,2.248,3.474,2.979,5.364 0.8-1.87,1.24-3.932,1.24-6.092C31.115,12.167,30.029,9.027,28.184,6.471z"
            />
            <path
              d="M19.99,3.56c1.086-0.452,2.943-0.836,4.865-0.47-1.889-1.416-4.113-2.403-6.529-2.839-1.447,0.883-2.771,1.944-3.946,3.154C17.811,4.004,19.324,3.835,19.99,3.56z"
            />
            <path
              d="M16.574,23.626c-1.293-6.422-5.12-7.531-7.781-7.479-0.021,0.367-0.031,0.735-0.031,1.106 0,5.353,1.922,10.207,5.259,13.783 0.506,0.047,1.02,0.075,1.541,0.075 2.023,0,3.961-0.387,5.739-1.092C18.85,29.208,17.266,27.07,16.574,23.626z"
            />
          </svg>
        </span>
        <span>{{ t('app.upcomingGamesTab') }}</span>
      </button>
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeTab === 'history' }"
        type="button"
        :aria-current="activeTab === 'history' ? 'page' : undefined"
        @click="emit('open-schedule', 'history')"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4.9 5.9A9 9 0 1 1 3 12M3 5v4h4M12 7v5l3.2 2" /></svg>
        </span>
        <span>{{ t('app.historyTab') }}</span>
      </button>
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeTab === 'statistics' }"
        type="button"
        :aria-current="activeTab === 'statistics' ? 'page' : undefined"
        @click="emit('open-statistics')"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V4M19 20V8" /></svg>
        </span>
        <span>{{ t('app.statisticsTab') }}</span>
      </button>
    </div>
  </nav>
</template>
