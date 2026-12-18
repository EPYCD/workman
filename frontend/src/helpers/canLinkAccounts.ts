import type {ConfigState} from '@/stores/config'

export function canLinkAccounts(
	openidConnect: ConfigState['auth']['openidConnect'],
	info: {isLocalUser?: boolean} | null,
): boolean {
	// The server sends `providers: null` when no OpenID provider is set up; that crashed every settings page.
	return (openidConnect?.providers?.length ?? 0) > 0
		&& info?.isLocalUser === true
}
