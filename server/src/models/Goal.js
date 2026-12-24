import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  goalName: { type: String, required: true, trim: true, maxlength: 100 },
  targetAmount: { type: Number, required: true, min: 0.01, max: 1e9 },
  currentSavedAmount: { type: Number, default: 0, min: 0, max: 1e9 },
  targetDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  description: { type: String, default: '', maxlength: 300 },
  status: { type: String, enum: ['not-started', 'in-progress', 'completed', 'overdue'], default: 'not-started' }
}, { timestamps: true, collection: 'goals' });
schema.index({ userId: 1, targetDate: 1 });
export default mongoose.models.Goal || mongoose.model('Goal', schema);
