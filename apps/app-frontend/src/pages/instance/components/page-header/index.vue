<template>
	<PageHeader :title="instance.name" row-class="md:items-center">
		<template #leading>
			<PageHeaderBackButton
				:label="formatMessage(commonMessages.backButton)"
				:hidden="!browseTransition.active"
				inert
				aria-hidden="true"
			/>
			<Avatar
				:src="iconSrc"
				:alt="instance.name"
				size="64px"
				:tint-by="instance.id"
				pad-transparent-corners
			/>
		</template>

		<template #badges>
			<InstanceHeaderBadges :instance="instance" />
		</template>

		<template #metadata>
			<PageHeaderMetadata>
				<InstanceMetadataItems
					:instance="instance"
					:show-instance-play-time="showInstancePlayTime"
				/>
				<PageHeaderMetadataFadeItem :shown="browseTransition.active">
					{{ browseHeading }}
				</PageHeaderMetadataFadeItem>
			</PageHeaderMetadata>
		</template>

		<template #actions>
			<PageHeaderActions :fade-in="browseTransition.arrived" :fade-out="browseTransition.leaving">
				<Button
					v-if="playing"
					type="colored"
					color="red"
					size="xl"
					native-type="button"
					:disabled="stopping"
					@click="emit('stop')"
				>
					<StopCircleIcon />
					{{
						stopping ? formatMessage(messages.stopping) : formatMessage(commonMessages.stopButton)
					}}
				</Button>
				<Button
					v-else-if="isInstalling"
					type="colored"
					color="brand"
					size="xl"
					native-type="button"
					disabled
				>
					{{ formatMessage(commonMessages.installingLabel) }}
				</Button>
				<Button
					v-else-if="instance.launch_blocked"
					v-tooltip="formatMessage(messages.lockedPlayTooltip)"
					type="colored"
					color="brand"
					size="xl"
					native-type="button"
					disabled
				>
					<PlayIcon />
					{{ formatMessage(commonMessages.playButton) }}
				</Button>
				<Button
					v-else-if="instance.install_stage !== 'installed'"
					type="colored"
					color="brand"
					size="xl"
					native-type="button"
					@click="emit('repair')"
				>
					<DownloadIcon />
					{{ formatMessage(messages.repair) }}
				</Button>
				<Button
					v-else-if="!loading"
					type="colored"
					color="brand"
					size="xl"
					native-type="button"
					@click="emit('play')"
				>
					<PlayIcon />
					{{ formatMessage(commonMessages.playButton) }}
				</Button>
				<Button v-else type="colored" color="brand" size="xl" native-type="button" disabled>{{
					formatMessage(messages.starting)
				}}</Button>

				<IconButton
					v-tooltip="formatMessage(messages.instanceSettings)"
					size="xl"
					:label="formatMessage(messages.instanceSettings)"
					native-type="button"
					@click="emit('settings')"
				>
					<SettingsIcon />
				</IconButton>
				<TeleportOverflowMenu
					type="quiet"
					size="xl"
					:label="formatMessage(messages.moreActions)"
					:tooltip="formatMessage(messages.moreActions)"
					:options="moreActions"
				>
					<MoreVerticalIcon />
				</TeleportOverflowMenu>
			</PageHeaderActions>
		</template>
	</PageHeader>
</template>

<script setup lang="ts">
import {
	DownloadIcon,
	MoreVerticalIcon,
	PackageIcon,
	PlayIcon,
	SettingsIcon,
	StopCircleIcon,
} from '@modrinth/assets'
import { Button, IconButton, TeleportOverflowMenu } from '@modrinth/ui'
import {
	Avatar,
	type ButtonMenuOption,
	commonMessages,
	defineMessages,
	PageHeader,
	PageHeaderActions,
	PageHeaderBackButton,
	PageHeaderMetadata,
	PageHeaderMetadataFadeItem,
	type RouteLinkTransition,
	useVIntl,
} from '@modrinth/ui'
import { computed } from 'vue'

import { instanceBrowseHeadingMessage } from '@/features/browse/use-instance-browse-target'
import InstanceHeaderBadges from '@/features/instances/InstanceHeaderBadges.vue'
import InstanceMetadataItems from '@/features/instances/InstanceMetadataItems.vue'
import { useInstanceMenu } from '@/features/instances/use-instance-menu'
import type { GameInstance } from '@/helpers/types'

const messages = defineMessages({
	exportModpack: {
		id: 'instance.action.export-modpack',
		defaultMessage: 'Export modpack',
	},
	instanceSettings: {
		id: 'instance.action.settings',
		defaultMessage: 'Instance settings',
	},
	moreActions: {
		id: 'instance.action.more-actions',
		defaultMessage: 'More actions',
	},
	repair: {
		id: 'instance.action.repair',
		defaultMessage: 'Repair',
	},
	lockedPlayTooltip: {
		id: 'instance.locked.play-tooltip',
		defaultMessage: 'This instance has been locked',
	},
	starting: {
		id: 'instance.action.starting',
		defaultMessage: 'Starting...',
	},
	stopping: {
		id: 'instance.action.stopping',
		defaultMessage: 'Stopping...',
	},
})

const props = withDefaults(
	defineProps<{
		instance: GameInstance
		iconSrc?: string | null
		showInstancePlayTime?: boolean
		playing?: boolean
		loading?: boolean
		stopping?: boolean
		browseTransition: RouteLinkTransition
	}>(),
	{
		iconSrc: null,
		showInstancePlayTime: false,
		playing: false,
		loading: false,
		stopping: false,
	},
)

const emit = defineEmits<{
	repair: []
	stop: []
	play: []
	settings: []
	openFolder: []
	export: []
}>()

const installingStages = ['installing', 'pack_installing', 'minecraft_installing']

const { formatMessage } = useVIntl()
const { getDuplicateOption, getCreateShortcutOption, getOpenFolderOption, getEditIconOption } =
	useInstanceMenu()

const browseHeading = computed(() =>
	formatMessage(
		instanceBrowseHeadingMessage(props.browseTransition.route?.query.from === 'worlds'),
	),
)

const isInstalling = computed(() => installingStages.includes(props.instance.install_stage))

const moreActions = computed<ButtonMenuOption[]>(() => {
	const actions: ButtonMenuOption[] = [
		getOpenFolderOption(props.instance.id, () => emit('openFolder')),
		getEditIconOption(props.instance),
		getDuplicateOption(props.instance),
	]

	if (!props.instance.quarantined) {
		actions.push({
			id: 'export-mrpack',
			label: formatMessage(messages.exportModpack),
			icon: PackageIcon,
			action: () => emit('export'),
		})
	}

	actions.push(getCreateShortcutOption(props.instance))

	return actions
})
</script>