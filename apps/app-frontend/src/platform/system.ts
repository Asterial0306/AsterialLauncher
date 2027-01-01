import { arch, type as getOsType } from '@tauri-apps/plugin-os'

export async function getUpdatePlatformKey(): Promise<string> {
	const [osType, cpuArch] = await Promise.all([getOsType(), arch()])
	const os = osType === 'macos' ? 'darwin' : osType === 'windows' ? 'windows' : 'linux'
	const normalizedArch =
		cpuArch === 'aarch64' ? 'aarch64' : cpuArch === 'x86_64' ? 'x86_64' : cpuArch
	return `${os}-${normalizedArch}`
}
