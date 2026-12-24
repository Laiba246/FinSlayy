import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  billName: { type: String, required: true, trim: true, maxlength: 100 },
  amount: { type: Number, required: true, min: 0.01, max: 1e9 },
  category: { type: String, required: true, maxlength: 60 },
  dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  recurring: { type: Boolean, default: false },
  frequency: { type: String, enum: ['Monthly', 'Weekly', 'Yearly', null], default: null },
  paidDate: { type: String, default: null },
  nextGenerated: { type: Boolean, default: false },
  anchorDay: { type: Number, min: 1, max: 31, default: null }
}, { timestamps: true, collection: 'bills' });
schema.index({ userId: 1, dueDate: 1, status: 1 });
export default mongoose.models.Bill || mongoose.model('Bill', schema);
