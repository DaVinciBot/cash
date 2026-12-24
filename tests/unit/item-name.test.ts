import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import ItemName from '#lib/components/cash/ItemName.svelte';

const mounted: (() => void)[] = [];

function renderItemName(props: { name: string; link: string | null }): HTMLElement {
	const target = document.createElement('div');
	document.body.appendChild(target);
	const instance = mount(ItemName, { target, props });
	flushSync();
	mounted.push(() => {
		void unmount(instance);
		target.remove();
	});
	return target;
}

afterEach(() => {
	mounted.splice(0).forEach((cleanup) => {
		cleanup();
	});
});

describe("nom d'un item (#148)", () => {
	it('ouvre le lien marchand dans un nouvel onglet', () => {
		const target = renderItemName({ name: 'Moteur NEMA 17', link: 'https://www.mouser.fr/p/1' });

		const link = target.querySelector('a');
		expect(link?.textContent).toBe('Moteur NEMA 17');
		expect(link?.getAttribute('href')).toBe('https://www.mouser.fr/p/1');
		expect(link?.getAttribute('target')).toBe('_blank');
		expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
	});

	it('reste du texte simple sans lien', () => {
		const target = renderItemName({ name: 'Courroie GT2', link: null });

		expect(target.querySelector('a')).toBeNull();
		expect(target.querySelector('span')?.textContent).toBe('Courroie GT2');
	});
});
