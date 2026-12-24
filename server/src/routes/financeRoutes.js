
import { Router } from 'express';
import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Transaction from '../models/Transaction.js';
import Budget from '../models/Budget.js';
import Bill from '../models/Bill.js';
import Goal from '../models/Goal.js';
import ChatHistory from '../models/ChatHistory.js';
import { authenticate } from '../middleware/authenticate.js';
import { cleanString, amount, isoDate, monthKey } from '../middleware/validate.js';
import { currentMonth, monthParts, getSettings, monthlySummary, analytics } from '../services/financeService.js';

const router = Router();
router.use(authenticate);

const oid = id => {
    if (!mongoose.isValidObjectId(id)) {
        throw Object.assign(new Error('Invalid record ID.'), { status: 400, code: 'INVALID_ID' });
    }
    return new mongoose.Types.ObjectId(id);
};

const user = req => new mongoose.Types.ObjectId(req.user.id);

const mapBill = d => ({ ...d, id: String(d._id), name: d.billName, billName: d.billName });

const mapGoal = d => {
    const saved = Number(d.currentSavedAmount || 0);
    const target = Number(d.targetAmount || 0);
    const complete = target > 0 && saved >= target;
    const overdue = !complete && d.targetDate < new Date().toISOString().slice(0, 10);

    return {
        ...d,
        id: String(d._id),
        name: d.goalName,
        goalName: d.goalName,
        savedAmount: saved,
        currentSavedAmount: saved,
        remainingAmount: Math.max(0, target - saved),
        progressPercent: target > 0 ? Math.min(100, saved / target * 100) : 0,
        status: complete ? 'completed' : overdue ? 'overdue' : saved > 0 ? 'in-progress' : 'not-started'
    };
};

const mapExpense = d => ({ ...d, id: String(d._id) });

function validateExpense(b) {
    return {
        title: cleanString(b.title, 'Title', 100),
        amount: amount(b.amount),
        category: cleanString(b.category, 'Category', 60),
        date: isoDate(b.date, 'Date'),
        description: b.description == null ? '' : cleanString(b.description, 'Description', 300, false)
    };
}

function validateBill(b) {
    return {
        billName: cleanString(b.name ?? b.billName, 'Bill name', 100),
        amount: amount(b.amount),
        category: cleanString(b.category, 'Category', 60),
        dueDate: isoDate(b.dueDate, 'Due date'),
        status: b.status === 'paid' ? 'paid' : 'pending',
        recurring: b.recurring === true,
        frequency: b.recurring ? (['Monthly', 'Weekly', 'Yearly'].includes(b.frequency) ? b.frequency : 'Monthly') : null,
        paidDate: b.paidDate || null,
        anchorDay: Number(String(b.dueDate).slice(8, 10))
    };
}

function validateGoal(b) {
    const targetAmount = amount(b.targetAmount, 'Target amount');
    const savedAmount = amount(b.savedAmount ?? b.currentSavedAmount ?? 0, 'Saved amount', true);

    if (savedAmount > 1e9) {
        throw Object.assign(new Error('Saved amount is too large.'), { status: 400 });
    }

    return {
        goalName: cleanString(b.name ?? b.goalName, 'Goal name', 100),
        targetAmount,
        currentSavedAmount: savedAmount,
        targetDate: isoDate(b.targetDate, 'Target date'),
        description: b.description == null ? '' : cleanString(b.description, 'Description', 300, false),
        status: savedAmount >= targetAmount ? 'completed' : (b.targetDate && b.targetDate < new Date().toISOString().slice(0, 10)) ? 'overdue' : savedAmount > 0 ? 'in-progress' : 'not-started'
    };
}

// EXPENSES
router.get('/expenses', async (req, res, next) => {
    try {
        const q = { userId: user(req) };
        if (req.query.category) q.category = String(req.query.category);

        if (req.query.from || req.query.to) {
            q.date = {
                ...(req.query.from ? { $gte: isoDate(String(req.query.from), 'From date') } : {}),
                ...(req.query.to ? { $lte: isoDate(String(req.query.to), 'To date') } : {})
            };
        }

        const docs = await Expense.find(q).sort({ date: -1, createdAt: -1 }).lean();
        res.json(docs.map(mapExpense));
    } catch (e) {
        next(e);
    }
});

router.post('/expenses', async (req, res, next) => {
    try {
        const doc = await Expense.create({ userId: user(req), ...validateExpense(req.body || {}) });
        res.status(201).json(mapExpense(doc.toObject()));
    } catch (e) {
        next(e);
    }
});

router.put('/expenses/:id', updateExpense);
router.patch('/expenses/:id', updateExpense);

