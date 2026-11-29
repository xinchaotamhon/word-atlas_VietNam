import { BookOpen, Coffee, Eye, EyeOff, GraduationCap, Grid3x3, Image as ImageIcon, ImageOff, Keyboard, List, Mic, Search, Shuffle, Sliders, Sparkles, Volume2, X } from "lucide-react";
import { clean, promptCells, same, typingDelta } from "../lib/typing";
import { cue } from "../lib/sound";
import { Galaxy } from "../galaxy/Galaxy";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { Atlas, WordRef } from "../atlas/types";
import { play } from "../lib/audio";
import { buildGrammarQuiz } from "../lib/grammar";
import { morphFrom } from "../lib/motion";
import { POS_FILTERS, wordHasPos } from "../lib/pos";
import { go, openWord, type Route } from "../lib/router";
import { shuffle, splitHighlight } from "../lib/text";
import { useMountEffect } from "../lib/useMountEffect";
import {
  CARD_STAGE_LABELS,
  type CardMemory,
  clampPace,
  clampStage,
  formatCardStageBadge,
  formatDurationVi,
  isCardHidden,
  stageIntervalMs,
} from "../store/cardMemory";
import { isMastered } from "../store/srs";
import { missAtlasCard, passAtlasCard, store, tuneAtlasCard, useStore } from "../store/store";
import { Illustration } from "../ui/Illustration";
import { PronounceCheck } from "../ui/PronounceCheck";
import { searchAtlas } from "../ui/Palette";
import { Speak } from "../ui/Speak";
import { toast } from "../ui/Toast";

type Status = "all" | "new" | "learning" | "mastered" | "saved";
const STATUS: [Status, string][] = [
  ["all", "Tất cả"],
  ["new", "Chưa học"],
  ["learning", "Đang học"],
  ["mastered", "Đã thuộc"],
  ["saved", "Đã lưu"],
];

type View = "grid" | "list" | "galaxy";
function readView(): View {
  try {
    const v = localStorage.getItem("word-atlas:view");
    return v === "list" || v === "galaxy" ? v : "grid";
  } catch {
    return "grid";
  }
}


type StudyMode = "word" | "daily" | "ielts";
const sentencesCache: Record<string, Record<string, [string, string]>> = {};

