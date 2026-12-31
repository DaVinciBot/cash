// Table des demandes d'excuse, partagée par la page membre, la vue CDP et la vue
// Secrétaire. Elle lit `cash.absence_request_view` depuis le navigateur : la RLS
// décide seule de ce que chacun voit, les filtres ci-dessous ne font que trier.

import { ABSENCE_STATUS_LABELS, type AbsenceStatus } from '#lib/absences.js';
import type { DBInfo, Filter } from '@davincibot/components';
import { getSupabaseBrowserClient } from '@davincibot/lib/supabase';

export const ABSENCE_TABLE_DB: DBInfo = {
	schema: 'cash',
	table: 'absence_request_view',
	key: 'id,requester_id,requester_email,absence_date,start_time,end_time,reason,status,refusal_reason,proof_path,created_at,resolved_at,resolved_by_username,project_id,project_name,created_by,created_by_username,cdp_reviewed_at,cdp_reviewed_by_username,training_slot_id',
	ordering: 'absence_date:desc'
};

/**
 * Filtres d'un écran des demandes.
 *
 * - `statuses` : les états proposés, `active` ceux cochés à l'ouverture (ce qui
 *   reste à traiter sur cet écran) ;
 * - `projects` : un filtre par projet, quand l'écran en couvre plusieurs ;
 * - `scope` : un filtre caché (clause WHERE) sur une colonne booléenne de la
 *   vue, calculée pour le lecteur : `mine` (« Mes demandes ») ou
 *   `cdp_reviewer` (projets dont il est CDP).
 */
export function absenceFilters(options: {
	statuses: readonly AbsenceStatus[];
	active: readonly AbsenceStatus[];
	projects?: { id: number; name: string }[];
	scope?: 'mine' | 'cdp_reviewer';
}): Filter[] {
	const filters: Filter[] = [
		{
			category: 'Statut',
			value: 'status',
			options: options.statuses.map((status) => ({
				value: status,
				name: ABSENCE_STATUS_LABELS[status],
				active: options.active.includes(status)
			}))
		}
	];
	if (options.projects && options.projects.length > 1) {
		filters.push({
			category: 'Projet',
			value: 'project_id',
			options: options.projects.map((project) => ({
				value: String(project.id),
				name: project.name
			}))
		});
	}
	filters.push({ category: 'Date', value: 'absence_date', operator: 'range', options: [] });
	if (options.scope) {
		filters.push({
			category: 'hidden',
			value: options.scope,
			options: [{ name: 'Moi', value: 'true', active: true }]
		});
	}
	return filters;
}

interface ViewRow {
	id: number;
	requester_id: string;
	requester_email: string;
	absence_date: string;
	start_time: string;
	end_time: string;
	reason: string;
	status: AbsenceStatus;
	refusal_reason: string | null;
	proof_path: string | null;
	created_at: string;
	resolved_at: string | null;
	resolved_by_username: string | null;
	project_id: number;
	project_name: string | null;
	created_by: string | null;
	created_by_username: string | null;
	cdp_reviewed_at: string | null;
	cdp_reviewed_by_username: string | null;
	training_slot_id: number | null;
}

/** Demande telle que les cellules l'affichent. */
export interface AbsenceRow {
	id: number;
	requesterId: string;
	email: string;
	date: string;
	startTime: string;
	endTime: string;
	reason: string;
	status: AbsenceStatus;
	refusalReason: string | null;
	proofPath: string | null;
	proofUrl: string | null;
	createdAt: string;
	resolvedAt: string | null;
	resolvedBy: string | null;
	projectId: number;
	projectName: string;
	/** Pseudo du créateur quand il n'est pas le membre concerné (cash#142), `null` sinon. */
	createdBy: string | null;
	createdById: string | null;
	cdpReviewedAt: string | null;
	cdpReviewedBy: string | null;
	/** Demande venue du site de formation (cash#138). */
	fromTraining: boolean;
}

/** Durée de validité des liens vers les justificatifs, en secondes. */
const PROOF_URL_TTL = 600;

/** `HH:MM:SS` renvoyé par Postgres → `HH:MM`. */
export const hm = (time: string) => time.slice(0, 5);

/** Met en forme les lignes de la vue, avec un lien signé vers chaque justificatif, en un appel. */
export async function parseAbsenceRows(rows: unknown[]): Promise<AbsenceRow[]> {
	const list = rows as ViewRow[];
	const paths = [
		...new Set(list.map((row) => row.proof_path).filter((path): path is string => !!path))
	];
	const signed: Record<string, string> = {};
	if (paths.length > 0) {
		const { data } = await getSupabaseBrowserClient()
			.storage.from('absence-proofs')
			.createSignedUrls(paths, PROOF_URL_TTL);
		for (const entry of data ?? []) {
			if (entry.path && entry.signedUrl) {
				signed[entry.path] = entry.signedUrl;
			}
		}
	}
	return list.map((row) => ({
		id: row.id,
		requesterId: row.requester_id,
		email: row.requester_email,
		date: row.absence_date,
		startTime: row.start_time,
		endTime: row.end_time,
		reason: row.reason,
		status: row.status,
		refusalReason: row.refusal_reason,
		proofPath: row.proof_path,
		proofUrl: row.proof_path ? (signed[row.proof_path] ?? null) : null,
		createdAt: row.created_at,
		resolvedAt: row.resolved_at,
		resolvedBy: row.resolved_by_username,
		projectId: row.project_id,
		projectName: row.project_name ?? 'Projet',
		createdBy:
			row.created_by && row.created_by !== row.requester_id
				? (row.created_by_username ?? 'Un membre')
				: null,
		createdById: row.created_by,
		cdpReviewedAt: row.cdp_reviewed_at,
		cdpReviewedBy: row.cdp_reviewed_by_username,
		fromTraining: row.training_slot_id !== null
	}));
}
