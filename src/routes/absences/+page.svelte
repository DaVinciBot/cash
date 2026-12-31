<script lang="ts">
	import {
		Button,
		Checkbox,
		Table,
		type ParseItems,
		type TableCell,
		type TableColumn
	} from '@davincibot/components';
	import RowMenu from '#lib/components/cash/RowMenu.svelte';
	import { triggerTableRefresh } from '@davincibot/lib';
	import { getSupabaseBrowserClient } from '@davincibot/lib/supabase';
	import { enhance, type SubmitFunction } from '$app/forms';
	import {
		absenceFilters,
		hm,
		parseAbsenceRows,
		type AbsenceRow,
		ABSENCE_TABLE_DB
	} from '#lib/absenceTable.js';
	import {
		ABSENCE_ATTESTATION,
		ABSENCE_ATTESTATION_FOR_OTHERS,
		ABSENCE_OPEN_STATUSES,
		ABSENCE_STATUS_CLASSES,
		ABSENCE_STATUS_LABELS,
		ABSENCE_STATUSES,
		absenceEditErrors,
		absenceRequestErrors,
		nameFromEmail,
		PROOF_EXTENSIONS,
		proofError,
		type AbsenceRequestErrors
	} from '#lib/absences.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const userId = $derived(data.user?.id ?? '');

	let open = $state(false);
	let submitting = $state(false);
	let clientErrors = $state<AbsenceRequestErrors>({});
	let proofMessage = $state<string | null>(null);

	// `ActionData` est l'union des retours des actions ; chaque champ ne vit que
	// dans une branche, d'où les gardes `in`.
	const serverErrors = $derived<AbsenceRequestErrors>(
		form && 'errors' in form && form.errors ? form.errors : {}
	);
	const errors = $derived({ ...serverErrors, ...clientErrors });
	const failure = $derived(form && 'message' in form ? form.message : null);
	const values = $derived(form && 'values' in form ? form.values : null);
	const created = $derived(form && 'created' in form ? (form.created ?? 0) : 0);

	// --- Projet et membres concernés (cash#141, cash#142)

	let projectId = $state('');
	let selected = $state<string[]>([]);
	let memberSearch = $state('');

	const project = $derived(data.projects.find((p) => String(p.id) === projectId) ?? null);
	/** Le formulaire propose le choix des membres dès qu'on peut viser quelqu'un d'autre que soi. */
	const choosesMembers = $derived(
		data.projects.some((p) => p.members.some((member) => member.id !== userId))
	);
	const visibleMembers = $derived.by(() => {
		const query = memberSearch.trim().toLowerCase();
		const members = project?.members ?? [];
		return query
			? members.filter(
					(member) =>
						member.name.toLowerCase().includes(query) || member.email.toLowerCase().includes(query)
				)
			: members;
	});
	const forOthers = $derived(selected.some((id) => id !== userId));

	/** Ouvre le formulaire sur le premier projet, le membre lui-même coché s'il en est. */
	function openForm() {
		const first = values?.projectId
			? data.projects.find((p) => String(p.id) === values.projectId)
			: data.projects[0];
		projectId = first ? String(first.id) : '';
		selected =
			values?.requesterIds ?? (first?.members.some((m) => m.id === userId) ? [userId] : []);
		memberSearch = '';
		open = true;
	}

	/** Au changement de projet, ne garde que les membres qui en font partie. */
	function changeProject(next: string) {
		projectId = next;
		const members = new Set(
			(data.projects.find((p) => String(p.id) === next)?.members ?? []).map((m) => m.id)
		);
		const kept = selected.filter((id) => members.has(id));
		selected = kept.length > 0 ? kept : members.has(userId) ? [userId] : [];
	}

	function toggleMember(id: string, checked: boolean) {
		selected = checked ? [...new Set([...selected, id])] : selected.filter((x) => x !== id);
	}

	// --- Modification d'une demande en attente du CDP

	let editing = $state<AbsenceRow | null>(null);
	let editSubmitting = $state(false);
	let editClientErrors = $state<AbsenceRequestErrors>({});
	let editProofMessage = $state<string | null>(null);
	const editServerErrors = $derived<AbsenceRequestErrors>(
		form && 'editErrors' in form && form.editErrors ? form.editErrors : {}
	);
	const editErrors = $derived({ ...editServerErrors, ...editClientErrors });

	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full' });
	const stamp = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

	function fullName(email: string): string {
		const { firstName, lastName } = nameFromEmail(email);
		return [firstName, lastName].filter(Boolean).join(' ') || email;
	}

	const TABLE_TOPIC = 'absences';

	const columns: TableColumn[] = [
		{
			key: 'absence_date',
			label: 'Date',
			width: '12rem',
			sortable: true,
			csv: (row) => {
				const { date, startTime, endTime } = request(row[0]);
				return `${date} ${hm(startTime)}-${hm(endTime)}`;
			}
		},
		{
			key: 'project_name',
			label: 'Projet',
			width: '9rem',
			sortable: true,
			csv: (row) => request(row[1]).projectName
		},
		{ key: 'reason', label: 'Motif', csv: (row) => request(row[2]).reason },
		{
			key: 'status',
			label: 'Statut',
			width: '9rem',
			sortable: true,
			csv: (row) => ABSENCE_STATUS_LABELS[request(row[3]).status]
		},
		{ key: 'id', label: 'Actions', width: '5rem', align: 'right', csv: () => '' }
	];

	// « Mes demandes » : celles qui me concernent et celles que j'ai créées pour
	// d'autres, même pour qui peut toutes les voir.
	const filters = absenceFilters({
		statuses: ABSENCE_STATUSES,
		active: ABSENCE_OPEN_STATUSES,
		scope: 'mine'
	});

	const request = (cell: TableCell | undefined) => cell?.value as AbsenceRow;

	const parseRequests: ParseItems = async (rows) =>
		(await parseAbsenceRows(rows)).map((value) => [
			{ value, data: value.id, cell: dateCell },
			{ value, cell: projectCell },
			{ value, cell: reasonCell },
			{ value, cell: statusCell },
			{ value, cell: actionCell }
		]);

	/** Annulation : la table se recharge une fois l'action passée. */
	const cancel: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update();
			if (result.type === 'success') {
				triggerTableRefresh(TABLE_TOPIC);
			}
		};
	};

	/** Même règle que `text()` côté serveur : un champ qui porte un fichier vaut vide. */
	function field(formData: FormData, key: string) {
		const value = formData.get(key);
		return typeof value === 'string' ? value.trim() : '';
	}

	/**
	 * Envoie le justificatif choisi au dossier de l'utilisateur, et place son
	 * chemin dans le formulaire. Renvoie le chemin, `null` sans fichier, ou
	 * `false` si l'envoi a échoué (le message est alors posé par `onError`).
	 */
	async function uploadProof(
		formData: FormData,
		onError: (message: string) => void
	): Promise<string | null | false> {
		const file = formData.get('proof');
		formData.delete('proof');
		const proof = file instanceof File && file.size > 0 ? file : null;
		if (!proof) {
			return null;
		}
		const ext = PROOF_EXTENSIONS[proof.type];
		if (!userId || !ext) {
			onError("Le justificatif n'a pas pu être envoyé.");
			return false;
		}
		const path = `${userId}/${crypto.randomUUID()}.${ext}`;
		const { error } = await getSupabaseBrowserClient()
			.storage.from('absence-proofs')
			.upload(path, proof, { contentType: proof.type, upsert: false });
		if (error) {
			onError("Le justificatif n'a pas pu être envoyé. Réessaie.");
			return false;
		}
		formData.set('proof_path', path);
		return path;
	}

	/** Le fichier choisi, s'il y en a un, avec son éventuelle erreur. */
	function proofCheck(formData: FormData): string | null {
		const file = formData.get('proof');
		return file instanceof File && file.size > 0 ? proofError(file) : null;
	}

	/**
	 * Valide côté navigateur, envoie le justificatif au bucket, puis laisse partir
	 * le formulaire avec le seul chemin du fichier. Si l'action échoue, la pièce
	 * envoyée est retirée : aucune demande ne la cite, la policy le permet.
	 */
	const submit: SubmitFunction = async ({ formData, cancel }) => {
		const input = {
			projectId: field(formData, 'project_id'),
			requesterIds: formData
				.getAll('requester_id')
				.filter((value): value is string => typeof value === 'string' && value !== ''),
			date: field(formData, 'date'),
			startTime: field(formData, 'start_time'),
			endTime: field(formData, 'end_time'),
			reason: field(formData, 'reason'),
			attested: field(formData, 'attested') === 'on'
		};
		clientErrors = absenceRequestErrors(input);
		proofMessage = proofCheck(formData);

		if (Object.keys(clientErrors).length > 0 || proofMessage) {
			cancel();
			return;
		}

		submitting = true;
		const uploaded = await uploadProof(formData, (message) => (proofMessage = message));
		if (uploaded === false) {
			submitting = false;
			cancel();
			return;
		}

		return async ({ result, update }) => {
			submitting = false;
			if (result.type === 'success') {
				open = false;
				triggerTableRefresh(TABLE_TOPIC, { resetPage: true });
			} else if (uploaded) {
				void getSupabaseBrowserClient().storage.from('absence-proofs').remove([uploaded]);
			}
			await update();
		};
	};

	const submitEdit: SubmitFunction = async ({ formData, cancel }) => {
		editClientErrors = absenceEditErrors({
			date: field(formData, 'date'),
			startTime: field(formData, 'start_time'),
			endTime: field(formData, 'end_time'),
			reason: field(formData, 'reason')
		});
		editProofMessage = proofCheck(formData);
		if (Object.keys(editClientErrors).length > 0 || editProofMessage) {
			cancel();
			return;
		}

		editSubmitting = true;
		const uploaded = await uploadProof(formData, (message) => (editProofMessage = message));
		if (uploaded === false) {
			editSubmitting = false;
			cancel();
			return;
		}

		return async ({ result, update }) => {
			editSubmitting = false;
			if (result.type === 'success') {
				editing = null;
				triggerTableRefresh(TABLE_TOPIC);
			} else if (uploaded) {
				void getSupabaseBrowserClient().storage.from('absence-proofs').remove([uploaded]);
			}
			await update();
		};
	};

	function closeEdit() {
		editing = null;
		editClientErrors = {};
		editProofMessage = null;
	}
