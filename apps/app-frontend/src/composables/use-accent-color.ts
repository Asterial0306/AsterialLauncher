import { computed, ref, watch } from 'vue'

import { isDarkTheme, useTheme } from '@/composables/use-theme'

export const ACCENT_PRESETS = ['blue', 'pink', 'orange', 'green', 'purple', 'custom'] as const
export type AccentPreset = (typeof ACCENT_PRESETS)[number]

export const DEFAULT_ACCENT_HUE = 210

// Preset seed colors: both light and dark theme accents are derived automatically.
const PRESET_SEEDS: Record<Exclude<AccentPreset, 'custom'>, string> = {
	blue: '#486ae6',
	pink: '#ec4899',
	orange: '#f97316',
	green: '#22c55e',
	purple: '#8b5cf6',
}

const STORAGE_KEY_PRESET = 'asterial-accent-preset'
const STORAGE_KEY_HUE = 'asterial-accent-hue'

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

function normalizeHue(hue: number): number {
	if (!Number.isFinite(hue)) return DEFAULT_ACCENT_HUE
	return ((Math.round(hue) % 360) + 360) % 360
}

function hexToRgb(hex: string): [number, number, number] {
	const value = hex.replace('#', '')
	const full =
		value.length === 3
			? value
					.split('')
					.map((c) => c + c)
					.join('')
			: value.padEnd(6, '0').slice(0, 6)
	const int = Number.parseInt(full, 16)
	if (!Number.isFinite(int)) return [0, 0, 0]
	return [(int >> 16) & 255, (int >> 8) & 255, int & 255]
}

function rgbToHex(r: number, g: number, b: number): string {
	return (
		'#' +
		[r, g, b]
			.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
			.join('')
	)
}

function hslToHex(h: number, s: number, l: number): string {
	const hue = normalizeHue(h)
	const sat = clamp(s, 0, 100) / 100
	const light = clamp(l, 0, 100) / 100
	const c = (1 - Math.abs(2 * light - 1)) * sat
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
	const m = light - c / 2
	let r = 0
	let g = 0
	let b = 0

	if (hue < 60) [r, g, b] = [c, x, 0]
	else if (hue < 120) [r, g, b] = [x, c, 0]
	else if (hue < 180) [r, g, b] = [0, c, x]
	else if (hue < 240) [r, g, b] = [0, x, c]
	else if (hue < 300) [r, g, b] = [x, 0, c]
	else [r, g, b] = [c, 0, x]

	return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255)
}

function hexToRgba(hex: string, alpha: number): string {
	const [r, g, b] = hexToRgb(hex)
	return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function mixHex(hex: string, target: string, amount: number): string {
	const from = hexToRgb(hex)
	const to = hexToRgb(target)
	const t = clamp(amount, 0, 1)
	return rgbToHex(
		from[0] + (to[0] - from[0]) * t,
		from[1] + (to[1] - from[1]) * t,
		from[2] + (to[2] - from[2]) * t,
	)
}

function relativeLuminance(hex: string): number {
	const [r, g, b] = hexToRgb(hex).map((v) => {
		const c = v / 255
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: string, b: string): number {
	const la = relativeLuminance(a)
	const lb = relativeLuminance(b)
	return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
	const [r, g, b] = hexToRgb(hex).map((v) => v / 255)
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	const l = (max + min) / 2
	const d = max - min
	if (d === 0) return { h: 0, s: 0, l: l * 100 }
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
	let h: number
	if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
	else if (max === g) h = ((b - r) / d + 2) * 60
	else h = ((r - g) / d + 4) * 60
	return { h, s: s * 100, l: l * 100 }
}

/**
 * Derives matching light/dark accent colors from a seed color.
 *
 * Keeps the seed hue and a sane saturation (55%–85%). The light theme color
 * starts from the seed lightness and is darkened in 2% steps until white text
 * reaches ~4.5:1 contrast (important for bright seeds like orange/green). The
 * dark theme color lifts lightness by 10% (clamped to 60%–72%) so it stays
 * readable on dark surfaces.
 */
export function accentPaletteForSeed(seed: string): { light: string; dark: string } {
	const { h, s, l } = hexToHsl(seed)
	const saturation = clamp(s, 55, 85)

	let lightLightness = l
	let light = hslToHex(h, saturation, lightLightness)
	while (lightLightness > 28 && contrastRatio(light, '#ffffff') < 4.5) {
		lightLightness -= 2
		light = hslToHex(h, saturation, lightLightness)
	}

	let darkLightness = clamp(l + 10, 60, 72)
	let dark = hslToHex(h, saturation, darkLightness)
	while (darkLightness < 78 && contrastRatio(dark, '#17191d') < 4.5) {
		darkLightness += 2
		dark = hslToHex(h, saturation, darkLightness)
	}

	return { light, dark }
}

export function accentPaletteForHue(hue: number): { light: string; dark: string } {
	return accentPaletteForSeed(hslToHex(normalizeHue(hue), 72, 50))
}

function loadPreset(): AccentPreset {
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY_PRESET)
		if (stored && (ACCENT_PRESETS as readonly string[]).includes(stored)) {
			return stored as AccentPreset
		}
	} catch {
		// storage blocked or full
	}
	return 'blue'
}

function loadHue(): number {
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY_HUE)
		if (stored !== null && Number.isFinite(Number(stored))) {
			return normalizeHue(Number(stored))
		}
	} catch {
		// storage blocked or full
	}
	return DEFAULT_ACCENT_HUE
}

