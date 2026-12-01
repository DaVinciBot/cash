<script lang="ts">
	import { Button, Checkbox, FilterChip } from '@davincibot/components';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { CAMPUS_BADGES, type Campus } from '@davincibot/lib';
	import { ITEM_TAGS, type ItemTag } from '#lib/types/domain.js';
	import { promoCodesFor } from '#lib/promoCodes.js';
	import { untrack } from 'svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	interface Line {
		/**
		 * Identité stable de la ligne, purement locale — elle ne part jamais en base.
		 * Sans elle, le `{#each}` se keye sur l'index : retirer une ligne du milieu
		 * décale toutes les suivantes et les champs déjà saisis affichent la valeur
		 * de leur voisine. C'est la même famille de défaut que le n° 15.
		 */
		id: number;
		name: string;
		link: string;
		/**
		 * `bind:value` sur un `<input type="number">` COERCE : Svelte écrit un
		 * nombre, et `null` quand le champ est vidé — jamais une chaîne. Typer ces
		 * deux champs en `string` était un mensonge qui faisait planter le
		 * `.replace()` du calcul de total dès la première saisie, gelant la
		 * réactivité de tout le formulaire (« Ajouter » et « Retirer » compris).
		 */
		unitPrice: number | null;
		quantity: number | null;
		tags: ItemTag[];
		note: string;
	}

	let nextLineId = 0;

	const emptyLine = (): Line => ({
		id: nextLineId++,
		name: '',
		link: '',
		unitPrice: null,
		quantity: 1,
		tags: [],
		note: ''
	});

	// Présélection ponctuelle : un rechargement des données ne doit pas ramener le
	// sélecteur sur le premier projet alors que le membre en a choisi un autre.
	let projectId = $state<number | null>(untrack(() => data.projects.at(0)?.id ?? null));
	let chosenCampus = $state<Campus | ''>('');
	let lines = $state<Line[]>([emptyLine()]);
	let submitting = $state(false);
	// Le navigateur valide seul les champs `required`, mais pas les tags : ce sont
	// des puces, sans champ natif à rendre obligatoire. On le fait à l'envoi, et
	// on ne souligne les lignes fautives qu'après une première tentative.
	let attempted = $state(false);
	const untagged = $derived(lines.filter((line) => line.tags.length === 0).map((line) => line.id));
	const clientMessage = $derived(
		attempted && untagged.length > 0
			? "Choisissez au moins un tag d'équipe pour chaque composant."
			: null
	);

	const project = $derived(data.projects.find((p) => p.id === projectId) ?? null);

	// CMD-F-46 : la question n'est obligatoire que si elle se pose. Quand le projet et
	// le profil concordent — ou que l'un des deux seulement porte un campus — la
	// destination se déduit et sert de valeur par défaut, mais le membre peut
	// toujours la changer.
	const needsCampusChoice = $derived(project?.needsChoice ?? true);
	const effectiveCampus = $derived<Campus | null>(
		chosenCampus || (needsCampusChoice ? null : (project?.campus ?? null))
	);

	/**
	 * Un champ numérique vidé vaut `null` : on le lit comme zéro plutôt que de
	 * laisser `NaN` contaminer la somme et afficher un total illisible.
	 */
	const lineTotal = (line: Line) => (line.unitPrice ?? 0) * (line.quantity ?? 0);

	const total = $derived(
		lines.reduce((sum, line) => {
			const amount = lineTotal(line);
			return sum + (Number.isFinite(amount) ? amount : 0);
		}, 0)
	);

	// L'indicateur est purement informatif : côté membre, un budget insuffisant ne
	// bloque JAMAIS la demande (CMD-F-52). Le point de contrôle est placé là où la
	// dépense s'engage réellement, chez le trésorier (CMD-F-53).
	const budget = $derived(project?.budget ?? null);
	const remainingAfter = $derived(budget ? budget.remainingTtc - total : null);
	const overBudget = $derived(remainingAfter !== null && remainingAfter < 0);

	function addLine() {
		lines = [...lines, emptyLine()];
	}

	/**
	 * CMD-F-03 : retirer la DERNIÈRE ligne la réinitialise au lieu de la supprimer.
	 * Sans ça le formulaire se retrouve sans aucune ligne — c'est le défaut n° 15,
	 * où le membre perdait sa saisie en vidant son panier.
	 */
	function removeLine(id: number) {
		if (lines.length === 1) {
			lines = [emptyLine()];
			return;
		}
		lines = lines.filter((line) => line.id !== id);
	}

	function toggleTag(line: Line, tag: ItemTag) {
		line.tags = line.tags.includes(tag) ? line.tags.filter((t) => t !== tag) : [...line.tags, tag];
	}

	function matchingPartner(link: string) {
		try {
			const labels = new URL(link).hostname
				.toLowerCase()
				.replace(/^www\./, '')
				.split('.');
			return data.partnerships.find((partner) =>
				partner.domains.some((domain) => labels.includes(domain.toLowerCase()))
			);
		} catch {
			return undefined;
		}
	}

	const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
	const today = new Date().toISOString().slice(0, 10);
