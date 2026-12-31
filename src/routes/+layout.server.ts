import { rolesAwaitingMfa } from '#lib/server/mfaRequirement.js';
import type { Campus, UserProfile, UserProject } from '@davincibot/lib';
import {
	ADMIN_MENU,
	buildLoginUrl,
	canAccessAdminPath,
	filterMenuByPermissions,
	type EffectivePermission,
	type GlobalPermission,
	type ProjectPermission
} from '@davincibot/lib';
import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

interface ProfileRow {
	username: string | null;
	avatar_url: string | null;
	campus: Campus | null;
	permissions: GlobalPermission[] | null;
	profile_global_roles: {
		role: string;
		revoked_at: string | null;
		global_roles: { permissions: GlobalPermission[] | null } | null;
	}[];
	member_of: {
		role: string;
		revoked_at: string | null;
		permissions: ProjectPermission[] | null;
		project: {
			id: number;
			name: string | null;
			campus: Campus | null;
		} | null;
	}[];
}

/** Catalogue `public.project_role_permissions`, indexé par rôle projet. */
type ProjectRoleCatalogue = Map<string, ProjectPermission[]>;

/**
 * Permissions effectives affichables : globales, plus les permissions projet
 * détenues sur AU MOINS UN projet.
 *
 * L'agrégation ne sert qu'au gating d'écran — entrée de menu et garde de route.
 * Elle ne dit rien du périmètre : un CDP d'un seul projet y apparaît avec
 * `orders.items.review.project`, ce qui lui ouvre la file mais ne lui donne
 * aucun droit sur les items des autres projets. Ce découpage-là appartient à la
 * RLS, qui interroge `has_project_permission()` ligne par ligne.
 *
 * Le calcul reprend `has_project_permission()` : permissions du rôle projet,
 * plus les overrides additifs portés par la ligne `member_of`.
 *
 * `awaitingMfa` : rôles que la base ignore tant que le compte n'a pas de second
 * facteur. Les compter ici ouvrirait des écrans dont chaque requête échouerait.
 */
function resolveEffectivePermissions(
	data: ProfileRow,
	projectRoles: ProjectRoleCatalogue,
	awaitingMfa: ReadonlySet<string>
): EffectivePermission[] {
	const set = new Set<EffectivePermission>();
	for (const p of data.permissions ?? []) {
		set.add(p);
	}
	for (const assignment of data.profile_global_roles) {
		if (assignment.revoked_at || awaitingMfa.has(assignment.role)) {
			continue;
		}
		for (const p of assignment.global_roles?.permissions ?? []) {
			set.add(p);
		}
	}
	for (const membership of data.member_of) {
		if (membership.revoked_at) {
			continue;
		}
		for (const p of projectRoles.get(membership.role) ?? []) {
			set.add(p);
		}
		for (const p of membership.permissions ?? []) {
			set.add(p);
		}
	}
	return [...set];
}

export const load: LayoutServerLoad = async ({ locals, depends, url }) => {
	depends('cash:session');

	const { safeGetSession, supabase } = locals;
	const { session, user } = await safeGetSession();

	if (!session) {
		redirect(303, buildLoginUrl(url.href), { external: true });
	}

	let userProfile: UserProfile | null = null;
	let permissions: EffectivePermission[] = [];
	let menu = filterMenuByPermissions(ADMIN_MENU, []);
	let mfaRequired = false;

	if (user?.id) {
		const [profileResult, { data: projectRoleRows }, awaitingMfa] = await Promise.all([
			supabase
				.from('profiles')
				.select(
					'username,avatar_url,campus,permissions, profile_global_roles!profile_global_roles_profile_fkey(role, revoked_at, global_roles(permissions)), member_of!membre_projet_profile_fkey(role, revoked_at, permissions, project(id, name, campus))'
				)
				.eq('id', user.id)
				.single<ProfileRow>(),
			supabase.from('project_role_permissions').select('role, permissions'),
			rolesAwaitingMfa(supabase)
		]);
		mfaRequired = awaitingMfa.length > 0;

		const projectRoles: ProjectRoleCatalogue = new Map(
			(projectRoleRows ?? []).map((row) => [row.role, row.permissions])
		);

		const { data, error } = profileResult;
		if (!error) {
			permissions = resolveEffectivePermissions(data, projectRoles, new Set(awaitingMfa));

			// Un rattachement se révoque, il ne se supprime pas : sans ce filtre un
			// ancien membre continuerait de voir le projet qu'il a quitté.
			const projects: UserProject[] = data.member_of
				.filter((m): m is typeof m & { project: NonNullable<typeof m.project> } =>
					Boolean(!m.revoked_at && m.project)
				)
				.map((m) => ({
					id: m.project.id,
					name: m.project.name ?? '',
					campus: m.project.campus,
					role: m.role
				}));

			userProfile = {
				email: user.email ?? '',
				name: data.username ?? (user.email ? (user.email.split('@').at(0) ?? '') : ''),
				avatar: data.avatar_url ?? 'https://avatar.iran.liara.run/public/boy',
				id: user.id,
				campus: data.campus,
				projects,
				permissions,
				allProjects: null
			};

			const seesEveryProject = (
				[
					'orders.read.all',
					'finance.read',
					'finance.write',
					'members.profile.read.all',
					'members.profile.update.all',
					'stats.read.all'
				] as const
			).some((permission) => permissions.includes(permission));

			if (seesEveryProject) {
				const { data: allProjects, error: projectsError } = await supabase
					.from('projects')
					.select('id, name, campus')
					.is('archived_at', null)
					// Asso (cash#55) : rattachement automatique, absent des choix manuels.
					.filter('auto_membership', 'eq', false)
					.order('name');
				if (!projectsError) {
					userProfile.allProjects = allProjects.map((p) => ({
						value: p.id,
						name: p.name ?? '',
						campus: p.campus
					}));
				}
			}

			// Redirect if the user cannot access this path
			const pathname =
				url.pathname.endsWith('/') && url.pathname !== '/'
					? url.pathname.slice(0, -1)
					: url.pathname;
			if (!canAccessAdminPath(pathname, permissions)) {
				redirect(302, '/unauthorized');
			}
		}

		menu = filterMenuByPermissions(ADMIN_MENU, permissions);
	}

	locals.permissions = permissions;

	return {
		// Jamais de token dans les données de page : le navigateur passe par /api/session/token.
		session: { id: session.id, expires_at: session.expires_at, user_id: session.user_id },
		user,
		userProfile,
		permissions,
		mfaRequired,
		menu
	};
};
