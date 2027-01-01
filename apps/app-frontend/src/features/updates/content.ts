import { loadMarkdown, resolveRelativeMarkdownUrls } from '@/features/updates/content-client'
import type { AnnouncementMeta } from '@/features/updates/types'

const cache = new Map<string, { markdown: string; documentUrl: string }>()
const MAX_CACHED_ARTICLES = 50

function stripLeadingHeading(markdown: string): string {
	return markdown.replace(/^\s*#\s+[^\r\n]+\r?\n+/, '')
}

export async function loadAnnouncementContent(
	item: AnnouncementMeta,
): Promise<{ markdown: string; documentUrl: string }> {
	const path = `announcements/${item.content.replace(/^\/+/, '')}`
	const cached = cache.get(path)
	if (cached) return cached

	const result = await loadMarkdown(path)
	const value = {
		markdown: resolveRelativeMarkdownUrls(stripLeadingHeading(result.markdown), result.documentUrl),
		documentUrl: result.documentUrl,
	}
	cache.set(path, value)
	if (cache.size > MAX_CACHED_ARTICLES) {
		const oldestKey = cache.keys().next().value
		if (oldestKey) cache.delete(oldestKey)
	}
	return value
}
