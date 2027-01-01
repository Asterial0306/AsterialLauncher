import { Channel, invoke } from '@tauri-apps/api/core'

import type { UpdateDownloadProgress } from '@/features/updates/types'

interface DownloadUpdateInstallerOptions {
	urls: string[]
	fileName: string
	sha256: string
	onProgress?: (progress: UpdateDownloadProgress) => void
}

export function downloadUpdateInstaller(options: DownloadUpdateInstallerOptions): Promise<string> {
	const onProgress = new Channel<UpdateDownloadProgress>()
	if (options.onProgress) {
		onProgress.onmessage = options.onProgress
	}

	return invoke<string>('plugin:updates|download_update_installer', {
		urls: options.urls,
		fileName: options.fileName,
		sha256: options.sha256,
		onProgress,
	})
}

export async function cancelUpdateDownload(): Promise<void> {
	await invoke('plugin:updates|cancel_update_download')
}

export async function installUpdateInstaller(path: string): Promise<void> {
	await invoke('plugin:updates|install_update_installer', { path })
}

export async function revealUpdateInstaller(path: string): Promise<void> {
	await invoke('plugin:utils|highlight_in_folder', { path })
}
