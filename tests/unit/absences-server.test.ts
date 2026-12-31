import { describe, expect, it } from 'vitest';

import { absenceTargets, isReviewer } from '#lib/server/absences.js';

// `locals.permissions` n'est rempli que par le load du layout, qui ne tourne pas
// pour une action de formulaire : la vue Secrétaire interroge donc la base.
describe('droit de traitement', () => {
	const client = (answer: { data: boolean | null; error: { message: string } | null }) => {
		const calls: unknown[][] = [];
		const stub = {
			rpc: (...args: unknown[]) => {
				calls.push(args);
				return Promise.resolve(answer);
			}
		};
		return { calls, supabase: stub as unknown as Parameters<typeof isReviewer>[0] };
	};

	it('demande à la base la permission de revue', async () => {
		const { calls, supabase } = client({ data: true, error: null });
		expect(await isReviewer(supabase)).toBe(true);
		expect(calls).toEqual([['has_permission', { p_permission: 'absences.requests.review' }]]);
	});

	it('refuse sur un non ou sur une erreur', async () => {
		expect(await isReviewer(client({ data: false, error: null }).supabase)).toBe(false);
		expect(await isReviewer(client({ data: null, error: { message: 'boom' } }).supabase)).toBe(
			false
		);
	});
});

// cash#141, cash#142 — la liste des membres proposés vient de la base, qui
// applique la même règle à l'insertion.
describe('membres pour lesquels on peut demander', () => {
	const client = (answer: { data: unknown; error: { message: string } | null }) => {
		const calls: unknown[][] = [];
		const stub = {
			schema: (name: string) => ({
				rpc: (...args: unknown[]) => {
					calls.push([name, ...args]);
					return Promise.resolve(answer);
				}
			})
		};
		return { calls, supabase: stub as unknown as Parameters<typeof absenceTargets>[0] };
	};

	it('lit la RPC cash.absence_request_targets', async () => {
		const { calls, supabase } = client({
			data: [
				{
					project_id: 0,
					project_name: 'Asso',
					skip_review: true,
					profile_id: 'p1',
					username: 'alice',
					email: 'alice.martin@edu.devinci.fr'
				}
			],
			error: null
		});
		expect(await absenceTargets(supabase)).toEqual([
			{
				projectId: 0,
				projectName: 'Asso',
				skipReview: true,
				profileId: 'p1',
				email: 'alice.martin@edu.devinci.fr'
			}
		]);
		expect(calls).toEqual([['cash', 'absence_request_targets']]);
	});

	it('renvoie une liste vide sur une erreur', async () => {
		expect(
			await absenceTargets(client({ data: null, error: { message: 'boom' } }).supabase)
		).toEqual([]);
	});
});
