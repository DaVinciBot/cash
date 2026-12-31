// Demandes d'excuse d'absence — règles partagées par le formulaire (navigateur)
// et par l'action serveur. Aucune I/O ici : la base revérifie le créneau, le
// motif et le dossier du justificatif par ses contraintes CHECK, ce module ne
// fait que les dire plus tôt et en français, sous le champ concerné.

/** Texte exact de l'attestation que le membre coche. */
export const ABSENCE_ATTESTATION =
	'Je certifie que je ne suis pas en alternance et que je ne cherche pas à me faire excuser un cours noté, de sport ou de semaine soft skills.';

/**
 * cash#142 — attestation que coche le créateur d'une demande pour d'autres
 * membres : le membre concerné n'a rien à faire.
 */
export const ABSENCE_ATTESTATION_FOR_OTHERS =
	"Je certifie que les membres concernés ne sont pas en alternance et qu'ils ne cherchent pas à se faire excuser un cours noté, de sport ou de semaine soft skills.";

/**
 * Le circuit, dans l'ordre (cash#141) : le CDP du projet valide ou refuse,
 * puis le Secrétaire tranche. Un projet `skip_review` (Asso, Bureau…) envoie
 * directement chez le Secrétaire.
 */
export const ABSENCE_STATUSES = [
	'pending_cdp',
	'refused_cdp',
	'pending',
	'approved',
	'refused'
] as const;

export type AbsenceStatus = (typeof ABSENCE_STATUSES)[number];

export const ABSENCE_STATUS_LABELS: Record<AbsenceStatus, string> = {
	pending_cdp: 'En attente du CDP',
	refused_cdp: 'Refusée par le CDP',
	pending: 'En attente du Secrétaire',
	approved: 'Validée',
	refused: 'Refusée'
};

export const ABSENCE_STATUS_CLASSES: Record<AbsenceStatus, string> = {
	pending_cdp: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
	refused_cdp: 'bg-red-500/15 text-red-300 ring-red-500/30',
	pending: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
	approved: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
	refused: 'bg-red-500/15 text-red-300 ring-red-500/30'
};

/** États où la demande attend encore quelqu'un : le membre peut l'annuler. */
export const ABSENCE_OPEN_STATUSES: readonly AbsenceStatus[] = ['pending_cdp', 'pending'];

/** Couple (projet, membre) pour lequel l'utilisateur peut créer une demande. */
export interface AbsenceTarget {
	projectId: number;
	projectName: string;
	skipReview: boolean;
	profileId: string;
	email: string;
}

/** Projets proposés dans le formulaire, chacun avec les membres que l'on peut y viser. */
export interface AbsenceProjectChoice {
	id: number;
	name: string;
	skipReview: boolean;
	members: { id: string; email: string; name: string }[];
}

/** Regroupe les couples (projet, membre) par projet, dans l'ordre reçu. */
export function groupTargets(targets: AbsenceTarget[]): AbsenceProjectChoice[] {
	const byProject = new Map<number, AbsenceProjectChoice>();
	for (const target of targets) {
		let project = byProject.get(target.projectId);
		if (!project) {
			project = {
				id: target.projectId,
				name: target.projectName,
				skipReview: target.skipReview,
				members: []
			};
			byProject.set(target.projectId, project);
		}
		const { firstName, lastName } = nameFromEmail(target.email);
		project.members.push({
			id: target.profileId,
			email: target.email,
			name: [firstName, lastName].filter(Boolean).join(' ') || target.email
		});
	}
	return [...byProject.values()];
}

/** Mêmes limites que le bucket `absence-proofs`. */
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;

/** Types acceptés, avec l'extension du fichier rangé dans le bucket. */
export const PROOF_EXTENSIONS: Record<string, string> = {
	'application/pdf': 'pdf',
	'image/png': 'png',
	'image/jpeg': 'jpg'
};

export interface AbsenceRequestInput {
	projectId: string;
	/** Membres concernés ; le membre lui-même quand il demande pour lui. */
	requesterIds: string[];
	date: string;
	startTime: string;
	endTime: string;
	reason: string;
	attested: boolean;
}

