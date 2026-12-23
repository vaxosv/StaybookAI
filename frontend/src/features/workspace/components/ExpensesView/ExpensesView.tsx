import { useState } from 'react';
import { Plus, ReceiptText, Wallet } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import { request, dollars } from '../../services/client';
import styles from './ExpensesView.module.css';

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
  const totalExpenses = records.expenses.reduce((sum, item) => sum + item.amountCents, 0);
  const cashReceived = records.payments.reduce((sum, item) => sum + item.amountCents, 0);
  const addExpense = () => setExpense({ description: '', date: '', amount: '', propertyId: '' });
  if (expense)
    return (
      <section className="card">
        <button className={styles.backButton} type="button" disabled={busy} onClick={() => setExpense(null)}>← Back to expenses</button>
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
          <div className={`actions ${styles.formActions}`}>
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
    <div className={styles.page}>
      <div className={styles.pageHeading}>
        <div>
          <h2>Expenses</h2>
          <p>Keep track of your rental costs.</p>
        </div>
        <button
          className="primary new-stay"
          onClick={addExpense}
        >
          <Plus size={16} />
          Add expense
        </button>
      </div>
      <div className={styles.summary} aria-label="All-time financial summary">
        <div className={styles.summaryCard}>
          <span className={styles.summaryIcon}><ReceiptText size={19} /></span>
          <div><span>Total expenses</span><strong>{dollars(totalExpenses)}</strong><small>All time</small></div>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryIcon}><Wallet size={19} /></span>
          <div><span>Cash received less expenses</span><strong>{dollars(cashReceived - totalExpenses)}</strong><small>All time</small></div>
        </div>
      </div>
      <section className={`card ${styles.expenseCard}`}>
        <div className={styles.listHeading}>
          <div><h3>Expense history</h3><p>Your recorded expenses, all in one place.</p></div>
          <span>{records.expenses.length} {records.expenses.length === 1 ? 'expense' : 'expenses'}</span>
        </div>
        {records.expenses.length === 0 && <div className={styles.emptyState}>
          <span className={styles.emptyIcon}><ReceiptText size={24} /></span>
          <strong>No expenses yet</strong>
          <p>When you add an expense, it will appear here.</p>
          <button onClick={addExpense}><Plus size={16} /> Add your first expense</button>
        </div>}
        <div className={styles.expenseList}>
        {records.expenses.map((x) => (
          <div className={styles.expenseItem} key={x.id}>
            <span className={styles.itemIcon}><ReceiptText size={18} /></span>
            <div className={styles.itemDetails}>
              <strong>{x.description}</strong>
              <p>
                {x.date} · {x.propertyId ? name(x.propertyId) : 'General'}
              </p>
            </div>
            <strong className={styles.amount}>{dollars(x.amountCents)}</strong>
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
    </div>
  );
}
