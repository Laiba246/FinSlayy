import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import ChatHistory from '../models/ChatHistory.js';
import { authenticate } from '../middleware/authenticate.js';
import { generateChatReply, generateDashboardRecommendations } from '../services/geminiService.js';
import { loadMongoFinancialContext } from '../services/mongoFinancialContext.js';
import { currentMonth } from '../services/financeService.js';
const router = Router();
router.use(authenticate);
router.use(rateLimit({ windowMs: 60_000, limit: 15, standardHeaders: true, legacyHeaders: false }));
router.post('/chat', async (req, res, next) => {
  try {
    const message = req.body?.message;
    const conversationId = req.body?.conversationId;
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) return res.status(400).json({ message: 'Message must contain 1–2000 characters.', code: 'INVALID_MESSAGE' });
    if (conversationId !== undefined && (typeof conversationId !== 'string' || !conversationId.trim() || conversationId.length > 100)) return res.status(400).json({ message: 'Conversation ID is invalid.', code: 'INVALID_CONVERSATION' });
    const month = currentMonth();
    const context = await loadMongoFinancialContext(req.user.id, month);
    const existing = conversationId ? await ChatHistory.findOne({ userId: req.user.id, conversationId }).lean() : null;
    const storedMessages = existing?.messages || [];
    // The current UI persists the user's bubble before calling Gemini; do not send that turn twice.
    const priorMessages = storedMessages.length && storedMessages[storedMessages.length - 1].role === 'user' && storedMessages[storedMessages.length - 1].content === message.trim() ? storedMessages.slice(0, -1) : storedMessages;
    const history = priorMessages.slice(-20).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', content: m.content }));
    const reply = await generateChatReply({ message: message.trim(), history, financialContext: context });
    if (conversationId) {
      const alreadyStored = storedMessages.length && storedMessages[storedMessages.length - 1].role === 'user' && storedMessages[storedMessages.length - 1].content === message.trim();
      const messages = [...storedMessages, ...(alreadyStored ? [] : [{ role: 'user', content: message.trim() }]), { role: 'assistant', content: reply }].slice(-40);
      await ChatHistory.findOneAndUpdate({ userId: req.user.id, conversationId }, { $set: { messages, title: existing?.title && existing.title !== 'New conversation' ? existing.title : message.trim().slice(0, 90) } }, { upsert: true, new: true, runValidators: true });
    }
    res.json({ reply, conversationId: conversationId || null, contextMonth: month });
  } catch (e) { next(e); }
});
router.post('/recommendations', async (req, res, next) => {
  try {
    const context = await loadMongoFinancialContext(req.user.id, currentMonth());
    const text = await generateDashboardRecommendations(context);
    const recommendations = text.split(/\n+/).map(line => line.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean).slice(0, 3);
    res.json({ connected: true, recommendations: recommendations.map((item, index) => ({ title: `FinSlayy insight ${index + 1}`, text: item })) });
  } catch (e) { next(e); }
});
export default router;
