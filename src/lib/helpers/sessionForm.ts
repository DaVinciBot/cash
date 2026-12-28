// Formulaire de session : ce que la personne saisit, et sa traduction en base.
//
// La modale demande « sur site, à distance, ou les deux ? ». La base, elle, range
// la réponse dans trois capacités où nul veut dire « non proposé » (formation#47).
// Cette traduction se fait ici, pour que personne n'ait à la connaître.
import type { SlotCapacity } from '#lib/helpers/trainingForms.js';
import type {
	SelectOption,
	SlotStatus,
	TrainingListItem,
	TrainingSlotListItem
} from '@davincibot/lib';
import { formatParisDatetimeLocal, parseParisDatetimeLocal } from '@davincibot/lib';

export type SessionFormat = 'on-site' | 'remote' | 'both';

/** Une proposition du catalogue ou de l'annuaire. */
export interface PickerOption {
	value: string;
	text: string;
	subtext?: string;
	image?: string | null;
}

/** formation#52, formation#45 — groupes servis en premier, ou seuls admis. */
export interface SessionPriority {
	options: SelectOption[];
	groups: string[];
	exclusive: boolean;
}

export interface SessionDraft {
	trainingId: number | null;
	trainerId: string | null;
	/** Textes propres à la session ; vides, ceux du catalogue s'appliquent. */
	name: string;
	description: string;
	prerequisites: string;
	/** Heure de Paris : `AAAA-MM-JJ` et `HH:MM`. */
	date: string;
	time: string;
	duration: number;
	/** Nul pour un brouillon dont les modalités restent à décider. */
	format: SessionFormat | null;
	/** Avec les deux modalités : un seul total, ou un total chacune. */
	shared: boolean;
	onSiteSeats: number | null;
	remoteSeats: number | null;
	sharedSeats: number | null;
	location: string;
	videoLink: string;
	excusable: boolean;
}

export type SessionErrors = Partial<
	Record<
		| 'training'
		| 'trainer'
		| 'date'
		| 'time'
		| 'duration'
		| 'format'
		| 'onSiteSeats'
		| 'remoteSeats'
		| 'sharedSeats',
		string
	>
>;

const findTraining = (trainings: readonly TrainingListItem[], id: number | null) =>
	trainings.find((training) => training.training_id === id) ?? null;

/** Le texte de la session, ou rien s'il reprend celui du catalogue. */
const ownText = (value: string | null | undefined, inherited: string | null | undefined) => {
	const text = value?.trim() ?? '';
	return text === (inherited?.trim() ?? '') ? '' : text;
};

function formatOf(slot: TrainingSlotListItem & SlotCapacity): SessionFormat | null {
	const onSite = slot.on_site_seats !== null;
	const remote = slot.remote_seats !== null;
	if ((slot.shared_seats ?? null) !== null || (onSite && remote)) {
		return 'both';
	}
	return onSite ? 'on-site' : remote ? 'remote' : null;
}

export function sessionDraft(
	slot: (TrainingSlotListItem & SlotCapacity) | null,
	trainings: readonly TrainingListItem[]
): SessionDraft {
	if (!slot) {
		return {
			trainingId: null,
			trainerId: null,
			name: '',
			description: '',
			prerequisites: '',
			date: '',
			time: '',
			duration: 2,
			format: 'on-site',
			shared: true,
			onSiteSeats: null,
			remoteSeats: null,
			sharedSeats: null,
			location: '',
			videoLink: '',
			excusable: true
		};
	}
	const training = findTraining(trainings, slot.training_id);
	const [date = '', time = ''] = formatParisDatetimeLocal(slot.start).split('T');
	const format = formatOf(slot);
	return {
		trainingId: slot.training_id,
		trainerId: slot.trainer_id,
		name: ownText(slot.name, training?.name),
		description: ownText(slot.description, training?.description),
		prerequisites: ownText(slot.prerequisites, training?.prerequisites),
		date,
		time,
		duration: slot.duration_hours,
		format,
		shared: format !== 'both' || (slot.shared_seats ?? null) !== null,
		onSiteSeats: slot.on_site_seats,
		remoteSeats: slot.remote_seats,
		sharedSeats: slot.shared_seats ?? null,
		location: slot.location ?? '',
		videoLink: slot.video_conference_link ?? '',
		excusable: slot.excusable
	};
}

