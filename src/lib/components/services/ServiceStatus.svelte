<script lang="ts">
	// État d'un service sur la page Services (cash#111).
	import type { Health } from '#lib/server/services.js';

	type Status = Health | 'loading';

	const STATUS: Record<Status, { label: string; text: string; dot: string; pulse: boolean }> = {
		loading: { label: 'Vérification…', text: 'text-blue-400', dot: 'bg-blue-400', pulse: true },
		operational: {
			label: 'Opérationnel',
			text: 'text-emerald-400',
			dot: 'bg-emerald-400',
			pulse: true
		},
		pending: { label: 'En attente', text: 'text-orange-400', dot: 'bg-orange-400', pulse: true },
		unavailable: { label: 'Indisponible', text: 'text-red-400', dot: 'bg-red-400', pulse: false },
		unknown: { label: 'Statut inconnu', text: 'text-muted', dot: 'bg-muted', pulse: false },
		external: {
			label: "Pas hébergé par l'association",
			text: 'text-muted',
			dot: 'bg-muted',
			pulse: false
		}
	};

	let { status }: { status: Status } = $props();

	const { label, text, dot, pulse } = $derived(STATUS[status]);
</script>

<span class="inline-flex items-center gap-2 text-xs font-medium {text}">
	<span class="relative flex size-2">
		{#if pulse}
			<span
				class="absolute inline-flex size-full rounded-full opacity-75 motion-safe:animate-ping {dot}"
			></span>
		{/if}
		<span class="relative inline-flex size-2 rounded-full {dot}"></span>
	</span>
	{label}
</span>
