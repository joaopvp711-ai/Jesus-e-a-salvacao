import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  MessageSquare, 
  Video, 
  Phone, 
  Users, 
  Plus, 
  Send, 
  Mic, 
  X, 
  Menu, 
  Hash, 
  Lock, 
  Paperclip, 
  Smile,
  LogOut,
  User as UserIcon,
  PhoneOff,
  MicOff,
  VideoOff,
  Share2,
  Shield,
  Download,
  FileText,
  Bell,
  BellOff,
  Volume2,
  Play,
  Pause,
  Sparkles,
  Wand2,
  Loader2
} from 'lucide-react';
import { useSocket } from './hooks/useSocket';
import { useWebRTC } from './hooks/useWebRTC';
import { useNotifications } from './hooks/useNotifications';
import { GoogleGenAI } from "@google/genai";
import { Message, Room, CallType, User, Contact } from './types';
import { cn } from './lib/utils';
import CryptoJS from 'crypto-js';

// Simple E2EE key for the demo - in a real app, this would be negotiated per room
const ROOM_KEY = "anon-call-secret-key";

// Voice Message Component
const VoiceMessage = ({ content, isMe }: { content: string; isMe: boolean }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  const togglePlay = () => {
    if (!audioRef.current) return;
    
    // Resume audio context
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const onTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const onLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const onEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const formatTime = (time: number) => {
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex items-center gap-3 min-w-[240px] py-1">
      <button 
        type="button"
        onClick={togglePlay}
        className={cn(
          "w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90",
          isMe ? "bg-black/10 text-black hover:bg-black/20" : "bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20"
        )}
      >
        {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
      </button>
      
      <div className="flex-1 space-y-1">
        <div className="relative h-1 bg-black/10 rounded-full overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${(currentTime / (duration || 1)) * 100}%` }}
            className={cn("absolute top-0 left-0 h-full", isMe ? "bg-black/40" : "bg-emerald-500")}
          />
        </div>
        <div className="flex justify-between items-center">
          <span className={cn("text-[9px] font-black uppercase tracking-widest", isMe ? "text-black/40" : "text-emerald-500/60")}>
            {isPlaying ? formatTime(currentTime) : formatTime(duration)}
          </span>
          <Mic className={cn("w-3 h-3", isMe ? "text-black/20" : "text-emerald-500/30")} />
        </div>
      </div>
      
      <audio 
        ref={audioRef}
        src={content}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={onLoadedMetadata}
        onEnded={onEnded}
        className="hidden"
      />
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('anon_user');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      console.error("Failed to parse user from localStorage", e);
      return null;
    }
  });
  const [tempUsername, setTempUsername] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [contactCode, setContactCode] = useState('');
  const [isPrivateRoom, setIsPrivateRoom] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [callType, setCallType] = useState<CallType>('video');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [visualizerData, setVisualizerData] = useState<number[]>(new Array(20).fill(0));
  const [toast, setToast] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [editingImage, setEditingImage] = useState<{ name: string; data: string } | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [isEditingAI, setIsEditingAI] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const [showDebug, setShowDebug] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [mediaPermissions, setMediaPermissions] = useState<{ mic: string; camera: string }>({ mic: 'unknown', camera: 'unknown' });
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedOutputId, setSelectedOutputId] = useState<string>('default');
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const visualizerRequestRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  
  const { socket, connected } = useSocket();
  const { permission, requestPermission } = useNotifications(user?.id);
  const { 
    startCall, 
    answerCall, 
    endCall, 
    remoteStream, 
    isCalling, 
    incomingCall, 
    callActive,
    setIncomingCall 
  } = useWebRTC(socket, localStream);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Intercept console logs for mobile debugging
    const originalLog = console.log;
    const originalError = console.error;

    console.log = (...args) => {
      setDebugLogs(prev => [...prev.slice(-49), `[LOG] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}`]);
      originalLog.apply(console, args);
    };

    console.error = (...args) => {
      setDebugLogs(prev => [...prev.slice(-49), `[ERR] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}`]);
      originalError.apply(console, args);
    };

    return () => {
      console.log = originalLog;
      console.error = originalError;
    };
  }, []);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      console.log("Setting local stream to video element");
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isCalling, callActive]);

  useEffect(() => {
    if (remoteStream) {
      console.log("Remote stream state changed, checking refs...");
      const attachStream = async () => {
        if (remoteVideoRef.current) {
          console.log("Attaching remote stream to video element");
          remoteVideoRef.current.srcObject = remoteStream;
          try {
            await remoteVideoRef.current.play();
          } catch (err) {
            console.warn("Auto-play for video failed:", err);
          }
        }
        if (remoteAudioRef.current) {
          console.log("Attaching remote stream to audio element");
          remoteAudioRef.current.srcObject = remoteStream;
          try {
            await remoteAudioRef.current.play();
          } catch (err) {
            console.warn("Auto-play for audio failed:", err);
          }
        }
      };
      attachStream();
    }
  }, [remoteStream, isCalling, callActive]);

  useEffect(() => {
    if (connected && user) {
      fetchPublicRooms();
      fetchContacts();
    }
  }, [connected, user]);

  const fetchContacts = async () => {
    if (!user) return;
    const res = await fetch(`/api/contacts/${user.id}`);
    const data = await res.json();
    setContacts(data);
  };

  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (message: Message) => {
      if (activeRoom && message.room_id === activeRoom.id) {
        try {
          const bytes = CryptoJS.AES.decrypt(message.content, ROOM_KEY);
          const decryptedContent = bytes.toString(CryptoJS.enc.Utf8);
          setMessages(prev => [...prev, { ...message, content: decryptedContent || message.content }]);
        } catch (e) {
          setMessages(prev => [...prev, message]);
        }
      } else if (message.sender_id !== socket.id) {
        // Show in-app notification for messages in other rooms
        showToast(`New message from ${message.sender_name}`);
      }
    };

    const handleHistory = (history: Message[]) => {
      const decryptedHistory = history.map(msg => {
        try {
          const bytes = CryptoJS.AES.decrypt(msg.content, ROOM_KEY);
          const decryptedContent = bytes.toString(CryptoJS.enc.Utf8);
          return { ...msg, content: decryptedContent || msg.content };
        } catch (e) {
          return msg;
        }
      });
      setMessages(decryptedHistory);
    };

    socket.on('new-message', handleNewMessage);
    socket.on('message-history', handleHistory);
    socket.on('online-users', (userIds: string[]) => {
      setOnlineUserIds(userIds);
    });

    // OAuth Message Listener
    const handleOAuthMessage = (event: MessageEvent) => {
      console.log("Received message from origin:", event.origin);
      
      // Basic origin check - in production you'd want to be more specific
      if (!event.origin.includes('run.app') && !event.origin.includes('localhost')) {
        console.warn("Ignored message from untrusted origin:", event.origin);
        return;
      }

      const { type, user: userData, error } = event.data;

      if (type === 'OAUTH_AUTH_SUCCESS') {
        console.log("OAuth Success! User data:", userData);
        setUser(userData);
        localStorage.setItem('anon_user', JSON.stringify(userData));
        setIsAuthLoading(false);
        setAuthError(null);
        showToast("Successfully signed in with Google!");
      } else if (type === 'OAUTH_AUTH_ERROR') {
        console.error("OAuth Error received:", error);
        setAuthError(error || "Authentication failed");
        setIsAuthLoading(false);
        showToast("Google Sign-In failed.");
      }
    };

    window.addEventListener('message', handleOAuthMessage);

    if (user) {
      socket.emit('register-user', user.id);
    }

    return () => {
      socket.off('new-message');
      socket.off('message-history');
      socket.off('online-users');
      window.removeEventListener('message', handleOAuthMessage);
    };
  }, [socket, activeRoom, user]);

  const fetchPublicRooms = async () => {
    const res = await fetch('/api/rooms/public');
    const data = await res.json();
    setRooms(data);
  };

  const handleGoogleLogin = async () => {
    console.log("Initiating Google Login...");
    setIsAuthLoading(true);
    setAuthError(null);

    try {
      const res = await fetch('/api/auth/google/url');
      if (!res.ok) throw new Error("Failed to get auth URL from server");
      
      const { url } = await res.json();
      console.log("Opening OAuth popup with URL:", url);

      const width = 500;
      const height = 600;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;

      const popup = window.open(
        url,
        'google_oauth',
        `width=${width},height=${height},left=${left},top=${top},status=no,menubar=no,toolbar=no`
      );

      if (!popup) {
        setIsAuthLoading(false);
        setAuthError("Popup blocked. Please allow popups for this site.");
        showToast("Popup blocked! Please enable popups.");
        return;
      }

      // Monitor popup closure
      const timer = setInterval(() => {
        if (popup.closed) {
          clearInterval(timer);
          console.log("OAuth popup closed by user or system");
          // Give it a second to see if we got a message before resetting loading state
          setTimeout(() => {
            setIsAuthLoading(false);
          }, 1000);
        }
      }, 500);

    } catch (err: any) {
      console.error("Google Login Initiation Error:", err);
      setAuthError(err.message);
      setIsAuthLoading(false);
      showToast("Could not start Google Sign-In.");
    }
  };

  const checkMediaPermissions = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mic = devices.some(d => d.kind === 'audioinput') ? 'available' : 'not found';
      const camera = devices.some(d => d.kind === 'videoinput') ? 'available' : 'not found';
      const outputs = devices.filter(d => d.kind === 'audiooutput');
      
      setMediaPermissions({ mic, camera });
      setAudioOutputs(outputs);
      console.log("Media devices checked:", { mic, camera, outputs: outputs.length });
    } catch (err) {
      console.error("Error checking media permissions:", err);
    }
  };

  const handleOutputChange = async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    console.log("Changing audio output to:", deviceId);
    
    // Apply to all active audio/video elements
    const mediaElements = document.querySelectorAll('audio, video');
    mediaElements.forEach(async (el: any) => {
      if (el.setSinkId) {
        try {
          await el.setSinkId(deviceId);
          console.log(`Sink ID set for ${el.tagName}`);
        } catch (err) {
          console.error(`Failed to set Sink ID for ${el.tagName}:`, err);
        }
      }
    });
    showToast("Audio output device updated");
  };

  const resetApp = async () => {
    if (confirm("This will clear your local data and unregister the service worker. Continue?")) {
      localStorage.clear();
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) await subscription.unsubscribe();
          await registration.unregister();
        }
      }
      window.location.reload();
    }
  };

  const testAudioOutput = () => {
    console.log("Testing audio output...");
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(440, audioCtx.currentTime); // A4 note
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);

    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 1);
    showToast("Playing test sound (440Hz)...");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = tempUsername.trim();
    if (!name) return;

    const res = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name })
    });
    const userData = await res.json();
    setUser(userData);
    localStorage.setItem('anon_user', JSON.stringify(userData));
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('anon_user');
    setActiveRoom(null);
  };

  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;

    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newRoomName, isPrivate: isPrivateRoom })
    });
    const room = await res.json();
    setRooms(prev => [room, ...prev]);
    joinRoom(room);
    setShowCreateRoom(false);
    setNewRoomName('');
  };

  const joinRoom = (room: Room) => {
    setActiveRoom(room);
    setMessages([]);
    socket?.emit('join-room', { roomId: room.id, username: user?.username });
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const joinDirectMessage = async (contact: Contact) => {
    if (!user) return;
    const res = await fetch('/api/rooms/direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        user1Id: user.id, 
        user2Id: contact.contact_id, 
        user2Name: contact.contact_name 
      })
    });
    const room = await res.json();
    joinRoom(room);
  };

  const sendMessage = (e?: React.FormEvent, contentOverride?: string, type: Message['type'] = 'text') => {
    e?.preventDefault();
    const content = contentOverride || newMessage;
    if (!content.trim() || !activeRoom) return;

    // E2EE: Encrypt content before sending
    const encryptedContent = CryptoJS.AES.encrypt(content, ROOM_KEY).toString();

    socket?.emit('send-message', {
      roomId: activeRoom.id,
      content: encryptedContent,
      senderName: user?.username,
      type
    });
    if (!contentOverride) setNewMessage('');
  };

  const handleEditImageAI = async () => {
    if (!editingImage || !editPrompt.trim()) return;
    
    setIsEditingAI(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      // Extract base64 data (remove data:image/png;base64, prefix)
      const base64Data = editingImage.data.split(',')[1];
      const mimeType = editingImage.data.split(';')[0].split(':')[1];

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType,
              },
            },
            {
              text: editPrompt,
            },
          ],
        },
      });

      let newImageData = '';
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          newImageData = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }

      if (newImageData) {
        setEditingImage({ ...editingImage, data: newImageData });
        showToast("Image edited successfully!");
      } else {
        showToast("AI didn't return an image. Try a different prompt.");
      }
    } catch (err) {
      console.error("AI Edit Error:", err);
      showToast("Failed to edit image with AI.");
    } finally {
      setIsEditingAI(false);
    }
  };

  const handleSaveAIImage = () => {
    if (!editingImage) return;
    sendMessage(undefined, `${editingImage.name}|${editingImage.data}`, 'file');
    setEditingImage(null);
    setEditPrompt('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size (limit to 20MB for safety)
    if (file.size > 20 * 1024 * 1024) {
      showToast("File is too large! Max size is 20MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      sendMessage(undefined, `${file.name}|${base64}`, 'file');
    };
    reader.onerror = () => {
      console.error("File reading failed");
      showToast("Failed to read file.");
    };
    reader.readAsDataURL(file);
  };

  const getSupportedMimeType = () => {
    const types = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
      'audio/aac'
    ];
    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) return type;
    }
    return '';
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 48000
        } 
      });
      
      // Setup Visualizer
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      analyserRef.current = analyser;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const updateVisualizer = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        
        // Take a subset of frequencies for the UI
        const bars = [];
        for (let i = 0; i < 20; i++) {
          bars.push(dataArray[i] || 0);
        }
        setVisualizerData(bars);
        visualizerRequestRef.current = requestAnimationFrame(updateVisualizer);
      };
      updateVisualizer();

      const mimeType = getSupportedMimeType();
      const options = {
        mimeType,
        audioBitsPerSecond: 64000 // 64kbps is WhatsApp-like quality/size balance
      };

      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onload = (event) => {
          const base64 = event.target?.result as string;
          sendMessage(undefined, base64, 'voice');
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start(200); // Collect data every 200ms
      setIsRecording(true);
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      showToast("Could not access microphone.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      if (visualizerRequestRef.current) cancelAnimationFrame(visualizerRequestRef.current);
      analyserRef.current = null;
      setVisualizerData(new Array(20).fill(0));
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const initiateCall = async (type: CallType) => {
    if (!connected) {
      showToast("You are offline. Please check your connection.");
      return;
    }
    
    // Resume audio context
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    console.log(`Initiating ${type} call to ${activeRoom?.id}`);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: type === 'video',
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      console.log("Local stream acquired successfully");
      setLocalStream(stream);
      setCallType(type);
      await startCall(activeRoom!.id, type, user!.username, stream);
    } catch (err: any) {
      console.error("Failed to get media:", err);
      let errorMsg = "Please allow camera and microphone access to make calls.";
      if (err.name === 'NotAllowedError') {
        errorMsg = "Permission denied. Please enable microphone/camera in your browser settings.";
      } else if (err.name === 'NotFoundError') {
        errorMsg = "No microphone or camera found on this device.";
      }
      alert(errorMsg);
    }
  };

  const handleShare = () => {
    if (!activeRoom) return;
    const shareText = `Join my anonymous chat on AnonCall! Room ID: ${activeRoom.id}`;
    navigator.clipboard.writeText(shareText);
    showToast("Invite link copied to clipboard!");
  };

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    if (!contactCode.trim() || !user) return;

    try {
      const res = await fetch(`/api/users/search/${contactCode.trim()}`);
      if (!res.ok) {
        setSearchError("User not found. Please check the code.");
        return;
      }
      const targetUser = await res.json();
      
      if (targetUser.id === user.id) {
        setSearchError("You cannot add yourself.");
        return;
      }

      const addRes = await fetch('/api/contacts/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, contactId: targetUser.id })
      });
      
      if (!addRes.ok) {
        const err = await addRes.json();
        setSearchError(err.error || "Failed to add contact.");
        return;
      }

      fetchContacts();
      setShowAddContact(false);
      setContactCode('');
    } catch (err) {
      setSearchError("An error occurred.");
    }
  };

  const handleAnswerCall = async () => {
    console.log(`Answering ${incomingCall?.type} call from ${incomingCall?.fromName}`);
    
    // Resume audio context
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: incomingCall?.type === 'video',
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      console.log("Local stream acquired for answering");
      setLocalStream(stream);
      setCallType(incomingCall!.type);
      await answerCall(stream);
    } catch (err: any) {
      console.error("Failed to get media for answering:", err);
      setIncomingCall(null);
      alert("Could not access microphone/camera to answer the call.");
    }
  };

  const handleEndCall = () => {
    endCall();
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      setLocalStream(null);
    }
  };

  const toggleMic = () => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      audioTrack.enabled = !audioTrack.enabled;
      setIsMicMuted(!audioTrack.enabled);
    }
  };

  const toggleVideo = () => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[#050505] text-white flex items-center justify-center p-4 font-sans">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-zinc-900/40 border border-white/10 p-10 rounded-[2.5rem] backdrop-blur-2xl shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500/0 via-emerald-500 to-emerald-500/0" />
          
          <div className="flex justify-center mb-8">
            <div className="w-20 h-20 bg-emerald-500 rounded-3xl flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.2)] rotate-3">
              <MessageSquare className="text-black w-10 h-10" />
            </div>
          </div>
          
          <h1 className="text-4xl font-black text-center mb-2 tracking-tighter">AnonCall</h1>
          <p className="text-zinc-400 text-center mb-10 text-sm font-medium">Secure. Anonymous. Instant.</p>
          
          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500 ml-1">Identity</label>
              <input 
                type="text"
                value={tempUsername}
                onChange={(e) => setTempUsername(e.target.value)}
                placeholder="Choose a nickname..."
                required
                className="w-full bg-black/50 border border-white/10 rounded-2xl px-5 py-4 focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-zinc-700 font-medium"
              />
            </div>
            <button 
              type="submit"
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-4 rounded-2xl transition-all active:scale-[0.98] shadow-lg shadow-emerald-500/20"
            >
              START CHATTING
            </button>
          </form>

          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/5"></div>
            </div>
            <div className="relative flex justify-center text-[10px] uppercase font-black tracking-widest">
              <span className="bg-[#050505] px-4 text-zinc-600">Or continue with</span>
            </div>
          </div>

          <button 
            onClick={handleGoogleLogin}
            disabled={isAuthLoading}
            className={cn(
              "w-full bg-white hover:bg-zinc-200 text-black font-black py-4 rounded-2xl transition-all active:scale-[0.98] flex items-center justify-center gap-3 shadow-lg",
              isAuthLoading && "opacity-50 cursor-not-allowed"
            )}
          >
            {isAuthLoading ? (
              <div className="w-5 h-5 border-2 border-black/20 border-t-black rounded-full animate-spin" />
            ) : (
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
            )}
            {isAuthLoading ? "SIGNING IN..." : "SIGN IN WITH GOOGLE"}
          </button>

          {authError && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-[10px] font-bold uppercase tracking-widest text-center">
              {authError}
            </div>
          )}

          <button 
            onClick={() => setShowDebug(!showDebug)}
            className="mt-6 w-full text-[9px] font-black text-zinc-700 uppercase tracking-[0.3em] hover:text-zinc-500 transition-colors"
          >
            {showDebug ? "Hide Debug Console" : "Show Debug Console"}
          </button>

          <AnimatePresence>
            {showDebug && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mt-4 bg-black/80 border border-white/5 rounded-xl overflow-hidden"
              >
                <div className="p-3 border-b border-white/5 flex justify-between items-center">
                  <span className="text-[8px] font-black text-zinc-500 uppercase tracking-widest">System Logs</span>
                  <button onClick={() => setDebugLogs([])} className="text-[8px] font-black text-emerald-500 uppercase">Clear</button>
                </div>
                <div className="p-3 max-h-40 overflow-y-auto font-mono text-[9px] space-y-1 scrollbar-hide">
                  {debugLogs.length === 0 && <p className="text-zinc-800 italic">No logs yet...</p>}
                  {debugLogs.map((log, i) => (
                    <div key={i} className={cn(
                      "break-all",
                      log.startsWith('[ERR]') ? "text-red-400" : "text-zinc-400"
                    )}>
                      {log}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          
          <div className="mt-10 pt-8 border-t border-white/5 flex justify-around text-zinc-600">
            <div className="flex flex-col items-center gap-2">
              <Shield className="w-5 h-5" />
              <span className="text-[9px] uppercase font-black tracking-widest">E2EE</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <Users className="w-5 h-5" />
              <span className="text-[9px] uppercase font-black tracking-widest">No Logs</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <Video className="w-5 h-5" />
              <span className="text-[9px] uppercase font-black tracking-widest">P2P</span>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] bg-[#080808] text-white flex overflow-hidden font-sans selection:bg-emerald-500/30">
      <AnimatePresence>
        {showDiagnostics && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-xl z-[100] flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-zinc-900 border border-white/10 p-8 rounded-[2.5rem] max-w-md w-full shadow-2xl"
            >
              <div className="flex justify-between items-center mb-8">
                <h2 className="text-2xl font-black tracking-tighter">Media Diagnostics</h2>
                <button onClick={() => setShowDiagnostics(false)} className="p-2 hover:bg-white/5 rounded-full">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-6">
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Hardware Status</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-black/40 p-4 rounded-2xl border border-white/5">
                      <Mic className="w-4 h-4 text-emerald-500 mb-2" />
                      <p className="text-xs font-bold">Microphone</p>
                      <p className="text-[10px] text-zinc-500 uppercase font-black">{mediaPermissions.mic}</p>
                    </div>
                    <div className="bg-black/40 p-4 rounded-2xl border border-white/5">
                      <Video className="w-4 h-4 text-emerald-500 mb-2" />
                      <p className="text-xs font-bold">Camera</p>
                      <p className="text-[10px] text-zinc-500 uppercase font-black">{mediaPermissions.camera}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Audio Output</p>
                  <select 
                    value={selectedOutputId}
                    onChange={(e) => handleOutputChange(e.target.value)}
                    className="w-full bg-black/40 border border-white/5 rounded-xl px-4 py-3 text-xs font-bold focus:outline-none focus:border-emerald-500/50"
                  >
                    <option value="default">Default System Output</option>
                    {audioOutputs.map(device => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label || `Output Device ${device.deviceId.slice(0, 5)}...`}
                      </option>
                    ))}
                  </select>
                  {audioOutputs.length === 0 && (
                    <p className="text-[9px] text-zinc-600 italic px-1">Note: Some browsers require permission before listing output devices.</p>
                  )}
                </div>

                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Tests</p>
                  <div className="space-y-2">
                    <button 
                      onClick={testAudioOutput}
                      className="w-full bg-white/5 hover:bg-white/10 border border-white/10 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
                    >
                      Test Speaker Output
                    </button>
                    <button 
                      onClick={checkMediaPermissions}
                      className="w-full bg-white/5 hover:bg-white/10 border border-white/10 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
                    >
                      Re-check Hardware
                    </button>
                    <button 
                      onClick={requestPermission}
                      className="w-full bg-white/5 hover:bg-white/10 border border-white/10 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
                    >
                      Test Notifications
                    </button>
                    <button 
                      onClick={() => {
                        const dummyContent = "Test File Content";
                        const base64 = btoa(dummyContent);
                        sendMessage(undefined, `test.txt|data:text/plain;base64,${base64}`, 'file');
                        showToast("Sent test file!");
                      }}
                      className="w-full bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 py-3 rounded-xl text-xs font-black uppercase tracking-widest text-emerald-500 transition-all"
                    >
                      Test File Sending
                    </button>
                    <button 
                      onClick={resetApp}
                      className="w-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 py-3 rounded-xl text-xs font-black uppercase tracking-widest text-red-500 transition-all"
                    >
                      Reset App & Clear Cache
                    </button>
                    <button 
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/debug/test-db', { method: 'POST' });
                          const data = await res.json();
                          if (res.ok) {
                            showToast(data.message);
                          } else {
                            showToast(`DB Error: ${data.error}`);
                          }
                        } catch (err) {
                          showToast("Database test failed to connect");
                        }
                      }}
                      className="w-full bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 py-3 rounded-xl text-xs font-black uppercase tracking-widest text-indigo-500 transition-all"
                    >
                      Test Database Constraints
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
                  <p className="text-[10px] text-emerald-500 font-black uppercase tracking-widest mb-1">Pro Tip</p>
                  <p className="text-[10px] text-zinc-400 leading-relaxed">If audio is still not working, ensure your device is not in "Silent Mode" and that you have granted permission in your browser settings.</p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <AnimatePresence>
        {(isSidebarOpen || (!activeRoom && window.innerWidth < 768)) && (
          <motion.aside 
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            className="w-full md:w-72 border-r border-white/5 bg-black flex flex-col z-20 shadow-2xl absolute md:relative inset-0 md:inset-auto"
          >
            <div className="p-6 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/10">
                  <MessageSquare className="text-black w-5 h-5" />
                </div>
                <span className="font-black tracking-tighter text-lg">AnonCall</span>
              </div>
              <button onClick={() => setIsSidebarOpen(false)} className="md:hidden text-zinc-500 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-8 scrollbar-hide">
              <div>
                <div className="flex items-center justify-between mb-4 px-3">
                  <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600">Channels</h2>
                  <button 
                    onClick={() => setShowCreateRoom(true)}
                    className="p-1.5 hover:bg-white/5 rounded-lg text-zinc-500 hover:text-emerald-500 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1">
                  {rooms.map(room => (
                    <button
                      key={room.id}
                      onClick={() => joinRoom(room)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all group relative overflow-hidden",
                        activeRoom?.id === room.id 
                          ? "bg-emerald-500/10 text-emerald-500" 
                          : "hover:bg-white/5 text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      {activeRoom?.id === room.id && (
                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-emerald-500 rounded-r-full" />
                      )}
                      {room.is_private ? <Lock className="w-4 h-4" /> : <Hash className="w-4 h-4" />}
                      <span className="truncate font-bold text-sm tracking-tight">{room.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-4 px-3">
                  <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600">Contacts</h2>
                  <button 
                    onClick={() => setShowAddContact(true)}
                    className="p-1.5 hover:bg-white/5 rounded-lg text-zinc-500 hover:text-emerald-500 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1">
                  {contacts.map(contact => (
                    <button
                      key={contact.contact_id}
                      onClick={() => joinDirectMessage(contact)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all group relative overflow-hidden",
                        activeRoom?.id === [user?.id, contact.contact_id].sort().join("_")
                          ? "bg-emerald-500/10 text-emerald-500" 
                          : "hover:bg-white/5 text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center border border-white/5">
                        <UserIcon className="w-4 h-4 text-zinc-600" />
                      </div>
                      <div className="flex-1 min-w-0 text-left">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-bold text-sm tracking-tight">{contact.contact_name}</p>
                          {onlineUserIds.includes(contact.contact_id) && (
                            <div className="w-2 h-2 bg-emerald-500 rounded-full shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                          )}
                        </div>
                        <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest">{contact.contact_code}</p>
                      </div>
                    </button>
                  ))}
                  {contacts.length === 0 && (
                    <p className="text-[10px] text-zinc-700 font-bold uppercase tracking-widest text-center py-4">No contacts yet</p>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-white/5 bg-zinc-900/10">
              <div className="mb-3 px-3">
                <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest mb-1">Your ID Code</p>
                <div className="flex items-center justify-between bg-black/40 border border-white/5 rounded-xl px-3 py-2">
                  <span className="font-mono text-xs text-emerald-500 font-bold tracking-wider">{user.user_code}</span>
                  <button 
                    onClick={() => navigator.clipboard.writeText(user.user_code)}
                    className="text-zinc-600 hover:text-white transition-colors"
                  >
                    <Share2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-zinc-900/30 border border-white/5">
                <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center border border-white/5">
                  <UserIcon className="w-5 h-5 text-zinc-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black truncate tracking-tight">{user.username}</p>
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                    <p className="text-[9px] text-emerald-500 font-black uppercase tracking-widest">Active</p>
                  </div>
                </div>
                <button onClick={handleLogout} className="text-zinc-600 hover:text-red-400 transition-colors p-2">
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className={cn(
        "flex-1 flex flex-col relative bg-gradient-to-b from-black to-[#080808] w-full h-full",
        !activeRoom && "hidden md:flex"
      )}>
        {/* Header */}
        <header className="h-20 border-b border-white/5 flex items-center justify-between px-6 bg-black/40 backdrop-blur-2xl z-10">
          <div className="flex items-center gap-5">
            {activeRoom && (
              <button 
                onClick={() => {
                  setActiveRoom(null);
                  setIsSidebarOpen(true);
                }} 
                className="md:hidden text-zinc-500 hover:text-white transition-colors"
              >
                <Menu className="w-6 h-6" />
              </button>
            )}
            {!isSidebarOpen && !activeRoom && (
              <button onClick={() => setIsSidebarOpen(true)} className="text-zinc-500 hover:text-white transition-colors">
                <Menu className="w-6 h-6" />
              </button>
            )}
            {activeRoom ? (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-zinc-900 rounded-xl flex items-center justify-center border border-white/5">
                  <Hash className="w-5 h-5 text-zinc-500" />
                </div>
                <div>
                  <h2 className="font-black text-lg tracking-tight">{activeRoom.is_direct ? activeRoom.name : activeRoom.name}</h2>
                  <p className="text-[10px] text-zinc-600 font-bold uppercase tracking-widest">
                    {activeRoom.is_direct ? "Private Message" : "End-to-End Encrypted"}
                  </p>
                </div>
              </div>
            ) : (
              <h2 className="font-black text-zinc-700 tracking-tight">Select a channel</h2>
            )}
          </div>

          {activeRoom && (
            <div className="flex items-center gap-3">
              <button 
                onClick={() => {
                  checkMediaPermissions();
                  setShowDiagnostics(true);
                }}
                className="w-11 h-11 bg-zinc-900 hover:bg-zinc-800 border border-white/5 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white transition-all active:scale-90"
                title="Diagnostics"
              >
                <Shield className="w-5 h-5" />
              </button>
              <button 
                onClick={requestPermission}
                className={cn(
                  "w-11 h-11 border rounded-xl flex items-center justify-center transition-all active:scale-90",
                  permission === 'granted' 
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500" 
                    : "bg-zinc-900 border-white/5 text-zinc-400 hover:text-white"
                )}
                title={permission === 'granted' ? "Notifications Enabled" : "Enable Notifications"}
              >
                {permission === 'granted' ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
              </button>
              <button 
                onClick={() => initiateCall('voice')}
                className="w-11 h-11 bg-zinc-900 hover:bg-zinc-800 border border-white/5 rounded-xl flex items-center justify-center text-zinc-400 hover:text-emerald-500 transition-all active:scale-90"
              >
                <Phone className="w-5 h-5" />
              </button>
              <button 
                onClick={() => initiateCall('video')}
                className="w-11 h-11 bg-zinc-900 hover:bg-zinc-800 border border-white/5 rounded-xl flex items-center justify-center text-zinc-400 hover:text-emerald-500 transition-all active:scale-90"
              >
                <Video className="w-5 h-5" />
              </button>
              <div className="w-px h-6 bg-white/5 mx-1" />
              <button 
                onClick={handleShare}
                className="w-11 h-11 bg-zinc-900 hover:bg-zinc-800 border border-white/5 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white transition-all active:scale-90"
              >
                <Share2 className="w-5 h-5" />
              </button>
            </div>
          )}
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8 scrollbar-hide">
          {activeRoom ? (
            <>
              <div className="py-20 flex flex-col items-center text-center">
                <div className="w-24 h-24 bg-zinc-900/50 rounded-[2rem] flex items-center justify-center mb-6 border border-white/5 shadow-2xl">
                  <Hash className="w-12 h-12 text-zinc-700" />
                </div>
                <h3 className="text-3xl font-black mb-2 tracking-tighter">Welcome to #{activeRoom.name}</h3>
                <p className="text-zinc-500 text-sm max-w-sm font-medium">This is the beginning of the #{activeRoom.name} channel. All messages are encrypted and anonymous.</p>
              </div>
              
              {messages.map((msg, i) => {
                const isMe = msg.sender_name === user?.username;
                const isFile = msg.type === 'file';
                let fileName = '';
                let fileData = '';
                if (isFile) {
                  const parts = msg.content.split('|');
                  fileName = parts[0];
                  fileData = parts[1];
                }
                const isImage = isFile && (fileName.toLowerCase().endsWith('.png') || fileName.toLowerCase().endsWith('.jpg') || fileName.toLowerCase().endsWith('.jpeg') || fileName.toLowerCase().endsWith('.webp'));

                return (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={msg.id} 
                    className={cn("flex gap-5 group", isMe && "flex-row-reverse")}
                  >
                    <div className="w-11 h-11 bg-zinc-900 rounded-2xl flex-shrink-0 flex items-center justify-center border border-white/5 shadow-lg">
                      <UserIcon className="w-5 h-5 text-zinc-600" />
                    </div>
                    <div className={cn("flex flex-col max-w-[70%]", isMe && "items-end")}>
                      <div className="flex items-center gap-3 mb-2">
                        <span className="text-xs font-black tracking-tight">{msg.sender_name}</span>
                        <span className="text-[9px] text-zinc-700 font-black uppercase tracking-widest">
                          {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className={cn(
                        "px-5 py-3 rounded-[1.5rem] text-sm shadow-xl",
                        isMe 
                          ? "bg-emerald-500 text-black font-bold rounded-tr-none" 
                          : "bg-zinc-900 text-zinc-300 border border-white/5 rounded-tl-none"
                      )}>
                        {isFile ? (
                          <div className="space-y-3">
                            {isImage ? (
                              <div className="relative group/img">
                                <img 
                                  src={fileData} 
                                  alt={fileName} 
                                  className="max-w-full rounded-xl border border-black/10 shadow-lg cursor-pointer hover:opacity-95 transition-opacity"
                                  referrerPolicy="no-referrer"
                                />
                                <button 
                                  onClick={() => setEditingImage({ name: fileName, data: fileData })}
                                  className="absolute top-2 right-2 bg-black/60 backdrop-blur-md text-white p-2 rounded-lg opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center gap-2 text-[10px] font-black uppercase tracking-widest hover:bg-black/80"
                                >
                                  <Sparkles className="w-3 h-3" /> Edit with AI
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-4">
                                <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", isMe ? "bg-black/20" : "bg-zinc-800")}>
                                  <FileText className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-bold truncate text-xs">{fileName}</p>
                                </div>
                              </div>
                            )}
                            <a 
                              href={fileData} 
                              download={fileName}
                              className={cn("text-[10px] font-black uppercase tracking-widest flex items-center gap-1 mt-1", isMe ? "text-black/60 hover:text-black" : "text-emerald-500 hover:text-emerald-400")}
                            >
                              <Download className="w-3 h-3" /> Download
                            </a>
                          </div>
                        ) : msg.type === 'voice' ? (
                          <VoiceMessage content={msg.content} isMe={isMe} />
                        ) : (
                          msg.content
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
              <div ref={messagesEndRef} />
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-12">
              <div className="w-32 h-32 bg-zinc-900/30 rounded-[2.5rem] flex items-center justify-center mb-8 border border-white/5 shadow-inner">
                <Users className="w-12 h-12 text-zinc-800" />
              </div>
              <h3 className="text-2xl font-black mb-3 tracking-tighter">No Channel Selected</h3>
              <p className="text-zinc-600 max-w-xs font-medium text-sm leading-relaxed">Select a channel from the sidebar to start communicating anonymously and securely.</p>
            </div>
          )}
        </div>

        {/* Input */}
        {activeRoom && (
          <div className="p-6 bg-black/40 backdrop-blur-2xl border-t border-white/5">
            <form onSubmit={sendMessage} className="relative flex items-center gap-4 max-w-5xl mx-auto w-full">
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileUpload} 
                className="hidden" 
              />
              <div className="flex-1 relative group">
                {isRecording ? (
                  <div className="w-full bg-red-500/10 border border-red-500/30 rounded-[1.5rem] px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4 flex-1">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                        <span className="text-red-500 font-black text-xs uppercase tracking-widest min-w-[60px]">{formatTime(recordingTime)}</span>
                      </div>
                      
                      {/* Visualizer */}
                      <div className="flex items-center gap-[2px] h-6 flex-1 max-w-[200px]">
                        {visualizerData.map((val, i) => (
                          <motion.div 
                            key={i}
                            animate={{ height: `${Math.max(15, (val / 255) * 100)}%` }}
                            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                            className="w-1 bg-red-500/40 rounded-full"
                          />
                        ))}
                      </div>
                    </div>
                    
                    <button 
                      type="button"
                      onClick={stopRecording}
                      className="bg-red-500 text-white px-4 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-red-400 transition-all active:scale-90"
                    >
                      Send
                    </button>
                  </div>
                ) : (
                  <>
                    <input 
                      type="text"
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      placeholder={`Message ${activeRoom.is_direct ? activeRoom.name : '#' + activeRoom.name}...`}
                      className="w-full bg-zinc-900/50 border border-white/10 rounded-[1.5rem] px-6 py-4 pr-32 focus:outline-none focus:border-emerald-500/40 transition-all text-sm font-medium shadow-2xl"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button 
                        type="button" 
                        onClick={() => fileInputRef.current?.click()}
                        className="p-2.5 text-zinc-500 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>
                      <button 
                        type="button"
                        onClick={startRecording}
                        className="p-2.5 text-zinc-500 hover:text-emerald-500 hover:bg-emerald-500/5 rounded-xl transition-all"
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
              <button 
                type="submit"
                disabled={!newMessage.trim()}
                className="w-14 h-14 bg-emerald-500 text-black rounded-2xl flex items-center justify-center hover:bg-emerald-400 transition-all disabled:opacity-50 disabled:hover:bg-emerald-500 active:scale-90 shadow-lg shadow-emerald-500/20"
              >
                <Send className="w-6 h-6" />
              </button>
            </form>
          </div>
        )}

        {/* Image AI Edit Modal */}
        <AnimatePresence>
          {editingImage && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-xl p-4"
            >
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-zinc-950 border border-white/10 rounded-[2.5rem] w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
              >
                <div className="p-8 border-b border-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center">
                      <Sparkles className="w-6 h-6 text-emerald-500" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-black tracking-tighter">AI Image Editor</h2>
                      <p className="text-zinc-500 text-xs font-medium uppercase tracking-widest">Powered by Gemini 2.5 Flash Image</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      setEditingImage(null);
                      setEditPrompt('');
                    }} 
                    className="p-3 hover:bg-white/5 rounded-2xl transition-all"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600 ml-1">Original / Current Image</label>
                    <div className="relative aspect-square bg-black rounded-3xl overflow-hidden border border-white/5">
                      <img 
                        src={editingImage.data} 
                        alt="To edit" 
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                      {isEditingAI && (
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
                          <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
                          <p className="text-emerald-500 font-black text-[10px] uppercase tracking-[0.2em] animate-pulse">AI is working its magic...</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-center space-y-8">
                    <div className="space-y-4">
                      <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600 ml-1">What should AI do?</label>
                      <textarea 
                        value={editPrompt}
                        onChange={(e) => setEditPrompt(e.target.value)}
                        placeholder="e.g. 'Add a retro filter', 'Make it look like a painting', 'Remove the background'..."
                        className="w-full bg-black/50 border border-white/10 rounded-3xl px-6 py-5 focus:outline-none focus:border-emerald-500/50 min-h-[120px] text-sm font-medium resize-none shadow-inner"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <button 
                        onClick={handleEditImageAI}
                        disabled={isEditingAI || !editPrompt.trim()}
                        className="w-full bg-emerald-500 text-black font-black uppercase tracking-widest py-5 rounded-3xl flex items-center justify-center gap-3 hover:bg-emerald-400 transition-all active:scale-[0.98] disabled:opacity-50 shadow-lg shadow-emerald-500/20"
                      >
                        {isEditingAI ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
                        Apply AI Edit
                      </button>
                      
                      <div className="flex gap-3">
                        <button 
                          onClick={handleSaveAIImage}
                          className="flex-1 bg-white/5 text-white font-black uppercase tracking-widest py-5 rounded-3xl hover:bg-white/10 transition-all active:scale-[0.98] border border-white/5"
                        >
                          Send to Chat
                        </button>
                        <button 
                          onClick={() => {
                            setEditingImage(null);
                            setEditPrompt('');
                          }}
                          className="flex-1 bg-transparent text-zinc-500 font-black uppercase tracking-widest py-5 rounded-3xl hover:text-white transition-all"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl">
                      <p className="text-[10px] text-emerald-500/60 font-medium leading-relaxed">
                        <Sparkles className="w-3 h-3 inline-block mr-1 mb-0.5" />
                        Gemini 2.5 Flash Image can add objects, change styles, or modify the scene based on your text description.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {(isCalling || callActive) && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black z-50 flex flex-col"
            >
              <div className="flex-1 relative flex items-center justify-center overflow-hidden">
                {/* Background Ambient Blur */}
                <div className="absolute inset-0 opacity-30 blur-[100px] bg-emerald-500/20 rounded-full scale-150" />
                
                {/* Remote Video */}
                {callType === 'video' && remoteStream ? (
                  <video 
                    ref={remoteVideoRef}
                    autoPlay 
                    playsInline 
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-8 z-10">
                    <div className="relative">
                      <div className="absolute inset-0 bg-emerald-500 rounded-full blur-2xl opacity-20 animate-pulse" />
                      <div className="w-40 h-40 bg-zinc-900 border-2 border-white/5 rounded-full flex items-center justify-center relative">
                        <UserIcon className="w-20 h-20 text-zinc-700" />
                      </div>
                    </div>
                    <div className="text-center">
                      <p className="text-3xl font-black tracking-tighter mb-2">{isCalling ? 'Calling...' : 'Connected'}</p>
                      <p className="text-xs font-black uppercase tracking-[0.3em] text-emerald-500 animate-pulse">Secure P2P Connection</p>
                    </div>
                  </div>
                )}

                {/* Hidden Remote Audio (Ensures audio plays even if video is not rendered) */}
                <audio ref={remoteAudioRef} autoPlay playsInline className="fixed -top-10 -left-10 w-1 h-1 opacity-0 pointer-events-none" />

                {/* Local Video (Picture in Picture) */}
                {callType === 'video' && localStream && (
                  <motion.div 
                    drag
                    dragConstraints={{ left: -500, right: 500, top: -500, bottom: 500 }}
                    className="absolute bottom-32 right-8 w-56 aspect-video bg-zinc-900 rounded-3xl overflow-hidden border-2 border-white/10 shadow-2xl z-20 cursor-move"
                  >
                    <video 
                      ref={localVideoRef}
                      autoPlay 
                      muted 
                      playsInline 
                      className="w-full h-full object-cover"
                    />
                    {isVideoOff && (
                      <div className="absolute inset-0 bg-zinc-900 flex items-center justify-center">
                        <VideoOff className="w-8 h-8 text-zinc-700" />
                      </div>
                    )}
                  </motion.div>
                )}
              </div>

              {/* Call Controls */}
              <div className="h-40 flex items-center justify-center gap-8 bg-gradient-to-t from-black to-transparent z-10">
                <button 
                  onClick={toggleMic}
                  className={cn(
                    "w-16 h-16 rounded-full flex items-center justify-center transition-all border border-white/10 active:scale-90",
                    isMicMuted ? "bg-red-500/20 text-red-500 border-red-500/50" : "bg-zinc-900 text-white hover:bg-zinc-800"
                  )}
                >
                  {isMicMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                </button>
                
                <button 
                  onClick={handleEndCall}
                  className="w-20 h-20 bg-red-500 hover:bg-red-400 rounded-[2rem] flex items-center justify-center transition-all shadow-2xl shadow-red-500/40 active:scale-90"
                >
                  <PhoneOff className="w-10 h-10 text-white" />
                </button>

                <button 
                  onClick={async () => {
                    if (remoteAudioRef.current) {
                      try {
                        await remoteAudioRef.current.play();
                        showToast("Audio resumed!");
                      } catch (err) {
                        console.error("Manual audio play failed:", err);
                        showToast("Could not resume audio.");
                      }
                    }
                    if (remoteVideoRef.current) {
                      try {
                        await remoteVideoRef.current.play();
                      } catch (err) {}
                    }
                  }}
                  className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 flex items-center justify-center transition-all active:scale-90"
                  title="Fix Audio"
                >
                  <Volume2 className="w-6 h-6" />
                </button>

                {callType === 'video' && (
                  <button 
                    onClick={toggleVideo}
                    className={cn(
                      "w-16 h-16 rounded-full flex items-center justify-center transition-all border border-white/10 active:scale-90",
                      isVideoOff ? "bg-red-500/20 text-red-500 border-red-500/50" : "bg-zinc-900 text-white hover:bg-zinc-800"
                    )}
                  >
                    {isVideoOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Incoming Call Notification */}
        <AnimatePresence>
          {incomingCall && (
            <motion.div 
              initial={{ y: -150, opacity: 0, scale: 0.9 }}
              animate={{ y: 30, opacity: 1, scale: 1 }}
              exit={{ y: -150, opacity: 0, scale: 0.9 }}
              className="absolute top-0 left-1/2 -translate-x-1/2 w-[22rem] bg-zinc-900/80 border border-emerald-500/30 p-6 rounded-[2.5rem] shadow-[0_30px_60px_rgba(0,0,0,0.5)] z-[60] backdrop-blur-3xl"
            >
              <div className="flex items-center gap-5 mb-6">
                <div className="w-16 h-16 bg-emerald-500 rounded-3xl flex items-center justify-center shadow-lg shadow-emerald-500/20 relative">
                  <div className="absolute inset-0 bg-emerald-500 rounded-3xl animate-ping opacity-20" />
                  {incomingCall.type === 'video' ? <Video className="text-black w-8 h-8" /> : <Phone className="text-black w-8 h-8" />}
                </div>
                <div>
                  <p className="text-[10px] font-black text-emerald-500 uppercase tracking-[0.3em] mb-1">Incoming {incomingCall.type} Call</p>
                  <p className="font-black text-2xl tracking-tighter">{incomingCall.fromName}</p>
                </div>
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={() => setIncomingCall(null)}
                  className="flex-1 py-4 bg-zinc-800 hover:bg-zinc-700 rounded-2xl font-black transition-all active:scale-95 text-sm"
                >
                  DECLINE
                </button>
                <button 
                  onClick={handleAnswerCall}
                  className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-2xl transition-all active:scale-95 shadow-lg shadow-emerald-500/10 text-sm"
                >
                  ANSWER
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-zinc-900 border border-emerald-500/30 px-6 py-3 rounded-2xl shadow-2xl z-[100] flex items-center gap-3"
          >
            <Shield className="w-4 h-4 text-emerald-500" />
            <span className="text-xs font-black uppercase tracking-widest text-emerald-500">{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Room Modal */}
      <AnimatePresence>
        {showCreateRoom && (
          <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="max-w-md w-full bg-zinc-900 border border-white/10 p-10 rounded-[3rem] shadow-2xl"
            >
              <h3 className="text-3xl font-black mb-2 tracking-tighter">New Channel</h3>
              <p className="text-zinc-500 text-sm mb-8 font-medium">Create a space for your community.</p>
              
              <form onSubmit={createRoom} className="space-y-6">
                <div className="space-y-2">
                  <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600 ml-1">Channel Name</label>
                  <input 
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="e.g. secret-base"
                    className="w-full bg-black/50 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 font-medium"
                  />
                </div>
                
                <div className="flex items-center justify-between p-4 bg-black/30 rounded-2xl border border-white/5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center">
                      <Lock className="w-5 h-5 text-zinc-500" />
                    </div>
                    <div>
                      <span className="text-sm font-bold block">Private Channel</span>
                      <span className="text-[10px] text-zinc-600 font-bold uppercase">Invite only</span>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setIsPrivateRoom(!isPrivateRoom)}
                    className={cn(
                      "w-12 h-7 rounded-full transition-all relative p-1",
                      isPrivateRoom ? "bg-emerald-500" : "bg-zinc-700"
                    )}
                  >
                    <div className={cn(
                      "w-5 h-5 bg-white rounded-full transition-all shadow-sm",
                      isPrivateRoom ? "translate-x-5" : "translate-x-0"
                    )} />
                  </button>
                </div>
                
                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setShowCreateRoom(false)}
                    className="flex-1 py-4 bg-zinc-800 hover:bg-zinc-700 rounded-2xl font-black transition-all active:scale-95"
                  >
                    CANCEL
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-2xl transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
                  >
                    CREATE
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Contact Modal */}
      <AnimatePresence>
        {showAddContact && (
          <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="max-w-md w-full bg-zinc-900 border border-white/10 p-10 rounded-[3rem] shadow-2xl"
            >
              <h3 className="text-3xl font-black mb-2 tracking-tighter">Add Contact</h3>
              <p className="text-zinc-500 text-sm mb-8 font-medium">Enter a unique ID code to add a person.</p>
              
              <form onSubmit={handleAddContact} className="space-y-6">
                <div className="space-y-2">
                  <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-600 ml-1">ID Code</label>
                  <input 
                    type="text"
                    value={contactCode}
                    onChange={(e) => setContactCode(e.target.value.toUpperCase())}
                    placeholder="XXX-XXX"
                    className="w-full bg-black/50 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 font-mono text-center tracking-widest text-emerald-500"
                  />
                  {searchError && (
                    <p className="text-red-500 text-[10px] font-black uppercase tracking-widest mt-2 ml-1">{searchError}</p>
                  )}
                </div>
                
                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => {
                      setShowAddContact(false);
                      setSearchError(null);
                    }}
                    className="flex-1 py-4 bg-zinc-800 hover:bg-zinc-700 rounded-2xl font-black transition-all active:scale-95"
                  >
                    CANCEL
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-2xl transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
                  >
                    ADD PERSON
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
