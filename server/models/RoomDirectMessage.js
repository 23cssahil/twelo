const mongoose = require('mongoose');

const roomDirectMessageSchema = new mongoose.Schema(
  {
    roomId: { type: String, default: '', index: true },
    fromUserId: { type: String, required: true, index: true },
    fromUsername: { type: String, default: 'Member' },
    fromAvatar: { type: String, default: '' },
    toUserId: { type: String, required: true, index: true },
    toUsername: { type: String, default: 'Member' },
    toAvatar: { type: String, default: '' },
    text: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

roomDirectMessageSchema.index({ fromUserId: 1, toUserId: 1, createdAt: 1 });

module.exports = mongoose.model('RoomDirectMessage', roomDirectMessageSchema);
