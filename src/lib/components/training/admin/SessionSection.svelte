<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		hint: string;
		children: Snippet;
	}

	let { title, hint, children }: Props = $props();
</script>

<section class="grid gap-x-8 gap-y-4 py-6 sm:grid-cols-[10.5rem_1fr]">
	<div>
		<h3 class="text-light-blue m-0 text-sm font-semibold">{title}</h3>
		<p class="text-dark-light-blue/80 m-0 mt-1 text-xs leading-relaxed">{hint}</p>
	</div>
	<div class="min-w-0">{@render children()}</div>
</section>