function useSentences(mode: StudyMode) {
  const [data, setData] = useState<Record<string, [string, string]> | null>(() => {
    if (mode === "daily" && sentencesCache.daily) return sentencesCache.daily;
    if (mode === "ielts" && sentencesCache.ielts) return sentencesCache.ielts;
    return null;
  });

  useEffect(() => {
    if (mode === "word") {
      setData(null);
      return;
    }
    const key = mode;
    if (sentencesCache[key]) {
      setData(sentencesCache[key]);
      return;
    }
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const file = mode === "daily" ? "sentences-daily.json" : "sentences-ielts.json";
    let active = true;
    fetch(`${base}/atlas/${file}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Record<string, [string, string]>>;
      })
      .then((json) => {
        sentencesCache[key] = json;
        if (active) setData(json);
      })
      .catch((err) => {
        console.error(`Không thể tải ${file}:`, err);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  return data;
}

function highlightHeadword(sentence: string, word: string): React.ReactNode {
  if (!sentence) return "";
  const parts = splitHighlight(sentence, word);
  if (!parts) return sentence;
  return (
    <>
      {parts[0]}
      <mark className="mark-needle">{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

function getStudyAudio(
  atlas: Atlas,
  studyMode: StudyMode,
  w: WordRef,
  sentenceEn: string,
  accent: "uk" | "us",
): { url: string | null; text: string; accent: "uk" | "us" } {
  if (studyMode === "daily") return { url: atlas.audio(w, "ex"), text: sentenceEn || w.word, accent: "uk" };
  if (studyMode === "ielts") return { url: atlas.audio(w, "ex2"), text: sentenceEn || w.word, accent: "uk" };
  return { url: atlas.audio(w, accent), text: w.word, accent };
}

/**
 * Keep the position the learner is filling inside the visible part of the prompt box.
 *
 * A daily/IELTS sentence is up to ~80 characters, which is three or four lines in a 214 px
 * card - more than the card has room for. Without this, the prompt is simply cut off and the
 * learner loses sight of the character they are typing. The box scrolls by itself; the page
 * never moves.
 */
function followCaret(box: HTMLElement | null) {
  if (!box) return;
  const caret =
    box.querySelector<HTMLElement>("span.is-caret") ||
    (box.lastElementChild as HTMLElement | null);
  if (!caret) return;
  if (box.scrollHeight > box.clientHeight + 1) {
    const top = caret.offsetTop;
    const bottom = top + caret.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  } else if (box.scrollWidth > box.clientWidth + 1) {
    const left = caret.offsetLeft;
    const right = left + caret.offsetWidth;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (right > box.scrollLeft + box.clientWidth) box.scrollLeft = right - box.clientWidth;
  }
}

export function AtlasPage({
  route,
}: {
  route: Extract<Route, { page: "atlas" }>;
}) {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const atlasMemory = useStore((s) => s.progress.atlasMemory);
  const bookmarks = useStore((s) => s.progress.bookmarks);
  const [q, setQ] = useState(route.q ?? "");
  const [status, setStatus] = useState<Status>("all");
  const [dueOnly, setDueOnly] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [keepAliveIds, setKeepAliveIds] = useState<string[]>([]);
  const [view, setViewState] = useState<View>(() =>
    route.view === "galaxy" || route.view === "list" || route.view === "grid"
      ? route.view
      : readView(),
  );
  // Follow the URL when a link switches views while this page is already open.
  const [prevRouteView, setPrevRouteView] = useState(route.view);
  if (route.view !== prevRouteView) {
    setPrevRouteView(route.view);
    if (route.view === "grid" || route.view === "list" || route.view === "galaxy") setViewState(route.view);
  }

  useMountEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  });

  // Flashcard mode: Hide words and definitions by default
  const [hideWords, setHideWords] = useState(true);
  // Picture-free drilling, remembered per device.
  const hideArt = useStore((s) => s.settings.hideArt);

  // Random mode: Shuffled by default and re-shuffled whenever switching topic, POS, or level
  const [isShuffled, setIsShuffled] = useState(true);
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));

  const topic = route.topic;
  const level = route.level;
  const pos = route.pos;
  const studyMode: StudyMode = route.mode === "daily" || route.mode === "ielts" ? route.mode : "word";
  const sentences = useSentences(studyMode);

  const setView = (v: View) => {
    setViewState(v);
    go(
      {
        page: "atlas",
        topic: route.topic,
        level: route.level,
        pos: route.pos,
        q: route.q,
        mode: route.mode,
        view: v === "grid" ? undefined : v,
      },
      null,
      true,
    );
  };


  // Multi-level selection with cascading lower levels
  const selectedLevels = useMemo(() => {
    if (!level) return [];
    return level.split(",").filter((l) => atlas.cefr.includes(l));
  }, [level, atlas.cefr]);

  const handleLevelClick = (l: string) => {
    const idx = atlas.cefr.indexOf(l);
    if (idx < 0) return;
    const isCurrentlySelected = selectedLevels.includes(l);
    let newLevels: string[];
    if (selectedLevels.length === 0) {
      // Khi chưa chọn gì: bấm cấp nào thì tự động chọn từ A1 đến cấp đó
      newLevels = atlas.cefr.slice(0, idx + 1);
    } else if (isCurrentlySelected) {
      // Khi đang chọn: cho phép nhấp tắt riêng cấp độ này
      newLevels = selectedLevels.filter((x) => x !== l);
    } else {
      // Chưa chọn cấp này: nếu chọn cấp cao hơn mức cao nhất hiện tại, mở rộng từ A1 đến cấp đó
      const maxCurrentIdx = Math.max(...selectedLevels.map((x) => atlas.cefr.indexOf(x)));
      if (idx > maxCurrentIdx) {
        newLevels = Array.from(new Set([...selectedLevels, ...atlas.cefr.slice(0, idx + 1)]));
      } else {
        newLevels = [...selectedLevels, l];
      }
    }
    newLevels.sort((a, b) => atlas.cefr.indexOf(a) - atlas.cefr.indexOf(b));
    if (newLevels.length === 0 || newLevels.length === atlas.cefr.length) {
      setFilter({ level: undefined });
    } else {
      setFilter({ level: newLevels.join(",") });
    }
  };

  // Auto re-shuffle once whenever topic, POS, or difficulty level changes
  const [prevFilter, setPrevFilter] = useState({ topic, level, pos });
  if (prevFilter.topic !== topic || prevFilter.level !== level || prevFilter.pos !== pos) {
    setPrevFilter({ topic, level, pos });
    setShuffleSeed(Math.floor(Math.random() * 2 ** 31));
  }

  const handleShuffle = () => {
    setIsShuffled(true);
    setShuffleSeed(Math.floor(Math.random() * 2 ** 31));
  };

  useEffect(() => {
    try {
      localStorage.setItem("word-atlas:view", view);
    } catch {
      /* optional */
    }
  }, [view]);

  const { list, hiddenCount, dueCount } = useMemo(() => {
    const saved = new Set(bookmarks);
    const keepSet = new Set(keepAliveIds);
    const ti = topic ? atlas.topics.findIndex((t) => t[0] === topic) : -1;
    const base = q.trim() ? searchAtlas(atlas, q, 5000) : atlas.words;
    let hidden = 0;
    let due = 0;
    const preMemory = base.filter((w) => {
      if (ti >= 0 && w.topic !== ti) return false;
      if (selectedLevels.length > 0 && !selectedLevels.includes(atlas.cefr[w.cefr])) return false;
      if (pos && !wordHasPos(w, pos)) return false;
      const c = cards[w.id];
      if (status === "new") return !c;
      if (status === "learning") return !!c && !isMastered(c);
      if (status === "mastered") return isMastered(c);
      if (status === "saved") return saved.has(w.id);
      return true;
    });

    const visibleItems = preMemory.filter((w) => {
      const mem = atlasMemory[w.id];
      if (mem) {
        if (mem.due <= now) due += 1;
        else hidden += 1;
      }
      if (dueOnly) return !!mem && mem.due <= now;
      if (!showHidden && !keepSet.has(w.id) && isCardHidden(mem, now)) return false;
      return true;
    });

    const ordered = isShuffled && !q.trim() ? shuffle(visibleItems, shuffleSeed) : visibleItems;
    return { list: ordered, hiddenCount: hidden, dueCount: due };
  }, [atlas, q, topic, selectedLevels, pos, status, cards, atlasMemory, bookmarks, keepAliveIds, dueOnly, showHidden, now, isShuffled, shuffleSeed]);

  const keepCardOpen = (id: string) => {
    setKeepAliveIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const dismissCardOpen = (id: string) => {
    setKeepAliveIds((prev) => prev.filter((x) => x !== id));
    setNow(Date.now());
  };

  const handlePassCard = (id: string, customPace?: number) => {
    keepCardOpen(id);
    const next = passAtlasCard(id, customPace);
    setNow(Date.now());
    return next;
  };

  const handleMissCard = (id: string) => {
    keepCardOpen(id);
    const res = missAtlasCard(id);
    setNow(Date.now());
    if (res.demoted) {
      toast(`Sai 3 lần — lùi về mốc ${CARD_STAGE_LABELS[res.memory.stage]}`, "warn");
    }
    return res;
  };

  const handleTuneCard = (id: string, pace: number) => {
    keepCardOpen(id);
    const next = tuneAtlasCard(id, pace);
    setNow(Date.now());
    return next;
  };

  const setFilter = (patch: Partial<Extract<Route, { page: "atlas" }>>) =>
    go({ page: "atlas", topic, level, pos, q: route.q, view: route.view, mode: route.mode, ...patch }, null, true);

  return (
    <div className={`page atlas ${view === "galaxy" ? "is-galaxy" : ""}`}>
      <header className="atlas-head">
        <div>
          <p className="eyebrow">
            {studyMode === "daily"
              ? `Câu Hàng ngày · ${atlas.count.toLocaleString()} câu có âm thanh bản xứ`
              : studyMode === "ielts"
              ? `Ngữ cảnh IELTS · ${atlas.count.toLocaleString()} câu học thuật nâng cao`
              : `Từ điển · ${atlas.count.toLocaleString()} từ`}
          </p>
          <h1 className="display">
            {studyMode === "daily" ? (
              <>
                Mỗi một câu,
                <br className="br-sm" />
                đều có một bức tranh.
              </>
            ) : studyMode === "ielts" ? (
              <>
                Mỗi một câu,
                <br className="br-sm" />
                thắp sáng ngữ cảnh IELTS.
              </>
            ) : (
              <>
                Mỗi một từ,
                <br className="br-sm" />
                đều có một bức tranh.
              </>
            )}
          </h1>
          <p className="lede">
            {studyMode === "daily"
              ? "Ngữ cảnh đời sống thường nhật sinh động · 100% âm thanh chuẩn bản xứ · Luyện phản xạ câu qua tranh"
              : studyMode === "ielts"
              ? "Vận dụng câu học thuật chuẩn IELTS · Rèn luyện lập luận và ngữ cảnh nâng cao · Luyện phản xạ qua tranh"
              : `${atlas.examples.toLocaleString()} câu ví dụ nguyên bản · Phát âm Anh/Mỹ · Phân loại theo độ khó và ${atlas.topics.length} chủ đề IELTS`}
          </p>
        </div>
        <label className="search">
          <Search size={19} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm kiếm từ tiếng Anh..."
            spellCheck={false}
            autoComplete="off"
          />
          {q && (
            <button
              className="icon-btn"
              onClick={() => setQ("")}
              aria-label="Xóa tìm kiếm"
            >
              <X size={16} />
            </button>
          )}
        </label>
      </header>

      
      <div className="study-mode-tabs" role="tablist" aria-label="Chế độ học">
        <button
          type="button"
          className={`study-mode-tab ${studyMode === "word" ? "is-active" : ""}`}
          onClick={() => setFilter({ mode: undefined })}
          role="tab"
          aria-selected={studyMode === "word"}
        >
          <BookOpen size={16} />
          <span>Từ vựng ({atlas.count.toLocaleString()})</span>
        </button>
        <button
          type="button"
          className={`study-mode-tab ${studyMode === "daily" ? "is-active" : ""}`}
          onClick={() => setFilter({ mode: "daily" })}
          role="tab"
          aria-selected={studyMode === "daily"}
        >
          <Coffee size={16} />
          <span>Câu Hàng ngày ({atlas.count.toLocaleString()})</span>
        </button>
        <button
          type="button"
          className={`study-mode-tab ${studyMode === "ielts" ? "is-active" : ""}`}
          onClick={() => setFilter({ mode: "ielts" })}
          role="tab"
          aria-selected={studyMode === "ielts"}
        >
          <GraduationCap size={16} />
          <span>Ngữ cảnh IELTS ({atlas.count.toLocaleString()})</span>
        </button>
      </div>

      <div className="filters">
        {view !== "galaxy" && (
          <>
            <div className="chips chips-scroll" role="group" aria-label="Độ khó">
              <button
                className={`chip-btn ${selectedLevels.length === 0 || selectedLevels.length === atlas.cefr.length ? "is-on" : ""}`}
                onClick={() => setFilter({ level: undefined })}
              >
                Tất cả độ khó
              </button>
              {atlas.cefr.map((l) => (
                <button
                  key={l}
                  className={`chip-btn lv lv-${l} ${selectedLevels.includes(l) ? "is-on" : ""}`}
                  onClick={() => handleLevelClick(l)}
                  title={`Độ khó ${l} (Bấm để bật/tắt hoặc chọn từ A1 đến ${l})`}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="chips chips-scroll" role="group" aria-label="Chủ đề">
              <button
                className={`chip-btn ${!topic ? "is-on" : ""}`}
                onClick={() => setFilter({ topic: undefined })}
              >
                Tất cả chủ đề
              </button>
              {atlas.topics.map(([k, name]) => (
                <button
                  key={k}
                  className={`chip-btn ${topic === k ? "is-on" : ""}`}
                  onClick={() =>
                    setFilter({ topic: topic === k ? undefined : k })
                  }
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="chips chips-scroll" role="group" aria-label="Từ loại">
              <button
                className={`chip-btn ${!pos ? "is-on" : ""}`}
                onClick={() => setFilter({ pos: undefined })}
              >
                Tất cả từ loại
              </button>
              {POS_FILTERS.map(([code, label]) => (
                <button
                  key={code}
                  className={`chip-btn ${pos === code ? "is-on" : ""}`}
                  onClick={() => setFilter({ pos: pos === code ? undefined : code })}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="filters-row">
          {view !== "galaxy" && (
            <div className="segmented" role="group" aria-label="Trạng thái học">
              {STATUS.map(([k, label]) => (
                <button
                  key={k}
                  className={status === k && !dueOnly ? "is-on" : ""}
                  onClick={() => {
                    setDueOnly(false);
                    setStatus(k);
                  }}
                  aria-pressed={status === k && !dueOnly}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <span className="result-count">
            {view === "galaxy"
              ? "Tìm kiếm một từ, Bản đồ sao sẽ đưa bạn tới đó"
              : `${list.length.toLocaleString()} kết quả`}
          </span>
          {view !== "galaxy" && (hiddenCount > 0 || dueCount > 0) && (
            <div className="atlas-mem-controls">
              {dueCount > 0 && (
                <button
                  type="button"
                  className={`chip-btn ${dueOnly ? "is-on" : ""}`}
                  onClick={() => setDueOnly((v) => !v)}
                  aria-pressed={dueOnly}
                >
                  Đến hạn ôn ({dueCount})
                </button>
              )}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className={`chip-btn ${showHidden ? "is-on" : ""}`}
                  onClick={() => setShowHidden((v) => !v)}
                  aria-pressed={showHidden}
                >
                  {showHidden ? <Eye size={13} /> : <EyeOff size={13} />}{" "}
                  {showHidden ? `Đang hiện ${hiddenCount} thẻ ẩn` : `Đang ẩn ${hiddenCount} thẻ`}
                </button>
              )}
            </div>
          )}

          {view !== "galaxy" && (
            <div
              className="segmented segmented-icons"
              role="group"
              aria-label="Công cụ học tập"
            >
              <button
                type="button"
                className={isShuffled ? "is-on" : ""}
                onClick={handleShuffle}
                aria-label="Xáo trộn ngẫu nhiên"
                title="Xáo trộn ngẫu nhiên (Nhấp để đổi thứ tự mới)"
              >
                <Shuffle size={17} />
              </button>
              <button
                type="button"
                className={hideWords ? "is-on" : ""}
                onClick={() => setHideWords((h) => !h)}
                aria-label={hideWords ? "Hiện từ và nghĩa" : "Ẩn từ và nghĩa (Đoán qua tranh)"}
                title={hideWords ? "Đang ẩn từ & nghĩa (Nhấp để hiện)" : "Ẩn từ & nghĩa (Nhấp để ẩn)"}
              >
                {hideWords ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
              <button
                type="button"
                className={hideArt ? "is-on" : ""}
                onClick={() => store.settings({ hideArt: !hideArt })}
                aria-pressed={hideArt}
                aria-label={hideArt ? "Hiện hình minh họa" : "Ẩn hình minh họa (Nhớ từ không có tranh)"}
                title={
                  hideArt
                    ? "Đang che hình minh họa (Nhấp để hiện lại)"
                    : "Ẩn hình minh họa — chạm vào chỗ trống để xem tranh trong 1 giây"
                }
              >
                {hideArt ? <ImageOff size={17} /> : <ImageIcon size={17} />}
              </button>
            </div>
          )}

          <div
            className="segmented segmented-icons"
            role="group"
            aria-label="Chế độ xem"
          >
            <button
              className={view === "grid" ? "is-on" : ""}
              onClick={() => setView("grid")}
              aria-label="Dạng lưới ảnh"
              aria-pressed={view === "grid"}
            >
              <Grid3x3 size={17} />
            </button>
            <button
              className={view === "list" ? "is-on" : ""}
              onClick={() => setView("list")}
              aria-label="Dạng danh sách"
              aria-pressed={view === "list"}
            >
              <List size={17} />
            </button>
            <button
              className={view === "galaxy" ? "is-on" : ""}
              onClick={() => setView("galaxy")}
              aria-label="Dạng bản đồ sao"
              aria-pressed={view === "galaxy"}
            >
              <Sparkles size={17} />
            </button>
          </div>
        </div>
      </div>

      {view === "galaxy" ? (
        <Galaxy mode="full" focus={q.trim() ? list[0]?.id : null} />
      ) : list.length === 0 ? (
        <div className="empty">
          <img src={`${import.meta.env.BASE_URL}brand/empty.webp`} alt="" />
          <p>Khu vực sao này chưa có từ nào. Hãy thử đổi điều kiện lọc.</p>
        </div>
      ) : view === "grid" ? (
        <VirtualGrid
          items={list}
          cards={cards}
          atlasMemory={atlasMemory}
          now={now}
          hideWords={hideWords}
          hideArt={hideArt}
          studyMode={studyMode}
          sentences={sentences}
          onKeepCard={keepCardOpen}
          onDismissCard={dismissCardOpen}
          onPassCard={handlePassCard}
          onMissCard={handleMissCard}
          onTuneCard={handleTuneCard}
        />
      ) : (
        <VirtualList
          items={list}
          cards={cards}
          atlasMemory={atlasMemory}
          now={now}
          hideWords={hideWords}
          hideArt={hideArt}
          studyMode={studyMode}
          sentences={sentences}
          onKeepCard={keepCardOpen}
          onDismissCard={dismissCardOpen}
          onPassCard={handlePassCard}
          onMissCard={handleMissCard}
          onTuneCard={handleTuneCard}
        />
      )}
    </div>
  );
}

function useWindowRange(
  container: React.RefObject<HTMLDivElement | null>,
  rowHeight: number,
  rows: number,
  overscan = 4,
) {
  const [range, setRange] = useState<[number, number]>([0, 12]);
  useLayoutEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = container.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const first = Math.max(0, Math.floor(-top / rowHeight) - overscan);
      const last = Math.min(
        rows,
        Math.ceil((window.innerHeight - top) / rowHeight) + overscan,
      );
      setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf);
    };
  }, [container, rowHeight, rows, overscan]);
  return range;
}

function useWidth(ref: React.RefObject<HTMLDivElement | null>) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function TypingFollowup({
  wordId,
  studyMode,
  target,
  mem,
  now,
  grammarSolved,
  grammarWrong,
  onPickGrammar,
  onTune,
  onHideCard,
}: {
  wordId: string;
  studyMode: StudyMode;
  target: string;
  mem: CardMemory | undefined;
  now: number;
  grammarSolved: boolean;
  grammarWrong: string[];
  onPickGrammar: (choiceId: string, correctId: string) => void;
  onTune: (pace: number) => void;
  onHideCard: () => void;
}) {
  const quiz = useMemo(() => buildGrammarQuiz(target), [target]);
  const showGrammar = studyMode === "daily" && !grammarSolved;
  const pace = clampPace(mem?.pace ?? 1);
  const stageIdx = clampStage(mem?.stage ?? 0);
  const nextInterval = formatDurationVi(
    mem && mem.due > now ? mem.due - now : stageIntervalMs(stageIdx, pace),
  );

  if (showGrammar) {
    return (
      <div className="tile-grammar-box" onClick={(e) => e.stopPropagation()}>
        <div className="tile-grammar-label">
          {mem && mem.misses > 0
            ? `Chọn lại (Sai ${mem.misses}/3 · 3 lần lùi mốc):`
            : "Chọn dạng ngữ pháp của câu:"}
        </div>
        <div className="tile-grammar-choices" role="group" aria-label="Chọn dạng ngữ pháp">
          {quiz.choices.map((c) => {
            const isWrong = grammarWrong.includes(c.id);
            return (
              <span
                key={`${wordId}-${c.id}`}
                role="button"
                tabIndex={isWrong ? -1 : 0}
                className={`tile-grammar-btn ${isWrong ? "is-wrong" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isWrong) onPickGrammar(c.id, quiz.answer.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isWrong) {
                    e.stopPropagation();
                    onPickGrammar(c.id, quiz.answer.id);
                  }
                }}
                title={c.hint}
              >
                {c.label}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="tile-mem-mini" onClick={(e) => e.stopPropagation()}>
      <div className="tile-mem-mini-row">
        <span className="tile-mem-due">
          <Sliders size={11} /> Mốc {CARD_STAGE_LABELS[stageIdx]} · {nextInterval}
        </span>
        <span
          role="button"
          tabIndex={0}
          className="tile-typing-reveal"
          onClick={(e) => {
            e.stopPropagation();
            onHideCard();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.stopPropagation();
              onHideCard();
            }
          }}
        >
          Ẩn & ôn
        </span>
      </div>
      <div className="tile-mem-slider-row">
        <input
          type="range"
          min={0.25}
          max={2}
          step={0.25}
          value={pace}
          onChange={(e) => onTune(Number(e.target.value))}
          onClick={(e) => e.stopPropagation()}
          aria-label="Tốc độ ôn lại thẻ này"
        />
        <span>{pace.toFixed(2).replace(/\.00$/, "")}×</span>
      </div>
    </div>
  );
}

