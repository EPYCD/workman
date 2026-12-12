<script setup lang="ts">
import ApiTokenService from '@/services/apiToken'
import {onMounted, ref} from 'vue'
import {useRoute} from 'vue-router'
import {formatDateSince, formatDisplayDate} from '@/helpers/time/formatDate'
import XButton from '@/components/input/Button.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import Message from '@/components/misc/Message.vue'
import type {IApiToken} from '@/modelTypes/IApiToken'
import ApiTokenForm from '@/components/token/ApiTokenForm.vue'
import {tokensRotate} from '@/client/generated'
import {useCopyToClipboard} from '@/composables/useCopyToClipboard'
import {error} from '@/message'

const service = new ApiTokenService()
const tokens = ref<IApiToken[]>([])
const apiDocsUrl = window.API_URL + '/docs'
const showCreateForm = ref(false)
const createdToken = ref('')

const copy = useCopyToClipboard()
const rotation = ref<
	| {step: 'confirm' | 'pending', token: IApiToken}
	| {step: 'done', secret: string}
>()

function closeRotation() {
	if (rotation.value?.step !== 'pending') rotation.value = undefined
}

async function rotateToken() {
	if (rotation.value?.step !== 'confirm') return
	const {token} = rotation.value
	if (!token.id) return
	rotation.value = {step: 'pending', token}
	try {
		const {data} = await tokensRotate({path: {id: token.id}})
		createdToken.value = ''
		rotation.value = {step: 'done', secret: data.token ?? ''}
	} catch (e) {
		rotation.value = {step: 'confirm', token}
		error(e)
	}
}

const showDeleteModal = ref<boolean>(false)
const tokenToDelete = ref<IApiToken>()

const route = useRoute()

const initialTitle = ref('')
const initialScopes = ref('')

onMounted(async () => {
	tokens.value = await service.getAll()

	// Apply query parameters if present
	const titleParam = Array.isArray(route.query.title) ? route.query.title[0] : route.query.title
	const scopesParam = Array.isArray(route.query.scopes) ? route.query.scopes[0] : route.query.scopes

	if (titleParam) {
		initialTitle.value = titleParam
	}
	if (scopesParam) {
		initialScopes.value = scopesParam
	}
	if (titleParam || scopesParam) {
		showCreateForm.value = true
	}
})

async function deleteToken() {
	const token = tokenToDelete.value
	if (!token) {
		return
	}
	tokenToDelete.value = undefined
	showDeleteModal.value = false
	await service.delete(token)
	const index = tokens.value.findIndex(el => el.id === token.id)
	if (index !== -1) {
		tokens.value.splice(index, 1)
	}
}

function formatPermissionTitle(title: string): string {
	return title.replaceAll('_', ' ')
}

function onTokenCreated(token: IApiToken) {
	createdToken.value = token.token ?? ''
	tokens.value.push(token)
	showCreateForm.value = false
}
</script>

