import { Headphones, Keyboard, PenLine, RotateCcw, Type } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import type { Atlas, Entry } from "../atlas/types";
import { play, stopAudio } from "../lib/audio";
import { buildGrammarQuiz } from "../lib/grammar";
import { cue } from "../lib/sound";
import { hashSeed, shuffle } from "../lib/text";
import { clean, correctCharacterCount, maskedCharacter, same, typingDelta, typingMetrics } from "../lib/typing";
import { useMountEffect } from "../lib/useMountEffect";
import { store, useStore, type Progress } from "../store/store";
import { AmbiencePicker } from "../ui/Ambience";
import { Illustration } from "../ui/Illustration";
import { SentenceDrill } from "../ui/SentenceDrill";

type TypingMode = "word" | "sentence" | "dictation";
type Mode = "compose" | TypingMode;
type Source = "recent" | "mistakes" | "saved" | "path";

const MODES: [Mode, string, string, typeof Type][] = [
  ["compose", "Đặt câu theo khung", "Đặt câu theo khung ngữ pháp + từ mới & từ cũ", PenLine],
  ["word", "Gõ từ", "Nhìn hình gõ từ tiếng Anh", Type],
  ["sentence", "Câu ví dụ", "Gõ lại câu để rèn phản xạ", Keyboard],
  ["dictation", "Nghe & Chép", "Chỉ nghe âm thanh, gõ lại cả câu", Headphones],
];
const SOURCES: [Source, string][] = [
  ["recent", "Vừa học gần đây"],
  ["mistakes", "Sổ từ sai"],
  ["saved", "Đã lưu"],
  ["path", "Lộ trình học"],
];

const INITIAL_TOTALS = { typed: 0, correct: 0, accepted: 0, ms: 0 };

function poolIdsForSource(
  source: Source,
  atlas: Atlas,
  progress: Progress,
  startLevel: number,
): string[] {
  if (source === "recent") {
    return Object.entries(progress.cards)
      .sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0))
      .map(([id]) => id);
  }
  if (source === "mistakes") return progress.mistakes;
  if (source === "saved") return progress.bookmarks;
  return atlas.words
    .filter((w) => w.cefr >= startLevel)
    .slice(0, 400)
    .map((w) => w.id);
}

function typingHelpMessage(
  hasTypedMetrics: boolean,
  grammarSolved: boolean,
  mode: TypingMode,
): string {
  if (hasTypedMetrics) {
    return grammarSolved
      ? "Nhấn Enter hoặc nút phía trên để tiếp tục."
      : "Chọn 1 trong 6 kiểu ngữ pháp để hoàn thành câu ôn.";
  }
  if (mode === "dictation") return "Nếu nghe chưa rõ có thể nhấn「Nghe lại」.";
  if (mode === "word") return "Bắt đầu gõ trực tiếp, khi đúng hết sẽ tự chuyển sang từ tiếp theo.";
  return "Bắt đầu gõ trực tiếp; gõ xong sẽ chọn ngữ pháp rồi qua câu.";
}

