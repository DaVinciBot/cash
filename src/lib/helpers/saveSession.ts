import { effectivePriorityExclusive, saveSlotPriorityGroups } from '#lib/helpers/priorityGroups.js';
import type { SessionPriority, sessionPayload } from '#lib/helpers/sessionForm.js';
import { createTrainingSlot, updateTrainingSlot } from '@davincibot/lib';

type Client = Parameters<typeof createTrainingSlot>[0] &
	Parameters<typeof saveSlotPriorityGroups>[0];

/**
 * Enregistre une session et ses groupes prioritaires.
 *
 * En base, une session sans groupe est ouverte à tous. Les groupes sont donc
 * écrits AVANT que la session soit publiée : une nouvelle session naît en
 * brouillon, et une erreur en route ne laisse jamais une session réservée
 * ouverte à tout le monde.
 *
 * `onCreated` reçoit l'identifiant dès la création, pour qu'un nouvel essai
 * complète la session au lieu d'en créer une seconde.
 */
export async function saveSession(
	supabase: Client,
	slotId: number | null,
	payload: ReturnType<typeof sessionPayload>,
	priority: SessionPriority | null,
	onCreated: (slotId: number) => void
): Promise<void> {
	// Typage local : `priority_exclusive` arrive avec DaVinciBot/Supabased#37.
	// Groupes illisibles : la session garde son réglage.
	const values = priority
		? {
				...payload,
				priority_exclusive: effectivePriorityExclusive(priority.exclusive, priority.groups)
			}
		: payload;
	const hasGroups = priority !== null && priority.groups.length > 0;
	let id = slotId;
	if (id === null) {
		const created = (await createTrainingSlot(
			supabase,
			hasGroups ? { ...values, status: 'draft' } : values
		)) as { id: number };
		id = created.id;
		onCreated(id);
		if (!hasGroups) {
			return;
		}
	}
	if (priority) {
		await saveSlotPriorityGroups(
			supabase,
			id,
			priority.groups,
			new Set(priority.options.map((option) => option.value))
		);
	}
	await updateTrainingSlot(supabase, id, values);
}
