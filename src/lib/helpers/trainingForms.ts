import {
	DEFAULT_SLOT_STATUS,
	DEFAULT_TRAINING_CATEGORY,
	categoryOptions,
	statusOptions
} from '#lib/helpers/trainingOptions.js';
import type { SelectOption, TrainingListItem, TrainingSlotListItem } from '@davincibot/lib';
import { formatParisDatetimeLocal } from '@davincibot/lib';

export interface SummaryFieldsConfig {
	from: string;
	to: string;
	text: string;
}

export function buildSummaryFields({ from, to, text }: SummaryFieldsConfig) {
	return [
		{
			id: 'summary_from',
			name: 'Date de début',
			type: 'date',
			required: true,
			value: from
		},
		{
			id: 'summary_to',
			name: 'Date de fin',
			type: 'date',
			required: true,
			value: to
		},
		{
			id: 'summary_text',
			name: 'Texte',
			type: 'textarea',
			placeholder: 'Optionnel',
			value: text,
			wide: true
		}
	];
}

export interface ProfileOption {
	id: string;
	username: string | null;
	avatar_url: string | null;
	email: string | null;
}

export function buildTrainingFields(training: TrainingListItem | null) {
	return [
		{
			name: 'Nom',
			id: 'name',
			type: 'text',
			required: true,
			value: training?.name ?? ''
		},
		{
			name: 'Catégorie',
			id: 'category',
			type: 'select',
			required: true,
			options: categoryOptions.map((option) => ({
				...option,
				selected: option.value === (training?.category ?? DEFAULT_TRAINING_CATEGORY)
			})),
			value: training?.category
		},
		{
			name: 'Description',
			id: 'description',
			type: 'textarea',
			wide: true,
			value: training?.description ?? ''
		},
		{
			name: 'Prérequis',
			id: 'prerequisites',
			type: 'textarea',
			wide: true,
			value: training?.prerequisites ?? ''
		}
	];
}

export interface SlotFieldsConfig {
	slot: TrainingSlotListItem | null;
	trainings: TrainingListItem[];
	profiles: ProfileOption[];
	selectedTrainingId?: number | null;
	searchTrainings: (search: string) => Promise<{ value: string; text: string }[]>;
	searchProfiles: (search: string) => Promise<{ value: string; text: string; image?: string }[]>;
	onTrainerChange?: (nextId: string | null) => void;
	onTrainingChange?: (nextId: number | null) => void;
	/** formation#47 — places séparées par modalité, ou communes aux deux. */
	capacityMode?: CapacityMode;
	onCapacityModeChange?: (mode: CapacityMode) => void;
	/** formation#52 — associations et projets proposables comme groupes prioritaires. */
	priorityOptions?: SelectOption[];
	/** Valeurs choisies (`a:<id>`, `p:<id>`). */
	priorityGroups?: string[];
	onPriorityGroupsChange?: (values: string[]) => void;
	/** formation#45 — session réservée à ces groupes, jamais ouverte aux autres. */
	priorityExclusive?: boolean;
}

export type CapacityMode = 'separate' | 'shared';

export const CAPACITY_MODE_OPTIONS: { value: CapacityMode; text: string }[] = [
	{ value: 'separate', text: 'Places séparées (sur site / à distance)' },
	{ value: 'shared', text: 'Places communes (sur site ou à distance)' }
];

/**
 * `shared_seats` arrive avec la prochaine version de `@davincibot/lib`
 * (DaVinciBot/packages#66) : d'ici là, il se lit par ce type local.
 */
export interface SlotCapacity {
	shared_seats?: number | null;
}

const sharedSeatsOf = (slot: object | null) =>
	slot === null ? null : ((slot as SlotCapacity).shared_seats ?? null);

/** Mode d'une session existante : communes dès qu'une capacité commune est posée. */
export function capacityModeOf(slot: object | null): CapacityMode {
	return sharedSeatsOf(slot) === null ? 'separate' : 'shared';
}

/**
 * Erreurs de saisie des places (formation#47). Vide, un type de places n'est pas
 * proposé ; à zéro, il l'est, mais sans place. Hors brouillon, la session offre au
 * moins une place au total : même règle que `training_slot_status_check` en base.
 */
