<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button, PageContainer } from '@davincibot/components';
	import { ACCOUNT_KIND_LABELS, TREASURY_ACCOUNT_KINDS } from '#lib/types/domain.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
	const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

	// TRESO-F-15 — le solde de l'association exclut les enveloppes partenaires :
	// ce sont des avoirs chez un tiers, pas de l'argent en banque.
	const treasury = $derived(data.snapshots.filter((s) => s.countsTowardTreasury));
	const envelopes = $derived(data.snapshots.filter((s) => !s.countsTowardTreasury));
	const total = $derived(treasury.reduce((sum, s) => sum + s.balance, 0));

	const failure = $derived(form && 'message' in form ? form.message : null);

	let openAccount = $state(false);
	let openPeriod = $state(false);
	// Compte dont l'archivage attend confirmation. `null` = aucun panneau ouvert.
	let archiving = $state<number | null>(null);

	// Les commandes se règlent sur le compte courant : le dernier ouvert ne
	// s'archive pas (DVB40), on ne propose donc pas le geste.
	const openCurrent = $derived(
		data.accounts.filter((account) => account.kind === 'current' && !account.archivedAt)
	);
	const isLastCurrent = (account: { id: number; kind: string }) =>
		account.kind === 'current' && openCurrent.length === 1 && openCurrent[0]?.id === account.id;
</script>

<svelte:head><title>Trésorerie — DaVinciBot</title></svelte:head>

