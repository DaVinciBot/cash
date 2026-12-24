import { checkHealth, healthFromBadge } from '#lib/server/services.js';
import { describe, expect, it } from 'vitest';

const badge = (label: string) => `<svg><g><text>Status</text><text>${label}</text></g></svg>`;

describe('état des services (cash#111)', () => {
	it('lit le badge Kuma', () => {
		expect(healthFromBadge(badge('Up'))).toBe('operational');
		expect(healthFromBadge(badge('Down'))).toBe('unavailable');
		expect(healthFromBadge(badge('Maintenance'))).toBe('unavailable');
		expect(healthFromBadge(badge('Pending'))).toBe('pending');
		expect(healthFromBadge('<svg></svg>')).toBe('unknown');
	});

	it("ne sonde pas un service que l'association n'héberge pas", async () => {
		let called = false;
		const fetcher = (() => {
			called = true;
			return Promise.resolve(new Response(badge('Up')));
		}) as typeof fetch;
		await expect(checkHealth(null, fetcher)).resolves.toBe('external');
		expect(called).toBe(false);
	});

	it('reste lisible quand Kuma ne répond pas', async () => {
		const failing = (() => Promise.reject(new Error('timeout'))) as typeof fetch;
		const notFound = (() => Promise.resolve(new Response('', { status: 404 }))) as typeof fetch;
		await expect(checkHealth(3, failing)).resolves.toBe('unknown');
		await expect(checkHealth(3, notFound)).resolves.toBe('unknown');
	});
});
