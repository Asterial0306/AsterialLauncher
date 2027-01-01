import { getVersion } from '@tauri-apps/api/app'
import { computed, reactive } from 'vue'

import { loadAnnouncementContent } from '@/features/updates/content'
import {
	loadAnnouncementsIndex,
	loadAnnouncementsPage,
	loadMarkdown,
	loadUpdateFeed,
	resolveRelativeMarkdownUrls,
} from '@/features/updates/content-client'
import { errorMessage } from '@/features/updates/format'
import type {
	AnnouncementMeta,
	AnnouncementsIndex,
	DownloadedInstaller,
	UpdateAsset,
	UpdateFeed,
} from '@/features/updates/types'
import { isLegacyDevVersion, isNewerVersion, normalizeVersion } from '@/features/updates/version'
import {
	cancelUpdateDownload,
	downloadUpdateInstaller,
	installUpdateInstaller,
	revealUpdateInstaller,
} from '@/platform/app-lib/updates/commands'
import { getUpdatePlatformKey } from '@/platform/system'

const SKIPPED_VERSION_KEY = 'asterial:updates:skipped-version'
const SEEN_ANNOUNCEMENTS_KEY = 'asterial:updates:seen-announcements'
const DOWNLOADED_INSTALLER_KEY = 'asterial:updates:downloaded-installer'

export type DownloadStatus =
	| 'idle'
	| 'downloading'
	| 'cancelling'
	| 'downloaded'
	| 'error'
	| 'cancelled'

export interface DownloadState {
	status: DownloadStatus
	version: string
	progress: number
	downloaded: number
	total: number | null
	path: string
	file_name: string
	error: string
}

function readStorage(key: string): string | null {
	try {
		return localStorage.getItem(key)
	} catch {
		return null
	}
}

function writeStorage(key: string, value: string | null): void {
	try {
		if (value === null) localStorage.removeItem(key)
		else localStorage.setItem(key, value)
	} catch {
		// Storage is best effort for update UI state.
	}
}

function readSeenAnnouncements(): string[] {
	const raw = readStorage(SEEN_ANNOUNCEMENTS_KEY)
	if (!raw) return []
	try {
		const parsed = JSON.parse(raw) as unknown
		return Array.isArray(parsed)
			? parsed.filter((item): item is string => typeof item === 'string')
			: []
	} catch {
		return []
	}
}

function readDownloadedInstaller(): DownloadedInstaller | null {
	const raw = readStorage(DOWNLOADED_INSTALLER_KEY)
	if (!raw) return null
	try {
		const parsed = JSON.parse(raw) as Partial<DownloadedInstaller>
		if (
			typeof parsed.version === 'string' &&
			typeof parsed.path === 'string' &&
			typeof parsed.file_name === 'string'
		) {
			return { version: parsed.version, path: parsed.path, file_name: parsed.file_name }
		}
	} catch {
		// Ignore malformed persisted download state.
	}
	return null
}

function emptyDownloadState(): DownloadState {
	return {
		status: 'idle',
		version: '',
		progress: 0,
		downloaded: 0,
		total: null,
		path: '',
		file_name: '',
		error: '',
	}
}

interface UpdatesState {
	initialized: boolean
	currentVersion: string
	platformKey: string
	checking: boolean
	feed: UpdateFeed | null
	feedError: string
	feedCheckedAt: number
	newsIndex: AnnouncementsIndex | null
	newsItems: AnnouncementMeta[]
	newsLoadedPages: number
	newsLoading: boolean
	newsLoadingMore: boolean
	newsError: string
	newsCheckedAt: number
	download: DownloadState
	installing: boolean
	skippedVersion: string
	seenAnnouncements: string[]
}

const state = reactive<UpdatesState>({
	initialized: false,
	currentVersion: '',
	platformKey: '',
	checking: false,
	feed: null,
	feedError: '',
	feedCheckedAt: 0,
	newsIndex: null,
	newsItems: [],
	newsLoadedPages: 0,
	newsLoading: false,
	newsLoadingMore: false,
	newsError: '',
	newsCheckedAt: 0,
	download: emptyDownloadState(),
	installing: false,
	skippedVersion: readStorage(SKIPPED_VERSION_KEY) ?? '',
	seenAnnouncements: readSeenAnnouncements(),
})

const notesCache = new Map<string, string>()

export const updatesState = state

export const latestVersion = computed(() =>
	state.feed ? normalizeVersion(state.feed.version) : '',
)

