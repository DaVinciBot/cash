<script lang="ts">
	import { Button, FileInput, matchesAccept } from '@davincibot/components';
	import { updateUsername, uploadAvatar } from '#lib/settings/index.js';
	import { userdata, type UserData } from '@davincibot/lib';
	import { onDestroy } from 'svelte';

	let user = $state<UserData>(null);
	let username = $state('');
	let savingUsername = $state<boolean>(false);
	let uploadingAvatar = $state<boolean>(false);

	const unsubscribe = userdata.subscribe((value) => {
		user = value;
		username = value?.name ?? '';
	});
	onDestroy(unsubscribe);

	// #134 — limite du bucket `avatars` (Supabased, harden_storage_buckets) : un
	// fichier plus lourd est signalé par FileInput et n'est pas envoyé.
	const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
	const AVATAR_ACCEPT = 'image/png, image/jpeg';
	let avatarFiles = $state<FileList | null>(null);
	let avatarInput = $state<HTMLInputElement | null>(null);

	async function handleAvatarChange(selected: File[]) {
		const file = selected[0];
		if (!file || !user || file.size > AVATAR_MAX_BYTES || !matchesAccept(file, AVATAR_ACCEPT)) {
			return;
		}
		uploadingAvatar = true;
		try {
			await uploadAvatar(user.id, file);
		} catch (error) {
			alert(error instanceof Error ? error.message : 'Une erreur est survenue');
		}
		uploadingAvatar = false;
		avatarFiles = null;
	}

	async function handleUsernameSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!user) {
			return;
		}
		const trimmed = username.trim();
		if (!trimmed) {
			alert('Le pseudo ne peut pas être vide');
			return;
		}
		savingUsername = true;
		try {
			await updateUsername(user.id, trimmed);
		} catch (error) {
			alert(error instanceof Error ? error.message : 'Une erreur est survenue');
		}
		savingUsername = false;
	}
</script>

<div class="grid gap-4">
	<section class="border-rule bg-blue-gray/15 rounded-2xl border p-4 sm:p-5">
		<div class="flex flex-col items-center gap-4 sm:flex-row">
			<div class="flex shrink-0 flex-col items-center gap-2">
				<button
					class="group border-rule-strong relative block size-24 cursor-pointer overflow-hidden rounded-full border"
					aria-label="Modifier la photo de profil"
					disabled={uploadingAvatar}
					onclick={() => avatarInput?.click()}
					type="button"
				>
					<img class="size-full rounded-full object-cover" alt="avatar" src={user?.avatar} />
					<span
						class="absolute inset-0 flex items-center justify-center rounded-full bg-[rgba(4,8,32,0.7)] text-sm font-semibold opacity-0 transition-opacity group-hover:opacity-100 {uploadingAvatar
							? 'opacity-100'
							: ''}"
					>
						{uploadingAvatar ? '…' : 'Modifier'}
					</span>
				</button>
				<FileInput
					id="avatar-file"
					accept={AVATAR_ACCEPT}
					disabled={uploadingAvatar}
					maxSize={AVATAR_MAX_BYTES}
					onchange={handleAvatarChange}
					bind:files={avatarFiles}
					bind:ref={avatarInput}
				/>
			</div>
			<div
				class="flex w-full min-w-0 flex-1 flex-col items-center gap-1 text-center sm:items-start sm:text-left"
			>
				<p class="text-light-blue m-0 max-w-full truncate text-lg font-semibold">{user?.name}</p>
				<p id="profile-email" class="text-dark-light-blue m-0 max-w-full truncate text-sm">
					{user?.email}
				</p>
				{#if user && user.projects.length > 0}
					<ul
						id="profile-projects"
						class="m-0 mt-2 flex list-none flex-wrap justify-center gap-2 p-0 sm:justify-start"
					>
						{#each user.projects as project (project.id)}
							<li
								class="border-rule bg-dark-blue/40 text-light-blue rounded-lg border px-2.5 py-1 text-xs font-semibold"
							>
								{project.name}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</div>
	</section>

	<section class="border-rule bg-blue-gray/15 rounded-2xl border p-4 sm:p-5">
		<p class="text-dark-light-blue m-0 mb-3 text-[0.65rem] tracking-[0.32em] uppercase">Pseudo</p>
		<form class="flex flex-col gap-3 sm:flex-row sm:items-center" onsubmit={handleUsernameSubmit}>
			<input
				id="username"
				name="username"
				class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 block w-full rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
				disabled={savingUsername}
				placeholder="DaVinciBot"
				type="text"
				bind:value={username}
			/>
			<Button
				class="shrink-0"
				disabled={savingUsername}
				size="sm"
				type="submit"
				variant="secondary"
			>
				{savingUsername ? 'Chargement…' : 'Enregistrer'}
			</Button>
		</form>
	</section>
</div>
