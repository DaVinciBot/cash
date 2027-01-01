import { describe, expect, it } from 'vitest';

import { absentMembers, deactivationPrompt } from '../../src/lib/memberSync';

describe('synchronisation des membres (cash#79)', () => {
	const emails = new Map([
		['a', 'Alice@Example.com'],
		['b', 'bob@example.com'],
		['c', 'carol@example.com'],
		['self', 'me@example.com']
	]);

	it('retient les membres absents du CSV, sans tenir compte de la casse', () => {
		const csv = new Set(['alice@example.com']);
		expect(absentMembers(['a', 'b', 'c', 'b'], emails, csv, null)).toEqual([
			{ id: 'b', email: 'bob@example.com' },
			{ id: 'c', email: 'carol@example.com' }
		]);
	});

	it("n'inclut jamais l'auteur de la synchronisation ni un profil sans email", () => {
		expect(absentMembers(['self', 'ghost'], emails, new Set(), 'self')).toEqual([]);
	});

	it('ignore un compte déjà désactivé', () => {
		expect(absentMembers(['b', 'c'], emails, new Set(), null, new Set(['b']))).toEqual([
			{ id: 'c', email: 'carol@example.com' }
		]);
	});

	it('cite au plus dix adresses dans la confirmation', () => {
		const absent = Array.from({ length: 12 }, (_, index) => ({
			id: String(index),
			email: `m${String(index)}@example.com`
		}));
		const prompt = deactivationPrompt(absent);
		expect(prompt.startsWith('12 membres absents du CSV vont être désactivés')).toBe(true);
		expect(prompt).toContain('... et 2 autre(s).');
		expect(deactivationPrompt(absent.slice(0, 1))).toContain(
			'1 membre absent du CSV va être désactivé'
		);
		expect(deactivationPrompt([])).toBe('');
	});
});
