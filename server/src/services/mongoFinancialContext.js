import Expense from '../models/Expense.js';
import Transaction from '../models/Transaction.js';
import Budget from '../models/Budget.js';
import Bill from '../models/Bill.js';
import Goal from '../models/Goal.js';
import { monthParts, incomeFor } from './financeService.js';

export async function loadMongoFinancialContext(userId, month) {
  if (!userId) throw Object.assign(new Error('Authenticated user is required.'), { status: 401 });
  const { year, month: monthNumber } = monthParts(month);
  const start = `${month}-01`, end = `${month}-31`;
  const [expenses, bills, goals, budget, income] = await Promise.all([
    Expense.find({ userId, date: { $gte: start, $lte: end } }).sort({ date: -1 }).limit(100).lean(),
    Bill.find({ userId, status: 'pending' }).sort({ dueDate: 1 }).limit(30).lean(),
    Goal.find({ userId }).limit(30).lean(),
    Budget.findOne({ userId, year, month: monthNumber }).lean(),
    incomeFor(userId, month)
  ]);
  const totalExpenses = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  return {
    currency: 'Rs.', month, income, totalExpenses,
    availableBalance: income === null ? null : income - totalExpenses,
    monthlyBudget: budget?.totalBudget ?? null,
    categoryBudgets: budget?.categoryBudgets || {},
    expenses: expenses.map(({ title, amount, category, date, description }) => ({ title, amount, category, date, description })),
    bills: bills.map(({ billName, amount, dueDate, status, recurring }) => ({ name: billName, amount, dueDate, status, recurring })),
    goals: goals.map(({ goalName, targetAmount, currentSavedAmount, targetDate, status }) => ({ name: goalName, targetAmount, savedAmount: currentSavedAmount, targetDate, status }))
  };
}
