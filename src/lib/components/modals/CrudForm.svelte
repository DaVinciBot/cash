<script lang="ts">
	import { Button, Checkbox, OverlayBackdrop } from '@davincibot/components';
	import type {
		AutocompleteCompletion,
		CrudField,
		DocumentPreview,
		FieldValue
	} from '#lib/types/crud.js';

	type SubmitEventHandler = (event: MouseEvent) => void | Promise<void>;
	type CloseEventHandler = (event: MouseEvent) => void | Promise<void>;

	interface Props {
		type?: string;
		type_accord?: string;
		action?: string;
		fields?: CrudField[];
		id?: string;
		title?: string;
		submitLabel?: string;
		submitLoadingLabel?: string;
		submitting?: boolean;
		error?: string | null;
		onSubmit?: SubmitEventHandler;
		onClose?: CloseEventHandler;
	}

	const noop = () => undefined;

	let {
		type = 'Utilisateur',
		type_accord = 'un',
		action = 'Ajouter',
		fields = $bindable([]),
		id = 'CrudModal',
		title = `${action} ${type_accord} ${type}`,
		submitLabel = title,
		submitLoadingLabel = 'Chargement...',
		submitting = false,
		error = null,
		onSubmit = noop,
		onClose = noop
	}: Props = $props();

	let autocompleteValues: Record<string, string> = $state({});
	let autocompleteCompletions: Record<string, AutocompleteCompletion[]> = $state({});
	let autocompleteImages: Record<string, string | null> = $state({});
	let autocompleteRequestIds: Record<string, number> = $state({});

	/**
	 * La zone de texte grandit avec son contenu (#38) : une annonce Discord ou une
	 * description de formation se relit d'un bloc, sans ascenseur de trois lignes.
	 */
	function autogrow(node: HTMLTextAreaElement) {
		const fit = () => {
			node.style.height = 'auto';
			node.style.height = `${String(node.scrollHeight + 2)}px`;
		};
		fit();
		node.addEventListener('input', fit);
		return {
			destroy() {
				node.removeEventListener('input', fit);
			}
		};
	}

	function fieldId(field: CrudField): string {
		return field.id ?? field.name.toLowerCase();
	}

	function stringValue(value: FieldValue): string {
		if (typeof value === 'string') {
			return value;
		}
		if (typeof value === 'number' || typeof value === 'boolean') {
			return String(value);
		}
		return '';
	}

	function inputValue(value: FieldValue): string | number {
		return typeof value === 'number' ? value : stringValue(value);
	}

	function documentPreviews(value: FieldValue): DocumentPreview[] {
		return Array.isArray(value) ? value : [];
	}

	function fileName(value: FieldValue): string {
		return value instanceof File ? value.name : '';
	}

	function completionKey(completion: AutocompleteCompletion): string {
		return String(completion.id ?? completion.value);
	}

	function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
		return typeof value === 'object' && value !== null && 'then' in value;
	}

	function filesFromEvent(event: Event): File[] {
		const target = event.currentTarget;
		return target instanceof HTMLInputElement ? Array.from(target.files ?? []) : [];
	}
</script>

<div
	{id}
	class="fixed inset-0 z-50 flex items-center justify-center p-4"
	aria-modal="true"
	role="dialog"
	tabindex="-1"
