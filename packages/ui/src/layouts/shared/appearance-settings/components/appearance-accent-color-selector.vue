<script setup lang="ts">
import { CheckIcon } from '@modrinth/assets'
import { colord } from 'colord'
import { ref, watch } from 'vue'

import { defineMessages, useVIntl } from '#ui/composables/i18n'

import type { AccentPreset } from '../types'

const { formatMessage } = useVIntl()

const props = defineProps<{
	preset: AccentPreset
	hue: number
	lightColor: string
	darkColor: string
}>()

const emit = defineEmits<{
	'update:preset': [preset: AccentPreset]
	'update:hue': [hue: number]
}>()

const messages = defineMessages({
	groupLabel: {
		id: 'settings.display.accent-color.group-label',
		defaultMessage: 'Accent color selection',
	},
	blue: {
		id: 'settings.display.accent-color.blue',
		defaultMessage: 'Blue',
	},
	pink: {
		id: 'settings.display.accent-color.pink',
		defaultMessage: 'Pink',
	},
	orange: {
		id: 'settings.display.accent-color.orange',
		defaultMessage: 'Orange',
	},
	green: {
		id: 'settings.display.accent-color.green',
		defaultMessage: 'Green',
	},
	purple: {
		id: 'settings.display.accent-color.purple',
		defaultMessage: 'Purple',
	},
	custom: {
		id: 'settings.display.accent-color.custom',
		defaultMessage: 'Custom',
	},
	hue: {
		id: 'settings.display.accent-color.hue',
		defaultMessage: 'Hue',
	},
	hex: {
		id: 'settings.display.accent-color.hex',
		defaultMessage: 'Hex color',
	},
	lightTheme: {
		id: 'settings.display.accent-color.light',
		defaultMessage: 'Light theme',
	},
	darkTheme: {
		id: 'settings.display.accent-color.dark',
		defaultMessage: 'Dark theme',
	},
})

const presetOptions = [
	{ id: 'blue' as const, swatch: '#486ae6', label: messages.blue },
	{ id: 'pink' as const, swatch: '#ec4899', label: messages.pink },
	{ id: 'orange' as const, swatch: '#f97316', label: messages.orange },
	{ id: 'green' as const, swatch: '#22c55e', label: messages.green },
	{ id: 'purple' as const, swatch: '#8b5cf6', label: messages.purple },
	{ id: 'custom' as const, swatch: '', label: messages.custom },
]

const hexDraft = ref(props.lightColor.replace('#', '').toLowerCase())

watch(
	() => props.lightColor,
	(value) => {
		hexDraft.value = value.replace('#', '').toLowerCase()
	},
)

function onHueInput(event: Event) {
	const value = Number((event.target as HTMLInputElement).value)
	if (Number.isFinite(value)) emit('update:hue', value)
}

