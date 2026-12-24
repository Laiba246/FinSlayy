import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true, min: 2000, max: 2100 },
  totalBudget: { type: Number, required: true, min: 0, max: 1e9 },
  categoryBudgets: { type: Map, of: { type: Number, min: 0, max: 1e9 }, default: {} }
}, { timestamps: true, collection: 'budgets' });
schema.index({ userId: 1, year: 1, month: 1 }, { unique: true });
export default mongoose.models.Budget || mongoose.model('Budget', schema);
