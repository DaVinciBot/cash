import type { Database } from '@davincibot/database-types';
import type { ADMIN_MENU, EffectivePermission, UserProfile } from '@davincibot/lib';
import type { SupabaseClient, User } from '@supabase/supabase-js';

// Le refresh token ne quitte jamais le service auth : les sites ne voient
// passer que l'access token.
interface ServerSession {
	id: string;
	access_token: string;
	expires_at: number;
	user_id: string;
}

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			supabase: SupabaseClient<Database>;
			session: ServerSession | null;
			user: User | null;
			permissions: EffectivePermission[];
			safeGetSession: () => Promise<{ session: ServerSession | null; user: User | null }>;
		}
		interface PageData {
			session: Pick<ServerSession, 'id' | 'expires_at' | 'user_id'> | null;
			user: User | null;
			userProfile: UserProfile | null;
			permissions: EffectivePermission[];
			/** Un rôle du compte est sans effet tant qu'il n'a pas de second facteur. */
			mfaRequired: boolean;
			supabase?: SupabaseClient<Database>;
			// Groupes compris : `uri` vaut null pour un groupe, qui porte ses entrées dans `sub`.
			menu: typeof ADMIN_MENU;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
