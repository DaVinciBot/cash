<script lang="ts">
	import {
		Button,
		Table,
		type ParseItems,
		type TableCell,
		type TableColumn
	} from '@davincibot/components';
	import RowMenu from '#lib/components/cash/RowMenu.svelte';
	import { triggerTableRefresh } from '@davincibot/lib';
	import { enhance, type SubmitFunction } from '$app/forms';
	import {
		ABSENCE_STATUS_CLASSES,
		ABSENCE_STATUS_LABELS,
		ABSENCE_STATUSES,
		nameFromEmail
	} from '#lib/absences.js';
	import {
		absenceFilters,
		ABSENCE_TABLE_DB,
		hm,
		parseAbsenceRows,
		type AbsenceRow
	} from '#lib/absenceTable.js';
	import { REFUSAL_REASON_MIN_LENGTH, refusalReasonError } from '#lib/types/domain.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const TABLE_TOPIC = 'absences-validate';

	// Demande visée par le panneau de motif ; `null` = panneau fermé.
	let refusing = $state<AbsenceRow | null>(null);
	let reason = $state('');
	const reasonError = $derived(reason.length > 0 ? refusalReasonError(reason) : null);

	const failure = $derived(form && 'message' in form ? form.message : null);
	const outcome = $derived.by(() => {
		if (!form || !('decided' in form) || !form.decided) {
			return null;
		}
		return form.decided === 'pending'
			? 'Demande validée : elle part chez le Secrétaire.'
			: 'Demande refusée. Le membre verra le motif.';
	});

	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
	const stamp = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

	function fullName(email: string): string {
		const { firstName, lastName } = nameFromEmail(email);
		return [firstName, lastName].filter(Boolean).join(' ');
	}

	const request = (cell: TableCell | undefined) => cell?.value as AbsenceRow;

	const columns: TableColumn[] = [
		{
			key: 'requester_email',
			label: 'Membre',
			width: '13rem',
			sortable: true,
			csv: (row) => request(row[0]).email
		},
		{
			key: 'absence_date',
			label: 'Date',
			width: '9rem',
			sortable: true,
			csv: (row) => {
				const { date, startTime, endTime } = request(row[1]);
				return `${date} ${hm(startTime)}-${hm(endTime)}`;
			}
		},
		{
			key: 'project_name',
			label: 'Projet',
			width: '9rem',
			sortable: true,
			csv: (row) => request(row[2]).projectName
		},
		{ key: 'reason', label: 'Motif', csv: (row) => request(row[3]).reason },
		{
			key: 'status',
			label: 'Statut',
			width: '9rem',
			sortable: true,
			csv: (row) => ABSENCE_STATUS_LABELS[request(row[4]).status]
		},
		{ key: 'id', label: 'Actions', width: '5rem', align: 'right', csv: () => '' }
	];

	// Les demandes des projets dont je suis CDP, ouvertes sur celles qui
	// m'attendent ; la suite du circuit reste consultable.
	const filters = $derived(
		absenceFilters({
			statuses: ABSENCE_STATUSES,
			active: ['pending_cdp'],
			projects: data.projects,
			scope: 'cdp_reviewer'
		})
	);

	const parseRequests: ParseItems = async (rows) =>
		(await parseAbsenceRows(rows)).map((value) => [
			{ value, data: value.id, cell: memberCell },
			{ value, cell: dateCell },
			{ value, cell: projectCell },
			{ value, cell: reasonCell },
			{ value, cell: statusCell },
			{ value, cell: actionCell }
		]);

	function closeRefusal() {
		refusing = null;
		reason = '';
	}

	const decide: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update();
			if (result.type === 'success') {
				triggerTableRefresh(TABLE_TOPIC);
			}
		};
	};

	const refuse: SubmitFunction = () => {
		return async ({ result, update }) => {
			closeRefusal();
			await update();
			if (result.type === 'success') {
				triggerTableRefresh(TABLE_TOPIC);
			}
		};
	};
</script>

