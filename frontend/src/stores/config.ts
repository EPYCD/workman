import {computed, reactive, toRefs} from 'vue'
import {acceptHMRUpdate, defineStore} from 'pinia'
import {parseURL} from 'ufo'

import {HTTPFactory} from '@/helpers/fetcher'
import {objectToCamelCase} from '@/helpers/case'

import type {IProvider} from '@/types/IProvider'
import type {MIGRATORS} from '@/views/migrate/migrators'
import type {ProFeature} from '@/constants/proFeatures'
import {InvalidApiUrlProvidedError} from '@/helpers/checkAndSetApiUrl'

export interface LegalLink {
	text: string,
	url: string,
}

// APIs from before legal.links only send the deprecated urls.
function legalLinks(legal: Partial<ConfigState['legal']>): LegalLink[] {
	const links = legal.links ?? [
		{text: 'Imprint', url: legal.imprintUrl ?? ''},
		{text: 'Privacy Policy', url: legal.privacyPolicyUrl ?? ''},
	]
	return links
		.map(link => ({
			text: link.text ?? '',
			url: navigableUrl(link.url),
		}))
		.filter(link => link.text !== '' && link.url !== '')
}

export interface ConfigState {
	version: string,
	frontendUrl: string,
	marshalUrl: string,
	motd: string,
	linkSharingEnabled: boolean,
	maxFileSize: string,
	maxItemsPerPage: number,
	availableMigrators: Array<keyof typeof MIGRATORS>,
	taskAttachmentsEnabled: boolean,
	totpEnabled: boolean,
	enabledBackgroundProviders: Array<'unsplash' | 'upload'>,
	legal: {
		imprintUrl: string,
		privacyPolicyUrl: string,
		links: LegalLink[],
	},
	caldavEnabled: boolean,
	userDeletionEnabled: boolean,
	taskCommentsEnabled: boolean,
	demoModeEnabled: boolean,
	webhooksEnabled: boolean,
	auth: {
		local: {
			enabled: boolean,
			registrationEnabled: boolean,
		},
		ldap: {
			enabled: boolean,
		},
		openidConnect: {
			enabled: boolean,
			redirectUrl: string,
			providers: IProvider[],
		},
	},
	publicTeamsEnabled: boolean,
	allowIconChanges: boolean,
	enabledProFeatures: string[],
	concurrentWrites: boolean,
}

// These reach window.location.href (redirectToProvider) and :href, where a javascript: value
// would run on our own origin.
const NAVIGABLE_URL_SCHEMES = [
	'http:',
	'https:',
]

export function navigableUrl(url: string | undefined): string {
	if (!url) {
		return ''
	}
	try {
		return NAVIGABLE_URL_SCHEMES.includes(new URL(url, window.location.origin).protocol) ? url : ''
	} catch {
		return ''
	}
}

export const useConfigStore = defineStore('config', () => {
	const state: ConfigState = reactive({
		// These are the api defaults.
		version: '',
		frontendUrl: '',
		marshalUrl: '',
		motd: '',
		linkSharingEnabled: true,
		maxFileSize: '20MB',
		maxItemsPerPage: 50,
		availableMigrators: [],
		taskAttachmentsEnabled: true,
		totpEnabled: true,
		enabledBackgroundProviders: [],
		legal: {
			imprintUrl: '',
			privacyPolicyUrl: '',
			links: [],
		},
		caldavEnabled: false,
		userDeletionEnabled: true,
		taskCommentsEnabled: true,
		demoModeEnabled: false,
		webhooksEnabled: false,
		auth: {
			local: {
				enabled: true,
				registrationEnabled: true,
			},
			ldap: {
				enabled: false,
			},
			openidConnect: {
				enabled: false,
				redirectUrl: '',
				providers: [],
			},
		},
		publicTeamsEnabled: false,
		allowIconChanges: true,
		enabledProFeatures: [],
		concurrentWrites: false,
	})

	const migratorsEnabled = computed(() => state.availableMigrators?.length > 0)
	const apiBase = computed(() => {
		const {host, protocol, pathname} = parseURL(window.API_URL)

		// Strip the /api/v1 suffix (and optional trailing slash) to get the deployment base.
		const basePath = pathname
			.replace(/\/api\/v1\/?$/, '')
			.replace(/\/+$/, '')
		return `${protocol}//${host}${basePath}`
	})

	function setConfig(config: ConfigState) {
		Object.assign(state, config)
	}

	function isProFeatureEnabled(name: ProFeature): boolean {
		return state.enabledProFeatures?.includes(name) ?? false
	}

	async function update(): Promise<boolean> {
		const HTTP = HTTPFactory()
		const {data: config} = await HTTP.get('info')

		if (typeof config.version === 'undefined') {
			throw new InvalidApiUrlProvidedError()
		}

		const camelConfig = objectToCamelCase(config) as ConfigState
		if (camelConfig.legal) {
			camelConfig.legal.imprintUrl = navigableUrl(camelConfig.legal.imprintUrl)
			camelConfig.legal.privacyPolicyUrl = navigableUrl(camelConfig.legal.privacyPolicyUrl)
			camelConfig.legal.links = legalLinks(camelConfig.legal)
		}
		// The server sends `providers: null` when no OpenID provider is set up. Every reader expects a list.
		if (camelConfig.auth?.openidConnect && !Array.isArray(camelConfig.auth.openidConnect.providers)) {
			camelConfig.auth.openidConnect.providers = []
		}
		camelConfig.auth?.openidConnect?.providers?.forEach(provider => {
			provider.authUrl = navigableUrl(provider.authUrl)
			provider.logoutUrl = navigableUrl(provider.logoutUrl)
		})
		setConfig(camelConfig)
		return !!config
	}

	return {
		...toRefs(state),

		migratorsEnabled,
		apiBase,
		setConfig,
		isProFeatureEnabled,
		update,
	}

})

// support hot reloading
if (import.meta.hot) {
	import.meta.hot.accept(acceptHMRUpdate(useConfigStore, import.meta.hot))
}
