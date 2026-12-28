<script lang="ts">
	interface Props {
		id: string;
		text: string | undefined;
	}

	let { id, text }: Props = $props();
</script>

{#if text}
	<p {id} class="m-0 mt-1.5 text-xs text-red-300">{text}</p>
{/if}
