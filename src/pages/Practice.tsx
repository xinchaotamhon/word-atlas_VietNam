import { Headphones, Keyboard, RotateCcw, Type } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import type { Entry } from "../atlas/types";
import { play, stopAudio } from "../lib/audio";
import { buildGrammarQuiz } from "../lib/grammar";
import { cue } from "../lib/sound";
import { hashSeed, shuffle } from "../lib/text";
import { clean, correctCharacterCount, same, typingDelta, typingMetrics } from "../lib/typing";
import { useMountEffect } from "../lib/useMountEffect";
import { store, useStore } from "../store/store";
import { AmbiencePicker } from "../ui/Ambience";
import { Illustration } from "../ui/Illustration";

type Mode = "word" | "sentence" | "dictation";
type Source = "recent" | "mistakes" | "saved" | "path";

const MODES: [Mode, string, string, typeof Type][] = [
  ["word", "Từ vựng", "Nhìn hình gõ từ tiếng Anh", Type],
  ["sentence", "Câu ví dụ", "Gõ lại câu để rèn phản xạ", Keyboard],
  ["dictation", "Nghe & Chép", "Chỉ nghe âm thanh, gõ lại cả câu", Headphones],
];
const SOURCES: [Source, string][] = [
  ["recent", "Vừa học gần đây"],
  ["mistakes", "Sổ từ sai"],
  ["saved", "Đã lưu"],
  ["path", "Lộ trình học"],
];

export function Practice() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const startLevel = useStore((s) => s.settings.startLevel);
  const [mode, setMode] = useState<Mode>("word");
  const [source, setSource] = useState<Source>(() => (Object.keys(progress.cards).length ? "recent" : "path"));
  const [round, setRound] = useState<{ entries: Entry[]; key: number } | null>(null);

  const pool = useMemo(() => {
    const learned = Object.entries(progress.cards)
      .sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0))
      .map(([id]) => id);
    const ids =
      source === "recent" ? learned : source === "mistakes" ? progress.mistakes : source === "saved" ? progress.bookmarks : atlas.words.filter((w) => w.cefr >= startLevel).slice(0, 400).map((w) => w.id);
    return ids.filter((id) => atlas.byId.has(id));
  }, [atlas, progress.cards, progress.mistakes, progress.bookmarks, source, startLevel]);

  const start = async () => {
    const ids = shuffle(pool.slice(0, 60), hashSeed(String(Date.now()))).slice(0, 10);
    const entries = (await prefetch(atlas, ids)).filter((e): e is Entry => !!e && (mode === "word" || e.ex.length > 0));
    if (entries.length) setRound({ entries, key: Date.now() });
  };

  if (round) return <TypingRound key={round.key} mode={mode} entries={round.entries} onExit={() => setRound(null)} onAgain={start} />;

  const best = progress.typing.filter((t) => t.mode === mode).reduce((m, t) => Math.max(m, t.wpm), 0);
  return (
    <div className="page practice">
      <header className="page-head">
        <p className="eyebrow">Luyện tập · Typing Studio</p>
        <h1 className="display">Để đôi tay cũng ghi nhớ.</h1>
        <p className="lede">Gõ phím rèn luyện trí nhớ cơ bắp và chính tả, không làm thay đổi tiến độ FSRS.</p>
      </header>
      <div className="practice-grid">
        <section className="panel">
          <h3 className="eyebrow">Chế độ</h3>
          <div className="mode-cards">
            {MODES.map(([k, name, desc, Icon]) => (
              <button key={k} className={`mode-card ${mode === k ? "is-on" : ""}`} onClick={() => setMode(k)} aria-pressed={mode === k}>
                <Icon size={22} strokeWidth={1.7} />
                <b>{name}</b>
                <small>{desc}</small>
              </button>
            ))}
          </div>
          <h3 className="eyebrow">Nguồn từ vựng</h3>
          <div className="segmented segmented-wide">
            {SOURCES.map(([k, label]) => (
              <button key={k} className={source === k ? "is-on" : ""} onClick={() => setSource(k)} aria-pressed={source === k}>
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
          <button className="btn btn-primary btn-xl" onClick={start} disabled={!pool.length}>
            Bắt đầu luyện tập
          </button>
        </section>
        <section className="panel practice-side">
          <img src={`${import.meta.env.BASE_URL}brand/${mode === "dictation" ? "listen" : "typing"}.webp`} alt="" />
          <dl className="mini-stats">
            <div>
              <dt>Tốc độ cao nhất</dt>
              <dd>
                {best}
                <small>WPM</small>
              </dd>
            </div>
            <div>
              <dt>Lượt đã hoàn thành</dt>
              <dd>{progress.typing.length}</dd>
            </div>
          </dl>
          <p className="muted">WPM quy chuẩn 5 ký tự = 1 từ, chỉ tính các ký tự nhập đúng.</p>
        </section>
      </div>
    </div>
  );
}

function TypingRound({ mode, entries, onExit, onAgain }: { mode: Mode; entries: Entry[]; onExit: () => void; onAgain: () => void }) {
  const settings = useStore((s) => s.settings);
  const [i, setI] = useState(0);
  // Running totals live in a ref so every keystroke is counted exactly once.
  const totalsRef = useRef({ typed: 0, correct: 0, accepted: 0, ms: 0 });
  const [totals, setTotals] = useState(totalsRef.current);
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
          <p className="eyebrow">Hoàn thành lượt gõ</p>
          <h1 className="display">
            {m.wpm} <small>WPM</small>
          </h1>
          <p className="lede">Độ chính xác {m.accuracy}% · {entries.length} mục</p>
          <div className="summary-actions">
            <button className="btn btn-ghost" onClick={onExit}>
              Quay lại
            </button>
            <button className="btn btn-primary btn-xl" onClick={onAgain} autoFocus>
              <RotateCcw size={18} /> Luyện thêm lượt nữa
            </button>
          </div>
        </section>
      </div>
    );

  return (
    <div className="page practice typing">
      <header className="typing-top">
        <button className="btn btn-ghost" onClick={onExit}>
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
  mode: Mode;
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
            <button className="link" onClick={() => play(atlas.audio(entry, "ex"), entry.ex[0].en, settings.accent)}>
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
          const show = mode === "dictation" && t === undefined ? (ch === " " ? " " : /[A-Za-z]/.test(ch) ? "·" : ch) : ch;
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
        {typedMetrics
          ? grammarSolved
            ? "Nhấn Enter hoặc nút phía trên để tiếp tục."
            : "Chọn 1 trong 6 kiểu ngữ pháp để hoàn thành câu ôn."
          : mode === "dictation"
            ? "Nếu nghe chưa rõ có thể nhấn「Nghe lại」."
            : mode === "word"
              ? "Bắt đầu gõ trực tiếp, khi đúng hết sẽ tự chuyển sang từ tiếp theo."
              : "Bắt đầu gõ trực tiếp; gõ xong sẽ chọn ngữ pháp rồi qua câu."} Câu {index + 1}/{total}
      </p>
    </section>
  );
}