export const updateAvailable = computed(
	() => !!state.feed && isNewerVersion(state.feed.version, state.currentVersion),
)

export const legacyDevVersion = computed(() => isLegacyDevVersion(state.currentVersion))

export const isUpdateIgnored = computed(
	() => !!latestVersion.value && state.skippedVersion === latestVersion.value,
)

export const currentAsset = computed<UpdateAsset | null>(() => {
	if (!state.feed || !state.platformKey) return null
	return state.feed.assets[state.platformKey] ?? null
})

export const downloadedInstallerReady = computed(
	() =>
		state.download.status === 'downloaded' &&
		!!latestVersion.value &&
		state.download.version === latestVersion.value &&
		!!state.download.path,
)

export const updateBadgeVisible = computed(() => {
	const hasUpdate = updateAvailable.value && !isUpdateIgnored.value
	const downloadInProgress =
		state.download.status === 'downloading' ||
		state.download.status === 'cancelling' ||
		state.download.status === 'downloaded'
	return hasUpdate || (downloadInProgress && state.download.version === latestVersion.value)
})

export const unreadAnnouncementCount = computed(
	() => state.newsItems.filter((item) => !state.seenAnnouncements.includes(item.id)).length,
)

export const updatesBadgeVisible = computed(
	() => updateBadgeVisible.value || unreadAnnouncementCount.value > 0,
)

export const hasMoreAnnouncements = computed(
	() => !!state.newsIndex && state.newsLoadedPages < state.newsIndex.pages.length,
)

let initPromise: Promise<void> | null = null
let checkToken = 0
let downloadToken = 0
let downloadCancelled = false

export function initUpdates(): Promise<void> {
	if (!initPromise) {
		initPromise = initialize()
	}
	return initPromise
}

async function initialize(): Promise<void> {
	state.currentVersion = await getVersion().catch(() => '0.0.0')
	state.platformKey = await getUpdatePlatformKey().catch(() => '')

	const downloaded = readDownloadedInstaller()
	if (downloaded) {
		state.download = {
			...emptyDownloadState(),
			status: 'downloaded',
			version: downloaded.version,
			progress: 1,
			path: downloaded.path,
			file_name: downloaded.file_name,
		}
	}

	await Promise.allSettled([checkForUpdates(false), loadAnnouncements(false)])
}

export async function checkForUpdates(force = false): Promise<void> {
	const token = ++checkToken
	state.checking = true
	state.feedError = ''

	try {
		const result = await loadUpdateFeed(force)
		if (token !== checkToken) return
		state.feed = result.value
		state.feedCheckedAt = result.fetchedAt

		if (
			state.download.version &&
			state.download.version !== normalizeVersion(result.value.version)
		) {
			clearDownloadedInstaller()
		}
	} catch (error) {
		if (token !== checkToken) return
		state.feedError = errorMessage(error)
	} finally {
		if (token === checkToken) state.checking = false
	}
}

function dedupeAnnouncements(items: AnnouncementMeta[]): AnnouncementMeta[] {
	const seen = new Set<string>()
	const result: AnnouncementMeta[] = []
	for (const item of items) {
		if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue
		seen.add(item.id)
		result.push(item)
	}
	return result
}

export async function loadAnnouncements(force = false): Promise<void> {
	if (state.newsLoading) return
	state.newsLoading = true
	state.newsError = ''

	try {
		const indexResult = await loadAnnouncementsIndex(force)
		state.newsIndex = indexResult.value
		state.newsCheckedAt = indexResult.fetchedAt

		const firstPage = indexResult.value.pages[0]
		if (!firstPage) {
			state.newsItems = []
			state.newsLoadedPages = 0
			return
		}

		const pageResult = await loadAnnouncementsPage(firstPage.file, force)
		state.newsItems = dedupeAnnouncements(pageResult.value.items)
		state.newsLoadedPages = 1
	} catch (error) {
		state.newsError = errorMessage(error)
	} finally {
		state.newsLoading = false
	}
}

export async function loadMoreAnnouncements(): Promise<void> {
	if (state.newsLoadingMore || !state.newsIndex) return
	const nextPage = state.newsIndex.pages[state.newsLoadedPages]
	if (!nextPage) return

	state.newsLoadingMore = true
	state.newsError = ''

	try {
		const pageResult = await loadAnnouncementsPage(nextPage.file)
		state.newsItems = dedupeAnnouncements([...state.newsItems, ...pageResult.value.items])
		state.newsLoadedPages += 1
	} catch (error) {
		state.newsError = errorMessage(error)
	} finally {
		state.newsLoadingMore = false
	}
}