export function Practice() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const startLevel = useStore((s) => s.settings.startLevel);
  const [mode, setMode] = useState<Mode>("compose");
  const [source, setSource] = useState<Source>(() => (Object.keys(progress.cards).length ? "recent" : "path"));
  const [round, setRound] = useState<{ mode: TypingMode; entries: Entry[]; key: number } | null>(null);

  const pool = useMemo(() => {
    const ids = poolIdsForSource(source, atlas, progress, startLevel);
    return ids.filter((id) => atlas.byId.has(id));
  }, [atlas, progress, source, startLevel]);

  const start = async () => {
    if (mode === "compose") return;
    const activeMode: TypingMode = mode;
    const ids = shuffle(pool.slice(0, 60), hashSeed(String(Date.now()))).slice(0, 10);
    const entries = (await prefetch(atlas, ids)).filter((e): e is Entry => !!e && (activeMode === "word" || e.ex.length > 0));
    if (entries.length) setRound({ mode: activeMode, entries, key: Date.now() });
  };

  if (round) {
    return (
      <TypingRound
        key={round.key}
        mode={round.mode}
        entries={round.entries}
        onExit={() => setRound(null)}
        onAgain={start}
      />
    );
  }

  const best = progress.typing.filter((t) => t.mode === mode).reduce((m, t) => Math.max(m, t.wpm), 0);
  const composeCount = progress.typing.filter((t) => t.mode === "compose").length;

  return (
    <div className="page practice">
      <header className="page-head">
        <h1 className="display">Luyện đặt câu &amp; gõ phím</h1>
        <p className="lede">
          Đặt câu theo khung ngữ pháp ngẫu nhiên để bật phản xạ nói, hoặc luyện gõ từ và câu ví dụ (không làm thay đổi tiến độ FSRS).
        </p>
      </header>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">Chế độ</h2>
        <div
          className="mode-cards"
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))" }}
        >
          {MODES.map(([k, name, desc, Icon]) => (
            <button
              key={k}
              type="button"
              className={`mode-card ${mode === k ? "is-on" : ""}`}
              style={{ minHeight: 44 }}
              onClick={() => setMode(k)}
              aria-pressed={mode === k}
            >
              <Icon size={22} strokeWidth={1.7} />
              <b>{name}</b>
              <small>{desc}</small>
            </button>
          ))}
        </div>
      </section>

      {mode === "compose" ? (
        <SentenceDrill />
      ) : (
        <div className="practice-grid">
          <section className="panel">
            <h3 className="panel-title">Nguồn từ vựng</h3>
            <div className="segmented segmented-wide">
              {SOURCES.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={source === k ? "is-on" : ""}
                  onClick={() => setSource(k)}
                  aria-pressed={source === k}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="muted">
              {pool.length
                ? source === "path"
                  ? "Chọn ngẫu nhiên 10 từ trong số 400 từ đầu tiên của lộ trình."
                  : `Có ${pool.length} từ khả dụng, mỗi lượt ngẫu nhiên 10 từ.`
                : "Chưa có từ nào ở nguồn này. Hãy học thêm từ mới hoặc đổi nguồn khác."}
            </p>
            <button type="button" className="btn btn-primary btn-xl" onClick={start} disabled={!pool.length}>
              Bắt đầu luyện tập
            </button>
          </section>
          <section className="panel practice-side">
            <h3 className="panel-title">Thống kê luyện gõ</h3>
            <dl className="mini-stats">
              <div>
                <dt>Tốc độ cao nhất</dt>
                <dd>
                  {best}
                  <small>WPM</small>
                </dd>
              </div>
              <div>
                <dt>Lượt gõ đã xong</dt>
                <dd>{progress.typing.length}</dd>
              </div>
              <div>
                <dt>Câu tự đặt đạt</dt>
                <dd>{composeCount}</dd>
              </div>
            </dl>
            <p className="muted">WPM quy chuẩn 5 ký tự = 1 từ, chỉ tính các ký tự nhập đúng.</p>
          </section>
        </div>
      )}
    </div>
  );
}

