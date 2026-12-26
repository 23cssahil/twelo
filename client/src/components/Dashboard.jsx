import RoomsHub from './RoomsHub';
import StoryAudioTrimmer from './StoryAudioTrimmer';
import StoryMusicModal from "./StoryMusicModal";
import StoryMusicTrimmer from './StoryMusicTrimmer';
import ShayariStudio from "./ShayariStudio";
import AdBanner from "./AdBanner";
import { initNativePush, isNativeApp, enableNativePush, disableNativePush, getNativePushStatus, openNativeAppSettings, PENDING_PUSH_URL_KEY } from '../nativePush';
import { getVapidPublicKey, urlBase64ToUint8Array } from '../utils/pushKeys';
import { renderMessageText } from '../utils/linkify';
import React, { useState, useEffect, useContext, useRef, useMemo, useCallback, useLayoutEffect, Suspense } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import CommentsModal from './CommentsModal';
import { useNavigate } from 'react-router-dom';
import { 
  Home as HomeIcon, 
  Search as SearchIcon, 
  MessageSquare, 
  User as UserIcon,
  Settings as SettingsIcon,
  Edit, 
  LogOut, 
  Video, 
  Phone, 
  Send,
  VideoOff,
  PhoneOff,
  UserCheck,
  Check,
  CheckCheck,
  X,
  Menu,
  Coins,
  ArrowLeft,
  UserPlus,
  Bell,
  Layers,
  ChevronDown,
  Gift,
  Mic,
  MicOff,
  SwitchCamera,
  Image as ImageIcon,
  Camera,
  MoreVertical,
  Trash2,
  Play,
  Square,
  Pause,
  Flag,
  Loader2,
  Share2,
  Star,
  Lock,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  Users,
  Clock,
  Compass,
  Heart,
  Eye,
  Download,
  MessageCircle,
  Info,
  Shield,
  FileText,
  Mail,
  PenTool,
  Ban,
  Palette,
  Globe as GlobeIcon,
  SkipForward,
  Key,
  Link2,
  Copy,
  Search
} from 'lucide-react';

const APP_VERSION = '1.0.0';

// Generic silhouette shown in the "Choose 3D Avatar" grid when a gender's avatar
// files aren't present yet (currently: male has no /avatars/male/*.png). Inline
// SVG data-URI so it needs no network/CORS and never taints the canvas in the
// click-to-upload handler. Once real male PNGs are added, this stops firing.
const AVATAR_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'>" +
    "<rect width='200' height='200' fill='#161821'/>" +
    "<circle cx='100' cy='78' r='34' fill='#3a4152'/>" +
    "<path d='M40 172a60 60 0 0 1 120 0z' fill='#3a4152'/>" +
    "</svg>"
  );

const CHAT_THEMES = [
  {"id":"default","name":"Default","bg":"transparent","preview":"#222"},
  {"id":"whatsapp_light","name":"Doodle Chat","bg":"#e5ddd5 url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20viewBox%3D%220%200%20100%20100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2220%22%20cy%3D%2220%22%20r%3D%223%22%20fill%3D%22%23000%22%20opacity%3D%220.05%22%2F%3E%3Crect%20x%3D%2260%22%20y%3D%2240%22%20width%3D%226%22%20height%3D%226%22%20fill%3D%22%23000%22%20opacity%3D%220.05%22%20transform%3D%22rotate(45%2063%2043)%22%2F%3E%3Cpath%20d%3D%22M%2080%2080%20Q%2085%2070%2090%2080%20T%20100%2080%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20opacity%3D%220.05%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#e5ddd5 url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20viewBox%3D%220%200%20100%20100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2220%22%20cy%3D%2220%22%20r%3D%223%22%20fill%3D%22%23000%22%20opacity%3D%220.05%22%2F%3E%3Crect%20x%3D%2260%22%20y%3D%2240%22%20width%3D%226%22%20height%3D%226%22%20fill%3D%22%23000%22%20opacity%3D%220.05%22%20transform%3D%22rotate(45%2063%2043)%22%2F%3E%3Cpath%20d%3D%22M%2080%2080%20Q%2085%2070%2090%2080%20T%20100%2080%22%20stroke%3D%22%23000%22%20stroke-width%3D%222%22%20fill%3D%22none%22%20opacity%3D%220.05%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"romantic_love","name":"Romantic Love","bg":"#ffe5ec url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M30%2045%20C30%2045%2010%2030%2010%2020%20C10%2010%2025%2010%2030%2020%20C35%2010%2050%2010%2050%2020%20C50%2030%2030%2045%2030%2045%22%20fill%3D%22%23ffb3c6%22%20opacity%3D%220.6%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#ffe5ec url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M30%2045%20C30%2045%2010%2030%2010%2020%20C10%2010%2025%2010%2030%2020%20C35%2010%2050%2010%2050%2020%20C50%2030%2030%2045%2030%2045%22%20fill%3D%22%23ffb3c6%22%20opacity%3D%220.6%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"midnight_stars","name":"Midnight Stars","bg":"#0f172a url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20viewBox%3D%220%200%20100%20100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2210%22%20cy%3D%2210%22%20r%3D%221.5%22%20fill%3D%22%23fff%22%20opacity%3D%220.3%22%2F%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2240%22%20r%3D%222%22%20fill%3D%22%23fff%22%20opacity%3D%220.2%22%2F%3E%3Ccircle%20cx%3D%2280%22%20cy%3D%2280%22%20r%3D%221%22%20fill%3D%22%23fff%22%20opacity%3D%220.4%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#0f172a url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20viewBox%3D%220%200%20100%20100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2210%22%20cy%3D%2210%22%20r%3D%221.5%22%20fill%3D%22%23fff%22%20opacity%3D%220.3%22%2F%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2240%22%20r%3D%222%22%20fill%3D%22%23fff%22%20opacity%3D%220.2%22%2F%3E%3Ccircle%20cx%3D%2280%22%20cy%3D%2280%22%20r%3D%221%22%20fill%3D%22%23fff%22%20opacity%3D%220.4%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"cyberpunk","name":"Cyberpunk Neon","bg":"#0b0f19 url(\"data:image/svg+xml,%3Csvg%20width%3D%2240%22%20height%3D%2240%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2040%200%20L%200%200%200%2040%22%20fill%3D%22none%22%20stroke%3D%22%23ff00ff%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%2F%3E%3Cpath%20d%3D%22M%2020%200%20L%2020%2040%20M%200%2020%20L%2040%2020%22%20fill%3D%22none%22%20stroke%3D%22%2300ffff%22%20stroke-width%3D%220.3%22%20opacity%3D%220.2%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#0b0f19 url(\"data:image/svg+xml,%3Csvg%20width%3D%2240%22%20height%3D%2240%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2040%200%20L%200%200%200%2040%22%20fill%3D%22none%22%20stroke%3D%22%23ff00ff%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%2F%3E%3Cpath%20d%3D%22M%2020%200%20L%2020%2040%20M%200%2020%20L%2040%2020%22%20fill%3D%22none%22%20stroke%3D%22%2300ffff%22%20stroke-width%3D%220.3%22%20opacity%3D%220.2%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"cherry_blossom","name":"Cherry Blossom","bg":"#fdf2f8 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2015%20Q%2030%205%2040%2015%20Q%2045%2025%2035%2030%20Q%2025%2035%2020%2025%20Q%2015%2015%2020%2015%22%20fill%3D%22%23f472b6%22%20opacity%3D%220.4%22%2F%3E%3Cpath%20d%3D%22M%2045%2040%20Q%2050%2035%2055%2040%20Q%2060%2045%2055%2050%20Q%2050%2055%2045%2050%20Q%2040%2045%2045%2040%22%20fill%3D%22%23fbcfe8%22%20opacity%3D%220.5%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#fdf2f8 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2015%20Q%2030%205%2040%2015%20Q%2045%2025%2035%2030%20Q%2025%2035%2020%2025%20Q%2015%2015%2020%2015%22%20fill%3D%22%23f472b6%22%20opacity%3D%220.4%22%2F%3E%3Cpath%20d%3D%22M%2045%2040%20Q%2050%2035%2055%2040%20Q%2060%2045%2055%2050%20Q%2050%2055%2045%2050%20Q%2040%2045%2045%2040%22%20fill%3D%22%23fbcfe8%22%20opacity%3D%220.5%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"ocean_waves","name":"Ocean Waves","bg":"#e0f2fe url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%2250%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%200%2025%20Q%2025%200%2050%2025%20T%20100%2025%22%20fill%3D%22none%22%20stroke%3D%22%237dd3fc%22%20stroke-width%3D%222%22%20opacity%3D%220.4%22%2F%3E%3Cpath%20d%3D%22M%200%2040%20Q%2025%2015%2050%2040%20T%20100%2040%22%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%221.5%22%20opacity%3D%220.3%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#e0f2fe url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%2250%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%200%2025%20Q%2025%200%2050%2025%20T%20100%2025%22%20fill%3D%22none%22%20stroke%3D%22%237dd3fc%22%20stroke-width%3D%222%22%20opacity%3D%220.4%22%2F%3E%3Cpath%20d%3D%22M%200%2040%20Q%2025%2015%2050%2040%20T%20100%2040%22%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%221.5%22%20opacity%3D%220.3%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"sunset_vibes","name":"Sunset Vibes","bg":"#fffbeb url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpolygon%20points%3D%220%2C100%2030%2C50%2060%2C100%22%20fill%3D%22%23fde047%22%20opacity%3D%220.2%22%2F%3E%3Cpolygon%20points%3D%2240%2C100%2070%2C40%20100%2C100%22%20fill%3D%22%23f97316%22%20opacity%3D%220.15%22%2F%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2230%22%20r%3D%2215%22%20fill%3D%22%23ef4444%22%20opacity%3D%220.1%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#fffbeb url(\"data:image/svg+xml,%3Csvg%20width%3D%22100%22%20height%3D%22100%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpolygon%20points%3D%220%2C100%2030%2C50%2060%2C100%22%20fill%3D%22%23fde047%22%20opacity%3D%220.2%22%2F%3E%3Cpolygon%20points%3D%2240%2C100%2070%2C40%20100%2C100%22%20fill%3D%22%23f97316%22%20opacity%3D%220.15%22%2F%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2230%22%20r%3D%2215%22%20fill%3D%22%23ef4444%22%20opacity%3D%220.1%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"forest_leaves","name":"Forest Leaves","bg":"#ecfdf5 url(\"data:image/svg+xml,%3Csvg%20width%3D%2280%22%20height%3D%2280%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2060%20Q%2010%2040%2030%2020%20Q%2050%2040%2040%2060%20Q%2030%2070%2020%2060%22%20fill%3D%22%2334d399%22%20opacity%3D%220.3%22%2F%3E%3Cpath%20d%3D%22M%2060%2040%20Q%2070%2025%2055%2015%20Q%2040%2025%2045%2040%20Q%2050%2050%2060%2040%22%20fill%3D%22%2310b981%22%20opacity%3D%220.2%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#ecfdf5 url(\"data:image/svg+xml,%3Csvg%20width%3D%2280%22%20height%3D%2280%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2060%20Q%2010%2040%2030%2020%20Q%2050%2040%2040%2060%20Q%2030%2070%2020%2060%22%20fill%3D%22%2334d399%22%20opacity%3D%220.3%22%2F%3E%3Cpath%20d%3D%22M%2060%2040%20Q%2070%2025%2055%2015%20Q%2040%2025%2045%2040%20Q%2050%2050%2060%2040%22%20fill%3D%22%2310b981%22%20opacity%3D%220.2%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"coffee_shop","name":"Coffee Shop","bg":"#fefce8 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cellipse%20cx%3D%2220%22%20cy%3D%2220%22%20rx%3D%224%22%20ry%3D%226%22%20fill%3D%22%23a16207%22%20opacity%3D%220.2%22%20transform%3D%22rotate(30%2020%2020)%22%2F%3E%3Cpath%20d%3D%22M%2018%2016%20Q%2022%2020%2019%2024%22%20fill%3D%22none%22%20stroke%3D%22%23fffce8%22%20stroke-width%3D%221%22%20opacity%3D%220.5%22%2F%3E%3Cpath%20d%3D%22M%2040%2040%20H%2050%20V%2045%20Q%2050%2050%2045%2050%20H%2040%20Z%22%20fill%3D%22%23b45309%22%20opacity%3D%220.15%22%2F%3E%3Cpath%20d%3D%22M%2050%2042%20A%202%202%200%201%201%2050%2046%22%20fill%3D%22none%22%20stroke%3D%22%23b45309%22%20stroke-width%3D%221.5%22%20opacity%3D%220.15%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#fefce8 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cellipse%20cx%3D%2220%22%20cy%3D%2220%22%20rx%3D%224%22%20ry%3D%226%22%20fill%3D%22%23a16207%22%20opacity%3D%220.2%22%20transform%3D%22rotate(30%2020%2020)%22%2F%3E%3Cpath%20d%3D%22M%2018%2016%20Q%2022%2020%2019%2024%22%20fill%3D%22none%22%20stroke%3D%22%23fffce8%22%20stroke-width%3D%221%22%20opacity%3D%220.5%22%2F%3E%3Cpath%20d%3D%22M%2040%2040%20H%2050%20V%2045%20Q%2050%2050%2045%2050%20H%2040%20Z%22%20fill%3D%22%23b45309%22%20opacity%3D%220.15%22%2F%3E%3Cpath%20d%3D%22M%2050%2042%20A%202%202%200%201%201%2050%2046%22%20fill%3D%22none%22%20stroke%3D%22%23b45309%22%20stroke-width%3D%221.5%22%20opacity%3D%220.15%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"galaxy_nebula","name":"Galaxy Nebula","bg":"#09090b url(\"data:image/svg+xml,%3Csvg%20width%3D%22120%22%20height%3D%22120%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%222%22%20fill%3D%22%23c084fc%22%20opacity%3D%220.5%22%2F%3E%3Ccircle%20cx%3D%2290%22%20cy%3D%2280%22%20r%3D%221.5%22%20fill%3D%22%2338bdf8%22%20opacity%3D%220.6%22%2F%3E%3Cpath%20d%3D%22M%2020%2030%20Q%2030%2020%2040%2030%20T%2060%2030%22%20fill%3D%22none%22%20stroke%3D%22%23c084fc%22%20stroke-width%3D%220.5%22%20opacity%3D%220.2%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2280%22%20rx%3D%2210%22%20ry%3D%222%22%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%20transform%3D%22rotate(-30%2090%2080)%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#09090b url(\"data:image/svg+xml,%3Csvg%20width%3D%22120%22%20height%3D%22120%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%222%22%20fill%3D%22%23c084fc%22%20opacity%3D%220.5%22%2F%3E%3Ccircle%20cx%3D%2290%22%20cy%3D%2280%22%20r%3D%221.5%22%20fill%3D%22%2338bdf8%22%20opacity%3D%220.6%22%2F%3E%3Cpath%20d%3D%22M%2020%2030%20Q%2030%2020%2040%2030%20T%2060%2030%22%20fill%3D%22none%22%20stroke%3D%22%23c084fc%22%20stroke-width%3D%220.5%22%20opacity%3D%220.2%22%2F%3E%3Cellipse%20cx%3D%2290%22%20cy%3D%2280%22%20rx%3D%2210%22%20ry%3D%222%22%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%20transform%3D%22rotate(-30%2090%2080)%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"minimal_dots","name":"Minimalist Dots","bg":"#f8fafc url(\"data:image/svg+xml,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2210%22%20cy%3D%2210%22%20r%3D%221%22%20fill%3D%22%2394a3b8%22%20opacity%3D%220.4%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#f8fafc url(\"data:image/svg+xml,%3Csvg%20width%3D%2220%22%20height%3D%2220%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20cx%3D%2210%22%20cy%3D%2210%22%20r%3D%221%22%20fill%3D%22%2394a3b8%22%20opacity%3D%220.4%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"retro_arcade","name":"Retro Arcade","bg":"#18181b url(\"data:image/svg+xml,%3Csvg%20width%3D%2280%22%20height%3D%2280%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2020%20A%2010%2010%200%201%201%2020%2040%20A%2010%2010%200%201%201%2020%2020%20L%2030%2030%20Z%22%20fill%3D%22%23eab308%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2250%22%20y%3D%2250%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%23ec4899%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2258%22%20y%3D%2250%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%233b82f6%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2254%22%20y%3D%2242%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%2322c55e%22%20opacity%3D%220.3%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#18181b url(\"data:image/svg+xml,%3Csvg%20width%3D%2280%22%20height%3D%2280%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2020%2020%20A%2010%2010%200%201%201%2020%2040%20A%2010%2010%200%201%201%2020%2020%20L%2030%2030%20Z%22%20fill%3D%22%23eab308%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2250%22%20y%3D%2250%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%23ec4899%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2258%22%20y%3D%2250%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%233b82f6%22%20opacity%3D%220.3%22%2F%3E%3Crect%20x%3D%2254%22%20y%3D%2242%22%20width%3D%228%22%20height%3D%228%22%20fill%3D%22%2322c55e%22%20opacity%3D%220.3%22%2F%3E%3C%2Fsvg%3E\") repeat"},
  {"id":"luxury_gold","name":"Luxury Gold","bg":"#1c1917 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2030%200%20L%2060%2030%20L%2030%2060%20L%200%2030%20Z%22%20fill%3D%22none%22%20stroke%3D%22%23d4af37%22%20stroke-width%3D%220.5%22%20opacity%3D%220.4%22%2F%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%2210%22%20fill%3D%22none%22%20stroke%3D%22%23d4af37%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%2F%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%222%22%20fill%3D%22%23d4af37%22%20opacity%3D%220.5%22%2F%3E%3C%2Fsvg%3E\") repeat","preview":"#1c1917 url(\"data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M%2030%200%20L%2060%2030%20L%2030%2060%20L%200%2030%20Z%22%20fill%3D%22none%22%20stroke%3D%22%23d4af37%22%20stroke-width%3D%220.5%22%20opacity%3D%220.4%22%2F%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%2210%22%20fill%3D%22none%22%20stroke%3D%22%23d4af37%22%20stroke-width%3D%220.5%22%20opacity%3D%220.3%22%2F%3E%3Ccircle%20cx%3D%2230%22%20cy%3D%2230%22%20r%3D%222%22%20fill%3D%22%23d4af37%22%20opacity%3D%220.5%22%2F%3E%3C%2Fsvg%3E\") repeat"}
];
import Peer from 'simple-peer';
// Globe and THREE.js removed — replaced by lightweight Match button

import { AuthContext, SocketContext } from '../App';
import ReactCrop from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';

const SAMPLE_SONGS = [
  { id: '1', name: 'Chill Vibes', url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=lofi-study-112191.mp3' },
  { id: '2', name: 'Upbeat Pop', url: 'https://cdn.pixabay.com/download/audio/2022/10/18/audio_31c2730e64.mp3?filename=good-night-160166.mp3' },
  { id: '3', name: 'Lofi Study', url: 'https://cdn.pixabay.com/download/audio/2022/03/09/audio_9ec14115eb.mp3?filename=lofi-chill-140858.mp3' }
];

const CoinSVG = ({ size = 18, style = {} }) => (
  <span style={{ fontSize: `${size}px`, lineHeight: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', ...style }}>🪙</span>
);
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { GoogleAuth } from '@codetrix-studio/capacitor-google-auth';
import { AdMob, RewardAdPluginEvents, BannerAdSize, BannerAdPosition } from '@capacitor-community/admob';

const COUNTRY_DATA = {
  "India": { lat: 20.5937, lng: 78.9629, fact: "Did you know? India has the world's largest postal network." },
  "USA": { lat: 37.0902, lng: -95.7129, fact: "Did you know? The US has the world's largest economy." },
  "UK": { lat: 55.3781, lng: -3.4360, fact: "Did you know? London has over 170 museums." },
  "Canada": { lat: 56.1304, lng: -106.3468, fact: "Did you know? Canada has the longest coastline in the world." },
  "Australia": { lat: -25.2744, lng: 133.7751, fact: "Did you know? Australia is home to the Great Barrier Reef." },
  "Germany": { lat: 51.1657, lng: 10.4515, fact: "Did you know? Germany has over 20,000 castles." },
  "France": { lat: 46.2276, lng: 2.2137, fact: "Did you know? France is the most visited country in the world." },
  "Japan": { lat: 36.2048, lng: 138.2529, fact: "Did you know? Japan consists of over 6,800 islands." },
  "Brazil": { lat: -14.2350, lng: -51.9253, fact: "Did you know? Brazil is home to the Amazon Rainforest." },
  "Other": { lat: 0, lng: 0, fact: "Did you know? Earth has over 195 countries!" }
};

// Compact count formatter for on-screen counts (heart/comment/follower tallies):
// 1..999 raw, 1000 -> 1k, 1100 -> 1.1k, 100100 -> 100.1k, 999999 -> 999.9k,
// 1e6 -> 1M, 1.5e6 -> 1.5M, 2e9 -> 2B. (Notification text on the server keeps the
// stricter 3-significant-digit rule, so '999k others' stays short there.)
function formatCompactCount(n) {
  n = Number(n) || 0;
  if (n < 1000) return String(n);
  const fmt = (val, suffix) => {
    const s = val < 1000 ? (Math.round(val * 10) / 10) : Math.floor(val);
    return String(s).replace(/\.0$/, '') + suffix;
  };
  if (n >= 1e9) return fmt(n / 1e9, 'B');
  if (n >= 1e6) return fmt(n / 1e6, 'M');
  return fmt(n / 1e3, 'k');
}

// Shared web-push (PWA/browser) subscription helper. Used both by the notification
// toggle and by the "default on" auto-subscribe so the logic lives in one place.
// Returns 'subscribed' | 'denied' | 'unsupported' | 'error'.
async function subscribeWebPush(API_URL, token) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const convertedVapidKey = urlBase64ToUint8Array(await getVapidPublicKey(API_URL));
      subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: convertedVapidKey });
    }
    const res = await fetch(`${API_URL}/api/users/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(subscription.toJSON())
    });
    return res.ok ? 'subscribed' : 'error';
  } catch (e) {
    return 'error';
  }
}

// Emoji shown in the long-press reaction picker. The heart is also the double-tap
// default. Kept small and expressive (WhatsApp-style) so it fits on one mobile row.
const REACTION_EMOJIS = ['❤️', '👍', '😂', '', '😢', ''];
const DEFAULT_REACTION = '❤️';


  const groupStoriesByDay = (stories) => {
    if (!stories || stories.length === 0) return [];
    const groups = {};
    stories.forEach(story => {
      const dateKey = new Date(story.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      if (!groups[dateKey]) groups[dateKey] = [];
      groups[dateKey].push(story);
    });
    return Object.entries(groups).map(([date, st]) => ({ date, stories: st }));
  };

  const formatCount = (num) => formatCompactCount(num);

  const getFlagEmoji = (countryName, countryCode) => {
  if (countryCode && countryCode !== 'UN') {
    try {
      const codePoints = countryCode.toUpperCase().split('').map(char => 127397 + char.charCodeAt(0));
      return String.fromCodePoint(...codePoints);
    } catch (e) {}
  }
  if (!countryName) return '🌍';
  const flags = {
    'India': '🇮🇳', 'USA': '🇺🇸', 'UK': '🇬🇧', 'Canada': '🇨🇦',
    'Australia': '🇦🇺', 'Germany': '🇩🇪', 'France': '🇫🇷',
    'Japan': '🇯🇵', 'Brazil': '🇧🇷', 'Indonesia': '🇮🇩',
    'Pakistan': '🇵🇰', 'Bangladesh': '🇧🇩', 'Nepal': '🇳🇵',
    'Sri Lanka': '🇱🇰', 'Russia': '🇷🇺', 'China': '🇨🇳'
  };
  return flags[countryName] || '🌍';
};

// Read-only date formatter for the Account Info panel (e.g. "21 Sep 2026").
const formatAccountDate = (value, withTime = false) => {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
  });
};

const AdsterraBanner = () => {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Hide loading text after 3 seconds assuming ad loads
    const timer = setTimeout(() => {
      setLoading(false);
    }, 3000);

    if (!document.getElementById('adsterra-script')) {
      const script = document.createElement('script');
      script.id = 'adsterra-script';
      script.async = true;
      script.dataset.cfasync = "false";
      script.src = "//pl30895199.effectivecpmnetwork.com/68a0807fea81fdc49bc8a49017e7e443/invoke.js";
      document.body.appendChild(script);
    }

    return () => clearTimeout(timer);
  }, []);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {loading && <div style={{ position: 'absolute', color: '#888', fontSize: '1rem' }}>Loading Ad...</div>}
      <div id="container-68a0807fea81fdc49bc8a49017e7e443" style={{ zIndex: 1, width: '100%', display: 'flex', justifyContent: 'center' }}></div>
    </div>
  );
};

// Adsterra banner zone used by the random-chat interstitial AND the Coins "Watch & Earn" modal.
// The original dedicated 300x250 display zone (b0dd… @ highrevenueformat.com) went inactive on
// Adsterra's side (stopped serving), so both placements were blank. Pointed at the zone that is
// confirmed live (the same one Home/Stories uses). Replace with a fresh 300x250 Display Banner
// zone from the Adsterra dashboard and update these two constants whenever it changes.
const INTERSTITIAL_BANNER_KEY = '68a0807fea81fdc49bc8a49017e7e443';
const INTERSTITIAL_BANNER_NETWORK = 'pl30895199.effectivecpmnetwork.com';

// Adsterra interstitial overlay shown between stranger chats (skip / end).
// It injects the Adsterra loader DIRECTLY into a container (single-level invoke) instead of
// nesting the /ad.html iframe, because ad networks refuse to fill double-nested iframes.
// A fresh container + script is mounted on every open, so the ad re-runs each time.
const InterstitialAd = ({ onClose }) => {
  const [secs, setSecs] = useState(5);
  const [adLoading, setAdLoading] = useState(true);
  const adHostRef = useRef(null);

  useEffect(() => {
    if (secs <= 0) return;
    const t = setTimeout(() => setSecs(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secs]);

  // Inject the Adsterra loader into a container that exists only while this overlay is open,
  // using the SAME proven invocation as the working Home/Stories banner: NO window.atOptions
  // iframe override (this zone is In-Page/native, and forcing format:'iframe'/300x250 served a
  // blank ad). A fresh cache-busted script per open so the ad re-runs each time.
  useEffect(() => {
    const host = adHostRef.current;
    if (!host) return;
    host.innerHTML = '';
    const container = document.createElement('div');
    container.id = `container-${INTERSTITIAL_BANNER_KEY}`;
    container.style.cssText = 'display:flex;justify-content:center;align-items:center;width:100%;max-width:320px;min-height:250px;overflow:hidden;margin:0 auto;';
    const script = document.createElement('script');
    script.src = `https://${INTERSTITIAL_BANNER_NETWORK}/${INTERSTITIAL_BANNER_KEY}/invoke.js?r=${Date.now()}`;
    script.async = true;
    script.dataset.cfasync = 'false';
    host.appendChild(container);
    host.appendChild(script);
    const done = setTimeout(() => setAdLoading(false), 3000);
    return () => {
      clearTimeout(done);
      script.remove();
      container.remove();
    };
  }, []);

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10006, background: 'rgba(0,0,0,0.95)', display: 'flex', flexDirection: 'column' }}>
      {/* Fixed header — always sits above the ad so the close control is never covered */}
      <div style={{ flexShrink: 0, position: 'relative', zIndex: 2, width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: 'rgba(0,0,0,0.6)' }}>
        <span style={{ color: '#888', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Sponsored</span>
        {secs > 0
          ? <span style={{ color: '#888', fontSize: '0.8rem' }}>Close in {secs}s</span>
          : <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', borderRadius: '20px', padding: '6px 16px', cursor: 'pointer', fontSize: '0.9rem', lineHeight: 1 }}>✕</button>}
      </div>
      {/* Bounded ad area — clipped so a tall/wide native banner can't push the buttons off-screen */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '12px' }}>
        <div ref={adHostRef} style={{ width: '100%', maxWidth: '320px', maxHeight: '100%', overflow: 'hidden', display: 'flex', justifyContent: 'center' }}></div>
        {adLoading && <span style={{ position: 'absolute', color: '#888', fontSize: '0.9rem' }}>Loading Ad…</span>}
      </div>
      {/* Fixed footer — Continue button always visible once the countdown ends */}
      <div style={{ flexShrink: 0, position: 'relative', zIndex: 2, width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', padding: '16px', background: 'rgba(0,0,0,0.6)' }}>
        {secs <= 0 && (
          <button onClick={onClose} style={{ background: 'var(--brand-blue)', border: 'none', color: '#fff', borderRadius: '24px', padding: '10px 34px', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 600 }}>Continue</button>
        )}
      </div>
    </div>
  );
};

function SwipeableTopToast({ children, toastKey, onDismiss, onOpen, duration = 2200 }) {
  const ref = React.useRef(null);
  const st = React.useRef({ active: false, startX: 0, startT: 0, dx: 0, moved: false, done: false });
  const timer = React.useRef(null);
  const hideTimer = React.useRef(null);
  const onDismissRef = React.useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const dismiss = React.useCallback((dir = 1) => {
    if (st.current.done) return;
    st.current.done = true;
    clearTimeout(timer.current);
    clearTimeout(hideTimer.current);
    const el = ref.current;
    if (el) {
      el.style.animation = "none";
      el.style.transition = "transform 110ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 110ms linear";
      el.style.transform = `translate3d(${dir * 120}%, 0, 0)`;
      el.style.opacity = "0";
    }
    hideTimer.current = setTimeout(() => {
      onDismissRef.current?.();
    }, 115);
  }, []);

  React.useEffect(() => {
    st.current = { active: false, startX: 0, startT: 0, dx: 0, moved: false, done: false };
    clearTimeout(timer.current);
    clearTimeout(hideTimer.current);
    const el = ref.current;
    if (el) {
      el.style.transition = "none";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
    }
    timer.current = setTimeout(() => {
      if (!st.current.active && !st.current.done) dismiss(1);
    }, duration);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(hideTimer.current);
    };
  }, [toastKey, duration, dismiss]);

  const onPointerDown = (e) => {
    clearTimeout(timer.current);
    st.current.active = true;
    st.current.startX = e.clientX;
    st.current.startT = performance.now();
    st.current.dx = 0;
    st.current.moved = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (ref.current) {
      ref.current.style.animation = "none";
      ref.current.style.transition = "none";
    }
  };

  const onPointerMove = (e) => {
    const s = st.current;
    if (!s.active || s.done) return;
    const dx = e.clientX - s.startX;
    s.dx = dx;
    if (Math.abs(dx) > 6) s.moved = true;
    if (ref.current) {
      ref.current.style.transform = `translate3d(${dx}px, 0, 0)`;
      ref.current.style.opacity = String(Math.max(0.15, 1 - Math.abs(dx) / 180));
    }
  };

  const finish = () => {
    const s = st.current;
    if (!s.active || s.done) return;
    s.active = false;
    const vel = s.dx / Math.max(1, performance.now() - s.startT);
    if (Math.abs(s.dx) > 48 || Math.abs(vel) > 0.4) {
      dismiss((s.dx || vel) >= 0 ? 1 : -1);
      return;
    }
    if (ref.current) {
      ref.current.style.transition = "transform 120ms ease-out, opacity 120ms ease-out";
      ref.current.style.transform = "translate3d(0, 0, 0)";
      ref.current.style.opacity = "1";
    }
    timer.current = setTimeout(() => {
      if (!st.current.active && !st.current.done) dismiss(1);
    }, 1200);
  };

  return (
    <div
      ref={ref}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onClick={(e) => {
        e.stopPropagation();
        if (!st.current.moved) onOpen?.();
      }}
      style={{
        touchAction: "pan-y",
        userSelect: "none",
        WebkitUserSelect: "none",
        willChange: "transform, opacity",
      }}
    >
      {children}
    </div>
  );
}

const StorySlide = ({
  group, groupIdx, isActiveSlide, 
  currentStoryIndex, setCurrentStoryIndex,
  setStoryProgress, storyProgress,
  storyPaused, setStoryPaused, storyPausedRef,
  storyVideoRef, storyAudioRef,
  user, activeTab, fetchStories, API_URL, token,
  handleStoryLike, setShowShareModal, showShareModal, setShowStoryViewsModal, showStoryViewsModal, viewerStoriesLength,
  viewPublicProfile, setActiveTab, setShowCommentsModal,
  setAvatarLightbox,
  handleNextUser, handlePrevUser
}) => {
  // Horizontal-swipe tracking: a swipe jumps straight to the next/previous USER,
  // while a plain tap navigates within the current user's stories.
  const swipeStart = React.useRef(null);
  const swipedRef = React.useRef(false);
  const story = group.stories[isActiveSlide ? currentStoryIndex : 0];
  if (!story) return null;

  const formatCount = (count) => formatCompactCount(count);

  const [touchStartX, setTouchStartX] = React.useState(null);
  const [touchEndX, setTouchEndX] = React.useState(null);
  const [touchStartY, setTouchStartY] = React.useState(null);
  const [touchEndY, setTouchEndY] = React.useState(null);
  const [showHeartAnimation, setShowHeartAnimation] = React.useState(false);
  // Tap-vs-double-tap arbitration: a single tap delays its navigation by ~300ms so a
  // follow-up double-tap can cancel it (otherwise the two clicks of a double-tap-like
  // advance/skip the story before dblclick fires). lastLikeAt guards rapid re-likes
  // that would toggle the like back off before the optimistic state lands.
  const tapNavTimerRef = React.useRef(null);
  const lastLikeAtRef = React.useRef(0);
  // 🖼 Image-story timing lives here and paints the progress bar directly through a ref.
  // The old design kept storyProgress in Dashboard state and bumped it every 100ms —
  // re-rendering the entire 10k-line Dashboard ten times per second, which is what made
  // the viewer feel heavy/laggy on Android.
  const barFillRef = React.useRef(null);
  const elapsedRef = React.useRef({ id: null, sec: 0 });
  const scheduleNav = (fn) => {
    if (tapNavTimerRef.current) clearTimeout(tapNavTimerRef.current);
    tapNavTimerRef.current = setTimeout(fn, 300);
  };
  React.useEffect(() => () => { if (tapNavTimerRef.current) clearTimeout(tapNavTimerRef.current); }, []);

  const localAudioRef = React.useRef(null);

  // 🎵 Sync story audio with pause / resume state and preload next slides
  React.useEffect(() => {
    if (isActiveSlide) {
      storyAudioRef.current = localAudioRef.current;
      if (localAudioRef.current) {
        if (storyPaused) {
          localAudioRef.current.pause();
        } else {
          localAudioRef.current.play()?.then(() => {
            if ('mediaSession' in navigator) {
              navigator.mediaSession.playbackState = 'none';
              if (window._mediaSessionHackInterval) clearInterval(window._mediaSessionHackInterval);
              window._mediaSessionHackInterval = setInterval(() => {
                if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
              }, 100);
            }
          }).catch(() => {});
        }
      }
    } else {
      if (localAudioRef.current) {
        localAudioRef.current.pause();
        localAudioRef.current.currentTime = story?.song?.startTime || 0;
      }
      if (window._mediaSessionHackInterval) {
        clearInterval(window._mediaSessionHackInterval);
      }
    }
  }, [storyPaused, isActiveSlide, storyAudioRef, story]);

  const handlePointerDown = (e) => {
    swipeStart.current = { x: e.clientX, y: e.clientY };
    swipedRef.current = false;
    storyPausedRef.current = true;
    setStoryPaused(true);
    if (storyVideoRef.current) storyVideoRef.current.pause();
    if (localAudioRef.current) localAudioRef.current.pause();
  };

  const handlePointerUp = (e) => {
    storyPausedRef.current = false;
    setStoryPaused(false);
    // Detect a deliberate horizontal swipe (dominates vertical, > 60px) and use it to
    // jump straight to the next / previous user's stories, skipping the rest of the
    // current user's. Mark swipedRef so the tap overlay below does not also fire.
    if (swipeStart.current && e && typeof e.clientX === 'number') {
      const dx = e.clientX - swipeStart.current.x;
      const dy = e.clientY - swipeStart.current.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        swipedRef.current = true;
        if (dx < 0) { if (handleNextUser) handleNextUser(); }
        else { if (handlePrevUser) handlePrevUser(); }
      }
    }
    swipeStart.current = null;
    if (storyVideoRef.current) storyVideoRef.current.play()?.catch(() => {});
    if (localAudioRef.current) {
      localAudioRef.current.play()?.then(() => {
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
      }).catch(() => {});
    }
  };

  const handleDoubleClick = (e) => {
    e.stopPropagation();

    // Cancel the pending single-tap navigation from the first click of this double-tap.
    if (tapNavTimerRef.current) { clearTimeout(tapNavTimerRef.current); tapNavTimerRef.current = null; }

    // Like only if not already liked — and never twice inside 800ms (the optimistic
    // likedBy update may not have landed yet, and a second toggle would unlike it).
    const myId = user?._id || user?.id;
    const isLiked = story.likedBy?.some(u => u._id === myId || u === myId);
    const now = Date.now();
    if (!isLiked && now - lastLikeAtRef.current > 800) {
      lastLikeAtRef.current = now;
      handleStoryLike(story._id, groupIdx, (isActiveSlide ? currentStoryIndex : 0));
    }

    // Show animation
    setShowHeartAnimation(true);
    setTimeout(() => {
      setShowHeartAnimation(false);
    }, 900);
  };

  // Drive the image-story timer for the active slide (progress painted via barFillRef,
  // no React state involved). Hold-pause and the views modal freeze the timer; with the
  // share sheet open the story loops in the background — same rules as before.
  React.useEffect(() => {
    if (!isActiveSlide || !story || story.mediaType === 'video') return;
    const durationSec = story.song?.duration || 5;
    if (elapsedRef.current.id !== story._id) elapsedRef.current = { id: story._id, sec: 0 };
    if (barFillRef.current) barFillRef.current.style.width = Math.min((elapsedRef.current.sec / durationSec) * 100, 100) + '%';
    let last = Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      if (storyPausedRef.current || storyPaused || showStoryViewsModal) return;
      elapsedRef.current.sec += dt;
      const pct = Math.min((elapsedRef.current.sec / durationSec) * 100, 100);
      if (barFillRef.current) barFillRef.current.style.width = pct + '%';
      if (pct >= 100) {
        if (showShareModal) { elapsedRef.current.sec = 0; return; } // loop behind share sheet
        clearInterval(interval);
        const idx = isActiveSlide ? currentStoryIndex : 0;
        if (idx < group.stories.length - 1) {
          setCurrentStoryIndex(idx + 1);
          setStoryProgress(0);
        } else if (handleNextUser) {
          handleNextUser();
        }
      }
    }, 50);
    return () => clearInterval(interval);
  }, [isActiveSlide, story?._id, story?.mediaType, storyPaused, showShareModal, showStoryViewsModal]);

  return (
    <div 
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '15px 10px', boxSizing: 'border-box', touchAction: 'pan-y' }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      <div style={{
         width: '100%', maxWidth: '380px', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column',
         borderRadius: '20px', overflow: 'hidden', background: '#000', boxShadow: '0 10px 40px rgba(0,0,0,0.8)'
      }}>
      {showHeartAnimation && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          zIndex: 100, pointerEvents: 'none'
        }}>
          <div style={{
            position: 'absolute', top: '50%', left: '50%', width: '110px', height: '110px',
            borderRadius: '50%', border: '2px solid rgba(255,80,80,0.5)',
            animation: 'storyHeartRing 0.7s ease-out forwards'
          }} />
          <div style={{
            position: 'absolute', top: '50%', left: '50%',
            animation: 'storyHeartPop 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards',
            filter: 'drop-shadow(0 4px 14px rgba(255,42,42,0.45))'
          }}>
            <Heart size={110} fill="#ff2a2a" color="#fff" strokeWidth={1.5} />
          </div>
        </div>
      )}
      {/* Progress Bars — the active fill is updated imperatively (barFillRef) by the
          story timer / video timeupdate, so ticking progress never re-renders React. */}
      <div style={{ display: 'flex', gap: '5px', padding: '15px 10px 5px', position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 }}>
        {group.stories.map((s, i) => (
          <div key={s._id} style={{ height: '3px', background: 'rgba(255,255,255,0.3)', flex: 1, borderRadius: '2px', overflow: 'hidden' }}>
            <div 
              ref={isActiveSlide && i === currentStoryIndex ? barFillRef : null}
              style={{ 
                height: '100%', 
                background: '#fff', 
                width: i < (isActiveSlide ? currentStoryIndex : 0) ? '100%' : '0%',
                transition: 'none'
              }}></div>
          </div>
        ))}
      </div>

      {/* User Info Header */}
      <div onDoubleClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '25px 15px 15px', position: 'absolute', top: '10px', left: 0, right: 0, zIndex: 10, background: 'linear-gradient(to bottom, rgba(0,0,0,0.7), transparent)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
          <div
            className="user-avatar-small"
            style={{ width: '36px', height: '36px', border: '1px solid #fff', cursor: 'pointer', flexShrink: 0, position: 'relative', zIndex: 25, touchAction: 'manipulation' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (typeof setAvatarLightbox === 'function') {
                setAvatarLightbox({
                  url: group.user.avatarUrl || group.user.avatar || story?.avatarUrl || '',
                  username: group.user.username || 'User',
                  user: group.user
                });
              }
            }}
          >
             {group.user.avatarUrl ? <img src={group.user.avatarUrl} alt="user" /> : group.user.username.charAt(0).toUpperCase()}
          </div>
          <div
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              window.history.back(); // close story viewer
              setTimeout(() => {
                if (group.user._id === user?.id) {
                  setActiveTab('profile');
                } else if (viewPublicProfile && group.user._id) {
                  viewPublicProfile(group.user._id);
                }
              }, 50);
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ color: '#fff', fontSize: '1rem', fontWeight: 'bold', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                {group.user.username}
              </span>
              {story.isAd && (
                <span style={{ background: '#FFD700', color: '#000', fontSize: '0.7rem', padding: '2px 5px', borderRadius: '4px', marginLeft: '5px', fontWeight: 'bold' }}>
                  Sponsored
                </span>
              )}
              {group.user.countryCode && (
                <span style={{ fontSize: '1rem', flexShrink: 0 }}>
                  {getFlagEmoji(group.user.country, group.user.countryCode)}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden' }}>
              <span style={{ color: '#ddd', fontSize: '0.8rem', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden', flexShrink: 1 }}>{group.user.country || 'Earth'}</span>
              <span style={{ color: '#aaa', fontSize: '0.8rem', flexShrink: 0 }}>•</span>
              <span style={{ color: '#aaa', fontSize: '0.8rem', flexShrink: 0, textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                {new Date(story.createdAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
              </span>
              <span style={{ color: '#aaa', fontSize: '0.8rem', flexShrink: 0 }}>•</span>
              <span style={{ 
                color: story.visibility === 'custom' ? '#1cf23b' : (story.visibility === 'followers' ? '#ff3366' : '#00ffff'), 
                fontSize: '0.7rem', 
                fontWeight: 'bold',
                flexShrink: 0,
                border: `1px solid ${story.visibility === 'custom' ? '#1cf23b' : (story.visibility === 'followers' ? '#ff3366' : '#00ffff')}`,
                borderRadius: '4px',
                padding: '1px 4px',
                textTransform: 'uppercase'
              }}>
                {story.visibility === 'custom' ? 'Close Friends' : (story.visibility === 'followers' ? 'Followers' : 'Global')}
              </span>
            </div>
          </div>
        </div>
        {group.user._id === user?.id && (
          <button style={{ background: 'transparent', border: 'none', color: '#fff', padding: '5px', marginLeft: '10px', cursor: 'pointer' }} onClick={(e) => {
            e.currentTarget.style.display = 'none';
            window.history.back();
            fetch(API_URL + "/api/stories/" + story._id, { method: 'DELETE', headers: { Authorization: "Bearer " + token }})
              .then(() => fetchStories())
              .catch(() => {});
          }}><Trash2 size={20}/></button>
        )}
        <button style={{ background: 'transparent', border: 'none', color: '#fff', padding: '5px', cursor: 'pointer' }} onClick={() => {
          window.history.back();
        }}><X size={28}/></button>
      </div>

      {/* Media Container */}
      <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {story.mediaType === 'video' ? (
          <video 
            ref={isActiveSlide ? storyVideoRef : null}
            src={story.mediaUrl} 
            autoPlay={isActiveSlide} 
            playsInline
            onEnded={() => {
              if (showShareModal) {
                if (isActiveSlide && storyVideoRef?.current) {
                  storyVideoRef.current.currentTime = 0;
                  storyVideoRef.current.play().catch(()=>{});
                }
                setStoryProgress(0);
                return;
              }
              if (currentStoryIndex < group.stories.length - 1) {
                setCurrentStoryIndex(prev => prev + 1);
                setStoryProgress(0);
              } else if (handleNextUser) {
                handleNextUser();
              }
            }}
            onTimeUpdate={(e) => {
              // Paint straight onto the bar — no setState, no Dashboard re-render per frame.
              if (isActiveSlide && barFillRef.current && e.target.duration) {
                barFillRef.current.style.width = ((e.target.currentTime / e.target.duration) * 100) + '%';
              }
            }}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : story.mediaType === 'adsterra' ? (
          <div style={{ width: '100%', height: '100%', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AdsterraBanner />
          </div>
        ) : (
          <img 
            src={story.mediaUrl} 
            alt="story" 
            style={{ width: '100%', height: '100%', objectFit: 'contain' }} 
          />
        )}

        {/* 👇 Background Music Player with Trim & Loop */}
        {(story.song?.audioUrl || story.songUrl) && (
          <audio
            ref={localAudioRef}
            key={`${story._id}-${story.song?.startTime || 0}`}
            src={story.song?.audioUrl || story.songUrl}
            preload="auto"
            onLoadedMetadata={(e) => {
              const startTime = story.song?.startTime || 0;
              e.currentTarget.currentTime = startTime;
              if (isActiveSlide && !storyPaused) {
                e.currentTarget.play().then(() => {
                  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
                }).catch(() => {});
              }
              if ('mediaSession' in navigator) {
                navigator.mediaSession.metadata = null;
                navigator.mediaSession.setActionHandler('play', null);
                navigator.mediaSession.setActionHandler('pause', null);
                navigator.mediaSession.setActionHandler('seekbackward', null);
                navigator.mediaSession.setActionHandler('seekforward', null);
                navigator.mediaSession.setActionHandler('previoustrack', null);
                navigator.mediaSession.setActionHandler('nexttrack', null);
                navigator.mediaSession.playbackState = 'none';
              }
            }}
            onTimeUpdate={(e) => {
              const audio = e.currentTarget;
              const startTime = story.song?.startTime || 0;
              const duration = story.song?.duration || 15;
              
              if (audio.currentTime >= startTime + duration || audio.currentTime < startTime) {
                audio.currentTime = startTime;
                if (!storyPaused) {
                  audio.play().then(() => {
                    if ('mediaSession' in navigator) {
                      navigator.mediaSession.playbackState = 'none';
                    }
                  }).catch(() => {});
                }
              }
            }}
          />
        )}

        {/* Click Navigation Areas. Tap = move within this user's stories; at the
            boundary it rolls over to the previous / next user. A horizontal swipe is
            handled on the container and is suppressed here so it doesn't double-fire. */}
        <div 
          style={{ position: 'absolute', top: 0, left: 0, width: '30%', height: '100%', zIndex: 5, cursor: 'w-resize' }} 
          onDoubleClick={handleDoubleClick}
          onClick={(e) => {
            e.stopPropagation();
            if (swipedRef.current) { swipedRef.current = false; return; }
            scheduleNav(() => {
              const idx = isActiveSlide ? currentStoryIndex : 0;
              if (idx > 0) {
                setCurrentStoryIndex(idx - 1);
                setStoryProgress(0);
              } else if (handlePrevUser) {
                handlePrevUser();
              }
            });
          }}
        />
        <div 
          style={{ position: 'absolute', top: 0, right: 0, width: activeTab === 'everyone-stories' ? '50%' : '70%', height: '100%', zIndex: 5, cursor: 'e-resize' }} 
          onDoubleClick={handleDoubleClick}
          onClick={(e) => {
            e.stopPropagation();
            if (swipedRef.current) { swipedRef.current = false; return; }
            scheduleNav(() => {
              const idx = isActiveSlide ? currentStoryIndex : 0;
              if (idx < group.stories.length - 1) {
                setCurrentStoryIndex(idx + 1);
                setStoryProgress(0);
              } else if (handleNextUser) {
                handleNextUser();
              }
            });
          }}
        />

        {/* Action Bar for Everyone Stories */}
        {(!story.isAd && (activeTab === 'everyone-stories' || story.visibility === 'global' || story.visibility === 'everyone')) && (
          <div onDoubleClick={(e) => e.stopPropagation()} style={{ position: 'absolute', right: '12px', bottom: '80px', zIndex: 15, display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
            {/* Like Button */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <button 
                style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '50%', width: '46px', height: '46px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', transition: 'transform 0.1s active' }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleStoryLike(story._id, groupIdx, (isActiveSlide ? currentStoryIndex : 0));
                }}
              >
                <Heart 
                  size={22} 
                  fill={story.likedBy?.some(u => u._id === (user?._id || user?.id) || u === (user?._id || user?.id)) ? '#ff2a2a' : 'transparent'} 
                  color={story.likedBy?.some(u => u._id === (user?._id || user?.id) || u === (user?._id || user?.id)) ? '#ff2a2a' : '#fff'} 
                />
              </button>
              <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: '600', marginTop: '4px', textShadow: '1px 1px 3px rgba(0,0,0,0.8)' }}>
                {formatCompactCount(story.likedBy?.length || 0)}
              </span>
            </div>

            {/* Comment Button */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <button 
                style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '50%', width: '46px', height: '46px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setStoryPaused(true);
                  setShowCommentsModal(true);
                }}
              >
                <MessageCircle size={22} color="#fff" />
              </button>
              <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: '600', marginTop: '4px', textShadow: '1px 1px 3px rgba(0,0,0,0.8)' }}>
                {story.comment_count ? formatCount(story.comment_count) : 0}
              </span>
            </div>

            {/* Share Button */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <button 
                style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '50%', width: '46px', height: '46px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowShareModal(true);
                }}
              >
                <Share2 size={22} color="#fff" />
              </button>
              <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: '600', marginTop: '4px', textShadow: '1px 1px 3px rgba(0,0,0,0.8)' }}>
                Share
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls (Only for normal stories or your own stories) */}
      {(!story.isAd && (!(activeTab === 'everyone-stories' || story.visibility === 'global' || story.visibility === 'everyone') || group.user._id === (user?._id || user?.id))) && (
        <div onDoubleClick={(e) => e.stopPropagation()} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '20px', zIndex: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)' }}>
          {group.user._id === (user?._id || user?.id) ? (
            <>
              <div 
                style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', background: 'rgba(255,255,255,0.2)', padding: '8px 15px', borderRadius: '20px' }}
                onClick={(e) => { e.stopPropagation(); setShowStoryViewsModal(true); }}
              >
                <Eye size={18} color="#fff" />
                <span style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold' }}>
                  {Math.max(story.viewedBy?.length || 0, story.likedBy?.length || 0)}
                </span>
                <Heart size={16} color="#fff" style={{ marginLeft: '10px' }} />
                <span style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold' }}>
                  {story.likedBy?.length ? formatCount(story.likedBy.length) : 0}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                <button 
                  style={{ background: 'none', border: 'none', cursor: 'pointer', zIndex: 15, display: 'flex', alignItems: 'center', marginRight: '15px' }}
                  onClick={async (e) => {
                    e.stopPropagation();
                    try {
                      const res = await fetch(`${API_URL}/api/stories/${story._id}/highlight`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}` }
                      });
                      if (res.ok) {
                        const data = await res.json();
                        alert(data.message);
                      }
                    } catch(e) { console.error(e); }
                  }}
                >
                  <Star size={32} color="#ffd700" fill="#ffd700" />
                  <span style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold', marginLeft: '5px' }}>Highlight</span>
                </button>
                {!(activeTab === 'everyone-stories' || story.visibility === 'global' || story.visibility === 'everyone') && (
                  <button 
                    style={{ background: 'none', border: 'none', cursor: 'pointer', zIndex: 15, display: 'flex', alignItems: 'center' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setStoryPaused(true);
                      setShowCommentsModal(true);
                    }}
                  >
                    <MessageCircle size={32} color="#fff" />
                    <span style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold', marginLeft: '5px' }}>
                      {story.comment_count ? formatCount(story.comment_count) : 0}
                    </span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%' }}>
              <button 
                style={{ background: 'none', border: 'none', cursor: 'pointer', zIndex: 15 }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleStoryLike(story._id, groupIdx, (isActiveSlide ? currentStoryIndex : 0));
                }}
              >
                <Heart 
                  size={32} 
                  fill={story.likedBy?.some(u => u._id === (user?._id || user?.id) || u === (user?._id || user?.id)) ? '#ff2a2a' : 'transparent'} 
                  color={story.likedBy?.some(u => u._id === (user?._id || user?.id) || u === (user?._id || user?.id)) ? '#ff2a2a' : '#fff'} 
                />
              </button>
              <button 
                style={{ background: 'none', border: 'none', cursor: 'pointer', zIndex: 15, marginLeft: '15px' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setStoryPaused(true);
                  setShowCommentsModal(true);
                }}
              >
                <MessageCircle size={32} color="#fff" />
              </button>
              <span style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 'bold', marginLeft: '5px' }}>
                {story.comment_count ? formatCount(story.comment_count) : 0}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
    </div>
  );
};
// "People online" pill near the moon on Home. It reflects users actually INSIDE match
// rooms (server's `in_room_count` — 2 per matched pair, 1 per AI-companion chat), NOT
// merely connected users. Under 8 in-room it shows a fake gently-fluctuating number
// (2000–4999); at 8+ it shows 5891 + in-room users, nudged ±2 (never below the 5899
// floor). Kept as its own memoized component so the 2.5s "aliveness" tick only re-renders
// this tiny label instead of the whole 10k-line Dashboard tree every few seconds.
const OnlineCounterLabel = React.memo(function OnlineCounterLabel({ inRoomCount }) {
  const [fakeOnline, setFakeOnline] = useState(() => 2600 + Math.floor(Math.random() * 1600));
  const [realJitter, setRealJitter] = useState(0); // ±2 nudge for real mode, same tick
  useEffect(() => {
    const id = setInterval(() => {
      setFakeOnline(prev => {
        let next = prev + (Math.floor(Math.random() * 41) - 18); // -18..+22, slight upward bias
        if (next < 2000) next = 2000 + Math.floor(Math.random() * 40);
        if (next > 4999) next = 4999 - Math.floor(Math.random() * 40);
        return next;
      });
      setRealJitter(Math.floor(Math.random() * 5) - 2);
    }, 2500);
    return () => clearInterval(id);
  }, []);
  const liveUserCount = inRoomCount >= 8 ? Math.max(5899, 5891 + inRoomCount + realJitter) : fakeOnline;
  return <>{liveUserCount.toLocaleString()}+ online</>;
});

export default function Dashboard() {

  const [isStoryMusicModalOpen, setIsStoryMusicModalOpen] = useState(false);
  const [selectedStorySong, setSelectedStorySong] = useState(null);
  const [songTrimSettings, setSongTrimSettings] = useState({ startTime: 0, durationLimit: 15 });
  // Trimmer preview time + duration dropdown live inside StoryMusicTrimmer now.
  const [isTrimmerActive, setIsTrimmerActive] = useState(false); // Done click karne par false hoga
  const [selectedStorySongData, setSelectedStorySongData] = useState(null);
  const [avatarCropperOpen, setAvatarCropperOpen] = useState(false);
  const [avatarImageSrc, setAvatarImageSrc] = useState(null);
  const [avatarCrop, setAvatarCrop] = useState({ unit: '%', width: 50, height: 50, x: 25, y: 25, aspect: 1 });
  const [avatarCompletedCrop, setAvatarCompletedCrop] = useState(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarImgRef = useRef(null);
  const avatarFileInputRef = useRef(null);

  const [activeTab, _setActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('room') || p.get('code')) return 'roomsHub';
      try {
        if (sessionStorage.getItem('twelo_pending_room_invite')) return 'roomsHub';
      } catch {}
    }
    return 'home';
  });

  



  // Stories Pagination State
  const [everyoneStoriesCursor, setEveryoneStoriesCursor] = useState(null);
  const [hasMoreEveryoneStories, setHasMoreEveryoneStories] = useState(true);
  const [isLoadingEveryoneStories, setIsLoadingEveryoneStories] = useState(false);

  const observerRef = useRef(null);
  const timeoutRef = useRef(null);
  const loadMoreRef = useCallback((node) => {
    if (observerRef.current) observerRef.current.disconnect();
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    
    if (node) {
      observerRef.current = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
          if (activeTab === 'everyone-stories') {
            if (hasMoreEveryoneStories && !isLoadingEveryoneStories) {
               fetcheveryoneStories();
            }
          }
        }
      });
      observerRef.current.observe(node);
    }
  }, [hasMoreEveryoneStories, isLoadingEveryoneStories, activeTab]);
  


  const setActiveTab = useCallback((tab) => {
    _setActiveTab(prev => {
      if (prev !== tab) {
        window.history.pushState({ tab }, '');
        return tab;
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    window.history.replaceState({ tab: 'home' }, '');
  }, []);

  useEffect(() => {
    if (activeTab !== 'home') {
      setShowHomeAdPopup(false);
    }
  }, [activeTab]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const initializeAdMob = async () => {
        try {
          const adUnitId = 'ca-app-pub-7775487062260313/6350919371';
          
          await AdMob.initialize({
            requestTrackingAuthorization: true,
            testingDevices: ['2077ef9a63d2b398840261c8221a0c9b'],
            initializeForTesting: false,
          });

          AdMob.removeAllListeners();

          AdMob.addListener(RewardAdPluginEvents.Rewarded, (rewardItem) => {
            rewardUserForAd();
            // Removed alert here because it freezes the AdMob WebView on Android
          });

          // Preload the NEXT ad as soon as the current one is dismissed
          AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
            AdMob.prepareRewardVideoAd({ adUnitId, isTesting: false }).catch(e => console.error("Re-preload failed", e));
          });

          AdMob.addListener(RewardAdPluginEvents.FailedToLoad, (err) => {
            console.error("Ad failed to load", err);
          });

          // Preload the FIRST ad
          await AdMob.prepareRewardVideoAd({ adUnitId, isTesting: false });
        } catch (e) {
          console.error("AdMob initialization failed", e);
        }
      };
      initializeAdMob();
    }
  }, []);

  const { user, token, logout, login } = useContext(AuthContext);
  const API_URL = import.meta.env.VITE_API_URL || 'https://twelo-backend.onrender.com';
  const socket = useContext(SocketContext);
  const navigate = useNavigate();

// --- Video Chat State ---
  const [chatMode, setChatMode] = useState('text'); // 'text' or 'video'
  const [iceServers, setIceServers] = useState(null);
  const [videoMatchingStatus, setVideoMatchingStatus] = useState('idle'); // 'idle', 'searching', 'matched'
  const [videoPartnerId, setVideoPartnerId] = useState(null);
  const [videoRoomId, setVideoRoomId] = useState(null);
  const [localVideoStream, setLocalVideoStream] = useState(null);
  const [remoteVideoStream, setRemoteVideoStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const videoPeerRef = useRef(null);
  const videoSearchTimerRef = useRef(null);
  const localVideoStreamRef = useRef(null);
  const videoRoomIdRef = useRef(null);

  
  useEffect(() => {
    if (!socket) return;
    socket.emit('get_turn_config');
    socket.on('turn_config', ({ iceServers: servers }) => {
      setIceServers(servers);
    });
    return () => {
      socket.off('turn_config');
    };
  }, [socket]);

  const requestVideoPermissions = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setLocalVideoStream(stream);
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      return true;
    } catch (err) {
      alert("Microphone and Camera access are required for Video Call.");
      setChatMode('text');
      return false;
    }
  };

  const startVideoMatch = async () => {
    console.log('Video Match: Start button clicked');
    if (!localVideoStream) {
      console.log('Video Match: No local video stream. Requesting permissions...');
      const success = await requestVideoPermissions();
      if (!success) {
        console.error('Video Match: Permission denied or failed. Cannot start match.');
        return;
      }
    }
    console.log('Video Match: Emitting start_video_match to server with userId:', user?.id || user?._id);
    setVideoMatchingStatus('searching');
    setVideoPartnerId(null);
    setVideoRoomId(null);
    setRemoteVideoStream(null);
    if (videoPeerRef.current) {
      videoPeerRef.current.destroy();
      videoPeerRef.current = null;
    }
    socket.emit('start_video_match', { userId: user.id });

    if (videoSearchTimerRef.current) clearTimeout(videoSearchTimerRef.current);
    videoSearchTimerRef.current = setTimeout(() => {
      setVideoMatchingStatus(prev => {
        if (prev === 'searching') {
          console.warn('Video Match: Search timed out after 15 seconds. Cancelling match...');
          socket.emit('cancel_video_match', { userId: user?.id || user?._id });
          return 'idle';
        }
        return prev;
      });
    }, 15000); 
  };

  const skipVideoMatch = () => {
    if (videoRoomId) {
      socket.emit('video_skip', { roomId: videoRoomId });
    }
    startVideoMatch();
  };

  // In-call controls: mute the local mic / hide the local camera by enabling/disabling the
  // real MediaStream tracks (so the peer stops receiving them), and a clean hang-up that
  // returns to idle without destroying the local preview stream.
  const toggleMic = () => {
    if (!localVideoStream) return;
    const next = !micOn;
    localVideoStream.getAudioTracks().forEach(t => { t.enabled = next; });
    setMicOn(next);
  };
  const toggleCam = () => {
    if (!localVideoStream) return;
    const next = !camOn;
    localVideoStream.getVideoTracks().forEach(t => { t.enabled = next; });
    setCamOn(next);
  };
  // Flip the local camera between front/back WITHOUT ending the call. simple-peer
  // exposes replaceStream(), so we swap the outgoing media for a new getUserMedia
  // capture and keep the current mic/cam enabled state.
  const flipVideoCamera = async () => {
    if (!localVideoStream) return;
    const vt = localVideoStream.getVideoTracks()[0];
    const settings = vt && vt.getSettings ? vt.getSettings() : {};
    const current = settings.facingMode || currentFacingMode || 'user';
    const next = current === 'user' ? 'environment' : 'user';
    try {
      let newStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: { exact: next } } });
      } catch (e) {
        newStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: { ideal: next } } });
      }
      // Preserve the user's current mute/camera-off choices on the fresh tracks.
      newStream.getAudioTracks().forEach(t => { t.enabled = micOn; });
      newStream.getVideoTracks().forEach(t => { t.enabled = camOn; });
      // Stop the old camera/mic so the recording indicators turn off.
      localVideoStream.getTracks().forEach(t => t.stop());
      setLocalVideoStream(newStream);
      setCurrentFacingMode(next);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = newStream;
        localVideoRef.current.play().catch(() => {});
      }
      if (videoPeerRef.current && typeof videoPeerRef.current.replaceStream === 'function') {
        try { videoPeerRef.current.replaceStream(newStream); } catch (e) { console.error('replaceStream failed:', e); }
      }
    } catch (err) {
      console.error('Camera flip failed', err);
    }
  };
  const stopVideoCall = () => {
    socket.emit('cancel_video_match');
    if (videoRoomId) socket.emit('video_skip', { roomId: videoRoomId });
    setVideoMatchingStatus('idle');
    setRemoteVideoStream(null);
    if (videoPeerRef.current) {
      videoPeerRef.current.destroy();
      videoPeerRef.current = null;
    }
  };

  // Keep refs in sync so teardown (toggle / Android back) always sees the live stream +
  // room, even when the popstate handler's closure is stale.
  useEffect(() => { localVideoStreamRef.current = localVideoStream; }, [localVideoStream]);
  useEffect(() => { videoRoomIdRef.current = videoRoomId; }, [videoRoomId]);

  // Leaving video mode entirely: release the camera/mic (kills the green recording dot),
  // close the peer connection, and tell the server so the partner is dropped too — instead
  // of silently leaving the call running underneath the text UI.
  const exitVideoMode = () => {
    socket.emit('cancel_video_match', { userId: user?.id || user?._id });
    if (videoRoomIdRef.current) socket.emit('video_skip', { roomId: videoRoomIdRef.current });
    if (videoSearchTimerRef.current) { clearTimeout(videoSearchTimerRef.current); videoSearchTimerRef.current = null; }
    if (videoPeerRef.current) { videoPeerRef.current.destroy(); videoPeerRef.current = null; }
    if (localVideoStreamRef.current) localVideoStreamRef.current.getTracks().forEach(t => t.stop());
    setLocalVideoStream(null);
    setRemoteVideoStream(null);
    setVideoMatchingStatus('idle');
    setVideoPartnerId(null);
    setVideoRoomId(null);
    setMicOn(true);
    setCamOn(true);
    setChatMode('text');
  };

  useEffect(() => {
    if (localVideoStream && localVideoRef.current) {
      console.log('Video Match: Assigning local video stream to video element', localVideoStream.getTracks());
      localVideoRef.current.srcObject = localVideoStream;
      localVideoRef.current.play().catch(e => console.error('Video Match: Local video play failed:', e));
    }
  }, [localVideoStream, chatMode]);

  useEffect(() => {
    if (remoteVideoStream && remoteVideoRef.current) {
      console.log('Video Match: Assigning remote video stream to video element', remoteVideoStream.getTracks());
      remoteVideoRef.current.srcObject = remoteVideoStream;
      remoteVideoRef.current.play().catch(e => console.error('Video Match: Remote video play failed:', e));
    }
  }, [remoteVideoStream, chatMode]);

  useEffect(() => {
    if (!socket) return;
    
    const handleMatchFound = ({ roomId, partnerId, initiator }) => {
      console.log(`Video Match: Match Found! Room ID: ${roomId}, Partner ID: ${partnerId}, Initiator: ${initiator}`);
      if (videoSearchTimerRef.current) clearTimeout(videoSearchTimerRef.current);
      setVideoMatchingStatus('matched');
      setVideoPartnerId(partnerId);
      setVideoRoomId(roomId);

      const peer = new Peer({
        initiator: initiator,
        trickle: true,
        stream: localVideoStream || undefined,
        config: { iceServers: iceServers || [{ urls: 'stun:stun.l.google.com:19302' }] }
      });

      peer.on('signal', data => {
        socket.emit('video_webrtc_signal', { roomId, signalData: data });
      });

      peer.on('stream', stream => {
        setRemoteVideoStream(stream);
      });

      peer.on('error', err => {
        console.error('Video peer error:', err);
        setVideoMatchingStatus('idle');
      });

      console.log('Video Match: WebRTC Peer created successfully');
      videoPeerRef.current = peer;
    };

    const handleWebrtcSignal = ({ signalData }) => {
      console.log('Video Match: Received WebRTC Signal from partner', signalData.type || 'candidate');
      if (videoPeerRef.current) {
        try { videoPeerRef.current.signal(signalData); } catch (e) { console.error('Video signal error:', e); }
      }
    };

    const handleMatchFailed = () => {
      console.warn('Video Match: Match failed event received from server (Queue Timeout)');
      setVideoMatchingStatus('idle');
    };

    const handlePartnerSkipped = () => {
      console.log('Video Match: Partner skipped the conversation');
      setRemoteVideoStream(null);
      if (videoPeerRef.current) {
        videoPeerRef.current.destroy();
        videoPeerRef.current = null;
      }
      setVideoMatchingStatus('partner_left');
    };

    socket.on('video_match_found', handleMatchFound);
    socket.on('video_webrtc_signal', handleWebrtcSignal);
    socket.on('video_match_failed', handleMatchFailed);
    socket.on('video_partner_skipped', handlePartnerSkipped);

    return () => {
      socket.off('video_match_found', handleMatchFound);
      socket.off('video_webrtc_signal', handleWebrtcSignal);
      socket.off('video_match_failed', handleMatchFailed);
      socket.off('video_partner_skipped', handlePartnerSkipped);
    };
  }, [localVideoStream, socket]);
  // --- End Video Chat State ---

  useEffect(() => {
    if (token) {
      fetch(`${API_URL}/api/users/claim-daily`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(res => res.json())
      .then(data => {
        if (data.balance) {
          setCoins(data.balance);
          showToastMsg(data.message || "Claimed 3 daily coins!", 'coin');
        }
      })
      .catch(err => console.error('Error claiming daily coins:', err));
    }
  }, [token, API_URL]);

  // Native (Capacitor) app: register for FCM push and sync the device token so the
  // backend can deliver notifications while the app is closed. No-op on web.
  useEffect(() => {
    initNativePush(API_URL, token);
  }, [token, API_URL]);

  // Tell the server whether this tab/app is visible. Without this an open-but-hidden
  // tab counts as "online" and the server skips the push, so background tabs receive
  // nothing (the exact "site pe notification nahi aata" complaint).
  // On native the WebView freezes JS when the app goes to background, and visibilitychange
  // is unreliable there — Capacitor's pause/resume/appStateChange events are the reliable
  // signal, and we must report BEFORE the JS context is frozen (else the socket lingers
  // "online+visible" and every chat push is skipped — the exact APK complaint).
  useEffect(() => {
    if (!socket) return;
    let nativePaused = false;
    const sendVis = () => {
      try { socket.emit('user_visibility', { hidden: nativePaused || document.hidden }); } catch (e) {}
    };
    sendVis();
    socket.on('connect', sendVis);
    document.addEventListener('visibilitychange', sendVis);
    // Periodic visibility heartbeat: while visible it keeps the server's freshness
    // stamp alive (otherwise a long-open foreground app would look 'stale' after 60s
    // and every message would fire a redundant push). When the WebView is frozen in
    // the background these timers stop, which is exactly the signal the server wants.
    const visHeartbeat = setInterval(sendVis, 45000);
    let stateListener = null;
    if (isNativeApp()) {
      App.addListener('appStateChange', ({ isActive }) => {
        nativePaused = !isActive;
        sendVis();
      }).then((l) => { stateListener = l; }).catch(() => {});
      App.addListener('pause', () => { nativePaused = true; sendVis(); });
      App.addListener('resume', () => { nativePaused = false; sendVis(); });
    }
    return () => {
      clearInterval(visHeartbeat);
      socket.off('connect', sendVis);
      document.removeEventListener('visibilitychange', sendVis);
      try { stateListener && stateListener.remove(); } catch (e) {}
    };
  }, [socket]);

  // Hand the service worker the session token + API base so a notification's inline
  // reply can be POSTed straight to /api/push/reply without opening the app first.
  useEffect(() => {
    if (!token || isNativeApp() || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(reg => {
      if (reg.active) reg.active.postMessage({ type: 'PUSH_AUTH', token, apiBase: API_URL });
    }).catch(() => {});
  }, [token]);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchHistoryCache, setSearchHistoryCache] = useState(null);
  const [searchMode, setSearchMode] = useState('recent'); // 'recent' | 'discover' (empty-query view)
  const [historyCursor, setHistoryCursor] = useState(null); // index cursor for Recent pagination
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const searchDiscoverLoadedRef = useRef(false); // discover feed fetched at least once
  const searchLocalDirRef = useRef(new Map()); // id -> user, for instant local matching
  const historyLoadingRef = useRef(false); // guards overlapping "load more" requests
  const [longPressTarget, setLongPressTarget] = useState(null);
  const pressTimer = useRef(null);
  const searchHistoryCacheRef = useRef(null);
  const [coinPopup, setCoinPopup] = useState({ show: false, amount: 0 });

  const handleSearchHistoryTouchStart = (user) => {
    if (searchQuery) return; // Only on history
    // Long-press delete must apply to real history entries, not discover results.
    if (!(searchHistoryCacheRef.current || []).some(h => String(h._id) === String(user._id))) return;
    pressTimer.current = setTimeout(() => {
      setLongPressTarget(user);
    }, 800);
  };

  const handleSearchHistoryTouchEnd = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  };

  const removeSearchHistoryItem = async (userId) => {
    try {
      const res = await fetch(`${API_URL}/api/users/search-history/${userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSearchHistoryCache(prev => (prev || []).filter(u => String(u._id) !== String(userId)));
        setLongPressTarget(null);
        showToastMsg("Removed from history", 'info');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const [longPressNotificationTarget, setLongPressNotificationTarget] = useState(null);
  const notifPressTimer = useRef(null);

  const handleNotificationTouchStart = (notif) => {
    notifPressTimer.current = setTimeout(() => {
      setLongPressNotificationTarget(notif);
    }, 800);
  };

  const handleNotificationTouchEnd = () => {
    if (notifPressTimer.current) clearTimeout(notifPressTimer.current);
  };

  const removeNotification = async (notifId) => {
    try {
      const res = await fetch(`${API_URL}/api/users/notifications/${notifId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.filter(n => n._id !== notifId));
        setLongPressNotificationTarget(null);
        showToastMsg("Notification removed", 'info');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const [searchLoading, setSearchLoading] = useState(false);
  const [searchCursor, setSearchCursor] = useState(null);
  const [hasMoreSearch, setHasMoreSearch] = useState(true);
  const [isFetchingMessages, setIsFetchingMessages] = useState(false);
  const [messageCursor, setMessageCursor] = useState(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [settingsLoading, setSettingsLoading] = useState(false);
  
  // Ad System State
  const [showAdModal, setShowAdModal] = useState(false);
  const [showHomeAdPopup, setShowHomeAdPopup] = useState(false);
  const [adTimeLeft, setAdTimeLeft] = useState(15);
  const [adCompleted, setAdCompleted] = useState(false);
  const watchAdHostRef = React.useRef(null);

  useEffect(() => {
    let timer;
    if (showAdModal && !adCompleted && adTimeLeft > 0) {
      timer = setTimeout(() => {
        setAdTimeLeft(prev => prev - 1);
      }, 1000);
    } else if (showAdModal && adTimeLeft === 0 && !adCompleted) {
      setAdCompleted(true);
      rewardUserForAd();
    }
    return () => clearTimeout(timer);
  }, [showAdModal, adTimeLeft, adCompleted]);

  // Watch & Earn: show a real Adsterra banner inside the reward modal (fresh on every open),
  // using the same proven in-page invocation as Home/Stories (no window.atOptions iframe
  // override — that format mismatch served a blank ad). The 15s countdown still grants 5 coins.
  useEffect(() => {
    if (!showAdModal) return undefined;
    const host = watchAdHostRef.current;
    if (!host) return undefined;
    host.innerHTML = '';
    const container = document.createElement('div');
    container.id = `container-${INTERSTITIAL_BANNER_KEY}`;
    container.style.cssText = 'display:flex;justify-content:center;align-items:center;width:100%;max-width:320px;min-height:250px;overflow:hidden;margin:0 auto;';
    const script = document.createElement('script');
    script.src = `https://${INTERSTITIAL_BANNER_NETWORK}/${INTERSTITIAL_BANNER_KEY}/invoke.js?r=${Date.now()}`;
    script.async = true;
    script.dataset.cfasync = 'false';
    host.appendChild(container);
    host.appendChild(script);
    return () => { script.remove(); container.remove(); };
  }, [showAdModal]);

  // Handle Banner Ad logic based on activeTab
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const manageBannerAd = async () => {
        try {
          if (activeTab === 'home') {
            await AdMob.showBanner({
              adId: 'ca-app-pub-7775487062260313/9254448143',
              adSize: BannerAdSize.BANNER,
              position: BannerAdPosition.TOP_CENTER,
              margin: 60, // margin to push it below the top header
              isTesting: true // Enabled test ads so it actually shows up
            });
          } else {
            await AdMob.hideBanner().catch(() => {});
          }
        } catch (e) {
          console.error("Banner ad error", e);
        }
      };
      manageBannerAd();
    }
  }, [activeTab]);

  const handleWatchAd = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        // Show the ad because it's already preloaded by our useEffect
        await AdMob.showRewardVideoAd();
      } catch (e) {
        console.error("Ad show failed", e);
        // Attempt to preload again just in case
        AdMob.prepareRewardVideoAd({ adUnitId: 'ca-app-pub-7775487062260313/6350919371', isTesting: false }).catch(err => console.error(err));
      }
    } else {
      setShowAdModal(true);
      setAdTimeLeft(15);
      setAdCompleted(false);
    }
  };

  const rewardUserForAd = async () => {
    try {
      const res = await fetch(`${API_URL}/api/users/earn/ad`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setCoins(data.balance);
      }
    } catch (err) { console.error(err); }
  };
  


  // Settings & Profile Edit State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  // Guest account options surfaced in the hamburger (settings) menu
  const [guestMenu, setGuestMenu] = useState(null); // 'code' | 'link' | null
  const [guestCopied, setGuestCopied] = useState(false);
  const [guestLinkBusy, setGuestLinkBusy] = useState(false);
  const [guestLinkMsg, setGuestLinkMsg] = useState('');

  const handleCopyGuestCode = () => {
    const code = localStorage.getItem('guestClaimCode') || '';
    if (!code) return;
    try { navigator.clipboard?.writeText(code); } catch (e) {}
    setGuestCopied(true);
    setTimeout(() => setGuestCopied(false), 2000);
  };

  // Promote the current guest account by linking a Google identity. Accepts a raw
  // Google ID token (works for both the web GIS credential and the native plugin).
  const handleGuestGoogleLink = async (idToken) => {
    setGuestLinkBusy(true);
    setGuestLinkMsg('');
    try {
      // Carry the guest token so the server promotes this exact account in place.
      const res = await fetch(`${API_URL}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ token: idToken })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Link failed');
      if (data.isNewUser) { setGuestLinkMsg('Please finish sign-up from the login page.'); return; }
      login(data.user, data.token); // isGuest now false -> guest options disappear
      localStorage.removeItem('guestClaimCode');
      setShowSettingsModal(false);
      setGuestMenu(null);
    } catch (e) {
      setGuestLinkMsg(e.message);
    } finally {
      setGuestLinkBusy(false);
    }
  };

  // Native (Capacitor) guest -> Google link. The web GIS <GoogleLogin> popup is blocked
  // inside the WebView ("access blocked / authorization error"), so use the native
  // GoogleAuth plugin which opens a real Chrome Custom Tab instead.
  const handleNativeGuestGoogleLink = async () => {
    setGuestLinkBusy(true);
    setGuestLinkMsg('');
    try {
      await GoogleAuth.initialize({
        clientId: '440916901093-30lfk61qkml9b9bd6jb00bcot13csvsv.apps.googleusercontent.com',
        scopes: ['profile', 'email'],
        grantOfflineAccess: true,
      });
      const googleUser = await GoogleAuth.signIn();
      const idToken = googleUser.authentication?.idToken;
      if (!idToken) throw new Error('Google sign-in returned no token.');
      await handleGuestGoogleLink(idToken);
    } catch (e) {
      // User cancelling surfaces as an error here; keep it non-alarming.
      setGuestLinkBusy(false);
      setGuestLinkMsg(e?.message && String(e.message).toLowerCase() !== 'cancelled login flow' ? e.message : 'Google link cancelled.');
    }
  };
  const [showMyProfileModal, setShowMyProfileModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileGender, setProfileGender] = useState('male');
  const [profileCountry, setProfileCountry] = useState('Earth');
  const [profileCountryCode, setProfileCountryCode] = useState('UN');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [showInnerSettingsModal, setShowInnerSettingsModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showMoreInfoModal, setShowMoreInfoModal] = useState(false);
  const [showInterstitial, setShowInterstitial] = useState(false);
  const lastInterstitialRef = useRef(0);
  const [isUpdatingPrivacy, setIsUpdatingPrivacy] = useState(false);
  const [showChangeUsernameModal, setShowChangeUsernameModal] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState(null); // null, true, false
  const [checkingUsername, setCheckingUsername] = useState(false);
  const checkUsernameTimeout = useRef(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [editUsernameMode, setEditUsernameMode] = useState(false);
  const [newUsernameInput, setNewUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [pushNotifEnabled, setPushNotifEnabled] = useState(false);
  const pushNotifEnabledRef = useRef(pushNotifEnabled);
  useEffect(() => { pushNotifEnabledRef.current = pushNotifEnabled; }, [pushNotifEnabled]);
  // Native app only: a gentle in-app prompt to (re)request the OS notification
  // permission. Android lets the system dialog appear only once or twice; after that it
  // silently auto-denies, so users who dismissed it early never get a token and push
  // stays dead. This soft prompt re-surfaces the ask (and a settings link) on launch.
  const [showPushNag, setShowPushNag] = useState(false);
  const [notifPopEnabled, setNotifPopEnabled] = useState(() => localStorage.getItem('notifPop') !== 'false');
  const [notifSoundEnabled, setNotifSoundEnabled] = useState(() => localStorage.getItem('notifSound') !== 'false');
  const notifPopEnabledRef = useRef(notifPopEnabled);
  const notifSoundEnabledRef = useRef(notifSoundEnabled);
  useEffect(() => { notifPopEnabledRef.current = notifPopEnabled; localStorage.setItem('notifPop', notifPopEnabled); }, [notifPopEnabled]);
  useEffect(() => { notifSoundEnabledRef.current = notifSoundEnabled; localStorage.setItem('notifSound', notifSoundEnabled); }, [notifSoundEnabled]);

  // Profile & Social State
  const [profileStats, setProfileStats] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notifsCursor, setNotifsCursor] = useState(null);
  const fetchingCursorRef = useRef(null);
  const [notifsHasMore, setNotifsHasMore] = useState(true);
  const [notifsFetching, setNotifsFetching] = useState(false);
  const notifsFetchingRef = useRef(false);
  const [expandedAlerts, setExpandedAlerts] = useState(new Set());
  const [notifTab, setNotifTab] = useState('all'); // 'all' | 'activity' | 'updates'
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [publicProfileData, setPublicProfileData] = useState(null);
  const [connectionsPage, setConnectionsPage] = useState({ title: '', users: [], returnTab: 'profile', userId: null, total: 0 });
  const [connectionsSearch, setConnectionsSearch] = useState('');
  const [connectionsCursor, setConnectionsCursor] = useState(null);
  const [connectionsHasMore, setConnectionsHasMore] = useState(false);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [showAllGlobalStoriesPublic, setShowAllGlobalStoriesPublic] = useState(false);
  const [showAllGlobalStoriesMy, setShowAllGlobalStoriesMy] = useState(false);
  const [profileStoryGroups, setProfileStoryGroups] = useState(null);

  // User Global Stories Pagination State
  const [userGlobalStories, setUserGlobalStories] = useState([]);
  const [userGlobalStoriesPage, setUserGlobalStoriesPage] = useState(1);
  const [userGlobalStoriesLoading, setUserGlobalStoriesLoading] = useState(false);
  const [hasMoreUserGlobalStories, setHasMoreUserGlobalStories] = useState(true);
  const [userGlobalStoriesUserId, setUserGlobalStoriesUserId] = useState(null);
  const [userGlobalStoriesUserInfo, setUserGlobalStoriesUserInfo] = useState(null);

  // Anonymous Matchmaking & Economy State
  const [coins, setCoins] = useState(0);
  const [isSearchingRandom, setIsSearchingRandom] = useState(false);
  const [randomSearchTimer, setRandomSearchTimer] = useState(0);
  const [matchWaiting, setMatchWaiting] = useState(false); // true once the 3→0 countdown ends and we're in the waiting queue (count-up)
  const [matchFailed, setMatchFailed] = useState(false);
  const [matchFoundData, setMatchFoundData] = useState(null);
  const [showMatchCard, setShowMatchCard] = useState(false);
  const [genderFilter, setGenderFilter] = useState('any');
  const [anonymousRoomId, setAnonymousRoomId] = useState(null);
  const [anonymousPartnerId, setAnonymousPartnerId] = useState(null);
  const [anonymousMessages, setAnonymousMessages] = useState([]);
  const [isAnonymousChatActive, setIsAnonymousChatActive] = useState(false);
  const [anonymousPartnerAvatar, setAnonymousPartnerAvatar] = useState('');
  const [anonymousPartnerCountry, setAnonymousPartnerCountry] = useState('');
  const [anonymousPartnerCountryCode, setAnonymousPartnerCountryCode] = useState('UN');
  const [anonymousPartnerFact, setAnonymousPartnerFact] = useState('');
  const [anonymousPartnerName, setAnonymousPartnerName] = useState('Stranger');
  const [isAiCompanion, setIsAiCompanion] = useState(false);
  const [anonymousPartnerTyping, setAnonymousPartnerTyping] = useState(false);
  const typingTimeoutRef = useRef(null);

  // Chat state
  const [recentChats, setRecentChats] = useState([]);
  const [chatsError, setChatsError] = useState(null);
  const [showChatSettingsMenu, setShowChatSettingsMenu] = useState(false);
  const [showThemesModal, setShowThemesModal] = useState(false);
  const [themePreview, setThemePreview] = useState(null);
  const [blockedIds, setBlockedIds] = useState(() => new Set());
  const [confirmDialog, setConfirmDialog] = useState(null); // { title, message, confirmText, danger, action }
  // Blocked Users list page (profile > settings > Blocked Users)
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [blockedUsersList, setBlockedUsersList] = useState([]);
  const [isFetchingBlockedList, setIsFetchingBlockedList] = useState(false);
  const [pendingUnblockIds, setPendingUnblockIds] = useState(() => new Set()); // removed from the list only on leaving the page
  
  // Stories State
  const [groupedStories, setGroupedStories] = useState([]);
  const [everyoneStories, seteveryoneStories] = useState([]);
  const [everyoneStoryFilter, setEveryoneStoryFilter] = useState('all');
  // TWELO_GUEST_STORIES_RESET
  useEffect(() => {
    seteveryoneStories([]);
    setEveryoneStoriesCursor(null);
    setHasMoreEveryoneStories(true);
  }, [user?._id, user?.isGuest]);
  const [storyViewerActive, setStoryViewerActive] = useState(false);
  const [currentStoryUserIndex, setCurrentStoryUserIndex] = useState(0);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);

  // ── Story tray: shared ring-state helpers + memoized lookups ──
  // The unseen / close-friend / ring-color logic used to be copy-pasted in three places
  // (story tray, chat list rows, active-chat header) and each chat row did an O(n) findIndex
  // (O(n²) overall). Centralised here so there is one source of truth and lookups are O(1).
  const storyBarRef = useRef(null);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const currentUserIdStr = String(user?._id || user?.id || '');
  const storyIndexById = useMemo(() => {
    const m = new Map();
    groupedStories.forEach((g, i) => m.set(String(g.user._id), i));
    return m;
  }, [groupedStories]);
  const myStoryGroup = useMemo(
    () => groupedStories.find(g => String(g.user._id) === currentUserIdStr) || null,
    [groupedStories, currentUserIdStr]
  );
  // Returns { total, unseenCount, hasUnseen, isCloseFriend, totalViews } or null for no story.
  const analyzeStoryGroup = (group) => {
    if (!group) return null;
    const stories = group.stories || [];
    const total = stories.length;
    const unseen = stories.filter(s => !s.viewedBy || !s.viewedBy.some(v => String(v._id || v) === currentUserIdStr));
    const unseenCount = unseen.length;
    const hasUnseen = unseenCount > 0;
    const isCloseFriend = hasUnseen ? unseen.some(s => s.visibility === 'custom') : stories.some(s => s.visibility === 'custom');
    const totalViews = stories.reduce((n, s) => n + (Array.isArray(s.viewedBy) ? s.viewedBy.length : 0), 0);
    return { total, unseenCount, hasUnseen, isCloseFriend, totalViews };
  };
  // Conic progress ring: the bright arc = how many of this user's stories are still UNSEEN,
  // so a fresh story shows a full brand-blue ring that drains to a faint track as you watch.
  const storyRingBg = (a) => {
    if (!a) return 'transparent';
    const track = 'rgba(255,255,255,0.14)';
    const bright = a.isCloseFriend ? '#7b5cff' : '#00c6ff';
    const deg = a.total ? (a.unseenCount / a.total) * 360 : 0;
    return `conic-gradient(from -90deg, ${bright} ${deg}deg, ${track} ${deg}deg)`;
  };
  const openStoryByUserId = (userId) => {
    const idx = storyIndexById.get(String(userId));
    if (idx == null) return false;
    const group = groupedStories[idx];
    let firstUnseen = group.stories.findIndex(s => !s.viewedBy || !s.viewedBy.some(v => String(v._id || v) === currentUserIdStr));
    if (firstUnseen === -1) firstUnseen = 0;
    setProfileStoryGroups(null);
    setCurrentStoryUserIndex(idx);
    setCurrentStoryIndex(firstUnseen);
    setStoryProgress(0);
    setStoryViewerActive(true);
    return true;
  };
  const scrollStoryBar = (dir) => {
    const el = storyBarRef.current;
    if (el) el.scrollBy({ left: dir * 220, behavior: 'smooth' });
  };
  useEffect(() => {
    if (storyViewerActive && activeTab === 'everyone-stories') {
      setTimeout(() => {
        const container = document.getElementById('story-swiper-container');
        if (container) {
          container.scrollTo({ top: currentStoryUserIndex * container.clientHeight, behavior: 'instant' });
        }
      }, 50); // slight delay to ensure DOM is rendered
    }
  }, [storyViewerActive]); // Only run when viewer opens


  // Story Editor State
  const [storyEditorOpen, setStoryEditorOpen] = useState(false);
  const [storyCameraOpen, setStoryCameraOpen] = useState(false);
  const [showShayariStudio, setShowShayariStudio] = useState(false);

  const [cameraMode, setCameraMode] = useState('story');
  const [showAvatarLibrary, setShowAvatarLibrary] = useState(false);
  const [isProcessingLibraryAvatar, setIsProcessingLibraryAvatar] = useState(false);
  
  const openCamera = (mode) => {
    openStoryCamera('user', mode);
  };

  const [storyCameraStream, setStoryCameraStream] = useState(null);
  const [storyCapturedImage, setStoryCapturedImage] = useState(null);
  const [storyCameraFacingMode, setStoryCameraFacingMode] = useState('user');
  const storyLiveCameraRef = useRef(null);
  const [storyFile, setStoryFile] = useState(null);
  const [storyPreviewUrl, setStoryPreviewUrl] = useState('');
  const [storyCrop, setStoryCrop] = useState({ unit: '%', width: 90, height: 90, x: 5, y: 5 });
  const [isCroppingStory, setIsCroppingStory] = useState(false);
  const [completedStoryCrop, setCompletedStoryCrop] = useState(null);
  const storyImgRef = useRef(null);
  const [storyVisibility, setStoryVisibility] = useState('everyone');
  const [showCloseFriendsModal, setShowCloseFriendsModal] = useState(false);
  const [selectedCloseFriends, setSelectedCloseFriends] = useState([]);
  const [userConnections, setUserConnections] = useState([]);
  const [closeFriendSearch, setCloseFriendSearch] = useState('');
  // Close Friends picker: live-filter the follower list by username.
  const filteredCloseFriendOptions = useMemo(() => {
    const q = closeFriendSearch.trim().toLowerCase();
    if (!q) return userConnections;
    return userConnections.filter(c => (c.username || '').toLowerCase().includes(q));
  }, [closeFriendSearch, userConnections]);
  const [selectedSongUrl, setSelectedSongUrl] = useState('');
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [musicPlayerRef, setMusicPlayerRef] = useState(null);
  
  // Swipe handling state
  const [touchStart, setTouchStart] = useState(null);
  const [touchEnd, setTouchEnd] = useState(null);
  const [touchStartY, setTouchStartY] = useState(null);
  const [touchEndY, setTouchEndY] = useState(null);
  
  // Story Views Modal
  const [showStoryViewsModal, setShowStoryViewsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareFollowers, setShareFollowers] = useState([]);
  const [shareCursor, setShareCursor] = useState(null);
  const [shareHasMore, setShareHasMore] = useState(true);
  const [isFetchingShare, setIsFetchingShare] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareSearchQuery, setShareSearchQuery] = useState('');
  
  const fetchFollowers = async (cursor, searchQuery = '') => {
    if (isFetchingShare) return;
    setIsFetchingShare(true);
    try {
      let url = `${API_URL}/api/users/connections/${user.id || user._id}?type=followers&limit=20`;
      if (cursor) url += `&cursor=${cursor}`;
      if (searchQuery) url += `&search=${encodeURIComponent(searchQuery)}`;
      
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setShareFollowers(prev => cursor ? [...prev, ...(data.users || [])] : (data.users || []));
        setShareHasMore(data.hasMore);
        setShareCursor(data.nextCursor);
      }
    } catch (err) { console.error(err); }
    setIsFetchingShare(false);
  };

  useEffect(() => {
    if (showShareModal) {
      setShareSearchQuery('');
    }
  }, [showShareModal]);

  useEffect(() => {
    if (!showShareModal) return;
    const timeout = setTimeout(() => {
      fetchFollowers(null, shareSearchQuery);
    }, shareSearchQuery ? 400 : 0);
    return () => clearTimeout(timeout);
  }, [shareSearchQuery, showShareModal]);

  const handleShareScroll = (e) => {
    const bottom = e.target.scrollHeight - e.target.scrollTop <= e.target.clientHeight + 50;
    if (bottom && shareHasMore && !isFetchingShare) {
      fetchFollowers(shareCursor, shareSearchQuery);
    }
  };
  
  const handleShareStory = (targetUserId) => {
    if (!socket) return;
    setIsSharing(true);
    const storyId = viewerStories[currentStoryUserIndex].stories[currentStoryIndex]._id;
    const storyLink = `${window.location.origin}/stories/${storyId}`;
    const storyUser = viewerStories[currentStoryUserIndex].user;
    const storyOwnerUsername = storyUser?.username || 'Unknown';
    const storyOwnerAvatar = storyUser?.avatarUrl || '';
    const storyOwnerGender = storyUser?.gender || 'male';
    const tempId = Date.now().toString();
    const msgData = {
      tempId,
      senderId: user.id || user._id,
      receiverId: targetUserId,
      messageText: `Check out this story: ${storyLink}|:::|${storyOwnerUsername}|:::|${storyOwnerAvatar}|:::|${storyOwnerGender}`,
      messageType: 'text',
      fileUrl: null,
      replyTo: null
    };
    socket.emit('send_message', msgData);
    setTimeout(() => {
      setIsSharing(false);
      setShowShareModal(false);
      showToastMsg('Story shared successfully!', 'success');
    }, 500);
  };

  const [storyUploading, setStoryUploading] = useState(false);
  const storyFileInputRef = useRef(null);
  const [activeStoryTimeout, setActiveStoryTimeout] = useState(null);
  const [storyProgress, setStoryProgress] = useState(0);
  const [storyPaused, setStoryPaused] = useState(false);
  const [showCommentsModal, setShowCommentsModal] = useState(false);
  // When set, the CommentsModal auto-scrolls to + highlights this comment and opens
  // its reply box (used when a story-comment notification is tapped).
  const [targetCommentId, setTargetCommentId] = useState(null);
  const [commentInput, setCommentInput] = useState('');
  
  
  
  
  
  const storyPausedRef = useRef(false);
  const storyAudioRef = useRef(null); // Holds the current story background song

  const [isFetchingChats, setIsFetchingChats] = useState(true);
  const [chatsCursor, setChatsCursor] = useState(null);
  const [chatsHasMore, setChatsHasMore] = useState(true);
  const [activeChatUser, setActiveChatUser] = useState(null);
  const [inRoomChat, setInRoomChat] = useState(false);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [typingUsers, setTypingUsers] = useState({});
  const chatTypingTimeoutRef = useRef(null);
  // Receiver-side auto-expiry: typing is ephemeral, so if a typing:false event never
  // arrives (sender closed the chat / backgrounded the app mid-typing) the "typing..."
  // indicator must still clear on its own instead of sticking until a page refresh.
  const typingExpireTimersRef = useRef({});
  const [showNudityWarning, setShowNudityWarning] = useState(false);
  const [previewSafety, setPreviewSafety] = useState('safe');
  const [storyPreviewSafety, setStoryPreviewSafety] = useState('safe');
  const [previewType, setPreviewType] = useState('image');
  const preparedChatUploadRef = useRef({ key: null, file: null });
  const moderationCacheRef = useRef(new Map());
  const [onlineUsers, setOnlineUsers] = useState([]);

  // The visible "people online" number is rendered by <OnlineCounterLabel> (its own
  // memoized component) so the 2.5s aliveness tick doesn't re-render this whole tree.
  // Only the real in-room count — a rare socket event — is held here and passed down.
  const [inRoomCount, setInRoomCount] = useState(0);
  // O(1) membership lookups (industry-standard pattern): replace O(n) Array.includes()
  // scans in list-render hot paths (search rows, chat list, profiles). Set.has() is
  // exactly equivalent to includes() for primitive ids, so results are unchanged — only faster.
  const onlineUsersSet = useMemo(() => new Set(onlineUsers), [onlineUsers]);
  const followingSet = useMemo(() => new Set(profileStats?.following || []), [profileStats]);
  const [unreadMessages, setUnreadMessages] = useState({});

  // Report States
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Spam');
  const [reportTarget, setReportTarget] = useState(null); // { id, username, isAnonymous }
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);

  // Calling States
  const [callActive, setCallActive] = useState(false);
  const [calling, setCalling] = useState(false);
  const [receivingCall, setReceivingCall] = useState(false);
  const [callAccepted, setCallAccepted] = useState(false);
  const [isVideoCall, setIsVideoCall] = useState(true);
  const [swapVideo, setSwapVideo] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [currentFacingMode, setCurrentFacingMode] = useState('user');
  
  const [globeStatus, setGlobeStatus] = useState({ isEnabled: true, customMessage: 'Globe is currently offline.', enableAt: null });
  const [showGlobeOfflineModal, setShowGlobeOfflineModal] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: 'info' });
  const [globeOfflineTimerDisplay, setGlobeOfflineTimerDisplay] = useState('');

  const showToastMsg = (message, type = 'info') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast(prev => ({ ...prev, show: false }));
    }, 3000);
  };

  const [msgToast, setMsgToast] = useState({ show: false, sender: null, messageText: '', senderId: null });
  const showMsgToast = (sender, messageText, senderId) => {
    setMsgToast({ show: true, sender, messageText, senderId });
    setTimeout(() => {
      setMsgToast(prev => ({ ...prev, show: false }));
    }, 4000);
  };

  // Call Details
  const [callerId, setCallerId] = useState('');
  const [callerName, setCallerName] = useState('');
  const [callerAvatar, setCallerAvatar] = useState(null);
  const [callerSocketId, setCallerSocketId] = useState(null);
  const [callerSignal, setCallerSignal] = useState(null);
  const isCallAcceptedRef = useRef(false);

  // Refs for media
  const myVideoRef = useRef(null);
  const storyVideoRef = useRef(null);
  const lastScrollTime = useRef(0);
  const touchStartYRef = useRef(0);
  const touchStartXRef = useRef(0);

  const handleNextUser = () => {
    if (currentStoryUserIndex < viewerStories.length - 1) {
      lastScrollTime.current = Date.now();
      const nextIndex = currentStoryUserIndex + 1;
      setCurrentStoryUserIndex(nextIndex);
      setCurrentStoryIndex(0);
      setStoryProgress(0);
      const container = document.getElementById('story-swiper-container');
      if (container) {
        container.scrollTo({ top: nextIndex * container.clientHeight, behavior: 'smooth' });
      }
    } else {
      setStoryViewerActive(false);
    }
  };

  const handlePrevUser = () => {
    if (currentStoryUserIndex > 0) {
      lastScrollTime.current = Date.now();
      const prevIndex = currentStoryUserIndex - 1;
      const prevGroup = viewerStories[prevIndex];
      // Landing on the previous user's LAST story makes backward navigation feel continuous.
      const lastIndex = prevGroup && prevGroup.stories ? Math.max(0, prevGroup.stories.length - 1) : 0;
      setCurrentStoryUserIndex(prevIndex);
      setCurrentStoryIndex(lastIndex);
      setStoryProgress(0);
      const container = document.getElementById('story-swiper-container');
      if (container) {
        container.scrollTo({ top: prevIndex * container.clientHeight, behavior: 'smooth' });
      }
    } else {
      setStoryViewerActive(false);
    }
  };

  const userVideoRef = useRef(null);
  const connectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const callTimeoutRef = useRef(null);
  const [remoteStreamState, setRemoteStreamState] = useState(null);
  const ringtoneOutRef = useRef(null);
  const ringtoneInRef = useRef(null);
  const callerCandidatesRef = useRef([]);
  const messagesEndRef = useRef(null);
  const chatMessagesRef = useRef(null);        // the scrollable messages container (normal chat)
  const [showScrollToLatest, setShowScrollToLatest] = useState(false); // "jump to latest" button visibility
  const chatAtBottomRef = useRef(true);        // is the normal chat currently scrolled to the bottom?
  const [newMsgsWhileUp, setNewMsgsWhileUp] = useState(0); // incoming messages that arrived while scrolled up
  const globeEl = useRef(null);

  // Swipe to reply state
  const [replyingTo, setReplyingTo] = useState(null);
  const swipeStartX = useRef(null);
  const swipeCurrentX = useRef(null);
  const [swipeMsgId, setSwipeMsgId] = useState(null);
  // Double-tap detection for touch devices (onDoubleClick is unreliable there).
  const lastTapRef = useRef({ time: 0, msgId: null });
  const [selectedMsgId, setSelectedMsgId] = useState(null);
  
  const isCallerRef = useRef(false);
  const callStartTimeRef = useRef(null);
  const activeCallTargetRef = useRef(null);
  const endCallQuietlyRef = useRef(null); // Ref to always get fresh endCall function in socket handlers
  // Refs for Socket optimization
  const activeChatUserRef = useRef(activeChatUser);
  const activeTabRef = useRef(activeTab);
  // Race guards for rapid chat switching: `messages` is a single shared array, so a slow
  // fetchMessages response for a chat you already left must NOT overwrite the current thread
  // (otherwise you reply into the wrong conversation). seq = last started request; lastChatFetchId = thread on screen.
  const chatFetchSeqRef = useRef(0);
  const lastChatFetchIdRef = useRef(null);
  // Debounce timer for recent-chats refresh: coalesces the per-message fetches that used
  // to fire on every send/receive into at most one request per burst.
  const recentChatsTimerRef = useRef(null);
  const searchQueryRef = useRef(searchQuery);
  const searchHistoryCacheRefSync = searchHistoryCacheRef;
  const publicProfileDataRef = useRef(publicProfileData);

  useEffect(() => {
    activeChatUserRef.current = activeChatUser;
    activeTabRef.current = activeTab;
    searchQueryRef.current = searchQuery;
    searchHistoryCacheRefSync.current = searchHistoryCache;
    publicProfileDataRef.current = publicProfileData;
  }, [activeChatUser, activeTab, searchQuery, publicProfileData, searchHistoryCache]);


  // Media & Context Menu State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef(null);
  const isRecordingCancelledRef = useRef(false);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);

  const [selectedImage, setSelectedImage] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showGalleryPermissionPopup, setShowGalleryPermissionPopup] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  
  const [previewImage, setPreviewImage] = useState(null);
  const [avatarLightbox, setAvatarLightbox] = useState(null);
  const [isViewOnce, setIsViewOnce] = useState(false);

  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, msgId: null, isSender: false });
  const pressTimerRef = useRef(null);

  const [isVideoOff, setIsVideoOff] = useState(false);
  const [fullScreenMedia, setFullScreenMedia] = useState(null);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteUsernameInput, setDeleteUsernameInput] = useState('');
  const [deleteError, setDeleteError] = useState('');



  // Check push notification status on mount
  useEffect(() => {
    const checkPushStatus = async () => {
      try {
        // Native (Capacitor) app: web-push service workers don't exist here — push is
        // delivered through FCM. Reflect the OS permission + the user's stored choice.
        if (isNativeApp()) {
          const perm = await getNativePushStatus();
          let pref = null;
          try { pref = localStorage.getItem('twelo_native_push'); } catch (e) {}
          const granted = perm === 'granted';
          setPushNotifEnabled(granted && pref !== 'false');
          // Decide whether to (re)show the soft prompt. Skip when: already granted, the
          // user explicitly toggled push off in-app, or we nagged within the last 3 days.
          try {
            if (!granted && pref !== 'false') {
              const lastNag = parseInt(localStorage.getItem('twelo_push_nag_at') || '0', 10);
              const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
              if (!lastNag || (Date.now() - lastNag) > THREE_DAYS) setShowPushNag(true);
            } else {
              setShowPushNag(false);
            }
          } catch (e) {}
          return;
        }
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const registration = await navigator.serviceWorker.ready;
          const subscription = await registration.pushManager.getSubscription();
          // "Default on": if the browser already has permission but this device was never
          // subscribed (or the subscription was cleared), subscribe silently so web push
          // works without the user hunting for the toggle.
          if (!subscription && Notification.permission === 'granted' && token) {
            const r = await subscribeWebPush(API_URL, token);
            if (r === 'subscribed') { setPushNotifEnabled(true); }
            return;
          }
          const enabled = !!subscription && Notification.permission === 'granted';
          setPushNotifEnabled(enabled);
          // Permission never asked yet ('prompt'): the silent auto-subscribe above can
          // only work once permission exists, so surface the same soft-prompt the native
          // app shows. Rate-limited to once per 3 days per device.
          if (Notification.permission === 'prompt' && token) {
            try {
              const lastNag = parseInt(localStorage.getItem('twelo_push_nag_at') || '0', 10);
              const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
              if (!lastNag || (Date.now() - lastNag) > THREE_DAYS) setShowPushNag(true);
            } catch (e) {}
          }
          // Re-sync the live subscription on every app open. Browsers rotate/expire push
          // endpoints over time and a redeploy can prune stale ones server-side; without
          // this the server keeps a dead endpoint and offline message pushes stop working.
          if (enabled && token) {
            fetch(`${API_URL}/api/users/subscribe`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify(subscription.toJSON())
            }).catch(() => {});
          }
          // Clear any lingering push notifications since user is now on the site
          if (registration.active) {
            registration.active.postMessage({ type: 'CLEAR_NOTIFICATIONS' });
          }
        }
      } catch (e) { console.log('Push check error:', e); }
    };
    checkPushStatus();
    // The OS permission prompt (and the app's own initNativePush registration) can
    // resolve AFTER this mount effect runs, so re-check shortly after launch to keep
    // the toggle in sync with the real permission state.
    const t1 = setTimeout(checkPushStatus, 1500);
    const t2 = setTimeout(checkPushStatus, 4000);

    // When user returns to the tab / app, re-sync the toggle and clear push notifications.
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      checkPushStatus();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then(reg => {
          if (reg.active) reg.active.postMessage({ type: 'CLEAR_NOTIFICATIONS' });
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearTimeout(t1); clearTimeout(t2);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [token]);

  const handleToggleNotifications = async () => {
    // Native (Capacitor) app: notifications come through FCM, NOT the web-push service
    // worker (which is unavailable in the WebView and was throwing "Error toggling
    // notifications"). Use the OS permission + FCM registration path instead.
    if (isNativeApp()) {
      if (pushNotifEnabled) {
        setPushNotifEnabled(false);
        await disableNativePush(API_URL, token);
        showToastMsg('Push notifications disabled', 'info');
      } else {
        setPushNotifEnabled(true);
        const result = await enableNativePush(API_URL, token);
        if (result === 'granted') {
          showToastMsg('Push notifications enabled!', 'info');
        } else {
          setPushNotifEnabled(false);
          showToastMsg('Notifications are blocked. Allow them in your phone settings.', 'error');
        }
      }
      return;
    }
    if (pushNotifEnabled) {
      // Turn OFF immediately
      setPushNotifEnabled(false);
      // Async cleanup in background
      try {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const registration = await navigator.serviceWorker.ready;
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) await subscription.unsubscribe();
        }
      } catch (e) { console.log('Unsubscribe error:', e); }
      showToastMsg('Push notifications disabled', 'info');
    } else {
      // Turn ON immediately (optimistic), then verify
      setPushNotifEnabled(true);
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted' && 'serviceWorker' in navigator && 'PushManager' in window) {
          const registration = await navigator.serviceWorker.ready;
          let subscription = await registration.pushManager.getSubscription();
          if (!subscription) {
            const convertedVapidKey = urlBase64ToUint8Array(await getVapidPublicKey(API_URL));
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: convertedVapidKey
            });
          }
          const res = await fetch(`${API_URL}/api/users/subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(subscription)
          });
          if (!res.ok) {
            setPushNotifEnabled(false);
            showToastMsg('Failed to enable notifications.', 'error');
          } else {
            showToastMsg('Push notifications enabled!', 'info');
          }
        } else if (permission === 'denied') {
          setPushNotifEnabled(false);
          showToastMsg('Notifications blocked by browser. Allow in browser settings.', 'error');
        } else {
          setPushNotifEnabled(false);
        }
      } catch (err) {
        setPushNotifEnabled(false);
        console.error('Push toggle error:', err);
        showToastMsg('Error toggling notifications.', 'error');
      }
    }
  };

  // Soft-prompt "Allow" button. Native: requests the OS permission; if Android has
  // already permanently denied it, falls back to opening app settings. Web/PWA: runs
  // the browser permission prompt + subscribes the service worker for web push.
  const handlePushNagAllow = async () => {
    try { localStorage.setItem('twelo_push_nag_at', String(Date.now())); } catch (e) {}
    if (!isNativeApp()) {
      const r = await subscribeWebPush(API_URL, token);
      setShowPushNag(false);
      if (r === 'subscribed') {
        setPushNotifEnabled(true);
        showToastMsg('Notifications enabled — you\'ll now get message & activity alerts.', 'success');
      } else if (r === 'denied') {
        showToastMsg('Notifications are blocked. Allow them from the browser site settings.', 'error');
      } else {
        showToastMsg('Could not enable notifications in this browser.', 'error');
      }
      return;
    }
    const result = await enableNativePush(API_URL, token);
    if (result === 'granted') {
      setPushNotifEnabled(true);
      setShowPushNag(false);
      showToastMsg('Notifications enabled — you\'ll now get message & activity alerts.', 'success');
      return;
    }
    // Not granted: permission is blocked at the OS level, so route to Settings.
    await openNativeAppSettings();
    showToastMsg('Enable notifications in Settings, then reopen Twelo.', 'info');
    setShowPushNag(false);
  };

  const handlePushNagDismiss = () => {
    try { localStorage.setItem('twelo_push_nag_at', String(Date.now())); } catch (e) {}
    setShowPushNag(false);
  };

  const handleUsernameChange = (e) => {
    if (checkUsernameTimeout.current) clearTimeout(checkUsernameTimeout.current);
    const val = e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '');
    setNewUsernameInput(val);
    setUsernameAvailable(null);
    setUsernameError('');
    
    if (val.length < 3) {
      if (val.length > 0) setUsernameError('Username must be at least 3 characters');
      return;
    }
    if (val === user.username) {
      setUsernameAvailable(null);
      return;
    }
    
    if (user.pastUsernames && user.pastUsernames.includes(val)) {
      setUsernameAvailable(false);
      setUsernameError('This username already taken please choose another');
      setCheckingUsername(false);
      return;
    }
    
    setCheckingUsername(true);
    
    checkUsernameTimeout.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/api/users/check-username?username=${val}`, {
          headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const data = await res.json();
        if (data.available === false) {
          setUsernameAvailable(false);
          setUsernameError('This username already exists please choose another');
        } else if (data.available === true) {
          setUsernameAvailable(true);
          setUsernameError('');
        }
      } catch (err) {
        console.error(err);
      } finally {
        setCheckingUsername(false);
      }
    }, 500);
  };

  const handleUpdateUsername = async () => {
    setUsernameError('');
    if (newUsernameInput.trim().length < 3) {
      setUsernameError('Username must be at least 3 characters long');
      return;
    }
    try {
      const response = await fetch(`${API_URL}/api/users/change_username`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ newUsername: newUsernameInput })
      });
      const data = await response.json();
      if (!response.ok) {
        setUsernameError(data.message);
        } else {
          localStorage.setItem('token', data.token);
          const savedUser = JSON.parse(localStorage.getItem('user'));
          if (savedUser) {
            savedUser.username = data.username;
            if (data.pastUsernames) {
              savedUser.pastUsernames = data.pastUsernames;
            }
            localStorage.setItem('user', JSON.stringify(savedUser));
            login(savedUser, data.token);
          }
          setEditUsernameMode(false);
        }
    } catch (err) {
      setUsernameError('An error occurred');
    }
  };

  const handleSaveProfile = async () => {

    setIsSavingProfile(true);
    try {
      const response = await fetch(`${API_URL}/api/users/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          bio: profileBio,
          gender: profileGender,
          country: profileCountry,
          countryCode: profileCountryCode
        })
      });
      const data = await response.json();
      if (response.ok) {
        const savedUser = JSON.parse(localStorage.getItem('user'));
        if (savedUser) {
          savedUser.name = data.name;
          savedUser.bio = data.bio;
          savedUser.gender = data.gender;
          savedUser.country = data.country;
          savedUser.countryCode = data.countryCode;
          localStorage.setItem('user', JSON.stringify(savedUser));
          login(savedUser, token);
          setProfileStats(prev => ({
            ...prev,
            bio: data.bio,
            gender: data.gender,
            country: data.country,
            countryCode: data.countryCode
          }));
        }
        setShowMyProfileModal(false);
      } else {
        alert(data.message || 'Error updating profile');
      }
    } catch (err) {
      alert('An error occurred while saving profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  
  const handleAvatarSelect = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setAvatarImageSrc(reader.result);
        setAvatarCropperOpen(true);
        if (typeof closeStoryCamera === 'function') {
           closeStoryCamera();
        }
      });
      reader.readAsDataURL(e.target.files[0]);
    }
  };

  const handleAvatarUpload = async () => {
    if (!avatarCompletedCrop || !avatarImgRef.current) return;
    setIsUploadingAvatar(true);

    try {
      const image = avatarImgRef.current;
      const canvas = document.createElement('canvas');
      const scaleX = image.naturalWidth / image.width;
      const scaleY = image.naturalHeight / image.height;
      canvas.width = avatarCompletedCrop.width;
      canvas.height = avatarCompletedCrop.height;
      const ctx = canvas.getContext('2d');

      ctx.drawImage(
        image,
        avatarCompletedCrop.x * scaleX,
        avatarCompletedCrop.y * scaleY,
        avatarCompletedCrop.width * scaleX,
        avatarCompletedCrop.height * scaleY,
        0,
        0,
        avatarCompletedCrop.width,
        avatarCompletedCrop.height
      );

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
      const formData = new FormData();
      formData.append('file', blob, 'avatar.jpg');

      const uploadRes = await fetch(`${API_URL}/api/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const uploadData = await uploadRes.json();

      if (!uploadRes.ok) throw new Error(uploadData.message || 'Upload failed');

      const updateRes = await fetch(`${API_URL}/api/users/update_avatar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ avatarUrl: uploadData.url })
      });
      const updateData = await updateRes.json();

      if (!updateRes.ok) throw new Error(updateData.message || 'Update failed');

      login({ ...user, avatarUrl: uploadData.url }, token);
      setAvatarCropperOpen(false);
      setAvatarImageSrc(null);
    } catch (err) {
      console.error(err);
      alert('Failed to update avatar.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError('');
    if (deleteUsernameInput !== user.username) {
      setDeleteError('Username does not match.');
      return;
    }
    try {
      const response = await fetch(`${API_URL}/api/users/delete_account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username: deleteUsernameInput }),
      });
      const data = await response.json();
      if (response.ok) {
        alert("Account permanently deleted.");
        logout();
      } else {
        setDeleteError(data.message || 'Error deleting account');
      }
    } catch (err) {
      setDeleteError('Network error');
    }
  };

  const fetchProfile = async () => {
    try {
      const res = await fetch(`${API_URL}/api/users/profile`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setProfileStats(data);
        setCoins(data.coins || 0);
        // Cache profile for instant load next visit
        localStorage.setItem('twelo_profile_cache', JSON.stringify(data));
        if (data.chatThemes) {
          login({ ...user, chatThemes: data.chatThemes }, token);
        }
      }
    } catch (e) { console.error(e); }
  };

  const fetchUserGlobalStories = async (userId, page = 1, append = false) => {
    if (!userId) return;
    setUserGlobalStoriesLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/users/${userId}/global_stories?page=${page}&limit=12`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        if (append) {
          setUserGlobalStories(prev => [...prev, ...data.stories]);
        } else {
          setUserGlobalStories(data.stories);
        }
        setUserGlobalStoriesPage(data.page);
        setHasMoreUserGlobalStories(data.page < data.pages);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUserGlobalStoriesLoading(false);
    }
  };

  const userGlobalStoriesObserverRef = useRef(null);
  const loadMoreUserGlobalStoriesRef = useCallback((node) => {
    if (userGlobalStoriesObserverRef.current) userGlobalStoriesObserverRef.current.disconnect();
    if (node) {
      userGlobalStoriesObserverRef.current = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && hasMoreUserGlobalStories && !userGlobalStoriesLoading) {
          fetchUserGlobalStories(userGlobalStoriesUserId, userGlobalStoriesPage + 1, true);
        }
      });
      userGlobalStoriesObserverRef.current.observe(node);
    }
  }, [hasMoreUserGlobalStories, userGlobalStoriesLoading, userGlobalStoriesUserId, userGlobalStoriesPage]);

  const fetchConnections = async () => {
    try {
      const res = await fetch(`${API_URL}/api/users/connections`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setUserConnections(data);
      }
    } catch (e) {
      console.error('Failed to fetch connections', e);
    }
  };

  const fetchNotifications = async (cursorParam = null) => {
    try {
      if (notifsFetchingRef.current) return;
      if (cursorParam && fetchingCursorRef.current === cursorParam) return; // Prevent duplicate requests for the same cursor
      
      notifsFetchingRef.current = true;
      if (cursorParam) fetchingCursorRef.current = cursorParam;
      
      setNotifsFetching(true);
      const url = new URL(`${API_URL}/api/users/notifications`);
      url.searchParams.append('limit', '50');
      if (cursorParam) url.searchParams.append('cursor', cursorParam);

      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        if (!cursorParam) {
          setNotifications(data.notifications || []);
        } else {
          setNotifications(prev => [...prev, ...(data.notifications || [])]);
        }
        setNotifsCursor(data.nextCursor);
        setNotifsHasMore(data.hasMore);
        // Read the CURRENT tab via ref (not the captured closure) so the badge
        // reliably lights up on real-time new_notification / socket reconnect even
        // when this function instance was created on an older render.
        if (activeTabRef.current !== 'notifications') {
          setUnreadNotifsCount(data.totalUnread || 0);
        }
      }
    } catch (e) { 
      console.error(e); 
      if (cursorParam) fetchingCursorRef.current = null; // Reset on failure so it can be retried
    } finally {
      // Small timeout to allow React to render the new items and increase scrollHeight
      // before unlocking the fetcher.
      setTimeout(() => {
        notifsFetchingRef.current = false;
        setNotifsFetching(false);
      }, 500);
    }
  };

  const handleNotifsScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    // Buffer of 200px to trigger fetch before reaching the absolute bottom
    if (scrollHeight - scrollTop - clientHeight < 200 && notifsHasMore && !notifsFetchingRef.current && notifsCursor) {
      fetchNotifications(notifsCursor);
    }
  };

  useEffect(() => {
    if (token) {
      // --- PERFORMANCE OPTIMIZATION ---
      // Step 1: Instantly show cached chats from localStorage (zero-delay)
      const cachedChats = localStorage.getItem('twelo_chats_cache');
      if (cachedChats) {
        try {
          const parsed = JSON.parse(cachedChats);
          setRecentChats(parsed.chats || []);
          const unreads = {};
          (parsed.chats || []).forEach(chat => { unreads[chat._id] = chat.unreadCount || 0; });
          setUnreadMessages(unreads);
        } catch(e) { /* ignore stale cache */ }
      }
      const cachedProfile = localStorage.getItem('twelo_profile_cache');
      if (cachedProfile) {
        try {
          const parsed = JSON.parse(cachedProfile);
          setProfileStats(parsed);
          setCoins(parsed.coins || 0);
        } catch(e) { /* ignore */ }
      }

      // Step 2: Fetch critical data (chats + profile) immediately in parallel
      Promise.all([fetchRecentChats(), fetchProfile()]).then(() => {
        // Step 3: After critical data loaded, fetch secondary data
        fetchConnections();
        fetchNotifications();
      });

      // Step 4: Defer non-critical stories load slightly so UI renders first
      setTimeout(() => {
        fetchStories();
        fetcheveryoneStories();
      }, 300);
    }
  }, [token]);

  const fetchStories = async () => {
    try {
      const res = await fetch(`${API_URL}/api/stories`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setGroupedStories(data);
      } else {
        const errData = await res.json();
        showToastMsg(`Failed to load stories: ${errData.message}`, 'error');
      }
    } catch (err) {
      console.error('Failed to fetch stories', err);
      showToastMsg('Network error loading stories', 'error');
    } finally {
      setStoriesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'everyone-stories' && token) {
      setEveryoneStoriesCursor(null);
      setHasMoreEveryoneStories(true);
      fetcheveryoneStories(true);
    }
  }, [activeTab, token]);

  const fetcheveryoneStories = async (reset = false) => {
    if (isLoadingEveryoneStories) return;
    setIsLoadingEveryoneStories(true);
    try {
      const currentCursor = reset ? null : everyoneStoriesCursor;
      const url = new URL(`${API_URL}/api/stories/everyone`);
      if (currentCursor) url.searchParams.append('cursor', currentCursor);
      if (reset) url.searchParams.set('_t', String(Date.now()));

      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.ok) {
        const { data, nextCursor, hasMore } = await res.json();
        
        const adGroup = {
          userId: 'ad-mock-id',
          username: 'Ads',
          avatarUrl: 'https://cdn-icons-png.flaticon.com/512/1973/1973809.png',
          user: { _id: 'ad-mock-id', username: 'Ads', avatarUrl: 'https://cdn-icons-png.flaticon.com/512/1973/1973809.png' },
          stories: [{
            _id: 'ad-story-id',
            mediaUrl: 'https://images.unsplash.com/photo-1557683316-973673baf926?w=400&h=700&fit=crop',
            mediaType: 'adsterra',
            createdAt: new Date().toISOString(),
            isAd: true,
            user: { _id: 'ad-mock-id', username: 'Ads', avatarUrl: 'https://cdn-icons-png.flaticon.com/512/1973/1973809.png' }
          }]
        };

        const injectAd = (arr) => {
          let newData = [...arr];
          if (newData.length >= 2) {
             const insertPositions = [2, 3, 9];
             const possiblePositions = insertPositions.filter(pos => pos <= newData.length);
             const targetPos = possiblePositions.length > 0 
                ? possiblePositions[Math.floor(Math.random() * possiblePositions.length)] 
                : newData.length;
             newData.splice(targetPos, 0, adGroup);
          } else {
             newData.push(adGroup);
          }
          return newData;
        };

        if (reset) {
          seteveryoneStories(injectAd(data));
        } else {
          seteveryoneStories(prev => {
            if (!prev.length) return injectAd(data);
            if (!data.length) return prev;
            
            // Filter out any stories we already have to prevent duplication bugs
            const existingStoryIds = new Set();
            prev.forEach(group => group.stories.forEach(s => existingStoryIds.add(s._id)));
            
            const filteredData = data.map(group => ({
              ...group,
              stories: group.stories.filter(s => !existingStoryIds.has(s._id))
            })).filter(group => group.stories.length > 0);

            if (!filteredData.length) return prev;

            const newStories = [...prev];
            const lastGroup = newStories[newStories.length - 1];
            const firstNewGroup = filteredData[0];

            if (lastGroup.userId === firstNewGroup.userId) {
              const timeDiff = Math.abs(lastGroup.latestStoryTime - firstNewGroup.latestStoryTime);
              if (timeDiff <= 24 * 60 * 60 * 1000) {
                lastGroup.stories = [...lastGroup.stories, ...firstNewGroup.stories];
                lastGroup.latestStoryTime = Math.max(lastGroup.latestStoryTime, firstNewGroup.latestStoryTime);
                newStories[newStories.length - 1] = { ...lastGroup };
                return [...newStories, ...filteredData.slice(1)];
              }
            }
            return [...newStories, ...filteredData];
          });
        }
        
        setEveryoneStoriesCursor(nextCursor);
        setHasMoreEveryoneStories(hasMore);
      } else {
        const errData = await res.json();
        showToastMsg(`Failed to load everyone stories: ${errData.message}`, 'error');
      }
    } catch (err) {
      console.error('Failed to fetch everyone stories', err);
      showToastMsg('Network error loading everyone stories', 'error');
    } finally {
      setIsLoadingEveryoneStories(false);
    }
  };

  useEffect(() => {
    const viewerStories = profileStoryGroups ? profileStoryGroups : (activeTab === 'everyone-stories' ? everyoneStories : groupedStories);
    if (storyViewerActive && viewerStories[currentStoryUserIndex]) {
      const currentStory = viewerStories[currentStoryUserIndex].stories[currentStoryIndex];
      const myId = user?._id || user?.id;
      const isOwner = viewerStories[currentStoryUserIndex].user._id === myId;
      if (currentStory && myId && !isOwner && (!currentStory.viewedBy || !currentStory.viewedBy.some(v => (v._id || v) === myId))) {
        // Optimistically update local state
        if (profileStoryGroups) {
          setProfileStoryGroups(prev => {
            const newGroups = [...prev];
            if (newGroups[currentStoryUserIndex] && newGroups[currentStoryUserIndex].stories[currentStoryIndex]) {
              if (!newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy) {
                newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy = [];
              }
              newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy.push({_id: myId, username: user.username, avatarUrl: user.avatarUrl });
            }
            return newGroups;
          });
        } else {
          const updateStories = prev => {
            const newGroups = [...prev];
            if (newGroups[currentStoryUserIndex] && newGroups[currentStoryUserIndex].stories[currentStoryIndex]) {
               if (!newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy) {
                  newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy = [];
               }
               newGroups[currentStoryUserIndex].stories[currentStoryIndex].viewedBy.push({_id: myId, username: user.username, avatarUrl: user.avatarUrl });
            }
            return newGroups;
          };
          if (activeTab === 'everyone-stories') {
            seteveryoneStories(updateStories);
          } else {
            setGroupedStories(updateStories);
          }
        }
        
        // Skip backend view tracking for ad/mock stories
        if (currentStory.isAd || !/^[a-fd]{24}$/i.test(String(currentStory._id || ''))) {
          return;
        }

        // Fire API call
        fetch(`${API_URL}/api/stories/${currentStory._id}/view`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        }).catch(e => console.error("Error marking story viewed", e));
      }
    }
  }, [storyViewerActive, currentStoryUserIndex, currentStoryIndex, groupedStories, everyoneStories, activeTab, user, token, profileStoryGroups]);

  // ---- Passive device fingerprint (sent once per app open; nothing is asked from the
  // user — only what the browser/WebView exposes for free). Stored server-side in the
  // user doc (deviceInfo + deviceHistory) for abuse defence / legal evidence.
  const sendDeviceData = async () => {
    try {
      let deviceId = localStorage.getItem('twelo_device_id');
      if (!deviceId) {
        deviceId = 'tw-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem('twelo_device_id', deviceId);
      }
      const ua = navigator.userAgent || '';
      const data = {
        deviceId,
        platform: Capacitor.isNativePlatform() ? 'android-app' : 'web',
        ua: ua.slice(0, 300),
        language: navigator.language || null,
        locale: Intl.DateTimeFormat().resolvedOptions().locale || null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
        screen: window.screen ? `${window.screen.width}x${window.screen.height}` : null,
        dpr: window.devicePixelRatio || null,
        cores: navigator.hardwareConcurrency || null,
        memoryGB: navigator.deviceMemory || null,
        networkType: navigator.connection?.effectiveType || null,
        os: null, model: null, brand: null, browser: null, app: null, appVersion: null,
      };
      const android = ua.match(/Android\s+([\d.]+);\s*([^;)]+)?[^)]*\)/);
      if (android) {
        data.os = 'Android ' + android[1];
        data.model = (android[2] || '').trim() || null;
      } else if (/iPhone|iPad/.test(ua)) { data.os = 'iOS'; data.model = /iPhone/.test(ua) ? 'iPhone' : 'iPad'; }
      else if (/Windows NT/.test(ua)) data.os = 'Windows';
      else if (/Mac OS X/.test(ua)) data.os = 'macOS';
      else if (/Linux/.test(ua)) data.os = 'Linux';
      const brandMatch = ua.match(/\b(Samsung|Xiaomi|Redmi|POCO|Realme|Infinix|Tecno|Nokia|OnePlus|Google|Pixel|Vivo|Oppo|Motorola|ASUS|Lenovo|HUAWEI)\b/i);
      if (brandMatch) data.brand = brandMatch[1];
      if (/Chrome\//.test(ua)) data.browser = 'Chrome/WebView';
      else if (/Firefox\//.test(ua)) data.browser = 'Firefox';
      else if (/Safari\//.test(ua)) data.browser = 'Safari';
      if (Capacitor.isNativePlatform()) {
        try {
          const appInfo = await App.getInfo();
          data.app = appInfo.name;
          data.appVersion = appInfo.version;
        } catch (e) {}
      }
      await fetch(`${API_URL}/api/users/device_data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(data),
      }).catch(() => {});
    } catch (e) { /* telemetry must never break the app */ }
  };
  React.useEffect(() => { sendDeviceData(); }, []); // once per app open

  const handleStoryLike = async (storyId, userIndex, storyIndex) => {
    const myId = user?._id || user?.id;
    if (!myId) return;

    // Optimistic update
    const updateStories = prev => {
      const newGroups = [...prev];
      if (newGroups[userIndex] && newGroups[userIndex].stories[storyIndex]) {
        const story = newGroups[userIndex].stories[storyIndex];
        const likedBy = story.likedBy || [];
        const isLiked = likedBy.some(u => (u._id || u) === myId);
        
        if (isLiked) {
          story.likedBy = likedBy.filter(u => (u._id || u) !== myId);
        } else {
          story.likedBy = [...likedBy, { _id: myId, username: user.username, avatarUrl: user.avatarUrl }];
        }
      }
      return newGroups;
    };
    if (profileStoryGroups) {
      setProfileStoryGroups(updateStories);
    } else if (activeTab === 'everyone-stories') {
      seteveryoneStories(updateStories);
    } else {
      setGroupedStories(updateStories);
    }

    try {
      await fetch(`${API_URL}/api/stories/${storyId}/like`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
    } catch (err) {
      console.error('Failed to toggle like', err);
    }
  };

  // NOTE: image-story progress/advance timing now lives inside StorySlide and paints
  // the bar via a ref — a 100ms setStoryProgress state tick here used to re-render the
  // whole Dashboard 10×/second and caused the story viewer lag.

  useEffect(() => {
    if (storyVideoRef.current) {
      if (showStoryViewsModal) {
        storyVideoRef.current.pause();
      } else {
        const playPromise = storyVideoRef.current.play();
        if (playPromise !== undefined) {
          playPromise.catch(e => console.log('Auto-play prevented on resume', e));
        }
      }
    }
  }, [showStoryViewsModal, currentStoryIndex, currentStoryUserIndex]);

  useEffect(() => {
    if (storyViewerActive) {
      setTimeout(() => {
        const container = document.getElementById('story-swiper-container');
        if (container) {
          container.scrollTo({ top: currentStoryUserIndex * container.clientHeight, behavior: 'instant' });
        }
      }, 0);
    }
  }, [storyViewerActive]);




  useEffect(() => {
    if (token) {
      fetchRecentChats();
    }
  }, [token, activeTab]);

  useEffect(() => {
    if (!token) return;
    
    // Check if triggered from DeveloperAdmin for global story
    if (localStorage.getItem('admin_story_trigger') === 'true') {
      localStorage.removeItem('admin_story_trigger');
      setTimeout(() => {
        setStoryCameraOpen(true);
      }, 800);
    }
  }, [token]);

  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        document.documentElement.style.setProperty('--vvp-height', `${window.visualViewport.height}px`);
        if (document.activeElement && document.activeElement.tagName === 'INPUT') {
          window.scrollTo(0, 0);
        }
      }
    };
    window.visualViewport?.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('scroll', handleResize);
    handleResize();
    return () => {
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('scroll', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    
    socket.on('online_users', (users) => setOnlineUsers(users));
    socket.on('in_room_count', ({ count }) => setInRoomCount(count || 0));
    
    socket.on('receive_message', (msg) => {

      // Only add messages from OTHER users here.
      // Own sent messages are already added optimistically in handleSendMessage
      // and are properly confirmed via the 'message_sent' event.
      if (String(msg.sender) !== String(user._id || user.id)) {

        if (activeChatUserRef.current && String(msg.sender) === String(activeChatUserRef.current._id)) {
          // Message from active chat partner - add to view and mark viewed (NO sound)
          setMessages((prev) => {
            // Prevent duplicates
            if (prev.some(m => String(m._id) === String(msg._id))) return prev;
            return [...prev, msg];
          });
          // Do NOT auto-mark view-once messages as viewed — user must click "View Photo" first
          if (!msg.isViewOnce) {
            socket.emit('mark_viewed', { messageId: msg._id, receiverId: user.id, senderId: msg.sender });
          }
        } else {
          // Message from someone else (not in active chat) - update unread
          if (pushNotifEnabledRef.current && notifSoundEnabledRef.current) {
            try {
              const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
              audio.play()?.catch(e => console.log('Audio blocked', e));
            } catch (e) {}
          }
          if (notifPopEnabledRef.current) {
            showMsgToast(
              { username: msg.senderUsername || 'Someone', avatarUrl: msg.senderAvatarUrl || '' },
              msg.messageType === 'text' ? msg.message : `Sent a ${msg.messageType || 'file'}`,
              msg.sender
            );
          }
          setUnreadMessages(prev => ({...prev, [msg.sender]: (prev[msg.sender] || 0) + 1}));
        }
        // Debounced recent-chats refresh (coalesces message bursts into one fetch).
        scheduleRecentChats();
      }
    });


    socket.on('message_sent', ({ tempId, message }) => {
      // Replace the optimistic temp message with the confirmed server message
      setMessages(prev => prev.map(m => m._id === tempId ? message : m));
      // Update recent chats after message is confirmed (debounced; the optimistic bump already
      // floated the thread so this is just an eventual server resync).
      scheduleRecentChats();
    });

    socket.on('message_deleted', ({ messageId, type }) => {
      setMessages(prev => {
        if (type === 'everyone') {
          return prev.map(m => m._id === messageId ? { ...m, isDeletedForEveryone: true, message: '🚫 This message was deleted', messageType: 'text' } : m);
        } else {
          return prev.filter(m => m._id !== messageId);
        }
      });
      fetchRecentChats();
    });

    // Partner reacted (or removed a reaction) -> apply the authoritative list.
    socket.on('message_reaction_updated', ({ messageId, reactions }) => {
      setMessages(prev => prev.map(m => (m._id === messageId ? { ...m, reactions: reactions || [] } : m)));
    });

    socket.on('new_notification', () => {
      fetchNotifications();
      fetchProfile();
    });

    // Server refused to deliver a message because one side blocked the other.
    socket.on('message_blocked', ({ tempId, reason }) => {
      if (tempId) setMessages(prev => prev.filter(m => m._id !== tempId && m.tempId !== tempId));
      showToastMsg(reason === 'blocked_by_receiver' ? "Can't send — you can't message this user." : "This chat is blocked. Unblock them to send messages.", 'error');
    });

    socket.on('request_accepted_alert', () => {
      fetchProfile();
      if (activeTabRef.current === 'search') {
        handleSearch({ target: { value: searchQueryRef.current } });
      }
      if (activeTabRef.current === 'publicProfile' && publicProfileDataRef.current) {
        viewPublicProfile(publicProfileDataRef.current._id);
      }
    });

    socket.on('request_rejected_alert', () => {
      showToastMsg("Your follow request was rejected.", 'error');
      fetchProfile();
      if (activeTabRef.current === 'search') {
        handleSearch({ target: { value: searchQueryRef.current } });
      }
      if (activeTabRef.current === 'publicProfile' && publicProfileDataRef.current) {
        viewPublicProfile(publicProfileDataRef.current._id);
      }
    });

    socket.on('incoming_call', ({ from, fromSocketId, fromUsername, fromAvatar, signal, isVideo }) => {
      console.log('[incoming_call] Received event from:', from, 'signal type:', signal.type);
      if (signal.type === 'offer') {
        console.log('[incoming_call] Handling offer');
        setReceivingCall(true);
        setCallerId(from);
        setCallerSocketId(fromSocketId);
        setCallerName(fromUsername);
        setCallerAvatar(fromAvatar);
        setCallerSignal(signal);
        setIsVideoCall(isVideo);
        callerCandidatesRef.current = []; // reset for new call
        if (ringtoneInRef.current) {
          ringtoneInRef.current.currentTime = 0;
          ringtoneInRef.current.play()?.catch(e => console.log('Audio autoplay prevented'));
        }
      } else if (signal.candidate) {
        console.log('[incoming_call] Handling candidate');
        // It's a trickle ICE candidate
        if (connectionRef.current) {
          connectionRef.current.signal(signal);
        } else {
          callerCandidatesRef.current.push(signal);
        }
      }
    });

    socket.on('call_accepted', (signal) => {
      console.log('[call_accepted] Received signal:', signal.type || 'ICE candidate');
      if (!isCallAcceptedRef.current) {
        console.log('[call_accepted] First time setting callAccepted to true');
        isCallAcceptedRef.current = true;
        setCallAccepted(true);
        setCalling(false);
        callStartTimeRef.current = Date.now();
        if (callTimeoutRef.current) {
          clearTimeout(callTimeoutRef.current);
          callTimeoutRef.current = null;
        }
        if (ringtoneOutRef.current) {
          ringtoneOutRef.current.pause();
          ringtoneOutRef.current.currentTime = 0;
          ringtoneOutRef.current.src = '';
          setTimeout(() => { if (ringtoneOutRef.current) ringtoneOutRef.current.src = '/ringtone.wav'; }, 500);
        }
      }
      // Pass both the answer and any subsequent ICE candidates directly to the peer
      if (connectionRef.current) connectionRef.current.signal(signal);
    });

    socket.on('call_ended', () => {
      finalizeCallLog();
      // Use ref to avoid stale closure — always calls the latest version
      if (endCallQuietlyRef.current) endCallQuietlyRef.current();
      else {
        // Fallback: directly reset all call states
        setReceivingCall(false);
        setCalling(false);
        setCallActive(false);
        setCallAccepted(false);
      }
    });

    socket.on('match_found', (data) => {
        setIsSearchingRandom(false);
        setMatchWaiting(false);
        setMatchFoundData(data);
        setShowMatchCard(true);

        // Delay transition to chat by 2 seconds to show the Match Card
        const timeoutId = setTimeout(() => {
          setAnonymousRoomId(data.roomId);
          setAnonymousPartnerId(data.partnerId);
          setAnonymousPartnerAvatar(data.partnerAvatar || '');
          setAnonymousPartnerCountry(data.partnerCountry || 'Earth');
          setAnonymousPartnerCountryCode(data.partnerCountryCode || 'UN');
          setAnonymousPartnerFact(data.partnerFact || 'A beautiful country with rich culture.');
          setAnonymousPartnerName(data.partnerName || 'Stranger');
          setIsAiCompanion(Boolean(data.isAiCompanion));
          setAnonymousMessages([]);
          setIsAnonymousChatActive(true);
          setActiveTab('anonymousChat');
          setAnonymousPartnerTyping(false);
          setShowMatchCard(false);
          // Removed setMatchFoundData(null) to prevent react-globe.gl crash with empty ringsData
        }, 4000);
        
        // Save timeout ID to window so we can clear it if user skips
        window.matchTimeoutId = timeoutId;
      });

    socket.on('cancel_search', () => {
      setIsSearchingRandom(false);
      setMatchWaiting(false);
      setRandomSearchTimer(3);
    });

    socket.on('receive_anonymous_typing', ({ isTyping }) => {
      setAnonymousPartnerTyping(isTyping);
    });

    socket.on('receive_anonymous_message', (msg) => {
      setAnonymousMessages(prev => [...prev, { ...msg, createdAt: msg.createdAt || new Date().toISOString() }]);
    });

    socket.on('anonymous_chat_ended', () => {
      setIsAnonymousChatActive(false);
      setAnonymousMessages(prev => [...prev, { _id: `sys-${Date.now()}`, message: 'Stranger has disconnected.', isSystem: true }]);
    });

    socket.on('coins_deducted', ({ amount, balance }) => {
      setCoins(balance);
      setCoinPopup({ show: true, amount });
      setTimeout(() => setCoinPopup({ show: false, amount: 0 }), 3000);
    });

    socket.on('message_viewed', ({ messageId, viewedAt }) => {
      // Update the specific message to show 'seen' in real-time
      setMessages(prev => prev.map(msg =>
        msg._id === messageId ? { ...msg, isViewed: true, viewedAt } : msg
      ));
      // Also update the recent chats list to reflect seen status
      fetchRecentChats();
    });

    socket.on('messages_marked_read', ({ readerId, viewedAt }) => {
      if (activeChatUserRef.current && activeChatUserRef.current._id === readerId) {
        // Mark ALL messages in the active chat as seen
        setMessages(prev => prev.map(msg =>
          msg.sender === user.id ? { ...msg, isViewed: true, viewedAt } : msg
        ));
      }
      // Update the recent chats list
      fetchRecentChats();
    });

    socket.on('messages_delivered', ({ senderId }) => {
      // The partner's device received my messages: one tick -> two ticks (still grey).
      // `senderId` in the payload is the partner (sender of those messages from my POV).
      if (activeChatUserRef.current && String(activeChatUserRef.current._id) === String(senderId)) {
        setMessages(prev => prev.map(msg =>
          msg.sender === user.id ? { ...msg, isDelivered: true } : msg
        ));
      }
    });

    socket.on('typing_status_received', ({ senderId, isTyping }) => {
      // Cancel any pending expiry for this sender first.
      if (typingExpireTimersRef.current[senderId]) {
        clearTimeout(typingExpireTimersRef.current[senderId]);
        delete typingExpireTimersRef.current[senderId];
      }
      setTypingUsers(prev => ({ ...prev, [senderId]: isTyping }));
      if (activeChatUserRef.current && activeChatUserRef.current._id === senderId) {
        setPartnerTyping(isTyping);
      }
      // When typing starts, arm a safety timer so the indicator clears even if the
      // matching typing:false never reaches us.
      if (isTyping) {
        typingExpireTimersRef.current[senderId] = setTimeout(() => {
          setTypingUsers(prev => ({ ...prev, [senderId]: false }));
          if (activeChatUserRef.current && activeChatUserRef.current._id === senderId) {
            setPartnerTyping(false);
          }
          delete typingExpireTimersRef.current[senderId];
        }, 4000);
      }
    });

    socket.on('globe_status_update', (status) => {
      setGlobeStatus(status);
    });

    socket.on('call_failed', ({ reason }) => {
      showToastMsg(`Call could not connect: ${reason}`, 'error');
      handleEndCallQuietly();
    });

    socket.on('new_story', () => {
      fetchStories();
      setEveryoneStoriesCursor(null);
      setHasMoreEveryoneStories(true);
      fetcheveryoneStories(true);
    });
    
    socket.on('story_interaction', () => {
      fetchStories();
      fetcheveryoneStories();
    });

    socket.on('chat_theme_changed', ({ themeId, targetUserId, setterId }) => {
      const partnerId = setterId === (user.id || user._id) ? targetUserId : setterId;
      const newThemes = { ...(user.chatThemes || {}) };
      newThemes[partnerId] = themeId;
      login({ ...user, chatThemes: newThemes }, token);
      
      if (setterId === (user.id || user._id)) {
        showToastMsg(`Theme changed to ${CHAT_THEMES.find(t => t.id === themeId)?.name || 'New Theme'}`, 'success');
      }
    });

    return () => {
      socket.off('online_users');
      socket.off('in_room_count');
      socket.off('receive_message');
      socket.off('message_sent');
      socket.off('message_deleted');
      socket.off('new_notification');
      socket.off('new_story');
      socket.off('story_interaction');
      socket.off('request_accepted_alert');
      socket.off('request_rejected_alert');
      socket.off('incoming_call');
      socket.off('call_accepted');
      socket.off('call_ended');
      socket.off('match_found');
      socket.off('cancel_search');
      socket.off('receive_anonymous_typing');
      socket.off('receive_anonymous_message');
      socket.off('anonymous_chat_ended');
      socket.off('coins_deducted');
      socket.off('message_viewed');
      socket.off('messages_marked_read');
      socket.off('typing_status_received');
      socket.off('globe_status_update');
      socket.off('call_failed');
      socket.off('chat_theme_changed');
      // Clear any pending typing auto-expiry timers.
      Object.values(typingExpireTimersRef.current).forEach(t => clearTimeout(t));
      typingExpireTimersRef.current = {};
    };
  }, [socket, user]);

  useEffect(() => {
    let interval;
    if (!globeStatus.isEnabled && globeStatus.enableAt) {
      const updateTimer = () => {
        const enableTime = new Date(globeStatus.enableAt).getTime();
        const now = Date.now();
        const diff = enableTime - now;

        if (diff <= 0) {
          setGlobeOfflineTimerDisplay('00:00:00');
          setShowGlobeOfflineModal(false);
          clearInterval(interval);
        } else {
          const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
          const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
          const seconds = Math.floor((diff % (1000 * 60)) / 1000);
          
          let display = '';
          if (hours > 0) display += `${hours.toString().padStart(2, '0')}:`;
          display += `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
          setGlobeOfflineTimerDisplay(display);
        }
      };
      updateTimer();
      interval = setInterval(updateTimer, 1000);
    }
    return () => clearInterval(interval);
  }, [globeStatus.isEnabled, globeStatus.enableAt]);

  // Music-trimmer navigation state: snapshot of the song selection active before
  // the current pick, so backing out of the trim screen cancels only the song and
  // never destroys the story the user is composing.
  const songCancelSnapshotRef = useRef(null);
  const previewAudioRef = useRef(null);

  // Back from the trim screen: restore the previous pick (if any) and reopen the song picker.
  const handleTrimmerBack = useCallback(() => {
    const snap = songCancelSnapshotRef.current;
    songCancelSnapshotRef.current = null;
    setSelectedStorySongData(snap?.prevSong || null);
    setSelectedSongUrl(snap?.prevUrl || '');
    setSongTrimSettings({ startTime: 0, durationLimit: 15 });
    setIsTrimmerActive(false);
    setShowMusicPicker(true);
  }, []);

  // Done trimming: keep the song, return to the editor.
  const handleTrimmerDone = useCallback(() => {
    songCancelSnapshotRef.current = null;
    setIsTrimmerActive(false);
  }, []);

  // SPA Back Button Handling for Overlays & Chats
  // Assigned below (where handleLeaveAnonymousChat is defined); used by the pop-state
  // handler so a hardware/web back out of a stranger chat runs the same ad-firing leave.
  const leaveAnonymousChatRef = useRef(null);
  // Interstitial / Watch&Earn ad overlay guard for the pop-state handler.
  const adOverlayRef = useRef(false);
  // The interstitial counts as an overlay on purpose: it pushes a history entry, so a back
  // press lands on popstate (which swallows it) instead of popping the stack / closing the
  // app. Without this, tapping back while an ad is up skips the ad.
  const openOverlaysCount = [
    showInterstitial,
    showChangeUsernameModal, 
    showInnerSettingsModal, 
    showCommentsModal, 
    showSettingsModal, 
    !!activeChatUser, 
    isAnonymousChatActive, 
    storyViewerActive, 
    storyEditorOpen, 
    isTrimmerActive, 
    showMusicPicker, 
    showCloseFriendsModal, 
    showStoryViewsModal, 
    showShareModal,
    showPrivacyModal,
    showAccountModal,
    showMoreInfoModal,
    storyCameraOpen, 
    showLogoutConfirm,
    themePreview,
    showThemesModal
  ].filter(Boolean).length;
  const prevOverlaysCount = useRef(0);

  useEffect(() => {
    if (openOverlaysCount > prevOverlaysCount.current) {
      window.history.pushState({ overlayOpen: true }, '');
    }
    prevOverlaysCount.current = openOverlaysCount;
  }, [openOverlaysCount]);

  useEffect(() => {
    const handlePopState = (e) => {
      if (themePreview) {
        setThemePreview(null);
      } else if (showThemesModal) {
        setShowThemesModal(false);
      } else if (showChangeUsernameModal) {
        setShowChangeUsernameModal(false);
      } else if (showInnerSettingsModal) {
        setShowInnerSettingsModal(false);
      } else if (showCommentsModal) {
        setShowCommentsModal(false);
      } else if (showStoryViewsModal) {
        setShowStoryViewsModal(false);
      } else if (showShareModal) {
        setShowShareModal(false);
      } else if (showPrivacyModal) {
        setShowPrivacyModal(false);
      } else if (showAccountModal) {
        setShowAccountModal(false);
      } else if (showMoreInfoModal) {
        setShowMoreInfoModal(false);
      } else if (showCloseFriendsModal) {
        setShowCloseFriendsModal(false);
      } else if (storyCameraOpen) {
        if (storyLiveCameraRef.current && storyLiveCameraRef.current.srcObject) {
           storyLiveCameraRef.current.srcObject.getTracks().forEach(t => t.stop());
        }
        setStoryCameraOpen(false);
        setStoryCapturedImage(null);
        setStoryCameraStream(null);
      } else if (isTrimmerActive) {
        // Back from the trim screen: return to song selection instead of nuking the story.
        handleTrimmerBack();
        // The trimmer reused the picker's history entry; push one back so the
        // overlay-count stack stays in sync for the next press.
        window.history.pushState({ overlayOpen: true }, '');
      } else if (showMusicPicker) {
        setShowMusicPicker(false);
      } else if (storyEditorOpen) {
        setStoryEditorOpen(false);
      } else if (storyViewerActive) {
        setStoryViewerActive(false);
        setProfileStoryGroups(null);
        fetchStories();
        fetcheveryoneStories();
      } else if (showLogoutConfirm) {
        setShowLogoutConfirm(false);
      } else if (adOverlayRef.current) {
        // An ad is on screen: consume this back so it cannot skip the interstitial. The ad
        // dismisses only via its own close control.
        if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(40);
      } else if (chatMode === 'video') {
        exitVideoMode();
      } else if (isAnonymousChatActive) {
        // Route through the ONE leave-chat flow so the interstitial always fires. This used to
        // clear the chat inline with no ad, which is exactly how users escaped advertising by
        // pressing the hardware back button (and it raced with the native backButton guard,
        // because that guard calls history.back() to do normal in-app navigation).
        leaveAnonymousChatRef.current?.();
      } else if (activeChatUser) {
        if (activeTabRef.current === 'publicProfile') {
          _setActiveTab('messages');
        } else {
          setActiveChatUser(null);
        }
      } else if (showMyProfileModal) {
        setShowMyProfileModal(false);
      } else if (showSettingsModal) {
        setShowSettingsModal(false);
      } else if (e.state && e.state.tab) {
        _setActiveTab(e.state.tab);
      } else {
        _setActiveTab('home');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [showMyProfileModal, showChangeUsernameModal, showInnerSettingsModal, showCommentsModal, showSettingsModal, publicProfileData, activeChatUser, isAnonymousChatActive, showLogoutConfirm, storyViewerActive, storyEditorOpen, isTrimmerActive, showMusicPicker, handleTrimmerBack, showCloseFriendsModal, showStoryViewsModal, storyCameraOpen, showShareModal, showPrivacyModal, showAccountModal, showMoreInfoModal, themePreview, showThemesModal, chatMode]);

  // Lock document scroll when chat is active to prevent keyboard from pushing header out of view
  useEffect(() => {
    if (activeChatUser || isAnonymousChatActive) {
      document.documentElement.classList.add('body-lock');
    } else {
      document.documentElement.classList.remove('body-lock');
    }
    return () => document.documentElement.classList.remove('body-lock');
  }, [activeChatUser, isAnonymousChatActive]);

  // Matchmaking Timer and Globe auto-rotate
  useEffect(() => {
    if (globeEl.current) {
      const controls = globeEl.current.controls && globeEl.current.controls();
      if (controls) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = isSearchingRandom ? 6.0 : 1.5;
        controls.enableZoom = false;
      }

      // Set camera distance to make the globe smaller
      if (globeEl.current.pointOfView) {
        globeEl.current.pointOfView({ altitude: 5.5 });
      }

      const scene = globeEl.current.scene && globeEl.current.scene();
      if (scene && !scene.userData.ambientAdded) {
        const ambientLight = new THREE.AmbientLight(0xffffff, 2.5); // Bright ambient light removes all shadows
        scene.add(ambientLight);
        scene.userData.ambientAdded = true;
      }
    }

    let interval;
    if (isSearchingRandom && !matchWaiting && randomSearchTimer > 0) {
      // Initial 3→0 "matching" countdown.
      interval = setInterval(() => setRandomSearchTimer(prev => prev - 1), 1000);
    } else if (isSearchingRandom && !matchWaiting && randomSearchTimer === 0) {
      // Countdown finished but no partner yet → enter the waiting queue and count UP.
      setMatchWaiting(true);
    } else if (isSearchingRandom && matchWaiting) {
      // Waiting for an admin to connect: count elapsed seconds (1,2,3…). The backend
      // cancels the search (emits cancel_search) if nobody intercepts within 30s.
      interval = setInterval(() => setRandomSearchTimer(prev => prev + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [isSearchingRandom, matchWaiting, randomSearchTimer, socket, user, activeTab]);

  // Robust search_random emitter that handles socket latency and reconnects automatically
  useEffect(() => {
    if (!socket) return;

    const handleConnect = () => {
      // The socket drops when the app is backgrounded/closed. Any notifications that
      // arrived during that gap never fire a live event, so re-sync the badge on reconnect.
      fetchNotifications();
      // Re-sync the chat list the instant the socket (re)connects. Messages that landed
      // while the app was frozen in the background have no live event on resume, so
      // without this the unread/message only shows up after the next poll cycle or the
      // receive debounce — the "5-10s late inside the app" complaint.
      fetchRecentChats();
      if (activeChatUserRef.current) {
        fetchMessages(activeChatUserRef.current._id, null);
      }
      if (isSearchingRandom) {
        console.log('[MATCH] Socket connected/reconnected. Emitting search_random...');
        socket.emit('search_random', { userId: user.id, isBotEligible: false, genderFilter });
      }
    };

    if (isSearchingRandom && socket.connected) {
      console.log('[MATCH] Emitting search_random immediately...');
      socket.emit('search_random', { userId: user.id, isBotEligible: false, genderFilter });
    }

    socket.on('connect', handleConnect);
    return () => {
      socket.off('connect', handleConnect);
    };
  }, [isSearchingRandom, socket, genderFilter, user.id]);

  // Removed redundant popstate handler

  const prevLastMessageId = useRef(null);
  const prevLastAnonId = useRef(null);
  const prevActiveChatId = useRef(null);
  const scrollHeightBeforeUpdate = useRef(0);

  useLayoutEffect(() => {
    if (messagesEndRef.current) {
      const parent = messagesEndRef.current.parentElement;
      if (parent) {
        if (scrollHeightBeforeUpdate.current > 0) {
          // Prevent infinite scroll flicker by adjusting scroll synchronously before paint
          parent.scrollTop = parent.scrollHeight - scrollHeightBeforeUpdate.current;
          scrollHeightBeforeUpdate.current = 0;
        } else {
          const currentLastMessage = messages.length > 0 ? messages[messages.length - 1]._id : null;
          const currentLastAnon = anonymousMessages.length > 0 ? anonymousMessages[anonymousMessages.length - 1].id : null;
          
          const isNewMessageAtBottom = prevLastMessageId.current !== currentLastMessage && currentLastMessage !== null;
          const isNewAnonAtBottom = prevLastAnonId.current !== currentLastAnon && currentLastAnon !== null;
          
          const isTyping = partnerTyping || anonymousPartnerTyping;
          const isNewChat = prevActiveChatId.current !== (activeChatUser?._id || null);

          const hasNewMessage = isNewMessageAtBottom || isNewAnonAtBottom;
          // Only auto-follow to the bottom for the normal friend chat when the user is
          // already at the bottom (or it's their own outgoing message / a freshly opened
          // chat). If they scrolled up to read history, an incoming message must NOT yank
          // them down — instead we surface the jump-to-latest button with a count.
          const myId = user?.id || user?._id;
          const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
          const lastIsMine = !!lastMsg && String(lastMsg.sender) === String(myId);
          const atBottom = chatAtBottomRef.current;
          const shouldFollow = isNewChat || !activeChatUser || atBottom || lastIsMine;

          if (hasNewMessage || isTyping) {
            if (shouldFollow) {
              parent.scrollTop = parent.scrollHeight;
              // Add a small delay to ensure DOM is painted, especially on mobile
              setTimeout(() => {
                if (parent) parent.scrollTop = parent.scrollHeight;
              }, 100);
              if (isNewChat) setNewMsgsWhileUp(0);
            } else if (hasNewMessage && !lastIsMine) {
              // Scrolled up reading history and a new incoming message arrived: keep the
              // user's position, reveal the button, and increment its unread counter.
              setNewMsgsWhileUp(c => c + 1);
              setShowScrollToLatest(true);
            }
          }
          
          prevLastMessageId.current = currentLastMessage;
          prevLastAnonId.current = currentLastAnon;
        }
      }
    }
    prevActiveChatId.current = activeChatUser?._id || null;
  }, [messages, anonymousMessages, partnerTyping, anonymousPartnerTyping, activeChatUser]);

  // Deep Link check on load
  useEffect(() => {
    const path = window.location.pathname;
    if (path.startsWith('/u/')) {
      const uId = path.split('/')[2];
      if (uId) {
        const viewSharedProfile = async () => {
          try {
            const res = await fetch(`${API_URL}/api/users/public_profile_by_uid/${uId}`, { headers: { Authorization: `Bearer ${token}` } });
            const data = await res.json();
            if (res.ok) {
              setPublicProfileData(data);
              setActiveTab('publicProfile');
            }
          } catch (error) {
            console.error(error);
          }
          window.history.replaceState({}, '', '/');
        };
        viewSharedProfile();
      }
    }
  }, []);

  useEffect(() => {
    if (!activeChatUser) {
      lastChatFetchIdRef.current = null;
      return;
    }
    const cid = String(activeChatUser._id);
    // Only (re)load when the open thread actually changes. Clear first so the previous
    // chat's bubbles never linger under the new header while the fetch is in flight.
    if (lastChatFetchIdRef.current === cid) return;
    lastChatFetchIdRef.current = cid;
    setMessages([]);
    setMessageCursor(null);
    setHasMoreMessages(true);
    setShowScrollToLatest(false); // reset the jump-to-latest button when opening a chat
    setNewMsgsWhileUp(0);
    chatAtBottomRef.current = true;
    fetchMessages(activeChatUser._id, null);
  }, [activeChatUser]);

  const fetchRecentChats = async (cursorParam = null) => {
    try {
      setChatsError(null);
      const url = new URL(`${API_URL}/api/chats/recent`);
      url.searchParams.append('limit', '20');
      if (cursorParam) url.searchParams.append('cursor', cursorParam);

      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        if (!cursorParam) {
          setRecentChats(data.chats || []);
          // Cache first page for instant load on next visit
          localStorage.setItem('twelo_chats_cache', JSON.stringify({ chats: data.chats || [], ts: Date.now() }));
        } else {
          setRecentChats(prev => [...prev, ...(data.chats || [])]);
        }
        setChatsCursor(data.nextCursor);
        setChatsHasMore(data.hasMore);
        const unreads = {};
        (data.chats || []).forEach(chat => {
          unreads[chat._id] = chat.unreadCount || 0;
        });
        setUnreadMessages(prev => cursorParam ? { ...prev, ...unreads } : unreads);
      } else {
        setChatsError(`API Error: ${data.message || res.status}`);
      }
    } catch (err) { 
      console.error(err); 
      setChatsError(`Network Error: ${err.message}`);
      if (!cursorParam) setRecentChats([]); // Fallback
    } finally {
      setIsFetchingChats(false);
    }
  };

  const handleChatsScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    if (scrollHeight - scrollTop - clientHeight < 100 && chatsHasMore && !isFetchingChats && chatsCursor) {
      setIsFetchingChats(true);
      fetchRecentChats(chatsCursor);
    }
  };

  // Coalesce recent-chats refreshes triggered by rapid send/receive into one request.
  const scheduleRecentChats = (delay = 1200) => {
    if (recentChatsTimerRef.current) clearTimeout(recentChatsTimerRef.current);
    recentChatsTimerRef.current = setTimeout(() => { fetchRecentChats(); }, delay);
  };

  const fetchMessages = async (otherId, cursor = null) => {
    const seq = ++chatFetchSeqRef.current;
    try {
      if (!cursor) setIsFetchingMessages(true);
      const url = new URL(`${API_URL}/api/messages/${otherId}`);
      url.searchParams.append('limit', '20');
      if (cursor) url.searchParams.append('cursor', cursor);

      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      // Stale-response guard: a newer chat load started while we were awaiting, OR the user
      // already switched away. Writing now would show the wrong thread and cause replies to go
      // to the wrong person, so drop it.
      if (seq !== chatFetchSeqRef.current) return;
      if (!activeChatUserRef.current || String(activeChatUserRef.current._id) !== String(otherId)) return;
      if (res.ok) {
        if (!cursor) {
          setMessages(data.messages);
        } else {
          // Prepend older messages while maintaining the existing ones
          setMessages(prev => [...data.messages, ...prev]);
        }
        setHasMoreMessages(data.hasMore);
        if (data.nextCursor) {
          setMessageCursor(data.nextCursor);
        }
      }
    } catch (err) { console.error(err); } finally {
      // Only clear the loading flag if this is still the newest request; a superseded
      // (stale) response must not reset the spinner while a newer chat load is running.
      if (!cursor && seq === chatFetchSeqRef.current) setIsFetchingMessages(false);
    }
  };

  const handleChatScroll = async (e) => {
    // Show the "jump to latest" button once the user has scrolled up away from the bottom.
    const el = e.target;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom <= 120;
    chatAtBottomRef.current = atBottom;
    setShowScrollToLatest(distanceFromBottom > 300);
    if (atBottom) setNewMsgsWhileUp(0); // reached the newest message -> clear the pending count
    if (el.scrollTop === 0 && hasMoreMessages && !isFetchingMessages && messageCursor) {
      scrollHeightBeforeUpdate.current = el.scrollHeight;
      await fetchMessages(activeChatUser._id, messageCursor);
    }
  };

  // Smoothly scroll the chat back down to the newest message.
  const scrollToLatest = () => {
    const el = chatMessagesRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    chatAtBottomRef.current = true;
    setNewMsgsWhileUp(0);
    setShowScrollToLatest(false);
  };

  // Show an in-app confirmation dialog (replaces the native browser confirm()).
  const askConfirm = ({ title, message, confirmText = 'Confirm', danger = false, action }) => {
    setConfirmDialog({ title, message, confirmText, danger, action });
  };

  const runConfirmAction = () => {
    const action = confirmDialog?.action;
    setConfirmDialog(null);
    if (typeof action === 'function') action();
  };

  const performDeleteChat = async () => {
    if (!activeChatUser) return;
    try {
      const res = await fetch(`${API_URL}/api/messages/chat/${activeChatUser._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setMessages([]);
        fetchRecentChats();
      } else {
        showToastMsg('Failed to delete chat', 'error');
      }
    } catch (err) {
      console.error('Error deleting chat:', err);
      showToastMsg('Failed to delete chat', 'error');
    }
  };

  const handleDeleteChat = () => {
    if (!activeChatUser) return;
    askConfirm({
      title: 'Delete all messages?',
      message: `This will permanently delete all messages in your chat with @${activeChatUser.username}. This cannot be undone.`,
      confirmText: 'Delete chat',
      danger: true,
      action: performDeleteChat
    });
  };

  // Load the ids the current user has blocked (for chat UI state).
  const fetchBlockedUsers = async () => {
    try {
      const res = await fetch(`${API_URL}/api/users/blocked`, { headers: { Authorization: `Bearer ${token}` } });
      // If the endpoint is missing/not deployed yet (non-2xx, e.g. 404 HTML), stay silent and no-op.
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.blocked)) setBlockedIds(new Set(data.blocked));
    } catch (err) {
      // Never block the chat flow over this; ignore parse/network errors quietly.
    }
  };

  const performBlock = async () => {
    if (!activeChatUser) return;
    try {
      const res = await fetch(`${API_URL}/api/users/block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId: activeChatUser._id })
      });
      if (res.ok) {
        setBlockedIds(prev => new Set(prev).add(String(activeChatUser._id)));
        showToastMsg(`@${activeChatUser.username} blocked`, 'success');
      } else {
        showToastMsg('Failed to block user', 'error');
      }
    } catch (err) {
      console.error('Error blocking user:', err);
      showToastMsg('Failed to block user', 'error');
    }
  };

  const handleBlockUser = () => {
    if (!activeChatUser) return;
    askConfirm({
      title: `Block @${activeChatUser.username}?`,
      message: 'They won\'t be able to message you and you won\'t be able to message them.',
      confirmText: 'Block user',
      danger: true,
      action: performBlock
    });
  };

  const handleUnblockUser = async () => {
    if (!activeChatUser) return;
    try {
      const res = await fetch(`${API_URL}/api/users/unblock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId: activeChatUser._id })
      });
      if (res.ok) {
        setBlockedIds(prev => { const n = new Set(prev); n.delete(String(activeChatUser._id)); return n; });
        showToastMsg(`@${activeChatUser.username} unblocked`, 'success');
      } else {
        showToastMsg('Failed to unblock user', 'error');
      }
    } catch (err) {
      console.error('Error unblocking user:', err);
      showToastMsg('Failed to unblock user', 'error');
    }
  };

  // ---- Blocked Users list page ----
  const fetchBlockedList = async () => {
    setIsFetchingBlockedList(true);
    try {
      const res = await fetch(`${API_URL}/api/users/blocked_list`, { headers: { Authorization: `Bearer ${token}` } });
      // Only parse JSON on a successful response; a 404 (HTML) would otherwise throw a parse error.
      if (!res.ok) { setBlockedUsersList([]); return; }
      const data = await res.json();
      setBlockedUsersList(Array.isArray(data.blockedUsers) ? data.blockedUsers : []);
    } catch (err) {
      setBlockedUsersList([]);
    } finally {
      setIsFetchingBlockedList(false);
    }
  };

  const openBlockedUsers = () => {
    setShowSettingsModal(false);
    setPendingUnblockIds(new Set());
    setShowBlockedModal(true);
    fetchBlockedList();
  };

  const handleUnblockFromList = async (uid) => {
    try {
      const res = await fetch(`${API_URL}/api/users/unblock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId: uid })
      });
      if (res.ok) {
        // Reflect in chat-side blocked state right away...
        setBlockedIds(prev => { const n = new Set(prev); n.delete(String(uid)); return n; });
        // ...but keep the row visible here; it disappears only when leaving the page.
        setPendingUnblockIds(prev => new Set(prev).add(String(uid)));
        showToastMsg('User unblocked', 'success');
      } else {
        showToastMsg('Failed to unblock user', 'error');
      }
    } catch (err) {
      console.error('Error unblocking user:', err);
      showToastMsg('Failed to unblock user', 'error');
    }
  };

  const closeBlockedUsers = () => {
    // Leaving the page now: drop the users that were unblocked during this visit.
    if (pendingUnblockIds.size) {
      setBlockedUsersList(prev => prev.filter(u => !pendingUnblockIds.has(String(u._id))));
      setPendingUnblockIds(new Set());
    }
    setShowBlockedModal(false);
  };

  // Drop duplicate ROWS of the same account (a user can straddle two pages).
  // Only _id is used: distinct accounts can legitimately share a username or a
  // display ID (admin bot personas generated colliding random IDs), and hiding
  // by those fields made followed users unsearchable in the discover feed.
  const dedupeUsersByIdentity = (list) => {
    const seenIds = new Set();
    return (list || []).filter(u => {
      if (seenIds.has(String(u._id))) return false;
      seenIds.add(String(u._id));
      return true;
    });
  };

  const fetchSearchHistory = async (cursor = null) => {
    if (cursor) {
      if (historyLoadingRef.current) return; // one page at a time
      historyLoadingRef.current = true;
      setHistoryLoading(true);
    }
    try {
      const url = new URL(`${API_URL}/api/users/search-history`);
      url.searchParams.append('limit', '10');
      if (cursor) url.searchParams.append('cursor', cursor);
      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        if (!cursor) {
          // Initial page (also runs after a profile tap to sync the server-side
          // re-order); replace the list, but keep it instant by not toggling loading.
          setSearchHistoryCache(dedupeUsersByIdentity(data.users));
        } else {
          // Append the next page; dedupe by _id guards against entries that
          // shifted pages because a new item was added on top meanwhile.
          setSearchHistoryCache(prev => dedupeUsersByIdentity([...(prev || []), ...(data.users || [])]));
        }
        setHistoryCursor(data.nextCursor);
        setHasMoreHistory(!!data.nextCursor);
      }
    } catch (e) { console.error("Search history error", e); } finally {
      if (cursor) {
        historyLoadingRef.current = false;
        setHistoryLoading(false);
      }
    }
  };

  useEffect(() => {
    if (activeTab !== 'search') return;
    if (searchQuery.trim()) return; // typed queries are handled by handleSearch
    fetchSearchHistory(); // Recent list backs the "Recent" tab
    if (searchMode === 'discover' && !searchDiscoverLoadedRef.current) {
      searchDiscoverLoadedRef.current = true;
      handleSearch('', null); // lazily load the discover feed only when its tab is used
    }
  }, [activeTab, searchQuery, searchMode]);

  const currentSearchId = useRef(0);
  const searchDebounceTimer = useRef(null);

  const _doSearch = async (value, cursor, searchId) => {
    if (!cursor) setSearchLoading(true);
    try {
      const url = new URL(`${API_URL}/api/users/search`);
      if (value.trim()) url.searchParams.append('q', value.trim());
      if (cursor) url.searchParams.append('cursor', cursor);
      url.searchParams.append('limit', '20');

      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      
      if (searchId !== currentSearchId.current && !cursor) return; // Prevent race conditions on new searches
      if (!cursor && value.trim() !== searchQueryRef.current.trim()) return; // stale response for an older query

      if (res.ok) {
        // Grow the local directory so future keystrokes resolve instantly.
        (data.users || []).forEach(u => { if (u && u._id) searchLocalDirRef.current.set(String(u._id), u); });
        if (!cursor) {
          setSearchResults(dedupeUsersByIdentity(data.users));
        } else {
          // Append the next page but never allow duplicates (a user can straddle
          // two pages if new accounts are created while the list is being scrolled).
          setSearchResults(prev => dedupeUsersByIdentity([...prev, ...data.users]));
        }
        setSearchCursor(data.nextCursor);
        setHasMoreSearch(!!data.nextCursor);
      }
    } catch (err) { console.error(err); } finally {
      if (!cursor && searchId === currentSearchId.current) setSearchLoading(false);
    }
  };

  // Instant client-side matching over everything already loaded (discover feed,
  // past query results, history). Renders in the same keystroke; the debounced
  // server request then replaces it with the full result set.
  const instantLocalSearch = (raw) => {
    const q = raw.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return;
    const users = Array.from(searchLocalDirRef.current.values());
    let matches = users.filter(u => (u.username || '').toLowerCase().startsWith(q) || String(u.uniqueId || '').toLowerCase().startsWith(q));
    if (matches.length === 0) {
      matches = users.filter(u => (u.username || '').toLowerCase().includes(q) || String(u.uniqueId || '').toLowerCase().includes(q));
    }
    if (matches.length > 0) {
      setSearchResults(dedupeUsersByIdentity(matches));
      setSearchCursor(null);
      setHasMoreSearch(false);
    }
  };

  const handleSearch = (eOrValue, cursor = null) => {
    const value = typeof eOrValue === 'string' ? eOrValue : eOrValue.target.value;
    
    if (!cursor) {
      setSearchQuery(value);
      searchQueryRef.current = value; // keep ref current for the stale-response guard above
      setSearchCursor(null);
      setHasMoreSearch(true);
    }
    
    const searchId = ++currentSearchId.current;
    
    if (!cursor) {
      if (value.trim()) {
        instantLocalSearch(value); // show local matches immediately
        setSearchLoading(true);
        if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
        // Debounce the network call just enough to skip intermediate keystrokes.
        searchDebounceTimer.current = setTimeout(() => {
          _doSearch(value, null, searchId);
        }, 180);
      } else {
        if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
        setSearchLoading(false);
        setSearchResults([]);
      }
    } else {
      // Pagination scroll: execute immediately
      _doSearch(value, cursor, searchId);
    }
  };

  const handleSearchModeToggle = (mode) => {
    setSearchMode(mode);
    if (searchQuery) {
      // Clearing the input re-shows the selected empty-query view.
      setSearchQuery('');
      searchQueryRef.current = '';
      if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
      ++currentSearchId.current; // invalidate any in-flight query response
      setSearchLoading(false);
    }
    setSearchResults([]);
    setSearchCursor(null);
    if (mode === 'discover' && !searchDiscoverLoadedRef.current) {
      searchDiscoverLoadedRef.current = true;
      _doSearch('', null, ++currentSearchId.current);
    }
  };

  const handleSearchResultsScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    // When scrolled to near bottom
    if (scrollHeight - scrollTop - clientHeight < 50) {
      if (!searchQuery.trim() && searchMode === 'recent') {
        // Recent list paginates just like Discover.
        if (hasMoreHistory && historyCursor && !historyLoadingRef.current) fetchSearchHistory(historyCursor);
      } else if (searchCursor && !searchLoading) {
        handleSearch(searchQuery, searchCursor);
      }
    }
  };

  const viewPublicProfile = async (targetId, fromSearch = false) => {
    if (!targetId || targetId === user.id) return;
    const cameFromSearch = fromSearch || activeTabRef.current === 'search';
    setPublicProfileData({ isLoading: true, _id: targetId });
    setActiveTab('publicProfile');
    try {
      const res = await fetch(`${API_URL}/api/users/public_profile/${targetId}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setPublicProfileData(data);
        
        // Record search history if viewing from search (use the value captured
        // before setActiveTab above — reading activeTab after the await is stale).
        if (cameFromSearch) {
          fetch(`${API_URL}/api/users/search-history/${targetId}`, { 
            method: 'POST', 
            headers: { Authorization: `Bearer ${token}` } 
          }).catch(e => console.error("History error", e));
          // Optimistically move the tapped user to the top of the Recent list so
          // it shows immediately when the user taps back into Search. Pagination
          // restarts from page one because the server-side order just changed.
          setSearchHistoryCache(prev => {
            const entry = { _id: data._id, username: data.username, uniqueId: data.uniqueId, avatarUrl: data.avatarUrl };
            const rest = (prev || []).filter(h => String(h._id) !== String(data._id));
            return [entry, ...rest].slice(0, 100);
          });
          setHistoryCursor('10');
          setHasMoreHistory(true);
        }
      } else {
        alert(data.message || "Failed to load profile");
      }
    } catch (e) {
      console.error(e);
      alert("Error loading profile");
    }
  };

  const sendFollowRequest = async (targetUserId) => {
    // Optimistic UI
    setSearchResults(prev => prev.map(u => u._id === targetUserId ? { ...u, friendRequests: [...(u.friendRequests || []), user.id] } : u));
    if (publicProfileData && publicProfileData._id === targetUserId) {
      setPublicProfileData(prev => ({ ...prev, friendRequests: [...(prev.friendRequests || []), user.id] }));
    }
    setNotifications(prev => prev.map(notif =>
      String(notif.user?._id) === String(targetUserId)
        ? { ...notif, followBackRequested: true }
        : notif
    ));
    
    try {
      const res = await fetch(`${API_URL}/api/users/follow/${targetUserId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        socket.emit('send_friend_request', { targetUserId });
        fetchProfile();
      }
    } catch (err) { console.error(err); }
  };

  const unfollowUser = async (targetUserId) => {
    // Optimistic UI
    setSearchResults(prev => prev.map(u => u._id === targetUserId ? { 
      ...u, 
      friendRequests: (u.friendRequests || []).filter(id => id !== user.id),
      followers: (u.followers || []).filter(id => id !== user.id)
    } : u));
    if (publicProfileData && publicProfileData._id === targetUserId) {
      setPublicProfileData(prev => ({ 
        ...prev, 
        friendRequests: (prev.friendRequests || []).filter(id => id !== user.id),
        followers: (prev.followers || []).filter(id => id !== user.id)
      }));
    }
    setProfileStats(prev => ({
      ...prev,
      following: (prev.following || []).filter(id => id !== targetUserId)
    }));

    try {
      const res = await fetch(`${API_URL}/api/users/unfollow/${targetUserId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchProfile();
      }
    } catch (err) { console.error(err); }
  };

  const acceptRequest = async (requesterId) => {
    // Optimistic UI
    setProfileStats(prev => ({
      ...prev,
      followers: [...(prev.followers || []), requesterId]
    }));
    setNotifications(prev => prev.map(notif => 
      (['follow_request', 'anonymous_follow_request', 'follow_back_request'].includes(notif.type) && notif.user?._id === requesterId)
        ? { ...notif, type: 'started_following_you' }
        : notif
    ));

    try {
      const res = await fetch(`${API_URL}/api/users/accept/${requesterId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        socket.emit('accept_friend_request', { requesterId });
        fetchProfile();
      }
    } catch (err) { console.error(err); }
  };

  const rejectRequest = async (requesterId) => {
    // Optimistic UI
    setNotifications(prev => prev.filter(notif => notif.user?._id !== requesterId));

    try {
      const res = await fetch(`${API_URL}/api/users/reject/${requesterId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        socket.emit('reject_friend_request', { requesterId });
      }
    } catch (err) { console.error(err); }
  };

  const connectionsSearchTimer = useRef(null);
  const lastConnectionsQuery = useRef('');

  // Fetch the first page of a connections list, optionally filtered server-side by search term.
  const fetchConnectionsPage = async (searchTerm) => {
    const type = connectionsPage.title.toLowerCase();
    const userId = connectionsPage.userId;
    if (!userId) return;
    setConnectionsLoading(true);
    try {
      const params = new URLSearchParams({ type, limit: '20' });
      if (searchTerm) params.append('search', searchTerm);
      const res = await fetch(`${API_URL}/api/users/connections/${userId}?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setConnectionsCursor(data.nextCursor);
        setConnectionsHasMore(data.hasMore);
        setConnectionsPage(prev => ({ ...prev, users: data.users || [] }));
      }
    } catch (err) { console.error(err); } finally {
      setConnectionsLoading(false);
    }
  };

  // Debounced server-side search whenever the connections search box changes.
  useEffect(() => {
    if (activeTab !== 'connections') return;
    const term = connectionsSearch.trim();
    if (term === lastConnectionsQuery.current) return;
    if (connectionsSearchTimer.current) clearTimeout(connectionsSearchTimer.current);
    connectionsSearchTimer.current = setTimeout(() => {
      lastConnectionsQuery.current = term;
      fetchConnectionsPage(term);
    }, 300);
    return () => { if (connectionsSearchTimer.current) clearTimeout(connectionsSearchTimer.current); };
  }, [connectionsSearch, activeTab]);

  const handleConnectionsClick = async (type, userId) => {
    try {
      setConnectionsLoading(true);
      const res = await fetch(`${API_URL}/api/users/connections/${userId}?type=${type}&limit=20`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setConnectionsSearch('');
        lastConnectionsQuery.current = '';
        setConnectionsCursor(data.nextCursor);
        setConnectionsHasMore(data.hasMore);
        setConnectionsPage({
          title: type.charAt(0).toUpperCase() + type.slice(1),
          users: data.users || [],
          // Switching lists via the inline tabs re-enters this function while already
          // on 'connections' — keep the ORIGINAL entry page so Back still lands right.
          returnTab: activeTab === 'connections' ? (connectionsPage.returnTab || 'profile') : (activeTab === 'publicProfile' ? 'publicProfile' : 'profile'),
          userId,
          total: data.total || 0
        });
        setActiveTab('connections');
      } else {
        alert(data.message || "Not authorized to view connections. You must follow this user first.");
      }
    } catch (err) { console.error(err); } finally {
      setConnectionsLoading(false);
    }
  };

  const loadMoreConnections = async () => {
    if (!connectionsHasMore || connectionsLoading || !connectionsCursor) return;
    try {
      setConnectionsLoading(true);
      const type = connectionsPage.title.toLowerCase();
      const params = new URLSearchParams({ type, cursor: connectionsCursor, limit: '20' });
      const term = connectionsSearch.trim();
      if (term) params.append('search', term);
      const res = await fetch(`${API_URL}/api/users/connections/${connectionsPage.userId}?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok) {
        setConnectionsCursor(data.nextCursor);
        setConnectionsHasMore(data.hasMore);
        setConnectionsPage(prev => ({
          ...prev,
          users: [...prev.users, ...data.users]
        }));
      }
    } catch (err) { console.error(err); } finally {
      setConnectionsLoading(false);
    }
  };

  const handleConnectionsScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    if (scrollHeight - scrollTop - clientHeight < 100 && connectionsHasMore && !connectionsLoading) {
      loadMoreConnections();
    }
  };

  const uploadFile = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch(`${API_URL}/api/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 400 && data.message && data.message.includes('Nudity')) {
          setShowNudityWarning(true);
        } else {
          showToastMsg(data.message || 'Upload blocked by moderation policy.', 'error');
        }
        return null;
      }
      return data.url;
    } catch (err) {
      console.error('Upload failed', err);
      showToastMsg('Upload failed. Please try again.', 'error');
      return null;
    }
  };

  const closeStoryCamera = () => {
    if (storyCameraStream) {
      storyCameraStream.getTracks().forEach(track => track.stop());
      setStoryCameraStream(null);
    }
    setStoryCameraOpen(false);
    setStoryCapturedImage(null);
  };
  const openSharedStory = async (storyId, commentId = null) => {
    try {
      const res = await fetch(`${API_URL}/api/stories/${storyId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.stories && data.stories.length > 0) {
        setProfileStoryGroups([{
          user: data.user,
          stories: data.stories
        }]);
        setCurrentStoryUserIndex(0);
        setCurrentStoryIndex(data.storyIndex || 0);
        setStoryProgress(0);
        setStoryPaused(false);
        setStoryViewerActive(true);
        window.history.pushState({ page: 'story-viewer' }, 'Story Viewer', window.location.pathname);
        // Coming from a comment notification: open the comments sheet and jump to that comment.
        if (commentId) {
          setTargetCommentId(String(commentId));
          setStoryPaused(true);
          setShowCommentsModal(true);
        }
      } else {
        showToastMsg('Story is no longer available', 'error');
      }
    } catch (err) {
      console.error(err);
      showToastMsg('Error loading story', 'error');
    }
  };


  const openStoryCamera = async (facing = 'user', captureMode = 'story') => {
    const mode = typeof facing === 'string' ? facing : 'user';
    setCameraMode(captureMode);
    try {
      if (storyCameraStream) {
        storyCameraStream.getTracks().forEach(track => track.stop());
        setStoryCameraStream(null);
      }
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: mode } } });
      } catch (e) {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } });
      }
      
      // Read actual facing mode from track settings (most reliable on Android Chrome)
      const track = stream.getVideoTracks()[0];
      const settings = track && track.getSettings ? track.getSettings() : {};
      const actualFacing = settings.facingMode || mode;
      
      setStoryCameraStream(stream);
      setStoryCameraFacingMode(actualFacing);
      setStoryCameraOpen(true);
      setStoryCapturedImage(null);
    } catch (err) {
      console.error("Camera access denied or unavailable", err);
      const fallbackInput = captureMode === 'avatar' ? avatarFileInputRef.current : storyFileInputRef.current;
      if (fallbackInput) fallbackInput.click();
    }
  };

  const switchStoryCamera = async () => {
    const newMode = storyCameraFacingMode === 'user' ? 'environment' : 'user';
    try {
      if (storyCameraStream) {
        storyCameraStream.getTracks().forEach(track => track.stop());
      }
      
      // Wait for hardware to release the camera fully before requesting new one
      await new Promise(resolve => setTimeout(resolve, 300));
      
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: newMode } } });
      } catch (e) {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: newMode } });
      }
      
      // Read actual facing mode from track settings (most reliable on Android Chrome)
      const track = stream.getVideoTracks()[0];
      const settings = track && track.getSettings ? track.getSettings() : {};
      const actualFacing = settings.facingMode || newMode;
      
      setStoryCameraStream(stream);
      setStoryCameraFacingMode(actualFacing);
    } catch (err) {
      console.error("Camera switch failed", err);
    }
  };

  const captureStoryPhoto = () => {
    if (storyLiveCameraRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = storyLiveCameraRef.current.videoWidth;
      canvas.height = storyLiveCameraRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      
      if (storyCameraFacingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      
      ctx.drawImage(storyLiveCameraRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      setStoryCapturedImage(dataUrl);
    }
  };

  const confirmStoryPhoto = () => {
    if (storyCapturedImage) {
      // Convert Data URL to File object
      const arr = storyCapturedImage.split(',');
      const mime = arr[0].match(/:(.*?);/)[1];
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while(n--){
          u8arr[n] = bstr.charCodeAt(n);
      }
      const file = new File([u8arr], `story_${Date.now()}.jpg`, {type:mime});
      
      const simulatedEvent = {
        target: {
          files: [file]
        }
      };
      
      handleStorySelect(simulatedEvent);
    }
  };

  const handleStorySelect = async (e) => {
    const file = e.target.files[0];
    if (file) {
      if (storyCameraOpen) {
        closeStoryCamera();
      }
      try {
        setStoryFile(file);
        setStoryPreviewUrl(URL.createObjectURL(file));
        setStoryEditorOpen(true);
        setStoryVisibility('everyone');
        setSelectedSongUrl('');
        setStoryCrop({ unit: '%', width: 90, height: 90, x: 5, y: 5 });
        setCompletedStoryCrop(null);
        setIsCroppingStory(true);
        
        const fileType = file.type || '';
        
        if (!fileType.startsWith('video/')) {
          setStoryPreviewSafety('checking');
          
          try {
            const compressedFile = await compressImage(file);
            const formData = new FormData();
            formData.append('file', compressedFile);
            
            const checkRes = await fetch(`${API_URL}/api/check?t=${Date.now()}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: formData
            });
            
            if (checkRes.ok) {
              const checkData = await checkRes.json().catch(() => ({}));
              setStoryPreviewSafety((checkData.isNude || checkData.unsafe || checkData.nudityDetected) ? 'unsafe' : 'safe');
            } else {
              setStoryPreviewSafety('error');
            }
          } catch (err) {
            console.error('Story moderation error:', err);
            setStoryPreviewSafety('error');
          }
        } else {
          setStoryPreviewSafety('safe');
        }
      } catch (err) {
        console.error('Story preview error:', err);
        setStoryPreviewSafety('error');
      }
    }
    e.target.value = '';
  };

  const handleConfirmCrop = async () => {
    if (completedStoryCrop?.width && completedStoryCrop?.height && storyImgRef.current) {
      const croppedFile = await getCroppedImg(storyImgRef.current, completedStoryCrop, storyFile.name);
      if (croppedFile) {
        setStoryFile(croppedFile);
        setStoryPreviewUrl(URL.createObjectURL(croppedFile));
      }
    }
    setIsCroppingStory(false);
  };
const handleStoryUpload = async () => {
    setStoryUploading(true);
    let finalFile = storyFile;
    
    let mediaType = 'image';
    if (storyFile && storyFile.type && storyFile.type.startsWith('video/')) mediaType = 'video';
    
    if (mediaType === 'image') {
      try {
        finalFile = await compressImage(finalFile);
      } catch (err) {
        console.error('Compression failed, using original', err);
      }
    }
    
    const formData = new FormData();
    // Must append fields before file so multer can parse them first
    if (storyPreviewSafety === 'safe') {
      formData.append('bypassNudityCheck', 'true');
    }
    formData.append('file', finalFile);
    
    try {
      const res = await fetch(`${API_URL}/api/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      
      if (!res.ok) {
        console.error('BACKEND UPLOAD ERROR:', data);
        if (res.status === 400 && data.message && data.message.includes('Nudity')) {
          setShowNudityWarning(true);
        } else {
          showToastMsg(data.message || 'Upload blocked by moderation policy.', 'error');
        }
        setStoryUploading(false);
        return;
      }
      
      if (res.ok && data.url) {
        const storyRes = await fetch(`${API_URL}/api/stories`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ 
            mediaUrl: data.url, 
            mediaType,
            visibility: storyVisibility,
            allowedUsers: storyVisibility === 'custom' ? selectedCloseFriends : [],
            songUrl: selectedStorySongData?.audioUrl || selectedSongUrl || null,
            // 👇 Naya complete song object backend ko bhej rahe hain
            song: selectedStorySongData ? {
              audioUrl: selectedStorySongData.audioUrl,
              title: selectedStorySongData.title,
              artist: selectedStorySongData.artist,
              image: selectedStorySongData.image,
              startTime: songTrimSettings.startTime || 0,
              duration: songTrimSettings.durationLimit || 15
            } : null
          })
        });
        
        if (storyRes.ok) {
          setEveryoneStoriesCursor(null);
          setHasMoreEveryoneStories(true);
          await fetchStories();
          await fetcheveryoneStories(true);
          setStoryEditorOpen(false);
          setStoryFile(null);
          
          // ✅ Music states reset
          setSelectedSongUrl('');
          setSelectedStorySongData(null);
          setSongTrimSettings({ startTime: 0, durationLimit: 15 });
          setIsTrimmerActive(false);
          songCancelSnapshotRef.current = null;
          // Hard-stop the looping preview so the song doesn't keep playing after posting.
          if (previewAudioRef.current) { const pa = previewAudioRef.current; pa.ontimeupdate = null; pa.pause(); }

          showToastMsg('Status added successfully!', 'success');
        } else {
          showToastMsg('Failed to save status on server', 'error');
        }
      } else {
        showToastMsg('Image upload failed', 'error');
      }
    } catch (err) {
      console.error('Story upload failed', err);
      showToastMsg('Status upload failed', 'error');
    } finally {
      setStoryUploading(false);
    }
  };

  const handleImageSelect = async (e) => {
    const file = e.target.files[0];
    if (file) {
      try {
        // Safe image, show preview
        setPreviewImage(file);
        setIsViewOnce(false);
        setPreviewType('image');
        
        const fileType = file.type || '';
        
        if (!fileType.startsWith('video/')) {
          setPreviewSafety('checking');
          
          try {
            const compressedFile = await compressImage(file);
            const formData = new FormData();
            formData.append('file', compressedFile);
            
            const checkRes = await fetch(`${API_URL}/api/check?t=${Date.now()}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: formData
            });
            
            if (checkRes.ok) {
              const checkData = await checkRes.json().catch(() => ({}));
              setPreviewSafety((checkData.isNude || checkData.unsafe || checkData.nudityDetected) ? 'unsafe' : 'safe');
            } else {
              setPreviewSafety('error');
            }
          } catch (err) {
            console.error('Chat image moderation error:', err);
            setPreviewSafety('error');
          }
        } else {
          setPreviewSafety('safe');
        }
      } catch (err) {
        console.error('Image select error:', err);
        setPreviewSafety('error');
      }
      
      // Clear inputs to allow re-selection
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const getCroppedImg = (image, crop, fileName) => {
    const canvas = document.createElement('canvas');
    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;
    canvas.width = crop.width * scaleX;
    canvas.height = crop.height * scaleY;
    const ctx = canvas.getContext('2d');

    ctx.drawImage(
      image,
      crop.x * scaleX,
      crop.y * scaleY,
      crop.width * scaleX,
      crop.height * scaleY,
      0,
      0,
      crop.width * scaleX,
      crop.height * scaleY
    );

    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        blob.name = fileName;
        const file = new File([blob], fileName, { type: blob.type });
        resolve(file);
      }, 'image/jpeg', 0.95);
    });
  };
  const compressImage = (file, opts = {}) => {
    return new Promise((resolve, reject) => {
      const fileType = file.type || '';
      const maxDim = opts.maxDim || 1280;
      const quality = opts.quality || 0.72;
      const minBytes = opts.minBytes ?? 1200000;
      // Don't compress small files or non-images (like gifs if they somehow bypass accept)
      if ((file.size < minBytes && !opts.forceResize) || !fileType.startsWith('image/') || fileType === 'image/gif') {
        return resolve(file);
      }
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = event => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = maxDim;
          const MAX_HEIGHT = maxDim;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          
          canvas.toBlob(blob => {
            if (!blob) return reject(new Error('Canvas is empty'));
            const newFile = new File([blob], file.name, {
              type: 'image/jpeg',
              lastModified: Date.now()
            });
            resolve(newFile);
          }, 'image/jpeg', quality);
        };
        img.onerror = error => reject(error);
      };
      reader.onerror = error => reject(error);
    });
  };

  const openAvatarOrStory = (e, targetUser, hasStory) => {
    if (hasStory) return;
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    setAvatarLightbox({
      url: targetUser?.avatarUrl || targetUser?.avatar || '',
      username: targetUser?.username || 'User',
      user: targetUser
    });
  };

  const confirmSendImage = async () => {
    if (previewImage) {
      setIsUploading(true);

      try {
        let fileToUpload = previewImage;
        const previewKey = `${previewImage.name}:${previewImage.size}:${previewImage.lastModified}`;
        if (preparedChatUploadRef.current.key === previewKey && preparedChatUploadRef.current.file) {
          fileToUpload = preparedChatUploadRef.current.file;
        } else {
          try {
            fileToUpload = await compressImage(previewImage, { maxDim: 1280, quality: 0.75, minBytes: 900000 });
          } catch (err) {
            console.warn('Compression failed, falling back to original:', err);
          }
        }
        preparedChatUploadRef.current = { key: null, file: null };

        const url = await uploadFile(fileToUpload);
        setIsUploading(false);
        setPreviewImage(null);
        
        if (url) {
          const tempId = `temp-${Date.now()}`;
          socket.emit('send_message', { 
            tempId,
            senderId: user.id || user._id, 
            receiverId: activeChatUser._id, 
            messageText: '', 
            messageType: 'image', 
            fileUrl: url, 
            replyTo: replyingTo?._id || null,
            isViewOnce: isViewOnce
          });
          
          setMessages(prev => [...prev, { 
            _id: tempId,
            sender: user.id || user._id, 
            receiver: activeChatUser._id, 
            message: '', 
            messageType: 'image',
            fileUrl: url,
            replyTo: replyingTo ? {
              messageId: replyingTo._id,
              messageText: replyingTo.message,
              messageType: replyingTo.messageType,
              senderName: replyingTo.sender === user.id ? 'You' : activeChatUser.username
            } : null,
            isViewOnce: isViewOnce,
            isViewed: false,
            isDelivered: false,
            createdAt: new Date().toISOString() 
          }]);
          
          setReplyingTo(null);
          bumpChatToTop(activeChatUser);
          fetchRecentChats();
        }
      } catch (error) {
        console.error('Error sending image:', error);
        setIsUploading(false);
        setPreviewImage(null);
      }
    }
  };

  const cancelImageSend = () => {
    setPreviewImage(null);
    setIsViewOnce(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      isRecordingCancelledRef.current = false;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        if (isRecordingCancelledRef.current) return;
        const mimeType = mediaRecorderRef.current.mimeType || 'audio/webm';
        const extension = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const file = new File([audioBlob], `audio.${extension}`, { type: mimeType });
        setIsUploading(true);
        const url = await uploadFile(file);
        setIsUploading(false);
        if (url) {
          const tempId = `temp-${Date.now()}`;
          socket.emit('send_message', { tempId, senderId: user.id || user._id, receiverId: activeChatUser._id, messageText: '', messageType: 'audio', fileUrl: url, replyTo: null });
          setMessages(prev => [...prev, { 
            _id: tempId,
            sender: user.id || user._id, 
            receiver: activeChatUser._id, 
            message: '', 
            messageType: 'audio',
            fileUrl: url,
            replyTo: null,
            isDelivered: false,
            createdAt: new Date().toISOString() 
          }]);
          bumpChatToTop(activeChatUser);
          fetchRecentChats();
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (error) {
      console.error('Error starting recording', error);
      alert('Microphone access is required for voice notes.');
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      isRecordingCancelledRef.current = true;
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      clearInterval(timerRef.current);
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      clearInterval(timerRef.current);
      setIsRecording(false);
    }
  };

  // Fresh, self-contained entry into the report modal. Resets every piece of report
  // state so a previous submission (which left isSubmittingReport stuck true) can never
  // disable the button or block closing on the NEXT user you report.
  const openReportModal = (target) => {
    setReportTarget(target);
    setReportReason('Spam / Scams');
    setReportSuccess(false);
    setIsSubmittingReport(false);
    setShowReportModal(true);
  };

  const closeReportModal = () => {
    setShowReportModal(false);
    setReportTarget(null);
    setReportSuccess(false);
    setIsSubmittingReport(false);
    setReportReason('Spam / Scams');
  };

  const handleReportSubmit = async () => {
    if (!reportTarget || isSubmittingReport) return;
    setIsSubmittingReport(true);

    // If reporting an AI companion, simulate success without sending to backend
    if (reportTarget.id && reportTarget.id.toString().startsWith('ai-companion-')) {
      setTimeout(() => {
        setIsSubmittingReport(false);
        setReportSuccess(true);
        setTimeout(closeReportModal, 1600);
      }, 500);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/reports/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          reportedUserId: reportTarget.id,
          reportedUsername: reportTarget.username,
          reason: reportReason
          // chatContext is auto-fetched server-side from encrypted DB messages
        })
      });
      if (res.ok) {
        setIsSubmittingReport(false);
        setReportSuccess(true);
        setTimeout(closeReportModal, 1600);
      } else {
        console.error("Failed to submit report");
        setIsSubmittingReport(false);
      }
    } catch (err) {
      console.error(err);
      setIsSubmittingReport(false);
    }
  };

  // Float a conversation to the top of the chats list immediately (optimistic). The list
  // order is server-driven and only re-fetched after the server ack (~1s later), so without
  // this, going straight back to Chats shows a stale order with an older chat on top.
  const bumpChatToTop = (chat) => {
    if (!chat || !chat._id) return;
    setRecentChats(prev => {
      const id = String(chat._id);
      const idx = prev.findIndex(c => String(c._id) === id);
      if (idx === 0) return prev; // already at the top
      if (idx > 0) {
        const copy = prev.slice();
        const [item] = copy.splice(idx, 1);
        copy.unshift(item);
        return copy;
      }
      // Brand-new conversation not in the list yet -> add it at the top.
      return [{ _id: chat._id, username: chat.username, avatarUrl: chat.avatarUrl }, ...prev];
    });
  };

  const mentionMatch = useMemo(() => {
    if (typeof newMessage !== "string") return null;
    const m = newMessage.match(/(?:^|\s)@([A-Za-z0-9_.-]{0,30})$/);
    return m ? m[1].toLowerCase() : null;
  }, [newMessage]);

  const mentionCandidates = useMemo(() => {
    if (mentionMatch === null) return [];
    const pool = Array.isArray(userConnections) ? userConnections : [];
    return pool
      .filter((u) => {
        const uname = (u?.username || u?.name || "").toLowerCase();
        return uname && uname.includes(mentionMatch);
      })
      .slice(0, 6);
  }, [mentionMatch, userConnections]);

  const handleSelectMention = useCallback((username) => {
    if (!username) return;
    setNewMessage((prev) => {
      const replaced = prev.replace(/(?:^|\s)@[A-Za-z0-9_.-]{0,30}$/, (full) => {
        const leadingSpace = full.startsWith(" ") || full.startsWith("\n") ? full[0] : "";
        return `${leadingSpace}@${username} `;
      });
      return replaced === prev ? `${prev}@${username} ` : replaced;
    });
  }, []);

  const resolveMentionUser = useCallback((username) => {
    if (!username) return null;
    const target = username.toLowerCase();
    const fromMsgs = (Array.isArray(messages) ? messages : [])
      .map((m) => m?.sender || m?.user || m?.author || null)
      .filter(Boolean);
    const pool = [
      ...(Array.isArray(userConnections) ? userConnections : []),
      ...fromMsgs,
      activeChatUser,
      user,
    ].filter(Boolean);
    return pool.find((u) => (u?.username || "").toLowerCase() === target) || null;
  }, [userConnections, messages, activeChatUser, user]);

  const handleMentionClick = useCallback(async (username, resolvedUser = null) => {
    if (!username) return;
    const targetUser = resolvedUser || resolveMentionUser(username);
    const targetId = targetUser?._id || targetUser?.id;

    if (targetId) {
      setPublicProfileData({ ...(targetUser || {}), _id: targetId, username, isLoading: true });
      setActiveTab("publicProfile");
      if (typeof viewPublicProfile === "function") {
        viewPublicProfile(targetId);
      }
      return;
    }

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/api/users/search?q=${encodeURIComponent(username)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data?.users || []);
        const match = list.find((u) => (u?.username || "").toLowerCase() === username.toLowerCase()) || list[0];
        const foundId = match?._id || match?.id;
        if (foundId) {
          setPublicProfileData({ ...match, _id: foundId, isLoading: true });
          setActiveTab("publicProfile");
          if (typeof viewPublicProfile === "function") {
            viewPublicProfile(foundId);
          }
          return;
        }
      }
    } catch {}

    if (typeof openChatById === "function") {
      openChatById(username);
    }
  }, [resolveMentionUser, setActiveTab, setPublicProfileData]);

  const handleSendMessage = (e, textOverride = null) => {
    e.preventDefault();
    const textToSend = textOverride !== null ? textOverride : newMessage;
    if (!textToSend.trim() || !activeChatUser || !socket) return;
    
    if (chatTypingTimeoutRef.current) clearTimeout(chatTypingTimeoutRef.current);
    socket.emit('typing_status', { senderId: user.id, receiverId: activeChatUser._id, isTyping: false });
    
    const replyToObj = replyingTo ? {
      messageId: replyingTo._id,
      messageText: replyingTo.message,
      messageType: replyingTo.messageType,
      senderName: replyingTo.sender === user.id ? 'You' : activeChatUser.username
    } : null;

    const tempId = `temp-${Date.now()}`;
    const msgData = { tempId, senderId: user.id || user._id, receiverId: activeChatUser._id, messageText: textToSend, messageType: 'text', fileUrl: null, replyTo: replyToObj };
    socket.emit('send_message', msgData);
    
    // Optimistic UI update
    setMessages(prev => [...prev, { 
      _id: tempId,
      sender: user.id || user._id, 
      receiver: activeChatUser._id, 
      message: textToSend,
      replyTo: replyToObj,
      messageType: 'text',
      isDelivered: false,
      createdAt: new Date().toISOString()
    }]);

    // Optimistically float this conversation to the TOP of the chats list the instant the
    // send is tapped (see bumpChatToTop).
    bumpChatToTop(activeChatUser);
    
    // Optional: Only clear state if it's being used
    if (textOverride === null) setNewMessage('');
    setReplyingTo(null);
  };

  // Add / toggle-off a reaction on a message. Reacting with the emoji you already
  // used removes it; a different emoji replaces it. Updates the UI immediately and
  // syncs to the partner over the socket (message_reaction -> message_reaction_updated).
  const toggleReaction = (msg, emoji) => {
    if (!socket || !msg || msg.isDeletedForEveryone) return;
    const uid = String(user.id || user._id);
    const existing = (msg.reactions || []).find(r => String(r.userId) === uid);
    const removing = existing && existing.emoji === emoji;
    setMessages(prev => prev.map(m => {
      if (m._id !== msg._id) return m;
      let reactions = (m.reactions || []).filter(r => String(r.userId) !== uid);
      if (!removing) reactions = [...reactions, { userId: uid, emoji }];
      return { ...m, reactions };
    }));
    socket.emit('message_reaction', { messageId: msg._id, emoji: removing ? '' : emoji, userId: uid });
    if (navigator.vibrate) navigator.vibrate(removing ? 0 : 20);
    setContextMenu({ visible: false, msgId: null, isSender: false });
  };

  const handleLongPress = (msg) => {
    setContextMenu({
      visible: true,
      msgId: msg._id,
      isSender: msg.sender === user.id
    });
  };

  const deleteMessage = (type) => {
    if (contextMenu.msgId && socket) {
      socket.emit('delete_message', { messageId: contextMenu.msgId, type, userId: user.id });
      
      // Optimistic UI update for instant feedback
      setMessages(prev => {
        if (type === 'everyone') {
          return prev.map(m => m._id === contextMenu.msgId ? { ...m, isDeletedForEveryone: true, message: '🚫 This message was deleted', messageType: 'text' } : m);
        } else {
          return prev.filter(m => m._id !== contextMenu.msgId);
        }
      });
    }
    setContextMenu({ visible: false, msgId: null, isSender: false });
  };

  const sendScreenshotNotification = () => {
    if (activeTab === 'messages' && activeChatUser && socket) {
      const tempId = `temp-${Date.now()}`;
      const msgData = { 
        tempId, 
        senderId: user.id || user._id, 
        receiverId: activeChatUser._id, 
        messageText: '📸 Took a screenshot', 
        messageType: 'screenshot', 
        fileUrl: null, 
        replyTo: null 
      };
      socket.emit('send_message', msgData);
      setMessages(prev => [...prev, { 
        _id: tempId,
        sender: user.id, 
        receiver: activeChatUser._id, 
        message: '📸 Took a screenshot', 
        replyTo: null,
        messageType: 'screenshot',
        isDelivered: false,
        createdAt: new Date().toISOString()
      }]);
    }
  };

  // Long-press / swipe-to-reply. NOTE: this used to fire sendScreenshotNotification()
  // whenever 3+ fingers touched a bubble. A browser cannot observe an OS screenshot,
  // so that was a guess - and a wrong one: a normal 3-finger touch, palm touch or
  // pinch announced "📸 took a screenshot" in the chat. Screenshot notices now come
  // only from the real capture events below (PrintScreen / Mac shortcuts).
  const handleTouchStart = (e, msg) => {
    // Ignore secondary fingers so multi-touch never starts a ghost swipe/long-press.
    if (e.touches && e.touches.length !== 1) {
      if (pressTimerRef.current) { clearTimeout(pressTimerRef.current); pressTimerRef.current = null; }
      swipeStartX.current = null;
      setSwipeMsgId(null);
      return;
    }
    swipeStartX.current = e.touches[0].clientX;
    setSwipeMsgId(msg._id);
    pressTimerRef.current = setTimeout(() => {
      handleLongPress(msg);
      swipeStartX.current = null;
      setSwipeMsgId(null);
    }, 600); // 600ms for long press
  };

  const handleTouchMove = (e, msg, isSent) => {
    if (!swipeStartX.current) return;
    // Only a single-finger drag counts as a swipe-to-reply gesture.
    if (!e.touches || e.touches.length !== 1) return;
    const currentX = e.touches[0].clientX;
    const diff = currentX - swipeStartX.current;

    if (pressTimerRef.current && Math.abs(diff) > 10) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    
    // Swipe direction logic: Sent messages swipe left (-), Received messages swipe right (+)
    if ((isSent && diff < 0 && diff > -100) || (!isSent && diff > 0 && diff < 100)) {
      swipeCurrentX.current = diff;
      const el = document.getElementById(`msg-bubble-${msg._id}`);
      if (el) el.style.transform = `translateX(${diff}px)`;
    }
  };

  const handleTouchEnd = (e, msg, isSent) => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    // Double-tap = like. Only counts a clean tap (no swipe, no long-press fired).
    if (swipeCurrentX.current === null) {
      const now = Date.now();
      if (lastTapRef.current.msgId === msg._id && now - lastTapRef.current.time < 300) {
        toggleReaction(msg, DEFAULT_REACTION);
        lastTapRef.current = { time: 0, msgId: null };
      } else {
        lastTapRef.current = { time: now, msgId: msg._id };
      }
    } else {
      lastTapRef.current = { time: 0, msgId: null };
    }
    if (swipeCurrentX.current !== null) {
      const diff = swipeCurrentX.current;
      // Threshold 50px
      if (Math.abs(diff) > 50) {
        setReplyingTo(msg);
        if (navigator.vibrate) navigator.vibrate(50);
      }
      const el = document.getElementById(`msg-bubble-${msg._id}`);
      if (el) {
        el.style.transition = 'transform 0.2s';
        el.style.transform = `translateX(0px)`;
        setTimeout(() => { if (el) el.style.transition = ''; }, 200);
      }
    }
    swipeStartX.current = null;
    swipeCurrentX.current = null;
    setSwipeMsgId(null);
  };

  const logCallMessage = (targetId, messageText) => {
    const tempId = `temp-call-${Date.now()}`;
    const msgData = {
      tempId,
      senderId: user.id || user._id,
      receiverId: targetId,
      messageText: messageText
    };
    socket.emit('send_message', msgData);
    
    if (activeChatUser && activeChatUser._id === targetId) {
      setMessages(prev => [...prev, {
        _id: tempId,
        sender: user.id || user._id,
        receiver: targetId,
        message: messageText,
        isDelivered: false,
        createdAt: new Date().toISOString()
      }]);
    }
  };

  const finalizeCallLog = () => {
    if (isCallerRef.current && activeCallTargetRef.current) {
      if (callStartTimeRef.current) {
        const dur = Math.floor((Date.now() - callStartTimeRef.current) / 1000);
        const m = Math.floor(dur / 60);
        const s = dur % 60;
        const durStr = m > 0 ? `${m}m ${s}s` : `${s}s`;
        logCallMessage(activeCallTargetRef.current, `📞 Call Ended (${durStr})`);
      } else {
        logCallMessage(activeCallTargetRef.current, '📞 Call Ended');
      }
    }
    isCallerRef.current = false;
    callStartTimeRef.current = null;
    activeCallTargetRef.current = null;
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
  };

  const formatMessageDateSeparator = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  };

  const formatSeenTime = (dateStr) => {
    if (!dateStr) return 'Seen';
    const date = new Date(dateStr);
    const diffInSeconds = Math.floor((new Date() - date) / 1000);
    
    if (diffInSeconds < 60) return 'Seen just now';
    
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return diffInMinutes === 1 ? `Seen 1 minute ago` : `Seen ${diffInMinutes} minutes ago`;
    
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return diffInHours === 1 ? `Seen 1 hour ago` : `Seen ${diffInHours} hours ago`;
    
    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) return diffInDays === 1 ? `Seen 1 day ago` : `Seen ${diffInDays} days ago`;
    
    const diffInWeeks = Math.floor(diffInDays / 7);
    if (diffInWeeks < 4) return diffInWeeks === 1 ? `Seen 1 week ago` : `Seen ${diffInWeeks} weeks ago`;
    
    const diffInMonths = Math.floor(diffInDays / 30);
    if (diffInMonths < 12) return diffInMonths === 1 ? `Seen 1 month ago` : `Seen ${diffInMonths} months ago`;
    
    const diffInYears = Math.floor(diffInDays / 365);
    if (diffInYears === 1) return `Seen 1 year ago`;
    return `Seen ${diffInYears} years ago`;
  };

  const startChatWithUser = (targetUser) => {
    setActiveChatUser(targetUser);
    setMessages([]);
    setActiveTab('messages');
    setUnreadMessages(prev => ({...prev, [targetUser._id]: 0})); // Reset unread
    setPartnerTyping(false);
    setShowSettingsModal(false);
    setShowInnerSettingsModal(false);
    setShowNotificationsModal(false);
    setShowMyProfileModal(false);
    setShowCloseFriendsModal(false);
    // Messages are loaded by the activeChatUser effect (single, race-guarded source).
    fetchBlockedUsers();
    if (socket) {
      socket.emit('mark_all_read', { senderId: targetUser._id, receiverId: user.id });
    }
    // Clear push notifications when entering a chat
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        if (reg.active) reg.active.postMessage({ type: 'CLEAR_NOTIFICATIONS' });
      }).catch(() => {});
    }
    window.history.pushState({ view: 'chat' }, '', '');
  };

  // Notification deep-link: tapping a message notification (FCM or web push) lands the
  // user straight in that conversation. The target arrives through three paths:
  //  (a) ?chat=<id> URL param  — web-push click when the app was not already open,
  //  (b) 'twelo-push-navigate' — native tap while the JS process is alive,
  //  (c) PENDING_PUSH_URL_KEY  — native cold start (stored by nativePush before boot).
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const openChatById = (chatId) => {
      if (!chatId || String(chatId) === String(user?.id)) return;
      fetch(`${API_URL}/api/users/public_profile/${chatId}`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => (r.ok ? r.json() : null))
        .then(pu => {
          if (cancelled || !pu || pu.locked || pu.isDeleted) return;
          startChatWithUser({ ...pu, _id: String(pu._id || chatId) });
        })
        .catch(() => {});
    };
    const consume = () => {
      let stored = null;
      try { stored = localStorage.getItem(PENDING_PUSH_URL_KEY); if (stored) localStorage.removeItem(PENDING_PUSH_URL_KEY); } catch (e) {}
      const m = `${window.location.search || ''}`.match(/[?&]chat=([^&]+)/) || (stored ? `${stored}`.match(/chat=([^&]+)/) : null);
      if (m) {
        openChatById(decodeURIComponent(m[1]));
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
      }
    };
    // Small delay so the socket/login effects settle before the chat opens.
    const t = setTimeout(consume, 800);
    window.addEventListener('twelo-push-navigate', consume);
    // Web push: an already-open tab gets the target posted by the service worker on click.
    const onSwMsg = (ev) => {
      if (ev.data && ev.data.type === 'PUSH_NAVIGATE' && ev.data.url) {
        try { localStorage.setItem(PENDING_PUSH_URL_KEY, String(ev.data.url)); } catch (e) {}
        consume();
      }
    };
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', onSwMsg);
    return () => {
      cancelled = true; clearTimeout(t);
      window.removeEventListener('twelo-push-navigate', consume);
      if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('message', onSwMsg);
    };
  }, [token]);

  // --- WebRTC System with Camera permission error handling ---

  const requestMediaPermissions = async (isVideo, facingMode = currentFacingMode) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("Error: Browser does not support media devices. (Are you using HTTP instead of HTTPS?)");
      throw new Error("MediaDevices not supported");
    }
    try {
      const constraints = {
        audio: true,
        video: isVideo ? { facingMode: { ideal: facingMode } } : false
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return stream;
    } catch (error) {
      console.error('Media permission error:', error);
      alert(`Call Error: ${error.name} - ${error.message}. (Hardware missing, or blocked by OS/Browser)`);
      throw error;
    }
  };

  const callUser = async (targetUserId, targetUsername, targetAvatar, isVideo) => {
    setIsVideoCall(isVideo);
    setCalling(true);
    setCallActive(true);
    setCallerName(targetUsername);
    setCallerAvatar(targetAvatar);
    setCallerId(targetUserId);
    isCallerRef.current = true;
    isCallAcceptedRef.current = false;
    activeCallTargetRef.current = targetUserId;

    if (ringtoneOutRef.current) {
      ringtoneOutRef.current.currentTime = 0;
      ringtoneOutRef.current.play()?.catch(e => console.log('Audio autoplay prevented'));
    }

    try {
      const stream = await requestMediaPermissions(isVideo);
      localStreamRef.current = stream;
      if (myVideoRef.current) {
        myVideoRef.current.srcObject = stream;
        myVideoRef.current.play()?.catch(e => console.error('Local video play error:', e));
      }

      const peer = new Peer({ 
        initiator: true, 
        trickle: true, 
        stream: stream,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
            { urls: 'stun:global.stun.twilio.com:3478' },
            { urls: 'turn:a.relay.metered.ca:80', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turn:a.relay.metered.ca:80?transport=tcp', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turn:a.relay.metered.ca:443', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turns:a.relay.metered.ca:443?transport=tcp', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' }
          ]
        }
      });

      logCallMessage(targetUserId, isVideo ? '📞 Started a Video Call' : '📞 Started a Voice Call');

      peer.on('signal', (data) => {
        socket.emit('call_user', {
          userToCall: targetUserId,
          signalData: data,
          from: user.id || user._id,
          fromUsername: user.username,
          fromAvatar: user.avatarUrl,
          isVideo: isVideo
        });
      });

      peer.on('stream', (remoteStream) => {
        setRemoteStreamState(remoteStream);
      });

      peer.on('close', () => {
        if (connectionRef.current && endCallQuietlyRef.current) endCallQuietlyRef.current();
      });

      peer.on('error', (err) => {
        console.log('Peer event in callUser:', err?.message || err);
        if (connectionRef.current && endCallQuietlyRef.current) endCallQuietlyRef.current();
      });

      connectionRef.current = peer;
      
      callTimeoutRef.current = setTimeout(() => {
        endCall();
      }, 60000);
    } catch (error) {
      console.error(error);
      alert('Call setup failed: ' + error.message);
      handleEndCallQuietly();
    }
  };

  const acceptCall = async () => {
    setReceivingCall(false);
    setCallAccepted(true);
    setCallActive(true);
    isCallerRef.current = false;
    callStartTimeRef.current = Date.now();
    if (ringtoneInRef.current) {
      ringtoneInRef.current.pause();
      ringtoneInRef.current.currentTime = 0;
    }

    try {
      const stream = await requestMediaPermissions(isVideoCall);
      localStreamRef.current = stream;
      if (myVideoRef.current) {
        myVideoRef.current.srcObject = stream;
        myVideoRef.current.play()?.catch(e => console.error('Local video play error:', e));
      }

      const peer = new Peer({ 
        initiator: false, 
        trickle: true, 
        stream: stream,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
            { urls: 'stun:global.stun.twilio.com:3478' },
            { urls: 'turn:a.relay.metered.ca:80', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turn:a.relay.metered.ca:80?transport=tcp', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turn:a.relay.metered.ca:443', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' },
            { urls: 'turns:a.relay.metered.ca:443?transport=tcp', username: 'e8dd65b92f6daa8a0f279a8c', credential: '2VnE1hXNPHqOIUkd' }
          ]
        }
      });

      peer.on('signal', (data) => {
        console.log(`[acceptCall] Emitting answer_call to ${callerId}, signal type:`, data.type || 'ICE candidate');
        socket.emit('answer_call', { to: callerId, toSocketId: callerSocketId, signal: data });
      });

      peer.on('stream', (remoteStream) => {
        setRemoteStreamState(remoteStream);
      });

      peer.on('close', () => {
        if (connectionRef.current && endCallQuietlyRef.current) endCallQuietlyRef.current();
      });

      peer.on('error', (err) => {
        console.log('Peer event in acceptCall:', err?.message || err);
        if (connectionRef.current && endCallQuietlyRef.current) endCallQuietlyRef.current();
      });

      peer.signal(callerSignal);
      // Signal any ICE candidates that arrived before the call was accepted
      if (callerCandidatesRef.current) {
        callerCandidatesRef.current.forEach(c => peer.signal(c));
        callerCandidatesRef.current = [];
      }
      connectionRef.current = peer;
    } catch (error) {
      console.error(error);
      alert('Call accept failed: ' + error.message);
      declineCall();
    }
  };

  const declineCall = () => {
    socket.emit('end_call', { to: callerId, toSocketId: callerSocketId });
    setReceivingCall(false);
    handleEndCallQuietly();
  };

  const endCall = () => {
    socket.emit('end_call', { to: callerId, toSocketId: callerSocketId });
    finalizeCallLog();
    handleEndCallQuietly();
  };

  const handleEndCallQuietly = () => {
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
    setCallActive(false);
    setCalling(false);
    setReceivingCall(false);
    setCallAccepted(false);
    isCallAcceptedRef.current = false;
    setIsAudioMuted(false);
    setIsVideoOff(false);
    setRemoteStreamState(null);
    setCallerSignal(null);
    setCallerSocketId(null);
    callerCandidatesRef.current = [];
    if (ringtoneInRef.current) { 
      ringtoneInRef.current.pause(); 
      ringtoneInRef.current.currentTime = 0; 
      ringtoneInRef.current.src = '';
      setTimeout(() => { if (ringtoneInRef.current) ringtoneInRef.current.src = '/incoming.wav'; }, 500);
    }
    if (ringtoneOutRef.current) { 
      ringtoneOutRef.current.pause(); 
      ringtoneOutRef.current.currentTime = 0; 
      ringtoneOutRef.current.src = '';
      setTimeout(() => { if (ringtoneOutRef.current) ringtoneOutRef.current.src = '/ringtone.wav'; }, 500);
    }
    // Destroy peer connection safely — grab ref first, null it, then destroy
    const peer = connectionRef.current;
    connectionRef.current = null;
    if (peer) { try { peer.destroy(); } catch(e) {} }
    if (localStreamRef.current) { localStreamRef.current.getTracks().forEach(t => t.stop()); localStreamRef.current = null; }
  };

  // Keep ref up to date so socket handlers always use the freshest version
  // eslint-disable-next-line react-hooks/exhaustive-deps
  endCallQuietlyRef.current = handleEndCallQuietly;

  const toggleAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioMuted(!audioTrack.enabled);
      }
    }
  };

  const switchCamera = async () => {
    if (!isVideoCall || !localStreamRef.current || !connectionRef.current) return;
    try {
      const newMode = currentFacingMode === 'user' ? 'environment' : 'user';

      // ✅ FIX: Pehle purana track stop karo, PHIR naya stream maango
      // Agar purana track chal raha hai to browser NotReadableError deta hai
      const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldVideoTrack) {
        oldVideoTrack.stop(); // Hardware release karo pehle
        localStreamRef.current.removeTrack(oldVideoTrack);
      }

      // Hardware properly release ho sake isliye thoda wait karo
      await new Promise(resolve => setTimeout(resolve, 300));

      let newStream;
      try {
        // Pehle ideal facingMode ke saath try karo
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: false, // Audio track pehle se hai, dobara mat lo
          video: { facingMode: { ideal: newMode } }
        });
      } catch (err) {
        // Agar ideal constraint fail ho to exact try karo
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { exact: newMode } }
          });
        } catch (err2) {
          // Last resort: bina facingMode ke maango
          newStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: true
          });
        }
      }

      const newVideoTrack = newStream.getVideoTracks()[0];

      if (newVideoTrack) {
        // Naya track existing stream mein add karo
        localStreamRef.current.addTrack(newVideoTrack);

        // WebRTC connection mein track replace karo
        const sender = connectionRef.current._pc &&
          connectionRef.current._pc.getSenders &&
          connectionRef.current._pc.getSenders().find(s => s.track && s.track.kind === 'video');

        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        } else {
          // Fallback: simple-peer replaceTrack
          try {
            connectionRef.current.replaceTrack(
              localStreamRef.current.getVideoTracks().find(t => t !== newVideoTrack) || newVideoTrack,
              newVideoTrack,
              localStreamRef.current
            );
          } catch (replaceErr) {
            console.warn('replaceTrack fallback also failed:', replaceErr);
          }
        }

        if (myVideoRef.current) {
          myVideoRef.current.srcObject = localStreamRef.current;
        }
        setCurrentFacingMode(newMode);
      }
    } catch (e) {
      console.error('Failed to switch camera:', e);
      // User ko friendly message dikhao sirf agar zaruri ho
      if (e.name === 'NotReadableError' || e.name === 'NotAllowedError') {
        alert(`Camera switch failed: ${e.name} — Please check camera permissions or try again.`);
      }
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  const downloadMedia = async (url) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = url.split('/').pop() || 'download';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error('Download failed:', error);
    }
  };

  useEffect(() => {
    if (activeTab === 'notifications') {
      setUnreadNotifsCount(0);
      // Mark as read in backend
      fetch(`${API_URL}/api/users/notifications/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(e => console.error(e));
    }
  }, [activeTab]);

  // Screenshot Detection
  useEffect(() => {
    // Only genuine capture actions are reported. On mobile the browser sandbox
    // exposes no screenshot event at all, so nothing is announced there rather
    // than guessing from touch patterns (which produced false "took a screenshot"
    // messages for a plain 3-finger touch).
    const handleKeyUp = (e) => {
      const isPrintScreen = e.key === 'PrintScreen';
      const isMacScreenshot = e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === '5' || e.key === 'S' || e.key === 's');
      if (isPrintScreen || isMacScreenshot) {
        sendScreenshotNotification();
      }
    };

    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('keydown', handleKeyUp);
    
    return () => {
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('keydown', handleKeyUp);
    };
  }, [activeTab, activeChatUser, socket, user]);

  useEffect(() => {
    if (storyCameraOpen && storyCameraStream && storyLiveCameraRef.current) {
      storyLiveCameraRef.current.srcObject = storyCameraStream;
    }
  }, [storyCameraOpen, storyCameraStream]);

  useEffect(() => {
    if (callActive) {
      if (myVideoRef.current && localStreamRef.current) {
        if (myVideoRef.current.srcObject !== localStreamRef.current) {
          myVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      if (userVideoRef.current && remoteStreamState) {
        if (userVideoRef.current.srcObject !== remoteStreamState) {
          userVideoRef.current.srcObject = remoteStreamState;
        }
        if (userVideoRef.current.paused) {
          const playPromise = userVideoRef.current.play();
          if (playPromise !== undefined) {
            playPromise.catch(e => console.log('Remote play prevented:', e.message));
          }
        }
      }
    }
  }, [swapVideo, callActive, callAccepted, remoteStreamState]);

  const handleGlobeClick = useCallback(() => {
    // Add light haptic feedback (vibration) for mobile users
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(70); // 70ms light vibration (increased slightly)
    }

    if (!globeStatus.isEnabled) {
      const now = new Date();
      const enableTime = globeStatus.enableAt ? new Date(globeStatus.enableAt) : null;
      if (!enableTime || now < enableTime) {
         setShowGlobeOfflineModal(true);
         return;
      }
    }

    if (!isSearchingRandom) {
      if (genderFilter !== 'any' && coins < 2) {
        showToastMsg("Need 2 coins for the gender filter \u2014 searching without it.", 'error');
      }
      setIsSearchingRandom(true);
      setMatchWaiting(false);
      setRandomSearchTimer(3);
      setMatchFailed(false);
    } else {
      setIsSearchingRandom(false);
      setMatchWaiting(false);
      if (socket) socket.emit('cancel_search', user.id);
    }
  }, [isSearchingRandom, genderFilter, coins, socket, user, globeStatus]);

  const handleGlobeClickRef = useRef(handleGlobeClick);
  useEffect(() => {
    handleGlobeClickRef.current = handleGlobeClick;
  }, [handleGlobeClick]);

  const handleSendAnonymousMessage = (e, textOverride = null) => {
    e.preventDefault();
    const textToSend = textOverride !== null ? textOverride : newMessage;
    if (!textToSend.trim() || !anonymousRoomId || !socket || !isAnonymousChatActive) return;
    
    const msg = {
      _id: `temp-${Date.now()}`,
      message: textToSend,
      senderSocket: socket.id,
      isMine: true,
      createdAt: new Date().toISOString()
    };
    
    socket.emit('send_anonymous_message', { roomId: anonymousRoomId, messageText: textToSend });
    socket.emit('send_anonymous_typing', { roomId: anonymousRoomId, isTyping: false });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    setAnonymousMessages(prev => [...prev, msg]);
    // Optional: Only clear state if it's being used
    if (textOverride === null) setNewMessage('');
  };

  const handleSendAnonymousFriendRequest = async () => {
    if (coins < 5) {
      showToastMsg("Not enough coins! You need 5 coins.", 'error');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/users/anonymous_follow/${anonymousPartnerId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setCoins(data.coinsLeft);
        if (socket) socket.emit('send_friend_request', { targetUserId: anonymousPartnerId });
        showToastMsg("Request Sent!", 'coin');
      } else {
        showToastMsg(data.message || "Could not send request.", 'error');
      }
    } catch (err) { 
      console.error(err); 
      showToastMsg("Error sending request. Please check your connection.", 'error');
    }
  };

  // Show a full-screen Adsterra interstitial when a stranger chat ends/skips.
  // Rate-limited (max one per 45s) so users are not spammed between every match.
  const maybeShowInterstitial = () => {
    const now = Date.now();
    if (now - lastInterstitialRef.current < 45000) return;
    lastInterstitialRef.current = now;
    setShowInterstitial(true);
  };

  const handleLeaveAnonymousChat = () => {
    if (socket && anonymousRoomId) {
      socket.emit('leave_anonymous_chat', { roomId: anonymousRoomId });
    }
    setAnonymousRoomId(null);
    setAnonymousPartnerId(null);
    setAnonymousPartnerName('Stranger');
    setIsAiCompanion(false);
    setIsAnonymousChatActive(false);
    setActiveTab('home');
    maybeShowInterstitial();
  };

  // ── Android hardware BACK button ───────────────────────────────────────────
  // Stops two ad-revenue leaks: (1) backing out of a stranger chat used to skip the
  // interstitial entirely — now it runs the same leave flow that fires the ad; (2)
  // pressing back WHILE an ad/reward modal is up used to dismiss it — that press is
  // now swallowed until the ad's own close control is used.
  const adGuardRefs = useRef({ showInterstitial: false, showAdModal: false, anonActive: false, leave: null });
  adGuardRefs.current.showInterstitial = showInterstitial;
  adGuardRefs.current.showAdModal = showAdModal;
  adGuardRefs.current.anonActive = isAnonymousChatActive;
  adGuardRefs.current.leave = handleLeaveAnonymousChat;
  // Shared with the pop-state (web / history.back) handler above.
  leaveAnonymousChatRef.current = handleLeaveAnonymousChat;
  adOverlayRef.current = showInterstitial || showAdModal;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let cancelled = false;
    let handle = null;
    App.addListener('backButton', () => {
      const r = adGuardRefs.current;
      if (r.showInterstitial || r.showAdModal) {
        if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(40);
        return; // block back so the ad can't be skipped
      }
      if (r.anonActive) {
        r.leave?.(); // leaving a chat via back still triggers the interstitial
        return;
      }
      window.history.back(); // otherwise keep normal in-app navigation
    }).then((h) => {
      if (cancelled) h.remove();
      else handle = h;
    }).catch((e) => console.error('backButton listener failed', e));
    return () => { cancelled = true; if (handle) handle.remove(); };
  }, []);

  // End the current stranger chat and immediately start looking for a new one
  const handleSkipAnonymousChat = () => {
    if (socket && anonymousRoomId) {
      socket.emit('leave_anonymous_chat', { roomId: anonymousRoomId });
    }
    setAnonymousRoomId(null);
    setAnonymousPartnerId(null);
    setAnonymousPartnerName('Stranger');
    setIsAiCompanion(false);
    setIsAnonymousChatActive(false);
    setAnonymousMessages([]);
    setActiveTab('home');
    // A fresh search always proceeds. If the gender filter can't be afforded the
    // server searches unfiltered (so the user still lands on the admin board).
    if (genderFilter !== 'any' && coins < 2) {
      showToastMsg("Need 2 coins for the gender filter \u2014 searching without it.", 'error');
    }
    maybeShowInterstitial();
    setIsSearchingRandom(true);
    setRandomSearchTimer(3);
    setMatchFailed(false);
  };

  // Globe removed — replaced by Match button

  const timeSince = (date) => {
    if (!date) return 'a while ago';
    const seconds = Math.floor((new Date() - new Date(date)) / 1000);
    let interval = seconds / 31536000;
    if (interval > 1) return Math.floor(interval) + " years ago";
    interval = seconds / 2592000;
    if (interval > 1) return Math.floor(interval) + " months ago";
    interval = seconds / 86400;
    if (interval > 1) return Math.floor(interval) + " days ago";
    interval = seconds / 3600;
    if (interval > 1) return Math.floor(interval) + " hours ago";
    interval = seconds / 60;
    if (interval > 1) return Math.floor(interval) + " minutes ago";
    return Math.floor(seconds) + " seconds ago";
  };

  const markNotifRead = (notifId) => {
    const target = notifications.find(n => n._id === notifId);
    if (target && !target.read) {
      setUnreadNotifsCount(c => Math.max(0, c - 1));
      setNotifications(prev => prev.map(n => n._id === notifId ? { ...n, read: true } : n));
    }
  };

  const markAllNotificationsRead = async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    setUnreadNotifsCount(0);
    try {
      await fetch(`${API_URL}/api/users/notifications/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (e) { console.error(e); }
  };

  // Render **bold** segments as React nodes (avoids dangerouslySetInnerHTML).
  const renderRichText = (text) => {
    if (!text) return text;
    return String(text).split('**').map((part, i) => (
      i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>
    ));
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'wallet':
        return (
          <div className="search-container" style={{ paddingBottom: '80px', maxWidth: '600px', margin: '0 auto' }}>
            <div className="search-header" style={{ padding: '20px', borderBottom: '1px solid #333', display: 'flex', alignItems: 'center', gap: '15px' }}>
              <button 
                onClick={() => setActiveTab('home')}
                style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <ChevronLeft size={24} />
              </button>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>My Wallet</h2>
            </div>
            
            <div style={{ padding: '30px 20px', textAlign: 'center' }}>
              <div style={{ background: 'linear-gradient(135deg, #222, #111)', padding: '40px 20px', borderRadius: '20px', border: '1px solid #333', boxShadow: '0 10px 30px rgba(0,0,0,0.5)', marginBottom: '30px' }}>
                <CoinSVG size={64} style={{ marginBottom: '15px' }} />
                <h1 style={{ margin: 0, fontSize: '3rem', color: '#ffd700', textShadow: '0 2px 10px rgba(255,215,0,0.3)' }}>{parseFloat(coins || 0).toFixed(1)}</h1>
                <p style={{ color: '#aaa', marginTop: '10px' }}>Total Twelo Coins</p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/?ref=${user?.uniqueId}`;
                    if (navigator.share) {
                      navigator.share({ title: 'Join me on Twelo!', text: 'Join Twelo and earn rewards!', url });
                    } else {
                      navigator.clipboard.writeText(url);
                      alert('Referral Link Copied! Share it with friends to earn 20 coins when they sign up.');
                    }
                  }}
                  style={{ background: 'var(--brand-blue)', color: '#fff', border: 'none', padding: '15px', borderRadius: '12px', fontSize: '1.05rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
                >
                  <Share2 size={20} /> Share & Earn 20 Coins
                </button>
                
                <button 
                  onClick={handleWatchAd}
                  style={{ background: 'var(--insta-gradient)', color: '#fff', border: '1px solid #444', padding: '15px', borderRadius: '12px', fontSize: '1.05rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
                >
                  <Play size={20} /> Watch Ad & Earn 5 Coins
                </button>
              </div>

              <div style={{ marginTop: '30px', background: 'rgba(255,215,0,0.1)', border: '1px solid rgba(255,215,0,0.3)', padding: '15px', borderRadius: '12px', textAlign: 'left' }}>
                <h4 style={{ color: 'gold', margin: '0 0 5px 0', display: 'flex', alignItems: 'center', gap: '8px' }}><Gift size={18} /> Daily Check-in Bonus</h4>
                <p style={{ color: '#ccc', margin: 0, fontSize: '0.9rem', lineHeight: '1.4' }}>
                  You earn 3 coins every 24 hours just by signing in! They are automatically added to your wallet.
                </p>
              </div>
            </div>
          </div>
        );

      case 'everyone-stories': {
          const myId = String(user?._id || user?.id || '');
          const filteredGroups = everyoneStories.filter((group) => {
            const first = group.stories?.[0];
            if (!first) return false;
            if (everyoneStoryFilter === 'videos') {
              return group.stories.some((s) => s.mediaType === 'video');
            }
            if (everyoneStoryFilter === 'unseen') {
              if (group.isAd || first.isAd) return true;
              return group.stories.some((s) => {
                const viewed = Array.isArray(s.viewedBy) && s.viewedBy.some((v) => String(v?._id || v) === myId);
                return !viewed;
              });
            }
            return true;
          });

          return (
            <div className="everyone-stories-container" style={{ padding: '0 12px 100px', width: '100%', maxWidth: '960px', boxSizing: 'border-box', margin: '0 auto' }}>
              <div style={{ position: 'sticky', top: 0, zIndex: 20, background: 'var(--panel-bg)', padding: '14px 0 10px 0', margin: '0 -12px 14px -12px', borderBottom: '1px solid var(--border-color)', textAlign: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-primary)', fontWeight: 700 }}>Global Stories</h2>
                {everyoneStories.length > 0 && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {everyoneStories.reduce((n, g) => n + (g.stories?.length || 0), 0)} stories from {everyoneStories.length} creators
                  </p>
                )}
              </div>

              {everyoneStories.length > 0 && (
                <div className="everyone-stories-filters">
                  {['all', 'unseen', 'videos'].map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={`everyone-filter-btn ${everyoneStoryFilter === tab ? 'active' : ''}`}
                      onClick={() => setEveryoneStoryFilter(tab)}
                    >
                      {tab === 'all' ? 'All' : tab === 'unseen' ? 'Unseen' : 'Videos'}
                    </button>
                  ))}
                </div>
              )}

              {everyoneStories.length === 0 ? (
                <div className="everyone-stories-grid">
                  {[...Array(9)].map((_, i) => (
                    <div key={i} className="everyone-story-card" style={{ opacity: 0.55, animation: 'pulse 1.5s infinite ease-in-out' }} />
                  ))}
                </div>
              ) : (
                <>
                  <div className="everyone-stories-grid">
                    {filteredGroups.map((group, groupIdx) => {
                      const story = group.stories[0];
                      if (!story) return null;
                      if (!story.user || typeof story.user === 'string') {
                        story.user = {
                          _id: group.userId,
                          username: group.username,
                          avatarUrl: group.avatarUrl,
                          country: group.country,
                          countryCode: group.countryCode
                        };
                      }
                      const isSeen = Array.isArray(story.viewedBy) && story.viewedBy.some((v) => String(v?._id || v) === myId);
                      const storyCount = group.stories.length;
                      const hasVideo = group.stories.some((s) => s.mediaType === 'video');

                      return (
                        <div
                          key={`${group.userId}_${groupIdx}`}
                          className="everyone-story-card"
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            const targetIdx = everyoneStories.findIndex((g) => g === group);
                            setCurrentStoryUserIndex(targetIdx >= 0 ? targetIdx : groupIdx);
                            setCurrentStoryIndex(0);
                            setStoryViewerActive(true);
                          }}
                        >
                          {story.mediaType === 'video' ? (
                            <video
                              src={story.mediaUrl}
                              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                              {...(groupIdx < 6 ? { autoPlay: true, loop: true } : { preload: 'none' })}
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={story.mediaUrl}
                              alt="Story"
                              loading="lazy"
                              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          )}

                          <div className="everyone-story-top">
                            <div className={`everyone-story-avatar-ring ${isSeen ? 'seen' : ''}`}>
                              <img
                                src={story.user?.avatarUrl || 'https://via.placeholder.com/30'}
                                alt="avatar"
                              />
                            </div>
                            {group.isAdminStory || story.isAd ? (
                              <span className="everyone-story-badge ad">
                                {story.isAd ? 'Ad' : 'Global'}
                              </span>
                            ) : (
                              <span className="everyone-story-badge">
                                {hasVideo ? '▶ ' : ''}{storyCount > 1 ? `${storyCount}` : '1'}
                              </span>
                            )}
                          </div>

                          <div className="everyone-story-meta">
                            <div className="everyone-story-name">
                              {story.user?.username || 'user'} {getFlagEmoji(story.user?.country, story.user?.countryCode)}
                            </div>
                            <div className="everyone-story-sub">
                              {timeSince(story.createdAt)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div ref={loadMoreRef} style={{ height: '1px' }} />
                  {hasMoreEveryoneStories && (
                    <div style={{ textAlign: 'center', marginTop: '22px' }}>
                      <button
                        className="btn btn-outline"
                        onClick={() => fetcheveryoneStories()}
                        disabled={isLoadingEveryoneStories}
                        style={{
                          background: 'var(--panel-bg)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '999px',
                          padding: '11px 24px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px',
                          cursor: 'pointer',
                          color: 'var(--text-primary)',
                          fontSize: '0.92rem',
                          fontWeight: 600
                        }}
                      >
                        {isLoadingEveryoneStories ? 'Loading...' : 'Load more stories'} <ChevronDown size={17} />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        }

      case 'home':
        return (
          <div className="space-container" style={{ overflow: 'hidden' }}>
            {showHomeAdPopup && (
              <div 
                onClick={(e) => { 
                  e.stopPropagation(); setShowHomeAdPopup(false);
                  setIsSearchingRandom(true);
                  setRandomSearchTimer(3);
                  setMatchFailed(false);
                }}
                style={{
                  position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                  backgroundColor: 'rgba(0,0,0,0.7)', zIndex: 1000,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  pointerEvents: 'auto'
              }}>
                <div 
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '90%', maxWidth: '560px',
                    background: 'rgba(20,20,20,0.95)', borderRadius: '4px', padding: '20px 15px 15px',
                    border: '1px solid #444', display: 'flex', flexDirection: 'column',
                    boxShadow: '0 10px 30px rgba(0,0,0,0.8)',
                    position: 'relative'
                }}>
                  <button 
                    onClick={(e) => { 
                      e.preventDefault(); e.stopPropagation(); setShowHomeAdPopup(false); 
                      setIsSearchingRandom(true);
                      setRandomSearchTimer(3);
                      setMatchFailed(false);
                    }} 
                    style={{ 
                      position: 'absolute', top: '-15px', right: '-15px', zIndex: 999999,
                      background: '#ff4b4b', border: '2px solid #fff', color: '#fff', 
                      cursor: 'pointer', fontSize: '1.2rem', width: '36px', height: '36px', 
                      borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 4px 10px rgba(0,0,0,0.5)'
                    }}
                  >✕</button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ color: '#aaa', fontSize: '0.8rem', fontWeight: 'bold' }}>Sponsored Ad</span>
                  </div>
                  <AdBanner />
                </div>
              </div>
            )}

            <div 
              className="space-ui-layer"
              style={{
                position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                pointerEvents: 'none', zIndex: 5, gap: '12px'
              }}
            >
              {/* MATCH launcher circle — unified into this centered column so the gap
                  between the circle and the filter/status stays a fixed size on phone AND
                  laptop (no overlap, no huge gap), and the circle remains visible while
                  searching instead of disappearing. */}
              {chatMode === 'text' && !activeChatUser && !isAnonymousChatActive && (
                <div style={{ pointerEvents: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {/* Animated pulse rings */}
                    <div style={{ position: 'absolute', width: '170px', height: '170px', borderRadius: '50%', border: '2px solid rgba(139,92,246,0.45)', animation: 'matchPulse 2.2s ease-out infinite' }} />
                    <div style={{ position: 'absolute', width: '215px', height: '215px', borderRadius: '50%', border: '2px solid rgba(139,92,246,0.25)', animation: 'matchPulse 2.2s ease-out infinite 0.45s' }} />
                    <div style={{ position: 'absolute', width: '260px', height: '260px', borderRadius: '50%', border: '1px solid rgba(139,92,246,0.12)', animation: 'matchPulse 2.2s ease-out infinite 0.9s' }} />
                    {/* Main button */}
                    <button
                      onClick={handleGlobeClick}
                      style={{
                        width: '140px', height: '140px', borderRadius: '50%',
                        background: 'linear-gradient(135deg, #6d28d9 0%, #a855f7 50%, #ec4899 100%)',
                        border: 'none', cursor: 'pointer',
                        boxShadow: '0 0 50px rgba(139,92,246,0.65), 0 0 90px rgba(139,92,246,0.3), inset 0 1px 0 rgba(255,255,255,0.2)',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '5px',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                        zIndex: 10,
                        outline: 'none',
                        WebkitTapHighlightColor: 'transparent',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.07)'; e.currentTarget.style.boxShadow = '0 0 70px rgba(139,92,246,0.9), 0 0 120px rgba(139,92,246,0.4), inset 0 1px 0 rgba(255,255,255,0.2)'; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 0 50px rgba(139,92,246,0.65), 0 0 90px rgba(139,92,246,0.3), inset 0 1px 0 rgba(255,255,255,0.2)'; }}
                      onTouchStart={e => { e.currentTarget.style.transform = 'scale(0.94)'; }}
                      onTouchEnd={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                    >
                      <GlobeIcon size={46} strokeWidth={1.5} color="#fff" style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.35))' }} />
                      <span style={{ color: '#fff', fontWeight: '900', fontSize: '1.05rem', letterSpacing: '3px', fontFamily: 'Inter, sans-serif' }}>MATCH</span>
                    </button>
                  </div>
                  <style>{`
                    @keyframes matchPulse {
                      0%   { transform: scale(0.95); opacity: 0.9; }
                      70%  { transform: scale(1.18); opacity: 0; }
                      100% { transform: scale(1.18); opacity: 0; }
                    }
                  `}</style>
                </div>
              )}
              {isSearchingRandom && (
                <div style={{ pointerEvents: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                  <div className="match-timer">{randomSearchTimer}s</div>
                  <div className="search-text">{matchWaiting ? 'You are in the waiting queue — a partner will connect shortly…' : 'Looking for someone in the universe...'}</div>
                  <button
                    onClick={(e) => { e.stopPropagation(); setIsSearchingRandom(false); setMatchWaiting(false); setRandomSearchTimer(3); if (socket) socket.emit('cancel_search', user.id); }}
                    style={{ padding: '8px 20px', borderRadius: '20px', border: '1px solid rgba(255,100,100,0.5)', background: 'rgba(255,50,50,0.2)', color: '#ff6b6b', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem' }}
                  >
                    Cancel
                  </button>
                </div>
              )}
              {matchFailed && (
                <div className="search-text" style={{ pointerEvents: 'auto', color: 'var(--brand-red)' }}>
                  No match found
                </div>
              )}
              {!isSearchingRandom && !matchFailed && (
                <div className="search-text" style={{ pointerEvents: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '15px' }}>
                  <span style={{ textShadow: '0 2px 4px rgba(0,0,0,0.5)', fontWeight: 700, fontSize: '0.72rem', letterSpacing: '1.6px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)' }}>Who do you want to meet?</span>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', background: 'rgba(255,255,255,0.1)', padding: '6px', borderRadius: '30px', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.2)', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setGenderFilter('any'); }} 
                      style={{ padding: '8px 16px', borderRadius: '25px', border: 'none', background: genderFilter === 'any' ? 'linear-gradient(135deg, #00c6ff, #0072ff)' : 'transparent', color: genderFilter === 'any' ? '#fff' : '#aaa', cursor: 'pointer', transition: '0.3s', fontWeight: 'bold', fontSize: '0.9rem', boxShadow: genderFilter === 'any' ? '0 4px 15px rgba(0, 114, 255, 0.4)' : 'none' }}
                    >
                      Any (Free)
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setGenderFilter('male'); }} 
                      style={{ padding: '6px 14px', borderRadius: '25px', border: '1px solid', borderColor: genderFilter === 'male' ? 'transparent' : 'rgba(255,255,255,0.1)', background: genderFilter === 'male' ? 'linear-gradient(135deg, #f12711, #f5af19)' : 'rgba(0,0,0,0.2)', color: genderFilter === 'male' ? '#fff' : '#ccc', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', transition: '0.3s', fontWeight: 'bold', fontSize: '0.9rem', boxShadow: genderFilter === 'male' ? '0 4px 15px rgba(245, 175, 25, 0.4)' : 'none' }}
                    >
                      <img src="https://api.dicebear.com/9.x/avataaars/svg?seed=Leo" alt="Male" style={{width:'24px', height:'24px', borderRadius:'50%', background:'#fff', border: '2px solid rgba(255,255,255,0.8)'}} />
                      Male
                      <div style={{display:'flex', alignItems:'center', background:'rgba(0,0,0,0.3)', padding:'2px 6px', borderRadius:'12px', fontSize:'0.75rem', fontWeight:'normal'}}><CoinSVG size={14}/> <span style={{marginLeft:'3px', marginTop:'1px'}}>2</span></div>
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setGenderFilter('female'); }} 
                      style={{ padding: '6px 14px', borderRadius: '25px', border: '1px solid', borderColor: genderFilter === 'female' ? 'transparent' : 'rgba(255,255,255,0.1)', background: genderFilter === 'female' ? 'linear-gradient(135deg, #fc4a1a, #f7b733)' : 'rgba(0,0,0,0.2)', color: genderFilter === 'female' ? '#fff' : '#ccc', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', transition: '0.3s', fontWeight: 'bold', fontSize: '0.9rem', boxShadow: genderFilter === 'female' ? '0 4px 15px rgba(247, 183, 51, 0.4)' : 'none' }}
                    >
                      <img src="https://api.dicebear.com/9.x/avataaars/svg?seed=Anita" alt="Female" style={{width:'24px', height:'24px', borderRadius:'50%', background:'#fff', border: '2px solid rgba(255,255,255,0.8)'}} />
                              Female
                      <div style={{display:'flex', alignItems:'center', background:'rgba(0,0,0,0.3)', padding:'2px 6px', borderRadius:'12px', fontSize:'0.75rem', fontWeight:'normal'}}><CoinSVG size={14}/> <span style={{marginLeft:'3px', marginTop:'1px'}}>2</span></div>
                    </button>
                  </div>
                </div>
              )}
            </div>
            
          </div>
        );

      case 'anonymousChat':
        return (
          <div className="chat-container">
            {/* Inline zIndex was 40 here, which sank the fixed mobile overlay below the
                sticky app header (z 50) and hid the partner name bar — friend chat (see
                case 'messages') only sets position, letting the CSS z-index 60 apply. */}
            <div className="chat-area" style={{ position: 'relative' }}>
              <div className="chat-room-header">
                <div className="chat-header-info" style={{ display: 'flex', alignItems: 'center', minWidth: 0, flex: 1, gap: '10px' }}>
                  <button
                    className="back-btn"
                    onClick={handleLeaveAnonymousChat}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', padding: '4px', flexShrink: 0 }}
                    title="Leave chat"
                  >
                    <ArrowLeft size={22} />
                  </button>

                  {anonymousPartnerAvatar ? (
                    <div className='user-avatar-small' style={{ width: '42px', height: '42px', minWidth: '42px', minHeight: '42px', flexShrink: 0, borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img src={anonymousPartnerAvatar} alt='avatar' style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                    </div>
                  ) : (
                    <div className='user-avatar-small' style={{ width: '42px', height: '42px', minWidth: '42px', minHeight: '42px', flexShrink: 0, borderRadius: '50%', fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--insta-gradient)', color: '#fff' }}>
                      ?
                    </div>
                  )}

                  <div className="user-names" style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span className="user-username" style={{ fontSize: '1rem', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{anonymousPartnerName}</span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ flexShrink: 0 }}>{getFlagEmoji(anonymousPartnerCountry, anonymousPartnerCountryCode) || '🌍'}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{anonymousPartnerCountry}</span>
                    </span>
                  </div>
                </div>
                <div className="chat-actions" style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                  <button
                    className="action-icon-btn"
                    onClick={handleSkipAnonymousChat}
                    title="Next stranger"
                    style={{ color: 'var(--brand-blue)', display: 'flex', alignItems: 'center', padding: '8px' }}
                  >
                    <SkipForward size={22} />
                  </button>
                  <button
                    className="action-icon-btn"
                    onClick={() => openReportModal({ id: anonymousPartnerId, username: 'Anonymous User', isAnonymous: true })}
                    title="Report User"
                    style={{ color: '#ff4b4b', display: 'flex', alignItems: 'center', padding: '8px' }}
                  >
                    <Flag size={20} />
                  </button>
                  <button
                    className="action-icon-btn"
                    onClick={handleSendAnonymousFriendRequest}
                    title="Add friend (costs 5 coins)"
                    style={{ color: 'var(--text-primary)', display: 'flex', alignItems: 'center', padding: '8px' }}
                  >
                    <UserPlus size={20} />
                  </button>
                </div>
              </div>
              
              <div className="chat-messages-area" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                {anonymousMessages.length === 0 && (
                  <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '24px' }}>
                    <div style={{ fontSize: '2.6rem' }}>👋</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>You're matched with {anonymousPartnerName}</div>
                    <div style={{ fontSize: '0.9rem' }}>from {anonymousPartnerCountry} &mdash; say hello to break the ice!</div>
                  </div>
                )}
                {anonymousMessages.map((msg) => (
                  <div key={msg._id} className={`msg-wrapper ${msg.isSystem ? 'system' : (msg.isMine ? 'sent' : 'received')}`}>
                    <div className={`msg-bubble ${msg.isSystem ? 'system-bubble' : ''}`} style={msg.isSystem ? { background: 'transparent', color: 'var(--text-secondary)', textAlign: 'center', width: '100%', fontStyle: 'italic', fontSize: '0.82rem' } : {}}>
                      <div>{renderMessageText(msg.message, { linkColor: '#60a5fa', mentionColor: '#38bdf8', onMentionClick: handleMentionClick, resolveMentionUser })}</div>
                      {!msg.isSystem && msg.createdAt && (
                        <span className="msg-time">{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      )}
                    </div>
                  </div>
                ))}
                {anonymousPartnerTyping && (
                  <div className="msg-wrapper received">
                    <div className="msg-bubble" style={{ opacity: 0.75, padding: '8px 12px', fontSize: '0.85rem', fontStyle: 'italic' }}>
                      Stranger is typing...
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} style={{ height: '20px', flexShrink: 0 }} />
              </div>
              {isAnonymousChatActive ? (
                <form className="chat-input-area" onSubmit={handleSendAnonymousMessage}>
                  <div className="chat-input-wrapper">
                    {mentionCandidates.length > 0 && (
                      <div style={{
                        position: 'absolute',
                        bottom: '100%',
                        left: 0,
                        right: 0,
                        marginBottom: '6px',
                        background: 'var(--bg-secondary, #18181b)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        borderRadius: '12px',
                        padding: '6px',
                        zIndex: 80,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.35)'
                      }}>
                        {mentionCandidates.map((cand) => {
                          const uname = cand.username || cand.name || 'user';
                          const uid = cand._id || cand.id || uname;
                          return (
                            <button
                              key={uid}
                              type="button"
                              onClick={() => handleSelectMention(uname)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                width: '100%',
                                textAlign: 'left',
                                background: 'rgba(56, 189, 248, 0.08)',
                                border: 'none',
                                borderRadius: '8px',
                                padding: '7px 10px',
                                color: '#e2e8f0',
                                cursor: 'pointer',
                                fontSize: '0.85rem'
                              }}
                            >
                              <span style={{ color: '#38bdf8', fontWeight: 600 }}>@{uname}</span>
                              {onlineUsersSet?.has?.(cand._id || cand.id) && (
                                <span style={{ fontSize: '0.72rem', color: '#2bd856' }}>Online</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <textarea
                      id="anonymous-chat-input"
                      autoComplete="off"
                      placeholder="Type a message..."
                      className="chat-text-input"
                      style={{ resize: 'none', minHeight: '44px', maxHeight: '120px', lineHeight: '24px', overflowY: 'auto' }}
                      rows={1}
                      onInput={(e) => {
                        e.target.style.height = 'auto';
                        e.target.style.height = `${e.target.scrollHeight}px`;
                        
                        const sendBtn = document.getElementById('anon-chat-send-btn');
                        if (e.target.value.trim()) {
                          if (sendBtn) sendBtn.style.display = 'block';
                        } else {
                          if (sendBtn) sendBtn.style.display = 'none';
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (e.target.value.trim()) {
                            handleSendAnonymousMessage(e, e.target.value);
                            e.target.value = '';
                            e.target.style.height = 'auto';
                            const sendBtn = document.getElementById('anon-chat-send-btn');
                            if (sendBtn) sendBtn.style.display = 'none';
                          }
                        }
                      }}
                      onChange={(e) => {
                        if (socket && anonymousRoomId && isAnonymousChatActive) {
                          socket.emit('send_anonymous_typing', { roomId: anonymousRoomId, isTyping: true });
                          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                          typingTimeoutRef.current = setTimeout(() => {
                            socket.emit('send_anonymous_typing', { roomId: anonymousRoomId, isTyping: false });
                          }, 2000);
                        }
                      }}
                      required
                    />
                    <button id="anon-chat-send-btn" type="button" className="chat-send-btn" style={{ display: 'none' }} onPointerDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); const input = document.getElementById('anonymous-chat-input'); if(input.value.trim()){ handleSendAnonymousMessage(e, input.value); input.value = ''; input.style.height = 'auto'; e.currentTarget.style.display = 'none'; } }}><Send size={18} /></button>
                  </div>
                </form>
              ) : (
                <div style={{ padding: '20px', paddingBottom: '24px', textAlign: 'center', color: 'var(--text-secondary)', background: 'var(--chat-messages-bg, rgba(255,192,203,0.08))', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                  <div style={{ fontSize: '1.6rem' }}>💬</div>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Chat has ended</div>
                  {anonymousPartnerId && (
                    <button 
                      className="premium-btn primary" 
                      style={{ fontSize: '0.85rem', padding: '8px 16px', display: 'flex', alignItems: 'center' }}
                      onClick={handleSendAnonymousFriendRequest}
                    >
                      <UserPlus size={16} style={{ marginRight: '6px' }} /> Add Friend (5 <CoinSVG size={12} style={{marginLeft: '2px'}}/>)
                    </button>
                  )}
                  <button
                    className="premium-btn primary"
                    style={{ fontSize: '0.85rem', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    onClick={handleSkipAnonymousChat}
                  >
                    <SkipForward size={16} /> Find new stranger
                  </button>
                  <button onClick={handleLeaveAnonymousChat} style={{ background: 'none', border: 'none', color: 'var(--brand-blue)', cursor: 'pointer', fontWeight: 'bold' }}>Return Home</button>
                </div>
              )}
            </div>
          </div>
        );

      case 'notifications': {
        const REQUEST_TYPES = ['follow_request', 'anonymous_follow_request', 'follow_back_request'];
        const updates = notifications.filter(n => n.type === 'system_alert');
        const requests = notifications.filter(n => REQUEST_TYPES.includes(n.type));
        const followBacks = notifications.filter(n => n.type === 'started_following_you');
        const activityRest = notifications.filter(n => !REQUEST_TYPES.includes(n.type) && n.type !== 'system_alert' && n.type !== 'started_following_you');
        const sectionTitle = { fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-secondary)', margin: '18px 4px 8px' };
        const unreadDot = { width: '8px', height: '8px', borderRadius: '50%', background: 'var(--brand-blue)', display: 'inline-block', marginLeft: '6px', verticalAlign: 'middle' };

        const renderAlert = (notif) => {
          let borderLeftColor = '#3b82f6';
          let bgColor = 'rgba(59, 130, 246, 0.05)';
          if (notif.alertType === 'urgent') { borderLeftColor = '#ef4444'; bgColor = 'rgba(239, 68, 68, 0.05)'; }
          else if (notif.alertType === 'warning') { borderLeftColor = '#f59e0b'; bgColor = 'rgba(245, 158, 11, 0.05)'; }
          else if (notif.alertType === 'success') { borderLeftColor = '#10b981'; bgColor = 'rgba(16, 185, 129, 0.05)'; }
          return (
            <div className="user-card" key={notif._id} onClick={() => markNotifRead(notif._id)} style={{ position: 'relative', borderLeft: `4px solid ${borderLeftColor}`, backgroundColor: bgColor, borderRadius: '10px', paddingLeft: '12px' }}>
              <div className="user-card-info" style={{ cursor: 'default', alignItems: 'flex-start' }}>
                <div className="user-avatar-small" style={{ padding: '2px', background: borderLeftColor, borderRadius: '50%' }}>
                  <img src="/icon-192.png" alt="Twelo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', background: '#000' }} />
                </div>
                <div className="user-names" style={{ flex: 1, marginLeft: '10px' }}>
                  <span className="user-username" style={{ color: borderLeftColor }}>@twelo <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 'normal' }}>• Official</span>{!notif.read && <span style={unreadDot} />}</span>
                  <span className="user-id" style={{ fontSize: '0.8rem', lineHeight: '1.4', wordBreak: 'break-word', whiteSpace: 'pre-wrap', color: 'var(--text-primary)', marginTop: '4px', display: 'block' }}>
                    {renderMessageText(notif.message.length > 100 && !expandedAlerts.has(notif._id) ? notif.message.substring(0, 100) + '...' : notif.message, '#ef4444')}
                  </span>
                  {notif.message.length > 100 && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setExpandedAlerts(prev => { const next = new Set(prev); if (next.has(notif._id)) next.delete(notif._id); else next.add(notif._id); return next; }); }}
                      style={{ background: 'none', border: 'none', color: borderLeftColor, fontSize: '0.8rem', cursor: 'pointer', padding: 0, marginTop: '4px', fontWeight: '600' }}
                    >
                      {expandedAlerts.has(notif._id) ? 'Show Less' : 'Read More'}
                    </button>
                  )}
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '6px', display: 'block' }}>{timeSince(notif.createdAt)}</span>
                </div>
              </div>
            </div>
          );
        };

        const renderCard = (notif) => {
          const reqUser = notif.user;
          if (!reqUser) return null;
          const isFollowingBack = followingSet.has(reqUser._id);
          const hasSentFollowBack = notif.followBackRequested === true;
          const textMap = {
            request_accepted: 'accepted your follow request',
            anonymous_request_accepted: 'Random room stranger has accepted your request',
            follow_request: 'wants to follow you',
            anonymous_follow_request: 'Random room stranger request',
            follow_back_request: 'also wants to follow you',
            started_following_you: 'started following you',
            request_rejected: 'rejected your follow request',
            story_comment: 'commented on your story',
            comment_reply: 'replied to your comment'
          };
          const text = (notif.type === 'story_like' || notif.type === 'story_comment') ? (notif.message || textMap[notif.type] || 'interacted with you') : (textMap[notif.type] || 'interacted with you');
          const unread = !notif.read;
          return (
            <div
              className="user-card"
              key={notif._id}
              onTouchStart={() => handleNotificationTouchStart(notif)}
              onTouchEnd={handleNotificationTouchEnd}
              onTouchMove={handleNotificationTouchEnd}
              onMouseDown={() => handleNotificationTouchStart(notif)}
              onMouseUp={handleNotificationTouchEnd}
              onMouseLeave={handleNotificationTouchEnd}
              onContextMenu={(e) => { e.preventDefault(); return false; }}
              style={{ position: 'relative', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', background: unread ? 'rgba(0,149,246,0.08)' : 'transparent', borderRadius: '10px', paddingLeft: '10px', paddingRight: '10px' }}
            >
              <div className="user-card-info" onClick={() => { markNotifRead(notif._id); if (notif.storyId) { openSharedStory(notif.storyId, notif.commentId); } else { viewPublicProfile(reqUser._id); } }} style={{ cursor: 'pointer' }}>
                <div className="user-avatar-small">{(notif.type === 'anonymous_follow_request' || notif.type === 'anonymous_request_accepted' ? null : reqUser.avatarUrl) ? <img src={reqUser.avatarUrl} alt='avatar' /> : reqUser.username.charAt(0).toUpperCase()}</div>
                <div className="user-names">
                  <span className="user-username">@{reqUser.username?.length > 10 ? reqUser.username.substring(0, 10) + '...' : reqUser.username}{unread && <span style={unreadDot} />}</span>
                  <span className="user-id" style={{ fontSize: '0.8rem' }}>{text} · {timeSince(notif.createdAt)}</span>
                </div>
              </div>
              {['request_accepted', 'anonymous_request_accepted'].includes(notif.type) ? (
                <button className="chat-now-btn" style={{ background: 'var(--brand-blue)' }} onClick={() => { markNotifRead(notif._id); startChatWithUser(reqUser); }}>Chat</button>
              ) : ['follow_request', 'anonymous_follow_request', 'follow_back_request'].includes(notif.type) ? (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="chat-now-btn accept-btn" style={{ flex: 1 }} onClick={() => { markNotifRead(notif._id); acceptRequest(reqUser._id); }}>Accept</button>
                  <button className="chat-now-btn" style={{ flex: 1, background: 'var(--insta-gradient)' }} onClick={() => { markNotifRead(notif._id); rejectRequest(reqUser._id); }}>Reject</button>
                </div>
              ) : notif.type === 'started_following_you' ? (
                isFollowingBack ? (
                  <button className="chat-now-btn" style={{ background: 'var(--brand-blue)' }} onClick={() => { markNotifRead(notif._id); startChatWithUser(reqUser); }}>Chat</button>
                ) : hasSentFollowBack ? (
                  <button className="chat-now-btn" style={{ background: 'var(--insta-gradient)', cursor: 'default' }} disabled>Request Sent</button>
                ) : (
                  <button className="chat-now-btn" style={{ background: '#10b981' }} onClick={() => { markNotifRead(notif._id); sendFollowRequest(reqUser._id); }}>Follow Back</button>
                )
              ) : notif.type === 'request_rejected' ? (
                <button className="chat-now-btn" style={{ background: 'var(--insta-gradient)', cursor: 'default' }} disabled>Rejected</button>
              ) : null}
            </div>
          );
        };

        const activityNodes = [];
        if (followBacks.length >= 2) {
          const first = followBacks[0];
          const others = followBacks.length - 1;
          activityNodes.push(
            <div className="user-card" key="follows-group" onClick={() => { setNotifications(prev => prev.map(n => n.type === 'started_following_you' ? { ...n, read: true } : n)); handleConnectionsClick('followers', user.id || user._id); }} style={{ cursor: 'pointer' }}>
              <div className="user-card-info">
                <div style={{ display: 'flex' }}>
                  {followBacks.slice(0, 3).map((n, i) => (
                    <div key={n._id} className="user-avatar-small" style={{ width: '40px', height: '40px', border: '2px solid var(--panel-bg)', marginLeft: i > 0 ? '-14px' : '0', zIndex: 3 - i }}>
                      {n.user?.avatarUrl ? <img src={n.user.avatarUrl} alt='' /> : (n.user?.username?.charAt(0).toUpperCase() || '?')}
                    </div>
                  ))}
                </div>
                <div className="user-names">
                  <span className="user-username">@{first.user?.username}{others > 0 && ` and ${others} other${others > 1 ? 's' : ''}`}</span>
                  <span className="user-id" style={{ fontSize: '0.8rem' }}>started following you · {timeSince(first.createdAt)}</span>
                </div>
              </div>
            </div>
          );
        } else if (followBacks.length === 1) {
          activityNodes.push(renderCard(followBacks[0]));
        }
        activityRest.forEach(n => { const c = renderCard(n); if (c) activityNodes.push(c); });

        return (
          <div className="notifications-container" style={{ padding: '0 16px 16px', overflowY: 'auto', height: '100%' }} onScroll={handleNotifsScroll}>
            <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--panel-bg)', margin: '0 -16px', padding: '12px 16px 8px', boxShadow: '0 3px 6px rgba(0,0,0,0.18)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <h2 className="search-header-text" style={{ margin: 0 }}>Notifications</h2>
                {unreadNotifsCount > 0 && (
                  <button onClick={markAllNotificationsRead} style={{ background: 'none', border: 'none', color: 'var(--brand-blue)', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer' }}>Mark all read</button>
                )}
              </div>

              {notifications.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', borderBottom: '1px solid var(--border-color)' }}>
                  {[{ id: 'all', label: 'All' }, { id: 'activity', label: 'Activity' }, { id: 'updates', label: 'Updates' }].map(t => {
                    const active = notifTab === t.id;
                    const count = t.id === 'all' ? notifications.length : t.id === 'updates' ? updates.length : (requests.length + followBacks.length + activityRest.length);
                    return (
                      <button key={t.id} onClick={() => setNotifTab(t.id)} style={{ flex: 1, background: 'none', border: 'none', borderBottom: `2px solid ${active ? 'var(--brand-blue)' : 'transparent'}`, color: active ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: active ? 700 : 500, padding: '10px 4px', cursor: 'pointer', fontSize: '0.9rem' }}>
                        {t.label}{count > 0 ? ` (${count})` : ''}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {notifications.length === 0 && !notifsFetching ? (
              <div style={{ textAlign: 'center', padding: '60px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'rgba(128,128,128,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Bell size={32} color="var(--text-secondary)" />
                </div>
                <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>You're all caught up</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '260px' }}>New follows, requests and updates will appear here.</div>
              </div>
            ) : notifTab === 'updates' ? (
              <>
                {updates.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>No updates yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>{updates.map(renderAlert)}</div>
                )}
                {notifsFetching && <div style={{ textAlign: 'center', padding: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading more...</div>}
              </>
            ) : notifTab === 'activity' ? (
              <>
                {requests.length === 0 && activityNodes.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>No activity yet.</div>
                ) : (
                  <>
                    {requests.length > 0 && (
                      <div>
                        <div style={sectionTitle}>Requests</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>{requests.map(renderCard)}</div>
                      </div>
                    )}
                    {activityNodes.length > 0 && (
                      <div>
                        <div style={sectionTitle}>Activity</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>{activityNodes}</div>
                      </div>
                    )}
                  </>
                )}
                {notifsFetching && <div style={{ textAlign: 'center', padding: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading more...</div>}
              </>
            ) : (
              <>
                {[...notifications].sort((a, b) => { const t = (n) => n.createdAt ? new Date(n.createdAt).getTime() : (n._id ? parseInt(String(n._id).slice(0, 8), 16) * 1000 : 0); return t(b) - t(a); }).map(n => n.type === 'system_alert' ? renderAlert(n) : renderCard(n))}
                {notifsFetching && (
                  <div style={{ textAlign: 'center', padding: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading more...</div>
                )}
              </>
            )}

            {/* Reliable load-more: short Activity/Updates lists can't trigger scroll-based fetch, so expose a button. */}
            {notifsHasMore && notifications.length > 0 && (
              <div style={{ textAlign: 'center', padding: '16px 0 8px' }}>
                <button
                  onClick={() => notifsCursor && fetchNotifications(notifsCursor)}
                  disabled={notifsFetching}
                  style={{ padding: '10px 24px', fontSize: '0.9rem', fontWeight: 600, cursor: notifsFetching ? 'default' : 'pointer', background: 'var(--hover-bg, rgba(128,128,128,0.15))', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: '20px', opacity: notifsFetching ? 0.6 : 1 }}
                >
                  {notifsFetching ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </div>
        );
      }

      case 'search': {
        const hasQuery = !!searchQuery.trim();
        return (
          <div className="search-container" style={{ padding: 0, display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--panel-bg, #000)' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--panel-bg, #000)', padding: '16px 16px 5px 16px', borderBottom: '1px solid var(--border-color)' }}>
              <h2 className="search-header-text" style={{ marginTop: 0 }}>Search</h2>
              <div className="search-box-wrapper" style={{ marginBottom: '10px' }}>
                <SearchIcon className="search-icon-inside" size={20} />
                <input
                  type="text"
                  placeholder="Search by Unique ID or Username..."
                  className="search-input"
                  value={searchQuery}
                  onChange={handleSearch}
                />
                {searchQuery && (
                  <button className="search-clear-btn" aria-label="Clear search" onClick={() => handleSearch('')}>
                    <X size={18} />
                  </button>
                )}
              </div>
              {/* Recent / Discover view toggle (active while the search box is empty) */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                {[
                  { id: 'recent', label: 'Recent', icon: <Clock size={14} /> },
                  { id: 'discover', label: 'Discover', icon: <Compass size={14} /> },
                ].map(m => {
                  const active = !searchQuery.trim() ? searchMode === m.id : (m.id === 'recent' ? false : true);
                  return (
                    <button
                      key={m.id}
                      onClick={() => handleSearchModeToggle(m.id)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '6px',
                        padding: '6px 14px', borderRadius: '18px', fontSize: '0.82rem', fontWeight: 700,
                        cursor: 'pointer', transition: 'all 0.15s ease',
                        border: active ? '1px solid transparent' : '1px solid var(--border-color, #333)',
                        background: active ? 'var(--insta-gradient, linear-gradient(135deg, #00c6ff 0%, #0072ff 100%))' : 'transparent',
                        color: active ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      {m.icon} {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 16px 16px' }} onScroll={handleSearchResultsScroll}>
            {searchLoading && searchResults.length === 0 && (hasQuery || searchMode === 'discover') ? (
              <div className="chats-skeleton-loader" style={{ padding: '10px' }}>
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="user-card" style={{ cursor: 'default', borderBottom: '1px solid var(--border-color)' }}>
                    <div className="user-card-info" style={{ width: '100%' }}>
                      <div className="skeleton-avatar shimmer"></div>
                      <div className="skeleton-details">
                        <div className="skeleton-name shimmer"></div>
                        <div className="skeleton-status shimmer" style={{ width: '30%' }}></div>
                      </div>
                    </div>
                  </div>
                ))}
                <div style={{ textAlign: 'center', marginTop: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Searching...</div>
              </div>
            ) : (
            <div className="search-results">
              {(hasQuery || (searchMode === 'discover' && searchResults.length > 0)) && (
                <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-secondary)', margin: '14px 4px 4px' }}>{hasQuery ? 'Search results' : 'Discover people'}</div>
              )}

              {!hasQuery && searchMode === 'recent' && (
                <>
              {(searchHistoryCache || []).map((hUser) => {
                const isOnline = onlineUsersSet.has(hUser._id);
                return (
                  <div
                    className="user-card"
                    key={`hist-${hUser._id}`}
                    onTouchStart={() => handleSearchHistoryTouchStart(hUser)}
                    onTouchEnd={handleSearchHistoryTouchEnd}
                    onTouchMove={handleSearchHistoryTouchEnd}
                    onMouseDown={() => handleSearchHistoryTouchStart(hUser)}
                    onMouseUp={handleSearchHistoryTouchEnd}
                    onMouseLeave={handleSearchHistoryTouchEnd}
                    onContextMenu={(e) => { e.preventDefault(); return false; }}
                    style={{ position: 'relative', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', msUserSelect: 'none', MozUserSelect: 'none' }}
                  >
                    <div className="user-card-info">
                      <div
                        className="search-avatar-wrap"
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          if (hUser.avatarUrl || hUser.avatar) {
                            openAvatarOrStory(e, hUser, false);
                          } else {
                            viewPublicProfile(hUser._id);
                          }
                        }}
                      >
                        <div className="user-avatar-small">
                          {hUser.avatarUrl ? <img src={hUser.avatarUrl} alt='avatar' /> : (hUser.username || '?').charAt(0).toUpperCase()}
                        </div>
                        {isOnline && <span className="search-online-dot" />}
                      </div>
                      <div className="user-names" onClick={() => viewPublicProfile(hUser._id)} style={{ cursor: 'pointer' }}>
                        <span className="user-username">@{hUser.username}</span>
                        <span className="user-id">ID: {hUser.uniqueId}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {historyLoading && (
                <div style={{ textAlign: 'center', padding: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading more...</div>
              )}
              {(searchHistoryCache || []).length === 0 && (
                <div style={{ textAlign: 'center', padding: '50px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(128,128,128,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Clock size={28} color="var(--text-secondary)" />
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>No recent searches</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '260px' }}>People you search for and tap will show up here.</div>
                </div>
              )}
                </>
              )}
              {(hasQuery || searchMode === 'discover') && (() => {
                const historyIds = new Set((searchHistoryCache || []).map(h => String(h._id)));
                const filtered = hasQuery ? searchResults : searchResults.filter(su => !historyIds.has(String(su._id)));
                return filtered.map((searchUser, idx) => {
                const isFollowing = followingSet.has(searchUser._id);
                const hasRequested = searchUser.friendRequests?.includes(user.id);
                const isOnline = onlineUsersSet.has(searchUser._id);
                const followerCount = searchUser.followers?.length || 0;
                return (
                  <React.Fragment key={searchUser._id}>
                  <div 
                    className="user-card" 
                    onTouchStart={() => handleSearchHistoryTouchStart(searchUser)}
                    onTouchEnd={handleSearchHistoryTouchEnd}
                    onTouchMove={handleSearchHistoryTouchEnd}
                    onMouseDown={() => handleSearchHistoryTouchStart(searchUser)}
                    onMouseUp={handleSearchHistoryTouchEnd}
                    onMouseLeave={handleSearchHistoryTouchEnd}
                    onContextMenu={(e) => { e.preventDefault(); return false; }}
                    style={{ position: 'relative', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', msUserSelect: 'none', MozUserSelect: 'none' }}
                  >
                    <div className="user-card-info">
                      <div
                        className="search-avatar-wrap"
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          if (searchUser.avatarUrl || searchUser.avatar) {
                            openAvatarOrStory(e, searchUser, false);
                          } else {
                            viewPublicProfile(searchUser._id, true);
                          }
                        }}
                      >
                        <div className="user-avatar-small">
                          {searchUser.avatarUrl ? <img src={searchUser.avatarUrl} alt='avatar' /> : searchUser.username.charAt(0).toUpperCase()}
                        </div>
                        {isOnline && <span className="search-online-dot" />}
                      </div>
                      <div className="user-names" onClick={() => viewPublicProfile(searchUser._id, true)} style={{ cursor: 'pointer' }}>
                        <span className="user-username">@{searchUser.username}</span>
                        <span className="user-id">{formatCount(followerCount)} {followerCount === 1 ? 'follower' : 'followers'} · ID: {searchUser.uniqueId}</span>
                      </div>
                    </div>
                    
                    {isFollowing ? (
                      <button className="chat-now-btn" onClick={() => startChatWithUser(searchUser)}>Message</button>
                    ) : hasRequested ? (
                      <button className="chat-now-btn" style={{ background: 'var(--insta-gradient)' }} onClick={(e) => { e.stopPropagation(); unfollowUser(searchUser._id); }}>Cancel Request</button>
                    ) : (
                      <button className="chat-now-btn" onClick={() => sendFollowRequest(searchUser._id)}>Follow</button>
                    )}
                  </div>
                  </React.Fragment>
                );
              });
              })()}
              
              {hasQuery && searchLoading && searchCursor && (
                <div style={{ textAlign: 'center', padding: '15px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading more...</div>
              )}
              
              {!searchLoading && hasQuery && searchResults.length === 0 && (
                <div style={{ textAlign: 'center', padding: '50px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(128,128,128,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <SearchIcon size={28} color="var(--text-secondary)" />
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>No users found</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '260px' }}>
                    {`We couldn't find anyone matching "${searchQuery.trim()}". Try a different name or ID.`}
                  </div>
                </div>
              )}
              {!hasQuery && searchMode === 'discover' && searchResults.length === 0 && (
                <div style={{ textAlign: 'center', padding: '50px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(128,128,128,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Users size={28} color="var(--text-secondary)" />
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>No people yet</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '260px' }}>Check back later to discover new people.</div>
                </div>
              )}
            </div>
            )}
            </div>
          </div>
        );
      }

      case 'connections': {
        // Search is handled server-side (covers ALL connections, not just the loaded page)
        const visibleConnections = connectionsPage.users;
        // Inline tab switching (Followers <-> Following): previously the only way to
        // change list was backing out to the profile and tapping the other stat.
        const connType = connectionsPage.title.toLowerCase();
        const connTabs = connType === 'mutual' ? ['mutual', 'followers', 'following'] : ['followers', 'following'];
        const switchConnectionsType = (type) => {
          if (type === connType) return;
          handleConnectionsClick(type, connectionsPage.userId);
        };
        return (
          <div style={{ height: '100%', width: '100%', boxSizing: 'border-box', background: 'var(--panel-bg)', color: 'var(--text-primary)', display: 'flex', flexDirection: 'column' }}>
            {/* Sticky Header + Tabs + Search */}
            <div style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--panel-bg)', padding: '20px 20px 0 20px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ maxWidth: '720px', margin: '0 auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '14px' }}>
                  <button
                    aria-label="Back to profile"
                    onClick={() => setActiveTab(connectionsPage.returnTab)}
                    style={{ width: '42px', height: '42px', display: 'grid', placeItems: 'center', color: 'var(--text-primary)', background: 'rgba(128,128,128,0.12)', border: '1px solid var(--border-color)', borderRadius: '50%', cursor: 'pointer' }}
                  >
                    <ArrowLeft size={21} />
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <h1 style={{ margin: 0, fontSize: '1.35rem', lineHeight: 1.2, fontWeight: 700 }}>{connectionsPage.title}</h1>
                    <p style={{ margin: '3px 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>{connectionsPage.total} {connType}</p>
                  </div>
                </div>

                {/* List switcher pills */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
                  {connTabs.map(t => {
                    const active = t === connType;
                    return (
                      <button
                        key={t}
                        onClick={() => switchConnectionsType(t)}
                        style={{
                          padding: '7px 16px', borderRadius: '999px', fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer',
                          border: active ? '1px solid transparent' : '1px solid var(--border-color)',
                          background: active ? 'var(--brand-blue)' : 'transparent',
                          color: active ? '#fff' : 'var(--text-secondary)'
                        }}
                      >
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '0 14px', borderRadius: '14px', background: 'rgba(128,128,128,0.12)', border: '1px solid var(--border-color)', marginBottom: '16px' }}>
                  <SearchIcon size={20} color="var(--text-secondary)" />
                  <input
                    id="sidebarSearch"
                    name="sidebarSearch"
                    autoFocus
                    type="search"
                    value={connectionsSearch}
                    onChange={(event) => setConnectionsSearch(event.target.value)}
                    placeholder={`Search your ${connType}...`}
                    style={{ width: '100%', padding: '14px 0', outline: 'none', border: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: '1rem' }}
                  />
                  {connectionsSearch && <button onClick={() => setConnectionsSearch('')} aria-label="Clear search" style={{ color: 'var(--text-secondary)', background: 'transparent', border: 'none', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><X size={19} /></button>}
                </div>
              </div>
            </div>

            {/* Scrollable List - same row style as the chats page (.user-card + 50px avatar circle) */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 100px 20px' }} onScroll={handleConnectionsScroll}>
              <div style={{ maxWidth: '720px', margin: '0 auto' }}>
                {visibleConnections.map(connection => (
                  <div
                    key={connection._id}
                    className="user-card"
                    onClick={() => viewPublicProfile(connection._id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="user-card-info">
                      <div className="user-avatar-small">
                        {connection.avatarUrl ? <img src={connection.avatarUrl} alt="avatar" /> : (connection.username || '?').charAt(0).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 650, color: 'var(--text-primary)' }}>@{connection.username}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>View profile</div>
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                  </div>
                ))}
                {connectionsLoading && (
                  <div style={{ textAlign: 'center', padding: '18px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Loading more...</div>
                )}
                {visibleConnections.length === 0 && !connectionsLoading && (
                  <div style={{ padding: '52px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {connectionsSearch ? `No ${connType} match your search.` : `No ${connType} yet.`}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      case 'publicProfile':
        if (!publicProfileData) return null;
        if (publicProfileData.isLoading) {
          return (
            <div className="profile-container">
              <div className="profile-card" style={{ padding: '30px 20px' }}>
                <div className="profile-avatar-large shimmer" style={{ border: 'none' }}></div>
                <div className="profile-info" style={{ marginTop: '20px', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div className="shimmer" style={{ width: '150px', height: '24px', borderRadius: '4px', marginBottom: '10px' }}></div>
                  <div className="shimmer" style={{ width: '80px', height: '16px', borderRadius: '4px', marginBottom: '25px' }}></div>
                  
                  <div className="profile-stats" style={{ width: '100%', gap: '15px' }}>
                    <div className="stat-box shimmer" style={{ height: '70px', borderRadius: '12px', border: 'none' }}></div>
                    <div className="stat-box shimmer" style={{ height: '70px', borderRadius: '12px', border: 'none' }}></div>
                  </div>
                  
                  <div className="shimmer" style={{ width: '100%', height: '45px', borderRadius: '25px', marginTop: '25px' }}></div>
                  
                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <h3 style={{ fontSize: '1.1rem', marginBottom: '10px' }}>Global Stories</h3>
                    <div className="profile-stories-grid">
                      <div className="shimmer profile-story-tile"></div>
                      <div className="shimmer profile-story-tile"></div>
                      <div className="shimmer profile-story-tile"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        }
        // Locked view: this account's owner blocked the current user. Show a minimal,
        // restricted profile (no stats, stories, follow or message actions).
        if (publicProfileData.locked) {
          return (
            <div className="profile-container">
              <div className="profile-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
                <div className="profile-avatar-large" style={{ margin: '0 auto' }}>
                  <div className="profile-avatar-inner">{publicProfileData.avatarUrl ? <img src={publicProfileData.avatarUrl} alt='avatar' /> : (publicProfileData.username || '?').charAt(0).toUpperCase()}</div>
                </div>
                <div className="profile-info" style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                  <span className="profile-username" style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>@{publicProfileData.username}</span>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginTop: '10px', padding: '14px 16px', borderRadius: '14px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontWeight: 600 }}>
                    <Lock size={20} /> This profile is locked
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '6px 0 0', lineHeight: '1.5' }}>
                    You can't view this account or send it messages.
                  </p>
                </div>
              </div>
            </div>
          );
        }
        const isFollowing = followingSet.has(publicProfileData._id);
        const hasRequested = publicProfileData.friendRequests?.includes(user.id);
        return (
          <div className="profile-container">
            <div className="profile-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '20px 20px 0 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div
                      className="profile-avatar-large"
                      style={{ cursor: (publicProfileData.avatarUrl || publicProfileData.avatar) ? 'pointer' : 'default' }}
                      onClick={(e) => {
                        if (publicProfileData.avatarUrl || publicProfileData.avatar) {
                          openAvatarOrStory(e, publicProfileData, false);
                        }
                      }}
                    >
                      <div className="profile-avatar-inner">{publicProfileData.avatarUrl ? <img src={publicProfileData.avatarUrl} alt='avatar' /> : publicProfileData.username.charAt(0).toUpperCase()}</div>
                      {publicProfileData.country && (
                        <div style={{ position: 'absolute', bottom: '0', right: '-4px', fontSize: '1.2rem', background: '#222', borderRadius: '50%', padding: '0', border: '2px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px' }}>
                          {getFlagEmoji(publicProfileData.country, publicProfileData.countryCode)}
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: onlineUsersSet.has(publicProfileData._id) ? '#2bd856' : 'var(--text-secondary)', marginTop: '8px' }}>
                      {onlineUsersSet.has(publicProfileData._id) ? '🟢 Online' : `Last active: ${timeSince(publicProfileData.lastActive)}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <span className="profile-username" style={{ fontSize: '1.2rem', fontWeight: 'bold', margin: 0 }}>@{publicProfileData.username}</span>
                    <div className="profile-stats" style={{ display: 'flex', gap: '30px', marginTop: '4px' }}>
                      <div style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }} onClick={() => handleConnectionsClick('followers', publicProfileData._id)}>
                        <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{formatCount(publicProfileData.followers?.length || 0)}</span>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>followers</span>
                      </div>
                      <div style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }} onClick={() => handleConnectionsClick('following', publicProfileData._id)}>
                        <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{formatCount(publicProfileData.following?.length || 0)}</span>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>following</span>
                      </div>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    if (activeChatUser) {
                      setActiveTab('messages');
                    } else {
                      setActiveTab('search');
                    }
                  }} 
                  className="back-btn" 
                  style={{ border: 'none', background: 'none', fontSize: '1.5rem', cursor: 'pointer', alignSelf: 'flex-start', marginTop: '-16px', marginRight: '-10px' }}
                >
                  ✕
                </button>
              </div>
              <div className="profile-info">
                {publicProfileData.bio && (
                  <div style={{ width: '100%', padding: '0', marginBottom: '15px', color: 'var(--text-primary)', fontSize: '0.95rem', lineHeight: '1.4', textAlign: 'left', wordWrap: 'break-word', whiteSpace: 'pre-wrap' }}>
                    {publicProfileData.bio}
                  </div>
                )}
                {publicProfileData.age && publicProfileData.gender && (
                  <div className="profile-demographics" style={{ marginTop: 0, marginBottom: '8px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ fontSize: '1.2rem', marginBottom: '4px' }}>🎂</span>
                      <span>{publicProfileData.age} Yrs</span>
                    </div>
                    <div style={{ width: '1px', background: 'rgba(128,128,128,0.25)' }}></div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textTransform: 'capitalize' }}>
                      <span style={{ fontSize: '1.2rem', marginBottom: '4px' }}>{publicProfileData.gender === 'male' ? '👨' : '👩'}</span>
                      <span>{publicProfileData.gender}</span>
                    </div>
                  </div>
                )}
                <div className="profile-actions">
                  {isFollowing ? (
                    <>
                      <button className="chat-now-btn" style={{ flex: 1 }} onClick={() => startChatWithUser(publicProfileData)}>Message</button>
                      <button className="chat-now-btn" style={{ flex: 1, background: 'var(--insta-gradient)' }} onClick={() => unfollowUser(publicProfileData._id)}>Unfollow</button>
                    </>
                  ) : hasRequested ? (
                    <button className="chat-now-btn" style={{ background: 'var(--insta-gradient)', width: '100%' }} onClick={() => unfollowUser(publicProfileData._id)}>Cancel Request</button>
                  ) : (
                    <button className="chat-now-btn" style={{ width: '100%' }} onClick={() => sendFollowRequest(publicProfileData._id)}>Follow</button>
                  )}
                </div>
                {publicProfileData.mutualConnections && publicProfileData.mutualConnections.totalCount > 0 && (
                  <div 
                    onClick={() => handleConnectionsClick('mutual', publicProfileData._id)}
                    style={{ 
                      display: 'flex', alignItems: 'center', width: '100%', padding: '10px 15px', 
                      background: 'rgba(255,255,255,0.05)', borderRadius: '12px', marginTop: '10px', 
                      cursor: 'pointer', boxSizing: 'border-box'
                    }}
                  >
                    <div style={{ display: 'flex', marginRight: '10px' }}>
                      {publicProfileData.mutualConnections.previewUsers.map((mu, i) => (
                        <div key={mu._id} style={{
                          width: '24px', height: '24px', borderRadius: '50%', background: 'var(--insta-gradient)', 
                          border: '2px solid #000', marginLeft: i > 0 ? '-10px' : '0', overflow: 'hidden', zIndex: 3 - i
                        }}>
                          {mu.avatarUrl ? <img src={mu.avatarUrl} alt="" style={{width: '100%', height: '100%', objectFit: 'cover'}} /> : <div style={{width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px'}}>{mu.username.charAt(0).toUpperCase()}</div>}
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', flex: 1, textAlign: 'left' }}>
                      Followed by <strong>{publicProfileData.mutualConnections.previewUsers[0].username}</strong>
                      {publicProfileData.mutualConnections.totalCount > 1 && 
                        ` and ${publicProfileData.mutualConnections.totalCount - 1} other${publicProfileData.mutualConnections.totalCount - 1 > 1 ? 's' : ''}`
                      }
                    </div>
                    <div style={{ fontSize: '1.2rem', color: 'var(--text-secondary)' }}>›</div>
                  </div>
                )}

                {/* Highlights Section */}
                {publicProfileData.highlights && publicProfileData.highlights.length > 0 && (
                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <div style={{ display: 'flex', overflowX: 'auto', gap: '15px', paddingBottom: '10px' }} className="hide-scrollbar">
                      {publicProfileData.highlights.map((highlight, index) => (
                        <div 
                          key={highlight._id}
                          onClick={() => {
                            setProfileStoryGroups([{
                              user: {
                                _id: publicProfileData._id,
                                username: publicProfileData.username,
                                avatarUrl: publicProfileData.avatarUrl
                              },
                              stories: publicProfileData.highlights
                            }]);
                            setCurrentStoryUserIndex(0);
                            setCurrentStoryIndex(index);
                            setStoryViewerActive(true);
                          }}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', flexShrink: 0
                          }}
                        >
                          <div style={{
                            width: '64px', height: '64px', borderRadius: '50%',
                            padding: '2px', background: 'var(--insta-gradient)', border: '2px solid #ccc',
                            display: 'flex', justifyContent: 'center', alignItems: 'center',
                            overflow: 'hidden'
                          }}>
                            {highlight.mediaType === 'video' ? (
                              <video src={highlight.mediaUrl} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                            ) : (
                              <img src={highlight.mediaUrl} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                            )}
                          </div>
                          <span style={{ fontSize: '0.75rem', marginTop: '5px', color: 'var(--text-secondary)' }}>Highlight</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Highlights empty-state: user has added no highlights */}
                {(!publicProfileData.highlights || publicProfileData.highlights.length === 0) && (
                  <div style={{ marginTop: '20px', width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', gap: '15px' }}>
                      {[0, 1, 2].map((s) => (
                        <div key={s} style={{ width: '64px', height: '64px', borderRadius: '50%', border: '1px dashed rgba(128,128,128,0.45)', background: 'rgba(128,128,128,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Star size={20} color="var(--text-secondary)" />
                        </div>
                      ))}
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No highlights yet</span>
                  </div>
                )}

                {publicProfileData.globalStories && publicProfileData.globalStories.length > 0 && (
                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <h3 style={{ fontSize: '1.1rem', marginBottom: '10px' }}>Global Stories</h3>
                    <div className="profile-stories-grid">
                      {groupStoriesByDay(showAllGlobalStoriesPublic ? publicProfileData.globalStories : publicProfileData.globalStories).slice(0, showAllGlobalStoriesPublic ? 999 : 3).map((group, index, allGroups) => {
                        const firstStory = group.stories[0];
                        return (
                        <div key={group.date} className="profile-story-tile" onClick={() => { 
                          const viewerGroups = allGroups.map(g => ({
                            user: { _id: publicProfileData._id, username: publicProfileData.username, avatarUrl: publicProfileData.avatarUrl },
                            stories: g.stories
                          }));
                          setProfileStoryGroups(viewerGroups); 
                          setCurrentStoryUserIndex(index); 
                          setCurrentStoryIndex(0); 
                          setStoryViewerActive(true); 
                        }}>
                          {firstStory.mediaType === 'video' ? (
                            <video src={firstStory.mediaUrl} className="profile-story-media" style={{ objectFit: 'cover' }} autoPlay loop muted playsInline />
                          ) : (
                            <img src={firstStory.mediaUrl} className="profile-story-media" style={{ objectFit: 'cover' }} alt="global story" />
                          )}
                          <div style={{ position: 'absolute', bottom: '10px', left: '10px', right: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5, background: 'rgba(0,0,0,0.5)', padding: '4px 8px', borderRadius: '6px' }}>
                            <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 'bold', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>{group.date}</span>
                            <span style={{ color: '#fff', fontSize: '0.75rem', flexShrink: 0 }}>{group.stories.length}</span>
                          </div>
                        </div>
                      )})}
                    </div>
                    {groupStoriesByDay(publicProfileData.globalStories).length > 3 && (
                      <button 
                        onClick={() => {
                          setUserGlobalStoriesUserId(publicProfileData._id);
                          setUserGlobalStoriesUserInfo({ username: publicProfileData.username, avatarUrl: publicProfileData.avatarUrl });
                          setUserGlobalStories([]);
                          fetchUserGlobalStories(publicProfileData._id, 1, false);
                          setActiveTab('user-global-stories');
                        }}
                        style={{ marginTop: '10px', background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', color: 'var(--brand-blue)', cursor: 'pointer', width: '100%', textAlign: 'center', padding: '10px', fontSize: '0.9rem', fontWeight: 600 }}
                      >
                        See More
                      </button>
                    )}
                  </div>
                )}

                {/* Empty state: no global stories */}
                {(!publicProfileData.globalStories || publicProfileData.globalStories.length === 0) && (
                  <div style={{
                    marginTop: '24px', width: '100%',
                    minHeight: '30vh',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    padding: '32px 20px', textAlign: 'center',
                    border: '1px dashed rgba(128,128,128,0.45)', borderRadius: '4px',
                    background: 'rgba(128,128,128,0.06)'
                  }}>
                    <div style={{
                      width: '68px', height: '68px', borderRadius: '50%',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'rgba(128,128,128,0.12)', marginBottom: '16px'
                    }}>
                      <Camera size={30} color="var(--text-secondary)" />
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '6px' }}>
                      No stories yet
                    </div>
                    <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '300px', lineHeight: '1.45' }}>
                      When @{publicProfileData.username} shares a story, it'll show up here.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );

      case 'messages':
        return (
          <div className="chat-container">
            <div className={`chat-list ${activeChatUser ? 'hide-on-mobile' : ''}`}>
              <div className="chat-list-header" style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                position: 'sticky',
                top: 0,
                zIndex: 20
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}><h2 style={{ margin: 0 }}>Chats</h2>{activeTab === 'chats' && <button type="button" onClick={() => setActiveTab('roomsHub')} style={{ whiteSpace: 'nowrap', padding: '5px 12px', borderRadius: 999, border: '1px solid rgba(250,200,210,0.5)', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>RoomHubs</button>}</div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" className="header-icon-btn" aria-label="Search people" onClick={() => setActiveTab('search')}>
                    <SearchIcon size={18} />
                  </button>
                  <button type="button" className="header-icon-btn" aria-label="New chat" onClick={() => setActiveTab('search')}>
                    <Edit size={18} />
                  </button>
                </div>
              </div>
              
              <div className="tw-storybar-wrap">
                <style>{`
                  .tw-storybar-wrap { position: relative; }
                  .story-bar-container.tw-storybar { display: flex; gap: 16px; padding: 16px 14px; overflow-x: auto; border-bottom: 1px solid var(--border-color); scrollbar-width: none; -webkit-overflow-scrolling: touch; scroll-behavior: smooth; }
                  .story-bar-container.tw-storybar::-webkit-scrollbar { display: none; }
                  .tw-story { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; flex-shrink: 0; outline: none; -webkit-tap-highlight-color: transparent; }
                  .tw-ring-wrap { position: relative; }
                  .tw-ring { width: 68px; height: 68px; border-radius: 50%; padding: 3px; display: flex; align-items: center; justify-content: center; transition: transform .18s ease; }
                  .tw-story:hover .tw-ring, .tw-story:focus-visible .tw-ring { transform: scale(1.07); }
                  .tw-story:active .tw-ring { transform: scale(.95); }
                  .tw-ring-inner { width: 100%; height: 100%; border-radius: 50%; overflow: hidden; border: 2.5px solid #050505; background: var(--insta-gradient, linear-gradient(135deg,#00c6ff,#0072ff)); display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 700; }
                  .tw-ring-inner img { width: 100%; height: 100%; object-fit: cover; }
                  .tw-count { position: absolute; top: -2px; right: -2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: linear-gradient(135deg,#00c6ff,#0072ff); color: #fff; font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center; border: 2px solid #050505; box-shadow: 0 2px 8px rgba(0,114,255,.5); pointer-events: none; }
                  .tw-add-badge { position: absolute; bottom: -2px; right: -2px; background: var(--brand-blue,#0072ff); border-radius: 50%; padding: 2px; display: flex; align-items: center; justify-content: center; border: 2px solid #050505; box-shadow: 0 2px 8px rgba(0,114,255,.55); cursor: pointer; }
                  .tw-name { font-size: .74rem; color: var(--chat-header-text, #eaeaea); max-width: 74px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                  .tw-story-skel { width: 68px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; }
                  .tw-skel-ring { width: 68px; height: 68px; border-radius: 50%; background: linear-gradient(90deg,#111 25%,#1e1e1e 37%,#111 63%); background-size: 400% 100%; animation: tw-shimmer 1.4s ease infinite; }
                  .tw-skel-line { width: 44px; height: 8px; border-radius: 4px; background: linear-gradient(90deg,#111 25%,#1e1e1e 37%,#111 63%); background-size: 400% 100%; animation: tw-shimmer 1.4s ease infinite; }
                  @keyframes tw-shimmer { 0% { background-position: 100% 0 } 100% { background-position: 0 0 } }
                  .tw-storybar-arrow { position: absolute; top: 52px; transform: translateY(-50%); width: 28px; height: 28px; border-radius: 50%; border: 1px solid rgba(255,255,255,.12); background: rgba(10,10,10,.72); color: #fff; display: none; align-items: center; justify-content: center; cursor: pointer; z-index: 5; backdrop-filter: blur(4px); }
                  .tw-storybar-arrow:hover { background: rgba(0,114,255,.85); }
                  .tw-storybar-arrow-l { left: 2px; } .tw-storybar-arrow-r { right: 2px; }
                  @media (min-width: 900px) { .tw-storybar-arrow { display: flex; } }
                `}</style>
                <input type="file" accept="image/*,video/*" style={{ display: 'none' }} ref={storyFileInputRef} onChange={handleStorySelect} onClick={(e) => { e.target.value = null; }} />

                <button type="button" className="tw-storybar-arrow tw-storybar-arrow-l" onClick={() => scrollStoryBar(-1)} aria-label="Scroll stories left"><ChevronLeft size={18} /></button>
                <button type="button" className="tw-storybar-arrow tw-storybar-arrow-r" onClick={() => scrollStoryBar(1)} aria-label="Scroll stories right"><ChevronRight size={18} /></button>

                <div className="story-bar-container tw-storybar" ref={storyBarRef}>
                  {/* Your Story — merged create + view tile (self is not duplicated below). */}
                  {(() => {
                    const a = analyzeStoryGroup(myStoryGroup);
                    const hasStory = !!myStoryGroup;
                    const activate = () => { hasStory ? openStoryByUserId(user?._id || user?.id) : openStoryCamera('user', 'story'); };
                    return (
                      <div className="tw-story" role="button" tabIndex={0} aria-label="Your story" onClick={activate}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } }}>
                        <div className="tw-ring-wrap">
                          <div className="tw-ring" style={{ background: a ? storyRingBg(a) : 'transparent' }}>
                            <div className="tw-ring-inner" style={{ border: hasStory ? '2.5px solid #050505' : '2px solid #333' }}>
                              {storyUploading ? <Loader2 className="rotating" size={24} color="#fff" /> : (user.avatarUrl ? <img src={user.avatarUrl} alt="me" /> : (user.username || '?').charAt(0).toUpperCase())}
                            </div>
                          </div>
                          <div className="tw-add-badge" title="Add to your story" onClick={(e) => { e.stopPropagation(); openStoryCamera('user', 'story'); }}>
                            <PlusCircle size={14} color="#fff" />
                          </div>
                          {hasStory && a.total > 1 && <div className="tw-count">{a.total}</div>}
                        </div>
                        <span className="tw-name">{storyUploading ? 'Posting…' : 'Your Story'}</span>
                      </div>
                    );
                  })()}

                  {/* Skeleton shimmer while the first story fetch is in flight. */}
                  {storiesLoading && groupedStories.length === 0 && [0, 1, 2, 3, 4].map(i => (
                    <div className="tw-story-skel" key={`skel-${i}`} aria-hidden="true">
                      <div className="tw-skel-ring" /><div className="tw-skel-line" />
                    </div>
                  ))}

                  {/* Friends' stories — self is skipped (rendered as the tile above). */}
                  {groupedStories.map((group) => {
                    if (String(group.user._id) === currentUserIdStr) return null;
                    const a = analyzeStoryGroup(group);
                    const uname = group.user.username || 'user';
                    return (
                      <div key={group.user._id} className="tw-story" role="button" tabIndex={0} aria-label={`${uname}'s story`}
                        onClick={() => openStoryByUserId(group.user._id)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStoryByUserId(group.user._id); } }}>
                        <div className="tw-ring-wrap">
                          <div className="tw-ring" style={{ background: storyRingBg(a) }}>
                            <div className="tw-ring-inner">
                              {group.user.avatarUrl ? <img src={group.user.avatarUrl} alt="avatar" /> : uname.charAt(0).toUpperCase()}
                            </div>
                          </div>
                          {a.total > 1 && <div className="tw-count">{a.total}</div>}
                        </div>
                        <span className="tw-name">{uname.length > 8 ? uname.substring(0, 8) + '…' : uname}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="chat-users-scroll" onScroll={handleChatsScroll}>
                {recentChats.map((chatUser) => {
                  const isOnline = onlineUsersSet.has(chatUser._id);
                  const unreadCount = unreadMessages[chatUser._id] || 0;
                  
                  // Story ring for this chat user — shared helper + O(1) memoized lookup
                  // (was an inline O(n) findIndex per row + duplicated ring logic).
                  const chatUserIdx = storyIndexById.get(String(chatUser._id));
                  const chatUserStoryGroup = chatUserIdx != null ? groupedStories[chatUserIdx] : null;
                  const hasRing = !!chatUserStoryGroup;
                  const ringBackground = storyRingBg(analyzeStoryGroup(chatUserStoryGroup));

                  return (
                    <div 
                      key={chatUser._id} 
                      className={`chat-user-item ${activeChatUser?._id === chatUser._id ? 'active' : ''}`}
                      onClick={() => startChatWithUser(chatUser)}
                    >
                      <div 
                        className="user-avatar-small" 
                        style={{ width: '58px', height: '58px', minWidth: '58px', background: ringBackground, padding: hasRing ? '3px' : '0', borderRadius: '50%', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const userId = String(chatUser?._id || chatUser?.id || '');
                          const storyGroupIdx = Array.isArray(groupedStories)
                            ? groupedStories.findIndex(g => String(g.user?._id || g.user?.id || g._id || '') === userId)
                            : -1;
                          if (hasRing || chatUserStoryGroup || storyGroupIdx !== -1) {
                            if (storyGroupIdx !== -1 && typeof openStoryViewer === 'function') {
                              openStoryViewer('grouped', storyGroupIdx, 0);
                              return;
                            }
                            if (typeof openStoryByUserId === 'function' && userId) {
                              openStoryByUserId(userId);
                              return;
                            }
                          }
                          if (typeof openAvatarOrStory === 'function') {
                            openAvatarOrStory(e, chatUser, false);
                          } else {
                            setAvatarLightbox({
                              url: chatUser?.avatarUrl || chatUser?.avatar || '',
                              username: chatUser?.username || 'User',
                              user: chatUser
                            });
                          }
                        }}
                      >
                        <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', border: hasRing ? '2px solid #050505' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--insta-gradient)' }}>
                          {chatUser.avatarUrl ? <img src={chatUser.avatarUrl} alt='avatar' style={{width: '100%', height: '100%', objectFit: 'cover'}} /> : chatUser.username.charAt(0).toUpperCase()}
                        </div>
                      </div>
                      <div className="user-names">
                        <span className="user-username">@{chatUser.username}</span>
                        {typingUsers[chatUser._id] ? (
                          <span style={{ fontSize: '0.78rem', color: 'var(--brand-blue, #0072ff)', fontWeight: 600 }}>
                            typing…
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.78rem', color: isOnline ? '#34d399' : 'var(--chat-user-subtext, #94a3b8)', fontWeight: isOnline ? 500 : 'normal' }}>
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        )}
                      </div>
                      {unreadCount > 0 && (
                        <div style={{
                          marginLeft: 'auto',
                          background: 'var(--brand-blue, #0072ff)',
                          color: '#ffffff',
                          borderRadius: '10px',
                          padding: '2px 7px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </div>
                      )}
                      {isOnline && unreadCount === 0 && <div className="chat-user-status" />}
                    </div>
                  );
                })}
                {isFetchingChats && recentChats.length > 0 && (
                  <div style={{ textAlign: 'center', padding: '12px', color: '#888', fontSize: '0.85rem' }}>Loading more...</div>
                )}
                {isFetchingChats && recentChats.length === 0 ? (
                  <div className="chats-skeleton-loader" style={{ padding: '10px' }}>
                    {[1, 2, 3, 4, 5].map(i => (
                      <div key={i} className="chat-list-item" style={{ cursor: 'default', borderBottom: '1px solid #333' }}>
                        <div className="skeleton-avatar shimmer"></div>
                        <div className="skeleton-details">
                          <div className="skeleton-name shimmer"></div>
                          <div className="skeleton-status shimmer"></div>
                        </div>
                      </div>
                    ))}
                    <div style={{ textAlign: 'center', marginTop: '15px', color: '#888', fontSize: '0.85rem' }}>Loading chats...</div>
                  </div>
                ) : chatsError ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: '#ff4444', fontSize: '0.9rem' }}>
                    {chatsError}
                  </div>
                ) : (
                  recentChats.length === 0 && (
                    <div style={{ padding: '20px', textAlign: 'center', color: '#a8a8a8', fontSize: '0.9rem' }}>
                      No recent chats. Search and follow users to start chatting!
                    </div>
                  )
                )}
              </div>
            </div>

            <div className={`chat-area ${!activeChatUser ? 'hide-on-mobile' : ''}`} style={{ position: 'relative' }}>
              {activeChatUser ? (
                <>
                  <div className="chat-room-header">
                    <div className="chat-header-info">
                      <button 
                        className="back-btn" 
                        onClick={() => {
                          setActiveChatUser(null);
                          setActiveTab('messages'); // Back to chats list
                        }}
                        style={{ border: 'none', background: 'transparent', fontSize: '1.2rem', cursor: 'pointer', marginRight: '8px' }}
                      >
                        ←
                      </button>
                      {(() => {
                        // One lookup + shared ring helper (was three duplicate findIndex calls).
                        const idx = storyIndexById.get(String(activeChatUser._id));
                        const grp = idx != null ? groupedStories[idx] : null;
                        const hasRing = !!grp;
                        const activate = () => { if (grp) openStoryByUserId(activeChatUser._id); else viewPublicProfile(activeChatUser._id); };
                        return (
                          <div
                            className="user-avatar-small"
                            role="button"
                            tabIndex={0}
                            aria-label={hasRing ? `View ${activeChatUser.username}'s story` : 'View profile'}
                            onClick={activate}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } }}
                            style={{ width: '54px', height: '54px', minWidth: '54px', background: storyRingBg(analyzeStoryGroup(grp)), padding: hasRing ? '3px' : '0', borderRadius: '50%', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
                          >
                            <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', border: hasRing ? '2px solid #050505' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--insta-gradient)' }}>
                              {activeChatUser.avatarUrl ? <img src={activeChatUser.avatarUrl} alt='avatar' style={{width: '100%', height: '100%', objectFit: 'cover'}} /> : activeChatUser.username.charAt(0).toUpperCase()}
                            </div>
                          </div>
                        );
                      })()}
                      <div className="user-names" onClick={() => viewPublicProfile(activeChatUser._id)} style={{ cursor: 'pointer' }}>
                        <span className="user-username">@{activeChatUser.username}</span>
                        <span style={{ fontSize: '0.75rem', color: onlineUsersSet.has(activeChatUser._id) ? '#2bd856' : 'var(--chat-user-subtext, #a8a8a8)' }}>
                          {onlineUsersSet.has(activeChatUser._id) ? 'Active now' : 'offline'}
                        </span>
                      </div>
                    </div>
                    <div className="chat-actions" style={{ position: 'relative' }}>
                      <button className="action-icon-btn call-audio" onClick={() => callUser(String(activeChatUser._id), activeChatUser.username, activeChatUser.avatarUrl, false)}><Phone size={22} /></button>
                      <button className="action-icon-btn call-video" onClick={() => callUser(String(activeChatUser._id), activeChatUser.username, activeChatUser.avatarUrl, true)}><Video size={22} /></button>
                      <button className="action-icon-btn" onClick={(e) => { e.stopPropagation(); setShowChatSettingsMenu(!showChatSettingsMenu); }}><MoreVertical size={22} /></button>
                      
                      {showChatSettingsMenu && (
                        <>
                          <div 
                            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9998, cursor: 'default' }} 
                            onClick={(e) => { e.stopPropagation(); setShowChatSettingsMenu(false); }}
                            onTouchStart={(e) => { e.stopPropagation(); setShowChatSettingsMenu(false); }}
                          />
                          <div 
                            onClick={(e) => e.stopPropagation()}
                            style={{
                            position: 'absolute',
                            top: '45px',
                            right: '0',
                            background: 'var(--panel-bg, #1a1a1a)',
                            border: '1px solid var(--border-color, #333)',
                            borderRadius: '12px',
                            padding: '8px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px',
                            zIndex: 9999,
                            minWidth: '210px',
                            boxShadow: '0 10px 25px rgba(0,0,0,0.35)'
                          }}>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowChatSettingsMenu(false);
                                viewPublicProfile(activeChatUser._id);
                              }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px',
                                background: 'transparent', border: 'none', color: 'var(--text-primary, #fff)',
                                padding: '10px', cursor: 'pointer', borderRadius: '8px',
                                fontSize: '0.9rem', fontWeight: '600', textAlign: 'left',
                                width: '100%'
                              }}
                              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(128, 128, 128, 0.15)'}
                              onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <Eye size={18} /> View Profile
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowChatSettingsMenu(false);
                                setShowThemesModal(true);
                                window.history.pushState({ modal: 'themes' }, '');
                              }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px',
                                background: 'transparent', border: 'none', color: 'var(--text-primary, #fff)',
                                padding: '10px', cursor: 'pointer', borderRadius: '8px',
                                fontSize: '0.9rem', fontWeight: '600', textAlign: 'left',
                                width: '100%'
                              }}
                              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(128, 128, 128, 0.15)'}
                              onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <Palette size={18} /> Theme
                            </button>
                            {(() => {
                              const isBlockedNow = blockedIds.has(String(activeChatUser._id));
                              return (
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowChatSettingsMenu(false);
                                if (isBlockedNow) handleUnblockUser(); else handleBlockUser();
                              }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px',
                                background: 'transparent', border: 'none', color: isBlockedNow ? 'var(--brand-blue, #0095f6)' : 'var(--brand-red, #ff4b4b)',
                                padding: '10px', cursor: 'pointer', borderRadius: '8px',
                                fontSize: '0.9rem', fontWeight: '600', textAlign: 'left',
                                width: '100%'
                              }}
                              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(128, 128, 128, 0.15)'}
                              onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              {isBlockedNow ? <><UserCheck size={18} /> Unblock user</> : <><Ban size={18} /> Block user</>}
                            </button>
                              );
                            })()}
                            <div style={{ height: '1px', background: 'var(--border-color, #333)', margin: '4px 2px' }} />
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowChatSettingsMenu(false);
                                openReportModal({ id: activeChatUser._id, username: activeChatUser.username, isAnonymous: false });
                              }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px',
                                background: 'transparent', border: 'none', color: 'var(--brand-red, #ff4b4b)',
                                padding: '10px', cursor: 'pointer', borderRadius: '8px',
                                fontSize: '0.9rem', fontWeight: '600', textAlign: 'left',
                                width: '100%'
                              }}
                              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(255, 75, 75, 0.1)'}
                              onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <Flag size={18} /> Report user
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowChatSettingsMenu(false);
                                handleDeleteChat();
                              }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px',
                                background: 'transparent', border: 'none', color: 'var(--brand-red, #ff4b4b)',
                                padding: '10px', cursor: 'pointer', borderRadius: '8px',
                                fontSize: '0.9rem', fontWeight: '600', textAlign: 'left',
                                width: '100%'
                              }}
                              onMouseOver={(e) => e.currentTarget.style.background = 'rgba(255, 75, 75, 0.1)'}
                              onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <Trash2 size={18} /> Delete all chats
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div ref={chatMessagesRef} className="chat-messages-area" onScroll={handleChatScroll} style={{ background: user?.chatThemes?.[activeChatUser._id] ? CHAT_THEMES.find(t => t.id === user.chatThemes[activeChatUser._id])?.bg : 'transparent', flex: 1, overflowY: 'auto' }}>
                    {isFetchingMessages && messages.length === 0 ? (
                      <div className="messages-skeleton-loader" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', boxSizing: 'border-box' }}>
                        <div className="msg-wrapper received" style={{ display: 'flex', justifyContent: 'flex-start' }}><div className="msg-bubble shimmer" style={{ width: '60%', height: '45px', borderRadius: '20px' }}></div></div>
                        <div className="msg-wrapper sent" style={{ display: 'flex', justifyContent: 'flex-end' }}><div className="msg-bubble shimmer" style={{ width: '40%', height: '45px', borderRadius: '20px' }}></div></div>
                        <div className="msg-wrapper received" style={{ display: 'flex', justifyContent: 'flex-start' }}><div className="msg-bubble shimmer" style={{ width: '75%', height: '60px', borderRadius: '20px' }}></div></div>
                        <div className="msg-wrapper sent" style={{ display: 'flex', justifyContent: 'flex-end' }}><div className="msg-bubble shimmer" style={{ width: '50%', height: '45px', borderRadius: '20px' }}></div></div>
                      </div>
                    ) : (
                      <>
                        {isFetchingMessages && messages.length > 0 && (
                          <div style={{ textAlign: 'center', padding: '10px', color: '#888', fontSize: '0.85rem' }}>Loading older messages...</div>
                        )}
                        {messages.map((msg, index) => {
                          const showDateSeparator = index === 0 || 
                            new Date(messages[index - 1].createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
                            
                          return (
                            <React.Fragment key={msg._id}>
                              {showDateSeparator && (
                                <div className="date-separator" style={{ textAlign: 'center', margin: '20px 0 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <span style={{ background: 'rgba(0,0,0,0.5)', padding: '4px 12px', borderRadius: '12px', fontSize: '0.75rem', color: '#fff', fontWeight: 500, backdropFilter: 'blur(5px)' }}>
                                    {formatMessageDateSeparator(msg.createdAt)}
                                  </span>
                                </div>
                              )}
                              
                              {msg.messageType === 'system' ? (
                                <div style={{ width: '100%', textAlign: 'center', margin: '15px 0' }}>
                                  <span style={{ background: 'rgba(0,0,0,0.5)', padding: '6px 14px', borderRadius: '4px', fontSize: '0.8rem', color: '#fff', backdropFilter: 'blur(5px)' }}>
                                    {String(msg.sender) === String(user.id || user._id) && msg.message.startsWith(user.username) 
                                      ? msg.message.replace(user.username, 'You') 
                                      : msg.message}
                                  </span>
                                </div>
                              ) : msg.messageType === 'screenshot' ? (
                                <div 
                                  onClick={() => alert(`Screenshot Details\nUser: ${msg.sender === user.id ? user.username : activeChatUser.username}\nDate: ${new Date(msg.createdAt).toLocaleDateString()}\nTime: ${new Date(msg.createdAt).toLocaleTimeString()}`)}
                                  style={{ width: '100%', textAlign: 'center', margin: '15px 0', fontSize: '0.85rem', color: '#888', fontStyle: 'italic', cursor: 'pointer' }}
                                >
                                  {msg.sender === user.id ? `${user.username} took a screenshot!` : `${activeChatUser.username} took a screenshot!`}
                                </div>
                              ) : (
                              <div className={`msg-wrapper ${msg.sender === user.id ? 'sent' : 'received'}`} 
                                onTouchStart={(e) => handleTouchStart(e, msg)}
                                onTouchMove={(e) => handleTouchMove(e, msg, msg.sender === user.id)}
                                onTouchEnd={(e) => handleTouchEnd(e, msg, msg.sender === user.id)}
                                onDoubleClick={() => toggleReaction(msg, DEFAULT_REACTION)}
                              >
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: msg.sender === user.id ? 'flex-end' : 'flex-start', width: '100%' }}>
                          <div 
                            id={`msg-bubble-${msg._id}`} 
                          className="msg-bubble"
                          onClick={() => setSelectedMsgId(prev => prev === msg._id ? null : msg._id)}
                        >
                          {msg.replyTo && (
                            <div className="msg-reply-box" onClick={() => {
                               const el = document.getElementById(`msg-bubble-${msg.replyTo.messageId}`);
                               if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}>
                              <div className="reply-preview">
                                <span className="reply-sender">{msg.replyTo.senderName}</span>
                                <p>{msg.replyTo.messageText ? renderMessageText(msg.replyTo.messageText, { linkColor: '#60a5fa', mentionColor: '#38bdf8', onMentionClick: handleMentionClick, resolveMentionUser }) : (msg.replyTo.messageType === 'image' ? '📷 Photo' : '🎤 Voice Note')}</p>
                              </div>
                            </div>
                          )}

                          {msg.messageType === 'image' && msg.fileUrl && (
                            <div className="msg-image-container" style={{ marginTop: '5px', marginBottom: '5px' }}>
                              {msg.isViewOnce ? (
                                msg.isViewed ? (
                                  <div style={{ padding: '10px 20px', background: 'rgba(255,255,255,0.1)', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '8px', color: '#a8a8a8' }}>
                                    <ImageIcon size={18} /> Opened
                                  </div>
                                ) : (
                                  <button onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    if (String(msg.sender) !== String(user._id || user.id)) {
                                      socket.emit('mark_viewed', { messageId: msg._id, receiverId: user.id || user._id, senderId: msg.sender });
                                      setMessages(prev => prev.map(m => m._id === msg._id ? { ...m, isViewed: true } : m));
                                    } else {
                                      // Sender can view their own view-once image as many times as they want
                                      // It will be locked when the receiver opens it and triggers a message_viewed socket event
                                    }
                                    setFullScreenMedia({ url: msg.fileUrl.startsWith('http') ? msg.fileUrl : `${API_URL}${msg.fileUrl}`, isViewOnce: true });
                                  }} style={{ padding: '10px 20px', background: 'var(--brand-blue)', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', border: 'none', cursor: 'pointer' }}>
                                    <ImageIcon size={18} /> View Photo
                                  </button>
                                )
                              ) : (
                                <img 
                                  src={msg.fileUrl.startsWith('http') ? msg.fileUrl : `${API_URL}${msg.fileUrl}`} 
                                  alt="Sent Photo" 
                                  style={{ maxWidth: '100%', borderRadius: '10px', cursor: 'pointer' }} 
                                  onClick={() => setFullScreenMedia({ url: msg.fileUrl.startsWith('http') ? msg.fileUrl : `${API_URL}${msg.fileUrl}`, isViewOnce: false })}
                                />
                              )}
                            </div>
                          )}

                          {msg.messageType === 'audio' && (
                            <div className="msg-audio-container" style={{ marginTop: '5px', marginBottom: '5px' }}>
                              <audio controls src={msg.fileUrl.startsWith('http') ? msg.fileUrl : `${API_URL}${msg.fileUrl}`} style={{ width: '200px', height: '40px' }} />
                            </div>
                          )}
                          
                          <p className="msg-text" style={msg.isDeletedForEveryone ? { fontStyle: 'italic', color: 'rgba(255,255,255,0.6)' } : {}}>
                            {msg.isDeletedForEveryone 
                              ? (msg.sender === user.id ? '🚫 You deleted this message' : '🚫 This message was deleted') 
                              : (() => {
                              if (msg.message && msg.message.startsWith('Check out this story: ')) {
                                const parts = msg.message.split('|:::|');
                                const linkPart = parts[0];
                                const storyId = linkPart.split('/stories/')[1];
                                const storyOwnerUsername = parts[1] || 'Unknown';
                                const storyOwnerAvatar = parts[2] || '';
                                const storyOwnerGender = parts[3] || 'male';
                                
                                return (
                                  <div 
                                    onClick={() => {
                                      if (storyId) openSharedStory(storyId);
                                    }}
                                    style={{ 
                                      display: 'flex', alignItems: 'center', gap: '10px', 
                                      background: 'rgba(255,255,255,0.1)', padding: '10px', 
                                      borderRadius: '10px', cursor: 'pointer', marginTop: '5px',
                                      width: '240px', maxWidth: '100%'
                                    }}
                                  >
                                    <div style={{ position: 'relative', flexShrink: 0 }}>
                                      {storyOwnerAvatar ? (
                                        <img 
                                          src={storyOwnerAvatar.startsWith('http') ? storyOwnerAvatar : `${API_URL}${storyOwnerAvatar}`}
                                          alt="avatar"
                                          style={{ width: '45px', height: '45px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #0095f6' }}
                                        />
                                      ) : (
                                        <div style={{ width: '45px', height: '45px', borderRadius: '50%', border: '2px solid #0095f6', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--insta-gradient)', fontSize: '1.2rem', fontWeight: 'bold' }}>
                                          {storyOwnerUsername.charAt(0).toUpperCase()}
                                        </div>
                                      )}
                                      <div style={{ position: 'absolute', bottom: -2, right: -2, background: '#0095f6', borderRadius: '50%', padding: '4px', border: '2px solid #111' }}>
                                        <Play size={10} color="#fff" fill="#fff" />
                                      </div>
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                                      <span style={{ fontWeight: 'bold', fontSize: '0.95rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{storyOwnerUsername}'s Story</span>
                                      <span style={{ fontSize: '0.8rem', opacity: 0.8 }}>Click to view story</span>
                                    </div>
                                  </div>
                                );
                              }
                              return renderMessageText(msg.message, { linkColor: '#60a5fa', mentionColor: '#38bdf8', onMentionClick: handleMentionClick, resolveMentionUser });
                            })()}
                          </p>
                          </div>
                          {/* Always-visible meta row under the bubble: time + read receipt */}
                          {!msg.isDeletedForEveryone && (
                            <div className="msg-meta">
                              {/* Receipt states: single tick = sent only (partner's device never
                                  got it while they were offline), double grey = delivered, double
                                  blue = read. A missing isDelivered (legacy rows) counts as
                                  delivered so old chats don't regress to one tick. */}
                              <span>{formatTime(msg.createdAt)}</span>
                              {msg.sender === user.id && (
                                msg.isViewed ? (
                                  <span className="msg-receipt read" title="Read"><CheckCheck size={14} strokeWidth={2.6} /></span>
                                ) : msg.isDelivered !== false ? (
                                  <span className="msg-receipt delivered" title="Delivered"><CheckCheck size={14} strokeWidth={2.6} /></span>
                                ) : (
                                  <span className="msg-receipt" title="Sent"><Check size={13} strokeWidth={2.6} /></span>
                                )
                              )}
                            </div>
                          )}
                          {(() => {
                            const rx = msg.reactions || [];
                            if (!rx.length) return null;
                            const uid = String(user.id || user._id);
                            const grouped = {};
                            rx.forEach(r => { grouped[r.emoji] = (grouped[r.emoji] || 0) + 1; });
                            return (
                              <div className={`msg-reactions ${msg.sender === user.id ? 'sent' : 'received'}`}>
                                {Object.entries(grouped).map(([emoji, count]) => {
                                  const mine = rx.some(r => r.emoji === emoji && String(r.userId) === uid);
                                  return (
                                    <button key={emoji} type="button" className={`reaction-pill${mine ? ' mine' : ''}`}
                                      onClick={() => toggleReaction(msg, emoji)} title={mine ? 'Tap to remove' : 'React'}>
                                      <span>{emoji}</span>{count > 1 && <span className="reaction-count">{count}</span>}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </div>
                        {swipeMsgId === msg._id && (
                          <div className={`swipe-reply-icon ${msg.sender === user.id ? 'sent-icon' : 'received-icon'}`}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 17 4 12 9 7"></polyline><path d="M20 18v-2a4 4 0 0 0-4-4H4"></path></svg>
                          </div>
                        )}
                        
                        {/* Context Menu for Delete */}
                        {contextMenu.visible && contextMenu.msgId === msg._id && (
                          <div className={`msg-context-menu ${msg.sender === user.id ? 'sent-menu' : 'received-menu'}`}>
                            <div className="reaction-row">
                              {REACTION_EMOJIS.map(emoji => (
                                <button key={emoji} type="button" className="reaction-btn" onClick={() => toggleReaction(msg, emoji)}>{emoji}</button>
                              ))}
                            </div>
                            <button onClick={() => deleteMessage('me')} className="context-btn"><Trash2 size={14} /> Delete for me</button>
                            {contextMenu.isSender && (
                              <button onClick={() => deleteMessage('everyone')} className="context-btn" style={{ color: '#ff4b4b' }}><Trash2 size={14} /> Delete for everyone</button>
                            )}
                            <button onClick={() => setContextMenu({ visible: false, msgId: null, isSender: false })} className="context-btn"><X size={14} /> Cancel</button>
                          </div>
                        )}
                      </div>
                      )}
                      </React.Fragment>
                    );
                    })}
                    {partnerTyping && (
                      <div className="msg-wrapper received">
                        <div className="msg-bubble" style={{ opacity: 0.7, padding: '8px 12px', fontSize: '0.85rem', color: '#a8a8a8', fontStyle: 'italic', background: 'rgba(255,255,255,0.05)' }}>
                          @{activeChatUser.username} is typing...
                        </div>
                      </div>
                    )}
                    </>
                    )}
                    <div ref={messagesEndRef} style={{ height: '20px', flexShrink: 0 }} />
                  </div>

                  {/* Jump-to-latest button: appears only after the user scrolls up to read
                      older messages; tapping it smoothly returns to the newest message. */}
                  <button
                    onClick={scrollToLatest}
                    aria-label="Scroll to latest message"
                    title="Latest messages"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      bottom: '96px',
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      border: '1px solid var(--border-color, #333)',
                      background: 'var(--panel-bg, #1a1a1a)',
                      color: 'var(--text-primary, #fff)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
                      opacity: showScrollToLatest ? 1 : 0,
                      transform: showScrollToLatest ? 'translate(-50%, 0)' : 'translate(-50%, 12px)',
                      pointerEvents: showScrollToLatest ? 'auto' : 'none',
                      transition: 'opacity 0.2s ease, transform 0.2s ease',
                      zIndex: 20
                    }}
                  >
                    <ChevronDown size={22} />
                    {newMsgsWhileUp > 0 && (
                      <span style={{
                        position: 'absolute', top: '-4px', right: '-4px',
                        minWidth: '18px', height: '18px', padding: '0 4px',
                        borderRadius: '9px', background: 'linear-gradient(135deg, #00c6ff 0%, #0072ff 100%)',
                        color: '#fff', fontSize: '0.68rem', fontWeight: '800',
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}>{newMsgsWhileUp}</span>
                    )}
                  </button>

                  <form className="chat-input-area" onSubmit={handleSendMessage}>
                    {blockedIds.has(String(activeChatUser._id)) && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', padding: '10px 12px', marginBottom: '8px', borderRadius: '12px', background: 'var(--brand-red, #ff4b4b)', color: '#fff', fontSize: '0.85rem', fontWeight: 600 }}>
                        <Ban size={16} /> You blocked this user. They can't message you.
                        <button type="button" onClick={handleUnblockUser} style={{ background: '#fff', color: 'var(--brand-red, #ff4b4b)', border: 'none', borderRadius: '20px', padding: '4px 14px', fontWeight: 700, cursor: 'pointer' }}>Unblock</button>
                      </div>
                    )}
                    {replyingTo && (
                      <div className="replying-to-banner">
                        <div className="reply-content">
                          <div className="reply-sender">{replyingTo.sender === user.id ? 'You' : activeChatUser.username}</div>
                          <div className="reply-text">{replyingTo.message || (replyingTo.messageType === 'image' ? '📷 Photo' : '🎤 Voice Note')}</div>
                        </div>
                        <button type="button" className="close-reply-btn" onClick={() => setReplyingTo(null)}><X size={20} /></button>
                      </div>
                    )}
                    <div className="chat-input-wrapper">
{!isRecording && (
                        <div style={{ display: 'flex', alignItems: 'center', flex: 1, position: 'relative' }}>
                          <button type="button" className="media-btn chat-camera-btn" aria-label="Open camera to send image" title="Camera" onClick={() => cameraInputRef.current?.click()}>
                            <Camera size={19} strokeWidth={1.9} />
                          </button>
                          <input 
                            type="file" 
                            id="camera-input"
                            accept="image/jpeg, image/png, image/webp" 
                            capture="environment"
                            ref={cameraInputRef} 
                            style={{ display: 'none' }} 
                            onChange={handleImageSelect} 
                          />
                          <textarea
                            id="chat-input"
                            autoComplete="off"
                            placeholder="Message..."
                            className="chat-text-input"
                            style={{ flex: 1, minWidth: 0, padding: '10px 14px', resize: 'none', minHeight: '42px', maxHeight: '120px', lineHeight: '22px', overflowY: 'auto' }}
                            rows={1}
                            onInput={(e) => {
                              e.target.style.height = 'auto';
                              e.target.style.height = `${e.target.scrollHeight}px`;
                              
                              const sendBtn = document.getElementById('main-chat-send-btn');
                              const mediaActions = document.getElementById('main-chat-media-actions');
                              if (e.target.value.trim()) {
                                if (sendBtn) sendBtn.style.display = 'block';
                                if (mediaActions) mediaActions.style.display = 'none';
                              } else {
                                if (sendBtn) sendBtn.style.display = 'none';
                                if (mediaActions) mediaActions.style.display = 'flex';
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                if (e.target.value.trim()) {
                                  handleSendMessage(e, e.target.value);
                                  e.target.value = '';
                                  e.target.style.height = 'auto';
                                  
                                  const sendBtn = document.getElementById('main-chat-send-btn');
                                  const mediaActions = document.getElementById('main-chat-media-actions');
                                  if (sendBtn) sendBtn.style.display = 'none';
                                  if (mediaActions) mediaActions.style.display = 'flex';
                                }
                              }
                            }}
                            onChange={(e) => {
                              if (socket && activeChatUser) {
                                socket.emit('typing_status', { senderId: user.id, receiverId: activeChatUser._id, isTyping: true });
                                if (chatTypingTimeoutRef.current) clearTimeout(chatTypingTimeoutRef.current);
                                chatTypingTimeoutRef.current = setTimeout(() => {
                                  if (socket && activeChatUserRef.current) {
                                    socket.emit('typing_status', { senderId: user.id, receiverId: activeChatUserRef.current._id, isTyping: false });
                                  }
                                }, 2000);
                              }
                            }}
                            onFocus={() => {
                              setTimeout(() => {
                                window.scrollTo({ top: 0, behavior: 'instant' });
                                document.body.scrollTop = 0;
                              }, 100);
                              setTimeout(() => {
                                window.scrollTo({ top: 0, behavior: 'instant' });
                              }, 300);
                            }}
                          />
                        </div>
                      )}

                      {!isRecording && (
                        <div id="main-chat-media-actions" className="media-actions" style={{ display: 'flex', gap: '6px', paddingRight: '8px', alignItems: 'center' }}>
                          <button type="button" className="media-btn chat-media-btn" aria-label="Choose image from gallery" title="Gallery" onClick={() => fileInputRef.current?.click()}>
                            <ImageIcon size={19} strokeWidth={1.9} />
                          </button>
                          <input
                            type="file"
                            accept="image/jpeg, image/png, image/webp"
                            ref={fileInputRef}
                            style={{ display: 'none' }}
                            onChange={handleImageSelect}
                          />
                          <button type="button" className="media-btn chat-media-btn" aria-label="Record voice note" title="Voice message" onClick={startRecording}>
                            <Mic size={19} strokeWidth={1.9} />
                          </button>
                        </div>
                      )}

                      {isRecording && (
                        <div className="chat-recording-bar" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'nowrap', gap: '10px', width: '100%', minHeight: '44px', padding: '4px 6px 4px 14px', borderRadius: '999px', background: '#1e293b', border: '1px solid rgba(255,255,255,0.14)', boxSizing: 'border-box' }}>
                          <div className="chat-recording-status" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 auto', whiteSpace: 'nowrap' }}>
                            <span className="chat-recording-dot" aria-hidden="true" style={{ width: '9px', height: '9px', borderRadius: '999px', background: '#ef4444', flexShrink: 0 }} />
                            <span className="chat-recording-time" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600, fontSize: '0.92rem', color: '#f8fafc', lineHeight: 1 }}>
                              {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, '0')}
                            </span>
                            <span className="chat-recording-label" style={{ fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>Recording...</span>
                          </div>
                          <div className="chat-recording-actions" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            <button type="button" className="chat-rec-cancel-btn" aria-label="Cancel recording" title="Cancel" onClick={cancelRecording} style={{ width: '36px', height: '36px', borderRadius: '999px', border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.18)', color: '#fca5a5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                              <Trash2 size={18} strokeWidth={1.9} />
                            </button>
                            <button type="button" className="chat-rec-send-btn" aria-label="Send voice note" title="Send" onClick={stopRecording} style={{ width: '36px', height: '36px', borderRadius: '999px', border: 'none', background: '#0095f6', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                              <Send size={17} strokeWidth={2} style={{ transform: 'translateX(1px)' }} />
                            </button>
                          </div>
                        </div>
                      )}

                      {!isRecording && (
                        <button id="main-chat-send-btn" type="submit" className="chat-send-btn" disabled={isUploading} onPointerDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); const input = document.getElementById('chat-input'); if(input.value.trim()){ handleSendMessage(e, input.value); input.value = ''; input.style.height = 'auto'; e.currentTarget.style.display = 'none'; const mediaActions = document.getElementById('main-chat-media-actions'); if (mediaActions) mediaActions.style.display = 'flex'; } }} style={{ display: 'none' }}>
                          {isUploading ? <span style={{ fontSize: '12px' }}>...</span> : <Send size={18} />}
                        </button>
                      )}
                    </div>
                  </form>
                </>
              ) : (
                <div className="no-chat-selected">
                  <div className="no-chat-circle"><MessageSquare size={44} /></div>
                  <h3>Your Messages</h3>
                  <p>Send private messages to your friends.</p>
                </div>
              )}
            </div>
          </div>
        );

      case 'profile':
        if (!profileStats) {
          return (
            <div className="profile-container">
              <div className="profile-card" style={{ padding: '30px 20px' }}>
                <div className="profile-avatar-large shimmer" style={{ border: 'none' }}></div>
                <div className="profile-info" style={{ marginTop: '20px', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div className="shimmer" style={{ width: '150px', height: '24px', borderRadius: '4px', marginBottom: '10px' }}></div>
                  <div className="shimmer" style={{ width: '80px', height: '16px', borderRadius: '4px', marginBottom: '25px' }}></div>
                  
                  <div className="profile-stats" style={{ width: '100%', gap: '15px' }}>
                    <div className="stat-box shimmer" style={{ height: '70px', borderRadius: '12px', border: 'none' }}></div>
                    <div className="stat-box shimmer" style={{ height: '70px', borderRadius: '12px', border: 'none' }}></div>
                  </div>
                  
                  <div className="shimmer" style={{ width: '100%', height: '45px', borderRadius: '25px', marginTop: '25px' }}></div>

                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <h3 style={{ fontSize: '1.1rem', marginBottom: '10px' }}>Global Stories</h3>
                    <div className="profile-stories-grid">
                      <div className="shimmer profile-story-tile"></div>
                      <div className="shimmer profile-story-tile"></div>
                      <div className="shimmer profile-story-tile"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div className="profile-container" style={{ position: 'relative' }}>
            <div className="profile-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '20px 20px 0 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div className="profile-avatar-large">
                      <div className="profile-avatar-inner">
                        {(profileStats?.avatarUrl || user.avatarUrl) ? <img src={profileStats?.avatarUrl || user.avatarUrl} alt='avatar' /> : user.username.charAt(0).toUpperCase()}
                      </div>
                      {(profileStats?.country || user.country) && (
                        <div style={{ position: 'absolute', bottom: '0', right: '-4px', fontSize: '1.2rem', background: '#222', borderRadius: '50%', padding: '0', border: '2px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px', overflow: 'hidden' }}>
                          {(() => {
                            // Many Android WebView builds render emoji flags as raw letters ("IN") —
                            // use the flag image whenever we have a valid country code instead.
                            const cc = String(profileStats?.countryCode || user.countryCode || '').toUpperCase();
                            return /^[A-Z]{2}$/.test(cc) && cc !== 'UN'
                              ? <img src={`https://flagcdn.com/w40/${cc.toLowerCase()}.png`} alt={cc} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                              : getFlagEmoji(profileStats?.country || user.country, cc);
                          })()}
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#2bd856', marginTop: '8px' }}>🟢 Online</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <span className="profile-username" style={{ fontSize: '1.2rem', fontWeight: 'bold', margin: 0 }}>@{user.username}</span>
                    <div className="profile-stats" style={{ display: 'flex', gap: '30px', marginTop: '4px' }}>
                      <div onClick={() => handleConnectionsClick('followers', user.id)} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{formatCount(profileStats?.followers?.length || 0)}</span>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>followers</span>
                      </div>
                      <div onClick={() => handleConnectionsClick('following', user.id)} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{formatCount(profileStats?.following?.length || 0)}</span>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>following</span>
                      </div>
                    </div>
                  </div>
                </div>
                <button className="icon-btn settings-btn" onClick={() => { setEditUsernameMode(false); setShowSettingsModal(true); }} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', marginTop: '-10px' }}>
                  <Menu size={24} />
                </button>
              </div>
              
              <div className="profile-info">

                {(profileStats?.bio || user?.bio) && (
                  <div style={{ width: '100%', padding: '0', marginBottom: '15px', color: 'var(--text-primary)', fontSize: '0.95rem', lineHeight: '1.4', textAlign: 'left', wordWrap: 'break-word', whiteSpace: 'pre-wrap' }}>
                    {profileStats?.bio || user?.bio}
                  </div>
                )}

                {(profileStats?.age || user.age) && (profileStats?.gender || user.gender) && (
                  <div className="profile-demographics" style={{ marginTop: 0, marginBottom: '8px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ fontSize: '1.2rem', marginBottom: '4px' }}>🎂</span>
                      <span>{profileStats?.age || user.age} Yrs</span>
                    </div>
                    <div style={{ width: '1px', background: 'rgba(255,255,255,0.1)' }}></div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textTransform: 'capitalize' }}>
                      <span style={{ fontSize: '1.2rem', marginBottom: '4px' }}>{(profileStats?.gender || user.gender) === 'male' ? '👨' : '👩'}</span>
                      <span>{profileStats?.gender || user.gender}</span>
                    </div>
                  </div>
                )}


                {/* Highlights Section */}
                {profileStats?.highlights && profileStats.highlights.length > 0 && (
                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <div style={{ display: 'flex', overflowX: 'auto', gap: '15px', paddingBottom: '10px' }} className="hide-scrollbar">
                      {profileStats.highlights.map((highlight, index) => (
                        <div 
                          key={highlight._id}
                          onClick={() => {
                            setProfileStoryGroups([{
                              user: {
                                _id: user.id || user._id,
                                username: user.username,
                                avatarUrl: profileStats?.avatarUrl || user.avatarUrl
                              },
                              stories: profileStats.highlights
                            }]);
                            setCurrentStoryUserIndex(0);
                            setCurrentStoryIndex(index);
                            setStoryViewerActive(true);
                          }}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', flexShrink: 0
                          }}
                        >
                          <div style={{
                            width: '64px', height: '64px', borderRadius: '50%',
                            padding: '2px', background: 'var(--insta-gradient)', border: '2px solid #ccc',
                            display: 'flex', justifyContent: 'center', alignItems: 'center',
                            overflow: 'hidden'
                          }}>
                            {highlight.mediaType === 'video' ? (
                              <video src={highlight.mediaUrl} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} autoPlay loop muted playsInline />
                            ) : (
                              <img src={highlight.mediaUrl} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                            )}
                          </div>
                          <span style={{ fontSize: '0.75rem', marginTop: '5px', color: 'var(--text-secondary)' }}>Highlight</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Highlights empty-state: no highlights on own profile */}
                {(!profileStats?.highlights || profileStats.highlights.length === 0) && (
                  <div style={{ marginTop: '20px', width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', gap: '15px' }}>
                      {[0, 1, 2].map((s) => (
                        <div key={s} style={{ width: '64px', height: '64px', borderRadius: '50%', border: '1px dashed rgba(128,128,128,0.45)', background: 'rgba(128,128,128,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Star size={20} color="var(--text-secondary)" />
                        </div>
                      ))}
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No highlights yet</span>
                  </div>
                )}

                {profileStats?.globalStories && profileStats.globalStories.length > 0 && (
                  <div style={{ marginTop: '20px', width: '100%' }}>
                    <h3 style={{ fontSize: '1.1rem', marginBottom: '10px' }}>Global Stories</h3>
                    <div className="profile-stories-grid">
                      {groupStoriesByDay(showAllGlobalStoriesMy ? profileStats.globalStories : profileStats.globalStories).slice(0, showAllGlobalStoriesMy ? 999 : 3).map((group, index, allGroups) => {
                        const firstStory = group.stories[0];
                        return (
                        <div key={group.date} className="profile-story-tile" onClick={() => { 
                          const viewerGroups = allGroups.map(g => ({
                            user: { _id: user.id || user._id, username: user.username, avatarUrl: profileStats?.avatarUrl || user.avatarUrl },
                            stories: g.stories
                          }));
                          setProfileStoryGroups(viewerGroups); 
                          setCurrentStoryUserIndex(index); 
                          setCurrentStoryIndex(0); 
                          setStoryViewerActive(true); 
                        }}>
                          {firstStory.mediaType === 'video' ? (
                            <video src={firstStory.mediaUrl} className="profile-story-media" style={{ objectFit: 'cover' }} autoPlay loop muted playsInline />
                          ) : (
                            <img src={firstStory.mediaUrl} className="profile-story-media" style={{ objectFit: 'cover' }} alt="global story" />
                          )}
                          <div style={{ position: 'absolute', bottom: '10px', left: '10px', right: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5, background: 'rgba(0,0,0,0.5)', padding: '4px 8px', borderRadius: '6px' }}>
                            <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 'bold', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>{group.date}</span>
                            <span style={{ color: '#fff', fontSize: '0.75rem', flexShrink: 0 }}>{group.stories.length}</span>
                          </div>
                        </div>
                      )})}
                    </div>
                    {groupStoriesByDay(profileStats.globalStories).length > 3 && (
                      <button 
                        onClick={() => {
                          setUserGlobalStoriesUserId(user.id || user._id);
                          setUserGlobalStoriesUserInfo({ username: user.username, avatarUrl: profileStats?.avatarUrl || user.avatarUrl });
                          setUserGlobalStories([]);
                          fetchUserGlobalStories(user.id || user._id, 1, false);
                          setActiveTab('user-global-stories');
                        }}
                        style={{ marginTop: '10px', background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', color: 'var(--brand-blue)', cursor: 'pointer', width: '100%', textAlign: 'center', padding: '10px', fontSize: '0.9rem', fontWeight: 600 }}
                      >
                        See More
                      </button>
                    )}
                  </div>
                )}

                {/* Empty state: no stories on own profile */}
                {(!profileStats?.globalStories || profileStats.globalStories.length === 0) && (
                  <div style={{
                    marginTop: '24px', width: '100%',
                    minHeight: '30vh',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    padding: '32px 20px', textAlign: 'center',
                    border: '1px dashed rgba(128,128,128,0.45)', borderRadius: '4px',
                    background: 'rgba(128,128,128,0.06)'
                  }}>
                    <div style={{
                      width: '68px', height: '68px', borderRadius: '50%',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'rgba(128,128,128,0.12)', marginBottom: '16px'
                    }}>
                      <Camera size={30} color="var(--text-secondary)" />
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '6px' }}>
                      No stories yet
                    </div>
                    <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '300px', lineHeight: '1.45' }}>
                      Share your first story and it'll show up here.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      case 'user-global-stories':
        return (
          <div className="search-container">
            <div className="search-header" style={{ padding: '18px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '15px' }}>
              <button 
                onClick={() => setActiveTab(userGlobalStoriesUserId === (user.id || user._id) ? 'profile' : 'publicProfile')}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <ChevronLeft size={24} />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '44px', height: '44px', borderRadius: '50%', overflow: 'hidden', background: 'var(--insta-gradient)', flexShrink: 0 }}>
                  {userGlobalStoriesUserInfo?.avatarUrl ? (
                    <img src={userGlobalStoriesUserInfo.avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                      {userGlobalStoriesUserInfo?.username?.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>Global Stories</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    @{userGlobalStoriesUserInfo?.username}{userGlobalStories.length > 0 ? ` · ${groupStoriesByDay(userGlobalStories).length} days · ${userGlobalStories.length} stories` : ''}
                  </div>
                </div>
              </div>
            </div>
            
            <div style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                {groupStoriesByDay(userGlobalStories).map((group, index, allGroups) => {
                  const firstStory = group.stories[0];
                  return (
                  <div 
                    key={group.date}
                    onClick={() => {
                      const viewerGroups = allGroups.map(g => ({
                        user: { _id: userGlobalStoriesUserId, username: userGlobalStoriesUserInfo?.username, avatarUrl: userGlobalStoriesUserInfo?.avatarUrl },
                        stories: g.stories
                      }));
                      setProfileStoryGroups(viewerGroups);
                      setCurrentStoryUserIndex(index);
                      setCurrentStoryIndex(0);
                      setStoryViewerActive(true);
                      window.history.pushState({ overlayOpen: true }, '');
                    }}
                    style={{ aspectRatio: '9/16', borderRadius: '14px', overflow: 'hidden', cursor: 'pointer', background: 'var(--panel-hover, #222)', position: 'relative', border: '1px solid var(--border-color)', boxShadow: '0 3px 10px rgba(0,0,0,0.15)' }}
                  >
                    {firstStory.mediaType === 'video' ? (
                      <video src={firstStory.mediaUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} loop muted playsInline />
                    ) : (
                      <img src={firstStory.mediaUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="global story" loading="lazy" />
                    )}
                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5, background: 'linear-gradient(0deg, rgba(0,0,0,0.6), transparent)', padding: '16px 10px 8px 10px', borderRadius: '0 0 14px 14px' }}>
                      <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 'bold', textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>{group.date}</span>
                      <span style={{ color: '#fff', fontSize: '0.72rem', flexShrink: 0, background: 'rgba(255,255,255,0.18)', padding: '2px 8px', borderRadius: '999px' }}>{group.stories.length}</span>
                    </div>
                  </div>
                )})}
                
                {userGlobalStoriesLoading && [...Array(userGlobalStories.length === 0 ? 12 : 3)].map((_, i) => (
                  <div key={`skel-${i}`} style={{ 
                    aspectRatio: '9/16', 
                    borderRadius: '14px', 
                    background: 'linear-gradient(135deg, rgba(128,128,128,0.10) 0%, rgba(128,128,128,0.22) 50%, rgba(128,128,128,0.10) 100%)', 
                    backgroundSize: '200% 200%',
                    animation: 'shimmer 2s infinite linear',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <ImageIcon size={28} color="rgba(128,128,128,0.4)" />
                  </div>
                ))}
              </div>
              
              {hasMoreUserGlobalStories && !userGlobalStoriesLoading && (
                <div ref={loadMoreUserGlobalStoriesRef} style={{ height: '50px' }}></div>
              )}
              
              {!hasMoreUserGlobalStories && userGlobalStories.length > 0 && (
                <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  No more stories
                </div>
              )}
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  const totalUnreadUsers = Object.values(unreadMessages).filter(count => count > 0).length;
  const viewerStories = profileStoryGroups ? profileStoryGroups : (activeTab === 'everyone-stories' ? everyoneStories : groupedStories);

  
  
  const updateCommentCount = (delta) => {
    // Immutably bump the comment_count on the currently-viewed story and push the new
    // array into whichever source list is active (home feed / profile / everyone-stories),
    // so the badge re-renders. The old version mutated in place and never updated
    // groupedStories, so the count didn't refresh live on the home feed.
    const bump = (groups) => (groups || []).map((g, gi) => {
      if (gi !== currentStoryUserIndex || !g?.stories) return g;
      return {
        ...g,
        stories: g.stories.map((s, si) =>
          si === currentStoryIndex
            ? { ...s, comment_count: Math.max(0, (s.comment_count || 0) + delta) }
            : s
        )
      };
    });
    if (profileStoryGroups) {
      setProfileStoryGroups(bump(profileStoryGroups));
    } else if (activeTab === 'everyone-stories') {
      seteveryoneStories(bump(everyoneStories));
    } else {
      setGroupedStories(bump(groupedStories));
    }
  };


  return (
    <div className="dashboard-container" style={{ background: activeTab === 'home' ? 'linear-gradient(180deg, #1A2359 0%, #293875 25%, #423285 50%, #764A8E 70%, #B86788 85%, #E6889B 95%, #FAC8D2 100%)' : 'var(--bg-color)', transition: 'background 0.4s ease-in-out' }}>
      <input
        type="file"
        accept="image/*"
        ref={avatarFileInputRef}
        style={{ display: 'none' }}
        onChange={handleAvatarSelect}
      />
      {/* Coin Deduction Popup */}
      {coinPopup.show && (
        <div className="coin-deduction-popup">
          <span className="coin-icon">🪙</span>
          -{coinPopup.amount} Coins (Filter Applied)
        </div>
      )}

        {/* Stars and Moon only on Home */}
          {activeTab === 'home' && !activeChatUser && (<div style={{ position: 'fixed', top: 'clamp(58px, 8vh, 72px)', right: 'clamp(168px, 44vw, 240px)', zIndex: 40 }}><button type="button" onClick={() => setActiveTab('roomsHub')} style={{ whiteSpace: 'nowrap', padding: '5px 12px', borderRadius: 999, border: '1px solid rgba(250,200,210,0.5)', background: 'linear-gradient(135deg,#7c3aed,#ec4899)', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>RoomHubs</button></div>)}
          {activeTab === 'home' && (
          <>
            <div className="night-sky-stars" />
            <div style={{
              position: 'absolute',
              top: '15%',
              right: '12%',
              width: '45px',
              height: '45px',
              borderRadius: '50%',
              background: 'transparent',
              boxShadow: '10px -2px 0 0 #fffde7, 10px -2px 12px 2px rgba(255,253,231,0.25)',
              filter: 'drop-shadow(0 0 15px rgba(255,253,231,0.4))',
              animation: 'moonGlow 4s ease-in-out infinite alternate'
            }} />
            {/* Live "people online" pill — sits just above the moon */}
            <div style={{
              position: 'absolute',
              top: '10%',
              right: '9%',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '20px',
              background: 'rgba(0,0,0,0.35)',
              border: '1px solid rgba(255,255,255,0.15)',
              backdropFilter: 'blur(6px)',
              color: '#fff',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.3px',
              whiteSpace: 'nowrap',
              zIndex: 6,
              pointerEvents: 'none'
            }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#2bd856', boxShadow: '0 0 8px #2bd856', display: 'inline-block', animation: 'liveDotPulse 1.4s ease-in-out infinite' }} />
              <OnlineCounterLabel inRoomCount={inRoomCount} />
            </div>
            <style>{`
              .night-sky-stars {
                position: absolute;
                top: 0; left: 0; width: 100%; height: 65%;
                background-image:
                  radial-gradient(1px 1px at 10% 8%, rgba(255,255,255,0.9), transparent),
                  radial-gradient(1px 1px at 25% 15%, rgba(255,255,255,0.7), transparent),
                  radial-gradient(1.5px 1.5px at 40% 5%, rgba(255,255,255,1), transparent),
                  radial-gradient(1px 1px at 55% 22%, rgba(255,255,255,0.6), transparent),
                  radial-gradient(1px 1px at 70% 10%, rgba(255,255,255,0.8), transparent),
                  radial-gradient(1.5px 1.5px at 85% 18%, rgba(255,255,255,0.9), transparent),
                  radial-gradient(1px 1px at 15% 30%, rgba(255,255,255,0.5), transparent),
                  radial-gradient(1px 1px at 30% 25%, rgba(255,255,255,0.7), transparent),
                  radial-gradient(1.2px 1.2px at 50% 12%, rgba(255,255,255,0.8), transparent),
                  radial-gradient(1px 1px at 65% 28%, rgba(255,255,255,0.6), transparent),
                  radial-gradient(1px 1px at 80% 6%, rgba(255,255,255,0.7), transparent),
                  radial-gradient(1px 1px at 90% 25%, rgba(255,255,255,0.5), transparent),
                  radial-gradient(1.3px 1.3px at 5% 18%, rgba(255,255,255,0.9), transparent),
                  radial-gradient(1px 1px at 20% 40%, rgba(255,255,255,0.4), transparent),
                  radial-gradient(1px 1px at 35% 35%, rgba(255,255,255,0.6), transparent),
                  radial-gradient(1px 1px at 48% 32%, rgba(255,255,255,0.5), transparent),
                  radial-gradient(1.5px 1.5px at 60% 38%, rgba(255,255,255,0.7), transparent),
                  radial-gradient(1px 1px at 75% 42%, rgba(255,255,255,0.4), transparent),
                  radial-gradient(1px 1px at 88% 35%, rgba(255,255,255,0.6), transparent),
                  radial-gradient(1px 1px at 95% 15%, rgba(255,255,255,0.5), transparent),
                  radial-gradient(1px 1px at 12% 45%, rgba(255,255,255,0.3), transparent),
                  radial-gradient(1.2px 1.2px at 42% 20%, rgba(255,255,255,0.8), transparent),
                  radial-gradient(1px 1px at 78% 30%, rgba(255,255,255,0.5), transparent),
                  radial-gradient(1px 1px at 3% 35%, rgba(255,255,255,0.6), transparent),
                  radial-gradient(1px 1px at 58% 45%, rgba(255,255,255,0.3), transparent),
                  radial-gradient(1.4px 1.4px at 22% 7%, rgba(255,255,255,0.9), transparent),
                  radial-gradient(1px 1px at 68% 3%, rgba(255,255,255,0.7), transparent),
                  radial-gradient(1px 1px at 33% 48%, rgba(255,255,255,0.3), transparent),
                  radial-gradient(1px 1px at 92% 8%, rgba(255,255,255,0.8), transparent),
                  radial-gradient(1px 1px at 45% 42%, rgba(255,255,255,0.4), transparent);
                animation: starsTwinkle 5s ease-in-out infinite alternate;
              }
              @keyframes starsTwinkle {
                0% { opacity: 0.7; }
                25% { opacity: 0.9; }
                50% { opacity: 0.6; }
                75% { opacity: 1; }
                100% { opacity: 0.75; }
              }
              @keyframes moonGlow {
                0% { filter: drop-shadow(0 0 12px rgba(255,253,231,0.3)); }
                100% { filter: drop-shadow(0 0 25px rgba(255,253,231,0.6)); }
              }
              @keyframes liveDotPulse {
                0%, 100% { opacity: 1; transform: scale(1); }
                50% { opacity: 0.5; transform: scale(1.35); }
              }
            `}</style>
          </>
        )}

      {/* Match circle now lives inside the home .space-ui-layer centered column (see renderTabContent 'home'), so it stays aligned with the filter/status on every screen size and remains visible while searching. */}
  {/* Omegle Video Chat Interface */}
  {activeTab === 'home' && !activeChatUser && chatMode === 'video' && (
    <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100dvh', zIndex: 50, background: '#05060a', overflow: 'hidden' }}>
      <style>{`
        @keyframes vcSpin { to { transform: rotate(360deg); } }
        @keyframes vcAurora { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
        @keyframes vcPulse { 0%,100%{opacity:.55;transform:scale(1)} 50%{opacity:1;transform:scale(1.06)} }
        .vc-stage{ position:absolute; inset:0; }
        .vc-stage video{ width:100%; height:100%; object-fit:cover; }
        .vc-empty{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:18px; text-align:center; padding:24px; overflow:hidden;
          background: radial-gradient(120% 120% at 50% 0%, #1b1240 0%, #0a0a1f 45%, #05060a 100%); }
        .vc-empty::before{ content:''; position:absolute; inset:-40%; background: conic-gradient(from 0deg, rgba(124,58,237,.25), rgba(0,198,255,.18), rgba(236,72,153,.22), rgba(124,58,237,.25)); filter: blur(60px); animation: vcAurora 12s ease infinite; opacity:.55; z-index:0; }
        .vc-empty > *{ position:relative; z-index:1; }
        .vc-orb{ width:120px; height:120px; border-radius:50%; display:flex; align-items:center; justify-content:center; color:#fff;
          background: linear-gradient(135deg,#6d28d9,#a855f7 50%,#ec4899); box-shadow:0 0 45px rgba(139,92,246,.6), inset 0 1px 0 rgba(255,255,255,.25); animation: vcPulse 2.4s ease-in-out infinite; }
        .vc-spin{ animation: vcSpin 1s linear infinite; }
        .vc-empty-title{ font-size:1.25rem; font-weight:800; color:#fff; letter-spacing:.3px; }
        .vc-empty-sub{ font-size:.9rem; color:rgba(255,255,255,.6); max-width:280px; }
        .vc-pip{ position:absolute; right:14px; bottom:152px; width:112px; height:150px; border-radius:16px; overflow:hidden; z-index:20;
          border:1.5px solid rgba(255,255,255,.35); box-shadow:0 8px 24px rgba(0,0,0,.5); background:#111; }
        .vc-pip video{ width:100%; height:100%; object-fit:cover; transform:scaleX(-1); }
        .vc-pip-label{ position:absolute; left:8px; bottom:6px; font-size:.62rem; font-weight:700; letter-spacing:.5px; color:#fff; background:rgba(0,0,0,.5); padding:2px 7px; border-radius:8px; }
        .vc-pip-off{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; color:#fff; background:rgba(10,10,20,.85); font-size:.62rem; font-weight:600; }
        .vc-topbar{ position:absolute; top:14px; left:0; width:100%; display:flex; justify-content:center; z-index:20; }
        .vc-status-pill{ display:flex; align-items:center; gap:8px; padding:7px 14px; border-radius:20px; font-size:.78rem; font-weight:700; color:#fff;
          background:rgba(20,20,30,.55); border:1px solid rgba(255,255,255,.14); backdrop-filter:blur(10px); }
        .vc-dot{ width:8px; height:8px; border-radius:50%; background:#22c55e; box-shadow:0 0 8px #22c55e; animation:vcPulse 1.4s ease-in-out infinite; }
        .vc-dot.searching{ background:#f59e0b; box-shadow:0 0 8px #f59e0b; }
        .vc-dot.idle{ background:#64748b; box-shadow:none; animation:none; }
        .vc-controls{ position:absolute; bottom:80px; left:0; width:100%; display:flex; justify-content:center; align-items:center; gap:16px; z-index:30; }
        .vc-ctrl{ width:56px; height:56px; border-radius:50%; border:1px solid rgba(255,255,255,.16); background:rgba(255,255,255,.1); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer; backdrop-filter:blur(10px); transition:transform .12s ease, background .2s ease; }
        .vc-ctrl:active{ transform:scale(.92); }
        .vc-ctrl.off{ background:rgba(255,255,255,.92); color:#111; }
        .vc-ctrl.hangup{ background:#e50914; border-color:transparent; box-shadow:0 6px 18px rgba(229,9,20,.45); }
        .vc-ctrl.skip{ background:linear-gradient(135deg,#00c6ff,#0072ff); border-color:transparent; box-shadow:0 6px 18px rgba(0,114,255,.4); }
        .vc-match-btn{ display:flex; align-items:center; gap:10px; padding:16px 40px; font-size:1.15rem; font-weight:800; color:#fff; border:none; border-radius:30px; cursor:pointer;
          background:linear-gradient(135deg,#00c6ff,#0072ff); box-shadow:0 8px 24px rgba(0,114,255,.45); }
        .vc-grant{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; text-align:center; padding:28px; overflow:hidden;
          background: radial-gradient(120% 120% at 50% 0%, #1b1240 0%, #0a0a1f 45%, #05060a 100%); }
      `}</style>

      {/* Main stage: remote when connected, otherwise premium waiting / permission state */}
      <div className="vc-stage">
        {remoteVideoStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline />
        ) : !localVideoStream ? (
          <div className="vc-grant">
            <div className="vc-orb"><Video size={44} /></div>
            <div className="vc-empty-title">Camera access needed</div>
            <div className="vc-empty-sub">Allow camera and microphone to start matching with strangers.</div>
            <button className="vc-match-btn" onClick={requestVideoPermissions}><Video size={20} /> Grant Permissions</button>
          </div>
        ) : (
          <div className="vc-empty">
            <div className="vc-orb">
              {videoMatchingStatus === 'searching' ? <Loader2 size={44} className="vc-spin" /> : <UserIcon size={44} />}
            </div>
            <div className="vc-empty-title">
              {videoMatchingStatus === 'searching' ? 'Looking for someone…'
               : videoMatchingStatus === 'matched' ? 'Connecting you…'
               : videoMatchingStatus === 'partner_left' ? 'Stranger disconnected'
               : 'Ready when you are'}
            </div>
            <div className="vc-empty-sub">
              {videoMatchingStatus === 'searching' ? 'Matching you with a random stranger around the world.'
               : 'Tap Match to find a stranger and start the video chat.'}
            </div>
          </div>
        )}
      </div>

      {/* Top status pill */}
      <div className="vc-topbar">
        <div className="vc-status-pill">
          <span className={`vc-dot ${remoteVideoStream ? '' : videoMatchingStatus === 'searching' ? 'searching' : 'idle'}`} />
          {remoteVideoStream ? 'Connected'
            : videoMatchingStatus === 'searching' ? 'Searching…'
            : videoMatchingStatus === 'partner_left' ? 'Disconnected'
            : 'Idle'}
        </div>
      </div>

      {/* Self view (Picture-in-Picture) */}
      {localVideoStream && (
        <div className="vc-pip">
          <video ref={localVideoRef} autoPlay playsInline muted style={{ filter: camOn ? 'none' : 'grayscale(1) brightness(.4)' }} />
          {!camOn && <div className="vc-pip-off"><VideoOff size={20} /><span>Camera off</span></div>}
          <span className="vc-pip-label">You</span>
        </div>
      )}

      {/* Controls */}
      <div className="vc-controls">
        {!remoteVideoStream && !localVideoStream ? null
        : !remoteVideoStream && (videoMatchingStatus === 'idle' || videoMatchingStatus === 'partner_left') ? (
          <button className="vc-match-btn" onClick={startVideoMatch}><Video size={20} /> Match</button>
        ) : (
          <>
            <button className={`vc-ctrl ${micOn ? '' : 'off'}`} onClick={toggleMic} title={micOn ? 'Mute microphone' : 'Unmute microphone'}>
              {micOn ? <Mic size={22} /> : <MicOff size={22} />}
            </button>
            <button className={`vc-ctrl ${camOn ? '' : 'off'}`} onClick={toggleCam} title={camOn ? 'Turn camera off' : 'Turn camera on'}>
              {camOn ? <Video size={22} /> : <VideoOff size={22} />}
            </button>
            <button className="vc-ctrl" onClick={flipVideoCamera} title="Switch camera"><SwitchCamera size={22} /></button>
            {remoteVideoStream && (
              <button className="vc-ctrl skip" onClick={skipVideoMatch} title="Skip to next stranger"><SkipForward size={22} /></button>
            )}
            <button className="vc-ctrl hangup" onClick={stopVideoCall} title="Hang up"><PhoneOff size={22} /></button>
          </>
        )}
      </div>
    </div>
  )}
      <aside className="sidebar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: '20px' }}>
            <h1 className="sidebar-logo" onClick={() => setActiveTab('home')}>Twelo</h1>
            <div 
              onClick={() => setActiveTab('wallet')}
              style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,215,0,0.1)', border: '1px solid rgba(255,215,0,0.5)', color: 'gold', padding: '4px 10px', borderRadius: '20px', fontWeight: 'bold', fontSize: '0.85rem', cursor: 'pointer' }}
            >
              <CoinSVG size={16} />
              <span>{Number(parseFloat(coins || 0).toFixed(1))}</span>
            </div>
          </div>
          <nav className="nav-links">
            <div className={`nav-item ${activeTab === 'home' ? 'active' : ''}`} onClick={() => setActiveTab('home')}>
              <HomeIcon size={24} /><span>Home</span>
            </div>
            <div className={`nav-item ${activeTab === 'search' ? 'active' : ''}`} onClick={() => setActiveTab('search')}>
              <SearchIcon size={24} /><span>Search</span>
            </div>
            <div className={`nav-item ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => setActiveTab('notifications')}>
              <span className="nav-icon-wrap"><Bell size={24} />{unreadNotifsCount > 0 && <span className="sidebar-badge">{unreadNotifsCount}</span>}</span>
              <span>Notifications</span>
            </div>
            <div className={`nav-item ${activeTab === 'messages' ? 'active' : ''}`} onClick={() => setActiveTab('messages')}>
              <span className="nav-icon-wrap"><MessageSquare size={24} />{totalUnreadUsers > 0 && <span className="sidebar-badge">{totalUnreadUsers}</span>}</span>
              <span>Messages</span>
            </div>
            <div className={`nav-item ${activeTab === 'everyone-stories' ? 'active' : ''}`} onClick={() => setActiveTab('everyone-stories')}>
              <Layers size={24} color={activeTab === 'everyone-stories' ? '#fff' : '#00ffff'} /><span>Global Stories</span>
            </div>
            <div className={`nav-item ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
              <UserIcon size={24} /><span>Profile</span>
            </div>
          </nav>
        </div>
        <div className="sidebar-footer">

              <div className="nav-item" onClick={() => openCamera('avatar')} style={{ color: '#00ffff' }}>
                <ImageIcon size={24} /><span>Change Avatar</span>
              </div>

          <div className="nav-item" onClick={() => setShowLogoutConfirm(true)} style={{ color: 'var(--brand-red)' }}><LogOut size={24} /><span>Logout</span></div>
        </div>
      </aside>

      <header className="mobile-header">
        <h1 className="mobile-logo">Twelo</h1>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div 
            onClick={() => setActiveTab('wallet')}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,215,0,0.1)', border: '1px solid rgba(255,215,0,0.5)', color: 'gold', padding: '4px 8px', borderRadius: '20px', fontWeight: 'bold', fontSize: '0.85rem', cursor: 'pointer' }}
          >
            <CoinSVG size={16} />
            <span>{Number(parseFloat(coins || 0).toFixed(1))}</span>
          </div>
          <button onClick={() => setActiveTab('notifications')} style={{ position: 'relative' }}>
            <Bell size={20} />
            {unreadNotifsCount > 0 && <span className="badge">{unreadNotifsCount}</span>}
          </button>
          <button onClick={() => setShowLogoutConfirm(true)} style={{ color: 'var(--brand-red)' }}><LogOut size={20} /></button>
        </div>
      </header>

      
  {/* Omegle-style Toggle Switch on Top Left */}
  {activeTab === 'home' && !activeChatUser && (
    <div className="match-mode-toggle" style={{ position: 'absolute', zIndex: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'rgba(0,0,0,0.5)', padding: '10px', borderRadius: '30px', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.1)' }}>
      <button 
        onClick={() => {
          setChatMode('video');
          window.history.pushState({ chatMode: 'video' }, '');
          requestVideoPermissions();
        }}
        style={{ width: '40px', height: '40px', borderRadius: '50%', border: 'none', background: chatMode === 'video' ? 'linear-gradient(135deg, #f12711 0%, #f5af19 100%)' : 'transparent', color: chatMode === 'video' ? '#fff' : '#aaa', cursor: 'pointer', transition: '0.3s', display: 'grid', placeItems: 'center', marginBottom: '5px' }}
      >
        <Video size={20} />
      </button>
      <div style={{ width: '2px', height: '15px', background: 'rgba(255,255,255,0.2)' }}></div>
      <button 
        onClick={exitVideoMode}
        style={{ width: '40px', height: '40px', borderRadius: '50%', border: 'none', background: chatMode === 'text' ? 'linear-gradient(135deg, #00c6ff, #0072ff)' : 'transparent', color: chatMode === 'text' ? '#fff' : '#aaa', cursor: 'pointer', transition: '0.3s', display: 'grid', placeItems: 'center', marginTop: '5px' }}
      >
        <MessageSquare size={20} />
      </button>
    </div>
  )}

      <main 
        className={`main-content ${(activeTab === 'home' || activeTab === 'messages' || activeTab === 'anonymousChat') ? 'no-scroll' : ''}`}
        style={{ pointerEvents: activeTab === 'home' ? 'none' : 'auto' }}
      >
        {renderTabContent()}
      </main>

      <nav className={`mobile-nav ${((activeChatUser && activeTab === 'messages') || activeTab === 'anonymousChat' || (activeTab === 'roomsHub' && inRoomChat)) ? 'hide-on-mobile' : ''}`}>
        <div className={`nav-item ${activeTab === 'home' ? 'active' : ''}`} onClick={() => setActiveTab('home')}><HomeIcon size={24} /></div>
        <div className={`nav-item ${activeTab === 'search' ? 'active' : ''}`} onClick={() => setActiveTab('search')}><SearchIcon size={24} /></div>
        <div className={`nav-item ${activeTab === 'everyone-stories' ? 'active' : ''}`} onClick={() => setActiveTab('everyone-stories')}>
          <Layers size={24} color={activeTab === 'everyone-stories' ? '#fff' : '#00ffff'} />
        </div>
        <div className={`nav-item ${activeTab === 'messages' ? 'active' : ''}`} onClick={() => setActiveTab('messages')} style={{ position: 'relative' }}>
          <MessageSquare size={24} />
          {totalUnreadUsers > 0 && <span className="badge">{totalUnreadUsers}</span>}
        </div>
        <div className={`nav-item ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}><UserIcon size={24} /></div>
      </nav>

      {/* CONNECTIONS MODAL */}
      {/* Modals and Overlays */}
      
      {/* Change Username Modal */}
      {showChangeUsernameModal && (
        <div className="settings-drawer-overlay" onClick={() => setShowChangeUsernameModal(false)} style={{ zIndex: 10005 }}>
          <div className="settings-drawer" onClick={e => e.stopPropagation()} style={{ height: '100%', maxHeight: '100%', width: '100%', maxWidth: '100%', top: '0', bottom: '0', left: '0', right: '0', borderRadius: '0', position: 'fixed', transform: 'none', transition: 'none' }}>
            <div className="modal-header">
              <h2>Change Username</h2>
              <button onClick={() => setShowChangeUsernameModal(false)} className="close-btn"><X size={24} /></button>
            </div>
            <div className="settings-options" style={{ padding: '20px' }}>
                <div className="settings-edit-username premium-username-edit">
                  <div className="input-wrapper" style={{ position: 'relative' }}>
                    <input 
                      id="newUsernameInput"
                      name="newUsernameInput"
                      type="text" 
                      value={newUsernameInput} 
                      onChange={handleUsernameChange} 
                      placeholder="New Username" 
                      className="premium-input"
                      style={{ 
                        border: usernameAvailable === false ? '2px solid var(--brand-red)' : (usernameAvailable === true ? '2px solid #2bd856' : ''),
                        paddingRight: '30px'
                      }}
                    />
                    {checkingUsername && <div className="spinner" style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', width: '15px', height: '15px', border: '2px solid rgba(255,255,255,0.3)', borderTop: '2px solid #fff', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>}
                  </div>
                  {usernameError && <p className="error-text" style={{fontSize: '0.85rem', marginTop: '6px', color: 'var(--brand-red)', fontWeight: 'bold'}}>{usernameError}</p>}
                  {usernameAvailable === true && <p style={{fontSize: '0.85rem', marginTop: '6px', color: '#2bd856', fontWeight: 'bold'}}>Username is perfect!</p>}
                  
                  {user.pastUsernames && user.pastUsernames.length > 0 && (
                    <div className="past-usernames-section" style={{ marginTop: '20px', textAlign: 'left' }}>
                      <h4 style={{ fontSize: '0.9rem', color: '#888', marginBottom: '8px', borderBottom: '1px solid #333', paddingBottom: '4px' }}>Previous Usernames</h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto', paddingRight: '4px' }}>
                        {user.pastUsernames.slice().reverse().map((pu, i) => (
                          <div key={i} style={{ padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', fontSize: '0.9rem', color: '#ccc' }}>
                            @{pu}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
                    <button className="premium-btn primary" onClick={async () => {
                        await handleUpdateUsername();
                        setShowChangeUsernameModal(false);
                    }} disabled={usernameAvailable === false || checkingUsername || newUsernameInput === user.username}>Save Changes</button>
                    <button className="premium-btn secondary" onClick={() => { setShowChangeUsernameModal(false); setUsernameAvailable(null); setUsernameError(''); }}>Cancel</button>
                  </div>
                </div>
            </div>
          </div>
        </div>
      )}

      {showInnerSettingsModal && (
        <div className="settings-drawer-overlay" onClick={() => setShowInnerSettingsModal(false)} style={{ zIndex: 10001 }}>
          <div className="settings-drawer" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Settings</h2>
              <button onClick={() => setShowInnerSettingsModal(false)} className="close-btn"><X size={24} /></button>
            </div>
            <div className="settings-options">
              <button className="settings-item-btn" onClick={() => {
                  setNewUsernameInput(user.username);
                  setShowChangeUsernameModal(true);
                  setUsernameAvailable(null);
                  setUsernameError('');
                }}>
                  Change Username
                </button>
              <button className="settings-item-btn" onClick={() => { setShowInnerSettingsModal(false); setShowSettingsModal(false); openCamera('avatar'); }}>
                Change Profile Avatar
              </button>
              <button className="settings-item-btn" onClick={() => {
                setProfileName(user?.name || '');
                setProfileBio(user?.bio || '');
                setProfileGender(user?.gender || 'male');
                setProfileCountry(user?.country || 'Earth');
                setProfileCountryCode(user?.countryCode || 'UN');
                setShowMyProfileModal(true);
              }}>My Profile</button>
              <button className="settings-item-btn" onClick={() => setShowAccountModal(true)}>Account</button>
              <button className="settings-item-btn" onClick={() => setShowPrivacyModal(true)}>Privacy</button>
              <button className="settings-item-btn" onClick={() => setShowNotificationsModal(true)}>Notifications</button>
              <button className="settings-item-btn" onClick={() => setShowMoreInfoModal(true)}>More Info</button>
              <button className="settings-item-btn">Invite Friend</button>
            </div>
          </div>
        </div>
      )}

      {showNotificationsModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10002, background: '#111', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #333', background: '#000' }}>
            <button onClick={() => setShowNotificationsModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={24} /></button>
            <h2 style={{ marginLeft: '20px', fontSize: '1.2rem', margin: '0 0 0 20px' }}>Notifications</h2>
          </div>
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>

            {/* Main push toggle */}
            {(() => {
              const ToggleSwitch = ({ enabled }) => (
                <div style={{ width: '50px', height: '28px', borderRadius: '14px', background: enabled ? '#2bd856' : 'rgba(255,255,255,0.15)', position: 'relative', transition: 'background 0.2s ease', flexShrink: 0 }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '2px', left: enabled ? '24px' : '2px', transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                </div>
              );
              return (
                <>
                  <div onClick={handleToggleNotifications} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '16px', background: 'rgba(255,255,255,0.06)', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '1.05rem', fontWeight: '600' }}><Bell size={22} /> Push Notifications</span>
                    <ToggleSwitch enabled={pushNotifEnabled} />
                  </div>

                  {/* Sub-options — only show when push is ON */}
                  {pushNotifEnabled && (
                    <div style={{ marginLeft: '12px', display: 'flex', flexDirection: 'column', gap: '10px', borderLeft: '2px solid rgba(255,255,255,0.1)', paddingLeft: '16px' }}>
                      {/* Pop-up toggle */}
                      <div onClick={() => setNotifPopEnabled(p => !p)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '14px', background: 'rgba(255,255,255,0.04)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <div>
                          <div style={{ fontSize: '0.95rem', fontWeight: '600', marginBottom: '3px' }}>🔔 Notification Pop-up</div>
                          <div style={{ fontSize: '0.8rem', color: '#888' }}>Show message preview on screen</div>
                        </div>
                        <ToggleSwitch enabled={notifPopEnabled} />
                      </div>

                      {/* Sound toggle */}
                      <div onClick={() => setNotifSoundEnabled(s => !s)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '14px', background: 'rgba(255,255,255,0.04)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <div>
                          <div style={{ fontSize: '0.95rem', fontWeight: '600', marginBottom: '3px' }}>🔊 Notification Sound</div>
                          <div style={{ fontSize: '0.8rem', color: '#888' }}>Play sound when message arrives</div>
                        </div>
                        <ToggleSwitch enabled={notifSoundEnabled} />
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            <p style={{ color: '#555', fontSize: '0.88rem', marginTop: '8px', lineHeight: '1.6' }}>
              Enable push notifications to stay updated. You can fine-tune whether to show a pop-up, play a sound, or both.
            </p>
          </div>
        </div>
      )}

      {showPrivacyModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10002, background: '#111', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #333', background: '#000' }}>
            <button onClick={() => setShowPrivacyModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={24} /></button>
            <h2 style={{ marginLeft: '20px', fontSize: '1.2rem', margin: '0 0 0 20px' }}>Privacy Settings</h2>
          </div>
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', background: 'rgba(255,255,255,0.06)', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div>
                <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '1.05rem', fontWeight: '600', marginBottom: '4px' }}>
                  <Lock size={20} /> Private Account
                </span>
                <p style={{ color: '#888', fontSize: '0.85rem', margin: 0, lineHeight: '1.4' }}>
                  When your account is private, only your followers can see your global stories and connections.
                </p>
              </div>
              <div 
                onClick={async () => {
                  if (isUpdatingPrivacy) return;
                  setIsUpdatingPrivacy(true);
                  try {
                    const newPrivacyState = !user?.isPrivate;
                    const res = await fetch(`${API_URL}/api/users/privacy`, {
                      method: 'PUT',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                      },
                      body: JSON.stringify({ isPrivate: newPrivacyState })
                    });
                    const updatedUser = await res.json();
                    if (res.ok) {
                      login(updatedUser, token); // Update local context
                    }
                  } catch (err) {
                    console.error("Error updating privacy:", err);
                  } finally {
                    setIsUpdatingPrivacy(false);
                  }
                }}
                style={{ 
                  width: '50px', height: '28px', borderRadius: '14px', 
                  background: user?.isPrivate ? '#2bd856' : 'rgba(255,255,255,0.15)', 
                  position: 'relative', transition: 'background 0.2s ease', flexShrink: 0, cursor: 'pointer',
                  opacity: isUpdatingPrivacy ? 0.5 : 1
                }}
              >
                <div style={{ 
                  width: '24px', height: '24px', borderRadius: '50%', background: '#fff', 
                  position: 'absolute', top: '2px', left: user?.isPrivate ? '24px' : '2px', 
                  transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' 
                }} />
              </div>
            </div>
          </div>
        </div>
      )}

      {showMyProfileModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10002, background: '#111', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #333', background: '#000' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <button onClick={() => setShowMyProfileModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={24} /></button>
              <h2 style={{ marginLeft: '20px', fontSize: '1.2rem', margin: '0 0 0 20px' }}>My Profile</h2>
            </div>
            <button onClick={handleSaveProfile} disabled={isSavingProfile} style={{ background: 'transparent', color: '#2bd856', border: 'none', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer' }}>
              {isSavingProfile ? 'Saving...' : 'Save'}
            </button>
          </div>
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Avatar Section */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <div 
                style={{ position: 'relative', cursor: 'pointer' }}
                onClick={() => { setShowMyProfileModal(false); openCamera('avatar'); }}
              >
                <img 
                  src={user?.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.username}`} 
                  alt="Avatar" 
                  style={{ width: '100px', height: '100px', borderRadius: '50%', border: '2px solid #333', objectFit: 'cover' }} 
                />
                <div style={{ position: 'absolute', bottom: 0, right: 0, background: '#2bd856', borderRadius: '50%', padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                </div>
              </div>
              <span style={{ color: '#888', fontSize: '0.9rem' }}>Tap to change avatar</span>
            </div>

            {/* Form Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div>
                <label style={{ fontSize: '0.85rem', color: '#888', marginBottom: '6px', display: 'block' }}>Username</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <input 
                    id="editUsername"
                    name="editUsername"
                    type="text" 
                    value={user?.username || ''} 
                    disabled
                    style={{ flex: 1, padding: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid #222', borderRadius: '8px', color: '#888', fontSize: '1rem' }} 
                  />
                  <button 
                    onClick={() => {
                      setNewUsernameInput(user.username);
                      setShowChangeUsernameModal(true);
                      setUsernameAvailable(null);
                      setUsernameError('');
                    }}
                    style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', padding: '12px 16px', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    Edit
                  </button>
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', color: '#888', marginBottom: '6px', display: 'block' }}>Bio / About</label>
                <textarea 
                  id="profileBio"
                  name="profileBio"
                  value={profileBio} 
                  onChange={e => setProfileBio(e.target.value)} 
                  maxLength={150}
                  placeholder="Tell people about yourself..."
                  style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.05)', border: '1px solid #333', borderRadius: '8px', color: '#fff', fontSize: '1rem', minHeight: '80px', resize: 'vertical' }} 
                />
              </div>

              <div style={{ display: 'flex', gap: '15px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: '0.85rem', color: '#888', marginBottom: '6px', display: 'block' }}>Gender</label>
                  <select 
                    value={profileGender} 
                    onChange={e => setProfileGender(e.target.value)}
                    style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.05)', border: '1px solid #333', borderRadius: '8px', color: '#fff', fontSize: '1rem' }}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: '0.85rem', color: '#888', marginBottom: '6px', display: 'block' }}>Country</label>
                  <input 
                    id="editCountry"
                    name="editCountry"
                    type="text" 
                    value={profileCountry} 
                    onChange={e => setProfileCountry(e.target.value)} 
                    style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.05)', border: '1px solid #333', borderRadius: '8px', color: '#fff', fontSize: '1rem' }} 
                  />
                </div>
              </div>
            </div>

            <div className="profile-id-strip" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.04)', padding: '10px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.03)', marginTop: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '0.85rem', color: '#a8a8a8' }}>ID:</span>
                <span style={{ fontFamily: 'monospace', fontSize: '1rem', color: 'var(--brand-blue)', letterSpacing: '0.5px' }}>{user?.uniqueId}</span>
              </div>
              <button 
                style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onClick={() => {
                  const url = `${window.location.origin}/u/${user?.uniqueId}`;
                  if (navigator.share) {
                    navigator.share({ title: 'Twelo Profile', url });
                  } else {
                    navigator.clipboard.writeText(url);
                    alert('Profile Link Copied!');
                  }
                }}
              >
                <Share2 size={18} />
              </button>
            </div>

            <button 
              onClick={() => { setShowMyProfileModal(false); setShowAccountModal(true); }}
              style={{ marginTop: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid #333', borderRadius: '8px', color: '#fff', padding: '12px', width: '100%', cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}
            >
              Account Info <span>&gt;</span>
            </button>

          </div>
        </div>
      )}

      {showAccountModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10002, background: '#111', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #333', background: '#000' }}>
            <button onClick={() => setShowAccountModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={24} /></button>
            <h2 style={{ marginLeft: '20px', fontSize: '1.2rem', margin: '0 0 0 20px' }}>Account Settings</h2>
          </div>
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Read Only Account Details */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', padding: '15px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid #222' }}>
              <h3 style={{ fontSize: '1rem', color: '#ccc', margin: 0, borderBottom: '1px solid #333', paddingBottom: '10px' }}>Account Info</h3>
              {(() => {
                // profileStats holds the full owner record (createdAt, email, counts, etc.);
                // fall back to the lighter auth `user` object until the profile has loaded.
                const src = profileStats || user || {};
                const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'N/A');
                const rows = [
                  { label: 'Username', value: src.username ? `@${src.username}` : 'N/A' },
                  { label: 'Name', value: src.name || 'N/A' },
                  { label: 'Email', value: src.email || 'N/A' },
                  { label: 'Twelo ID', value: src.uniqueId || 'N/A', mono: true },
                  { label: 'Twelo Coins', value: `🟡 ${src.coins ?? 0}`, color: '#ffd700', bold: true },
                  { label: 'Country', value: src.country ? `${getFlagEmoji(src.country, src.countryCode)} ${src.country}` : 'N/A' },
                  { label: 'Age', value: src.age ? `${src.age} Yrs` : 'N/A' },
                  { label: 'Gender', value: cap(src.gender) },
                  { label: 'Account Type', value: src.isGuest ? 'Guest' : 'Twelo Member' },
                  { label: 'Privacy', value: src.isPrivate ? 'Private' : 'Public' },
                  { label: 'Joined On', value: formatAccountDate(src.createdAt) },
                  { label: 'Last Active', value: formatAccountDate(src.lastActive, true) },
                  { label: 'Followers', value: formatCount((src.followers || []).length) },
                  { label: 'Following', value: formatCount((src.following || []).length) },
                ];
                return rows.map((r, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ color: '#888', fontSize: '0.9rem', flexShrink: 0 }}>{r.label}</span>
                    <span style={{ color: r.color || '#fff', fontSize: '0.9rem', fontWeight: r.bold ? 'bold' : 'normal', fontFamily: r.mono ? 'monospace' : 'inherit', textAlign: 'right', wordBreak: 'break-word' }}>{r.value}</span>
                  </div>
                ));
              })()}
            </div>

            {/* Account Deletion */}
            {showDeleteConfirm ? (
              <div className="settings-edit-username" style={{ marginTop: '24px', borderTop: '1px solid rgba(255,0,0,0.3)', paddingTop: '16px' }}>
                <p style={{ color: 'var(--brand-red)', marginBottom: '8px', fontSize: '0.85rem', fontWeight: 'bold' }}>Warning: This action is permanent.</p>
                <p style={{ color: '#a8a8a8', marginBottom: '12px', fontSize: '0.8rem' }}>Please type your username to confirm.</p>
                <input 
                  id="deleteUsernameInput"
                  name="deleteUsernameInput"
                  type="text" 
                  value={deleteUsernameInput} 
                  onChange={(e) => setDeleteUsernameInput(e.target.value)} 
                  placeholder={`Type '${user.username}'`}
                  className="premium-input"
                />
                {deleteError && <p className="error-text" style={{fontSize: '0.85rem', marginTop: '6px', color: 'var(--brand-red)'}}>{deleteError}</p>}
                <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
                  <button className="premium-btn primary" style={{ background: 'var(--brand-red)' }} onClick={handleDeleteAccount}>Confirm Delete</button>
                  <button className="premium-btn secondary" onClick={() => { setShowDeleteConfirm(false); setDeleteError(''); setDeleteUsernameInput(''); }}>Cancel</button>
                </div>
              </div>
            ) : (
              <button className="settings-item-btn logout-danger" onClick={() => setShowDeleteConfirm(true)} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '24px' }}>
                <Trash2 size={20} /> Delete My Account
              </button>
            )}

          </div>
        </div>
      )}
      
      {showInterstitial && <InterstitialAd onClose={() => setShowInterstitial(false)} />}

      {showMoreInfoModal && (
        <div className="more-info-screen">
          <div className="more-info-header">
            <button onClick={() => setShowMoreInfoModal(false)} className="more-info-back"><ArrowLeft size={24} /></button>
            <h2 className="more-info-title">More Info</h2>
          </div>
          <div className="more-info-body">

            {/* App identity */}
            <div className="more-info-card">
              <img src="/icon-192.png" alt="Twelo" style={{ width: 72, height: 72, borderRadius: 18, marginBottom: 12 }} />
              <h3 style={{ margin: '0 0 4px', fontSize: '1.3rem' }}>Twelo</h3>
              <p style={{ margin: '0 0 12px', fontSize: '0.88rem', lineHeight: '1.5' }}>Anonymous chat platform — meet people from around the world, share stories, and earn rewards.</p>
              <span className="more-info-badge">Version {APP_VERSION}</span>
            </div>

            {/* About & Help */}
            <div className="more-info-rows">
              <h3 className="more-info-section-title">About &amp; Help</h3>
              {[
                { icon: <Info size={20} />, label: 'About Twelo', desc: 'Our story and mission', to: '/about-us' },
                { icon: <Mail size={20} />, label: 'Contact Us', desc: 'Reach our support team', to: '/contact-us' },
                { icon: <FileText size={20} />, label: 'Terms of Service', desc: 'Rules for using Twelo', to: '/terms' },
                { icon: <Shield size={20} />, label: 'Privacy Policy', desc: 'How we handle your data', to: '/privacy-policy' },
              ].map((row, i) => (
                <button key={i} className="more-info-row" onClick={() => { setShowMoreInfoModal(false); navigate(row.to); }}>
                  <span className="more-info-row-icon">{row.icon}</span>
                  <span style={{ flex: 1 }}>
                    <span className="more-info-row-label">{row.label}</span>
                    <span className="more-info-row-desc">{row.desc}</span>
                  </span>
                  <ChevronRight size={20} color="#666" />
                </button>
              ))}
            </div>

            {/* Spread the word */}
            <div className="more-info-rows">
              <h3 className="more-info-section-title">Spread the word</h3>
              <button className="more-info-row" onClick={async () => {
                const shareData = { title: 'Twelo', text: 'Join me on Twelo — chat with people from around the world anonymously!', url: window.location.origin };
                try {
                  if (navigator.share) { await navigator.share(shareData); }
                  else { await navigator.clipboard.writeText(shareData.url); showToastMsg('Link copied!'); }
                } catch (err) { /* user dismissed the share sheet */ }
              }}>
                <span className="more-info-row-icon"><Share2 size={20} /></span>
                <span style={{ flex: 1 }}>
                  <span className="more-info-row-label">Share Twelo</span>
                  <span className="more-info-row-desc">Invite friends to join</span>
                </span>
                <ChevronRight size={20} color="#666" />
              </button>
            </div>

            <p className="more-info-footer">© {new Date().getFullYear()} Twelo. All rights reserved.</p>
          </div>
        </div>
      )}

      {showSettingsModal && (
        <div className="settings-drawer-overlay" onClick={() => setShowSettingsModal(false)}>
          <div className="settings-drawer" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Settings</h2>
              <button onClick={() => setShowSettingsModal(false)} className="close-btn"><X size={24} /></button>
            </div>
            <div className="settings-options">
              <button className="settings-item-btn" onClick={() => setShowInnerSettingsModal(true)} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <SettingsIcon size={20} /> Settings
              </button>
              
              <button className="settings-item-btn" onClick={openBlockedUsers} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Ban size={20} /> Blocked Users
              </button>
              
              
              <button className="settings-item-btn" onClick={() => navigate('/about-us')} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Info size={20} /> About Us
              </button>
              
              
              

<button className="settings-item-btn" onClick={() => navigate('/privacy-policy')} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Shield size={20} /> Privacy Policy
              </button>
              
              <button className="settings-item-btn" onClick={() => navigate('/terms')} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <FileText size={20} /> Terms & Conditions
              </button>

              <button className="settings-item-btn" onClick={() => navigate('/contact-us')} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Mail size={20} /> Contact Us
              </button>
              
              {user?.isGuest && (
                <>
                  <button className="settings-item-btn" onClick={() => { setShowSettingsModal(false); setGuestMenu('code'); }} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Key size={20} /> Recovery code
                  </button>
                  <button className="settings-item-btn" onClick={() => { setShowSettingsModal(false); setGuestLinkMsg(''); setGuestMenu('link'); }} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--brand-blue)', fontWeight: 700 }}>
                    <Link2 size={20} /> Link Gmail to save account
                  </button>
                </>
              )}

              <button className="settings-item-btn logout-danger" onClick={() => { setShowSettingsModal(false); setShowLogoutConfirm(true); }} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <LogOut size={20} /> Log Out
              </button>
            </div>
          </div>
        </div>
      )}

      {user?.isGuest && guestMenu && (
        <div className="settings-drawer-overlay" onClick={() => setGuestMenu(null)}>
          <div onClick={e => e.stopPropagation()} style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', background: '#151515', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '20px', padding: '26px', width: '100%', maxWidth: '380px', color: '#fff', boxShadow: '0 20px 50px rgba(0,0,0,0.6)', zIndex: 10000 }}>
            {guestMenu === 'code' && (
              <div style={{ textAlign: 'center' }}>
                <h3 style={{ margin: '0 0 6px', fontSize: '1.3rem' }}><Key size={18} style={{ verticalAlign: '-3px', marginRight: '6px' }} />Your recovery code</h3>
                <p style={{ color: '#a8a8a8', fontSize: '0.88rem', marginTop: 0, marginBottom: '16px' }}>Save this somewhere safe. It restores your guest account on any device &mdash; and you can still link Gmail later.</p>
                <div style={{ background: '#0d0d0d', border: '1px dashed #444', borderRadius: '12px', padding: '14px', fontSize: '1.15rem', letterSpacing: '2px', fontWeight: 700, marginBottom: '12px', wordBreak: 'break-all' }}>{localStorage.getItem('guestClaimCode') || 'No code available'}</div>
                <button onClick={handleCopyGuestCode} style={{ background: '#262626', color: '#fff', border: '1px solid #444', borderRadius: '20px', padding: '8px 16px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Copy size={15} /> {guestCopied ? 'Copied!' : 'Copy code'}</button>
                <div style={{ marginTop: '16px' }}><button onClick={() => { setGuestLinkMsg(''); setGuestMenu('link'); }} style={{ background: 'none', border: 'none', color: 'var(--brand-blue)', cursor: 'pointer', fontSize: '0.85rem', textDecoration: 'underline' }}>Or link Gmail to save account</button></div>
                <div style={{ marginTop: '10px' }}><button onClick={() => setGuestMenu(null)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '0.85rem' }}>Close</button></div>
              </div>
            )}
            {guestMenu === 'link' && (
              <div style={{ textAlign: 'center' }}>
                <h3 style={{ margin: '0 0 6px', fontSize: '1.3rem' }}><Link2 size={18} style={{ verticalAlign: '-3px', marginRight: '6px' }} />Link your Gmail</h3>
                <p style={{ color: '#a8a8a8', fontSize: '0.9rem', marginTop: 0, marginBottom: '18px' }}>Link Google to keep everything. Your guest chats, friends &amp; coins stay intact, and you can log in anywhere.</p>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px', minHeight: '44px' }}>
                  {Capacitor.isNativePlatform() ? (
                    <button
                      onClick={handleNativeGuestGoogleLink}
                      disabled={guestLinkBusy}
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#1a1a1a', color: '#fff', border: '1px solid #333', borderRadius: '24px', padding: '11px 22px', fontSize: '1rem', fontWeight: 600, cursor: guestLinkBusy ? 'default' : 'pointer', opacity: guestLinkBusy ? 0.6 : 1 }}
                    >
                      <img src="https://upload.wikimedia.org/wikipedia/commons/c/c1/Google_%22G%22_logo.svg" alt="G" style={{ width: '20px', height: '20px' }} />
                      Continue with Google
                    </button>
                  ) : (
                    <GoogleLogin onSuccess={(c) => handleGuestGoogleLink(c.credential)} onError={() => setGuestLinkMsg('Google sign-up failed. Please try again.')} useOneTap={false} theme="filled_black" shape="pill" size="large" text="continue_with" />
                  )}
                </div>
                {guestLinkBusy && <p style={{ color: '#a8a8a8', fontSize: '0.85rem' }}>Linking your account&hellip;</p>}
                {guestLinkMsg && <p style={{ color: '#ff6b6b', fontSize: '0.85rem' }}>{guestLinkMsg}</p>}
                <div style={{ marginTop: '6px' }}><button onClick={() => setGuestMenu('code')} style={{ background: 'none', border: 'none', color: 'var(--brand-blue)', cursor: 'pointer', fontSize: '0.85rem', textDecoration: 'underline' }}>Or view my recovery code</button></div>
                <div style={{ marginTop: '10px' }}><button onClick={() => setGuestMenu(null)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '0.85rem' }}>Close</button></div>
              </div>
            )}
          </div>
        </div>
      )}

      <CommentsModal 
        key={viewerStories[currentStoryUserIndex]?.stories[currentStoryIndex]?._id}
        isOpen={showCommentsModal}
        onClose={() => {
          setShowCommentsModal(false);
          setTargetCommentId(null);
          setStoryPaused(false);
        }}
        story={viewerStories[currentStoryUserIndex]?.stories[currentStoryIndex]}
        token={token}
        user={user}
        API_URL={API_URL}
        updateCommentCount={updateCommentCount}
        targetCommentId={targetCommentId}
        onCommentLocated={() => setTargetCommentId(null)}
      />
      {/* Share Modal */}
      {showShareModal && (
        <div className="settings-drawer-overlay" onClick={() => setShowShareModal(false)} style={{ zIndex: 12000, background: 'rgba(0,0,0,0.6)' }}>
          <div className="settings-drawer share-bottom-sheet" onClick={e => e.stopPropagation()} style={{ height: '75vh', maxHeight: '75vh', width: '100%', maxWidth: '500px', margin: '0 auto', bottom: '0', left: '0', right: '0', top: 'auto', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', position: 'absolute', display: 'flex', flexDirection: 'column', background: '#121212', boxShadow: '0 -4px 20px rgba(0,0,0,0.5)' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--border-color)', padding: '16px 20px', background: 'rgba(20,20,20,0.95)', backdropFilter: 'blur(10px)', zIndex: 10, borderTopLeftRadius: '24px', borderTopRightRadius: '24px', position: 'relative' }}>
              <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.2)', borderRadius: '2px', position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', marginTop: '10px' }}>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 'bold', margin: 0 }}>Share Story</h2>
                <button onClick={() => setShowShareModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={24} /></button>
              </div>
              <div className="search-box-wrapper" style={{ margin: 0, position: 'relative' }}>
                <SearchIcon className="search-icon-inside" size={20} color="#a8a8a8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  id="searchFollowers"
                  name="searchFollowers"
                  type="text"
                  placeholder="Search followers..."
                  className="search-input"
                  style={{ width: '100%', padding: '12px 12px 12px 40px', borderRadius: '20px', border: 'none', background: 'rgba(255,255,255,0.1)', color: '#fff', boxSizing: 'border-box' }}
                  value={shareSearchQuery}
                  onChange={(e) => setShareSearchQuery(e.target.value)}
                />
              </div>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', padding: '15px' }} onScroll={handleShareScroll}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                {shareFollowers
                  .filter(u => !shareSearchQuery || u.username?.toLowerCase().includes(shareSearchQuery.toLowerCase()) || u.uniqueId?.toLowerCase().includes(shareSearchQuery.toLowerCase()))
                  .map(u => (
                  <div 
                    className="user-card" 
                    key={u._id} 
                    style={{ padding: '12px 15px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', cursor: 'default', background: 'rgba(255,255,255,0.03)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.05)' }} 
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                      <div className="user-avatar-small" style={{ width: '46px', height: '46px', fontSize: '1.2rem' }}>
                        {u.avatarUrl ? <img src={u.avatarUrl} alt='avatar' style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : u.username.charAt(0).toUpperCase()}
                      </div>
                      <div className="user-names">
                        <span className="user-username" style={{ fontSize: '1.05rem', fontWeight: 'bold' }}>@{u.username?.length > 15 ? u.username.substring(0, 15) + '...' : u.username}</span>
                        {u.uniqueId && <span className="user-id" style={{ fontSize: '0.8rem', color: '#a8a8a8', display: 'block' }}>ID: {u.uniqueId}</span>}
                      </div>
                    </div>
                    <button 
                      disabled={isSharing}
                      style={{ 
                        background: 'linear-gradient(135deg, #00C6FF, #0072FF)', 
                        color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '25px', 
                        cursor: 'pointer', fontWeight: 'bold', boxShadow: '0 4px 10px rgba(0, 114, 255, 0.3)',
                        opacity: isSharing ? 0.6 : 1
                      }}
                      onClick={() => handleShareStory(u._id)}
                    >
                      Send
                    </button>
                  </div>
                ))}
              </div>
              
              {isFetchingShare && (
                <div style={{ textAlign: 'center', padding: '20px', color: '#888' }}>
                  <Loader2 className="rotating" size={24} style={{ margin: '0 auto' }} />
                </div>
              )}
              
              {!isFetchingShare && shareFollowers.length === 0 && (
                <div style={{ textAlign: 'center', marginTop: '40px', color: '#a8a8a8', padding: '20px' }}>
                  <div style={{ background: 'rgba(255,255,255,0.05)', width: '80px', height: '80px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 15px' }}>
                    <Share2 size={32} color="#666" />
                  </div>
                  <h3 style={{ marginBottom: '8px', color: '#ddd' }}>No Connections Yet</h3>
                  <p style={{ fontSize: '0.9rem' }}>Follow people or get followers to share stories with them.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* CALLING OVERLAYS */}
      {receivingCall && (
        <div className="call-overlay call-overlay-violet">
          <div className="incoming-call-box">
            <div className="pulse-avatar">
              {callerAvatar ? <img src={callerAvatar} alt="caller" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : callerName.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3>@{callerName}</h3>
              <p style={{ color: 'var(--text-secondary)', marginTop: '8px' }}>Incoming {isVideoCall ? 'Video' : 'Audio'} Call...</p>
            </div>
            <div className="call-btn-group">
              <button className="call-action-btn accept" onClick={acceptCall} title="Accept">{isVideoCall ? <Video size={28} /> : <Phone size={28} />}</button>
              <button className="call-action-btn decline" onClick={declineCall} title="Decline"><PhoneOff size={28} /></button>
            </div>
          </div>
        </div>
      )}

      {callActive && (
        <div className="call-overlay call-overlay-violet">
          <div className="call-screen-active">
            {isVideoCall ? (
              <div className="video-grid">
                {/* Always render user video, hide it if not accepted */}
                <div 
                  className={swapVideo ? "local-video-container clickable-video" : "remote-video-container"} 
                  onClick={() => swapVideo && setSwapVideo(false)}
                  style={{ display: callAccepted ? 'block' : 'none' }}
                >
                  <video playsInline webkit-playsinline="true" ref={userVideoRef} autoPlay className="video-element" style={{ objectFit: 'cover' }} />
                  {!swapVideo && callAccepted && <div className="video-label">@{callerName}</div>}
                </div>

                {/* Always render my video, change container classes based on callAccepted */}
                <div 
                  className={
                    !callAccepted 
                      ? "remote-video-container" 
                      : (!swapVideo ? "local-video-container clickable-video" : "remote-video-container")
                  } 
                  onClick={() => callAccepted && !swapVideo && setSwapVideo(true)}
                >
                  <video playsInline webkit-playsinline="true" muted ref={myVideoRef} autoPlay className="video-element" style={{ objectFit: 'cover', transform: currentFacingMode === 'user' ? 'scaleX(-1)' : 'none' }} />
                  {(!callAccepted || swapVideo) && <div className="video-label">You</div>}
                </div>

                {/* Show ringing UI when not accepted */}
                {!callAccepted && (
                  <div className="local-video-container" style={{ background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div className="pulse-avatar" style={{ width: '40px', height: '40px', fontSize: '1.2rem', margin: '0 auto' }}>
                        {callerAvatar ? <img src={callerAvatar} alt="caller" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : callerName.charAt(0).toUpperCase()}
                      </div>
                      <p style={{ marginTop: '8px', color: '#fff', fontSize: '10px' }}>{onlineUsersSet.has(callerId) ? 'Ringing...' : 'Calling...'}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="audio-only-status" style={{ margin: 'auto' }}>
                <div className="pulse-avatar">
                  {callerAvatar ? <img src={callerAvatar} alt="caller" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : callerName.charAt(0).toUpperCase()}
                </div>
                <h2>@{callerName}</h2>
                <p style={{ color: 'var(--text-secondary)' }}>{callAccepted ? 'Voice Call Connected' : (onlineUsersSet.has(callerId) ? 'Ringing...' : 'Calling...')}</p>
                <audio ref={userVideoRef} autoPlay style={{ display: 'none' }} />
                <audio ref={myVideoRef} muted autoPlay style={{ display: 'none' }} />
              </div>
            )}
            <div className="video-call-controls" style={{
              position: 'absolute', bottom: '30px', left: '50%', transform: 'translateX(-50%)',
              display: 'flex', gap: '20px', background: 'rgba(0,0,0,0.5)', padding: '15px 30px', borderRadius: '40px', backdropFilter: 'blur(10px)'
            }}>
              <button className="call-action-btn" style={{ background: 'rgba(255,255,255,0.2)' }} onClick={toggleAudio} title="Toggle Audio">
                {isAudioMuted ? <MicOff size={24} color="#ff4b4b" /> : <Mic size={24} />}
              </button>
              {isVideoCall && (
                <>
                  <button className="call-action-btn" style={{ background: 'rgba(255,255,255,0.2)' }} onClick={toggleVideo} title="Toggle Video">
                    {isVideoOff ? <VideoOff size={24} color="#ff4b4b" /> : <Video size={24} />}
                  </button>
                  <button className="call-action-btn" style={{ background: 'rgba(255,255,255,0.2)' }} onClick={switchCamera} title="Switch Camera">
                    <SwitchCamera size={24} />
                  </button>
                </>
              )}
              <button className="call-action-btn decline" onClick={endCall} title="End Call"><PhoneOff size={28} /></button>
            </div>
          </div>
        </div>
      )}

      {/* Ringtones */}
      <audio ref={ringtoneOutRef} loop src="/ringtone.wav" style={{ display: 'none' }} />
      <audio ref={ringtoneInRef} loop src="/incoming.wav" style={{ display: 'none' }} />
      {/* Full Screen Media Viewer */}
      {fullScreenMedia && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(0,0,0,0.9)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{ position: 'absolute', top: '20px', right: '20px', display: 'flex', gap: '15px' }}>
            {!fullScreenMedia.isViewOnce && (
              <button onClick={() => downloadMedia(fullScreenMedia.url)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              </button>
            )}
            <button onClick={() => setFullScreenMedia(null)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
              <X size={28} />
            </button>
          </div>
          <img src={fullScreenMedia.url} alt="Full Screen" style={{ maxWidth: '95%', maxHeight: '90%', objectFit: 'contain' }} />
        </div>
      )}


      {/* Image Preview Modal */}
      {previewImage && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(0,0,0,0.95)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{ position: 'absolute', top: '20px', right: '20px' }}>
            <button onClick={cancelImageSend} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
              <X size={28} />
            </button>
          </div>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <img src={URL.createObjectURL(previewImage)} alt="Preview" style={{ maxWidth: '90vw', maxHeight: '70vh', borderRadius: '10px', objectFit: 'contain' }} />
            <div style={{ 
              position: 'absolute', top: 10, left: 10, padding: '8px 16px', borderRadius: '30px', 
              fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px',
              background: previewSafety === 'checking' ? 'rgba(0,0,0,0.7)' : previewSafety === 'safe' ? 'rgba(16, 185, 129, 0.9)' : previewSafety === 'error' ? 'rgba(245, 158, 11, 0.9)' : 'rgba(239, 68, 68, 0.9)',
              color: 'white', backdropFilter: 'blur(5px)', border: '1px solid rgba(255,255,255,0.2)'
            }}>
              {previewSafety === 'checking' && '⏳ AI Scanning...'}
              {previewSafety === 'safe' && '✅ Image Safe'}
              {previewSafety === 'error' && '⚠️ Scan Failed (Retry)'}
              {previewSafety === 'unsafe' && '⚠️ Nudity Detected (Cannot Send)'}
            </div>
          </div>
          
          <div style={{ marginTop: '30px', display: 'flex', flexDirection: 'column', gap: '20px', alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#fff', cursor: 'pointer', fontSize: '1.1rem' }}>
              <input 
                type="checkbox" 
                checked={isViewOnce} 
                onChange={(e) => setIsViewOnce(e.target.checked)} 
                style={{ width: '20px', height: '20px' }}
              />
              Send as View Once (Disappears after opening)
            </label>
            <button onClick={confirmSendImage} disabled={isUploading || previewSafety !== 'safe'} style={{ background: 'var(--brand-blue)', color: '#fff', padding: '15px 40px', borderRadius: '30px', border: 'none', fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px', opacity: (isUploading || previewSafety !== 'safe') ? 0.5 : 1 }}>
              {isUploading ? 'Sending...' : <><Send size={20} /> Send Photo</>}
            </button>
          </div>
        </div>
      )}

      {showReportModal && (
        <div
          onClick={() => !isSubmittingReport && closeReportModal()}
          style={{
            position: 'fixed', inset: 0, zIndex: 12000, display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: '20px',
            background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)'
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '420px', boxSizing: 'border-box',
              background: 'var(--panel-bg)', color: 'var(--text-primary)',
              border: '1px solid var(--border-color)', borderRadius: '20px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.45)', overflow: 'hidden',
              animation: 'tweloModalIn 0.18s ease-out'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '18px 20px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,75,75,0.14)', color: '#ff4b4b' }}>
                <Flag size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Report @{reportTarget?.username}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Tell us what's wrong</div>
              </div>
              <button
                onClick={() => !isSubmittingReport && closeReportModal()}
                aria-label="Close"
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '6px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={22} />
              </button>
            </div>

            {reportSuccess ? (
              <div style={{ padding: '36px 24px', textAlign: 'center' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: '50%', margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16,185,129,0.14)' }}>
                  <Check size={34} color="#10b981" />
                </div>
                <h3 style={{ margin: 0, color: '#10b981', fontSize: '1.15rem', fontWeight: 700 }}>Report Submitted</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '8px', fontSize: '0.9rem', lineHeight: 1.5 }}>Our team will review this shortly. Thanks for keeping Twelo safe.</p>
              </div>
            ) : (
              <div style={{ padding: '18px 20px 20px' }}>
                <p style={{ color: 'var(--text-secondary)', margin: '0 0 14px', fontSize: '0.86rem', lineHeight: 1.5 }}>
                  Pick a reason. A snapshot of this conversation is shared securely with our moderators.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {['Sexual Harassment', 'Spam / Scams', 'Abuse / Insult', 'Other Inappropriate Behavior'].map(reason => {
                    const selected = reportReason === reason;
                    return (
                      <label
                        key={reason}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '12px', padding: '13px 14px', borderRadius: '12px',
                          cursor: 'pointer', fontSize: '0.95rem', transition: 'all 0.15s ease',
                          background: selected ? 'rgba(0,149,246,0.12)' : 'rgba(128,128,128,0.08)',
                          border: `1px solid ${selected ? 'var(--brand-blue)' : 'var(--border-color)'}`,
                          color: 'var(--text-primary)', fontWeight: selected ? 600 : 400
                        }}
                      >
                        <input
                          type="radio"
                          name="reportReason"
                          value={reason}
                          checked={selected}
                          onChange={() => setReportReason(reason)}
                          style={{ accentColor: 'var(--brand-blue)', width: '18px', height: '18px', margin: 0, flexShrink: 0 }}
                        />
                        <span>{reason}</span>
                      </label>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                  <button
                    onClick={() => !isSubmittingReport && closeReportModal()}
                    style={{ flex: '0 0 auto', padding: '12px 18px', borderRadius: '12px', cursor: 'pointer', background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '0.92rem', fontWeight: 600 }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleReportSubmit}
                    disabled={isSubmittingReport}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '12px', borderRadius: '12px', border: 'none', background: isSubmittingReport ? '#e0453f' : '#ff4b4b', color: '#fff', fontSize: '0.98rem', fontWeight: 700, cursor: isSubmittingReport ? 'default' : 'pointer', opacity: isSubmittingReport ? 0.85 : 1 }}
                  >
                    {isSubmittingReport ? <><Loader2 className="rotating" size={18} /> Submitting…</> : 'Submit Report'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ad Modal */}
      {showAdModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: '#000', zIndex: 10000, display: 'flex', flexDirection: 'column'
        }}>
          {/* Top Bar for Ad — NORMAL FLOW (not absolute) so it reserves its own row and
              the ad can never sit underneath it. With the old absolute bar, the tall/fluid
              Adsterra banner's clickable iframe overlapped the ✕, so tapping close fired an
              (invalid) ad click instead of closing. */}
          <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px 20px', background: '#000', position: 'relative', zIndex: 20 }}>
            <div style={{ color: '#fff', fontSize: '1rem', fontWeight: 'bold' }}>
              {adCompleted ? 'Ad finished' : `Reward in ${adTimeLeft}s`}
            </div>
            {adCompleted ? (
              <button onClick={() => setShowAdModal(false)} style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '50%', width: '40px', height: '40px', display: 'flex', justifyContent: 'center', alignItems: 'center', color: '#fff', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            ) : (
              <div style={{ width: '40px', height: '40px' }} /> /* Placeholder to keep alignment */
            )}
          </div>

          {/* Ad content: real Adsterra display banner (injected by the effect above).
              flex:1 + minHeight:0 keeps it strictly in the leftover space below the header. */}
          <div style={{ flex: 1, minHeight: 0, width: '100%', position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '16px', overflow: 'hidden' }}>
            <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Sponsored</span>
            <div ref={watchAdHostRef} style={{ width: '100%', maxWidth: '320px', minHeight: '250px', display: 'flex', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }} />
          </div>

          {/* Reward Screen Overlay */}
          {adCompleted && (
            <div style={{
              position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
              background: 'rgba(0,0,0,0.85)', zIndex: 10, display: 'flex', flexDirection: 'column',
              justifyContent: 'center', alignItems: 'center', color: '#fff'
            }}>
              <CoinSVG size={80} />
              <h2 style={{ marginTop: '20px', fontSize: '2rem', color: '#FFD700' }}>Reward Granted!</h2>
              <p style={{ fontSize: '1.2rem' }}>You earned 5 coins.</p>
              <button 
                onClick={() => setShowAdModal(false)}
                style={{ marginTop: '30px', padding: '15px 40px', fontSize: '1.2rem', fontWeight: 'bold', background: 'linear-gradient(45deg, #00c6ff, #0072ff)', border: 'none', borderRadius: '30px', color: '#fff', cursor: 'pointer' }}
              >
                Close Ad
              </button>
            </div>
          )}
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {/* Native push permission soft-prompt (Android app only) */}
      {showPushNag && (
        <div className="modal-overlay" style={{ zIndex: 10001, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="modal-content" style={{ padding: '26px 22px', maxWidth: '340px', width: '90%', textAlign: 'center', background: 'linear-gradient(145deg, #1e1e1e, #111)', border: '1px solid #333', borderRadius: '4px', boxShadow: '0 12px 34px rgba(0,0,0,0.6)' }}>
            <div style={{ width: 64, height: 64, margin: '0 auto 16px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '30px', background: 'linear-gradient(135deg, #833ab4, #fd1d1d 50%, #fcb045)' }}>🔔</div>
            <h2 style={{ fontSize: '1.25rem', marginBottom: '8px', color: '#fff', fontWeight: 'bold' }}>Never miss a message</h2>
            <p style={{ color: '#a8a8a8', fontSize: '0.95rem', lineHeight: '1.5', marginBottom: '22px' }}>
              Turn on notifications to get new chats, likes and follows even when Twelo is closed.
            </p>
            <button
              onClick={handlePushNagAllow}
              className="premium-btn primary"
              style={{ width: '100%', padding: '13px', fontSize: '1.02rem', background: 'var(--insta-gradient)', border: 'none', color: '#fff', borderRadius: '12px', cursor: 'pointer', marginBottom: '10px' }}
            >
              Allow notifications
            </button>
            <button
              onClick={handlePushNagDismiss}
              style={{ width: '100%', padding: '10px', fontSize: '0.9rem', background: 'transparent', border: 'none', color: '#888', cursor: 'pointer' }}
            >
              Not now
            </button>
          </div>
        </div>
      )}
      {showLogoutConfirm && (
        <div className="settings-drawer-overlay" style={{ zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="settings-drawer" style={{ height: 'auto', maxHeight: '50%', borderRadius: '4px', width: '90%', maxWidth: '350px', padding: '24px', textAlign: 'center' }}>
            <h2 style={{ fontSize: '1.4rem', marginBottom: '10px', color: 'var(--text-primary)' }}>Log Out</h2>
            <p style={{ color: '#a8a8a8', fontSize: '0.95rem', marginBottom: '24px' }}>
              Are you sure you want to log out of your account?
            </p>
            <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
              <button 
                className="premium-btn primary" 
                onClick={() => setShowLogoutConfirm(false)}
                style={{ flex: 1, padding: '12px', background: 'var(--insta-gradient)' }}
              >
                No
              </button>
              <button 
                className="premium-btn" 
                onClick={logout}
                style={{ flex: 1, padding: '12px', backgroundColor: '#ff4b4b', color: '#fff', border: 'none' }}
              >
                Yes, Log Out
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Globe Offline Modal */}
      {showGlobeOfflineModal && !globeStatus.isEnabled && (
        <div className="modal-overlay" onClick={() => setShowGlobeOfflineModal(false)}>
          <div className="modal-content" style={{ textAlign: 'center', padding: '35px 25px', maxWidth: '380px', background: '#18181b', border: '1px solid #27272a' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
               <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '15px', borderRadius: '50%' }}>
                 <Lock size={48} color="#ef4444" />
               </div>
            </div>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '15px', color: '#fff', fontWeight: 'bold' }}>Globe is Offline</h2>
            <p style={{ color: '#a8a8a8', marginBottom: globeStatus.enableAt ? '10px' : '25px', fontSize: '1.05rem', lineHeight: '1.5' }}>
               {globeStatus.customMessage || "The matching globe is currently offline for maintenance."}
            </p>
            {globeStatus.enableAt && (
              <p style={{ color: '#f59e0b', fontSize: '0.95rem', marginBottom: '25px', fontWeight: '500' }}>
                 Expected to reopen at: {new Date(globeStatus.enableAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
            {globeStatus.enableAt && (
              <div style={{ background: 'rgba(239, 68, 68, 0.05)', padding: '20px', borderRadius: '4px', border: '1px solid rgba(239, 68, 68, 0.2)', marginBottom: '25px' }}>
                <p style={{ color: '#ef4444', fontWeight: 'bold', marginBottom: '8px', fontSize: '0.85rem', letterSpacing: '1px' }}>OPENS IN</p>
                <div style={{ fontSize: '2.8rem', fontWeight: '900', color: '#fff', letterSpacing: '3px', fontFamily: 'monospace' }}>
                   {globeOfflineTimerDisplay}
                </div>
              </div>
            )}
            <button 
               onClick={() => setShowGlobeOfflineModal(false)}
               className="premium-btn primary" 
               style={{ width: '100%', padding: '14px', fontSize: '1.1rem', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', border: 'none', color: '#fff', borderRadius: '12px', cursor: 'pointer' }}
            >
               Got it
            </button>
          </div>
        </div>
      )}

      {/* Gallery Permission Popup */}
      {showGalleryPermissionPopup && (
        <div className="modal-overlay" onClick={() => setShowGalleryPermissionPopup(false)} style={{ zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="modal-content" style={{ padding: '24px', maxWidth: '320px', width: '90%', background: 'linear-gradient(145deg, #1e1e1e, #111)', border: '1px solid #333', borderRadius: '12px', boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '20px' }}>
               <div style={{ background: 'var(--brand-blue)', padding: '10px', borderRadius: '10px', color: '#fff', display: 'flex' }}>
                  <ImageIcon size={24} />
               </div>
               <h2 style={{ fontSize: '1.2rem', margin: 0, color: '#fff', fontWeight: '600' }}>Gallery Access</h2>
            </div>
            <p style={{ color: '#a8a8a8', marginBottom: '24px', fontSize: '0.95rem', lineHeight: '1.4' }}>
              Allow Twelo to access your photos? You only need to do this once.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button 
                onClick={() => setShowGalleryPermissionPopup(false)}
                style={{ padding: '8px 16px', fontSize: '0.95rem', background: 'transparent', border: '1px solid #444', color: '#ccc', borderRadius: '8px', cursor: 'pointer', transition: 'background 0.2s' }}
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  localStorage.setItem('twelo_gallery_access_granted', 'true');
                  setShowGalleryPermissionPopup(false);
                  fileInputRef.current?.click();
                }}
                style={{ padding: '8px 16px', fontSize: '0.95rem', background: 'var(--brand-blue)', border: 'none', color: '#fff', borderRadius: '8px', cursor: 'pointer', fontWeight: '500', transition: 'background 0.2s' }}
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Match Found Overlay - placed at root for correct z-index and centering */}
      {showMatchCard && matchFoundData && (
        <div className="match-found-overlay" style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', zIndex: 9999 }}>
          <div className="match-found-card">
            <h2 className="match-found-title">🎉 Match Found!</h2>
            <div className="match-found-avatar-container" style={{ position: 'relative', display: 'inline-block', marginBottom: '15px' }}>
              <img src={matchFoundData.partnerAvatar || `https://api.dicebear.com/6.x/avataaars/svg?seed=${matchFoundData.partnerName || 'Stranger'}`} alt="Avatar" className="match-found-avatar" />
              {matchFoundData.partnerCountryCode && matchFoundData.partnerCountryCode !== 'UN' && (
                <img 
                  src={`https://flagcdn.com/w80/${matchFoundData.partnerCountryCode.toLowerCase()}.png`} 
                  alt={matchFoundData.partnerCountry}
                  className="match-found-flag"
                />
              )}
            </div>
            <div className="match-found-name">{matchFoundData.partnerName || 'Stranger'} {getFlagEmoji(matchFoundData.partnerCountry, matchFoundData.partnerCountryCode)}</div>
            <div className="match-found-country">📍 <strong>{matchFoundData.partnerCountry || 'Earth'}</strong></div>
            <div className="match-found-fact">
              {matchFoundData.partnerFact || 'A beautiful country with rich culture.'}
            </div>
            <button 
              onClick={() => {
                if (window.matchTimeoutId) clearTimeout(window.matchTimeoutId);
                setAnonymousRoomId(matchFoundData.roomId);
                setAnonymousPartnerId(matchFoundData.partnerId);
                setAnonymousPartnerAvatar(matchFoundData.partnerAvatar || '');
                setAnonymousPartnerCountry(matchFoundData.partnerCountry || 'Earth');
                setAnonymousPartnerCountryCode(matchFoundData.partnerCountryCode || 'UN');
                setAnonymousPartnerFact(matchFoundData.partnerFact || 'A beautiful country with rich culture.');
                setAnonymousPartnerName(matchFoundData.partnerName || 'Stranger');
                setIsAiCompanion(Boolean(matchFoundData.isAiCompanion));
                setAnonymousMessages([]);
                setIsAnonymousChatActive(true);
                setActiveTab('anonymousChat');
                setAnonymousPartnerTyping(false);
                setShowMatchCard(false);
              }}
              style={{
                marginTop: '20px', background: 'var(--brand-blue)', border: 'none', color: '#fff', 
                padding: '10px 24px', borderRadius: '20px', cursor: 'pointer', fontWeight: 'bold',
                boxShadow: '0 4px 15px rgba(0, 255, 170, 0.3)'
              }}
            >
              Start Chat Now →
            </button>
          </div>
        </div>
      )}

      {/* Long Press Context Menu for Search History */}
      {longPressTarget && (
        <div 
          onClick={() => setLongPressTarget(null)} 
          style={{ 
            position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', 
            backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 10000, 
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            animation: 'fadeIn 0.2s ease' 
          }}
        >
          <div 
            onClick={e => e.stopPropagation()} 
            style={{ 
              background: '#18181b', border: '1px solid #27272a', borderRadius: '4px', 
              padding: '20px', width: '260px', boxShadow: '0 10px 25px rgba(0,0,0,0.8)',
              animation: 'scaleIn 0.2s ease', textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.5rem', marginBottom: '10px' }}>🗑️</div>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#f8fafc' }}>Remove from history?</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.85rem', marginBottom: '20px', lineHeight: '1.4' }}>
              Remove <strong style={{color: '#fff'}}>@{longPressTarget.username}</strong> from your recent searches.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                onClick={() => setLongPressTarget(null)}
                style={{ flex: 1, padding: '10px', background: '#27272a', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '0.9rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button 
                onClick={() => removeSearchHistoryItem(longPressTarget._id)}
                style={{ flex: 1, padding: '10px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '0.9rem', cursor: 'pointer', fontWeight: 'bold' }}
              >
                Remove
              </button>
            </div>
          </div>
          <style>{`
            @keyframes scaleIn {
              from { transform: scale(0.9); opacity: 0; }
              to { transform: scale(1); opacity: 1; }
            }
          `}</style>
        </div>
      )}

      {/* Long Press Context Menu for Notifications */}
      {longPressNotificationTarget && (
        <div 
          onClick={() => setLongPressNotificationTarget(null)} 
          style={{ 
            position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', 
            backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 10000, 
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            animation: 'fadeIn 0.2s ease' 
          }}
        >
          <div 
            onClick={e => e.stopPropagation()} 
            style={{ 
              background: '#18181b', border: '1px solid #27272a', borderRadius: '4px', 
              padding: '20px', width: '260px', boxShadow: '0 10px 25px rgba(0,0,0,0.8)',
              animation: 'scaleIn 0.2s ease', textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.5rem', marginBottom: '10px' }}>🗑️</div>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#f8fafc' }}>Remove notification?</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.85rem', marginBottom: '20px', lineHeight: '1.4' }}>
              Delete this notification from your inbox.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                onClick={() => setLongPressNotificationTarget(null)}
                style={{ flex: 1, padding: '10px', background: '#27272a', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '0.9rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button 
                onClick={() => removeNotification(longPressNotificationTarget._id)}
                style={{ flex: 1, padding: '10px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '0.9rem', cursor: 'pointer', fontWeight: 'bold' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast.show && (
        <div style={{
          position: 'fixed',
          top: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 99999,
          background: toast.type === 'coin' ? 'linear-gradient(145deg, #1e1e1e, #111)' : toast.type === 'error' ? '#ef4444' : '#10b981',
          border: toast.type === 'coin' ? '1px solid #333' : 'none',
          color: '#fff',
          padding: '12px 24px',
          borderRadius: '30px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          animation: 'slideDownFadeOut 3s forwards'
        }}>
          {toast.type === 'coin' && <span style={{ fontSize: '1.2rem', animation: 'bounce 0.5s ease' }}>🪙 <strong style={{ color: '#ffb700', marginLeft: '5px' }}>-5 Coins</strong></span>}
          {toast.type === 'error' && <span style={{ fontSize: '1.2rem' }}>⚠️</span>}
          <span style={{ fontSize: '0.95rem', fontWeight: '500' }}>{toast.message}</span>
          
          <style>{`
            @keyframes slideDownFadeOut {
              0% { top: -50px; opacity: 0; }
              10% { top: 20px; opacity: 1; }
              80% { top: 20px; opacity: 1; }
              100% { top: -50px; opacity: 0; }
            }
          `}</style>
        </div>
      )}

      {/* Rich Message Incoming Toast */}
      {msgToast.show && msgToast.sender && (
        <div
          style={{
            position: 'fixed',
            top: 'max(12px, calc(env(safe-area-inset-top, 0px) + 10px))',
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            padding: '0 14px',
            zIndex: 2147483647,
            pointerEvents: 'none',
          }}
        >
          <div style={{ pointerEvents: 'auto', width: '100%', maxWidth: '340px' }}>
            <SwipeableTopToast
              key={String(msgToast.messageId || msgToast.sender?._id || 'msg-toast')}
              toastKey={`${msgToast.messageId || ''}:${msgToast.messageText || ''}`}
              duration={4500}
              onDismiss={() => setMsgToast(prev => ({ ...prev, show: false }))}
              onOpen={() => {
                if (msgToast.senderId) {
                  startChatWithUser({ _id: msgToast.senderId, username: msgToast.sender.username, avatarUrl: msgToast.sender.avatarUrl });
                }
                setMsgToast(prev => ({ ...prev, show: false }));
              }}
            >
              <div
                style={{
                  background: 'rgba(24, 26, 31, 0.96)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  backdropFilter: 'blur(14px)',
                  WebkitBackdropFilter: 'blur(14px)',
                  color: '#fff',
                  padding: '10px 12px',
                  borderRadius: '14px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  minWidth: '240px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ width: '38px', height: '38px', borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: '#2a2d33', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.95rem', fontWeight: 600, color: '#aab0b8' }}>
            {msgToast.sender.avatarUrl
              ? <img src={msgToast.sender.avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : msgToast.sender.username?.charAt(0)?.toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#ffffff', marginBottom: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>@{msgToast.sender.username}</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 400, color: 'rgba(255,255,255,0.55)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.3 }}>{msgToast.messageText}</div>
          </div>
                <ChevronRight size={16} color="rgba(255,255,255,0.25)" style={{ flexShrink: 0 }} />
              </div>
            </SwipeableTopToast>
          </div>
        </div>
      )}

      
      {/* Avatar Library Modal */}
      {showAvatarLibrary && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(0,0,0,0.85)', zIndex: 13000, display: 'flex', flexDirection: 'column',
          backdropFilter: 'blur(10px)'
        }}>
          <div style={{ padding: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <h2 style={{ margin: 0, color: '#fff', fontSize: '1.2rem' }}>Choose 3D Avatar</h2>
            <button onClick={() => setShowAvatarLibrary(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
              <X size={28} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '15px' }}>
              {Array.from({ length: user?.gender === 'female' ? 6 : 10 }, (_, i) => i + 1).map((num) => (
                <div 
                  key={num} 
                  onClick={() => {
                    if (isProcessingLibraryAvatar) return;
                    setIsProcessingLibraryAvatar(true);
                    try {
                      const img = document.getElementById(`avatar-img-${num}`);
                      if (!img) throw new Error('Image not found in DOM');
                      
                      const canvas = document.createElement('canvas');
                      canvas.width = img.naturalWidth || 1024;
                      canvas.height = img.naturalHeight || 1024;
                      const ctx = canvas.getContext('2d');
                      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                      
                      canvas.toBlob((blob) => {
                        const file = new File([blob], `avatar_${num}.png`, { type: 'image/png' });
                        const simulatedEvent = { target: { files: [file] } };
                        setShowAvatarLibrary(false);
                        closeStoryCamera();
                        handleAvatarSelect(simulatedEvent);
                        setIsProcessingLibraryAvatar(false);
                      }, 'image/png');
                    } catch (error) {
                      console.error('Error loading library avatar:', error);
                      alert('Could not load this avatar yet.');
                      setIsProcessingLibraryAvatar(false);
                    }
                  }}
                  style={{ 
                    aspectRatio: '1', borderRadius: '4px', overflow: 'hidden', cursor: 'pointer',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.3)', border: '2px solid transparent',
                    transition: 'transform 0.2s, border-color 0.2s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.borderColor = '#10B981'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.borderColor = 'transparent'; }}
                >
                  <img id={`avatar-img-${num}`} crossOrigin="anonymous" src={`/avatars/${user?.gender === 'female' ? 'female' : 'male'}/${num}.png`} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.target.onerror = null; e.target.src = AVATAR_PLACEHOLDER; }} />
                </div>
              ))}
            </div>
            {isProcessingLibraryAvatar && (
              <div style={{ textAlign: 'center', color: '#10B981', marginTop: '20px' }}>Processing...</div>
            )}
          </div>
        </div>
      )}

{/* Custom Story Camera Modal */}
      {storyCameraOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: '#000', zIndex: 12000, display: 'flex', flexDirection: 'column'
        }}>
          
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px', position: 'absolute', top: 0, width: '100%', zIndex: 10 }}>
            {cameraMode === 'avatar' ? (
              <button onClick={() => setShowAvatarLibrary(true)} style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', borderRadius: '20px', padding: '8px 15px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', backdropFilter: 'blur(5px)' }}>
                <UserIcon size={18} />
                <span style={{ fontSize: '0.9rem', fontWeight: '500' }}>3D Avatars</span>
              </button>
            ) : <div />}
            <div style={{ display: 'flex', gap: '15px' }}>
              {cameraMode !== 'avatar' && (
                <button onClick={() => setShowShayariStudio(true)} style={{ background: 'rgba(0,0,0,0.5)', border: 'none', color: '#fff', borderRadius: '50%', padding: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                  <PenTool size={24} />
                </button>
              )}
              {storyCapturedImage && (
                <a href={storyCapturedImage} download="twelo_capture.jpg" style={{ background: 'rgba(0,0,0,0.5)', border: 'none', color: '#fff', borderRadius: '50%', padding: '8px', cursor: 'pointer', display: 'flex' }}>
                  <Download size={24} />
                </a>
              )}
              <button onClick={closeStoryCamera} style={{ background: 'rgba(0,0,0,0.5)', border: 'none', color: '#fff', borderRadius: '50%', padding: '8px', cursor: 'pointer', display: 'flex' }}>
                <X size={24} />
              </button>
            </div>
          </div>


          {/* Main View Area */}
          <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <video 
              ref={storyLiveCameraRef} 
              autoPlay 
              playsInline 
              muted 
              style={{ 
                width: '100%', 
                height: '100%', 
                objectFit: 'cover',
                transform: storyCameraFacingMode === 'user' ? 'rotateY(180deg)' : 'none',
                WebkitTransform: storyCameraFacingMode === 'user' ? 'rotateY(180deg)' : 'none'
              }} 
            />
            {storyCapturedImage && (
              <img src={storyCapturedImage} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000', zIndex: 5 }} alt="Captured" />
            )}
          </div>

          {/* Footer Controls */}
          <div style={{ height: '120px', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 30px' }}>
            {storyCapturedImage ? (
              <>
                <button onClick={() => setStoryCapturedImage(null)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '1.2rem', cursor: 'pointer' }}>
                  Cancel
                </button>
                <button onClick={confirmStoryPhoto} style={{ background: '#10B981', color: '#fff', border: 'none', borderRadius: '30px', padding: '12px 30px', fontSize: '1.2rem', fontWeight: 'bold', cursor: 'pointer' }}>
                  Okay
                </button>
              </>
            ) : (
              <>
                <button onClick={(e) => {
    e.preventDefault();
    e.stopPropagation();
    const targetInput = cameraMode === 'avatar'
      ? avatarFileInputRef.current
      : (storyFileInputRef.current || avatarFileInputRef.current);
    if (targetInput) targetInput.click();
  }} style={{ background: 'transparent', border: 'none', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', cursor: 'pointer', width: '60px' }}>
                  <div style={{ border: '2px solid #fff', borderRadius: '8px', width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <PlusCircle size={20} />
                  </div>
                  <span style={{ fontSize: '0.8rem' }}>Gallery</span>
                </button>
                <button onClick={captureStoryPhoto} style={{ width: '70px', height: '70px', borderRadius: '50%', border: '4px solid #fff', background: 'transparent', padding: '3px', cursor: 'pointer' }}>
                  <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: '#fff' }}></div>
                </button>
                <button onClick={switchStoryCamera} style={{ background: 'transparent', border: 'none', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', cursor: 'pointer', width: '60px' }}>
                  <div style={{ background: 'rgba(255,255,255,0.2)', borderRadius: '50%', width: '45px', height: '45px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <SwitchCamera size={24} />
                  </div>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Shayari Studio Modal */}
      {showShayariStudio && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', zIndex: 13000, background: '#0f1117' }}>
          <ShayariStudio 
            onClose={() => setShowShayariStudio(false)}
            onComplete={(imageData, hasCustomBg) => {
              const arr = imageData.split(',');
              const mime = arr[0].match(/:(.*?);/)[1];
              const bstr = atob(arr[1]);
              let n = bstr.length;
              const u8arr = new Uint8Array(n);
              while(n--) {
                  u8arr[n] = bstr.charCodeAt(n);
              }
              const file = new File([u8arr], `shayari_${Date.now()}.jpg`, {type:mime});
              
              setStoryFile(file);
              setStoryPreviewUrl(URL.createObjectURL(file));
              setStoryEditorOpen(true);
              setStoryVisibility('everyone');
              setSelectedSongUrl('');
              setIsCroppingStory(false);
              
              if (hasCustomBg) {
                setStoryPreviewSafety('checking');
                // Upload for check
                (async () => {
                  try {
                    const compressedFile = await compressImage(file);
                    const formData = new FormData();
                    formData.append('file', compressedFile);
                    const token = localStorage.getItem('token');
                    
                    const res = await fetch(`${API_URL}/api/stories/scan`, {
                      method: 'POST',
                      headers: { 'Authorization': `Bearer ${token}` },
                      body: formData
                    });
                    if (res.ok) {
                      const data = await res.json().catch(() => ({}));
                      setStoryPreviewSafety((data.isNude || data.unsafe || data.nudityDetected) ? 'unsafe' : 'safe');
                    } else {
                      setStoryPreviewSafety('error');
                    }
                  } catch (e) {
                    console.error('Scan error:', e);
                    setStoryPreviewSafety('error');
                  }
                })();
              } else {
                setStoryPreviewSafety('safe');
              }
              
              setShowShayariStudio(false);
              setStoryCameraOpen(false);
            }}
          />
        </div>
      )}

      {/* Story Editor Overlay */}
      
      {avatarCropperOpen && (
        <div className="modal-overlay" style={{ zIndex: 13000 }}>
          <div className="story-camera-container" style={{ background: '#111', padding: '20px', borderRadius: '4px', maxWidth: '400px', width: '90%' }}>
            <h3 style={{ color: '#fff', marginBottom: '15px' }}>Crop Avatar</h3>
            <ReactCrop
              crop={avatarCrop}
              onChange={(_, percentCrop) => setAvatarCrop(percentCrop)}
              onComplete={(c) => setAvatarCompletedCrop(c)}
              aspect={1}
              circularCrop
            >
              <img
                ref={avatarImgRef}
                src={avatarImageSrc}
                alt="Crop preview"
                style={{ maxHeight: '60vh', width: 'auto' }}
              />
            </ReactCrop>
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
              <button 
                className="chat-now-btn" 
                style={{ flex: 1, background: 'var(--insta-gradient)' }}
                onClick={() => { setAvatarCropperOpen(false); setAvatarImageSrc(null); }}
              >
                Cancel
              </button>
              <button 
                className="chat-now-btn" 
                style={{ flex: 1, background: 'var(--brand-blue)' }}
                onClick={handleAvatarUpload}
                disabled={isUploadingAvatar}
              >
                {isUploadingAvatar ? 'Saving...' : 'Save Avatar'}
              </button>
            </div>
          </div>
        </div>
      )}

{storyEditorOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: '#000', zIndex: 11000, display: 'flex', flexDirection: 'column'
        }}>
          {/* Header */}
          <style>{`
            .se-header { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: max(12px, env(safe-area-inset-top)) 14px 12px; background: linear-gradient(180deg, rgba(0,0,0,0.78), rgba(0,0,0,0)); z-index: 12; }
            .se-icon-btn { width: 38px; height: 38px; border-radius: 50%; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.16); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; backdrop-filter: blur(8px); }
            .se-icon-btn:active { transform: scale(.93); }
            .se-title-wrap { position: absolute; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; pointer-events: none; }
            .se-title { font-weight: 700; font-size: .98rem; color: #fff; letter-spacing: .2px; }
            .se-subtitle { font-size: .66rem; color: rgba(255,255,255,.55); margin-top: 1px; }
            .se-song-pill { margin-left: auto; display: flex; align-items: center; gap: 7px; max-width: 165px; padding: 8px 14px; border-radius: 22px; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.16); color: #fff; font-size: .82rem; font-weight: 600; cursor: pointer; backdrop-filter: blur(8px); transition: background .18s ease, box-shadow .18s ease; }
            .se-song-pill.active { background: linear-gradient(135deg,#00c6ff,#0072ff); border-color: transparent; box-shadow: 0 4px 16px rgba(0,114,255,.45); }
            .se-song-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .se-footer { position: absolute; bottom: 0; left: 0; right: 0; padding: 26px 16px calc(14px + env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(8,8,10,0) 0%, rgba(8,8,10,0.82) 26%, rgba(8,8,10,0.97) 60%); display: flex; flex-direction: column; gap: 10px; z-index: 12; }
            .se-handle { width: 40px; height: 4px; border-radius: 4px; background: rgba(255,255,255,0.22); margin: 0 auto; }
            .se-label { color: rgba(255,255,255,.6); font-size: .74rem; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; }
            .se-seg { display: flex; gap: 6px; background: rgba(255,255,255,0.07); padding: 5px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08); }
            .se-seg-btn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px 4px; border: none; border-radius: 12px; background: transparent; color: rgba(255,255,255,.65); font-size: .8rem; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .16s ease, color .16s ease, box-shadow .16s ease; }
            .se-seg-btn.active { background: linear-gradient(135deg,#00c6ff,#0072ff); color: #fff; box-shadow: 0 4px 14px rgba(0,114,255,.4); }
            .se-friends-row { display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; border-radius: 14px; background: rgba(123,92,255,0.13); border: 1px solid rgba(123,92,255,0.5); color: #c4b5fd; font-size: .88rem; font-weight: 600; cursor: pointer; }
            .se-friends-row:active { transform: scale(.99); }
            .se-friends-side { display: flex; align-items: center; gap: 7px; }
            .se-share-btn { width: 100%; padding: 14px; border: none; border-radius: 16px; background: linear-gradient(135deg,#00c6ff,#0072ff); color: #fff; font-size: 1rem; font-weight: 700; display: flex; justify-content: center; align-items: center; gap: 10px; cursor: pointer; box-shadow: 0 6px 22px rgba(0,114,255,.45); transition: transform .15s ease, box-shadow .15s ease; }
            .se-share-btn:active:not(:disabled) { transform: scale(.98); }
            .se-share-btn:disabled { background: rgba(255,255,255,0.12); color: rgba(255,255,255,.5); box-shadow: none; cursor: not-allowed; }
            .se-expire-note { text-align: center; font-size: .72rem; color: rgba(255,255,255,.5); }
          `}</style>
          <div className="se-header">
            <button className="se-icon-btn" onClick={() => setStoryEditorOpen(false)} aria-label="Close editor"><X size={20} /></button>
            <div className="se-title-wrap">
              <span className="se-title">New Story</span>
              <span className="se-subtitle">Disappears after 24 hours</span>
            </div>
            <button className={`se-song-pill ${selectedSongUrl ? 'active' : ''}`} onClick={() => setShowMusicPicker(!showMusicPicker)}>
              <span aria-hidden="true">🎵</span>
              <span className="se-song-label">{selectedSongUrl ? (selectedStorySongData?.title || 'Song added') : 'Add music'}</span>
            </button>
          </div>

          {/* Music Picker Drawer */}
          {/* New JioSaavn Music Picker Modal */}
<StoryMusicModal
  isOpen={showMusicPicker}
  onClose={() => setShowMusicPicker(false)}
  onSelectSong={(song) => {
    // Snapshot first: trimmer-back should cancel only this new pick.
    songCancelSnapshotRef.current = { prevSong: selectedStorySongData, prevUrl: selectedSongUrl };
    setSelectedSongUrl(song.audioUrl);
    setSelectedStorySongData(song);
    // 👇 Ye 2 lines add karein
    setSongTrimSettings({ startTime: 0, durationLimit: 15 });
    setIsTrimmerActive(true);
    setShowMusicPicker(false);
  }}
/>

{/* Instagram-style fullscreen music trimmer — self-contained component */}
{isTrimmerActive && selectedStorySongData && (
  <StoryMusicTrimmer
    song={selectedStorySongData}
    settings={songTrimSettings}
    onSettingsChange={(patch) => setSongTrimSettings(prev => ({ ...prev, ...patch }))}
    onBack={handleTrimmerBack}
    onDone={handleTrimmerDone}
  />
)}

{/* Background preview player when trimmer is closed but song is selected */}
{!isTrimmerActive && selectedStorySongData && (
  <audio
    src={selectedStorySongData.audioUrl}
    autoPlay
    onLoadedMetadata={() => {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
      }
    }}
    ref={(el) => {
      previewAudioRef.current = el;
      if (el) {
        if (!el.dataset.initialized) {
          el.currentTime = songTrimSettings.startTime || 0;
          el.dataset.initialized = 'true';
        }
        el.ontimeupdate = () => {
          const start = songTrimSettings.startTime || 0;
          const dur = songTrimSettings.durationLimit || 15;
          if (el.currentTime >= start + dur || el.currentTime < start) {
            el.currentTime = start;
            el.play().catch(() => {});
          }
        };
      }
    }}
  />
)}

          {/* Media Preview Area */}
          <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, overflow: 'hidden' }}>
            {storyFile?.type?.startsWith('video/') ? (
              <video src={storyPreviewUrl} style={{ width: '100%', height: '100%', objectFit: 'contain' }} controls autoPlay loop />
            ) : isCroppingStory ? (
              <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', alignItems: 'center', paddingTop: 70 }}>
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                  <ReactCrop 
                    crop={storyCrop} 
                    onChange={c => setStoryCrop(c)} 
                    onComplete={c => setCompletedStoryCrop(c)}
                    style={{ maxHeight: '100%', maxWidth: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <img src={storyPreviewUrl} ref={storyImgRef} style={{ maxHeight: '70vh', maxWidth: '100%', objectFit: 'contain' }} alt="Story Preview" />
                  </ReactCrop>
                </div>
                <button 
                  onClick={handleConfirmCrop}
                  style={{ padding: '10px 30px', margin: '15px', background: '#10B981', color: 'white', borderRadius: '30px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>
                  Done Cropping
                </button>
              </div>
            ) : (
              <>
                <img src={storyPreviewUrl} style={{ width: '100%', height: '100%', objectFit: 'contain' }} alt="Story Preview" />
                <div style={{ 
                  position: 'absolute', top: 74, left: '50%', transform: 'translateX(-50%)', padding: '8px 16px', borderRadius: '30px', 
                  fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px',
                  background: storyPreviewSafety === 'checking' ? 'rgba(0,0,0,0.7)' : storyPreviewSafety === 'safe' ? 'rgba(16, 185, 129, 0.9)' : storyPreviewSafety === 'error' ? 'rgba(245, 158, 11, 0.9)' : 'rgba(239, 68, 68, 0.9)',
                  color: 'white', backdropFilter: 'blur(5px)', border: '1px solid rgba(255,255,255,0.2)'
                }}>
                  {storyPreviewSafety === 'checking' && '⏳ AI Scanning...'}
                  {storyPreviewSafety === 'safe' && '✅ Image Safe'}
                  {storyPreviewSafety === 'error' && '⚠️ Scan Failed (Retry)'}
                  {storyPreviewSafety === 'unsafe' && '🚫 Nudity Detected (Cannot Send)'}
                </div>
              </>
            )}
          </div>

          {/* Footer Controls */}
          {!isCroppingStory && (
            <div className="se-footer">
              <div className="se-handle" />
              <span className="se-label">Who can see this story?</span>
              <div className="se-seg" role="group" aria-label="Story visibility">
                <button type="button" className={`se-seg-btn ${(storyVisibility === 'global' || storyVisibility === 'everyone') ? 'active' : ''}`} onClick={() => setStoryVisibility('global')}><GlobeIcon size={15} /> Global</button>
                <button type="button" className={`se-seg-btn ${storyVisibility === 'followers' ? 'active' : ''}`} onClick={() => setStoryVisibility('followers')}><Users size={15} /> Followers</button>
                <button type="button" className={`se-seg-btn ${storyVisibility === 'custom' ? 'active' : ''}`} onClick={() => setStoryVisibility('custom')}><Lock size={15} /> Close Friends</button>
              </div>

              {storyVisibility === 'custom' && (
                <div className="se-friends-row" onClick={() => { setCloseFriendSearch(''); setShowCloseFriendsModal(true); }}>
                  <span className="se-friends-side"><Users size={16} /> Select friends</span>
                  <span className="se-friends-side">{selectedCloseFriends.length ? `${selectedCloseFriends.length} selected` : 'None selected'} <ChevronRight size={15} /></span>
                </div>
              )}

              <button
                className="se-share-btn"
                onClick={handleStoryUpload}
                disabled={storyUploading || storyPreviewSafety !== 'safe'}
              >
                {storyUploading ? <Loader2 className="rotating" size={20} /> : <Send size={18} />}
                {storyUploading ? 'Posting…' : storyPreviewSafety === 'checking' ? 'Scanning your photo…' : storyPreviewSafety === 'unsafe' ? 'Flagged — cannot post' : storyPreviewSafety === 'error' ? 'Scan failed — retry' : 'Share to Story'}
              </button>
              <div className="se-expire-note">⏳ Story stays live for 24 hours, then disappears</div>
            </div>
          )}
        </div>
      )}

      {/* Close Friends Modal */}
      {showCloseFriendsModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.8)', zIndex: 12000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: '500px', height: '70vh', background: '#121212', borderTopLeftRadius: '20px', borderTopRightRadius: '20px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px', borderBottom: '1px solid #333' }}>
              <h3 style={{ margin: 0, color: '#fff', fontSize: '1.1rem' }}>Close Friends</h3>
              <button onClick={() => setShowCloseFriendsModal(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={24} /></button>
            </div>
            <div style={{ padding: '12px 16px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#1e1e1e', border: '1px solid #333', borderRadius: '10px', padding: '10px 12px' }}>
                <Search size={16} color="#888" />
                <input
                  type="text"
                  placeholder="Search friends…"
                  value={closeFriendSearch}
                  onChange={(e) => setCloseFriendSearch(e.target.value)}
                  style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: '#fff', fontSize: '0.95rem' }}
                />
                {closeFriendSearch && (
                  <button onClick={() => setCloseFriendSearch('')} aria-label="Clear search" style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', display: 'flex' }}><X size={16} /></button>
                )}
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
              {filteredCloseFriendOptions.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#888', marginTop: '40px' }}>{userConnections.length === 0 ? 'No friends found to select.' : 'No friends match your search.'}</div>
              ) : (
                filteredCloseFriendOptions.map(conn => {
                  const isSelected = selectedCloseFriends.includes(conn._id);
                  return (
                    <div 
                      key={conn._id} 
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 10px', cursor: 'pointer', borderRadius: '8px', background: isSelected ? 'rgba(28, 242, 59, 0.1)' : 'transparent' }}
                      onClick={() => {
                        setSelectedCloseFriends(prev => 
                          prev.includes(conn._id) ? prev.filter(id => id !== conn._id) : [...prev, conn._id]
                        );
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '50%', overflow: 'hidden', background: 'var(--insta-gradient)' }}>
                          {conn.avatarUrl ? <img src={conn.avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>{conn.username.charAt(0).toUpperCase()}</div>}
                        </div>
                        <span style={{ color: '#fff', fontSize: '1rem' }}>{conn.username}</span>
                      </div>
                      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: isSelected ? 'none' : '2px solid #555', background: isSelected ? '#1cf23b' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {isSelected && <Check size={16} color="#000" />}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div style={{ padding: '20px', borderTop: '1px solid #333' }}>
              <button onClick={() => setShowCloseFriendsModal(false)} style={{ width: '100%', padding: '14px', background: '#1cf23b', color: '#000', border: 'none', borderRadius: '30px', fontSize: '1rem', fontWeight: '600', cursor: 'pointer' }}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

            {/* Story Viewer Overlay */}
      {storyViewerActive && viewerStories[currentStoryUserIndex] && (
        <div 
          id="story-swiper-container"
          style={{
            position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
            background: '#000', zIndex: 11000, 
            overflowY: 'auto',
            scrollSnapType: 'y mandatory',
            scrollBehavior: 'smooth',
            overscrollBehavior: 'none'
          }}
          onScroll={(e) => {
            if (!storyViewerActive) return;
            const container = e.target;
            const newIndex = Math.round(container.scrollTop / window.innerHeight);
            const viewerStories = profileStoryGroups ? profileStoryGroups : (activeTab === 'everyone-stories' ? everyoneStories : groupedStories);
            
            if (newIndex !== currentStoryUserIndex && newIndex >= 0 && newIndex < viewerStories.length) {
              setCurrentStoryUserIndex(newIndex);
              setCurrentStoryIndex(0);
              setStoryProgress(0);
            }
            
            if (activeTab === 'everyone-stories' && hasMoreEveryoneStories && !isLoadingEveryoneStories) {
              if (newIndex >= viewerStories.length - 3) {
                fetcheveryoneStories();
              }
            }
          }}
        >
          {activeTab === 'everyone-stories' ? (
             viewerStories.map((group, groupIdx) => (
                <div key={group.user._id || groupIdx} style={{ height: '100vh', width: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', position: 'relative', flexShrink: 0 }}>
                   {Math.abs(groupIdx - currentStoryUserIndex) <= 1 && (
                      <StorySlide 
                          group={group} 
                          groupIdx={groupIdx}
                          isActiveSlide={groupIdx === currentStoryUserIndex}
                          currentStoryIndex={currentStoryIndex}
                          setCurrentStoryIndex={setCurrentStoryIndex}
                          setStoryProgress={setStoryProgress}
                          storyProgress={storyProgress}
                          storyPaused={storyPaused}
                          setStoryPaused={setStoryPaused}
                          storyPausedRef={storyPausedRef}
                          storyVideoRef={storyVideoRef}
                          storyAudioRef={storyAudioRef}
                          user={user}
                          activeTab={activeTab}
                          fetchStories={fetchStories}
                          API_URL={API_URL}
                          token={token}
                          handleStoryLike={handleStoryLike}
                          setShowShareModal={setShowShareModal}
                          showShareModal={showShareModal}
                          setShowStoryViewsModal={setShowStoryViewsModal}
                          showStoryViewsModal={showStoryViewsModal}
                          viewerStoriesLength={viewerStories.length}
                          viewPublicProfile={viewPublicProfile}
                          setActiveTab={setActiveTab}
                          setShowCommentsModal={setShowCommentsModal}
                          handleNextUser={handleNextUser}
                          handlePrevUser={handlePrevUser}
                       setAvatarLightbox={setAvatarLightbox} />
                   )}
                </div>
             ))
          ) : (
             <div style={{ height: '100vh', width: '100%' }}>
                <StorySlide 
                   group={viewerStories[currentStoryUserIndex]}
                   groupIdx={currentStoryUserIndex}
                   isActiveSlide={true}
                   currentStoryIndex={currentStoryIndex}
                   setCurrentStoryIndex={setCurrentStoryIndex}
                   setStoryProgress={setStoryProgress}
                   storyProgress={storyProgress}
                   storyPaused={storyPaused}
                   setStoryPaused={setStoryPaused}
                   storyPausedRef={storyPausedRef}
                   storyVideoRef={storyVideoRef}
                   storyAudioRef={storyAudioRef}
                   user={user}
                   activeTab={activeTab}
                   fetchStories={fetchStories}
                   API_URL={API_URL}
                   token={token}
                   handleStoryLike={handleStoryLike}
                   setShowShareModal={setShowShareModal}
                   showShareModal={showShareModal}
                   setShowStoryViewsModal={setShowStoryViewsModal}
                   showStoryViewsModal={showStoryViewsModal}
                   viewerStoriesLength={viewerStories.length}
                   viewPublicProfile={viewPublicProfile}
                           setShowCommentsModal={setShowCommentsModal}
                           handleNextUser={handleNextUser}
                           handlePrevUser={handlePrevUser}
                       setAvatarLightbox={setAvatarLightbox} />
             </div>
          )}
        </div>
      )}
{/* Story Views Modal */}
      {showStoryViewsModal && storyViewerActive && viewerStories[currentStoryUserIndex] && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.8)', zIndex: 12000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: '500px', height: '60vh', background: '#121212', borderTopLeftRadius: '20px', borderTopRightRadius: '20px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px', borderBottom: '1px solid #333' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Eye size={20} color="#fff" />
                <span style={{ color: '#fff', fontSize: '1rem', fontWeight: 'bold' }}>{viewerStories[currentStoryUserIndex].stories[currentStoryIndex].viewedBy?.length || 0} Views</span>
              </div>
              <button onClick={() => window.history.back()} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={24} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
              {(viewerStories[currentStoryUserIndex].stories[currentStoryIndex].viewedBy?.length || 0) === 0 ? (
                <div style={{ textAlign: 'center', color: '#888', marginTop: '40px' }}>No views yet.</div>
              ) : (
                viewerStories[currentStoryUserIndex].stories[currentStoryIndex].viewedBy.map(viewer => {
                  const hasLiked = viewerStories[currentStoryUserIndex].stories[currentStoryIndex].likedBy?.some(u => (u._id || u) === (viewer._id || viewer));
                  return (
                    <div key={viewer._id || viewer} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 10px', borderBottom: '1px solid #222' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div className="user-avatar-small" style={{ width: '40px', height: '40px', background: 'var(--insta-gradient)', borderRadius: '50%', overflow: 'hidden' }}>
                          {viewer.avatarUrl ? <img src={viewer.avatarUrl} alt="avatar" style={{width: '100%', height: '100%', objectFit: 'cover'}} /> : <div style={{width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff'}}>{(viewer.username || '?').charAt(0).toUpperCase()}</div>}
                        </div>
                        <span style={{ color: '#fff', fontSize: '1rem' }}>{viewer.username || 'Unknown'}</span>
                      </div>
                      {hasLiked && <Heart size={20} fill="#ff2a2a" color="#ff2a2a" />}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Nudity Warning Modal */}
      {showNudityWarning && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999999
        }}>
          <div style={{
            background: 'linear-gradient(145deg, #1e1e1e, #111)', border: '1px solid #ef4444', borderRadius: '24px',
            padding: '40px', maxWidth: '400px', width: '90%', textAlign: 'center',
            boxShadow: '0 20px 50px rgba(239, 68, 68, 0.25)',
            animation: 'popIn 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
          }}>
            <div style={{ fontSize: '64px', marginBottom: '15px' }}>⚠️</div>
            <h2 style={{ color: '#ef4444', fontSize: '24px', fontWeight: '800', marginBottom: '15px', textTransform: 'uppercase', letterSpacing: '1px' }}>Action Blocked</h2>
            <p style={{ color: '#cbd5e1', fontSize: '15px', lineHeight: '1.6', marginBottom: '30px' }}>
              Nudity or explicit content is strictly prohibited on Twelo. Continued violations will result in permanent account termination.
            </p>
            <button 
              onClick={() => setShowNudityWarning(false)}
              style={{
                background: 'linear-gradient(135deg, #ef4444, #b91c1c)', color: 'white',
                border: 'none', padding: '14px 32px', borderRadius: '30px', fontSize: '16px',
                fontWeight: 'bold', cursor: 'pointer', boxShadow: '0 5px 15px rgba(239, 68, 68, 0.4)',
                transition: 'transform 0.2s'
              }}
              onMouseOver={(e) => e.target.style.transform = 'scale(1.05)'}
              onMouseOut={(e) => e.target.style.transform = 'scale(1)'}
            >
              I Understand
            </button>
          </div>
        </div>
      )}
      {/* In-app Confirm Dialog (replaces native window.confirm) */}
      {confirmDialog && (
        <div
          onClick={() => setConfirmDialog(null)}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10010, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '360px', background: 'var(--panel-bg, #1a1a1a)', border: '1px solid var(--border-color, #333)', borderRadius: '18px', padding: '22px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}
          >
            <h3 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary, #fff)' }}>
              {confirmDialog.title}
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--text-secondary, #a8a8a8)' }}>
              {confirmDialog.message}
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', background: 'transparent', border: '1px solid var(--border-color, #333)', color: 'var(--text-primary, #fff)', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={runConfirmAction}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer', background: confirmDialog.danger ? 'var(--brand-red, #ff3040)' : 'var(--brand-blue, #0095f6)' }}
              >
                {confirmDialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Blocked Users list page */}
      {showBlockedModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10005, background: 'var(--bg-color, #000)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--border-color, #262626)', background: 'var(--panel-bg, #000)', flexShrink: 0 }}>
            <button onClick={closeBlockedUsers} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary, #fff)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '8px' }}><ArrowLeft size={24} /></button>
            <h2 style={{ marginLeft: '16px', fontSize: '1.2rem', margin: 0, color: 'var(--text-primary, #fff)' }}>Blocked Users</h2>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {isFetchingBlockedList ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary, #a8a8a8)' }}>Loading…</div>
            ) : blockedUsersList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '70px 20px', color: 'var(--text-secondary, #a8a8a8)' }}>
                <Ban size={44} style={{ opacity: 0.4, marginBottom: '12px' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>You haven't blocked anyone</p>
              </div>
            ) : (
              blockedUsersList.map(u => {
                const isPending = pendingUnblockIds.has(String(u._id));
                return (
                  <div key={u._id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderBottom: '1px solid var(--border-color, #1c1c1c)', opacity: isPending ? 0.5 : 1 }}>
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl.startsWith('http') ? u.avatarUrl : `${API_URL}${u.avatarUrl}`} alt={u.username} style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'var(--insta-gradient)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.2rem', color: '#fff', flexShrink: 0 }}>{(u.username || '?').charAt(0).toUpperCase()}</div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary, #fff)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name || u.username}</span>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #a8a8a8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>@{u.username}</span>
                    </div>
                    <button
                      onClick={() => { if (!isPending) askConfirm({ title: `Unblock @${u.username}?`, message: 'They will be able to message you and see your chats again.', confirmText: 'Unblock', danger: false, action: () => handleUnblockFromList(u._id) }); }}
                      disabled={isPending}
                      style={{ background: isPending ? 'transparent' : 'var(--brand-blue, #0095f6)', color: isPending ? 'var(--text-secondary, #a8a8a8)' : '#fff', border: isPending ? '1px solid var(--border-color, #333)' : 'none', borderRadius: '20px', padding: '8px 16px', fontWeight: 700, fontSize: '0.85rem', cursor: isPending ? 'default' : 'pointer', flexShrink: 0 }}
                    >
                      {isPending ? 'Unblocked' : 'Unblock'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Themes Grid Modal */}
      {showThemesModal && !themePreview && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10003, background: '#111', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #333', background: '#000' }}>
            <button onClick={() => window.history.back()} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={24} /></button>
            <h2 style={{ marginLeft: '20px', fontSize: '1.2rem', margin: '0' }}>Chat Themes</h2>
          </div>
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '15px', alignContent: 'start' }}>
            {CHAT_THEMES.map(theme => (
              <div 
                key={theme.id}
                onClick={() => {
                  setThemePreview(theme); window.history.pushState({ modal: 'themePreview' }, '');
                }}
                style={{
                  aspectRatio: '1/1.5',
                  borderRadius: '12px',
                  background: theme.preview,
                  border: user?.chatThemes?.[activeChatUser?._id] === theme.id || (!user?.chatThemes?.[activeChatUser?._id] && theme.id === 'default') ? '3px solid #2bd856' : '1px solid #333',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  padding: '10px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 10px rgba(0,0,0,0.5)',
                  position: 'relative'
                }}
              >
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#fff', textAlign: 'center', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
                  {theme.name}
                </span>
                {(user?.chatThemes?.[activeChatUser?._id] === theme.id || (!user?.chatThemes?.[activeChatUser?._id] && theme.id === 'default')) && (
                  <div style={{ position: 'absolute', top: '8px', right: '8px', background: '#2bd856', borderRadius: '50%', padding: '2px' }}>
                    <Check size={14} color="#000" strokeWidth={3} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Theme Preview Modal */}
      {themePreview && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10004, background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: '85%', height: '80%', background: themePreview.bg, borderRadius: '24px', position: 'relative', overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,0.5)', border: '1px solid #333', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px', background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(10px)', textAlign: 'center', color: '#fff', fontWeight: 'bold' }}>
              {themePreview.name} Preview
            </div>
            <div style={{ flex: 1, padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px', justifyContent: 'center' }}>
              <div style={{ background: 'var(--chat-received-bg, #262626)', padding: '12px 16px', borderRadius: '18px 18px 18px 4px', maxWidth: '80%', color: 'var(--chat-received-text, #f5f5f5)', alignSelf: 'flex-start', border: '1px solid var(--chat-received-border, rgba(255,255,255,0.06))' }}>
                Hey, how are you?
              </div>
              <div style={{ background: 'var(--chat-sent-bg, linear-gradient(135deg, #00c6ff, #0072ff))', padding: '12px 16px', borderRadius: '18px 18px 4px 18px', maxWidth: '80%', color: '#fff', alignSelf: 'flex-end' }}>
                I'm good! This new theme looks amazing! ✨
              </div>
            </div>
            <div style={{ padding: '20px', display: 'flex', gap: '10px', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)' }}>
              <button 
                onClick={() => window.history.back()}
                style={{ flex: 1, padding: '14px', borderRadius: '12px', background: 'var(--insta-gradient)', color: '#fff', border: 'none', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  if (socket && activeChatUser) {
                    socket.emit('change_chat_theme', { targetUserId: activeChatUser._id, themeId: themePreview.id, senderId: user.id || user._id });
                    const optimisticSysMsg = {
                      _id: 'sys_' + Date.now(),
                      sender: user.id || user._id,
                      receiver: activeChatUser._id,
                      message: 'You changed the theme to ' + (themePreview.name || 'a new theme') + '.',
                      messageType: 'system',
                      createdAt: new Date().toISOString()
                    };
                    setMessages(prev => [...prev, optimisticSysMsg]);
                  }
                  window.history.back(); setTimeout(() => window.history.back(), 50);
                }}
                style={{ flex: 1, padding: '14px', borderRadius: '12px', background: 'var(--brand-blue)', color: '#fff', border: 'none', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer' }}
              >
                Set Theme
              </button>
            </div>
          </div>
        </div>
      )}
      {avatarLightbox && (
        <div
          onClick={() => setAvatarLightbox(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2147483647,
            background: 'rgba(0, 0, 0, 0.9)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '18px',
            padding: '24px'
          }}
        >
          <button
            type="button"
            onClick={() => setAvatarLightbox(null)}
            aria-label="Close profile photo"
            style={{
              position: 'fixed',
              top: '20px',
              right: '20px',
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.12)',
              color: '#fff',
              fontSize: '22px',
              cursor: 'pointer'
            }}
          >
            ×
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(76vw, 320px)',
              height: 'min(76vw, 320px)',
              borderRadius: '50%',
              overflow: 'hidden',
              border: '3px solid rgba(255,255,255,0.24)',
              boxShadow: '0 24px 64px rgba(0,0,0,0.75)',
              background: '#111'
            }}
          >
            {avatarLightbox.url ? (
              <img
                src={avatarLightbox.url}
                alt={avatarLightbox.username}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#fff', fontSize: '52px', fontWeight: 700 }}>
                {(avatarLightbox.username || 'U')[0].toUpperCase()}
              </div>
            )}
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ color: '#fff', fontWeight: 600, fontSize: '1.05rem' }}>
            @{avatarLightbox.username}
          </div>
        </div>
      )}

          {activeTab === 'roomsHub' && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: inRoomChat ? 0 : 64, zIndex: inRoomChat ? 1005 : 55, overflowY: 'auto' }}>
          <RoomsHub
            currentUser={user}
            socket={socket}
            onBackHome={() => { setInRoomChat(false); setActiveTab('home'); }}
            onActiveRoomChange={(isOpen) => setInRoomChat(Boolean(isOpen))}
            onJoinRoom={(room) => { if (socket?.connected && room?.id) socket.emit('join_custom_room', { roomId: room.id, room }); }}
          />
        </div>
      )}
    </div>
  );
}











