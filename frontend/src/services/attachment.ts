import AbstractService from './abstractService'
import AttachmentModel from '../models/attachment'

import type { IAttachment } from '@/modelTypes/IAttachment'

import {downloadBlob} from '@/helpers/downloadBlob'
import {toISOStringOrNull} from '@/helpers/time/toISOStringOrNull'

// A blob: url inherits our origin, so only types the browser shows inertly keep their type; anything else downloads.
const SCRIPTABLE_MIME_TYPE = 'image/svg+xml'
const RASTER_IMAGE = /^image\/(?:png|apng|jpeg|gif|webp|avif|bmp|tiff|x-icon|vnd\.microsoft\.icon|heic|heif)$/
const MEDIA = /^(?:audio|video)\/[a-z0-9.+-]+$/

function attachmentMime(blob: Blob) {
	return blob.type.split(';')[0].trim().toLowerCase()
}

export enum PREVIEW_SIZE {
	SM = 'sm',
	MD = 'md',
	LG = 'lg',
	XL = 'xl',
}

export default class AttachmentService extends AbstractService<IAttachment> {
	constructor() {
		super({
			create: '/tasks/{taskId}/attachments',
			getAll: '/tasks/{taskId}/attachments',
			delete: '/tasks/{taskId}/attachments/{id}',
		})
	}

	processModel(model: IAttachment) {
		return {
			...model,
			created: toISOStringOrNull(model.created),
		}
	}

	useCreateInterceptor() {
		return false
	}

	modelFactory(data: Partial<IAttachment>) {
		return new AttachmentModel(data)
	}

	modelCreateFactory(data) {
		// Success contains the uploaded attachments
		data.success = (data.success === null ? [] : data.success).map(a => {
			return this.modelFactory(a)
		})
		return data
	}

	async fetchBlob(model: IAttachment, size?: PREVIEW_SIZE): Promise<Blob> {
		let mainUrl = '/tasks/' + model.taskId + '/attachments/' + model.id
		if (size !== undefined) {
			mainUrl += `?preview_size=${size}`
		}

		const response = await this.http({
			url: mainUrl,
			method: 'GET',
			responseType: 'blob',
		})
		return response.data
	}

	async getBlobUrl(model: IAttachment, size?: PREVIEW_SIZE): Promise<string> {
		return attachmentUrl(await this.fetchBlob(model, size))
	}

	// For editor images: null unless the attachment really is an image, so a crafted node cannot load another type.
	async getImageBlobUrl(model: IAttachment): Promise<string | null> {
		const blob = await this.fetchBlob(model)
		const type = attachmentMime(blob)
		if (!RASTER_IMAGE.test(type) && type !== SCRIPTABLE_MIME_TYPE) {
			return null
		}
		return attachmentUrl(blob)
	}

	async download(model: IAttachment) {
		const url = await this.getBlobUrl(model)
		return downloadBlob(url, model.file.name)
	}

	/**
	 * Uploads a file to the server
	 * @param files
	 * @returns {Promise<any|never>}
	 */
	create(model: IAttachment, files: File[] | FileList) {
		const data = new FormData()
		for (let i = 0; i < files.length; i++) {
			// TODO: Validation of file size
			data.append('files', new Blob([files[i]]), files[i].name)
		}

		return this.uploadFormData(
			this.getReplacedRoute(this.paths.create, model),
			data,
		)
	}
}

function attachmentUrl(blob: Blob): Promise<string> | string {
	const mimeType = attachmentMime(blob)
	// A data: url for an svg cannot script; FileReader is absent in some webviews, fall back to a blob url there.
	if (mimeType !== SCRIPTABLE_MIME_TYPE || typeof FileReader === 'undefined') {
		const safe = RASTER_IMAGE.test(mimeType) || MEDIA.test(mimeType) || mimeType === 'application/pdf'
		return window.URL.createObjectURL(safe ? blob : new Blob([blob], {type: 'application/octet-stream'}))
	}

	return new Promise<string>(resolve => {
		const reader = new FileReader()
		reader.onload = () => resolve(reader.result as string)
		reader.onerror = () => resolve(window.URL.createObjectURL(new Blob([blob], {type: 'application/octet-stream'})))
		reader.readAsDataURL(blob)
	})
}