export function isAnnouncementRead(id: string): boolean {
	return state.seenAnnouncements.includes(id)
}

export function markAnnouncementRead(id: string): void {
	if (state.seenAnnouncements.includes(id)) return
	state.seenAnnouncements = [...state.seenAnnouncements, id].slice(-200)
	writeStorage(SEEN_ANNOUNCEMENTS_KEY, JSON.stringify(state.seenAnnouncements))
}

export async function loadUpdateNotes(feed: UpdateFeed): Promise<string> {
	const version = normalizeVersion(feed.version)
	const cached = notesCache.get(version)
	if (cached !== undefined) return cached

	let markdown = feed.notes ?? ''
	if (feed.notes_url) {
		const result = await loadMarkdown(feed.notes_url)
		markdown = resolveRelativeMarkdownUrls(result.markdown, result.documentUrl)
	}

	notesCache.set(version, markdown)
	return markdown
}

export function ignoreCurrentVersion(): void {
	if (!latestVersion.value) return
	state.skippedVersion = latestVersion.value
	writeStorage(SKIPPED_VERSION_KEY, state.skippedVersion)
}

export function unignoreCurrentVersion(): void {
	state.skippedVersion = ''
	writeStorage(SKIPPED_VERSION_KEY, null)
}

function persistDownloadedInstaller(download: DownloadState): void {
	const payload: DownloadedInstaller = {
		version: download.version,
		path: download.path,
		file_name: download.file_name,
	}
	writeStorage(DOWNLOADED_INSTALLER_KEY, JSON.stringify(payload))
}

function clearDownloadedInstaller(): void {
	downloadToken++
	state.download = emptyDownloadState()
	writeStorage(DOWNLOADED_INSTALLER_KEY, null)
}

export function resetDownloadState(): void {
	clearDownloadedInstaller()
}

export async function startUpdateDownload(): Promise<void> {
	const asset = currentAsset.value
	const feed = state.feed
	if (
		!feed ||
		!asset ||
		!asset.sha256 ||
		asset.urls.length === 0 ||
		state.download.status === 'downloading'
	) {
		return
	}

	const token = ++downloadToken
	downloadCancelled = false
	const version = normalizeVersion(feed.version)
	state.download = {
		...emptyDownloadState(),
		status: 'downloading',
		version,
		file_name: asset.file_name,
		total: typeof asset.size === 'number' ? asset.size : null,
	}

	try {
		const path = await downloadUpdateInstaller({
			urls: asset.urls,
			fileName: asset.file_name,
			sha256: asset.sha256,
			onProgress: (progress) => {
				if (token !== downloadToken) return
				const total = progress.total ?? (typeof asset.size === 'number' ? asset.size : null)
				state.download.downloaded = progress.downloaded
				state.download.total = total
				state.download.progress = total && total > 0 ? Math.min(1, progress.downloaded / total) : 0
			},
		})

		if (token !== downloadToken) return
		state.download = {
			...state.download,
			status: 'downloaded',
			progress: 1,
			path,
			downloaded: state.download.total ?? state.download.downloaded,
		}
		persistDownloadedInstaller(state.download)
	} catch (error) {
		if (token !== downloadToken) return
		if (downloadCancelled) {
			state.download = { ...emptyDownloadState(), status: 'cancelled', version }
			return
		}
		state.download = {
			...state.download,
			status: 'error',
			error: errorMessage(error),
		}
	}
}

export async function cancelDownload(): Promise<void> {
	if (state.download.status !== 'downloading') return
	state.download.status = 'cancelling'
	downloadCancelled = true
	await cancelUpdateDownload().catch(() => {
		// The backend may already be idle; the download promise will settle on its own.
	})
}

export async function revealDownloadedInstaller(): Promise<void> {
	if (!state.download.path) return
	await revealUpdateInstaller(state.download.path)
}

export async function installDownloadedUpdate(): Promise<void> {
	if (!downloadedInstallerReady.value || state.installing) return
	state.installing = true
	try {
		await installUpdateInstaller(state.download.path)
	} finally {
		state.installing = false
	}
}

export async function loadAnnouncementDetail(item: AnnouncementMeta): Promise<string> {
	const result = await loadAnnouncementContent(item)
	return result.markdown
}
