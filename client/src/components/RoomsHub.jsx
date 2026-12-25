import React, { useEffect, useMemo, useRef, useState } from "react";

const ROOMS_STORAGE_KEY = "twelo_rooms_hub_v1";
const CHANNEL_NAME = "twelo_rooms_hub_channel";

function readStoredRooms() {
  try {
    const raw = window.localStorage.getItem(ROOMS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredRooms(rooms) {
  try {
    window.localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
  } catch {
    // ignore storage quota errors
  }
}

export default function RoomsHub({
  currentUser,
  socket,
  onBackHome,
  onJoinRoom,
}) {
  const [subTab, setSubTab] = useState("live");
  const [rooms, setRooms] = useState(() => readStoredRooms());
  const [roomName, setRoomName] = useState("");
  const [notice, setNotice] = useState("");
  const [activeChatRoom, setActiveChatRoom] = useState(null);
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [draftMessage, setDraftMessage] = useState("");

  const channelRef = useRef(null);

  const userId = currentUser?._id ?? currentUser?.id ?? "";
  const username = currentUser?.username ?? currentUser?.name ?? "";
  const avatarUrl = currentUser?.avatarUrl ?? currentUser?.avatar ?? "";
  const hasUserId = Boolean(String(userId).trim());

  const hostedRoom = useMemo(
    () => rooms.find((r) => String(r.host?.id) === String(userId)) || null,
    [rooms, userId]
  );

  useEffect(() => {
    let channel = null;
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channelRef.current = channel;
        channel.onmessage = (event) => {
          const msg = event.data;
          if (!msg || typeof msg !== "object") return;
          if (msg.type === "ROOMS_SYNC" && Array.isArray(msg.rooms)) {
            setRooms(msg.rooms);
            writeStoredRooms(msg.rooms);
          }
          if (msg.type === "ROOM_CLOSED" && msg.roomId) {
            setActiveChatRoom((curr) => (curr?.id === msg.roomId ? null : curr));
          }
          if (msg.type === "ROOM_MESSAGE" && msg.roomId && msg.message) {
            setMessagesByRoom((prev) => {
              const existing = prev[msg.roomId] || [];
              if (existing.some((m) => m.id === msg.message.id)) return prev;
              return { ...prev, [msg.roomId]: [...existing, msg.message] };
            });
          }
        };
      }
    } catch {}

    const onStorage = (e) => {
      if (e.key === ROOMS_STORAGE_KEY) setRooms(readStoredRooms());
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
      if (channel) channel.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const handleRoomsUpdated = (nextRooms) => {
      if (!Array.isArray(nextRooms)) return;
      setRooms(nextRooms);
      writeStoredRooms(nextRooms);
    };
    const handleRoomClosed = ({ roomId }) => {
      setRooms((prev) => {
        const updated = prev.filter((r) => r.id !== roomId);
        writeStoredRooms(updated);
        return updated;
      });
      setActiveChatRoom((curr) => (curr?.id === roomId ? null : curr));
    };
    const handleRoomMessage = ({ roomId, message }) => {
      if (!roomId || !message) return;
      setMessagesByRoom((prev) => {
        const existing = prev[roomId] || [];
        if (existing.some((m) => m.id === message.id)) return prev;
        return { ...prev, [roomId]: [...existing, message] };
      });
    };

    socket.on("live_rooms_updated", handleRoomsUpdated);
    socket.on("room_closed", handleRoomClosed);
    socket.on("room_message", handleRoomMessage);
    socket.emit("get_live_rooms", (res) => {
      if (res?.ok && Array.isArray(res.rooms)) {
        setRooms(res.rooms);
        writeStoredRooms(res.rooms);
      }
    });

    return () => {
      socket.off("live_rooms_updated", handleRoomsUpdated);
      socket.off("room_closed", handleRoomClosed);
      socket.off("room_message", handleRoomMessage);
    };
  }, [socket]);

  const broadcastRooms = (nextRooms) => {
    setRooms(nextRooms);
    writeStoredRooms(nextRooms);
    channelRef.current?.postMessage({ type: "ROOMS_SYNC", rooms: nextRooms });
  };

  const handleCreateRoom = (e) => {
    e.preventDefault();
    setNotice("");
    if (!hasUserId) {
      setNotice("User ID missing: logged-in user pass karo.");
      return;
    }
    if (hostedRoom) {
      setNotice("Aapka ek room pehle se live hai.");
      return;
    }
    const trimmed = roomName.trim();
    if (!trimmed) return;

    const hostPayload = {
      id: String(userId),
      username: String(username || userId),
      avatarUrl: avatarUrl || "",
    };

    const newRoom = {
      id: `room_${userId}_${Date.now()}`,
      name: trimmed.slice(0, 60),
      host: hostPayload,
      isOpen: true,
      isLocked: false,
      members: [String(userId)],
      memberCount: 1,
      createdAt: Date.now(),
    };

    if (socket?.connected) {
      socket.emit("create_room", { roomName: newRoom.name, host: hostPayload }, (res) => {
        if (res?.ok && res.room) {
          setRoomName("");
          setNotice("Room live ho gaya.");
        } else {
          setNotice(res?.error || "Room create nahi ho saka.");
        }
      });
    } else {
      broadcastRooms([newRoom, ...rooms]);
      setRoomName("");
      setNotice("Room live ho gaya.");
    }
  };

  const handleOpenRoom = (room) => {
    setNotice("");
    const isHost = hasUserId && String(room.host?.id) === String(userId);
    if (room.isLocked && !isHost) {
      setNotice("Ye room host ne lock kiya hua hai.");
      return;
    }
    const enterRoom = (targetRoom) => {
      setActiveChatRoom(targetRoom);
      onJoinRoom?.(targetRoom);
    };
    if (socket?.connected) {
      socket.emit(
        "join_custom_room",
        { roomId: room.id, user: { id: String(userId), username: username || String(userId), avatarUrl } },
        (res) => {
          if (res?.ok && res.room) enterRoom(res.room);
          else setNotice(res?.error || "Room join nahi ho saka.");
        }
      );
    } else {
      enterRoom(room);
    }
  };

  const handleToggleOpenState = (room) => {
    if (!room || String(room.host?.id) !== String(userId)) return;
    broadcastRooms(rooms.map((r) => (r.id === room.id ? { ...r, isOpen: !r.isOpen } : r)));
  };

  const handleToggleLock = (room) => {
    if (!room || String(room.host?.id) !== String(userId)) return;
    if (socket?.connected) {
      socket.emit("toggle_room_lock", { roomId: room.id, userId: String(userId) });
    } else {
      broadcastRooms(rooms.map((r) => (r.id === room.id ? { ...r, isLocked: !r.isLocked } : r)));
    }
  };

  const handleEndRoom = (room) => {
    if (!room || String(room.host?.id) !== String(userId)) return;
    if (socket?.connected) {
      socket.emit("close_room", { roomId: room.id, userId: String(userId) });
    } else {
      const next = rooms.filter((r) => r.id !== room.id);
      broadcastRooms(next);
      channelRef.current?.postMessage({ type: "ROOM_CLOSED", roomId: room.id });
      setActiveChatRoom((curr) => (curr?.id === room.id ? null : curr));
    }
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!activeChatRoom || !hasUserId || !draftMessage.trim()) return;
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      senderId: String(userId),
      senderName: username || String(userId),
      text: draftMessage.trim(),
      ts: Date.now(),
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [activeChatRoom.id]: [...(prev[activeChatRoom.id] || []), msg],
    }));
    setDraftMessage("");
    channelRef.current?.postMessage({ type: "ROOM_MESSAGE", roomId: activeChatRoom.id, message: msg });
    if (socket?.connected) socket.emit("room_message", { roomId: activeChatRoom.id, message: msg });
  };

  const activeGradient = "linear-gradient(135deg, #7c3aed 0%, #c026d3 55%, #ec4899 100%)";
  const currentMessages = activeChatRoom ? messagesByRoom[activeChatRoom.id] || [] : [];

  return (
    <div
      style={{
        minHeight: "100vh",
        color: "#fff",
        background: "linear-gradient(180deg, #1A2359 0%, #293875 24%, #423285 50%, #764A8E 72%, #B86788 88%, #E6889B 100%)",
        padding: "20px 16px",
      }}
    >
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <section
          style={{
            borderRadius: 26,
            border: "1px solid rgba(250, 200, 210, 0.28)",
            background: "rgba(18, 22, 58, 0.78)",
            backdropFilter: "blur(18px)",
            padding: 20,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, borderBottom: "1px solid rgba(255,255,255,0.14)", paddingBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button type="button" onClick={onBackHome} style={{ borderRadius: 999, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.08)", color: "#fff", padding: "7px 14px", fontSize: "0.78rem", cursor: "pointer" }}>
                ← Home
              </button>
              <div>
                <h1 style={{ margin: 0, fontSize: "1.15rem" }}>RoomHubs</h1>
                <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#FAC8D2" }}>{rooms.length} live rooms</p>
              </div>
            </div>

            <div style={{ display: "inline-flex", borderRadius: 999, padding: 4, background: "rgba(13, 18, 48, 0.75)", border: "1px solid rgba(255,255,255,0.16)" }}>
              <button type="button" onClick={() => setSubTab("live")} style={{ borderRadius: 999, border: "none", padding: "7px 16px", fontSize: "0.78rem", fontWeight: 600, color: "#fff", cursor: "pointer", background: subTab === "live" ? activeGradient : "transparent" }}>
                Live Rooms
              </button>
              <button type="button" onClick={() => setSubTab("create")} style={{ borderRadius: 999, border: "none", padding: "7px 16px", fontSize: "0.78rem", fontWeight: 600, color: "#fff", cursor: "pointer", background: subTab === "create" ? activeGradient : "transparent" }}>
                Create Rooms
              </button>
            </div>
          </div>

          {notice && (
            <div style={{ marginTop: 14, borderRadius: 14, border: "1px solid rgba(250, 200, 210, 0.45)", background: "rgba(230, 136, 155, 0.18)", padding: "10px 14px", fontSize: "0.82rem" }}>
              {notice}
            </div>
          )}

          {subTab === "live" && (
            <div style={{ marginTop: 18, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
              {rooms.length === 0 ? (
                <div style={{ gridColumn: "1 / -1", borderRadius: 18, border: "1px dashed rgba(255,255,255,0.22)", padding: 32, textAlign: "center" }}>
                  Abhi koi room live nahi hai. <strong>Create Rooms</strong> se room banao.
                </div>
              ) : (
                rooms.map((room) => {
                  const isHost = hasUserId && String(room.host?.id) === String(userId);
                  const lockedForUser = Boolean(room.isLocked && !isHost);
                  return (
                    <div key={room.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, borderRadius: 18, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.08)", padding: 14 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>{room.name}</div>
                        <div style={{ fontSize: "0.76rem", color: "#FAC8D2" }}>
                          @{room.host?.username || room.host?.id} · {room.isLocked ? "Locked" : "Live"}
                        </div>
                      </div>
                      <button type="button" disabled={lockedForUser} onClick={() => handleOpenRoom(room)} style={{ borderRadius: 12, border: "none", padding: "8px 14px", fontSize: "0.78rem", fontWeight: 700, color: "#fff", cursor: lockedForUser ? "not-allowed" : "pointer", background: lockedForUser ? "rgba(255,255,255,0.12)" : activeGradient }}>
                        {lockedForUser ? "Locked" : "Join"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {subTab === "create" && (
            <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ borderRadius: 18, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.08)", padding: 14 }}>
                <div style={{ fontWeight: 700 }}>{username ? `@${username}` : "Logged-in User"}</div>
                <div style={{ fontSize: "0.76rem", color: "#FAC8D2", fontFamily: "monospace" }}>
                  ID: {hasUserId ? String(userId) : "Not connected"}
                </div>
              </div>

              {hostedRoom ? (
                <div style={{ borderRadius: 18, border: "1px solid rgba(250, 200, 210, 0.38)", background: "rgba(66, 50, 133, 0.65)", padding: 18 }}>
                  <div style={{ fontWeight: 700 }}>{hostedRoom.name}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                    <button type="button" onClick={() => handleOpenRoom(hostedRoom)} style={{ borderRadius: 12, border: "none", padding: "8px 14px", color: "#fff", background: activeGradient, cursor: "pointer" }}>Open Room</button>
                    <button type="button" onClick={() => handleToggleOpenState(hostedRoom)} style={{ borderRadius: 12, border: "1px solid rgba(255,255,255,0.24)", background: "rgba(255,255,255,0.1)", color: "#fff", padding: "8px 14px", cursor: "pointer" }}>{hostedRoom.isOpen ? "Pause" : "Open"}</button>
                    <button type="button" onClick={() => handleToggleLock(hostedRoom)} style={{ borderRadius: 12, border: "1px solid rgba(251,191,36,0.45)", background: "rgba(251,191,36,0.16)", color: "#fde68a", padding: "8px 14px", cursor: "pointer" }}>{hostedRoom.isLocked ? "Unlock" : "Lock"}</button>
                    <button type="button" onClick={() => handleEndRoom(hostedRoom)} style={{ borderRadius: 12, border: "1px solid rgba(244,63,94,0.5)", background: "rgba(244,63,94,0.2)", color: "#fecdd3", padding: "8px 14px", cursor: "pointer" }}>End Room</button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateRoom} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={60}
                    placeholder="Enter room name..."
                    style={{ borderRadius: 14, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(18, 22, 58, 0.85)", padding: "11px 14px", color: "#fff" }}
                  />
                  <button type="submit" disabled={!hasUserId || !roomName.trim()} style={{ borderRadius: 14, border: "none", padding: "12px 16px", fontWeight: 700, color: "#fff", background: activeGradient, cursor: "pointer" }}>
                    Create & Go Live
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      </div>

      {activeChatRoom && (
        <div style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", justifyContent: "flex-end", background: "rgba(10,14,38,0.65)" }}>
          <div style={{ width: "100%", maxWidth: 420, height: "100%", display: "flex", flexDirection: "column", background: "#1A2359", padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.16)", paddingBottom: 12 }}>
              <strong>{activeChatRoom.name}</strong>
              <button type="button" onClick={() => setActiveChatRoom(null)}>Close</button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", margin: "12px 0", display: "flex", flexDirection: "column", gap: 8 }}>
              {currentMessages.map((m) => (
                <div key={m.id} style={{ borderRadius: 12, background: "rgba(255,255,255,0.08)", padding: "8px 12px" }}>
                  <div style={{ fontSize: "0.72rem", color: "#FAC8D2" }}>@{m.senderName}</div>
                  <div style={{ fontSize: "0.84rem" }}>{m.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendMessage} style={{ display: "flex", gap: 8 }}>
              <input value={draftMessage} onChange={(e) => setDraftMessage(e.target.value)} placeholder="Message..." style={{ flex: 1, borderRadius: 12, padding: "9px 12px" }} />
              <button type="submit">Send</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
