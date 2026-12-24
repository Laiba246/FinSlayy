import mongoose from 'mongoose';
const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 4000 },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: String, required: true, maxlength: 100 },
  title: { type: String, default: 'New conversation', maxlength: 100 },
  messages: { type: [messageSchema], default: [] }
}, { timestamps: true, collection: 'chatHistory' });
schema.index({ userId: 1, conversationId: 1 }, { unique: true });
export default mongoose.models.ChatHistory || mongoose.model('ChatHistory', schema);
