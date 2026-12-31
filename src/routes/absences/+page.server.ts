import {
	absenceEditErrors,
	absenceRequestErrors,
	groupTargets,
	isOwnProofPath
} from '#lib/absences.js';
import { absenceTargets } from '#lib/server/absences.js';
import { rejection } from '#lib/server/audit.js';
import { text, textAll } from '#lib/server/form.js';
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

// Page membre des demandes d'excuse. Le justificatif ne transite pas par ici :
// le navigateur l'envoie directement au bucket (BODY_SIZE_LIMIT d'adapter-node
// vaut 512 Ko, en dessous des 5 Mo autorisés) et l'action ne reçoit que son
// chemin. Les règles de fond — créneau ordonné, motif non vide, pièce dans le
// dossier de qui la dépose, membre et projet autorisés, état initial — sont
// aussi tenues par la base.

export const load: PageServerLoad = async ({ locals }) => {
	const { user } = await locals.safeGetSession();
	return {
		email: user?.email ?? '',
		// cash#141, cash#142 — projets et membres pour lesquels on peut demander.
		projects: groupTargets(await absenceTargets(locals.supabase))
	};
};

/** Identifiant de demande lu d'un formulaire, `null` s'il est invalide. */
function requestId(form: FormData): number | null {
	const id = Number(text(form, 'id'));
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export const actions: Actions = {
	/**
	 * Une demande par membre choisi, en une seule insertion : la RLS vérifie
	 * chaque ligne, et la première refusée annule tout.
	 */
	create: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		if (!user?.id) {
			error(401, 'Session expirée.');
		}

		const form = await request.formData();
		const values = {
			projectId: text(form, 'project_id'),
			requesterIds: [...new Set(textAll(form, 'requester_id').filter(Boolean))],
			date: text(form, 'date'),
			startTime: text(form, 'start_time'),
			endTime: text(form, 'end_time'),
			reason: text(form, 'reason'),
			attested: text(form, 'attested') === 'on'
		};
		const proofPath = text(form, 'proof_path') || null;

		const errors = absenceRequestErrors(values);
		const projectId = Number(values.projectId);
		if (!errors.projectId && !(Number.isSafeInteger(projectId) && projectId >= 0)) {
			errors.projectId = 'Ce projet est introuvable.';
		}
		if (Object.keys(errors).length > 0) {
			return fail(400, { errors, values });
		}
		if (proofPath && !isOwnProofPath(proofPath, user.id)) {
			return fail(400, { message: 'Justificatif invalide : renvoie le fichier.', values });
		}

		// Ni le mail, ni l'attestation, ni l'état ne sont envoyés : le trigger les
		// pose depuis le compte du membre, l'horloge de la base et le projet.
		const { error: insertError } = await locals.supabase
			.schema('cash')
			.from('absence_request')
			.insert(
				values.requesterIds.map((requesterId) => ({
					requester_id: requesterId,
					project_id: projectId,
					absence_date: values.date,
					start_time: values.startTime,
					end_time: values.endTime,
					reason: values.reason,
					proof_path: proofPath
				}))
			);

		if (insertError) {
			return fail(400, {
				message: await rejection(
					locals.supabase,
					insertError,
					"La demande n'a pas pu être envoyée.",
					{ entityType: 'absence_request' }
				),
				values
			});
		}

		return { created: values.requesterIds.length };
	},

	/**
	 * cash#141 — tant que le CDP n'a pas tranché, le membre (ou le créateur)
	 * corrige le créneau, le motif ou le justificatif. Le projet et les membres
	 * ne changent pas : pour cela, on annule et on recommence.
	 */
	update: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		if (!user?.id) {
			error(401, 'Session expirée.');
		}

		const form = await request.formData();
		const id = requestId(form);
		if (id === null) {
			return fail(400, { message: 'Demande introuvable.' });
		}
		const editValues = {
			date: text(form, 'date'),
			startTime: text(form, 'start_time'),
			endTime: text(form, 'end_time'),
			reason: text(form, 'reason')
		};
		const newProofPath = text(form, 'proof_path') || null;

		const editErrors = absenceEditErrors(editValues);
		if (Object.keys(editErrors).length > 0) {
			return fail(400, { editErrors, editing: id, editValues });
		}
		if (newProofPath && !isOwnProofPath(newProofPath, user.id)) {
			return fail(400, {
				message: 'Justificatif invalide : renvoie le fichier.',
				editing: id,
				editValues
			});
		}

		const { data: current } = await locals.supabase
			.schema('cash')
			.from('absence_request')
			.select('proof_path')
			.eq('id', id)
			.maybeSingle();

		const { data, error: updateError } = await locals.supabase
			.schema('cash')
			.from('absence_request')
			.update({
				absence_date: editValues.date,
				start_time: editValues.startTime,
				end_time: editValues.endTime,
				reason: editValues.reason,
				...(newProofPath ? { proof_path: newProofPath } : {})
			})
			.eq('id', id)
			.eq('status', 'pending_cdp')
			.select('id');

		if (updateError) {
			return fail(400, {
				message: await rejection(
					locals.supabase,
					updateError,
					"La demande n'a pas pu être modifiée.",
					{ entityType: 'absence_request', entityId: String(id) }
				),
				editing: id,
				editValues
			});
		}
		if (data.length === 0) {
			return fail(409, {
				message: 'Cette demande a déjà été traitée par le CDP : elle ne se modifie plus.'
			});
		}

		const previous = current?.proof_path;
		if (newProofPath && previous && previous !== newProofPath) {
			// Best-effort : l'ancienne pièce n'est plus citée. Elle ne part que si
			// elle est dans le dossier de l'utilisateur et qu'aucune autre demande
			// ne la cite (policy du bucket) ; sinon elle reste, sans gêner.
			await locals.supabase.storage.from('absence-proofs').remove([previous]);
		}

		return { updated: true };
	},

	/**
	 * Annulation d'une demande qui attend encore son CDP ou le Secrétaire, par
	 * le membre concerné ou par son créateur. La ligne part d'abord : tant
	 * qu'une demande cite le justificatif, la policy du bucket en interdit la
	 * suppression.
	 */
	cancel: async ({ locals, request }) => {
		const { user } = await locals.safeGetSession();
		if (!user?.id) {
			error(401, 'Session expirée.');
		}

		const id = requestId(await request.formData());
		if (id === null) {
			return fail(400, { message: 'Demande introuvable.' });
		}

		// Le filtre sur l'état double la RLS pour pouvoir distinguer, dans la
		// réponse, une demande tranchée entre-temps d'une erreur.
		const { data, error: deleteError } = await locals.supabase
			.schema('cash')
			.from('absence_request')
			.delete()
			.eq('id', id)
			.in('status', ['pending_cdp', 'pending'])
			.select('id, proof_path');

		if (deleteError) {
			return fail(400, {
				message: await rejection(
					locals.supabase,
					deleteError,
					"La demande n'a pas pu être annulée.",
					{ entityType: 'absence_request', entityId: String(id) }
				)
			});
		}
		if (data.length === 0) {
			return fail(409, { message: 'Cette demande a déjà été traitée.' });
		}

		const proofPath = data[0]?.proof_path;
		if (proofPath) {
			// Best-effort : une pièce restée orpheline ne gêne personne et reste
			// supprimable plus tard. Une pièce partagée par d'autres demandes
			// (créées ensemble pour plusieurs membres) reste en place.
			await locals.supabase.storage.from('absence-proofs').remove([proofPath]);
		}

		return { cancelled: true };
	}
};
