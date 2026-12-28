import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
const saveGroups = vi.hoisted(() => vi.fn());

vi.mock('@davincibot/lib', () => ({
	createTrainingSlot: vi.fn((_client: unknown, values: { status: string }) => {
		calls.push(`create:${values.status}`);
		return Promise.resolve({ id: 7 });
	}),
	updateTrainingSlot: vi.fn((_client: unknown, id: number, values: { status: string }) => {
		calls.push(`update:${String(id)}:${values.status}`);
		return Promise.resolve();
	})
}));
vi.mock('#lib/helpers/priorityGroups.js', () => ({
	effectivePriorityExclusive: (exclusive: boolean) => exclusive,
	saveSlotPriorityGroups: saveGroups
}));

import { saveSession } from '../../src/lib/helpers/saveSession';

type Args = Parameters<typeof saveSession>;
const client = {} as Args[0];
const payload = { status: 'pending' } as Args[2];
const reserved = { options: [], groups: ['a:1'], exclusive: true };

beforeEach(() => {
	calls.length = 0;
	saveGroups.mockReset().mockImplementation(() => {
		calls.push('groups');
		return Promise.resolve();
	});
});

describe('enregistrement d’une session', () => {
	it('ne publie une nouvelle session réservée qu’une fois ses groupes écrits', async () => {
		await saveSession(client, null, payload, reserved, vi.fn());
		expect(calls).toEqual(['create:draft', 'groups', 'update:7:pending']);
	});

	it('la laisse en brouillon si les groupes échouent, puis la complète au nouvel essai', async () => {
		const onCreated = vi.fn();
		saveGroups.mockRejectedValueOnce(new Error('réseau'));
		await expect(saveSession(client, null, payload, reserved, onCreated)).rejects.toThrow('réseau');
		expect(calls).toEqual(['create:draft']);
		expect(onCreated).toHaveBeenCalledWith(7);

		await saveSession(client, 7, payload, reserved, onCreated);
		expect(calls).toEqual(['create:draft', 'groups', 'update:7:pending']);
	});

	it('écrit les groupes d’une session existante avant de la publier', async () => {
		await saveSession(client, 3, payload, reserved, vi.fn());
		expect(calls).toEqual(['groups', 'update:3:pending']);
	});

	it('crée directement une session sans groupe', async () => {
		await saveSession(client, null, payload, { ...reserved, groups: [] }, vi.fn());
		expect(calls).toEqual(['create:pending']);
	});

	it('ne touche pas aux groupes illisibles', async () => {
		await saveSession(client, 3, payload, null, vi.fn());
		expect(calls).toEqual(['update:3:pending']);
	});
});
