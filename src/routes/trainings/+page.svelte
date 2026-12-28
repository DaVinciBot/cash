<script lang="ts">
	import { Button } from '@davincibot/components';
	import { resolve } from '$app/paths';
	import StateBadge from '#lib/components/cash/StateBadge.svelte';
	import CrudForm from '#lib/components/modals/CrudForm.svelte';
	import AdminHeader from '#lib/components/training/admin/AdminHeader.svelte';
	import AdminSlotSection from '#lib/components/training/admin/AdminSlotSection.svelte';
	import AdminTrainingSection from '#lib/components/training/admin/AdminTrainingSection.svelte';
	import SessionModal from '#lib/components/training/admin/SessionModal.svelte';
	import {
		buildSummaryFields,
		buildTrainingFields,
		defaultAnnouncementWeek,
		matchProfiles
	} from '#lib/helpers/trainingForms.js';
	import type { SessionPriority, sessionPayload } from '#lib/helpers/sessionForm.js';
	import {
		effectivePriorityExclusive,
		priorityGroupOptions,
		saveSlotPriorityGroups,
		slotPriorityExclusive,
		slotPriorityGroups
	} from '#lib/helpers/priorityGroups.js';
	import { categoryOptions, statusOptions } from '#lib/helpers/trainingOptions.js';
	import {
		createSlotTableItems,
		createTrainingTableItems,
		findTrainingName,
		formatSlotDate
	} from '#lib/helpers/trainingTables.js';
	import type { TableCell, TableRow } from '@davincibot/components';
	import type { StateBadge as StateBadgeData } from '@davincibot/lib';
	import type { CrudField } from '#lib/types/crud.js';
	import {
		createTraining,
		createTrainingSlot,
		getTrainingList,
		getTrainingSlots,
		triggerTableRefresh,
		updateTraining,
		updateTrainingSlot,
		type TrainingCategory,
		type TrainingListItem,
		type TrainingSlotListItem
	} from '@davincibot/lib';
	import { getSupabaseBrowserClient } from '@davincibot/lib/supabase';
	import { onMount } from 'svelte';

	function getFormString(formData: FormData, key: string): string {
		const val = formData.get(key);
		return typeof val === 'string' ? val : '';
	}

	function applyFieldErrors(fields: CrudField[], errors: Record<string, string>) {
		for (const field of fields) {
			field.error = field.id ? errors[field.id] : undefined;
		}
		return Object.keys(errors).length > 0;
	}

	let trainings: TrainingListItem[] = $state([]);
	let slots: TrainingSlotListItem[] = $state([]);
	let loading = $state<boolean>(false);
	let error: string | null = $state(null);
	let formError: string | null = $state(null);

	let showTrainingModal = $state<boolean>(false);
	let showSlotModal = $state<boolean>(false);
	let editingTraining = $state<TrainingListItem | null>(null);
	let editingSlot = $state<TrainingSlotListItem | null>(null);
	let trainingFields = $state<CrudField[]>([]);
	// Session créée dont les groupes n'ont pas pu être enregistrés : réessayer la
	// complète, au lieu d'en créer une seconde.
	let createdSlotId: number | null = null;
	let summaryFrom = '';
	let summaryTo = '';
	let summaryText = '';
	let summarySending = $state<boolean>(false);
	let summaryError: string | null = $state(null);
	let showSummaryModal = $state<boolean>(false);
	let summaryFields = $state<CrudField[]>([]);

	const defaultSummaryText = `# Formations de la semaine {emoji_dvb}
:wave: Hello {member_tag} :blue_heart: !

Voici une synthèse des formations prévues du {from} au {to} : {nb} formation{s} prévue{s}, pour s'inscrire ça se passe [**sur le site ouais ouais**](https://davincibot.fr/formation) !

:warning: Si tu ne peux plus venir, n'oublie pas de te désinscrire pour libérer la place.

:arrow_right: Si tu souhaites une formation en particulier tu peux faire une demande [**ici**](https://davincibot.fr/formation/requests)

DVBisous ! :robot:`;

	const slotRangeDays = 120;
	const trainingTableTopic = 'admin-trainings';
	const slotTableTopic = 'admin-slots';
	const trainingDbInfo = {
		schema: 'formation',
		table: 'training' as const,
		key: 'id,name,category,description,prerequisites',
		ordering: 'name:asc'
	};
	const slotDbInfo = {
		schema: 'formation',
		table: 'training_slot_expanded_view',
		key: 'id,training_id,name,description,prerequisites,category,start,duration_hours,on_site_seats,remote_seats,shared_seats,location,video_conference_link,excusable,status,trainer_id,trainer_username,trainer_avatar_url',
		ordering: 'start:desc'
	};
	let trainingIndex = new Map<number, TrainingListItem>();
	let slotIndex = new Map<number, TrainingSlotListItem>();

	// #35 — `ilike` distingue « é » de « e » : la liste des profils se charge une
	// fois, et la recherche se fait ici, accents et casse ignorés.
	let profileDirectory:
		{ id: string; username: string | null; avatar_url: string | null }[] | null = null;

	async function searchProfiles(search: string) {
		if (!profileDirectory) {
			const supabaseClient = getSupabaseBrowserClient();
			const { data, error } = await supabaseClient
				.from('profiles')
				.select('id, username, avatar_url')
				.not('username', 'is', null)
				.order('username');
			if (error) {
				return [];
			}
			profileDirectory = data;
		}

		return matchProfiles(profileDirectory, search).map(
			(profile: { id: string; username: string | null; avatar_url: string | null }) => ({
				id: profile.id,
				value: profile.id,
				text: profile.username ?? 'Membre',
				image: profile.avatar_url ?? undefined
			})
		);
	}

	async function loadData() {
		const supabaseClient = getSupabaseBrowserClient();
		loading = true;
		error = null;
		try {
			const [trainingList, slotList] = await Promise.all([
				getTrainingList(supabaseClient),
				getTrainingSlots(supabaseClient, new Date(), slotRangeDays)
			]);
			trainings = trainingList;
			slots = slotList;
		} catch {
			error = "Impossible de charger l'espace admin.";
		} finally {
			loading = false;
		}
	}

	function openTrainingModal(training: TrainingListItem | null = null) {
		formError = null;
		editingTraining = training;
		trainingFields = buildTrainingFields(training);
		showTrainingModal = true;
	}

	function openSlotModal(slot: TrainingSlotListItem | null = null) {
		editingSlot = slot;
		createdSlotId = null;
		showSlotModal = true;
	}

	/** formation#52, formation#45 — groupes prioritaires proposés et choisis. */
	async function loadPriority(): Promise<SessionPriority> {
		const supabaseClient = getSupabaseBrowserClient();
		const slotId = editingSlot?.slot_id;
		const [options, groups, exclusive] = await Promise.all([
			priorityGroupOptions(supabaseClient),
			slotId === undefined ? [] : slotPriorityGroups(supabaseClient, slotId),
			slotId === undefined ? false : slotPriorityExclusive(supabaseClient, slotId)
		]);
		return { options, groups, exclusive };
	}

	function closeTrainingModal() {
		showTrainingModal = false;
		editingTraining = null;
		trainingFields = [];
	}

	function closeSlotModal() {
		showSlotModal = false;
		editingSlot = null;
	}

	function openSummaryModal() {
		summaryError = null;
		summaryText = defaultSummaryText;
		summaryFields = buildSummaryFields({
			from: summaryFrom,
			to: summaryTo,
			text: summaryText
		});
		showSummaryModal = true;
	}

	function closeSummaryModal() {
		showSummaryModal = false;
		summaryFields = [];
	}

	async function handleTrainingSubmit(event: Event) {
		const supabaseClient = getSupabaseBrowserClient();
		event.preventDefault();
		const form = document.querySelector<HTMLFormElement>('#TrainingModal form');
		if (!form) {
			return;
		}
		const formData = new FormData(form);
		const name = getFormString(formData, 'name').trim();
		const category = getFormString(formData, 'category');
		const description = getFormString(formData, 'description').trim() || null;
		const prerequisites = getFormString(formData, 'prerequisites').trim() || null;

		formError = null;
		const trainingErrors: Record<string, string> = {};
		if (!name) {
			trainingErrors.name = 'Le nom est obligatoire.';
		}
		if (!category) {
			trainingErrors.category = 'La catégorie est obligatoire.';
		}
		if (applyFieldErrors(trainingFields, trainingErrors)) {
			return;
		}

		try {
			if (editingTraining) {
				await updateTraining(supabaseClient, editingTraining.training_id, {
					name,
					category: category as TrainingCategory,
					description,
					prerequisites
				});
			} else {
				await createTraining(supabaseClient, {
					name,
					category: category as TrainingCategory,
					description,
					prerequisites
				});
			}
			await loadData();
			triggerTableRefresh(trainingTableTopic);
			closeTrainingModal();
		} catch {
			formError = "Impossible d'enregistrer la formation.";
		}
	}

	async function saveSlot(
		payload: ReturnType<typeof sessionPayload>,
		priority: SessionPriority | null
	) {
		const supabaseClient = getSupabaseBrowserClient();
		// Typage local : `priority_exclusive` arrive avec DaVinciBot/Supabased#37.
		// Groupes illisibles : la session garde son réglage.
		const values = priority
			? {
					...payload,
					priority_exclusive: effectivePriorityExclusive(priority.exclusive, priority.groups)
				}
			: payload;
		let slotId = editingSlot?.slot_id ?? createdSlotId;
		if (slotId === null) {
			const created = (await createTrainingSlot(supabaseClient, values)) as { id: number };
			slotId = created.id;
			createdSlotId = slotId;
		} else {
			await updateTrainingSlot(supabaseClient, slotId, values);
		}
		if (priority) {
			await saveSlotPriorityGroups(
				supabaseClient,
				slotId,
				priority.groups,
				new Set(priority.options.map((option) => option.value))
			);
		}
		closeSlotModal();
		await loadData();
		triggerTableRefresh(slotTableTopic);
	}

	function parseTrainingItems(data: unknown[]) {
		const { index, rows } = createTrainingTableItems(
			data as Parameters<typeof createTrainingTableItems>[0],
			badgeCell
		);
		trainingIndex = index;
		return rows;
	}

	function parseSlotItems(data: unknown[]) {
		const { index, rows } = createSlotTableItems(
			data as Parameters<typeof createSlotTableItems>[0],
			badgeCell
		);
		slotIndex = index;
		return rows;
	}

	async function sendDiscordSummary(config?: {
		from?: string;
		to?: string;
		text?: string;
		mode?: 'test' | 'live';
	}) {
		summaryError = null;
		const from = config?.from ?? summaryFrom;
		const to = config?.to ?? summaryTo;
		const text = config?.text ?? summaryText;
		const mode = config?.mode ?? 'live';
		if (!from || !to) {
			summaryError = 'Sélectionnez une date de début et une date de fin.';
			return false;
		}
		if (from > to) {
			summaryError = 'La date de début doit être avant la date de fin.';
			return false;
		}
		summarySending = true;
		try {
			const supabaseClient = getSupabaseBrowserClient();
			const cleanText = text.trim();
			const { error: invokeError } = await supabaseClient.functions.invoke('discord-summary', {
				body: {
					from,
					to,
					mode,
					...(cleanText ? { text: cleanText } : {})
				}
			});
			if (invokeError) {
				summaryError =
					"Impossible de déclencher le webhook. Assurez-vous qu'il y a des formations prévues dans la période sélectionnée et réessayez.";
				return false;
			}
			return true;
		} catch {
			summaryError =
				mode === 'test'
					? "Impossible d'envoyer le test webhook."
					: 'Impossible de déclencher le webhook.';
			return false;
		} finally {
			summarySending = false;
		}
	}

	async function handleSummarySubmit(event: Event) {
		event.preventDefault();
		if (summarySending) {
			return;
		}
		const form = document.querySelector<HTMLFormElement>('#SummaryModal form');
		if (!form) {
			return;
		}
		const formData = new FormData(form);
		const from = getFormString(formData, 'summary_from');
		const to = getFormString(formData, 'summary_to');
		const text = getFormString(formData, 'summary_text').trim();
		summaryFrom = from;
		summaryTo = to;
		summaryText = text;

		const testSent = await sendDiscordSummary({
			from,
			to,
			text,
			mode: 'test'
		});
		if (!testSent) {
			return;
		}
		const storiesTestSent = await sendDiscordStories(from, to, 'test');
		if (!storiesTestSent) {
			return;
		}

		const shouldSendLive = window.confirm(
			'Synthèse et stories envoyées sans ping sur le webhook de test. Les envoyer maintenant sur les webhooks réels ?'
		);
		if (!shouldSendLive) {
			closeSummaryModal();
			return;
		}

		const liveSent = await sendDiscordSummary({ from, to, text, mode: 'live' });
		if (!liveSent) {
			return;
		}
		// La synthèse est partie : on ferme la modale avant les stories, pour qu'un
		// échec de ces dernières ne pousse pas à renvoyer la synthèse. L'erreur
		// éventuelle s'affiche dans la section.
		closeSummaryModal();
		await sendDiscordStories(from, to, 'live');
	}

	// Même logique que la synthèse : le test part sur le webhook de test sans ping,
	// l'envoi réel sur le salon des stories avec la mention du rôle.
	async function sendDiscordStories(from: string, to: string, mode: 'test' | 'live') {
		const failure =
			mode === 'test'
				? "Le test des stories a échoué : rien n'a été envoyé sur les webhooks réels."
				: "La synthèse a été envoyée, mais l'envoi des stories a échoué.";
		summarySending = true;
		try {
			const supabaseClient = getSupabaseBrowserClient();
			const { error: invokeError } = await supabaseClient.functions.invoke('training-story', {
				body: { from, to, mode }
			});
			if (invokeError) {
				summaryError = failure;
				return false;
			}
			return true;
		} catch {
			summaryError = failure;
			return false;
		} finally {
			summarySending = false;
		}
	}

	function onTrainingRowClick(row: TableRow) {
		const id = Number(row[0]?.data);
		const training =
			trainingIndex.get(id) ?? trainings.find((item) => item.training_id === id) ?? null;
		if (training) {
			openTrainingModal(training);
		}
	}

	function onSlotRowClick(row: TableRow) {
		const id = Number(row[0]?.data);
		const slot = slotIndex.get(id) ?? slots.find((item) => item.slot_id === id) ?? null;
		if (slot) {
			openSlotModal(slot);
		}
	}

	const trainingFilters = [
		{
			category: 'Catégorie',
			value: 'category',
			options: categoryOptions.map((opt) => ({ value: opt.value, name: opt.text }))
		}
	];

	const slotFilters = [
		{
			category: 'Statut',
			value: 'status',
			options: statusOptions.map((opt) => ({ value: opt.value, name: opt.text }))
		}
	];

	const upcomingSlots = $derived(slots.filter((slot) => new Date(slot.start) >= new Date()));
	const draftSlots = $derived(slots.filter((slot) => slot.status === 'draft'));

	onMount(() => {
		// #39 — par défaut, l'annonce couvre une semaine de cours, du lundi au vendredi.
		const week = defaultAnnouncementWeek(new Date());
		if (!summaryFrom) {
			summaryFrom = week.from;
		}
		if (!summaryTo) {
			summaryTo = week.to;
		}
		if (!summaryText) {
			summaryText = defaultSummaryText;
		}
		void loadData();
	});