/** Les champs de places à remplir pour les modalités choisies. */
export function seatFields(draft: Pick<SessionDraft, 'format' | 'shared'>) {
	switch (draft.format) {
		case 'on-site':
			return ['onSiteSeats'] as const;
		case 'remote':
			return ['remoteSeats'] as const;
		case 'both':
			return draft.shared ? (['sharedSeats'] as const) : (['onSiteSeats', 'remoteSeats'] as const);
		default:
			return [] as const;
	}
}

/**
 * Un brouillon peut rester incomplet sur les modalités et les places. Une session
 * planifiée offre au moins une place : même règle que `training_slot_status_check`.
 */
export function sessionErrors(draft: SessionDraft, status: SlotStatus): SessionErrors {
	const errors: SessionErrors = {};
	if (draft.trainingId === null) {
		errors.training = 'Choisissez une formation du catalogue.';
	}
	if (draft.trainerId === null) {
		errors.trainer = 'Choisissez qui anime la session.';
	}
	if (!draft.date) {
		errors.date = 'Indiquez la date.';
	}
	if (!draft.time) {
		errors.time = "Indiquez l'heure de début.";
	}
	if (!(draft.duration > 0)) {
		errors.duration = 'Indiquez une durée.';
	}
	const fields = seatFields(draft);
	for (const field of fields) {
		const seats = draft[field];
		if (seats === null ? status !== 'draft' : !Number.isInteger(seats) || seats < 0) {
			errors[field] = 'Indiquez un nombre de places.';
		}
	}
	if (status !== 'draft') {
		const [first] = fields;
		if (first === undefined) {
			errors.format = 'Choisissez comment participer.';
		} else if (
			fields.every((field) => errors[field] === undefined) &&
			fields.reduce((total, field) => total + (draft[field] ?? 0), 0) === 0
		) {
			errors[first] = 'Prévoyez au moins une place.';
		}
	}
	return errors;
}

/** La session telle que la base l'attend ; le brouillon doit être sans erreur. */
export function sessionPayload(
	draft: SessionDraft,
	status: SlotStatus,
	trainings: readonly TrainingListItem[]
) {
	const training = findTraining(trainings, draft.trainingId);
	const fields: readonly string[] = seatFields(draft);
	// Des places laissées vides dans un brouillon valent zéro : la modalité reste
	// proposée, et se retrouve à la réouverture.
	const seats = (field: 'onSiteSeats' | 'remoteSeats' | 'sharedSeats') =>
		fields.includes(field) ? (draft[field] ?? 0) : null;
	return {
		training_id: draft.trainingId ?? 0,
		trainer_id: draft.trainerId ?? '',
		// Nul rend la main au catalogue, y compris quand la session avait son texte.
		custom_name: ownText(draft.name, training?.name) || null,
		custom_description: ownText(draft.description, training?.description) || null,
		custom_prerequisites: ownText(draft.prerequisites, training?.prerequisites) || null,
		start: parseParisDatetimeLocal(`${draft.date}T${draft.time}`),
		duration_hours: draft.duration,
		on_site_seats: seats('onSiteSeats'),
		remote_seats: seats('remoteSeats'),
		shared_seats: seats('sharedSeats'),
		location: draft.location.trim() || null,
		video_conference_link: draft.videoLink.trim() || null,
		excusable: draft.excusable,
		status
	};
}

/** « 2 h », « 1 h 30 », « 30 min ». */
export function durationLabel(hours: number): string {
	const total = Math.round(hours * 60);
	const h = Math.floor(total / 60);
	const min = total % 60;
	if (h === 0) {
		return `${String(min)} min`;
	}
	return min === 0 ? `${String(h)} h` : `${String(h)} h ${String(min).padStart(2, '0')}`;
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});

/**
 * « Mercredi 13 janvier 2027, de 18:00 à 20:00 » : le jour de la semaine et l'heure
 * de fin se vérifient d'un coup d'œil. Vide tant que la saisie est incomplète.
 */
export function scheduleLabel({
	date,
	time,
	duration
}: Pick<SessionDraft, 'date' | 'time' | 'duration'>): string {
	// Heures murales : le fuseau UTC sert ici de calendrier neutre.
	const start = new Date(`${date}T${time}:00Z`);
	if (!date || !time || !(duration > 0) || Number.isNaN(start.getTime())) {
		return '';
	}
	const end = new Date(start.getTime() + duration * 3_600_000);
	const day = dayFormat.format(start);
	const nextDay = end.toISOString().slice(0, 10) === date ? '' : ' le lendemain';
	return `${day.charAt(0).toUpperCase()}${day.slice(1)}, de ${time.slice(0, 5)} à ${end.toISOString().slice(11, 16)}${nextDay}`;
}
