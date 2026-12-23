import { BookOpen, Eye, EyeOff, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import {
  IRREGULAR_PATTERNS,
  IRREGULAR_VERBS,
  countIrregularPatterns,
  filterIrregularVerbs,
  primaryVerbForm,
  type IrregularPatternFilter,
} from "../lib/irregularVerbs";
import { openWord } from "../lib/router";
import { useStore } from "../store/store";
import { Speak } from "./Speak";

export function IrregularVerbsView() {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const [query, setQuery] = useState("");
  const [pattern, setPattern] = useState<IrregularPatternFilter>("all");
  const [recallMode, setRecallMode] = useState(false);
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});

  const atlasByWord = useMemo(() => {
    const map = new Map<string, WordRef>();
    for (const w of atlas.words) {
      const lower = w.word.toLowerCase();
      if (!map.has(lower)) map.set(lower, w);
    }
    return map;
  }, [atlas.words]);

  const patternCounts = useMemo(() => countIrregularPatterns(IRREGULAR_VERBS), []);

  const filtered = useMemo(
    () => filterIrregularVerbs(IRREGULAR_VERBS, query, pattern),
    [query, pattern],
  );

  const toggleRecallMode = () => {
    setRecallMode((prev) => !prev);
    setRevealedMap({});
  };

  const toggleRevealVerb = (v1: string) => {
    setRevealedMap((prev) => ({ ...prev, [v1]: !prev[v1] }));
  };

  const revealedCount = filtered.filter((v) => Boolean(revealedMap[v.v1])).length;

  const revealAllFiltered = () => {
    const next: Record<string, boolean> = { ...revealedMap };
    for (const v of filtered) {
      next[v.v1] = true;
    }
    setRevealedMap(next);
  };

  return (
    <section className="irreg-section" aria-label="Bảng động từ bất quy tắc V1 V2 V3">
      <div className="irreg-toolbar">
        <div className="irreg-search-row">
          <label className="search irreg-search">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm động từ V1, V2, V3 hoặc nghĩa tiếng Việt..."
              aria-label="Tìm động từ bất quy tắc"
              spellCheck={false}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setQuery("")}
                aria-label="Xóa tìm kiếm động từ"
              >
                <X size={16} />
              </button>
            )}
          </label>

          <div className="irreg-recall-controls">
            <button
              type="button"
              className={`btn ${recallMode ? "btn-primary" : "btn-ghost"}`}
              onClick={toggleRecallMode}
              aria-pressed={recallMode}
            >
              {recallMode ? <EyeOff size={16} /> : <Eye size={16} />}
              {recallMode ? "Đang ẩn V2–V3 (Tự nhớ)" : "Tự kiểm tra V2–V3"}
            </button>
            {recallMode && filtered.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={revealedCount === filtered.length ? () => setRevealedMap({}) : revealAllFiltered}
              >
                {revealedCount === filtered.length ? "Ẩn tất cả" : "Hiện tất cả"}
              </button>
            )}
          </div>
        </div>

        <div className="irreg-filter-bar">
          <div className="chips" role="group" aria-label="Nhóm quy luật chia động từ">
            <button
              type="button"
              className={`chip-btn ${pattern === "all" ? "is-on" : ""}`}
              onClick={() => setPattern("all")}
              aria-pressed={pattern === "all"}
            >
              Tất cả ({IRREGULAR_VERBS.length})
            </button>
            {IRREGULAR_PATTERNS.map((meta) => (
              <button
                key={meta.id}
                type="button"
                className={`chip-btn ${pattern === meta.id ? "is-on" : ""}`}
                onClick={() => setPattern(meta.id)}
                aria-pressed={pattern === meta.id}
                title={meta.summary}
              >
                {meta.label} ({patternCounts[meta.id]})
              </button>
            ))}
          </div>
          <span className="result-count">
            {recallMode
              ? `Đang hiển thị ${filtered.length} động từ · Đã mở ${revealedCount}/${filtered.length}`
              : `${filtered.length} động từ`}
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          <BookOpen size={28} strokeWidth={1.6} aria-hidden="true" />
          <p>Không tìm thấy động từ bất quy tắc nào khớp từ khóa.</p>
        </div>
      ) : (
        <div className="irreg-table">
          <div className="irreg-head" aria-hidden="true">
            <span>V1 (Nguyên mẫu)</span>
            <span>V2 (Quá khứ)</span>
            <span>V3 (Phân từ II)</span>
            <span>Nghĩa tiếng Việt</span>
            <span>Phát âm &amp; Kiểm tra</span>
          </div>
          {filtered.map((verb) => {
            const atlasRef = atlas.byId.get(verb.v1) ?? atlasByWord.get(verb.v1);
            const isRevealed = !recallMode || Boolean(revealedMap[verb.v1]);
            const triadText = `${verb.v1}, ${primaryVerbForm(verb.v2)}, ${primaryVerbForm(verb.v3)}`;

            return (
              <article key={verb.v1} className="irreg-row">
                <div className="irreg-cell irreg-cell-v1">
                  <div className="irreg-v1-wrap">
                    {atlasRef ? (
                      <button
                        type="button"
                        className="irreg-word-link"
                        lang="en"
                        onClick={() => openWord(atlasRef.id)}
                        title={`Mở thẻ từ "${verb.v1}" trong Học và làm`}
                      >
                        {verb.v1}
                      </button>
                    ) : (
                      <strong className="irreg-word-plain" lang="en">
                        {verb.v1}
                      </strong>
                    )}
                    <span className="chip chip-level">{verb.pattern}</span>
                  </div>
                  {atlasRef?.ipa && <span className="ipa muted">{atlasRef.ipa}</span>}
                </div>

                <div className="irreg-cell irreg-cell-form">
                  <span className="irreg-mobile-col">V2</span>
                  {isRevealed ? (
                    <span className="irreg-form" lang="en">
                      {verb.v2}
                    </span>
                  ) : (
                    <span className="irreg-masked" aria-label="V2 đang ẩn">
                      ••••••
                    </span>
                  )}
                </div>

                <div className="irreg-cell irreg-cell-form">
                  <span className="irreg-mobile-col">V3</span>
                  {isRevealed ? (
                    <span className="irreg-form" lang="en">
                      {verb.v3}
                    </span>
                  ) : (
                    <span className="irreg-masked" aria-label="V3 đang ẩn">
                      ••••••
                    </span>
                  )}
                </div>

                <div className="irreg-cell irreg-cell-vi">
                  <span>{verb.vi}</span>
                  {verb.note && <small className="muted">{verb.note}</small>}
                </div>

                <div className="irreg-cell irreg-cell-actions">
                  {recallMode && (
                    <button
                      type="button"
                      className="btn btn-ghost irreg-reveal-btn"
                      onClick={() => toggleRevealVerb(verb.v1)}
                      aria-pressed={isRevealed}
                    >
                      {isRevealed ? "Ẩn lại" : "Hiện V2–V3"}
                    </button>
                  )}
                  <Speak
                    url={atlasRef ? atlas.audio(atlasRef, accent) : null}
                    text={verb.v1}
                    accent={accent}
                    size="sm"
                    label="V1"
                  />
                  {isRevealed && (
                    <Speak
                      url={null}
                      text={triadText}
                      accent={accent}
                      size="sm"
                      label="V1–V2–V3"
                    />
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
