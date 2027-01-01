<script setup lang="ts">
import {
	CheckCircleIcon,
	CircleAlertIcon,
	DownloadIcon,
	FolderOpenIcon,
	InfoIcon,
	LoaderCircleIcon,
	RefreshCwIcon,
	SparklesIcon,
} from '@modrinth/assets'
import { Button, defineMessages, MarkdownBody, useVIntl } from '@modrinth/ui'
import { computed, onMounted, ref, watch } from 'vue'

import { errorMessage, formatBytes, formatDateTime } from '@/features/updates/format'
import {
	cancelDownload,
	checkForUpdates,
	currentAsset,
	downloadedInstallerReady,
	ignoreCurrentVersion,
	installDownloadedUpdate,
	isUpdateIgnored,
	latestVersion,
	legacyDevVersion,
	loadUpdateNotes,
	resetDownloadState,
	revealDownloadedInstaller,
	startUpdateDownload,
	unignoreCurrentVersion,
	updateAvailable,
	updatesState,
} from '@/features/updates/state'
import { normalizeVersion } from '@/features/updates/version'
import { get_all as getRunningProcesses } from '@/helpers/process'

const { formatMessage } = useVIntl()

const messages = defineMessages({
	statusTitle: {
		id: 'app.updates.status.title',
		defaultMessage: 'Launcher updates',
	},
	statusChecking: {
		id: 'app.updates.status.checking',
		defaultMessage: 'Checking for updates…',
	},
	statusCheckFailed: {
		id: 'app.updates.status.checkFailed',
		defaultMessage: 'Could not check for updates',
	},
	statusUpToDate: {
		id: 'app.updates.status.upToDate',
		defaultMessage: 'You are up to date',
	},
	statusUpdateAvailable: {
		id: 'app.updates.status.updateAvailable',
		defaultMessage: 'Version {version} is available',
	},
	statusLegacyDev: {
		id: 'app.updates.status.legacyDev',
		defaultMessage: 'This is an old development build ({current}). Version {latest} is available.',
	},
	statusIdle: {
		id: 'app.updates.status.idle',
		defaultMessage: 'Update status not checked yet',
	},
	currentVersion: {
		id: 'app.updates.currentVersion',
		defaultMessage: 'Current version',
	},
	latestVersion: {
		id: 'app.updates.latestVersion',
		defaultMessage: 'Latest version',
	},
	check: {
		id: 'app.updates.actions.check',
		defaultMessage: 'Check for updates',
	},
	checking: {
		id: 'app.updates.actions.checking',
		defaultMessage: 'Checking…',
	},
	download: {
		id: 'app.updates.actions.download',
		defaultMessage: 'Download update',
	},
	retryDownload: {
		id: 'app.updates.actions.retryDownload',
		defaultMessage: 'Retry download',
	},
	cancelDownload: {
		id: 'app.updates.actions.cancelDownload',
		defaultMessage: 'Cancel download',
	},
	cancelling: {
		id: 'app.updates.actions.cancelling',
		defaultMessage: 'Cancelling…',
	},
	install: {
		id: 'app.updates.actions.install',
		defaultMessage: 'Quit and install',
	},
	openFolder: {
		id: 'app.updates.actions.openFolder',
		defaultMessage: 'Show installer file',
	},
	ignoreVersion: {
		id: 'app.updates.actions.ignoreVersion',
		defaultMessage: 'Ignore this version',
	},
	unignoreVersion: {
		id: 'app.updates.actions.unignoreVersion',
		defaultMessage: 'Stop ignoring',
	},
	retry: {
		id: 'app.updates.actions.retry',
		defaultMessage: 'Retry',
	},
	dismiss: {
		id: 'app.updates.actions.dismiss',
		defaultMessage: 'Dismiss',
	},
	downloadWaiting: {
		id: 'app.updates.download.waiting',
		defaultMessage: 'Preparing download…',
	},
	downloadProgress: {
		id: 'app.updates.download.progress',
		defaultMessage: 'Downloading update… {percent}%',
	},
	downloadProgressBytes: {
		id: 'app.updates.download.bytes',
		defaultMessage: '{downloaded} of {total}',
	},
	downloadDownloaded: {
		id: 'app.updates.download.downloaded',
		defaultMessage: 'Update downloaded and verified',
	},
	downloadCancelled: {
		id: 'app.updates.download.cancelled',
		defaultMessage: 'Download cancelled',
	},
	downloadFailed: {
		id: 'app.updates.download.failed',
		defaultMessage: 'Download failed',
	},
	installFailed: {
		id: 'app.updates.download.installFailed',
		defaultMessage: 'Could not start the installer',
	},
	ignoredNote: {
		id: 'app.updates.download.ignoredNote',
		defaultMessage: 'You are ignoring version {version}. You can undo this below.',
	},
	assetMissing: {
		id: 'app.updates.asset.missing',
		defaultMessage: 'No installer is available for this platform yet.',
	},
	assetNotReady: {
		id: 'app.updates.asset.notReady',
		defaultMessage: 'Installer details have not been published yet. Please try again later.',
	},
	runningWarning: {
		id: 'app.updates.running.warning',
		defaultMessage:
			'There are {count} running instances. Quitting the launcher will not stop them automatically. Continue anyway?',
	},
	runningContinue: {
		id: 'app.updates.running.continue',
		defaultMessage: 'Quit and install anyway',
	},
	runningCancel: {
		id: 'app.updates.running.cancel',
		defaultMessage: 'Cancel',
	},
	notesTitle: {
		id: 'app.updates.notes.title',
		defaultMessage: 'Changelog',
	},
	notesLoading: {
		id: 'app.updates.notes.loading',
		defaultMessage: 'Loading changelog…',
	},
	notesFailed: {
		id: 'app.updates.notes.failed',
		defaultMessage: 'Could not load the changelog.',
	},
	notesEmpty: {
		id: 'app.updates.notes.empty',
		defaultMessage: 'No changelog for this version.',
	},
	footerLastChecked: {
		id: 'app.updates.footer.lastChecked',
		defaultMessage: 'Last checked: {time}',
	},
	footerNeverChecked: {
		id: 'app.updates.footer.neverChecked',
		defaultMessage: 'Not checked yet',
	},
})

