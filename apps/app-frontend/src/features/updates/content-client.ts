import { fetch as httpFetch } from '@tauri-apps/plugin-http'

import type { AnnouncementPage, AnnouncementsIndex, UpdateFeed } from '@/features/updates/types'

export const CONTENT_SOURCES = [
	'https://raw.githubusercontent.com/Asterial0306/AsterialLauncher-content/main',
	'https://asterial0306.github.io/AsterialLauncher-content',
	'https://cdn.jsdelivr.net/gh/Asterial0306/AsterialLauncher-content@main',
]

const CACHE_PREFIX = 'asterial:content:v1:'

/** Maximum wait for a single content source before trying the next one. */
const SOURCE_TIMEOUT_MS = 5000

export const FEED_CACHE_TTL = 30 * 60 * 1000
export const NEWS_CACHE_TTL = 30 * 60 * 1000
export const MARKDOWN_CACHE_TTL = 7 * 24 * 60 * 60 * 1000

interface CacheEnvelope<T> {
	fetchedAt: number
	source: string
	value: T
}

export interface CachedResult<T> {
	value: T
	fetchedAt: number
	source: string
}

function readCache<T>(key: string): CacheEnvelope<T> | null {
	try {
		const raw = localStorage.getItem(CACHE_PREFIX + key)
		if (!raw) return null
		const parsed = JSON.parse(raw) as CacheEnvelope<T>
		if (typeof parsed?.fetchedAt !== 'number' || parsed.value === undefined) return null
		return parsed
	} catch {
		return null
	}
}

function writeCache<T>(key: string, envelope: CacheEnvelope<T>): void {
	try {
		localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(envelope))
	} catch {
		// Ignore cache write failures such as a full storage quota.
	}
}

async function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string> {
	let timer: ReturnType<typeof setTimeout> | undefined
	try {
		return await Promise.race([
			(async () => {
				const response = await httpFetch(url, { method: 'GET' })
				if (!response.ok) throw new Error(`HTTP ${response.status}`)
				return await response.text()
			})(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error('Request timed out')), timeoutMs)
			}),
		])
	} finally {
		if (timer !== undefined) clearTimeout(timer)
	}
}

async function fetchPathFromSources(path: string): Promise<{ text: string; baseUrl: string }> {
	const normalizedPath = path.replace(/^\/+/, '')
	let lastError: unknown

	for (const baseUrl of CONTENT_SOURCES) {
		const url = `${baseUrl}/${normalizedPath}`
		try {
			const text = await fetchTextWithTimeout(url, SOURCE_TIMEOUT_MS)
			return { text, baseUrl }
		} catch (error) {
			lastError = error
		}
	}

	throw lastError instanceof Error ? lastError : new Error('Could not reach the content server.')
}

async function loadCachedJson<T>(
	path: string,
	ttl: number,
	options: { force?: boolean; validate?: (value: unknown) => asserts value is T } = {},
): Promise<CachedResult<T>> {
	const cached = readCache<T>(path)
	if (!options.force && cached && Date.now() - cached.fetchedAt < ttl) {
		return cached
	}

	try {
		const { text, baseUrl } = await fetchPathFromSources(path)
		const value = JSON.parse(text) as unknown
		options.validate?.(value)
		const envelope: CacheEnvelope<T> = {
			fetchedAt: Date.now(),
			source: baseUrl,
			value: value as T,
		}
		writeCache(path, envelope)
		return envelope
	} catch (error) {
		if (cached) return cached
		throw error
	}
}

async function loadCachedText(
	path: string,
	ttl: number,
	force = false,
): Promise<{ text: string; documentUrl: string; fetchedAt: number }> {
	const cached = readCache<string>(path)
	if (!force && cached && Date.now() - cached.fetchedAt < ttl) {
		return {
			text: cached.value,
			documentUrl: `${cached.source}/${path.replace(/^\/+/, '')}`,
			fetchedAt: cached.fetchedAt,
		}
	}

	try {
		const { text, baseUrl } = await fetchPathFromSources(path)
		const envelope: CacheEnvelope<string> = {
			fetchedAt: Date.now(),
			source: baseUrl,
			value: text,
		}
		writeCache(path, envelope)
		return {
			text,
			documentUrl: `${baseUrl}/${path.replace(/^\/+/, '')}`,
			fetchedAt: envelope.fetchedAt,
		}
	} catch (error) {
		if (cached) {
			return {
				text: cached.value,
				documentUrl: `${cached.source}/${path.replace(/^\/+/, '')}`,
				fetchedAt: cached.fetchedAt,
			}
		}
		throw error
	}
}

function assertUpdateFeed(value: unknown): asserts value is UpdateFeed {
	if (!value || typeof value !== 'object') throw new Error('Invalid update feed.')
	const feed = value as Partial<UpdateFeed>
	if (typeof feed.version !== 'string' || !feed.version.trim()) {
		throw new Error('Update feed is missing a version.')
	}
	if (!feed.assets || typeof feed.assets !== 'object') {
		throw new Error('Update feed is missing assets.')
	}
}

function assertAnnouncementsIndex(value: unknown): asserts value is AnnouncementsIndex {
	if (!value || typeof value !== 'object') throw new Error('Invalid announcements index.')
	const index = value as Partial<AnnouncementsIndex>
	if (!Array.isArray(index.pages)) throw new Error('Announcements index is missing pages.')
}

function assertAnnouncementPage(value: unknown): asserts value is AnnouncementPage {
	if (!value || typeof value !== 'object') throw new Error('Invalid announcement page.')
	const page = value as Partial<AnnouncementPage>
	if (!Array.isArray(page.items)) throw new Error('Announcement page is missing items.')
}

export async function loadUpdateFeed(force = false): Promise<CachedResult<UpdateFeed>> {
	return loadCachedJson<UpdateFeed>('updates/stable.json', FEED_CACHE_TTL, {
		force,
		validate: assertUpdateFeed,
	})
}

export async function loadAnnouncementsIndex(
	force = false,
): Promise<CachedResult<AnnouncementsIndex>> {
	return loadCachedJson<AnnouncementsIndex>('announcements/index.json', NEWS_CACHE_TTL, {
		force,
		validate: assertAnnouncementsIndex,
	})
}

export async function loadAnnouncementsPage(
	file: string,
	force = false,
): Promise<CachedResult<AnnouncementPage>> {
	return loadCachedJson<AnnouncementPage>(
		`announcements/${file.replace(/^\/+/, '')}`,
		NEWS_CACHE_TTL,
		{ force, validate: assertAnnouncementPage },
	)
}

export async function loadMarkdown(
	path: string,
	force = false,
): Promise<{ markdown: string; documentUrl: string; fetchedAt: number }> {
	const result = await loadCachedText(path, MARKDOWN_CACHE_TTL, force)
	return {
		markdown: result.text,
		documentUrl: result.documentUrl,
		fetchedAt: result.fetchedAt,
	}
}

export function resolveRelativeMarkdownUrls(markdown: string, documentUrl: string): string {
	let baseUrl: URL
	try {
		baseUrl = new URL(documentUrl)
	} catch {
		return markdown
	}

	return markdown.replace(
		/(!?\[[^\]]*\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g,
		(match, prefix: string, rawTarget: string, suffix: string) => {
			const target = rawTarget.trim()
			if (
				!target ||
				target.startsWith('#') ||
				target.startsWith('/') ||
				/^[a-z][a-z0-9+.-]*:/i.test(target)
			) {
				return match
			}
			try {
				const resolved = new URL(target, baseUrl).href
				return `${prefix}${resolved}${suffix}`
			} catch {
				return match
			}
		},
	)
}
