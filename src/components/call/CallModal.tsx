import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { supabase } from '../../lib/supabase';

interface CallModalProps {
  callId: string;
  peerName: string;
  callType: 'audio' | 'video';
  isInitiator: boolean;
  onClose: () => void;
}

export function CallModal({
  callId,
  peerName,
  callType,
  isInitiator,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<string>(isInitiator ? 'Calling...' : 'Connecting...');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(callType === 'video');
  const [duration, setDuration] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setDuration((d) => d + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
    pcRef.current = pc;

    const channel = supabase.channel(`axchat:call:${callId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
        setStatus('Connected');
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void channel.send({
          type: 'broadcast',
          event: 'ice',
          payload: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (!active) return;
      if (pc.connectionState === 'connected') setStatus('Connected');
      else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setStatus('Connection lost');
      }
    };

    channel
      .on('broadcast', { event: 'offer' }, async ({ payload }) => {
        if (!active) return;
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await channel.send({ type: 'broadcast', event: 'answer', payload: answer });
        setStatus('Connected');
      })
      .on('broadcast', { event: 'answer' }, async ({ payload }) => {
        if (!active) return;
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        setStatus('Connected');
      })
      .on('broadcast', { event: 'ice' }, async ({ payload }) => {
        if (!active || !payload) return;
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
        } catch {
          // ignore stale candidates
        }
      })
      .on('broadcast', { event: 'hangup' }, () => {
        if (active) onClose();
      })
      .subscribe(async (subStatus) => {
        if (subStatus !== 'SUBSCRIBED' || !active) return;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: callType === 'video',
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          stream.getTracks().forEach((t) => pc.addTrack(t, stream));
          if (localVideoRef.current && callType === 'video') {
            localVideoRef.current.srcObject = stream;
          }

          if (isInitiator) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await channel.send({ type: 'broadcast', event: 'offer', payload: offer });
          }
        } catch {
          if (active) setStatus('Camera / mic permission denied');
        }
      });

    return () => {
      active = false;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pc.close();
      void supabase?.removeChannel(channel);
    };
  }, [callId, callType, isInitiator, onClose]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const endCall = async () => {
    void channelRef.current?.send({ type: 'broadcast', event: 'hangup', payload: {} });
    await supabase
      ?.from('calls')
      .update({ status: 'ended', ended_at: new Date().toISOString() })
      .eq('id', callId);
    onClose();
  };

  const mm = String(Math.floor(duration / 60)).padStart(2, '0');
  const ss = String(duration % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-slate-950 text-white p-6">
      <div className="text-center space-y-1">
        <p className="text-xs uppercase tracking-wider text-teal-300">
          AXChat {callType === 'video' ? 'Video' : 'Audio'} Call
        </p>
        <h2 className="text-2xl font-bold">{peerName}</h2>
        <p className="text-sm text-slate-300">
          {status} · <span className="font-mono tabular-nums">{mm}:{ss}</span>
        </p>
      </div>

      <div className="relative flex flex-1 w-full max-w-3xl items-center justify-center my-6">
        {callType === 'video' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full max-h-[60vh] w-full rounded-3xl bg-slate-900 object-cover border border-white/10"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 h-36 w-28 sm:h-44 sm:w-36 rounded-2xl bg-slate-800 object-cover border-2 border-teal-400 shadow-lg"
            />
          </>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Avatar name={peerName} size="xl" />
            <p className="text-xs text-slate-400 max-w-xs text-center">
              WebRTC peer-to-peer signaling via Supabase Realtime. Enterprise NAT traversal requires a TURN server.
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-4">
        <Button
          variant="secondary"
          onClick={toggleMic}
          className="h-12 w-12 rounded-full p-0 bg-slate-800 border-white/15 text-white hover:bg-slate-700"
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          icon={micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5 text-rose-400" />}
        />
        {callType === 'video' && (
          <Button
            variant="secondary"
            onClick={toggleCam}
            className="h-12 w-12 rounded-full p-0 bg-slate-800 border-white/15 text-white hover:bg-slate-700"
            aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
            icon={camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5 text-rose-400" />}
          />
        )}
        <Button
          variant="danger"
          onClick={() => void endCall()}
          className="h-12 px-6 rounded-full"
          icon={<PhoneOff className="h-5 w-5" />}
        >
          End
        </Button>
      </div>
    </div>
  );
}
