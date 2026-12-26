import { createContext } from '@modrinth/ui'
import type { ComputedRef } from 'vue'

import type { GameInstance } from '@/helpers/types'

export interface InstanceSettingsContext {
	instance: ComputedRef<GameInstance>
	offline?: boolean
	closeModal?: (onAfterClose?: () => void) => void
}

export const [injectInstanceSettings, provideInstanceSettings] =
	createContext<InstanceSettingsContext>('InstanceSettingsModal', 'instanceSettings')