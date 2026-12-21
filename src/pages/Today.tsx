import { ArrowRight, Flame } from "lucide-react";
import { useMemo, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import { go, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { hashSeed } from "../lib/text";
import { useMountEffect } from "../lib/useMountEffect";
import { buildDailyProgressSummary, formatDailySummaryText, streakOf } from "../store/progressSync";
import { buildSession, todayPlan } from "../store/session";
import { dayKey, store, useStore } from "../store/store";

export { streakOf };
import { Highlight, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Ring } from "../ui/Ring";
import { SentenceDrill } from "../ui/SentenceDrill";

function greeting(h: number) {
  if (h < 5) return "Luyện tập buổi khuya";
  if (h < 11) return "Chào buổi sáng";
  if (h < 14) return "Chào buổi trưa";
  if (h < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

export function Today() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const plan = useMemo(() => todayPlan(atlas, progress, settings), [atlas, progress, settings]);
  const [todayDate] = useState(() => new Date());

  // Warm the first cards of today's session on mount so opening FSRS feels immediate.
  useMountEffect(() => {
    const initialPlan = todayPlan(atlas, store.get().progress, store.get().settings);
    const ids = [...initialPlan.due.slice(0, 4), ...initialPlan.fresh.slice(0, 6)];
    if (!ids.length) return;
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  });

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
  const goalRatio = isTimeGoal ? doneSeconds / timeTargetSeconds : doneWords / wordGoal;

  const start = (opts?: { reviewOnly?: boolean; extra?: number }) => {
    if (!active) {
      const s = buildSession(atlas, progress, opts?.extra ? { ...settings, dailyNew: (today?.n ?? 0) + opts.extra } : settings, { reviewOnly: opts?.reviewOnly });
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
    const viDays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const stat = progress.days[k];
    const value = isTimeGoal ? Math.round((stat?.t ?? 0) / 60) : (stat?.r ?? 0);
    return { k, label: viDays[d.getDay()], value, today: i === 6 };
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
  const viWeekday = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][todayDate.getDay()];

  return (
    <div className="page today">
      <div className="today-desk">
        <aside className="today-pin-col">
          <WordOfDay todayKey={todayKey} />
        </aside>

        <div className="today-notebook">
          <header className="today-head">
            <div>
              <p className="today-date">
                {viWeekday}, ngày {todayDate.getDate()} tháng {todayDate.getMonth() + 1}
              </p>
              <h1 className="today-title">{greeting(todayDate.getHours())}</h1>
            </div>
            <span className={`streak ${streak ? "is-on" : ""}`}>
              <Flame size={16} /> Chuỗi {streak} ngày
            </span>
          </header>

          <section className="panel goal-panel" aria-label="Mục tiêu hôm nay">
            <div className="goal-head">
              <h2 className="panel-title">Mục tiêu hôm nay</h2>
              <div className="segmented goal-toggle" role="group" aria-label="Chế độ mục tiêu">
                <button type="button" className={!isTimeGoal ? "is-on" : ""} onClick={() => store.settings({ goalMode: "words" })} aria-pressed={!isTimeGoal}>
                  Số từ
                </button>
                <button type="button" className={isTimeGoal ? "is-on" : ""} onClick={() => store.settings({ goalMode: "time" })} aria-pressed={isTimeGoal}>
                  Thời gian
                </button>
              </div>
            </div>

            <div className="goal-ring-row">
              <Ring value={goalRatio} size={104} stroke={9} tone={goalRatio >= 1 ? "sage" : "terra"}>
                <b>{isTimeGoal ? doneMinutes : doneWords}</b>
                <small>{isTimeGoal ? `/ ${settings.dailyMinutes} phút` : `/ ${wordGoal} lượt`}</small>
              </Ring>
              <div className="goal-meta">
                {active ? (
                  <>
                    <p className="goal-headline">Đang dở {active.steps.length - active.index} bước</p>
                    <p className="goal-sub">Tiến độ phiên FSRS đã được lưu, bấm để tiếp tục ngay.</p>
                  </>
                ) : total > 0 ? (
                  <>
                    <p className="goal-headline">
                      Ôn {plan.due.length} · Mới {plan.fresh.length}
                    </p>
                    <p className="goal-sub">Ước tính {plan.minutes} phút · Ôn thẻ đến hạn trước, học từ mới sau.</p>
                  </>
                ) : (
                  <>
                    <p className="goal-headline">Đã xong lượt FSRS hôm nay</p>
                    <p className="goal-sub">Bạn có thể chuyển sang luyện đặt câu bên dưới hoặc học thêm từ mới.</p>
                  </>
                )}
              </div>
              <div className="goal-actions">
                {active || total > 0 ? (
                  <button type="button" className="btn btn-primary btn-xl" onClick={() => start()}>
                    {active ? "Tiếp tục học FSRS" : "Học từ & Ôn FSRS"} <ArrowRight size={18} />
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary btn-xl" onClick={() => start({ extra: 5 })}>
                    Học thêm 5 từ mới <ArrowRight size={18} />
                  </button>
                )}
                {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={() => start({ reviewOnly: true })}>
                    Chỉ ôn tập
                  </button>
                )}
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

          <SentenceDrill compact initialFrame={null} onOpenFull={() => go({ page: "practice" })} />

          <section className="panel streak-panel">
            <div className="panel-head">
              <h2 className="panel-title">Nhịp học 7 ngày</h2>
              <span className="muted">{isTimeGoal ? "Đơn vị: phút/ngày" : "Đơn vị: lượt ôn/ngày"}</span>
            </div>
            <ol className="week">
              {week.map((d) => (
                <li
                  key={d.k}
                  className={`${d.value > 0 ? "is-on" : ""} ${d.today ? "is-today" : ""}`}
                  title={`${d.k}: ${d.value} ${isTimeGoal ? "phút" : "lượt"}`}
                >
                  <span style={{ "--h": Math.min(1, d.value / maxWeekVal) } as React.CSSProperties} />
                  <small>{d.label}</small>
                </li>
              ))}
            </ol>
            <dl className="mini-stats">
              <div>
                <dt>Đã học</dt>
                <dd>{learned.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Đã thuộc</dt>
                <dd>{mastered.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Hôm nay</dt>
                <dd>
                  {doneMinutes}
                  <small>phút</small>
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

function WordOfDay({ todayKey }: { todayKey: string }) {
  const atlas = useAtlas();
  const pick = useMemo(() => {
    const pool = atlas.words.filter((w) => w.cefr >= 2 && w.media & 1);
    const list = pool.length ? pool : atlas.words;
    return list[hashSeed(todayKey) % list.length];
  }, [atlas, todayKey]);
  const { entry } = useEntry(pick?.id);
  if (!pick) return null;
  const enSense = entry?.senses?.[0]?.en;
  return (
    <section
      className="panel wotd"
      onClick={() => openWord(pick.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && openWord(pick.id)}
      aria-label={`Từ vựng hôm nay: ${pick.word}`}
    >
      <Illustration src={atlas.img(pick)} word={pick.word} topic={pick.topic} className="wotd-art" eager />
      <div className="wotd-body">
        <h2 className="panel-title">Từ vựng hôm nay</h2>
        <p className="wotd-word" lang="en">
          {pick.word}
        </p>
        {entry && (
          <div onClick={(e) => e.stopPropagation()}>
            <Pronounce entry={entry} refw={pick} />
          </div>
        )}
        <p className="wotd-zh">{pick.zh}</p>
        {enSense && enSense !== pick.zh && (
          <p className="wotd-en-sub" lang="en">
            {enSense}
          </p>
        )}
        {entry?.ex[0] && (
          <p className="wotd-ex" lang="en">
            <Highlight text={entry.ex[0].en} word={entry.w} />
          </p>
        )}
      </div>
    </section>
  );
}