async function updateExpense(req, res, next) {
    try {
        const doc = await Expense.findOneAndUpdate(
            { _id: oid(req.params.id), userId: user(req) },
            { $set: validateExpense(req.body || {}) },
            { new: true, runValidators: true }
        ).lean();

        if (!doc) return res.status(404).json({ message: 'Expense not found.' });
        res.json(mapExpense(doc));
    } catch (e) {
        next(e);
    }
}

router.delete('/expenses/:id', async (req, res, next) => {
    try {
        const d = await Expense.findOneAndDelete({ _id: oid(req.params.id), userId: user(req) });
        if (!d) return res.status(404).json({ message: 'Expense not found.' });
        res.status(204).end();
    } catch (e) {
        next(e);
    }
});

// TRANSACTIONS
router.get('/transactions', async (req, res, next) => {
    try {
        const expenses = await Expense.find({ userId: user(req) }).sort({ date: -1 }).limit(200).lean();
        const incomes = await Transaction.find({ userId: user(req), type: 'income' }).sort({ date: -1 }).limit(200).lean();

        const rows = [
            ...expenses.map(e => ({ ...e, id: String(e._id), type: 'expense' })),
            ...incomes.map(i => ({ ...i, id: String(i._id) }))
        ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

        res.json(rows.slice(0, 300));
    } catch (e) {
        next(e);
    }
});

// BUDGETS
router.get('/budgets', async (req, res, next) => {
    try {
        const q = { userId: user(req) };
        if (req.query.month) {
            const p = monthParts(monthKey(String(req.query.month)));
            q.year = p.year;
            q.month = p.month;
        }

        const docs = await Budget.find(q).sort({ year: -1, month: -1 }).lean();
        res.json(docs.map(d => ({ ...d, id: String(d._id), monthKey: `${d.year}-${String(d.month).padStart(2, '0')}` })));
    } catch (e) {
        next(e);
    }
});

async function saveBudget(req, res, next) {
    try {
        const key = req.body.monthKey || (req.body.year && req.body.month ? `${req.body.year}-${String(req.body.month).padStart(2, '0')}` : currentMonth());
        const p = monthParts(monthKey(key));
        const totalBudget = amount(req.body.totalBudget ?? req.body.monthlyBudget, 'Total budget', true);
        const categoryBudgets = {};

        for (const [k, v] of Object.entries(req.body.categoryBudgets || {})) {
            categoryBudgets[k] = amount(v, `${k} budget`, true);
        }

        const d = await Budget.findOneAndUpdate(
            { userId: user(req), ...p },
            { $set: { totalBudget, categoryBudgets } },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
        ).lean();

        res.status(200).json({ ...d, id: String(d._id) });
    } catch (e) {
        next(e);
    }
}

router.post('/budgets', saveBudget);

router.put('/budgets/:id', async (req, res, next) => {
    try {
        const existing = await Budget.findOne({ _id: oid(req.params.id), userId: user(req) });
        if (!existing) return res.status(404).json({ message: 'Budget not found.' });

        const totalBudget = req.body.totalBudget === undefined ? existing.totalBudget : amount(req.body.totalBudget, 'Total budget', true);
        const categoryBudgets = req.body.categoryBudgets === undefined
            ? Object.fromEntries(existing.categoryBudgets instanceof Map ? existing.categoryBudgets.entries() : Object.entries(existing.categoryBudgets || {}))
            : Object.fromEntries(Object.entries(req.body.categoryBudgets).map(([k, v]) => [k, amount(v, `${k} budget`, true)]));

        existing.totalBudget = totalBudget;
        existing.categoryBudgets = categoryBudgets;
        await existing.save();

        res.json({ ...existing.toObject(), id: String(existing._id) });
    } catch (e) {
        next(e);
    }
});

// SETTINGS
router.get('/settings', async (req, res, next) => {
    try {
        res.json(await getSettings(user(req)));
    } catch (e) {
        next(e);
    }
});

router.patch('/settings', async (req, res, next) => {
    try {
        const key = currentMonth();
        const p = monthParts(key);
        const current = await Budget.findOne({ userId: user(req), ...p });

        const totalBudget = req.body.monthlyBudget === undefined
            ? (current?.totalBudget ?? 0)
            : amount(req.body.monthlyBudget, 'Monthly budget', true);

        const categoryBudgets = {
            ...(current?.categoryBudgets?.toJSON?.() || current?.categoryBudgets || {}),
            ...(req.body.categoryBudgets || {})
        };

        for (const [k, v] of Object.entries(categoryBudgets)) {
            categoryBudgets[k] = amount(v, `${k} budget`, true);
        }

        await Budget.findOneAndUpdate(
            { userId: user(req), ...p },
            { $set: { totalBudget, categoryBudgets } },
            { upsert: true, new: true, runValidators: true }
        );

        res.json(await getSettings(user(req)));
    } catch (e) {
        next(e);
    }
});

router.put('/income', async (req, res, next) => {
    try {
        const month = monthKey(req.body.month);
        const value = amount(req.body.amount, 'Income');
        const date = `${month}-01`;

        const doc = await Transaction.findOneAndUpdate(
            { userId: user(req), type: 'income', month },
            { $set: { title: 'Monthly income', amount: value, category: 'Income', date, description: 'Monthly income record' } },
            { new: true, upsert: true, runValidators: true }
        ).lean();

        res.json(doc);
    } catch (e) {
        next(e);
    }
});

// BILLS
router.get('/bills', async (req, res, next) => {
    try {
        const docs = await Bill.find({ userId: user(req) }).sort({ dueDate: 1 }).lean();
        res.json(docs.map(mapBill));
    } catch (e) {
        next(e);
    }
});

router.post('/bills', async (req, res, next) => {
    try {
        const d = await Bill.create({ userId: user(req), ...validateBill(req.body || {}) });
        res.status(201).json(mapBill(d.toObject()));
    } catch (e) {
        next(e);
    }
});

router.put('/bills/:id', updateBill);
router.patch('/bills/:id', updateBill);

async function updateBill(req, res, next) {
    try {
        const d = await Bill.findOneAndUpdate(
            { _id: oid(req.params.id), userId: user(req) },
            { $set: validateBill(req.body || {}) },
            { new: true, runValidators: true }
        ).lean();

        if (!d) return res.status(404).json({ message: 'Bill not found.' });
        res.json(mapBill(d));
    } catch (e) {
        next(e);
    }
}

router.delete('/bills/:id', async (req, res, next) => {
    try {
        const d = await Bill.findOneAndDelete({ _id: oid(req.params.id), userId: user(req) });
        if (!d) return res.status(404).json({ message: 'Bill not found.' });
        res.status(204).end();
    } catch (e) {
        next(e);
    }
});

router.post('/bills/:id/pay', async (req, res, next) => {
    try {
        const paid = req.body?.paid !== false;
        const filter = { _id: oid(req.params.id), userId: user(req) };
        const before = await Bill.findOne(filter);

        if (!before) return res.status(404).json({ message: 'Bill not found.' });

        if (paid && before.status !== 'paid') {
            before.status = 'paid';
            before.paidDate = new Date().toISOString().slice(0, 10);

            let createNext = false;
            if (before.recurring && !before.nextGenerated) {
                before.nextGenerated = true;
                createNext = true;
            }

            await before.save();

            if (createNext) {
                const due = new Date(`${before.dueDate}T00:00:00Z`);

                if (before.frequency === 'Weekly') due.setUTCDate(due.getUTCDate() + 7);
                else if (before.frequency === 'Yearly') due.setUTCFullYear(due.getUTCFullYear() + 1);
                else {
                    const day = before.anchorDay || due.getUTCDate();
                    due.setUTCDate(1);
                    due.setUTCMonth(due.getUTCMonth() + 1);
                    const last = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0)).getUTCDate();
                    due.setUTCDate(Math.min(day, last));
                }

                await Bill.create({
                    userId: user(req),
                    billName: before.billName,
                    amount: before.amount,
                    category: before.category,
                    dueDate: due.toISOString().slice(0, 10),
                    status: 'pending',
                    recurring: true,
                    frequency: before.frequency,
                    anchorDay: before.anchorDay
                });
            }
        } else if (!paid) {
            before.status = 'pending';
            before.paidDate = null;
            await before.save();
        }

        res.json(mapBill(before.toObject()));
    } catch (e) {
        next(e);
    }
});

