import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['income', 'expense'], required: true },
  title: { type: String, required: true, trim: true, maxlength: 100 },
  amount: { type: Number, required: true, min: 0.01, max: 1e9 },
  category: { type: String, default: 'Income', maxlength: 60 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  description: { type: String, default: '', maxlength: 300 }
}, { timestamps: true, collection: 'transactions' });
schema.index({ userId: 1, month: 1 }, { unique: true, partialFilterExpression: { type: 'income' } });
schema.index({ userId: 1, date: -1 });
export default mongoose.models.Transaction || mongoose.model('Transaction', schema);
