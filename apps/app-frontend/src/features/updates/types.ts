export interface UpdateAsset {
	urls: string[]
	file_name: string
	size?: number | null
	sha256?: string | null
}

export interface UpdateFeed {
	schema: number
	channel?: string
	version: string
	released_at?: string
	notes?: string | null
	notes_url?: string | null
	assets: Record<string, UpdateAsset>
}

export interface AnnouncementPageRef {
	file: string
	count?: number
}

export interface AnnouncementsIndex {
	schema: number
	updated_at?: string
	pages: AnnouncementPageRef[]
}

export interface AnnouncementMeta {
	id: string
	title: string
	summary?: string
	date?: string
	tags?: string[]
	pinned?: boolean
	content: string
	cover?: string | null
}

export interface AnnouncementPage {
	items: AnnouncementMeta[]
}

export interface UpdateDownloadProgress {
	downloaded: number
	total: number | null
}

export interface DownloadedInstaller {
	version: string
	path: string
	file_name: string
}
