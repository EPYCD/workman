import {describe, it, expect} from 'vitest'

import {canLinkAccounts} from './canLinkAccounts'

describe('canLinkAccounts', () => {
	it('is false, not a crash, when the server sends no provider list', () => {
		const openidConnect = {enabled: false, providers: null} as never
		expect(canLinkAccounts(openidConnect, {isLocalUser: true})).toBe(false)
	})

	it('is false with an empty provider list', () => {
		expect(canLinkAccounts({enabled: true, providers: []} as never, {isLocalUser: true})).toBe(false)
	})

	it('is true for a local user when a provider is set up', () => {
		const openidConnect = {enabled: true, providers: [{key: 'google'}]} as never
		expect(canLinkAccounts(openidConnect, {isLocalUser: true})).toBe(true)
		expect(canLinkAccounts(openidConnect, {isLocalUser: false})).toBe(false)
	})
})
