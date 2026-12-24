<script lang="ts">
	interface Props {
		name: string;
		/** Lien marchand saisi par le membre : le nom ouvre la page produit dans un nouvel onglet. */
		link?: string | null;
	}

	let { name, link = null }: Props = $props();
</script>

{#if link}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- URL marchande externe saisie par le membre, hors routes de l'app -->
	<a
		class="truncate font-medium text-white hover:underline"
		href={link}
		rel="noopener noreferrer"
		target="_blank">{name}</a
	>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{:else}
	<span class="truncate font-medium text-white">{name}</span>
{/if}
