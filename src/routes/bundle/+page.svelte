<script lang="ts">
	import { Button, Checkbox } from '@davincibot/components';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import CampusBadge from '#lib/components/cash/CampusBadge.svelte';
	import StateBadge from '#lib/components/cash/StateBadge.svelte';
	import { ORDER_STATE_ICONS } from '#lib/components/cash/stateIcons.js';
	import {
		ORDER_STATE_BADGES,
		REFUSAL_REASON_MIN_LENGTH,
		refusalReasonError
	} from '#lib/types/domain.js';
	import { SvelteSet } from 'svelte/reactivity';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const items = $derived(data.items);

	const selected = new SvelteSet<number>();
	// Panneau de motif ouvert ou non. Il vise la sélection courante, pas un
	// instantané pris à l'ouverture : cocher ou décocher pendant la saisie du
	// motif change bien ce qui sera refusé, comme pour « Créer une commande ».
	let refusing = $state(false);
	let reason = $state('');
	// Pré-regroupement par marchand : le domaine est déjà déduit du lien à la
	// saisie (CMD-F-16). Regrouper la file par domaine est le confort minimal qui
	// évite d'éplucher vingt lignes pour retrouver les trois du même fournisseur.
	// Type explicite : sans lui `$state(true)` s'infère au littéral `true`, et la
	// branche « ne pas grouper » passe pour du code mort.
	let groupByDomain = $state<boolean>(true);

	const chosen = $derived(items.filter((i) => selected.has(i.id)));
	const chosenTotal = $derived(chosen.reduce((sum, i) => sum + i.totalTtc, 0));
	const chosenCampuses = $derived(new SvelteSet(chosen.map((i) => i.campus)));
	const campusConflict = $derived(chosenCampuses.size > 1);

	// Commandes qui acceptent encore la sélection : en attente du trésorier, et
	// vers le même campus (CMD-F-45). Le campus d'une commande est celui de ses items.
	const drafts = $derived(
		data.drafts.filter(
			(d) => d.campus === null || chosenCampuses.size === 0 || chosenCampuses.has(d.campus)
		)
	);
	let target = $state('');
	const targetValid = $derived(drafts.some((d) => String(d.id) === target));

	// Groupes construits en tableau plutôt qu'en Map : la valeur est recalculée
	// entièrement à chaque dépendance, donc aucune réactivité de collection n'est
	// en jeu — et `svelte/prefer-svelte-reactivity` ne distingue pas les deux cas.
	const groups = $derived.by(() => {
		if (!groupByDomain) {
			return [{ key: 'Tous les items', items }];
		}
		const buckets: { key: string; items: typeof items }[] = [];
		for (const item of items) {
			const key = item.domain ?? 'Sans lien';
			const bucket = buckets.find((b) => b.key === key);
			if (bucket) {
				bucket.items.push(item);
			} else {
				buckets.push({ key, items: [item] });
			}
		}
		return buckets.sort(
			(a, b) => b.items.length - a.items.length || a.key.localeCompare(b.key, 'fr')
		);
	});

	function toggle(id: number) {
		if (selected.has(id)) {
			selected.delete(id);
		} else {
			selected.add(id);
		}
	}

	function selectGroup(ids: number[]) {
		const allIn = ids.every((id) => selected.has(id));
		for (const id of ids) {
			if (allIn) {
				selected.delete(id);
			} else {
				selected.add(id);
			}
		}
	}

	const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

	const reasonError = $derived(reason.length > 0 ? refusalReasonError(reason) : null);
	const failure = $derived(form && 'message' in form ? form.message : null);
	const outcome = $derived(
		form && 'refused' in form
			? `${String(form.refused)} item(s) refusé(s).`
			: form && 'fastTracked' in form
				? `${String(form.fastTracked)} item(s) validé(s) en urgence : leur CDP est prévenu par mail.`
				: null
	);
	// #100 — item en attente du CDP dont la validation d'urgence attend confirmation.
	let fastTracking = $state<number | null>(null);

	function waitingDays(iso: string | null): number | null {
		if (!iso) {
			return null;
		}
		return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
	}
</script>

