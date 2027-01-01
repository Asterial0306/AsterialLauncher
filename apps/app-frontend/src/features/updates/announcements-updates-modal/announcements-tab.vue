<script setup lang="ts">
import {
	ArrowLeftIcon,
	ChevronRightIcon,
	CircleAlertIcon,
	LoaderCircleIcon,
	NewspaperIcon,
	RefreshCwIcon,
} from '@modrinth/assets'
import { Button, defineMessages, MarkdownBody, useVIntl } from '@modrinth/ui'
import { onMounted, ref } from 'vue'

import { errorMessage, formatDate } from '@/features/updates/format'
import {
	hasMoreAnnouncements,
	isAnnouncementRead,
	loadAnnouncementDetail,
	loadAnnouncements,
	loadMoreAnnouncements,
	markAnnouncementRead,
	updatesState,
} from '@/features/updates/state'
import type { AnnouncementMeta } from '@/features/updates/types'

const { formatMessage } = useVIntl()

const messages = defineMessages({
	subtitle: {
		id: 'app.announcements.subtitle',
		defaultMessage: 'Latest news and notices from AsterialLauncher.',
	},
	refresh: {
		id: 'app.announcements.refresh',
		defaultMessage: 'Refresh',
	},
	loading: {
		id: 'app.announcements.loading',
		defaultMessage: 'Loading announcements…',
	},
	loadFailed: {
		id: 'app.announcements.loadFailed',
		defaultMessage: 'Could not load announcements.',
	},
	empty: {
		id: 'app.announcements.empty',
		defaultMessage: 'No announcements yet.',
	},
	pinned: {
		id: 'app.announcements.pinned',
		defaultMessage: 'Pinned',
	},
	loadMore: {
		id: 'app.announcements.loadMore',
		defaultMessage: 'Load more',
	},
	loadingMore: {
		id: 'app.announcements.loadingMore',
		defaultMessage: 'Loading…',
	},
	back: {
		id: 'app.announcements.back',
		defaultMessage: 'Back to announcements',
	},
	articleLoading: {
		id: 'app.announcements.articleLoading',
		defaultMessage: 'Loading announcement…',
	},
	articleFailed: {
		id: 'app.announcements.articleFailed',
		defaultMessage: 'Could not load this announcement.',
	},
	retry: {
		id: 'app.announcements.retry',
		defaultMessage: 'Retry',
	},
})

const selected = ref<AnnouncementMeta | null>(null)
const articleMarkdown = ref('')
const articleLoading = ref(false)
const articleError = ref('')

async function openAnnouncement(item: AnnouncementMeta): Promise<void> {
	selected.value = item
	markAnnouncementRead(item.id)
	articleMarkdown.value = ''
	articleError.value = ''
	articleLoading.value = true
	try {
		const markdown = await loadAnnouncementDetail(item)
		if (selected.value?.id === item.id) articleMarkdown.value = markdown
	} catch (error) {
		if (selected.value?.id === item.id) articleError.value = errorMessage(error)
	} finally {
		if (selected.value?.id === item.id) articleLoading.value = false
	}
}

function goBack(): void {
	selected.value = null
	articleError.value = ''
	articleLoading.value = false
}

function refreshAnnouncements(): void {
	if (updatesState.newsLoading) return
	void loadAnnouncements(true)
}

function retryArticle(): void {
	if (selected.value) void openAnnouncement(selected.value)
}

onMounted(() => {
	if (!updatesState.newsItems.length && !updatesState.newsLoading) {
		void loadAnnouncements(false)
	}
})
</script>

