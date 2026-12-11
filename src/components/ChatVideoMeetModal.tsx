import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Share2,
  FileText,
  MessageSquare,
  Users,
  Send,
  Maximize2,
  Minimize2,
  CheckCircle2,
  Circle,
  Clock,
  ShieldCheck,
  Monitor,
  X,
  Volume2,
  VolumeX,
  Radio,
  Hand,
  Settings,
  MoreVertical,
  ChevronDown,
  UserX,
  Edit3,
  Trash2,
  Search,
  Download,
  Table,
  BookOpen,
  Copy,
  Eye,
  Minus,
  AlertTriangle,
  RefreshCw,
  Wifi,
  WifiOff,
  Lock,
  ArrowUpRight
} from "lucide-react";
import { OrgMember, Document, LiveMeetHistoryRecord, HostedMeetInfo } from "../types";
import { useAuthStore } from "../store/authStore";
import { useToast } from "./Toast";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { MockDB } from "../lib/mockData";
import { APP_CONFIG } from "../config";
import { useTranslation } from "react-i18next";
import { canAccessFeature } from "../lib/subscriptionMatrix";

export function getCanonicalMeetRoomId(meet?: HostedMeetInfo | null, fallbackOrgId?: string): string {
  if (meet?.meetingCode) {
    return `meet_${meet.meetingCode.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  }
  if (meet?.meetingId) {
    return `meet_${meet.meetingId.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  }
  return meet?.orgId || fallbackOrgId || "default";
}

export function isMeetHostOrAdmin(
  role?: string | null,
  userId?: string | null,
  meet?: HostedMeetInfo | null,
  orgOwnerId?: string | null,
  isSuperadmin?: boolean,
  isGuest?: boolean
): boolean {
  if (isGuest || !userId || String(userId).startsWith("guest-")) return false;
  if (isSuperadmin) return true;
  if (meet?.hostId && meet.hostId !== "host" && meet.hostId === userId) return true;
  if (orgOwnerId && orgOwnerId === userId) return true;
  const r = (role || "").toLowerCase();
  return (
    r === "org_admin" ||
    r === "admin" ||
    r === "owner" ||
    r === "lead" ||
    r === "superadmin" ||
    r === "president"
  );
}

interface ChatVideoMeetModalProps {
  open: boolean;
  onClose: () => void;
  channelName: string;
  meetingTitle?: string;
  activeOrg: any;
  activeMember?: OrgMember;
  members: OrgMember[];
  documents: Document[];
  onMeetingEnded?: (record: LiveMeetHistoryRecord) => void;
  hostedMeetInfo?: HostedMeetInfo | null;
  onHostedMeetEnded?: () => void;
  guestUser?: { id: string; full_name: string; role: string } | null;
  displayName?: string;
  initialMic?: boolean;
  initialVideo?: boolean;
  initialScreenShare?: boolean;
  initialScreenStream?: MediaStream | null;
  initialLocalStream?: MediaStream | null;
}

interface MeetMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
  isDocComment?: boolean;
}

interface DocComment {
  id: string;
  author: string;
  text: string;
  time: string;
  pageOrSection?: string;
}

interface AgendaPoint {
  id: string;
  title: string;
  assignee: string;
  status: "open" | "completed";
  author: string;
  time: string;
}

interface PeerParticipant {
  peerId: string;
  userId: string;
  name: string;
  role: string;
  isMe: boolean;
  mic: boolean;
  video: boolean;
  speaking: boolean;
  handRaised: boolean;
  deafened?: boolean;
  stream?: MediaStream;
}

// Build baseline WebRTC ICE Servers Configuration (Multi-region STUN + Configured/TLS-443 TURN)
export function getBaseIceConfiguration(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:global.stun.twilio.com:3478" }
  ];

  const configuredTurnUrls = (APP_CONFIG.webrtc?.turnUrls || "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  if (configuredTurnUrls.length > 0 && APP_CONFIG.webrtc?.turnUsername && APP_CONFIG.webrtc?.turnCredential) {
    iceServers.push({
      urls: configuredTurnUrls,
      username: APP_CONFIG.webrtc.turnUsername,
      credential: APP_CONFIG.webrtc.turnCredential
    });
  } else {
    iceServers.push({
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:80?transport=tcp",
        "turn:openrelay.metered.ca:443",
        "turn:openrelay.metered.ca:443?transport=tcp",
        "turns:openrelay.metered.ca:443?transport=tcp"
      ],
      username: "openrelayproject",
      credential: "openrelayproject"
    });
  }

  return {
    iceServers,
    iceCandidatePoolSize: 10,
    iceTransportPolicy: "all"
  };
}

const ICE_SERVERS: RTCConfiguration = getBaseIceConfiguration();

// Built-in synthetic audio cues
const playMeetingChime = (type: "join" | "mute" | "unmute" | "leave" | "hand") => {
  try {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) return;
    const ctx = new AudioCtxClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "join") {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === "mute") {
      osc.frequency.setValueAtTime(540, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === "unmute") {
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(560, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === "leave") {
      osc.frequency.setValueAtTime(580, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === "hand") {
      osc.frequency.setValueAtTime(659, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch (e) {
    // Non-critical audio
  }
};

// Memoized remote video player that only assigns srcObject when the MediaStream instance changes
// Prevents flashing/blinking caused by parent 1s timer & audio-meter re-renders
const RemoteStreamVideo = React.memo<{
  stream: MediaStream;
  className?: string;
}>(({ stream, className }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    const p = el.play();
    if (p && typeof (p as any).catch === "function") {
      (p as any).catch(() => {});
    }
  }, [stream]);

  return <video ref={videoRef} autoPlay playsInline className={className} />;
});

// Memoized remote audio player that never re-attaches srcObject on parent re-renders
const RemoteStreamAudio = React.memo<{
  stream: MediaStream;
  onAudioBlocked?: (blocked: boolean) => void;
}>(({ stream, onAudioBlocked }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    const p = el.play();
    if (p && typeof (p as any).catch === "function") {
      (p as any)
        .then(() => onAudioBlocked?.(false))
        .catch(() => onAudioBlocked?.(true));
    }
  }, [stream, onAudioBlocked]);

  return <audio ref={audioRef} autoPlay playsInline />;
});

