// Demandes d'excuse d'absence — contrôle d'accès des vues CDP et Secrétaire, et
// liste des demandes que l'utilisateur peut créer.
//
// Les listes se lisent depuis le navigateur, dans `cash.absence_request_view`
// (voir `#lib/absenceTable.ts`) : la RLS décide seule de ce que chacun voit.

import type { AbsenceTarget } from '#lib/absences.js';
import type { Database } from '@davincibot/database-types';
import type { SupabaseClient } from '@supabase/supabase-js';

type Client = SupabaseClient<Database>;

/**
 * Le lecteur peut-il traiter les demandes ? Posé à la base plutôt que lu dans
 * `locals.permissions` : celles-ci ne sont remplies que par le load du layout,
 * qui ne tourne pas pour une action de formulaire. Une erreur vaut refus.
 */
export async function isReviewer(supabase: Client): Promise<boolean> {
	const { data, error } = await supabase.rpc('has_permission', {
		p_permission: 'absences.requests.review'
	});
	return !error && data;
}

/**
 * Couples (projet, membre) pour lesquels l'utilisateur peut créer une demande
 * (cash#141, cash#142). La base applique la même règle à l'insertion : cette
 * liste ne fait que proposer ce qui passera. Une erreur vaut liste vide.
 */
export async function absenceTargets(supabase: Client): Promise<AbsenceTarget[]> {
	const { data, error } = await supabase.schema('cash').rpc('absence_request_targets');
	if (error) {
		return [];
	}
	return data.map((row) => ({
		projectId: row.project_id,
		projectName: row.project_name,
		skipReview: row.skip_review,
		profileId: row.profile_id,
		email: row.email
	}));
}
