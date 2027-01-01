import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { supabase } from '../../lib/supabase';

interface CallModalProps {
  callId: string;
  peerName: string;
  callType: 'audio' | 'video';
  isInitiator: boolean;
  initialScreenShare?: boolean;
  onClose: () => void;
}

export function CallModal({
  callId,
  peerName,
  callType,
  isInitiator,
  initialScreenShare = false,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<string>(isInitiator ? 'Calling...' : 'Connecting...');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(callType === 'video');
  const [screenSharing, setScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [quality, setQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [duration, setDuration] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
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
        setStatus('Reconnecting...');
        setQuality('poor');
      }
    };

    const statsInterval = window.setInterval(async () => {
      if (!active || pc.connectionState !== 'connected') return;
      try {
        const stats = await pc.getStats();
        let rtt = 0;
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
            rtt = report.currentRoundTripTime * 1000;
          }
        });
        setQuality(rtt > 300 ? 'poor' : rtt > 150 ? 'fair' : 'good');
      } catch {
        // ignore stats errors
      }
    }, 3000);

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
            video: callType === 'video' ? { facingMode: 'user' } : false,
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

          if (initialScreenShare) {
            try {
              const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
              screenStreamRef.current = display;
              const sTrack = display.getVideoTracks()[0];
              if (sTrack) {
                const vSender = pc.getSenders().find((sd) => sd.track?.kind === "video");
                if (vSender) await vSender.replaceTrack(sTrack);
                else pc.addTrack(sTrack, display);
                if (localVideoRef.current) localVideoRef.current.srcObject = display;
                setScreenSharing(true);
                sTrack.onended = () => {
                  setScreenSharing(false);
                };
              }
            } catch {
              // user cancelled screen share picker; continue call with audio/video
            }
          }

          if (isInitiator) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await channel.send({ type: 'broadcast', event: 'offer', payload: offer });
          } else {
            await supabase?.rpc('respond_call', { p_call_id: callId, p_action: 'accept' });
          }
        } catch {
          if (active) setStatus('Camera / mic permission denied');
        }
      });

    return () => {
      active = false;
      window.clearInterval(statsInterval);
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pc.close();
      void supabase?.removeChannel(channel);
    };
  }, [callId, callType, initialScreenShare, isInitiator, onClose]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
  };

  const switchCamera = async () => {
    if (callType !== 'video' || !pcRef.current) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextMode } });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) await sender.replaceTrack(newTrack);
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      if (localStreamRef.current && newTrack) {
        const audioTracks = localStreamRef.current.getAudioTracks();
        const combined = new MediaStream([...audioTracks, newTrack]);
        localStreamRef.current = combined;
        if (localVideoRef.current) localVideoRef.current.srcObject = combined;
      }
      setFacingMode(nextMode);
    } catch {
      // ignore if device has single camera
    }
  };

  const toggleScreenShare = async () => {
    if (!pcRef.current) return;
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) await sender.replaceTrack(camTrack);
      if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setScreenSharing(false);
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = display;
      const track = display.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && track) await sender.replaceTrack(track);
      else if (track) pcRef.current.addTrack(track, display);
      if (localVideoRef.current) localVideoRef.current.srcObject = display;
      track.onended = () => { void toggleScreenShare(); };
      setScreenSharing(true);
    } catch {
      // user cancelled screen share
    }
  };

  const copyCallLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/calls?join=${encodeURIComponent(callId)}`);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const endCall = async () => {
    void channelRef.current?.send({ type: 'broadcast', event: 'hangup', payload: {} });
    await supabase?.rpc('respond_call', { p_call_id: callId, p_action: 'end' });
    onClose();
  };

  const mm = String(Math.floor(duration / 60)).padStart(2, '0');
  const ss = String(duration % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-slate-950 text-white p-5 sm:p-6">
      <div className="w-full max-w-3xl flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs">
          <Wifi className={`h-4 w-4 ${quality === 'good' ? 'text-emerald-400' : quality === 'fair' ? 'text-amber-400' : 'text-rose-400'}`} />
          <span className="capitalize text-slate-300">{quality} signal</span>
        </div>
        <div className="text-center">
          <p className="text-[11px] uppercase tracking-wider text-[var(--accent)]">
            AXChat {callType === 'video' ? 'Video' : 'Audio'} Call
          </p>
          <h2 className="text-lg sm:text-xl font-bold">{peerName}</h2>
          <p className="text-xs text-slate-300">
            {status} · <span className="font-mono tabular-nums">{mm}:{ss}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void copyCallLink()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 cursor-pointer"
        >
          {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Call Link'}</span>
        </button>
      </div>

      <div className="relative flex flex-1 w-full max-w-3xl items-center justify-center my-5">
        {callType === 'video' || screenSharing ? (
          <>
            <video ref={remoteVideoRef} autoPlay playsInline className="h-full max-h-[62vh] w-full rounded-3xl bg-slate-900 object-cover border border-white/10" />
            <video ref={localVideoRef} autoPlay muted playsInline className="absolute bottom-4 right-4 h-32 w-24 sm:h-44 sm:w-36 rounded-2xl bg-slate-800 object-cover border-2 border-[var(--brand)] shadow-lg" />
          </>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Avatar name={peerName} size="xl" />
            <p className="text-xs text-slate-400 max-w-xs text-center">
              WebRTC signaling via Supabase Realtime. For strict corporate/mobile NATs, configure a TURN relay.
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="secondary"
          onClick={toggleMic}
          className="h-12 w-12 rounded-full p-0 bg-slate-800 border-white/15 text-white hover:bg-slate-700"
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          icon={micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5 text-rose-400" />}
        />
        {callType === 'video' && (
          <>
            <Button
              variant="secondary"
              onClick={toggleCam}
              className="h-12 w-12 rounded-full p-0 bg-slate-800 border-white/15 text-white hover:bg-slate-700"
              aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
              icon={camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5 text-rose-400" />}
            />
            <Button
              variant="secondary"
              onClick={() => void switchCamera()}
              className="h-12 w-12 rounded-full p-0 bg-slate-800 border-white/15 text-white hover:bg-slate-700"
              aria-label="Switch camera"
              title="Switch camera"
              icon={<RefreshCw className="h-5 w-5" />}
            />
          </>
        )}
        <Button
          variant="secondary"
          onClick={() => void toggleScreenShare()}
          className={`h-12 w-12 rounded-full p-0 border-white/15 text-white ${screenSharing ? 'bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)]' : 'bg-slate-800 hover:bg-slate-700'}`}
          aria-label={screenSharing ? 'Stop screen share' : 'Share screen'}
          title={screenSharing ? 'Stop screen share' : 'Share screen'}
          icon={screenSharing ? <MonitorOff className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
        />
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