</script>

{#snippet dateCell(cell: TableCell)}
	{@const row = request(cell)}
	<div>
		<p class="first-letter:uppercase">{day.format(new Date(`${row.date}T00:00:00`))}</p>
		<p class="text-dark-light-blue/70 text-xs">{hm(row.startTime)} – {hm(row.endTime)}</p>
	</div>
{/snippet}

{#snippet projectCell(cell: TableCell)}
	{@const row = request(cell)}
	<p>{row.projectName}</p>
{/snippet}

{#snippet reasonCell(cell: TableCell)}
	{@const row = request(cell)}
	<div class="min-w-0">
		{#if row.requesterId !== userId}
			<p class="text-light-blue text-xs">Pour {fullName(row.email)}</p>
		{:else if row.createdBy}
			<p class="text-light-blue text-xs">Créée pour toi par {row.createdBy}</p>
		{/if}
		<p class="whitespace-pre-line">{row.reason}</p>
		{#if row.proofUrl}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- URL signée du bucket, hors routes de l'app -->
			<a
				class="text-light-blue mt-1 inline-block text-xs hover:underline"
				href={row.proofUrl}
				rel="noopener noreferrer"
				target="_blank">Voir le justificatif</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
		{#if (row.status === 'refused' || row.status === 'refused_cdp') && row.refusalReason}
			<p class="mt-1 rounded bg-red-500/10 px-2 py-1 text-xs text-red-300">
				Motif du refus : {row.refusalReason}
			</p>
		{/if}
		{#if row.cdpReviewedAt && row.status !== 'refused_cdp'}
			<p class="text-dark-light-blue/70 mt-1 text-xs">
				Validée par le CDP le {stamp.format(new Date(row.cdpReviewedAt))}
				{#if row.cdpReviewedBy}par {row.cdpReviewedBy}{/if}
			</p>
		{/if}
		{#if row.resolvedAt}
			<p class="text-dark-light-blue/70 mt-1 text-xs">
				{row.status === 'approved' ? 'Validée' : 'Refusée'} le {stamp.format(
					new Date(row.resolvedAt)
				)}
				{#if row.resolvedBy}par {row.resolvedBy}{/if}
			</p>
		{/if}
	</div>
{/snippet}

{#snippet statusCell(cell: TableCell)}
	{@const row = request(cell)}
	<span class="rounded-full px-2 py-0.5 text-xs ring-1 {ABSENCE_STATUS_CLASSES[row.status]}">
		{ABSENCE_STATUS_LABELS[row.status]}
	</span>
{/snippet}

{#snippet actionCell(cell: TableCell)}
	{@const row = request(cell)}
	{#if ABSENCE_OPEN_STATUSES.includes(row.status)}
		<RowMenu>
			{#snippet children(close: () => void)}
				{#if row.status === 'pending_cdp'}
					<Button
						class="w-full justify-start"
						onclick={() => {
							editing = row;
							editClientErrors = {};
							editProofMessage = null;
							close();
						}}
						size="sm"
						variant="secondary">Modifier</Button
					>
				{/if}
				<form action="?/cancel" method="POST" use:enhance={cancel}>
					<input name="id" type="hidden" value={row.id} />
					<Button class="w-full justify-start" size="sm" type="submit" variant="secondary"
						>Annuler la demande</Button
					>
				</form>
			{/snippet}
		</RowMenu>
	{/if}
{/snippet}

<svelte:head><title>Demandes d'excuse — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-4xl">
	<header class="mb-6 flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-white">Demandes d'excuse</h1>
			<p class="text-dark-light-blue mt-1 text-sm">
				Pour te faire excuser d'un cours. Un CDP du projet valide d'abord la demande ; le Secrétaire
				la transmet ensuite à l'administration puis la passe en « Validée » ou « Refusée ».
			</p>
		</div>
		{#if !open && data.projects.length > 0}
			<Button onclick={openForm} variant="primary">Nouvelle demande</Button>
		{/if}
	</header>

	{#if failure}
		<p class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
			{failure}
		</p>
	{/if}

	{#if created > 0}
		<p
			class="mb-4 rounded-xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300 ring-1 ring-emerald-500/30"
		>
			{created > 1
				? `${String(created)} demandes envoyées. Elles apparaissent ci-dessous.`
				: 'Demande envoyée. Elle apparaît ci-dessous.'}
		</p>
	{/if}

	{#if form && 'updated' in form}
		<p
			class="mb-4 rounded-xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300 ring-1 ring-emerald-500/30"
		>
			Demande modifiée.
		</p>
	{/if}

	{#if data.projects.length === 0}
		<p class="text-dark-light-blue mb-6 text-sm">
			Tu n'es rattaché à aucun projet actif : impossible de déposer une demande pour l'instant.
		</p>
	{/if}

	{#if open}
		<form
			class="border-rule bg-blue-gray/15 mb-8 space-y-4 rounded-2xl border p-4 sm:p-5"
			action="?/create"
			enctype="multipart/form-data"
			method="POST"
			novalidate
			use:enhance={submit}
		>
			<h2 class="text-lg font-semibold text-white">Nouvelle demande</h2>

			<label class="text-dark-light-blue block text-sm">
				Projet
				<select
					name="project_id"
					class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
					onchange={(e) => {
						changeProject(e.currentTarget.value);
					}}
					value={projectId}
				>
					{#each data.projects as p (p.id)}
						<option value={String(p.id)}>{p.name}</option>
					{/each}
				</select>
				{#if errors.projectId}
					<span class="mt-1 block text-xs text-red-400">{errors.projectId}</span>
				{:else if project}
					<span class="text-dark-light-blue/70 mt-1 block text-xs">
						{project.skipReview
							? 'Sur ce projet, la demande part directement chez le Secrétaire.'
							: "Un CDP du projet valide la demande avant qu'elle parte chez le Secrétaire."}
					</span>
				{/if}
			</label>

			{#if choosesMembers}
				<fieldset class="text-dark-light-blue text-sm">
					<legend>Pour</legend>
					{#if (project?.members.length ?? 0) > 8}
						<input
							class="border-rule-strong bg-dark-blue/60 placeholder:text-muted mt-1 w-full rounded-lg border p-2 text-sm text-white"
							placeholder="Rechercher un membre"
							type="search"
							bind:value={memberSearch}
						/>
					{/if}
					<div
						class="border-rule-strong bg-dark-blue/40 mt-1 max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2"
					>
						{#each visibleMembers as member (member.id)}
							<label class="flex items-center gap-2">
								<input
									class="size-4"
									checked={selected.includes(member.id)}
									onchange={(e) => {
										toggleMember(member.id, e.currentTarget.checked);
									}}
									type="checkbox"
								/>
								<span class="text-white">{member.name}</span>
								{#if member.id === userId}<span class="text-dark-light-blue/70 text-xs">(moi)</span
									>{/if}
							</label>
						{:else}
							<p class="text-dark-light-blue/70 text-xs">Aucun membre ne correspond.</p>
						{/each}
					</div>
					{#each selected as id (id)}
						<input name="requester_id" type="hidden" value={id} />
					{/each}
					<span class="text-dark-light-blue/70 mt-1 block text-xs">
						{selected.length > 1
							? `Une demande par membre, ${String(selected.length)} au total.`
							: 'Chaque membre choisi reçoit sa propre demande et la suit dans « Mes demandes ».'}
					</span>
					{#if errors.requesterIds}
						<span class="mt-1 block text-xs text-red-400">{errors.requesterIds}</span>
					{/if}
				</fieldset>
			{:else}
				<p class="text-dark-light-blue text-sm">
					Demandeur :
					<span class="text-light-blue">{fullName(data.email)}</span>
					· {data.email}
				</p>
				<input name="requester_id" type="hidden" value={userId} />
			{/if}

			<div class="grid gap-4 sm:grid-cols-3">
				<label class="text-dark-light-blue block text-sm">
					Date
					<input
						name="date"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="date"
						value={values?.date ?? ''}
					/>
					{#if errors.date}<span class="mt-1 block text-xs text-red-400">{errors.date}</span>{/if}
				</label>
				<label class="text-dark-light-blue block text-sm">
					Heure de début
					<input
						name="start_time"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="time"
						value={values?.startTime ?? ''}
					/>
					{#if errors.startTime}
						<span class="mt-1 block text-xs text-red-400">{errors.startTime}</span>
					{/if}
				</label>
				<label class="text-dark-light-blue block text-sm">
					Heure de fin
					<input
						name="end_time"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="time"
						value={values?.endTime ?? ''}
					/>
					{#if errors.endTime}
						<span class="mt-1 block text-xs text-red-400">{errors.endTime}</span>
					{/if}
				</label>
			</div>

			<label class="text-dark-light-blue block text-sm">
				Motif
				<textarea
					name="reason"
					class="border-rule-strong bg-dark-blue/60 placeholder:text-muted mt-1 w-full rounded-lg border p-2 text-sm text-white"
					placeholder="Ex. : Coupe de France de robotique, réunion d'association."
					rows="3">{values?.reason ?? ''}</textarea
				>
				{#if errors.reason}
					<span class="mt-1 block text-xs text-red-400">{errors.reason}</span>
				{/if}
			</label>

			<label class="text-dark-light-blue block text-sm">
				Pièce justificative <span class="text-dark-light-blue/70"
					>(facultatif — PDF, PNG ou JPEG, 5 Mo max)</span
				>
				<input
					name="proof"
					class="text-dark-light-blue mt-1 block w-full text-sm"
					accept="application/pdf,image/png,image/jpeg"
					type="file"
				/>
				{#if proofMessage}
					<span class="mt-1 block text-xs text-red-400">{proofMessage}</span>
				{/if}
			</label>

			<div>
				<label class="text-dark-light-blue flex items-start gap-2 text-sm">
					<Checkbox
						name="attested"
						checked={values?.attested ?? false}
						className="mt-0.5 size-4 shrink-0"
					/>
					{forOthers ? ABSENCE_ATTESTATION_FOR_OTHERS : ABSENCE_ATTESTATION}
				</label>
				{#if errors.attested}
					<span class="mt-1 block text-xs text-red-400">{errors.attested}</span>
				{/if}
			</div>

			<div class="flex items-center gap-2">
				<Button disabled={submitting} type="submit" variant="primary">
					{submitting
						? 'Envoi…'
						: selected.length > 1
							? `Envoyer les ${String(selected.length)} demandes`
							: 'Envoyer la demande'}
				</Button>
				<Button
					onclick={() => {
						open = false;
						clientErrors = {};
						proofMessage = null;
					}}
					variant="secondary">Annuler</Button
				>
			</div>
		</form>
	{/if}

	{#if editing}
		{@const editValues = form && 'editValues' in form ? form.editValues : null}
		<form
			class="border-rule bg-blue-gray/15 mb-8 space-y-4 rounded-2xl border p-4 sm:p-5"
			action="?/update"
			enctype="multipart/form-data"
			method="POST"
			novalidate
			use:enhance={submitEdit}
		>
			<h2 class="text-lg font-semibold text-white">Modifier la demande</h2>
			<p class="text-dark-light-blue text-sm">
				{editing.projectName}
				{#if editing.requesterId !== userId}· pour {fullName(editing.email)}{/if}
				· modifiable tant que le CDP ne l'a pas validée.
			</p>
			<input name="id" type="hidden" value={editing.id} />

			<div class="grid gap-4 sm:grid-cols-3">
				<label class="text-dark-light-blue block text-sm">
					Date
					<input
						name="date"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="date"
						value={editValues?.date ?? editing.date}
					/>
					{#if editErrors.date}
						<span class="mt-1 block text-xs text-red-400">{editErrors.date}</span>
					{/if}
				</label>
				<label class="text-dark-light-blue block text-sm">
					Heure de début
					<input
						name="start_time"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="time"
						value={editValues?.startTime ?? hm(editing.startTime)}
					/>
					{#if editErrors.startTime}
						<span class="mt-1 block text-xs text-red-400">{editErrors.startTime}</span>
					{/if}
				</label>
				<label class="text-dark-light-blue block text-sm">
					Heure de fin
					<input
						name="end_time"
						class="border-rule-strong bg-dark-blue/60 mt-1 w-full rounded-lg border p-2 text-white"
						type="time"
						value={editValues?.endTime ?? hm(editing.endTime)}
					/>
					{#if editErrors.endTime}
						<span class="mt-1 block text-xs text-red-400">{editErrors.endTime}</span>
					{/if}
				</label>
			</div>

			<label class="text-dark-light-blue block text-sm">
				Motif
				<textarea
					name="reason"
					class="border-rule-strong bg-dark-blue/60 placeholder:text-muted mt-1 w-full rounded-lg border p-2 text-sm text-white"
					rows="3">{editValues?.reason ?? editing.reason}</textarea
				>
				{#if editErrors.reason}
					<span class="mt-1 block text-xs text-red-400">{editErrors.reason}</span>
				{/if}
			</label>

			<label class="text-dark-light-blue block text-sm">
				{editing.proofPath ? 'Remplacer la pièce justificative' : 'Pièce justificative'}
				<span class="text-dark-light-blue/70">(facultatif — PDF, PNG ou JPEG, 5 Mo max)</span>
				<input
					name="proof"
					class="text-dark-light-blue mt-1 block w-full text-sm"
					accept="application/pdf,image/png,image/jpeg"
					type="file"
				/>
				{#if editProofMessage}
					<span class="mt-1 block text-xs text-red-400">{editProofMessage}</span>
				{/if}
			</label>

			<div class="flex items-center gap-2">
				<Button disabled={editSubmitting} type="submit" variant="primary">
					{editSubmitting ? 'Enregistrement…' : 'Enregistrer'}
				</Button>
				<Button onclick={closeEdit} variant="secondary">Annuler</Button>
			</div>
		</form>
	{/if}

	<h2 class="mb-3 text-lg font-semibold text-white">Mes demandes</h2>

	<div class="overflow-x-auto">
		<Table
			{columns}
			dbInfo={ABSENCE_TABLE_DB}
			{filters}
			pageSize={10}
			parseItems={parseRequests}
			refreshTopic={TABLE_TOPIC}
			searchable="reason"
		/>
	</div>
</section>
