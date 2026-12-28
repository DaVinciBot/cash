<script lang="ts">
	import type { PickerOption } from '#lib/helpers/sessionForm.js';
	import { FIELD_BASE, FieldLabel } from '@davincibot/components';
	import { ChevronDown } from '@lucide/svelte';

	interface Props {
		id: string;
		label: string;
		placeholder: string;
		/** Affiché quand la recherche est vide et ne propose rien. */
		hint?: string;
		selected: PickerOption | null;
		search: (query: string) => Promise<PickerOption[]>;
		onSelect: (option: PickerOption) => void;
		error?: string | undefined;
	}

	let { id, label, placeholder, hint = '', selected, search, onSelect, error }: Props = $props();

	/* Nul hors saisie : le champ montre alors le choix en cours. Une recherche
	   abandonnée ne laisse donc jamais un nom qui n'a pas été choisi. */
	let query = $state<string | null>(null);
	let open = $state(false);
	let options = $state<PickerOption[]>([]);
	let active = $state(0);
	let request = 0;

	async function lookup(text: string) {
		open = true;
		const current = ++request;
		const found = await search(text).catch(() => []);
		if (current === request) {
			options = found;
			active = 0;
		}
	}

	function choose(option: PickerOption) {
		onSelect(option);
		close();
	}

	function close() {
		request += 1;
		open = false;
		query = null;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!open) {
				void lookup('');
			} else if (options.length > 0) {
				const step = event.key === 'ArrowDown' ? 1 : -1;
				active = (active + step + options.length) % options.length;
			}
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const option = options[active];
			if (open && option) {
				choose(option);
			}
		} else if (event.key === 'Escape' && open) {
			// La liste se ferme, pas la modale.
			event.stopPropagation();
			close();
		}
	}
</script>

<div class="relative">
	<FieldLabel for={id}>{label}</FieldLabel>
	<div class="relative">
		{#if selected?.image && query === null}
			<img
				class="pointer-events-none absolute top-1/2 left-2.5 size-6 -translate-y-1/2 rounded-full object-cover"
				alt=""
				src={selected.image}
			/>
		{/if}
		<input
			{id}
			class={[FIELD_BASE, 'pr-9', selected?.image && query === null && 'pl-11']}
			aria-activedescendant={open && options.length > 0
				? `${id}-option-${String(active)}`
				: undefined}
			aria-autocomplete="list"
			aria-controls="{id}-list"
			aria-describedby={error ? `${id}-error` : undefined}
			aria-expanded={open}
			aria-invalid={error ? true : undefined}
			autocomplete="off"
			onblur={close}
			onclick={(event) => {
				event.currentTarget.select();
				void lookup('');
			}}
			oninput={(event) => {
				query = event.currentTarget.value;
				void lookup(query.trim());
			}}
			onkeydown={handleKeydown}
			{placeholder}
			role="combobox"
			type="text"
			value={query ?? selected?.text ?? ''}
		/>
		<ChevronDown
			class="text-dark-light-blue pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
		/>
	</div>
	<ul
		id="{id}-list"
		class={[
			'border-rule-strong bg-surface-modal absolute top-full left-0 z-10 m-0 mt-1.5 max-h-60 w-full list-none overflow-y-auto rounded-xl border p-1 shadow-[0_16px_40px_rgba(2,6,30,0.7)]',
			!open && 'hidden'
		]}
		aria-label={label}
		role="listbox"
	>
		{#each options as option, index (option.value)}
			<!-- Le clavier passe par le champ (aria-activedescendant), jamais par la ligne. -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				id="{id}-option-{index}"
				class={[
					'text-light-blue flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm',
					index === active && 'bg-blue-gray/30'
				]}
				aria-selected={option.value === selected?.value}
				onclick={() => {
					choose(option);
				}}
				onmousedown={(event) => {
					event.preventDefault();
				}}
				onmouseenter={() => {
					active = index;
				}}
				role="option"
			>
				{#if option.image}
					<img class="size-6 rounded-full object-cover" alt="" src={option.image} />
				{/if}
				<span>{option.text}</span>
				{#if option.subtext}
					<span class="text-dark-light-blue ml-auto text-xs">{option.subtext}</span>
				{/if}
			</li>
		{:else}
			<li class="text-dark-light-blue px-2.5 py-2 text-sm">
				{query?.trim() ? 'Aucun résultat' : hint}
			</li>
		{/each}
	</ul>
	{#if error}
		<p id="{id}-error" class="m-0 mt-1.5 text-xs text-red-300">{error}</p>
	{/if}
</div>