function TypingRound({ mode, entries, onExit, onAgain }: { mode: TypingMode; entries: Entry[]; onExit: () => void; onAgain: () => void }) {
  const settings = useStore((s) => s.settings);
  const [i, setI] = useState(0);
  // Running totals live in a ref so every keystroke is counted exactly once.
  const totalsRef = useRef(INITIAL_TOTALS);
  const [totals, setTotals] = useState(INITIAL_TOTALS);
  const [done, setDone] = useState(false);
  const advanceTimer = useRef(0);

  useMountEffect(() => () => {
    window.clearTimeout(advanceTimer.current);
    stopAudio();
  });

  const onKeystroke = (d: { total: number; correct: number }) => {
    if (done) return;
    if (settings.sfx && d.total > 0) void cue("key");
    const t = totalsRef.current;
    totalsRef.current = { ...t, typed: t.typed + d.total, correct: t.correct + d.correct };
    setTotals(totalsRef.current);
  };

  const onStepComplete = (accepted: number, ms: number) => {
    if (done) return;
    if (settings.sfx) void cue("correct");
    const t = totalsRef.current;
    const nt = { ...t, accepted: t.accepted + accepted, ms: t.ms + ms };
    totalsRef.current = nt;
    setTotals(nt);
    if (i + 1 >= entries.length) {
      setDone(true);
      const m = typingMetrics(nt.correct, nt.typed, nt.accepted, nt.ms);
      store.progress((p) => ({ ...p, typing: [...p.typing, { at: Date.now(), mode, items: entries.length, wpm: m.wpm, accuracy: m.accuracy }].slice(-500) }));
    } else if (mode === "word") {
      advanceTimer.current = window.setTimeout(() => setI((n) => n + 1), 260);
    } else {
      setI((n) => n + 1);
    }
  };

  const m = typingMetrics(totals.correct, totals.typed, totals.accepted, totals.ms);

  if (done)
    return (
      <div className="page practice">
        <section className="panel typing-done">
          <h2 className="panel-title">Hoàn thành lượt gõ</h2>
          <h1 className="display">
            {m.wpm} <small>WPM</small>
          </h1>
          <p className="lede">Độ chính xác {m.accuracy}% · {entries.length} mục</p>
          <div className="summary-actions">
            <button type="button" className="btn btn-ghost" onClick={onExit}>
              Quay lại
            </button>
            <button type="button" className="btn btn-primary btn-xl" onClick={onAgain} autoFocus>
              <RotateCcw size={18} /> Luyện thêm lượt nữa
            </button>
          </div>
        </section>
      </div>
    );

  return (
    <div className="page practice typing">
      <header className="typing-top">
        <button type="button" className="btn btn-ghost" onClick={onExit}>
          Kết thúc
        </button>
        <AmbiencePicker />
        <div className="learn-progress">
          <span style={{ width: `${(i / entries.length) * 100}%` }} />
        </div>
        <span className="typing-meter">
          <b>{m.wpm}</b> WPM · <b>{m.accuracy}%</b>
        </span>
      </header>
      <TypingStep
        key={i}
        mode={mode}
        entry={entries[i]}
        index={i}
        total={entries.length}
        onKeystroke={onKeystroke}
        onStepComplete={onStepComplete}
      />
    </div>
  );
}

