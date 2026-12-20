<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import RosterEditor from './RosterEditor.vue'
import TeamCatalogStep from './TeamCatalogStep.vue'
import OpponentSetupStep from './OpponentSetupStep.vue'
import MatchSetupStep from './MatchSetupStep.vue'
import BaseDialog from '../../ui/BaseDialog.vue'
import ResponsiveSheet from '../../ui/ResponsiveSheet.vue'
import { useTeamSetupWizard, type TeamSetupDialogEvents, type TeamSetupDialogProps } from '../../composables/useTeamSetupWizard'

const props = defineProps<TeamSetupDialogProps>()
const emit = defineEmits<TeamSetupDialogEvents>()
const stepContent = ref<HTMLElement | null>(null)
const {
  t, steps, step, draftStorageError,
  jerseySaving, jerseyLoading, jerseyError, reloadJerseys,
  catalogSections, selectedCatalogTeamId, availableTeams, localTeamName,
  addLocalTeam, opponentTeamName, opponentTeams, opponentPlayers,
  enteredOpponentPlayers, opponentError, newOpponentPlayer,
  manualOpponentName, manualStart, matchLoading, matchError, matches,
  upcomingMatches, pastMatches, selectedMatchId, recommendedMatch,
  hasMatchSelection, formatMatchDate, selectMatch, selectManualMatch,
  currentProfile, sharedRosterError, sharedRoster, useSharedRoster,
  currentStepError, validTeam, canAdvance, saveRoster, canNavigateTo,
  navigateTo, stepCompleted, advance,
} = useTeamSetupWizard(props, emit, stepContent)
const setupTitle = computed(() => t(props.rosterProfile
  ? 'scoreboard.editPlayers'
  : props.practice ? 'teamSetup.practiceTitle' : 'teamSetup.title'))
const shellComponent = computed<Component>(() => props.practice ? ResponsiveSheet : BaseDialog)
const shellProps = computed<Record<string, unknown>>(() => props.practice
  ? {
      title: setupTitle.value,
      closeLabel: props.canCancel ? t('teamSetup.cancel') : '',
      closeDisabled: jerseySaving.value,
      closeOnBackdrop: props.canCancel && !jerseySaving.value,
      closeOnEscape: props.canCancel && !jerseySaving.value,
    }
  : {
      variant: props.home ? 'page' : 'wizard',
      size: props.home ? 'wide' : 'md',
      dialogClass: props.home ? 'team-setup-home-card' : '',
      modal: !props.home,
      closeOnEscape: props.canCancel && !jerseySaving.value,
      label: setupTitle.value,
    })
</script>

