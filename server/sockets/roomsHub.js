const HubRoom = require('../models/HubRoom');
const RoomMessage = require('../models/RoomMessage');

function serializeRoom(doc) {
  return {
    id: doc.roomId,
    inviteCode: doc.inviteCode,
    title: doc.title,
    topic: doc.topic,
    hostId: doc.hostId,
    hostName: doc.hostName,
    maxMembers: doc.maxMembers,
    membersCount: Math.max(1, (doc.members || []).length),
    locked: doc.locked,
    passcode: doc.passcode || '',
    createdAt: doc.createdAt,
  };
}

async function broadcastRooms(io) {
  const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 }).lean();
  const rooms = docs.map((d) => ({
    id: d.roomId,
    inviteCode: d.inviteCode,
    title: d.title,
    topic: d.topic,
    hostId: d.hostId,
    hostName: d.hostName,
    maxMembers: d.maxMembers,
    membersCount: Math.max(1, (d.members || []).length),
    locked: d.locked,
    passcode: d.passcode || '',
    createdAt: d.createdAt,
  }));
  io.emit('live_rooms_update', { rooms });
}

function registerRoomsHub(io, app) {
  if (app) {
        app.get('/api/rooms-hub/:roomId/messages', async (req, res) => {
      try {
        const roomId = String(req.params.roomId || '').trim();
        if (!roomId) return res.json({ messages: [] });
        const history = await RoomMessage.find({ roomId }).sort({ createdAt: 1 }).limit(150).lean();
        res.json({
          messages: history.map((m) => ({
            id: String(m._id),
            roomId: m.roomId,
            senderId: m.senderId,
            senderName: m.senderName,
            text: m.text,
            createdAt: m.createdAt,
          })),
        });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.get('/api/rooms-hub', async (_req, res) => {
      try {
        const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 });
        res.json({ rooms: docs.map(serializeRoom) });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });
  }

  io.on('connection', (socket) => {
    socket.on('get_live_rooms', async () => {
      try {
        const docs = await HubRoom.find({ isActive: true }).sort({ createdAt: -1 });
        socket.emit('live_rooms_update', { rooms: docs.map(serializeRoom) });
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('create_room', async ({ room, hostId } = {}) => {
      try {
        const ownerId = String(hostId || room?.hostId || '').trim();
        if (!ownerId || !room?.title?.trim()) {
          return socket.emit('rooms_hub_error', { message: 'Valid user ID and title required.' });
        }

        // Deactivate any previous active room hosted by this userId
        await HubRoom.updateMany({ hostId: ownerId, isActive: true }, { $set: { isActive: false } });

        const roomId = String(room.id || `room_${Date.now()}_${ownerId.slice(-6)}`);
        const inviteCode = String(room.inviteCode || roomId.slice(-6).toUpperCase());

        const doc = await HubRoom.create({
          roomId,
          inviteCode,
          title: room.title.trim(),
          topic: (room.topic || 'Hangout').trim(),
          hostId: ownerId,
          hostName: room.hostName || 'Member',
          maxMembers: Math.min(50, Math.max(2, Number(room.maxMembers) || 8)),
          members: [ownerId],
          locked: Boolean(room.locked),
          passcode: room.locked ? String(room.passcode || '') : '',
          isActive: true,
        });

        socket.join(`hub_room:${roomId}`);
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('update_room_settings', async ({ roomId, hostId, settings } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can update settings.' });
        }
        if (settings?.title) doc.title = String(settings.title).trim();
        if (settings?.topic) doc.topic = String(settings.topic).trim();
        if (settings?.maxMembers) doc.maxMembers = Math.min(50, Math.max(2, Number(settings.maxMembers) || 8));
        if (typeof settings?.passcode === 'string') doc.passcode = settings.passcode.trim();
        await doc.save();
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('toggle_room_lock', async ({ roomId, locked, passcode, hostId } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can lock/unlock.' });
        }
        doc.locked = Boolean(locked);
        if (doc.locked) {
          doc.passcode = String(passcode || doc.passcode || '1234').trim();
        }
        await doc.save();
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('close_room', async ({ roomId, hostId } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc || String(doc.hostId) !== String(hostId)) {
          return socket.emit('rooms_hub_error', { message: 'Only the room host can close this room.' });
        }
        doc.isActive = false;
        await doc.save();
        io.to(`hub_room:${roomId}`).emit('room_closed', { roomId });
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('join_custom_room', async ({ roomId, userId, passcode } = {}) => {
      try {
        const doc = await HubRoom.findOne({ roomId, isActive: true });
        if (!doc) {
          return socket.emit('rooms_hub_error', { message: 'Room not found or closed.' });
        }
        const uid = String(userId || '').trim();
        const isHost = uid && String(doc.hostId) === uid;
        if (doc.locked && !isHost && String(passcode || '').trim() !== String(doc.passcode || '').trim()) {
          return socket.emit('rooms_hub_error', { message: 'Invalid room passcode.' });
        }

        if (uid && !doc.members.includes(uid)) {
          doc.members.push(uid);
          await doc.save();
        }

        socket.join(`hub_room:${roomId}`);
        const history = await RoomMessage.find({ roomId }).sort({ createdAt: 1 }).limit(100).lean();
        socket.emit('room_messages_history', {
          roomId,
          messages: history.map((m) => ({
            id: String(m._id),
            roomId: m.roomId,
            senderId: m.senderId,
            senderName: m.senderName,
            text: m.text,
            createdAt: m.createdAt,
          })),
        });
        await broadcastRooms(io);
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('send_room_message', async ({ roomId, senderId, senderName, text } = {}) => {
      try {
        const cleanText = String(text || '').trim();
        const uid = String(senderId || '').trim();
        if (!roomId || !uid || !cleanText) return;

        const doc = await HubRoom.findOne({ roomId, isActive: true }).lean();
        if (!doc) return;

        const msg = await RoomMessage.create({
          roomId,
          senderId: uid,
          senderName: senderName || 'Member',
          text: cleanText,
        });

        io.to(`hub_room:${roomId}`).emit('room_message_received', {
          roomId,
          message: {
            id: String(msg._id),
            roomId: msg.roomId,
            senderId: msg.senderId,
            senderName: msg.senderName,
            text: msg.text,
            createdAt: msg.createdAt,
          },
        });
      } catch (err) {
        socket.emit('rooms_hub_error', { message: err.message });
      }
    });

    socket.on('room_typing', (payload = {}) => {
      const roomId = String(payload.roomId || payload.room || '').trim();
      if (!roomId) return;
      socket.to(`hub_room:${roomId}`).emit('room_typing', {
        roomId,
        userId: String(payload.userId || ''),
        username: String(payload.username || '').replace(/^@/, '').trim(),
        isTyping: true,
      });
    });

    socket.on('room_stop_typing', (payload = {}) => {
      const roomId = String(payload.roomId || payload.room || '').trim();
      if (!roomId) return;
      socket.to(`hub_room:${roomId}`).emit('room_stop_typing', {
        roomId,
        userId: String(payload.userId || ''),
        username: String(payload.username || '').replace(/^@/, '').trim(),
        isTyping: false,
      });
    });
  });
}

module.exports = { registerRoomsHub };
