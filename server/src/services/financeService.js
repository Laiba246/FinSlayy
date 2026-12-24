import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Transaction from '../models/Transaction.js';
import Budget from '../models/Budget.js';
import Bill from '../models/Bill.js';
import Goal from '../models/Goal.js';

export const currentMonth = () => new Date().toISOString().slice(0, 7);
export const monthParts = key => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });
export async function getSettings(userId) {
  const key = currentMonth(); const { year, month } = monthParts(key);
  const b = await Budget.findOne({ userId, year, month }).lean();
  const income = await Transaction.find({ userId, type: 'income' }).sort({ month: 1 }).lean();
  const incomeByMonth = Object.fromEntries(income.map(x => [x.month, x.amount]));
  return { monthlyBudget: b?.totalBudget ?? null, categoryBudgets: b?.categoryBudgets ? Object.fromEntries(b.categoryBudgets instanceof Map ? b.categoryBudgets.entries() : Object.entries(b.categoryBudgets)) : {}, incomeByMonth };
}
export async function incomeFor(userId, month) {
  const item = await Transaction.findOne({ userId, type: 'income', month: { $lte: month } }).sort({ month: -1 }).lean();
  return item?.amount ?? null;
}
export async function monthlySummary(userId, month) {
  const start = `${month}-01`, end = `${month}-31`;
  const [agg, budget, income, goals] = await Promise.all([
    Expense.aggregate([{ $match: { userId: new mongoose.Types.ObjectId(String(userId)), date: { $gte: start, $lte: end } } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Budget.findOne({ userId, ...monthParts(month) }).lean(), incomeFor(userId, month),
    Goal.find({ userId }).select('currentSavedAmount targetAmount').lean()
  ]);
  const totalExpenses = agg[0]?.total || 0;
  const totalSavings = goals.reduce((s, g) => s + Number(g.currentSavedAmount || 0), 0);
  const monthlyBudget = budget?.totalBudget ?? null;
  return { month, income, totalIncome: income, totalExpenses, expenseCount: agg[0]?.count || 0, availableBalance: income === null ? null : income - totalExpenses, totalSavings, goalCount: goals.length, budget: { hasBudget: monthlyBudget !== null && monthlyBudget > 0, monthlyBudget: monthlyBudget || 0, totalSpent: totalExpenses, remaining: monthlyBudget > 0 ? monthlyBudget - totalExpenses : null, usagePercent: monthlyBudget > 0 ? totalExpenses / monthlyBudget * 100 : null, status: monthlyBudget > 0 ? (totalExpenses > monthlyBudget ? 'over' : totalExpenses / monthlyBudget >= .8 ? 'warning' : 'ok') : 'none' } };
}
export async function analytics(userId, month, count = 6) {
  const months = []; const [y, m] = month.split('-').map(Number);
  for (let i = Math.min(12, Math.max(1, count)) - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
  const start = `${months[0]}-01`, end = `${month}-31`;
  const [expenses, incomes, settings] = await Promise.all([
    Expense.find({ userId, date: { $gte: start, $lte: end } }).lean(),
    Transaction.find({ userId, type: 'income', month: { $lte: month } }).sort({ month: 1 }).lean(),
    getSettings(userId)
  ]);
  const totals = Object.fromEntries(months.map(mo => [mo, 0])); const incomeTotals = Object.fromEntries(months.map(mo => [mo, null]));
  const categories = {};
  for (const e of expenses) { const mo = e.date.slice(0, 7); if (totals[mo] !== undefined) totals[mo] += e.amount; if (mo === month) categories[e.category] = (categories[e.category] || 0) + e.amount; }
  let carry = null;
  for (const x of incomes) { if (x.month < months[0]) carry = x.amount; else incomeTotals[x.month] = x.amount; }
  for (const mo of months) { if (incomeTotals[mo] !== null) carry = incomeTotals[mo]; incomeTotals[mo] = carry; }
  return { month, months, income: months.map(mo => incomeTotals[mo]), expenses: months.map(mo => totals[mo]), categories, categoryBudgets: settings.categoryBudgets || {} };
}
