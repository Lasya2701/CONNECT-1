import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatDuration } from '../lib/format';

export interface ActiveCallSession {
  callId: string;
  direction: 'incoming' | 'outgoing';
  callType: 'audio' | 'video';
  status: 'ringing' | 'connected';
  peer: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
  };
}

interface CallOverlayProps {
  call: ActiveCallSession;
  sendSignal: (payload: Record<string, unknown>) => void;
  incomingSignalRef: React.MutableRefObject<((msg: any) => void) | null>;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  call,
  sendSignal,
  incomingSignalRef,
  onClose,
}) => {
  const [status, setStatus] = useState<'ringing' | 'connected'>(call.status);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(call.callType === 'video');
  const [elapsed, setElapsed] = useState(0);
  const [mediaError, setMediaError] = useState('');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const cleanupMedia = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  };

  const setupPeerConnection = async () => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({
          type: 'call:ice',
          callId: call.callId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = stream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callType === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch {
      setMediaError('Microphone or camera permission denied.');
    }

    return pc;
  };

  useEffect(() => {
    let active = true;

    incomingSignalRef.current = async (msg) => {
      if (!active || msg.callId !== call.callId) return;

      if (msg.type === 'call:accept') {
        setStatus('connected');
        const pc = await setupPeerConnection();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({ type: 'call:offer', callId: call.callId, sdp: offer });
      } else if (msg.type === 'call:offer') {
        setStatus('connected');
        const pc = await setupPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        for (const c of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        pendingIceRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ type: 'call:answer', callId: call.callId, sdp: answer });
      } else if (msg.type === 'call:answer') {
        const pc = pcRef.current;
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          pendingIceRef.current = [];
        }
      } else if (msg.type === 'call:ice') {
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(msg.candidate);
        }
      } else if (msg.type === 'call:reject' || msg.type === 'call:end') {
        cleanupMedia();
        onClose();
      }
    };

    if (call.direction === 'outgoing') {
      setupPeerConnection();
    }

    return () => {
      active = false;
      incomingSignalRef.current = null;
      cleanupMedia();
    };
  }, [call.callId]);

  useEffect(() => {
    if (status !== 'connected') return;
    const timer = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  const handleAccept = async () => {
    setStatus('connected');
    await setupPeerConnection();
    sendSignal({ type: 'call:accept', callId: call.callId });
  };

  const handleReject = () => {
    sendSignal({ type: 'call:reject', callId: call.callId });
    cleanupMedia();
    onClose();
  };

  const handleEnd = () => {
    sendSignal({ type: 'call:end', callId: call.callId });
    cleanupMedia();
    onClose();
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !cameraOn;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCameraOn(next);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#101D35]/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl border border-[#263F65] bg-[#101D35] text-white overflow-hidden shadow-2xl">
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        {call.callType === 'video' ? (
          <div className="relative aspect-video bg-[#172A43] flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {status !== 'connected' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#101D35]/80 gap-3">
                <Avatar name={call.peer.displayName} src={call.peer.avatarUrl} size="xl" />
                <div className="text-lg font-display font-bold">{call.peer.displayName}</div>
                <div className="text-sm text-[#CFE5F7]">
                  {call.direction === 'incoming' ? 'Incoming video call' : 'Calling...'}
                </div>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-36 aspect-video rounded-xl object-cover border border-[#263F65] bg-[#172A43] shadow-lg"
            />
          </div>
        ) : (
          <div className="py-14 px-6 flex flex-col items-center justify-center gap-3">
            <Avatar name={call.peer.displayName} src={call.peer.avatarUrl} size="xl" />
            <div className="text-xl font-display font-bold">{call.peer.displayName}</div>
            <div className="text-sm text-[#A8B9D2]">@{call.peer.username}</div>
            <div className="text-sm font-mono tabular-nums text-[#CFE5F7]">
              {status === 'connected'
                ? formatDuration(elapsed)
                : call.direction === 'incoming'
                ? 'Incoming audio call'
                : 'Ringing...'}
            </div>
          </div>
        )}

        {mediaError && (
          <div className="px-6 py-2 bg-[#C45D61]/20 text-[#F5F8FB] text-xs text-center">
            {mediaError}
          </div>
        )}

        <div className="px-6 py-5 bg-[#172A43] border-t border-[#263F65] flex items-center justify-center gap-4">
          {status === 'ringing' && call.direction === 'incoming' ? (
            <>
              <button
                type="button"
                onClick={handleReject}
                className="h-12 px-6 rounded-full bg-[#C45D61] hover:opacity-90 text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity"
              >
                <PhoneOff className="w-4 h-4" />
                Decline
              </button>
              <button
                type="button"
                onClick={handleAccept}
                className="h-12 px-6 rounded-full bg-[#37866A] hover:opacity-90 text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity"
              >
                <Phone className="w-4 h-4" />
                Accept
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                  muted ? 'bg-[#C45D61] text-white' : 'bg-[#263F65] hover:bg-[#101D35] text-white'
                }`}
              >
                {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              {call.callType === 'video' && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOn ? 'Turn off camera' : 'Turn on camera'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                    !cameraOn ? 'bg-[#C45D61] text-white' : 'bg-[#263F65] hover:bg-[#101D35] text-white'
                  }`}
                >
                  {cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>
              )}
              <button
                type="button"
                onClick={handleEnd}
                aria-label="End call"
                className="h-12 px-6 rounded-full bg-[#C45D61] hover:opacity-90 text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity"
              >
                <PhoneOff className="w-4 h-4" />
                End call
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
