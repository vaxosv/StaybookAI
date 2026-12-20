import type { Workspace } from '../../hooks/use-workspace';
import { request, dollars } from '../../services/client';

export function ExpensesView({ workspace }: { workspace: Workspace }) {
  const { records, expense, setExpense, expenseEdit, setExpenseEdit, run, busy, name } = workspace;
  return (
    <section className="card">
      <h2>Expenses</h2>
      <p>
        Track costs for your properties. Total:{' '}
        {dollars(records.expenses.reduce((sum, x) => sum + x.amountCents, 0))} · Cash received less
        expenses:{' '}
        {dollars(
          records.payments.reduce((sum, x) => sum + x.amountCents, 0) -
            records.expenses.reduce((sum, x) => sum + x.amountCents, 0),
        )}
      </p>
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
            setExpenseEdit(null);
            setExpense({ description: '', date: '', amount: '', propertyId: '' });
          });
        }}
      >
        <label>
          Description
          <input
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
        <button className="primary" disabled={busy}>
          {expenseEdit ? 'Save expense' : 'Add expense'}
        </button>
        {expenseEdit && (
          <button
            type="button"
            onClick={() => {
              setExpenseEdit(null);
              setExpense({ description: '', date: '', amount: '', propertyId: '' });
            }}
          >
            Discard
          </button>
        )}
      </form>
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
                setExpenseEdit(x.id);
                setExpense({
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
