const mongoose = require('mongoose');

const musicTrackSchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    videoId: { type: String, default: '' },
    url: { type: String, default: '' },
    title: { type: String, default: '' },
    addedBy: { type: String, default: 'Host' },
    duration: { type: Number, default: 0 },
  },
  { _id: false }
);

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
    musicState: {
      current: { type: musicTrackSchema, default: null },
      queue: { type: [musicTrackSchema], default: [] },
      isPlaying: { type: Boolean, default: false },
      startedAt: { type: Number, default: 0 },
      pausedAt: { type: Number, default: 0 },
      loopMode: { type: String, enum: ['off', 'queue', 'one'], default: 'off' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('HubRoom', hubRoomSchema);
