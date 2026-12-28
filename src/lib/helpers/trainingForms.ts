import { DEFAULT_TRAINING_CATEGORY, categoryOptions } from '#lib/helpers/trainingOptions.js';
import type { TrainingListItem } from '@davincibot/lib';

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

/**
 * `shared_seats` arrive avec la prochaine version de `@davincibot/lib`
 * (DaVinciBot/packages#66) : d'ici là, il se lit par ce type local.
 */
export interface SlotCapacity {
	shared_seats?: number | null;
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
