import type { Ref } from 'vue'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { useBrowseBreadcrumbs } from './use-browse-breadcrumbs'
import { useInstanceBrowseTarget } from './use-instance-browse-target'

export type AppBrowseTargets = ReturnType<typeof useAppBrowseTargets>

export function useAppBrowseTargets() {
	const route = useRoute()

	const active = computed(() => route.path.startsWith('/browse/'))
	const projectType = ref(String(route.params.projectType ?? ''))

	const instanceTarget = useInstanceBrowseTarget({ projectType })

	useBrowseBreadcrumbs({
		instance: instanceTarget.instance,
	})

	watch(
		() => route.params.projectType,
		(next) => {
			if (!active.value) return
			const type = String(next ?? '')
			if (!type) return
			projectType.value = type
		},
	)

	const providedFilters = computed(() => instanceTarget.providedFiltersFor(projectType.value))

	const target = computed(() => instanceTarget.target.value)

	async function ready() {
		await instanceTarget.ready()
	}

	return {
		active,
		projectType,
		instanceTarget,
		providedFilters,
		providedFiltersFor: instanceTarget.providedFiltersFor,
		target,
		ready,
	}
}

export type AppBrowseTargetsRef = Ref<AppBrowseTargets>