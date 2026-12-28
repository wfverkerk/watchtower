<script setup lang="ts">
import { reportError } from '../../services/logger'
import { onMounted, ref } from 'vue'
import { errorMessage } from '../../domain/guards'
import { loadUsageDashboard, type UsageDashboard } from '../../services/usageDashboard'
import { trackUsage } from '../../services/usageAnalytics'
import { useLocale } from '../../i18n/useLocale'
import AppButton from '../../ui/AppButton.vue'
import AppCard from '../../ui/AppCard.vue'

const dashboard = ref<UsageDashboard | null>(null)
const error = ref('')
const loading = ref(true)
const days = ref(30)
const { t } = useLocale()
const props = defineProps<{
  load?: (days: number) => Promise<UsageDashboard>
}>()

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    dashboard.value = await (props.load ?? loadUsageDashboard)(days.value)
    trackUsage('screen_view', { screen: 'usage_dashboard' })
  } catch (reason) {
    reportError('Failed to load product usage analytics.', reason)
    error.value = errorMessage(reason)
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <AppCard class="usage-analytics-card" :title="t('usageAnalytics.title')">
    <div class="usage-analytics-toolbar">
      <p>{{ t('usageAnalytics.privacy') }}</p>
      <label
        >{{ t('usageAnalytics.period') }}
        <select v-model.number="days" @change="refresh">
          <option :value="7">{{ t('usageAnalytics.days', { count: 7 }) }}</option>
          <option :value="30">{{ t('usageAnalytics.days', { count: 30 }) }}</option>
          <option :value="90">{{ t('usageAnalytics.days', { count: 90 }) }}</option>
        </select>
      </label>
      <AppButton :disabled="loading" data-usage-action="usage_dashboard_refresh" @click="refresh">{{
        t('sessions.refresh')
      }}</AppButton>
    </div>
    <p v-if="error" class="match-sync-error" role="alert">{{ error }}</p>
    <p v-else-if="loading" class="statistics-hint" role="status">{{ t('usageAnalytics.loading') }}</p>
    <template v-else-if="dashboard">
      <div class="usage-analytics-totals">
        <div>
          <strong>{{ dashboard.installationCount }}</strong><span>{{ t('usageAnalytics.installations') }}</span>
        </div>
        <div>
          <strong>{{ dashboard.sessionCount }}</strong><span>{{ t('usageAnalytics.sessions') }}</span>
        </div>
        <div>
          <strong>{{ dashboard.eventCount }}</strong><span>{{ t('usageAnalytics.actions') }}</span>
        </div>
      </div>
      <div class="usage-analytics-grid">
        <section>
          <h3>{{ t('usageAnalytics.functions') }}</h3>
          <ol>
            <li v-for="item in dashboard.topActions" :key="item.key">
              <span>{{ item.key }}</span><strong>{{ item.count }}</strong>
            </li>
          </ol>
        </section>
        <section>
          <h3>{{ t('usageAnalytics.screens') }}</h3>
          <ol>
            <li v-for="item in dashboard.topScreens" :key="item.key">
              <span>{{ item.key }}</span><strong>{{ item.count }}</strong>
            </li>
          </ol>
        </section>
      </div>
      <section v-if="dashboard.funnels.length" class="usage-analytics-funnels">
        <h3>{{ t('usageAnalytics.flows') }}</h3>
        <article v-for="funnel in dashboard.funnels" :key="funnel.flow">
          <strong>{{ funnel.flow }}</strong>
          <div v-for="step in funnel.steps" :key="step.step">
            <span>{{ step.step }}</span>
            <span>{{ t('usageAnalytics.flowSummary', { sessions: step.count, drops: step.drops }) }}</span>
          </div>
        </article>
      </section>
    </template>
  </AppCard>
</template>