<PageContainer width="wide">
	<header class="mb-6 flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-white">Trésorerie</h1>
			<p class="text-dark-light-blue mt-1 text-sm">
				Le solde à confronter au relevé bancaire, et les mouvements de la période.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button href={resolve('/treasury/flows')} size="md" variant="secondary"
				>Dépenses et recettes</Button
			>
			<Button href={resolve('/treasury/reports')} size="md" variant="secondary">Rapports</Button>
			<Button href={resolve('/treasury/documents')} size="md" variant="secondary">Documents</Button>
			<Button href={resolve('/treasury/promo-codes')} size="md" variant="secondary"
				>Codes promo</Button
			>
			<Button href={resolve('/treasury/helloasso')} size="md" variant="secondary">HelloAsso</Button>
		</div>
	</header>

	{#if failure}
		<p class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
			{failure}
		</p>
	{/if}

	<!-- TRESO-F-51 — solde à un instant donné -->
	<div class="border-rule bg-blue-gray/15 mb-6 rounded-2xl border p-4 sm:p-5">
		<form class="mb-4 flex flex-wrap items-end gap-3" method="GET">
			<label class="text-dark-light-blue text-xs">
				Solde au
				<input
					name="on"
					class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
					type="date"
					value={data.on}
				/>
			</label>
			<input name="from" type="hidden" value={data.from} />
			<input name="to" type="hidden" value={data.to} />
			<Button size="sm" type="submit" variant="secondary">Recalculer</Button>
			<p class="ml-auto text-right">
				<span class="text-dark-light-blue block text-xs"
					>Trésorerie au {day.format(new Date(data.on))}</span
				>
				<span class="text-2xl font-bold text-white">{euro.format(total)}</span>
			</p>
		</form>

		<ul class="divide-rule divide-y">
			{#each treasury as snapshot (snapshot.accountId)}
				<li class="flex items-center justify-between py-2 text-sm">
					<span class="text-light-blue">{snapshot.name}</span>
					<span class="text-dark-light-blue">{ACCOUNT_KIND_LABELS[snapshot.kind]}</span>
					<span class="font-medium {snapshot.balance < 0 ? 'text-red-400' : 'text-light-blue'}"
						>{euro.format(snapshot.balance)}</span
					>
				</li>
			{/each}
		</ul>

		{#if envelopes.length > 0}
			<div class="border-rule mt-4 border-t pt-3">
				<p class="text-dark-light-blue mb-2 text-xs">
					Enveloppes partenaires — avoirs chez un tiers, hors trésorerie de l'association.
				</p>
				<ul class="divide-rule divide-y">
					{#each envelopes as snapshot (snapshot.accountId)}
						<li class="flex items-center justify-between py-2 text-sm">
							<span class="text-light-blue">{snapshot.name}</span>
							<span class="text-dark-light-blue font-medium">{euro.format(snapshot.balance)}</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>

	<!-- TRESO-F-52 — crédits et débits entre deux dates -->
	<div class="border-rule bg-blue-gray/15 mb-8 rounded-2xl border p-4 sm:p-5">
		<h2 class="text-light-blue mb-3 text-sm font-semibold">Mouvements sur une période</h2>
		<form class="flex flex-wrap items-end gap-3" method="GET">
			<input name="on" type="hidden" value={data.on} />
			<label class="text-dark-light-blue text-xs">
				Du
				<input
					name="from"
					class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
					type="date"
					value={data.from}
				/>
			</label>
			<label class="text-dark-light-blue text-xs">
				Au
				<input
					name="to"
					class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
					type="date"
					value={data.to}
				/>
			</label>
			<Button size="sm" type="submit" variant="secondary">Calculer</Button>
			<div class="ml-auto flex gap-6 text-right">
				<p>
					<span class="text-dark-light-blue block text-xs">Recettes</span>
					<span class="text-lg font-semibold text-emerald-300"
						>{euro.format(data.movements.credit)}</span
					>
				</p>
				<p>
					<span class="text-dark-light-blue block text-xs">Dépenses</span>
					<span class="text-lg font-semibold text-red-400">{euro.format(data.movements.debit)}</span
					>
				</p>
				<p>
					<span class="text-dark-light-blue block text-xs">Solde de la période</span>
					<span class="text-lg font-semibold text-white"
						>{euro.format(data.movements.credit - data.movements.debit)}</span
					>
				</p>
			</div>
		</form>
		<p class="text-dark-light-blue/70 mt-2 text-xs">
			{data.movements.count} mouvement(s) enregistré(s) sur la période.
		</p>
	</div>

	<!-- Comptes -->
	<div class="mb-8">
		<div class="mb-3 flex items-center justify-between">
			<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">Comptes</h2>
			<Button onclick={() => (openAccount = !openAccount)} size="sm" variant="secondary"
				>{openAccount ? 'Annuler' : 'Ouvrir un compte'}</Button
			>
		</div>

		{#if openAccount}
			<form
				class="border-rule bg-blue-gray/15 mb-3 flex flex-wrap items-end gap-3 rounded-lg border p-4"
				action="?/createAccount"
				method="POST"
				use:enhance={() =>
					({ update }) => {
						openAccount = false;
						return update();
					}}
			>
				<label class="text-dark-light-blue text-xs">
					Nom
					<input
						name="name"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						required
					/>
				</label>
				<label class="text-dark-light-blue text-xs">
					Type
					<select
						name="kind"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
					>
						{#each TREASURY_ACCOUNT_KINDS as kind (kind)}
							<option value={kind}>{ACCOUNT_KIND_LABELS[kind]}</option>
						{/each}
					</select>
				</label>
				<label class="text-dark-light-blue text-xs">
					Solde d'ouverture
					<input
						name="opening_balance"
						class="border-rule-strong bg-dark-blue/60 mt-1 block w-32 rounded-xl border p-2.5 text-sm"
						inputmode="decimal"
						value="0,00"
					/>
				</label>
				<Button size="sm" type="submit" variant="primary">Créer</Button>
				<p class="text-dark-light-blue/70 w-full text-xs">
					Une enveloppe partenaire se crée avec son partenariat, depuis la page
					<a class="text-sky-400 hover:underline" href={resolve('/partners')}>Partenariats</a>.
				</p>
			</form>
		{/if}

		<ul class="space-y-2">
			{#each data.accounts as account (account.id)}
				<li
					class="border-rule bg-blue-gray/15 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"
				>
					<span class="font-medium text-white">{account.name}</span>
					<span class="text-dark-light-blue">{ACCOUNT_KIND_LABELS[account.kind]}</span>
					{#if account.archivedAt}
						<span class="bg-dark-blue/60 text-dark-light-blue rounded-full px-2 py-0.5 text-xs"
							>Archivé</span
						>
					{/if}
					<span class="text-light-blue ml-auto font-medium">{euro.format(account.balance)}</span>
					{#if account.kind === 'partner_credit'}
						<!-- L'enveloppe s'archive et se rouvre avec son partenariat. -->
						<a
							class="text-dark-light-blue text-xs hover:underline"
							href={resolve('/partners')}
							title="L'enveloppe s'archive et se réactive avec son partenariat"
							>Suit son partenariat</a
						>
					{:else if isLastCurrent(account)}
						<span
							class="text-dark-light-blue text-xs"
							title="Les commandes se règlent sur le compte courant : ouvrez-en un autre avant d'archiver celui-ci"
							>Compte principal</span
						>
					{:else if account.archivedAt}
						<form action="?/toggleArchiveAccount" method="POST" use:enhance>
							<input name="id" type="hidden" value={account.id} />
							<input name="archive" type="hidden" value="0" />
							<Button size="sm" type="submit" variant="secondary">Réactiver</Button>
						</form>
					{:else}
						<Button
							onclick={() => {
								archiving = archiving === account.id ? null : account.id;
							}}
							size="sm"
							variant="danger">Archiver</Button
						>
					{/if}

					<!-- Un compte archivé disparaît des sélecteurs de saisie et de règlement :
					     on dit ce qu'on s'apprête à retirer avant de le retirer. -->
					{#if archiving === account.id}
						<form
							class="mt-2 w-full rounded-lg border border-amber-500/40 bg-amber-500/5 p-3"
							action="?/toggleArchiveAccount"
							method="POST"
							use:enhance={() =>
								({ update }) => {
									archiving = null;
									return update();
								}}
						>
							<input name="id" type="hidden" value={account.id} />
							<input name="archive" type="hidden" value="1" />
							<p class="text-sm text-amber-200">
								Archiver « {account.name} » ?
							</p>
							<p class="text-dark-light-blue mt-1 text-xs">
								Il disparaîtra des sélecteurs — saisie d'un mouvement, règlement d'une commande —
								mais ses {account.flowCount} mouvement(s) restent, et son solde de
								{euro.format(account.balance)} continue de compter dans
								{account.countsTowardTreasury ? 'la trésorerie' : 'les enveloppes partenaires'}.
								{#if account.balance !== 0}
									<span class="text-amber-300">
										Ce solde n'est pas nul : si le compte est réellement clos, enregistrez d'abord
										le mouvement qui le vide.
									</span>
								{/if}
								Réversible : un compte archivé se réactive d'un clic.
							</p>
							<div class="mt-3 flex items-center gap-2">
								<Button size="sm" type="submit" variant="primary">Confirmer l'archivage</Button>
								<Button
									onclick={() => {
										archiving = null;
									}}
									size="sm"
									variant="secondary">Annuler</Button
								>
							</div>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</div>

	<!-- Périodes -->
	<div>
		<div class="mb-3 flex items-center justify-between">
			<h2 class="text-dark-light-blue text-sm font-semibold tracking-wide uppercase">Périodes</h2>
			<Button onclick={() => (openPeriod = !openPeriod)} size="sm" variant="secondary"
				>{openPeriod ? 'Annuler' : 'Ouvrir une période'}</Button
			>
		</div>

		<p class="text-dark-light-blue/70 mb-3 text-xs">
			Deux découpages distincts et volontaires : l'<strong>année scolaire</strong> (1<sup>er</sup>
			septembre → 31 août) délimite items, commandes et budgets ; l'<strong>exercice fiscal</strong> (année
			civile) délimite les flux et les soldes.
		</p>

		{#if openPeriod}
			<form
				class="border-rule bg-blue-gray/15 mb-3 flex flex-wrap items-end gap-3 rounded-lg border p-4"
				action="?/createPeriod"
				method="POST"
				use:enhance={() =>
					({ update }) => {
						openPeriod = false;
						return update();
					}}
			>
				<label class="text-dark-light-blue text-xs">
					Découpage
					<select
						name="kind"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
					>
						<option value="school">Année scolaire</option>
						<option value="fiscal">Exercice fiscal</option>
					</select>
				</label>
				<label class="text-dark-light-blue text-xs">
					Libellé
					<input
						name="label"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						placeholder="2026/2027"
						required
					/>
				</label>
				<label class="text-dark-light-blue text-xs">
					Début
					<input
						name="starts_on"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						required
						type="date"
					/>
				</label>
				<label class="text-dark-light-blue text-xs">
					Fin
					<input
						name="ends_on"
						class="border-rule-strong bg-dark-blue/60 text-light-blue placeholder:text-muted focus:border-light-blue/70 focus-visible:ring-light-blue/60 mt-1 block rounded-xl border p-2.5 text-sm focus:outline-none focus-visible:ring-2 disabled:opacity-50"
						required
						type="date"
					/>
				</label>
				<Button size="sm" type="submit" variant="primary">Ouvrir</Button>
			</form>
		{/if}

		<div class="grid gap-4 md:grid-cols-2">
			{#each [{ kind: 'school', title: 'Années scolaires', rows: data.periods.schoolYears }, { kind: 'fiscal', title: 'Exercices fiscaux', rows: data.periods.fiscalYears }] as group (group.kind)}
				<div class="border-rule bg-blue-gray/15 rounded-2xl border p-4 sm:p-5">
					<h3 class="text-dark-light-blue mb-2 text-xs font-semibold tracking-wide uppercase">
						{group.title}
					</h3>
					<ul class="space-y-2">
						{#each group.rows as period (period.id)}
							{@const pending = group.kind === 'fiscal' ? (data.unreconciled[period.id] ?? 0) : 0}
							<li class="flex items-center gap-2 text-sm">
								<span class="text-light-blue font-medium">{period.label}</span>
								<span class="text-dark-light-blue/70 text-xs">
									{day.format(new Date(period.startsOn))} → {day.format(new Date(period.endsOn))}
								</span>
								{#if period.closedAt}
									<span
										class="bg-dark-blue/60 text-dark-light-blue rounded-full px-2 py-0.5 text-xs"
										>Close</span
									>
								{/if}
								{#if group.kind === 'fiscal' && period.closedAt}
									<!-- #75 — la clôture d'un exercice est définitive. -->
									<span class="text-dark-light-blue/70 ml-auto text-xs">Clos définitivement</span>
								{:else if pending > 0}
									<!-- #74 — tous les flux pointés avant de clore. -->
									<a
										class="ml-auto text-xs text-amber-300 hover:underline"
										href="{resolve('/treasury/flows')}?view=fiscal&year={period.id}"
										title="Pointez tous les mouvements de l'exercice avant de le clore"
										>{pending} mouvement(s) à pointer</a
									>
									<Button disabled size="sm" variant="secondary">Clore</Button>
								{:else}
									<form class="ml-auto" action="?/togglePeriod" method="POST" use:enhance>
										<input name="kind" type="hidden" value={group.kind} />
										<input name="id" type="hidden" value={period.id} />
										<input name="close" type="hidden" value={period.closedAt ? '0' : '1'} />
										<Button size="sm" type="submit" variant="secondary"
											>{period.closedAt ? 'Rouvrir' : 'Clore'}</Button
										>
									</form>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>
	</div>
</PageContainer>