<template>
  <component
    :is="shellComponent"
    v-bind="shellProps"
    @close="emit('cancel')"
  >
      <header v-if="canCancel && !practice" class="team-setup-header mb-3.5 flex justify-end max-sm:mb-2.5">
        <button class="team-setup-close size-8 rounded-full border border-line bg-white text-xl text-[#6f6d67]" type="button" :disabled="jerseySaving" :aria-label="t('teamSetup.cancel')" @click="emit('cancel')">×</button>
      </header>
      <p v-if="error || (!rosterProfile && catalogError) || draftStorageError" class="notice team-setup-notice mb-3 mt-0" role="alert">{{ error || catalogError || t(draftStorageError) }}</p>
      <div v-if="jerseyError" class="notice team-setup-notice mb-3 mt-0" role="alert">
        <p>{{ jerseyError }}</p>
        <button type="button" :disabled="jerseyLoading || jerseySaving" @click="reloadJerseys">{{ t('teamSetup.reloadJerseys') }}</button>
      </div>

      <h2 v-if="rosterProfile">{{ t('scoreboard.editPlayers') }}</h2>
      <div v-else class="team-setup-steps mb-4 grid grid-cols-3 gap-[7px] max-sm:mb-2.5" role="tablist" :aria-label="t('teamSetup.title')">
        <button
          v-for="(wizardStep, index) in steps"
          :key="wizardStep"
          type="button"
          :disabled="!canNavigateTo(index)"
          role="tab"
          :aria-selected="step === index"
          :aria-current="step === index ? 'step' : undefined"
          class="ui-wizard-step"
          :data-state="step === index ? 'selected' : stepCompleted(index) ? 'completed' : 'default'"
          @click="navigateTo(index)"
        ><span class="team-setup-step-number grid size-5 shrink-0 basis-5 place-items-center rounded-full bg-[#e8e6e1] text-[10px] text-[#77756e]" aria-hidden="true">{{ stepCompleted(index) && step !== index ? '✓' : index + 1 }}</span><span class="team-setup-step-label min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{{ index === 0 && validTeam ? currentProfile?.name : t(`teamSetup.${wizardStep}`) }}</span></button>
      </div>

      <div ref="stepContent" class="team-setup-team ui-team-setup-content">
        <template v-if="step === 0">
          <TeamCatalogStep
            :sections="catalogSections"
            :selected-id="selectedCatalogTeamId"
            :loading="catalogLoading"
            :cached="catalogCached"
            :empty="!catalogError && !availableTeams.length"
            :practice="practice"
            :disabled="jerseySaving"
            :local-only="localOnly"
            :local-name="localTeamName"
            @select="selectedCatalogTeamId = $event"
            @update:local-name="localTeamName = $event"
            @add-local="addLocalTeam"
          />
        </template>
        <OpponentSetupStep
          v-if="step === 2 && practice"
          :opponent-name="manualOpponentName"
          :team-name="opponentTeamName"
          :opponent-teams="opponentTeams"
          :players="opponentPlayers"
          :count-label="t('teamSetup.participantCount', { count: enteredOpponentPlayers.length })"
          :error="opponentError"
          @update:opponent-name="manualOpponentName = $event"
          @update:team-name="opponentTeamName = $event"
          @add-player="opponentPlayers.push(newOpponentPlayer())"
          @remove-player="opponentPlayers = opponentPlayers.filter((item) => item.id !== $event)"
        />
        <MatchSetupStep
          v-if="step === 2 && !practice"
          :opponent-name="manualOpponentName"
          :manual-start="manualStart"
          :opponent-teams="opponentTeams"
          :loading="matchLoading"
          :error="matchError"
          :matches="matches"
          :upcoming-matches="upcomingMatches"
          :past-matches="pastMatches"
          :selected-id="selectedMatchId"
          :recommended-id="recommendedMatch?.id"
          :has-selection="hasMatchSelection"
          :format-date="formatMatchDate"
          @update:opponent-name="manualOpponentName = $event; selectManualMatch()"
          @update:manual-start="manualStart = $event"
          @select="selectMatch"
        />

        <div v-if="currentProfile" v-show="step === 1">
          <p v-if="sharedRosterError" class="team-setup-error" role="alert">{{ sharedRosterError }}</p>
          <button v-if="sharedRoster.length" type="button" class="team-setup-add-player" @click="useSharedRoster">{{ t('statistics.useRoster') }}</button>
          <RosterEditor
            :profile="currentProfile"
            :club="rosterClub"
            :disabled="jerseySaving || jerseyLoading"
            :clear-court-on-absence="!rosterProfile"
            :show-shared-jerseys-hint="(!rosterProfile || !!currentProfile.catalogTeamId) && !currentProfile.catalogTeamId?.startsWith('local-')"
            :error="currentStepError"
          />
        </div>
      </div>

      <footer v-if="!practice" class="team-setup-footer mt-3.5 flex justify-end gap-2">
        <button v-if="rosterProfile" class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink" type="button" :disabled="jerseySaving" @click="emit('cancel')">{{ t('teamSetup.cancel') }}</button>
        <button v-else-if="step > 0" class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink" type="button" :disabled="jerseySaving" @click="step--">{{ t('teamSetup.back') }}</button>
        <button v-if="rosterProfile" class="team-setup-primary ui-wizard-primary" type="button" :disabled="!canAdvance || jerseySaving || jerseyLoading" @click="saveRoster">{{ t('teamSetup.saveAndContinue') }}</button>
        <button v-else class="team-setup-primary ui-wizard-primary" type="button" :disabled="!canAdvance || jerseySaving" @click="advance">{{ t(step === steps.length - 1 ? 'teamSetup.saveAndContinue' : 'teamSetup.next') }}</button>
      </footer>
      <template #footer>
        <template v-if="practice">
          <button v-if="rosterProfile" class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink" type="button" :disabled="jerseySaving" @click="emit('cancel')">{{ t('teamSetup.cancel') }}</button>
          <button v-else-if="step > 0" class="team-setup-secondary min-h-[42px] rounded-[8px] border border-line bg-control px-[15px] text-xs font-bold text-ink" type="button" :disabled="jerseySaving" @click="step--">{{ t('teamSetup.back') }}</button>
          <button class="team-setup-primary ui-wizard-primary" type="button" :disabled="!canAdvance || jerseySaving" @click="advance">{{ t(step === steps.length - 1 ? 'teamSetup.saveAndContinue' : 'teamSetup.next') }}</button>
        </template>
      </template>
  </component>
</template>
