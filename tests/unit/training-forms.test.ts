import { describe, expect, it, vi } from 'vitest';

vi.mock('@davincibot/lib', () => ({
	formatParisDatetimeLocal: vi.fn((value: string) => `local:${value}`)
}));

import {
	buildSlotFields,
	buildSummaryFields,
	buildTrainingFields,
	capacityModeOf,
	defaultAnnouncementWeek,
	matchProfiles,
	searchKey
} from '../../src/lib/helpers/trainingForms';

describe('training form helpers', () => {
	it('buildSummaryFields maps input values to fields', () => {
		const fields = buildSummaryFields({ from: '2025-01-01', to: '2025-01-31', text: 'Summary' });

		expect(fields).toHaveLength(3);
		expect(fields[0]).toMatchObject({ id: 'summary_from', value: '2025-01-01', required: true });
		expect(fields[1]).toMatchObject({ id: 'summary_to', value: '2025-01-31', required: true });
		expect(fields[2]).toMatchObject({ id: 'summary_text', value: 'Summary', type: 'textarea' });
	});

	it('buildTrainingFields returns defaults when training is null', () => {
		const fields = buildTrainingFields(null);

		expect(fields.map((field) => field.id)).toEqual([
			'name',
			'category',
			'description',
			'prerequisites'
		]);
		expect(fields.at(0)?.value).toBe('');
	});

	it('buildSlotFields wires autocomplete and trainer callbacks', async () => {
		const trainings = [
			{
				training_id: 1,
				name: 'Svelte',
				description: 'Desc',
				prerequisites: 'JS',
				category: 'software' as const
			}
		];
		const profiles = [
			{ id: 'trainer-1', username: 'Alice', avatar_url: '/alice.png', email: 'alice@example.com' }
		];
		const slot = {
			slot_id: 10,
			training_id: 1,
			name: 'Svelte',
			description: null,
			prerequisites: null,
			category: 'software' as const,
			start: '2025-01-10T10:00:00.000Z',
			duration_hours: 2,
			on_site_seats: 10,
			remote_seats: 5,
			on_site_registered: null,
			remote_registered: null,
			on_site_waitlisted: null,
			remote_waitlisted: null,
			on_site_remaining: null,
			remote_remaining: null,
			location: null,
			video_conference_link: null,
			excusable: true,
			status: 'draft' as const,
			trainer_id: 'trainer-1',
			trainer_username: 'Alice',
			trainer_avatar_url: '/alice.png'
		};

		const searchTrainings = vi.fn((search: string) =>
			Promise.resolve([{ value: '1', text: search }])
		);
		const searchProfiles = vi.fn((search: string) =>
			Promise.resolve([{ value: 'trainer-2', text: search }])
		);
		const onTrainingChange = vi.fn();
		const onTrainerChange = vi.fn();

		const fields = buildSlotFields({
			slot,
			trainings,
			profiles,
			searchTrainings,
			searchProfiles,
			onTrainingChange,
			onTrainerChange
		});

		const trainingField = fields.find((field) => field.id === 'training_id');
		const trainerField = fields.find((field) => field.id === 'trainer_id');
		const startField = fields.find((field) => field.id === 'start');

		const trainingResults = await trainingField?.onChange?.({
			target: { value: ' TS ' }
		} as unknown as Event);
		expect(searchTrainings).toHaveBeenCalledWith('ts');
		expect(trainingResults).toEqual([{ value: '1', text: 'ts' }]);

		trainingField?.onSelect?.('42');
		trainingField?.onSelect?.('abc');
		expect(onTrainingChange).toHaveBeenNthCalledWith(1, 42);
		expect(onTrainingChange).toHaveBeenNthCalledWith(2, null);

		const profileResults = await trainerField?.onChange?.({
			target: { value: ' Bob ' }
		} as unknown as Event);
		expect(onTrainerChange).toHaveBeenCalledWith(null);
		expect(searchProfiles).toHaveBeenCalledWith('bob');
		expect(profileResults).toEqual([{ value: 'trainer-2', text: 'bob' }]);

		trainerField?.onSelect?.('trainer-2');
		expect(onTrainerChange).toHaveBeenLastCalledWith('trainer-2');
		expect(startField?.value).toBe('local:2025-01-10T10:00:00.000Z');
	});
});