router.get('/bills/upcoming', async (req, res, next) => {
    try {
        const today = new Date().toISOString().slice(0, 10);
        const docs = await Bill.find({ userId: user(req), status: 'pending', dueDate: { $gte: today } })
            .sort({ dueDate: 1 }).limit(10).lean();

        res.json(docs.map(mapBill));
    } catch (e) {
        next(e);
    }
});

// GOALS
router.get('/goals', async (req, res, next) => {
    try {
        const docs = await Goal.find({ userId: user(req) }).sort({ createdAt: -1 }).lean();
        res.json(docs.map(mapGoal));
    } catch (e) {
        next(e);
    }
});

router.post('/goals', async (req, res, next) => {
    try {
        const d = await Goal.create({ userId: user(req), ...validateGoal(req.body || {}) });
        res.status(201).json(mapGoal(d.toObject()));
    } catch (e) {
        next(e);
    }
});

router.put('/goals/:id', updateGoal);
router.patch('/goals/:id', updateGoal);

async function updateGoal(req, res, next) {
    try {
        const d = await Goal.findOne({ _id: oid(req.params.id), userId: user(req) });
        if (!d) return res.status(404).json({ message: 'Goal not found.' });

        const data = validateGoal({ ...d.toObject(), name: d.goalName, savedAmount: d.currentSavedAmount, ...(req.body || {}) });
        Object.assign(d, data);
        await d.save();

        res.json(mapGoal(d.toObject()));
    } catch (e) {
        next(e);
    }
}