const notesMarkdown = ref('')
const notesLoading = ref(false)
const notesError = ref('')
const runningInstances = ref(0)
const installError = ref('')

const currentVersionDisplay = computed(() =>
	updatesState.currentVersion ? `v${normalizeVersion(updatesState.currentVersion)}` : '—',
)
const latestVersionDisplay = computed(() => (latestVersion.value ? `v${latestVersion.value}` : '—'))

const statusText = computed(() => {
	if (updatesState.checking && !updatesState.feed) {
		return formatMessage(messages.statusChecking)
	}
	if (!updatesState.feed) {
		return updatesState.feedError
			? formatMessage(messages.statusCheckFailed)
			: formatMessage(messages.statusIdle)
	}
	if (updateAvailable.value) {
		return legacyDevVersion.value
			? formatMessage(messages.statusLegacyDev, {
					current: normalizeVersion(updatesState.currentVersion),
					latest: latestVersion.value,
				})
			: formatMessage(messages.statusUpdateAvailable, { version: latestVersion.value })
	}
	return formatMessage(messages.statusUpToDate)
})

const assetIncomplete = computed(() => {
	const asset = currentAsset.value
	return !!asset && (!asset.sha256 || !asset.file_name || asset.urls.length === 0)
})

const canDownload = computed(
	() => !!currentAsset.value && !assetIncomplete.value && !isUpdateIgnored.value,
)

const downloadStatus = computed(() => updatesState.download.status)
const downloadActive = computed(
	() => downloadStatus.value === 'downloading' || downloadStatus.value === 'cancelling',
)
const downloadPercent = computed(() =>
	Math.round(Math.min(1, Math.max(0, updatesState.download.progress)) * 100),
)