function commitHex() {
	const raw = hexDraft.value.trim().replace(/^#/, '')
	if (!/^[0-9a-fA-F]{6}$/.test(raw)) {
		hexDraft.value = props.lightColor.replace('#', '').toLowerCase()
		return
	}
	const { h } = colord(`#${raw}`).toHsl()
	emit('update:hue', Math.round(h))
	hexDraft.value = `#${raw}`.replace('#', '').toLowerCase()
}
</script>

<template>
	<div class="flex flex-col gap-3">
		<div
			class="flex flex-wrap gap-2"
			role="radiogroup"
			:aria-label="formatMessage(messages.groupLabel)"
		>
			<button
				v-for="option in presetOptions"
				:key="option.id"
				type="button"
				class="accent-option"
				:class="{ selected: preset === option.id }"
				:aria-checked="preset === option.id"
				role="radio"
				@click="emit('update:preset', option.id)"
			>
				<span
					class="accent-swatch"
					:class="{ 'accent-swatch-custom': option.id === 'custom' }"
					:style="option.swatch ? { backgroundColor: option.swatch } : undefined"
					aria-hidden="true"
				/>
				<span>{{ formatMessage(option.label) }}</span>
				<CheckIcon v-if="preset === option.id" class="accent-check" aria-hidden="true" />
			</button>
		</div>

		<div v-if="preset === 'custom'" class="accent-custom-card">
			<div class="flex flex-col gap-2">
				<label
					for="accent-color-hue"
					class="text-sm font-semibold text-contrast"
				>
					{{ formatMessage(messages.hue) }}
				</label>
				<input
					id="accent-color-hue"
					type="range"
					min="0"
					max="360"
					step="1"
					class="accent-hue-slider"
					:value="hue"
					:aria-valuetext="String(hue)"
					@input="onHueInput"
				/>
			</div>

			<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
				<label class="flex items-center gap-2 text-sm font-semibold text-contrast" for="accent-color-hex">
					<span>{{ formatMessage(messages.hex) }}</span>
					<span class="accent-hex-field">
						<span class="text-secondary" aria-hidden="true">#</span>
						<input
							id="accent-color-hex"
							v-model="hexDraft"
							type="text"
							inputmode="text"
							spellcheck="false"
							maxlength="6"
							class="accent-hex-input"
							@keydown.enter.prevent="commitHex"
							@blur="commitHex"
						/>
					</span>
				</label>

				<div class="flex items-center gap-2 text-sm text-secondary">
					<span
						class="accent-preview-dot"
						:style="{ backgroundColor: lightColor }"
						aria-hidden="true"
					/>
					<span>{{ formatMessage(messages.lightTheme) }}</span>
				</div>

				<div class="flex items-center gap-2 text-sm text-secondary">
					<span
						class="accent-preview-dot"
						:style="{ backgroundColor: darkColor }"
						aria-hidden="true"
					/>
					<span>{{ formatMessage(messages.darkTheme) }}</span>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.accent-option {
	display: inline-flex;
	align-items: center;
	gap: 0.5rem;
	padding: 0.5rem 0.875rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--color-divider);
	background-color: var(--color-button-bg);
	color: var(--color-base);
	font-size: 0.875rem;
	font-weight: 500;
	line-height: 1.25rem;
	cursor: pointer;
	transition:
		background-color 0.15s ease,
		border-color 0.15s ease,
		color 0.15s ease;

	&:hover {
		filter: brightness(1.05);
	}

	&.selected {
		border-color: var(--color-brand);
		background-color: var(--color-brand-highlight);
		color: var(--color-contrast);
	}
}

.accent-swatch {
	width: 1rem;
	height: 1rem;
	border-radius: 999px;
	flex-shrink: 0;
	border: 1px solid rgb(0 0 0 / 15%);
}

.accent-swatch-custom {
	background: conic-gradient(
		from 0deg,
		hsl(0 85% 60%),
		hsl(60 85% 55%),
		hsl(120 75% 50%),
		hsl(180 80% 50%),
		hsl(240 80% 60%),
		hsl(300 80% 60%),
		hsl(360 85% 60%)
	);
}

.accent-check {
	width: 0.875rem;
	height: 0.875rem;
	color: var(--color-brand);
	margin-left: 0.125rem;
}

.accent-custom-card {
	display: flex;
	flex-direction: column;
	gap: 1rem;
	padding: 1rem 1.25rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--color-divider);
	background-color: var(--color-raised-bg);
}

.accent-hue-slider {
	appearance: none;
	-webkit-appearance: none;
	width: 100%;
	height: 0.625rem;
	border-radius: 999px;
	outline: none;
	cursor: pointer;
	background: linear-gradient(
		to right,
		hsl(0 72% 50%),
		hsl(60 72% 50%),
		hsl(120 72% 50%),
		hsl(180 72% 50%),
		hsl(240 72% 50%),
		hsl(300 72% 50%),
		hsl(360 72% 50%)
	);

	&::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 1rem;
		height: 1rem;
		border-radius: 999px;
		border: 2px solid var(--color-brand);
		background-color: var(--color-bg);
		box-shadow: 0 0 0 2px var(--color-bg);
	}

	&::-moz-range-thumb {
		width: 1rem;
		height: 1rem;
		border-radius: 999px;
		border: 2px solid var(--color-brand);
		background-color: var(--color-bg);
		box-shadow: 0 0 0 2px var(--color-bg);
	}
}

.accent-hex-field {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
	padding: 0.25rem 0.625rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--color-divider);
	background-color: var(--color-button-bg);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-weight: 500;
}

.accent-hex-input {
	width: 4.5rem;
	border: 0;
	background: transparent;
	color: var(--color-contrast);
	font-size: 0.875rem;
	padding: 0;
	outline: none;
	box-shadow: none;
}

.accent-preview-dot {
	width: 1rem;
	height: 1rem;
	border-radius: 999px;
	border: 1px solid rgb(0 0 0 / 15%);
	flex-shrink: 0;
}
</style>
