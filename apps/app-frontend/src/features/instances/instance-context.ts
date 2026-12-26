import type { Labrinth } from '@modrinth/api-client'
import { createContext } from '@modrinth/ui'
import type { ComputedRef, Ref } from 'vue'

import type { GameInstance } from '@/helpers/types'

export interface InstancePageContext {
	readonly instanceId: ComputedRef<string>
	readonly instance: ComputedRef<GameInstance>
	readonly linkedProject: ComputedRef<Labrinth.Projects.v3.Project | undefined>
	readonly offline: Readonly<Ref<boolean>>
	readonly playing: ComputedRef<boolean>
	readonly loading: Readonly<Ref<boolean>>
	readonly stopping: Readonly<Ref<boolean>>
	refreshInstance: () => Promise<void>
	refreshPlayState: () => Promise<void>
	play: () => Promise<void>
	stop: () => Promise<void>
	openSettings: (tab?: number) => void
	browseContent: (projectType?: string) => Promise<void>
}

export const [injectInstancePage, provideInstancePage] =
	createContext<InstancePageContext>('InstancePage')