export function seatErrors({
	mode,
	status,
	onSiteSeats,
	remoteSeats,
	sharedSeats
}: {
	mode: CapacityMode;
	status: string;
	onSiteSeats: number | null;
	remoteSeats: number | null;
	sharedSeats: number | null;
}): Record<string, string> {
	const invalid = (seats: number | null) =>
		seats !== null && (!Number.isInteger(seats) || seats < 0);
	const errors: Record<string, string> = {};
	if (mode === 'shared') {
		if (sharedSeats === null || invalid(sharedSeats)) {
			errors.shared_seats = 'Indiquez le nombre de places communes.';
		} else if (status !== 'draft' && sharedSeats === 0) {
			errors.shared_seats = 'Hors brouillon, la session doit offrir au moins une place.';
		}
		return errors;
	}
	if (invalid(onSiteSeats)) {
		errors.on_site_seats = 'Indiquez un nombre entier de places, ou laissez vide.';
	}
	if (invalid(remoteSeats)) {
		errors.remote_seats = 'Indiquez un nombre entier de places, ou laissez vide.';
	}
	if (
		Object.keys(errors).length === 0 &&
		status !== 'draft' &&
		(onSiteSeats ?? 0) + (remoteSeats ?? 0) === 0
	) {
		errors.on_site_seats =
			'Hors brouillon, la session doit offrir au moins une place, sur site ou à distance.';
	}
	return errors;
}

