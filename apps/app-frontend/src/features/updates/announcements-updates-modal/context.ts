import { createContext } from '@modrinth/ui'

export type UpdatesModalTab = 'updates' | 'announcements'

export interface AnnouncementsUpdatesModalContext {
	open: (tab?: UpdatesModalTab) => void
	close: () => void
}

export const [injectAnnouncementsUpdatesModal, provideAnnouncementsUpdatesModal] =
	createContext<AnnouncementsUpdatesModalContext>(
		'AnnouncementsUpdatesModal',
		'announcementsUpdatesModal',
	)
