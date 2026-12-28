import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SessionModal from '../../src/lib/components/training/admin/SessionModal.svelte';

const training = {
	training_id: 1,
	name: 'Svelte',
	description: null,
	prerequisites: null,
	category: 'code' as const
};
const groups = [
	{ value: 'a:1', text: 'Pôle code' },
	{ value: 'p:2', text: 'Projet robot' }
];

let modal: Record<string, unknown> | undefined;
afterEach(async () => {
	if (modal) {
		await unmount(modal);
	}
	document.body.innerHTML = '';
});

const settle = async () => {
	await new Promise((resolve) => setTimeout(resolve, 0));
	flushSync();
};
const element = (selector: string) => {
	const found = document.querySelector<HTMLInputElement>(selector);
	if (!found) {
		throw new Error(`Introuvable : ${selector}`);
	}
	return found;
};
const type = (selector: string, value: string) => {
	const input = element(selector);
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
};
const press = (text: string) => {
	const button = Array.from(document.querySelectorAll('button')).find(
		(item) => item.textContent.trim() === text
	);
	if (!button) {
		throw new Error(`Bouton introuvable : ${text}`);
	}
	button.click();
	flushSync();
};
const pick = async (id: string, text: string) => {
	type(`#${id}`, text);
	await settle();
	element(`#${id}-option-0`).click();
	flushSync();
};

async function open(overrides: Record<string, unknown> = {}) {
	const onSave = vi.fn(() => Promise.resolve());
	const onClose = vi.fn();
	modal = mount(SessionModal, {
		target: document.body,
		props: {
			slot: null,
			trainings: [training],
			searchProfiles: () => Promise.resolve([{ value: 't-1', text: 'Alice' }]),
			loadPriority: () => Promise.resolve({ options: groups, groups: [], exclusive: false }),
			onSave,
			onClose,
			...overrides
		}
	});
	await settle();
	return { onSave, onClose };
}

async function fill() {
	await pick('session-training', 'svel');
	await pick('session-trainer', 'ali');
	type('#session-date', '2027-01-13');
	type('#session-time', '18:00');
	type('#session-onSiteSeats', '12');
}

describe('modale de session', () => {
	it('planifie la session saisie, avec ses groupes prioritaires', async () => {
		const { onSave } = await open();
		await fill();
		press('Pôle code');
		press('Planifier la session');
		await settle();
		expect(onSave).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				training_id: 1,
				trainer_id: 't-1',
				on_site_seats: 12,
				remote_seats: null,
				shared_seats: null,
				status: 'pending'
			}),
			expect.objectContaining({ groups: ['a:1'], exclusive: false })
		);
	});

	it("n'envoie rien tant qu'il manque une information, et y place le curseur", async () => {
		const { onSave } = await open();
		press('Planifier la session');
		await settle();
		expect(onSave).not.toHaveBeenCalled();
		expect(document.activeElement?.id).toBe('session-training');
	});

	it("ne touche pas aux groupes qui n'ont pas pu être lus", async () => {
		const { onSave } = await open({ loadPriority: () => Promise.reject(new Error('illisible')) });
		await fill();
		press('Enregistrer le brouillon');
		await settle();
		expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft' }), null);
	});

	it("garde la saisie quand l'enregistrement échoue", async () => {
		await open({ onSave: () => Promise.reject(new Error('réseau')) });
		await fill();
		press('Planifier la session');
		await settle();
		expect(element('[role="alert"]').textContent).toContain('Votre saisie est conservée');
		expect(element('#session-onSiteSeats').value).toBe('12');
	});

	it('se ferme avec Échap, sauf si une saisie serait perdue', async () => {
		const { onClose } = await open();
		const escape = () =>
			element('#session-date').dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
			);
		escape();
		expect(onClose).toHaveBeenCalledOnce();
		type('#session-date', '2027-01-13');
		escape();
		expect(onClose).toHaveBeenCalledOnce();
	});
});
