import type {RouteLocation} from 'vue-router'
import {tasksReadByIndex} from '@/client/generated'
import {error} from '@/message'
import {taskLoadErrorAction} from '@/views/tasks/taskDetailError'

// Splits at the last dash: identifiers may contain dashes.
export function parseTaskRef(ref: string): {project: string, index: number} | null {
	const match = /^(.+)-(\d+)$/.exec(ref)
	if (!match) return null
	const index = Number(match[2])
	return index > 0 ? {project: match[1]!, index} : null
}

// Falling through renders the route's 404 component, keeping the URL as typed.
export async function resolveTaskRef(to: RouteLocation) {
	const ref = parseTaskRef(to.params.ref as string)
	if (!ref) return

	try {
		const {data} = await tasksReadByIndex({path: {project: ref.project, index: ref.index}})
		return {name: 'task.detail', params: {id: data.id}, query: to.query, hash: to.hash}
	} catch (e) {
		const result = taskLoadErrorAction(e)
		switch (result.action) {
			case 'inTrash':
				return {name: 'task.detail', params: {id: result.inTrash.id}}
			case 'report':
				error(e)
		}
	}
}
