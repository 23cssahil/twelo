# Twelo — Real-Time Social, Chat & RoomHubs Platform

Twelo is a full-stack real-time social and messaging application built with **React + Vite + Capacitor (Android)** on the client and **Node.js + Express + Socket.IO + MongoDB** on the server. It features 1-on-1 encrypted/real-time chat, Stories with music trimming, AI bots, Push Notifications, and **RoomHubs** (live hangout rooms with synced YouTube music, animated Noto emojis, cursor-paginated chat, and in-room personal DMs).

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Client Layer (Web / Capacitor Android)"]
    UI["React 18 + Vite SPA"]
    Auth["App.jsx (Auth + Invite Capture)"]
    Dash["Dashboard.jsx (Tabs, Stories, Chats)"]
    Hub["RoomsHub.jsx (Live Rooms, Chat, DM Inbox, Noto Emojis)"]
    Music["RoomMusicPlayer.jsx (YouTube IFrame API + Watchdog)"]
    UI --> Auth --> Dash --> Hub
    Hub --> Music
  end

  subgraph Realtime["API & Real-Time Layer (Node.js)"]
    Express["Express REST API (server/index.js)"]
    Socket["Socket.IO Server (roomsHub.js + chat)"]
    Timer["Server Music Timers & Clock Sync (serverNow)"]
    Cache["In-Memory Caches (userProfileCache, roomLiveUsers, roomMusicStates)"]
    Express --> Socket
    Socket --> Timer
    Socket --> Cache
  end

  subgraph Storage["Persistence & External Services"]
    Mongo[("MongoDB (Mongoose)")]
    YT["YouTube IFrame API & oEmbed"]
    Noto["Google Noto Animated Emoji API"]
    FCM["Firebase Cloud Messaging / Web Push"]
    Cloud["Cloudinary Media Storage"]
  end

  Hub <-->|"WebSocket (Socket.IO)"| Socket
  Hub -->|"REST (Cursor Pagination)"| Express
  Music <-->|"Playback & Metadata"| YT
  Hub -->|"Animated WebP Emojis"| Noto
  Socket <-->|"HubRoom, RoomMessage, RoomDirectMessage, User"| Mongo
  Express <-->|"Auth, Stories, Users, Messages"| Mongo
  Express --> FCM
  Express --> Cloud
```

---

## 2. RoomHubs Real-Time Chat, Pagination & DM Architecture

```mermaid
sequenceDiagram
  autonumber
  participant U1 as User A (Host/Member)
  participant S as Socket.IO (roomsHub.js)
  participant DB as MongoDB
  participant U2 as User B (Member)

  U1->>S: join_custom_room(roomId, userId, username, avatarUrl)
  S-->>U1: room_music_state (instant cache + serverNow)
  S->>DB: Fetch latest 20 RoomMessages + HubRoom.musicState
  S-->>U1: room_messages_history (messages, hasMore, nextCursor)
  S-->>U1: room_live_users (count, users[])
  S->>DB: Save "@U1 joined the room" (isSystem: true)
  S-->>U2: room_message_received (full-width join banner)

  Note over U1,U2: Cursor-Based Pagination (Scroll Up)
  U1->>S: GET /api/rooms-hub/:roomId/messages?limit=20&before=nextCursor
  S->>DB: RoomMessage.find({ roomId, createdAt: { $lt: before } }).limit(21)
  S-->>U1: { messages[20], hasMore, nextCursor }

  Note over U1,U2: Tap @username / Swipe-to-Reply & Notification Sounds
  U1->>S: send_room_message(text / emojiUrl, replyTo, mentions)
  S->>DB: Save RoomMessage
  S-->>U2: room_message_received
  alt Reply or @tag to U2
    U2->>U2: Show Top Swipeable Popup + Play n-sound2.mp3
  else Normal Incoming Message
    U2->>U2: Play n-sound3.mp3
  end

  Note over U1,U2: Personal DM Inbox (3-line Menu -> Users in Room -> Message)
  U1->>S: room_dm_send(toUserId, text)
  S->>DB: Save RoomDirectMessage
  S-->>U2: room_dm_received (updates top-left DM Inbox & unread badge)
```

---

## 3. Synced Room Music Player & Loop Flow

```mermaid
flowchart LR
  Host["Host (Create Room / DJ Controls / Chat '+ Add to Queue')"] -->|"add / play_queued / toggle / seek / loop / next"| Server["roomsHub.js"]
  Server -->|"Persist musicState (loopMode: off | queue | one)"| DB[("HubRoom.musicState")]
  Server -->|"Schedule auto-next timer (duration + 400ms)"| Timer["scheduleRoomMusicTimer"]
  Timer -->|"On track end: advanceNextTrack(loopMode)"| Server
  Server -->|"Broadcast room_music_state + serverNow"| Clients["All Room Members"]
  Clients -->|"Compute clock offset -> liveSec"| YT["Hidden Background YT.Player"]
  YT -->|"Watchdog: auto-resume if -1/2/5, sync drift > 1.5s"| YT
  Clients -->|"Per-user local Pause / Listen"| Local["Local Mute/Pause (Room stays live)"]
```

---

## 4. Invite Link & Guest / Auth Onboarding Flow

```mermaid
flowchart TD
  Link["Friend opens ?room=ID&code=CODE"] --> App["App.jsx captures invite in sessionStorage (twelo_pending_room_invite)"]
  App --> Check{"Is User Logged In?"}
  Check -->|"No"| Auth["Login / Signup / Guest Account Creation"]
  Auth -->|"Success"| Dash["Dashboard.jsx reads twelo_pending_room_invite -> activeTab = 'roomsHub'"]
  Check -->|"Yes"| Dash
  Dash --> Hub["RoomsHub.jsx fetches live rooms & auto-joins target room"]
```

---

## 5. Project Structure

```text
twelo/
├── client/                     # React + Vite + Capacitor Android frontend
│   ├── public/sounds/          # n-sound2.mp3 (reply/tag), n-sound3.mp3 (incoming)
│   └── src/
│       ├── App.jsx             # Auth, Socket.IO init, invite capture
│       └── components/
│           ├── Dashboard.jsx   # Main navigation, Stories, Chats, RoomHubs host
│           ├── RoomsHub.jsx    # Live Rooms, Create Room, Chat, DMs, Noto Emojis
│           └── RoomMusicPlayer.jsx # Background YT IFrame API player + DJ controls
└── server/                     # Node.js + Express + Socket.IO backend
    ├── index.js                # Express app, REST routes, Socket.IO setup
    ├── models/
    │   ├── HubRoom.js          # Room metadata + persisted musicState & loopMode
    │   ├── RoomMessage.js      # Room chat, emojis, replyTo, mentions, system events
    │   ├── RoomDirectMessage.js# Persisted 1-on-1 room DMs
    │   └── User.js             # User accounts & avatarUrl
    └── sockets/
        └── roomsHub.js         # RoomHubs REST + Socket.IO handlers & music timers
```