const preset = ref<AccentPreset>(loadPreset())
const hue = ref<number>(loadHue())

const palette = computed(() =>
	preset.value === 'custom'
		? accentPaletteForHue(hue.value)
		: accentPaletteForSeed(PRESET_SEEDS[preset.value]),
)
const lightColor = computed(() => palette.value.light)
const darkColor = computed(() => palette.value.dark)

const theme = useTheme()

function applyAccentColor() {
	const root = document.documentElement
	if (!root) return

	const dark = isDarkTheme(theme.active) || theme.active === 'oled'
	const accent = dark ? darkColor.value : lightColor.value
	const highlightAlpha = dark ? 0.25 : 0.16

	const vars: Record<string, string> = {
		'--color-brand': accent,
		'--color-brand-highlight': hexToRgba(accent, highlightAlpha),
		'--color-brand-shadow': hexToRgba(accent, 0.7),
		'--color-brand-stroke': mixHex(accent, dark ? '#000000' : '#000000', dark ? 0.2 : 0.25),
		'--brand-gradient-bg': dark
			? `linear-gradient(0deg, ${hexToRgba(accent, 0.2)} 0%, ${hexToRgba(accent, 0.08)} 100%)`
			: `linear-gradient(0deg, ${hexToRgba(accent, 0.175)} 0%, ${hexToRgba(accent, 0.125)} 100%)`,
		'--brand-gradient-strong-bg': dark
			? `linear-gradient(270deg, ${hexToRgba(accent, 0.18)} 10%, ${hexToRgba(accent, 0.06)} 100%)`
			: `linear-gradient(270deg, ${hexToRgba(accent, 0.175)} 0%, ${hexToRgba(accent, 0.12)} 100%)`,
		'--brand-gradient-border': dark
			? hexToRgba(accent, 0.14)
			: `color-mix(in srgb, ${accent} 15%, #204020)`,
		'--loading-bar-gradient': `linear-gradient(to right, ${accent} 0%, ${mixHex(accent, '#ffffff', 0.25)} 100%)`,
		'--splash-tint-top': hexToRgba(accent, dark ? 0.275 : 0.3),
		'--splash-tint-bottom': hexToRgba(accent, dark ? 0.18 : 0.22),
		'--splash-overlay': hexToRgba(accent, dark ? 0.2 : 0.25),
	}

	for (const [key, value] of Object.entries(vars)) {
		root.style.setProperty(key, value)
	}
}

watch([preset, hue, () => theme.active], applyAccentColor, { immediate: true })

watch(
	preset,
	(value) => {
		try {
			window.localStorage.setItem(STORAGE_KEY_PRESET, value)
		} catch {
			// storage blocked or full
		}
	},
	{ immediate: true },
)

watch(
	hue,
	(value) => {
		try {
			window.localStorage.setItem(STORAGE_KEY_HUE, String(value))
		} catch {
			// storage blocked or full
		}
	},
	{ immediate: true },
)

function setPreset(value: AccentPreset) {
	if ((ACCENT_PRESETS as readonly string[]).includes(value)) {
		preset.value = value
	}
}

function setHue(value: number) {
	hue.value = normalizeHue(value)
}

const accentColor = {
	preset,
	hue,
	palette,
	lightColor,
	darkColor,
	setPreset,
	setHue,
}

export function useAccentColor() {
	return accentColor
}
