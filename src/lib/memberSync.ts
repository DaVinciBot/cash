// Synchronisation des membres sur un CSV complet (cash#79).
//
// Le CSV fait foi : qui y figure est membre, avec le nom et le campus du
// fichier ; le compte d'un membre qui n'y figure plus est désactivé
// (`profiles.status = 'disabled'`, comme l'action « Désactiver »). Ses rôles et
// ses rattachements ne sont pas touchés.

export interface AbsentMember {
	id: string;
	email: string;
}

/**
 * Membres absents du CSV, à désactiver. Celui qui lance la synchronisation n'en
 * fait jamais partie (il couperait son propre accès), ni un profil sans email
 * connu, qu'on ne saurait pas comparer, ni un compte déjà désactivé.
 */
export function absentMembers(
	memberIds: Iterable<string>,
	emailById: ReadonlyMap<string, string>,
	csvEmails: ReadonlySet<string>,
	selfId: string | null,
	disabledIds: ReadonlySet<string> = new Set()
): AbsentMember[] {
	const absent: AbsentMember[] = [];
	const seen = new Set<string>();
	for (const id of memberIds) {
		if (seen.has(id) || id === selfId || disabledIds.has(id)) {
			continue;
		}
		seen.add(id);
		const email = emailById.get(id)?.trim().toLowerCase();
		if (!email || csvEmails.has(email)) {
			continue;
		}
		absent.push({ id, email });
	}
	return absent.sort((a, b) => a.email.localeCompare(b.email));
}

/** Texte de la confirmation, avec au plus `shown` adresses citées. */
export function deactivationPrompt(absent: AbsentMember[], shown = 10): string {
	if (absent.length === 0) {
		return '';
	}
	const listed = absent
		.slice(0, shown)
		.map((member) => `- ${member.email}`)
		.join('\n');
	const more = absent.length > shown ? `\n... et ${String(absent.length - shown)} autre(s).` : '';
	const subject =
		absent.length === 1
			? '1 membre absent du CSV va être désactivé'
			: `${String(absent.length)} membres absents du CSV vont être désactivés`;
	return `${subject} :\n${listed}${more}\n\nContinuer ?`;
}
