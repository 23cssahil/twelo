const mongoose = require('mongoose');

const hubRoomSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    inviteCode: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    topic: { type: String, default: 'Hangout', trim: true },
    hostId: { type: String, required: true, index: true },
    hostName: { type: String, default: 'Member' },
    maxMembers: { type: Number, default: 8, min: 2, max: 50 },
    members: { type: [String], default: [] },
    locked: { type: Boolean, default: false },
    passcode: { type: String, default: '' },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('HubRoom', hubRoomSchema);
