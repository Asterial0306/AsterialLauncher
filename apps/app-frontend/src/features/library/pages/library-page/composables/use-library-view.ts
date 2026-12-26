import { formatLoader, type SortMode, useVIntl } from '@modrinth/ui'
import { useQuery } from '@tanstack/vue-query'
import { useSessionStorage, useStorage } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

import { instanceGroupListQueryOptions } from '@/features/instances/groups/queries'
import { useHiddenInstances } from '@/features/library/hidden-instances/use-hidden-instances'
import type { LibraryInstance } from '@/features/library/library-instance'
import { libraryInstanceTypeMessages } from '@/features/library/messages'
import type { GameInstance } from '@/helpers/types'
import { FAVORITES_GROUP_ID } from '@/platform/app-lib/instance-groups/types'

import {
	getLibraryInstanceType,
	getOrderedLibraryGroupIds,
	groupLibraryInstances,
	matchesLibraryFilters,
} from '../group-library-instances'
import {
	emptyLibraryFilters,
	getDefaultSortDirection,
	type LibraryDisplayState,
	type LibraryFilters,
	type LibraryGroupBy,
	libraryGroupOptions,
	type LibrarySort,
	librarySortKinds,
	librarySortOptions,
	UNGROUPED_GROUP_ID,
} from '../types'

export function useLibraryView({
	instances,
}: {
	instances: MaybeRefOrGetter<GameInstance[]>
}) {
	const { formatMessage } = useVIntl()
	const { hiddenIds } = useHiddenInstances()

	const installedInstances = computed(() => toValue(instances))
	const search = useSessionStorage('library-search', '')

	const storedFilters = useStorage<LibraryFilters>(
		'Instances-grid-filters',
		emptyLibraryFilters(),
		localStorage,
		{ mergeDefaults: true },
	)
	const filters = computed<LibraryFilters>({
		get: () => storedFilters.value,
		set: (value) => {
			storedFilters.value = value
		},
	})

	const displayState = useStorage<LibraryDisplayState>(
		'Instances-grid-display-state',
		{
			group: 'Group',
			sortBy: 'Last played',
			collapsedGroups: [],
			ungroupedGroupPosition: Number.MAX_SAFE_INTEGER,
		},
		localStorage,
		{ mergeDefaults: true },
	)

	if (!librarySortOptions.includes(displayState.value.sortBy)) {
		displayState.value.sortBy = 'Last played'
	}
	if (!libraryGroupOptions.includes(displayState.value.group)) {
		displayState.value.group = 'Group'
	}

	const sortOptions = computed<readonly LibrarySort[]>(() => librarySortOptions)
	const groupOptions = computed<readonly LibraryGroupBy[]>(() => libraryGroupOptions)

	const sortMode = computed<SortMode<LibrarySort>>({
		get: () => ({
			field: displayState.value.sortBy,
			direction:
				displayState.value.sortDirection ??
				getDefaultSortDirection(librarySortKinds[displayState.value.sortBy]),
		}),
		set: ({ field, direction }) => {
			displayState.value.sortBy = field
			displayState.value.sortDirection = direction
		},
	})

	const isSearching = computed(() => search.value.length > 0)
	const hasActiveFilters = computed(() =>
		Object.values(filters.value).some((selectedValues) => selectedValues.length > 0),
	)
	const collapsedSectionKeys = computed(() => new Set(displayState.value.collapsedGroups))
	const getSectionKey = (sectionId: string) => `${displayState.value.group}:${sectionId}`

	const isSectionCollapsed = (sectionId: string) =>
		!isSearching.value && collapsedSectionKeys.value.has(getSectionKey(sectionId))

	const setSectionCollapsed = (sectionId: string, collapsed: boolean) => {
		if (isSearching.value) return

		const sectionKey = getSectionKey(sectionId)
		const collapsedSections = new Set(displayState.value.collapsedGroups)
		if (collapsed) {
			collapsedSections.add(sectionKey)
		} else {
			collapsedSections.delete(sectionKey)
		}
		displayState.value.collapsedGroups = [...collapsedSections]
	}

	const groupsQuery = useQuery(instanceGroupListQueryOptions())
	const groups = computed(() => groupsQuery.data.value ?? [])
	const groupsLoaded = computed(() => !groupsQuery.isPending.value)
	const orderedGroupIds = computed(() =>
		getOrderedLibraryGroupIds(groups.value, displayState.value.ungroupedGroupPosition),
	)
	const groupOrder = computed(
		() => new Map(orderedGroupIds.value.map((groupId, index) => [groupId, index])),
	)

	const libraryInstances = computed<LibraryInstance[]>(() =>
		installedInstances.value
			.filter((instance) => !instance.launch_blocked)
			.filter((instance) => !hiddenIds.value.has(instance.id)),
	)

	const instanceGroups = computed(() =>
		groupLibraryInstances({
			instances: libraryInstances.value.filter((instance) =>
				matchesLibraryFilters(
					instance,
					filters.value,
					getLibraryInstanceType(instance),
				),
			),
			search: search.value,
			sort: sortMode.value,
			groupBy: displayState.value.group,
			groups: groups.value,
			groupOrder: groupOrder.value,
			getInstanceType: getLibraryInstanceType,
			formatLoaderName: (loader) => formatLoader(formatMessage, loader),
			formatInstanceType: (instanceType) =>
				formatMessage(libraryInstanceTypeMessages[instanceType]),
		}),
	)

	const visibleInstanceGroups = computed(() =>
		instanceGroups.value.filter((instanceGroup) =>
			instanceGroup.id === FAVORITES_GROUP_ID
				? instanceGroup.instances.length > 0
				: instanceGroup.instances.length > 0 ||
					(!isSearching.value &&
						!hasActiveFilters.value &&
						instanceGroup.id !== UNGROUPED_GROUP_ID),
		),
	)

	return {
		instances: installedInstances,
		libraryInstances,
		search,
		isSearching,
		filters,
		displayState,
		sortMode,
		sortOptions,
		groupOptions,
		groups,
		groupsLoaded,
		orderedGroupIds,
		instanceGroups,
		visibleInstanceGroups,
		isSectionCollapsed,
		setSectionCollapsed,
		getInstanceType: (instance: LibraryInstance) => getLibraryInstanceType(instance),
	}
}