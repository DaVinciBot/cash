import { rolesAwaitingMfa } from '#lib/server/mfaRequirement.js';
import { describe, expect, it, vi } from 'vitest';

const client = (result: { data: string[] | null; error: unknown }) =>
	({ rpc: vi.fn().mockResolvedValue(result) }) as unknown as Parameters<typeof rolesAwaitingMfa>[0];

describe('rolesAwaitingMfa', () => {
	it('renvoie les rôles en attente', async () => {
		expect(await rolesAwaitingMfa(client({ data: ['treasurer'], error: null }))).toEqual([
			'treasurer'
		]);
	});

	it('aucun rôle si la fonction manque ou ne renvoie rien', async () => {
		expect(await rolesAwaitingMfa(client({ data: null, error: { code: 'PGRST202' } }))).toEqual([]);
		expect(await rolesAwaitingMfa(client({ data: null, error: null }))).toEqual([]);
	});
});