{#snippet memberCell(cell: TableCell)}
	{@const row = request(cell)}
	<div class="min-w-0">
		<p class="font-medium">{fullName(row.email) || row.email}</p>
		<p class="text-dark-light-blue/70 truncate text-xs">{row.email}</p>
	</div>
{/snippet}

{#snippet dateCell(cell: TableCell)}
	{@const row = request(cell)}
	<div>
		<p>{day.format(new Date(`${row.date}T00:00:00`))}</p>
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
		{#if row.createdBy}
			<p class="text-light-blue text-xs">Créée par {row.createdBy}</p>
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
		{#if row.status === 'refused_cdp' && row.refusalReason}
			<p class="mt-1 rounded bg-red-500/10 px-2 py-1 text-xs text-red-300">
				Motif du refus : {row.refusalReason}
			</p>
		{/if}
		<p class="text-dark-light-blue/70 mt-1 text-xs">
			Demandée le {stamp.format(new Date(row.createdAt))}
			{#if row.cdpReviewedAt}
				· traitée le {stamp.format(new Date(row.cdpReviewedAt))}
				{#if row.cdpReviewedBy}par {row.cdpReviewedBy}{/if}
			{/if}
		</p>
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
	{#if row.status === 'pending_cdp'}
		<RowMenu>
			{#snippet children(close: () => void)}
				<form action="?/approve" method="POST" use:enhance={decide}>
					<input name="id" type="hidden" value={row.id} />
					<Button class="w-full justify-start" size="sm" type="submit" variant="primary"
						>Valider</Button
					>
				</form>
				<Button
					class="w-full justify-start"
					onclick={() => {
						refusing = row;
						reason = '';
						close();
					}}
					size="sm"
					variant="danger">Refuser</Button
				>
			{/snippet}
		</RowMenu>
	{/if}
{/snippet}

<svelte:head><title>Excuses à valider — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-6xl">
	<header class="mb-6">
		<h1 class="text-2xl font-bold text-white">Excuses à valider</h1>
		<p class="text-dark-light-blue mt-1 text-sm">
			Les demandes d'excuse des membres de tes projets. Valide celles qui sont bien liées à
			l'activité du projet : elles partent chez le Secrétaire, qui les traite. Un refus est
			accompagné d'un motif, lu par le membre.
		</p>
	</header>

	{#if failure}
		<p class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
			{failure}
		</p>
	{/if}

	{#if outcome}
		<p
			class="mb-4 rounded-xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300 ring-1 ring-emerald-500/30"
		>
			{outcome}
		</p>
	{/if}

	{#if refusing}
		<form
			class="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4"
			action="?/refuse"
			method="POST"
			use:enhance={refuse}
		>
			<input name="id" type="hidden" value={refusing.id} />
			<label class="text-dark-light-blue block text-sm" for="refusal-reason">
				Motif du refus de {fullName(refusing.email) || refusing.email}, le
				{day.format(new Date(`${refusing.date}T00:00:00`))} — il sera lu par le membre
			</label>
			<textarea
				id="refusal-reason"
				name="reason"
				class="border-rule-strong bg-dark-blue/60 placeholder:text-muted mt-1 w-full rounded-lg border p-2 text-sm text-white"
				placeholder="Ex. : absence sans lien avec le projet."
				rows="3"
				bind:value={reason}></textarea>
			{#if reasonError}
				<p class="mt-1 text-xs text-red-400">{reasonError}</p>
			{:else}
				<p class="text-dark-light-blue/70 mt-1 text-xs">
					{REFUSAL_REASON_MIN_LENGTH} caractères minimum.
				</p>
			{/if}
			<div class="mt-3 flex items-center gap-2">
				<Button
					disabled={reason.trim().length < REFUSAL_REASON_MIN_LENGTH}
					size="sm"
					type="submit"
					variant="danger">Confirmer le refus</Button
				>
				<Button onclick={closeRefusal} size="sm" variant="secondary">Annuler</Button>
			</div>
		</form>
	{/if}

	<div class="overflow-x-auto">
		<Table
			{columns}
			dbInfo={ABSENCE_TABLE_DB}
			{filters}
			pageSize={10}
			parseItems={parseRequests}
			refreshTopic={TABLE_TOPIC}
			searchable="requester_email"
		/>
	</div>
</section>
