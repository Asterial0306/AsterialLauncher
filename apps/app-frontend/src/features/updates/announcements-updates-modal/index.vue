<script setup lang="ts">
import { MegaphoneIcon, NewspaperIcon } from '@modrinth/assets'
import { defineMessages, TabbedModal, useVIntl } from '@modrinth/ui'
import { ref } from 'vue'

import AnnouncementsTab from './announcements-tab.vue'
import type { UpdatesModalTab } from './context'
import UpdatesTab from './updates-tab.vue'

const { formatMessage } = useVIntl()

const messages = defineMessages({
	title: {
		id: 'app.updates.title',
		defaultMessage: 'Announcements & updates',
	},
	updatesTab: {
		id: 'app.updates.tabs.updates',
		defaultMessage: 'Updates',
	},
	announcementsTab: {
		id: 'app.updates.tabs.announcements',
		defaultMessage: 'Announcements',
	},
})

const tabs = [
	{
		name: messages.updatesTab,
		icon: MegaphoneIcon,
		content: UpdatesTab,
	},
	{
		name: messages.announcementsTab,
		icon: NewspaperIcon,
		content: AnnouncementsTab,
	},
]

const modal = ref<InstanceType<typeof TabbedModal> | null>(null)

function open(tab: UpdatesModalTab = 'updates'): void {
	const index = tab === 'announcements' ? 1 : 0
	modal.value?.show(undefined, index)
}

function hide(): boolean {
	return modal.value?.hide() ?? false
}

defineExpose({ open, hide })
</script>

<template>
	<TabbedModal
		ref="modal"
		:tabs="tabs"
		:header="formatMessage(messages.title)"
		width="880px"
		max-width="880px"
		height="min(820px, calc(100dvh - 6rem))"
	/>
</template>
