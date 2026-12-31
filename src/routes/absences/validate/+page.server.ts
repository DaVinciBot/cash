import { rejection } from '#lib/server/audit.js';
import { projectsWithPermission } from '#lib/server/cash.js';
import { text } from '#lib/server/form.js';
import { refusalReasonError } from '#lib/types/domain.js';
import { error, fail, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

// Vue CDP des demandes d'excuse (cash#141). La garde de route
// (`canAccessAdminPath`) ferme l'écran à qui n'a pas
// `absences.requests.review.project` sur au moins un projet ; la base vérifie
// la permission sur le projet de CHAQUE demande, refuse un motif vide et toute
// transition autre que `pending_cdp` → `pending` | `refused_cdp`. Ce qui se joue
// ici est la clarté : un 403 lisible et des messages en français.

/** Projets dont l'utilisateur valide les demandes d'excuse. */
async function reviewedProjects(locals: App.Locals) {
	const { user } = await locals.safeGetSession();
	if (!user?.id) {
		error(401, 'Session expirée.');
	}
	const projects = await projectsWithPermission(
		locals.supabase,
		user.id,
		'absences.requests.review.project'
	);
	if (projects.length === 0) {
		error(403, "La validation des demandes d'excuse est réservée aux CDP.");
	}
	return projects;
}

export const load: PageServerLoad = async ({ locals }) => {
	const projects = await reviewedProjects(locals);
	return { projects: projects.map((project) => ({ id: project.id, name: project.name })) };
};

async function decide(
	{ locals, request }: RequestEvent,
	status: 'pending' | 'refused_cdp',
	failureMessage: string
) {
	await reviewedProjects(locals);

	const form = await request.formData();
	const id = Number(text(form, 'id'));
	if (!Number.isSafeInteger(id) || id <= 0) {
		return fail(400, { message: 'Demande introuvable.' });
	}

	let refusalReason: string | null = null;
	if (status === 'refused_cdp') {
		refusalReason = text(form, 'reason');
		const reasonError = refusalReasonError(refusalReason);
		if (reasonError) {
			return fail(400, { message: reasonError, refusing: id, reason: refusalReason });
		}
	}

	// Le filtre sur l'état distingue une demande déjà traitée par un co-CDP
	// d'une erreur.
	const { data, error: updateError } = await locals.supabase
		.schema('cash')
		.from('absence_request')
		.update({ status, refusal_reason: refusalReason })
		.eq('id', id)
		.eq('status', 'pending_cdp')
		.select('id');

	if (updateError) {
		return fail(400, {
			message: await rejection(locals.supabase, updateError, failureMessage, {
				entityType: 'absence_request',
				entityId: id
			})
		});
	}
	if (data.length === 0) {
		return fail(409, { message: 'Cette demande a déjà été traitée.' });
	}

	return { decided: status };
}

export const actions: Actions = {
	approve: (event) => decide(event, 'pending', "La demande n'a pas pu être validée."),
	refuse: (event) => decide(event, 'refused_cdp', "La demande n'a pas pu être refusée.")
};
