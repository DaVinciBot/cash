import { describe, expect, it, vi } from 'vitest';

import { actions } from '../../src/routes/budgets/+page.server.js';

const createBudget = actions.create;

if (!createBudget) {
	throw new Error('Budget create action is not registered.');
}

function formRequest(entries: Record<string, string>): Request {
	const form = new FormData();
	for (const [key, value] of Object.entries(entries)) {
		form.set(key, value);
	}
	return new Request('http://localhost/budgets', { method: 'POST', body: form });
}

describe('création de budget', () => {
	it('convertit un montant français en nombre avant insertion', async () => {
		const insert = vi.fn().mockResolvedValue({ error: null });
		const from = vi.fn(() => ({ insert }));
		const supabase = { schema: vi.fn(() => ({ from })) };

		await createBudget({
			locals: { supabase } as never,
			request: formRequest({
				name: 'Matériel',
				school_year_id: '12',
				parent_id: '',
				amount_ttc: '125,50'
			})
		} as never);

		expect(insert).toHaveBeenCalledWith({
			name: 'Matériel',
			parent_id: null,
			school_year_id: 12,
			amount_ttc: 125.5
		});
	});

	it('refuse un montant nul avant la requête et affiche une erreur claire', async () => {
		const insert = vi.fn();
		const supabase = { schema: vi.fn() };

		const result = await createBudget({
			locals: { supabase } as never,
			request: formRequest({
				name: 'Matériel',
				school_year_id: '12',
				parent_id: '',
				amount_ttc: '0'
			})
		} as never);

		expect(insert).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			status: 400,
			data: { message: 'Le montant doit être supérieur à zéro.' }
		});
	});

	it('refuse une année scolaire manquante avec un message explicite', async () => {
		const supabase = { schema: vi.fn() };

		const result = await createBudget({
			locals: { supabase } as never,
			request: formRequest({ name: 'Matériel', school_year_id: '', parent_id: '' })
		} as never);

		expect(supabase.schema).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			status: 400,
			data: {
				message:
					'Aucune année scolaire valide n’est sélectionnée. Actualisez la page puis réessayez.'
			}
		});
	});
});
