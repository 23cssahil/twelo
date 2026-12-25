const mongoose = require('mongoose');

const roomMessageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    senderName: { type: String, required: true },
    senderAvatar: { type: String, default: '' },
    text: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

roomMessageSchema.index({ roomId: 1, createdAt: 1 });

module.exports = mongoose.model('RoomMessage', roomMessageSchema);
