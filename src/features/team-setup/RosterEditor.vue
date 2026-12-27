<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocale } from '../../i18n/useLocale'
import type { TeamProfile, TeamProfilePlayer } from '../../services/teamProfiles'
import RosterPlayerRow from './RosterPlayerRow.vue'

const props = defineProps<{
  profile: TeamProfile
  club?: string | null
  disabled: boolean
  clearCourtOnAbsence: boolean
  showSharedJerseysHint: boolean
  error: string
}>()

const emit = defineEmits<{ 'update:profile': [profile: TeamProfile] }>()
const { t } = useLocale()
const editableProfile = ref(cloneProfile(props.profile))
const participatingMembersCount = computed(
  () => editableProfile.value.players.filter((player) => player.isParticipating).length,
)

function cloneProfile(profile: TeamProfile): TeamProfile {
  return { ...profile, players: profile.players.map((player) => ({ ...player })) }
}

watch(
  () => props.profile,
  (profile) => {
    editableProfile.value = cloneProfile(profile)
  },
  { deep: true },
)

function publishProfile() {
  emit('update:profile', cloneProfile(editableProfile.value))
}

function addPlayer() {
  editableProfile.value.players.push({
    id: crypto.randomUUID(),
    name: '',
    jerseyNumber: '',
    isParticipating: true,
    isOnCourt: false,
  })
  publishProfile()
}

function updatePlayer(playerId: string, update: Partial<TeamProfilePlayer>) {
  const player = editableProfile.value.players.find((item) => item.id === playerId)
  if (!player) return
  Object.assign(player, update)
  publishProfile()
}

function toggleParticipation(player: TeamProfilePlayer) {
  const isParticipating = !player.isParticipating
  updatePlayer(player.id, {
    isParticipating,
    isOnCourt: !isParticipating && props.clearCourtOnAbsence ? false : player.isOnCourt,
  })
}
</script>

<template>
  <p class="team-setup-team-context mb-2 rounded-lg bg-page px-3 py-2 text-xs text-muted">
    <span>{{ t('teamSetup.players') }}:</span>
    <strong class="ml-1 text-ink"
      >{{ club && club !== editableProfile.name ? ` ${club} · ` : ' ' }}{{ editableProfile.name }}</strong
    >
  </p>
  <div class="team-setup-roster-heading mt-4 flex items-center justify-between gap-2">
    <h3 class="m-0 text-sm text-[#6f6d67]">{{ t('teamSetup.players') }}</h3>
    <span class="text-2xs text-[#85827b]">{{
      t('teamSetup.participantCount', { count: participatingMembersCount })
    }}</span>
  </div>
  <p class="team-setup-hint mt-1 mb-2 text-2xs leading-[1.4] text-[#85827b]">{{ t('teamSetup.participantHint') }}</p>
  <p v-if="showSharedJerseysHint" class="team-setup-hint mt-1 mb-2 text-2xs leading-[1.4] text-[#85827b]">
    {{ t('teamSetup.sharedJerseysHint') }}
  </p>
  <div
    class="team-setup-player team-setup-column-heading mb-1 grid grid-cols-[54px_minmax(0,1fr)_76px] gap-1.5 text-2xs font-semibold text-muted max-xs:grid-cols-[44px_minmax(0,1fr)_76px] max-xs:gap-1 [&>span:first-child]:text-center [&>span:last-child]:text-center"
    aria-hidden="true"
  >
    <span>#</span><span>{{ t('teamSetup.name') }}</span
    ><span>{{ t('teamSetup.present') }}</span>
  </div>
  <div class="team-setup-roster grid gap-1.5">
    <RosterPlayerRow
      v-for="player in editableProfile.players"
      :key="player.id"
      :player="player"
      :disabled="disabled"
      :number-label="t('teamSetup.jerseyNumber')"
      :name-label="t('teamSetup.playerName')"
      @update:number="updatePlayer(player.id, { jerseyNumber: $event })"
      @update:name="updatePlayer(player.id, { name: $event })"
    >
      <button
        class="team-setup-court-toggle ui-participation-toggle"
        type="button"
        :disabled="disabled"
        :aria-pressed="player.isParticipating"
        :aria-label="t('teamSetup.participation', { name: player.name || t('teamSetup.playerName') })"
        :title="t(player.isParticipating ? 'teamSetup.present' : 'teamSetup.absent')"
        @click="toggleParticipation(player)"
      >
        <span aria-hidden="true">{{ t('teamSetup.no') }}</span><span aria-hidden="true">{{ t('teamSetup.yes') }}</span>
      </button>
    </RosterPlayerRow>
  </div>
  <button
    class="team-setup-add-player mt-2 min-h-9 w-full rounded-md border border-line bg-white px-2.5 text-xs font-semibold whitespace-nowrap text-[#5c5a54]"
    type="button"
    :disabled="disabled"
    @click="addPlayer"
  >
    + {{ t('teamSetup.addPlayer') }}
  </button>
  <p v-if="error" class="team-setup-error mt-2 text-xs text-[#b9472c]" role="alert">{{ error }}</p>
</template>
