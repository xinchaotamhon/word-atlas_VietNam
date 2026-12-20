import { Check, ChevronDown, RefreshCw, Shuffle, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { play } from "../lib/audio";
import type { GrammarCategoryId } from "../lib/grammar";
import {
  evaluateSentenceSubmission,
  getFrameSpec,
  GRAMMAR_FRAME_SPECS,
  pickRandomFrameId,
  selectDrillTargets,
  type SentenceDrillPrompt,
  type SentenceEvaluation,
  type WordCue,
} from "../lib/sentenceBuilder";
import { cue } from "../lib/sound";
import { recordStudySeconds, store, useStore } from "../store/store";

function maskOldWord(word: string, showFirstLetter: boolean): string {
  const chars = Array.from(word.trim());
  let letterCount = 0;
  let revealedFirst = false;
  const masked = chars.map((ch) => {
    if (/[a-zA-Z]/.test(ch)) {
      letterCount += 1;
      if (showFirstLetter && !revealedFirst) {
        revealedFirst = true;
        return ch;
      }
      return "_";
    }
    return ch === " " ? " / " : ch;
  });
  return `${masked.join(" ")} (${letterCount})`;
}

function appendPhrase(current: string, phrase: string): string {
  const trimmedRight = current.replace(/\s+$/g, "");
  if (!trimmedRight) return phrase;
  const endsWithSpaceOrPunct = /[(\s"']$/.test(current);
  return endsWithSpaceOrPunct ? `${current}${phrase}` : `${trimmedRight} ${phrase}`;
}

function buildSafeSummary(
  evaluation: SentenceEvaluation,
  oldWords: readonly WordCue[],
  revealedOldIds: Record<string, boolean>,
): string {
  if (evaluation.passed) {
    return evaluation.summaryMessage.replace(/!/g, ".");
  }
  const hiddenSet = new Set(
    oldWords.filter((w) => !revealedOldIds[w.id]).map((w) => w.word),
  );
  const parts: string[] = [];
  if (!evaluation.mechanicsOk && evaluation.mechanicsNotes.length > 0) {
    parts.push(evaluation.mechanicsNotes[0]);
  }
  if (!evaluation.grammarOk) {
    parts.push(evaluation.grammarMessage);
  }
  if (!evaluation.oldWordsOk) {
    const visibleMissing = evaluation.missingOldWords.filter((w) => !hiddenSet.has(w));
    const hiddenMissing = oldWords.filter(
      (w) => evaluation.missingOldWords.includes(w.word) && hiddenSet.has(w.word),
    );
    if (visibleMissing.length > 0) {
      parts.push(`Thiếu từ cũ đã xem: ${visibleMissing.join(", ")}`);
    }
    if (hiddenMissing.length > 0) {
      parts.push(
        `Chưa có từ cũ gợi ý (${hiddenMissing.map((w) => w.zh).join(", ")})`,
      );
    }
  }
  if (!evaluation.newWordsOk) {
    parts.push(`Thiếu từ mới mục tiêu: ${evaluation.missingNewWords.join(", ")}`);
  }
  return parts.join(" · ");
}

export function SentenceDrill({
  compact = false,
  initialFrame = null,
  onOpenFull,
}: {
  compact?: boolean;
  initialFrame: GrammarCategoryId | null;
  onOpenFull?: () => void;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const sfx = useStore((s) => s.settings.sfx);

  const [roundSeed, setRoundSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [frameId, setFrameId] = useState<GrammarCategoryId>(
    () => initialFrame ?? pickRandomFrameId(Math.floor(Date.now() / 1000)),
  );
  const [loaded, setLoaded] = useState<{ key: string; prompt: SentenceDrillPrompt } | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [evaluation, setEvaluation] = useState<SentenceEvaluation | null>(null);
  const [firstHintOldIds, setFirstHintOldIds] = useState<Record<string, boolean>>({});
  const [ipaHintOldIds, setIpaHintOldIds] = useState<Record<string, boolean>>({});
  const [revealedOldIds, setRevealedOldIds] = useState<Record<string, boolean>>({});

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const roundStartedAtRef = useRef<number | null>(null);
  const recordedPassRef = useRef(false);

  const promptKey = `${atlas.id}:${frameId}:${roundSeed}`;

  useEffect(() => {
    let active = true;
    const { progress, settings } = store.get();
    selectDrillTargets(atlas, progress, settings, frameId, roundSeed)
      .then((nextPrompt) => {
        if (!active) return;
        setLoadError(null);
        setLoaded({ key: promptKey, prompt: nextPrompt });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : "Không tải được bài luyện câu.";
        setLoadError(message);
      });
    return () => {
      active = false;
    };
  }, [atlas, frameId, roundSeed, promptKey]);

  const prompt = loaded?.key === promptKey ? loaded.prompt : null;
  const activeFrame = prompt?.frame ?? getFrameSpec(frameId);

  const flushActiveSeconds = () => {
    const startedAt = roundStartedAtRef.current;
    if (startedAt === null) return;
    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    if (elapsedSec >= 1) {
      recordStudySeconds(elapsedSec);
    }
    roundStartedAtRef.current = null;
  };

  const resetRoundState = () => {
    setDraft("");
    setEvaluation(null);
    setFirstHintOldIds({});
    setIpaHintOldIds({});
    setRevealedOldIds({});
    roundStartedAtRef.current = null;
    recordedPassRef.current = false;
  };

  const handleSelectFrame = (nextFrameId: GrammarCategoryId) => {
    flushActiveSeconds();
    resetRoundState();
    setLoadError(null);
    setFrameId(nextFrameId);
    setRoundSeed((s) => (s + 101) >>> 0);
  };

  const handleRandomFrame = () => {
    flushActiveSeconds();
    resetRoundState();
    setLoadError(null);
    const nextSeed = (roundSeed + Math.floor(Math.random() * 9973) + 1) >>> 0;
    setFrameId(pickRandomFrameId(nextSeed, frameId));
    setRoundSeed(nextSeed);
  };

  const handleNextRound = () => {
    flushActiveSeconds();
    resetRoundState();
    setLoadError(null);
    setRoundSeed((s) => (s + Math.floor(Math.random() * 9973) + 7) >>> 0);
  };

  const handleDraftChange = (next: string) => {
    if (roundStartedAtRef.current === null && next.trim().length > 0) {
      roundStartedAtRef.current = Date.now();
    }
    setDraft(next);
    if (evaluation) setEvaluation(null);
  };

  const insertTextIntoDraft = (phrase: string) => {
    if (roundStartedAtRef.current === null) {
      roundStartedAtRef.current = Date.now();
    }
    setDraft((prev) => appendPhrase(prev, phrase));
    if (evaluation) setEvaluation(null);
    textareaRef.current?.focus();
  };

  const playWordAudio = (wordCue: WordCue) => {
    const ref = atlas.byId.get(wordCue.id);
    const url = ref ? atlas.audio(ref, accent) : null;
    void play(url, wordCue.word, accent);
  };

  const handleEvaluate = () => {
    if (!prompt) return;
    const elapsedMs =
      roundStartedAtRef.current !== null ? Math.max(1000, Date.now() - roundStartedAtRef.current) : 0;
    flushActiveSeconds();
    if (draft.trim().length > 0) {
      roundStartedAtRef.current = Date.now();
    }
    const result = evaluateSentenceSubmission({
      sentence: draft,
      frameId: prompt.frame.id,
      newWords: prompt.newWords,
      oldWords: prompt.oldWords,
    });
    setEvaluation(result);
    if (result.passed) {
      if (sfx) void cue("correct");
      if (!recordedPassRef.current) {
        recordedPassRef.current = true;
        const chars = Array.from(draft.trim()).length;
        const wpm = elapsedMs >= 1000 ? Math.min(400, Math.round(chars / 5 / (elapsedMs / 60000))) : 0;
        store.progress((p) => ({
          ...p,
          typing: [
            ...p.typing,
            { at: Date.now(), mode: "compose" as const, items: 1, wpm, accuracy: 100 },
          ].slice(-500),
        }));
      }
    }
  };

  const handleSpeakDraft = () => {
    const text = draft.trim();
    if (!text) return;
    void play(null, text, accent);
  };

  const anyOldWordRevealed = Boolean(
    prompt?.oldWords.some((w) => Boolean(revealedOldIds[w.id])),
  );

  return (
    <section
      className={`sd-card ${compact ? "is-compact" : ""}`}
      aria-label="Luyện đặt câu theo khung ngữ pháp"
    >
      <div className="sd-head">
        <div>
          <h2 className="panel-title" style={{ margin: 0 }}>
            Đặt câu theo khung ngữ pháp
          </h2>
          {!compact && (
            <p className="muted" style={{ marginTop: 4 }}>
              Ghép câu hoặc trả lời hội thoại bằng khung ngẫu nhiên, từ mới được xem và từ cũ tự nhớ.
            </p>
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <select
            aria-label="Chọn khung ngữ pháp"
            value={frameId}
            onChange={(e) => handleSelectFrame(e.target.value as GrammarCategoryId)}
            style={{
              minHeight: 44,
              padding: "0 12px",
              borderRadius: 8,
              border: "1px solid var(--line-strong)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 14,
              fontWeight: 600,
              maxWidth: compact ? 220 : 280,
            }}
          >
            {GRAMMAR_FRAME_SPECS.map((spec) => (
              <option key={spec.id} value={spec.id}>
                {spec.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-ghost" onClick={handleRandomFrame}>
            <Shuffle size={16} /> Đổi khung ngẫu nhiên
          </button>
        </div>
      </div>

      <div className="sd-frame">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 16, color: "var(--ink)" }}>{activeFrame.label}</strong>
          <code style={{ fontSize: 13 }}>{activeFrame.formula}</code>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {activeFrame.usageVi}
        </p>
        <div
          style={{
            marginTop: 4,
            paddingTop: 8,
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p lang="en" style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>
              {activeFrame.promptEn}
            </p>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              {activeFrame.promptVi}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void play(null, activeFrame.promptEn, accent)}
            aria-label="Nghe câu gợi ý"
          >
            <Volume2 size={16} /> Nghe gợi ý
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="sd-verdict" role="alert">
          <span className="sd-badge-bad">Lỗi tải từ mục tiêu</span>
          <p className="muted" style={{ margin: 0 }}>
            {loadError}
          </p>
        </div>
      ) : !prompt ? (
        <div className="sd-grid" aria-busy="true">
          <div className="sd-cue sd-cue-new">
            <span className="muted">Đang chọn từ mới và cụm kết hợp...</span>
          </div>
          <div className="sd-cue sd-cue-old">
            <span className="muted">Đang chuẩn bị từ cũ tự nhớ...</span>
          </div>
        </div>
      ) : (
        <div className="sd-grid">
          <div className="sd-cue sd-cue-new">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="sd-badge-ok">Từ mới được xem</span>
              <span className="muted">Chạm cụm từ để chèn nhanh</span>
            </div>
            {prompt.newWords.map((wordCue) => {
              const visibleCollocations = wordCue.collocations.slice(0, compact ? 3 : 5);
              const wordRef = atlas.byId.get(wordCue.id);
              const artSrc = wordRef && wordRef.media & 1 ? atlas.img(wordRef, "thumb") : null;
              return (
                <div key={wordCue.id} className={artSrc ? "sd-new-item has-art" : "sd-new-item"}>
                  {artSrc && (
                    <img
                      className="sd-art-clip"
                      src={artSrc}
                      alt={`Minh họa ${wordCue.word}`}
                      loading="lazy"
                    />
                  )}
                  <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8 }}>
                        <strong lang="en" style={{ fontSize: 19, color: "var(--ink)" }}>
                          {wordCue.word}
                        </strong>
                        {wordCue.pos && <span className="chip">{wordCue.pos}</span>}
                        {wordCue.ipa && <span className="ipa muted">{wordCue.ipa}</span>}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => playWordAudio(wordCue)}
                        aria-label={`Nghe phát âm ${wordCue.word}`}
                      >
                        <Volume2 size={16} /> Nghe
                      </button>
                    </div>
                    <p style={{ margin: 0, fontWeight: 500, color: "var(--ink)" }}>{wordCue.zh}</p>
                  </div>
                  {visibleCollocations.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {visibleCollocations.map((col) => (
                        <button
                          key={col.en}
                          type="button"
                          className="chip-btn"
                          style={{ minHeight: 44, textAlign: "left" }}
                          onClick={() => insertTextIntoDraft(col.en)}
                          title={`Chèn cụm từ "${col.en}" vào câu`}
                        >
                          <span lang="en" style={{ fontWeight: 600 }}>
                            {col.en}
                          </span>
                          {col.vi && (
                            <span className="muted" style={{ marginLeft: 6, fontSize: 12 }}>
                              ({col.vi})
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  {wordCue.family.length > 0 && (
                    <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                      Họ từ chấp nhận: <span lang="en">{wordCue.family.join(", ")}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sd-cue sd-cue-old">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="sd-badge-warn">Từ cũ tự nhớ</span>
              <span className="muted">Không hiện chữ trước</span>
            </div>
            {!prompt.hasOldPool ? (
              <p className="muted" style={{ margin: 0 }}>
                Chưa có từ đã học trong sổ FSRS — hãy học 5–10 từ ở mục Học từ &amp; Ôn FSRS để luyện
                tự nhớ từ cũ, hoặc luyện ngay khung ngữ pháp cùng từ mới bên cạnh.
              </p>
            ) : (
              prompt.oldWords.map((wordCue) => {
                const isRevealed = Boolean(revealedOldIds[wordCue.id]);
                const showFirst = Boolean(firstHintOldIds[wordCue.id]);
                const showIpa = Boolean(ipaHintOldIds[wordCue.id]) || isRevealed;
                return (
                  <div key={wordCue.id} style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      {wordCue.pos && <span className="chip">{wordCue.pos}</span>}
                      <strong style={{ fontSize: 16, color: "var(--ink)" }}>{wordCue.zh}</strong>
                    </div>
                    {isRevealed ? (
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8 }}>
                        <strong lang="en" style={{ fontSize: 19, color: "var(--terra-ink)" }}>
                          {wordCue.word}
                        </strong>
                        {wordCue.ipa && <span className="ipa muted">{wordCue.ipa}</span>}
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                        <code
                          style={{
                            fontSize: 15,
                            letterSpacing: "0.08em",
                            padding: "4px 10px",
                          }}
                        >
                          {maskOldWord(wordCue.word, showFirst)}
                        </code>
                        {showIpa && wordCue.ipa && (
                          <span className="ipa muted">{wordCue.ipa}</span>
                        )}
                      </div>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => playWordAudio(wordCue)}
                      >
                        <Volume2 size={15} /> Nghe lại âm
                      </button>
                      {!isRevealed && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={showFirst}
                            onClick={() =>
                              setFirstHintOldIds((prev) => ({ ...prev, [wordCue.id]: true }))
                            }
                          >
                            Gợi ý chữ đầu
                          </button>
                          {wordCue.ipa && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() =>
                                setIpaHintOldIds((prev) => ({
                                  ...prev,
                                  [wordCue.id]: !prev[wordCue.id],
                                }))
                              }
                            >
                              {showIpa ? "Ẩn IPA" : "Xem IPA"}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() =>
                              setRevealedOldIds((prev) => ({ ...prev, [wordCue.id]: true }))
                            }
                          >
                            Xem từ cũ
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gap: 10 }}>
        <textarea
          ref={textareaRef}
          className="sd-input"
          value={draft}
          onChange={(e) => handleDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleEvaluate();
            }
          }}
          rows={compact ? 3 : 4}
          placeholder="Viết một câu tiếng Anh hoàn chỉnh dùng đúng khung ngữ pháp và các từ gợi ý..."
          aria-label="Viết câu tiếng Anh của bạn"
        />

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleEvaluate}
            disabled={!prompt}
          >
            <Check size={16} /> Kiểm tra cấu trúc &amp; từ
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleSpeakDraft}
            disabled={!draft.trim()}
          >
            <Volume2 size={16} /> Nghe máy đọc câu của bạn
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleNextRound}>
            <RefreshCw size={16} /> Bài mới
          </button>
          {compact && onOpenFull && (
            <button type="button" className="btn btn-ghost" onClick={onOpenFull}>
              Mở toàn màn hình Luyện câu
            </button>
          )}
        </div>
      </div>

      <details>
        <summary
          style={{
            cursor: "pointer",
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 600,
            color: "var(--ink-2)",
          }}
        >
          <ChevronDown size={16} aria-hidden="true" /> Xem gợi ý khởi đầu / Câu mẫu
        </summary>
        <div
          style={{
            marginTop: 8,
            padding: "12px 14px",
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--card-2)",
            display: "grid",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className="muted">Mở đầu gợi ý:</span>
            <code lang="en">{activeFrame.starter}</code>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => insertTextIntoDraft(activeFrame.starter.replace(/\s*\.\.\.\s*$/, " "))}
            >
              Chèn gợi ý
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className="muted">Câu mẫu:</span>
            <span lang="en" style={{ color: "var(--ink)", fontWeight: 500 }}>
              {activeFrame.example}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void play(null, activeFrame.example, accent)}
            >
              <Volume2 size={15} /> Nghe mẫu
            </button>
          </div>
        </div>
      </details>

      {evaluation && prompt && (
        <div className="sd-verdict" role="status" aria-live="polite">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className={evaluation.passed ? "sd-badge-ok" : "sd-badge-bad"}>
              {evaluation.passed ? "Đạt yêu cầu" : "Cần chỉnh lại"}
            </span>
            <strong style={{ color: "var(--ink)", fontSize: 14.5 }}>
              {buildSafeSummary(evaluation, prompt.oldWords, revealedOldIds)}
            </strong>
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span className={evaluation.grammarOk ? "sd-badge-ok" : "sd-badge-bad"}>
                Khung ngữ pháp: {evaluation.grammarOk ? "Đúng khung" : "Chưa khớp"}
              </span>
              <span className="muted">{evaluation.grammarMessage}</span>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {!prompt.hasOldPool ? (
                <>
                  <span className="sd-badge-warn">Từ cũ tự nhớ: Chưa có dữ liệu FSRS</span>
                  <span className="muted">Hãy học 5–10 từ để mở khóa mục nhớ lại không gợi ý.</span>
                </>
              ) : (
                <>
                  <span className={evaluation.oldWordsOk ? "sd-badge-ok" : "sd-badge-bad"}>
                    Từ cũ tự nhớ: {evaluation.oldWordsOk ? "Đã dùng đúng" : "Chưa dùng đúng"}
                  </span>
                  {evaluation.matchedOldWords.length > 0 && (
                    <span className="muted">
                      Đã khớp: <b lang="en">{evaluation.matchedOldWords.join(", ")}</b>
                    </span>
                  )}
                  {evaluation.missingOldWords.length > 0 && (
                    <span className="muted">
                      {anyOldWordRevealed
                        ? `Chưa dùng: ${evaluation.missingOldWords.filter((w) => prompt.oldWords.some((c) => c.word === w && revealedOldIds[c.id])).join(", ") || "từ cũ gợi ý"}`
                        : "Chưa thấy từ cũ gợi ý — kiểm tra lại nghĩa tiếng Việt hoặc bấm Xem từ cũ."}
                    </span>
                  )}
                  {anyOldWordRevealed && (
                    <span className="sd-badge-warn">
                      Bạn vừa xem đáp án từ cũ — lần sau thử tự nhớ nhé
                    </span>
                  )}
                </>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span className={evaluation.newWordsOk ? "sd-badge-ok" : "sd-badge-bad"}>
                Từ mới: {evaluation.newWordsOk ? "Đã dùng" : "Còn thiếu"}
              </span>
              {evaluation.matchedNewWords.length > 0 && (
                <span className="muted">
                  Đã dùng: <b lang="en">{evaluation.matchedNewWords.join(", ")}</b>
                </span>
              )}
              {evaluation.missingNewWords.length > 0 && (
                <span className="muted">
                  Chưa dùng: <b lang="en">{evaluation.missingNewWords.join(", ")}</b>
                </span>
              )}
              {evaluation.collocationsUsed.length > 0 && (
                <span className="sd-badge-ok">
                  Dùng cụm col: {evaluation.collocationsUsed.join(", ")}
                </span>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span className={evaluation.mechanicsOk ? "sd-badge-ok" : "sd-badge-bad"}>
                Cấu trúc tối thiểu: {evaluation.mechanicsOk ? "Hợp lệ" : "Chưa đạt"}
              </span>
              <span className="muted">
                {evaluation.mechanicsOk
                  ? "Đủ độ dài tối thiểu, chữ cái hợp lệ và đúng dấu kết câu."
                  : evaluation.mechanicsNotes.join(" · ")}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
