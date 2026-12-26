import { TauriModrinthClient, VerboseLoggingFeature } from '@modrinth/api-client'
import { getVersion } from '@tauri-apps/api/app'

import { config } from '@/config'

export function createAppClient(): TauriModrinthClient {
	const appVersion = getVersion()

	return new TauriModrinthClient({
		userAgent: async () => `asterial-launcher/${await appVersion}`,
		labrinthBaseUrl: config.labrinthBaseUrl,
		features: [new VerboseLoggingFeature()],
	})
}