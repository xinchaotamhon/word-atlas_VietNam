import {
  Bird,
  Cat,
  Check,
  Copy,
  Dog,
  Fish,
  Globe,
  Laptop,
  Rabbit,
  RefreshCw,
  Snail,
  Squirrel,
  Swords,
  Trophy,
  Turtle,
  Volume2,
  Wifi,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import {
  ARENA_ANIMALS,
  ARENA_P2P_RELAY_COUNT,
  ARENA_ROUND_SIZE,
  type ArenaAnimalId,
  type ArenaConnection,
  type ArenaDeckItem,
  type ArenaIdentity,
  type ArenaMode,
  type ArenaTransportKind,
  buildRoomCode,
  connectArena,
  createArenaIdentity,
  DEFAULT_ARENA_RELAY_URL,
  loadOrCreateArenaIdentity,
  normalizeRelayWsUrl,
  parseArenaInviteFromHash,
  pickArenaDeck,
  readRelayUrl,
  saveArenaIdentity,
  saveRelayUrl,
} from "../lib/arena";
import { play } from "../lib/audio";
import { openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { clean, promptCells, same, typingDelta } from "../lib/typing";
import { useMountEffect } from "../lib/useMountEffect";
import { useStore } from "../store/store";
import { toast } from "../ui/Toast";

type ArenaPhase = "setup" | "waiting" | "playing" | "done";

const dailyCache: { data: Record<string, [string, string]> | null } = { data: null };

async function loadDailySentences(): Promise<Record<string, [string, string]>> {
  if (dailyCache.data) return dailyCache.data;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const res = await fetch(`${base}/atlas/sentences-daily.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as Record<string, [string, string]>;
  dailyCache.data = json;
  return json;
}

function AnimalBadge({ animal, name }: { animal: ArenaAnimalId; name: string }) {
  const meta = ARENA_ANIMALS.find((a) => a.id === animal) ?? ARENA_ANIMALS[0];
  const Icon =
    animal === "cat"
      ? Cat
      : animal === "dog"
        ? Dog
        : animal === "bird"
          ? Bird
          : animal === "fish"
            ? Fish
            : animal === "turtle"
              ? Turtle
              : animal === "squirrel"
                ? Squirrel
                : animal === "snail"
                  ? Snail
                  : Rabbit;
  return (
    <span className={`arena-avatar tone-${meta.tint}`}>
      <span className="arena-avatar-icon" aria-hidden="true">
        <Icon size={20} strokeWidth={1.9} />
      </span>
      <span className="arena-avatar-name">{name}</span>
    </span>
  );
}

function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "--";
  const sec = ms / 1000;
  return sec < 60 ? `${sec.toFixed(1)} giây` : `${Math.floor(sec / 60)}p ${Math.round(sec % 60)}g`;
}

export function Arena() {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);

  const [me, setMe] = useState<ArenaIdentity>(() => loadOrCreateArenaIdentity());
  const [relayUrl, setRelayUrlState] = useState(() => readRelayUrl());
  const [transport, setTransport] = useState<ArenaTransportKind>(() => (readRelayUrl() ? "edge" : "p2p"));
  const [mode, setMode] = useState<ArenaMode>("word");
  const [topic, setTopic] = useState<string>("all");
  const [matchKind, setMatchKind] = useState<"random" | "room">(() =>
    parseArenaInviteFromHash(window.location.hash) ? "room" : "random",
  );
  const [roomCode, setRoomCode] = useState(
    () => parseArenaInviteFromHash(window.location.hash)?.roomCode || buildRoomCode(),
  );

  const [phase, setPhase] = useState<ArenaPhase>("setup");
  const [statusNote, setStatusNote] = useState<string>("");
  const [errorBanner, setErrorBanner] = useState<{ message: string; fromP2p: boolean } | null>(null);
  const [peer, setPeer] = useState<ArenaIdentity | null>(null);
  const [peerLeft, setPeerLeft] = useState(false);

  const [roundId, setRoundId] = useState("");
  const [deck, setDeck] = useState<ArenaDeckItem[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [typedValue, setTypedValue] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [myDone, setMyDone] = useState(0);
  const [myElapsed, setMyElapsed] = useState<number | null>(null);
  const [peerDone, setPeerDone] = useState(0);
  const [peerElapsed, setPeerElapsed] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const connRef = useRef<ArenaConnection | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const phaseRef = useRef<ArenaPhase>(phase);
  phaseRef.current = phase;

  useMountEffect(() => {
    const onHashChange = () => {
      const invite = parseArenaInviteFromHash(window.location.hash);
      if (invite && phaseRef.current === "setup") {
        setMatchKind("room");
        setRoomCode(invite.roomCode);
        setTransport(readRelayUrl() ? "edge" : "p2p");
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      connRef.current?.close();
      connRef.current = null;
    };
  });

  const rerollAnimal = () => {
    const next = createArenaIdentity();
    saveArenaIdentity(next);
    setMe(next);
  };

  const playCardAudio = (item: ArenaDeckItem | undefined) => {
    if (!item) return;
    const w = atlas.byId.get(item.id);
    const kind = item.audioKind === "ex" ? "ex" : accent;
    const url = w ? atlas.audio(w, kind) : null;
    void play(url, item.target, item.audioKind === "ex" ? "uk" : accent);
  };

  const stopConnection = () => {
    connRef.current?.close();
    connRef.current = null;
    setPhase("setup");
    setPeer(null);
    setPeerLeft(false);
    setStatusNote("");
    setErrorBanner(null);
  };

  const startSearch = async (overrideTransport?: ArenaTransportKind) => {
    const activeTransport = overrideTransport ?? transport;
    if (overrideTransport) setTransport(overrideTransport);
    connRef.current?.close();
    connRef.current = null;
    setPeer(null);
    setPeerLeft(false);
    setErrorBanner(null);
    setDeck([]);
    setCardIdx(0);
    setTypedValue("");
    setMyDone(0);
    setPeerDone(0);
    setMyElapsed(null);
    setPeerElapsed(null);

    let dailyData: Record<string, [string, string]> | null = null;
    if (mode === "daily") {
      try {
        dailyData = await loadDailySentences();
      } catch {
        toast("Không tải được bộ câu hàng ngày", "warn");
        return;
      }
    }

    const activeRoom = matchKind === "room" ? roomCode.trim().toUpperCase() || buildRoomCode() : "";
    if (matchKind === "room" && activeRoom !== roomCode) setRoomCode(activeRoom);

    setPhase("waiting");
    setStatusNote(
      activeRoom
        ? `Đang chờ đối thủ vào phòng ${activeRoom}...`
        : "Đang ghép cặp người chơi cùng chủ đề...",
    );

    const newRoundId = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    connRef.current = connectArena({
      transport: activeTransport,
      me,
      topic,
      mode,
      roomCode: activeRoom,
      relayUrl,
      onEvent(pkt) {
        if (pkt.type === "error") {
          connRef.current?.close();
          connRef.current = null;
          toast(pkt.message, "warn");
          setStatusNote(pkt.message);
          setErrorBanner({ message: pkt.message, fromP2p: activeTransport === "p2p" });
          setPhase("setup");
          return;
        }
        if (pkt.type === "matched") {
          setPeer(pkt.peer);
          setPeerLeft(false);
          if (pkt.role === "host") {
            const items = pickArenaDeck(atlas, topic, mode, dailyData, ARENA_ROUND_SIZE);
            setRoundId(newRoundId);
            setDeck(items);
            setCardIdx(0);
            setTypedValue("");
            setStartedAt(Date.now());
            setPhase("playing");
            connRef.current?.send({ type: "deck", roundId: newRoundId, items });
            playCardAudio(items[0]);
            setTimeout(() => inputRef.current?.focus(), 60);
          } else {
            setStatusNote(`Đã ghép với ${pkt.peer.name}, đang nhận bộ câu...`);
          }
          return;
        }
        if (pkt.type === "deck") {
          setRoundId(pkt.roundId);
          setDeck(pkt.items);
          setCardIdx(0);
          setTypedValue("");
          setStartedAt(Date.now());
          setPhase("playing");
          playCardAudio(pkt.items[0]);
          setTimeout(() => inputRef.current?.focus(), 60);
          return;
        }
        if (pkt.type === "progress") {
          setPeerDone(pkt.doneCount);
          if (pkt.finishedAt !== null) {
            setPeerElapsed(pkt.finishedAt);
          }
          return;
        }
        if (pkt.type === "peer_left") {
          connRef.current?.close();
          connRef.current = null;
          setPeerLeft(true);
          toast("Đối thủ đã rời trận", "warn");
          if (phaseRef.current === "waiting") {
            setStatusNote("Đối thủ đã rời trước khi trận đấu bắt đầu.");
            setPhase("setup");
          }
        }
      },
    });
  };

  const handleTyping = (next: string) => {
    if (phase !== "playing" || !deck[cardIdx]) return;
    const target = deck[cardIdx].target;
    const d = typingDelta(typedValue, next, target);
    if (d.total > 0) void cue("key");
    setTypedValue(next);

    if (clean(next).length >= clean(target).length && same(next.trimEnd(), target)) {
      void cue("correct");
      const nextDone = cardIdx + 1;
      setMyDone(nextDone);
      if (nextDone >= deck.length) {
        const finished = Date.now() - startedAt;
        setMyElapsed(finished);
        setPhase("done");
        connRef.current?.send({
          type: "progress",
          roundId,
          doneCount: nextDone,
          finishedAt: finished,
        });
      } else {
        connRef.current?.send({
          type: "progress",
          roundId,
          doneCount: nextDone,
          finishedAt: null,
        });
        setCardIdx(nextDone);
        setTypedValue("");
        playCardAudio(deck[nextDone]);
        setTimeout(() => inputRef.current?.focus(), 40);
      }
    }
  };

  const currentCard = deck[cardIdx];
  const won =
    myElapsed !== null && (peerElapsed === null || myElapsed <= peerElapsed);

  return (
    <div className="page arena-page">
      <header className="arena-head">
        <div>
          <p className="eyebrow">
            <Swords size={14} /> Đấu trường nghe - viết thời gian thực
          </p>
          <h1 className="display">Nghe nhanh, gõ chuẩn cùng bạn.</h1>
          <p className="lede">
            Chọn chủ đề, nhận {ARENA_ROUND_SIZE} thẻ ngẫu nhiên chỉ phát âm thanh (ẩn toàn bộ chữ), ai hoàn thành trước giành chiến thắng.
          </p>
        </div>

        <div className="arena-me-card">
          <AnimalBadge animal={me.animal} name={me.name} />
          <button
            type="button"
            className="chip-btn"
            onClick={rerollAnimal}
            disabled={phase === "playing"}
            title="Đổi biệt danh thú cưng ngẫu nhiên"
          >
            <RefreshCw size={14} /> Đổi thú cưng
          </button>
        </div>
      </header>

      {phase === "setup" && (
        <section className="arena-setup">
          {errorBanner && (
            <div className="arena-warn-box" role="alert">
              <p className="arena-hint" style={{ color: "var(--ink)" }}>
                {errorBanner.message}
              </p>
              {errorBanner.fromP2p && (
                <div className="arena-cta-row" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setErrorBanner(null);
                      if (normalizeRelayWsUrl(relayUrl)) {
                        void startSearch("edge");
                      } else {
                        setTransport("edge");
                      }
                    }}
                  >
                    <Globe size={16} /> Chuyển sang Edge Relay
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="arena-panel">
            <h2>1. Kênh kết nối</h2>
            <div className="arena-transport-grid" role="group" aria-label="Chọn kênh kết nối đấu trường">
              <button
                type="button"
                className={`arena-choice-card ${transport === "edge" ? "is-on" : ""}`}
                onClick={() => {
                  setTransport("edge");
                  setErrorBanner(null);
                }}
              >
                <Globe size={18} />
                <div>
                  <strong>Cloudflare Edge Relay (WebSocket)</strong>
                  <small>Ghép cặp ngẫu nhiên &amp; phòng riêng ổn định qua mọi mạng Wi-Fi, 4G/5G.</small>
                </div>
              </button>
              <button
                type="button"
                className={`arena-choice-card ${transport === "p2p" ? "is-on" : ""}`}
                onClick={() => {
                  setTransport("p2p");
                  setErrorBanner(null);
                }}
              >
                <Wifi size={18} />
                <div>
                  <strong>P2P Trực tiếp (Trystero Nostr)</strong>
                  <small>Kết nối ngang hàng WebRTC qua {ARENA_P2P_RELAY_COUNT} Nostr relay, không cần máy chủ riêng.</small>
                </div>
              </button>
              <button
                type="button"
                className={`arena-choice-card ${transport === "local" ? "is-on" : ""}`}
                onClick={() => {
                  setTransport("local");
                  setErrorBanner(null);
                }}
              >
                <Laptop size={18} />
                <div>
                  <strong>Đấu 2 tab cùng máy</strong>
                  <small>Thử ngay tức thì hoặc đấu hai người trên cùng trình duyệt (BroadcastChannel, không cần mạng).</small>
                </div>
              </button>
            </div>

            {transport === "edge" && (
              <>
                <p className="arena-hint">
                  {normalizeRelayWsUrl(relayUrl)
                    ? "Sẵn sàng ghép cặp trực tuyến qua Edge Relay — bấm Tìm đối thủ để chơi ngay."
                    : "Chưa có Edge Relay mặc định — bạn có thể chọn P2P Trực tiếp hoặc nhập địa chỉ máy chủ riêng bên dưới."}
                </p>
                <details>
                  <summary className="arena-hint" style={{ cursor: "pointer" }}>
                    Máy chủ riêng (nâng cao)
                  </summary>
                  <div className="arena-relay-box" style={{ marginTop: 10 }}>
                    <label className="arena-field" htmlFor="arena-relay-url">
                      <span>Địa chỉ Edge Relay tùy chỉnh (<code>wss://...</code> hoặc <code>https://...</code>)</span>
                      <input
                        id="arena-relay-url"
                        aria-label="Địa chỉ Edge Relay tùy chỉnh"
                        value={relayUrl}
                        onChange={(e) => {
                          setRelayUrlState(e.target.value);
                          saveRelayUrl(e.target.value);
                        }}
                        placeholder="https://..."
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </label>
                    {DEFAULT_ARENA_RELAY_URL && relayUrl.trim() !== DEFAULT_ARENA_RELAY_URL && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => {
                          setRelayUrlState(DEFAULT_ARENA_RELAY_URL);
                          saveRelayUrl("");
                        }}
                      >
                        <RefreshCw size={14} /> Khôi phục mặc định
                      </button>
                    )}
                    <p className="arena-hint">
                      Dành cho người muốn tự vận hành máy chủ Cloudflare Workers riêng từ mã nguồn <code>arena-worker</code>.
                    </p>
                  </div>
                </details>
              </>
            )}

            {transport === "p2p" && (
              <p className="arena-hint">
                Kết nối trực tiếp qua WebRTC và {ARENA_P2P_RELAY_COUNT} Nostr relay đã kiểm tra. Nếu hai mạng chặn WebRTC/NAT, bạn có thể chuyển sang Cloudflare Edge Relay.
              </p>
            )}
          </div>

          <div className="arena-panel">
            <h2>2. Thể thức & Chủ đề thi đấu</h2>
            <div className="arena-row-group">
              <div className="segmented" role="group" aria-label="Loại thẻ đấu">
                <button
                  type="button"
                  className={mode === "word" ? "is-on" : ""}
                  onClick={() => setMode("word")}
                >
                  Từ vựng
                </button>
                <button
                  type="button"
                  className={mode === "daily" ? "is-on" : ""}
                  onClick={() => setMode("daily")}
                >
                  Câu Hàng ngày
                </button>
              </div>

              <div className="segmented" role="group" aria-label="Hình thức ghép trận">
                <button
                  type="button"
                  className={matchKind === "random" ? "is-on" : ""}
                  onClick={() => setMatchKind("random")}
                >
                  Ghép ngẫu nhiên
                </button>
                <button
                  type="button"
                  className={matchKind === "room" ? "is-on" : ""}
                  onClick={() => setMatchKind("room")}
                >
                  Phòng theo mã
                </button>
              </div>
            </div>

            {matchKind === "room" && (
              <div className="arena-room-row">
                <label className="arena-field" htmlFor="arena-room-code">
                  <span>Mã phòng (cùng nhập 1 mã để gặp nhau)</span>
                  <input
                    id="arena-room-code"
                    aria-label="Mã phòng"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 8))}
                    placeholder="VD: AR29K"
                    spellCheck={false}
                  />
                </label>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setRoomCode(buildRoomCode())}
                >
                  <RefreshCw size={14} /> Tạo mã mới
                </button>
              </div>
            )}

            <div className="chips chips-scroll" role="group" aria-label="Chọn chủ đề thi đấu">
              <button
                type="button"
                className={`chip-btn ${topic === "all" ? "is-on" : ""}`}
                onClick={() => setTopic("all")}
              >
                Tất cả chủ đề
              </button>
              {atlas.topics.map(([k, name]) => (
                <button
                  key={k}
                  type="button"
                  className={`chip-btn ${topic === k ? "is-on" : ""}`}
                  onClick={() => setTopic(k)}
                >
                  {name}
                </button>
              ))}
            </div>

            <div className="arena-cta-row">
              <button type="button" className="btn btn-primary" onClick={() => void startSearch()}>
                <Swords size={18} />
                {matchKind === "room" ? `Vào phòng ${roomCode}` : "Tìm đối thủ ngẫu nhiên"}
              </button>
            </div>
          </div>
        </section>
      )}

      {phase === "waiting" && (
        <section className="arena-panel arena-waiting">
          <div className="spinner" aria-hidden="true" />
          <h2>{statusNote || "Đang tìm đối thủ..."}</h2>
          <p className="arena-hint">
            Thể thức: <b>{mode === "daily" ? "Câu Hàng ngày" : "Từ vựng"}</b> · Chủ đề:{" "}
            <b>{topic === "all" ? "Tất cả chủ đề" : atlas.topics.find(([k]) => k === topic)?.[1] ?? topic}</b>
          </p>
          {matchKind === "room" && (
            <>
              <div className="arena-code-share">
                <span>Mã phòng: <b>{roomCode}</b></span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(roomCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1500);
                  }}
                >
                  {copiedCode ? <Check size={14} /> : <Copy size={14} />} {copiedCode ? "Đã chép" : "Sao chép mã"}
                </button>
              </div>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  const base = `${window.location.origin}${window.location.pathname}`;
                  void navigator.clipboard?.writeText(`${base}#/arena?room=${roomCode}`);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1500);
                }}
              >
                {copiedLink ? <Check size={14} /> : <Copy size={14} />} {copiedLink ? "Đã chép link" : "Sao chép link mời"}
              </button>
            </>
          )}
          {transport === "local" && (
            <p className="arena-hint">
              Mẹo thử nhanh: mở thêm một tab trình duyệt nữa vào trang <b>Đấu trường</b> và bấm cùng nút tìm đối thủ.
            </p>
          )}
          {transport === "p2p" && (
            <p className="arena-hint">
              Đang bắt tay qua {ARENA_P2P_RELAY_COUNT} Nostr relay &amp; WebRTC
              {matchKind === "room"
                ? " — chia sẻ mã hoặc link mời để bạn vào cùng lúc."
                : " — có thể mất vài giây để kết nối trực tiếp."}
            </p>
          )}
          <div className="arena-cta-row" style={{ justifyContent: "center" }}>
            {transport === "p2p" && normalizeRelayWsUrl(relayUrl) && (
              <button
                type="button"
                className="chip-btn"
                onClick={() => void startSearch("edge")}
              >
                <Globe size={14} /> Chuyển sang Edge Relay
              </button>
            )}
            <button type="button" className="chip-btn" onClick={stopConnection}>
              <X size={14} /> Hủy tìm
            </button>
          </div>
        </section>
      )}

      {(phase === "playing" || phase === "done") && (
        <section className="arena-match">
          <div className="arena-scoreboard">
            <div className="arena-racer">
              <div className="arena-racer-head">
                <AnimalBadge animal={me.animal} name={`${me.name} (Bạn)`} />
                <span>{myDone}/{deck.length}</span>
              </div>
              <div className="arena-bar">
                <span style={{ width: `${deck.length ? (myDone / deck.length) * 100 : 0}%` }} />
              </div>
            </div>

            <div className="arena-racer is-peer">
              <div className="arena-racer-head">
                <AnimalBadge
                  animal={peer?.animal ?? "cat"}
                  name={`${peer?.name ?? "Đối thủ"}${peerLeft ? " (Đã rời)" : ""}`}
                />
                <span>{peerDone}/{deck.length}</span>
              </div>
              <div className="arena-bar is-peer">
                <span style={{ width: `${deck.length ? (peerDone / deck.length) * 100 : 0}%` }} />
              </div>
            </div>
          </div>

          {phase === "playing" && currentCard && (
            <div className="arena-card">
              <div className="arena-card-head">
                <span>Thẻ {cardIdx + 1} / {deck.length}</span>
                <button
                  type="button"
                  className="btn btn-primary arena-listen-btn"
                  onClick={() => {
                    playCardAudio(currentCard);
                    inputRef.current?.focus();
                  }}
                >
                  <Volume2 size={18} /> Nghe lại âm thanh
                </button>
                <button type="button" className="chip-btn" onClick={stopConnection}>
                  Thoát trận
                </button>
              </div>

              <p className="arena-hint">
                Chỉ phát âm thanh (ẩn chữ & nghĩa tiếng Việt). Gõ đúng để tự động sang thẻ tiếp theo.
              </p>

              <div className="arena-prompt" lang="en">
                {promptCells(currentCard.target, typedValue, false).map((cell, k) => (
                  <span key={k} className={cell.cls}>
                    {cell.ch}
                  </span>
                ))}
              </div>

              <input
                id="arena-answer-input"
                aria-label="Gõ đáp án nghe được"
                ref={inputRef}
                className="arena-input"
                value={typedValue}
                onChange={(e) => handleTyping(e.target.value)}
                placeholder="Gõ chính xác từ/câu bạn nghe được..."
                autoFocus
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}

          {phase === "done" && (
            <div className="arena-card arena-result">
              <div className={`arena-verdict ${won ? "is-win" : "is-lose"}`}>
                <Trophy size={26} />
                <div>
                  <h2>{won ? "Chúc mừng, bạn về đích trước!" : `${peer?.name ?? "Đối thủ"} hoàn thành nhanh hơn`}</h2>
                  <p>
                    Thời gian của bạn: <b>{formatMs(myElapsed)}</b> · Đối thủ:{" "}
                    <b>{peerElapsed !== null ? formatMs(peerElapsed) : "Chưa xong"}</b>
                  </p>
                </div>
              </div>

              <h3>Các thẻ trong trận đấu vừa rồi</h3>
              <ul className="arena-recap">
                {deck.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => playCardAudio(item)}
                      aria-label={`Nghe ${item.word}`}
                    >
                      <Volume2 size={14} />
                    </button>
                    <button
                      type="button"
                      className="arena-recap-word"
                      onClick={() => openWord(item.id)}
                    >
                      <strong>{item.word}</strong>
                      {item.target !== item.word && <span>{item.target}</span>}
                    </button>
                  </li>
                ))}
              </ul>

              <div className="arena-cta-row">
                <button type="button" className="btn btn-primary" onClick={stopConnection}>
                  <Swords size={16} /> Đấu ván mới
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
