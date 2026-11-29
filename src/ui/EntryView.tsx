import { Bookmark, BookmarkCheck, Eye, EyeOff, Lightbulb, Mic, Share2, Sliders } from "lucide-react";
import { useEffect } from "react";
import type { Entry, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { play } from "../lib/audio";
import { splitHighlight, splitPair } from "../lib/text";
import {
  CARD_STAGE_LABELS,
  CARD_STAGE_SHORT,
  cardBarLevel,
  clampPace,
  clampStage,
  formatCardStageBadge,
  formatDurationVi,
  stageIntervalMs,
} from "../store/cardMemory";
import { formatInterval, isMastered } from "../store/srs";
import { passAtlasCard, resetAtlasCard, setAtlasCardStage, toggleBookmark, tuneAtlasCard, useStore } from "../store/store";
import { Illustration } from "./Illustration";
import { Speak } from "./Speak";
import { VoiceLab } from "./PronounceCheck";
import { shareWord } from "./share";
import { openWord } from "../lib/router";

export function Highlight({ text, word }: { text: string; word: string }) {
  const parts = splitHighlight(text, word);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[0]}
      <mark>{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

export function Pronounce({ entry, refw }: { entry: Entry; refw: WordRef | Entry }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const both = entry.uk && entry.us && entry.uk !== entry.us;
  const items: ["uk" | "us", string, string][] = both
    ? [["uk", "UK", entry.uk], ["us", "US", entry.us]]
    : [[accent, accent === "uk" ? "UK" : "US", entry.uk || entry.us]];
  if (!both && items[0][2] === "") return null;
  return (
    <div className="pron">
      {(accent === "us" ? [...items].reverse() : items).map(([acc, label, ipa]) => (
        <Speak
          key={acc}
          url={atlas.audio(refw, acc)}
          text={entry.w}
          accent={acc}
          size="sm"
          label={
            <>
              <em>{label}</em>
              <span className="ipa">{ipa}</span>
            </>
          }
        />
      ))}
    </div>
  );
}

export function EntryView({ entry, mode = "detail" }: { entry: Entry; mode?: "detail" | "intro" }) {
  const atlas = useAtlas();
  const ref = atlas.byId.get(entry.id);
  const card = useStore((s) => s.progress.cards[entry.id]);
  const atlasMem = useStore((s) => s.progress.atlasMemory[entry.id]);
  const saved = useStore((s) => s.progress.bookmarks.includes(entry.id));
  const accent = useStore((s) => s.settings.accent);
  const topicIdx = atlas.topics.findIndex((t) => t[0] === entry.topic);
  const topic = atlas.topics[topicIdx];
  const exUrls = [atlas.audio(entry, "ex"), atlas.audio(entry, "ex2")];
  const famLinks = entry.fam.map((f) => {
    const w = f.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
    const hit = atlas.words.find((x) => x.word.toLowerCase() === w);
    return { label: f, id: hit?.id };
  });
  const status = card ? (isMastered(card) ? "Đã thuộc" : "Đang học") : null;

  // Auto-play UK pronunciation when opening word details
  useEffect(() => {
    if (mode === "detail") {
      void play(atlas.audio(entry, "uk"), entry.w, "uk");
    }
  }, [entry.id, mode]);

  return (
    <article className={`entry entry-${mode}`}>
      <div className="entry-art">
        <Illustration src={atlas.img(entry)} word={entry.w} topic={topicIdx} eager alt={`Hình minh họa cho ${entry.w}`} />
      </div>
      <div className="entry-body">
        <header className="entry-head">
          <div className="entry-tags">
            <span className={`chip chip-level lv-${entry.cefr}`}>{entry.cefr}</span>
            {topic && <span className="chip">{topic[1]}</span>}
            {Array.from(new Set(entry.senses.map((s) => s.pos.trim()).filter(Boolean))).map((pos) => (
              <span key={pos} className="chip chip-pos">
                {pos}
              </span>
            ))}
            {status && <span className={`chip chip-status ${status === "Đã thuộc" ? "is-done" : ""}`}>{status}</span>}
          </div>
          {mode === "detail" && (
            <div className="entry-actions">
              <button className={`icon-btn ${saved ? "is-on" : ""}`} onClick={() => toggleBookmark(entry.id)} aria-pressed={saved} aria-label={saved ? "Bỏ lưu" : "Lưu từ"} title={saved ? "Bỏ lưu" : "Lưu từ"}>
                {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
              </button>
              <button className="icon-btn" onClick={() => shareWord(atlas, entry)} aria-label="Tạo ảnh chia sẻ" title="Tạo ảnh chia sẻ">
                <Share2 size={19} />
              </button>
            </div>
          )}
        </header>
        {ref && (
          <p className="specimen">
            № {String(ref.order + 1).padStart(4, "0")}
            <i />
            Word Atlas
          </p>
        )}
        <h2 className="headword" lang="en">
          {entry.w}
        </h2>
        <Pronounce entry={entry} refw={ref ?? entry} />

        <ol className="senses">
          {entry.senses.map((s, i) => (
            <li key={i}>
              <span className="pos">{s.pos}</span>
              <span className="en" lang="en">{s.en || s.zh}</span>
              {false && (
                <span className="en" lang="en">
                  {s.en}
                </span>
              )}
            </li>
          ))}
        </ol>

        {entry.ex.length > 0 && (
          <section className="block">
            <h3 className="eyebrow">Ví dụ</h3>
            <ul className="examples">
              {entry.ex.map((x, i) => (
                <li key={i}>
                  {entry.ex.length > 1 && <span className={`ex-tag ${i ? "is-ielts" : ""}`}>{i ? "Ngữ cảnh IELTS" : "Hàng ngày"}</span>}
                  <p className="ex-en" lang="en">
                    <Highlight text={x.en} word={entry.w} />
                    <Speak url={exUrls[i] ?? null} text={x.en} accent={i === 1 && exUrls[1] ? "us" : accent} size="sm" className="ex-speak" />
                  </p>
                  <p className="ex-zh">{x.zh}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {entry.col.length > 0 && (
          <section className="block">
            <h3 className="eyebrow">Cụm từ thường gặp</h3>
            <ul className="collocations">
              {entry.col.map((c) => {
                const { en, zh } = splitPair(c);
                return (
                  <li key={c}>
                    <span lang="en">{en}</span>
                    {zh && <small>{zh}</small>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {(famLinks.length > 0 || entry.syn.length > 0 || entry.ant.length > 0) && (
          <section className="block relations">
            {famLinks.length > 0 && (
              <div>
                <h3 className="eyebrow">Họ từ (Word Family)</h3>
                <p>
                  {famLinks.map((f) =>
                    f.id && mode === "detail" ? (
                      <button key={f.label} className="link" onClick={() => openWord(f.id!)}>
                        {f.label}
                      </button>
                    ) : (
                      <span key={f.label}>{f.label}</span>
                    ),
                  )}
                </p>
              </div>
            )}
            {entry.syn.length > 0 && (
              <div>
                <h3 className="eyebrow">Từ đồng nghĩa</h3>
                <p>{entry.syn.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
            {entry.ant.length > 0 && (
              <div>
                <h3 className="eyebrow">Từ trái nghĩa</h3>
                <p>{entry.ant.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
          </section>
        )}

        {entry.tip && (
          <aside className="tip">
            <Lightbulb size={17} strokeWidth={1.8} />
            <p>{entry.tip}</p>
          </aside>
        )}

        {mode === "detail" && (
          <details className="voice-block">
            <summary className="eyebrow">
              <Mic size={15} /> Luyện phát âm từ này
            </summary>
            <VoiceLab
              word={entry.w}
              ipa={entry.uk || entry.us}
              sentence={entry.ex[0]?.en ?? null}
              nativeSrc={atlas.audio(entry, "uk")}
            />
          </details>
        )}

        {entry.note && <p className="usage-note">Lưu ý cách dùng: {entry.note}</p>}

        {mode === "detail" && card && (
          <p className="memory-note">
            {card.due <= Date.now() ? "Có thể ôn tập ngay" : `Lần ôn tiếp theo sau ${formatInterval(card.due - Date.now())}`} · Độ bền trí nhớ {card.s < 1 ? "<1" : Math.round(card.s)} ngày · Đã ôn {card.reps} lần
          </p>
        )}

        {mode === "detail" && (
          <section className="card-mem-panel" aria-label="Nhịp nhớ riêng của thẻ">
            <div className="card-mem-head">
              <span className="eyebrow">
                <Sliders size={14} /> Trí nhớ riêng của thẻ (6h → 1-2-4-7-15-30d)
              </span>
              <span className="chip chip-status">
                {atlasMem ? formatCardStageBadge(atlasMem, Date.now()) : "Chưa hẹn giờ ôn"}
              </span>
            </div>
            <label className="card-mem-slider">
              <span>
                Mức tần suất (kéo thanh để chọn):{" "}
                <b>
                  {cardBarLevel(atlasMem) === 0
                    ? "Chưa học"
                    : CARD_STAGE_LABELS[cardBarLevel(atlasMem) - 1]}
                </b>
              </span>
              <input
                type="range"
                min={0}
                max={7}
                step={1}
                value={cardBarLevel(atlasMem)}
                onChange={(e) => setAtlasCardStage(entry.id, Number(e.target.value))}
                aria-label="Chọn mốc lặp lại của thẻ"
              />
              <div className="card-mem-ticks" aria-hidden="true">
                <span>Mới</span>
                {CARD_STAGE_SHORT.map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
            </label>
            <label className="card-mem-slider">
              <span>
                Nhịp chi tiết: <b>{clampPace(atlasMem?.pace ?? 1).toFixed(2).replace(/\.00$/, "")}×</b> (
                {formatDurationVi(stageIntervalMs(clampStage(atlasMem?.stage ?? 0), atlasMem?.pace ?? 1))} ở mốc{" "}
                {CARD_STAGE_LABELS[clampStage(atlasMem?.stage ?? 0)]})
              </span>
              <input
                type="range"
                min={0.25}
                max={2}
                step={0.25}
                value={clampPace(atlasMem?.pace ?? 1)}
                onChange={(e) => tuneAtlasCard(entry.id, Number(e.target.value))}
                aria-label="Điều chỉnh hệ số nhanh chậm của thẻ"
              />
            </label>
            <div className="card-mem-actions">
              <button type="button" className="chip-btn" onClick={() => passAtlasCard(entry.id)}>
                <EyeOff size={14} /> Ẩn & hẹn ôn ({CARD_STAGE_LABELS[clampStage((atlasMem?.stage ?? -1) + 1)]})
              </button>
              {atlasMem && (
                <button type="button" className="chip-btn" onClick={() => resetAtlasCard(entry.id)}>
                  <Eye size={14} /> Mở lại thẻ ngay
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