export const ChatVideoMeetModal: React.FC<ChatVideoMeetModalProps> = ({
  open,
  onClose,
  channelName,
  meetingTitle,
  activeOrg,
  activeMember,
  members,
  documents,
  onMeetingEnded,
  hostedMeetInfo,
  onHostedMeetEnded,
  guestUser,
  displayName,
  initialMic,
  initialVideo,
  initialScreenShare,
  initialScreenStream,
  initialLocalStream
}) => {
  const { user } = useAuthStore();
  const { addToast } = useToast();
  const { t, i18n } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const [confirmRemovePeer, setConfirmRemovePeer] = useState<{ peerId: string; name: string } | null>(null);
  const videoAccess = canAccessFeature(activeOrg, "video_call");

  const resolvedDisplayName = useMemo(() => {
    const candidate = displayName?.trim() || guestUser?.full_name?.trim() || user?.full_name?.trim();
    return candidate || t("chat_meet.participant", { defaultValue: "Participant" });
  }, [displayName, guestUser?.full_name, user?.full_name, t]);

  const effectiveUser = useMemo(() => {
    if (user && !guestUser) {
      return {
        ...user,
        full_name: resolvedDisplayName
      };
    }
    if (guestUser) {
      return {
        id: guestUser.id,
        full_name: resolvedDisplayName,
        email: `${guestUser.id}@guest.local`,
        role: "Guest"
      } as any;
    }
    return {
      id: `guest-${resolvedDisplayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "peer"}`,
      full_name: resolvedDisplayName,
      email: "guest@guest.local",
      role: "Guest"
    } as any;
  }, [user, guestUser, resolvedDisplayName]);

  const isSameOrgAuthenticatedMember = useMemo(() => {
    if (!user || guestUser || !activeMember) return false;
    if (activeOrg?.id && activeMember.org_id && activeMember.org_id !== activeOrg.id) return false;
    return true;
  }, [user, guestUser, activeMember, activeOrg?.id]);

  const [meetingName, setMeetingName] = useState<string>(
    hostedMeetInfo?.meetingTitle || meetingTitle || t("chat_meet.channel_live_meeting", { defaultValue: `${channelName} Live Meeting`, channel: channelName })
  );
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  useEffect(() => {
    if (hostedMeetInfo?.meetingTitle) {
      setMeetingName(hostedMeetInfo.meetingTitle);
    } else if (meetingTitle) {
      setMeetingName(meetingTitle);
    } else if (channelName) {
      setMeetingName(tRef.current("chat_meet.channel_live_meeting", { defaultValue: `${channelName} Live Meeting`, channel: channelName }));
    }
  }, [hostedMeetInfo?.meetingTitle, meetingTitle, channelName]);

  // Instance-unique peer ID created once per modal mount ensuring multiple devices/tabs never collide
  const myPeerIdRef = useRef<string>("");
  if (!myPeerIdRef.current) {
    const userTag = effectiveUser?.id ? String(effectiveUser.id).substring(0, 8) : "peer";
    myPeerIdRef.current = `${userTag}_${Math.random().toString(36).substring(2, 9)}`;
  }
  const myPeerId = myPeerIdRef.current;

  const isAdmin = useMemo(() => {
    if (!user || guestUser) return false;
    if (user.is_superadmin) return true;
    if (!isSameOrgAuthenticatedMember) return false;
    return isMeetHostOrAdmin(
      activeMember?.role,
      user.id,
      hostedMeetInfo,
      activeOrg?.owner_id,
      user.is_superadmin,
      false
    );
  }, [user, guestUser, isSameOrgAuthenticatedMember, activeMember?.role, hostedMeetInfo, activeOrg?.owner_id]);

  const isLeavingRef = useRef(false);

  useEffect(() => {
    if (open) {
      isLeavingRef.current = false;
    }
  }, [open]);

  const [micOn, setMicOn] = useState(initialMic !== undefined ? initialMic : false);
  const [videoOn, setVideoOn] = useState(initialVideo !== undefined ? initialVideo : false);
  const [screenSharing, setScreenSharing] = useState(initialScreenShare || false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [sidePanel, setSidePanel] = useState<"chat" | "docs" | "participants" | "agenda" | null>(null);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);

  // Call duration counter
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Audio level analyzer
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  // Streams & WebRTC connections
  const [localStream, setLocalStream] = useState<MediaStream | null>(initialScreenStream || initialLocalStream || null);
  const localStreamRef = useRef<MediaStream | null>(initialScreenStream || initialLocalStream || null);
  localStreamRef.current = localStream;
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  // Transport & Peer Connection Monitor State
  const [wsHealth, setWsHealth] = useState<"connecting" | "connected" | "disabled">("connecting");
  const [supaHealth, setSupaHealth] = useState<"connecting" | "connected" | "disconnected" | "disabled">(
    isSupabaseConfigured ? "connecting" : "disabled"
  );
  const [peerConnStates, setPeerConnStates] = useState<
    Record<string, { state: RTCPeerConnectionState; iceState: RTCIceConnectionState; joinedAt: number }>
  >({});
  const [handshakeAlert, setHandshakeAlert] = useState<{
    kind: "stalled" | "failed" | "retrying" | "offline";
    title: string;
    detail: string;
    peerIds: string[];
  } | null>(null);
  const [isRetryingHandshake, setIsRetryingHandshake] = useState(false);

  // Remote participants map: key = peerId
  const [remotePeers, setRemotePeers] = useState<Record<string, PeerParticipant>>({});
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const makingOfferRef = useRef<Record<string, boolean>>({});
  const ignoreOfferRef = useRef<Record<string, boolean>>({});
  const pendingIceCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const iceConfigRef = useRef<RTCConfiguration>(ICE_SERVERS);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const supabaseChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const supabaseSubscribedRef = useRef<boolean>(false);
  const seenSigIdsRef = useRef<Set<string>>(new Set());
  const createPeerConnectionRef = useRef<((targetPeerId: string, isInitiator: boolean) => RTCPeerConnection) | null>(null);

  // Stable refs for props used inside the signaling effect so metadata updates never tear down WebRTC!
  const effectiveUserRef = useRef(effectiveUser);
  effectiveUserRef.current = effectiveUser;
  const activeMemberRef = useRef(activeMember);
  activeMemberRef.current = activeMember;
  const guestUserRef = useRef(guestUser);
  guestUserRef.current = guestUser;
  const hostedMeetInfoRef = useRef(hostedMeetInfo);
  hostedMeetInfoRef.current = hostedMeetInfo;
  const activeOrgRef = useRef(activeOrg);
  activeOrgRef.current = activeOrg;
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const remotePeersRef = useRef(remotePeers);
  remotePeersRef.current = remotePeers;

  const anyPeerWebRtcConnected = useMemo(() => {
    const entries = Object.values(peerConnStates) as Array<{
      state: RTCPeerConnectionState;
      iceState: RTCIceConnectionState;
      joinedAt: number;
    }>;
    return entries.some((s) => s.state === "connected" || s.iceState === "connected" || s.iceState === "completed");
  }, [peerConnStates]);

  // Derived connection status: stable across static/serverless hosts when Supabase Realtime is active
  const connectionStatus = useMemo<"connecting" | "connected" | "disconnected">(() => {
    if (supaHealth === "connected" || wsHealth === "connected" || anyPeerWebRtcConnected) {
      return "connected";
    }
    if (supaHealth === "connecting" || wsHealth === "connecting") {
      return "connecting";
    }
    return "disconnected";
  }, [supaHealth, wsHealth, anyPeerWebRtcConnected]);

  // Room identifier: uniquely groups participants by meeting code (e.g. "meet_9d588v")
  const roomIdentifier = useMemo(() => {
    return getCanonicalMeetRoomId(hostedMeetInfo, activeOrg?.id);
  }, [hostedMeetInfo?.meetingCode, hostedMeetInfo?.meetingId, hostedMeetInfo?.orgId, activeOrg?.id]);

  // Unified broadcast function across BroadcastChannel, WebSocket, Supabase Realtime Broadcast, and HTTP fallback
  const broadcastSignalingMessage = useCallback(
    (msg: any) => {
      const payload = {
        ...msg,
        _sigId:
          msg?._sigId ||
          `sig_${myPeerId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
      };

      try {
        broadcastChannelRef.current?.postMessage(payload);
      } catch (e) {}

      let sentWs = false;
      try {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify(payload));
          sentWs = true;
        }
      } catch (e) {}

      let sentSupa = false;
      try {
        if (supabaseChannelRef.current && supabaseSubscribedRef.current) {
          supabaseChannelRef.current
            .send({
              type: "broadcast",
              event: "signal",
              payload
            })
            .catch(() => {});
          sentSupa = true;
        }
      } catch (e) {}

      if (
        !sentWs &&
        !sentSupa &&
        (payload.type?.startsWith("SIGNAL_") ||
          payload.type === "PEER_JOINED" ||
          payload.type === "PEER_LEFT" ||
          payload.type === "ADMIT_PEER" ||
          payload.type === "DECLINE_PEER")
      ) {
        fetch("/api/meet/signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orgId: roomIdentifier, message: payload })
        }).catch(() => {});
      }
    },
    [roomIdentifier, myPeerId]
  );

  // In-call chat messages (starts clean with zero default messages)
  const [callMessages, setCallMessages] = useState<MeetMessage[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const chatBottomRef = useRef<HTMLDivElement>(null);

  interface PendingAdmission {
    userId: string;
    userName: string;
    role: string;
  }
  const [pendingAdmissions, setPendingAdmissions] = useState<PendingAdmission[]>([]);

  const handleAdmitPeer = (userId: string, userName: string) => {
    setPendingAdmissions(prev => prev.filter(p => p.userId !== userId));
    broadcastSignalingMessage({
      type: "ADMIT_PEER",
      userId
    });
    addToast(t("chat_meet.admitted_peer", { defaultValue: `Admitted ${userName} to the meeting.`, name: userName }), "success");
  };

  const handleDeclinePeer = (userId: string, userName: string) => {
    setPendingAdmissions(prev => prev.filter(p => p.userId !== userId));
    broadcastSignalingMessage({
      type: "DECLINE_PEER",
      userId
    });
    addToast(t("chat_meet.declined_peer", { defaultValue: `Declined admission for ${userName}.`, name: userName }), "info");
  };

  // Shared Document during call
  const [sharedDoc, setSharedDoc] = useState<Document | null>(null);
  const [viewingDoc, setViewingDoc] = useState<Document | null>(null);
  const activeDisplayDoc = sharedDoc || viewingDoc;
  const [docsUsedInMeeting, setDocsUsedInMeeting] = useState<Document[]>([]);
  const [docSearchQuery, setDocSearchQuery] = useState("");

  // Restore persisted in-call chat messages
  useEffect(() => {
    if (!open || !videoAccess.allowed) return;
    try {
      const stored = localStorage.getItem(`impacto_meet_chat_${activeOrg?.id || "default"}`);
      if (stored) {
        setCallMessages(JSON.parse(stored));
      } else {
        setCallMessages([]);
      }
    } catch (e) {
      setCallMessages([]);
    }
  }, [open, activeOrg?.id, videoAccess.allowed]);

  // Auto-close meeting room when no other participants are in meet for 15 seconds to conserve resources
  useEffect(() => {
    if (!open || !videoAccess.allowed) return;

    const remoteCount = Object.keys(remotePeers).length;
    if (remoteCount > 0) return;

    const timer = setTimeout(() => {
      if (open && Object.keys(remotePeersRef.current).length === 0 && !isLeavingRef.current) {
        addToastRef.current(t("chat_meet.auto_closed_resources", { defaultValue: "Meeting closed automatically to conserve resources (no other participants in room)." }), "info");
        handleLeaveCall();
      }
    }, 15000);

    return () => clearTimeout(timer);
  }, [open, Object.keys(remotePeers).length, videoAccess.allowed]);

  // Organization documents stored for this organization (no static mock documents)
  const availableDocs = useMemo<Document[]>(() => {
    const list: Document[] = (documents || []).filter(d => !d.org_id || d.org_id === activeOrg?.id);
    if (list.length === 0 && activeOrg?.id) {
      const stored = MockDB.getDocuments().filter((d: any) => d.org_id === activeOrg.id) as Document[];
      return stored;
    }
    return list;
  }, [documents, activeOrg?.id]);

  // Comments on shared document
  const [docComments, setDocComments] = useState<DocComment[]>([]);
  const [newCommentText, setNewCommentText] = useState("");

  // Agenda points (starts clean with no default static dummy items)
  const [agendaPoints, setAgendaPoints] = useState<AgendaPoint[]>([]);
  const [newAgendaTitle, setNewAgendaTitle] = useState("");
  const [newAgendaAssignee, setNewAgendaAssignee] = useState("");

  // Elapsed timer on join (camera and microphone default OFF)
  useEffect(() => {
    if (!open || !videoAccess.allowed) {
      setElapsedSeconds(0);
      return;
    }
    playMeetingChime("join");

    const interval = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [open, videoAccess.allowed]);

  const formattedDuration = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }, [elapsedSeconds]);

  // Clean up any hardware tracks on leave/unmount
  useEffect(() => {
    return () => {
      if (localStream) {
        localStream.getTracks().forEach(t => t.stop());
      }
    };
  }, [localStream]);

  // Handle local microphone volume & active speaking detection
  useEffect(() => {
    if (!localStream || !micOn) {
      setAudioLevel(0);
      setIsSpeaking(false);
      return;
    }

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let animationId: number;

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return;
      audioCtx = new AudioCtxClass();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.4;

      const audioTracks = localStream.getAudioTracks();
      if (audioTracks.length > 0) {
        source = audioCtx.createMediaStreamSource(localStream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const checkLevel = () => {
          if (!analyser) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          const normalized = Math.min(100, Math.round((avg / 128) * 100));
          setAudioLevel(normalized);
          setIsSpeaking(normalized > 18);
          animationId = requestAnimationFrame(checkLevel);
        };
        checkLevel();
      }
    } catch (e) {
      console.warn("Web Audio analyzer warning:", e);
    }

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      if (source) source.disconnect();
      if (audioCtx && audioCtx.state !== "closed") {
        audioCtx.close().catch(() => {});
      }
    };
  }, [localStream, micOn]);

  // Unified-Plan Transceiver Track Sync Helper (Chrome, Firefox, Safari/iOS compatible without SDP renegotiation)
  const syncTrackToPeers = useCallback(
    async (kind: "audio" | "video", track: MediaStreamTrack | null, stream?: MediaStream | null) => {
      const targetStream = stream || localStreamRef.current;
      const pcs = Object.values(peerConnectionsRef.current) as RTCPeerConnection[];
      for (const pc of pcs) {
        if (!pc || pc.signalingState === "closed") continue;
        try {
          const transceivers = pc.getTransceivers ? pc.getTransceivers() : [];
          const matchingTransceiver = transceivers.find(
            (t) => t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind
          );
          if (matchingTransceiver) {
            await matchingTransceiver.sender.replaceTrack(track);
            if (track && matchingTransceiver.direction !== "sendrecv") {
              try {
                matchingTransceiver.direction = "sendrecv";
              } catch (e) {}
            }
          } else {
            const sender = pc.getSenders().find((s) => s.track?.kind === kind);
            if (sender) {
              await sender.replaceTrack(track);
            } else if (track && targetStream) {
              pc.addTransceiver(track, { direction: "sendrecv", streams: [targetStream] });
            }
          }
        } catch (err) {
          console.warn(`[WebRTC] syncTrackToPeers (${kind}) warning:`, err);
        }
      }
    },
    []
  );

  // Hot-swap media tracks on existing RTCPeerConnections when localStream changes
  useEffect(() => {
    if (!localStream) return;
    localStream.getTracks().forEach((track) => {
      if (track.kind === "audio" || track.kind === "video") {
        void syncTrackToPeers(track.kind, track, localStream);
      }
    });
  }, [localStream, syncTrackToPeers]);

  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;
  const videoOnRef = useRef(videoOn);
  videoOnRef.current = videoOn;
  const handRaisedRef = useRef(handRaised);
  handRaisedRef.current = handRaised;
  const callMessagesRef = useRef(callMessages);
  callMessagesRef.current = callMessages;
  const sharedDocRef = useRef(sharedDoc);
  sharedDocRef.current = sharedDoc;

  // Fetch dynamic STUN/TURN ICE server configuration when modal opens (cached in iceConfigRef)
  useEffect(() => {
    if (!open || !videoAccess.allowed) return;
    let active = true;
    fetch("/api/meet/ice-servers")
      .then(async (res) => {
        const ct = res.headers.get("content-type") || "";
        if (!res.ok || !ct.includes("application/json")) return null;
        return res.json();
      })
      .then((data) => {
        if (active && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceConfigRef.current = {
            iceServers: data.iceServers,
            iceCandidatePoolSize: 10,
            iceTransportPolicy: "all"
          };
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, videoAccess.allowed]);

  // WebRTC Signaling & Real-time multi-peer presence (keyed strictly on open, roomIdentifier, myPeerId)
  useEffect(() => {
    if (!open || !videoAccess.allowed) return;

    const getIdentityMeta = () => {
      const eu = effectiveUserRef.current;
      const am = activeMemberRef.current;
      const gu = guestUserRef.current;
      return {
        userId: eu?.id || "guest",
        name: eu?.full_name || "Participant",
        role: gu ? "Guest" : am?.role || (isAdminRef.current ? "Host" : "Participant")
      };
    };

    const channelIdentifier = `impacto_call_room_${roomIdentifier}`;
    const broadcast = new BroadcastChannel(channelIdentifier);
    broadcastChannelRef.current = broadcast;

    // Drain queued ICE candidates once remoteDescription is set
    const drainQueuedCandidates = (peerId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceCandidatesRef.current[peerId] || [];
      if (queued.length > 0) {
        queued.forEach((candidate) => {
          try {
            pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } catch (e) {}
        });
        pendingIceCandidatesRef.current[peerId] = [];
      }
    };

    // Helper: Create peer connection for a remote peer using Unified Plan transceivers & Perfect Negotiation
    const createPeerConnection = (targetPeerId: string, isInitiator: boolean) => {
      const existingPc = peerConnectionsRef.current[targetPeerId];
      if (existingPc && existingPc.signalingState !== "closed") {
        return existingPc;
      }

      const pc = new RTCPeerConnection(iceConfigRef.current || ICE_SERVERS);
      peerConnectionsRef.current[targetPeerId] = pc;
      makingOfferRef.current[targetPeerId] = false;
      ignoreOfferRef.current[targetPeerId] = false;

      setPeerConnStates((prev) => ({
        ...prev,
        [targetPeerId]: {
          state: pc.connectionState,
          iceState: pc.iceConnectionState,
          joinedAt: prev[targetPeerId]?.joinedAt || Date.now()
        }
      }));

      // Track WebRTC peer connection states + auto ICE restart
      pc.onconnectionstatechange = () => {
        setPeerConnStates((prev) => ({
          ...prev,
          [targetPeerId]: {
            state: pc.connectionState,
            iceState: pc.iceConnectionState,
            joinedAt: prev[targetPeerId]?.joinedAt || Date.now()
          }
        }));
        if (pc.connectionState === "failed") {
          try {
            (pc as any).restartIce?.();
          } catch (e) {}
        }
      };

      pc.oniceconnectionstatechange = () => {
        setPeerConnStates((prev) => ({
          ...prev,
          [targetPeerId]: {
            state: pc.connectionState,
            iceState: pc.iceConnectionState,
            joinedAt: prev[targetPeerId]?.joinedAt || Date.now()
          }
        }));
        if (pc.iceConnectionState === "failed" || pc.iceConnectionState === "disconnected") {
          try {
            (pc as any).restartIce?.();
          } catch (e) {}
        }
      };

      // Always allocate exactly one audio + one video transceiver (Unified Plan across Chrome/Firefox/Safari)
      const activeLocal = localStreamRef.current;
      const localAudioTrack = activeLocal?.getAudioTracks()[0] || null;
      const localVideoTrack = activeLocal?.getVideoTracks()[0] || null;

      try {
        if (localAudioTrack && activeLocal) {
          pc.addTransceiver(localAudioTrack, { direction: "sendrecv", streams: [activeLocal] });
        } else {
          pc.addTransceiver("audio", { direction: "sendrecv" });
        }
        if (localVideoTrack && activeLocal) {
          pc.addTransceiver(localVideoTrack, { direction: "sendrecv", streams: [activeLocal] });
        } else {
          pc.addTransceiver("video", { direction: "sendrecv" });
        }
      } catch (e) {}

      // Handle ICE Candidates (Trickle ICE sent immediately for fast cross-network convergence)
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          broadcastSignalingMessage({
            type: "SIGNAL_ICE",
            fromPeerId: myPeerId,
            toPeerId: targetPeerId,
            candidate: event.candidate
          });
        }
      };

      // Persistent remote MediaStream per peer so tracks stay bound even if event.streams[0] is empty
      pc.ontrack = (event) => {
        let peerStream = remoteStreamsRef.current[targetPeerId];
        if (!peerStream) {
          peerStream = event.streams?.[0] ? event.streams[0] : new MediaStream();
          remoteStreamsRef.current[targetPeerId] = peerStream;
        }
        if (event.track && !peerStream.getTracks().some((t) => t.id === event.track.id)) {
          peerStream.addTrack(event.track);
        }

        const updateRemoteMediaState = () => {
          setRemotePeers((prev) => {
            const existing = prev[targetPeerId];
            if (!existing) return prev;
            return {
              ...prev,
              [targetPeerId]: {
                ...existing,
                stream: peerStream
              }
            };
          });
        };

        event.track.onunmute = updateRemoteMediaState;
        event.track.onended = updateRemoteMediaState;
        updateRemoteMediaState();
      };

      // Perfect Negotiation helper to safely build and transmit SDP Offer
      const sendOffer = async () => {
        if (pc.signalingState === "closed" || makingOfferRef.current[targetPeerId]) return;
        try {
          makingOfferRef.current[targetPeerId] = true;
          const offer = await pc.createOffer();
          if ((pc.signalingState as string) === "closed") return;
          await pc.setLocalDescription(offer);

          if (pc.localDescription) {
            broadcastSignalingMessage({
              type: "SIGNAL_OFFER",
              fromPeerId: myPeerId,
              toPeerId: targetPeerId,
              sdp: pc.localDescription
            });
          }
        } catch (err) {
          console.warn("[WebRTC] Offer negotiation warning:", err);
        } finally {
          makingOfferRef.current[targetPeerId] = false;
        }
      };

      // Triggered on ICE restarts or dynamic transceiver additions (guarded by Polite/Impolite role)
      pc.onnegotiationneeded = () => {
        if (isInitiator || pc.remoteDescription) {
          void sendOffer();
        }
      };

      if (isInitiator) {
        void sendOffer();
      }

      return pc;
    };
    createPeerConnectionRef.current = createPeerConnection;

    // Shared handler for incoming signaling & presence messages (idempotent across Supabase Broadcast + WS + BC)
    const handleIncomingSignaling = async (msg: any) => {
      if (!msg || msg.fromPeerId === myPeerId) return;

      // Deduplicate multi-transport deliveries using _sigId
      if (msg._sigId) {
        if (seenSigIdsRef.current.has(msg._sigId)) return;
        seenSigIdsRef.current.add(msg._sigId);
        if (seenSigIdsRef.current.size > 500) {
          const oldest = seenSigIdsRef.current.values().next().value;
          if (oldest) seenSigIdsRef.current.delete(oldest);
        }
      }

      if (msg.type === "ROOM_SNAPSHOT") {
        if (Array.isArray(msg.peers)) {
          msg.peers.forEach((peer: any) => {
            if (peer.peerId && peer.peerId !== myPeerId && !String(peer.peerId).startsWith("wait-")) {
              setRemotePeers((prev) => ({
                ...prev,
                [peer.peerId]: {
                  peerId: peer.peerId,
                  userId: peer.userId,
                  name: peer.name,
                  role: peer.role,
                  isMe: false,
                  mic: peer.mic ?? false,
                  video: peer.video ?? false,
                  speaking: peer.speaking ?? false,
                  handRaised: !!peer.handRaised,
                  stream: remoteStreamsRef.current[peer.peerId]
                }
              }));
              const shouldInitiate = myPeerId > peer.peerId;
              createPeerConnection(peer.peerId, shouldInitiate);
            }
          });
        }
        if (Array.isArray(msg.chatMessages) && msg.chatMessages.length > 0) {
          setCallMessages((prev) => {
            const merged = [...prev];
            msg.chatMessages.forEach((m: MeetMessage) => {
              if (!merged.some((e) => e.id === m.id)) {
                merged.push(m);
              }
            });
            return merged;
          });
        }
        if (msg.sharedDoc) {
          setSharedDoc(msg.sharedDoc);
          setDocsUsedInMeeting((prev) => {
            if (prev.some((d) => d.id === msg.sharedDoc.id)) return prev;
            return [...prev, msg.sharedDoc];
          });
        }
        if (Array.isArray(msg.agendaPoints) && msg.agendaPoints.length > 0) {
          setAgendaPoints((prev) => {
            const merged = [...prev];
            msg.agendaPoints.forEach((p: AgendaPoint) => {
              if (!merged.some((e) => e.id === p.id)) {
                merged.push(p);
              }
            });
            return merged;
          });
        }
        return;
      }

      if (msg.type === "PEER_JOINED") {
        if (!msg.fromPeerId || String(msg.fromPeerId).startsWith("wait-")) return;
        const me = getIdentityMeta();
        setRemotePeers((prev) => ({
          ...prev,
          [msg.fromPeerId]: {
            peerId: msg.fromPeerId,
            userId: msg.userId,
            name: msg.name,
            role: msg.role,
            isMe: false,
            mic: msg.mic ?? false,
            video: msg.video ?? false,
            speaking: false,
            handRaised: !!msg.handRaised,
            stream: remoteStreamsRef.current[msg.fromPeerId] || prev[msg.fromPeerId]?.stream
          }
        }));

        // Respond with current presence so newcomer knows we are here
        broadcastSignalingMessage({
          type: "PEER_PRESENCE",
          fromPeerId: myPeerId,
          toPeerId: msg.fromPeerId,
          userId: me.userId,
          name: me.name,
          role: me.role,
          mic: micOnRef.current,
          video: videoOnRef.current,
          handRaised: handRaisedRef.current
        });

        if (callMessagesRef.current.length > 0) {
          broadcastSignalingMessage({
            type: "SYNC_CHAT_HISTORY",
            fromPeerId: myPeerId,
            toPeerId: msg.fromPeerId,
            messages: callMessagesRef.current
          });
        }

        if (sharedDocRef.current) {
          broadcastSignalingMessage({
            type: "SYNC_SHARED_DOC",
            fromPeerId: myPeerId,
            toPeerId: msg.fromPeerId,
            doc: sharedDocRef.current,
            presenterName: me.name
          });
        }

        const shouldInitiate = myPeerId > msg.fromPeerId;
        createPeerConnection(msg.fromPeerId, shouldInitiate);
      } else if (msg.type === "PEER_PRESENCE" && (msg.toPeerId === myPeerId || !msg.toPeerId)) {
        if (!msg.fromPeerId || String(msg.fromPeerId).startsWith("wait-")) return;
        setRemotePeers((prev) => ({
          ...prev,
          [msg.fromPeerId]: {
            ...prev[msg.fromPeerId],
            peerId: msg.fromPeerId,
            userId: msg.userId,
            name: msg.name,
            role: msg.role,
            isMe: false,
            mic: msg.mic ?? false,
            video: msg.video ?? false,
            speaking: prev[msg.fromPeerId]?.speaking ?? false,
            handRaised: !!msg.handRaised,
            stream: remoteStreamsRef.current[msg.fromPeerId] || prev[msg.fromPeerId]?.stream
          }
        }));
        const shouldInitiate = myPeerId > msg.fromPeerId;
        createPeerConnection(msg.fromPeerId, shouldInitiate);
      } else if (msg.type === "REQUEST_OFFER" && msg.toPeerId === myPeerId && msg.fromPeerId) {
        const existingPc = peerConnectionsRef.current[msg.fromPeerId];
        if (existingPc) {
          try {
            existingPc.close();
          } catch (e) {}
          delete peerConnectionsRef.current[msg.fromPeerId];
        }
        createPeerConnection(msg.fromPeerId, true);
      } else if (msg.type === "SYNC_CHAT_HISTORY" && (msg.toPeerId === myPeerId || !msg.toPeerId)) {
        if (Array.isArray(msg.messages) && msg.messages.length > 0) {
          setCallMessages((prev) => {
            const merged = [...prev];
            msg.messages.forEach((m: MeetMessage) => {
              if (!merged.some((e) => e.id === m.id)) {
                merged.push(m);
              }
            });
            try {
              localStorage.setItem(`impacto_meet_chat_${roomIdentifier}`, JSON.stringify(merged));
            } catch (e) {}
            return merged;
          });
        }
      } else if (msg.type === "PEER_LEFT") {
        const targetId = msg.fromPeerId;
        if (peerConnectionsRef.current[targetId]) {
          try {
            peerConnectionsRef.current[targetId].close();
          } catch (e) {}
          delete peerConnectionsRef.current[targetId];
        }
        delete remoteStreamsRef.current[targetId];
        setPeerConnStates((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
        setRemotePeers((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
      } else if (msg.type === "PEER_STATE_UPDATE") {
        setRemotePeers((prev) => {
          if (!prev[msg.fromPeerId]) return prev;
          return {
            ...prev,
            [msg.fromPeerId]: {
              ...prev[msg.fromPeerId],
              mic: msg.mic !== undefined ? msg.mic : prev[msg.fromPeerId].mic,
              video: msg.video !== undefined ? msg.video : prev[msg.fromPeerId].video,
              handRaised: msg.handRaised !== undefined ? msg.handRaised : prev[msg.fromPeerId].handRaised,
              speaking: msg.speaking !== undefined ? msg.speaking : prev[msg.fromPeerId].speaking,
              deafened: msg.deafened !== undefined ? msg.deafened : prev[msg.fromPeerId].deafened
            }
          };
        });
        if (msg.handRaised) {
          playMeetingChime("hand");
          const who = msg.name || tRef.current("chat_meet.a_participant", { defaultValue: "A participant" });
          addToastRef.current(tRef.current("chat_meet.peer_raised_hand", { defaultValue: `${who} raised their hand`, name: who }), "info");
        }
      } else if (msg.type === "REMOTE_MUTE_PEER" && msg.targetPeerId === myPeerId) {
        if (micOnRef.current) {
          setMicOn(false);
          if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
          }
          playMeetingChime("mute");
          addToastRef.current(tRef.current("chat_meet.muted_by_host", { defaultValue: "You were muted by the meeting host" }), "info");
        }
      } else if (msg.type === "SIGNAL_OFFER" && msg.toPeerId === myPeerId) {
        let pc = peerConnectionsRef.current[msg.fromPeerId];
        if (!pc || pc.signalingState === "closed") {
          pc = createPeerConnection(msg.fromPeerId, false);
        }
        try {
          const isPolite = myPeerId < msg.fromPeerId;
          const offerCollision =
            Boolean(makingOfferRef.current[msg.fromPeerId]) || pc.signalingState !== "stable";

          ignoreOfferRef.current[msg.fromPeerId] = !isPolite && offerCollision;
          if (ignoreOfferRef.current[msg.fromPeerId]) {
            return;
          }

          if (
            pc.remoteDescription?.type === "offer" &&
            pc.remoteDescription.sdp === msg.sdp?.sdp &&
            pc.signalingState === "stable"
          ) {
            return;
          }

          if (offerCollision && isPolite) {
            await pc.setLocalDescription({ type: "rollback" } as RTCSessionDescriptionInit);
          }

          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          drainQueuedCandidates(msg.fromPeerId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          broadcastSignalingMessage({
            type: "SIGNAL_ANSWER",
            fromPeerId: myPeerId,
            toPeerId: msg.fromPeerId,
            sdp: pc.localDescription
          });
        } catch (err) {
          console.warn("Error handling offer:", err);
        }
      } else if (msg.type === "SIGNAL_ANSWER" && msg.toPeerId === myPeerId) {
        const pc = peerConnectionsRef.current[msg.fromPeerId];
        if (pc && pc.signalingState === "have-local-offer") {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            drainQueuedCandidates(msg.fromPeerId, pc);
          } catch (err) {
            console.warn("Error handling answer:", err);
          }
        }
      } else if (msg.type === "SIGNAL_ICE" && msg.toPeerId === myPeerId) {
        const pc = peerConnectionsRef.current[msg.fromPeerId];
        if (msg.candidate && !ignoreOfferRef.current[msg.fromPeerId]) {
          if (pc && pc.remoteDescription && pc.remoteDescription.type) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch (err) {
              console.warn("Error adding ICE candidate:", err);
            }
          } else {
            if (!pendingIceCandidatesRef.current[msg.fromPeerId]) {
              pendingIceCandidatesRef.current[msg.fromPeerId] = [];
            }
            pendingIceCandidatesRef.current[msg.fromPeerId].push(msg.candidate);
          }
        }
      } else if (msg.type === "NEW_CHAT_MESSAGE" && msg.data) {
        setCallMessages((prev) => {
          if (prev.some((m) => m.id === msg.data.id)) return prev;
          const updated = [...prev, msg.data];
          try {
            localStorage.setItem(`impacto_meet_chat_${activeOrgRef.current?.id || "default"}`, JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });
      } else if (msg.type === "NEW_AGENDA" && msg.data) {
        setAgendaPoints((prev) => {
          if (prev.some((p) => p.id === msg.data.id)) return prev;
          return [...prev, msg.data];
        });
      } else if (msg.type === "KICK_PEER") {
        if (msg.targetPeerId === myPeerId) {
          const byWho = msg.kickedBy || tRef.current("chat_meet.the_host", { defaultValue: "the host" });
          addToastRef.current(tRef.current("chat_meet.you_were_removed", { defaultValue: `You were removed from this meeting by ${byWho}.`, name: byWho }), "error");
          handleLeaveCall();
        } else {
          const targetId = msg.targetPeerId;
          if (peerConnectionsRef.current[targetId]) {
            try {
              peerConnectionsRef.current[targetId].close();
            } catch (e) {}
            delete peerConnectionsRef.current[targetId];
          }
          delete remoteStreamsRef.current[targetId];
          setPeerConnStates((prev) => {
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
          setRemotePeers((prev) => {
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
          const targetLabel = msg.targetName || tRef.current("chat_meet.a_participant", { defaultValue: "A participant" });
          const adminLabel = msg.kickedBy || tRef.current("chat_meet.the_administrator", { defaultValue: "the administrator" });
          addToastRef.current(
            tRef.current("chat_meet.peer_removed_by", { defaultValue: `${targetLabel} was removed by ${adminLabel}`, target: targetLabel, admin: adminLabel }),
            "info"
          );
        }
      } else if (msg.type === "SYNC_SHARED_DOC" && msg.doc) {
        setSharedDoc(msg.doc);
        setDocsUsedInMeeting((prev) => {
          if (prev.some((d) => d.id === msg.doc.id)) return prev;
          return [...prev, msg.doc];
        });
        const presenter = msg.presenterName || tRef.current("chat_meet.presenter", { defaultValue: "Presenter" });
        addToastRef.current(tRef.current("chat_meet.presenter_sharing_doc", { defaultValue: `${presenter} is presenting "${msg.doc.name}" to everyone`, presenter, doc: msg.doc.name }), "info");
      } else if (msg.type === "STOP_SHARED_DOC") {
        setSharedDoc(null);
        addToastRef.current(tRef.current("chat_meet.doc_presentation_ended", { defaultValue: "Document presentation ended" }), "info");
      } else if (msg.type === "UPDATE_MEETING_TITLE" && msg.title) {
        setMeetingName(msg.title);
      } else if (msg.type === "REQUEST_ADMISSION" && isAdminRef.current) {
        setPendingAdmissions((prev) => {
          if (prev.some((p) => p.userId === msg.userId)) return prev;
          const requester = msg.userName || tRef.current("chat_meet.a_participant", { defaultValue: "A participant" });
          addToastRef.current(tRef.current("chat_meet.peer_requesting_admission", { defaultValue: `${requester} is requesting admission to the meeting.`, name: requester }), "info");
          return [...prev, { userId: msg.userId, userName: msg.userName, role: msg.role }];
        });
      }
    };

    broadcast.onmessage = (event) => {
      void handleIncomingSignaling(event.data);
    };

    // 1. Primary Cloud Signaling: Supabase Realtime Broadcast + Presence Channel (works everywhere including Vercel)
    let supaChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      setSupaHealth("connecting");
      const supaRoomName = `impacto_meet_rt_${roomIdentifier}`;
      supaChannel = supabase.channel(supaRoomName, {
        config: {
          broadcast: { self: false },
          presence: { key: myPeerId }
        }
      });
      supabaseChannelRef.current = supaChannel;

      const reconcilePresencePeers = () => {
        if (!supaChannel) return;
        try {
          const state = supaChannel.presenceState() as Record<string, any[]>;
          Object.values(state).forEach((entries) => {
            if (!Array.isArray(entries)) return;
            entries.forEach((p: any) => {
              if (!p?.peerId || p.peerId === myPeerId || String(p.peerId).startsWith("wait-")) return;
              setRemotePeers((prev) => {
                const existing = prev[p.peerId];
                const nextStream = remoteStreamsRef.current[p.peerId] || existing?.stream;
                const nextMic = p.mic ?? existing?.mic ?? false;
                const nextVideo = p.video ?? existing?.video ?? false;
                const nextHand = !!p.handRaised;
                const nextName = p.name || "Participant";
                const nextRole = p.role || "Participant";
                if (
                  existing &&
                  existing.name === nextName &&
                  existing.role === nextRole &&
                  existing.mic === nextMic &&
                  existing.video === nextVideo &&
                  existing.handRaised === nextHand &&
                  existing.stream === nextStream
                ) {
                  return prev;
                }
                return {
                  ...prev,
                  [p.peerId]: {
                    ...existing,
                    peerId: p.peerId,
                    userId: p.userId || "guest",
                    name: nextName,
                    role: nextRole,
                    isMe: false,
                    mic: nextMic,
                    video: nextVideo,
                    speaking: existing?.speaking ?? false,
                    handRaised: nextHand,
                    stream: nextStream
                  }
                };
              });
              const shouldInitiate = myPeerId > p.peerId;
              createPeerConnection(p.peerId, shouldInitiate);
            });
          });
        } catch (err) {
          console.warn("[Meet Presence] reconcile warning:", err);
        }
      };

      supaChannel
        .on("broadcast", { event: "signal" }, ({ payload }) => {
          void handleIncomingSignaling(payload);
        })
        .on("presence", { event: "sync" }, reconcilePresencePeers)
        .on("presence", { event: "join" }, reconcilePresencePeers)
        .on("presence", { event: "leave" }, ({ leftPresences }) => {
          if (!supaChannel) return;
          const currentState = supaChannel.presenceState() as Record<string, any[]>;
          const stillPresent = new Set<string>();
          Object.values(currentState).forEach((entries) => {
            entries?.forEach((e: any) => {
              if (e?.peerId) stillPresent.add(e.peerId);
            });
          });
          (leftPresences || []).forEach((left: any) => {
            const leftId = left?.peerId;
            if (leftId && leftId !== myPeerId && !stillPresent.has(leftId)) {
              if (peerConnectionsRef.current[leftId]) {
                try {
                  peerConnectionsRef.current[leftId].close();
                } catch (e) {}
                delete peerConnectionsRef.current[leftId];
              }
              delete remoteStreamsRef.current[leftId];
              setPeerConnStates((prev) => {
                const next = { ...prev };
                delete next[leftId];
                return next;
              });
              setRemotePeers((prev) => {
                const next = { ...prev };
                delete next[leftId];
                return next;
              });
            }
          });
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            supabaseSubscribedRef.current = true;
            setSupaHealth("connected");
            const me = getIdentityMeta();
            try {
              await supaChannel?.track({
                peerId: myPeerId,
                userId: me.userId,
                name: me.name,
                role: me.role,
                mic: micOnRef.current,
                video: videoOnRef.current,
                handRaised: handRaisedRef.current
              });
            } catch (trackErr) {
              console.warn("[Meet Presence] track warning:", trackErr);
            }
            broadcastSignalingMessage({
              type: "PEER_JOINED",
              fromPeerId: myPeerId,
              userId: me.userId,
              name: me.name,
              role: me.role,
              mic: micOnRef.current,
              video: videoOnRef.current,
              handRaised: handRaisedRef.current
            });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            supabaseSubscribedRef.current = false;
            setSupaHealth("disconnected");
          }
        });
    } else {
      setSupaHealth("disabled");
    }

    // 2. Optional Express WebSocket Relay (probed once; silently disabled on static/serverless hosts like Vercel)
    const meNow = getIdentityMeta();
    const hmNow = hostedMeetInfoRef.current;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const cleanMeetCode = hmNow?.meetingCode?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
    const wsUrl = `${protocol}//${window.location.host}/ws/meet?roomId=${encodeURIComponent(
      roomIdentifier
    )}&orgId=${encodeURIComponent(hmNow?.orgId || activeOrgRef.current?.id || "default")}&meetingCode=${encodeURIComponent(
      cleanMeetCode
    )}&peerId=${encodeURIComponent(myPeerId)}&userId=${encodeURIComponent(meNow.userId)}&name=${encodeURIComponent(
      meNow.name
    )}&role=${encodeURIComponent(meNow.role)}`;

    let isUnmounted = false;
    let wsOpenedOnce = false;
    let reconnectTimeout: any = null;

    const connectNetworkSocket = () => {
      if (isUnmounted) return;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          wsOpenedOnce = true;
          setWsHealth("connected");
          const me = getIdentityMeta();
          broadcastSignalingMessage({
            type: "PEER_JOINED",
            fromPeerId: myPeerId,
            userId: me.userId,
            name: me.name,
            role: me.role,
            mic: micOnRef.current,
            video: videoOnRef.current,
            handRaised: handRaisedRef.current
          });
        };

        ws.onmessage = async (event) => {
          try {
            const msg = JSON.parse(event.data);
            await handleIncomingSignaling(msg);
          } catch (e) {}
        };

        ws.onclose = () => {
          wsRef.current = null;
          // If WebSocket never succeeded once (e.g. static Vercel hosting), disable WS polling cleanly
          if (!wsOpenedOnce) {
            setWsHealth("disabled");
            return;
          }
          setWsHealth("connecting");
          if (!isUnmounted) {
            reconnectTimeout = setTimeout(connectNetworkSocket, 5000);
          }
        };

        ws.onerror = () => {
          try {
            ws.close();
          } catch (e) {}
        };
      } catch (e) {
        setWsHealth("disabled");
      }
    };

    connectNetworkSocket();

    // Announce arrival across BroadcastChannel immediately
    broadcastSignalingMessage({
      type: "PEER_JOINED",
      fromPeerId: myPeerId,
      userId: meNow.userId,
      name: meNow.name,
      role: meNow.role,
      mic: micOnRef.current,
      video: videoOnRef.current,
      handRaised: handRaisedRef.current
    });

    // Auto-release hardware and close empty meeting if last participant closes browser tab
    const handleTabUnload = () => {
      try {
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        const remainingCount = Object.keys(remotePeersRef.current).filter((id) => id !== myPeerId).length;
        const orgIdForEnd = activeOrgRef.current?.id || hostedMeetInfoRef.current?.orgId || "default";
        if (remainingCount === 0 && navigator.sendBeacon) {
          const blob = new Blob([JSON.stringify({ orgId: orgIdForEnd })], { type: "application/json" });
          navigator.sendBeacon("/api/meet/end", blob);
        }
      } catch (e) {}
    };
    window.addEventListener("pagehide", handleTabUnload);
    window.addEventListener("beforeunload", handleTabUnload);

    return () => {
      isUnmounted = true;
      window.removeEventListener("pagehide", handleTabUnload);
      window.removeEventListener("beforeunload", handleTabUnload);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      broadcastSignalingMessage({
        type: "PEER_LEFT",
        fromPeerId: myPeerId
      });
      if (supaChannel) {
        supabaseSubscribedRef.current = false;
        supabase.removeChannel(supaChannel);
        supabaseChannelRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch (e) {}
        wsRef.current = null;
      }
      broadcast.close();
      Object.values(peerConnectionsRef.current).forEach((pc: RTCPeerConnection) => {
        try {
          pc.close();
        } catch (e) {}
      });
      peerConnectionsRef.current = {};
      remoteStreamsRef.current = {};
      makingOfferRef.current = {};
      ignoreOfferRef.current = {};
      createPeerConnectionRef.current = null;
      seenSigIdsRef.current.clear();
    };
  }, [open, roomIdentifier, myPeerId, broadcastSignalingMessage]);

  // Sync state changes (mic, video, hand, speaking, deafened) to peers + Supabase Presence
  useEffect(() => {
    if (!open || !videoAccess.allowed) return;
    const roleLabel = guestUser ? "Guest" : activeMember?.role || (isAdmin ? "Host" : "Participant");
    broadcastSignalingMessage({
      type: "PEER_STATE_UPDATE",
      fromPeerId: myPeerId,
      name: resolvedDisplayName,
      mic: micOn,
      video: videoOn,
      handRaised,
      speaking: isSpeaking,
      deafened: isDeafened
    });
    if (supabaseChannelRef.current && supabaseSubscribedRef.current) {
      supabaseChannelRef.current
        .track({
          peerId: myPeerId,
          userId: effectiveUser?.id || "guest",
          name: resolvedDisplayName,
          role: roleLabel,
          mic: micOn,
          video: videoOn,
          handRaised
        })
        .catch(() => {});
    }
  }, [open, micOn, videoOn, handRaised, isSpeaking, isDeafened, myPeerId, effectiveUser?.id, resolvedDisplayName, activeMember?.role, guestUser, isAdmin, broadcastSignalingMessage, videoAccess.allowed]);

  // Connection-Status Monitor: validates room presence, auto-recovers missed offers, and flags stalled/failed handshakes
  useEffect(() => {
    if (!open || !videoAccess.allowed) {
      setHandshakeAlert(null);
      return;
    }

    const autoRecoveryAttempted = new Set<string>();

    const evaluateHealth = () => {
      if (connectionStatus === "disconnected") {
        setHandshakeAlert({
          kind: "offline",
          title: tRef.current("chat_meet.signaling_interrupted_title", { defaultValue: "Signaling connection interrupted" }),
          detail: tRef.current("chat_meet.signaling_interrupted_detail", { defaultValue: "Realtime signaling channel is disconnected. Reconnecting automatically." }),
          peerIds: []
        });
        return;
      }

      const peersList = Object.values(remotePeersRef.current) as PeerParticipant[];
      if (peersList.length === 0) {
        setHandshakeAlert(null);
        return;
      }

      const now = Date.now();
      const failedPeers: PeerParticipant[] = [];
      const stalledPeers: PeerParticipant[] = [];

      peersList.forEach((p) => {
        const pc = peerConnectionsRef.current[p.peerId];
        const statusInfo = peerConnStates[p.peerId];
        const joinedAt = statusInfo?.joinedAt || now;
        const connState = pc?.connectionState || statusInfo?.state || "new";
        const iceState = pc?.iceConnectionState || statusInfo?.iceState || "new";

        // Auto-recover once if peer joined >4.5s ago and SDP hasn't arrived yet
        if (
          pc &&
          !pc.remoteDescription &&
          pc.signalingState === "stable" &&
          now - joinedAt > 4500 &&
          !autoRecoveryAttempted.has(p.peerId)
        ) {
          autoRecoveryAttempted.add(p.peerId);
          if (myPeerId > p.peerId) {
            pc.createOffer()
              .then((offer) => pc.setLocalDescription(offer))
              .then(() => {
                if (pc.localDescription) {
                  broadcastSignalingMessage({
                    type: "SIGNAL_OFFER",
                    fromPeerId: myPeerId,
                    toPeerId: p.peerId,
                    sdp: pc.localDescription
                  });
                }
              })
              .catch(() => {});
          } else {
            broadcastSignalingMessage({
              type: "REQUEST_OFFER",
              fromPeerId: myPeerId,
              toPeerId: p.peerId
            });
          }
        }

        if (connState === "failed" || iceState === "failed") {
          failedPeers.push(p);
        } else if (connState !== "connected" && iceState !== "connected" && iceState !== "completed" && now - joinedAt > 12000) {
          stalledPeers.push(p);
        }
      });

      if (failedPeers.length > 0) {
        const names = failedPeers.map((p) => p.name).join(", ");
        setHandshakeAlert({
          kind: "failed",
          title: tRef.current("chat_meet.handshake_failed_title", { defaultValue: "WebRTC peer handshake failed" }),
          detail: tRef.current("chat_meet.handshake_failed_detail", { defaultValue: `Audio/video handshake failed with ${names}. Retry handshake to re-negotiate SDP/ICE.`, names }),
          peerIds: failedPeers.map((p) => p.peerId)
        });
      } else if (stalledPeers.length > 0) {
        const names = stalledPeers.map((p) => p.name).join(", ");
        setHandshakeAlert({
          kind: "stalled",
          title: tRef.current("chat_meet.handshake_stalled_title", { defaultValue: "WebRTC handshake taking longer than expected" }),
          detail: tRef.current("chat_meet.handshake_stalled_detail", { defaultValue: `Still negotiating direct media link with ${names}. Click Retry Handshake if audio/video does not appear.`, names }),
          peerIds: stalledPeers.map((p) => p.peerId)
        });
      } else {
        setHandshakeAlert(null);
      }
    };

    evaluateHealth();
    const timer = setInterval(evaluateHealth, 3000);
    return () => clearInterval(timer);
  }, [open, connectionStatus, peerConnStates, myPeerId, broadcastSignalingMessage]);

  // Manual Retry Handshake action for failed or stalled peer connections (includes TURN relay fallback option)
  const handleRetryHandshake = useCallback(() => {
    setIsRetryingHandshake(true);
    const targetPeerIds =
      handshakeAlert?.peerIds && handshakeAlert.peerIds.length > 0
        ? handshakeAlert.peerIds
        : Object.keys(remotePeersRef.current);

    targetPeerIds.forEach((peerId) => {
      const pc = peerConnectionsRef.current[peerId];
      if (pc) {
        try {
          pc.close();
        } catch (e) {}
        delete peerConnectionsRef.current[peerId];
      }
      pendingIceCandidatesRef.current[peerId] = [];

      const isInitiator = myPeerId > peerId;
      if (isInitiator) {
        createPeerConnectionRef.current?.(peerId, true);
      } else {
        createPeerConnectionRef.current?.(peerId, false);
        broadcastSignalingMessage({
          type: "REQUEST_OFFER",
          fromPeerId: myPeerId,
          toPeerId: peerId
        });
      }
    });

    broadcastSignalingMessage({
      type: "PEER_JOINED",
      fromPeerId: myPeerId,
      userId: effectiveUserRef.current?.id || "guest",
      name: resolvedDisplayName,
      role: guestUserRef.current ? "Guest" : activeMemberRef.current?.role || (isAdminRef.current ? "Host" : "Participant"),
      mic: micOnRef.current,
      video: videoOnRef.current,
      handRaised: handRaisedRef.current
    });

    addToast(t("chat_meet.renegotiating_handshake", { defaultValue: "Re-negotiating WebRTC media handshake..." }), "info");
    setTimeout(() => setIsRetryingHandshake(false), 1500);
  }, [handshakeAlert, myPeerId, broadcastSignalingMessage, resolvedDisplayName, addToast, t]);

  // Callback ref for local video element (only updates srcObject when stream reference changes)
  const handleLocalVideoRef = useCallback((el: HTMLVideoElement | null) => {
    localVideoRef.current = el;
    if (el && localStream && el.srcObject !== localStream) {
      el.srcObject = localStream;
    }
  }, [localStream]);

  // Toggle Microphone (uses Unified-Plan replaceTrack so remote browsers hear audio immediately)
  const handleToggleMic = async () => {
    if (micOn) {
      setMicOn(false);
      playMeetingChime("mute");
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      addToast(t("chat_meet.mic_muted_toast", { defaultValue: "Microphone muted" }), "info");
    } else {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          addToast(t("chat_meet.mic_unsupported", { defaultValue: "Your browser does not support microphone access." }), "error");
          return;
        }
        let stream = localStreamRef.current;
        const existingAudio = stream?.getAudioTracks() || [];
        if (existingAudio.length > 0) {
          existingAudio.forEach((t) => {
            t.enabled = true;
          });
          await syncTrackToPeers("audio", existingAudio[0], stream);
        } else {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const newAudioTrack = audioStream.getAudioTracks()[0];
          if (stream) {
            stream.addTrack(newAudioTrack);
          } else {
            stream = new MediaStream([newAudioTrack]);
            localStreamRef.current = stream;
            setLocalStream(stream);
          }
          await syncTrackToPeers("audio", newAudioTrack, stream);
        }
        setMicOn(true);
        playMeetingChime("unmute");
        addToast(t("chat_meet.mic_active_toast", { defaultValue: "Microphone active" }), "success");
      } catch (err: any) {
        setMicOn(false);
        console.warn("Microphone permission error:", err);
        addToast(
          t("chat_meet.mic_permission_denied", { defaultValue: "Microphone permission was blocked or denied by browser. Please click the camera/mic icon in your address bar to allow permissions." }),
          "error"
        );
      }
    }
  };

  // Toggle Video Camera (uses Unified-Plan replaceTrack so remote browsers see video immediately)
  const handleToggleVideo = async () => {
    if (videoOn) {
      setVideoOn(false);
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
          localStreamRef.current?.removeTrack(track);
        });
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      await syncTrackToPeers("video", null);
      addToast(t("chat_meet.camera_off_toast", { defaultValue: "Camera turned off" }), "info");
    } else {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          addToast(t("chat_meet.camera_unsupported", { defaultValue: "Your browser or device does not support camera access." }), "error");
          return;
        }
        let videoStream: MediaStream | null = null;
        try {
          videoStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }
          });
        } catch (e1) {
          videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        if (!videoStream || videoStream.getVideoTracks().length === 0) {
          throw new Error("No video tracks found");
        }
        const newVideoTrack = videoStream.getVideoTracks()[0];
        let stream = localStreamRef.current;
        if (stream) {
          stream.getVideoTracks().forEach((t) => {
            t.stop();
            stream!.removeTrack(t);
          });
          stream.addTrack(newVideoTrack);
        } else {
          stream = new MediaStream([newVideoTrack]);
          localStreamRef.current = stream;
          setLocalStream(stream);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        await syncTrackToPeers("video", newVideoTrack, stream);
        setVideoOn(true);
        addToast(t("chat_meet.camera_active_toast", { defaultValue: "Camera video active" }), "success");
      } catch (err: any) {
        setVideoOn(false);
        console.warn("Camera permission/device error:", err);
        addToast(
          t("chat_meet.camera_permission_denied", { defaultValue: "Camera access was denied or unavailable on this device. Please check browser permissions and ensure no other app is using the camera." }),
          "error"
        );
      }
    }
  };

  // Toggle Screen Share
  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => t.stop());
      }
      setScreenSharing(false);
      setVideoOn(false);
      localStreamRef.current = null;
      setLocalStream(null);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      await syncTrackToPeers("video", null);
      addToast(t("chat_meet.screen_share_stopped", { defaultValue: "Screen sharing stopped" }), "info");
    } else {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          addToast(t("chat_meet.screen_share_unsupported", { defaultValue: "Screen sharing is not supported by your device/browser." }), "error");
          return;
        }
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        const screenTrack = screenStream.getVideoTracks()[0];
        const existingAudio = localStreamRef.current?.getAudioTracks() || [];
        existingAudio.forEach((t) => {
          if (!screenStream.getAudioTracks().some((st) => st.id === t.id)) {
            screenStream.addTrack(t);
          }
        });
        localStreamRef.current = screenStream;
        setLocalStream(screenStream);
        setScreenSharing(true);
        setVideoOn(true);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = screenStream;
        }
        await syncTrackToPeers("video", screenTrack, screenStream);
        addToast(t("chat_meet.screen_share_started", { defaultValue: "Sharing live screen to call" }), "success");
        screenStream.getVideoTracks()[0].onended = () => {
          setScreenSharing(false);
          setVideoOn(false);
          void syncTrackToPeers("video", null);
          addToast(t("chat_meet.screen_share_ended", { defaultValue: "Screen sharing ended" }), "info");
        };
      } catch (e) {
        console.warn("Screen share cancelled", e);
      }
    }
  };

  // Toggle Deafen (mute/unmute incoming call audio)
  const handleToggleDeafen = () => {
    const nextDeafened = !isDeafened;
    setIsDeafened(nextDeafened);
    const audioVideos = document.querySelectorAll("video, audio");
    audioVideos.forEach((el: any) => {
      if (el !== localVideoRef.current) {
        el.muted = nextDeafened;
      }
    });
    addToast(
      nextDeafened
        ? t("chat_meet.deafened_toast", { defaultValue: "Deafened: all incoming meeting audio is muted" })
        : t("chat_meet.undeafened_toast", { defaultValue: "Undeafened: meeting audio restored" }),
      "info"
    );
  };

  // Toggle Raise Hand
  const handleToggleHand = () => {
    const nextState = !handRaised;
    setHandRaised(nextState);
    if (nextState) {
      playMeetingChime("hand");
      addToast(t("chat_meet.hand_raised_toast", { defaultValue: "Hand raised" }), "info");
    }
  };

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (sidePanel === "chat") {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [callMessages, sidePanel]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    const newMsg: MeetMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sender: effectiveUser?.full_name || t("chat_meet.you", { defaultValue: "You" }),
      text: inputMessage.trim(),
      time: new Date().toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })
    };

    setCallMessages(prev => {
      const updated = [...prev, newMsg];
      try {
        localStorage.setItem(`impacto_meet_chat_${activeOrg?.id || "default"}`, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setInputMessage("");

    broadcastSignalingMessage({
      type: "NEW_CHAT_MESSAGE",
      fromPeerId: myPeerId,
      data: newMsg
    });
  };

  const handleOpenDocReadMode = (doc: Document) => {
    setViewingDoc(doc);
    addToast(t("chat_meet.opened_read_mode", { defaultValue: `Opened "${doc.name}" in Read Mode`, name: doc.name }), "info");
  };

  const handleCloseReadMode = () => {
    setViewingDoc(null);
  };

  const handleCreateAgendaPoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgendaTitle.trim()) return;

    const newPoint: AgendaPoint = {
      id: `ag-${Date.now()}`,
      title: newAgendaTitle.trim(),
      assignee: newAgendaAssignee.trim() || t("chat_meet.lead_officer", { defaultValue: "Lead Officer" }),
      status: "open",
      author: effectiveUser?.full_name || t("chat_meet.host", { defaultValue: "Host" }),
      time: new Date().toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })
    };

    setAgendaPoints(prev => [...prev, newPoint]);
    setNewAgendaTitle("");
    setNewAgendaAssignee("");
    addToast(t("chat_meet.action_point_recorded", { defaultValue: "New action point recorded in meeting minutes" }), "success");

    broadcastSignalingMessage({
      type: "NEW_AGENDA",
      fromPeerId: myPeerId,
      data: newPoint
    });
  };

  const handleToggleAgendaStatus = (id: string) => {
    setAgendaPoints(prev =>
      prev.map(p => {
        if (p.id === id) {
          const next = p.status === "open" ? ("completed" as const) : ("open" as const);
          return { ...p, status: next };
        }
        return p;
      })
    );
  };

  const handleSelectDoc = (doc: Document) => {
    setSharedDoc(doc);
    setDocsUsedInMeeting(prev => {
      if (prev.some(d => d.id === doc.id)) return prev;
      return [...prev, doc];
    });

    const presenter = effectiveUser?.full_name || t("chat_meet.presenter", { defaultValue: "Presenter" });
    broadcastSignalingMessage({
      type: "SYNC_SHARED_DOC",
      fromPeerId: myPeerId,
      doc: doc,
      presenterName: presenter
    });

    addToast(t("chat_meet.presenting_doc_toast", { defaultValue: `Presenting ${doc.name} to everyone`, name: doc.name }), "info");
    setCallMessages(prev => [
      ...prev,
      {
        id: `msg-doc-${Date.now()}`,
        sender: t("chat_meet.system_sender", { defaultValue: "System" }),
        text: t("chat_meet.shared_doc_system_msg", { defaultValue: `Shared document set to "${doc.name}" by ${presenter}`, doc: doc.name, presenter }),
        time: new Date().toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })
      }
    ]);
  };

  const handleStopPresentingDoc = () => {
    setSharedDoc(null);
    broadcastSignalingMessage({
      type: "STOP_SHARED_DOC",
      fromPeerId: myPeerId,
      presenterName: effectiveUser?.full_name || t("chat_meet.presenter", { defaultValue: "Presenter" })
    });
    addToast(t("chat_meet.doc_presentation_ended", { defaultValue: "Document presentation ended" }), "info");
  };

  const handleRemoveParticipant = (targetPeerId: string, targetName: string) => {
    if (!isAdmin) {
      addToast(t("chat_meet.only_admins_remove", { defaultValue: "Only meeting administrators can remove participants" }), "error");
      return;
    }
    setConfirmRemovePeer({ peerId: targetPeerId, name: targetName });
  };

  const executeRemoveParticipant = () => {
    if (!confirmRemovePeer) return;
    const { peerId: targetPeerId, name: targetName } = confirmRemovePeer;
    setConfirmRemovePeer(null);

    broadcastSignalingMessage({
      type: "KICK_PEER",
      fromPeerId: myPeerId,
      targetPeerId,
      targetName,
      kickedBy: effectiveUser?.full_name || t("chat_meet.administrator", { defaultValue: "Administrator" })
    });

    if (peerConnectionsRef.current[targetPeerId]) {
      try {
        peerConnectionsRef.current[targetPeerId].close();
      } catch (e) {}
      delete peerConnectionsRef.current[targetPeerId];
    }

    setRemotePeers(prev => {
      const next = { ...prev };
      delete next[targetPeerId];
      return next;
    });

    addToast(t("chat_meet.peer_removed_toast", { defaultValue: `${targetName} removed from the meeting`, name: targetName }), "info");
  };

  const handleLeaveCall = () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;

    playMeetingChime("leave");
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    if (initialLocalStream) {
      initialLocalStream.getTracks().forEach((t) => t.stop());
    }
    if (initialScreenStream) {
      initialScreenStream.getTracks().forEach((t) => t.stop());
    }
    setLocalStream(null);
    setMicOn(false);
    setVideoOn(false);
    setScreenSharing(false);

    // Count remaining active call participants before tearing down connections
    let otherActivePeersCount = Object.keys(remotePeersRef.current).filter((id) => id !== myPeerId).length;
    if (supabaseChannelRef.current && supabaseSubscribedRef.current) {
      try {
        const presenceState = supabaseChannelRef.current.presenceState() as Record<string, any[]>;
        const activeIds = new Set<string>();
        Object.values(presenceState).forEach((entries) => {
          entries?.forEach((p: any) => {
            if (p?.peerId && p.peerId !== myPeerId && !String(p.peerId).startsWith("wait-")) {
              activeIds.add(p.peerId);
            }
          });
        });
        if (activeIds.size > otherActivePeersCount) {
          otherActivePeersCount = activeIds.size;
        }
      } catch (e) {}
    }

    // Compile meeting history record with deterministic session ID to prevent duplicates when multiple members leave
    const duration = elapsedSeconds;
    const startedTime = hostedMeetInfo?.startedAt || new Date(Date.now() - duration * 1000).toISOString();
    const endedTime = new Date().toISOString();
    const sanitizedTitle = (meetingName || `${channelName} Live Meeting`).toLowerCase().replace(/[^a-z0-9]/g, "_");
    const stableSessionId = hostedMeetInfo?.meetingId || (hostedMeetInfo as any)?.id || `meet_session_${activeOrg?.id || "default"}_${sanitizedTitle}`;

    const record: LiveMeetHistoryRecord = {
      id: stableSessionId,
      meetingTitle: meetingName || `${channelName} Live Meeting`,
      channelName: channelName || "General",
      channelId: hostedMeetInfo?.channelId,
      orgId: activeOrg?.id || "default",
      startedAt: startedTime,
      endedAt: endedTime,
      durationSeconds: duration,
      durationFormatted: formattedDuration,
      participants: allParticipants.map(p => ({
        peerId: p.peerId,
        userId: p.userId,
        name: p.name,
        role: p.role,
        isMe: p.isMe
      })),
      documentsUsed: docsUsedInMeeting.map(d => ({
        id: d.id,
        name: d.name,
        category: d.category || "General"
      })),
      notes: agendaPoints.map(a => ({
        id: a.id,
        title: a.title,
        assignee: a.assignee,
        status: a.status,
        time: a.time
      })),
      chatMessages: callMessages.map(m => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        time: m.time
      })),
      recordedBy: effectiveUser?.full_name || "Admin"
    };

    try {
      const storageKey = `impacto_meeting_history_${activeOrg?.id || "default"}`;
      const existingStr = localStorage.getItem(storageKey);
      const existing: LiveMeetHistoryRecord[] = existingStr ? JSON.parse(existingStr) : [];
      const isSameSession = (e: LiveMeetHistoryRecord) =>
        e.id === record.id ||
        (hostedMeetInfo?.meetingId && e.id === hostedMeetInfo.meetingId) ||
        (e.meetingTitle === record.meetingTitle &&
          Math.abs(new Date(e.startedAt).getTime() - new Date(startedTime).getTime()) < 1800000);

      const updated = [record, ...existing.filter(e => !isSameSession(e))];
      localStorage.setItem(storageKey, JSON.stringify(updated));

      // Asynchronously persist to Supabase meetings and meeting_sessions database
      if (isSupabaseConfigured) {
        // 1. Direct persistence to public.meetings table (native JSONB columns)
        Promise.resolve(
          supabase
            .from("meetings")
            .upsert(
              {
                id: record.id,
                org_id: record.orgId,
                title: record.meetingTitle,
                meeting_title: record.meetingTitle,
                channel_name: record.channelName,
                date_time: record.startedAt,
                started_at: record.startedAt,
                ended_at: record.endedAt,
                duration: Math.round(record.durationSeconds / 60) || 1,
                duration_seconds: record.durationSeconds,
                duration_formatted: record.durationFormatted,
                location: "online",
                location_type: "online",
                status: "completed",
                recorded_by: record.recordedBy,
                is_public: true,
                participants: record.participants,
                documents_used: record.documentsUsed,
                notes: record.notes,
                chat_messages: record.chatMessages
              },
              { onConflict: "id" }
            )
        ).catch(err => console.warn("Supabase meetings table upsert error:", err));

        // 2. Also persist to meeting_sessions if configured
        Promise.resolve(
          supabase
            .from("meeting_sessions")
            .upsert(
              {
                id: record.id,
                org_id: record.orgId,
                meeting_title: record.meetingTitle,
                channel_name: record.channelName,
                started_at: record.startedAt,
                ended_at: record.endedAt,
                duration_seconds: record.durationSeconds,
                duration_formatted: record.durationFormatted,
                recorded_by: record.recordedBy
              },
              { onConflict: "id" }
            )
        )
          .then(async (res: any) => {
            if (res?.error) {
              return;
            }
            if (record.participants.length > 0) {
              await supabase.from("meeting_participants").insert(
                record.participants.map(p => ({
                  session_id: record.id,
                  peer_id: p.peerId,
                  user_id: p.userId,
                  name: p.name,
                  role: p.role,
                  is_me: p.isMe
                }))
              );
            }
            if (record.documentsUsed.length > 0) {
              await supabase.from("meeting_documents").insert(
                record.documentsUsed.map(d => ({
                  session_id: record.id,
                  doc_id: d.id,
                  name: d.name,
                  category: d.category
                }))
              );
            }
            if (record.notes.length > 0) {
              await supabase.from("meeting_notes").insert(
                record.notes.map(n => ({
                  session_id: record.id,
                  title: n.title,
                  assignee: n.assignee,
                  status: n.status
                }))
              );
            }
            if (record.chatMessages.length > 0) {
              await supabase.from("meeting_chat_messages").insert(
                record.chatMessages.map(m => ({
                  session_id: record.id,
                  sender: m.sender,
                  text: m.text
                }))
              );
            }
          })
          .catch(err => console.warn("Supabase meeting session sync failed:", err));
      }
    } catch (e) {
      console.error("Failed to store meeting history", e);
    }

    if (onMeetingEnded) {
      onMeetingEnded(record);
    }

    const isMeetingHost = hostedMeetInfo?.hostId === user?.id || isAdmin;
    const isLastParticipantExiting = otherActivePeersCount === 0;

    // Close the meeting room completely when the host ends or when all participants have exited
    if (isMeetingHost || isLastParticipantExiting) {
      const orgIdToClose = hostedMeetInfo?.orgId || activeOrg?.id || "default";
      try {
        localStorage.removeItem(`impacto_meet_chat_${orgIdToClose}`);
        localStorage.removeItem(`impacto_active_hosted_meet_${orgIdToClose}`);
      } catch (e) {}

      if (isSupabaseConfigured && (hostedMeetInfo?.meetingId || record.id)) {
        Promise.resolve(
          supabase
            .from("meetings")
            .update({ status: "completed", ended_at: endedTime })
            .eq("id", hostedMeetInfo?.meetingId || record.id)
        ).catch(() => {});
      }

      fetch("/api/meet/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: orgIdToClose })
      }).catch(() => {});

      try {
        const bc = new BroadcastChannel(`impacto_org_meet_bus_${orgIdToClose}`);
        bc.postMessage({ type: "HOSTED_MEET_ENDED" });
        bc.close();
      } catch (e) {}

      if (isSupabaseConfigured && orgIdToClose !== "default") {
        try {
          const orgBus = supabase.channel(`impacto_org_meet_bus_${orgIdToClose}`);
          orgBus.subscribe((status: string) => {
            if (status === "SUBSCRIBED") {
              orgBus.send({
                type: "broadcast",
                event: "meet_bus",
                payload: { type: "HOSTED_MEET_ENDED" }
              });
              setTimeout(() => supabase.removeChannel(orgBus), 1000);
            }
          });
        } catch (e) {}
      }

      if (onHostedMeetEnded) {
        onHostedMeetEnded();
      }
    }

    onClose();
  };

  // Compile combined participant list: ONLY Local User + Actively Connected Remote Peers
  const allParticipants = useMemo(() => {
    const myRole = guestUser
      ? "Guest"
      : activeMember?.role || (isAdmin ? "Host" : "Participant");
    const list: PeerParticipant[] = [
      {
        peerId: myPeerId,
        userId: effectiveUser?.id || "me",
        name: resolvedDisplayName,
        role: myRole,
        isMe: true,
        mic: micOn,
        video: videoOn,
        speaking: isSpeaking,
        handRaised,
        deafened: isDeafened,
        stream: localStream || undefined
      }
    ];

    const seen = new Set<string>([myPeerId]);

    // Add active connected peers (prevent duplicate peerIds or echo of local user)
    Object.values(remotePeers).forEach((p: PeerParticipant) => {
      if (p && p.peerId && !seen.has(p.peerId) && !p.isMe && p.peerId !== myPeerId) {
        seen.add(p.peerId);
        list.push(p);
      }
    });

    return list;
  }, [myPeerId, effectiveUser?.id, resolvedDisplayName, activeMember?.role, guestUser, isAdmin, micOn, videoOn, isSpeaking, handRaised, isDeafened, localStream, remotePeers]);

  // Compute adaptive Google Meet grid layout class
  const gridLayoutClass = useMemo(() => {
    const count = allParticipants.length;
    if (count <= 1) return "grid-cols-1 max-w-4xl mx-auto";
    if (count === 2) return "grid-cols-1 sm:grid-cols-2 max-w-5xl mx-auto";
    if (count <= 4) return "grid-cols-1 sm:grid-cols-2 max-w-5xl mx-auto";
    if (count <= 6) return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
    return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";
  }, [allParticipants.length]);

  const toggleSidePanel = (panel: "chat" | "docs" | "participants" | "agenda") => {
    setSidePanel(prev => (prev === panel ? null : panel));
  };

  if (!open) return null;

  if (!videoAccess.allowed) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200 font-sans">
        <div className="relative max-w-lg w-full bg-white/80 dark:bg-slate-900/85 backdrop-blur-2xl border border-white/60 dark:border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl text-center flex flex-col items-center">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mb-4 shadow-3xs">
            <Lock className="h-7 w-7" />
          </div>

          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-100/80 dark:bg-emerald-950/80 px-3 py-1 rounded-full border border-emerald-300 dark:border-emerald-800 mb-2">
            Growth & Pro Feature
          </span>

          <h3 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white">
            Live Video Meetings Locked
          </h3>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 max-w-sm leading-relaxed">
            Hosting and joining live multi-peer video meetings requires a Growth or Pro plan. All your records, chats, and files remain safely preserved in the system.
          </p>

          <div className="w-full mt-6 bg-white/70 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-4 rounded-2xl text-left space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-bold text-xs text-slate-900 dark:text-white block">Growth Plan</span>
                <span className="text-[10px] font-mono text-slate-500">($10 USD / month)</span>
              </div>
              <div className="text-right">
                <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">14,200 RWF</span>
                <span className="text-[10px] font-mono text-slate-500 block">/ month</span>
              </div>
            </div>
            <div className="h-px bg-slate-200 dark:bg-slate-700" />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-bold text-xs text-slate-900 dark:text-white block">Pro Plan</span>
                <span className="text-[10px] font-mono text-slate-500">($25 USD / month)</span>
              </div>
              <div className="text-right">
                <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">35,500 RWF</span>
                <span className="text-[10px] font-mono text-slate-500 block">/ month</span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-2.5 w-full">
            <a
              href="/dashboard/settings?tab=subscription"
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#156c45] hover:bg-[#115737] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition"
            >
              <span>Upgrade Workspace</span>
              <ArrowUpRight className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isMinimized) {
    return (
      <div className="fixed bottom-6 right-6 z-50 bg-[#1a1b1e]/95 backdrop-blur-md border border-[#3c4043] rounded-2xl shadow-2xl p-3.5 flex items-center gap-3 animate-in slide-in-from-bottom-4 text-white font-sans">
        {/* Dedicated audio elements for all remote peers to guarantee continuous voice communication */}
        <div className="hidden" aria-hidden="true">
          {(Object.values(remotePeers) as PeerParticipant[]).map((p: PeerParticipant) => {
            if (!p.stream || p.isMe || p.peerId === myPeerId) return null;
            return (
              <RemoteStreamAudio
                key={`remote-audio-min-${p.peerId}`}
                stream={p.stream}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#81c995] shrink-0" />
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-xs text-white truncate max-w-[150px]">
              {meetingName}
            </span>
            <span className="text-[10px] text-[#9aa0a6] font-mono truncate">
              {t("chat_meet.code_label", { defaultValue: "Code:" })} <strong className="text-[#81c995]">{hostedMeetInfo?.meetingCode || t("chat_meet.active", { defaultValue: "Active" })}</strong> • {t("chat_meet.in_call_count", { defaultValue: `${allParticipants.length} in call`, count: allParticipants.length })}
            </span>
          </div>
        </div>

        <div className="h-6 w-px bg-[#3c4043] shrink-0" />

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`p-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              micOn
                ? "bg-[#3c4043] text-white hover:bg-[#4a4d52]"
                : "bg-[#ea4335]/20 text-[#f28b82] border border-[#ea4335]/30"
            }`}
            title={micOn ? t("chat_meet.mute_mic", { defaultValue: "Mute Microphone" }) : t("chat_meet.unmute_mic", { defaultValue: "Unmute Microphone" })}
          >
            {micOn ? <Mic className="h-4 w-4 text-[#81c995]" /> : <MicOff className="h-4 w-4 text-[#f28b82]" />}
          </button>

          <button
            type="button"
            onClick={handleToggleVideo}
            className={`p-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              videoOn
                ? "bg-[#3c4043] text-white hover:bg-[#4a4d52]"
                : "bg-[#ea4335]/20 text-[#f28b82] border border-[#ea4335]/30"
            }`}
            title={videoOn ? t("chat_meet.turn_camera_off", { defaultValue: "Turn Camera Off" }) : t("chat_meet.turn_camera_on", { defaultValue: "Turn Camera On" })}
          >
            {videoOn ? <Video className="h-4 w-4 text-[#81c995]" /> : <VideoOff className="h-4 w-4 text-[#f28b82]" />}
          </button>

          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="p-2 rounded-xl bg-[#81c995] hover:bg-[#a8dab5] text-[#0d2818] font-bold transition cursor-pointer flex items-center gap-1 text-xs shadow-sm"
            title={t("chat_meet.maximize_tooltip", { defaultValue: "Maximize meeting back to full screen" })}
          >
            <Maximize2 className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline font-bold">{t("chat_meet.expand", { defaultValue: "Expand" })}</span>
          </button>

          <button
            type="button"
            onClick={handleLeaveCall}
            className="p-2 rounded-xl bg-[#ea4335] hover:bg-[#f28b82] text-white font-bold transition cursor-pointer"
            title={t("chat_meet.leave_meeting", { defaultValue: "Leave Meeting" })}
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#121316] text-[#e3e3e3] flex flex-col overflow-hidden select-none animate-in fade-in duration-200 font-sans">
      
      {/* Dedicated audio elements for all remote peers to guarantee continuous voice communication */}
      <div className="hidden" aria-hidden="true">
        {(Object.values(remotePeers) as PeerParticipant[]).map((p: PeerParticipant) => {
          if (!p.stream || p.isMe || p.peerId === myPeerId) return null;
          return (
            <RemoteStreamAudio
              key={`remote-audio-tag-${p.peerId}`}
              stream={p.stream}
              onAudioBlocked={setAudioPlaybackBlocked}
            />
          );
        })}
      </div>

      {/* GOOGLE MEET MINIMAL TOP BAR */}
      <div className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-[#2d2e31] bg-[#1a1b1e] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#81c995] shrink-0" />
            {isEditingTitle ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setIsEditingTitle(false);
                  broadcastSignalingMessage({
                    type: "UPDATE_MEETING_TITLE",
                    fromPeerId: myPeerId,
                    title: meetingName
                  });
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={meetingName}
                  onChange={(e) => setMeetingName(e.target.value)}
                  onBlur={() => {
                    setIsEditingTitle(false);
                    broadcastSignalingMessage({
                      type: "UPDATE_MEETING_TITLE",
                      fromPeerId: myPeerId,
                      title: meetingName
                    });
                  }}
                  autoFocus
                  className="bg-[#282a2d] border border-[#81c995] text-white text-xs font-semibold px-2 py-1 rounded outline-none"
                />
              </form>
            ) : (
              <div className="flex items-center gap-1.5 truncate">
                <span className="font-semibold text-sm text-[#f1f3f4] truncate">
                  {meetingName}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsEditingTitle(true)}
                    className="p-1 rounded hover:bg-[#282a2d] text-[#9aa0a6] hover:text-white transition"
                    title={t("chat_meet.edit_meeting_title", { defaultValue: "Edit meeting title" })}
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
            <span className="text-xs text-[#9aa0a6] font-mono shrink-0 hidden sm:inline">
              | #{channelName}
            </span>
          </div>

          {/* Real-time Connection Status Indicator Badge */}
          {connectionStatus === "connected" ? (
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#81c995] bg-[#133020] px-2.5 py-0.5 rounded-full border border-[#1e4620] shrink-0"
              title={`Signaling: Supabase ${supaHealth}, WebSocket ${wsHealth}`}
            >
              <Wifi className="h-3 w-3 text-[#81c995]" />
              <span>{t("chat_meet.connected", { defaultValue: "Connected" })}</span>
            </span>
          ) : connectionStatus === "connecting" ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/30 shrink-0">
              <RefreshCw className="h-3 w-3 animate-spin" />
              <span>{t("chat_meet.connecting", { defaultValue: "Connecting..." })}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-400 bg-rose-500/10 px-2.5 py-0.5 rounded-full border border-rose-500/30 shrink-0">
              <WifiOff className="h-3 w-3 text-rose-400" />
              <span>{t("chat_meet.disconnected", { defaultValue: "Disconnected" })}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hostedMeetInfo?.meetingCode && (
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#282a2d] border border-[#3c4043] text-xs font-mono">
              <span className="text-[#9aa0a6] text-[10px] uppercase font-sans font-semibold">{t("chat_meet.code_label", { defaultValue: "Code:" })}</span>
              <span className="text-white font-bold tracking-wider">{hostedMeetInfo.meetingCode}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(hostedMeetInfo.meetingCode!);
                  addToast(t("chat_meet.code_copied", { defaultValue: `Meeting code ${hostedMeetInfo.meetingCode} copied to clipboard`, code: hostedMeetInfo.meetingCode }), "success");
                }}
                className="p-1 rounded hover:bg-[#3c4043] text-[#9aa0a6] hover:text-white transition cursor-pointer"
                title={t("chat_meet.copy_code_tooltip", { defaultValue: "Copy meeting code" })}
              >
                <Copy className="h-3 w-3 text-[#81c995]" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const targetOrgId = hostedMeetInfo?.orgId || activeOrg?.id || "default";
              const codeParam = hostedMeetInfo?.meetingCode ? `&code=${encodeURIComponent(hostedMeetInfo.meetingCode)}` : "";
              const meetingUrl = `${window.location.origin}/meet?org=${targetOrgId}${codeParam}`;
              navigator.clipboard.writeText(meetingUrl).then(() => {
                addToast(t("chat_meet.link_copied", { defaultValue: "Meeting link copied to clipboard" }), "success");
              }).catch(() => {
                addToast(t("chat_meet.link_copy_failed", { defaultValue: "Failed to copy link" }), "error");
              });
            }}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#282a2d] hover:bg-[#3c4043] text-xs font-medium text-[#e3e3e3] border border-[#3c4043] transition cursor-pointer"
            title={t("chat_meet.copy_link_tooltip", { defaultValue: "Copy meeting link to share with organization members" })}
          >
            <Copy className="h-3.5 w-3.5 text-[#81c995]" />
            <span>{t("chat_meet.copy_link", { defaultValue: "Copy Link" })}</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs font-mono text-[#9aa0a6]">
            <Clock className="h-3.5 w-3.5" />
            <span>{formattedDuration}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1.5 rounded-full hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white transition cursor-pointer"
            title={t("chat_meet.minimize_tooltip", { defaultValue: "Minimize meeting to access system and read docs" })}
          >
            <Minus className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleLeaveCall}
            className="p-1.5 rounded-full hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white transition cursor-pointer"
            title={t("chat_meet.leave_meeting", { defaultValue: "Leave Meeting" })}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* AUDIO AUTOPLAY UNLOCK BANNER FOR SAFARI / MOBILE BROWSERS */}
      {audioPlaybackBlocked && (
        <div className="px-4 sm:px-6 py-2 bg-amber-950/80 border-b border-amber-800/70 text-amber-100 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="break-words">{t("chat_meet.audio_blocked_banner", { defaultValue: "Your browser paused incoming meeting audio. Tap to unlock room sound." })}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              document.querySelectorAll("audio, video").forEach((el: any) => {
                if (el !== localVideoRef.current) {
                  el.play?.().catch(() => {});
                }
              });
              setAudioPlaybackBlocked(false);
            }}
            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition cursor-pointer shrink-0"
          >
            {t("chat_meet.enable_call_audio", { defaultValue: "Enable Call Audio" })}
          </button>
        </div>
      )}

      {/* CONNECTION-STATUS & HANDSHAKE MONITOR BANNER */}
      {handshakeAlert && (
        <div
          role="alert"
          className={`px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 ${
            handshakeAlert.kind === "failed" || handshakeAlert.kind === "offline"
              ? "bg-rose-950/70 border-rose-800/70 text-rose-100"
              : "bg-amber-950/70 border-amber-800/70 text-amber-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle
              className={`h-4 w-4 shrink-0 ${
                handshakeAlert.kind === "failed" || handshakeAlert.kind === "offline"
                  ? "text-rose-400"
                  : "text-amber-400"
              }`}
            />
            <div className="min-w-0 break-words">
              <span className="font-semibold">{handshakeAlert.title}: </span>
              <span className="opacity-90">{handshakeAlert.detail}</span>
            </div>
          </div>
          {handshakeAlert.peerIds.length > 0 && (
            <button
              type="button"
              onClick={handleRetryHandshake}
              disabled={isRetryingHandshake}
              className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRetryingHandshake ? "animate-spin" : ""}`} />
              <span>{isRetryingHandshake ? t("chat_meet.retrying", { defaultValue: "Retrying..." }) : t("chat_meet.retry_handshake", { defaultValue: "Retry Handshake" })}</span>
            </button>
          )}
        </div>
      )}

      {/* MAIN VIEWPORT: VIDEO STAGE + OPTIONAL SLIDE-OUT PANEL */}
      <div className="flex-1 flex overflow-hidden min-h-0 bg-[#121316]">
        
        {/* VIDEO GRID STAGE */}
        <div className="flex-1 flex flex-col p-3 sm:p-5 overflow-y-auto min-h-0">
          {activeDisplayDoc ? (
            /* Split View: Active Document (Read Mode / Presentation) + Participant filmstrip */
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              <div className="flex-1 bg-[#1e1f20] border border-[#2d2e31] rounded-2xl p-5 overflow-y-auto text-xs text-[#e3e3e3] shadow-md flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-[#2d2e31] pb-3 text-xs flex-wrap gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className={`p-2 rounded-xl ${sharedDoc ? "bg-[#133020] text-[#81c995] border border-[#1e4620]" : "bg-[#1e293b] text-sky-400 border border-sky-800"}`}>
                          {sharedDoc ? <FileText className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                            {sharedDoc ? (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-[#81c995] shrink-0" />
                                <span className="text-[#81c995] break-words">{t("chat_meet.presenting_to_all", { defaultValue: "Simultaneously Presenting to All Participants" })}</span>
                              </>
                            ) : (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                                <span className="text-sky-400 break-words">{t("chat_meet.read_mode_viewing", { defaultValue: "Read Mode (Viewing in Meeting)" })}</span>
                              </>
                            )}
                          </span>
                          <h4 className="font-bold text-sm text-white mt-0.5 truncate">{activeDisplayDoc.name}</h4>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-[#9aa0a6] font-mono hidden md:inline">
                          {activeDisplayDoc.category || t("chat_meet.general_document", { defaultValue: "General Document" })}
                        </span>
                        <select
                          value={activeDisplayDoc.id}
                          onChange={(e) => {
                            const target = availableDocs.find(d => d.id === e.target.value);
                            if (target) {
                              if (sharedDoc) {
                                handleSelectDoc(target);
                              } else {
                                setViewingDoc(target);
                              }
                            }
                          }}
                          className="bg-[#282a2d] border border-[#3c4043] text-xs text-white rounded-lg px-2 py-1 outline-none focus:border-[#81c995] cursor-pointer max-w-[150px] sm:max-w-[200px] truncate"
                          title={t("chat_meet.select_doc_tooltip", { defaultValue: "Select document from current documents list" })}
                        >
                          {availableDocs.map(d => (
                            <option key={d.id} value={d.id} className="bg-[#1e1f20] text-white">
                              {d.name}
                            </option>
                          ))}
                        </select>

                        {!sharedDoc && viewingDoc && (
                          <button
                            type="button"
                            onClick={() => handleSelectDoc(viewingDoc)}
                            className="px-2.5 py-1 rounded-lg bg-[#81c995] hover:bg-[#68b67f] text-xs font-bold text-[#121316] transition flex items-center gap-1 cursor-pointer shrink-0"
                            title={t("chat_meet.broadcast_doc_tooltip", { defaultValue: "Broadcast this document to all meeting participants" })}
                          >
                            <Share2 className="h-3 w-3 shrink-0" />
                            <span>{t("chat_meet.present_to_all", { defaultValue: "Present to All" })}</span>
                          </button>
                        )}

                        {sharedDoc ? (
                          <button
                            type="button"
                            onClick={handleStopPresentingDoc}
                            className="px-2.5 py-1 rounded-lg bg-[#282a2d] hover:bg-rose-500/20 hover:text-rose-300 text-xs font-semibold text-[#e3e3e3] border border-[#3c4043] transition cursor-pointer shrink-0"
                          >
                            {t("chat_meet.stop_presenting", { defaultValue: "Stop Presenting" })}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleCloseReadMode}
                            className="px-2.5 py-1 rounded-lg bg-[#282a2d] hover:bg-slate-700 text-xs font-semibold text-[#e3e3e3] border border-[#3c4043] transition cursor-pointer flex items-center gap-1 shrink-0"
                          >
                            <X className="h-3 w-3 shrink-0" />
                            <span>{t("chat_meet.exit_reader", { defaultValue: "Exit Reader" })}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 text-xs leading-relaxed text-[#c4c7c5] whitespace-pre-wrap select-text overflow-y-auto max-h-[500px]">
                      {(() => {
                        if (!activeDisplayDoc.content && !activeDisplayDoc.file_url) {
                          return (
                            <div className="p-8 text-center flex flex-col items-center justify-center gap-2 text-slate-400">
                              <FileText className="h-10 w-10 text-emerald-500 opacity-60" />
                              <h4 className="font-bold text-white text-sm">{activeDisplayDoc.name}</h4>
                              <p className="text-xs text-slate-400">{t("chat_meet.official_doc_registry", { defaultValue: "Official document stored in organization registry." })}</p>
                            </div>
                          );
                        }

                        // 1. Spreadsheet JSON array
                        if (activeDisplayDoc.file_type === "excel" || (activeDisplayDoc.content && activeDisplayDoc.content.trim().startsWith("["))) {
                          try {
                            const grid: string[][] = JSON.parse(activeDisplayDoc.content);
                            if (Array.isArray(grid) && grid.length > 0) {
                              return (
                                <div className="overflow-x-auto border border-[#3c4043] rounded-xl bg-[#121316]">
                                  <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                      <tr className="bg-[#282a2d] border-b border-[#3c4043] text-white">
                                        <th className="p-2 border-r border-[#3c4043] text-center w-8 text-[10px] font-mono">#</th>
                                        {grid[0]?.map((col, idx) => (
                                          <th key={idx} className="p-2 border-r border-[#3c4043] font-bold text-[11px] uppercase tracking-wider">
                                            {col || `${t("doc_office.col_short", { defaultValue: "Col" })} ${idx + 1}`}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {grid.slice(1).map((row, rIdx) => (
                                        <tr key={rIdx} className="border-b border-[#2d2e31] hover:bg-[#1e1f20]">
                                          <td className="p-2 border-r border-[#3c4043] text-center font-mono text-[10px] text-[#9aa0a6]">
                                            {rIdx + 1}
                                          </td>
                                          {row.map((cell, cIdx) => (
                                            <td key={cIdx} className="p-2 border-r border-[#3c4043] text-[#e3e3e3]">
                                              {cell}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }
                          } catch (e) {}
                        }

                        // 2. HTML formatted document
                        if (activeDisplayDoc.content && /<[a-z][\s\S]*>/i.test(activeDisplayDoc.content)) {
                          return (
                            <div
                              className="prose prose-invert max-w-none text-xs leading-relaxed text-[#e3e3e3]"
                              dangerouslySetInnerHTML={{ __html: activeDisplayDoc.content }}
                            />
                          );
                        }

                        // 3. Plain text document
                        if (activeDisplayDoc.content && activeDisplayDoc.content.trim()) {
                          return (
                            <div className="whitespace-pre-wrap leading-relaxed text-xs text-[#e3e3e3] font-sans">
                              {activeDisplayDoc.content}
                            </div>
                          );
                        }

                        // 4. File URL with download button
                        return (
                          <div className="p-6 bg-[#282a2d] rounded-2xl border border-[#3c4043] flex flex-col items-center justify-center text-center gap-3">
                            <FileText className="h-10 w-10 text-[#81c995]" />
                            <div>
                              <h4 className="font-bold text-sm text-white">{activeDisplayDoc.name}</h4>
                              <p className="text-xs text-[#9aa0a6] mt-0.5">
                                {activeDisplayDoc.category || t("chat_meet.official_document", { defaultValue: "Official Document" })} • {t("chat_meet.uploaded_by", { defaultValue: "Uploaded by" })} {activeDisplayDoc.uploader_name || t("roles.admin", { defaultValue: "Admin" })}
                              </p>
                            </div>
                            {activeDisplayDoc.file_url && (
                              <a
                                href={activeDisplayDoc.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-4 py-2 rounded-xl bg-[#81c995] text-[#121316] font-bold text-xs hover:bg-[#68b67f] transition flex items-center gap-1.5"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>{t("chat_meet.download_review_file", { defaultValue: "Download & Review File" })}</span>
                              </a>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Attendee Video Strip under doc */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 h-32 shrink-0">
                {allParticipants.map((p, idx) => (
                  <div
                    key={`doc-strip-${p.peerId}-${idx}`}
                    className={`bg-[#1e1f20] rounded-xl border relative overflow-hidden flex items-center justify-center transition-all ${
                      p.speaking
                        ? "border-[#81c995] ring-2 ring-[#81c995]/50"
                        : "border-[#2d2e31]"
                    }`}
                  >
                    {p.isMe && localStream && videoOn ? (
                      <video
                        ref={handleLocalVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover transform scale-x-[-1]"
                      />
                    ) : p.stream && p.video ? (
                      <RemoteStreamVideo
                        stream={p.stream}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex items-center gap-2 z-10 p-2 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-[#282a2d] border border-[#3c4043] flex items-center justify-center font-bold text-xs text-[#e3e3e3] shrink-0">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="text-xs truncate max-w-[90px]">
                          <span className="font-medium block truncate text-[#f1f3f4]">{p.name}</span>
                          <span className="text-[10px] text-[#9aa0a6] block truncate">{p.role}</span>
                        </div>
                      </div>
                    )}

                    <div className="absolute bottom-2 left-2 z-20 bg-[#000000]/70 px-2 py-0.5 rounded text-[10px] text-[#f1f3f4] font-medium flex items-center gap-1 max-w-[85%] truncate">
                      <span className="truncate">{p.name}</span>
                      {p.isMe && <span className="shrink-0">({t("chat_meet.you", { defaultValue: "You" })})</span>}
                    </div>

                    <div className="absolute top-2 right-2 z-20">
                      {p.mic ? (
                        <div className="p-1 rounded-full bg-[#000000]/60 text-[#81c995]">
                          <Mic className="h-3 w-3" />
                        </div>
                      ) : (
                        <div className="p-1 rounded-full bg-[#000000]/60 text-[#f28b82]">
                          <MicOff className="h-3 w-3" />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Google Meet Responsive 16:9 Grid View */
            <div className={`grid gap-3 sm:gap-4 flex-1 items-center justify-center w-full ${gridLayoutClass}`}>
              {allParticipants.map((p, idx) => (
                <div
                  key={`meet-grid-${p.peerId}-${idx}`}
                  className={`bg-[#1e1f20] rounded-2xl border relative overflow-hidden flex flex-col items-center justify-center aspect-video w-full transition-all shadow-md group ${
                    p.speaking
                      ? "border-[#81c995] ring-2 ring-[#81c995]"
                      : "border-[#2d2e31]"
                  }`}
                >
                  {/* Local Video Stream */}
                  {p.isMe && videoOn && localStream ? (
                    <video
                      ref={handleLocalVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover transform scale-x-[-1]"
                    />
                  ) : p.stream && p.video ? (
                    /* Remote Peer Live Video Stream */
                    <RemoteStreamVideo
                      stream={p.stream}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    /* Avatar Fallback Tile */
                    <div className="flex flex-col items-center justify-center gap-3 p-4 min-w-0">
                      <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full bg-[#282a2d] border-2 border-[#3c4043] flex items-center justify-center text-2xl sm:text-3xl font-bold text-[#e3e3e3] shadow-inner shrink-0">
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="text-center min-w-0">
                        <span className="text-sm font-medium text-[#f1f3f4] block truncate">{p.name}</span>
                        {!p.video && (
                          <span className="text-[11px] text-[#9aa0a6] flex items-center justify-center gap-1 mt-0.5">
                            <VideoOff className="h-3 w-3 shrink-0" /> {t("chat_meet.camera_off", { defaultValue: "Camera off" })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Hand Raised Banner */}
                  {p.handRaised && (
                    <div className="absolute top-3 left-3 bg-[#fbbc04] text-[#202124] px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-md z-20">
                      <Hand className="h-3.5 w-3.5 shrink-0" />
                      <span>{t("chat_meet.hand_raised", { defaultValue: "Hand raised" })}</span>
                    </div>
                  )}

                  {/* Active Speaker Animated Ring & Badge */}
                  {p.speaking && (
                    <div className="absolute top-3 right-3 bg-[#000000]/70 border border-[#81c995] px-2 py-0.5 rounded-full flex items-center gap-1 text-[10px] text-[#81c995] font-semibold z-20">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#81c995] shrink-0" />
                      <span>{t("chat_meet.speaking", { defaultValue: "Speaking" })}</span>
                    </div>
                  )}

                  {/* Admin Kick Button on Participant Tile */}
                  {isAdmin && !p.isMe && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveParticipant(p.peerId, p.name);
                      }}
                      className="absolute top-3 right-3 z-30 p-1.5 rounded-lg bg-[#000000]/70 hover:bg-rose-600 text-slate-300 hover:text-white transition shadow-sm border border-[#3c4043] cursor-pointer"
                      title={t("chat_meet.remove_peer_tooltip", { defaultValue: `Remove ${p.name} from meeting`, name: p.name })}
                    >
                      <UserX className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {/* Bottom Name Label */}
                  <div className="absolute bottom-3 left-3 bg-[#000000]/75 backdrop-blur-md px-3 py-1 rounded-lg text-xs font-medium text-[#f1f3f4] flex items-center gap-2 border border-[#2d2e31] z-20 max-w-[75%]">
                    <span className="truncate max-w-[140px]">{p.name}</span>
                    {p.isMe && <span className="text-[10px] text-[#81c995] font-bold shrink-0">({t("chat_meet.you", { defaultValue: "You" })})</span>}
                  </div>

                  {/* Microphone Status Indicator */}
                  <div className="absolute bottom-3 right-3 bg-[#000000]/75 backdrop-blur-md p-1.5 rounded-lg border border-[#2d2e31] z-20">
                    {p.mic ? (
                      <Mic className="h-3.5 w-3.5 text-[#81c995]" />
                    ) : (
                      <MicOff className="h-3.5 w-3.5 text-[#f28b82]" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* GOOGLE MEET SIDE PANEL (Chat / People / Documents / Agenda) */}
        {sidePanel && (
          <div className="w-full sm:w-80 lg:w-96 shrink-0 border-l border-[#2d2e31] bg-[#1e1f20] flex flex-col min-h-0 text-[#e3e3e3] z-30">
            
            {/* Panel Header */}
            <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-[#2d2e31] bg-[#1a1b1e] min-w-0">
              <span className="font-medium text-sm text-[#f1f3f4] flex items-center gap-2 min-w-0 truncate">
                {sidePanel === "chat" && <MessageSquare className="h-4 w-4 text-[#81c995] shrink-0" />}
                {sidePanel === "participants" && <Users className="h-4 w-4 text-[#81c995] shrink-0" />}
                {sidePanel === "docs" && <FileText className="h-4 w-4 text-[#81c995] shrink-0" />}
                {sidePanel === "agenda" && <CheckCircle2 className="h-4 w-4 text-[#81c995] shrink-0" />}
                <span className="truncate">
                  {sidePanel === "chat" && t("chat_meet.in_call_messages", { defaultValue: "In-Call Messages" })}
                  {sidePanel === "participants" && `${t("chat_meet.people", { defaultValue: "People" })} (${allParticipants.length})`}
                  {sidePanel === "docs" && t("chat_meet.meeting_documents", { defaultValue: "Meeting Documents" })}
                  {sidePanel === "agenda" && t("chat_meet.agenda_minutes", { defaultValue: "Agenda & Minutes" })}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSidePanel(null)}
                className="p-1 rounded-full hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white transition cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Panel 1: Participants List */}
            {sidePanel === "participants" && (
              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
                {isAdmin && pendingAdmissions.length > 0 && (
                  <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-400">
                        {t("chat_meet.waiting_room_queue", { defaultValue: "Waiting Room Queue" })} ({pendingAdmissions.length})
                      </span>
                      <span className="text-[10px] text-amber-300">{t("chat_meet.approval_required", { defaultValue: "Approval Required" })}</span>
                    </div>
                    {pendingAdmissions.map(p => (
                      <div key={p.userId} className="flex flex-wrap items-center justify-between gap-2 bg-[#282a2d] p-2 rounded-lg border border-[#3c4043] text-xs min-w-0">
                        <div className="min-w-0">
                          <span className="font-bold text-white block truncate">{p.userName}</span>
                          <span className="text-[10px] text-[#9aa0a6] block truncate">{p.role}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdmitPeer(p.userId, p.userName)}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] transition cursor-pointer"
                          >
                            {t("chat_meet.admit", { defaultValue: "Admit" })}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclinePeer(p.userId, p.userName)}
                            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 font-bold text-[10px] transition cursor-pointer"
                          >
                            {t("chat_meet.decline", { defaultValue: "Decline" })}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold text-[#9aa0a6] uppercase tracking-wider">
                    {t("chat_meet.in_call", { defaultValue: "In Call" })} ({allParticipants.length})
                  </span>
                  <span className="text-[10px] text-[#81c995] bg-[#133020] px-2 py-0.5 rounded-full border border-[#1e4620]">
                    {t("chat_meet.active_joiners_only", { defaultValue: "Active Joiners Only" })}
                  </span>
                </div>
                 {allParticipants.map((p, idx) => (
                  <div
                    key={`in-call-peer-${p.peerId}-${idx}`}
                    className="p-2.5 rounded-xl bg-[#282a2d] border border-[#3c4043] flex items-center justify-between text-xs gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-full bg-[#3c4043] flex items-center justify-center font-bold text-xs text-white shrink-0">
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="font-medium block text-white truncate">
                          {p.name} {p.isMe && `(${t("chat_meet.you", { defaultValue: "You" })})`}
                        </span>
                        <span className="text-[10px] text-[#9aa0a6] block truncate">{p.role}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.handRaised && <Hand className="h-3.5 w-3.5 text-[#fbbc04]" />}

                      {/* Microphone Status Indicator */}
                      <span
                        className={`p-1 rounded-md flex items-center justify-center ${
                          p.mic ? "text-[#81c995] bg-[#133020]" : "text-[#f28b82] bg-[#371e1d]"
                        }`}
                        title={p.mic ? t("chat_meet.peer_mic_on", { defaultValue: `${p.name}'s microphone is ON`, name: p.name }) : t("chat_meet.peer_muted", { defaultValue: `${p.name} is MUTED`, name: p.name })}
                      >
                        {p.mic ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                      </span>

                      {/* Deafened / Audio Output Indicator */}
                      <span
                        className={`p-1 rounded-md flex items-center justify-center ${
                          p.deafened ? "text-[#f28b82] bg-[#371e1d]" : "text-[#81c995] bg-[#133020]"
                        }`}
                        title={p.deafened ? t("chat_meet.peer_deafened", { defaultValue: `${p.name} is DEAFENED (speakers muted)`, name: p.name }) : t("chat_meet.peer_listening", { defaultValue: `${p.name} is LISTENING (sound on)`, name: p.name })}
                      >
                        {p.deafened ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </span>

                      {/* Camera Status Indicator */}
                      <span
                        className={`p-1 rounded-md flex items-center justify-center ${
                          p.video ? "text-[#81c995] bg-[#133020]" : "text-[#f28b82] bg-[#371e1d]"
                        }`}
                        title={p.video ? t("chat_meet.peer_cam_on", { defaultValue: `${p.name}'s camera is ON`, name: p.name }) : t("chat_meet.peer_cam_off", { defaultValue: `${p.name}'s camera is DISABLED`, name: p.name })}
                      >
                        {p.video ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
                      </span>

                      {/* Host Actions for Remote Peer */}
                      {isAdmin && !p.isMe && (
                        <div className="flex items-center gap-1 ml-1">
                          <button
                            type="button"
                            onClick={() => {
                              broadcastSignalingMessage({
                                type: "REMOTE_MUTE_PEER",
                                targetPeerId: p.peerId
                              });
                              addToast(t("chat_meet.mute_sent_toast", { defaultValue: `Mute command sent to ${p.name}`, name: p.name }), "info");
                            }}
                            className="p-1 rounded bg-[#3c4043] hover:bg-[#4a4d52] text-[#f28b82] transition cursor-pointer"
                            title={t("chat_meet.remotely_mute_tooltip", { defaultValue: `Remotely mute ${p.name}`, name: p.name })}
                          >
                            <MicOff className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveParticipant(p.peerId, p.name)}
                            className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 border border-rose-500/30 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                            title={t("chat_meet.remove_peer_tooltip", { defaultValue: `Remove ${p.name} from meeting`, name: p.name })}
                          >
                            <UserX className="h-3 w-3" />
                            <span>{t("common.remove", { defaultValue: "Remove" })}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {isAdmin &&
                  isSameOrgAuthenticatedMember &&
                  members &&
                  members.filter((m) => !allParticipants.some((p) => p.userId === m.user_id)).length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[#3c4043] flex flex-col gap-2">
                      <span className="text-[11px] font-bold text-[#9aa0a6] uppercase tracking-wider">
                        {t("chat_meet.invite_allow_members", { defaultValue: "Invite / Allow Members to Join" })}
                      </span>
                      {members
                        .filter((m) => !allParticipants.some((p) => p.userId === m.user_id))
                        .slice(0, 5)
                        .map((mem, idx) => (
                          <div key={`invite-mem-${mem.id}-${idx}`} className="flex items-center justify-between gap-2 bg-[#282a2d] p-2 rounded-lg border border-[#3c4043] text-xs min-w-0">
                            <div className="min-w-0">
                              <span className="font-bold text-white block truncate">{mem.user?.full_name || t("roles.member", { defaultValue: "Member" })}</span>
                              <span className="text-[10px] text-[#9aa0a6] capitalize truncate block">{t(`roles.${mem.role}`, { defaultValue: mem.role })}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const memName = mem.user?.full_name || t("roles.member", { defaultValue: "Member" });
                                addToast(t("chat_meet.invitation_sent_toast", { defaultValue: `Invitation sent to ${memName} to join the meet.`, name: memName }), "success");
                              }}
                              className="px-2.5 py-1 rounded bg-[#81c995] hover:bg-[#a8dab5] text-[#0d2818] font-bold text-[10px] transition cursor-pointer shrink-0"
                            >
                              {t("chat_meet.allow_invite", { defaultValue: "Allow / Invite" })}
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
              </div>
            )}

            {/* Panel 2: In-Call Text Chat */}
            {sidePanel === "chat" && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-3 bg-[#131314] text-[11px] text-[#9aa0a6] border-b border-[#2d2e31] break-words">
                  {t("chat_meet.chat_ephemeral_notice", { defaultValue: "Messages can be seen only by people in the call and are deleted when the call ends." })}
                </div>
                <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3 min-h-0 text-xs">
                  {callMessages.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#9aa0a6] my-auto">
                      <MessageSquare className="h-8 w-8 text-[#3c4043] mb-2" />
                      <p className="text-xs font-semibold">{t("chat_meet.no_in_call_messages", { defaultValue: "No in-call messages" })}</p>
                      <p className="text-[11px] text-[#5f6368] mt-0.5 break-words">{t("chat_meet.send_message_prompt", { defaultValue: "Send a message to everyone in this meeting." })}</p>
                    </div>
                  ) : (
                    callMessages.map((msg, idx) => (
                      <div key={`meet-msg-${msg.id}-${idx}`} className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between text-[11px] text-[#9aa0a6]">
                          <span className="font-semibold text-[#81c995] truncate">{msg.sender}</span>
                          <span className="shrink-0">{msg.time}</span>
                        </div>
                        <p className="bg-[#282a2d] p-2.5 rounded-xl text-[#f1f3f4] break-words border border-[#3c4043]">
                          {msg.text}
                        </p>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>
                <form onSubmit={handleSendMessage} className="p-3 border-t border-[#2d2e31] flex gap-2 bg-[#1a1b1e]">
                  <input
                    type="text"
                    placeholder={t("chat_meet.send_message_placeholder", { defaultValue: "Send a message to everyone..." })}
                    value={inputMessage}
                    onChange={e => setInputMessage(e.target.value)}
                    className="flex-1 text-xs rounded-xl bg-[#282a2d] border border-[#3c4043] px-3 py-2 text-[#f1f3f4] outline-none focus:border-[#81c995] min-w-0"
                  />
                  <button
                    type="submit"
                    className="p-2 rounded-xl bg-[#81c995] hover:bg-[#68b67f] text-[#121316] transition cursor-pointer shrink-0"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}

            {/* Panel 3: Documents Review */}
            {sidePanel === "docs" && (
              <div className="flex-1 flex flex-col min-h-0 p-4 gap-3 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#9aa0a6] uppercase tracking-wider truncate">
                    {t("chat_meet.select_document", { defaultValue: "Select Document" })} ({availableDocs.length})
                  </span>
                  {sharedDoc && (
                    <span className="text-[10px] text-[#81c995] bg-[#133020] px-2 py-0.5 rounded-full border border-[#1e4620] shrink-0">
                      {t("chat_meet.one_active", { defaultValue: "1 Active" })}
                    </span>
                  )}
                </div>

                {/* Search input for current documents */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9aa0a6]" />
                  <input
                    type="text"
                    placeholder={t("chat_meet.filter_documents_placeholder", { defaultValue: "Filter documents..." })}
                    value={docSearchQuery}
                    onChange={e => setDocSearchQuery(e.target.value)}
                    className="w-full text-xs pl-8 pr-3 py-1.5 rounded-xl bg-[#282a2d] border border-[#3c4043] text-white placeholder-[#9aa0a6] outline-none focus:border-[#81c995]"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  {availableDocs.length === 0 ? (
                    <div className="p-6 text-center text-[#9aa0a6] rounded-xl bg-[#282a2d]/50 border border-[#3c4043] flex flex-col items-center justify-center">
                      <FileText className="h-8 w-8 text-[#5f6368] mb-2" />
                      <p className="text-xs font-semibold text-white">{t("chat_meet.no_docs_stored", { defaultValue: "No documents stored" })}</p>
                      <p className="text-[11px] text-[#9aa0a6] mt-1 break-words">
                        {t("chat_meet.no_docs_stored_desc", { defaultValue: "Create or upload documents in the Document Office to share them live during meetings." })}
                      </p>
                    </div>
                  ) : availableDocs.filter(d => {
                      if (!docSearchQuery.trim()) return true;
                      const q = docSearchQuery.toLowerCase();
                      return d.name.toLowerCase().includes(q) || (d.category && d.category.toLowerCase().includes(q));
                    }).length === 0 ? (
                    <div className="p-6 text-center text-[#9aa0a6] rounded-xl bg-[#282a2d]/30 border border-[#3c4043]">
                      <p className="text-xs font-medium">{t("chat_meet.no_matching_docs", { defaultValue: "No matching documents found" })}</p>
                    </div>
                  ) : (
                    availableDocs
                      .filter(d => {
                        if (!docSearchQuery.trim()) return true;
                        const q = docSearchQuery.toLowerCase();
                        return d.name.toLowerCase().includes(q) || (d.category && d.category.toLowerCase().includes(q));
                      })
                      .map((d, idx) => {
                        const isCurrentlyActive = sharedDoc?.id === d.id;
                        return (
                        <div
                          key={`meet-doc-${d.id}-${idx}`}
                          className={`p-3 rounded-xl border text-left text-xs transition flex flex-col gap-2 ${
                            isCurrentlyActive
                              ? "bg-[#133020] border-[#81c995] text-white"
                              : "bg-[#282a2d] border-[#3c4043] hover:border-[#81c995]/70 text-[#e3e3e3]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold block truncate text-white">{d.name}</span>
                              <span className="text-[10px] text-[#9aa0a6] block mt-0.5 truncate">{d.category || t("chat_meet.general_document", { defaultValue: "General Document" })}</span>
                            </div>
                            {isCurrentlyActive && (
                              <span className="text-[10px] bg-[#81c995] text-[#121316] font-bold px-2 py-0.5 rounded-full shrink-0">
                                {t("chat_meet.presenting_badge", { defaultValue: "Presenting" })}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-[#3c4043]/60 gap-1.5 flex-wrap">
                            <span className="text-[10px] text-[#9aa0a6]">
                              {t("chat_meet.by_author", { defaultValue: "By" })} {d.uploader_name || t("roles.admin", { defaultValue: "Admin" })}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Open in Read Mode for all attendees */}
                              <button
                                type="button"
                                onClick={() => handleOpenDocReadMode(d)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ${
                                  viewingDoc?.id === d.id && !isCurrentlyActive
                                    ? "bg-[#1e293b] text-sky-400 border border-sky-600"
                                    : "bg-[#282a2d] hover:bg-[#3c4043] text-[#e3e3e3]"
                                }`}
                                title={t("chat_meet.open_reader_tooltip", { defaultValue: "Open this document in reader mode" })}
                              >
                                <BookOpen className="h-3 w-3 shrink-0" />
                                <span>{viewingDoc?.id === d.id && !isCurrentlyActive ? t("chat_meet.reading", { defaultValue: "Reading" }) : t("chat_meet.read_mode", { defaultValue: "Read Mode" })}</span>
                              </button>

                              {/* Present to Everyone */}
                              {isCurrentlyActive ? (
                                <button
                                  type="button"
                                  onClick={handleStopPresentingDoc}
                                  className="px-2 py-1 rounded-lg bg-[#282a2d] hover:bg-rose-500/30 text-rose-300 text-[11px] font-semibold transition cursor-pointer"
                                >
                                  {t("chat_meet.stop", { defaultValue: "Stop" })}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSelectDoc(d)}
                                  className="px-2 py-1 rounded-lg bg-[#81c995] hover:bg-[#68b67f] text-[#121316] text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                                  title={t("chat_meet.broadcast_doc_tooltip", { defaultValue: "Broadcast this document to everyone in the meeting" })}
                                >
                                  <Share2 className="h-3 w-3 shrink-0" />
                                  <span>{t("chat_meet.present", { defaultValue: "Present" })}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Panel 4: Agenda & Minutes */}
            {sidePanel === "agenda" && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-2.5 min-h-0 text-xs">
                  {agendaPoints.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#9aa0a6] my-auto">
                      <CheckCircle2 className="h-8 w-8 text-[#3c4043] mb-2" />
                      <p className="text-xs font-semibold">{t("chat_meet.no_agenda_points", { defaultValue: "No agenda points" })}</p>
                      <p className="text-[11px] text-[#5f6368] mt-0.5 break-words">{t("chat_meet.add_talking_points_hint", { defaultValue: "Add talking points or action items below." })}</p>
                    </div>
                  ) : (
                    agendaPoints.map((pt, idx) => (
                      <div
                        key={`agenda-${pt.id}-${idx}`}
                        onClick={() => handleToggleAgendaStatus(pt.id)}
                        className={`p-3 rounded-xl border text-xs flex flex-col gap-1.5 cursor-pointer transition ${
                          pt.status === "completed"
                            ? "bg-[#133020] border-[#81c995] text-[#e3e3e3]"
                            : "bg-[#282a2d] border-[#3c4043] text-[#f1f3f4]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            {pt.status === "completed" ? (
                              <CheckCircle2 className="h-4 w-4 text-[#81c995] shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="h-4 w-4 text-[#9aa0a6] shrink-0 mt-0.5" />
                            )}
                            <span className={`font-medium break-words ${pt.status === "completed" ? "line-through text-[#9aa0a6]" : ""}`}>
                              {pt.title}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAgendaPoints(prev => prev.filter(p => p.id !== pt.id));
                            }}
                            className="text-[#9aa0a6] hover:text-rose-400 p-0.5 rounded transition cursor-pointer shrink-0"
                            title={t("chat_meet.remove_agenda_tooltip", { defaultValue: "Remove agenda point" })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#9aa0a6] pl-6">
                          <span className="truncate">{t("chat_meet.assignee_label", { defaultValue: "Assignee:" })} {pt.assignee}</span>
                          <span className="shrink-0">{pt.time}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleCreateAgendaPoint} className="p-3 border-t border-[#2d2e31] flex flex-col gap-2 bg-[#1a1b1e]">
                  <input
                    type="text"
                    placeholder={t("chat_meet.agenda_title_placeholder", { defaultValue: "Add talking point or task..." })}
                    value={newAgendaTitle}
                    onChange={e => setNewAgendaTitle(e.target.value)}
                    className="text-xs rounded-xl bg-[#282a2d] border border-[#3c4043] px-3 py-2 text-[#f1f3f4] outline-none focus:border-[#81c995]"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={t("chat_meet.assignee_placeholder", { defaultValue: "Assignee (e.g. Treasurer)..." })}
                      value={newAgendaAssignee}
                      onChange={e => setNewAgendaAssignee(e.target.value)}
                      className="flex-1 text-xs rounded-xl bg-[#282a2d] border border-[#3c4043] px-3 py-2 text-[#f1f3f4] outline-none focus:border-[#81c995] min-w-0"
                    />
                    <button
                      type="submit"
                      className="py-1.5 px-3 rounded-xl bg-[#81c995] hover:bg-[#68b67f] text-[#121316] text-xs font-bold transition cursor-pointer shrink-0"
                    >
                      {t("common.add", { defaultValue: "Add" })}
                    </button>
                  </div>
                </form>
              </div>
            )}

          </div>
        )}

      </div>

      {/* GOOGLE MEET FLOATING BOTTOM CONTROLS DOCK */}
      <div className="h-20 px-2 sm:px-8 border-t border-[#2d2e31] bg-[#1a1b1e] flex items-center justify-between gap-2 sm:gap-4 shrink-0 overflow-x-auto scrollbar-none">
        
        {/* Left Side: Meeting details & Audio Wave Indicator */}
        <div className="hidden sm:flex items-center gap-3 min-w-[200px]">
          <span className="text-xs font-medium text-[#f1f3f4] truncate">
            #{channelName}
          </span>
          {micOn ? (
            <div className="flex items-center gap-1 bg-[#133020] border border-[#1e4620] px-2 py-0.5 rounded-full text-[10px] text-[#81c995] shrink-0">
              <Volume2 className="h-3 w-3 shrink-0" />
              <span>{t("chat_meet.mic_on_label", { defaultValue: "Mic on" })}</span>
              <div className="flex items-center gap-0.5 ml-1">
                <span
                  className="w-1 bg-[#81c995] rounded-full transition-all duration-75"
                  style={{ height: `${Math.max(4, Math.min(14, (audioLevel / 100) * 14))}px` }}
                />
                <span
                  className="w-1 bg-[#81c995] rounded-full transition-all duration-75"
                  style={{ height: `${Math.max(6, Math.min(16, ((audioLevel * 1.3) / 100) * 16))}px` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-[#371e1d] border border-[#522927] px-2 py-0.5 rounded-full text-[10px] text-[#f28b82] shrink-0">
              <VolumeX className="h-3 w-3 shrink-0" />
              <span>{t("chat_meet.mic_muted_label", { defaultValue: "Mic muted" })}</span>
            </div>
          )}
        </div>

        {/* Center: Google Meet Circular Control Buttons */}
        <div className="flex items-center gap-2 sm:gap-3 mx-auto flex-wrap justify-center">
          {/* Microphone Toggle */}
          <button
            type="button"
            onClick={handleToggleMic}
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
              micOn
                ? "bg-[#3c4043] hover:bg-[#474a4d] text-white"
                : "bg-[#ea4335] hover:bg-[#d93025] text-white shadow-lg"
            }`}
            title={micOn ? t("chat_meet.turn_off_mic", { defaultValue: "Turn off microphone" }) : t("chat_meet.turn_on_mic", { defaultValue: "Turn on microphone" })}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>

          {/* Camera Toggle */}
          <button
            type="button"
            onClick={handleToggleVideo}
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
              videoOn
                ? "bg-[#3c4043] hover:bg-[#474a4d] text-white"
                : "bg-[#ea4335] hover:bg-[#d93025] text-white shadow-lg"
            }`}
            title={videoOn ? t("chat_meet.turn_off_camera", { defaultValue: "Turn off camera" }) : t("chat_meet.turn_on_camera", { defaultValue: "Turn on camera" })}
          >
            {videoOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>

          {/* Deafen / Mute Sound Toggle */}
          <button
            type="button"
            onClick={handleToggleDeafen}
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
              isDeafened
                ? "bg-[#ea4335] hover:bg-[#d93025] text-white shadow-lg"
                : "bg-[#3c4043] hover:bg-[#474a4d] text-white"
            }`}
            title={isDeafened ? t("chat_meet.undeafen_tooltip", { defaultValue: "Undeafen (unmute incoming audio)" }) : t("chat_meet.deafen_tooltip", { defaultValue: "Deafen (mute incoming audio)" })}
          >
            {isDeafened ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          {/* Screen Share */}
          <button
            type="button"
            onClick={handleToggleScreenShare}
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
              screenSharing
                ? "bg-[#81c995] text-[#121316] shadow-lg"
                : "bg-[#3c4043] hover:bg-[#474a4d] text-white"
            }`}
            title={screenSharing ? t("chat_meet.stop_presenting", { defaultValue: "Stop presenting" }) : t("chat_meet.present_now", { defaultValue: "Present now" })}
          >
            <Monitor className="h-5 w-5" />
          </button>

          {/* Raise Hand */}
          <button
            type="button"
            onClick={handleToggleHand}
            className={`h-11 w-11 sm:h-12 sm:w-12 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
              handRaised
                ? "bg-[#fbbc04] text-[#202124] shadow-lg"
                : "bg-[#3c4043] hover:bg-[#474a4d] text-white"
            }`}
            title={handRaised ? t("chat_meet.lower_hand", { defaultValue: "Lower hand" }) : t("chat_meet.raise_hand", { defaultValue: "Raise hand" })}
          >
            <Hand className="h-5 w-5" />
          </button>

          {/* Leave Call (Google Meet Red Capsule) */}
          <button
            type="button"
            onClick={handleLeaveCall}
            className="h-11 px-5 sm:h-12 sm:px-6 rounded-full bg-[#ea4335] hover:bg-[#d93025] text-white font-medium text-xs flex items-center gap-2 transition cursor-pointer shadow-md shrink-0"
            title={t("chat_meet.leave_call", { defaultValue: "Leave call" })}
          >
            <PhoneOff className="h-5 w-5 shrink-0" />
            <span className="hidden sm:inline">{t("chat_meet.leave_btn", { defaultValue: "Leave" })}</span>
          </button>
        </div>

        {/* Right Side: Google Meet Panels Dock */}
        <div className="flex items-center gap-2 min-w-[200px] justify-end">
          {/* People / Participants */}
          <button
            type="button"
            onClick={() => toggleSidePanel("participants")}
            className={`p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === "participants"
                ? "bg-[#81c995] text-[#121316]"
                : "hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white"
            }`}
            title={t("chat_meet.people", { defaultValue: "People" })}
          >
            <Users className="h-5 w-5" />
          </button>

          {/* In-Call Chat */}
          <button
            type="button"
            onClick={() => toggleSidePanel("chat")}
            className={`p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === "chat"
                ? "bg-[#81c995] text-[#121316]"
                : "hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white"
            }`}
            title={t("chat_meet.chat_with_everyone", { defaultValue: "Chat with everyone" })}
          >
            <MessageSquare className="h-5 w-5" />
          </button>

          {/* Meeting Documents */}
          <button
            type="button"
            onClick={() => toggleSidePanel("docs")}
            className={`p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === "docs"
                ? "bg-[#81c995] text-[#121316]"
                : "hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white"
            }`}
            title={t("chat_meet.meeting_documents", { defaultValue: "Meeting Documents" })}
          >
            <FileText className="h-5 w-5" />
          </button>

          {/* Agenda & Tasks */}
          <button
            type="button"
            onClick={() => toggleSidePanel("agenda")}
            className={`p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === "agenda"
                ? "bg-[#81c995] text-[#121316]"
                : "hover:bg-[#2d2e31] text-[#9aa0a6] hover:text-white"
            }`}
            title={t("chat_meet.agenda_action_items", { defaultValue: "Agenda & Action Items" })}
          >
            <CheckCircle2 className="h-5 w-5" />
          </button>
        </div>

      </div>

      {/* IN-APP CONFIRMATION MODAL FOR REMOVING PARTICIPANT */}
      {confirmRemovePeer && (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto bg-[#1e1f20] border border-[#3c4043] rounded-2xl shadow-2xl p-5 flex flex-col gap-4 text-[#f1f3f4]">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-500/20 text-rose-400 shrink-0">
                <UserX className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-white break-words">
                  {t("chat_meet.confirm_remove_title", { defaultValue: "Remove Participant" })}
                </h4>
                <p className="text-xs text-[#9aa0a6] mt-1 break-words">
                  {t("chat_meet.confirm_remove_desc", { defaultValue: `Remove ${confirmRemovePeer.name} from the meeting?`, name: confirmRemovePeer.name })}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#2d2e31]">
              <button
                type="button"
                onClick={() => setConfirmRemovePeer(null)}
                className="px-3.5 py-1.5 rounded-xl bg-[#282a2d] hover:bg-[#3c4043] text-xs font-semibold text-[#e3e3e3] transition cursor-pointer"
              >
                {t("common.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                onClick={executeRemoveParticipant}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition cursor-pointer"
              >
                {t("common.remove", { defaultValue: "Remove" })}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