function VirtualGrid({
  items,
  cards,
  atlasMemory,
  now,
  hideWords,
  hideArt,
  studyMode,
  sentences,
  onKeepCard,
  onDismissCard,
  onPassCard,
  onMissCard,
  onTuneCard,
}: {
  items: WordRef[];
  cards: Record<string, { s: number; st: number }>;
  atlasMemory: Record<string, CardMemory>;
  now: number;
  hideWords: boolean;
  hideArt: boolean;
  studyMode: StudyMode;
  sentences: Record<string, [string, string]> | null;
  onKeepCard: (id: string) => void;
  onDismissCard: (id: string) => void;
  onPassCard: (id: string, customPace?: number) => CardMemory;
  onMissCard: (id: string) => { memory: CardMemory; demoted: boolean };
  onTuneCard: (id: string, pace: number) => CardMemory;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const gap = width < 560 ? 10 : 16;
  const cols = Math.max(
    2,
    Math.floor((width + gap) / ((width < 560 ? 150 : 188) + gap)),
  );
  const cell = (width - gap * (cols - 1)) / cols;
  const isSentence = studyMode !== "word";
  const rowH = cell + (isSentence ? (width < 560 ? 116 : 126) : (width < 560 ? 76 : 86)) + gap;
  const rows = Math.ceil(items.length / cols);
  const [a, b] = useWindowRange(box, rowH, rows, 8);

  const [peeking, setPeeking] = useState<Record<string, boolean>>({});
  const [peekingIpa, setPeekingIpa] = useState<Record<string, boolean>>({});
  const [peekingArt, setPeekingArt] = useState<Record<string, boolean>>({});
  const timerRef = useRef<Record<string, number>>({});
  const timerIpaRef = useRef<Record<string, number>>({});
  const timerArtRef = useRef<Record<string, number>>({});

  // Inline typing practice state
  const [typingId, setTypingId] = useState<string | null>(null);
  const [typedValue, setTypedValue] = useState<string>("");
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [answerShown, setAnswerShown] = useState<boolean>(false);
  const [grammarSolved, setGrammarSolved] = useState<boolean>(false);
  const [grammarWrong, setGrammarWrong] = useState<string[]>([]);
  const typingInputRef = useRef<HTMLInputElement>(null);
  /** The box the caret lives in: it scrolls by itself when the target is longer than the card. */
  const typingPromptRef = useRef<HTMLDivElement>(null);

  // Inline pronunciation check: one tap on the card, no panel in between.
  const [sayingId, setSayingId] = useState<string | null>(null);

  const toggleSaying = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    setTypingId(null);
    setSayingId((id) => (id === w.id ? null : w.id));
  };

  const resetTypingState = () => {
    setTypedValue("");
    setIsSuccess(false);
    setAnswerShown(false);
    setGrammarSolved(false);
    setGrammarWrong([]);
  };

  const toggleTyping = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typingId === w.id) {
      setTypingId(null);
      resetTypingState();
      onDismissCard(w.id);
    } else {
      if (typingId) onDismissCard(typingId);
      setSayingId(null);
      setTypingId(w.id);
      resetTypingState();
      onKeepCard(w.id);
      const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
      void play(audio.url, audio.text, audio.accent);
      requestAnimationFrame(() => followCaret(typingPromptRef.current));
      setTimeout(() => typingInputRef.current?.focus(), 40);
    }
  };

  /** Uncover one picture for a second, the same window the eye button uses for the word. */
  const peekArt = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerArtRef.current[id]) window.clearTimeout(timerArtRef.current[id]);
    setPeekingArt((prev) => ({ ...prev, [id]: true }));
    timerArtRef.current[id] = window.setTimeout(() => {
      setPeekingArt((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerArtRef.current[id];
    }, 1000);
  };

  const handleTypingChange = (next: string, target: string, w: WordRef) => {
    if (isSuccess) return;
    const d = typingDelta(typedValue, next, target);
    if (d.total > 0) void cue("key");
    setTypedValue(next);
    requestAnimationFrame(() => followCaret(typingPromptRef.current));
    if (clean(next).length >= clean(target).length && same(next.trimEnd(), target)) {
      setIsSuccess(true);
      void cue("correct");
      const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
      void play(audio.url, audio.text, audio.accent);
      if (studyMode !== "daily") {
        onPassCard(w.id);
      } else {
        onKeepCard(w.id);
      }
    }
  };

  const peek = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerRef.current[id]) {
      window.clearTimeout(timerRef.current[id]);
    }
    setPeeking((prev) => ({ ...prev, [id]: true }));
    const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
    void play(audio.url, audio.text, audio.accent);
    timerRef.current[id] = window.setTimeout(() => {
      setPeeking((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerRef.current[id];
    }, 1000);
  };

  const peekIpa = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerIpaRef.current[id]) {
      window.clearTimeout(timerIpaRef.current[id]);
    }
    setPeekingIpa((prev) => ({ ...prev, [id]: true }));
    const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
    void play(audio.url, audio.text, audio.accent);
    timerIpaRef.current[id] = window.setTimeout(() => {
      setPeekingIpa((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerIpaRef.current[id];
    }, 1200);
  };

  useMountEffect(() => {
    const timers = timerRef.current;
    const ipaTimers = timerIpaRef.current;
    const artTimers = timerArtRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      Object.values(ipaTimers).forEach((t) => window.clearTimeout(t));
      Object.values(artTimers).forEach((t) => window.clearTimeout(t));
    };
  });

  const visible: React.ReactNode[] = [];
  if (width > 0)
    for (let r = a; r < b; r++)
      for (let c = 0; c < cols; c++) {
        const w = items[r * cols + c];
        if (!w) break;
        const card = cards[w.id];
        const st = card
          ? card.st === 2 && card.s >= 21
            ? "is-mastered"
            : "is-learning"
          : "";
        const isPeeking = !!peeking[w.id];
        const isPeekingIpa = !!peekingIpa[w.id];
        const isPeekingArt = !!peekingArt[w.id];
        const isTyping = typingId === w.id;
        const isSaying = sayingId === w.id;
        const showWord = !hideWords || isPeeking;
        const showIpa = !hideWords || isPeeking || isPeekingIpa;
        const sentencePair = sentences?.[w.id];
        const sentenceEn = sentencePair?.[0] || "";
        const sentenceZh = sentencePair?.[1] || "";
        const target = isSentence ? (sentenceEn || w.word) : w.word;
        const mem = atlasMemory[w.id];
        const tileAudio = getStudyAudio(atlas, studyMode, w, sentenceEn, accent);

        visible.push(
          <button
            key={w.id}
            className={`tile ${st} ${isPeeking ? "is-peeking-card" : ""} ${isTyping ? "is-typing-card" : ""} ${isTyping && isSuccess ? "is-done-card" : ""} ${isSaying ? "is-typing-card" : ""}`}
            style={{
              transform: `translate(${c * (cell + gap)}px, ${r * rowH}px)`,
              width: cell,
              height: rowH - gap,
            }}
            onClick={(e) => {
              if (isTyping) {
                typingInputRef.current?.focus();
                return;
              }
              if (isSaying) return;
              morphFrom(e.currentTarget.querySelector<HTMLElement>(".illo"), () => openWord(w.id));
            }}
          >
            <Illustration
              src={atlas.img(w, "thumb")}
              word={w.word}
              topic={w.topic}
              eager
              veiled={hideArt && !isPeekingArt}
              onVeilClick={(e) => peekArt(w, e as React.MouseEvent)}
            />
            <span className="tile-no">
              № {String(w.order + 1).padStart(4, "0")}
            </span>
            {mem && !isTyping && !isSaying && (
              <span
                className={`tile-mem-chip ${mem.misses > 0 ? "is-warn" : mem.due <= now ? "is-due" : ""}`}
                title={formatCardStageBadge(mem, now)}
              >
                {mem.misses > 0
                  ? `Sai ${mem.misses}/3`
                  : mem.due <= now
                    ? "Đến hạn"
                    : CARD_STAGE_LABELS[clampStage(mem.stage)]}
              </span>
            )}
            {isSaying ? (
              <span className="tile-text tile-inline-say" onClick={(e) => e.stopPropagation()}>
                <span className="tile-say-word" lang="en">
                  {w.word}
                </span>
                {isSentence && sentenceEn ? (
                  <span className="tile-say-sentence" lang="en">
                    {sentenceEn}
                  </span>
                ) : null}
                <PronounceCheck
                  compact
                  word={w.word}
                  ipa={w.ipa}
                  sentence={isSentence ? sentenceEn || null : null}
                  nativeSrc={
                    studyMode === "daily"
                      ? atlas.audio(w, "ex")
                      : studyMode === "ielts"
                        ? atlas.audio(w, "ex2")
                        : atlas.audio(w, "uk")
                  }
                  onClose={() => setSayingId(null)}
                />
              </span>
            ) : isTyping ? (
              <span
                className="tile-text tile-inline-typing"
                onClick={(e) => {
                  e.stopPropagation();
                  typingInputRef.current?.focus();
                }}
              >
                <div className="tile-typing-header">
                  <span className="tile-typing-hint" title="Nghe lại âm thanh để tự gõ">
                    <span
                      className="tile-typing-audio-btn"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        void play(tileAudio.url, tileAudio.text, tileAudio.accent);
                        typingInputRef.current?.focus();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.stopPropagation();
                          void play(tileAudio.url, tileAudio.text, tileAudio.accent);
                          typingInputRef.current?.focus();
                        }
                      }}
                      aria-label="Nghe lại âm thanh"
                    >
                      <Volume2 size={12} /> <span>Nghe</span>
                    </span>
                  </span>
                  {isSuccess && (
                    <span className="tile-typing-done" role="status">
                      ✓ Chính xác!
                    </span>
                  )}
                  {!isSuccess && !answerShown && (
                    <span
                      className="tile-typing-reveal"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMissCard(w.id);
                        setAnswerShown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.stopPropagation();
                          onMissCard(w.id);
                          setAnswerShown(true);
                        }
                      }}
                      title="Xem đáp án (tính 1 lần sai — sai 3 lần lùi mốc)"
                      aria-label="Xem đáp án"
                    >
                      Đáp án
                    </span>
                  )}
                  <span
                    className="tile-typing-close"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setTypingId(null);
                      onDismissCard(w.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.stopPropagation();
                        setTypingId(null);
                        onDismissCard(w.id);
                      }
                    }}
                    title="Đóng chế độ gõ (Esc)"
                    aria-label="Đóng"
                  >
                    <X size={12} />
                  </span>
                </div>
                {isSuccess && !answerShown ? (
                  <div className="tile-typing-done-line">
                    <span>Đúng {Array.from(clean(target)).length} ký tự.</span>
                    <span
                      className="tile-typing-reveal"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAnswerShown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.stopPropagation();
                          setAnswerShown(true);
                        }
                      }}
                      title="Xem lại câu vừa gõ"
                      aria-label="Xem lại câu vừa gõ"
                    >
                      {isSentence ? "Xem câu" : "Xem từ"}
                    </span>
                  </div>
                ) : (
                  <div
                    ref={typingPromptRef}
                    className={`tile-typing-prompt ${answerShown ? "is-answer" : ""}`}
                    lang="en"
                  >
                    {promptCells(target, typedValue, answerShown).map((cell, k) => (
                      <span key={k} className={cell.cls}>
                        {cell.ch}
                      </span>
                    ))}
                  </div>
                )}
                {isSuccess && (
                  <TypingFollowup
                    wordId={w.id}
                    studyMode={studyMode}
                    target={target}
                    mem={mem}
                    now={now}
                    grammarSolved={grammarSolved}
                    grammarWrong={grammarWrong}
                    onPickGrammar={(choiceId, correctId) => {
                      if (choiceId === correctId) {
                        setGrammarSolved(true);
                        void cue("correct");
                        onPassCard(w.id);
                      } else {
                        setGrammarWrong((prev) => (prev.includes(choiceId) ? prev : [...prev, choiceId]));
                        onMissCard(w.id);
                      }
                    }}
                    onTune={(pace) => onTuneCard(w.id, pace)}
                    onHideCard={() => {
                      setTypingId(null);
                      onDismissCard(w.id);
                    }}
                  />
                )}
                {!isSuccess && (
                  <input
                    ref={typingInputRef}
                    className="tile-typing-input"
                    value={typedValue}
                    readOnly={answerShown}
                    onChange={(ev) => handleTypingChange(ev.target.value, target, w)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Escape") {
                        ev.stopPropagation();
                        setTypingId(null);
                        onDismissCard(w.id);
                      }
                    }}
                    onClick={(ev) => ev.stopPropagation()}
                    autoFocus
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Gõ từ để luyện tập"
                  />
                )}
              </span>
            ) : isSentence ? (
              <span className="tile-text tile-text-sentence">
                <div className="tile-sentence-header">
                  <span className="tile-word-sub" lang="en">
                    {showWord ? w.word : "••••••"}
                  </span>
                  <div className="tile-actions">
                    {w.pos && w.pos.length > 0 && (
                      <span className="tile-pos-badges" title={`Từ loại: ${w.pos.join(", ")}`}>
                        {w.pos.map((p) => (
                          <span key={p} className="tile-pos-tag">
                            {p}
                          </span>
                        ))}
                      </span>
                    )}
                    {hideWords && (
                      <>
                        <span
                          className={`tile-peek-btn tile-peek-audio-btn ${isPeekingIpa ? "is-peeking-audio" : ""}`}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => peekIpa(w, e)}
                          onKeyDown={(e) => e.key === "Enter" && peekIpa(w, e as unknown as React.MouseEvent)}
                          title="Nghe phát âm câu (không hiện chữ)"
                          aria-label="Nghe phát âm câu"
                        >
                          <Volume2 size={13} />
                        </span>
                        <span
                          className={`tile-peek-btn ${isPeeking ? "is-peeking" : ""}`}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => peek(w, e)}
                          onKeyDown={(e) => e.key === "Enter" && peek(w, e as unknown as React.MouseEvent)}
                          title="Hé lộ câu trong 1 giây"
                          aria-label="Hé lộ câu trong 1 giây"
                        >
                          <Eye size={13} />
                        </span>
                      </>
                    )}
                    <span
                      className={`tile-peek-btn tile-typing-btn ${isTyping ? "is-typing-on" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleTyping(w, e)}
                      onKeyDown={(e) => e.key === "Enter" && toggleTyping(w, e as unknown as React.MouseEvent)}
                      title={isTyping ? "Tắt luyện gõ" : "Luyện gõ câu này (Đánh chữ lại)"}
                      aria-label="Luyện gõ câu này"
                    >
                      <Keyboard size={13} />
                    </span>
                    <span
                      className={`tile-peek-btn tile-voice-btn ${isSaying ? "is-typing-on" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleSaying(w, e)}
                      onKeyDown={(e) => e.key === "Enter" && toggleSaying(w, e as unknown as React.MouseEvent)}
                      title={isSaying ? "Đóng phần chấm phát âm" : "Nói và chấm phát âm ngay trên thẻ"}
                      aria-label="Nói và chấm phát âm"
                    >
                      <Mic size={13} />
                    </span>
                  </div>
                </div>
                <p
                  className={`tile-sentence-en ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  lang="en"
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                  title={hideWords && !isPeeking ? "Nhấp để nghe & xem trong 1s" : undefined}
                >
                  {showWord
                    ? (sentenceEn ? highlightHeadword(sentenceEn, w.word) : w.word)
                    : (sentenceEn ? sentenceEn.replace(/[a-zA-Z0-9]/g, "•") : "•••••• ••••• ••••••• •••••• ••••••••")}
                </p>
                <p
                  className={`tile-sentence-zh ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                  title={hideWords && !isPeeking ? "Nhấp để nghe & xem trong 1s" : undefined}
                >
                  {showWord ? (sentenceZh || w.zh) : "Nhấp 👁️ xem & nghe 1s"}
                </p>
              </span>
            ) : (
              <span className="tile-text">
                <span
                  className={`tile-word ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  lang="en"
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                  title={hideWords && !isPeeking ? "Nhấp để xem trong 1s" : undefined}
                >
                  {showWord ? w.word : "••••••"}
                </span>
                <div className="tile-actions">
                  {hideWords && (
                    <>
                      <span
                        className={`tile-peek-btn tile-peek-audio-btn ${isPeekingIpa ? "is-peeking-audio" : ""}`}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => peekIpa(w, e)}
                        onKeyDown={(e) => e.key === "Enter" && peekIpa(w, e as unknown as React.MouseEvent)}
                        title="Nghe phát âm & xem phiên âm (không hiện chữ)"
                        aria-label="Nghe phát âm & xem phiên âm"
                      >
                        <Volume2 size={13} />
                      </span>
                      <span
                        className={`tile-peek-btn ${isPeeking ? "is-peeking" : ""}`}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => peek(w, e)}
                        onKeyDown={(e) => e.key === "Enter" && peek(w, e as unknown as React.MouseEvent)}
                        title="Hé lộ từ trong 1 giây"
                        aria-label="Hé lộ từ trong 1 giây"
                      >
                        <Eye size={13} />
                      </span>
                    </>
                  )}
                  <span
                    className={`tile-peek-btn tile-typing-btn ${isTyping ? "is-typing-on" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => toggleTyping(w, e)}
                    onKeyDown={(e) => e.key === "Enter" && toggleTyping(w, e as unknown as React.MouseEvent)}
                    title={isTyping ? "Tắt luyện gõ" : "Luyện gõ từ này (Đánh chữ lại)"}
                    aria-label="Luyện gõ từ này"
                  >
                    <Keyboard size={13} />
                  </span>
                  <span
                    className={`tile-peek-btn tile-voice-btn ${isSaying ? "is-typing-on" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => toggleSaying(w, e)}
                    onKeyDown={(e) => e.key === "Enter" && toggleSaying(w, e as unknown as React.MouseEvent)}
                    title={isSaying ? "Đóng phần chấm phát âm" : "Nói và chấm phát âm ngay trên thẻ"}
                    aria-label="Nói và chấm phát âm"
                  >
                    <Mic size={13} />
                  </span>
                </div>
                <div className="tile-meta-row">
                  <span
                    className={`tile-ipa ipa ${showIpa ? (isPeeking || isPeekingIpa ? "is-revealed" : "") : "is-masked"}`}
                    onClick={hideWords && !isPeeking && !isPeekingIpa ? (e) => peekIpa(w, e) : undefined}
                    title={hideWords && !isPeeking && !isPeekingIpa ? "Nhấp để nghe & xem phiên âm" : undefined}
                  >
                    {showIpa ? (w.ipa || "") : "••••••"}
                  </span>
                  {w.pos && w.pos.length > 0 && (
                    <span className="tile-pos-badges" title={`Từ loại: ${w.pos.join(", ")}`}>
                      {w.pos.map((p) => (
                        <span key={p} className="tile-pos-tag">
                          {p}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
                <span
                  className={`tile-zh ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                  title={hideWords && !isPeeking ? "Nhấp để xem trong 1s" : undefined}
                >
                  {showWord ? w.zh : "Nhấp 👁️ xem 1s"}
                </span>
              </span>
            )}
          </button>,
        );
      }
  return (
    <div ref={box} className="vgrid" style={{ height: rows * rowH }}>
      {visible}
    </div>
  );
}

