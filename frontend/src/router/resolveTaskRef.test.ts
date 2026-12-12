import {beforeEach, describe, expect, it, vi} from 'vitest'
import type {RouteLocation} from 'vue-router'
import {ERROR_CODE_TASK_IS_IN_TRASH} from '@/client/queries/trashErrors'

const {tasksReadByIndex, error} = vi.hoisted(() => ({
	tasksReadByIndex: vi.fn(),
	error: vi.fn(),
}))
vi.mock('@/client/generated', () => ({tasksReadByIndex}))
vi.mock('@/message', () => ({error}))

import {parseTaskRef, resolveTaskRef} from './resolveTaskRef'

function to(ref: string) {
	return {params: {ref}, query: {a: '1'}, hash: '#x'} as unknown as RouteLocation
}

describe('parseTaskRef', () => {
	it('parses task refs at the last dash', () => {
		expect(parseTaskRef('PROJ-12')).toEqual({project: 'PROJ', index: 12})
		expect(parseTaskRef('42-12')).toEqual({project: '42', index: 12})
		expect(parseTaskRef('A-B-3')).toEqual({project: 'A-B', index: 3})
		expect(parseTaskRef('PROJ-0')).toBeNull()
		expect(parseTaskRef('PROJ-')).toBeNull()
		expect(parseTaskRef('-12')).toBeNull()
		expect(parseTaskRef('PROJ')).toBeNull()
	})
})

describe('resolveTaskRef', () => {
	beforeEach(() => vi.resetAllMocks())

	it('redirects to the task detail', async () => {
		tasksReadByIndex.mockResolvedValue({data: {id: 7}})
		expect(await resolveTaskRef(to('PROJ-12')))
			.toEqual({name: 'task.detail', params: {id: 7}, query: {a: '1'}, hash: '#x'})
		expect(tasksReadByIndex).toHaveBeenCalledWith({path: {project: 'PROJ', index: 12}})
	})

	it('falls through to the 404 for malformed refs without calling the api', async () => {
		expect(await resolveTaskRef(to('PROJ'))).toBeUndefined()
		expect(tasksReadByIndex).not.toHaveBeenCalled()
	})

	it('falls through to the 404 for unreadable tasks', async () => {
		tasksReadByIndex.mockRejectedValue({status: 404})
		expect(await resolveTaskRef(to('PROJ-12'))).toBeUndefined()
		expect(error).not.toHaveBeenCalled()
	})

	it('reports unexpected errors', async () => {
		const cause = {status: 500}
		tasksReadByIndex.mockRejectedValue(cause)
		expect(await resolveTaskRef(to('PROJ-12'))).toBeUndefined()
		expect(error).toHaveBeenCalledWith(cause)
	})

	it('sends trashed tasks to the detail view for its trash notice', async () => {
		tasksReadByIndex.mockRejectedValue({
			status: 404,
			code: ERROR_CODE_TASK_IS_IN_TRASH,
			details: {id: 9, project_id: 1, deleted_at: '', can_restore: true},
		})
		expect(await resolveTaskRef(to('PROJ-12'))).toEqual({name: 'task.detail', params: {id: 9}})
	})
})