>
	<OverlayBackdrop />
	<div class="relative flex max-h-full w-full items-center justify-center">
		<!-- Modal content -->
		<div
			id="CrudPopup"
			class="border-rule bg-surface-modal relative flex max-h-[min(85dvh,720px)] w-full max-w-[min(48rem,100%)] flex-col overflow-hidden rounded-2xl border shadow-[0_26px_70px_rgba(2,6,30,0.6)] sm:min-w-96"
		>
			<div class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
				<!-- Modal header -->
				<div class="mb-4 flex justify-between rounded-t sm:mb-5">
					<h3 class="text-light-blue m-0 text-lg font-semibold">
						{title}
					</h3>
					<Button
						class="ml-auto inline-flex items-center"
						onclick={(e: MouseEvent) => onClose(e)}
						size="icon"
						variant="ghost"
					>
						<svg
							class="h-5 w-5"
							aria-hidden="true"
							fill="currentColor"
							viewBox="0 0 20 20"
							xmlns="http://www.w3.org/2000/svg"
							><path
								clip-rule="evenodd"
								d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
								fill-rule="evenodd"
							></path></svg
						>
						<span class="sr-only">Close modal</span>
					</Button>
				</div>
				<!-- Modal body -->
				<form action="#">
					<div class="mb-4 grid gap-4 sm:grid-cols-2">
						{#each fields as field (fieldId(field))}
							<div class={[field.wide && 'col-span-2', field.error && 'field-invalid']}>
								{#if field.type === 'document' || field.type === 'img'}
									<p
										class="mb-2 block text-sm font-medium text-white"
										data-utils={field.data ?? ''}
									>
										{field.name}
									</p>
								{:else if field.type !== 'duplicate' && field.type !== 'info'}
									<div
										class="mb-2 block text-sm font-medium text-white"
										data-utils={field.data ?? ''}
									>
										{field.name}{field.required ? ' *' : ''}
									</div>
								{/if}
								{#if field.type === 'select'}
									<select
										id={fieldId(field)}
										name={fieldId(field)}
										class="almarai-regular focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted block w-full cursor-pointer rounded-lg border p-2.5 text-sm text-white"
										disabled={field.readonly ?? false}
										multiple={field.multiple ?? false}
										onchange={field.onChange ?? null}
									>
										{#if !field.readonly && !field.required && !field.multiple}<option
												selected={!field.autoselect}
												value="NULL">----------</option
											>
										{/if}
										{#each field.options ?? [] as option (option.value)}
											<option
												data-utils={option.data ?? ''}
												selected={option.selected}
												value={option.value}>{option.text}</option
											>
										{/each}
									</select>
								{:else if field.type === 'info'}
									<p
										class="bg-dark-blue/60 text-light-blue mb-2 block max-w-prose rounded-lg p-3 text-justify text-sm"
									>
										{field.text}
									</p>
								{:else if field.type === 'number'}
									<input
										id={fieldId(field)}
										name={fieldId(field)}
										class=" focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted block w-full rounded-lg border p-2.5 text-sm text-white"
										max={field.max ?? 2000}
										min={field.min ?? 0}
										placeholder={field.placeholder ?? field.name.toLowerCase()}
										readonly={field.readonly ?? false}
										required={field.required}
										step={field.step ?? 1}
										type="number"
										value={inputValue(field.value)}
									/>
								{:else if field.type === 'textarea'}
									<textarea
										id={fieldId(field)}
										name={fieldId(field)}
										class=" focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted block max-h-[60vh] min-h-24 w-full resize-y rounded-lg border p-2.5 text-sm text-white"
										placeholder={field.placeholder ?? field.name.toLowerCase()}
										readonly={field.readonly ?? false}
										required={field.required}
										value={stringValue(field.value)}
										use:autogrow></textarea>
								{:else if field.type === 'img'}
									<input
										id={fieldId(field)}
										name={fieldId(field)}
										class="hidden"
										accept="image/png, image/jpeg"
										onchange={field.onChange ??
											((e: Event) => {
												const file = filesFromEvent(e)[0];
												if (file) {
													const reader = new FileReader();
													reader.onload = (fileEvent) => {
														const result = fileEvent.target?.result;
														if (typeof result === 'string') {
															field.value = result;
														}
													};
													reader.readAsDataURL(file);
												}
											})}
										type="file"
									/>
									<label
										class="focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted flex h-12 w-full items-center justify-center rounded-lg border p-2.5 text-sm text-white"
										for={fieldId(field)}
									>
										{#if field.value}
											<img
												id="svelte_breffffffffff"
												class="h-full w-full rounded-lg object-contain"
												alt={field.name}
												src={stringValue(field.value)}
											/>
										{:else}
											<svg
												class="fill-dark-light-blue h-6 w-6"
												viewBox="0 0 24 24"
												xmlns="http://www.w3.org/2000/svg"
												><path
													d="M12 8.25a.75.75 0 0 1 .75.75v2.25H15a.75.75 0 0 1 0 1.5h-2.25V15a.75.75 0 0 1-1.5 0v-2.25H9a.75.75 0 0 1 0-1.5h2.25V9a.75.75 0 0 1 .75-.75Z"
												></path><path
													d="M3 3a2 2 0 0 1 2-2h9.982a2 2 0 0 1 1.414.586l4.018 4.018A2 2 0 0 1 21 7.018V21a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3Zm2-.5a.5.5 0 0 0-.5.5v18a.5.5 0 0 0 .5.5h14a.5.5 0 0 0 .5-.5V7.018a.5.5 0 0 0-.146-.354l-4.018-4.018a.5.5 0 0 0-.354-.146H5Z"
												></path></svg
											>
										{/if}
									</label>
								{:else if field.type === 'document'}
									{#if field.multiple}
										<div
											class="border-rule-strong bg-dark-blue/60 mb-2 flex w-full flex-col items-center justify-center rounded-lg border p-2.5 text-sm text-white"
										>
											{#each documentPreviews(field.value) as doc (doc.id ?? doc.name)}
												<div class="border-rule-strong flex w-full items-center gap-2 py-1">
													<svg
														class="octicon octicon-file"
														aria-hidden="true"
														data-view-component="true"
														fill="white"
														height="16"
														version="1.1"
														viewBox="0 0 16 16"
														width="16"
													>
														<path
															d="M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688l-.011-.013-2.914-2.914-.013-.011Z"
														></path>
													</svg>
													<p>
														{doc.name}
													</p>
													<Button
														class="ml-auto inline-flex items-center"
														aria-label={`Remove ${doc.name}`}
														onclick={async (e: MouseEvent) => {
															field.value = documentPreviews(field.value).filter(
																(el) => el.name !== doc.name
															);
															if (field.onRemove) {
																await field.onRemove(e, doc.name);
															}
														}}
														size="icon"
														variant="icon"
													>
														<svg
															class="octicon octicon-x"
															aria-hidden="true"
															data-view-component="true"
															fill="white"
															height="16"
															version="1.1"
															viewBox="0 0 16 16"
															width="16"
														>
															<path
																d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"
															></path>
														</svg>
													</Button>
												</div>
											{/each}
										</div>
									{/if}
									<input
										id={fieldId(field)}
										name={fieldId(field)}
										class="hidden"
										accept="image/png, image/jpeg, application/pdf, application/octet-stream"
										multiple={field.multiple ?? false}
										onchange={field.onChange ??
											((e: Event) => {
												const selectedFiles = filesFromEvent(e);
												if (selectedFiles.length) {
													if (field.multiple) {
														const temp_arr: DocumentPreview[] = selectedFiles.map((file) => {
															return { name: file.name, type: file.type, value: '' };
														});
														for (let i = 0; i < temp_arr.length; i++) {
															const preview = temp_arr[i];
															const file = selectedFiles[i];
															if (preview && file && preview.type.split('/')[0] === 'image') {
																const reader = new FileReader();
																reader.onload = (fileEvent) => {
																	const result = fileEvent.target?.result;
																	if (typeof result === 'string') {
																		preview.value = result;
																	}
																};
																reader.readAsDataURL(file);
															}
														}
														field.value = [...documentPreviews(field.value), ...temp_arr];
													} else {
														const file = selectedFiles[0];
														if (!file) {
															return;
														}
														field.data = file.type.split('/')[0];
														if (field.data === 'image') {
															const reader = new FileReader();
															reader.onload = (fileEvent) => {
																const result = fileEvent.target?.result;
																if (typeof result === 'string') {
																	field.value = result;
																}
															};
															reader.readAsDataURL(file);
														} else {
															field.value = file;
														}
													}
												}
											})}
										type="file"
									/>
									<label
										class="focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted flex h-12 w-full items-center justify-center rounded-lg border p-2.5 text-sm text-white"
										for={fieldId(field)}
									>
										{#if field.value && field.data === 'image' && !field.multiple}
											<img
												id="svelte_breffffffffff"
												class="h-full w-full rounded-lg object-contain"
												alt={field.name}
												src={stringValue(field.value)}
											/>
										{:else if field.value && field.data === 'application' && !field.multiple}
											<p>
												{fileName(field.value)}
											</p>
										{:else}
											<svg
												class="fill-dark-light-blue h-6 w-6"
												viewBox="0 0 24 24"
												xmlns="http://www.w3.org/2000/svg"
												><path
													d="M12 8.25a.75.75 0 0 1 .75.75v2.25H15a.75.75 0 0 1 0 1.5h-2.25V15a.75.75 0 0 1-1.5 0v-2.25H9a.75.75 0 0 1 0-1.5h2.25V9a.75.75 0 0 1 .75-.75Z"
												></path><path
													d="M3 3a2 2 0 0 1 2-2h9.982a2 2 0 0 1 1.414.586l4.018 4.018A2 2 0 0 1 21 7.018V21a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3Zm2-.5a.5.5 0 0 0-.5.5v18a.5.5 0 0 0 .5.5h14a.5.5 0 0 0 .5-.5V7.018a.5.5 0 0 0-.146-.354l-4.018-4.018a.5.5 0 0 0-.354-.146H5Z"
												></path></svg
											>
										{/if}
									</label>
								{:else if field.type === 'duplicate'}
									<!--Duplicate is a + btn to replicate the last collumn -->
									<Button
										class="h-8 w-full items-center justify-center"
										onclick={() => {
											const clean_filter = fields.filter((el) => el.type !== 'duplicate');
											let lasts: CrudField[] = []; // get the last full row, 1 if wide, 2 if not
											for (let i = clean_filter.length - 1; i >= 0; i--) {
												if (lasts.length === 2) {
													break;
												}
												const fieldToClone = clean_filter[i];
												if (!fieldToClone) {
													continue;
												}
												if (fieldToClone.wide) {
													lasts.push({ ...fieldToClone });
													break;
												} else {
													lasts.push({ ...fieldToClone });
												}
											}

											// drop the values of lasts to avoid duplicate
											lasts = lasts.map((el) => {
												el.value = '';
												el.data = '';
												// add number at the end of the id
												const match = el.id?.match(/\d+/g)?.[0];
												const num = match ? Number.parseInt(match, 10) : 0;
												if (num && el.id) {
													el.id = el.id.replace(/\d+/g, String(num + 1));
												} else {
													el.id = `${el.id ?? fieldId(el)}_1`;
												}
												return el;
											});

											fields = [
												...clean_filter,
												...lasts.reverse(),
												{ name: 'duplicate', type: 'duplicate', wide: true }
											];
										}}
										size="sm"
										variant="secondary"
										>+
									</Button>
								{:else if field.type === 'autocomplete'}
									{@const fieldKey = fieldId(field)}
									{@const inputValue = autocompleteValues[fieldKey] ?? field.value ?? ''}
									{@const completion = autocompleteCompletions[fieldKey] ?? field.completion ?? []}
									{@const displayImage = autocompleteImages[fieldKey] ?? field.image}
									<div class="relative w-full">
										<div
											class="focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted flex w-full items-center justify-center rounded-lg border text-sm text-white"
										>
											{#if displayImage}
												<img
													class="ml-2 h-6 w-6 rounded-full"
													alt={field.name}
													src={displayImage}
												/>
											{/if}
											<input
												id={fieldId(field)}
												name={fieldId(field)}
												class=" bordertext-sm focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted block w-full rounded-lg p-2.5 text-white"
												oninput={(
													e: Event & {
														currentTarget: EventTarget & HTMLInputElement;
													}
												) => {
													const target = e.currentTarget;
													if (!(target instanceof HTMLInputElement)) {
														return;
													}
													const nextValue = target.value;
													autocompleteValues = {
														...autocompleteValues,
														[fieldKey]: nextValue
													};
													field.value = nextValue;
													const result = field.onChange?.(e);
													if (isPromiseLike<AutocompleteCompletion[] | undefined>(result)) {
														const requestId = (autocompleteRequestIds[fieldKey] ?? 0) + 1;
														autocompleteRequestIds = {
															...autocompleteRequestIds,
															[fieldKey]: requestId
														};
														result
															.then((completion) => {
																if (autocompleteRequestIds[fieldKey] !== requestId) {
																	return;
																}
																autocompleteCompletions = {
																	...autocompleteCompletions,
																	[fieldKey]: completion ?? []
																};
															})
															.catch(() => {
																if (autocompleteRequestIds[fieldKey] !== requestId) {
																	return;
																}
																autocompleteCompletions = {
																	...autocompleteCompletions,
																	[fieldKey]: []
																};
															});
													} else {
														autocompleteCompletions = {
															...autocompleteCompletions,
															[fieldKey]: result ?? []
														};
													}
												}}
												placeholder={field.placeholder ?? field.name.toLowerCase()}
												readonly={field.readonly ?? false}
												required={field.required}
												type="text"
												value={stringValue(inputValue)}
											/>
										</div>
										{#if completion.length > 0}
											<div
												class="almarai-regular border-rule-strong bg-surface-modal text-light-blue absolute top-full left-0 z-50 mt-2 flex max-h-56 w-full flex-col gap-0.5 overflow-y-auto rounded-xl border p-1 text-sm shadow-[0_16px_40px_rgba(2,6,30,0.7)]"
											>
												{#each completion as c (completionKey(c))}
													<!-- Ligne de résultat : volontairement hors du système de boutons. Ce n'est
														 pas un bouton mais une ligne de liste rendue cliquable — lui donner une
														 variante la détacherait de la liste qu'elle compose. -->
													<button
														class="almarai-regular hover:bg-blue-gray/25 focus-visible:bg-blue-gray/25 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:text-white focus-visible:text-white focus-visible:outline-none"
														onclick={async () => {
															field.value = c.text;
															field.data = c.value;
															field.completion = [];
															// add image to field if exists
															if (c.image) {
																field.image = c.image;
															}
															autocompleteImages = {
																...autocompleteImages,
																[fieldKey]: c.image ?? null
															};
															// call onSelect function if exists
															await field.onSelect?.(c.value);
															autocompleteValues = {
																...autocompleteValues,
																[fieldKey]: c.text
															};
															autocompleteCompletions = {
																...autocompleteCompletions,
																[fieldKey]: []
															};
														}}
														type="button"
													>
														{#if c.image}
															<img
																class="h-6 w-6 shrink-0 rounded-full"
																alt={c.text}
																src={c.image}
															/>
														{/if}
														<div class="flex flex-col items-start">
															<p>
																{c.text}
															</p>
															{#if c.subtext}
																<p class="text-muted text-xs">{c.subtext}</p>
															{/if}
														</div>
													</button>
												{/each}
											</div>
										{/if}
									</div>
								{:else if field.type === 'checkbox'}
									<label
										class="border-rule-strong bg-dark-blue/60 text-light-blue flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-sm"
										for={fieldId(field)}
									>
										<Checkbox
											id={fieldId(field)}
											name={fieldId(field)}
											checked={field.checked ?? false}
											className="size-4"
											disabled={field.readonly ?? false}
											onchange={(event: Event) => {
												const target = event.currentTarget as HTMLInputElement | null;
												field.checked = target?.checked === true;
												fields = [...fields];
											}}
											required={field.required}
											value={stringValue(field.value)}
										/>
										<div class="flex flex-row items-center gap-2">
											<span class="text-sm text-white">
												{field.checked ? 'Oui' : 'Non'}
											</span>
											<span class="text-dark-light-blue text-xs">Cochez pour activer</span>
										</div>
									</label>
								{:else}
									<input
										id={fieldId(field)}
										name={fieldId(field)}
										class="focus:border-light-blue/70 border-rule-strong bg-dark-blue/60 placeholder:text-muted block w-full cursor-text rounded-lg border p-2.5 text-sm text-white"
										placeholder={field.placeholder ?? field.name.toLowerCase()}
										readonly={field.readonly ?? false}
										required={field.required}
										type={field.type}
										value={inputValue(field.value)}
									/>
								{/if}
								{#if field.error}
									<p class="mt-1.5 text-xs text-red-300" role="alert">{field.error}</p>
								{/if}
							</div>
						{/each}
					</div>
					{#if error}
						<p
							class="mb-4 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30"
							role="alert"
						>
							{error}
						</p>
					{/if}
					<Button
						class={submitting ? 'cursor-not-allowed opacity-60' : ''}
						disabled={submitting}
						onclick={(e: MouseEvent) => {
							if (submitting) {
								return;
							}
							void onSubmit(e);
						}}
						size="md"
						type="submit"
						variant="primary"
					>
						<svg
							class={`mr-1 -ml-1 h-6 w-6 ${submitting ? 'animate-spin' : ''}`}
							fill="currentColor"
							viewBox="0 0 20 20"
							xmlns="http://www.w3.org/2000/svg"
							><path
								clip-rule="evenodd"
								d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z"
								fill-rule="evenodd"
							></path></svg
						>
						{submitting ? submitLoadingLabel : submitLabel}
					</Button>
				</form>
			</div>
		</div>
	</div>
</div>

<style>
	.field-invalid :is(input, select, textarea) {
		border-color: var(--color-red-400);
	}
</style>
