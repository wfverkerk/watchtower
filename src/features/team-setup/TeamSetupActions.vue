<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '../../i18n/useLocale'

const props = defineProps<{
  rosterEditing: boolean
  step: number
  lastStep: number
  canAdvance: boolean
  jerseySaving: boolean
  jerseyLoading: boolean
}>()

const emit = defineEmits<{
  cancel: []
  back: []
  advance: []
  saveRoster: []
}>()

const { t } = useLocale()
const primaryLabel = computed(() => t(
  props.rosterEditing || props.step === props.lastStep
    ? 'teamSetup.saveAndContinue'
    : 'teamSetup.next',
))
</script>

<template>
  <button
    v-if="rosterEditing"
    class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink"
    type="button"
    :disabled="jerseySaving"
    @click="emit('cancel')"
  >{{ t('teamSetup.cancel') }}</button>
  <button
    v-else-if="step > 0"
    class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink"
    type="button"
    :disabled="jerseySaving"
    @click="emit('back')"
  >{{ t('teamSetup.back') }}</button>
  <button
    class="team-setup-primary ui-wizard-primary"
    type="button"
    :disabled="!canAdvance || jerseySaving || (rosterEditing && jerseyLoading)"
    @click="rosterEditing ? emit('saveRoster') : emit('advance')"
  >{{ primaryLabel }}</button>
</template>