<template>
	<div v-if="selected" class="flex flex-col gap-4">
		<div class="flex items-start gap-2">
			<Button size="sm" @click="goBack">
				<ArrowLeftIcon />
				{{ formatMessage(messages.back) }}
			</Button>
		</div>

		<article class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center gap-2">
				<span
					v-if="selected.pinned"
					class="rounded-full bg-brand/15 px-2 py-0.5 text-xs font-semibold text-brand"
				>
					{{ formatMessage(messages.pinned) }}
				</span>
				<span
					v-for="tag in selected.tags ?? []"
					:key="tag"
					class="rounded-full bg-surface-4 px-2 py-0.5 text-xs font-medium text-secondary"
				>
					{{ tag }}
				</span>
				<span v-if="selected.date" class="text-xs text-secondary">
					{{ formatDate(selected.date) }}
				</span>
			</div>

			<h2 class="m-0 text-2xl font-semibold text-contrast">{{ selected.title }}</h2>

			<div v-if="articleLoading" class="flex items-center gap-2 text-sm text-secondary">
				<LoaderCircleIcon class="size-4 animate-spin" />
				<span>{{ formatMessage(messages.articleLoading) }}</span>
			</div>

			<div
				v-else-if="articleError"
				class="flex flex-col gap-2 rounded-xl border border-surface-5 bg-surface-3 p-4 text-sm text-secondary"
			>
				<div class="flex items-start gap-2 text-red">
					<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
					<span>{{ formatMessage(messages.articleFailed) }}</span>
				</div>
				<span class="break-words opacity-80">{{ articleError }}</span>
				<Button size="sm" class="w-fit" @click="retryArticle">
					{{ formatMessage(messages.retry) }}
				</Button>
			</div>

			<MarkdownBody v-else-if="articleMarkdown" :markdown="articleMarkdown" />
		</article>
	</div>

	<div v-else class="flex flex-col gap-4">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="flex min-w-0 items-center gap-3">
				<div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/10">
					<NewspaperIcon class="size-6 text-brand" />
				</div>
				<div class="min-w-0">
					<p class="m-0 text-sm text-secondary">
						{{ formatMessage(messages.subtitle) }}
					</p>
				</div>
			</div>
			<Button :disabled="updatesState.newsLoading" @click="refreshAnnouncements">
				<RefreshCwIcon :class="{ 'animate-spin': updatesState.newsLoading }" />
				{{ formatMessage(messages.refresh) }}
			</Button>
		</div>

		<div
			v-if="updatesState.newsLoading && !updatesState.newsItems.length"
			class="flex items-center gap-2 text-sm text-secondary"
		>
			<LoaderCircleIcon class="size-4 animate-spin" />
			<span>{{ formatMessage(messages.loading) }}</span>
		</div>

		<div
			v-else-if="updatesState.newsError && !updatesState.newsItems.length"
			class="flex flex-col gap-2 rounded-xl border border-surface-5 bg-surface-3 p-4 text-sm text-secondary"
		>
			<div class="flex items-start gap-2 text-red">
				<CircleAlertIcon class="mt-0.5 size-4 shrink-0" />
				<span>{{ formatMessage(messages.loadFailed) }}</span>
			</div>
			<span class="break-words opacity-80">{{ updatesState.newsError }}</span>
			<Button size="sm" class="w-fit" @click="refreshAnnouncements">
				{{ formatMessage(messages.retry) }}
			</Button>
		</div>

		<p v-else-if="!updatesState.newsItems.length" class="m-0 text-sm text-secondary">
			{{ formatMessage(messages.empty) }}
		</p>

		<div v-else class="flex flex-col gap-2.5">
			<button
				v-for="item in updatesState.newsItems"
				:key="item.id"
				type="button"
				class="group w-full cursor-pointer rounded-2xl border border-surface-4 bg-surface-3 p-4 text-left transition-colors hover:border-brand/50 hover:bg-surface-4"
				@click="openAnnouncement(item)"
			>
				<div class="flex flex-wrap items-center gap-2">
					<span
						v-if="item.pinned"
						class="rounded-full bg-brand/15 px-2 py-0.5 text-xs font-semibold text-brand"
					>
						{{ formatMessage(messages.pinned) }}
					</span>
					<span
						v-for="tag in item.tags ?? []"
						:key="tag"
						class="rounded-full bg-surface-4 px-2 py-0.5 text-xs font-medium text-secondary"
					>
						{{ tag }}
					</span>
					<span
						v-if="!isAnnouncementRead(item.id)"
						class="size-2 rounded-full bg-brand"
						aria-hidden="true"
					/>
					<span v-if="item.date" class="ml-auto text-xs text-secondary">
						{{ formatDate(item.date) }}
					</span>
				</div>
				<div class="mt-2 flex items-start gap-3">
					<div class="min-w-0 flex-1">
						<h3 class="m-0 text-base font-semibold text-contrast">{{ item.title }}</h3>
						<p v-if="item.summary" class="m-0 mt-1 text-sm text-secondary">
							{{ item.summary }}
						</p>
					</div>
					<ChevronRightIcon
						class="mt-0.5 size-5 shrink-0 text-secondary transition-transform group-hover:translate-x-0.5"
					/>
				</div>
			</button>

			<div v-if="updatesState.newsError" class="flex items-center gap-2 text-sm text-red">
				<CircleAlertIcon class="size-4 shrink-0" />
				<span>{{ updatesState.newsError }}</span>
			</div>

			<Button
				v-if="hasMoreAnnouncements"
				class="w-fit"
				:loading="updatesState.newsLoadingMore"
				@click="loadMoreAnnouncements"
			>
				{{
					updatesState.newsLoadingMore
						? formatMessage(messages.loadingMore)
						: formatMessage(messages.loadMore)
				}}
			</Button>
		</div>
	</div>
</template>
