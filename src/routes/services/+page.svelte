<script lang="ts">
	import ServiceStatus from '#lib/components/services/ServiceStatus.svelte';
	import { ChevronRight } from '@lucide/svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Services — DaVinciBot</title>
</svelte:head>

<section class="mx-auto max-w-6xl">
	<header class="mb-8">
		<h1 class="text-2xl font-bold text-white">Nos services</h1>
		<p class="text-dark-light-blue mt-1 text-sm">
			Retrouvez rapidement les outils utilisés au quotidien par l’association.
		</p>
	</header>

	<ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each data.services as service (service.name)}
			<li>
				<a
					class="border-rule bg-blue-gray/15 hover:border-light-blue/60 hover:bg-blue-gray/30 group flex h-full min-h-48 flex-col rounded-xl border p-5 transition-colors"
					href={service.href}
					rel="noopener noreferrer"
					target="_blank"
				>
					<div class="flex items-start justify-between gap-4">
						<h2 class="text-xl font-semibold text-white">{service.name}</h2>
						<ChevronRight
							class="text-light-blue shrink-0 transition-transform group-hover:translate-x-1.5"
							aria-hidden="true"
							size={32}
							strokeWidth={2.5}
						/>
					</div>

					<p class="text-dark-light-blue my-auto max-w-xs py-4 text-sm leading-6">
						{service.description}
					</p>

					{#await service.health}
						<ServiceStatus status="loading" />
					{:then health}
						<ServiceStatus status={health} />
					{/await}
				</a>
			</li>
		{/each}
	</ul>
</section>
