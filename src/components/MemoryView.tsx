import { useEffect, useRef, useState } from 'react';
import {
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Check,
  X,
  Plus,
  Camera,
  CameraOff,
  Upload,
  ScanEye,
  Volume2,
  Search,
  Monitor,
  MonitorOff,
} from 'lucide-react';
import type { MemoryItem, VisualMemoryItem } from '../types';

interface MemoryViewProps {
  memories: MemoryItem[];
  visuals: VisualMemoryItem[];
  languageCode: string;
  languageLabel: string;
  onAddMemory: (text: string) => void;
  onTogglePin: (id: string) => void;
  onUpdateMemory: (id: string, text: string) => void;
  onDeleteMemory: (id: string) => void;
  onAddVisual: (item: Omit<VisualMemoryItem, 'id' | 'createdAt'>) => void;
  onDeleteVisual: (id: string) => void;
  onSpeakText: (text: string) => void;
}

export function MemoryView({
  memories,
  visuals,
  languageCode,
  languageLabel,
  onAddMemory,
  onTogglePin,
  onUpdateMemory,
  onDeleteMemory,
  onAddVisual,
  onDeleteVisual,
  onSpeakText,
}: MemoryViewProps) {
  const [memoryInput, setMemoryInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pinned'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  // Camera & Visual Recall state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [visionPrompt, setVisionPrompt] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setScreenActive(false);
  };

  const toggleCamera = async () => {
    setCameraError(null);
    if (cameraActive) {
      stopCamera();
      return;
    }
    if (screenActive) stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Upload an image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError('Unable to access camera. Check permissions or upload a photo below.');
    }
  };

  const toggleScreenShare = async () => {
    setCameraError(null);
    if (screenActive) {
      stopCamera();
      return;
    }
    if (cameraActive) stopCamera();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCameraError('Screen sharing is not available on this device/browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopCamera();
        };
      }
      streamRef.current = stream;
      setScreenActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError('Screen sharing was cancelled or blocked.');
    }
  };

  const analyzeImage = async (dataUrl: string, mimeType: string) => {
    setIsAnalyzing(true);
    setVisionError(null);
    try {
      const res = await fetch('/api/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
          prompt: visionPrompt.trim(),
          languageCode,
          languageLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not analyze image.');
      }
      onAddVisual({
        imageDataUrl: dataUrl,
        caption: data.analysis,
        prompt: visionPrompt.trim() || 'Visual snapshot',
      });
      setVisionPrompt('');
    } catch (err) {
      setVisionError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const captureSnapshot = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    await analyzeImage(dataUrl, 'image/jpeg');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void analyzeImage(reader.result, file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = memoryInput.trim();
    if (!trimmed) return;
    onAddMemory(trimmed);
    setMemoryInput('');
  };

  const filteredMemories = memories
    .filter((m) => (filterMode === 'pinned' ? m.pinned : true))
    .filter((m) =>
      searchQuery.trim()
        ? m.text.toLowerCase().includes(searchQuery.trim().toLowerCase())
        : true
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

  const pinnedCount = memories.filter((m) => m.pinned).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start animate-view-enter">
      {/* Smart Memory */}
      <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-lg text-white">Smart Memory</h2>
            <p className="text-[13px] text-[#8ba5c2] mt-0.5">
              Save your name, goals, and preferences. Pinned items guide every reply.
            </p>
          </div>
          <span className="text-xs text-[#8ba5c2] font-mono-num whitespace-nowrap pt-1">
            {memories.length} saved · {pinnedCount} pinned
          </span>
        </div>

        <form onSubmit={handleAddMemory} className="flex gap-2">
          <input
            type="text"
            value={memoryInput}
            onChange={(e) => setMemoryInput(e.target.value)}
            placeholder="e.g. Mera naam Zeeshan hai, mujhe tech pasand hai"
            aria-label="New memory"
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
          />
          <button
            type="submit"
            disabled={!memoryInput.trim()}
            className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/30 text-[#031018] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Save
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="inline-flex p-1 rounded-lg bg-[#070d19] border border-[#94c8e6]/12">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filterMode === 'all' ? 'bg-cyan-400/18 text-white' : 'text-[#8ba5c2] hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('pinned')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filterMode === 'pinned'
                  ? 'bg-cyan-400/18 text-white'
                  : 'text-[#8ba5c2] hover:text-white'
              }`}
            >
              Pinned
            </button>
          </div>

          <div className="relative flex-1 min-w-[160px] max-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#6f88a6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memories"
              aria-label="Search memories"
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#070d19] border border-[#94c8e6]/14 text-xs text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/50"
            />
          </div>
        </div>

        <div className="divide-y divide-[#94c8e6]/10">
          {filteredMemories.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#7f9ab8]">
              {memories.length === 0
                ? 'No memories saved yet. Add a fact above or click Save memory in chat.'
                : 'No memories match this filter.'}
            </p>
          ) : (
            filteredMemories.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#070d19] border border-cyan-400/45 text-sm text-white focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (editingText.trim()) {
                              onUpdateMemory(item.id, editingText.trim());
                            }
                            setEditingId(null);
                          }}
                          aria-label="Save edit"
                          className="w-9 h-9 rounded-lg bg-cyan-400/20 text-cyan-200 flex items-center justify-center hover:bg-cyan-400/30"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel edit"
                          className="w-9 h-9 rounded-lg bg-white/[0.05] text-slate-300 flex items-center justify-center hover:bg-white/[0.1]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm text-[#eef6ff] leading-relaxed break-words">
                          {item.text}
                        </p>
                        <p className="text-[11px] text-[#7f9ab8] mt-1 font-mono-num">
                          {item.pinned ? 'Pinned · ' : ''}
                          {new Date(item.updatedAt).toLocaleDateString()}
                        </p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePin(item.id)}
                        title={item.pinned ? 'Unpin' : 'Pin to context'}
                        aria-label={item.pinned ? 'Unpin memory' : 'Pin memory'}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                          item.pinned
                            ? 'text-cyan-300 bg-cyan-400/12'
                            : 'text-[#8ba5c2] hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        {item.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingText(item.text);
                        }}
                        title="Edit memory"
                        aria-label="Edit memory"
                        className="w-9 h-9 rounded-lg text-[#8ba5c2] hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(item.id)}
                        title="Delete memory"
                        aria-label="Delete memory"
                        className="w-9 h-9 rounded-lg text-[#8ba5c2] hover:text-rose-300 hover:bg-rose-500/10 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Visual Memory & Camera Vision */}
      <section className="rounded-2xl border border-[#94c8e6]/15 bg-[#0b1221]/82 p-5 space-y-4">
        <div>
          <h2 className="font-display font-semibold text-lg text-white">
            Visual Memory & Camera Vision
          </h2>
          <p className="text-[13px] text-[#8ba5c2] mt-0.5">
            Capture from your camera or upload a photo to save it with an AI description.
          </p>
        </div>

        <input
          type="text"
          value={visionPrompt}
          onChange={(e) => setVisionPrompt(e.target.value)}
          placeholder="Optional question (e.g. Read this label or identify this item)"
          aria-label="Optional vision question"
          className="w-full h-11 px-3.5 rounded-xl bg-[#070d19] border border-[#94c8e6]/18 text-sm text-[#eef6ff] placeholder:text-[#6f88a6] focus:outline-none focus:border-cyan-400/60"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleCamera}
            className={`inline-flex items-center justify-center gap-2 px-4 h-11 rounded-xl border text-sm font-medium transition-colors flex-1 min-w-[130px] ${
              cameraActive
                ? 'border-rose-400/40 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                : 'border-cyan-400/35 bg-cyan-400/14 text-cyan-100 hover:bg-cyan-400/22'
            }`}
          >
            {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {cameraActive ? 'Stop camera' : 'Open camera'}
          </button>

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`inline-flex items-center justify-center gap-2 px-4 h-11 rounded-xl border text-sm font-medium transition-colors flex-1 min-w-[130px] ${
              screenActive
                ? 'border-rose-400/40 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                : 'border-violet-400/35 bg-violet-400/14 text-violet-100 hover:bg-violet-400/22'
            }`}
          >
            {screenActive ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
            {screenActive ? 'Stop screen' : 'Share screen'}
          </button>

          {(cameraActive || screenActive) && (
            <button
              type="button"
              onClick={captureSnapshot}
              disabled={isAnalyzing}
              className="inline-flex items-center justify-center gap-2 px-4 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-400/40 text-[#031018] text-sm font-semibold transition-colors flex-1 min-w-[140px]"
            >
              <ScanEye className="w-4 h-4" />
              {isAnalyzing ? 'Analyzing…' : 'Capture & analyze'}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing}
            className="inline-flex items-center justify-center gap-2 px-4 h-11 rounded-xl border border-[#94c8e6]/20 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-[#dff2ff] transition-colors flex-1 min-w-[130px]"
          >
            <Upload className="w-4 h-4" />
            {isAnalyzing && !cameraActive && !screenActive ? 'Analyzing…' : 'Upload photo'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>

        {(cameraError || visionError) && (
          <p className="text-xs text-amber-300">{cameraError || visionError}</p>
        )}

        {(cameraActive || screenActive) && (
          <div className="rounded-xl overflow-hidden border border-cyan-400/25 bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-[280px] object-contain"
            />
          </div>
        )}

        {/* Saved Visual Snapshots */}
        <div className="pt-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#dcebfb]">Saved snapshots</h3>
            <span className="text-xs text-[#7f9ab8] font-mono-num">{visuals.length} items</span>
          </div>

          {visuals.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#7f9ab8] rounded-xl border border-dashed border-[#94c8e6]/16">
              Captured photos and AI descriptions will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visuals.map((v) => (
                <article
                  key={v.id}
                  className="rounded-xl overflow-hidden border border-[#94c8e6]/14 bg-[#070d19] flex flex-col"
                >
                  <img
                    src={v.imageDataUrl}
                    alt={v.prompt}
                    className="w-full h-36 object-cover bg-slate-900"
                  />
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <p className="text-xs leading-relaxed text-[#d7e8f9] line-clamp-4">
                      {v.caption}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[11px] text-[#7f9ab8]">
                      <span className="font-mono-num">
                        {new Date(v.createdAt).toLocaleDateString()}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSpeakText(v.caption)}
                          aria-label="Read description aloud"
                          className="w-8 h-8 rounded-lg hover:bg-white/[0.08] hover:text-cyan-300 flex items-center justify-center transition-colors"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteVisual(v.id)}
                          aria-label="Delete snapshot"
                          className="w-8 h-8 rounded-lg hover:bg-rose-500/12 hover:text-rose-300 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
