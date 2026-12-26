import { ref, shallowRef, watch } from 'vue'

import { handleSevereError } from '@/composables/use-error.js'
import { injectInstancePage } from '@/features/instances/instance-context'
import { getWorldIdentifier } from '@/features/worlds/world-utils'
import { startJoinServer, startJoinSingleplayerWorld } from '@/platform/app-lib/worlds/commands'
import type { World } from '@/platform/app-lib/worlds/types'

function isSameWorld(world: World, other: World | undefined) {
	if (world.type === 'server' && other?.type === 'server') return world.address === other.address
	if (world.type === 'singleplayer' && other?.type === 'singleplayer') {
		return world.path === other.path
	}
	return false
}

export function useWorldLaunch() {
	const instancePage = injectInstancePage()

	const startingInstance = ref(false)
	const worldPlaying = shallowRef<World>()

	async function launch(world: World) {
		const instance = instancePage.instance.value
		if (world.type === 'singleplayer') {
			await startJoinSingleplayerWorld(instance.id, world.path)
			return
		}
		await startJoinServer(instance.id, world.address)
	}

	async function joinWorld(world: World) {
		if (instancePage.instance.value.launch_blocked) return
		console.info(`Joining world ${getWorldIdentifier(world)}`)
		startingInstance.value = true
		worldPlaying.value = world
		try {
			await launch(world)
			await instancePage.refreshPlayState()
		} catch (error) {
			handleSevereError(error, { instanceId: instancePage.instance.value.id })
			worldPlaying.value = undefined
		} finally {
			startingInstance.value = false
		}
	}

	function stop() {
		return instancePage.stop()
	}

	function isPlayingWorld(world: World) {
		return isSameWorld(world, worldPlaying.value)
	}

	watch(instancePage.playing, (playing) => {
		if (!playing) worldPlaying.value = undefined
	})

	return {
		startingInstance,
		joinWorld,
		stop,
		isPlayingWorld,
	}
}