<script lang="ts">
	import { Button, Checkbox } from '@davincibot/components';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import CampusBadge from '#lib/components/cash/CampusBadge.svelte';
	import ConfirmDialog from '#lib/components/cash/ConfirmDialog.svelte';
	import HistoryTimeline from '#lib/components/cash/HistoryTimeline.svelte';
	import ItemStateBadge from '#lib/components/cash/ItemStateBadge.svelte';
	import StateBadge from '#lib/components/cash/StateBadge.svelte';
	import { CAMPUS_ICONS, ORDER_STATE_ICONS } from '#lib/components/cash/stateIcons.js';
	import { CAMPUS_BADGES } from '@davincibot/lib';
	import {
		isOrderCancelable,
		isOrderEditable,
		isOrderPassable,
		ORDER_STATE_BADGES,
		SHIPPING_ALLOCATION_LABELS,
		SHIPPING_ALLOCATIONS
	} from '#lib/types/domain.js';
	import { Check, Copy, Paperclip } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const order = $derived(data.order);
	// #147 — même libellé que la liste : site marchand ou « Plusieurs sites ».
	const heading = $derived(
		order.merchant
			? `Commande #${String(order.id)} · ${order.merchant}`
			: `Commande #${String(order.id)}`
	);
	const leaves = $derived(data.leaves);
	const editable = $derived(isOrderEditable(order.state));

	// Amorçage à la déclaration : un `$effect` ne s'exécute qu'après hydratation,
	// et le rendu serveur montrerait un champ de port vide avant de se remplir.
	const seed = untrack(() => data.order);
	let shippingCost = $state(seed.shippingCostTtc.toFixed(2).replace('.', ','));
	let shippingMode = $state<string>(seed.shippingAllocation);
	let copied = $state(false);
	// Feuille visée par la troisième issue de CMD-F-53. Vide = panneau fermé.
	let raising = $state<number | null>(null);
	let raiseAmount = $state('');
	let passing = $state(false);
	let canceling = $state(false);
	// Item dont la réception attend confirmation : le statut « Reçu » ne se
	// retire plus une fois posé, un clic égaré ne doit pas suffire.
	let receiving = $state<{ id: number; name: string } | null>(null);

	const receivedCount = $derived(order.items.filter((i) => i.state === 'received').length);
	const total = $derived(order.amountTtc + order.shippingCostTtc);
	// #97 — ce qui n'a pas été reçu est ce que le fournisseur rembourse, a priori.
	const notReceivedTtc = $derived(
		Math.round(
			order.items.filter((i) => i.state !== 'received').reduce((sum, i) => sum + i.totalTtc, 0) *
				100
		) / 100
	);
	let refundAccountId = $state(untrack(() => data.refundAccountId ?? data.accounts.at(0)?.id));
	// #83 — items de la file à ajouter à cette commande.
	let adding = $state(false);
	const raisingShare = $derived(order.shares.find((s) => s.budgetId === raising) ?? null);

	// Répartition du règlement (TRESO-F-14). Une somme nulle vaut « tout sur le
	// compte courant » et laisse `on_order_ordered` faire comme avant ; dès
	// qu'un montant est saisi, la somme doit tomber exactement sur le dû.
	const settlementRaw = $state<string[]>([]);
	const settlement = $derived(
		settlementRaw.reduce((sum, raw) => {
			const value = Number(raw.replace(',', '.'));
			return sum + (Number.isFinite(value) && value > 0 ? value : 0);
		}, 0)
	);
	const settlementError = $derived(
		settlement > 0 && Math.round(settlement * 100) !== Math.round(total * 100)
	);
	const unallocated = $derived(order.items.filter((i) => i.allocations.length === 0));
	// Le dépassement se lit avant de cliquer : `budget_consumption` compte déjà
	// les quotes-parts de cette commande, même non passée. Attendre le refus
	// DVB06 pour l'annoncer serait une surprise évitable.
	const overdrawn = $derived(order.shares.filter((s) => s.remainingTtc < 0));

	const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });

	const failure = $derived(form && 'message' in form ? form.message : null);

	async function copyAddress() {
		if (!data.address) {
			return;
		}
		await navigator.clipboard.writeText(data.address);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<svelte:head><title>{heading} — DaVinciBot</title></svelte:head>

<section class="mx-auto max-w-5xl">
	<a class="text-dark-light-blue hover:text-light-blue text-sm" href={resolve('/orders')}
		>← Toutes les commandes</a
	>

	<header class="mt-3 mb-6 flex flex-wrap items-center gap-3">
		<h1 class="text-2xl font-bold text-white">{heading}</h1>
		<StateBadge badge={ORDER_STATE_BADGES[order.state]} icon={ORDER_STATE_ICONS[order.state]} />
		{#if order.campus}
			<StateBadge badge={CAMPUS_BADGES[order.campus]} icon={CAMPUS_ICONS[order.campus]} />
		{/if}
		<span class="ml-auto text-lg font-semibold text-white">{euro.format(total)}</span>
	</header>

	{#if failure}
		<p class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
			{failure}
		</p>
	{/if}

	<p class="text-dark-light-blue mb-6 text-sm">
		Année scolaire {order.schoolYearLabel} · créée le {day.format(new Date(order.createdAt))}
		{#if order.orderedAt}· passée le {day.format(new Date(order.orderedAt))}{/if}
		{#if order.deliveredAt}· livrée le {day.format(new Date(order.deliveredAt))}{/if}
		{#if order.items.length > 0}· {receivedCount} / {order.items.length} reçus{/if}
	</p>

	<!-- #93 — les frais de port restent lisibles une fois enregistrés, à côté du total. -->
	<dl
		class="border-rule bg-blue-gray/15 mb-6 flex flex-wrap gap-x-8 gap-y-2 rounded-lg border px-4 py-3 text-sm"
	>
		<div>
			<dt class="text-dark-light-blue/70 text-xs">Items</dt>
			<dd class="text-light-blue">{euro.format(order.amountTtc)}</dd>
		</div>
		<div>
			<dt class="text-dark-light-blue/70 text-xs">Frais de port</dt>
			<dd class="text-light-blue">
				{euro.format(order.shippingCostTtc)}
				<span class="text-dark-light-blue/70 text-xs"
					>({SHIPPING_ALLOCATION_LABELS[order.shippingAllocation].toLowerCase()})</span
				>
			</dd>
		</div>
		<div>
			<dt class="text-dark-light-blue/70 text-xs">Total TTC</dt>
			<dd class="font-semibold text-white">{euro.format(total)}</dd>
		</div>
	</dl>

	{#if data.applicableCodes.length > 0 && isOrderPassable(order.state)}
		<!-- #98 — avant de passer la commande, les codes valables chez ce marchand. -->
		<div
			class="mb-6 rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-200 ring-1 ring-amber-500/30"
			role="note"
		>
			<p class="font-semibold">Code promo disponible pour cette commande</p>
			<ul class="mt-1 space-y-1">
				{#each data.applicableCodes as promo (promo.id)}
					<li>
						{promo.supplier} :
						<span class="font-mono font-semibold text-white">{promo.code}</span>
						({promo.discount}{promo.conditions ? ` — ${promo.conditions}` : ''})
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if data.address}
		<div
			class="border-rule bg-blue-gray/15 mb-6 flex items-start gap-3 rounded-lg border px-4 py-3"
		>
			<pre class="text-dark-light-blue flex-1 text-sm whitespace-pre-wrap">{data.address}</pre>
			<button
				class="hover:text-light-blue relative size-4 shrink-0 cursor-pointer transition-colors {copied
					? 'text-emerald-300'
					: 'text-dark-light-blue'}"
				aria-label="Copier l'adresse de livraison"
				onclick={copyAddress}
				title="Copier l'adresse de livraison"
				type="button"
			>
				<!-- Les deux icônes restent superposées ; on bascule de l'une à l'autre. -->
				<Copy
					class="absolute inset-0 size-4 transition-all duration-300 ease-out {copied
						? 'scale-50 rotate-90 opacity-0'
						: 'scale-100 rotate-0 opacity-100'}"
				/>
				<Check
					class="absolute inset-0 size-4 transition-all duration-300 ease-out {copied
						? 'scale-100 rotate-0 opacity-100'
						: 'scale-50 -rotate-90 opacity-0'}"
				/>
			</button>
		</div>
	{/if}

	<!-- Actions de cycle de vie -->
	<div class="mb-6 flex flex-wrap items-center gap-2">
		{#if isOrderPassable(order.state)}
			<Button
				disabled={order.items.length === 0}
				onclick={() => (passing = !passing)}
				size="md"
				variant="primary"
			>
				Passer la commande
			</Button>
		{/if}
		{#if isOrderCancelable(order.state)}
			<Button onclick={() => (canceling = !canceling)} size="sm" variant="danger"
				>Annuler la commande</Button
			>
		{/if}
	</div>

	<!-- TRESO-F-14 — le règlement peut être scindé sur deux comptes -->
	{#if passing}
		<form
			class="mb-6 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-4"
			action="?/pass"
			method="POST"
			use:enhance={() =>
				({ update }) => {
					passing = false;
					return update();
				}}
		>
			<h2 class="text-sm font-semibold text-emerald-200">Régler {euro.format(total)}</h2>
			<p class="text-dark-light-blue mt-1 text-xs">
				Laissez les montants à zéro pour régler entièrement sur le compte courant. Une enveloppe
				partenaire ne couvre que ce qu'elle contient — le complément se met sur un autre compte.
			</p>
			<div class="mt-3 space-y-2">
				{#each data.accounts as account, index (account.id)}
					<label class="text-dark-light-blue flex flex-wrap items-center gap-2 text-sm">
						<input name="account_id" type="hidden" value={account.id} />
						<span class="w-56">{account.name}</span>
						<span class="text-dark-light-blue/70 w-32 text-xs"
							>solde {euro.format(account.balance)}
							{#if !account.countsTowardTreasury}· enveloppe{/if}</span
						>
						<input
							name="account_amount"
							class="border-rule-strong bg-dark-blue/60 w-32 rounded-xl border p-2.5 text-sm"
							inputmode="decimal"
							placeholder="0,00"
							bind:value={settlementRaw[index]}
						/>
					</label>
				{/each}
			</div>
			<p class="mt-2 text-xs {settlementError ? 'text-red-400' : 'text-dark-light-blue/70'}">
				Réparti : {euro.format(settlement)} sur {euro.format(total)}
			</p>
			<div class="mt-3 flex items-center gap-2">
				<Button disabled={settlementError} size="md" type="submit" variant="primary">
					Confirmer le passage
				</Button>
				<Button onclick={() => (passing = false)} size="md" variant="secondary">Annuler</Button>
			</div>
		</form>
	{/if}

	<!-- TRESO-F-23 — la contrepassation est proposée, pas imposée -->
	{#if canceling}
		<form
			class="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4"
			action="?/cancel"
			method="POST"
			use:enhance={() =>
				({ update }) => {
					canceling = false;
					return update();
				}}
		>
			<h2 class="text-sm font-semibold text-red-300">Annuler la commande #{order.id}</h2>
			<p class="text-dark-light-blue mt-1 text-xs">
				Les items non reçus repartent dans la file de regroupement.
				{#if receivedCount > 0}
					<span class="text-amber-300">
						{receivedCount} item(s) déjà reçus resteront rattachés à cette commande : ils ont été payés
						et acquis, seul le reste est remboursé.
					</span>
				{/if}
			</p>
			{#if receivedCount > 0}
				<!-- #97 — une annulation partielle ne rend que ce que le fournisseur rembourse. -->
				<label class="text-dark-light-blue mt-3 flex items-center gap-2 text-sm">
					<Checkbox name="reverse" checked className="size-4" value="1" />
					Enregistrer le remboursement en trésorerie
				</label>
				<div class="mt-2 flex flex-wrap items-end gap-3">
					<label class="text-dark-light-blue text-xs">
						Montant remboursé TTC
						<input
							name="refund_ttc"
							class="border-rule-strong bg-dark-blue/60 mt-1 block w-32 rounded-xl border p-2.5 text-sm"
							inputmode="decimal"
							value={notReceivedTtc.toFixed(2).replace('.', ',')}
						/>
					</label>
					<label class="text-dark-light-blue text-xs">
						Sur le compte
						<select
							name="refund_account_id"
							class="border-rule-strong bg-dark-blue/60 text-light-blue mt-1 block rounded-xl border p-2.5 text-sm"
							bind:value={refundAccountId}
						>
							{#each data.accounts as account (account.id)}
								<option value={account.id}>{account.name}</option>
							{/each}
						</select>
					</label>
				</div>
				<p class="text-dark-light-blue/70 mt-1 text-xs">
					Proposé : le total des items non reçus ({euro.format(notReceivedTtc)}), hors frais de
					port. Corrigez-le pour refléter le remboursement réellement accordé par le fournisseur.
				</p>
			{:else}
				<label class="text-dark-light-blue mt-3 flex items-center gap-2 text-sm">
					<Checkbox name="reverse" checked className="size-4" value="1" />
					Contrepasser le mouvement de trésorerie
				</label>
				<p class="text-dark-light-blue/70 mt-1 text-xs">
					À décocher si l'argent est réellement parti : annuler la commande ici ne rappelle pas un
					virement.
				</p>
			{/if}
			<div class="mt-3 flex items-center gap-2">
				<Button size="sm" type="submit" variant="danger">Confirmer l'annulation</Button>
				<Button onclick={() => (canceling = false)} size="md" variant="secondary">Revenir</Button>
			</div>
		</form>
	{/if}

	{#if order.items.length === 0 && isOrderPassable(order.state)}
		<p
			class="mb-4 rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-300 ring-1 ring-amber-500/30"
		>
			Impossible de valider : la commande doit contenir au moins un item.
		</p>
	{/if}

	{#if unallocated.length > 0 && isOrderPassable(order.state)}
		<p
			class="mb-4 rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-300 ring-1 ring-amber-500/30"
		>
			{unallocated.length} item(s) ne sont imputés sur aucun budget : la commande ne peut pas être passée
			tant qu'ils n'ont pas de poste de dépense.
		</p>
	{/if}

	<!-- CMD-F-53 — dépassement signalé avant le clic, avec les trois issues. -->
	{#if overdrawn.length > 0}
		<div class="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4">
			<h2 class="text-sm font-semibold text-red-300">Budget insuffisant</h2>
			<ul class="text-dark-light-blue mt-2 space-y-1 text-sm">
				{#each overdrawn as share (share.budgetId)}
					<li>
						{share.budgetPath} — dépassé de
						<span class="font-medium text-red-300">{euro.format(-share.remainingTtc)}</span>
					</li>
				{/each}
			</ul>
			<p class="text-dark-light-blue mt-3 text-xs">
				Trois issues : imputer l'item sur un autre budget, le répartir sur plusieurs budgets — les
				deux depuis l'édition de l'item —, ou porter l'enveloppe au montant nécessaire si elle était
				sous-évaluée.
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-2">
				{#each overdrawn as share (share.budgetId)}
					<Button
						onclick={() => {
							raising = share.budgetId;
							// Proposé : juste ce qu'il faut pour couvrir le dépassement.
							raiseAmount = (share.allocatedTtc - share.remainingTtc).toFixed(2).replace('.', ',');
						}}
						size="sm"
						variant="secondary">Augmenter {share.budgetPath}</Button
					>
				{/each}
			</div>
			{#if raising !== null}
				{#if raisingShare}
					<!-- #87 — on relève une enveloppe en connaissant son montant actuel. -->
					<p class="text-dark-light-blue mt-3 text-sm">
						Enveloppe actuelle de <span class="text-light-blue">{raisingShare.budgetPath}</span> :
						<span class="font-medium text-white">{euro.format(raisingShare.allocatedTtc)}</span>
						· dépassement de
						<span class="font-medium text-red-300">{euro.format(-raisingShare.remainingTtc)}</span>
					</p>
				{/if}
				<form
					class="mt-3 flex flex-wrap items-end gap-2"
					action="?/raiseBudget"
					method="POST"
					use:enhance
				>
					<input name="budget" type="hidden" value={raising} />
					<label class="text-dark-light-blue text-xs">
						Nouveau montant de l'enveloppe
						<input
							name="amount_ttc"
							class="border-rule-strong bg-dark-blue/60 mt-1 block w-40 rounded-xl border p-2.5 text-sm"
							inputmode="decimal"
							placeholder="0,00"
							bind:value={raiseAmount}
						/>
					</label>
					<Button size="sm" type="submit" variant="primary">Enregistrer</Button>
					<Button
						onclick={() => {
							raising = null;
						}}
						size="sm"
						variant="secondary">Annuler</Button
					>
				</form>
			{/if}
		</div>
	{/if}

	<!-- Frais de port (CMD-F-12, §7.2) -->
	{#if editable}
		<form
			class="border-rule bg-blue-gray/15 mb-6 rounded-2xl border p-4 sm:p-5"
			action="?/shipping"
			method="POST"
			use:enhance={() =>
				({ update }) =>
					// #93 — sans `reset: false`, la réussite vide le formulaire et le montant
					// enregistré disparaît du champ.
					update({ reset: false })}
		>
			<h2 class="text-light-blue mb-3 text-sm font-semibold">Frais de port</h2>
			<div class="flex flex-wrap items-end gap-3">
				<label class="text-dark-light-blue text-xs">
					Montant TTC
					<input
						name="shipping_cost_ttc"
						class="border-rule-strong bg-dark-blue/60 mt-1 block w-32 rounded-xl border p-2.5 text-sm"
						inputmode="decimal"
						bind:value={shippingCost}
					/>
				</label>
				<label class="text-dark-light-blue text-xs">
					Répartition entre les budgets
					<select
						name="shipping_allocation"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						bind:value={shippingMode}
					>
						{#each SHIPPING_ALLOCATIONS as mode (mode)}
							<option value={mode}>{SHIPPING_ALLOCATION_LABELS[mode]}</option>
						{/each}
					</select>
				</label>
				<Button size="sm" type="submit" variant="secondary">Enregistrer</Button>
			</div>
		</form>
	{/if}

	<!-- Items -->
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">
			Items ({order.items.length})
		</h2>
		{#if isOrderPassable(order.state)}
			<Button onclick={() => (adding = !adding)} size="sm" variant="secondary"
				>{adding ? 'Fermer' : 'Ajouter des items'}</Button
			>
		{/if}
	</div>

	<!-- #83 — compléter la commande avec des items déjà validés de la file. -->
	{#if isOrderPassable(order.state) && adding}
		<form
			class="border-rule bg-blue-gray/15 mb-4 rounded-2xl border p-4 sm:p-5"
			action="?/addItems"
			method="POST"
			use:enhance={() =>
				({ result, update }) => {
					if (result.type === 'success') {
						adding = false;
					}
					return update();
				}}
		>
			{#if data.addable.length === 0}
				<p class="text-dark-light-blue text-sm">
					Aucun item validé n'attend dans la file pour ce campus et cette année scolaire.
				</p>
			{:else}
				<p class="text-dark-light-blue mb-3 text-xs">
					Items validés par leur CDP, en attente de regroupement, livrables au même campus que cette
					commande. Leur imputation par défaut suit, comme à la création d'une commande.
				</p>
				<ul class="space-y-2">
					{#each data.addable as candidate (candidate.id)}
						<li>
							<label class="flex items-center gap-3 text-sm">
								<Checkbox name="item" className="size-4" value={candidate.id} />
								<span class="min-w-0 flex-1 truncate text-white">{candidate.name}</span>
								<span class="text-dark-light-blue">{candidate.projectName}</span>
								<span class="text-light-blue font-medium">{euro.format(candidate.totalTtc)}</span>
							</label>
						</li>
					{/each}
				</ul>
				<div class="mt-3">
					<Button size="sm" type="submit" variant="primary">Ajouter à la commande</Button>
				</div>
			{/if}
		</form>
	{/if}
	<ul class="mb-8 space-y-2">
		{#each order.items as item (item.id)}
			<li class="border-rule bg-blue-gray/15 rounded-2xl border p-4 sm:p-5">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="min-w-0 flex-1">
						<div class="flex flex-wrap items-center gap-2">
							{#if item.link}
								<!-- eslint-disable svelte/no-navigation-without-resolve -- URL marchande externe -->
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
							<ItemStateBadge state={item.state} />
							<CampusBadge campus={item.campus} />
						</div>
						<p class="text-dark-light-blue mt-1 text-sm">
							{item.projectName} · {item.requesterName} · {item.quantity} × {euro.format(
								item.unitPriceTtc
							)} =
							<span class="text-light-blue font-medium">{euro.format(item.totalTtc)}</span>
						</p>
						<!-- CMD-F-0B — la note reste visible sans déplier : c'est par elle
						     que passe une demande de livraison exceptionnelle. -->
						{#if (data.attachments[item.id] ?? []).length > 0}
							<p class="mt-2 flex flex-wrap items-center gap-2 text-xs">
								<Paperclip class="text-dark-light-blue size-3.5" />
								{#each data.attachments[item.id] ?? [] as attachment (attachment.id)}
									{#if attachment.url}
										<!-- eslint-disable svelte/no-navigation-without-resolve -- URL signée du bucket de stockage -->
										<a
											class="text-sky-400 hover:underline"
											href={attachment.url}
											rel="noopener noreferrer"
											target="_blank">{attachment.filename}</a
										>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
									{:else}
										<span class="text-light-blue">{attachment.filename}</span>
									{/if}
								{/each}
							</p>
						{/if}
						{#if item.note}
							<p class="bg-dark-blue/40 text-dark-light-blue mt-2 rounded px-2 py-1 text-sm">
								{item.note}
							</p>
						{/if}
						<p class="text-dark-light-blue/70 mt-2 text-xs">
							{#if item.allocations.length === 0}
								<span class="text-amber-300">Aucune imputation budgétaire</span>
							{:else}
								Imputé sur
								{#each item.allocations as allocation, index (allocation.budgetId)}
									{index > 0 ? ' · ' : ' '}{leaves.find((l) => l.id === allocation.budgetId)
										?.path ?? `#${String(allocation.budgetId)}`}
									({euro.format(allocation.amountTtc)})
								{/each}
							{/if}
						</p>
					</div>

					<div class="flex shrink-0 flex-col items-end gap-2">
						{#if editable}
							<Button
								href={resolve('/orders/[id]/items/[itemId]', {
									id: String(order.id),
									itemId: String(item.id)
								})}
								size="sm"
								variant="secondary"
								>Modifier
							</Button>
						{/if}
						{#if item.state === 'bundled' && order.state === 'pending_delivery'}
							<Button
								onclick={() => {
									receiving = { id: item.id, name: item.name };
								}}
								size="sm"
								variant="primary">Marquer reçu</Button
							>
						{/if}
						{#if item.state === 'bundled' && order.state === 'pending_treso'}
							<!-- Le dernier item ne se retire pas : la base le refuse (DVB09). -->
							{#if order.items.length > 1}
								<form action="?/detach" method="POST" use:enhance>
									<input name="item" type="hidden" value={item.id} />
									<Button size="sm" type="submit" variant="secondary">Retirer</Button>
								</form>
							{:else}
								<span class="text-dark-light-blue/70 text-xs">
									Dernier item : annulez la commande pour le libérer.
								</span>
							{/if}
						{/if}
					</div>
				</div>
			</li>
		{/each}
	</ul>

	<!-- Quotes-parts par budget (§7.2, CMD-F-51) -->
	{#if order.shares.length > 0}
		<h2 class="text-dark-light-blue mb-3 text-sm font-semibold tracking-wide uppercase">
			Répartition budgétaire
		</h2>
		<div class="border-rule overflow-x-auto rounded-lg border">
			<table class="w-full text-sm">
				<thead class="bg-blue-gray/15 text-dark-light-blue text-left text-xs uppercase">
					<tr>
						<th class="px-4 py-2">Budget</th>
						<th class="px-4 py-2 text-right">Items</th>
						<th class="px-4 py-2 text-right">Quote-part de port</th>
						<th class="px-4 py-2 text-right">Total imputé</th>
						<th class="px-4 py-2 text-right">Reste</th>
					</tr>
				</thead>
				<tbody class="divide-rule divide-y">
					{#each order.shares as share (share.budgetId)}
						<tr>
							<td class="text-light-blue px-4 py-2">{share.budgetPath}</td>
							<td class="text-dark-light-blue px-4 py-2 text-right"
								>{euro.format(share.itemsSubtotal)}</td
							>
							<td class="text-dark-light-blue px-4 py-2 text-right"
								>{euro.format(share.shippingShare)}</td
							>
							<td class="text-light-blue px-4 py-2 text-right font-medium"
								>{euro.format(share.totalShare)}</td
							>
							<td
								class="px-4 py-2 text-right {share.remainingTtc < 0
									? 'text-red-400'
									: 'text-dark-light-blue'}">{euro.format(share.remainingTtc)}</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
	<!-- CMD-F-60/61 — la trace de la commande : passation, annulation, corrections
	     de port. Elle se lit ici plutôt que dans l'écran d'audit, qui sert à
	     chercher ce qu'on ne sait pas encore où trouver. -->
	<div class="mt-10">
		<HistoryTimeline entries={data.history} />
	</div>
</section>

{#if receiving}
	<ConfirmDialog
		action="?/receive"
		confirmLabel="Marquer comme reçu"
		fields={{ item: receiving.id }}
		onClose={() => {
			receiving = null;
		}}
		title="Confirmer la réception"
		tone="primary"
	>
		<p>
			Marquer « <span class="font-medium text-white">{receiving.name}</span> » comme reçu ?
		</p>
		<p class="text-dark-light-blue mt-2">
			Cette action est définitive : le statut « Reçu » ne pourra pas être retiré.
		</p>
	</ConfirmDialog>
{/if}
