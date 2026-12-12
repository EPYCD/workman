import {AuthenticatedHTTPFactory, apiV2Url} from '@/helpers/fetcher'
import {objectToCamelCase, objectToSnakeCase} from '@/helpers/case'

import UserModel from '@/models/user'
import TaskModel from '@/models/task'

import type {ITimeEntry} from '@/modelTypes/ITimeEntry'

export function parseTimeEntry(raw: Record<string, unknown>): ITimeEntry {
	const e = objectToCamelCase(raw)
	const end = e.endTime as string | null | undefined
	const user = e.user ? new UserModel(e.user) : null
	return {
		id: e.id,
		userId: user?.id ?? e.userId ?? 0,
		user,
		taskId: e.taskId ?? 0,
		projectId: e.projectId ?? 0,
		task: e.task ? new TaskModel(e.task) : null,
		startTime: new Date(e.startTime),
		// null end_time = a running timer.
		endTime: end ? new Date(end) : null,
		comment: e.comment ?? '',
		inTrash: e.inTrash ?? false,
		created: new Date(e.created),
		updated: new Date(e.updated),
		maxPermission: e.maxPermission ?? null,
	}
}

// Entries without task and project are only visible to their author.
export function isPrivateEntry(entry: Pick<ITimeEntry, 'taskId' | 'projectId'>): boolean {
	return entry.taskId === 0 && entry.projectId === 0
}

export interface TimeEntryListParams {
	filter?: string
	filterTimezone?: string
	q?: string
	page?: number
	perPage?: number
}

export interface TimeEntryListResult {
	items: ITimeEntry[]
	total: number
	page: number
	perPage: number
	totalPages: number
}

export function useTimeEntryService() {
	const http = AuthenticatedHTTPFactory()

	async function getAll(params: TimeEntryListParams = {}): Promise<TimeEntryListResult> {
		const {data} = await http.get(apiV2Url('time-entries'), {
			params: {
				filter: params.filter,
				filter_timezone: params.filterTimezone,
				q: params.q,
				page: params.page,
				per_page: params.perPage,
			},
		})
		return {
			items: (data.items ?? []).map(parseTimeEntry),
			total: data.total,
			page: data.page,
			perPage: data.per_page,
			totalPages: data.total_pages,
		}
	}

	async function create(entry: Partial<ITimeEntry>): Promise<ITimeEntry> {
		const {data} = await http.post(apiV2Url('time-entries'), objectToSnakeCase(entry))
		return parseTimeEntry(data)
	}

	async function update(entry: Partial<ITimeEntry> & {id: number}): Promise<ITimeEntry> {
		const {data} = await http.put(apiV2Url(`time-entries/${entry.id}`), objectToSnakeCase(entry))
		return parseTimeEntry(data)
	}

	async function remove(id: number): Promise<void> {
		await http.delete(apiV2Url(`time-entries/${id}`))
	}

	async function stopTimer(): Promise<ITimeEntry> {
		const {data} = await http.post(apiV2Url('time-entries/timer/stop'))
		return parseTimeEntry(data)
	}

	return {getAll, create, update, remove, stopTimer}
}
