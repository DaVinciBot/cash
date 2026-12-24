<script lang="ts">
	import { Button } from '@davincibot/components';
	import { resolve } from '$app/paths';
	import StateBadge from '#lib/components/cash/StateBadge.svelte';
	import CrudForm from '#lib/components/modals/CrudForm.svelte';
	import AdminHeader from '#lib/components/training/admin/AdminHeader.svelte';
	import AdminSlotSection from '#lib/components/training/admin/AdminSlotSection.svelte';
	import AdminTrainingSection from '#lib/components/training/admin/AdminTrainingSection.svelte';
	import {
		buildSlotFields,
		buildSummaryFields,
		buildTrainingFields,
		type ProfileOption,
		capacityModeOf,
		type CapacityMode,
		type SlotFieldsConfig,
		defaultAnnouncementWeek,
		matchProfiles
	} from '#lib/helpers/trainingForms.js';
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
	import type { SelectOption, StateBadge as StateBadgeData } from '@davincibot/lib';
	import type { CrudField } from '#lib/types/crud.js';
	import {
		createTraining,
		createTrainingSlot,
		getTrainingList,
		getTrainingSlots,
		parseParisDatetimeLocal,
		triggerTableRefresh,
		updateTraining,
		updateTrainingSlot,
		type SlotStatus,
		type TrainingCategory,
		type TrainingListItem,
		type TrainingSlotListItem,
		type UpdateTrainingSlotPayload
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
	let profiles: ProfileOption[] = [];
	let loading = $state<boolean>(false);
	let error: string | null = $state(null);
	let formError: string | null = $state(null);

	let showTrainingModal = $state<boolean>(false);
	let showSlotModal = $state<boolean>(false);
	let editingTraining = $state<TrainingListItem | null>(null);
	let editingSlot = $state<TrainingSlotListItem | null>(null);
	let trainingFields = $state<CrudField[]>([]);
	let slotFields = $state<CrudField[]>([]);
	let selectedTrainerId: string | null = $state(null);
	let selectedTrainingId: number | null = $state(null);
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
		key: 'id,training_id,name,description,prerequisites,category,start,duration_hours,on_site_seats,remote_seats,location,video_conference_link,excusable,status,trainer_id,trainer_username,trainer_avatar_url',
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

	async function searchTrainings(search: string) {
		const supabaseClient = getSupabaseBrowserClient();
		const { data, error } = await supabaseClient
			.schema('formation')
			.from(trainingDbInfo.table)
			.select('id, name')
			.ilike('name', `%${search}%`)
			.order('name')
			.range(0, 6);

		if (error) {
			return [];
		}

		return data.map((training: { id: number; name: string }) => ({
			id: training.id,
			value: String(training.id),
			text: training.name
		}));
	}

	async function loadProfiles() {
		const supabaseClient = getSupabaseBrowserClient();
		const { data, error: profilesError } = await supabaseClient
			.from('profiles')
			.select('id, username, avatar_url')
			.order('username');
		if (profilesError) {
			throw profilesError;
		}
		profiles = data.map(
			(profile: { id: string; username: string | null; avatar_url: string | null }) => ({
				...profile,
				email: null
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
			await loadProfiles();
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

	// formation#47 — mode de capacité du formulaire de session ouvert.
	let capacityMode = $state<CapacityMode>('separate');
	// formation#52 — groupes prioritaires proposés et choisis.
	let priorityOptions = $state<SelectOption[]>([]);
	let priorityGroups = $state<string[]>([]);
	// formation#45 — session réservée à ses groupes, telle qu'enregistrée.
	let priorityExclusive = $state(false);
	// Faux quand les groupes n'ont pas pu être lus : on n'y touche alors pas.
	let priorityLoaded = $state(false);

	async function openSlotModal(slot: TrainingSlotListItem | null = null) {
		formError = null;
		const supabaseClient = getSupabaseBrowserClient();
		try {
			[priorityOptions, priorityGroups, priorityExclusive] = await Promise.all([
				priorityGroupOptions(supabaseClient),
				slot ? slotPriorityGroups(supabaseClient, slot.slot_id) : Promise.resolve([]),
				slot ? slotPriorityExclusive(supabaseClient, slot.slot_id) : Promise.resolve(false)
			]);
			priorityLoaded = true;
		} catch {
			priorityOptions = [];
			priorityGroups = [];
			priorityExclusive = false;
			priorityLoaded = false;
		}
		editingSlot = slot;
		capacityMode = capacityModeOf(slot);
		selectedTrainerId = slot?.trainer_id ?? null;
		selectedTrainingId = slot?.training_id ?? null;
		const rebuildSlotFields = (nextTrainingId: number | null) => {
			const previousFields = slotFields;
			const nextConfig: SlotFieldsConfig = {
				slot,
				trainings,
				profiles,
				searchTrainings,
				searchProfiles,
				selectedTrainingId: nextTrainingId,
				capacityMode,
				onCapacityModeChange: (mode: CapacityMode) => {
					capacityMode = mode;
					rebuildSlotFields(selectedTrainingId);
				},
				priorityOptions,
				priorityGroups,
				priorityExclusive,
				onPriorityGroupsChange: (values: string[]) => {
					const hadGroups = priorityGroups.length > 0;
					priorityGroups = values;
					// La case « réservée » n'apparaît qu'avec au moins un groupe.
					if (hadGroups !== values.length > 0) {
						rebuildSlotFields(selectedTrainingId);
					}
				},
				onTrainerChange: (nextId: string | null) => {
					selectedTrainerId = nextId;
				},
				onTrainingChange: (nextId: number | null) => {
					selectedTrainingId = nextId;
					rebuildSlotFields(nextId);
				}
			};
			const nextFields = buildSlotFields(nextConfig);

			const previousById = new Map(
				previousFields.filter((field) => field.id).map((field) => [field.id, field])
			);

			slotFields = nextFields.map((nextField): CrudField => {
				const field: CrudField = nextField;
				const previous = field.id ? previousById.get(field.id) : null;
				if (!previous || field.id === 'training_id') {
					return field;
				}
				if (previous.value !== undefined) {
					field.value = previous.value;
				}
				if (previous.checked !== undefined) {
					field.checked = previous.checked;
				}
				if (previous.data !== undefined) {
					field.data = previous.data;
				}
				if (previous.image !== undefined) {
					field.image = previous.image;
				}
				return field;
			});
			selectedTrainingId = nextTrainingId;
		};
		const slotConfig: SlotFieldsConfig = {
			slot,
			trainings,
			profiles,
			searchTrainings,
			searchProfiles,
			selectedTrainingId,
			capacityMode,
			onCapacityModeChange: (mode: CapacityMode) => {
				capacityMode = mode;
				rebuildSlotFields(selectedTrainingId);
			},
			priorityOptions,
			priorityGroups,
			priorityExclusive,
			onPriorityGroupsChange: (values: string[]) => {
				const hadGroups = priorityGroups.length > 0;
				priorityGroups = values;
				if (hadGroups !== values.length > 0) {
					rebuildSlotFields(selectedTrainingId);
				}
			},
			onTrainerChange: (nextId: string | null) => {
				selectedTrainerId = nextId;
			},
			onTrainingChange: (nextId: number | null) => {
				selectedTrainingId = nextId;
				rebuildSlotFields(nextId);
			}
		};
		slotFields = buildSlotFields(slotConfig);
		showSlotModal = true;
	}

	function closeTrainingModal() {
		showTrainingModal = false;
		editingTraining = null;
		trainingFields = [];
	}

	function closeSlotModal() {
		showSlotModal = false;
		editingSlot = null;
		selectedTrainerId = null;
		selectedTrainingId = null;
		slotFields = [];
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

	async function handleSlotSubmit(event: Event) {
		const supabaseClient = getSupabaseBrowserClient();
		event.preventDefault();
		const form = document.querySelector<HTMLFormElement>('#SlotModal form');
		if (!form) {
			return;
		}
		const formData = new FormData(form);
		const trainingField = slotFields.find((field) => field.id === 'training_id');
		const trainingFromField = trainingField?.data ?? null;
		const trainingFromForm = Number(formData.get('training_id'));
		const trainingCandidate =
			selectedTrainingId ??
			(trainingFromField !== null && trainingFromField !== ''
				? Number(trainingFromField)
				: trainingFromForm);
		const trainingId = Number.isNaN(trainingCandidate) ? 0 : trainingCandidate;
		const startInput = getFormString(formData, 'start');
		const duration = Number(formData.get('duration_hours'));
		const statusStr = getFormString(formData, 'status') || 'draft';
		const status = statusStr as SlotStatus;
		const onSiteSeatsRaw = getFormString(formData, 'on_site_seats');
		const remoteSeatsRaw = getFormString(formData, 'remote_seats');
		const location = getFormString(formData, 'location').trim() || null;
		const videoLink = getFormString(formData, 'video_conference_link').trim() || null;
		const excusable = formData.has('excusable');
		const chosenPriorityGroups = formData
			.getAll('priority_groups')
			.filter((value): value is string => typeof value === 'string' && value !== 'NULL');
		// formation#45 — sans effet sans groupe : enregistré à faux dans ce cas.
		const exclusive = effectivePriorityExclusive(
			formData.has('priority_exclusive'),
			chosenPriorityGroups
		);
		const startIso = startInput ? parseParisDatetimeLocal(startInput) : '';
		// formation#47 — en places communes, une seule capacité, et les deux modalités
		// sont proposées : la base décompte chaque inscription du total commun.
		const sharedMode = getFormString(formData, 'capacity_mode') === 'shared';
		const sharedSeatsRaw = getFormString(formData, 'shared_seats');
		const sharedSeats = sharedMode && sharedSeatsRaw !== '' ? Number(sharedSeatsRaw) : null;
		const onSiteSeats = sharedMode
			? sharedSeats
			: onSiteSeatsRaw === ''
				? null
				: Number(onSiteSeatsRaw);
		const remoteSeats = sharedMode
			? sharedSeats
			: remoteSeatsRaw === ''
				? null
				: Number(remoteSeatsRaw);
		const trainerId = selectedTrainerId ?? '';
		const customName = getFormString(formData, 'custom_name').trim() || null;
		const customDescription = getFormString(formData, 'custom_description').trim() || null;
		const customPrerequisites = getFormString(formData, 'custom_prerequisites').trim() || null;
		const baseTraining = trainings.find((training) => training.training_id === trainingId) ?? null;
		const baseName = baseTraining?.name ?? null;
		const baseDescription = baseTraining?.description ?? null;
		const basePrerequisites = baseTraining?.prerequisites ?? null;

		formError = null;
		const slotErrors: Record<string, string> = {};
		if (!trainingId) {
			slotErrors.training_id = 'La formation est obligatoire.';
		}
		if (!trainerId) {
			slotErrors.trainer_id = 'Le ou la formateur·ice est obligatoire.';
		}
		if (!startIso) {
			slotErrors.start = 'La date de début est obligatoire.';
		}
		if (!duration || duration <= 0) {
			slotErrors.duration_hours = 'La durée est obligatoire.';
		}
		if (!statusOptions.some((option) => option.value === statusStr)) {
			slotErrors.status = 'Le statut est obligatoire.';
		}
		if (sharedMode && (sharedSeats === null || !Number.isInteger(sharedSeats) || sharedSeats < 0)) {
			slotErrors.shared_seats = 'Indiquez le nombre de places communes.';
		}
		if (applyFieldErrors(slotFields, slotErrors)) {
			return;
		}

		try {
			if (editingSlot) {
				const updates: UpdateTrainingSlotPayload & {
					custom_name?: string | null;
					custom_description?: string | null;
					custom_prerequisites?: string | null;
					shared_seats?: number | null;
					priority_exclusive?: boolean;
				} = {
					shared_seats: sharedSeats,
					training_id: trainingId,
					trainer_id: trainerId,
					start: startIso,
					duration_hours: duration,
					on_site_seats: onSiteSeats,
					remote_seats: remoteSeats,
					location,
					video_conference_link: videoLink,
					excusable,
					status
				};
				if (customName && customName !== baseName) {
					updates.custom_name = customName;
				}
				if (customDescription && customDescription !== baseDescription) {
					updates.custom_description = customDescription;
				}
				if (customPrerequisites && customPrerequisites !== basePrerequisites) {
					updates.custom_prerequisites = customPrerequisites;
				}
				// Groupes illisibles : la session garde son réglage (voir `priorityLoaded`).
				if (priorityLoaded) {
					updates.priority_exclusive = exclusive;
				}

				await updateTrainingSlot(supabaseClient, editingSlot.slot_id, {
					...updates
				});
				if (priorityLoaded) {
					await saveSlotPriorityGroups(
						supabaseClient,
						editingSlot.slot_id,
						chosenPriorityGroups,
						new Set(priorityOptions.map((option) => option.value))
					);
				}
			} else {
				const payload = {
					shared_seats: sharedSeats,
					// Typage local : la colonne arrive avec DaVinciBot/Supabased#37.
					priority_exclusive: priorityLoaded && exclusive,
					training_id: trainingId,
					custom_name: customName && customName !== baseName ? customName : null,
					custom_description:
						customDescription && customDescription !== baseDescription ? customDescription : null,
					custom_prerequisites:
						customPrerequisites && customPrerequisites !== basePrerequisites
							? customPrerequisites
							: null,
					trainer_id: trainerId,
					start: startIso,
					duration_hours: duration,
					on_site_seats: onSiteSeats,
					remote_seats: remoteSeats,
					location,
					video_conference_link: videoLink,
					excusable,
					status
				};
				const created = (await createTrainingSlot(supabaseClient, payload)) as {
					id?: number;
				} | null;
				if (priorityLoaded && typeof created?.id === 'number' && chosenPriorityGroups.length > 0) {
					await saveSlotPriorityGroups(
						supabaseClient,
						created.id,
						chosenPriorityGroups,
						new Set(priorityOptions.map((option) => option.value))
					);
				}
			}
			await loadData();
			triggerTableRefresh(slotTableTopic);
			closeSlotModal();
		} catch {
			formError = "Impossible d'enregistrer le slot.";
		}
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
			void openSlotModal(slot);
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
			void openSlotModal();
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
				void openSlotModal();
			}}
			onEditSlot={(slot: TrainingSlotListItem) => {
				void openSlotModal(slot);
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
	<CrudForm
		id="SlotModal"
		action={editingSlot ? 'Modifier' : 'Ajouter'}
		error={formError}
		fields={slotFields}
		onClose={closeSlotModal}
		onSubmit={handleSlotSubmit}
		type="session"
		type_accord="une"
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