function VirtualList({
  items,
  cards,
  atlasMemory,
  now,
  hideWords,
  hideArt,
  studyMode,
  sentences,
  onKeepCard,
  onDismissCard,
  onPassCard,
  onMissCard,
  onTuneCard,
}: {
  items: WordRef[];
  cards: Record<string, { s: number; st: number }>;
  atlasMemory: Record<string, CardMemory>;
  now: number;
  hideWords: boolean;
  hideArt: boolean;
  studyMode: StudyMode;
  sentences: Record<string, [string, string]> | null;
  onKeepCard: (id: string) => void;
  onDismissCard: (id: string) => void;
  onPassCard: (id: string, customPace?: number) => CardMemory;
  onMissCard: (id: string) => { memory: CardMemory; demoted: boolean };
  onTuneCard: (id: string, pace: number) => CardMemory;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const box = useRef<HTMLDivElement>(null);
  const isSentence = studyMode !== "word";
  const rowH = isSentence ? 74 : 68;
  const [a, b] = useWindowRange(box, rowH, items.length, 8);

  const [peeking, setPeeking] = useState<Record<string, boolean>>({});
  const [peekingIpa, setPeekingIpa] = useState<Record<string, boolean>>({});
  const [peekingArt, setPeekingArt] = useState<Record<string, boolean>>({});
  const timerRef = useRef<Record<string, number>>({});
  const timerIpaRef = useRef<Record<string, number>>({});
  const timerArtRef = useRef<Record<string, number>>({});

  // Inline typing practice state
  const [typingId, setTypingId] = useState<string | null>(null);
  const [typedValue, setTypedValue] = useState<string>("");
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [answerShown, setAnswerShown] = useState<boolean>(false);
  const [grammarSolved, setGrammarSolved] = useState<boolean>(false);
  const [grammarWrong, setGrammarWrong] = useState<string[]>([]);
  const typingInputRef = useRef<HTMLInputElement>(null);
  /** The box the caret lives in: it scrolls by itself when the target is longer than the card. */
  const typingPromptRef = useRef<HTMLDivElement>(null);

  // Inline pronunciation check: one tap on the card, no panel in between.
  const [sayingId, setSayingId] = useState<string | null>(null);

  const toggleSaying = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    setTypingId(null);
    setSayingId((id) => (id === w.id ? null : w.id));
  };

  const resetTypingState = () => {
    setTypedValue("");
    setIsSuccess(false);
    setAnswerShown(false);
    setGrammarSolved(false);
    setGrammarWrong([]);
  };

  const toggleTyping = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    if (typingId === w.id) {
      setTypingId(null);
      resetTypingState();
      onDismissCard(w.id);
    } else {
      if (typingId) onDismissCard(typingId);
      setSayingId(null);
      setTypingId(w.id);
      resetTypingState();
      onKeepCard(w.id);
      const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
      void play(audio.url, audio.text, audio.accent);
      requestAnimationFrame(() => followCaret(typingPromptRef.current));
      setTimeout(() => typingInputRef.current?.focus(), 40);
    }
  };

  /** Uncover one picture for a second, the same window the eye button uses for the word. */
  const peekArt = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerArtRef.current[id]) window.clearTimeout(timerArtRef.current[id]);
    setPeekingArt((prev) => ({ ...prev, [id]: true }));
    timerArtRef.current[id] = window.setTimeout(() => {
      setPeekingArt((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerArtRef.current[id];
    }, 1000);
  };

  const handleTypingChange = (next: string, target: string, w: WordRef) => {
    if (isSuccess) return;
    const d = typingDelta(typedValue, next, target);
    if (d.total > 0) void cue("key");
    setTypedValue(next);
    requestAnimationFrame(() => followCaret(typingPromptRef.current));
    if (clean(next).length >= clean(target).length && same(next.trimEnd(), target)) {
      setIsSuccess(true);
      void cue("correct");
      const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
      void play(audio.url, audio.text, audio.accent);
      if (studyMode !== "daily") {
        onPassCard(w.id);
      } else {
        onKeepCard(w.id);
      }
    }
  };

  const peek = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerRef.current[id]) {
      window.clearTimeout(timerRef.current[id]);
    }
    setPeeking((prev) => ({ ...prev, [id]: true }));
    const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
    void play(audio.url, audio.text, audio.accent);
    timerRef.current[id] = window.setTimeout(() => {
      setPeeking((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerRef.current[id];
    }, 1000);
  };

  const peekIpa = (w: WordRef, e: React.MouseEvent) => {
    e.stopPropagation();
    const id = w.id;
    if (timerIpaRef.current[id]) {
      window.clearTimeout(timerIpaRef.current[id]);
    }
    setPeekingIpa((prev) => ({ ...prev, [id]: true }));
    const audio = getStudyAudio(atlas, studyMode, w, sentences?.[w.id]?.[0] || "", accent);
    void play(audio.url, audio.text, audio.accent);
    timerIpaRef.current[id] = window.setTimeout(() => {
      setPeekingIpa((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      delete timerIpaRef.current[id];
    }, 1200);
  };

  useMountEffect(() => {
    const timers = timerRef.current;
    const ipaTimers = timerIpaRef.current;
    const artTimers = timerArtRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      Object.values(ipaTimers).forEach((t) => window.clearTimeout(t));
      Object.values(artTimers).forEach((t) => window.clearTimeout(t));
    };
  });

  return (
    <div ref={box} className="vlist" style={{ height: items.length * rowH }}>
      {items.slice(a, b).map((w, i) => {
        const card = cards[w.id];
        const isPeeking = !!peeking[w.id];
        const isPeekingIpa = !!peekingIpa[w.id];
        const isPeekingArt = !!peekingArt[w.id];
        const isTyping = typingId === w.id;
        const isSaying = sayingId === w.id;
        const showWord = !hideWords || isPeeking;
        const showIpa = !hideWords || isPeeking || isPeekingIpa;
        const sentencePair = sentences?.[w.id];
        const sentenceEn = sentencePair?.[0] || "";
        const sentenceZh = sentencePair?.[1] || "";
        const target = isSentence ? (sentenceEn || w.word) : w.word;
        const mem = atlasMemory[w.id];
        const rowAudio = getStudyAudio(atlas, studyMode, w, sentenceEn, accent);

        return (
          <div
            key={w.id}
            className={`row ${isPeeking ? "is-peeking-row" : ""} ${isTyping ? "is-typing-row" : ""} ${isTyping && isSuccess ? "is-done-row" : ""} ${isSaying ? "is-saying-row" : ""}`}
            style={{ transform: `translateY(${(a + i) * rowH}px)` }}
            onClick={() => {
              if (isTyping) {
                typingInputRef.current?.focus();
                return;
              }
              if (isSaying) return;
              openWord(w.id);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (isTyping || isSaying) return;
              e.key === "Enter" && openWord(w.id);
            }}
          >
            <Illustration
              src={atlas.img(w, "thumb")}
              word={w.word}
              topic={w.topic}
              className="row-art"
              veiled={hideArt && !isPeekingArt}
              veilHint="Xem 1s"
              onVeilClick={(e) => peekArt(w, e as React.MouseEvent)}
            />
            {isSaying ? (
              <div className="row-inline-say" onClick={(e) => e.stopPropagation()}>
                <span className="tile-say-word" lang="en">
                  {w.word}
                </span>
                <PronounceCheck
                  compact
                  word={w.word}
                  ipa={w.ipa}
                  sentence={isSentence ? sentenceEn || null : null}
                  nativeSrc={
                    studyMode === "daily"
                      ? atlas.audio(w, "ex")
                      : studyMode === "ielts"
                        ? atlas.audio(w, "ex2")
                        : atlas.audio(w, "uk")
                  }
                  onClose={() => setSayingId(null)}
                />
              </div>
            ) : isTyping ? (
              <div
                className="row-inline-typing"
                onClick={(e) => {
                  e.stopPropagation();
                  typingInputRef.current?.focus();
                }}
              >
                <div className="row-typing-hint" title="Nghe lại âm thanh để tự gõ">
                  <span
                    className="row-typing-audio-btn"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      void play(rowAudio.url, rowAudio.text, rowAudio.accent);
                      typingInputRef.current?.focus();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.stopPropagation();
                        void play(rowAudio.url, rowAudio.text, rowAudio.accent);
                        typingInputRef.current?.focus();
                      }
                    }}
                    aria-label="Nghe lại âm thanh"
                  >
                    <Volume2 size={13} /> <span>Nghe lại</span>
                  </span>
                  {isSuccess && (
                    <span className="row-typing-done" role="status">
                      ✓ Chính xác!
                    </span>
                  )}
                  {!isSuccess && !answerShown && (
                    <span
                      className="row-typing-reveal"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMissCard(w.id);
                        setAnswerShown(true);
                      }}
                      title="Xem đáp án (tính 1 lần sai — sai 3 lần lùi mốc)"
                      aria-label="Xem đáp án"
                    >
                      Đáp án
                    </span>
                  )}
                </div>
                {isSuccess && !answerShown ? (
                  <div className="row-typing-done-line">
                    <span>Đúng {Array.from(clean(target)).length} ký tự.</span>
                    <span
                      className="row-typing-reveal"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAnswerShown(true);
                      }}
                      title="Xem lại câu vừa gõ"
                      aria-label="Xem lại câu vừa gõ"
                    >
                      {isSentence ? "Xem câu" : "Xem từ"}
                    </span>
                  </div>
                ) : (
                  <div
                    ref={typingPromptRef}
                    className={`row-typing-prompt ${answerShown ? "is-answer" : ""}`}
                    lang="en"
                  >
                    {promptCells(target, typedValue, answerShown).map((cell, k) => (
                      <span key={k} className={cell.cls}>
                        {cell.ch}
                      </span>
                    ))}
                  </div>
                )}
                {!isSuccess && (
                  <input
                    ref={typingInputRef}
                    className="row-typing-input"
                    value={typedValue}
                    readOnly={answerShown}
                    onChange={(ev) => handleTypingChange(ev.target.value, target, w)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Escape") {
                        ev.stopPropagation();
                        setTypingId(null);
                        onDismissCard(w.id);
                      }
                    }}
                    onClick={(ev) => ev.stopPropagation()}
                    autoFocus
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Gõ từ để luyện tập"
                  />
                )}
                {isSuccess && (
                  <div className="row-typing-followup" onClick={(e) => e.stopPropagation()}>
                    <TypingFollowup
                      wordId={w.id}
                      studyMode={studyMode}
                      target={target}
                      mem={mem}
                      now={now}
                      grammarSolved={grammarSolved}
                      grammarWrong={grammarWrong}
                      onPickGrammar={(choiceId, correctId) => {
                        if (choiceId === correctId) {
                          setGrammarSolved(true);
                          void cue("correct");
                          onPassCard(w.id);
                        } else {
                          setGrammarWrong((prev) => (prev.includes(choiceId) ? prev : [...prev, choiceId]));
                          onMissCard(w.id);
                        }
                      }}
                      onTune={(pace) => onTuneCard(w.id, pace)}
                      onHideCard={() => {
                        setTypingId(null);
                        onDismissCard(w.id);
                      }}
                    />
                  </div>
                )}
              </div>
            ) : isSentence ? (
              <>
                <span
                  className={`row-sentence-en ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  lang="en"
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                >
                  {showWord
                    ? (sentenceEn ? highlightHeadword(sentenceEn, w.word) : w.word)
                    : (sentenceEn ? sentenceEn.replace(/[a-zA-Z0-9]/g, "•") : "•••••• ••••• ••••••• •••••• ••••••••")}
                </span>
                <span
                  className={`row-zh ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                >
                  {showWord ? (sentenceZh || w.zh) : "Nhấp 👁️ xem & nghe 1s"}
                </span>
              </>
            ) : (
              <>
                <span className="row-word-wrap">
                  <span
                    className={`row-word ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                    lang="en"
                    onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                  >
                    {showWord ? w.word : "••••••"}
                  </span>
                  {w.pos && w.pos.length > 0 && (
                    <span className="row-pos-badges" title={`Từ loại: ${w.pos.join(", ")}`}>
                      {w.pos.map((p) => (
                        <span key={p} className="tile-pos-tag">
                          {p}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span
                  className={`row-ipa ipa ${showIpa ? (isPeeking || isPeekingIpa ? "is-revealed" : "") : "is-masked"}`}
                  onClick={hideWords && !isPeeking && !isPeekingIpa ? (e) => peekIpa(w, e) : undefined}
                >
                  {showIpa ? w.ipa : ""}
                </span>
                <span
                  className={`row-zh ${showWord ? (isPeeking ? "is-revealed" : "") : "is-masked"}`}
                  onClick={hideWords && !isPeeking ? (e) => peek(w, e) : undefined}
                >
                  {showWord ? w.zh : "Nhấp 👁️ xem 1s"}
                </span>
              </>
            )}
            {hideWords && (
              <>
                <span
                  className={`row-peek-btn row-peek-audio-btn ${isPeekingIpa ? "is-peeking-audio" : ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => peekIpa(w, e)}
                  title="Nghe phát âm & xem phiên âm"
                >
                  <Volume2 size={15} />
                </span>
                <span
                  className={`row-peek-btn ${isPeeking ? "is-peeking" : ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => peek(w, e)}
                  title="Hé lộ toàn bộ 1s"
                >
                  <Eye size={15} />
                </span>
              </>
            )}
            <span
              className={`row-peek-btn row-typing-btn ${isTyping ? "is-typing-on" : ""}`}
              role="button"
              tabIndex={0}
              onClick={(e) => toggleTyping(w, e)}
              title={
                isTyping
                  ? "Tắt luyện gõ"
                  : isSentence
                    ? "Luyện gõ câu này (Đánh chữ lại)"
                    : "Luyện gõ từ này (Đánh chữ lại)"
              }
              aria-label={isSentence ? "Luyện gõ câu này" : "Luyện gõ từ này"}
            >
              <Keyboard size={15} />
            </span>
            <span
              className={`row-peek-btn row-voice-btn ${isSaying ? "is-typing-on" : ""}`}
              role="button"
              tabIndex={0}
              onClick={(e) => toggleSaying(w, e)}
              title={isSaying ? "Đóng phần chấm phát âm" : "Nói và chấm phát âm ngay trên dòng này"}
            >
              <Mic size={15} />
            </span>
            {mem && !isTyping && (
              <span
                className={`row-mem-chip ${mem.misses > 0 ? "is-warn" : mem.due <= now ? "is-due" : ""}`}
                title={formatCardStageBadge(mem, now)}
              >
                {mem.misses > 0
                  ? `Sai ${mem.misses}/3`
                  : mem.due <= now
                    ? "Đến hạn"
                    : CARD_STAGE_LABELS[clampStage(mem.stage)]}
              </span>
            )}
            <span
              className={`row-dot ${card ? (card.st === 2 && card.s >= 21 ? "is-mastered" : "is-learning") : ""}`}
            />
            <Speak
              url={studyMode === "daily" ? atlas.audio(w, "ex") : studyMode === "ielts" ? atlas.audio(w, "ex2") : atlas.audio(w, accent)}
              text={isSentence ? sentenceEn : w.word}
              accent={accent}
              size="sm"
            />
          </div>
        );
      })}
    </div>
  );
}

