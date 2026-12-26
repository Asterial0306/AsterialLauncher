<script setup lang="ts">
import {
	BrowseInstallHeader,
	BrowsePageLayout,
	BrowseSidebar,
	LegacyBrowseSidebar,
} from '@modrinth/ui'

import { useAppSettings } from '@/composables/use-app-settings.ts'
import InstanceHeaderBadges from '@/features/instances/InstanceHeaderBadges.vue'
import InstanceMetadataItems from '@/features/instances/InstanceMetadataItems.vue'

import StickyBrowseHeader from '../StickyBrowseHeader.vue'
import { useAppBrowseManager, useBrowseTags } from '../use-app-browse-manager'
import { useAppBrowseTargets } from '../use-app-browse-targets'

const appSettings = useAppSettings()
const browseTags = useBrowseTags()
const targets = useAppBrowseTargets()
const { active, target } = targets
const { instance } = targets.instanceTarget

await Promise.all([browseTags.ready(), targets.ready()])

useAppBrowseManager({ tags: browseTags.tags, targets })
</script>

<template>
	<div class="flex flex-col gap-2 p-6">
		<StickyBrowseHeader v-if="target" class="mb-2">
			<BrowseInstallHeader
				:target="target"
				:skip-leave-prompt="appSettings.skipNonEssentialWarnings"
			>
				<template v-if="instance" #badges>
					<InstanceHeaderBadges :instance="instance" />
				</template>
				<template v-if="instance" #metadata>
					<InstanceMetadataItems
						:instance="instance"
						:show-instance-play-time="appSettings.showPlayTime"
					/>
				</template>
			</BrowseInstallHeader>
		</StickyBrowseHeader>
		<BrowsePageLayout dense sidebar-to="#sidebar-teleport-target">
			<template v-if="active" #sidebar>
				<BrowseSidebar
					v-if="appSettings.getFeatureFlag('filter_sidebar_redesign')"
					:locked-by="target?.name"
				/>
				<LegacyBrowseSidebar v-else layout="app" />
			</template>
		</BrowsePageLayout>
	</div>
</template>