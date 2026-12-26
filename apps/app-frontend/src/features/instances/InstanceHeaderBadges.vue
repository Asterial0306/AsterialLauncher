<template>
	<PageHeaderBadgeItem
		v-if="instance.launch_blocked"
		:icon="LockIcon"
		:aria-label="formatMessage(messages.lockedLabel)"
		class="!border-orange !bg-highlight-orange !text-orange"
	>
		{{ formatMessage(messages.locked) }}
	</PageHeaderBadgeItem>
</template>

<script setup lang="ts">
import { LockIcon } from '@modrinth/assets'
import { defineMessages, PageHeaderBadgeItem, useVIntl } from '@modrinth/ui'

import type { GameInstance } from '@/helpers/types'

defineProps<{
	instance: GameInstance
}>()

const { formatMessage } = useVIntl()

const messages = defineMessages({
	locked: {
		id: 'instance.header-badge.locked',
		defaultMessage: 'Locked',
	},
	lockedLabel: {
		id: 'instance.header-badge.locked-label',
		defaultMessage: 'Locked instance information',
	},
})
</script>