const checkedAtLabel = computed(() =>
	updatesState.feedCheckedAt
		? formatMessage(messages.footerLastChecked, {
				time: formatDateTime(updatesState.feedCheckedAt),
			})
		: formatMessage(messages.footerNeverChecked),
)

async function refreshUpdates(): Promise<void> {
	installError.value = ''
	await checkForUpdates(true)
}

async function loadNotes(): Promise<void> {
	if (!updatesState.feed) return
	notesLoading.value = true
	notesError.value = ''
	try {
		notesMarkdown.value = await loadUpdateNotes(updatesState.feed)
	} catch (error) {
		notesError.value = errorMessage(error)
	} finally {
		notesLoading.value = false
	}
}

async function handleDownloadClick(): Promise<void> {
	installError.value = ''
	await startUpdateDownload()
}

async function handleCancelClick(): Promise<void> {
	await cancelDownload()
}

async function handleRevealClick(): Promise<void> {
	try {
		await revealDownloadedInstaller()
	} catch (error) {
		installError.value = errorMessage(error)
	}
}

async function handleInstallClick(): Promise<void> {
	installError.value = ''
	try {
		const processes = ((await getRunningProcesses()) ?? []) as Array<{ uuid: string }>
		if (processes.length > 0) {
			runningInstances.value = processes.length
			return
		}
	} catch {
		// If running processes cannot be queried, continue with the install flow.
	}
	await confirmInstall()
}

async function confirmInstall(): Promise<void> {
	runningInstances.value = 0
	installError.value = ''
	try {
		await installDownloadedUpdate()
	} catch (error) {
		installError.value = errorMessage(error)
	}
}

function handleIgnoreClick(): void {
	ignoreCurrentVersion()
}

function handleUnignoreClick(): void {
	unignoreCurrentVersion()
}

function handleResetDownload(): void {
	installError.value = ''
	resetDownloadState()
}

watch(
	() => updatesState.feed?.version,
	() => {
		if (updatesState.feed) void loadNotes()
	},
)

onMounted(() => {
	if (!updatesState.feed && !updatesState.checking) void checkForUpdates(false)
	if (updatesState.feed) void loadNotes()
})
</script>