describe('recherche de formateur·ice (#35)', () => {
	const profiles = [
		{ username: 'Élodie Martin' },
		{ username: 'François Dupont' },
		{ username: 'Zoé' },
		{ username: null }
	];

	it('ignore les accents et la casse', () => {
		expect(matchProfiles(profiles, 'elodie').map((p) => p.username)).toEqual(['Élodie Martin']);
		expect(matchProfiles(profiles, 'FRANCOIS').map((p) => p.username)).toEqual(['François Dupont']);
		expect(matchProfiles(profiles, 'zoe').map((p) => p.username)).toEqual(['Zoé']);
	});

	it('ne renvoie rien pour une recherche vide et borne le nombre de résultats', () => {
		expect(matchProfiles(profiles, '  ')).toEqual([]);
		expect(matchProfiles(profiles, 'o', 2)).toHaveLength(2);
	});

	it('normalise une chaîne', () => {
		expect(searchKey('  Ça   va  ')).toBe('ca va');
	});
});

describe('semaine annoncée par défaut (#39)', () => {
	it('propose la semaine qui commence un lundi', () => {
		expect(defaultAnnouncementWeek(new Date(2026, 10, 9))).toEqual({
			from: '2026-11-09',
			to: '2026-11-13'
		});
	});

	it('propose la semaine suivante les autres jours', () => {
		// mercredi 11 et dimanche 15 novembre 2026
		expect(defaultAnnouncementWeek(new Date(2026, 10, 11)).from).toBe('2026-11-16');
		expect(defaultAnnouncementWeek(new Date(2026, 10, 15))).toEqual({
			from: '2026-11-16',
			to: '2026-11-20'
		});
	});
});

describe('type de capacité (formation#47)', () => {
	const base = {
		trainings: [],
		profiles: [],
		searchTrainings: () => Promise.resolve([]),
		searchProfiles: () => Promise.resolve([])
	};
	const ids = (fields: { id?: string }[]) => fields.map((field) => field.id);

	it('propose des places séparées par défaut', () => {
		const fields = buildSlotFields({ ...base, slot: null });
		expect(ids(fields)).toContain('capacity_mode');
		expect(ids(fields)).toContain('on_site_seats');
		expect(ids(fields)).toContain('remote_seats');
		expect(ids(fields)).not.toContain('shared_seats');
	});

	it('remplace les deux champs par un seul en places communes', () => {
		const fields = buildSlotFields({ ...base, slot: null, capacityMode: 'shared' });
		expect(ids(fields)).toContain('shared_seats');
		expect(ids(fields)).not.toContain('on_site_seats');
		expect(ids(fields)).not.toContain('remote_seats');
	});

	it('reconnaît une session en places communes', () => {
		expect(capacityModeOf({ shared_seats: 5 })).toBe('shared');
		expect(capacityModeOf({ shared_seats: null })).toBe('separate');
		expect(capacityModeOf(null)).toBe('separate');
	});
});

describe('session réservée (formation#45)', () => {
	const base = {
		trainings: [],
		profiles: [],
		searchTrainings: () => Promise.resolve([]),
		searchProfiles: () => Promise.resolve([]),
		slot: null,
		priorityOptions: [{ value: 'p:14', text: 'Projet : Coupe' }]
	};
	const exclusiveField = (fields: { id?: string; checked?: boolean; name: string }[]) =>
		fields.find((field) => field.id === 'priority_exclusive');

	it("ne propose la case qu'avec au moins un groupe choisi", () => {
		expect(exclusiveField(buildSlotFields({ ...base, priorityGroups: [] }))).toBeUndefined();
		const field = exclusiveField(buildSlotFields({ ...base, priorityGroups: ['p:14'] }));
		expect(field?.name).toBe('Réservée à ces groupes (jamais ouverte aux autres)');
		expect(field?.checked).toBe(false);
	});

	it('reprend le réglage enregistré', () => {
		const fields = buildSlotFields({ ...base, priorityGroups: ['p:14'], priorityExclusive: true });
		expect(exclusiveField(fields)?.checked).toBe(true);
	});
});
