import { SERVICES, checkHealth } from '#lib/server/services.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ fetch }) => ({
	// Promesses non attendues : SvelteKit les diffuse, la grille s'affiche tout
	// de suite et chaque état arrive quand Kuma répond.
	services: SERVICES.map(({ kumaId, ...service }) => ({
		...service,
		health: checkHealth(kumaId, fetch)
	}))
});
