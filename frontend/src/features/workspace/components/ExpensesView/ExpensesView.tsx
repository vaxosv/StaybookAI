import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import { request, dollars } from '../../services/client';

export function ExpensesView({ workspace }: { workspace: Workspace }) {
  const { records, run, busy, name } = workspace;
  const [expense, setExpense] = useState<{
    id?: string;
    description: string;
    date: string;
    amount: string;
    propertyId: string;
  } | null>(null);
  const expenseEdit = expense?.id;
  if (expense)
    return (
      <section className="card">
        <h2>{expenseEdit ? 'Edit expense' : 'Add expense'}</h2>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const data = {
                description: expense.description,
                date: expense.date,
                amountCents: Math.round(Number(expense.amount) * 100),
                propertyId: expense.propertyId || null,
              };
              await request(
                expenseEdit ? '/expense-edit' : '/expense',
                expenseEdit ? { id: expenseEdit, data } : data,
              );
              setExpense(null);
            });
          }}
        >
          <label>
            Description
            <input
              autoFocus
              required
              value={expense.description}
              onChange={(e) => setExpense({ ...expense, description: e.target.value })}
            />
          </label>
          <label>
            Date
            <input
              required
              type="date"
              value={expense.date}
              onChange={(e) => setExpense({ ...expense, date: e.target.value })}
            />
          </label>
          <label>
            Amount (USD)
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={expense.amount}
              onChange={(e) => setExpense({ ...expense, amount: e.target.value })}
            />
          </label>
          <label>
            Apartment
            <select
              value={expense.propertyId}
              onChange={(e) => setExpense({ ...expense, propertyId: e.target.value })}
            >
              <option value="">General</option>
              {records.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="primary" disabled={busy}>
              {expenseEdit ? 'Save expense' : 'Add expense'}
            </button>
            <button type="button" disabled={busy} onClick={() => setExpense(null)}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  return (
    <section className="card">
      <div className="row">
        <h2>Expenses</h2>
        <button
          className="primary new-stay"
          onClick={() => setExpense({ description: '', date: '', amount: '', propertyId: '' })}
        >
          <Plus size={16} />
          Add expense
        </button>
      </div>
      <p>
        Total expenses: {dollars(records.expenses.reduce((sum, x) => sum + x.amountCents, 0))} · Cash
        received less expenses:{' '}
        {dollars(
          records.payments.reduce((sum, x) => sum + x.amountCents, 0) -
            records.expenses.reduce((sum, x) => sum + x.amountCents, 0),
        )}
      </p>
      <div className="list">
        {records.expenses.map((x) => (
          <div className="item" key={x.id}>
            <div>
              <strong>{x.description}</strong>
              <p>
                {x.date} · {x.propertyId ? name(x.propertyId) : 'General'}
              </p>
            </div>
            <strong>{dollars(x.amountCents)}</strong>
            <button
              onClick={() => {
                setExpense({
                  id: x.id,
                  description: x.description,
                  date: x.date,
                  amount: String(x.amountCents / 100),
                  propertyId: x.propertyId ?? '',
                });
              }}
            >
              Edit
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