function TypingStep({
  mode,
  entry,
  index,
  total,
  onKeystroke,
  onStepComplete,
}: {
  mode: TypingMode;
  entry: Entry;
  index: number;
  total: number;
  onKeystroke: (d: { total: number; correct: number }) => void;
  onStepComplete: (accepted: number, ms: number) => void;
}) {
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const [value, setValue] = useState("");
  const [typedMetrics, setTypedMetrics] = useState<{ accepted: number; ms: number } | null>(null);
  const [grammarWrong, setGrammarWrong] = useState<string[]>([]);
  const [grammarSolved, setGrammarSolved] = useState(false);
  const started = useRef<number | null>(null);
  const completed = useRef(false);
  const submitted = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const target = mode === "word" ? entry.w : entry.ex[0].en;
  const quiz = useMemo(() => (mode !== "word" ? buildGrammarQuiz(target) : null), [mode, target]);

  useMountEffect(() => {
    input.current?.focus();
    if (mode === "dictation") void play(atlas.audio(entry, "ex"), entry.ex[0].en, settings.accent);
    if (mode === "word" && settings.autoplay) void play(atlas.audio(entry, settings.accent), entry.w, settings.accent);
  });

  const pickGrammar = (choiceId: string) => {
    if (!quiz || grammarSolved) return;
    if (choiceId === quiz.answer.id) {
      setGrammarSolved(true);
      if (settings.sfx) void cue("correct");
    } else {
      setGrammarWrong((prev) => (prev.includes(choiceId) ? prev : [...prev, choiceId]));
    }
  };

  const finishStep = () => {
    if (!typedMetrics || !grammarSolved || submitted.current) return;
    submitted.current = true;
    onStepComplete(typedMetrics.accepted, typedMetrics.ms);
  };

  useEffect(() => {
    if (!typedMetrics || !quiz) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (!grammarSolved) {
        const idx = Number(ev.key) - 1;
        if (ev.key >= "1" && ev.key <= "6" && idx >= 0 && idx < quiz.choices.length) {
          ev.preventDefault();
          const chosen = quiz.choices[idx];
          if (chosen.id === quiz.answer.id) {
            setGrammarSolved(true);
            if (settings.sfx) void cue("correct");
          } else {
            setGrammarWrong((prev) => (prev.includes(chosen.id) ? prev : [...prev, chosen.id]));
          }
        }
      } else if (ev.key === "Enter" && !(ev.target instanceof HTMLButtonElement)) {
        ev.preventDefault();
        if (!submitted.current) {
          submitted.current = true;
          onStepComplete(typedMetrics.accepted, typedMetrics.ms);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typedMetrics, quiz, grammarSolved, settings.sfx, onStepComplete]);

  const onChange = (next: string) => {
    if (completed.current) return;
    if (started.current === null && next) started.current = performance.now();
    const d = typingDelta(value, next, target);
    onKeystroke(d);
    setValue(next);
    if (clean(next).length >= clean(target).length && same(next.trimEnd(), target)) {
      completed.current = true;
      const ms = started.current ? performance.now() - started.current : 0;
      const accepted = correctCharacterCount(next, target);
      if (quiz) {
        if (settings.sfx) void cue("correct");
        void play(atlas.audio(entry, "ex"), entry.ex[0].en, settings.accent);
        setTypedMetrics({ accepted, ms });
      } else {
        onStepComplete(accepted, ms);
      }
    }
  };

  const chars = Array.from(target);
  const typed = Array.from(value);

  return (
    <section className="typing-stage" onClick={() => input.current?.focus()}>
      {mode === "word" && (
        <div className="typing-cue">
          <Illustration src={atlas.img(entry)} word={entry.w} topic={0} eager />
          <p>
            <span className="pos">{entry.senses[0].pos}</span> {entry.senses[0].zh}
          </p>
        </div>
      )}
      {mode !== "word" && (
        <p className="typing-zh">
          {mode === "dictation" && (
            <button type="button" className="link" onClick={() => play(atlas.audio(entry, "ex"), entry.ex[0].en, settings.accent)}>
              Nghe lại
            </button>
          )}
          {entry.ex[0].zh}
        </p>
      )}
      <p className={`typing-text ${mode === "word" ? "is-word" : ""} ${mode === "dictation" ? "is-hidden" : ""}`} lang="en" aria-hidden="true">
        {chars.map((ch, k) => {
          const t = typed[k];
          const cls = t === undefined ? (k === typed.length ? "is-caret" : "") : same(t, ch) ? "is-ok" : "is-bad";
          const show = mode === "dictation" && t === undefined ? maskedCharacter(ch) : ch;
          return (
            <span key={k} className={cls}>
              {show}
            </span>
          );
        })}
      </p>
      {!typedMetrics && (
        <input
          ref={input}
          className="typing-input"
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
          autoFocus
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="Nhập từ tại đây"
        />
      )}
      {typedMetrics && quiz && (
        <div className="practice-grammar" onClick={(e) => e.stopPropagation()}>
          {grammarSolved ? (
            <div className="practice-grammar-done">
              <div className="practice-grammar-ok">✓ {quiz.answer.label}</div>
              <p className="practice-grammar-hint">{quiz.answer.hint}</p>
              <div className="practice-grammar-actions">
                <button type="button" className="btn btn-primary" onClick={finishStep} autoFocus>
                  {index + 1 >= total ? "Xem kết quả" : "Câu tiếp theo"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="practice-grammar-head">
                <span className="practice-grammar-title">Chọn ngữ pháp đúng của câu vừa gõ</span>
                <span className="practice-grammar-sub">Phím 1–6 · chọn đúng để qua câu</span>
              </div>
              <div className="practice-grammar-grid">
                {quiz.choices.map((c, idx) => {
                  const wrong = grammarWrong.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={wrong}
                      className={`practice-grammar-btn ${wrong ? "is-wrong" : ""}`}
                      onClick={() => pickGrammar(c.id)}
                    >
                      <span className="practice-grammar-key">{idx + 1}</span>
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
      <p className="muted typing-help">
        {typingHelpMessage(Boolean(typedMetrics), grammarSolved, mode)} Câu {index + 1}/{total}
      </p>
    </section>
  );
}
