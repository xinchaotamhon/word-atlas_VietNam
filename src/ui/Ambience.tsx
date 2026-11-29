import {
  AlertCircle,
  AudioLines,
  Check,
  CloudRain,
  Coffee,
  Flame,
  ListMusic,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat1,
  Sailboat,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Trees,
  Upload,
  Volume2,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { customMusic, formatBytes, type CustomMusicSnapshot, type CustomMusicTrack } from "../lib/customMusic";
import { AMBIENCE, primeCues, setAmbience, type AmbienceId } from "../lib/sound";
import { useMountEffect } from "../lib/useMountEffect";
import { store, useStore } from "../store/store";
import { toast } from "./Toast";

const ICONS: Record<AmbienceId, typeof CloudRain> = {
  stars: Sparkles,
  rain: CloudRain,
  sea: Waves,
  forest: Trees,
  fire: Flame,
  voyage: Sailboat,
  cafe: Coffee,
};

/** Keeps built-in ambience and custom music in sync with settings and user gesture arming. */
export function AmbienceController() {
  const ambience = useStore((s) => s.settings.ambience);
  const volume = useStore((s) => s.settings.ambienceVolume);
  const [armed, setArmed] = useState(false);

  useMountEffect(() => {
    void customMusic.init().then((snap) => {
      if (store.get().settings.ambience !== "off" && snap.activeTrackId) {
        void customMusic.stop();
      }
    });
    const arm = () => {
      primeCues();
      setArmed(true);
    };
    window.addEventListener("pointerdown", arm, { once: true });
    window.addEventListener("keydown", arm, { once: true });
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  });

  useEffect(() => {
    if (!armed) return;
    if (ambience !== "off") void customMusic.stop();
    void setAmbience(ambience === "off" ? null : ambience, volume);
  }, [armed, ambience, volume]);

  return null;
}

export function AmbiencePicker() {
  const [open, setOpen] = useState(false);
  const ambience = useStore((s) => s.settings.ambience);
  const ambienceVolume = useStore((s) => s.settings.ambienceVolume);
  const custom = useSyncExternalStore(customMusic.subscribe, customMusic.getSnapshot, customMusic.getSnapshot);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const builtinOn = ambience !== "off";
  const isOn = builtinOn || custom.playing;

  return (
    <div className="amb" ref={box}>
      <button
        type="button"
        className={`icon-btn amb-btn ${isOn ? "is-on" : ""}`}
        onClick={() => {
          if (!open) void customMusic.init();
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-label="Âm thanh nền & Nhạc của bạn"
        title="Âm thanh nền & Nhạc của bạn"
      >
        <AudioLines size={19} />
        {isOn && (
          <span className="amb-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </button>
      {open && <AmbiencePopover ambience={ambience} ambienceVolume={ambienceVolume} custom={custom} />}
    </div>
  );
}

function stopNonEscapeShortcut(e: ReactKeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") e.stopPropagation();
}

function AmbiencePopover({
  ambience,
  ambienceVolume,
  custom,
}: {
  ambience: ReturnType<typeof store.get>["settings"]["ambience"];
  ambienceVolume: number;
  custom: CustomMusicSnapshot;
}) {
  const builtinOn = ambience !== "off";
  const customActive = !builtinOn && custom.activeTrackId !== null;
  const [tab, setTab] = useState<"builtin" | "custom">(() => (customActive ? "custom" : "builtin"));
  const [urlInput, setUrlInput] = useState("");
  const [addingUrl, setAddingUrl] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastBuiltinVolumeRef = useRef(ambienceVolume > 0 ? ambienceVolume : 0.45);
  if (ambienceVolume > 0) lastBuiltinVolumeRef.current = ambienceVolume;

  const usingCustomSlider = !builtinOn && (tab === "custom" || customActive);
  const sliderEnabled = builtinOn || customActive || (tab === "custom" && custom.tracks.length > 0);
  const sliderValue = usingCustomSlider ? (custom.muted ? 0 : custom.volume) : ambienceVolume;
  const isMuted = usingCustomSlider ? custom.muted || custom.volume <= 0 : ambienceVolume <= 0;

  const handleSelectBuiltin = (id: AmbienceId) => {
    const sel = ambience === id;
    if (!sel) void customMusic.stop();
    store.settings({ ambience: sel ? "off" : id });
  };

  const handleTurnOff = () => {
    void customMusic.stop();
    store.settings({ ambience: "off" });
  };

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError(null);
    const { added, rejected } = await customMusic.addFiles(files);
    e.target.value = "";
    if (added.length > 0) {
      toast(`Đã thêm ${added.length} bản nhạc vào danh sách`, "ok");
    }
    if (rejected.length > 0) {
      toast(`Bỏ qua ${rejected.length} tệp không phải âm thanh hoặc rỗng`, "warn");
    }
  };

  const handleAddUrl = async (e: FormEvent) => {
    e.preventDefault();
    if (addingUrl) return;
    setAddingUrl(true);
    setFormError(null);
    try {
      const res = await customMusic.addUrl(urlInput);
      if (!res.ok) {
        setFormError(res.error);
        toast(res.error, "warn");
        return;
      }
      setUrlInput("");
      toast(`Đã thêm "${res.track.title}"`, "ok");
    } finally {
      setAddingUrl(false);
    }
  };

  const handlePlayToggle = async (trackId: string) => {
    setFormError(null);
    const wasPlaying = custom.activeTrackId === trackId && custom.playing;
    const ok = await customMusic.togglePlay(trackId);
    if (!wasPlaying && !ok) {
      const msg = customMusic.getSnapshot().error;
      if (msg) toast(msg, "warn");
    }
  };

  const handleDelete = async (track: CustomMusicTrack) => {
    if (editingId === track.id) setEditingId(null);
    await customMusic.deleteTrack(track.id);
    toast(`Đã xóa "${track.title}"`, "info");
  };

  const handleRenameSubmit = async (e: FormEvent, id: string) => {
    e.preventDefault();
    const ok = await customMusic.renameTrack(id, editingTitle);
    if (!ok) {
      setFormError("Tên bài nhạc không được để trống.");
      return;
    }
    setFormError(null);
    setEditingId(null);
  };

  const handleVolumeChange = (nextVol: number) => {
    if (usingCustomSlider) {
      void customMusic.setVolume(nextVol);
    } else {
      store.settings({ ambienceVolume: nextVol });
    }
  };

  const handleToggleMute = () => {
    if (!sliderEnabled) return;
    if (usingCustomSlider) {
      if (custom.muted || custom.volume <= 0) {
        if (custom.volume <= 0) void customMusic.setVolume(0.45);
        else void customMusic.setMuted(false);
      } else {
        void customMusic.setMuted(true);
      }
      return;
    }
    if (ambienceVolume <= 0) {
      store.settings({ ambienceVolume: lastBuiltinVolumeRef.current || 0.45 });
    } else {
      store.settings({ ambienceVolume: 0 });
    }
  };

  const activeError = formError ?? custom.error;

  return (
    <div className={`amb-pop ${tab === "custom" ? "is-custom" : ""}`} role="dialog" aria-label="Âm thanh nền & Nhạc của bạn">
      <div className="segmented segmented-wide amb-tabs" role="tablist" aria-label="Chế độ âm thanh">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "builtin"}
          className={tab === "builtin" ? "is-on" : ""}
          onClick={() => setTab("builtin")}
        >
          <AudioLines size={14} />
          <span>Âm thanh nền</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "custom"}
          className={tab === "custom" ? "is-on" : ""}
          onClick={() => setTab("custom")}
        >
          <Music size={14} />
          <span>Nhạc của bạn{custom.tracks.length > 0 ? ` (${custom.tracks.length})` : ""}</span>
        </button>
      </div>

      {tab === "builtin" ? (
        <div role="tabpanel" aria-label="Âm thanh nền">
          <p className="eyebrow">Âm thanh nền · Tập trung học tập</p>
          <ul className="amb-scene-list">
            {AMBIENCE.map(({ id, label }) => {
              const Icon = ICONS[id];
              const sel = ambience === id;
              return (
                <li key={id}>
                  <button type="button" className={sel ? "is-on" : ""} onClick={() => handleSelectBuiltin(id)} aria-pressed={sel}>
                    <Icon size={18} strokeWidth={1.7} />
                    <span>{label}</span>
                    {sel && <Check size={16} />}
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" className={!builtinOn && !customActive ? "is-on" : ""} onClick={handleTurnOff} aria-pressed={!builtinOn && !customActive}>
                <VolumeX size={18} strokeWidth={1.7} />
                <span>Yên tĩnh (Tắt)</span>
                {!builtinOn && !customActive && <Check size={16} />}
              </button>
            </li>
          </ul>
        </div>
      ) : (
        <div className="amb-custom" role="tabpanel" aria-label="Nhạc của bạn">
          <div className="amb-custom-head">
            <p className="eyebrow">Nhạc của bạn · Lưu ngoại tuyến</p>
            <button type="button" className="btn btn-ghost amb-upload-btn" onClick={() => fileInputRef.current?.click()}>
              <Upload size={15} />
              <span>Tải nhạc từ máy</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
              multiple
              hidden
              onChange={handleFiles}
            />
          </div>

          <form className="amb-url-form" onSubmit={handleAddUrl}>
            <input
              type="text"
              inputMode="url"
              className="amb-url-input"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (formError) setFormError(null);
                customMusic.clearError();
              }}
              onKeyDown={stopNonEscapeShortcut}
              placeholder="Dán link nhạc (https://...)"
              aria-label="Liên kết âm thanh trực tiếp"
            />
            <button type="submit" className="btn btn-primary amb-url-add" disabled={addingUrl}>
              <Plus size={15} />
              <span>Thêm</span>
            </button>
          </form>

          <div className="amb-custom-controls">
            <div className="segmented amb-loop-seg" role="group" aria-label="Chế độ lặp nhạc">
              <button
                type="button"
                className={custom.loopMode === "single" ? "is-on" : ""}
                onClick={() => void customMusic.setLoopMode("single")}
                aria-pressed={custom.loopMode === "single"}
              >
                <Repeat1 size={14} />
                <span>Lặp 1 bài</span>
              </button>
              <button
                type="button"
                className={custom.loopMode === "playlist" ? "is-on" : ""}
                onClick={() => void customMusic.setLoopMode("playlist")}
                aria-pressed={custom.loopMode === "playlist"}
              >
                <ListMusic size={14} />
                <span>Nghe nối tiếp</span>
              </button>
            </div>
            {custom.tracks.length > 0 && (
              <div className="amb-transport">
                <button type="button" className="icon-btn" onClick={() => void customMusic.prevTrack()} aria-label="Bài trước" title="Bài trước">
                  <SkipBack size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => void customMusic.nextTrack()} aria-label="Bài tiếp theo" title="Bài tiếp theo">
                  <SkipForward size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void customMusic.stop()}
                  disabled={!customActive && !custom.playing}
                  aria-label="Dừng phát nhạc"
                  title="Dừng phát nhạc"
                >
                  <Square size={14} />
                </button>
              </div>
            )}
          </div>

          {activeError && (
            <p className="amb-error" role="alert">
              <AlertCircle size={14} />
              <span>{activeError}</span>
            </p>
          )}

          {custom.tracks.length === 0 ? (
            <div className="amb-empty">
              <Music size={20} strokeWidth={1.6} />
              <p>Chưa có bản nhạc nào. Tải tệp âm thanh từ thiết bị hoặc dán liên kết trực tiếp ở trên.</p>
            </div>
          ) : (
            <div className="amb-track-list" role="list">
              {custom.tracks.map((track) => {
                const isSelected = !builtinOn && custom.activeTrackId === track.id;
                const isPlaying = isSelected && custom.playing;
                if (editingId === track.id) {
                  return (
                    <form key={track.id} className="amb-rename-form" onSubmit={(e) => void handleRenameSubmit(e, track.id)}>
                      <input
                        type="text"
                        className="amb-rename-input"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditingId(null);
                          } else {
                            stopNonEscapeShortcut(e);
                          }
                        }}
                        aria-label="Tên bài nhạc mới"
                        autoFocus
                      />
                      <button type="submit" className="icon-btn amb-track-action" aria-label="Lưu tên">
                        <Check size={14} />
                      </button>
                      <button type="button" className="icon-btn amb-track-action" onClick={() => setEditingId(null)} aria-label="Hủy đổi tên">
                        <X size={14} />
                      </button>
                    </form>
                  );
                }
                const meta =
                  track.sourceType === "file"
                    ? `Tệp${track.sizeBytes > 0 ? ` · ${formatBytes(track.sizeBytes)}` : ""}`
                    : "Liên kết";
                return (
                  <div key={track.id} role="listitem" className={`amb-track ${isSelected ? "is-on" : ""}`}>
                    <button
                      type="button"
                      className="amb-track-play"
                      onClick={() => void handlePlayToggle(track.id)}
                      aria-pressed={isPlaying}
                      aria-label={isPlaying ? `Tạm dừng ${track.title}` : `Phát ${track.title}`}
                    >
                      <span className="amb-track-icon">{isPlaying ? <Pause size={15} /> : <Play size={15} />}</span>
                      <span className="amb-track-info">
                        <span className="amb-track-title">{track.title}</span>
                        <span className="amb-track-meta">{meta}</span>
                      </span>
                    </button>
                    <div className="amb-track-actions">
                      <button
                        type="button"
                        className="icon-btn amb-track-action"
                        onClick={() => {
                          setEditingId(track.id);
                          setEditingTitle(track.title);
                        }}
                        aria-label={`Đổi tên ${track.title}`}
                        title="Đổi tên"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn amb-track-action amb-track-del"
                        onClick={() => void handleDelete(track)}
                        aria-label={`Xóa ${track.title}`}
                        title="Xóa"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="amb-vol">
        <button
          type="button"
          className={`icon-btn amb-mute-btn ${isMuted ? "is-on" : ""}`}
          onClick={handleToggleMute}
          disabled={!sliderEnabled}
          aria-label={isMuted ? "Bỏ tắt tiếng" : "Tắt tiếng"}
          title={isMuted ? "Bỏ tắt tiếng" : "Tắt tiếng"}
        >
          {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <label className="amb-vol-slider">
          <span>Âm lượng</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sliderValue}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
            disabled={!sliderEnabled}
          />
        </label>
      </div>
      <p className="amb-note">Âm thanh nền và nhạc sẽ tự động giảm nhỏ khi phát âm từ vựng.</p>
    </div>
  );
}