export type AbsenceRequestErrors = Partial<Record<keyof AbsenceRequestInput, string>>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Date ISO réelle : le motif seul laisserait passer un 30 février, que
 * Postgres refuserait avec une erreur illisible pour le membre.
 */
function isRealDate(value: string): boolean {
	if (!DATE_PATTERN.test(value)) {
		return false;
	}
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Erreurs par champ ; un objet vide signifie que la demande peut partir. */
export function absenceRequestErrors(input: AbsenceRequestInput): AbsenceRequestErrors {
	const errors: AbsenceRequestErrors = {};

	if (!input.projectId) {
		errors.projectId = "Choisis le projet auquel l'absence est liée.";
	}

	if (input.requesterIds.length === 0) {
		errors.requesterIds = 'Choisis au moins un membre.';
	}

	if (!input.date) {
		errors.date = "Indique la date de l'absence.";
	} else if (!isRealDate(input.date)) {
		errors.date = "Cette date n'est pas valide.";
	}

	if (!input.startTime) {
		errors.startTime = "Indique l'heure de début.";
	} else if (!TIME_PATTERN.test(input.startTime)) {
		errors.startTime = "Cette heure n'est pas valide.";
	}

	if (!input.endTime) {
		errors.endTime = "Indique l'heure de fin.";
	} else if (!TIME_PATTERN.test(input.endTime)) {
		errors.endTime = "Cette heure n'est pas valide.";
	} else if (!errors.startTime && input.endTime <= input.startTime) {
		// Comparaison lexicale : sur des `HH:MM` bien formés, elle suit l'ordre
		// chronologique.
		errors.endTime = "L'heure de fin doit être après l'heure de début.";
	}

	if (!input.reason.trim()) {
		errors.reason = "Indique le motif de l'absence.";
	}

	if (!input.attested) {
		errors.attested = "Coche l'attestation pour envoyer la demande.";
	}

	return errors;
}

/** Erreurs de la modification d'une demande : le créneau, le motif, rien d'autre. */
export function absenceEditErrors(
	input: Pick<AbsenceRequestInput, 'date' | 'startTime' | 'endTime' | 'reason'>
): AbsenceRequestErrors {
	const errors = absenceRequestErrors({
		...input,
		projectId: '-',
		requesterIds: ['-'],
		attested: true
	});
	return errors;
}

/** Message d'erreur du justificatif, `null` s'il est acceptable. */
export function proofError(file: File): string | null {
	if (!(file.type in PROOF_EXTENSIONS)) {
		return 'Le justificatif doit être un PDF, un PNG ou un JPEG.';
	}
	if (file.size > PROOF_MAX_BYTES) {
		return 'Le justificatif ne doit pas dépasser 5 Mo.';
	}
	return null;
}

function capitalize(word: string): string {
	return word
		.split('-')
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
		.join('-');
}

/**
 * Prénom et nom déduits d'un mail `prenom.nom@…`, seul format en usage. Un mail
 * sans point ne dit pas où s'arrête le prénom : sa partie locale est rendue
 * telle quelle comme nom, et le mail brut, affiché à côté, permet au
 * Secrétaire de trancher.
 */
export function nameFromEmail(email: string): { firstName: string; lastName: string } {
	const local = email.split('@')[0] ?? '';
	const dot = local.indexOf('.');
	if (dot === -1) {
		return { firstName: '', lastName: local };
	}
	return {
		firstName: capitalize(local.slice(0, dot)),
		lastName: capitalize(local.slice(dot + 1))
	};
}

/**
 * Le justificatif doit être rangé dans le dossier du membre, sous un nom de
 * fichier non vide, sans remontée de dossier.
 */
export function isOwnProofPath(path: string, userId: string): boolean {
	const prefix = `${userId}/`;
	if (!path.startsWith(prefix) || path.length === prefix.length) {
		return false;
	}
	return !path.split('/').includes('..');
}
