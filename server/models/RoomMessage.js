const mongoose = require('mongoose');

const roomMessageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    senderName: { type: String, required: true },
    senderAvatar: { type: String, default: '' },
    text: { type: String, default: '', trim: true },
    emojiUrl: { type: String, default: '' },
    replyTo: {
      messageId: { type: String, default: '' },
      senderId: { type: String, default: '' },
      senderName: { type: String, default: '' },
      text: { type: String, default: '' },
      emojiUrl: { type: String, default: '' },
    },
    mentions: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
    systemType: { type: String, enum: ['', 'join', 'leave'], default: '' },
  },
  { timestamps: true }
);

roomMessageSchema.index({ roomId: 1, createdAt: 1 });

module.exports = mongoose.model('RoomMessage', roomMessageSchema);