</script>

<svelte:head><title>Faire une commande — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-5xl">
	<header class="mb-6">
		<h1 class="text-2xl font-bold text-white">Faire une commande</h1>
		<p class="text-dark-light-blue mt-1 text-sm">
			Ajoutez autant de lignes que nécessaire et envoyez le tout en une fois. Chaque ligne devient
			un item indépendant, que vous suivrez depuis « Mes items ».
		</p>
	</header>

	{#if data.projects.length === 0}
		<p
			class="border-rule text-dark-light-blue/70 rounded-xl border border-dashed px-4 py-12 text-center"
		>
			Vous n'êtes rattaché à aucun projet. Demandez à votre chef de projet de vous ajouter.
		</p>
	{:else}
		{#if data.partnerships.length > 0}
			<details class="border-rule-strong bg-blue-gray/15 mb-4 overflow-hidden rounded-xl border">
				<summary
					class="hover:bg-blue-gray/25 focus-visible:ring-light-blue/60 flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2"
				>
					<span
						class="border-rule-strong bg-dark-blue/60 text-light-blue flex size-9 shrink-0 items-center justify-center rounded-lg border text-lg font-bold"
						aria-hidden="true">%</span
					>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-semibold text-white">
							Profitez des avantages négociés
							<span
								class="ml-1 rounded-full bg-sky-500/15 px-2 py-0.5 align-middle text-xs font-medium text-sky-300 ring-1 ring-sky-500/30"
							>
								{data.partnerships.length}
							</span>
						</span>
						<span class="text-dark-light-blue mt-0.5 block truncate text-xs">
							{data.partnerships.map((p) => p.name).join(', ')}
						</span>
					</span>
					<span class="text-light-blue text-s font-medium">Voir les offres</span>
				</summary>
				<ul class="border-rule grid gap-2 border-t p-3 sm:grid-cols-2">
					{#each data.partnerships as partner (partner.id)}
						<li class="border-rule bg-blue-gray/15 rounded-lg border px-3 py-2">
							<div class="flex flex-wrap items-baseline justify-between gap-x-3">
								<h3 class="text-sm font-medium text-white">{partner.name}</h3>
								<span class="text-dark-light-blue/70 text-xs">{partner.schoolYearLabel}</span>
							</div>
							<p class="text-dark-light-blue mt-1 text-sm whitespace-pre-line">
								{partner.notes || 'Aucun avantage détaillé pour le moment.'}
							</p>
						</li>
					{/each}
				</ul>
			</details>
		{/if}

		{#if clientMessage ?? form?.message}
			<p
				class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30"
				role="alert"
			>
				{clientMessage ?? form?.message}
			</p>
		{/if}

		<form
			enctype="multipart/form-data"
			method="POST"
			use:enhance={({ cancel }) => {
				attempted = true;
				if (untagged.length > 0) {
					cancel();
					return;
				}
				submitting = true;
				return async ({ update }) => {
					await update();
					submitting = false;
				};
			}}
		>
			<div class="mb-4 grid gap-4 sm:grid-cols-2">
				<label class="block">
					<span class="text-dark-light-blue mb-1 block text-sm font-medium">Projet</span>
					<select
						name="project_id"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 w-full rounded-xl border p-2.5 focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						required
						bind:value={projectId}
					>
						{#each data.projects as p (p.id)}
							<option value={p.id}>{p.name}</option>
						{/each}
					</select>
				</label>

				<div class="block">
					<span class="text-dark-light-blue mb-1 block text-sm font-medium"
						>Campus de livraison</span
					>
					<!--
						CMD-F-46 : en cas de divergence, la question va à la personne qui demande à
						se faire livrer et l'item ne peut pas être créé tant qu'elle n'a pas été
						tranchée. Sinon le campus déduit est présélectionné, mais reste modifiable.
					-->
					<select
						name="campus"
						class="bg-dark-blue/60 w-full rounded-lg border p-2.5 text-white {needsCampusChoice
							? 'border-amber-500/60'
							: 'border-rule-strong'}"
						onchange={(e) => {
							chosenCampus = e.currentTarget.value as Campus | '';
						}}
						required
						value={effectiveCampus ?? ''}
					>
						<option disabled value="">À choisir…</option>
						{#each Object.entries(CAMPUS_BADGES) as [value, badge] (value)}
							<option {value}>{badge.label}</option>
						{/each}
					</select>
					{#if needsCampusChoice}
						<p class="mt-1 text-xs text-amber-300">
							{#if project?.diverges}
								Votre campus et celui du projet diffèrent : indiquez où vous voulez être livré.
							{:else}
								Ni le projet ni votre profil ne portent de campus : indiquez la destination.
							{/if}
						</p>
					{/if}
				</div>
			</div>

			{#if budget}
				<!-- CMD-F-06 / CMD-F-50 : signalé au membre, jamais bloquant (CMD-F-52). -->
				<div
					class="mb-4 rounded-lg px-4 py-3 text-sm {overBudget
						? 'bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/30'
						: 'bg-blue-gray/15 text-dark-light-blue ring-rule ring-1'}"
				>
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span>
							Budget <span class="font-medium">{budget.name}</span> :
							{euro.format(budget.allocatedTtc)} prévus, {euro.format(budget.consumedTtc)} engagés,
							{euro.format(budget.requestedTtc)} déjà demandés.
						</span>
						<span class="font-medium">
							Reste après ce panier : {euro.format(remainingAfter ?? 0)}
						</span>
					</div>
					{#if overBudget}
						<p class="mt-2">
							Ce panier dépasse l'enveloppe du projet. Votre demande part quand même — la trésorerie
							sera alertée et tranchera au moment de commander.
						</p>
					{/if}
				</div>
			{/if}

			<div class="space-y-3">
				{#each lines as line, index (line.id)}
					{@const partner = matchingPartner(line.link)}
					<fieldset class="border-rule bg-blue-gray/15 rounded-2xl border p-4 sm:p-5">
						<legend class="text-dark-light-blue/70 px-2 text-xs">Composant {index + 1}</legend>

						<div class="grid gap-3 sm:grid-cols-12">
							<label class="sm:col-span-5">
								<span class="text-dark-light-blue mb-1 block text-xs">Nom</span>
								<input
									name="name"
									class="border-rule-strong bg-dark-blue/60 w-full rounded-lg border p-2 text-white"
									placeholder="Résistance 10 kΩ 1 %"
									required
									bind:value={line.name}
								/>
							</label>
							<label class="sm:col-span-4">
								<span class="text-dark-light-blue mb-1 block text-xs">Lien</span>
								<input
									name="link"
									class="border-rule-strong bg-dark-blue/60 w-full rounded-lg border p-2 text-white"
									placeholder="https://eu.mouser.com/…"
									required
									type="url"
									bind:value={line.link}
								/>
								{#if partner}
									<div class="mt-1 flex items-center gap-1.5">
										<span class="text-xs text-emerald-300">
											Partenaire : {partner.name} · {partner.schoolYearLabel}
										</span>
										{#if partner.notes}
											<span class="group relative inline-flex">
												<button
													aria-label={`Avantages chez ${partner.name}`}
													aria-describedby={`partner-benefits-${line.id}`}
													class="border-rule-strong text-dark-light-blue focus-visible:ring-light-blue/60 inline-flex size-5 items-center justify-center rounded-full border text-xs hover:text-white focus:outline-none focus-visible:ring-2"
													type="button"
												>
													i
												</button>
												<span
													id={`partner-benefits-${line.id}`}
													class="border-rule-strong bg-dark-blue text-light-blue absolute top-full left-0 z-20 mt-2 hidden w-64 rounded-lg border p-3 text-xs leading-5 whitespace-pre-line shadow-xl group-focus-within:block group-hover:block"
													role="tooltip"
												>
													{partner.notes}
												</span>
											</span>
										{/if}
									</div>
								{/if}
							</label>
							<label class="sm:col-span-2">
								<!-- CMD-F-37 : le membre recopie le prix affiché sur le site, TTC, sans conversion. -->
								<span class="text-dark-light-blue mb-1 block text-xs">Prix unitaire TTC</span>
								<input
									name="unit_price_ttc"
									class="border-rule-strong bg-dark-blue/60 w-full rounded-lg border p-2 text-white"
									min="0"
									placeholder="0,00"
									required
									step="0.01"
									type="number"
									bind:value={line.unitPrice}
								/>
							</label>
							<label class="sm:col-span-1">
								<span class="text-dark-light-blue mb-1 block text-xs">Qté</span>
								<input
									name="quantity"
									class="border-rule-strong bg-dark-blue/60 w-full rounded-lg border p-2 text-white"
									min="1"
									required
									step="1"
									type="number"
									bind:value={line.quantity}
								/>
							</label>
						</div>

						{#each promoCodesFor(line.link, data.promoCodes, today) as promo (promo.id)}
							<!-- #98 — un code existe pour ce site : le dire avant la commande, pas après. -->
							<p
								class="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-500/30"
								role="note"
							>
								L'association dispose d'un code promo pour {promo.supplier} :
								<span class="font-mono font-semibold text-white">{promo.code}</span>
								({promo.discount}{promo.conditions ? ` — ${promo.conditions}` : ''}). Indiquez-le en
								note pour la trésorerie.
							</p>
						{/each}

						<div class="mt-3 grid gap-3 sm:grid-cols-12">
							<div class="sm:col-span-4">
								<span class="text-dark-light-blue mb-1 block text-xs">Tags de l'équipe</span>
								<div
									class="flex flex-wrap gap-2 rounded-lg {attempted && untagged.includes(line.id)
										? 'ring-1 ring-red-500/60 ring-offset-4 ring-offset-transparent'
										: ''}"
								>
									{#each ITEM_TAGS as tag (tag)}
										<FilterChip
											onclick={() => {
												toggleTag(line, tag);
											}}
											pressed={line.tags.includes(tag)}
										>
											{tag}
										</FilterChip>
									{/each}
								</div>
								<input name="tags" type="hidden" value={JSON.stringify(line.tags)} />
							</div>
							<label class="sm:col-span-8">
								<!--
									CMD-F-0B : c'est par la note que passe une demande de livraison à une
									autre adresse que celle du campus. Une destination utilisée une seule
									fois n'a rien à gagner à être structurée.
								-->
								<span class="text-dark-light-blue mb-1 block text-xs">
									Note (référence exacte, urgence, variante acceptable, adresse de livraison
									exceptionnelle…)
								</span>
								<input
									name="note"
									class="border-rule-strong bg-dark-blue/60 w-full rounded-lg border p-2 text-white"
									bind:value={line.note}
								/>
							</label>
						</div>

						<!-- #63 — BOM, projet KiCad, devis : un fichier par composant. Le champ
						     reste présent même vide, pour que chaque fichier retrouve sa ligne. -->
						<label class="mt-3 block">
							<span class="text-dark-light-blue mb-1 block text-xs">
								Pièce jointe (facultative : BOM, fichier KiCad, PDF, 20 Mo maximum)
							</span>
							<input
								name="attachment"
								class="text-dark-light-blue file:border-rule-strong file:bg-dark-blue/60 file:text-light-blue text-xs file:mr-3 file:rounded-lg file:border file:px-3 file:py-1.5"
								accept={data.attachmentAccept}
								type="file"
							/>
						</label>

						<div class="mt-3 flex items-center justify-between">
							<span class="text-dark-light-blue text-sm">
								Total ligne : {euro.format(lineTotal(line))}
							</span>
							<Button
								onclick={() => {
									removeLine(line.id);
								}}
								size="sm"
								variant="danger-ghost">Retirer</Button
							>
						</div>
					</fieldset>
				{/each}
			</div>

			{#if data.treasurer}
				<!-- #100 — le trésorier peut valider sa propre demande sans attendre le CDP. -->
				<label
					class="mt-4 flex items-start gap-2 rounded-lg bg-orange-500/5 px-4 py-3 text-sm ring-1 ring-orange-500/30"
				>
					<Checkbox name="fast_track" className="mt-0.5 size-4" value="1" />
					<span>
						<span class="text-orange-200">Valider en urgence</span>
						<span class="text-dark-light-blue block text-xs">
							La demande part directement dans la file de regroupement, avec un badge « Validation
							d'urgence ». La validation est tracée à votre nom et le CDP du projet est prévenu par
							mail.
						</span>
					</span>
				</label>
			{/if}

			<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
				<Button onclick={addLine} size="md" variant="secondary">+ Ajouter un composant</Button>
				<div class="flex items-center gap-4">
					<span class="text-lg font-medium text-white">Total : {euro.format(total)}</span>
					<Button href={resolve('/')} size="md" variant="secondary">Annuler</Button>
					<Button
						disabled={submitting || !effectiveCampus}
						size="md"
						type="submit"
						variant="primary">{submitting ? 'Envoi…' : 'Envoyer la demande'}</Button
					>
				</div>
			</div>
		</form>
	{/if}
</section>