<svelte:head><title>Items à regrouper — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-6xl">
	<header class="mb-6">
		<h1 class="text-2xl font-bold text-white">Items à regrouper</h1>
		<p class="text-dark-light-blue mt-1 text-sm">
			Les commandes en cours, puis les items validés par leur chef de projet, du plus anciennement
			validé au plus récent. Cochez ce qui part chez un même marchand, pour un même campus.
		</p>
	</header>

	<!-- #53 — les commandes à faire avancer et la file à regrouper, sur une seule page. -->
	{#if data.activeOrders.length > 0}
		<div class="mb-8">
			<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
				<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">
					Commandes en cours ({data.activeOrders.length})
				</h2>
				<a class="text-dark-light-blue text-xs hover:underline" href={resolve('/orders')}
					>Toutes les commandes</a
				>
			</div>
			<div class="border-rule overflow-x-auto rounded-lg border">
				<table class="w-full text-sm">
					<thead class="bg-blue-gray/15 text-dark-light-blue text-left text-xs uppercase">
						<tr>
							<th class="px-4 py-2">Commande</th>
							<th class="px-4 py-2">État</th>
							<th class="px-4 py-2">Campus</th>
							<th class="px-4 py-2 text-right">Items</th>
							<th class="px-4 py-2 text-right">Total TTC</th>
						</tr>
					</thead>
					<tbody class="divide-rule divide-y">
						{#each data.activeOrders as order (order.id)}
							<tr class="hover:bg-blue-gray/15">
								<td class="px-4 py-2">
									<a
										class="font-medium text-sky-400 hover:underline"
										href={resolve('/orders/[id]', { id: String(order.id) })}>#{order.id}</a
									>
								</td>
								<td class="px-4 py-2">
									<StateBadge
										badge={ORDER_STATE_BADGES[order.state]}
										icon={ORDER_STATE_ICONS[order.state]}
									/>
								</td>
								<td class="px-4 py-2">
									{#if order.campus}<CampusBadge campus={order.campus} />{/if}
								</td>
								<td class="text-dark-light-blue px-4 py-2 text-right">
									{order.state === 'pending_delivery'
										? `${String(order.receivedCount)} / ${String(order.itemCount)} reçus`
										: order.itemCount}
								</td>
								<td class="text-light-blue px-4 py-2 text-right font-medium">
									{euro.format(order.amountTtc + order.shippingCostTtc)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}

	<h2 class="text-dark-light-blue mb-3 text-sm font-semibold tracking-wide uppercase">
		À regrouper ({items.length})
	</h2>

	{#if failure}
		<p class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
			{failure}
		</p>
	{/if}
	{#if outcome}
		<p
			class="mb-4 rounded-xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300 ring-1 ring-emerald-500/30"
		>
			{outcome}
		</p>
	{/if}

	{#if items.length === 0}
		<p
			class="border-rule text-dark-light-blue/70 rounded-xl border border-dashed px-4 py-12 text-center"
		>
			Aucun item validé en attente de regroupement.
		</p>
	{:else}
		<div
			class="border-rule bg-blue-gray/15 mb-3 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3"
		>
			<label class="text-dark-light-blue flex items-center gap-2 text-sm">
				<Checkbox className="size-4" bind:checked={groupByDomain} />
				Grouper par marchand
			</label>
			<span class="text-dark-light-blue text-sm">
				{selected.size} sélectionné(s) · {euro.format(chosenTotal)}
			</span>

			<div class="ml-auto flex flex-wrap items-center gap-2">
				{#if data.drafts.length > 0}
					<form class="flex items-center gap-2" action="?/add" method="POST" use:enhance>
						{#each chosen as item (item.id)}
							<input name="id" type="hidden" value={item.id} />
						{/each}
						<select
							name="order"
							class="border-rule-strong bg-dark-blue/60 rounded-lg border px-2 py-1 text-sm text-white"
							aria-label="Commande à compléter"
							bind:value={target}
						>
							<option value="">Commande à compléter…</option>
							{#each drafts as draft (draft.id)}
								<option value={String(draft.id)}>
									Commande #{draft.id} · {draft.itemCount} item(s) · {euro.format(draft.amountTtc)}
								</option>
							{/each}
						</select>
						<Button
							disabled={selected.size === 0 || campusConflict || !targetValid}
							size="sm"
							type="submit"
							variant="secondary">Ajouter</Button
						>
					</form>
				{/if}
				<form action="?/create" method="POST" use:enhance>
					{#each chosen as item (item.id)}
						<input name="id" type="hidden" value={item.id} />
					{/each}
					<Button
						disabled={selected.size === 0 || campusConflict}
						size="sm"
						type="submit"
						variant="primary">Créer une commande</Button
					>
				</form>
				<Button
					disabled={selected.size === 0}
					onclick={() => {
						refusing = true;
						reason = '';
					}}
					size="sm"
					variant="danger">Refuser la sélection</Button
				>
			</div>
		</div>

		{#if campusConflict}
			<p
				class="mb-4 rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-300 ring-1 ring-amber-500/30"
			>
				Une commande n'a qu'une destination. Votre sélection mélange deux campus : retirez-en un
				avant de créer la commande (CMD-F-45).
			</p>
		{/if}

		{#if refusing}
			<form
				class="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4"
				action="?/refuse"
				method="POST"
				use:enhance={() =>
					({ update }) => {
						refusing = false;
						reason = '';
						selected.clear();
						return update();
					}}
			>
				{#each chosen as item (item.id)}
					<input name="id" type="hidden" value={item.id} />
				{/each}
				<h2 class="text-sm font-semibold text-red-300">
					{#if chosen.length === 0}
						Aucun item sélectionné
					{:else}
						Refuser {chosen.length === 1 ? 'cet item' : `ces ${String(chosen.length)} items`}
					{/if}
				</h2>
				<p class="text-dark-light-blue mt-1 text-xs">
					Le refus est terminal et se distingue de celui du chef de projet : le membre saura que la
					décision est financière.
				</p>
				<label class="text-dark-light-blue mt-3 block text-sm" for="treso-reason">
					Motif — il sera lu par le membre
				</label>
				<textarea
					id="treso-reason"
					name="reason"
					class="border-rule-strong bg-dark-blue/60 placeholder:text-muted mt-1 w-full rounded-lg border p-2 text-sm text-white"
					placeholder="Ex. : dépense reportée au prochain exercice, enveloppe épuisée."
					rows="3"
					bind:value={reason}></textarea>
				{#if reasonError}
					<p class="mt-1 text-xs text-red-400">{reasonError}</p>
				{/if}
				<div class="mt-3 flex items-center gap-2">
					<Button
						disabled={chosen.length === 0 || reason.trim().length < REFUSAL_REASON_MIN_LENGTH}
						size="sm"
						type="submit"
						variant="danger">Confirmer le refus</Button
					>
					<Button
						onclick={() => {
							refusing = false;
						}}
						size="sm"
						variant="secondary">Annuler</Button
					>
				</div>
			</form>
		{/if}

		{#each groups as group (group.key)}
			<div class="mb-5">
				<div class="mb-2 flex items-center gap-3">
					<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">
						{group.key}
					</h2>
					<span class="text-dark-light-blue/70 text-xs">{group.items.length} item(s)</span>
					<Button
						onclick={() => {
							selectGroup(group.items.map((i) => i.id));
						}}
						size="sm"
						variant="ghost">Tout cocher</Button
					>
				</div>
				<ul class="space-y-2">
					{#each group.items as item (item.id)}
						<li class="border-rule bg-blue-gray/15 rounded-lg border p-3">
							<div class="flex flex-wrap items-start gap-3">
								<Checkbox
									checked={selected.has(item.id)}
									className="mt-1 size-4 shrink-0"
									onchange={() => {
										toggle(item.id);
									}}
								/>
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-2">
										{#if item.link}
											<!-- eslint-disable svelte/no-navigation-without-resolve -- URL marchande externe saisie par le membre -->
											<a
												class="truncate font-medium text-white hover:underline"
												href={item.link}
												rel="noopener noreferrer"
												target="_blank">{item.name}</a
											>
											<!-- eslint-enable svelte/no-navigation-without-resolve -->
										{:else}
											<span class="truncate font-medium text-white">{item.name}</span>
										{/if}
										<CampusBadge campus={item.campus} />
										{#if item.fastTrack}
											<span
												class="rounded-full bg-orange-500/15 px-2 py-0.5 text-xs text-orange-300 ring-1 ring-orange-500/30"
												title="Validé par {item.fastTrack.byName} le {day.format(
													new Date(item.fastTrack.at)
												)}, sans revue du CDP">Validation d'urgence</span
											>
										{/if}
									</div>
									<p class="text-dark-light-blue mt-1 text-sm">
										{item.projectName} · {item.requesterName} · {item.quantity} × {euro.format(
											item.unitPriceTtc
										)} =
										<span class="text-light-blue font-medium">{euro.format(item.totalTtc)}</span>
									</p>
									{#if item.cdpApprovedAt}
										<p class="text-dark-light-blue/70 mt-1 text-xs">
											validé le {day.format(new Date(item.cdpApprovedAt))}
											{#if (waitingDays(item.cdpApprovedAt) ?? 0) >= 1}
												· en attente depuis {waitingDays(item.cdpApprovedAt)} jour(s)
											{/if}
											{#if item.tags.length > 0}
												· {item.tags.join(' · ')}
											{/if}
										</p>
									{/if}
									{#if item.note}
										<p class="bg-dark-blue/40 text-dark-light-blue mt-2 rounded px-2 py-1 text-sm">
											{item.note}
										</p>
									{/if}
								</div>
							</div>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	{/if}

	<!-- #62 — anticiper : les demandes que les CDP n'ont pas encore tranchées. Elles
	     ne se regroupent pas, d'où une section à part, en retrait et sans case. -->
	{#if data.upcoming.length > 0}
		{@const upcomingTotal = data.upcoming.reduce((sum, item) => sum + item.totalTtc, 0)}
		<div class="mt-10">
			<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
				<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">
					À venir : en attente de validation CDP ({data.upcoming.length})
				</h2>
				<span class="text-dark-light-blue text-sm"
					>{euro.format(upcomingTotal)} de décaissements possibles</span
				>
			</div>
			<ul class="space-y-2">
				{#each data.upcoming as item (item.id)}
					<li
						class="border-rule flex flex-wrap items-center gap-3 rounded-2xl border border-dashed px-4 py-3 text-sm"
					>
						<span
							class="rounded-full bg-slate-500/20 px-2 py-0.5 text-xs text-slate-300 ring-1 ring-slate-500/30"
							>En attente du CDP</span
						>
						<span class="min-w-0 flex-1 truncate text-white">{item.name}</span>
						<CampusBadge campus={item.campus} />
						<span class="text-dark-light-blue">{item.projectName} · {item.requesterName}</span>
						<span class="text-light-blue font-medium">{euro.format(item.totalTtc)}</span>
						<span class="text-dark-light-blue/70 text-xs"
							>demandé le {day.format(new Date(item.createdAt))}</span
						>
						<Button
							onclick={() => (fastTracking = fastTracking === item.id ? null : item.id)}
							size="sm"
							variant="secondary">Valider en urgence</Button
						>
						{#if fastTracking === item.id}
							<!-- #100 — la validation d'urgence se confirme : elle se fait à la place du CDP. -->
							<form
								class="w-full rounded-lg border border-orange-500/40 bg-orange-500/5 p-3"
								action="?/fastTrack"
								method="POST"
								use:enhance={() =>
									({ update }) => {
										fastTracking = null;
										return update();
									}}
							>
								<input name="id" type="hidden" value={item.id} />
								<p class="text-sm text-orange-200">
									Valider en urgence « {item.name} » ({euro.format(item.totalTtc)}) sur
									{item.projectName}, sans attendre son CDP ?
								</p>
								<p class="text-dark-light-blue mt-1 text-xs">
									L'item rejoint la file de regroupement avec un badge « Validation d'urgence ». La
									validation est tracée à votre nom, et le CDP du projet est prévenu par mail que la
									dépense a été imputée sur son budget.
								</p>
								<div class="mt-3 flex items-center gap-2">
									<Button size="sm" type="submit" variant="primary">Confirmer la validation</Button>
									<Button onclick={() => (fastTracking = null)} size="sm" variant="secondary"
										>Annuler</Button
									>
								</div>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
