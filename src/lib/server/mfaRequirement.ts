import type { Database } from '@davincibot/database-types';
import type { SupabaseClient } from '@supabase/supabase-js';

// `my_roles_awaiting_mfa` n'existe pas encore dans la version publiée de
// `@davincibot/database-types` : type à retirer en montant le paquet.
type AwaitingMfaRpc = (name: 'my_roles_awaiting_mfa') => PromiseLike<{
	data: string[] | null;
	error: unknown;
}>;

/**
 * Rôles du compte connecté que la base ignore faute de second facteur.
 *
 * Une erreur vaut « aucun » : c'est le cas tant que la migration n'est pas
 * appliquée, et la base reste seule juge des droits.
 */
export async function rolesAwaitingMfa(supabase: SupabaseClient<Database>): Promise<string[]> {
	const rpc = supabase.rpc.bind(supabase) as unknown as AwaitingMfaRpc;
	const { data, error } = await rpc('my_roles_awaiting_mfa');
	return error ? [] : (data ?? []);
}
