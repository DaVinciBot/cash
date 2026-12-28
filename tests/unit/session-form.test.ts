import { describe, expect, it } from 'vitest';

import {
	durationLabel,
	scheduleLabel,
	sessionDraft,
	sessionErrors,
	sessionPayload,
	type SessionDraft
} from '../../src/lib/helpers/sessionForm';

const trainings = [
	{
		training_id: 1,
		name: 'Svelte',
		description: 'Les bases',
		prerequisites: null,
		category: 'code' as const
	}
];

const slot = {
	slot_id: 10,
	training_id: 1,
	name: 'Svelte',
	description: 'Les bases',
	prerequisites: null,
	category: 'code' as const,
	start: '2027-01-13T17:00:00.000Z',
	duration_hours: 2,
	on_site_seats: 10 as number | null,
	remote_seats: null as number | null,
	shared_seats: null as number | null,
	on_site_registered: null,
	remote_registered: null,
	on_site_waitlisted: null,
	remote_waitlisted: null,
	on_site_remaining: null,
	remote_remaining: null,
	location: 'Fablab',
	video_conference_link: null,
	excusable: true,
	status: 'pending' as const,
	trainer_id: 't-1',
	trainer_username: 'Alice',
	trainer_avatar_url: null
};

const complete: SessionDraft = {
	...sessionDraft(null, trainings),
	trainingId: 1,
	trainerId: 't-1',
	date: '2027-01-13',
	time: '18:00'
};

const capacities = (draft: SessionDraft, status: 'draft' | 'pending' = 'pending') => {
	const { on_site_seats, remote_seats, shared_seats } = sessionPayload(draft, status, trainings);
	return [on_site_seats, remote_seats, shared_seats];
};

describe('capacités envoyées selon la participation choisie', () => {
	it.each([
		['on-site', true, [12, null, null]],
		['remote', true, [null, 30, null]],
		['both', false, [12, 30, null]],
		['both', true, [null, null, 20]],
		[null, true, [null, null, null]]
	] as const)('%s, total commun %s', (format, shared, expected) => {
		// Les autres nombres restent saisis dans la modale, mais ne partent pas.
		const draft = {
			...complete,
			format,
			shared,
			onSiteSeats: 12,
			remoteSeats: 30,
			sharedSeats: 20
		};
		expect(capacities(draft)).toEqual(expected);
	});

	it.each([
		[10, null, null],
		[null, 5, null],
		[10, 0, null],
		[null, null, 8],
		[null, null, null]
	])('rouvre et réenregistre sans rien changer : %s / %s / %s', (onSite, remote, shared) => {
		const draft = sessionDraft(
			{ ...slot, on_site_seats: onSite, remote_seats: remote, shared_seats: shared },
			trainings
		);
		expect(capacities(draft)).toEqual([onSite, remote, shared]);
	});

	it("garde la participation d'un brouillon sans nombre de places", () => {
		expect(capacities({ ...complete, format: 'both', shared: true }, 'draft')).toEqual([
			null,
			null,
			0
		]);
	});
});

describe('textes de la session', () => {
	it('ne recopie pas ceux du catalogue', () => {
		const draft = sessionDraft(slot, trainings);
		expect([draft.name, draft.description]).toEqual(['', '']);
		expect(sessionPayload(draft, 'pending', trainings)).toMatchObject({
			custom_name: null,
			custom_description: null
		});
	});

	it('garde un texte propre, et revient au catalogue quand on le vide', () => {
		const draft = sessionDraft({ ...slot, name: 'Svelte avancé' }, trainings);
		expect(sessionPayload(draft, 'pending', trainings).custom_name).toBe('Svelte avancé');
		expect(sessionPayload({ ...draft, name: ' ' }, 'pending', trainings).custom_name).toBeNull();
	});
});

describe('contrôle de la saisie', () => {
	it('signale chaque information manquante', () => {
		expect(Object.keys(sessionErrors(sessionDraft(null, trainings), 'pending'))).toEqual([
			'training',
			'trainer',
			'date',
			'time',
			'onSiteSeats'
		]);
	});

	it('laisse un brouillon sans places', () => {
		expect(sessionErrors(complete, 'draft')).toEqual({});
		expect(sessionErrors({ ...complete, format: null }, 'draft')).toEqual({});
	});

	it('exige une modalité et au moins une place pour planifier', () => {
		expect(sessionErrors({ ...complete, format: null }, 'pending')).toHaveProperty('format');
		expect(sessionErrors({ ...complete, onSiteSeats: 0 }, 'pending')).toHaveProperty('onSiteSeats');
		const both = { ...complete, format: 'both' as const, shared: false };
		expect(sessionErrors({ ...both, onSiteSeats: 0, remoteSeats: 0 }, 'pending')).toHaveProperty(
			'onSiteSeats'
		);
		expect(sessionErrors({ ...both, onSiteSeats: 0, remoteSeats: 5 }, 'pending')).toEqual({});
		expect(sessionErrors({ ...both, onSiteSeats: 5 }, 'pending')).toHaveProperty('remoteSeats');
	});

	it.each([-1, 1.5])('refuse %s place', (seats) => {
		expect(sessionErrors({ ...complete, onSiteSeats: seats }, 'draft')).toHaveProperty(
			'onSiteSeats'
		);
	});
});

describe('horaire', () => {
	it("se lit et s'enregistre à l'heure de Paris", () => {
		const draft = sessionDraft(slot, trainings);
		expect([draft.date, draft.time]).toEqual(['2027-01-13', '18:00']);
		expect(new Date(sessionPayload(draft, 'pending', trainings).start).toISOString()).toBe(
			slot.start
		);
	});

	it("annonce le jour et l'heure de fin", () => {
		expect(scheduleLabel({ date: '2027-01-13', time: '18:00', duration: 1.5 })).toBe(
			'Mercredi 13 janvier 2027, de 18:00 à 19:30'
		);
		expect(scheduleLabel({ date: '2027-01-13', time: '23:00', duration: 2 })).toMatch(
			/à 01:00 le lendemain$/
		);
		expect(scheduleLabel({ date: '', time: '18:00', duration: 2 })).toBe('');
	});

	it.each([
		[0.5, '30 min'],
		[1, '1 h'],
		[1.25, '1 h 15'],
		[2.5, '2 h 30']
	])('écrit %s en %s', (hours, label) => {
		expect(durationLabel(hours)).toBe(label);
	});
});