<template>
	<div class="flex flex-col gap-6">
		<section class="flex flex-col gap-4 rounded-2xl border border-surface-4 bg-surface-3 p-5">
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="flex min-w-0 items-center gap-3">
					<div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/10">
						<SparklesIcon class="size-6 text-brand" />
					</div>
					<div class="min-w-0">
						<h2 class="m-0 text-lg font-semibold text-contrast">
							{{ formatMessage(messages.statusTitle) }}
						</h2>
						<p class="m-0 text-sm text-secondary">{{ statusText }}</p>
					</div>
				</div>
				<Button :disabled="updatesState.checking" @click="refreshUpdates">
					<RefreshCwIcon :class="{ 'animate-spin': updatesState.checking }" />
					{{
						updatesState.checking ? formatMessage(messages.checking) : formatMessage(messages.check)
					}}
				</Button>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div class="rounded-xl border border-surface-5 bg-surface-2 px-4 py-3">
					<div class="text-xs font-semibold uppercase tracking-wide text-secondary">
						{{ formatMessage(messages.currentVersion) }}
					</div>
					<div class="mt-1 font-semibold text-contrast">{{ currentVersionDisplay }}</div>
				</div>
				<div class="rounded-xl border border-surface-5 bg-surface-2 px-4 py-3">
					<div class="text-xs font-semibold uppercase tracking-wide text-secondary">
						{{ formatMessage(messages.latestVersion) }}
					</div>
					<div class="mt-1 font-semibold text-contrast">{{ latestVersionDisplay }}</div>
				</div>
			</div>

			<div
				v-if="updatesState.feedError && updatesState.feed"
				class="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-4 py-3 text-sm text-orange"
			>
				<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
				<span>{{ updatesState.feedError }}</span>
			</div>

			<div
				v-if="!updatesState.feed && updatesState.feedError"
				class="flex items-start gap-2 rounded-xl border border-red/40 bg-red/10 px-4 py-3 text-sm text-red"
			>
				<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
				<div class="flex min-w-0 flex-1 flex-col gap-2">
					<span>{{ updatesState.feedError }}</span>
					<Button size="sm" class="w-fit" @click="refreshUpdates">
						{{ formatMessage(messages.retry) }}
					</Button>
				</div>
			</div>

			<div
				v-if="!updatesState.feed && !updatesState.feedError && updatesState.checking"
				class="flex items-center gap-2 text-sm text-secondary"
			>
				<LoaderCircleIcon class="size-4 animate-spin" />
				<span>{{ formatMessage(messages.statusChecking) }}</span>
			</div>

			<div v-if="updateAvailable" class="flex flex-col gap-3">
				<div
					v-if="isUpdateIgnored"
					class="flex items-start gap-2 rounded-xl border border-surface-5 bg-surface-2 px-4 py-3 text-sm text-secondary"
				>
					<InfoIcon class="mt-0.5 size-4 shrink-0" />
					<span>
						{{ formatMessage(messages.ignoredNote, { version: latestVersion }) }}
					</span>
				</div>

				<div
					v-if="downloadActive"
					class="flex flex-col gap-2 rounded-xl border border-surface-5 bg-surface-2 p-4"
				>
					<div class="flex items-center justify-between gap-3 text-sm">
						<span class="font-semibold text-contrast">
							{{
								downloadStatus === 'cancelling'
									? formatMessage(messages.cancelling)
									: updatesState.download.total
										? formatMessage(messages.downloadProgress, { percent: downloadPercent })
										: formatMessage(messages.downloadWaiting)
							}}
						</span>
						<span v-if="updatesState.download.total" class="text-secondary">
							{{
								formatMessage(messages.downloadProgressBytes, {
									downloaded: formatBytes(updatesState.download.downloaded),
									total: formatBytes(updatesState.download.total),
								})
							}}
						</span>
					</div>
					<div class="h-2 w-full overflow-hidden rounded-full bg-surface-4">
						<div
							class="h-full rounded-full bg-brand transition-[width] duration-150"
							:style="{
								width: updatesState.download.total ? `${downloadPercent}%` : '35%',
							}"
							:class="{ 'animate-pulse': !updatesState.download.total }"
						/>
					</div>
				</div>

				<div
					v-else-if="downloadedInstallerReady"
					class="flex items-start gap-2 rounded-xl border border-green/40 bg-green/10 px-4 py-3 text-sm text-green"
				>
					<CheckCircleIcon class="mt-0.5 size-4 shrink-0" />
					<span>{{ formatMessage(messages.downloadDownloaded) }}</span>
				</div>

				<div
					v-else-if="downloadStatus === 'cancelled'"
					class="flex items-start gap-2 rounded-xl border border-surface-5 bg-surface-2 px-4 py-3 text-sm text-secondary"
				>
					<InfoIcon class="mt-0.5 size-4 shrink-0" />
					<span>{{ formatMessage(messages.downloadCancelled) }}</span>
				</div>

				<div
					v-else-if="downloadStatus === 'error'"
					class="flex items-start gap-2 rounded-xl border border-red/40 bg-red/10 px-4 py-3 text-sm text-red"
				>
					<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<span class="font-semibold">{{ formatMessage(messages.downloadFailed) }}</span>
						<span class="break-words opacity-80">{{ updatesState.download.error }}</span>
					</div>
				</div>

				<div
					v-if="installError"
					class="flex items-start gap-2 rounded-xl border border-red/40 bg-red/10 px-4 py-3 text-sm text-red"
				>
					<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<span class="font-semibold">{{ formatMessage(messages.installFailed) }}</span>
						<span class="break-words opacity-80">{{ installError }}</span>
					</div>
				</div>

				<div
					v-if="runningInstances > 0"
					class="flex flex-col gap-3 rounded-xl border border-orange/40 bg-orange/10 p-4 text-sm text-orange"
				>
					<div class="flex items-start gap-2">
						<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
						<span>
							{{ formatMessage(messages.runningWarning, { count: runningInstances }) }}
						</span>
					</div>
					<div class="flex flex-wrap gap-2">
						<Button type="colored" color="brand" @click="confirmInstall">
							{{ formatMessage(messages.runningContinue) }}
						</Button>
						<Button @click="runningInstances = 0">
							{{ formatMessage(messages.runningCancel) }}
						</Button>
					</div>
				</div>

				<p v-if="!currentAsset" class="m-0 text-sm text-orange">
					{{ formatMessage(messages.assetMissing) }}
				</p>
				<p v-else-if="assetIncomplete" class="m-0 text-sm text-secondary">
					{{ formatMessage(messages.assetNotReady) }}
				</p>

				<div class="flex flex-wrap items-center gap-2">
					<template v-if="downloadActive">
						<Button :disabled="downloadStatus === 'cancelling'" @click="handleCancelClick">
							{{ formatMessage(messages.cancelDownload) }}
						</Button>
					</template>
					<template v-else-if="downloadedInstallerReady">
						<Button
							type="colored"
							color="brand"
							:disabled="updatesState.installing"
							@click="handleInstallClick"
						>
							<DownloadIcon />
							{{ formatMessage(messages.install) }}
						</Button>
						<Button @click="handleRevealClick">
							<FolderOpenIcon />
							{{ formatMessage(messages.openFolder) }}
						</Button>
					</template>
					<template v-else>
						<Button
							type="colored"
							color="brand"
							:disabled="!canDownload"
							@click="handleDownloadClick"
						>
							<DownloadIcon />
							{{
								downloadStatus === 'cancelled' || downloadStatus === 'error'
									? formatMessage(messages.retryDownload)
									: formatMessage(messages.download)
							}}
						</Button>
						<Button
							v-if="downloadStatus === 'error' || downloadStatus === 'cancelled'"
							@click="handleResetDownload"
						>
							{{ formatMessage(messages.dismiss) }}
						</Button>
					</template>

					<Button v-if="!isUpdateIgnored" @click="handleIgnoreClick">
						{{ formatMessage(messages.ignoreVersion) }}
					</Button>
					<Button v-else @click="handleUnignoreClick">
						{{ formatMessage(messages.unignoreVersion) }}
					</Button>
				</div>
			</div>

			<Button
				v-else-if="updatesState.feed && !updateAvailable"
				type="quiet"
				color="green"
				class="!w-fit pointer-events-none"
				tabindex="-1"
			>
				<CheckCircleIcon />
				{{ formatMessage(messages.statusUpToDate) }}
			</Button>

			<p class="m-0 text-xs text-secondary">{{ checkedAtLabel }}</p>
		</section>

		<section class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h3 class="m-0 text-base font-semibold text-contrast">
					{{ formatMessage(messages.notesTitle) }}
				</h3>
				<span v-if="latestVersion" class="text-sm text-secondary">
					v{{ latestVersion }}
					<template v-if="updatesState.feed?.released_at">
						· {{ formatDateTime(updatesState.feed.released_at) }}
					</template>
				</span>
			</div>

			<div v-if="notesLoading" class="flex items-center gap-2 text-sm text-secondary">
				<LoaderCircleIcon class="size-4 animate-spin" />
				<span>{{ formatMessage(messages.notesLoading) }}</span>
			</div>
			<div
				v-else-if="notesError"
				class="flex flex-col gap-2 rounded-xl border border-surface-5 bg-surface-3 p-4 text-sm text-secondary"
			>
				<span>{{ formatMessage(messages.notesFailed) }}</span>
				<Button size="sm" class="w-fit" @click="loadNotes">
					{{ formatMessage(messages.retry) }}
				</Button>
			</div>
			<MarkdownBody v-else-if="notesMarkdown" :markdown="notesMarkdown" />
			<p v-else class="m-0 text-sm text-secondary">
				{{ formatMessage(messages.notesEmpty) }}
			</p>
		</section>
	</div>
</template>
