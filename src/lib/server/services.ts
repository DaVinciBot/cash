// Outils de l'association, avec leur état lu sur Uptime Kuma.
//
// `kumaId` est l'identifiant de la sonde Kuma ; `null` pour un service que
// l'association n'héberge pas (Notion, GitHub…) : on ne le supervise pas.

/** `external` : service tiers, non supervisé par l'association. */
export type Health = 'operational' | 'unavailable' | 'pending' | 'unknown' | 'external';

interface ServiceDefinition {
	name: string;
	description: string;
	href: string;
	kumaId: number | null;
}

const KUMA_URL = 'https://uptime.davincibot.fr';
const KUMA_TIMEOUT_MS = 3000;

export const SERVICES: ServiceDefinition[] = [
	{
		name: 'DocuSeal',
		description: 'Signez et faites signer vos documents électroniquement.',
		href: 'https://sign.davincibot.fr/',
		kumaId: 3
	},
	{
		name: 'Rallly',
		description: 'Préparez des sondages pour organiser vos réunions et événements.',
		href: 'https://rallly.davincibot.fr/',
		kumaId: 1
	},
	{
		name: 'Overleaf',
		description: 'Rédigez et collaborez sur vos documents LaTeX avec Overleaf.',
		href: 'https://tex.davincibot.fr/',
		kumaId: 183
	},
	{
		name: 'Pangolin',
		description: 'Accédez à Pangolin.',
		href: 'https://pangolin.davincibot.fr/',
		kumaId: 16
	},
	{
		name: 'Vaultwarden',
		description: 'Gérez vos mots de passe et vos secrets en toute sécurité.',
		href: 'https://vault.davincibot.fr/',
		kumaId: 7
	},
	{
		name: 'Documentation DVB',
		description: 'Accédez à la documentation de vos services et applications.',
		href: 'https://docs.davincibot.fr/',
		kumaId: null
	},
	{
		name: 'Notion',
		description: "Accédez aux documents et à l'organisation de vos projets dans Notion.",
		href: 'https://app.notion.com/p/davincibot',
		kumaId: null
	},
	{
		name: 'GitHub',
		description: 'Accédez à nos dépôts et projets sur GitHub.',
		href: 'https://github.com/DaVinciBot',
		kumaId: null
	},
	{
		name: 'Plane',
		description: "Accédez à l'organisation de vos projets et tâches dans Plane.",
		href: 'https://plane.davincibot.fr/',
		kumaId: null
	}
];

/**
 * État d'une sonde d'après son badge Kuma (`/api/badge/:id/status`), un SVG
 * dont le texte vaut `Up`, `Down`, `Pending` ou `Maintenance`. Toute autre
 * réponse, une erreur réseau ou un délai dépassé donnent `unknown` : la page
 * s'affiche toujours, Kuma indisponible ou non.
 */
export function healthFromBadge(svg: string): Health {
	const text = svg.toLowerCase();
	if (text.includes('>up<')) {
		return 'operational';
	}
	if (text.includes('>down<') || text.includes('>maintenance<')) {
		return 'unavailable';
	}
	if (text.includes('>pending<')) {
		return 'pending';
	}
	return 'unknown';
}

export async function checkHealth(kumaId: number | null, fetcher: typeof fetch): Promise<Health> {
	if (kumaId === null) {
		return 'external';
	}
	try {
		const response = await fetcher(`${KUMA_URL}/api/badge/${String(kumaId)}/status`, {
			signal: AbortSignal.timeout(KUMA_TIMEOUT_MS)
		});
		return response.ok ? healthFromBadge(await response.text()) : 'unknown';
	} catch {
		return 'unknown';
	}
}