<template>
	<Card :title="$t('user.settings.apiTokens.title')">
		<Message
			v-if="createdToken !== ''"
			class="has-text-centered mbe-4"
		>
			<i18n-t
				keypath="user.settings.apiTokens.tokenCreatedSuccess"
				scope="global"
			>
				<template #token>
					<code>{{ createdToken }}</code>
				</template>
			</i18n-t><br>
			{{ $t('user.settings.apiTokens.tokenCreatedNotSeeAgain') }}
		</Message>

		<p>
			{{ $t('user.settings.apiTokens.general') }}
			<BaseButton :href="apiDocsUrl">
				{{ $t('user.settings.apiTokens.apiDocs') }}
			</BaseButton>
			.
		</p>

		<div
			v-if="tokens.length > 0"
			class="has-horizontal-overflow"
		>
			<table class="table">
				<thead>
					<tr>
						<th>{{ $t('misc.id') }}</th>
						<th>{{ $t('user.settings.apiTokens.attributes.title') }}</th>
						<th>{{ $t('user.settings.apiTokens.attributes.permissions') }}</th>
						<th>{{ $t('user.settings.apiTokens.attributes.expiresAt') }}</th>
						<th>{{ $t('misc.created') }}</th>
						<th class="has-text-end">
							{{ $t('misc.actions') }}
						</th>
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="tk in tokens"
						:key="tk.id"
					>
						<td>{{ tk.id }}</td>
						<td>{{ tk.title }}</td>
						<td class="is-capitalized">
							<template
								v-for="(v, p) in tk.permissions"
								:key="'permission-' + p"
							>
								<strong>{{ formatPermissionTitle(p) }}:</strong>
								{{ v.map(formatPermissionTitle).join(', ') }}
								<br>
							</template>
						</td>
						<td>
							{{ formatDisplayDate(tk.expiresAt) }}
							<p
								v-if="tk.expiresAt < new Date()"
								class="has-text-danger"
							>
								{{ $t('user.settings.apiTokens.expired', {ago: formatDateSince(tk.expiresAt)}) }}
							</p>
						</td>
						<td>{{ formatDisplayDate(tk.created) }}</td>
						<td class="has-text-end">
							<div class="is-inline-flex">
								<XButton
									variant="secondary"
									:wrap="false"
									class="mie-2"
									@click="rotation = {step: 'confirm', token: tk}"
								>
									{{ $t('user.settings.apiTokens.rotate.action') }}
								</XButton>
								<XButton
									variant="secondary"
									:wrap="false"
									@click="() => {tokenToDelete = tk; showDeleteModal = true}"
								>
									{{ $t('misc.delete') }}
								</XButton>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<ApiTokenForm
			v-if="showCreateForm"
			:loading="service.loading"
			:initial-title="initialTitle"
			:initial-scopes="initialScopes"
			@created="onTokenCreated"
			@cancel="showCreateForm = false"
		/>

		<XButton
			v-else
			icon="plus"
			class="mbe-4"
			:loading="service.loading"
			@click="() => showCreateForm = true"
		>
			{{ $t('user.settings.apiTokens.createAToken') }}
		</XButton>

		<Modal
			:enabled="!!rotation"
			@close="closeRotation"
		>
			<template #header>
				<template v-if="rotation?.step === 'done'">
					{{ $t('user.settings.apiTokens.rotate.success') }}
				</template>
				<template v-else-if="rotation">
					{{ $t('user.settings.apiTokens.rotate.confirm', {title: rotation.token.title}) }}
				</template>
			</template>
			<template #text>
				<template v-if="rotation?.step === 'done'">
					<p><code>{{ rotation.secret }}</code></p>
					<p>{{ $t('user.settings.apiTokens.tokenCreatedNotSeeAgain') }}</p>
				</template>
				<p v-else>
					{{ $t('user.settings.apiTokens.rotate.warning') }}
				</p>
			</template>
			<template #actions>
				<template v-if="rotation?.step === 'done'">
					<XButton
						variant="secondary"
						class="mie-2"
						@click="copy(rotation.secret)"
					>
						{{ $t('user.settings.apiTokens.rotate.copy') }}
					</XButton>
					<XButton @click="closeRotation">
						{{ $t('task.attributes.done') }}
					</XButton>
				</template>
				<template v-else>
					<XButton
						variant="tertiary"
						class="mie-2"
						:disabled="rotation?.step === 'pending'"
						@click="closeRotation"
					>
						{{ $t('misc.cancel') }}
					</XButton>
					<XButton
						:loading="rotation?.step === 'pending'"
						:disabled="rotation?.step === 'pending'"
						@click="rotateToken"
					>
						{{ $t('user.settings.apiTokens.rotate.action') }}
					</XButton>
				</template>
			</template>
		</Modal>

		<Modal
			:enabled="showDeleteModal"
			@close="showDeleteModal = false"
			@submit="deleteToken()"
		>
			<template #header>
				{{ $t('user.settings.apiTokens.delete.header') }}
			</template>

			<template #text>
				<p>
					{{ $t('user.settings.apiTokens.delete.text1', {token: tokenToDelete?.title}) }}<br>
					{{ $t('user.settings.apiTokens.delete.text2') }}
				</p>
			</template>
		</Modal>
	</Card>
</template>

<style lang="scss" scoped>
.preset-buttons {
	margin-block-start: var(--wm-space-4);
}
</style>
