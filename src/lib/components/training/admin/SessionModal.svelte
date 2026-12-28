<script lang="ts">
	import {
		Alert,
		Button,
		Checkbox,
		FIELD_BASE,
		FieldLabel,
		FieldSelect,
		FilterChip,
		OverlayBackdrop
	} from '@davincibot/components';
	import SearchPicker from '#lib/components/training/admin/SearchPicker.svelte';
	import FieldError from '#lib/components/training/admin/FieldError.svelte';
	import SessionSection from '#lib/components/training/admin/SessionSection.svelte';
	import {
		durationLabel,
		scheduleLabel,
		seatFields,
		sessionDraft,
		sessionErrors,
		sessionPayload,
		type PickerOption,
		type SessionErrors,
		type SessionFormat,
		type SessionPriority
	} from '#lib/helpers/sessionForm.js';
	import { searchKey } from '#lib/helpers/trainingForms.js';
	import { statusOptions, TRAINING_CATEGORY_BADGES } from '#lib/helpers/trainingOptions.js';
	import type { SlotStatus, TrainingListItem, TrainingSlotListItem } from '@davincibot/lib';
	import { ChevronRight, House, LaptopMinimal, Minus, Plus, X } from '@lucide/svelte';
	import { onMount, tick, untrack } from 'svelte';

	interface Props {
		slot: TrainingSlotListItem | null;
		trainings: TrainingListItem[];
		searchProfiles: (query: string) => Promise<PickerOption[]>;
		/** Lève si les groupes ne peuvent pas être lus : la modale n'y touche alors pas. */
		loadPriority: () => Promise<SessionPriority>;
		/** Lève si l'enregistrement échoue ; la saisie reste en place. */
		onSave: (
			payload: ReturnType<typeof sessionPayload>,
			priority: SessionPriority | null
		) => Promise<void>;
		onClose: () => void;
	}

	let { slot, trainings, searchProfiles, loadPriority, onSave, onClose }: Props = $props();

	// La modale est montée pour une session donnée : la saisie part de là.
	const initial = untrack(() => sessionDraft(slot, trainings));
	const draft = $state({ ...initial });
	let status = $state<SlotStatus>(untrack(() => slot?.status ?? 'draft'));
	let trainer = $state<PickerOption | null>(
		untrack(() =>
			slot
				? {
						value: slot.trainer_id,
						text: slot.trainer_username ?? 'Membre',
						image: slot.trainer_avatar_url
					}
				: null
		)
	);
	let priority = $state<SessionPriority | null>(null);
	let errors = $state<SessionErrors>({});
	let saving = $state<SlotStatus | null>(null);
	let failure = $state('');
	let touched = $state(false);
	let dialog: HTMLDivElement | undefined = $state();

	const training = $derived(
		trainings.find((item) => item.training_id === draft.trainingId) ?? null
	);
	const schedule = $derived(scheduleLabel(draft));
	const isPast = $derived(
		!slot && schedule !== '' && new Date(`${draft.date}T${draft.time}`).getTime() < Date.now()
	);
	const seats = $derived(seatFields(draft));
	// Une valeur déjà enregistrée reste visible, même si la modalité n'en a pas besoin.
	const showLocation = $derived(draft.format !== 'remote' || draft.location !== '');
	const showVideoLink = $derived(draft.format !== 'on-site' || draft.videoLink !== '');

	const FORMATS: { value: SessionFormat; label: string }[] = [
		{ value: 'on-site', label: 'Sur site' },
		{ value: 'remote', label: 'À distance' },
		{ value: 'both', label: 'Les deux' }
	];
	const SEAT_LABELS = {
		onSiteSeats: 'Places sur site',
		remoteSeats: 'Places à distance',
		sharedSeats: 'Places au total'
	};

	onMount(() => {
		const overflow = document.body.style.overflow;
		const opener = document.activeElement;
		document.body.style.overflow = 'hidden';
		dialog?.querySelector<HTMLElement>(slot ? 'h2' : '#session-training')?.focus();
		loadPriority()
			.then((loaded) => {
				priority = loaded;
			})
			.catch(() => {
				priority = null;
			});
		return () => {
			document.body.style.overflow = overflow;
			if (opener instanceof HTMLElement) {
				opener.focus();
			}
		};
	});

	function searchTrainings(query: string): Promise<PickerOption[]> {
		const needle = searchKey(query);
		return Promise.resolve(
			trainings
				.filter((item) => searchKey(item.name).includes(needle))
				.map((item) => ({
					value: String(item.training_id),
					text: item.name,
					subtext: TRAINING_CATEGORY_BADGES[item.category].label
				}))
		);
	}

	function changeDuration(step: number) {
		draft.duration = Math.max(0.5, draft.duration + step);
		touched = true;
	}

	function toggleGroup(value: string) {
		if (!priority) {
			return;
		}
		priority.groups = priority.groups.includes(value)
			? priority.groups.filter((group) => group !== value)
			: [...priority.groups, value];
		touched = true;
	}

	async function save(nextStatus: SlotStatus) {
		if (saving) {
			return;
		}
		failure = '';
		errors = sessionErrors(draft, nextStatus);
		if (Object.keys(errors).length > 0) {
			await tick();
			dialog?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus();
			return;
		}
		saving = nextStatus;
		try {
			await onSave(sessionPayload(draft, nextStatus, trainings), priority);
		} catch {
			failure = "La session n'a pas pu être enregistrée. Votre saisie est conservée, réessayez.";
		} finally {
			saving = null;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		// Échap ne jette pas une saisie en cours : il faut alors passer par « Annuler ».
		if (event.key === 'Escape' && !touched && !saving) {
			onClose();
			return;
		}
		if (event.key !== 'Tab' || !dialog) {
			return;
		}
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, summary')
		).filter((element) => element.offsetParent !== null && !element.matches(':disabled'));
		const first = focusable.at(0);
		const last = focusable.at(-1);
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	}
</script>

