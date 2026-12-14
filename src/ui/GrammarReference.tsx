import { ArrowRight, BookOpen, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import {
  GRAMMAR_CATEGORIES,
  GRAMMAR_DAILY_SAMPLES,
  GRAMMAR_GROUPS,
  GRAMMAR_GROUP_OF,
  type GrammarGroupId,
} from "../lib/grammar";
import { normalizeSearchText } from "../lib/irregularVerbs";
import { go, openWord } from "../lib/router";
import { getFrameSpec } from "../lib/sentenceBuilder";
import { Speak } from "./Speak";

type GrammarGroupFilter = "all" | GrammarGroupId;

export function GrammarReference() {
  const atlas = useAtlas();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GrammarGroupFilter>("all");

  const groupLabels = useMemo(
    () => new Map<GrammarGroupId, string>(GRAMMAR_GROUPS.map((g) => [g.id, g.label])),
    [],
  );

  const groupCounts = useMemo(() => {
    const counts: Record<GrammarGroupId, number> = {
      question: 0,
      clause: 0,
      tense: 0,
      structure: 0,
    };
    for (const cat of GRAMMAR_CATEGORIES) {
      counts[GRAMMAR_GROUP_OF[cat.id]] += 1;
    }
    return counts;
  }, []);

  const items = useMemo(() => {
    const q = normalizeSearchText(query);
    return GRAMMAR_CATEGORIES.map((cat, idx) => ({
      index: idx + 1,
      cat,
      groupId: GRAMMAR_GROUP_OF[cat.id],
      spec: getFrameSpec(cat.id),
      samples: GRAMMAR_DAILY_SAMPLES[cat.id],
    })).filter((item) => {
      if (group !== "all" && item.groupId !== group) return false;
      if (!q) return true;
      const sampleText = item.samples.map((s) => `${s.en} ${s.vi}`).join(" ");
      const haystack = normalizeSearchText(
        `${item.cat.label} ${item.cat.hint} ${item.spec.formula} ${item.spec.usageVi} ${item.spec.starter} ${sampleText}`,
      );
      return haystack.includes(q);
    });
  }, [query, group]);

  return (
    <section className="grammar-ref" aria-label="17 mẫu ngữ pháp tiếng Anh">
      <div className="grammar-toolbar">
        <label className="search grammar-search">
          <Search size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm mẫu ngữ pháp, công thức hoặc ví dụ..."
            aria-label="Tìm mẫu ngữ pháp"
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setQuery("")}
              aria-label="Xóa tìm kiếm ngữ pháp"
            >
              <X size={16} />
            </button>
          )}
        </label>

        <div className="chips" role="group" aria-label="Nhóm ngữ pháp">
          <button
            type="button"
            className={`chip-btn ${group === "all" ? "is-on" : ""}`}
            onClick={() => setGroup("all")}
            aria-pressed={group === "all"}
          >
            Tất cả ({GRAMMAR_CATEGORIES.length})
          </button>
          {GRAMMAR_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`chip-btn ${group === g.id ? "is-on" : ""}`}
              onClick={() => setGroup(g.id)}
              aria-pressed={group === g.id}
            >
              {g.label} ({groupCounts[g.id]})
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty">
          <BookOpen size={28} strokeWidth={1.6} aria-hidden="true" />
          <p>Không tìm thấy mẫu ngữ pháp phù hợp. Hãy xóa bớt từ khóa tìm kiếm.</p>
        </div>
      ) : (
        <div className="grammar-grid">
          {items.map(({ index, cat, groupId, spec, samples }) => (
            <article key={cat.id} className="grammar-card">
              <header className="grammar-card-head">
                <div className="grammar-card-title-wrap">
                  <span className="chip chip-level">#{String(index).padStart(2, "0")}</span>
                  <h2 className="grammar-card-title">{cat.label}</h2>
                </div>
                <span className="chip">{groupLabels.get(groupId) ?? ""}</span>
              </header>

              <div className="grammar-formula-box">
                <code className="grammar-formula">{spec.formula}</code>
              </div>

              <p className="grammar-usage">{spec.usageVi}</p>

              <p className="grammar-starter muted">
                Gợi ý mở đầu: <code lang="en">{spec.starter}</code>
              </p>

              <ul className="grammar-samples">
                {samples.map((sample) => {
                  const wordRef = atlas.byId.get(sample.wordId);
                  return (
                    <li key={sample.wordId} className="grammar-sample-item">
                      <div className="grammar-sample-text">
                        <p className="grammar-sample-en" lang="en">
                          {sample.en}
                        </p>
                        <p className="grammar-sample-vi muted">{sample.vi}</p>
                      </div>
                      <div className="grammar-sample-controls">
                        <Speak
                          url={wordRef ? atlas.audio(wordRef, "ex") : null}
                          text={sample.en}
                          accent="uk"
                          size="sm"
                          label="Nghe"
                        />
                        {wordRef && (
                          <button
                            type="button"
                            className="chip-btn grammar-word-chip"
                            onClick={() => openWord(wordRef.id)}
                            title={`Mở từ "${wordRef.word}" trong Từ điển`}
                          >
                            {wordRef.word}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <footer className="grammar-card-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => go({ page: "practice", frame: cat.id })}
                >
                  Luyện khung này <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => go({ page: "atlas", mode: "daily", grammar: cat.id })}
                >
                  Xem câu trong Từ điển
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
