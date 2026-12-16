import AbstractService from '@/services/abstractService'
import {apiV2Url} from '@/helpers/fetcher'
import type {IWebhook} from '@/modelTypes/IWebhook'
import WebhookModel from '@/models/webhook'

export default class WebhookService extends AbstractService<IWebhook> {
	constructor() {
		super({
			getAll: '/projects/{projectId}/webhooks',
			create: '/projects/{projectId}/webhooks',
			update: '/projects/{projectId}/webhooks/{id}',
			delete: '/projects/{projectId}/webhooks/{id}',
		})
	}

	modelFactory(data) {
		return new WebhookModel(data)
	}

	async getAvailableEvents(): Promise<string[]> {
		const cancel = this.setLoading()

		try {
			const response = await this.http.get('/webhooks/events')
			return response.data
		} finally {
			cancel()
		}
	}

	// Enabling only exists on /api/v2.
	async enable(projectId: number, webhookId: number) {
		const cancel = this.setLoading()
		try {
			await this.http.post(apiV2Url(`projects/${projectId}/webhooks/${webhookId}/enable`))
		} finally {
			cancel()
		}
	}
}

export class UserWebhookService extends AbstractService<IWebhook> {
	constructor() {
		super({
			getAll: '/user/settings/webhooks',
			create: '/user/settings/webhooks',
			update: '/user/settings/webhooks/{id}',
			delete: '/user/settings/webhooks/{id}',
		})
	}

	modelFactory(data) {
		return new WebhookModel(data)
	}

	async getAvailableEvents(): Promise<string[]> {
		const cancel = this.setLoading()

		try {
			const response = await this.http.get('/user/settings/webhooks/events')
			return response.data
		} finally {
			cancel()
		}
	}

	async enable(webhookId: number) {
		const cancel = this.setLoading()
		try {
			await this.http.post(apiV2Url(`user/settings/webhooks/${webhookId}/enable`))
		} finally {
			cancel()
		}
	}
}