<div
	bind:this={dialog}
	id="SlotModal"
	class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
	aria-labelledby="session-title"
	aria-modal="true"
	onkeydown={handleKeydown}
	role="dialog"
	tabindex="-1"
>
	<OverlayBackdrop />
	<form
		class="border-rule bg-surface-modal relative flex max-h-dvh w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border shadow-[0_26px_70px_rgba(2,6,30,0.6)] sm:max-h-[min(92dvh,860px)] sm:rounded-2xl"
		novalidate
		oninput={() => {
			touched = true;
		}}
		onsubmit={(event) => {
			event.preventDefault();
		}}
	>
		<header class="border-rule flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-7">
			<h2
				id="session-title"
				class="text-light-blue m-0 text-lg font-semibold outline-none"
				tabindex="-1"
			>
				{slot ? 'Modifier la session' : 'Nouvelle session'}
			</h2>
			<Button aria-label="Fermer" disabled={saving !== null} onclick={onClose} variant="icon">
				<X class="size-4" />
			</Button>
		</header>

		<div
			class="divide-rule/60 min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--color-rule)_transparent] divide-y overflow-y-auto px-5 sm:px-7"
		>
			<SessionSection hint="Les textes viennent du catalogue." title="Contenu">
				<div class="flex flex-col gap-4">
					<div class="grid gap-4 sm:grid-cols-2">
						<SearchPicker
							id="session-training"
							error={errors.training}
							hint="Le catalogue est vide."
							label="Formation"
							onSelect={(option: PickerOption) => {
								draft.trainingId = Number(option.value);
								touched = true;
							}}
							placeholder="Choisir une formation"
							search={searchTrainings}
							selected={training
								? { value: String(training.training_id), text: training.name }
								: null}
						/>
						<SearchPicker
							id="session-trainer"
							error={errors.trainer}
							hint="Tapez un nom pour chercher."
							label="Formateur·ice"
							onSelect={(option: PickerOption) => {
								trainer = option;
								draft.trainerId = option.value;
								touched = true;
							}}
							placeholder="Chercher un membre"
							search={searchProfiles}
							selected={trainer}
						/>
					</div>
					{#if training}
						<details
							class="group"
							open={initial.name !== '' ||
								initial.description !== '' ||
								initial.prerequisites !== ''}
						>
							<summary
								class="text-dark-light-blue hover:text-light-blue focus-visible:ring-light-blue/60 -mx-1 inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md px-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
							>
								<ChevronRight class="size-4 transition-transform group-open:rotate-90" />
								Adapter les textes pour cette session
							</summary>
							<div class="mt-4 space-y-4">
								<div>
									<FieldLabel for="session-name">Nom</FieldLabel>
									<input
										id="session-name"
										class={FIELD_BASE}
										placeholder={training.name}
										type="text"
										bind:value={draft.name}
									/>
								</div>
								<div>
									<FieldLabel for="session-description">Description</FieldLabel>
									<textarea
										id="session-description"
										class={[FIELD_BASE, 'field-sizing-content max-h-60 min-h-20 resize-y']}
										placeholder={training.description ?? 'Aucune description au catalogue'}
										bind:value={draft.description}></textarea>
								</div>
								<div>
									<FieldLabel for="session-prerequisites">Prérequis</FieldLabel>
									<textarea
										id="session-prerequisites"
										class={[FIELD_BASE, 'field-sizing-content max-h-60 min-h-12 resize-y']}
										placeholder={training.prerequisites ?? 'Aucun prérequis au catalogue'}
										bind:value={draft.prerequisites}></textarea>
								</div>
								<p class="text-dark-light-blue/80 m-0 text-xs">
									Un champ vide reprend le texte du catalogue.
								</p>
							</div>
						</details>
					{/if}
				</div>
			</SessionSection>

			<SessionSection hint="Heure de Paris." title="Date et horaire">
				<div>
					<div class="grid grid-cols-2 gap-4 sm:grid-cols-[1.3fr_1fr_1.2fr]">
						<div class="col-span-2 sm:col-span-1">
							<FieldLabel for="session-date">Date</FieldLabel>
							<input
								id="session-date"
								class={[FIELD_BASE, 'scheme-dark']}
								aria-describedby={errors.date ? 'session-date-error' : undefined}
								aria-invalid={errors.date ? true : undefined}
								type="date"
								bind:value={draft.date}
							/>
							<FieldError id="session-date-error" text={errors.date} />
						</div>
						<div>
							<FieldLabel for="session-time">Début</FieldLabel>
							<input
								id="session-time"
								class={[FIELD_BASE, 'scheme-dark']}
								aria-describedby={errors.time ? 'session-time-error' : undefined}
								aria-invalid={errors.time ? true : undefined}
								type="time"
								bind:value={draft.time}
							/>
							<FieldError id="session-time-error" text={errors.time} />
						</div>
						<div aria-labelledby="session-duration-label" role="group">
							<span
								id="session-duration-label"
								class="text-light-blue mb-2 block text-sm font-medium">Durée</span
							>
							<div
								class="border-rule-strong bg-dark-blue/60 flex h-[42px] items-center justify-between rounded-xl border px-1"
							>
								<Button
									class="size-8"
									aria-label="Raccourcir de 30 minutes"
									disabled={draft.duration <= 0.5}
									onclick={() => {
										changeDuration(-0.5);
									}}
									size="icon"
									variant="ghost"
								>
									<Minus class="size-4" />
								</Button>
								<output class="text-light-blue text-sm tabular-nums" aria-live="polite">
									{durationLabel(draft.duration)}
								</output>
								<Button
									class="size-8"
									aria-label="Allonger de 30 minutes"
									onclick={() => {
										changeDuration(0.5);
									}}
									size="icon"
									variant="ghost"
								>
									<Plus class="size-4" />
								</Button>
							</div>
						</div>
					</div>
					{#if schedule}
						<p class="text-light-blue m-0 mt-3 text-sm">{schedule}</p>
					{/if}
					{#if isPast}
						<p class="text-waiting m-0 mt-1 text-xs">Cette date est déjà passée.</p>
					{/if}
				</div>
			</SessionSection>

			<SessionSection hint="Où la session se suit, et combien de personnes." title="Participation">
				<div class="flex flex-col gap-4">
					<fieldset class="m-0 border-0 p-0">
						<legend class="sr-only">Comment participer</legend>
						<div
							class="border-rule-strong bg-dark-blue/60 grid grid-cols-3 gap-1 rounded-xl border p-1"
						>
							{#each FORMATS as option (option.value)}
								<label
									class="text-dark-light-blue hover:text-light-blue has-checked:bg-light-blue has-checked:text-dark-blue has-focus-visible:ring-light-blue/60 flex cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-medium transition-colors has-focus-visible:ring-2"
								>
									<input
										name="session-format"
										class="sr-only"
										aria-describedby={errors.format ? 'session-format-error' : undefined}
										data-invalid={errors.format ? true : undefined}
										type="radio"
										value={option.value}
										bind:group={draft.format}
									/>
									{#if option.value !== 'remote'}<House class="hidden size-4 sm:block" />{/if}
									{#if option.value !== 'on-site'}
										<LaptopMinimal class="hidden size-4 sm:block" />
									{/if}
									{option.label}
								</label>
							{/each}
						</div>
						<FieldError id="session-format-error" text={errors.format} />
					</fieldset>

					{#if draft.format === 'both'}
						<fieldset class="m-0 space-y-2.5 border-0 p-0">
							<legend class="sr-only">Répartition des places</legend>
							{#each [{ value: true, title: 'Un seul total', text: 'Chaque personne choisit, sur site ou à distance.' }, { value: false, title: 'Un total pour chaque', text: 'Par exemple 12 places sur site et 30 à distance.' }] as option (option.title)}
								<label class="flex cursor-pointer items-start gap-2.5 text-sm">
									<input
										name="session-shared"
										class="accent-light-blue mt-0.5 size-4 shrink-0 cursor-pointer"
										type="radio"
										value={option.value}
										bind:group={draft.shared}
									/>
									<span>
										<span class="text-light-blue">{option.title}</span>
										<span class="text-dark-light-blue/80 block text-xs">{option.text}</span>
									</span>
								</label>
							{/each}
						</fieldset>
					{/if}

					{#if seats.length > 0}
						<div class="grid grid-cols-2 gap-4">
							{#each seats as field (field)}
								<div>
									<FieldLabel for="session-{field}">{SEAT_LABELS[field]}</FieldLabel>
									<input
										id="session-{field}"
										class={FIELD_BASE}
										aria-describedby={errors[field] ? `session-${field}-error` : undefined}
										aria-invalid={errors[field] ? true : undefined}
										inputmode="numeric"
										min="0"
										placeholder="Nombre de places"
										step="1"
										type="number"
										bind:value={draft[field]}
									/>
									<FieldError id={`session-${field}-error`} text={errors[field]} />
								</div>
							{/each}
						</div>
					{/if}

					{#if showLocation}
						<div>
							<FieldLabel for="session-location">Lieu</FieldLabel>
							<input
								id="session-location"
								class={FIELD_BASE}
								placeholder="Salle ou bâtiment"
								type="text"
								bind:value={draft.location}
							/>
						</div>
					{/if}
					{#if showVideoLink}
						<div>
							<FieldLabel for="session-video">Lien de visioconférence</FieldLabel>
							<input
								id="session-video"
								class={FIELD_BASE}
								inputmode="url"
								placeholder="https://"
								type="text"
								bind:value={draft.videoLink}
							/>
						</div>
					{/if}
				</div>
			</SessionSection>

			<SessionSection hint="Qui peut venir, et dans quelles conditions." title="Inscriptions">
				<div class="flex flex-col gap-5">
					<label class="flex cursor-pointer items-start gap-2.5 text-sm">
						<Checkbox className="mt-0.5 size-4 shrink-0" bind:checked={draft.excusable} />
						<span>
							<span class="text-light-blue">Excuse d'absence possible</span>
							<span class="text-dark-light-blue/80 block text-xs">
								Les inscrit·es peuvent demander à être excusé·es de leurs cours.
							</span>
						</span>
					</label>
					{#if priority && priority.options.length > 0}
						<div aria-labelledby="session-priority-label" role="group">
							<p id="session-priority-label" class="text-light-blue m-0 text-sm font-medium">
								Groupes prioritaires
							</p>
							<p class="text-dark-light-blue/80 m-0 mt-1 text-xs">
								{priority.groups.length === 0
									? "Aucun : les places vont dans l'ordre d'inscription."
									: priority.exclusive
										? "Seuls ces groupes peuvent s'inscrire."
										: "Ces groupes passent d'abord. Les places restantes s'ouvrent à tous 24 h avant."}
							</p>
							<div class="mt-3 flex flex-wrap gap-2">
								{#each priority.options as option (option.value)}
									<FilterChip
										onclick={() => {
											toggleGroup(option.value);
										}}
										pressed={priority.groups.includes(option.value)}
									>
										{option.text}
									</FilterChip>
								{/each}
							</div>
							{#if priority.groups.length > 0}
								<label class="mt-4 flex cursor-pointer items-center gap-2.5 text-sm">
									<Checkbox className="size-4 shrink-0" bind:checked={priority.exclusive} />
									<span class="text-light-blue">Réserver la session à ces groupes</span>
								</label>
							{/if}
						</div>
					{/if}
				</div>
			</SessionSection>
		</div>

		<footer class="border-rule border-t px-5 py-4 sm:px-7">
			{#if failure}
				<Alert class="mb-4">{failure}</Alert>
			{:else if Object.keys(errors).length > 0}
				<p class="m-0 mb-3 text-sm text-red-300" role="alert">
					Il manque des informations, signalées en rouge.
				</p>
			{/if}
			<div class="flex flex-wrap items-center gap-3">
				{#if slot}
					<label class="text-dark-light-blue flex items-center gap-2.5 text-sm">
						Statut
						<FieldSelect class="py-2" bind:value={status}>
							{#each statusOptions as option (option.value)}
								<option value={option.value}>{option.text}</option>
							{/each}
						</FieldSelect>
					</label>
				{/if}
				<div class="ml-auto flex flex-wrap justify-end gap-3">
					<Button
						class="hidden sm:inline-flex"
						disabled={saving !== null}
						onclick={onClose}
						size="md"
						variant="ghost"
					>
						Annuler
					</Button>
					{#if status === 'draft'}
						<Button
							disabled={saving !== null}
							onclick={() => save('draft')}
							size="md"
							variant="secondary"
						>
							{saving === 'draft' ? 'Enregistrement…' : 'Enregistrer le brouillon'}
						</Button>
						<Button
							disabled={saving !== null}
							onclick={() => save('pending')}
							size="md"
							variant="primary"
						>
							{saving === 'pending' ? 'Enregistrement…' : 'Planifier la session'}
						</Button>
					{:else}
						<Button
							disabled={saving !== null}
							onclick={() => save(status)}
							size="md"
							variant="primary"
						>
							{saving ? 'Enregistrement…' : 'Enregistrer'}
						</Button>
					{/if}
				</div>
			</div>
		</footer>
	</form>
</div>
