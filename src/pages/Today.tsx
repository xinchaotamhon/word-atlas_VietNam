import { ArrowRight, Check, ChevronDown, Settings2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { cue } from "../lib/sound";
import { useMountEffect } from "../lib/useMountEffect";
import { buildDailyProgressSummary, formatDailySummaryText, streakOf } from "../store/progressSync";
import { buildSession, todayPlan } from "../store/session";
import { dayKey, store, useStore } from "../store/store";
import { SettingsAndSync } from "./Me";

export { streakOf };

const SEAL_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const VI_WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const VI_DAYS_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const ROTATE_MS = 5000;

const STUDY_PHOTOS = [
  {
    file: "brand/hcm-study-1.jpg",
    alt: "Bác Hồ ngồi bên bàn mây viết trên giấy sách ngoài vườn",
  },
  {
    file: "brand/hcm-study-2.jpg",
    alt: "Bác Hồ cúi ghi chú trực tiếp trên trang sách mở dày",
  },
  {
    file: "brand/hcm-study-3.jpg",
    alt: "Bác Hồ ngồi trong hang đá tập trung duyệt bản thảo viết tay",
  },
] as const;

const LEARNING_QUOTES = [
  {
    text: "“Học không bao giờ cùng. Học mãi để tiến bộ mãi. Càng tiến bộ, càng thấy càng phải học thêm.”",
    src: "Hồ Chí Minh Toàn tập (2011), Tập 6, tr. 61",
  },
  {
    text: "“Lấy tự học làm cốt. Do thảo luận và chỉ đạo giúp vào.”",
    src: "Nói về công tác huấn luyện và học tập · Toàn tập, Tập 6",
  },
  {
    text: "“Học tập ở trường của Đoàn thể không phải như học ở trường lối cũ, không phải có thầy thì học, thầy không đến thì đùa. Phải biết tự động học tập.”",
    src: "Hồ Chí Minh Toàn tập (2011), Tập 6, tr. 360",
  },
  {
    text: "“Học ở trường, học ở sách vở, học lẫn nhau và học nhân dân, không học nhân dân là một thiếu sót rất lớn.”",
    src: "Nói về công tác huấn luyện và học tập · Toàn tập, Tập 6",
  },
  {
    text: "“Học với hành phải đi đôi. Học mà không hành thì học vô ích. Hành mà không học thì hành không trôi chảy.”",
    src: "Nói về công tác huấn luyện và học tập · Toàn tập, Tập 6",
  },
  {
    text: "“Học hỏi là một việc phải tiếp tục suốt đời. Không ai có thể tự cho mình đã biết đủ rồi, biết hết rồi. Thế giới ngày ngày đổi mới, nhân dân ta ngày càng tiến bộ, cho nên chúng ta phải tiếp tục học và hành để tiến bộ kịp nhân dân.”",
    src: "Hồ Chí Minh Toàn tập (2011), Tập 8, tr. 215",
  },
  {
    text: "“Cái gì biết thì nói là biết, cái gì không biết thì nói là không biết. Không nên ra vẻ ta đây biết hết. Kiêu ngạo, tự phụ, tự mãn là kẻ thù số một của học tập.”",
    src: "Hồ Chí Minh Toàn tập, Tập 8, tr. 499",
  },
  {
    text: "“Không chịu khó học thì không tiến bộ được. Không tiến bộ là thoái bộ. Xã hội càng đi tới, công việc càng nhiều, máy móc càng tinh xảo. Mình mà không chịu học thì lạc hậu, mà lạc hậu là bị đào thải, tự mình đào thải mình.”",
    src: "Hồ Chí Minh Toàn tập, Tập 8, tr. 500",
  },
  {
    text: "“Học để làm việc, làm người, làm cán bộ.”",
    src: "Sổ vàng Trường Đảng · Toàn tập, Tập 6, tr. 208",
  },
  {
    text: "“Phải nêu cao tác phong độc lập suy nghĩ và tự do tư tưởng. Đọc tài liệu thì phải đào sâu hiểu kỹ, không tin một cách mù quáng từng câu một trong sách, có vấn đề chưa thông suốt thì mạnh dạn đề ra và thảo luận cho vỡ lẽ.”",
    src: "Diễn văn khai mạc khóa I Trường Nguyễn Ái Quốc · Toàn tập (2011), Tập 11, tr. 95–96",
  },
  {
    text: "“Phải tự nguyện, tự giác, xem công tác học tập cũng là một nhiệm vụ mà người cán bộ cách mạng phải hoàn thành cho được.”",
    src: "Diễn văn khai mạc khóa I Trường Nguyễn Ái Quốc · Toàn tập (2011), Tập 11",
  },
  {
    text: "“Không nên học gạo, không nên học vẹt. Học phải suy nghĩ, học phải liên hệ với thực tế, phải có thí nghiệm và thực hành. Học với hành phải kết hợp với nhau.”",
    src: "Bài nói tại Trường ĐH Sư phạm Hà Nội · Toàn tập, Tập 11, tr. 329–332",
  },
  {
    text: "“Còn sống thì còn phải học.”",
    src: "Hồ Chí Minh Toàn tập (2011), Tập 15, tr. 113",
  },
] as const;

interface TodayProps {
  privateAvailable?: boolean;
  syncCode?: string;
  openSettingsDefault?: boolean;
}

export function Today({ privateAvailable = false, syncCode, openSettingsDefault = false }: TodayProps) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const plan = useMemo(() => todayPlan(atlas, progress, settings), [atlas, progress, settings]);
  const [todayDate] = useState(() => new Date());
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => Boolean(openSettingsDefault || syncCode));
  const [prevSyncCode, setPrevSyncCode] = useState(syncCode);

  const timerFillRef = useRef<HTMLSpanElement>(null);
  const hoveringRef = useRef(false);
  const elapsedRef = useRef(0);
  const swapTimerRef = useRef<number | null>(null);

  if (syncCode !== prevSyncCode) {
    setPrevSyncCode(syncCode);
    if (syncCode) setSettingsOpen(true);
  }

  // Warm the first cards of today's session on mount so opening FSRS feels immediate.
  useMountEffect(() => {
    const initialPlan = todayPlan(atlas, store.get().progress, store.get().settings);
    const ids = [...initialPlan.due.slice(0, 4), ...initialPlan.fresh.slice(0, 6)];
    if (!ids.length) return;
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  });

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(250, Math.max(0, ts - lastTs));
      lastTs = ts;
      if (!reduced && !hoveringRef.current && !document.hidden) {
        elapsedRef.current += dt;
        if (elapsedRef.current >= ROTATE_MS) {
          elapsedRef.current = 0;
          setIsLeaving(true);
          if (swapTimerRef.current !== null) window.clearTimeout(swapTimerRef.current);
          swapTimerRef.current = window.setTimeout(() => {
            setPhotoIdx((i) => (i + 1) % STUDY_PHOTOS.length);
            setQuoteIdx((i) => (i + 1) % LEARNING_QUOTES.length);
            setIsLeaving(false);
          }, 160);
        }
      }
      if (timerFillRef.current) {
        const pct = reduced ? 0 : Math.min(1, elapsedRef.current / ROTATE_MS);
        timerFillRef.current.style.transform = `scaleX(${pct.toFixed(4)})`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (swapTimerRef.current !== null) window.clearTimeout(swapTimerRef.current);
    };
  }, []);

  const selectPhoto = (nextIdx: number) => {
    if (nextIdx === photoIdx) {
      elapsedRef.current = 0;
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    elapsedRef.current = 0;
    if (reduced) {
      setPhotoIdx(nextIdx);
      return;
    }
    setIsLeaving(true);
    if (swapTimerRef.current !== null) window.clearTimeout(swapTimerRef.current);
    swapTimerRef.current = window.setTimeout(() => {
      setPhotoIdx(nextIdx);
      setIsLeaving(false);
    }, 150);
  };

  const todayKey = dayKey(todayDate);
  const today = progress.days[todayKey];
  const streak = streakOf(progress.days, todayDate.getTime(), progress.atlasMemory);
  const active = progress.session && !progress.session.finished ? progress.session : null;
  const total = plan.due.length + plan.fresh.length;

  const isTimeGoal = settings.goalMode === "time";
  const wordGoal = Math.max(1, settings.dailyNew + Math.min(plan.due.length, 60));
  const doneWords = today?.r ?? 0;
  const doneSeconds = today?.t ?? 0;
  const doneMinutes = Math.floor(doneSeconds / 60);
  const timeTargetSeconds = Math.max(60, settings.dailyMinutes * 60);
  const goalRatio = Math.max(0, Math.min(1, isTimeGoal ? doneSeconds / timeTargetSeconds : doneWords / wordGoal));
  const filledSeals = Math.round(goalRatio * SEAL_INDICES.length);

  const start = (opts?: { reviewOnly?: boolean; extra?: number }) => {
    if (!active) {
      const s = buildSession(
        atlas,
        progress,
        opts?.extra ? { ...settings, dailyNew: (today?.n ?? 0) + opts.extra } : settings,
        { reviewOnly: opts?.reviewOnly },
      );
      if (!s.steps.length) return;
      store.progress((p) => ({ ...p, session: s }));
    }
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(todayDate);
    d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    const stat = progress.days[k];
    const value = isTimeGoal ? Math.round((stat?.t ?? 0) / 60) : (stat?.r ?? 0);
    return {
      k,
      label: VI_DAYS_SHORT[d.getDay()],
      words: stat?.r ?? 0,
      mins: Math.round((stat?.t ?? 0) / 60),
      value,
      today: i === 6,
    };
  });

  const maxWeekVal = Math.max(isTimeGoal ? settings.dailyMinutes : 40, ...week.map((d) => d.value));
  const summary = useMemo(
    () => buildDailyProgressSummary(atlas, progress, settings, todayDate.getTime()),
    [atlas, progress, settings, todayDate],
  );
  const summaryJson = JSON.stringify(summary);
  const summaryText = formatDailySummaryText(summary);
  const learned = summary.totalLearned;
  const mastered = summary.mastered;
  const viWeekday = VI_WEEKDAYS[todayDate.getDay()];

  const goalNote = active
    ? `Đang dở ${active.steps.length - active.index} bước FSRS đã lưu, bấm để tiếp tục ngay.`
    : total > 0
      ? isTimeGoal
        ? `Còn ${Math.max(0, settings.dailyMinutes - doneMinutes)} phút để hoàn thành mục tiêu · Ước tính ${plan.minutes} phút (ôn ${plan.due.length}, mới ${plan.fresh.length}).`
        : `Ôn ${plan.due.length} · Mới ${plan.fresh.length} · Ước tính ${plan.minutes} phút hôm nay.`
      : "Đã xong lượt FSRS hôm nay. Đồng chí có thể ôn thẻ trong Học và làm hoặc học thêm từ mới.";

  const activeHoverTip = useMemo(() => {
    if (!hoveredDay) return "";
    const hit = week.find((d) => d.k === hoveredDay);
    if (!hit) return "";
    return `${hit.label} · ${hit.words} lượt · ${hit.mins} phút`;
  }, [hoveredDay, week]);

  const currentPhoto = STUDY_PHOTOS[photoIdx];
  const currentQuote = LEARNING_QUOTES[quoteIdx];
  const photoUrl = `${import.meta.env.BASE_URL}${currentPhoto.file}`;

  return (
    <div className="page today">
      <div className="almanac-wrap">
        <article className="almanac-sheet">
          <div className="almanac-masthead">
            <div className="almanac-title-col">
              <p className="today-date almanac-date">
                {viWeekday}, tháng {todayDate.getMonth() + 1}
              </p>
              <div className="almanac-cal-day" aria-hidden="true">
                {todayDate.getDate()}
              </div>
              <header className="today-head almanac-head">
                <h1 className="today-title almanac-title">Tiến độ học tập hôm nay</h1>
              </header>
              <div
                className="segmented goal-toggle almanac-toggle"
                role="group"
                aria-label="Chế độ mục tiêu"
              >
                <span
                  className="seg-thumb"
                  aria-hidden="true"
                  style={{ transform: isTimeGoal ? "translateX(100%)" : "translateX(0%)" }}
                />
                <button
                  type="button"
                  className={!isTimeGoal ? "is-on" : ""}
                  onClick={() => store.settings({ goalMode: "words" })}
                  aria-pressed={!isTimeGoal}
                >
                  Số từ
                </button>
                <button
                  type="button"
                  className={isTimeGoal ? "is-on" : ""}
                  onClick={() => store.settings({ goalMode: "time" })}
                  aria-pressed={isTimeGoal}
                >
                  Thời gian
                </button>
              </div>
            </div>

            <div
              className="almanac-photo-col"
              onMouseEnter={() => {
                hoveringRef.current = true;
              }}
              onMouseLeave={() => {
                hoveringRef.current = false;
              }}
              onFocus={() => {
                hoveringRef.current = true;
              }}
              onBlur={() => {
                hoveringRef.current = false;
              }}
            >
              <figure className="almanac-stamp-frame">
                <img
                  className={`almanac-photo ${isLeaving ? "is-leaving" : ""}`}
                  src={photoUrl}
                  alt={currentPhoto.alt}
                />
              </figure>
              <div className="almanac-timer-track" aria-hidden="true">
                <span ref={timerFillRef} />
              </div>
            </div>
          </div>

          <section
            className="almanac-quote-band"
            aria-label="Lời dạy Bác Hồ về sự học"
            onMouseEnter={() => {
              hoveringRef.current = true;
            }}
            onMouseLeave={() => {
              hoveringRef.current = false;
            }}
          >
            <div className="almanac-quote-copy">
              <blockquote className={`almanac-quote-text ${isLeaving ? "is-leaving" : ""}`}>
                {currentQuote.text}
              </blockquote>
              <p className="almanac-quote-src">
                Chủ tịch Hồ Chí Minh · {currentQuote.src}
              </p>
            </div>
            <div className="almanac-scene-dots" role="group" aria-label="Chuyển ảnh học tập">
              {STUDY_PHOTOS.map((p, idx) => (
                <button
                  key={p.file}
                  type="button"
                  className={`almanac-scene-dot ${idx === photoIdx ? "is-on" : ""}`}
                  onClick={() => selectPhoto(idx)}
                  aria-label={`Ảnh học tập ${idx + 1}`}
                  aria-pressed={idx === photoIdx}
                />
              ))}
            </div>
          </section>

          <section className="panel goal-panel almanac-tally-band" aria-label="Mục tiêu hôm nay">
            <div className="almanac-tally-grid">
              <div>
                <div className="goal-ring-row almanac-num-row">
                  <b className="almanac-big-num">{isTimeGoal ? doneMinutes : doneWords}</b>
                  <span className="almanac-den">/ {isTimeGoal ? settings.dailyMinutes : wordGoal}</span>
                  <small className="almanac-unit">{isTimeGoal ? "phút hôm nay" : "lượt hôm nay"}</small>
                </div>
                <div
                  className="almanac-stamp-grid"
                  aria-label={`Đã đạt ${Math.round(goalRatio * 100)}% mục tiêu hôm nay`}
                >
                  {SEAL_INDICES.map((idx) => (
                    <span
                      key={idx}
                      className={`almanac-stamp-box ${idx < filledSeals ? "is-ink" : ""}`}
                      aria-hidden="true"
                    >
                      {idx < filledSeals ? <Check size={16} strokeWidth={2.5} /> : null}
                    </span>
                  ))}
                </div>
                <p className="goal-sub almanac-note">{goalNote}</p>
              </div>

              <div className="goal-actions almanac-actions">
                {active || total > 0 ? (
                  <button type="button" className="btn btn-primary btn-xl almanac-cta-main" onClick={() => start()}>
                    <span>{active ? "Tiếp tục học FSRS" : "Bắt đầu học & ôn"}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-xl almanac-cta-main"
                    onClick={() => start({ extra: 5 })}
                  >
                    <span>Học thêm 5 từ mới</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                )}
                {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost almanac-cta-sec"
                    onClick={() => start({ reviewOnly: true })}
                  >
                    Chỉ ôn {plan.due.length} từ đến hạn
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost almanac-cta-sec"
                  onClick={() => go({ page: "atlas" })}
                >
                  Mở Học và làm
                </button>
              </div>
            </div>

            <p
              className="goal-today-summary"
              data-word-atlas-today={summaryJson}
              data-date={summary.date}
              data-new-count={summary.newCount}
              data-review-count={summary.reviewCount}
              data-due-remaining={summary.dueRemaining}
              data-streak={summary.streak}
              data-total-learned={summary.totalLearned}
              aria-label={summaryText}
            >
              {summaryText}
            </p>
          </section>

          <dl className="almanac-stats-band" aria-label="Thống kê tiến độ">
            <div className="almanac-stat-item">
              <dt>Chuỗi ngày</dt>
              <dd>{streak} ngày</dd>
            </div>
            <div className="almanac-stat-item">
              <dt>Lượt ôn hôm nay</dt>
              <dd>{summary.reviewCount.toLocaleString()}</dd>
            </div>
            <div className="almanac-stat-item">
              <dt>Còn đến hạn</dt>
              <dd>{summary.dueRemaining.toLocaleString()}</dd>
            </div>
            <div className="almanac-stat-item">
              <dt>Thời gian hôm nay</dt>
              <dd>{doneMinutes} phút</dd>
            </div>
            <div className="almanac-stat-item">
              <dt>Tổng đã học</dt>
              <dd>{learned.toLocaleString()}</dd>
            </div>
            <div className="almanac-stat-item">
              <dt>Đã thuộc</dt>
              <dd>{mastered.toLocaleString()}</dd>
            </div>
          </dl>

          <section className="panel streak-panel almanac-chart-sec" aria-label="Nhịp học 7 ngày">
            <div className="almanac-chart-head">
              <h2 className="panel-title">Nhịp học 7 ngày</h2>
              <span className="almanac-chart-unit">
                {isTimeGoal ? "Đơn vị: phút/ngày" : "Đơn vị: lượt/ngày"}
              </span>
            </div>
            <div className="almanac-chart-tip-row">
              <span className={`almanac-chart-tip ${activeHoverTip ? "is-show" : ""}`} aria-live="polite">
                {activeHoverTip}
              </span>
            </div>
            <ol className={`almanac-heat-row ${hoveredDay ? "is-chart-hover" : ""}`}>
              {week.map((d) => {
                const ratio = maxWeekVal > 0 ? d.value / maxWeekVal : 0;
                const level = d.today ? "today" : ratio >= 0.8 ? "hi" : ratio >= 0.45 ? "mid" : ratio > 0 ? "lo" : "zero";
                return (
                  <li
                    key={d.k}
                    className={`almanac-heat-cell lv-${level} ${hoveredDay === d.k ? "is-focus" : ""}`}
                    tabIndex={0}
                    title={`${d.k}: ${d.words} lượt · ${d.mins} phút`}
                    onMouseEnter={() => setHoveredDay(d.k)}
                    onFocus={() => setHoveredDay(d.k)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onBlur={() => setHoveredDay(null)}
                  >
                    <strong>{d.value}</strong>
                    <span>{d.label}</span>
                  </li>
                );
              })}
            </ol>
          </section>

          <details
            className="almanac-settings-drawer"
            open={settingsOpen}
            onToggle={(e) => setSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}
          >
            <summary className="almanac-settings-summary">
              <span className="almanac-settings-title">
                <Settings2 size={18} aria-hidden="true" />
                <span>Cài đặt học tập · Sao lưu &amp; Đồng bộ</span>
              </span>
              <ChevronDown size={18} className="almanac-settings-chev" aria-hidden="true" />
            </summary>
            <div className="almanac-settings-body">
              <SettingsAndSync privateAvailable={privateAvailable} syncCode={syncCode} embedded />
            </div>
          </details>
        </article>
      </div>
    </div>
  );
}