export function buildSlotFields({
	slot,
	trainings,
	profiles,
	selectedTrainingId,
	searchTrainings,
	searchProfiles,
	onTrainerChange,
	onTrainingChange,
	capacityMode = capacityModeOf(slot),
	onCapacityModeChange,
	priorityOptions = [],
	priorityGroups = [],
	onPriorityGroupsChange,
	priorityExclusive = false
}: SlotFieldsConfig) {
	const baseTrainingId = selectedTrainingId ?? slot?.training_id ?? null;
	const baseTraining = baseTrainingId
		? (trainings.find((training) => training.training_id === baseTrainingId) ?? null)
		: null;

	const selectedTrainer = slot?.trainer_id
		? profiles.find((profile) => profile.id === slot.trainer_id)
		: null;

	return [
		{
			name: 'Formation',
			id: 'training_id',
			type: 'autocomplete',
			required: true,
			placeholder: 'Rechercher une formation',
			value: baseTraining?.name ?? '',
			data: baseTraining?.training_id ?? '',
			onChange: (event: Event) => {
				const target = event.target as HTMLInputElement | null;
				const search = target?.value.toLowerCase().trim() ?? '';
				return search ? searchTrainings(search) : [];
			},
			onSelect: (nextId: string) => {
				const parsedId = Number(nextId);
				onTrainingChange?.(Number.isNaN(parsedId) ? null : parsedId);
			}
		},
		{
			name: 'Nom',
			id: 'custom_name',
			type: 'text',
			placeholder: baseTraining?.name ?? '',
			value: slot ? slot.name : ''
		},
		{
			name: 'Description',
			id: 'custom_description',
			type: 'textarea',
			placeholder: baseTraining?.description ?? '',
			value: slot ? (slot.description ?? '') : ''
		},
		{
			name: 'Prérequis',
			id: 'custom_prerequisites',
			type: 'textarea',
			placeholder: baseTraining?.prerequisites ?? '',
			value: slot ? (slot.prerequisites ?? '') : ''
		},
		{
			name: 'Formateur·ice',
			id: 'trainer_id',
			type: 'autocomplete',
			required: true,
			value: selectedTrainer?.username ?? slot?.trainer_username ?? '',
			image: selectedTrainer?.avatar_url ?? slot?.trainer_avatar_url ?? null,
			data: selectedTrainer?.id ?? slot?.trainer_id ?? '',
			onChange: async (event: Event) => {
				const target = event.target as HTMLInputElement | null;
				onTrainerChange?.(null);
				const search = target?.value.toLowerCase().trim() ?? '';
				if (!search) {
					return [];
				}
				return searchProfiles(search);
			},
			onSelect: (nextId: string) => {
				onTrainerChange?.(nextId);
			}
		},
		{
			name: 'Début',
			id: 'start',
			type: 'datetime-local',
			required: true,
			value: slot ? formatParisDatetimeLocal(slot.start) : ''
		},
		{
			name: 'Durée (h)',
			id: 'duration_hours',
			type: 'number',
			required: true,
			min: 0.5,
			step: 0.5,
			value: slot?.duration_hours ?? 2
		},
		{
			name: 'Lieu',
			id: 'location',
			type: 'text',
			value: slot?.location ?? ''
		},
		{
			name: 'Type de capacité',
			id: 'capacity_mode',
			type: 'select',
			required: true,
			options: CAPACITY_MODE_OPTIONS.map((option) => ({
				...option,
				selected: option.value === capacityMode
			})),
			value: capacityMode,
			onChange: (event: Event) => {
				const value = (event.target as HTMLSelectElement | null)?.value;
				onCapacityModeChange?.(value === 'shared' ? 'shared' : 'separate');
				return undefined;
			}
		},
		...(capacityMode === 'shared'
			? [
					{
						name: 'Places (sur site ou à distance)',
						id: 'shared_seats',
						type: 'number',
						min: 0,
						required: true,
						value: sharedSeatsOf(slot) ?? slot?.on_site_seats ?? ''
					}
				]
			: [
					{
						name: 'Places sur site',
						id: 'on_site_seats',
						type: 'number',
						min: 0,
						placeholder: 'Vide : non proposé',
						value: slot?.on_site_seats ?? ''
					},
					{
						name: 'Places en distanciel',
						id: 'remote_seats',
						type: 'number',
						min: 0,
						placeholder: 'Vide : non proposé',
						value: slot?.remote_seats ?? ''
					}
				]),
		{
			name: 'Lien visio',
			id: 'video_conference_link',
			type: 'text',
			wide: true,
			value: slot?.video_conference_link ?? ''
		},
		{
			name: 'Excusable',
			id: 'excusable',
			type: 'checkbox',
			checked: slot?.excusable ?? true
		},
		// formation#52 — jusqu'à 24 h avant le début, seuls les membres de ces
		// groupes prennent une place ; les autres attendent la libération. Sans
		// options (lecture impossible), le champ n'est pas proposé : un formulaire
		// vide effacerait les groupes existants.
		...(priorityOptions.length === 0
			? []
			: [
					{
						name: 'Groupes prioritaires (facultatif)',
						id: 'priority_groups',
						type: 'select',
						multiple: true,
						wide: true,
						options: priorityOptions.map((option) => ({
							...option,
							selected: priorityGroups.includes(option.value)
						})),
						onChange: (event: Event) => {
							const select = event.target as HTMLSelectElement;
							onPriorityGroupsChange?.(
								Array.from(select.selectedOptions, (option) => option.value)
							);
							return undefined;
						}
					}
				]),
		// formation#45 — sans groupe choisi, la case n'a pas d'effet : elle n'est pas proposée.
		...(priorityOptions.length === 0 || priorityGroups.length === 0
			? []
			: [
					{
						name: 'Réservée à ces groupes (jamais ouverte aux autres)',
						id: 'priority_exclusive',
						type: 'checkbox',
						wide: true,
						checked: priorityExclusive
					}
				]),
		{
			name: 'Statut',
			id: 'status',
			type: 'select',
			required: true,
			options: statusOptions.map((option) => ({
				...option,
				selected: option.value === (slot?.status ?? DEFAULT_SLOT_STATUS)
			})),
			value: slot?.status
		}
	];
}

/**
 * Forme de comparaison d'un nom : minuscules, sans accents ni espaces superflus.
 * « Élodie » et « elodie » se retrouvent, comme « François » et « francois » (#35).
 */
export function searchKey(value: string): string {
	return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Les `limit` profils dont le nom contient la recherche, accents ignorés. */
export function matchProfiles<T extends { username: string | null }>(
	profiles: readonly T[],
	search: string,
	limit = 5
): T[] {
	const needle = searchKey(search);
	if (!needle) {
		return [];
	}
	return profiles.filter((p) => searchKey(p.username ?? '').includes(needle)).slice(0, limit);
}

const ISO_DAY = (date: Date) =>
	`${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Semaine annoncée par défaut sur Discord : du lundi au vendredi (#39). Un lundi,
 * c'est la semaine qui commence ; les autres jours, la semaine suivante, puisque
 * l'annonce part avant les formations qu'elle présente.
 */
export function defaultAnnouncementWeek(today: Date): { from: string; to: string } {
	const day = today.getDay(); // 0 = dimanche, 1 = lundi
	const offset = day === 1 ? 0 : (8 - day) % 7 || 7;
	const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
	const friday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 4);
	return { from: ISO_DAY(monday), to: ISO_DAY(friday) };
}