</script>

{#snippet badgeCell(cell: TableCell)}
	<StateBadge badge={cell.value as StateBadgeData} />
{/snippet}

<svelte:head><title>Formations — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-6xl">
	<AdminHeader
		calendarHref="/formation"
		draftCount={draftSlots.length}
		onAddSlot={() => {
			openSlotModal();
		}}
		onAddTraining={() => {
			openTrainingModal();
		}}
		{slotRangeDays}
		statsHref={resolve('/trainings/stats')}
		trainingsCount={trainings.length}
		upcomingCount={upcomingSlots.length}
	/>

	<!-- La synthèse part d'abord sur le webhook de test, et n'atteint le salon
	     réel qu'après confirmation : un ping de masse ne se rattrape pas. -->
	<div class="border-rule bg-blue-gray/15 mb-8 rounded-2xl border p-4 sm:p-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h2 class="text-light-blue text-sm font-semibold">Synthèse Discord</h2>
				<p class="text-dark-light-blue/70 mt-1 text-xs">
					Les formations d'une période, annoncées sur le serveur. Un envoi de test précède toujours
					l'envoi réel, pour la synthèse comme pour les stories Instagram.
				</p>
			</div>
			<Button disabled={summarySending} onclick={openSummaryModal} size="md" variant="primary"
				>{summarySending ? 'Envoi…' : 'Configurer et envoyer'}</Button
			>
		</div>
		{#if summaryError}
			<p
				class="mt-3 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30"
			>
				{summaryError}
			</p>
		{/if}
	</div>

	{#if loading}
		<p
			class="border-rule text-dark-light-blue/70 rounded-xl border border-dashed px-4 py-12 text-center"
		>
			Chargement des formations…
		</p>
	{:else if error}
		<div class="rounded-xl bg-red-500/15 px-4 py-3 ring-1 ring-red-500/30">
			<p class="text-sm text-red-300">{error}</p>
			<Button class="mt-3" onclick={loadData} size="sm" variant="secondary">Réessayer</Button>
		</div>
	{:else}
		<AdminSlotSection
			onAddSlot={() => {
				openSlotModal();
			}}
			onEditSlot={(slot: TrainingSlotListItem) => {
				openSlotModal(slot);
			}}
			{onSlotRowClick}
			{parseSlotItems}
			{slotDbInfo}
			{slotFilters}
			{slotTableTopic}
		/>
		<AdminTrainingSection
			onAddTraining={() => {
				openTrainingModal();
			}}
			{onTrainingRowClick}
			{parseTrainingItems}
			{trainingDbInfo}
			{trainingFilters}
			{trainingTableTopic}
		/>
	{/if}
</section>

{#if showSlotModal}
	<SessionModal
		slot={editingSlot}
		{loadPriority}
		onClose={closeSlotModal}
		onSave={saveSlot}
		{searchProfiles}
		{trainings}
	/>
{/if}

{#if showTrainingModal}
	<CrudForm
		id="TrainingModal"
		action={editingTraining ? 'Modifier' : 'Ajouter'}
		error={formError}
		fields={trainingFields}
		onClose={closeTrainingModal}
		onSubmit={handleTrainingSubmit}
		type="formation"
		type_accord="une"
	/>
{/if}

{#if showSummaryModal}
	<CrudForm
		id="SummaryModal"
		action="Envoyer"
		fields={summaryFields}
		onClose={closeSummaryModal}
		onSubmit={handleSummarySubmit}
		submitLoadingLabel="Envoi..."
		submitting={summarySending}
		title="Envoyer la synthèse Discord"
		type="synthese"
		type_accord="une"
	/>
{/if}
