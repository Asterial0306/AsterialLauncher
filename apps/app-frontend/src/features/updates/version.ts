export function normalizeVersion(version: string): string {
	return version.trim().replace(/^v/i, '')
}

export function isLegacyDevVersion(version: string): boolean {
	return /-local$/i.test(normalizeVersion(version))
}

function parseVersion(version: string): { core: number[]; prerelease: string[] } {
	const normalized = normalizeVersion(version).split('+')[0] ?? ''
	const [corePart = '', prereleasePart = ''] = normalized.split('-', 2)
	const core = corePart.split('.').map((part) => {
		const parsed = Number.parseInt(part, 10)
		return Number.isFinite(parsed) ? parsed : 0
	})
	const prerelease = prereleasePart ? prereleasePart.split('.') : []
	return { core, prerelease }
}

function compareIdentifier(a: string, b: string): number {
	const aNumeric = /^\d+$/.test(a)
	const bNumeric = /^\d+$/.test(b)
	if (aNumeric && bNumeric) return Number(a) - Number(b)
	if (aNumeric) return -1
	if (bNumeric) return 1
	return a.localeCompare(b)
}

export function compareVersions(a: string, b: string): number {
	const left = parseVersion(a)
	const right = parseVersion(b)

	const length = Math.max(left.core.length, right.core.length)
	for (let index = 0; index < length; index++) {
		const diff = (left.core[index] ?? 0) - (right.core[index] ?? 0)
		if (diff !== 0) return diff
	}

	if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0
	if (left.prerelease.length === 0) return 1
	if (right.prerelease.length === 0) return -1

	const prereleaseLength = Math.max(left.prerelease.length, right.prerelease.length)
	for (let index = 0; index < prereleaseLength; index++) {
		const leftPart = left.prerelease[index]
		const rightPart = right.prerelease[index]
		if (leftPart === undefined) return -1
		if (rightPart === undefined) return 1
		const diff = compareIdentifier(leftPart, rightPart)
		if (diff !== 0) return diff
	}

	return 0
}

export function isNewerVersion(latest: string, current: string): boolean {
	if (normalizeVersion(latest) === normalizeVersion(current)) return false
	if (isLegacyDevVersion(current)) return true
	return compareVersions(latest, current) > 0
}