router.delete('/goals/:id', async (req, res, next) => {
    try {
        const d = await Goal.findOneAndDelete({ _id: oid(req.params.id), userId: user(req) });
        if (!d) return res.status(404).json({ message: 'Goal not found.' });
        res.status(204).end();
    } catch (e) {
        next(e);
    }
});

// SUMMARY AND ANALYTICS
router.get('/summary', async (req, res, next) => {
    try {
        res.json(await monthlySummary(user(req), monthKey(String(req.query.month || currentMonth()))));
    } catch (e) {
        next(e);
    }
});

router.get('/analytics', async (req, res, next) => {
    try {
        res.json(await analytics(user(req), monthKey(String(req.query.month || currentMonth())), Number(req.query.months || 6)));
    } catch (e) {
        next(e);
    }
});

router.get('/dashboard/summary', async (req, res, next) => {
    try {
        const month = monthKey(String(req.query.month || currentMonth()));
        const [summary, charts, bills, goals] = await Promise.all([
            monthlySummary(user(req), month),
            analytics(user(req), month, 6),
            Bill.find({ userId: user(req), status: 'pending', dueDate: { $gte: new Date().toISOString().slice(0, 10) } }).sort({ dueDate: 1 }).limit(5).lean(),
            Goal.find({ userId: user(req) }).lean()
        ]);

        res.json({
            ...summary,
            monthlyExpenseSummary: charts.expenses,
            categoryWiseExpenses: charts.categories,
            upcomingBills: bills.map(mapBill),
            goals: goals.map(mapGoal),
            analytics: charts
        });
    } catch (e) {
        next(e);
    }
});

// CHAT HISTORY
router.get('/chats', async (req, res, next) => {
    try {
        const docs = await ChatHistory.find({ userId: user(req) }).sort({ updatedAt: -1 }).lean();

        res.json(docs.map(d => ({
            id: d.conversationId,
            title: d.title || 'New conversation',
            messages: (d.messages || []).map(m => ({
                role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
                content: m.content || ''
            })),
            createdAt: d.createdAt || new Date().toISOString(),
            updatedAt: d.updatedAt || d.createdAt || new Date().toISOString()
        })));
    } catch (e) {
        next(e);
    }
});

router.post('/chats', async (req, res, next) => {
    try {
        const id = cleanString(
            req.body?.id || req.body?.conversationId || new mongoose.Types.ObjectId().toString(),
            'Conversation ID',
            100
        );

        const d = await ChatHistory.findOneAndUpdate(
            { userId: user(req), conversationId: id },
            { $setOnInsert: { title: req.body?.title || 'New conversation', messages: [] } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        res.status(201).json({
            id: d.conversationId,
            title: d.title || 'New conversation',
            messages: d.messages || [],
            createdAt: d.createdAt || new Date().toISOString(),
            updatedAt: d.updatedAt || d.createdAt || new Date().toISOString()
        });
    } catch (e) {
        next(e);
    }
});

router.patch('/chats/:id', updateChat);
router.put('/chats/:id', updateChat);

async function updateChat(req, res, next) {
    try {
        const messages = Array.isArray(req.body?.messages)
            ? req.body.messages.slice(-40).map(m => ({
                role: m.role === 'model' || m.role === 'assistant'
                    ? 'assistant'
                    : 'user',
                content: cleanString(String(m.content || ''), 'Message', 4000)
            }))
            : undefined;

        const set = {};
        if (req.body?.title !== undefined) {
            set.title = cleanString(req.body.title, 'Title', 100);
        }
        if (messages !== undefined) {
            set.messages = messages;
        }

        const d = await ChatHistory.findOneAndUpdate(
            { userId: user(req), conversationId: req.params.id },
            { $set: set },
            { new: true, runValidators: true }
        );

        if (!d) {
            return res.status(404).json({ message: 'Conversation not found.' });
        }

        res.json({
            id: d.conversationId,
            title: d.title || 'New conversation',
            messages: (d.messages || []).map(m => ({
                role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
                content: m.content || ''
            })),
            createdAt: d.createdAt || new Date().toISOString(),
            updatedAt: d.updatedAt || d.createdAt || new Date().toISOString()
        });
    } catch (e) {
        next(e);
    }
}

router.delete('/chats/:id', async (req, res, next) => {
    try {
        const d = await ChatHistory.findOneAndDelete({
            userId: user(req),
            conversationId: req.params.id
        });

        if (!d) return res.status(404).json({ message: 'Conversation not found.' });
        res.status(204).end();
    } catch (e) {
        next(e);
    }
});

export default router;
