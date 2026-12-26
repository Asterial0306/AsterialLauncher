import type { AbstractModrinthClient } from '@modrinth/api-client'
import { useQueryClient } from '@tanstack/vue-query'
import { onScopeDispose } from 'vue'
import { type RouteLocationNormalized, useRouter } from 'vue-router'

import {
	instanceDetailQueryOptions,
	instanceLinkedProjectQueryOptions,
} from '@/features/instances/queries'

import { browseTagsQueryOptions, installedProjectIdsQueryOptions } from './queries'

export function useBrowseRoutePrefetch(_client: AbstractModrinthClient) {
	const router = useRouter()
	const queryClient = useQueryClient()

	const ensure = queryClient.ensureQueryData.bind(queryClient)

	function quietly<T>(promise: Promise<T>) {
		return promise.catch(() => undefined)
	}

	async function prefetchInstance(instanceId: string) {
		const [instance] = await Promise.all([
			instanceId ? quietly(ensure(instanceDetailQueryOptions(instanceId))) : undefined,
			quietly(ensure(installedProjectIdsQueryOptions(instanceId))),
		])
		const linkedProjectId = instance?.link?.project_id
		if (linkedProjectId) {
			await quietly(ensure(instanceLinkedProjectQueryOptions(linkedProjectId)))
		}
	}

	async function prefetch(to: RouteLocationNormalized) {
		if (!to.path.startsWith('/browse/')) return
		const instanceId =
			typeof to.query.i === 'string' ? to.query.i : Array.isArray(to.query.i) ? to.query.i[0] : ''
		await Promise.all([
			quietly(ensure(browseTagsQueryOptions())),
			prefetchInstance(instanceId ?? ''),
		])
	}

	let pendingPrefetch: Promise<void> | undefined
	const cleanups = [
		router.beforeEach((to) => {
			pendingPrefetch = prefetch(to)
		}),
		router.beforeResolve(() => pendingPrefetch),
	]

	onScopeDispose(() => cleanups.forEach((cleanup) => cleanup()))
}